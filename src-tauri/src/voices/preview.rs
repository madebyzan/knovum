use tauri::ipc::Channel;

use crate::{
    foundation::app_error::AppError,
    media::speech_voice::{
        PreviewVoiceRequest, SpeechAudioOutput, SpeechGenerationProgress, SpeechPreviewAudioChunk,
    },
};

#[tauri::command]
pub async fn preview(
    app: tauri::AppHandle,
    request: PreviewVoiceRequest,
    on_progress: Channel<SpeechGenerationProgress>,
    on_audio_chunk: Channel<SpeechPreviewAudioChunk>,
) -> Result<SpeechAudioOutput, AppError> {
    super::host::get(&app)?
        .preview(app, request, on_progress, on_audio_chunk)
        .await
}

#[tauri::command]
pub async fn discard_preview(app: tauri::AppHandle, path: String) -> Result<(), AppError> {
    super::host::get(&app)?.discard_preview(app, path).await
}
