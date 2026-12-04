pub(crate) mod external_source;
mod fields;
mod json_value;
mod media;
mod object;
mod payload;
mod projection;
mod scalars;
pub(crate) mod text_recognition;
pub(crate) mod visual;

use serde_json::Value;
use sqlx::{Sqlite, Transaction};

use self::payload::validate_payload_shape;
use super::model::revision;

pub(crate) use object::{valid_statuses_for_object_type, validate_object_status};
pub(in crate::spaces) use projection::{validate_query_filter, validate_same_space_node};

async fn validate_node_shape(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    kind: &str,
    node_payload: &Value,
) -> Result<Option<String>, String> {
    payload::validate_base_fields(kind, node_payload)?;
    validate_payload_shape(kind, node_payload)?;
    match kind {
        "object" => object::validate_object(tx, space_id, node_payload)
            .await
            .map(Some),
        "portal" => {
            projection::validate_portal(tx, node_payload).await?;
            Ok(None)
        }
        "note" | "text" | "website" | "markdown" | "image" | "video" | "audio" | "file"
        | "code" | "credential" => Ok(None),
        _ => Err("Unsupported Space node kind".into()),
    }
}

pub(crate) async fn validate_node(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    kind: &str,
    data: &Value,
) -> Result<Option<String>, String> {
    let object_type_id = validate_node_shape(tx, space_id, kind, data).await?;
    revision::validate_declared(data)?;
    Ok(object_type_id)
}

pub(crate) async fn normalize_node(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    kind: &str,
    data: &mut Value,
) -> Result<Option<String>, String> {
    let object_type_id = validate_node_shape(tx, space_id, kind, data).await?;
    revision::apply(data)?;
    Ok(object_type_id)
}
