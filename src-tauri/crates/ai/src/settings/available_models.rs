use crate::AiRuntime;
use serde::Serialize;

use super::contracts::AiSettings;
use crate::{
    contracts::{
        model_supports, ChatModelTrait, ExecutionCapability, ModelKind, ProviderId, RoutingPurpose,
        TaskTarget,
    },
    models::spec::{self, ImageModelSpec, ModelSpecProvenance, VideoModelSpec},
};
use knovum_foundation::app_error::{AppErrorCode, AppResult};

const ALL_PURPOSES: [RoutingPurpose; 6] = [
    RoutingPurpose::Writing,
    RoutingPurpose::Agent,
    RoutingPurpose::VisualUnderstanding,
    RoutingPurpose::Translation,
    RoutingPurpose::ImageGeneration,
    RoutingPurpose::VideoGeneration,
];

/// Secret-free projection of a configured AI model, its species/traits, routing defaults, and
/// execution spec so Built-in Agent and authorized External Agents can select the right model.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableAiModel {
    pub connection_id: String,
    pub connection_name: String,
    pub model_id: String,
    pub name: String,
    pub model: String,
    pub provider: ProviderId,
    pub kind: ModelKind,
    pub traits: Vec<ChatModelTrait>,
    pub default_for: Vec<RoutingPurpose>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<ImageModelSpec>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video: Option<VideoModelSpec>,
    pub provenance: ModelSpecProvenance,
}

pub fn list_available_models(
    app: &AiRuntime,
    capability: Option<ExecutionCapability>,
) -> AppResult<Vec<AvailableAiModel>> {
    match super::load(app) {
        Ok(settings) => Ok(project(&settings, capability)),
        Err(error) if error.code == AppErrorCode::NotConfigured => Ok(Vec::new()),
        Err(error) => Err(error),
    }
}

pub fn project(
    settings: &AiSettings,
    capability: Option<ExecutionCapability>,
) -> Vec<AvailableAiModel> {
    let mut models = Vec::new();
    for connection in &settings.connections {
        if !connection.enabled {
            continue;
        }
        for model in &connection.models {
            if let Some(required) = capability {
                if !model_supports(model.kind, &model.traits, required) {
                    continue;
                }
            }
            let default_for = ALL_PURPOSES
                .into_iter()
                .filter(|purpose| {
                    model_supports(model.kind, &model.traits, purpose.execution_capability())
                        && matches!(
                            settings.defaults.target(*purpose),
                            Some(TaskTarget::Model {
                                ref connection_id,
                                ref model_id,
                            }) if connection_id == &connection.id && model_id == &model.id
                        )
                })
                .collect();
            let resolved = spec::resolve(&connection.provider, &model.model);
            let image = (model.kind == ModelKind::Image)
                .then_some(resolved.image)
                .flatten();
            let video = (model.kind == ModelKind::Video)
                .then_some(resolved.video)
                .flatten();
            models.push(AvailableAiModel {
                connection_id: connection.id.clone(),
                connection_name: connection.name.clone(),
                model_id: model.id.clone(),
                name: model.name.clone(),
                model: model.model.clone(),
                provider: connection.provider.clone(),
                kind: model.kind,
                traits: model.traits.clone(),
                default_for,
                image,
                video,
                provenance: resolved.provenance,
            });
        }
    }
    models
}
