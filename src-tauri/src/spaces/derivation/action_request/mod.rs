mod inputs;
mod output;

use serde_json::{Map, Value};
use tauri::AppHandle;

use crate::foundation::app_error::AppError;
use crate::spaces::actions;

pub(super) async fn prepare(
    app: &AppHandle,
    action_id: &str,
    space_id: &str,
    parameters: &Value,
    snapshot: &Value,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<Value, AppError> {
    let definition = actions::require(action_id)?;
    let resolved =
        inputs::resolve(app, space_id, action_id, definition.min_inputs, snapshot).await?;
    let mut request = Map::new();
    request.insert("inputs".into(), Value::Array(resolved.input_nodes.clone()));
    if definition.routing_purpose.is_some() {
        let target = snapshot
            .get("targets")
            .and_then(|targets| targets.get(action_id))
            .ok_or("action-target-missing: select an execution target for this Action")?;
        let target: knovum_ai::contracts::TaskTargetSelection =
            serde_json::from_value(target.clone()).map_err(crate::spaces::db::json_error)?;
        let capability = definition
            .execution_capability
            .ok_or("action-target-invalid: Action has no execution capability")?;
        knovum_ai::settings::resolve_task(&crate::ai::runtime(app), target.clone(), capability)
            .map_err(|error| format!("action-target-unavailable: {error}"))?;
        request.insert(
            "target".into(),
            serde_json::to_value(target).map_err(crate::spaces::db::json_error)?,
        );
    }
    let frame = snapshot
        .get("outputFrame")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(crate::spaces::db::json_error)?;
    output::pin_single_source(action_id, &resolved, &mut request)?;
    if let Some(node_id) = output::reserve(
        app, space_id, action_id, parameters, &resolved, frame, authority,
    )
    .await?
    {
        request.insert("outputNodeId".into(), node_id.into());
    }
    Ok(Value::Object(request))
}
