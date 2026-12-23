//! Privacy-enforced single-target AI route resolution (strict fail-fast execution).

use crate::{
    contracts::{ExecutionCapability, PrivacyTier, TaskExecutionTarget, TaskTargetSelection},
    settings::contracts::AiSettings,
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

/// Resolves `primary` respecting `capability` and `privacy_tier` without silent fallback.
pub fn resolve_policy_target(
    settings: &AiSettings,
    primary: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<TaskExecutionTarget> {
    let mut target = crate::settings::resolve_task_settings(settings.clone(), primary, capability)?;
    match &mut target {
        TaskExecutionTarget::Model(model) => {
            model.privacy_tier = privacy_tier;
            if privacy_tier == PrivacyTier::LocalOnly
                && !crate::transport::is_loopback_endpoint(&model.base_url)
            {
                return Err(AppError::new(
                    AppErrorCode::InvalidRequest,
                    "Local-only privacy tier forbids non-loopback AI endpoints",
                ));
            }
        }
        TaskExecutionTarget::Agent { .. } => {
            if privacy_tier == PrivacyTier::LocalOnly {
                return Err(AppError::new(
                    AppErrorCode::InvalidRequest,
                    "Local-only privacy tier forbids cloud-backed Desktop Agents",
                ));
            }
        }
    }
    Ok(target)
}

#[cfg(test)]
#[path = "tests/routing.rs"]
mod tests;
