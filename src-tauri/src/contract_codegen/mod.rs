use std::path::Path;

use schemars::{schema_for, Schema};
use ts_rs::Config;

#[cfg(test)]
mod action_schemas;
mod bindings;
mod commands;

pub fn export(project_root: &Path) -> Result<(), String> {
    let output = project_root.join("src/shared/contracts/generated");
    if output.exists() {
        std::fs::remove_dir_all(&output).map_err(io_error)?;
    }
    for domain in [
        "core",
        "ai",
        "dictation",
        "extensions",
        "settings",
        "spaces",
    ] {
        std::fs::create_dir_all(output.join(domain)).map_err(io_error)?;
    }
    let config = Config::new().with_out_dir(&output).with_large_int("number");
    bindings::export(&config)?;
    commands::export(&output.join("core"))?;
    export_tauri_events(&output.join("core"))?;
    export_runtime_values(&output.join("core"))?;
    let mut settings_values = enum_values_source(&[
        (
            "maintenanceOperations",
            schema_for!(crate::backup::contracts::MaintenanceOperation),
        ),
        (
            "maintenanceStatuses",
            schema_for!(crate::backup::contracts::MaintenanceStatus),
        ),
    ])?;
    settings_values.push_str(&format!(
        "export const gatewayConfig = {} as const;\n",
        serde_json::json!({
            "defaultPort": crate::local_gateway::contracts::DEFAULT_GATEWAY_PORT,
            "minPort": crate::local_gateway::contracts::MIN_GATEWAY_PORT,
            "maxPort": crate::local_gateway::contracts::MAX_GATEWAY_PORT,
            "maxExtensionIds": crate::local_gateway::contracts::MAX_EXTENSION_IDS,
            "maxExtensionIdLength": crate::local_gateway::contracts::MAX_EXTENSION_ID_LENGTH,
            "maxClientNameLength": crate::local_gateway::contracts::MAX_CLIENT_NAME_LENGTH,
            "host": crate::foundation::local_http::LOOPBACK_HOST,
            "mcpPath": crate::foundation::local_http::MCP_PATH,
            "bridgePath": crate::local_gateway::contracts::BRIDGE_API_PREFIX,
        })
    ));
    std::fs::write(output.join("settings/contract-values.ts"), settings_values)
        .map_err(io_error)?;
    write_json(
        &project_root.join("python/schemas/agent_runtime.schema.json"),
        &schema_for!(crate::agent_runtime::protocol::AgentWireSchemas),
    )?;
    let agent_values = format!(
        concat!(
            "# Generated from Rust contracts. Do not edit.\n",
            "PROTOCOL_VERSION = {}\n",
            "GRAPH_VERSION = {:?}\n",
            "MAX_FRAME_BYTES = {}\n",
            "MAX_PENDING_REQUESTS = {}\n",
            "RPC_METHODS: frozenset[str] = frozenset(\n{}\n)\n",
            "RESEARCH_EXCLUDED_TOOLS: frozenset[str] = frozenset(\n{}\n)\n",
        ),
        crate::agent_runtime::protocol::PROTOCOL_VERSION,
        crate::agent_runtime::protocol::GRAPH_VERSION,
        crate::agent_runtime::protocol::MAX_FRAME_BYTES,
        crate::agent_runtime::protocol::MAX_PENDING_REQUESTS,
        py_string_list(crate::agent_runtime::protocol::RPC_METHODS),
        py_string_list(crate::agent_runtime::protocol::RESEARCH_EXCLUDED_TOOLS),
    );
    let agent_contracts = project_root.join("python/src/knovum_agent_runtime/contracts");
    std::fs::create_dir_all(&agent_contracts).map_err(io_error)?;
    std::fs::write(agent_contracts.join("values.py"), agent_values).map_err(io_error)?;
    export_spaces_values(&output.join("spaces"))
}

fn export_tauri_events(core_output: &Path) -> Result<(), String> {
    use crate::foundation::tauri_events as ev;
    let source = format!(
        concat!(
            "// Generated from Rust contracts. Do not edit.\n",
            "import type {{ DictationSnapshot }} from \"../dictation/DictationSnapshot\";\n",
            "import type {{ LocalGatewayChangeEvent }} from \"../settings/LocalGatewayChangeEvent\";\n",
            "import type {{ EnrichmentJobUpdate }} from \"../spaces/EnrichmentJobUpdate\";\n",
            "import type {{ PublishJobUpdate }} from \"../spaces/PublishJobUpdate\";\n",
            "import type {{ PublishMetricsSyncUpdate }} from \"../spaces/PublishMetricsSyncUpdate\";\n",
            "import type {{ AppExitRequest }} from \"./AppExitRequest\";\n",
            "import type {{ DesktopNotificationAlert }} from \"./DesktopNotificationAlert\";\n",
            "import type {{ DesktopNotificationTarget }} from \"./DesktopNotificationTarget\";\n",
            "import type {{ QuickCaptureNavigatePayload }} from \"./QuickCaptureNavigatePayload\";\n",
            "import type {{ QuickCaptureOpenedPayload }} from \"./QuickCaptureOpenedPayload\";\n",
            "import type {{ UpdateSnapshot }} from \"./UpdateSnapshot\";\n\n",
            "export const tauriEvents = {{\n",
            "  commandsRun: {:?},\n",
            "  enrichmentUpdated: {:?},\n",
            "  enrichmentFailed: {:?},\n",
            "  dictationState: {:?},\n",
            "  appExitRequested: {:?},\n",
            "  updaterState: {:?},\n",
            "  spacesExternalChanged: {:?},\n",
            "  localGatewayChanged: {:?},\n",
            "  quickCaptureOpened: {:?},\n",
            "  quickCaptureNavigate: {:?},\n",
            "  notificationNavigate: {:?},\n",
            "  notificationAlert: {:?},\n",
            "  publishJobUpdated: {:?},\n",
            "  publishMetricsSyncUpdated: {:?},\n",
            "}} as const;\n\n",
            "export interface TauriEventMap {{\n",
            "  {:?}: string;\n",
            "  {:?}: EnrichmentJobUpdate;\n",
            "  {:?}: string;\n",
            "  {:?}: DictationSnapshot;\n",
            "  {:?}: AppExitRequest;\n",
            "  {:?}: UpdateSnapshot;\n",
            "  {:?}: string;\n",
            "  {:?}: LocalGatewayChangeEvent;\n",
            "  {:?}: QuickCaptureOpenedPayload;\n",
            "  {:?}: QuickCaptureNavigatePayload;\n",
            "  {:?}: DesktopNotificationTarget;\n",
            "  {:?}: DesktopNotificationAlert;\n",
            "  {:?}: PublishJobUpdate;\n",
            "  {:?}: PublishMetricsSyncUpdate;\n",
            "}}\n",
        ),
        ev::COMMANDS_RUN,
        ev::ENRICHMENT_UPDATED,
        ev::ENRICHMENT_FAILED,
        ev::DICTATION_STATE,
        ev::APP_EXIT_REQUESTED,
        ev::UPDATER_STATE,
        ev::SPACES_EXTERNAL_CHANGED,
        ev::LOCAL_GATEWAY_CHANGED,
        ev::QUICK_CAPTURE_OPENED,
        ev::QUICK_CAPTURE_NAVIGATE,
        ev::NOTIFICATION_NAVIGATE,
        ev::NOTIFICATION_ALERT,
        ev::PUBLISH_JOB_UPDATED,
        ev::PUBLISH_METRICS_SYNC_UPDATED,
        ev::COMMANDS_RUN,
        ev::ENRICHMENT_UPDATED,
        ev::ENRICHMENT_FAILED,
        ev::DICTATION_STATE,
        ev::APP_EXIT_REQUESTED,
        ev::UPDATER_STATE,
        ev::SPACES_EXTERNAL_CHANGED,
        ev::LOCAL_GATEWAY_CHANGED,
        ev::QUICK_CAPTURE_OPENED,
        ev::QUICK_CAPTURE_NAVIGATE,
        ev::NOTIFICATION_NAVIGATE,
        ev::NOTIFICATION_ALERT,
        ev::PUBLISH_JOB_UPDATED,
        ev::PUBLISH_METRICS_SYNC_UPDATED,
    );
    std::fs::write(core_output.join("tauri-events.ts"), source).map_err(io_error)
}

fn export_spaces_values(spaces_output: &Path) -> Result<(), String> {
    let relation_kinds = schema_for!(crate::spaces::knowledge::contracts::RelationKind);
    let relation_statuses = schema_for!(crate::spaces::knowledge::contracts::RelationStatus);
    let document_output_formats =
        schema_for!(crate::spaces::actions::catalog::parameters::DocumentOutputFormat);
    let source = format!(
        concat!(
            "// Generated from Rust contracts. Do not edit.\n",
            "export const maxKnowledgePassageBytes = {} as const;\n",
            "export const relationKinds = {} as const;\n",
            "export const relationStatuses = {} as const;\n",
            "export const documentOutputFormats = {} as const;\n",
            "export const visualKnowledgeLimits = {} as const;\n",
            "export const contentFootprints = {} as const;\n",
        ),
        crate::spaces::knowledge::indexing::MAX_KNOWLEDGE_PASSAGE_BYTES,
        relation_kinds
            .get("enum")
            .ok_or("Relation kinds must be an enum")?,
        relation_statuses
            .get("enum")
            .ok_or("Relation statuses must be an enum")?,
        document_output_formats
            .get("enum")
            .ok_or("Document output formats must be an enum")?,
        serde_json::json!({
            "description": crate::spaces::knowledge::validation::visual::MAX_DESCRIPTION,
            "detectedText": crate::spaces::knowledge::validation::visual::MAX_DETECTED_TEXT,
            "tags": crate::spaces::knowledge::validation::visual::MAX_TAGS,
            "tag": crate::spaces::knowledge::validation::visual::MAX_TAG,
        }),
        serde_json::to_value(
            crate::spaces::structure::content_size::FOOTPRINTS
                .into_iter()
                .collect::<std::collections::BTreeMap<_, _>>(),
        )
        .map_err(|error| error.to_string())?,
    );
    std::fs::write(spaces_output.join("contract-values.ts"), source).map_err(io_error)
}

fn write_json(path: &Path, value: &impl serde::Serialize) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    std::fs::write(path, bytes).map_err(io_error)
}

fn io_error(error: std::io::Error) -> String {
    error.to_string()
}

#[cfg(test)]
mod tests;

fn export_runtime_values(output: &Path) -> Result<(), String> {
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
            "providerKinds",
            schema_for!(knovum_ai::contracts::ProviderKind),
        ),
        (
            "executionCapabilities",
            schema_for!(knovum_ai::contracts::ExecutionCapability),
        ),
        (
            "modelSpecProvenances",
            schema_for!(knovum_ai::models::spec::ModelSpecProvenance),
        ),
        (
            "imageInputModes",
            schema_for!(knovum_ai::contracts::ImageInputMode),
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
            "chatModelProtocols",
            schema_for!(knovum_ai::contracts::ChatModelProtocol),
        ),
        (
            "externalAgentKinds",
            schema_for!(crate::external_agents::ExternalAgentKind),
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

fn py_string_list(items: &[&str]) -> String {
    let entries = items
        .iter()
        .map(|item| format!("        {item:?},"))
        .collect::<Vec<_>>()
        .join("\n");
    format!("    [\n{entries}\n    ]")
}

fn enum_values_source(enums: &[(&str, Schema)]) -> Result<String, String> {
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
