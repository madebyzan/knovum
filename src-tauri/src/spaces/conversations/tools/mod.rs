use std::collections::{BTreeSet, HashMap};

use serde_json::json;
use sha2::{Digest, Sha256};

use crate::{
    ai::contracts::ModelToolDefinition,
    extensions::contracts::AgentToolBinding,
    spaces::actions::{self, discovery, SpaceActionDefinition},
};

pub struct CatalogToolBinding {
    pub source: AgentToolBinding,
    pub read_only: bool,
}

pub struct ToolCatalog {
    pub tools: Vec<ModelToolDefinition>,
    pub binding_by_wire_name: HashMap<String, CatalogToolBinding>,
    pub digest: String,
}

/// Projects the built-in Agent's Tier 1 Core tool surface:
/// - High-frequency progressive reading & publishing Actions (`list_space_resources`,
///   `search_knowledge`, `read_node`, `read_node_chunks`, `create_node`)
/// - CQRS progressive discovery & dispatch meta-tools (`list_space_actions`,
///   `query_space_action` [read-only], `invoke_space_action` [mutating])
/// - Local workspace command (`shell`)
pub fn project() -> Result<ToolCatalog, String> {
    let mut binding_by_wire_name = HashMap::new();
    let mut names = BTreeSet::new();
    let mut tools = Vec::new();

    for definition in actions::definitions()
        .iter()
        .filter(|definition| !actions::is_agent_inference(definition))
        .filter(|definition| {
            discovery::is_tier_one(definition.id, discovery::AgentSurface::Builtin)
        })
    {
        let wire_name = wire_name(definition);
        register_tool(
            &mut names,
            &mut tools,
            &mut binding_by_wire_name,
            ModelToolDefinition {
                name: wire_name,
                description: discovery::summary(definition.id).into(),
                input_schema: discovery::parameter_schema(definition, true),
            },
            CatalogToolBinding {
                source: AgentToolBinding::SpaceAction {
                    action_id: definition.id.into(),
                    action_version: definition.version,
                },
                read_only: definition.impact == actions::SpaceActionImpact::ReadOnly,
            },
        )?;
    }

    register_tool(
        &mut names,
        &mut tools,
        &mut binding_by_wire_name,
        list_space_actions_tool(),
        CatalogToolBinding {
            source: AgentToolBinding::ListSpaceActions,
            read_only: true,
        },
    )?;

    register_tool(
        &mut names,
        &mut tools,
        &mut binding_by_wire_name,
        query_space_action_tool(),
        CatalogToolBinding {
            source: AgentToolBinding::QuerySpaceAction,
            read_only: true,
        },
    )?;

    register_tool(
        &mut names,
        &mut tools,
        &mut binding_by_wire_name,
        invoke_space_action_tool(),
        CatalogToolBinding {
            source: AgentToolBinding::InvokeSpaceAction,
            read_only: false,
        },
    )?;

    register_tool(
        &mut names,
        &mut tools,
        &mut binding_by_wire_name,
        super::shell::definition(),
        CatalogToolBinding {
            source: AgentToolBinding::Command,
            read_only: false,
        },
    )?;

    let encoded = serde_json::to_vec(&tools).map_err(|error| error.to_string())?;
    Ok(ToolCatalog {
        tools,
        binding_by_wire_name,
        digest: hex::encode(Sha256::digest(encoded)),
    })
}

fn register_tool(
    names: &mut BTreeSet<String>,
    tools: &mut Vec<ModelToolDefinition>,
    bindings: &mut HashMap<String, CatalogToolBinding>,
    tool: ModelToolDefinition,
    binding: CatalogToolBinding,
) -> Result<(), String> {
    if !names.insert(tool.name.clone()) {
        return Err("tool-schema-invalid: deterministic tool name collision".into());
    }
    bindings.insert(tool.name.clone(), binding);
    tools.push(tool);
    Ok(())
}

impl ToolCatalog {
    pub fn extend(
        &mut self,
        snapshot: &crate::extensions::contracts::AgentExtensionSnapshot,
    ) -> Result<(), String> {
        for tool in &snapshot.tools {
            if self.binding_by_wire_name.contains_key(&tool.name) {
                return Err("agent-tool-wire-name-collision".into());
            }
            self.tools.push(ModelToolDefinition {
                name: tool.name.clone(),
                description: tool.description.clone(),
                input_schema: tool.input_schema.clone(),
            });
            self.binding_by_wire_name.insert(
                tool.name.clone(),
                CatalogToolBinding {
                    source: tool.binding.clone(),
                    read_only: tool.read_only,
                },
            );
        }
        self.digest = hex::encode(Sha256::digest(
            serde_json::to_vec(&(&self.digest, &snapshot.digest, &self.tools))
                .map_err(|error| error.to_string())?,
        ));
        Ok(())
    }

    pub fn action(&self, name: &str) -> Result<&'static SpaceActionDefinition, String> {
        match &self
            .binding_by_wire_name
            .get(name)
            .ok_or("agent-tool-not-selected")?
            .source
        {
            AgentToolBinding::SpaceAction {
                action_id,
                action_version,
            } => {
                let definition = actions::require(action_id)?;
                if definition.version != *action_version {
                    return Err("space-action-version-changed".into());
                }
                Ok(definition)
            }
            _ => Err("agent-tool-is-not-space-action".into()),
        }
    }
}

/// Wire name aligned 1:1 with MCP tool naming (`snake_case` of SpaceAction ID).
fn wire_name(definition: &SpaceActionDefinition) -> String {
    definition.id.replace('-', "_")
}

fn list_space_actions_tool() -> ModelToolDefinition {
    ModelToolDefinition {
        name: "list_space_actions".into(),
        description: "Inspect on-demand Space Actions and load their parameter schemas. Filter by category (knowledge, content, structure, generation) with optional includeSchemas=true, or pass actionId / actionIds to load exact schemas in one call.".into(),
        input_schema: json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "type": "object",
            "properties": {
                "category": {
                    "type": "string",
                    "enum": ["knowledge", "content", "structure", "generation"],
                    "description": "Optional domain category filter."
                },
                "includeSchemas": {
                    "type": "boolean",
                    "default": false,
                    "description": "When true with a category filter, returns full parameter schemas in one round-trip."
                },
                "actionId": {
                    "type": "string",
                    "minLength": 1,
                    "description": "Inspect one Action's full parameter schema."
                },
                "actionIds": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                    "maxItems": 16,
                    "description": "Inspect multiple Actions' full parameter schemas in one call."
                }
            },
            "additionalProperties": false
        }),
    }
}

fn query_space_action_tool() -> ModelToolDefinition {
    ModelToolDefinition {
        name: "query_space_action".into(),
        description: "Execute a read-only Space Action (such as list-object-types, list-relations, list-provenance, list-knowledge-events, find-relation-path, or list-ai-models). Safe for parallel and read-only research execution.".into(),
        input_schema: json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "type": "object",
            "properties": {
                "actionId": {
                    "type": "string",
                    "minLength": 1,
                    "description": "Read-only Space Action ID (e.g. list-object-types, list-relations, list-ai-models)."
                },
                "parameters": {
                    "type": "object",
                    "default": {},
                    "description": "Action parameters conforming to the schema from list_space_actions."
                }
            },
            "required": ["actionId"],
            "additionalProperties": false
        }),
    }
}

fn invoke_space_action_tool() -> ModelToolDefinition {
    ModelToolDefinition {
        name: "invoke_space_action".into(),
        description: "Execute a state-changing or generative Space Action (such as update-node, delete-nodes, render-document, commit-knowledge-changes, edit-space-structure, generate-image, or generate-video) through authorization and receipts. Inspect its schema with list_space_actions first.".into(),
        input_schema: json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "type": "object",
            "properties": {
                "actionId": {
                    "type": "string",
                    "minLength": 1,
                    "description": "Mutating or generative Space Action ID."
                },
                "parameters": {
                    "type": "object",
                    "description": "Action parameters conforming to the schema from list_space_actions."
                },
                "inputNodeIds": {
                    "type": "array",
                    "items": {"type": "string", "minLength": 1},
                    "maxItems": 64,
                    "description": "Optional exact source resource IDs in primary-first order when the Action accepts inputs."
                },
                "modelTarget": {
                    "type": "object",
                    "description": "Optional non-default model from list-ai-models for routed media generation Actions.",
                    "properties": {
                        "connectionId": {"type": "string", "minLength": 1},
                        "modelId": {"type": "string", "minLength": 1}
                    },
                    "required": ["connectionId", "modelId"],
                    "additionalProperties": false
                }
            },
            "required": ["actionId", "parameters"],
            "additionalProperties": false
        }),
    }
}

#[cfg(test)]
mod tests;
