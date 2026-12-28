mod client;
pub mod media_base64;
pub mod media_url;
pub mod response;
mod security;

pub use client::{http_client, streaming_http_client};
pub(crate) use security::resolve_provider_secret;
pub use security::SecurityContext;
pub use security::{
    endpoint_with_suffix, is_loopback_endpoint, is_loopback_url, validate_endpoint,
    validate_provider_endpoint,
};

#[cfg(test)]
mod tests;
