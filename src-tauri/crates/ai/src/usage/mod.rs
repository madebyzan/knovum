pub mod contracts;
mod db;
mod repository;
#[cfg(test)]
mod tests;

use crate::AiRuntime;
use chrono::NaiveDate;

pub use contracts::UsagePurpose;

use crate::contracts::{ModelTurnResponse, TokenUsage};
use knovum_foundation::app_error::{AppError, AppResult};

pub(crate) fn migrator() -> &'static sqlx::migrate::Migrator {
    db::migrator()
}

pub async fn initialize(app: &crate::AiRuntime) -> Result<(), String> {
    db::initialize(app).await
}

pub async fn record_turn(purpose: UsagePurpose, response: &ModelTurnResponse) -> AppResult<()> {
    if let Some(usage) = response.usage.as_ref() {
        record(purpose, &response.provider, &response.model, usage).await?;
    }
    Ok(())
}

pub async fn record(
    purpose: UsagePurpose,
    provider: &str,
    model: &str,
    usage: &TokenUsage,
) -> AppResult<()> {
    let pool = match db::initialized_pool() {
        Ok(pool) => pool,
        Err(error) => {
            log::warn!("Skipping AI token usage record (usage DB not ready): {error}");
            return Ok(());
        }
    };
    if let Err(error) = repository::insert(pool, purpose, provider, model, usage).await {
        log::warn!("Failed to persist AI token usage record: {error}");
    }
    Ok(())
}

pub fn from_provider_usage(usage: genai::chat::Usage) -> Option<TokenUsage> {
    let input = u32::try_from(usage.prompt_tokens?).ok()?;
    let output = u32::try_from(usage.completion_tokens?).ok()?;
    Some(TokenUsage {
        prompt_tokens: input,
        completion_tokens: output,
        total_tokens: usage
            .total_tokens
            .and_then(|value| u32::try_from(value).ok())
            .unwrap_or(input.saturating_add(output)),
    })
}
pub async fn get_token_usage_report(
    app: AiRuntime,
    request: contracts::UsageReportRequest,
) -> Result<contracts::UsageReport, AppError> {
    let from = parse_date(&request.from_date)?;
    let to = parse_date(&request.to_date)?;
    if to < from || (to - from).num_days() > 731 {
        return Err("AI usage report range must contain at most 732 ordered days".into());
    }
    Ok((repository::report(db::pool(&app).await?, from, to).await)?)
}

fn parse_date(value: &str) -> Result<NaiveDate, String> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map_err(|_| format!("Invalid AI usage report date: {value}"))
}
