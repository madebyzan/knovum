use super::super::inputs::ResolvedInputs;
use crate::foundation::app_error::AppError;
use serde_json::{Map, Value};

pub(super) fn request(
    inputs: &ResolvedInputs,
    request: &mut Map<String, Value>,
) -> Result<(), AppError> {
    let source = inputs
        .nodes
        .first()
        .ok_or_else(|| AppError::action_input_invalid("image is required"))?;
    if inputs.nodes.len() != 1 || source.kind != "image" {
        return Err(AppError::action_input_invalid(
            "this Action requires one image",
        ));
    }
    let revision = source
        .data
        .get("sourceRevision")
        .and_then(Value::as_str)
        .ok_or("Image asset revision is unavailable")?;
    *request = Map::from_iter([
        ("sourceNodeId".into(), source.id.clone().into()),
        ("sourceRevision".into(), revision.into()),
        (
            "sourceEdit".into(),
            source.data.get("imageEdit").cloned().unwrap_or(Value::Null),
        ),
    ]);
    Ok(())
}
