use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};

use axum::{
    body::Body,
    http::Request,
    response::{IntoResponse, Response},
};
use oauth2::{PkceCodeChallenge, PkceCodeVerifier};
use reqwest::{header, redirect::Policy, StatusCode};
use serde_json::Value;
use sqlx::SqlitePool;
use url::{form_urlencoded, Url};

use super::super::{
    bridge::SpaceBridge,
    contracts::{McpClientConsent, McpClientConsentDecision, McpConsentSpace},
    scope::ClientScope,
    server::ClientAccessServer,
    store::{AccessBinding, Authorization},
};

pub(super) const VERIFIER: &str = "verifier-0123456789-abcdefghijklmnopqrstuvwxyz";
pub(super) const REDIRECT_URI: &str = "http://localhost:33418/callback";

#[derive(Default)]
pub(super) struct FakeBridge {
    pub(super) closed: Mutex<Vec<String>>,
    pub(super) run_cancelled: AtomicBool,
}

#[async_trait::async_trait]
impl SpaceBridge for FakeBridge {
    fn announce_consent(&self, _consent: &McpClientConsent) {}

    fn withdraw_consent(&self, _consent_id: &str) {}

    async fn consent_spaces(&self) -> Result<Vec<McpConsentSpace>, String> {
        Ok(["space-a", "space-b"]
            .into_iter()
            .map(|id| McpConsentSpace {
                id: id.into(),
                title: id.into(),
            })
            .collect())
    }

    async fn open_run(
        &self,
        authorization_id: &str,
        _space_id: &str,
        _client_name: &str,
        _scope: ClientScope,
    ) -> Result<String, String> {
        Ok(format!("run-{authorization_id}"))
    }

    async fn is_run_open(&self, _run_id: &str) -> Result<bool, String> {
        Ok(!self.run_cancelled.load(Ordering::SeqCst))
    }

    async fn issue_grant(&self, _authorization: &Authorization) -> Result<String, String> {
        Ok(uuid::Uuid::new_v4().to_string())
    }

    async fn serve(&self, binding: &AccessBinding, _request: Request<Body>) -> Response {
        let scope = if binding.authorization.can_write {
            "write"
        } else {
            "read"
        };
        format!("{} {scope}", binding.authorization.space_id).into_response()
    }

    async fn close(&self, authorization: &Authorization) -> Result<(), String> {
        self.closed.lock().unwrap().push(authorization.id.clone());
        Ok(())
    }
}

pub(super) struct Harness {
    pub(super) server: Arc<ClientAccessServer>,
    pub(super) bridge: Arc<FakeBridge>,
    pub(super) pool: SqlitePool,
    pub(super) origin: String,
    pub(super) http: reqwest::Client,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Harness {
    fn drop(&mut self) {
        self.task.abort();
    }
}

pub(super) async fn pool() -> SqlitePool {
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    sqlx::migrate!("src/secrets/migrations")
        .run(&pool)
        .await
        .unwrap();
    pool
}

pub(super) async fn harness() -> Harness {
    harness_on(pool().await).await
}

pub(super) async fn harness_on(pool: SqlitePool) -> Harness {
    let socket = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let port = socket.local_addr().unwrap().port();
    let bridge = Arc::new(FakeBridge::default());
    let server = ClientAccessServer::new(port, pool.clone(), bridge.clone());
    let router = server.router();
    let task = tokio::spawn(async move {
        let _ = axum::serve(socket, router).await;
    });
    Harness {
        server,
        bridge,
        pool,
        origin: format!("http://127.0.0.1:{port}"),
        http: reqwest::Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .build()
            .unwrap(),
        task,
    }
}

pub(super) fn challenge() -> String {
    PkceCodeChallenge::from_code_verifier_sha256(&PkceCodeVerifier::new(VERIFIER.into()))
        .as_str()
        .to_owned()
}

pub(super) fn query(location: &str) -> Vec<(String, String)> {
    Url::parse(location)
        .unwrap()
        .query_pairs()
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect()
}

pub(super) fn parameter(location: &str, name: &str) -> Option<String> {
    query(location)
        .into_iter()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value)
}

impl Harness {
    pub(super) fn url(&self, path: &str) -> String {
        format!("{}{path}", self.origin)
    }

    pub(super) fn resource(&self) -> String {
        self.url("/mcp")
    }

    pub(super) async fn get_json(&self, path: &str) -> Value {
        self.http
            .get(self.url(path))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap()
    }

    pub(super) async fn post_mcp(&self, token: Option<&str>) -> reqwest::Response {
        let mut request = self.http.post(self.resource()).body("{}");
        if let Some(token) = token {
            request = request.header(header::AUTHORIZATION, format!("Bearer {token}"));
        }
        request.send().await.unwrap()
    }

    pub(super) async fn register(&self) -> String {
        let response: Value = self
            .http
            .post(self.url("/register"))
            .json(&serde_json::json!({
                "client_name": "Claude Code",
                "redirect_uris": [REDIRECT_URI],
            }))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        response["client_id"].as_str().unwrap().to_owned()
    }

    pub(super) async fn authorize(
        &self,
        client_id: &str,
        overrides: &[(&str, &str)],
    ) -> reqwest::Response {
        let challenge = challenge();
        let resource = self.resource();
        let mut parameters = vec![
            ("response_type", "code"),
            ("client_id", client_id),
            ("redirect_uri", "http://localhost:50123/callback"),
            ("state", "client-state"),
            ("scope", "space:read"),
            ("code_challenge", challenge.as_str()),
            ("code_challenge_method", "S256"),
            ("resource", resource.as_str()),
        ];
        for (name, value) in overrides {
            parameters.retain(|(existing, _)| existing != name);
            parameters.push((name, value));
        }
        self.http
            .get(self.url("/authorize"))
            .query(&parameters)
            .send()
            .await
            .unwrap()
    }

    pub(super) async fn answer(
        &self,
        authorization: reqwest::Response,
        decision: McpClientConsentDecision,
    ) -> String {
        assert_eq!(authorization.status(), StatusCode::SEE_OTHER);
        let wait = location(&authorization);
        let consent_id = wait.trim_start_matches("/authorize/wait/").to_owned();
        self.server.consents.decide(&consent_id, decision).unwrap();
        let settled = self.http.get(self.url(&wait)).send().await.unwrap();
        assert_eq!(settled.status(), StatusCode::SEE_OTHER);
        location(&settled)
    }

    pub(super) async fn approved_code(&self, client_id: &str, space_id: &str) -> String {
        let authorization = self.authorize(client_id, &[]).await;
        let redirect = self
            .answer(
                authorization,
                McpClientConsentDecision::Approve {
                    space_id: space_id.into(),
                    write: false,
                },
            )
            .await;
        parameter(&redirect, "code").unwrap()
    }

    pub(super) async fn token(&self, form: &[(&str, &str)]) -> (StatusCode, Value) {
        let body = form_urlencoded::Serializer::new(String::new())
            .extend_pairs(form)
            .finish();
        let response = self
            .http
            .post(self.url("/token"))
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await
            .unwrap();
        (response.status(), response.json().await.unwrap())
    }

    pub(super) async fn redeem(&self, client_id: &str, code: &str) -> (StatusCode, Value) {
        let resource = self.resource();
        self.token(&[
            ("grant_type", "authorization_code"),
            ("client_id", client_id),
            ("code", code),
            ("redirect_uri", "http://localhost:50123/callback"),
            ("code_verifier", VERIFIER),
            ("resource", resource.as_str()),
        ])
        .await
    }

    pub(super) async fn refresh(
        &self,
        client_id: &str,
        refresh_token: &str,
    ) -> (StatusCode, Value) {
        let resource = self.resource();
        self.token(&[
            ("grant_type", "refresh_token"),
            ("client_id", client_id),
            ("refresh_token", refresh_token),
            ("resource", resource.as_str()),
        ])
        .await
    }
}

pub(super) fn location(response: &reqwest::Response) -> String {
    response.headers()[header::LOCATION]
        .to_str()
        .unwrap()
        .to_owned()
}
