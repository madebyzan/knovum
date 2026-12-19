use serde::Serialize;
use tauri::{AppHandle, Runtime};

use super::contracts::AiSettings;
use crate::ai::{
    contracts::TaskTarget,
    contracts::{ExecutionCapability, ProviderKind, RoutingPurpose},
    models::spec::{self, ImageModelSpec, ModelSpecProvenance, VideoModelSpec},
};
use crate::foundation::app_error::AppResult;

const ALL_PURPOSES: [RoutingPurpose; 6] = [
    RoutingPurpose::Writing,
    RoutingPurpose::Agent,
    RoutingPurpose::VisualUnderstanding,
    RoutingPurpose::Translation,
    RoutingPurpose::ImageGeneration,
    RoutingPurpose::VideoGeneration,
];

/// Secret-free projection of a configured AI model, its routing defaults, and its
/// execution spec so Builtin Agent and authorized External Agents can select the
/// right model for a task.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableAiModel {
    pub connection_id: String,
    pub connection_name: String,
    pub model_id: String,
    pub name: String,
    pub model: String,
    pub provider: ProviderKind,
    pub capabilities: Vec<ExecutionCapability>,
    pub default_for: Vec<RoutingPurpose>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<ImageModelSpec>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video: Option<VideoModelSpec>,
    pub provenance: ModelSpecProvenance,
}

pub fn list_available_models<R: Runtime>(
    app: &AppHandle<R>,
    capability: Option<ExecutionCapability>,
) -> AppResult<Vec<AvailableAiModel>> {
    match super::load(app) {
        Ok(settings) => Ok(project(&settings, capability)),
        Err(error) if error.code == crate::foundation::app_error::AppErrorCode::NotConfigured => {
            Ok(Vec::new())
        }
        Err(error) => Err(error),
    }
}

pub(crate) fn project(
    settings: &AiSettings,
    capability: Option<ExecutionCapability>,
) -> Vec<AvailableAiModel> {
    let mut models = Vec::new();
    for connection in &settings.connections {
        for model in &connection.models {
            if let Some(required) = capability {
                if !model.capabilities.contains(&required) {
                    continue;
                }
            }
            let default_for = ALL_PURPOSES
                .into_iter()
                .filter(|purpose| {
                    model.capabilities.contains(&purpose.execution_capability())
                        && matches!(
                            settings.defaults.target(*purpose),
                            Some(TaskTarget::Model {
                                ref connection_id,
                                ref model_id,
                            }) if connection_id == &connection.id && model_id == &model.id
                        )
                })
                .collect();
            let resolved = spec::resolve(connection.provider, &model.model);
            let image = model
                .capabilities
                .contains(&ExecutionCapability::ImageGeneration)
                .then_some(resolved.image)
                .flatten();
            let video = model
                .capabilities
                .contains(&ExecutionCapability::VideoGeneration)
                .then_some(resolved.video)
                .flatten();
            models.push(AvailableAiModel {
                connection_id: connection.id.clone(),
                connection_name: connection.name.clone(),
                model_id: model.id.clone(),
                name: model.name.clone(),
                model: model.model.clone(),
                provider: connection.provider,
                capabilities: model.capabilities.clone(),
                default_for,
                image,
                video,
                provenance: resolved.provenance,
            });
        }
    }
    models
}
