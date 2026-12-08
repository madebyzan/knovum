use genai::chat::{
    Binary, ChatMessage, ChatOptions, ChatRequest, ChatResponseFormat, ContentPart, MessageContent,
};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use crate::ai::{
    contracts::{CompletionOutput, ImageAnalysisRequest},
    transport::SecurityContext,
};
use crate::foundation::app_error::{AppError, AppResult};

pub async fn analyze_image(
    _app: &AppHandle,
    request: ImageAnalysisRequest,
    cancellation: &CancellationToken,
) -> AppResult<CompletionOutput> {
    validate(&request)?;
    let ctx = SecurityContext::from_target(&request.target).await?;
    let adapter = crate::ai::model_turn::genai_adapter(request.target.model_provider_kind()?)
        .ok_or_else(|| AppError::unsupported("Vision is not supported on this provider"))?;
    let target = crate::ai::model_turn::service_target(adapter, &ctx);

    // The image is read once, off the async runtime. `genai::Binary::from_file` reported an
    // unreadable file through its own message, so the same text is kept here.
    let source = request.source.clone();
    let bytes = crate::foundation::blocking::run(move || {
        std::fs::read(&source).map_err(|error| {
            AppError::invalid(
                genai::Error::Internal(format!(
                    "Failed to read file '{}': {}",
                    source.display(),
                    error
                ))
                .to_string(),
            )
        })
    })
    .await?;
    // genai::Binary::from_file derives the MIME type from the file extension.
    let content_type = mime_guess::from_path(&request.source)
        .first_or_octet_stream()
        .to_string();
    if !content_type
        .trim()
        .to_ascii_lowercase()
        .starts_with("image/")
    {
        return Err(AppError::invalid("Vision analysis requires an image file"));
    }
    let name = request
        .source
        .file_name()
        .and_then(|n| n.to_str())
        .map(String::from);
    // With user-configured object storage the provider fetches the image by
    // URL; without it the pixels travel inline as the file was read.
    let image = if crate::object_storage::available().await {
        let url = crate::object_storage::upload_media(bytes, &content_type).await?;
        Binary::from_url(content_type, url, name)
    } else {
        use base64::Engine;
        Binary::from_base64(
            content_type,
            base64::engine::general_purpose::STANDARD.encode(bytes),
            name,
        )
    };

    let content = MessageContent::from_parts(vec![
        ContentPart::Text(request.instruction.clone()),
        ContentPart::Binary(image),
    ]);
    let chat = ChatRequest::from_messages(vec![ChatMessage::user(content)])
        .with_system(request.system_prompt.trim());
    let mut options = ChatOptions::default();
    options = options.with_temperature(ctx.temperature);
    if matches!(
        request.target.provider(),
        "openai"
            | "openai-compatible"
            | "deepseek"
            | "groq"
            | "openrouter"
            | "siliconflow"
            | "zhipu"
            | "moonshot"
    ) {
        options = options.with_response_format(ChatResponseFormat::JsonMode);
    }
    if let Some(max) = request.max_tokens {
        options = options.with_max_tokens(max);
    }

    let client = crate::ai::model_turn::genai_client();
    let response = tokio::select! {
        _ = cancellation.cancelled() => {
            return Err(AppError::cancelled("Visual analysis was cancelled"));
        }
        vision_completion = client.exec_chat(target, chat, Some(&options)) => vision_completion,
    }
    .map_err(|e| {
        AppError::new(
            crate::foundation::app_error::AppErrorCode::ProviderRequestFailed,
            e.to_string(),
        )
    })?;

    let raw_text = response
        .first_text()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| {
            AppError::new(
                crate::foundation::app_error::AppErrorCode::EmptyResponse,
                "AI provider returned no text.",
            )
        })?;

    let text = super::response_text::strip_markdown_fences(raw_text).to_string();
    let usage = crate::ai::usage::from_provider_usage(response.usage);
    if let Some(usage) = usage.as_ref() {
        crate::ai::usage::record(
            crate::ai::usage::UsagePurpose::VisualAnalysis,
            request.target.provider(),
            request.target.model(),
            usage,
        )
        .await?;
    }

    Ok(CompletionOutput {
        text,
        provider: request.target.provider().to_string(),
        model: request.target.model().to_string(),
        usage,
    })
}

fn validate(request: &ImageAnalysisRequest) -> AppResult<()> {
    if request.source.as_os_str().is_empty() {
        return Err(AppError::invalid("Image path is required"));
    }
    if request.instruction.trim().is_empty() {
        return Err(AppError::invalid("Vision instruction is required"));
    }
    Ok(())
}
