use super::*;

#[test]
fn a_desktop_agent_reads_source_files_itself_and_is_never_told_to_stay_off_them() {
    // Codex obeyed "never look on the local filesystem" over its attachment's path and summarised
    // a slide deck kept as pictures from its metadata alone.
    let policy = external_agent(false, ConfiguredMedia::default());
    assert!(policy.contains("open the source file with your own tools"));
    assert!(policy.contains("get_node_asset"));
    assert!(!policy.contains("only access"));
    assert!(!policy.contains("never look for Space data"));
    assert!(!policy.contains("generate-image"));
    assert!(policy.contains("commit-knowledge-changes"));
}

#[test]
fn skill_discovery_is_asked_for_only_when_skills_are_selected() {
    let none = ConfiguredMedia::default();
    assert!(!external_agent(false, none).contains("list_skills"));
    assert!(external_agent(true, none).contains("list_skills"));
}

#[test]
fn the_builtin_agent_is_told_its_working_directory_and_this_computers_shell() {
    let media = ConfiguredMedia {
        image: true,
        video: false,
    };
    let policy = builtin_agent("{}", media);
    assert!(policy.contains(&super::super::shell::instructions()));
    assert!(policy.ends_with(&space_snapshot("{}")));
    assert!(policy.contains("generate-image"));
    assert!(!policy.contains("generate-video"));
}

#[test]
fn agents_cite_markdown_documents_and_keep_internal_cite_ids_out_of_non_markdown_deliverables() {
    let policy = external_agent(false, ConfiguredMedia::default());
    assert!(policy.contains("Markdown deliverables (.md) become grounded Knovum canvas documents"));
    assert!(policy.contains("never put Knovum internal cite IDs"));
    assert!(policy.contains("inside non-Markdown files"));
    assert!(CONVERSATION_CITATIONS.contains("in Markdown documents published to Knovum"));
    assert!(CONVERSATION_CITATIONS.contains("never inside non-Markdown deliverable files"));
}

#[test]
fn desktop_agent_prompt_uses_session_mcp_server_name_distinct_from_local_gateway() {
    assert_ne!(DESKTOP_AGENT_MCP_SERVER_NAME, "knovum");
    let policy = external_agent(false, ConfiguredMedia::default());
    assert!(policy.contains(&format!("MCP server named {DESKTOP_AGENT_MCP_SERVER_NAME}")));
    assert!(policy.contains(&format!("mcp__{DESKTOP_AGENT_MCP_SERVER_NAME}__")));
}
