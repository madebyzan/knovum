use std::collections::HashSet;

use crate::{
    contracts::{ExecutionCapability, ProviderId, RouteFallbackPolicy, RoutingPurpose, TaskTarget},
    registry,
};
use knovum_external_agents::ExternalAgentCapability;
use knovum_foundation::app_error::{AppError, AppResult};

use super::contracts::AiSettings;

pub(super) fn validate(settings: &AiSettings) -> AppResult<()> {
    let mut connection_ids = HashSet::new();
    for connection in &settings.connections {
        if connection.id.trim().is_empty()
            || connection.name.trim().is_empty()
            || connection.base_url.trim().is_empty()
            || !connection_ids.insert(connection.id.as_str())
        {
            return Err(AppError::invalid("AI connection settings are invalid"));
        }
        ProviderId::parse(&connection.provider)?;
        crate::transport::validate_endpoint(&connection.base_url)?;
        let allowed_capabilities = registry::capabilities(&connection.provider);
        let mut model_ids = HashSet::new();
        let mut provider_model_ids = HashSet::new();
        for model in &connection.models {
            if model.id.trim().is_empty()
                || model.name.trim().is_empty()
                || model.model.trim().is_empty()
                || model.capabilities.is_empty()
                || !model_ids.insert(model.id.as_str())
                || !provider_model_ids.insert(model.model.as_str())
                || model.capabilities.iter().collect::<HashSet<_>>().len()
                    != model.capabilities.len()
                || model
                    .capabilities
                    .iter()
                    .any(|capability| !allowed_capabilities.contains(capability))
            {
                return Err(AppError::invalid("AI model settings are invalid"));
            }
            if model
                .capabilities
                .contains(&ExecutionCapability::ToolCalling)
                && !model
                    .capabilities
                    .contains(&ExecutionCapability::TextGeneration)
            {
                return Err(AppError::invalid(
                    "Models with tool-calling capability must also support text generation",
                ));
            }
        }
    }

    let mut agent_kinds = HashSet::new();
    for agent in &settings.desktop_agents {
        if !agent_kinds.insert(agent.kind.as_str())
            || agent.capabilities.iter().collect::<HashSet<_>>().len() != agent.capabilities.len()
        {
            return Err(AppError::invalid("Desktop Agent settings are invalid"));
        }
    }

    validate_defaults(settings)
}

fn validate_defaults(settings: &AiSettings) -> AppResult<()> {
    validate_default(settings, settings.defaults.default_target.as_ref(), None)?;
    validate_default(
        settings,
        settings.defaults.writing.as_ref(),
        Some(RoutingPurpose::Writing),
    )?;
    validate_default(
        settings,
        settings.defaults.agent.as_ref(),
        Some(RoutingPurpose::Agent),
    )?;
    validate_default(
        settings,
        settings.defaults.translation.as_ref(),
        Some(RoutingPurpose::Translation),
    )?;
    validate_default(
        settings,
        settings.defaults.visual_understanding.as_ref(),
        Some(RoutingPurpose::VisualUnderstanding),
    )?;
    validate_default(
        settings,
        settings.defaults.image_generation.as_ref(),
        Some(RoutingPurpose::ImageGeneration),
    )?;
    validate_default(
        settings,
        settings.defaults.video_generation.as_ref(),
        Some(RoutingPurpose::VideoGeneration),
    )?;
    if let RouteFallbackPolicy::OrderedChain { chain } = &settings.defaults.fallback_policy {
        for fallback in chain {
            validate_default(settings, Some(fallback), None)?;
        }
    }
    Ok(())
}

fn validate_default(
    settings: &AiSettings,
    target: Option<&TaskTarget>,
    purpose: Option<RoutingPurpose>,
) -> AppResult<()> {
    let Some(target) = target else {
        return Ok(());
    };
    if let TaskTarget::Agent { runtime_kind } = target {
        super::ensure_enabled(settings, runtime_kind)?;
        if let Some(required) = purpose.and_then(required_agent_capability) {
            super::ensure_agent_capability(settings, runtime_kind, required)?;
        }
        return Ok(());
    }
    let TaskTarget::Model {
        connection_id,
        model_id,
    } = target
    else {
        unreachable!()
    };
    let connection = settings
        .connections
        .iter()
        .find(|candidate| candidate.id == *connection_id && candidate.enabled);
    let model = connection.and_then(|conn| conn.models.iter().find(|model| model.id == *model_id));
    let valid = model.is_some_and(|model| {
        purpose.is_none_or(|purpose| {
            model.capabilities.contains(&purpose.execution_capability())
                && (purpose != RoutingPurpose::Agent
                    || (model
                        .capabilities
                        .contains(&ExecutionCapability::TextGeneration)
                        && connection
                            .is_some_and(|conn| registry::chat_protocol(&conn.provider).is_some())))
        })
    });
    if !valid {
        return Err(AppError::invalid("AI default references an invalid model"));
    }
    Ok(())
}

fn required_agent_capability(purpose: RoutingPurpose) -> Option<ExternalAgentCapability> {
    match purpose {
        RoutingPurpose::ImageGeneration => Some(ExternalAgentCapability::ImageGeneration),
        RoutingPurpose::VideoGeneration => Some(ExternalAgentCapability::VideoGeneration),
        RoutingPurpose::Writing
        | RoutingPurpose::Agent
        | RoutingPurpose::Translation
        | RoutingPurpose::VisualUnderstanding => None,
    }
}
