use std::{path::Path, sync::Arc};

use agent_client_protocol::schema::v1::{RequestPermissionOutcome, RequestPermissionRequest};
use tokio_util::sync::CancellationToken;

use super::{authorize, ApprovalPolicy};
use crate::{AgentApprovalDecision, AgentApprovalMode};

fn permission_request(tool_call: serde_json::Value) -> RequestPermissionRequest {
    serde_json::from_value(serde_json::json!({
        "sessionId": "session",
        "toolCall": tool_call,
        "options": [
            {"optionId": "reject", "name": "Reject", "kind": "reject_once"},
            {"optionId": "once", "name": "Allow Once", "kind": "allow_once"},
            {"optionId": "persistent", "name": "Always", "kind": "allow_always"}
        ],
    }))
    .unwrap()
}

#[tokio::test]
async fn full_access_auto_approves_execute_with_allow_once() {
    let request = permission_request(serde_json::json!({
        "toolCallId": "call",
        "kind": "execute",
        "title": "Run shell script"
    }));
    let policy = ApprovalPolicy::new(AgentApprovalMode::FullAccess);
    let response = authorize(
        &request,
        Path::new("/tmp/workspace"),
        &policy,
        &CancellationToken::new(),
    )
    .await
    .unwrap();
    let RequestPermissionOutcome::Selected(selection) = response.outcome else {
        panic!("expected allow_once selection");
    };
    assert_eq!(selection.option_id.to_string(), "once");
}

#[tokio::test]
async fn workspace_auto_approves_in_workspace_edit_and_prompts_for_execute() {
    let workspace = Path::new("/tmp/knovum-workspace");
    let edit_req = permission_request(serde_json::json!({
        "toolCallId": "edit-1",
        "kind": "edit",
        "title": "Update note.md",
        "locations": [{"path": "/tmp/knovum-workspace/note.md"}]
    }));
    let exec_req = permission_request(serde_json::json!({
        "toolCallId": "exec-1",
        "kind": "execute",
        "title": "Run shell command"
    }));

    let policy = ApprovalPolicy::new(AgentApprovalMode::WorkspaceAuto);
    let edit_resp = authorize(&edit_req, workspace, &policy, &CancellationToken::new())
        .await
        .unwrap();
    assert!(matches!(
        edit_resp.outcome,
        RequestPermissionOutcome::Selected(sel) if sel.option_id.to_string() == "once"
    ));

    // Without interactive handler, execute is rejected fail-closed.
    let exec_resp = authorize(&exec_req, workspace, &policy, &CancellationToken::new())
        .await
        .unwrap();
    assert!(matches!(
        exec_resp.outcome,
        RequestPermissionOutcome::Selected(sel) if sel.option_id.to_string() == "reject"
    ));

    // With interactive handler approving, execute succeeds via allow_once.
    let interactive = policy.with_handler(Arc::new(|req| {
        assert_eq!(req.tool_kind, "execute");
        Box::pin(async { AgentApprovalDecision::AllowOnce })
    }));
    let approved_resp = authorize(
        &exec_req,
        workspace,
        &interactive,
        &CancellationToken::new(),
    )
    .await
    .unwrap();
    assert!(matches!(
        approved_resp.outcome,
        RequestPermissionOutcome::Selected(sel) if sel.option_id.to_string() == "once"
    ));
}

#[tokio::test]
async fn read_only_allows_read_and_prompts_on_edit() {
    let workspace = Path::new("/tmp/knovum-workspace");
    let read_req = permission_request(serde_json::json!({
        "toolCallId": "read-1",
        "kind": "read",
        "title": "Read file"
    }));
    let edit_req = permission_request(serde_json::json!({
        "toolCallId": "edit-1",
        "kind": "edit",
        "title": "Edit file"
    }));
    let policy = ApprovalPolicy::new(AgentApprovalMode::ReadOnly);

    let read_resp = authorize(&read_req, workspace, &policy, &CancellationToken::new())
        .await
        .unwrap();
    assert!(matches!(
        read_resp.outcome,
        RequestPermissionOutcome::Selected(sel) if sel.option_id.to_string() == "once"
    ));

    let edit_resp = authorize(&edit_req, workspace, &policy, &CancellationToken::new())
        .await
        .unwrap();
    assert!(matches!(
        edit_resp.outcome,
        RequestPermissionOutcome::Selected(sel) if sel.option_id.to_string() == "reject"
    ));
}

#[tokio::test]
async fn cancellation_always_cancels_permission_request() {
    let cancellation = CancellationToken::new();
    cancellation.cancel();
    let response = authorize(
        &permission_request(serde_json::json!({"toolCallId": "call"})),
        Path::new("/tmp/workspace"),
        &ApprovalPolicy::default(),
        &cancellation,
    )
    .await
    .unwrap();
    assert!(matches!(
        response.outcome,
        RequestPermissionOutcome::Cancelled
    ));
}
