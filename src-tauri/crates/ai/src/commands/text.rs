use std::path::PathBuf;

use crate::channel::EventSink;
use tokio_util::sync::CancellationToken;

use crate::{
    contracts::{ExecutionCapability, TaskExecutionTarget, TaskTargetSelection},
    executions, settings,
    tasks::{
        self,
        completion::{TaskCompletionOutput, TaskInput},
        stream::TaskStreamEvent,
        text::{
            EditorTransformCommandRequest, NarrationPreparationCommandRequest,
            SocialPostGenerationCommandRequest, TranslationCommandRequest,
        },
    },
};
use knovum_foundation::app_error::AppError;

async fn execute(
    app: &crate::AiRuntime,
    target: TaskTargetSelection,
    input: TaskInput,
    events: EventSink<TaskStreamEvent>,
    cancellation: CancellationToken,
) -> Result<TaskCompletionOutput, AppError> {
    let mut target = settings::resolve_task(app, target, ExecutionCapability::TextGeneration)?;
    if matches!(input.purpose, crate::usage::UsagePurpose::Translation) {
        if let TaskExecutionTarget::Model(model) = &mut target {
            model.temperature = 0.0;
        }
    }
    tasks::stream::complete(app, target, input, events, cancellation).await
}
pub async fn transform_editor_text_stream(
    app: crate::AiRuntime,
    request: EditorTransformCommandRequest,
    job_id: String,
    on_event: EventSink<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    let (cancellation, _lease) = executions::acquire(job_id).map_err(AppError::from)?;
    let is_model_target = matches!(request.target, TaskTargetSelection::Model { .. });
    let media_capabilities = if is_model_target {
        tasks::editor::media::EditorMediaCapabilities::detect(&app)
    } else {
        tasks::editor::media::EditorMediaCapabilities::default()
    };
    let task_input = tasks::editor::input(&request, media_capabilities)?;
    let mut output = execute(
        &app,
        request.target,
        task_input,
        on_event.clone(),
        cancellation.clone(),
    )
    .await?;
    if media_capabilities.any() {
        output.text = tasks::editor::media::materialize_generated_media(
            &app,
            &output.text,
            media_capabilities,
            &on_event,
            &cancellation,
        )
        .await?;
    }
    Ok(output)
}
pub async fn translate_text_stream(
    app: crate::AiRuntime,
    request: TranslationCommandRequest,
    job_id: String,
    on_event: EventSink<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    let (cancellation, _lease) = executions::acquire(job_id).map_err(AppError::from)?;
    execute(
        &app,
        request.execution_target,
        tasks::translation::input(request.text, request.target_language)?,
        on_event,
        cancellation,
    )
    .await
}
pub async fn prepare_narration_script_stream(
    app: crate::AiRuntime,
    request: NarrationPreparationCommandRequest,
    job_id: String,
    on_event: EventSink<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    let (cancellation, _lease) = executions::acquire(job_id).map_err(AppError::from)?;
    let task_input = tasks::narration::input(&request)?;
    execute(&app, request.target, task_input, on_event, cancellation).await
}
pub async fn prepare_social_post_stream(
    app: crate::AiRuntime,
    request: SocialPostGenerationCommandRequest,
    authorized_image: Option<PathBuf>,
    job_id: String,
    on_event: EventSink<TaskStreamEvent>,
) -> Result<TaskCompletionOutput, AppError> {
    let (cancellation, _lease) = executions::acquire(job_id).map_err(AppError::from)?;
    let mut task_input = tasks::publishing::input(&request)?;
    if let Some(image_path) = authorized_image {
        if let Ok(vision_target) = settings::resolve_task(
            &app,
            request.target.clone(),
            ExecutionCapability::VisionUnderstanding,
        ) {
            task_input.image = Some(image_path);
            return tasks::stream::complete(
                &app,
                vision_target,
                task_input,
                on_event,
                cancellation,
            )
            .await;
        }
    }
    execute(&app, request.target, task_input, on_event, cancellation).await
}
pub fn cancel_job(job_id: String) -> Result<(), AppError> {
    executions::cancel(&job_id).map_err(AppError::from)
}
