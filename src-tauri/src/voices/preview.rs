use tauri::ipc::Channel;

use crate::foundation::app_error::AppError;
use crate::spaces::speech_studio::{
    contracts::{
        PreviewVoiceRequest, SpeechAudioOutput, SpeechGenerationProgress, SpeechPreviewAudioChunk,
    },
    execution,
};

#[tauri::command]
pub async fn preview(
    app: tauri::AppHandle,
    request: PreviewVoiceRequest,
    on_progress: Channel<SpeechGenerationProgress>,
    on_audio_chunk: Channel<SpeechPreviewAudioChunk>,
) -> Result<SpeechAudioOutput, AppError> {
    execution::preview(app, request, on_progress, on_audio_chunk).await
}

#[tauri::command]
pub async fn discard_preview(app: tauri::AppHandle, path: String) -> Result<(), AppError> {
    execution::discard_preview(app, path).await
}
