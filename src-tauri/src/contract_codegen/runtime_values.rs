use std::path::Path;

use schemars::{schema_for, Schema};

use super::io_error;

pub(super) fn export_runtime_values(output: &Path) -> Result<(), String> {
    let enums = [
        (
            "appErrorCodes",
            schema_for!(crate::foundation::app_error::AppErrorCode),
        ),
        (
            "usagePurposes",
            schema_for!(knovum_ai::usage::contracts::UsagePurpose),
        ),
        (
            "executionCapabilities",
            schema_for!(knovum_ai::contracts::ExecutionCapability),
        ),
        ("modelKinds", schema_for!(knovum_ai::contracts::ModelKind)),
        (
            "textModelTraits",
            schema_for!(knovum_ai::contracts::TextModelTrait),
        ),
        (
            "privacyTiers",
            schema_for!(knovum_ai::contracts::PrivacyTier),
        ),
        (
            "agentApprovalModes",
            schema_for!(knovum_external_agents::AgentApprovalMode),
        ),
        (
            "artifactDeliverables",
            schema_for!(knovum_external_agents::ArtifactDeliverable),
        ),
        (
            "videoInputModes",
            schema_for!(knovum_ai::contracts::VideoInputMode),
        ),
        (
            "imageAspectRatios",
            schema_for!(knovum_ai::contracts::ImageAspectRatio),
        ),
        (
            "videoAspectRatios",
            schema_for!(knovum_ai::contracts::VideoAspectRatio),
        ),
        (
            "textModelProtocols",
            schema_for!(knovum_ai::contracts::TextModelProtocol),
        ),
        (
            "preferenceThemes",
            schema_for!(crate::preferences::ThemePreference),
        ),
        (
            "preferenceDensities",
            schema_for!(crate::preferences::DensityPreference),
        ),
        (
            "preferenceTextSizes",
            schema_for!(crate::preferences::TextSizePreference),
        ),
        (
            "preferenceLocales",
            schema_for!(crate::preferences::LocalePreference),
        ),
        (
            "canvasBackgroundPatterns",
            schema_for!(crate::preferences::CanvasBackgroundPattern),
        ),
    ];
    let mut source = enum_values_source(&enums)?;
    let purposes = schema_for!(knovum_ai::contracts::RoutingPurpose);
    let mut policies = serde_json::Map::new();
    for value in purposes
        .get("enum")
        .and_then(serde_json::Value::as_array)
        .ok_or("Routing purposes must be an enum")?
    {
        let purpose: knovum_ai::contracts::RoutingPurpose =
            serde_json::from_value(value.clone()).map_err(|e| e.to_string())?;
        policies.insert(
            value
                .as_str()
                .ok_or("Routing purpose must be a string")?
                .to_owned(),
            serde_json::to_value(purpose.execution_capability()).map_err(|e| e.to_string())?,
        );
    }
    source.push_str(&format!(
        "export const routingCapabilities = {} as const;\n",
        serde_json::to_string(&policies).map_err(|e| e.to_string())?
    ));
    source.push_str(&format!(
        concat!(
            "export const preferencesSchemaVersion = {} as const;\n",
            "export const workbenchWidthLimits = {} as const;\n",
            "export const preferenceDefaults = {} as const;\n",
        ),
        crate::preferences::SCHEMA_VERSION,
        serde_json::json!({
            "sidebar": [crate::preferences::SIDEBAR_WIDTH_MIN, crate::preferences::SIDEBAR_WIDTH_MAX],
            "rightSidebar": [crate::preferences::RIGHT_SIDEBAR_WIDTH_MIN, crate::preferences::RIGHT_SIDEBAR_WIDTH_MAX],
        }),
        serde_json::to_string(&crate::preferences::Preferences::default())
            .map_err(|error| error.to_string())?,
    ));
    std::fs::write(output.join("contract-values.ts"), source).map_err(io_error)
}

pub(super) fn enum_values_source(enums: &[(&str, Schema)]) -> Result<String, String> {
    Ok(format!(
        "// Generated from Rust contracts. Do not edit.\n{}",
        enum_values(enums)?
    ))
}

fn enum_values(enums: &[(&str, Schema)]) -> Result<String, String> {
    let mut source = String::new();
    for (name, schema) in enums {
        let values = schema
            .get("enum")
            .ok_or("Expected an enum schema for runtime values")?;
        source.push_str(&format!(
            "export const {name} = {} as const;\n",
            serde_json::to_string(values).map_err(|error| error.to_string())?
        ));
    }
    Ok(source)
}
