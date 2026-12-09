use axum::{
    body::Body,
    http::{header, HeaderName, HeaderValue, StatusCode},
    response::Response,
};
use base64::Engine;
use ring::rand::{SecureRandom, SystemRandom};
use serde_json::json;

use super::protocol::{apply_no_store_headers, OAUTH_AUTHORIZE_WAIT_PATH};

pub(super) fn handoff_html(client_name: &str, request_id: &str, wait_token: &str) -> Response {
    let Ok(nonce) = random_nonce() else {
        return error_html(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Authorization unavailable",
            "System random generator is unavailable.",
        );
    };
    let escaped_name = escape_html(client_name);
    let payload = json!({ "requestId": request_id, "waitToken": wait_token }).to_string();
    let html = format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Continue in Knovum</title>
<style>
:root{{color-scheme:light dark;--bg:#fafafb;--card:#fff;--fg:#242529;--muted:#5b5d66;--border:rgba(36,37,41,.12);--accent:#2563eb}}
@media(prefers-color-scheme:dark){{:root{{--bg:#16171a;--card:#1e2024;--fg:#f4f4f6;--muted:#a1a4b0;--border:rgba(255,255,255,.12);--accent:#60a5fa}}}}
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}}
main{{width:min(420px,calc(100vw - 32px));padding:24px;border-radius:12px;background:var(--card);border:1px solid var(--border)}}
h1{{margin:0 0 8px;font-size:17px;font-weight:600;letter-spacing:-.012em}}
p{{margin:0;color:var(--muted);font-size:13px}}
.row{{margin-top:16px;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}}
.dot{{width:8px;height:8px;border-radius:999px;background:var(--accent);animation:p 1.4s ease-in-out infinite}}
@keyframes p{{0%,100%{{opacity:.35}}50%{{opacity:1}}}}
</style>
</head>
<body>
<main>
  <h1>Approve {escaped_name} in Knovum</h1>
  <p id="msg">Review and confirm access permissions in the Knovum desktop window. This page will redirect automatically once you decide.</p>
  <div class="row" id="status"><span class="dot"></span><span>Waiting for your confirmation…</span></div>
</main>
<script nonce="{nonce}">
(async()=>{{
  const body={payload};
  const msg=document.getElementById("msg");
  const st=document.getElementById("status");
  while(true){{
    try{{
      const r=await fetch("{OAUTH_AUTHORIZE_WAIT_PATH}",{{method:"POST",headers:{{"Content-Type":"application/json"}},body:JSON.stringify(body),cache:"no-store"}});
      if(!r.ok)break;
      const d=await r.json();
      if(d.status==="complete"&&typeof d.redirectUrl==="string"){{window.location.replace(d.redirectUrl);return;}}
      if(d.status==="pending")continue;
      break;
    }}catch(_){{break;}}
  }}
  if(st)st.remove();
  if(msg)msg.textContent="This authorization request has expired or was cancelled. You can close this tab and try again.";
}})();
</script>
</body>
</html>"#
    );
    let csp = format!(
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-{nonce}'; \
         connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
    );
    html_response(StatusCode::OK, html, &csp)
}

pub(super) fn error_html(status: StatusCode, title: &str, detail: &str) -> Response {
    let html = format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>{}</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;font:14px/1.5 system-ui,-apple-system,sans-serif;background:#fafafb;color:#242529}}main{{max-width:420px;padding:24px;border-radius:12px;background:#fff;border:1px solid rgba(36,37,41,.12)}}h1{{margin:0 0 8px;font-size:17px}}p{{margin:0;color:#5b5d66;font-size:13px}}</style>
</head>
<body><main><h1>{}</h1><p>{}</p></main></body>
</html>"#,
        escape_html(title),
        escape_html(title),
        escape_html(detail),
    );
    html_response(
        status,
        html,
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    )
}

fn html_response(status: StatusCode, html: String, csp: &str) -> Response {
    let mut response = Response::new(Body::from(html));
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    if let Ok(value) = HeaderValue::from_str(csp) {
        headers.insert(HeaderName::from_static("content-security-policy"), value);
    }
    apply_no_store_headers(&mut response);
    response
}

fn random_nonce() -> Result<String, &'static str> {
    let mut bytes = [0u8; 16];
    SystemRandom::new()
        .fill(&mut bytes)
        .map_err(|_| "gateway-random-unavailable")?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            other => out.push(other),
        }
    }
    out
}
