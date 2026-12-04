use super::*;

#[test]
fn local_user_grant_owns_principal_scope_and_named_ttl() {
    let grant = local_user_grant(
        "grant".into(),
        RunScope::Space {
            space_id: "space".into(),
        },
        vec!["create-node".into()],
        42,
    )
    .unwrap();
    assert_eq!(grant.principal.kind, PrincipalKind::User);
    assert_eq!(grant.principal.id, "local-user");
    assert_eq!(grant.read_space_ids, vec!["space".to_string()]);
    assert_eq!(grant.write_space_ids, vec!["space".to_string()]);
    assert_eq!(grant.action_ids, vec!["create-node".to_string()]);
    assert_eq!(grant.valid_until, 42 + LOCAL_USER_GRANT_TTL_MS);
}

#[test]
fn application_grants_cannot_inherit_space_permissions() {
    let grant = local_user_grant("grant".into(), RunScope::Application, Vec::new(), 42).unwrap();
    assert_eq!(grant.scope, RunScope::Application);
    assert!(grant.read_space_ids.is_empty());
    assert!(grant.write_space_ids.is_empty());
    assert!(grant.action_ids.is_empty());
    assert!(grant.require_application(42).is_ok());
    assert!(local_user_grant(
        "invalid".into(),
        RunScope::Application,
        vec!["create-node".into()],
        42,
    )
    .is_err());
}

#[test]
fn external_agent_grant_preserves_the_explicit_action_set() {
    let grant = external_agent_grant(
        "grant".into(),
        "space".into(),
        "agent".into(),
        vec!["read-node".into(), "create-node".into()],
        42,
    );
    assert_eq!(grant.principal.kind, PrincipalKind::ExternalAgent);
    assert_eq!(grant.principal.id, "agent");
    assert_eq!(
        grant.action_ids,
        vec!["read-node".to_string(), "create-node".to_string()]
    );
    assert_eq!(grant.valid_until, 42 + EXTERNAL_AGENT_GRANT_TTL_MS);
}

#[test]
fn mcp_client_grant_reads_only_its_space_unless_write_was_approved() {
    let read_only = mcp_client_grant(
        "grant".into(),
        "space-a".into(),
        "authorization".into(),
        None,
        42,
    );
    assert_eq!(read_only.principal.kind, PrincipalKind::ExternalAgent);
    assert!(read_only.require_read("space-a", 42).is_ok());
    assert!(read_only
        .require_read("space-b", 42)
        .unwrap_err()
        .starts_with("permission-denied"));
    assert!(read_only
        .require_action("space-a", "create-node", 42)
        .unwrap_err()
        .contains("write scope"));
    assert!(read_only
        .require_read("space-a", 43 + EXTERNAL_AGENT_GRANT_TTL_MS)
        .unwrap_err()
        .starts_with("grant-expired"));

    let writer = mcp_client_grant(
        "grant".into(),
        "space-a".into(),
        "authorization".into(),
        Some(vec!["create-node".into()]),
        42,
    );
    assert!(writer.require_action("space-a", "create-node", 42).is_ok());
    assert!(writer.require_action("space-b", "create-node", 42).is_err());
}
