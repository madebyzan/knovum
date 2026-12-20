use axum::{
    http::{header, HeaderMap, HeaderName, StatusCode},
    response::Html,
};

pub(super) type CallbackResponse = (StatusCode, [(HeaderName, &'static str); 1], Html<String>);

const CALLBACK_CSP: &str = "default-src 'none'; style-src 'unsafe-inline'";

pub(super) fn query_parameter(query: &str, name: &str) -> Option<String> {
    url::form_urlencoded::parse(query.as_bytes())
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

/// Why the provider turned the authorization down, if it did. OAuth reports a refusal by
/// redirecting back with an `error` parameter rather than a code.
pub(super) fn denial(query: &str) -> Option<String> {
    let error = query_parameter(query, "error")?;
    Some(query_parameter(query, "error_description").unwrap_or(error))
}

pub(super) fn is_valid_request(
    headers: &HeaderMap,
    query: &str,
    expected_host: Option<&str>,
    expected_state: Option<&str>,
) -> bool {
    let host_ok = expected_host.is_some_and(|expected| {
        headers
            .get(header::HOST)
            .and_then(|value| value.to_str().ok())
            == Some(expected)
    });
    let origin_ok = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .is_none_or(|origin| origin.is_empty() || origin == "null");
    let state_ok = expected_state
        .is_none_or(|expected| query_parameter(query, "state").as_deref() == Some(expected));
    host_ok && origin_ok && state_ok
}

pub(super) fn invalid_request_page() -> CallbackResponse {
    html_response(
        StatusCode::BAD_REQUEST,
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\
         <title>Knovum</title></head><body><p>Invalid authorization callback.</p></body></html>"
            .to_owned(),
    )
}

/// What the browser shows when it comes back. The page states the outcome and never runs
/// untrusted content or scripts.
pub(super) fn callback_page(denial: Option<String>) -> CallbackResponse {
    let (title, explanation) = match &denial {
        Some(reason) => ("Authorization was declined", escape_html(reason)),
        None => (
            "Authorization complete",
            "Knovum is finishing the connection.".to_owned(),
        ),
    };
    html_response(
        StatusCode::OK,
        format!(
            "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\
             <title>Knovum</title><style>body{{font:15px -apple-system,BlinkMacSystemFont,\
             'Segoe UI',system-ui,sans-serif;color:#1c1c1e;background:#fff;margin:0;display:flex;\
             min-height:100vh;align-items:center;justify-content:center}}main{{text-align:center;\
             padding:24px}}h1{{font-size:17px;font-weight:600;margin:0 0 8px}}p{{margin:0;color:#6b6b70}}\
             </style></head><body><main><h1>{title}</h1><p>{explanation}</p>\
             <p>You can close this tab and return to Knovum.</p></main></body></html>"
        ),
    )
}

fn html_response(status: StatusCode, html: String) -> CallbackResponse {
    (
        status,
        [(header::CONTENT_SECURITY_POLICY, CALLBACK_CSP)],
        Html(html),
    )
}

fn escape_html(raw: &str) -> String {
    let mut escaped = String::with_capacity(raw.len());
    for ch in raw.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}
