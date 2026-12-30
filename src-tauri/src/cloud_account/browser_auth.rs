use std::sync::Arc;
use std::time::Duration;

use axum::{extract::Query, response::Html, routing::get, Router};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use ring::rand::{SecureRandom, SystemRandom};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::net::TcpListener;
use tokio::sync::{oneshot, Mutex};
use url::Url;

use crate::foundation::app_error::{AppError, AppErrorCode, AppResult};

use super::contracts::CloudBrowserAuthStart;
use super::CloudAccountState;

const AUTH_FLOW_TTL: Duration = Duration::from_secs(300);

pub(super) struct PendingBrowserAuth {
    pub expected_state: String,
    pub code_verifier: String,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl PendingBrowserAuth {
    pub(super) fn cancel(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

#[derive(Deserialize)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
}

pub(super) fn generate_random_b64url(byte_len: usize) -> AppResult<String> {
    let mut buf = vec![0u8; byte_len];
    SystemRandom::new()
        .fill(&mut buf)
        .map_err(|_| AppError::internal("Could not generate cryptographic randomness."))?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

pub(super) fn compute_pkce_challenge(verifier: &str) -> String {
    let digest = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

pub(super) fn states_match(expected: &str, actual: &str) -> bool {
    let (left, right) = (expected.as_bytes(), actual.as_bytes());
    if left.len() != right.len() {
        return false;
    }
    let diff = left
        .iter()
        .zip(right.iter())
        .fold(0u8, |acc, (&a, &b)| acc | (a ^ b));
    std::hint::black_box(diff) == 0
}

pub(super) fn build_desktop_auth_url(
    web_base_url: &str,
    code_challenge: &str,
    state: &str,
    port: u16,
    device_name: &str,
    platform: &str,
) -> AppResult<String> {
    let mut url = Url::parse(&format!("{web_base_url}/auth/desktop"))
        .map_err(|_| AppError::invalid("Knovum Web URL is invalid."))?;
    url.query_pairs_mut()
        .append_pair("code_challenge", code_challenge)
        .append_pair("state", state)
        .append_pair("port", &port.to_string())
        .append_pair("device_name", device_name)
        .append_pair("platform", platform);
    Ok(url.to_string())
}

pub(super) async fn start(app: &AppHandle) -> AppResult<CloudBrowserAuthStart> {
    let verifier = generate_random_b64url(32)?;
    let challenge = compute_pkce_challenge(&verifier);
    let expected_state = generate_random_b64url(24)?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|error| AppError::internal(format!("Could not bind auth callback: {error}")))?;
    let port = listener
        .local_addr()
        .map_err(|error| AppError::internal(error.to_string()))?
        .port();

    let authorization_url = build_desktop_auth_url(
        knovum_foundation::cloud::web_base_url(),
        &challenge,
        &expected_state,
        port,
        &super::default_device_name(),
        knovum_foundation::cloud::desktop_platform(),
    )?;

    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    let pending_slot = Arc::clone(&app.state::<CloudAccountState>().pending_browser_auth);
    {
        let mut guard = pending_slot.lock().await;
        if let Some(mut previous) = guard.take() {
            previous.cancel();
        }
        *guard = Some(PendingBrowserAuth {
            expected_state: expected_state.clone(),
            code_verifier: verifier.clone(),
            shutdown_tx: Some(shutdown_tx),
        });
    }

    let expected_state_for_open = expected_state.clone();
    let pending_slot_for_open = Arc::clone(&pending_slot);
    spawn_callback_server(
        app.clone(),
        listener,
        expected_state,
        verifier,
        pending_slot,
        shutdown_rx,
    );

    if let Err(error) = app.opener().open_url(&authorization_url, None::<&str>) {
        let mut guard = pending_slot_for_open.lock().await;
        if guard
            .as_ref()
            .is_some_and(|pending| pending.expected_state == expected_state_for_open)
        {
            if let Some(mut pending) = guard.take() {
                pending.cancel();
            }
        }
        log::warn!("Could not open system browser for Knovum Cloud sign-in: {error}");
        return Err(AppError::new(
            AppErrorCode::OperationFailed,
            format!("Could not open your browser automatically: {error}"),
        ));
    }
    Ok(CloudBrowserAuthStart { authorization_url })
}

pub(super) async fn complete_manual_code(app: &AppHandle, code: &str) -> AppResult<()> {
    let pending_slot = Arc::clone(&app.state::<CloudAccountState>().pending_browser_auth);
    let (expected_state, verifier) = {
        let guard = pending_slot.lock().await;
        let Some(pending) = guard.as_ref() else {
            return Err(AppError::invalid(
                "No browser sign-in flow is active. Start sign-in again.",
            ));
        };
        (
            pending.expected_state.clone(),
            pending.code_verifier.clone(),
        )
    };
    let session = super::client::exchange_auth_code(code, &verifier).await?;
    super::store_session(&session.access_token, &session.device_id)
        .await
        .map_err(AppError::internal)?;
    {
        let mut guard = pending_slot.lock().await;
        if guard
            .as_ref()
            .is_some_and(|pending| pending.expected_state == expected_state)
        {
            if let Some(mut pending) = guard.take() {
                pending.cancel();
            }
        }
    }
    Ok(())
}

fn spawn_callback_server(
    app: AppHandle,
    listener: TcpListener,
    expected_state: String,
    verifier: String,
    pending_slot: Arc<Mutex<Option<PendingBrowserAuth>>>,
    shutdown_rx: oneshot::Receiver<()>,
) {
    let (done_tx, done_rx) = oneshot::channel::<()>();
    let done_tx = Arc::new(Mutex::new(Some(done_tx)));
    let cleanup_slot = Arc::clone(&pending_slot);
    let cleanup_state = expected_state.clone();

    let router = Router::new().route(
        "/auth/callback",
        get(move |Query(query): Query<CallbackQuery>| {
            let app = app.clone();
            let expected_state = expected_state.clone();
            let verifier = verifier.clone();
            let pending_slot = Arc::clone(&pending_slot);
            let done_tx = Arc::clone(&done_tx);
            async move {
                let (Some(state), Some(code)) = (query.state.as_deref(), query.code.as_deref())
                else {
                    log::warn!("Knovum Cloud auth callback missing state or code parameter");
                    return Html(CALLBACK_ERROR_HTML);
                };
                if !states_match(&expected_state, state) {
                    log::warn!("Knovum Cloud auth callback state mismatch");
                    return Html(CALLBACK_ERROR_HTML);
                }
                let session = match super::client::exchange_auth_code(code, &verifier).await {
                    Ok(session) => session,
                    Err(error) => {
                        log::warn!("Knovum Cloud auth code exchange failed: {error}");
                        return Html(CALLBACK_ERROR_HTML);
                    }
                };
                if let Err(error) =
                    super::store_session(&session.access_token, &session.device_id).await
                {
                    log::warn!("Knovum Cloud session persistence failed: {error}");
                    return Html(CALLBACK_ERROR_HTML);
                }
                {
                    let mut guard = pending_slot.lock().await;
                    if guard
                        .as_ref()
                        .is_some_and(|pending| pending.expected_state == expected_state)
                    {
                        *guard = None;
                    }
                }
                super::emit_changed(&app);
                super::focus_main_window(&app);
                if let Some(tx) = done_tx.lock().await.take() {
                    let _ = tx.send(());
                }
                Html(CALLBACK_SUCCESS_HTML)
            }
        }),
    );

    tauri::async_runtime::spawn(async move {
        let server = axum::serve(listener, router).with_graceful_shutdown(async move {
            tokio::select! {
                _ = shutdown_rx => {}
                _ = done_rx => {}
                _ = tokio::time::sleep(AUTH_FLOW_TTL) => {}
            }
        });
        let _ = server.await;
        let mut guard = cleanup_slot.lock().await;
        if guard
            .as_ref()
            .is_some_and(|pending| pending.expected_state == cleanup_state)
        {
            *guard = None;
        }
    });
}

const CALLBACK_SUCCESS_HTML: &str = r#"<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Knovum Signed In</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#fafafa;color:#111}main{max-width:420px;padding:32px;background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:16px;text-align:center}h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#555;margin:0;line-height:1.5}</style>
</head><body><main><h1>Signed in to Knovum</h1><p>Your desktop session is now connected. You can close this tab and return to Knovum.</p></main></body></html>"#;

const CALLBACK_ERROR_HTML: &str = r#"<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Knovum Sign-In Failed</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#fafafa;color:#111}main{max-width:420px;padding:32px;background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:16px;text-align:center}h1{font-size:18px;margin:0 0 8px;color:#b91c1c}p{font-size:14px;color:#555;margin:0;line-height:1.5}</style>
</head><body><main><h1>Sign-in could not be completed</h1><p>Return to Knovum Desktop and try again.</p></main></body></html>"#;
