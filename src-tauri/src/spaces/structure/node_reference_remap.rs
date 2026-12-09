use std::collections::HashMap;

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};

use crate::spaces::db;

pub(super) async fn load_object_fields(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
) -> Result<HashMap<String, Value>, String> {
    let rows = sqlx::query(
        "SELECT id,fields FROM spaces_object_types WHERE space_id=$1 OR space_id IS NULL",
    )
    .bind(space_id)
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    rows.into_iter()
        .map(|row| {
            let id: String = row.try_get("id").map_err(db::sql_error)?;
            let fields: String = row.try_get("fields").map_err(db::sql_error)?;
            Ok((id, serde_json::from_str(&fields).map_err(db::json_error)?))
        })
        .collect()
}

pub(super) fn remap(
    payload: &mut Value,
    node_id_by_source_id: &HashMap<String, String>,
    structure_node_id_by_source_id: &HashMap<String, String>,
    object_fields: Option<&Value>,
) -> Result<(), String> {
    match payload.get("kind").and_then(Value::as_str) {
        Some("portal") => {
            replace_field(payload, "targetNodeId", node_id_by_source_id);
            replace_field(
                payload,
                "targetStructureNodeId",
                structure_node_id_by_source_id,
            );
        }
        Some("object") => {
            if let Some(fields) = object_fields {
                let fields = fields
                    .as_array()
                    .ok_or("Knowledge Type fields are invalid")?;
                for field in fields {
                    if field.get("kind").and_then(Value::as_str) == Some("node-ref") {
                        let key = field
                            .get("key")
                            .and_then(Value::as_str)
                            .ok_or("Knowledge Type node-ref field key is invalid")?;
                        if let Some(properties) = payload.get_mut("properties") {
                            replace_field(properties, key, node_id_by_source_id);
                        }
                    }
                }
            }
            crate::spaces::knowledge::model::revision::apply(payload)?;
        }
        Some("markdown" | "note") => {
            if let Some(tiptap) = payload.get_mut("tiptapContent") {
                if remap_tiptap_wikilinks(tiptap, node_id_by_source_id) {
                    crate::spaces::knowledge::model::revision::apply(payload)?;
                }
            }
        }
        _ => {}
    }
    Ok(())
}

fn remap_tiptap_wikilinks(
    node: &mut Value,
    node_id_by_source_id: &HashMap<String, String>,
) -> bool {
    let mut changed = false;
    if node.get("type").and_then(Value::as_str) == Some("wikiLink") {
        if let Some(attrs) = node.get_mut("attrs").and_then(Value::as_object_mut) {
            if let Some(current) = attrs.get("targetNodeId").and_then(Value::as_str) {
                if let Some(replacement) = node_id_by_source_id.get(current) {
                    attrs.insert("targetNodeId".into(), Value::String(replacement.clone()));
                    changed = true;
                }
            }
        }
    }
    if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
        for child in children {
            if remap_tiptap_wikilinks(child, node_id_by_source_id) {
                changed = true;
            }
        }
    }
    changed
}

fn replace_field(value: &mut Value, field: &str, node_id_by_source_id: &HashMap<String, String>) {
    if let Some(current) = value.get(field).and_then(Value::as_str) {
        if let Some(replacement) = node_id_by_source_id.get(current) {
            value[field] = Value::String(replacement.clone());
        }
    }
}
