use genai::chat::{BinarySource, ContentPart, StopReason};

use crate::{
    contracts::{
        ModelBinarySource, ModelContentPart, ModelFinishReason, ModelMessage, ModelRole,
        ModelTurnResponse, TokenUsage,
    },
    transport::SecurityContext,
};
use knovum_foundation::app_error::{AppError, AppResult};

pub(super) fn from_genai_response(
    context: &SecurityContext,
    response: genai::chat::ChatResponse,
) -> AppResult<ModelTurnResponse> {
    let finish_reason_raw = response
        .stop_reason
        .as_ref()
        .map(|reason| reason.raw().to_owned());
    let finish_reason = finish_reason(response.stop_reason.as_ref());
    let content = response
        .content
        .into_parts()
        .into_iter()
        .map(from_part)
        .collect::<AppResult<Vec<_>>>()?;
    Ok(ModelTurnResponse {
        message: ModelMessage {
            role: ModelRole::Assistant,
            content,
        },
        finish_reason,
        finish_reason_raw,
        usage: usage(response.usage),
        provider: context.provider.clone(),
        model: context.model.clone(),
        response_id: response.response_id,
    })
}

fn from_part(part: ContentPart) -> AppResult<ModelContentPart> {
    match part {
        ContentPart::Text(text) => Ok(ModelContentPart::Text { text }),
        ContentPart::Binary(binary) => match binary.source {
            BinarySource::Base64(data) => Ok(ModelContentPart::Binary {
                media_type: binary.content_type,
                source: ModelBinarySource::Base64 {
                    data: data.to_string(),
                },
                name: binary.name,
            }),
            BinarySource::Url(_) => Err(unsupported("provider returned a remote binary URL")),
        },
        ContentPart::ToolCall(call) => Ok(ModelContentPart::ToolCall {
            call_id: call.call_id,
            name: call.fn_name,
            arguments: call.fn_arguments,
            thought_signatures: call.thought_signatures,
        }),
        ContentPart::ToolResponse(tool_reply) => Ok(ModelContentPart::ToolResult {
            call_id: tool_reply.call_id,
            name: tool_reply.fn_name.unwrap_or_default(),
            result: serde_json::from_str(&tool_reply.content)
                .unwrap_or(serde_json::Value::String(tool_reply.content)),
        }),
        ContentPart::ThoughtSignature(signature) => Ok(ModelContentPart::Reasoning {
            text: None,
            opaque_signature: Some(signature),
        }),
        ContentPart::ReasoningContent(text) => Ok(ModelContentPart::Reasoning {
            text: Some(text),
            opaque_signature: None,
        }),
        ContentPart::Custom(_) => Err(unsupported("provider-specific custom content")),
    }
}

fn unsupported(kind: &str) -> AppError {
    AppError::new(
        knovum_foundation::app_error::AppErrorCode::InvalidResponse,
        format!("ModelTurn cannot preserve {kind}; this provider response is unsupported."),
    )
}

fn finish_reason(reason: Option<&StopReason>) -> ModelFinishReason {
    match reason {
        Some(StopReason::Completed(_)) | None => ModelFinishReason::Completed,
        Some(StopReason::ToolCall(_)) => ModelFinishReason::ToolCall,
        Some(StopReason::MaxTokens(_)) => ModelFinishReason::MaxTokens,
        Some(StopReason::ContentFilter(_)) => ModelFinishReason::ContentFilter,
        Some(StopReason::StopSequence(_)) => ModelFinishReason::StopSequence,
        Some(StopReason::Other(_)) => ModelFinishReason::Other,
    }
}

fn usage(usage: genai::chat::Usage) -> Option<TokenUsage> {
    crate::usage::from_provider_usage(usage)
}
