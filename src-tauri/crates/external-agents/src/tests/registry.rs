use super::*;

#[test]
fn node_adapter_fails_when_npx_is_missing_and_rejects_unpinned_packages() {
    assert!(is_pinned_adapter_spec(
        "@agentclientprotocol/codex-acp@2.6.0"
    ));
    assert!(is_pinned_adapter_spec("simple-adapter@1.2.3-rc.1"));
    assert!(!is_pinned_adapter_spec(
        "@agentclientprotocol/codex-acp@latest"
    ));
    assert!(!is_pinned_adapter_spec("unpinned-package"));
    assert!(!is_pinned_adapter_spec("@1.0.0"));
    assert!(!is_pinned_adapter_spec("--eval@1.0.0"));
    assert!(!is_pinned_adapter_spec("@scope/bad/name@1.0.0"));

    let unpinned = node_adapter_command("any-package", "").expect_err("unpinned must fail");
    assert_eq!(
        unpinned.code,
        knovum_foundation::app_error::AppErrorCode::InvalidRequest
    );

    let err = node_adapter_command("@scope/pkg@1.0.0", "").expect_err("missing npx must fail");
    assert_eq!(
        err.code,
        knovum_foundation::app_error::AppErrorCode::AgentUnavailable
    );
    assert!(err
        .message
        .contains("Node.js package runner (npx) was not found in PATH"));
}
