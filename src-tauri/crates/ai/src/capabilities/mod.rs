use knovum_foundation::app_error::{AppError, AppResult};

pub mod chat;
pub mod embedding;
pub mod image;
pub mod response_text;
pub mod video;
pub mod vision;

/// Validates an optional registry-declared tier (`resolution` or `quality`) against a model's
/// published list, falling back to its declared default (or first supported tier) when omitted.
pub(crate) fn resolve_declared_tier(
    model: &str,
    field: &str,
    supported: Option<&[String]>,
    default: Option<&str>,
    requested: Option<&str>,
) -> AppResult<Option<String>> {
    match (supported, requested) {
        (Some(list), Some(chosen)) if !list.iter().any(|item| item == chosen) => {
            Err(AppError::invalid(format!(
                "{model} does not support {chosen} {field}"
            )))
        }
        (Some(list), Some(chosen)) if !list.is_empty() => Ok(Some(chosen.to_owned())),
        (Some(list), None) if !list.is_empty() => Ok(default
            .map(str::to_owned)
            .or_else(|| list.first().cloned())),
        _ => Ok(None),
    }
}
