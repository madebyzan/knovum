use tauri::Runtime;
use tokio_util::sync::CancellationToken;

use knovum_ai::{
    contracts::runtime::RuntimeDeviceProfile,
    local_runtime::{admission::Priority, compute_budget::ComputeBudget, speech},
};
use knovum_inference_contracts::speech_wire::{
    AsrProfile, AudioFileReference, InferenceRequestIdentity, LanguagePolicy,
    SpeechTranscribeParams, SpeechTranscriptArtifact,
};
use knovum_local_resources::model_preparation;

const MIN_SPEECH_PERCENT: u64 = 60;
const MAX_TEXT_DISTANCE_PERCENT: usize = 20;
const MAX_MATCH_CHARACTERS: usize = 3_000;
/// A voice reference is a five to thirty second clip, so transcribing it is short work once the
/// model is loaded. Reaching that loaded state is bounded by the worker's own startup budget.
const VALIDATION_BUDGET_MS: u64 = 120_000;

pub(crate) async fn validate<R: Runtime>(
    app: &tauri::AppHandle<R>,
    job_id: &str,
    language: &str,
    reference: AudioFileReference,
    confirmed_text: Option<&str>,
    model: knovum_local_resources::model_catalog::LocalModelId,
    cancellation: &CancellationToken,
) -> Result<String, String> {
    let ai_rt = crate::ai::runtime(app);
    let profile = speech::transcription_execution_profile(&ai_rt, model, cancellation).await?;
    let reader = hound::WavReader::open(&reference.path).map_err(|error| error.to_string())?;
    let expected_duration_ms = u64::from(reader.duration()) * 1_000 / 16_000;
    drop(reader);
    let resources = model_preparation::prepare_models(
        crate::foundation::tauri_paths::OwnedTauriAppPaths::shared(app),
        model.transcription_models(),
        cancellation,
        &mut |_| {},
    )
    .await
    .map_err(|error| format!("Voice reference speech recognition is unavailable: {error}"))?;
    let request_id = uuid::Uuid::new_v4().to_string();
    let artifact = speech::transcribe(
        &ai_rt,
        &resources,
        RuntimeDeviceProfile {
            device: profile.device.into(),
            execution_profile_id: profile.id.clone(),
            cpu_threads: ComputeBudget::detect()?.model_threads,
        },
        SpeechTranscribeParams {
            identity: InferenceRequestIdentity {
                request_id: request_id.clone(),
                owner_kind: "voice_reference_validation".into(),
                owner_id: job_id.into(),
                attempt_id: job_id.into(),
                attempt_epoch: 1,
                input_revision: format!("sha256:{}", reference.sha256),
                model_spec_id: profile.id,
                budget_ms: VALIDATION_BUDGET_MS,
            },
            audio_ref: reference,
            profile: AsrProfile {
                engine: profile.engine,
                language_policy: LanguagePolicy::Detect,
                language: None,
                device: profile.device.into(),
                compute_type: profile.compute_type.into(),
                beam_size: 5,
                vad_enabled: true,
            },
        },
        cancellation,
        Priority::Interactive,
        |_| {},
    )
    .await?;
    if artifact.duration_ms.abs_diff(expected_duration_ms) > 1 {
        return Err(
            "invalid_output: Voice reference analysis duration differs from its audio".into(),
        );
    }
    validate_artifact(&artifact, language)?;
    if let Some(expected) = confirmed_text {
        validate_confirmed_text(expected, &artifact)?;
    }
    Ok(artifact
        .segments
        .iter()
        .map(|segment| segment.text.trim())
        .collect::<Vec<_>>()
        .join(" "))
}

fn validate_artifact(
    artifact: &SpeechTranscriptArtifact,
    expected_language: &str,
) -> Result<(), String> {
    if !(5_000..=30_000).contains(&artifact.duration_ms)
        || artifact.speech_duration_ms > artifact.duration_ms
    {
        return Err("Voice reference speech analysis returned invalid duration data".into());
    }
    if artifact.speech_duration_ms.saturating_mul(100)
        < artifact.duration_ms.saturating_mul(MIN_SPEECH_PERCENT)
    {
        return Err("Voice reference must contain speech for at least 60% of its duration".into());
    }
    let language_matches = match expected_language {
        "zh-CN" => artifact.language == "zh" || artifact.language == "zh-CN",
        "en" => artifact.language == "en",
        _ => false,
    };
    if !language_matches {
        return Err(format!(
            "Voice reference language was detected as '{}' instead of {expected_language}",
            artifact.language
        ));
    }
    Ok(())
}

fn validate_confirmed_text(
    expected: &str,
    artifact: &SpeechTranscriptArtifact,
) -> Result<(), String> {
    let expected = normalized_characters(expected);
    let actual = normalized_characters(
        &artifact
            .segments
            .iter()
            .map(|segment| segment.text.as_str())
            .collect::<String>(),
    );
    if expected.is_empty()
        || actual.is_empty()
        || expected.len() > MAX_MATCH_CHARACTERS
        || actual.len() > MAX_MATCH_CHARACTERS
    {
        return Err("Confirmed reference transcript could not be matched to audible speech".into());
    }
    let length = expected.len().max(actual.len());
    if edit_distance(&expected, &actual).saturating_mul(100)
        > length.saturating_mul(MAX_TEXT_DISTANCE_PERCENT)
    {
        return Err(
            "Confirmed reference transcript differs from the detected speech by more than 20%"
                .into(),
        );
    }
    Ok(())
}

fn normalized_characters(value: &str) -> Vec<char> {
    value
        .chars()
        .filter(|character| character.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn edit_distance(left: &[char], right: &[char]) -> usize {
    let mut previous = (0..=right.len()).collect::<Vec<_>>();
    let mut current = vec![0; right.len() + 1];
    for (left_index, left_character) in left.iter().enumerate() {
        current[0] = left_index + 1;
        for (right_index, right_character) in right.iter().enumerate() {
            current[right_index + 1] = (current[right_index] + 1)
                .min(previous[right_index + 1] + 1)
                .min(previous[right_index] + usize::from(left_character != right_character));
        }
        std::mem::swap(&mut previous, &mut current);
    }
    previous[right.len()]
}

#[cfg(test)]
mod tests;
