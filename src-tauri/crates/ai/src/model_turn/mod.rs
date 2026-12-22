mod output_budget;
mod text_stream;
mod wire;

use crate::{
    contracts::{ModelExecutionTarget, ModelTurnCapability, ModelTurnRequest, ModelTurnResponse},
    registry,
    transport::SecurityContext,
};
use knovum_foundation::app_error::{AppError, AppResult};

use std::sync::LazyLock;

use genai::{adapter::AdapterKind, Client};
use tokio_util::sync::CancellationToken;

/// Shared genai client backed by Knovum's pooled, timeout-bounded, redirect-hardened HTTP client.
pub fn genai_client() -> &'static Client {
    static CLIENT: LazyLock<Client> = LazyLock::new(|| {
        Client::builder()
            .with_reqwest(crate::transport::http_client().clone())
            .build()
    });
    &CLIENT
}

/// Shared genai client for streaming turns: enforces connect + per-read idle timeouts without
/// capping total stream duration while tokens keep flowing.
pub fn genai_streaming_client() -> &'static Client {
    static CLIENT: LazyLock<Client> = LazyLock::new(|| {
        Client::builder()
            .with_reqwest(crate::transport::streaming_http_client().clone())
            .build()
    });
    &CLIENT
}

static OPENAI: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::OpenAI);
static ANTHROPIC: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::Anthropic);
static GEMINI: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::Gemini);
static ALIYUN: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::Aliyun);
static DEEPSEEK: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::DeepSeek);
static GROQ: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::Groq);
static OLLAMA: GenAiModelTurnAdapter = GenAiModelTurnAdapter::new(AdapterKind::Ollama);

pub async fn execute(
    target: &ModelExecutionTarget,
    request: &ModelTurnRequest,
    cancellation: &CancellationToken,
) -> AppResult<ModelTurnResponse> {
    let context = SecurityContext::from_target(target).await?;
    let capability = adapter(target.provider())?;
    let response = tokio::select! {
        biased;
        _ = cancellation.cancelled() => return Err(AppError::cancelled("Model task was cancelled")),
        turn = capability.execute_turn(&context, request) => turn?,
    };
    crate::usage::record_turn(request.purpose, &response).await?;
    Ok(response)
}

pub async fn stream_text(
    target: &ModelExecutionTarget,
    request: &ModelTurnRequest,
    cancellation: CancellationToken,
) -> AppResult<crate::contracts::StreamFrameStream> {
    let context = SecurityContext::from_target(target).await?;
    let adapter = adapter_kind(target.provider())?;
    text_stream::stream_text(adapter, context, request.clone(), cancellation).await
}

fn adapter(provider: &str) -> AppResult<&'static dyn ModelTurnCapability> {
    let adapter = match adapter_kind(provider)? {
        AdapterKind::OpenAI => &OPENAI as &dyn ModelTurnCapability,
        AdapterKind::Anthropic => &ANTHROPIC,
        AdapterKind::Gemini => &GEMINI,
        AdapterKind::Aliyun => &ALIYUN,
        AdapterKind::DeepSeek => &DEEPSEEK,
        AdapterKind::Groq => &GROQ,
        AdapterKind::Ollama => &OLLAMA,
        _ => return Err(AppError::unsupported("Unsupported ModelTurn adapter")),
    };
    Ok(adapter)
}

pub fn genai_adapter(provider: &str) -> Option<AdapterKind> {
    registry::genai_adapter(provider)
}

fn adapter_kind(provider: &str) -> AppResult<AdapterKind> {
    genai_adapter(provider).ok_or_else(|| {
        AppError::unsupported(format!(
            "{provider} does not provide the ModelTurn text protocol"
        ))
    })
}

pub use wire::GenAiModelTurnAdapter;
pub use wire::{service_target, to_genai_options, to_genai_request};
