use agent_client_protocol::schema::v1::{RequestPermissionOutcome, RequestPermissionRequest};
use tokio_util::sync::CancellationToken;

use super::{authorize, SessionPolicy};
use crate::{ExternalAgentPermissionPolicy, TaintLevel};

fn permission_request(options: serde_json::Value) -> RequestPermissionRequest {
    serde_json::from_value(serde_json::json!({
        "sessionId": "session",
        "toolCall": {"toolCallId": "call"},
        "options": options,
    }))
    .unwrap()
}

#[test]
fn workspace_scoped_selects_allow_once_and_never_allow_always() {
    let request = permission_request(serde_json::json!([
        {"optionId": "reject", "name": "Reject", "kind": "reject_once"},
        {"optionId": "once", "name": "Allow Once", "kind": "allow_once"},
        {"optionId": "persistent", "name": "Always", "kind": "allow_always"}
    ]));
    let policy = SessionPolicy {
        permission_policy: ExternalAgentPermissionPolicy::WorkspaceScoped,
        taint: TaintLevel::Clean,
        downgrade_on_untrusted: true,
    };
    let response = authorize(&request, &policy, &CancellationToken::new()).unwrap();
    let RequestPermissionOutcome::Selected(selection) = response.outcome else {
        panic!("expected scoped allow_once selection");
    };
    assert_eq!(selection.option_id.to_string(), "once");
}

#[test]
fn untrusted_taint_monotonically_downgrades_workspace_scoped_grants() {
    let request = permission_request(serde_json::json!([
        {"optionId": "reject", "name": "Reject", "kind": "reject_once"},
        {"optionId": "once", "name": "Allow Once", "kind": "allow_once"},
        {"optionId": "persistent", "name": "Always", "kind": "allow_always"}
    ]));
    let mut policy = SessionPolicy {
        permission_policy: ExternalAgentPermissionPolicy::WorkspaceScoped,
        taint: TaintLevel::UserAuthored,
        downgrade_on_untrusted: true,
    };
    policy.record_taint(TaintLevel::ExternalUntrusted);
    assert_eq!(
        policy.effective_policy(),
        ExternalAgentPermissionPolicy::ReadOnly
    );

    // Monotonic ratchet: clean input afterwards cannot clear untrusted taint.
    policy.record_taint(TaintLevel::Clean);
    assert!(policy.taint.is_untrusted());

    let response = authorize(&request, &policy, &CancellationToken::new()).unwrap();
    let RequestPermissionOutcome::Selected(selection) = response.outcome else {
        panic!("expected explicit rejection after untrusted taint downgrade");
    };
    assert_eq!(selection.option_id.to_string(), "reject");
}

#[test]
fn default_ask_policy_never_auto_approves_permissions() {
    let request = permission_request(serde_json::json!([
        {"optionId": "reject", "name": "Reject", "kind": "reject_once"},
        {"optionId": "once", "name": "Allow Once", "kind": "allow_once"}
    ]));
    let response = authorize(
        &request,
        &SessionPolicy::default(),
        &CancellationToken::new(),
    )
    .unwrap();
    let RequestPermissionOutcome::Selected(selection) = response.outcome else {
        panic!("expected reject under Ask policy without interactive approver");
    };
    assert_eq!(selection.option_id.to_string(), "reject");
}

#[test]
fn cancellation_always_cancels_permission_request() {
    let cancellation = CancellationToken::new();
    cancellation.cancel();
    let response = authorize(
        &permission_request(serde_json::json!([])),
        &SessionPolicy::default(),
        &cancellation,
    )
    .unwrap();
    assert!(matches!(
        response.outcome,
        RequestPermissionOutcome::Cancelled
    ));
}
