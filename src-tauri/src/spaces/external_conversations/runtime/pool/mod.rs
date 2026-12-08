//! The desktop Agent runtimes kept for Space conversations. A runtime — one Agent process, one
//! ACP session, one Knovum MCP server and the workspace the Agent works in — serves every turn
//! of its conversation, so a follow-up costs one prompt instead of a launch, an initialisation
//! and a replay of the whole conversation.
//!
//! A runtime continues a turn only when it holds exactly the conversation the turn continues:
//! the same Agent, the same branch, the same extension selection (its MCP session offers that
//! catalogue), and the branch's last message is the one its own previous turn wrote. Anything
//! else — an edited or regenerated message, a built-in Agent reply in between, another branch —
//! means the Agent remembers a different conversation, so it is closed and a new one starts from
//! the stored history. Runtimes nobody talks to close after [`IDLE_TIMEOUT`].

mod lifecycle;

pub(super) use lifecycle::acquire;
pub(in crate::spaces::external_conversations) use lifecycle::{close, is_running, shutdown, stop};

use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError},
    time::Duration,
};

use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::{
    extensions::contracts::AgentExtensionSnapshot, external_agents::ExternalAgentKind,
    spaces::agent_mcp_server::agent_server::AgentMcpBinding,
};

const IDLE_TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// The conversation a turn continues, as the runtime it runs on must hold it.
pub(super) struct Wanted<'a> {
    pub(super) space_id: &'a str,
    pub(super) conversation_id: &'a str,
    pub(super) branch_id: &'a str,
    pub(super) kind: ExternalAgentKind,
    /// The branch's last message before this turn; `None` for a conversation that has none.
    pub(super) head: Option<&'a str>,
    pub(super) extensions: &'a Arc<AgentExtensionSnapshot>,
}

/// What the Agent reported about its session when it was created.
pub(super) struct AgentSession {
    pub(super) runtime_session_id: String,
    pub(super) capabilities: serde_json::Value,
}

struct Runtime {
    id: String,
    conversation_id: String,
    kind: ExternalAgentKind,
    branch_id: String,
    digest: String,
    workspace: PathBuf,
    mcp: Arc<AgentMcpBinding>,
    session: AgentSession,
    state: Mutex<RuntimeState>,
}

struct RuntimeState {
    /// The branch's last message once the runtime's latest turn ended.
    head: Option<String>,
    turn: Option<Turn>,
    /// Bumped on every release, so an idle timer only closes the idleness it was started for.
    releases: u64,
}

struct Turn {
    binding_id: String,
    cancellation: CancellationToken,
    /// Cancelled when the turn's lease is released.
    ended: CancellationToken,
}

enum PoolSlot {
    Starting {
        id: String,
        cancellation: CancellationToken,
    },
    Ready(Arc<Runtime>),
}

impl Runtime {
    fn state(&self) -> MutexGuard<'_, RuntimeState> {
        // Every write replaces fields whole, so a panic elsewhere never leaves the state torn.
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn holds(&self, wanted: &Wanted<'_>, head: Option<&str>) -> bool {
        self.kind == wanted.kind
            && self.branch_id == wanted.branch_id
            && self.digest == wanted.extensions.digest
            && head == wanted.head
            && crate::external_agents::conversation::is_active(&self.id)
    }
}

/// One turn's hold on a runtime. The runtime runs nothing else until the lease is dropped, and
/// dropping it — however the turn ended — ends the turn's MCP authority and starts the idle clock.
pub(super) struct Lease {
    runtime: Arc<Runtime>,
    /// The runtime already holds the conversation: the prompt must not replay it.
    pub(super) continues: bool,
    cancellation: CancellationToken,
    head: Option<String>,
}

impl Lease {
    pub(super) fn runtime_id(&self) -> &str {
        &self.runtime.id
    }

    pub(super) fn session(&self) -> &AgentSession {
        &self.runtime.session
    }

    pub(super) fn workspace(&self) -> &std::path::Path {
        &self.runtime.workspace
    }

    /// What stops this turn. Cancelling it stops the Agent's turn, never the runtime.
    pub(super) fn cancellation(&self) -> CancellationToken {
        self.cancellation.clone()
    }

    pub(super) async fn authorize(
        &self,
        app: &AppHandle,
        binding_id: &str,
        run_id: &str,
        extensions: Arc<AgentExtensionSnapshot>,
    ) -> Result<(), String> {
        self.runtime
            .mcp
            .begin_turn(app, binding_id, run_id, extensions)
            .await
    }

    /// The Agent has seen this turn: the branch now ends with `head`.
    pub(super) fn settle(&mut self, head: Option<String>) {
        self.head = head;
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.runtime.mcp.end_turn();
        let releases = {
            let mut state = self.runtime.state();
            if let Some(head) = self.head.take() {
                state.head = Some(head);
            }
            if let Some(turn) = state.turn.take() {
                turn.ended.cancel();
            }
            state.releases += 1;
            state.releases
        };
        let runtime = self.runtime.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(IDLE_TIMEOUT).await;
            let idle = {
                let state = runtime.state();
                state.turn.is_none() && state.releases == releases
            };
            if idle {
                lifecycle::retire(&runtime.conversation_id, &runtime.id);
            }
        });
    }
}

static RUNTIMES: OnceLock<Mutex<HashMap<String, PoolSlot>>> = OnceLock::new();
static RETIRING: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

fn runtimes() -> MutexGuard<'static, HashMap<String, PoolSlot>> {
    RUNTIMES
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

fn retiring() -> MutexGuard<'static, HashSet<String>> {
    RETIRING
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

struct StartingGuard {
    conversation_id: String,
    runtime_id: String,
    armed: bool,
}

impl Drop for StartingGuard {
    fn drop(&mut self) {
        if !self.armed {
            return;
        }
        let mut map = runtimes();
        if matches!(
            map.get(&self.conversation_id),
            Some(PoolSlot::Starting { id, .. }) if id == &self.runtime_id
        ) {
            map.remove(&self.conversation_id);
        }
    }
}
