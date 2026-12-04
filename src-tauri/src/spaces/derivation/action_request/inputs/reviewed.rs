use std::collections::HashMap;

use serde_json::Value;

use crate::foundation::app_error::AppError;

pub(super) fn reviewed_revisions(snapshot: &Value) -> Result<HashMap<String, String>, AppError> {
    fn visit(value: &Value, revisions: &mut HashMap<String, String>) -> Result<(), AppError> {
        match value {
            Value::Object(fields) => {
                if let Some(approved) = fields.get("approvedRevision").and_then(Value::as_str) {
                    let node_id =
                        fields
                            .get("nodeId")
                            .and_then(Value::as_str)
                            .ok_or_else(|| {
                                AppError::action_input_invalid("reviewed resource is missing")
                            })?;
                    if revisions.insert(node_id.into(), approved.into()).is_some() {
                        return Err(AppError::action_input_invalid(
                            "resource has multiple review decisions",
                        ));
                    }
                }
                for nested in fields.values() {
                    visit(nested, revisions)?;
                }
            }
            Value::Array(values) => {
                for nested in values {
                    visit(nested, revisions)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
    let mut revisions = HashMap::new();
    visit(snapshot, &mut revisions)?;
    Ok(revisions)
}
