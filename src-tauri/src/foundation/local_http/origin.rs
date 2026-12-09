use axum::{
    body::Body,
    http::{header, HeaderName, HeaderValue, Request, StatusCode},
    response::Response,
};

const EXTENSION_SCHEMES: &[&str] = &[
    "chrome-extension://",
    "moz-extension://",
    "safari-web-extension://",
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum OriginPolicy<'a> {
    /// Rejects every request carrying an `Origin` header (prevents browser CSRF / DNS rebinding).
    DenyAll,
    /// Allows non-browser requests (no `Origin` header) and browser requests whose `Origin`
    /// exactly matches a single trusted origin (e.g. same-origin loopback handoff polling).
    AllowExact(&'a str),
    /// Allows non-browser requests (no `Origin` header) and browser extension requests whose
    /// `Origin` exactly matches `<scheme>://<allowed_id>` for a configured extension ID.
    AllowExtensionIds(&'a [String]),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum OriginVerdict {
    Allowed { cors_origin: Option<String> },
    Rejected,
}

pub(crate) fn check_origin(request: &Request<Body>, policy: &OriginPolicy<'_>) -> OriginVerdict {
    let Some(raw) = request.headers().get(header::ORIGIN) else {
        return OriginVerdict::Allowed { cors_origin: None };
    };
    let Ok(origin) = raw.to_str() else {
        return OriginVerdict::Rejected;
    };
    match policy {
        OriginPolicy::DenyAll => OriginVerdict::Rejected,
        OriginPolicy::AllowExact(expected) => {
            if origin == *expected {
                OriginVerdict::Allowed {
                    cors_origin: Some(origin.to_owned()),
                }
            } else {
                OriginVerdict::Rejected
            }
        }
        OriginPolicy::AllowExtensionIds(allowed_ids) => {
            if is_allowed_extension_origin(origin, allowed_ids) {
                OriginVerdict::Allowed {
                    cors_origin: Some(origin.to_owned()),
                }
            } else {
                OriginVerdict::Rejected
            }
        }
    }
}

fn is_allowed_extension_origin(origin: &str, allowed_ids: &[String]) -> bool {
    for scheme in EXTENSION_SCHEMES {
        let Some(extension_id) = origin.strip_prefix(scheme) else {
            continue;
        };
        if extension_id.is_empty()
            || extension_id.contains('/')
            || extension_id.contains('?')
            || extension_id.contains('#')
        {
            return false;
        }
        return allowed_ids
            .iter()
            .any(|candidate| candidate.eq_ignore_ascii_case(extension_id));
    }
    false
}

pub(crate) fn preflight_response(cors_origin: Option<&str>) -> Response {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::NO_CONTENT;
    if let Some(origin) = cors_origin {
        apply_cors_headers(&mut response, origin);
    }
    response
}

pub(crate) fn apply_cors_headers(response: &mut Response, origin: &str) {
    let Ok(origin_value) = HeaderValue::from_str(origin) else {
        return;
    };
    let headers = response.headers_mut();
    headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin_value);
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, OPTIONS"),
    );
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Authorization, Content-Type, Idempotency-Key"),
    );
    headers.insert(
        HeaderName::from_static("access-control-allow-private-network"),
        HeaderValue::from_static("true"),
    );
    headers.insert(
        header::ACCESS_CONTROL_MAX_AGE,
        HeaderValue::from_static("600"),
    );
}
