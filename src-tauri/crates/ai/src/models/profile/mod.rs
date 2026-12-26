//! Model token-limit profile resolved exclusively from Knovum Cloud's signed registry catalog.
//!
//! `max_input_tokens` is the advertised context window and `max_output_tokens` is the advertised
//! output limit; the Agent harness reserves output and headroom itself. Unlisted models keep
//! unknown limits (`None`), which is valid: the harness compacts when the provider reports a
//! context overflow.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ModelProfile {
    pub max_input_tokens: Option<u32>,
    pub max_output_tokens: Option<u32>,
}

pub fn resolve(provider: &str, model: &str) -> ModelProfile {
    crate::models::spec::catalog::profile(provider, model).unwrap_or_default()
}

#[cfg(test)]
mod tests;
