use std::{collections::HashMap, sync::LazyLock};

use serde::{Deserialize, Serialize, Serializer};
use serde_json::Value;

use crate::ai::contracts::{ExecutionCapability, RoutingPurpose};
use crate::ai::tasks::TaskTargetSelection;
use crate::foundation::app_error::AppError;

pub(crate) mod canvas;
mod canvas_inputs;
pub(crate) mod catalog;
pub(crate) mod discovery;
pub(crate) mod input_selection;
mod invocation;

#[cfg(test)]
mod tests;

#[derive(Clone, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceActionDefinition {
    pub id: &'static str,
    pub version: u16,
    pub category: SpaceActionCategory,
    pub impact: SpaceActionImpact,
    pub execution_mode: SpaceActionExecutionMode,
    pub scope: SpaceActionScope,
    pub tier: SpaceActionTier,
    pub input_consistency: SpaceActionInputConsistency,
    pub execution_capability: Option<ExecutionCapability>,
    pub routing_purpose: Option<RoutingPurpose>,
    pub input_roles: &'static [SpaceActionInputRole],
    /// How many input resources a Run needs. A generation reads selected resources as references
    /// when there are any and works from its prompt alone when there are none.
    pub min_inputs: usize,
    pub collection_input: Option<SpaceActionCollectionInput>,
    #[serde(serialize_with = "serialize_parameter_schema")]
    #[ts(type = "Record<string, unknown>")]
    pub parameters_schema: ParameterSchemaFactory,
    pub output_contract: SpaceActionOutputContract,
}

#[derive(
    Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[serde(rename_all = "kebab-case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionCategory {
    Reading,
    Content,
    Knowledge,
    Structure,
    Generation,
    ImageEditing,
    VideoEditing,
    Derivation,
}

impl SpaceActionCategory {
    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim() {
            "reading" => Ok(Self::Reading),
            "content" => Ok(Self::Content),
            "knowledge" => Ok(Self::Knowledge),
            "structure" => Ok(Self::Structure),
            "generation" => Ok(Self::Generation),
            "image-editing" => Ok(Self::ImageEditing),
            "video-editing" => Ok(Self::VideoEditing),
            "derivation" => Ok(Self::Derivation),
            other => Err(format!(
                "action-category-invalid: unknown category '{other}'; expected one of reading, content, knowledge, structure, generation, image-editing, video-editing, derivation"
            )),
        }
    }

    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Reading => "reading",
            Self::Content => "content",
            Self::Knowledge => "knowledge",
            Self::Structure => "structure",
            Self::Generation => "generation",
            Self::ImageEditing => "image-editing",
            Self::VideoEditing => "video-editing",
            Self::Derivation => "derivation",
        }
    }
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "spaces/")]
pub struct SpaceActionCollectionInput {
    pub kind: &'static str,
    pub role: &'static str,
    pub max_items: usize,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionImpact {
    ReadOnly,
    CreatesResource,
    MutatesResource,
    DeletesResource,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionExecutionMode {
    Immediate,
    Durable,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionScope {
    SingleSpace,
    CrossSpace,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionTier {
    /// Direct Tier 1 core tool on Built-in Agent, Desktop ACP MCP, and External MCP.
    Core,
    /// Direct Tier 1 tool on Built-in Agent; progressive Tier 2 Action on Desktop/External MCP.
    BuiltinCore,
    /// Progressive Tier 2 on-demand Action across conversational surfaces (subject to policy & media).
    OnDemand,
    /// Interactive canvas-only Action (not exposed to conversational Agents or MCP).
    CanvasOnly,
}

#[derive(Clone, Copy, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionInputConsistency {
    PinnedRevision,
}

pub type ParameterSchemaFactory = fn() -> &'static Value;

#[derive(Clone, Copy, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionInputRole {
    Image,
    Knowledge,
    Video,
}

#[derive(Clone, Copy, Eq, PartialEq, Serialize, schemars::JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SpaceActionOutputContract {
    AiModels,
    Document,
    Image,
    KnowledgeChangeReceipt,
    KnowledgeEvents,
    KnowledgeHealth,
    KnowledgeNode,
    NodeAnnotations,
    NodeChunks,
    ObjectTypes,
    Provenance,
    ProvenanceReview,
    RelationPath,
    ResourceReceipt,
    SearchResults,
    SpaceEditReceipt,
    SpaceNodes,
    SpaceRelations,
    SpaceStructure,
    SpaceTransferReceipt,
    Video,
    WebpageCaptureReceipt,
}

/// Optional non-default model override passed by conversational Agents or MCP clients
/// when invoking a routed media-generation Action (`run_action`).
#[derive(Clone, Debug, Deserialize, Serialize, schemars::JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestedModelTarget {
    /// Connection ID from `list-ai-models`.
    #[schemars(length(min = 1))]
    pub connection_id: String,
    /// Provider model ID from `list-ai-models`.
    #[schemars(length(min = 1))]
    pub model_id: String,
}

impl RequestedModelTarget {
    pub fn into_task_selection(self) -> TaskTargetSelection {
        TaskTargetSelection::Model {
            connection_id: self.connection_id,
            model_id: self.model_id,
            temperature: 0.2,
        }
    }
}

pub fn definitions() -> &'static [SpaceActionDefinition] {
    catalog::ACTIONS
}

pub fn require(action_id: &str) -> Result<&'static SpaceActionDefinition, String> {
    catalog::ACTIONS
        .iter()
        .find(|definition| definition.id == action_id)
        .ok_or_else(|| format!("SpaceAction is not registered: {action_id}"))
}

fn compiled_validator(
    definition: &SpaceActionDefinition,
) -> Result<&'static jsonschema::Validator, String> {
    static VALIDATORS: LazyLock<HashMap<&'static str, jsonschema::Validator>> =
        LazyLock::new(|| {
            catalog::ACTIONS
                .iter()
                .map(|def| {
                    let validator = jsonschema::validator_for((def.parameters_schema)())
                        .expect("registered SpaceAction schema must compile");
                    (def.id, validator)
                })
                .collect()
        });
    VALIDATORS
        .get(definition.id)
        .ok_or_else(|| format!("SpaceAction schema is not compiled: {}", definition.id))
}

pub fn validate_parameters(
    definition: &SpaceActionDefinition,
    value: &Value,
) -> Result<(), String> {
    let validator = compiled_validator(definition)?;
    if let Err(error) = validator.validate(value) {
        return Err(format!("SpaceAction parameters are invalid: {error}"));
    }
    if is_image_transform(definition.id) {
        let parameters: crate::spaces::derivation::image_operations::contracts::ImageTransformParameters = serde_json::from_value(value.clone()).map_err(crate::spaces::db::json_error)?;
        if parameters.title.trim().is_empty() {
            return Err("Image output title must not be blank".into());
        }
        parameters.operation.validate()?;
        parameters.execution.validate(&parameters.operation)?;
        if parameters.operation.action().kind() != definition.id {
            return Err("Image operation does not match its Action identity".into());
        }
    }
    Ok(())
}

pub fn parameter_schema(definition: &SpaceActionDefinition) -> Value {
    (definition.parameters_schema)().clone()
}

fn serialize_parameter_schema<S>(
    factory: &ParameterSchemaFactory,
    serializer: S,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    factory().serialize(serializer)
}

pub(crate) use invocation::{
    invoke_in_transaction, ActionInvocationOutcome, ActionInvocationRequest,
};

pub(crate) async fn invoke_with_app(
    app: &tauri::AppHandle,
    mut request: ActionInvocationRequest,
) -> Result<ActionInvocationOutcome, AppError> {
    resolve_target(app, &mut request)?;
    invocation::invoke_with_app(app, crate::spaces::db::pool(app).await?, request).await
}

fn resolve_target(
    app: &tauri::AppHandle,
    request: &mut ActionInvocationRequest,
) -> Result<(), AppError> {
    let definition = require(&request.action_id)?;
    if let Some(purpose) = definition.routing_purpose {
        let inputs = request
            .input_snapshot
            .as_object_mut()
            .ok_or_else(|| AppError::action_input_invalid("inputSnapshot must be an object"))?;
        let targets = inputs
            .entry("targets")
            .or_insert_with(|| serde_json::json!({}))
            .as_object_mut()
            .ok_or_else(|| AppError::action_input_invalid("targets must be an object"))?;
        let target = match targets.get(definition.id) {
            Some(value) => {
                serde_json::from_value(value.clone()).map_err(crate::spaces::db::json_error)?
            }
            None => crate::ai::settings::default_selection(app, purpose)?,
        };
        crate::ai::settings::resolve_task(
            app,
            target.clone(),
            definition
                .execution_capability
                .ok_or("action-target-invalid: execution capability missing")?,
        )?;
        targets.insert(
            definition.id.into(),
            serde_json::to_value(target).map_err(crate::spaces::db::json_error)?,
        );
    }
    Ok(())
}

pub(crate) fn is_image_transform(action_id: &str) -> bool {
    matches!(
        action_id,
        "upscale-image"
            | "generate-image-angle"
            | "remove-image-object"
            | "remove-image-background"
            | "extract-image-selection"
            | "generate-image-depth"
    )
}

/// Text-inference Actions (`RoutingPurpose::Agent`) exist for direct canvas derivations.
/// Conversational Agents perform reasoning in their own runtime and publish results directly
/// instead of re-entering a nested text-generation Action.
pub(crate) fn is_agent_inference(definition: &SpaceActionDefinition) -> bool {
    definition.routing_purpose == Some(RoutingPurpose::Agent)
}
