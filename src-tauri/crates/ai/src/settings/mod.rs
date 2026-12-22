use crate::AiRuntime;

mod available_models;
pub mod contracts;
pub mod routing;
mod validation;
pub use available_models::list_available_models;

pub use contracts::AiSettings;
use contracts::Envelope;

use crate::{
    contracts::{
        model_supports, ExecutionCapability, ModelExecutionTarget, ModelTargetSelection,
        PrivacyTier, TaskExecutionTarget, TaskTargetSelection,
    },
    registry,
};
use knovum_external_agents::{
    AgentApprovalMode, ApprovalPolicy, ArtifactDeliverable, ExternalAgentKind,
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

const AI_SETTINGS_KEY: &str = "ai.models";
pub const SETTINGS_SCHEMA_VERSION: u8 = 1;

pub fn validate_model_settings(settings: AiSettings) -> AppResult<()> {
    validation::validate(&settings)
}

pub fn resolve(
    app: &AiRuntime,
    selection: ModelTargetSelection,
    capability: ExecutionCapability,
) -> AppResult<ModelExecutionTarget> {
    let ModelTargetSelection::Model { temperature, .. } = &selection;
    if !temperature.is_finite() || !(0.0..=2.0).contains(temperature) {
        return Err(AppError::invalid("AI temperature must be between 0 and 2"));
    }
    let settings = load(app)?;
    match selection {
        ModelTargetSelection::Model {
            connection_id,
            model_id,
            temperature,
        } => resolve_model(settings, &connection_id, &model_id, temperature, capability),
    }
}

/// Resolves a model target for the Built-in Agent (`deepagents`): requires a `chat` model with
/// the `tools` trait on a provider speaking a supported chat wire protocol.
pub fn resolve_builtin_agent(
    app: &AiRuntime,
    selection: ModelTargetSelection,
    capability: ExecutionCapability,
) -> AppResult<ModelExecutionTarget> {
    resolve_builtin_agent_with_privacy(app, selection, capability, PrivacyTier::Standard)
}

/// Resolves a Built-in Agent model target while enforcing the Space's `PrivacyTier`.
pub fn resolve_builtin_agent_with_privacy(
    app: &AiRuntime,
    selection: ModelTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<ModelExecutionTarget> {
    let ModelTargetSelection::Model {
        connection_id,
        model_id,
        temperature,
    } = selection;
    if !temperature.is_finite() || !(0.0..=2.0).contains(&temperature) {
        return Err(AppError::invalid(
            "Model temperature must be between 0 and 2",
        ));
    }
    let settings = load(app)?;
    let mut target = resolve_model(settings, &connection_id, &model_id, temperature, capability)?;
    target.privacy_tier = privacy_tier;
    if privacy_tier == PrivacyTier::LocalOnly
        && !crate::transport::is_loopback_endpoint(&target.base_url)
    {
        return Err(AppError::invalid(
            "Local-only privacy tier forbids non-loopback AI endpoints",
        ));
    }
    if !target.supports(ExecutionCapability::ToolCalling) {
        return Err(AppError::invalid(
            "Model must support tool calling to run the Built-in Agent",
        ));
    }
    if registry::chat_protocol(&target.provider).is_none() {
        return Err(AppError::invalid(
            "The configured provider cannot run the Built-in Agent",
        ));
    }
    Ok(target)
}

pub fn builtin_agent_approval_mode(app: &AiRuntime) -> AgentApprovalMode {
    load(app)
        .map(|settings| settings.builtin_agent.approval_mode)
        .unwrap_or_default()
}

pub fn default_selection(
    app: &AiRuntime,
    purpose: crate::contracts::RoutingPurpose,
) -> AppResult<TaskTargetSelection> {
    load(app)?
        .defaults
        .target(purpose)
        .map(|target| target.with_temperature(0.2))
        .ok_or_else(|| {
            AppError::not_configured(format!(
                "No AI execution method is selected for {:?}",
                purpose
            ))
        })
}

pub fn resolve_task(
    app: &AiRuntime,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
) -> AppResult<TaskExecutionTarget> {
    resolve_task_with_privacy(app, selection, capability, PrivacyTier::Standard)
}

pub fn resolve_task_with_privacy(
    app: &AiRuntime,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<TaskExecutionTarget> {
    let settings = load(app)?;
    routing::resolve_policy_target(&settings, selection, capability, privacy_tier)
}

pub fn resolve_task_candidates(
    app: &AiRuntime,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<Vec<TaskExecutionTarget>> {
    let settings = load(app)?;
    routing::resolve_policy_candidates(&settings, selection, capability, privacy_tier)
}

pub async fn ready_task(
    app: &AiRuntime,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
) -> AppResult<TaskExecutionTarget> {
    ready_task_with_privacy(app, selection, capability, PrivacyTier::Standard).await
}

pub async fn ready_task_with_privacy(
    app: &AiRuntime,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<TaskExecutionTarget> {
    let target = resolve_task_with_privacy(app, selection, capability, privacy_tier)?;
    if let TaskExecutionTarget::Model(model) = &target {
        crate::transport::SecurityContext::from_target(model).await?;
    }
    Ok(target)
}

pub fn resolve_task_settings(
    settings: AiSettings,
    selection: TaskTargetSelection,
    capability: ExecutionCapability,
) -> AppResult<TaskExecutionTarget> {
    match selection {
        TaskTargetSelection::Model {
            connection_id,
            model_id,
            temperature,
        } => {
            if !temperature.is_finite() || !(0.0..=2.0).contains(&temperature) {
                return Err(AppError::invalid("AI temperature must be between 0 and 2"));
            }
            resolve_model(settings, &connection_id, &model_id, temperature, capability)
                .map(TaskExecutionTarget::Model)
        }
        TaskTargetSelection::Agent { runtime_kind } => {
            ensure_enabled(&settings, &runtime_kind)?;
            if let Some(required) = required_agent_deliverable(capability) {
                ensure_agent_deliverable(&settings, &runtime_kind, required)?;
            }
            Ok(TaskExecutionTarget::Agent { runtime_kind })
        }
    }
}

pub fn ensure_agent_enabled(app: &AiRuntime, kind: &ExternalAgentKind) -> AppResult<()> {
    ensure_enabled(&load(app)?, kind)
}

pub fn external_agent_policy(
    app: &AiRuntime,
    kind: &ExternalAgentKind,
) -> AppResult<ApprovalPolicy> {
    let settings = load(app)?;
    let agent = settings
        .desktop_agents
        .iter()
        .find(|candidate| &candidate.kind == kind && candidate.enabled)
        .ok_or_else(|| {
            AppError::new(
                AppErrorCode::AgentUnavailable,
                "Desktop Agent is not enabled",
            )
        })?;
    let label = knovum_external_agents::registry::descriptors()
        .into_iter()
        .find(|desc| &desc.kind == kind)
        .map(|desc| desc.display_name)
        .unwrap_or_else(|| kind.as_str().to_owned());
    Ok(ApprovalPolicy::new(agent.approval_mode).with_agent_label(label))
}

fn ensure_enabled(settings: &AiSettings, kind: &ExternalAgentKind) -> AppResult<()> {
    settings
        .desktop_agents
        .iter()
        .any(|agent| &agent.kind == kind && agent.enabled)
        .then_some(())
        .ok_or_else(|| {
            AppError::new(
                AppErrorCode::AgentUnavailable,
                "Desktop Agent is not enabled",
            )
        })
}

fn ensure_agent_deliverable(
    settings: &AiSettings,
    kind: &ExternalAgentKind,
    required: ArtifactDeliverable,
) -> AppResult<()> {
    settings
        .desktop_agents
        .iter()
        .any(|agent| &agent.kind == kind && agent.enabled && agent.deliverables.contains(&required))
        .then_some(())
        .ok_or_else(|| {
            AppError::capability_not_supported(
                kind.as_str(),
                match required {
                    ArtifactDeliverable::Image => "image artifact delivery",
                    ArtifactDeliverable::Video => "video artifact delivery",
                },
            )
        })
}

fn required_agent_deliverable(capability: ExecutionCapability) -> Option<ArtifactDeliverable> {
    match capability {
        ExecutionCapability::ImageGeneration => Some(ArtifactDeliverable::Image),
        ExecutionCapability::VideoGeneration => Some(ArtifactDeliverable::Video),
        _ => None,
    }
}

pub fn load_connection(app: &AiRuntime, connection_id: &str) -> AppResult<contracts::Connection> {
    load(app)?
        .connections
        .into_iter()
        .find(|connection| connection.id == connection_id)
        .ok_or_else(|| AppError::invalid("AI connection does not exist"))
}

pub fn load(app: &AiRuntime) -> AppResult<AiSettings> {
    let raw = app
        .settings()
        .get_json(AI_SETTINGS_KEY)
        .map_err(AppError::internal)?
        .ok_or_else(|| AppError::not_configured("AI execution settings are not configured"))?;
    let envelope: Envelope<AiSettings> = serde_json::from_value(raw).map_err(|error| {
        AppError::invalid(format!("AI execution settings are invalid: {error}"))
    })?;
    if envelope.schema_version != SETTINGS_SCHEMA_VERSION {
        return Err(AppError::invalid(
            "AI execution settings schema is unsupported (requires schemaVersion 1)",
        ));
    }
    validation::validate(&envelope.value)?;
    Ok(envelope.value)
}

fn resolve_model(
    settings: AiSettings,
    connection_id: &str,
    model_id: &str,
    temperature: f64,
    capability: ExecutionCapability,
) -> AppResult<ModelExecutionTarget> {
    let connection = settings
        .connections
        .into_iter()
        .find(|connection| connection.id == connection_id)
        .ok_or_else(|| AppError::invalid("AI connection does not exist"))?;
    if !connection.enabled {
        return Err(AppError::invalid("AI connection is disabled"));
    }
    let model = connection
        .models
        .into_iter()
        .find(|model| model.id == model_id)
        .ok_or_else(|| AppError::invalid("AI model does not exist"))?;
    if !model_supports(model.kind, &model.traits, capability) {
        return Err(AppError::capability_not_supported(
            connection.provider.as_str(),
            "requested action",
        ));
    }
    Ok(ModelExecutionTarget {
        provider: connection.provider.as_str().to_owned(),
        model: model.model,
        kind: model.kind,
        traits: model.traits,
        base_url: connection.base_url,
        temperature,
        secret_key: format!("integrations.ai.connections.{connection_id}.api-key"),
        privacy_tier: PrivacyTier::Standard,
    })
}

#[cfg(test)]
mod tests;
