//! The resolved target an execution runs against: which provider, model and
//! credentials, already filled in so an execution never resolves them again.

use serde::{Deserialize, Serialize};

use crate::contracts::{
    model_supports, ChatModelTrait, ExecutionCapability, ModelKind, PrivacyTier, ProviderId,
};
use knovum_foundation::app_error::AppResult;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ModelTargetSelection {
    Model {
        connection_id: String,
        model_id: String,
        temperature: f64,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ModelExecutionTarget {
    pub provider: String,
    pub model: String,
    pub base_url: String,
    pub temperature: f64,
    pub secret_key: String,
    #[serde(default)]
    pub kind: ModelKind,
    #[serde(default)]
    pub traits: Vec<ChatModelTrait>,
    #[serde(default)]
    pub privacy_tier: PrivacyTier,
}

impl ModelExecutionTarget {
    pub fn provider_id(&self) -> AppResult<ProviderId> {
        ProviderId::parse(&self.provider)
    }

    pub fn provider(&self) -> &str {
        &self.provider
    }

    pub fn model(&self) -> &str {
        &self.model
    }

    pub fn temperature(&self) -> Option<f64> {
        Some(self.temperature)
    }

    pub fn supports(&self, capability: ExecutionCapability) -> bool {
        model_supports(self.kind, &self.traits, capability)
    }
}
