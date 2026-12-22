use serde::{Deserialize, Serialize};

use crate::contracts::{ExecutionCapability, ProviderId, RouteFallbackPolicy, TaskTarget};
use knovum_external_agents::{
    ExternalAgentCapability, ExternalAgentKind, ExternalAgentPermissionPolicy,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Envelope<T> {
    pub schema_version: u8,
    pub value: T,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AiSettings {
    pub connections: Vec<Connection>,
    pub desktop_agents: Vec<ExternalAgent>,
    pub defaults: Defaults,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(rename = "AiConnectionSettings")]
pub struct Connection {
    pub id: String,
    pub provider: ProviderId,
    pub base_url: String,
    pub models: Vec<Model>,
    pub name: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

const fn default_enabled() -> bool {
    true
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(rename = "AiModelDefinition")]
pub struct Model {
    pub id: String,
    pub model: String,
    pub capabilities: Vec<ExecutionCapability>,
    pub name: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(rename = "ExternalAgentSettings")]
pub struct ExternalAgent {
    pub kind: ExternalAgentKind,
    pub enabled: bool,
    #[serde(default)]
    pub capabilities: Vec<ExternalAgentCapability>,
    #[serde(default)]
    pub permission_policy: ExternalAgentPermissionPolicy,
    #[serde(default = "default_enabled")]
    pub downgrade_on_untrusted: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(rename = "AiRoutingDefaults")]
pub struct Defaults {
    pub default_target: Option<TaskTarget>,
    pub writing: Option<TaskTarget>,
    pub agent: Option<TaskTarget>,
    pub visual_understanding: Option<TaskTarget>,
    pub translation: Option<TaskTarget>,
    pub image_generation: Option<TaskTarget>,
    pub video_generation: Option<TaskTarget>,
    #[serde(default)]
    pub fallback_policy: RouteFallbackPolicy,
}

#[cfg(test)]
mod tests;

impl Defaults {
    pub fn target(&self, purpose: crate::contracts::RoutingPurpose) -> Option<TaskTarget> {
        use crate::contracts::RoutingPurpose;
        let override_target = match purpose {
            RoutingPurpose::Writing => self.writing.clone(),
            RoutingPurpose::Agent => self.agent.clone(),
            RoutingPurpose::VisualUnderstanding => self.visual_understanding.clone(),
            RoutingPurpose::Translation => self.translation.clone(),
            RoutingPurpose::ImageGeneration => self.image_generation.clone(),
            RoutingPurpose::VideoGeneration => self.video_generation.clone(),
        };
        override_target.or_else(|| self.default_target.clone())
    }
}
