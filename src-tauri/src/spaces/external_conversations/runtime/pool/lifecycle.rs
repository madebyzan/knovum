use std::{
    collections::HashSet,
    sync::{Arc, Mutex},
};

use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::super::mcp_binding;
use super::{
    retiring, runtimes, AgentSession, Lease, PoolSlot, Runtime, RuntimeState, StartingGuard, Turn,
    Wanted,
};

/// Leases the conversation's runtime for the turn `binding_id`, continuing the one that holds the
/// conversation or replacing it with a new one. All slot transitions happen atomically under the
/// pool mutex so concurrent turns can never overwrite each other or leak a duplicate runtime.
pub(in crate::spaces::external_conversations::runtime) async fn acquire(
    app: &AppHandle,
    wanted: Wanted<'_>,
    binding_id: &str,
) -> Result<Lease, String> {
    let runtime_id = uuid::Uuid::new_v4().to_string();
    let start_cancel = CancellationToken::new();
    let replaced_id = {
        let mut map = runtimes();
        match map.get(wanted.conversation_id) {
            Some(PoolSlot::Starting { .. }) => {
                return Err(
                    "conversation-branch-busy: finish or cancel the active task before sending a follow-up"
                        .into(),
                );
            }
            Some(PoolSlot::Ready(runtime)) => {
                let mut state = runtime.state();
                if state.turn.is_some() {
                    return Err(
                        "conversation-branch-busy: finish or cancel the active task before sending a follow-up"
                            .into(),
                    );
                }
                if runtime.holds(&wanted, state.head.as_deref()) {
                    let cancellation = CancellationToken::new();
                    state.turn = Some(Turn {
                        binding_id: binding_id.to_owned(),
                        cancellation: cancellation.clone(),
                        ended: CancellationToken::new(),
                    });
                    return Ok(Lease {
                        runtime: runtime.clone(),
                        continues: true,
                        cancellation,
                        head: None,
                    });
                }
                let old_id = runtime.id.clone();
                drop(state);
                map.insert(
                    wanted.conversation_id.to_owned(),
                    PoolSlot::Starting {
                        id: runtime_id.clone(),
                        cancellation: start_cancel.clone(),
                    },
                );
                Some(old_id)
            }
            None => {
                map.insert(
                    wanted.conversation_id.to_owned(),
                    PoolSlot::Starting {
                        id: runtime_id.clone(),
                        cancellation: start_cancel.clone(),
                    },
                );
                None
            }
        }
    };
    if let Some(old_id) = replaced_id {
        spawn_retire(old_id);
    }
    let mut guard = StartingGuard {
        conversation_id: wanted.conversation_id.to_owned(),
        runtime_id: runtime_id.clone(),
        armed: true,
    };
    let runtime = Arc::new(start(app, runtime_id.clone(), &wanted).await?);
    let cancellation = CancellationToken::new();
    {
        let mut map = runtimes();
        let still_expected = matches!(
            map.get(wanted.conversation_id),
            Some(PoolSlot::Starting { id, cancellation: c }) if id == &runtime_id && !c.is_cancelled()
        );
        if !still_expected {
            drop(map);
            guard.armed = false;
            spawn_retire(runtime.id.clone());
            return Err("Desktop Agent runtime startup was superseded or closed".into());
        }
        runtime.state().turn = Some(Turn {
            binding_id: binding_id.to_owned(),
            cancellation: cancellation.clone(),
            ended: CancellationToken::new(),
        });
        map.insert(
            wanted.conversation_id.to_owned(),
            PoolSlot::Ready(runtime.clone()),
        );
        guard.armed = false;
    }
    Ok(Lease {
        runtime,
        continues: false,
        cancellation,
        head: None,
    })
}

/// A new runtime starts from an empty workspace: what the Agent wrote for an earlier runtime was
/// published by its turns, and a new session does not know those files.
async fn start(app: &AppHandle, id: String, wanted: &Wanted<'_>) -> Result<Runtime, String> {
    let workspace = crate::spaces::agent_artifacts::workspace::external_agent_directory(
        app,
        wanted.space_id,
        wanted.conversation_id,
    )
    .map_err(|error| error.to_string())?;
    let prepare_workspace = workspace.clone();
    crate::foundation::blocking::run(move || {
        crate::external_agents::artifacts::prepare(&prepare_workspace)
            .map_err(|error| error.to_string())
    })
    .await?;
    let mcp = mcp_binding::start(
        app.clone(),
        wanted.space_id.to_owned(),
        wanted.extensions.clone(),
    )
    .await?;
    let policy = knovum_ai::settings::external_agent_policy(&crate::ai::runtime(app), &wanted.kind)
        .map_err(|error| error.to_string())?
        .with_handler(crate::ai::approvals::handler(app.clone()));
    let keepalive: Arc<dyn Send + Sync> = Arc::new(mcp.clone());
    let session = crate::external_agents::conversation::start(
        id.clone(),
        wanted.kind.clone(),
        workspace.clone(),
        vec![mcp.server()],
        policy,
        keepalive,
    )
    .await
    .map_err(|error| error.to_string())?;
    let conversation_id = wanted.conversation_id.to_owned();
    let completion = session.completion;
    tauri::async_runtime::spawn({
        let conversation_id = conversation_id.clone();
        let id = id.clone();
        async move {
            if let Ok(Err(error)) = completion.await {
                log::warn!("Desktop Agent runtime {id} ended: {error}");
            }
            forget(&conversation_id, &id);
        }
    });
    Ok(Runtime {
        id,
        conversation_id,
        kind: wanted.kind.clone(),
        branch_id: wanted.branch_id.to_owned(),
        digest: wanted.extensions.digest.clone(),
        workspace,
        mcp,
        session: AgentSession {
            runtime_session_id: session.runtime_session_id,
            capabilities: session.capabilities,
        },
        state: Mutex::new(RuntimeState {
            head: wanted.head.map(str::to_owned),
            turn: None,
            releases: 0,
        }),
    })
}

/// Stops the turn `binding_id` if it is running and resolves once its lease is released. That
/// is bounded: an Agent that does not stop a cancelled turn in time loses its runtime, which
/// ends the turn.
pub(in crate::spaces::external_conversations) async fn stop(binding_id: &str) {
    let ended = runtimes().values().find_map(|slot| {
        let PoolSlot::Ready(runtime) = slot else {
            return None;
        };
        let state = runtime.state();
        let turn = state.turn.as_ref()?;
        (turn.binding_id == binding_id).then(|| {
            turn.cancellation.cancel();
            turn.ended.clone()
        })
    });
    if let Some(ended) = ended {
        ended.cancelled().await;
    }
}

/// Whether the turn `binding_id` is running on some runtime.
pub(in crate::spaces::external_conversations) fn is_running(binding_id: &str) -> bool {
    runtimes().values().any(|slot| {
        let PoolSlot::Ready(runtime) = slot else {
            return false;
        };
        runtime
            .state()
            .turn
            .as_ref()
            .is_some_and(|turn| turn.binding_id == binding_id)
    })
}

/// Closes the conversation's runtime, if it has one.
pub(in crate::spaces::external_conversations) fn close(conversation_id: &str) {
    let target = {
        let mut map = runtimes();
        match map.get(conversation_id) {
            Some(PoolSlot::Ready(runtime)) => Some(runtime.id.clone()),
            Some(PoolSlot::Starting { id, cancellation }) => {
                cancellation.cancel();
                let id = id.clone();
                map.remove(conversation_id);
                Some(id)
            }
            None => None,
        }
    };
    if let Some(id) = target {
        retire(conversation_id, &id);
    }
}

/// Closes every active, starting, and retiring runtime and waits for them. A process that exits
/// runs no destructors, so the Agents — each its own process group — are stopped while the app
/// can still wait for them.
pub(in crate::spaces::external_conversations) async fn shutdown() {
    let mut closing: HashSet<String> = HashSet::new();
    for (_, slot) in runtimes().drain() {
        match slot {
            PoolSlot::Ready(runtime) => {
                closing.insert(runtime.id.clone());
            }
            PoolSlot::Starting { id, cancellation } => {
                cancellation.cancel();
                closing.insert(id);
            }
        }
    }
    for id in retiring().drain() {
        closing.insert(id);
    }
    futures::future::join_all(closing.iter().map(|id| stop_process(id))).await;
}

/// Takes a runtime out of service at once and stops its process in the background: nothing
/// waits for an Agent that is being replaced or has gone idle, while `shutdown()` still tracks it.
pub(super) fn retire(conversation_id: &str, runtime_id: &str) {
    forget(conversation_id, runtime_id);
    spawn_retire(runtime_id.to_owned());
}

fn spawn_retire(runtime_id: String) {
    retiring().insert(runtime_id.clone());
    tauri::async_runtime::spawn(async move {
        stop_process(&runtime_id).await;
        retiring().remove(&runtime_id);
    });
}

async fn stop_process(runtime_id: &str) {
    if crate::external_agents::conversation::is_active(runtime_id) {
        if let Err(error) = crate::external_agents::conversation::close(runtime_id).await {
            log::warn!("Desktop Agent runtime {runtime_id} did not close cleanly: {error}");
        }
    }
}

fn forget(conversation_id: &str, runtime_id: &str) {
    let mut map = runtimes();
    let matches = match map.get(conversation_id) {
        Some(PoolSlot::Ready(runtime)) => runtime.id == runtime_id,
        Some(PoolSlot::Starting { id, .. }) => id == runtime_id,
        None => false,
    };
    if matches {
        map.remove(conversation_id);
    }
}
