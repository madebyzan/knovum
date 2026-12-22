//! Policy-driven AI route resolution with strict fallback protection and runtime failover chain.

use crate::{
    contracts::{
        ExecutionCapability, PrivacyTier, RouteFallbackPolicy, TaskExecutionTarget, TaskTarget,
        TaskTargetSelection,
    },
    settings::contracts::AiSettings,
};
use knovum_foundation::app_error::{AppError, AppErrorCode, AppResult};

/// Resolves the ordered list of candidate task targets permitted by `policy` for `primary`.
/// Under `RouteFallbackPolicy::Strict` (the default), only `primary` is ever returned so
/// Knovum never silently bills or switches to another model.
pub fn candidate_chain(primary: TaskTarget, policy: &RouteFallbackPolicy) -> Vec<TaskTarget> {
    let mut candidates = vec![primary.clone()];
    if let RouteFallbackPolicy::OrderedChain { chain } = policy {
        for fallback in chain {
            if fallback != &primary {
                candidates.push(fallback.clone());
            }
        }
    }
    candidates
}

/// Resolves ALL runnable candidate targets in policy order so callers can fail over on transient
/// runtime errors (e.g. 429 / 5xx / timeout) when `RouteFallbackPolicy::OrderedChain` is active.
pub fn resolve_policy_candidates(
    settings: &AiSettings,
    primary: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<Vec<TaskExecutionTarget>> {
    let (primary_target, temperature) = split_selection(primary);
    let chain = candidate_chain(primary_target, &settings.defaults.fallback_policy);
    let mut resolved = Vec::new();
    let mut last_error: Option<AppError> = None;

    for candidate in chain {
        let selection = candidate.with_temperature(temperature);
        match crate::settings::resolve_task_settings(settings.clone(), selection, capability) {
            Ok(mut target) => {
                match &mut target {
                    TaskExecutionTarget::Model(model) => {
                        model.privacy_tier = privacy_tier;
                        if privacy_tier == PrivacyTier::LocalOnly
                            && !crate::transport::is_loopback_endpoint(&model.base_url)
                        {
                            last_error = Some(AppError::new(
                                AppErrorCode::InvalidRequest,
                                "Local-only privacy tier forbids non-loopback AI endpoints",
                            ));
                            continue;
                        }
                    }
                    TaskExecutionTarget::Agent { .. } => {
                        if privacy_tier == PrivacyTier::LocalOnly {
                            last_error = Some(AppError::new(
                                AppErrorCode::InvalidRequest,
                                "Local-only privacy tier forbids cloud-backed Desktop Agents",
                            ));
                            continue;
                        }
                    }
                }
                resolved.push(target);
            }
            Err(error) => {
                last_error = Some(error);
            }
        }
    }

    if resolved.is_empty() {
        return Err(last_error.unwrap_or_else(|| {
            AppError::not_configured("No eligible AI target satisfies the routing policy")
        }));
    }
    Ok(resolved)
}

/// Resolves the first runnable target from `primary` respecting `policy`, `capability`, and
/// `privacy_tier`.
pub fn resolve_policy_target(
    settings: &AiSettings,
    primary: TaskTargetSelection,
    capability: ExecutionCapability,
    privacy_tier: PrivacyTier,
) -> AppResult<TaskExecutionTarget> {
    resolve_policy_candidates(settings, primary, capability, privacy_tier)?
        .into_iter()
        .next()
        .ok_or_else(|| {
            AppError::not_configured("No eligible AI target satisfies the routing policy")
        })
}

fn split_selection(selection: TaskTargetSelection) -> (TaskTarget, f64) {
    match selection {
        TaskTargetSelection::Model {
            connection_id,
            model_id,
            temperature,
        } => (
            TaskTarget::Model {
                connection_id,
                model_id,
            },
            temperature,
        ),
        TaskTargetSelection::Agent { runtime_kind } => (TaskTarget::Agent { runtime_kind }, 0.2),
    }
}

#[cfg(test)]
#[path = "tests/routing.rs"]
mod tests;
