pub(crate) use voice::load_voice;
pub(super) use voice::{admit, input_digest, DurationFit, VOICE_QUERY};
mod voice;
pub(crate) use request::{synthesis_params, SynthesisAttempt, Take};
mod request;
mod resources;
pub(in crate::spaces::speech_studio) use resources::synthesis_device_profile;
pub(crate) use resources::{prepare_synthesis, PreparedSynthesis};

use super::{
    cancellation,
    contracts::{parse_synthesis_config, GenerateSpeechProjectRequest, VoiceSynthesisConfig},
    run_start,
};
use crate::{
    ai::contracts::{execution_profile, runtime::RuntimeDeviceProfile},
    foundation::app_error::AppError,
    spaces::{db, runs::RunObservation},
};

pub(crate) const MOSS_NANO_MODEL_SPEC_ID: &str = "moss-tts-nano-100m-onnx-bundled-v2";

#[tauri::command]
pub async fn generate_speech_project(
    app: tauri::AppHandle,
    request: GenerateSpeechProjectRequest,
) -> Result<RunObservation, AppError> {
    let pool = db::pool(&app).await?;
    let (cancellation, _lease) = cancellation::acquire(&request.request_id)?;
    let digests = super::runtime_identity::resolve(
        &app,
        pool,
        &request.project_id,
        &request.request_id,
        &cancellation,
    )
    .await
    .map_err(|error| command_error(error, cancellation.is_cancelled()))?;
    if cancellation.is_cancelled() {
        return Err(AppError::cancelled("Speech preparation cancelled"));
    }
    let output = super::output_reservation::OutputContext::resolve(&app)?;
    let run = run_start::start(pool, request, &digests, &output).await?;
    if cancellation.is_cancelled() {
        cancellation::cancel_project_run(pool, &run.id).await?;
    }
    Ok(run)
}

#[tauri::command]
pub async fn cancel_speech_generation(
    app: tauri::AppHandle,
    job_id: String,
) -> Result<bool, AppError> {
    uuid::Uuid::parse_str(&job_id).map_err(|_| "Speech job identity is invalid")?;
    let preparing = cancellation::cancel(&job_id)?;
    let pool = db::pool(&app).await?;
    let running = cancellation::cancel_project_run(pool, &job_id).await?;
    Ok(preparing || running)
}

pub(crate) fn parse_config(value: &str) -> Result<VoiceSynthesisConfig, String> {
    parse_synthesis_config(&serde_json::from_str(value).map_err(db::json_error)?)
}

pub(crate) fn command_error(error: String, cancelled: bool) -> AppError {
    if cancelled {
        AppError::cancelled("Speech generation cancelled")
    } else {
        error.into()
    }
}

pub(super) fn moss_nano_device_profile() -> RuntimeDeviceProfile {
    let threads = std::thread::available_parallelism()
        .map(|count| count.get().min(4) as u8)
        .unwrap_or(1);
    RuntimeDeviceProfile {
        device: "cpu".into(),
        execution_profile_id: execution_profile::moss_nano(threads),
        cpu_threads: threads,
    }
}
