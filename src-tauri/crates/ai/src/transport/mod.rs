mod client;
pub mod response;
mod security;

pub use client::{http_client, streaming_http_client};
pub use security::SecurityContext;
pub use security::{
    endpoint_with_suffix, is_loopback_endpoint, is_loopback_url, validate_endpoint,
};

#[cfg(test)]
mod tests;
