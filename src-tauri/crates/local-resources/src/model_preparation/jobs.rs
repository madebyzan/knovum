use super::{prepare_models, PreparedModels, PreparedVoiceModel, RESOURCE_PREPARATION_CANCELLED};
use crate::{
    models::catalog::ModelKind,
    preparation::{self as requests, PreparationRequest, ResourcePreparationTarget},
    preparation_progress::ResourcePreparationProgress,
};
use std::sync::Arc;

use knovum_foundation_core::app_paths::AppPaths;
use tokio_util::sync::CancellationToken;

pub async fn prepare_models_for_job(
    paths: Arc<dyn AppPaths>,
    target: ResourcePreparationTarget,
    job_id: &str,
    title: &str,
    business_cancellation: &CancellationToken,
    progress: &mut impl FnMut(ResourcePreparationProgress),
) -> Result<PreparedModels, String> {
    let kinds = target
        .models()
        .ok_or_else(|| "Resource preparation target does not contain models".to_string())?;
    let request = requests::begin(job_id, title, target)?;
    prepare_models_for_request(paths, kinds, request, business_cancellation, progress).await
}

/// Prepares the audio.cpp voice model a voice revision names by its stored specification.
pub async fn prepare_voice_for_job(
    paths: Arc<dyn AppPaths>,
    model_spec_id: &str,
    job_id: &str,
    title: &str,
    business_cancellation: &CancellationToken,
    progress: &mut impl FnMut(ResourcePreparationProgress),
) -> Result<PreparedVoiceModel, String> {
    let model = crate::model_catalog::LocalModelId::from_voice_spec(model_spec_id)?;
    let kinds = model
        .snapshot()
        .ok_or("Voice model is unavailable on this platform")?
        .models();
    let request = requests::begin(job_id, title, model.preparation())?;
    let models =
        prepare_models_for_request(paths, kinds, request, business_cancellation, progress).await?;
    PreparedVoiceModel::from_models(models, model)
}

pub(crate) async fn prepare_models_for_request(
    paths: Arc<dyn AppPaths>,
    kinds: &'static [ModelKind],
    request: PreparationRequest,
    business_cancellation: &CancellationToken,
    progress: &mut impl FnMut(ResourcePreparationProgress),
) -> Result<PreparedModels, String> {
    let prepared_models = {
        let mut observe = |update: ResourcePreparationProgress| {
            request.update(update.clone());
            progress(update);
        };
        tokio::select! {
            biased;
            _ = business_cancellation.cancelled() => {
                request.cancellation().cancel();
                Err(RESOURCE_PREPARATION_CANCELLED.to_string())
            }
            prepared_models = prepare_models(paths, kinds, request.cancellation(), &mut observe) => prepared_models,
        }
    };
    request.finish(prepared_models.as_ref().err())?;
    prepared_models
}
