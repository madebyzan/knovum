#[test]
fn every_listed_tool_schema_is_mcp_conformant() {
    // One boolean property schema makes reference-SDK clients reject the whole listing, which
    // leaves a desktop Agent with no Knovum tool at all.
    for tool in super::SpaceMcpServer::tool_router().list_all() {
        let mut schema = (*tool.input_schema).clone();
        crate::extensions::mcp::tool_schema::conform(&mut schema);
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
        .find(|tool| tool.name == "list_space_actions")
        .expect("registered list_space_actions tool");
    for field in ["category", "include_schemas", "action_id", "action_ids"] {
        assert!(
            list_actions.input_schema["properties"].get(field).is_some(),
            "list_space_actions missing {field}"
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
        .find(|tool| tool.name == "query_space_action")
        .expect("registered query_space_action tool");
    assert!(query.annotations.as_ref().unwrap().read_only_hint.unwrap());
    assert!(query.input_schema["properties"].get("action_id").is_some());
    assert!(query.input_schema["properties"]
        .get("action_version")
        .is_none());

    let invoke = tools
        .iter()
        .find(|tool| tool.name == "invoke_space_action")
        .expect("registered invoke tool");
    assert!(
        invoke.input_schema["properties"]
            .get("action_version")
            .is_none(),
        "action_version must be resolved server-side instead of passed by the LLM"
    );
    let required = invoke.input_schema["required"].as_array().unwrap();
    assert!(
        !required.iter().any(|field| field == "idempotency_key"),
        "idempotency_key should be optional and auto-generated when omitted"
    );
    for field in ["parameters", "input_snapshot", "expected_revisions"] {
        assert_eq!(invoke.input_schema["properties"][field]["type"], "object");
    }
}

#[test]
fn tier_one_mcp_tools_are_aligned_and_specialized_actions_stay_progressive() {
    let tools = super::SpaceMcpServer::tool_router().list_all();
    for name in [
        "list_space_resources",
        "search_knowledge",
        "read_node",
        "read_node_chunks",
        "get_node_asset",
    ] {
        let tool = tools
            .iter()
            .find(|tool| tool.name == name)
            .unwrap_or_else(|| panic!("registered read tool {name}"));
        assert!(tool.input_schema["properties"].get("space_id").is_some());
        assert!(tool.annotations.as_ref().unwrap().read_only_hint.unwrap());
        if name == "get_node_asset" {
            assert!(tool.input_schema["required"]
                .as_array()
                .unwrap()
                .iter()
                .any(|field| field == "asset_revision"));
        }
    }
    let search = tools
        .iter()
        .find(|tool| tool.name == "search_knowledge")
        .expect("search_knowledge");
    assert!(search.input_schema["properties"].get("node_ids").is_some());
    assert!(search.input_schema["properties"].get("roles").is_some());
    assert!(tools.iter().any(|tool| tool.name == "get_run"));
    assert!(tools.iter().any(|tool| tool.name == "control_run"));

    // Specialized knowledge-graph Actions and legacy aliases must not bloat Tier 1 top-level tools;
    // they are discovered progressively through list_space_actions / query_space_action / invoke_space_action.
    for removed in [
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
    ] {
        assert!(
            !tools.iter().any(|tool| tool.name == removed),
            "{removed} should not be exposed as a flat Tier 1 MCP tool"
        );
    }
}

#[test]
fn mcp_client_surfaces_offer_only_the_tools_their_scope_allows() {
    use super::surface::ToolSurface;
    let offered = |surface: ToolSurface| -> Vec<String> {
        let mut names: Vec<String> = super::SpaceMcpServer::tool_router()
            .list_all()
            .into_iter()
            .map(|tool| tool.name.into_owned())
            .filter(|name| surface.offers(name))
            .collect();
        names.sort();
        names
    };
    assert_eq!(
        offered(ToolSurface::ClientRead),
        [
            "list_space_resources",
            "read_node",
            "read_node_chunks",
            "search_knowledge"
        ]
    );
    assert_eq!(
        offered(ToolSurface::ClientWrite),
        [
            "get_run",
            "invoke_space_action",
            "list_space_actions",
            "list_space_resources",
            "query_space_action",
            "read_node",
            "read_node_chunks",
            "search_knowledge"
        ]
    );
    assert_eq!(
        offered(ToolSurface::DesktopAgent).len(),
        super::SpaceMcpServer::tool_router().list_all().len()
    );
}
