use std::collections::HashSet;

use crate::{
    contracts::{
        model_supports, ModelKind, ProviderId, RouteFallbackPolicy, RoutingPurpose, TaskTarget,
    },
    registry,
};
use knovum_external_agents::ArtifactDeliverable;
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
        let declared_kinds = registry::declared_model_kinds(&connection.provider);
        let mut model_ids = HashSet::new();
        let mut provider_model_ids = HashSet::new();
        for model in &connection.models {
            if model.id.trim().is_empty()
                || model.name.trim().is_empty()
                || model.model.trim().is_empty()
                || !model_ids.insert(model.id.as_str())
                || !provider_model_ids.insert(model.model.as_str())
                || declared_kinds
                    .as_ref()
                    .is_some_and(|allowed| !allowed.contains(&model.kind))
                || model.traits.iter().collect::<HashSet<_>>().len() != model.traits.len()
            {
                return Err(AppError::invalid("AI model settings are invalid"));
            }
            if model.kind != ModelKind::Chat && !model.traits.is_empty() {
                return Err(AppError::invalid(
                    "Only chat models may declare vision, tools, or reasoning traits",
                ));
            }
        }
    }

    let mut agent_kinds = HashSet::new();
    for agent in &settings.desktop_agents {
        if !agent_kinds.insert(agent.kind.as_str())
            || agent.deliverables.iter().collect::<HashSet<_>>().len() != agent.deliverables.len()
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
        if let Some(required) = purpose.and_then(required_agent_deliverable) {
            super::ensure_agent_deliverable(settings, runtime_kind, required)?;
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
            model_supports(model.kind, &model.traits, purpose.execution_capability())
                && (purpose != RoutingPurpose::Agent
                    || connection
                        .is_some_and(|conn| registry::chat_protocol(&conn.provider).is_some()))
        })
    });
    if !valid {
        return Err(AppError::invalid("AI default references an invalid model"));
    }
    Ok(())
}

fn required_agent_deliverable(purpose: RoutingPurpose) -> Option<ArtifactDeliverable> {
    match purpose {
        RoutingPurpose::ImageGeneration => Some(ArtifactDeliverable::Image),
        RoutingPurpose::VideoGeneration => Some(ArtifactDeliverable::Video),
        RoutingPurpose::Writing
        | RoutingPurpose::Agent
        | RoutingPurpose::Translation
        | RoutingPurpose::VisualUnderstanding => None,
    }
}
