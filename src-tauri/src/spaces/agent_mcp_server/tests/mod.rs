#[test]
fn every_listed_tool_schema_is_mcp_conformant() {
    // One boolean property schema makes reference-SDK clients reject the whole listing, which
    // leaves a desktop Agent with no Knovum tool at all.
    for tool in super::SpaceMcpServer::tool_router().list_all() {
        let mut schema = (*tool.input_schema).clone();
        knovum_extensions::mcp::tool_schema::conform(&mut schema);
        assert_eq!(
            schema, *tool.input_schema,
            "{} declares a boolean property schema",
            tool.name
        );
    }
}

#[test]
fn progressive_action_meta_tools_publish_cqrs_discovery_and_dispatch_contracts() {
    let tools = super::SpaceMcpServer::tool_router().list_all();
    let list_actions = tools
        .iter()
        .find(|tool| tool.name == "list_actions")
        .expect("registered list_actions tool");
    for field in [
        "spaceId",
        "category",
        "includeSchemas",
        "actionId",
        "actionIds",
    ] {
        assert!(
            list_actions.input_schema["properties"].get(field).is_some(),
            "list_actions missing {field}"
        );
    }
    assert!(list_actions
        .annotations
        .as_ref()
        .unwrap()
        .read_only_hint
        .unwrap());

    let query = tools
        .iter()
        .find(|tool| tool.name == "query_action")
        .expect("registered query_action tool");
    assert!(query.annotations.as_ref().unwrap().read_only_hint.unwrap());
    assert!(query.input_schema["properties"].get("spaceId").is_some());
    assert!(query.input_schema["properties"].get("actionId").is_some());
    assert!(query.input_schema["properties"]
        .get("actionVersion")
        .is_none());

    let run = tools
        .iter()
        .find(|tool| tool.name == "run_action")
        .expect("registered run_action tool");
    assert!(
        run.input_schema["properties"]
            .get("actionVersion")
            .is_none(),
        "actionVersion must be resolved server-side instead of passed by the LLM"
    );
    let required = run.input_schema["required"].as_array().unwrap();
    assert!(
        !required.iter().any(|field| field == "idempotencyKey"),
        "idempotencyKey should be optional and auto-generated when omitted"
    );
    for field in ["parameters", "inputSnapshot", "expectedRevisions"] {
        assert_eq!(run.input_schema["properties"][field]["type"], "object");
    }
    assert!(run.input_schema["properties"].get("inputNodeIds").is_some());
    assert!(run.input_schema["properties"].get("modelTarget").is_some());
}

#[test]
fn tier_one_mcp_tools_are_aligned_and_specialized_actions_stay_progressive() {
    let tools = super::SpaceMcpServer::tool_router().list_all();
    for name in [
        "list_nodes",
        "search_nodes",
        "read_node",
        "read_node_chunks",
        "get_structure",
        "get_node_asset",
    ] {
        let tool = tools
            .iter()
            .find(|tool| tool.name == name)
            .unwrap_or_else(|| panic!("registered read tool {name}"));
        assert!(tool.input_schema["properties"].get("spaceId").is_some());
        assert!(tool.annotations.as_ref().unwrap().read_only_hint.unwrap());
        if name == "get_node_asset" {
            assert!(tool.input_schema["required"]
                .as_array()
                .unwrap()
                .iter()
                .any(|field| field == "assetRevision"));
        }
    }
    let list_nodes = tools
        .iter()
        .find(|tool| tool.name == "list_nodes")
        .expect("list_nodes");
    for field in ["kind", "tag", "sectionId"] {
        assert!(list_nodes.input_schema["properties"].get(field).is_some());
    }
    let search = tools
        .iter()
        .find(|tool| tool.name == "search_nodes")
        .expect("search_nodes");
    for field in [
        "spaceId",
        "spaceIds",
        "query",
        "url",
        "nodeIds",
        "roles",
        "kind",
        "tag",
        "sectionId",
        "mode",
        "includeObjects",
    ] {
        assert!(
            search.input_schema["properties"].get(field).is_some(),
            "search_nodes missing {field}"
        );
    }
    assert!(tools.iter().any(|tool| tool.name == "get_run"));
    assert!(tools.iter().any(|tool| tool.name == "control_run"));

    // Legacy / overlapping / redundant-prefix tool names must never reappear.
    for removed in [
        "list_space_resources",
        "list_space_actions",
        "query_space_action",
        "invoke_space_action",
        "search_knowledge",
        "match_knowledge",
        "capture_content",
        "get_node",
        "list_object_types",
        "list_relations",
        "list_provenance",
        "list_knowledge_events",
        "find_relation_path",
        "commit_knowledge_changes",
        "list_run_events",
        "pause_run",
        "resume_run",
        "cancel_run",
        "retry_run",
        "list_selected_skills",
        "read_selected_skill",
    ] {
        assert!(
            !tools.iter().any(|tool| tool.name == removed),
            "{removed} should not be exposed as a flat Tier 1 MCP tool"
        );
    }
    for skill_tool in ["list_skills", "read_skill"] {
        let tool = tools
            .iter()
            .find(|tool| tool.name == skill_tool)
            .unwrap_or_else(|| panic!("registered skill tool {skill_tool}"));
        assert!(tool.annotations.as_ref().unwrap().read_only_hint.unwrap());
    }
}

#[test]
fn desktop_agent_mcp_server_name_avoids_external_gateway_collision() {
    let name = crate::spaces::conversations::prompt_policy::DESKTOP_AGENT_MCP_SERVER_NAME;
    assert_ne!(name, "knovum");
    assert!(!name.is_empty());
    assert!(name
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_'));
}
