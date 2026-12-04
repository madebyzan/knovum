use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use axum::{
    body::Body,
    http::{Request, StatusCode},
    response::{IntoResponse, Response},
};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpService,
};
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;

use super::{
    super::{
        action_tools::external_agent_action_ids,
        agent_turn::{AgentTurn, AgentTurns},
        surface::ToolSurface,
        transport, SpaceMcpServer,
    },
    bridge::SpaceBridge,
    contracts::{McpClientConsent, McpConsentSpace},
    scope::ClientScope,
    store::{AccessBinding, Authorization},
};
use crate::{
    extensions::contracts::AgentExtensionSnapshot,
    spaces::{
        authorization::{self, Principal, PrincipalKind, RunScope},
        db,
        runs::{self, NewRun, RunKind, RunState},
    },
};

pub(super) const CONSENT_EVENT: &str = "knovum://mcp-client-consent";
pub(super) const CONSENT_CLOSED_EVENT: &str = "knovum://mcp-client-consent-closed";

/// One MCP session per authorization, serving the Space tools under the grant of whichever of
/// its access tokens made the request.
struct Session {
    service: StreamableHttpService<SpaceMcpServer, LocalSessionManager>,
    turns: AgentTurns,
    extensions: Arc<AgentExtensionSnapshot>,
    cancellation: CancellationToken,
}

impl Drop for Session {
    fn drop(&mut self) {
        self.cancellation.cancel();
    }
}

pub(super) struct DesktopBridge {
    app: AppHandle,
    cancellation: CancellationToken,
    sessions: Mutex<HashMap<String, Arc<Session>>>,
}

impl DesktopBridge {
    pub(super) fn new(app: AppHandle, cancellation: CancellationToken) -> Self {
        Self {
            app,
            cancellation,
            sessions: Mutex::default(),
        }
    }

    fn session(&self, authorization: &Authorization) -> Arc<Session> {
        let mut sessions = self.sessions();
        if let Some(session) = sessions.get(&authorization.id) {
            return session.clone();
        }
        let session = Arc::new(self.open_session(authorization));
        sessions.insert(authorization.id.clone(), session.clone());
        session
    }

    fn open_session(&self, authorization: &Authorization) -> Session {
        let extensions = Arc::new(no_extensions());
        let turns = AgentTurns::new(extensions.clone());
        let cancellation = self.cancellation.child_token();
        let tools = match authorization.scope() {
            ClientScope::Read => ToolSurface::ClientRead,
            ClientScope::ReadWrite => ToolSurface::ClientWrite,
        };
        let service = transport::service(
            self.app.clone(),
            Some(authorization.space_id.clone()),
            turns.clone(),
            tools,
            cancellation.clone(),
        );
        Session {
            service,
            turns,
            extensions,
            cancellation,
        }
    }

    fn sessions(&self) -> MutexGuard<'_, HashMap<String, Arc<Session>>> {
        self.sessions.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[async_trait::async_trait]
impl SpaceBridge for DesktopBridge {
    fn announce_consent(&self, consent: &McpClientConsent) {
        if let Err(error) = crate::desktop::window::focus_main(&self.app) {
            log::warn!("Knovum could not come forward for MCP client consent: {error}");
        }
        if let Err(error) = self.app.emit_to("main", CONSENT_EVENT, consent) {
            log::error!("MCP client consent could not reach the window: {error}");
        }
    }

    fn withdraw_consent(&self, consent_id: &str) {
        if let Err(error) = self.app.emit_to("main", CONSENT_CLOSED_EVENT, consent_id) {
            log::error!("MCP client consent withdrawal could not reach the window: {error}");
        }
    }

    async fn consent_spaces(&self) -> Result<Vec<McpConsentSpace>, String> {
        let rows: Vec<(String, String)> = sqlx::query_as(
            "SELECT id,title FROM spaces WHERE archived_at IS NULL ORDER BY last_opened_at DESC",
        )
        .fetch_all(db::pool(&self.app).await?)
        .await
        .map_err(db::sql_error)?;
        Ok(rows
            .into_iter()
            .map(|(id, title)| McpConsentSpace { id, title })
            .collect())
    }

    async fn open_run(
        &self,
        authorization_id: &str,
        space_id: &str,
        client_name: &str,
        scope: ClientScope,
    ) -> Result<String, String> {
        let run_id = uuid::Uuid::new_v4().to_string();
        let now = crate::foundation::clock::unix_time_millis()?;
        let pool = db::pool(&self.app).await?;
        let mut tx = db::begin_write(pool).await?;
        runs::create_run_in_transaction(
            &mut tx,
            &NewRun {
                id: &run_id,
                scope: &RunScope::Space {
                    space_id: space_id.to_owned(),
                },
                parent_run_id: None,
                principal: &Principal {
                    kind: PrincipalKind::ExternalAgent,
                    id: authorization_id.to_owned(),
                },
                kind: RunKind::ExternalAgent,
                policy_snapshot: &serde_json::json!({
                    "surface": "mcp_client",
                    "clientName": client_name,
                    "write": scope.can_write(),
                }),
                input_snapshot: &serde_json::json!({}),
                budget: &serde_json::json!({}),
            },
            now,
        )
        .await?;
        tx.commit().await.map_err(db::sql_error)?;
        runs::transition_run(pool, &run_id, 0, RunState::Running, None).await?;
        Ok(run_id)
    }

    async fn is_run_open(&self, run_id: &str) -> Result<bool, String> {
        let open: Option<bool> = sqlx::query_scalar(
            "SELECT completed_at IS NULL AND cancel_requested_at IS NULL FROM spaces_runs WHERE id=$1",
        )
        .bind(run_id)
        .fetch_optional(db::pool(&self.app).await?)
        .await
        .map_err(db::sql_error)?;
        Ok(open.unwrap_or(false))
    }

    async fn issue_grant(&self, authorization: &Authorization) -> Result<String, String> {
        let write_actions = authorization
            .can_write
            .then(|| external_agent_action_ids(&self.app));
        authorization::create_mcp_client_grant(
            &self.app,
            &authorization.space_id,
            &authorization.id,
            write_actions,
        )
        .await
    }

    async fn serve(&self, binding: &AccessBinding, request: Request<Body>) -> Response {
        let session = self.session(&binding.authorization);
        let turn = AgentTurn {
            grant_id: binding.grant_id.clone(),
            run_id: binding.authorization.run_id.clone(),
            extensions: session.extensions.clone(),
        };
        if let Err(error) = session.turns.begin(turn) {
            log::error!("MCP client session could not bind its grant: {error}");
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
        session.service.handle(request).await.map(Body::new)
    }

    async fn close(&self, authorization: &Authorization) -> Result<(), String> {
        self.sessions().remove(&authorization.id);
        authorization::revoke_external_agent_grants(&self.app, &authorization.id).await?;
        let pool = db::pool(&self.app).await?;
        let run = runs::load_run(pool, &authorization.run_id).await?;
        if run.state.is_terminal() {
            return Ok(());
        }
        runs::transition_run(
            pool,
            &authorization.run_id,
            run.state_version,
            RunState::Succeeded,
            None,
        )
        .await
        .map(|_| ())
    }
}

fn no_extensions() -> AgentExtensionSnapshot {
    AgentExtensionSnapshot {
        plugins: Vec::new(),
        id: "mcp-client".into(),
        digest: String::new(),
        skills: Vec::new(),
        files: Vec::new(),
        skill_tool_bindings: Default::default(),
        connectors: Vec::new(),
        connections: Vec::new(),
        accounts: Vec::new(),
        catalogs: Default::default(),
        tools: Vec::new(),
    }
}
