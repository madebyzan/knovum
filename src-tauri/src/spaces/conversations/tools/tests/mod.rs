use serde_json::json;

use crate::{
    extensions::contracts::AgentToolBinding,
    spaces::actions::{self, discovery},
};

#[test]
fn tier_one_core_tools_are_aligned_with_mcp_and_do_not_require_preselected_resource_ids() {
    let catalog = super::project().unwrap();
    for (id, wire, parameters) in [
        (
            "list-space-resources",
            "list_space_resources",
            json!({"offset":0,"limit":40}),
        ),
        (
            "search-knowledge",
            "search_knowledge",
            json!({"query":"图片","limit":20}),
        ),
        ("read-node", "read_node", json!({"nodeId":"known-node"})),
        (
            "read-node-chunks",
            "read_node_chunks",
            json!({"nodeId":"known-node","offset":0,"limit":20}),
        ),
        (
            "create-node",
            "create_node",
            json!({"kind":"markdown","title":"Summary","content":"Body"}),
        ),
    ] {
        let definition = actions::require(id).unwrap();
        assert!(definition.input_roles.is_empty());
        let tool = catalog
            .tools
            .iter()
            .find(|tool| tool.name == wire)
            .unwrap_or_else(|| panic!("missing Tier 1 tool {wire}"));
        assert!(matches!(
            &catalog.binding_by_wire_name[&tool.name].source,
            AgentToolBinding::SpaceAction { action_id, .. } if action_id == id
        ));
        assert!(tool.input_schema["properties"]
            .get("inputNodeIds")
            .is_none());
        let validator = jsonschema::validator_for(&tool.input_schema).unwrap();
        assert!(validator.is_valid(&parameters), "{id}");
    }
}

#[test]
fn progressive_catalog_exposes_only_tier_one_and_meta_tools_preserving_effect_classification() {
    let catalog = super::project().unwrap();
    let mut names: Vec<&str> = catalog
        .tools
        .iter()
        .map(|tool| tool.name.as_str())
        .collect();
    names.sort_unstable();
    assert_eq!(
        names,
        vec![
            "create_node",
            "invoke_space_action",
            "list_space_actions",
            "list_space_resources",
            "query_space_action",
            "read_node",
            "read_node_chunks",
            "run_command",
            "search_knowledge",
        ]
    );

    assert!(catalog.binding_by_wire_name["list_space_actions"].read_only);
    assert!(catalog.binding_by_wire_name["query_space_action"].read_only);
    assert!(!catalog.binding_by_wire_name["invoke_space_action"].read_only);
    let list_tool = catalog
        .tools
        .iter()
        .find(|tool| tool.name == "list_space_actions")
        .unwrap();
    assert!(list_tool.input_schema["properties"]
        .get("includeSchemas")
        .is_some());
    for binding in catalog.binding_by_wire_name.values() {
        if let AgentToolBinding::SpaceAction { action_id, .. } = &binding.source {
            let definition = actions::require(action_id).unwrap();
            assert!(!actions::is_agent_inference(definition));
            assert!(discovery::is_tier_one(
                action_id,
                discovery::AgentSurface::Builtin
            ));
            assert_eq!(
                binding.read_only,
                definition.impact == actions::SpaceActionImpact::ReadOnly
            );
        }
    }
}

#[test]
fn tier_two_actions_are_discovered_progressively_with_valid_agent_schemas() {
    let generate_image =
        discovery::action_specification(actions::require("generate-image").unwrap(), true);
    let image_schema = &generate_image["parametersSchema"];
    assert_eq!(image_schema["properties"]["inputNodeIds"]["minItems"], 0);
    let image_validator = jsonschema::validator_for(image_schema).unwrap();
    assert!(image_validator.is_valid(&json!({
        "title": "Harbour",
        "prompt": "A harbour at dawn",
        "aspectRatio": "16:9"
    })));

    let list_models =
        discovery::action_specification(actions::require("list-ai-models").unwrap(), true);
    let list_validator = jsonschema::validator_for(&list_models["parametersSchema"]).unwrap();
    assert!(list_validator.is_valid(&json!({})));
    assert!(list_validator.is_valid(&json!({"capability": "video-generation"})));

    let generate_video =
        discovery::action_specification(actions::require("generate-video").unwrap(), true);
    let video_schema = &generate_video["parametersSchema"];
    assert!(video_schema["properties"].get("modelTarget").is_some());
    let video_validator = jsonschema::validator_for(video_schema).unwrap();
    assert!(video_validator.is_valid(&json!({
        "title": "Clip",
        "prompt": "A boat on a lake",
        "inputMode": "text-to-video",
        "aspectRatio": "16:9",
        "durationSeconds": 5,
        "modelTarget": { "connectionId": "conn-1", "modelId": "model-1" }
    })));
}
