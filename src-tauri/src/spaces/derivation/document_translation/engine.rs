use tauri::AppHandle;
use tokio_util::sync::CancellationToken;

use super::{
    segments::{
        detect_source_language, protect_markdown_segment, restore_protected_segment,
        split_markdown_segments,
    },
    source_extract::ExtractedTranslationSource,
};
use crate::{
    ai::{
        capabilities::translation,
        contracts::TokenUsage,
        tasks::{completion as task_completion, ExecutionSource, TaskExecutionTarget},
    },
    foundation::app_error::{AppError, AppErrorCode},
};

#[derive(Clone, Debug)]
pub(crate) struct TranslationOptions<'a> {
    pub target_language: &'a str,
    pub source_language: Option<&'a str>,
    pub preserve_target_language_segments: bool,
    pub explicit_title: Option<&'a str>,
}

pub(crate) struct TranslatedDocument {
    pub detected_source_language: Option<String>,
    pub title: String,
    pub markdown: String,
    pub warnings: Vec<String>,
    pub execution_source: ExecutionSource,
    pub usage: Option<TokenUsage>,
}

pub(crate) async fn translate_document<F>(
    app: &AppHandle,
    target: &TaskExecutionTarget,
    source: &ExtractedTranslationSource,
    options: &TranslationOptions<'_>,
    cancellation: &CancellationToken,
    mut on_progress: F,
) -> Result<TranslatedDocument, AppError>
where
    F: FnMut(u8),
{
    translation::validate_target(options.target_language)?;
    let explicit_source = options
        .source_language
        .map(str::trim)
        .filter(|value| !value.is_empty() && !value.eq_ignore_ascii_case("auto"));
    if let Some(explicit) = explicit_source {
        translation::validate_target(explicit)?;
    }

    let detected_source_language = explicit_source
        .map(str::to_owned)
        .or_else(|| detect_source_language(&source.markdown).map(str::to_owned));

    let segments = split_markdown_segments(&source.markdown);
    let total_steps = segments.len() + usize::from(options.explicit_title.is_none());
    let mut completed_steps = 0usize;
    let mut translated_segments = Vec::with_capacity(segments.len());
    let mut warnings = source.warnings.clone();
    let mut total_usage: Option<TokenUsage> = None;
    let mut execution_source: Option<ExecutionSource> = None;

    for (index, raw_segment) in segments.iter().enumerate() {
        if cancellation.is_cancelled() {
            return Err(AppError::cancelled("Document translation was cancelled"));
        }
        let protected = protect_markdown_segment(raw_segment);
        let outcome = translate_segment_with_verification(
            app,
            target,
            &protected.masked,
            &protected.placeholders,
            options,
            explicit_source,
            cancellation,
        )
        .await;

        match outcome {
            Ok((restored, missing_tokens, src, usage)) => {
                execution_source = Some(src);
                accumulate_usage(&mut total_usage, usage);
                if !missing_tokens.is_empty() {
                    warnings.push(format!(
                        "Section {} dropped {} protected code/link token(s); preserved original section fallback.",
                        index + 1,
                        missing_tokens.len()
                    ));
                    translated_segments.push(raw_segment.clone());
                } else {
                    translated_segments.push(restored);
                }
            }
            Err(error) if cancellation.is_cancelled() => return Err(error),
            Err(error) => {
                if segments.len() == 1 {
                    return Err(error);
                }
                warnings.push(format!(
                    "Section {} failed to translate ({}); kept original text for inspection.",
                    index + 1,
                    error.message
                ));
                translated_segments.push(raw_segment.clone());
            }
        }
        completed_steps += 1;
        on_progress(((completed_steps * 100) / total_steps.max(1)).min(99) as u8);
    }

    let title = match options
        .explicit_title
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        Some(explicit) => explicit.to_owned(),
        None => {
            if cancellation.is_cancelled() {
                return Err(AppError::cancelled("Document translation was cancelled"));
            }
            match translate_title(
                app,
                target,
                &source.title,
                options,
                explicit_source,
                cancellation,
            )
            .await
            {
                Ok((translated_title, src, usage)) => {
                    if execution_source.is_none() {
                        execution_source = Some(src);
                    }
                    accumulate_usage(&mut total_usage, usage);
                    translated_title
                }
                Err(_) => fallback_title(&source.title, options.target_language),
            }
        }
    };
    on_progress(100);

    let Some(execution_source) = execution_source else {
        return Err(AppError::new(
            AppErrorCode::OperationFailed,
            "All document sections failed to translate",
        ));
    };

    let mut markdown = translated_segments.join("\n\n");
    if !warnings.is_empty() && source.kind == "file" {
        let notice = warnings
            .iter()
            .map(|warning| format!("> - {warning}"))
            .collect::<Vec<_>>()
            .join("\n");
        markdown = format!("> [!NOTE]\n> Translation notes:\n{notice}\n\n{markdown}");
    }

    Ok(TranslatedDocument {
        detected_source_language,
        title,
        markdown,
        warnings,
        execution_source,
        usage: total_usage,
    })
}

async fn translate_segment_with_verification(
    app: &AppHandle,
    target: &TaskExecutionTarget,
    masked: &str,
    placeholders: &[String],
    options: &TranslationOptions<'_>,
    explicit_source: Option<&str>,
    cancellation: &CancellationToken,
) -> Result<(String, Vec<usize>, ExecutionSource, Option<TokenUsage>), AppError> {
    let mut attempts = 0u8;
    loop {
        attempts += 1;
        let input = translation::document_segment_input(
            masked.to_owned(),
            options.target_language,
            explicit_source,
            options.preserve_target_language_segments,
        )?;
        let completion = task_completion::complete_with_progress(
            app,
            target.clone(),
            input,
            cancellation.clone(),
            None,
        )
        .await?;
        let cleaned = strip_wrapping_markdown_fence(&completion.text);
        let (restored, missing) = restore_protected_segment(cleaned, placeholders);
        if missing.is_empty() || attempts >= 2 {
            return Ok((
                restored,
                missing,
                completion.execution_source,
                completion.usage,
            ));
        }
    }
}

async fn translate_title(
    app: &AppHandle,
    target: &TaskExecutionTarget,
    title: &str,
    options: &TranslationOptions<'_>,
    explicit_source: Option<&str>,
    cancellation: &CancellationToken,
) -> Result<(String, ExecutionSource, Option<TokenUsage>), AppError> {
    let input = translation::document_title_input(
        title.to_owned(),
        options.target_language,
        explicit_source,
    )?;
    let completion = task_completion::complete_with_progress(
        app,
        target.clone(),
        input,
        cancellation.clone(),
        None,
    )
    .await?;
    let cleaned = completion
        .text
        .lines()
        .next()
        .map(str::trim)
        .map(|line| line.trim_matches('"').trim_matches('\'').trim())
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| fallback_title(title, options.target_language));
    Ok((cleaned, completion.execution_source, completion.usage))
}

fn fallback_title(title: &str, target_language: &str) -> String {
    format!("{title} ({target_language})")
}

fn strip_wrapping_markdown_fence(raw: &str) -> &str {
    let trimmed = raw.trim();
    let Some(rest) = trimmed
        .strip_prefix("```markdown\n")
        .or_else(|| trimmed.strip_prefix("```md\n"))
    else {
        return trimmed;
    };
    rest.strip_suffix("\n```")
        .or_else(|| rest.strip_suffix("```"))
        .map(str::trim)
        .unwrap_or(trimmed)
}

fn accumulate_usage(total: &mut Option<TokenUsage>, next: Option<TokenUsage>) {
    let Some(next) = next else {
        return;
    };
    match total {
        Some(existing) => {
            existing.prompt_tokens = existing.prompt_tokens.saturating_add(next.prompt_tokens);
            existing.completion_tokens = existing
                .completion_tokens
                .saturating_add(next.completion_tokens);
            existing.total_tokens = existing.total_tokens.saturating_add(next.total_tokens);
        }
        None => *total = Some(next),
    }
}
