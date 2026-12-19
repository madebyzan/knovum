use std::collections::HashSet;

use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{Row, Sqlite, Transaction};

use crate::foundation::app_error::AppError;
use crate::spaces::{
    db,
    knowledge::{input_revision, revision},
};

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "spaces/")]
pub(crate) struct SpaceActionSource {
    pub node_id: String,
    /// The revision the user saw, on the basis the canvas pinned it with:
    /// indexed knowledge for text, the asset itself for pixels.
    pub source_revision: String,
    pub revision_basis: crate::spaces::knowledge::input_revision::RevisionBasis,
}

/// Pin the selection as the user saw it. A resource with indexed knowledge is
/// pinned on that; a resource that is only an asset - an image nothing has read
/// yet - is pinned on its bytes, so creation never waits for indexing.
pub(super) async fn pin(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    sources: &[SpaceActionSource],
) -> Result<Value, AppError> {
    let mut seen = HashSet::new();
    if sources.len() > 32 || sources.iter().any(|source| !seen.insert(&source.node_id)) {
        return Err(AppError::action_input_invalid(
            "select at most 32 distinct resources",
        ));
    }
    let mut inputs = Vec::with_capacity(sources.len());
    for (position, source) in sources.iter().enumerate() {
        let row = sqlx::query("SELECT kind,data FROM spaces_nodes WHERE id=$1 AND space_id=$2 AND deleted_at IS NULL AND kind NOT IN ('credential','portal','text')")
            .bind(&source.node_id).bind(space_id).fetch_optional(&mut **tx).await.map_err(db::sql_error)?
            .ok_or("action-input-unavailable: selected resource is unavailable or not authorized for derivation")?;
        let kind: String = row.try_get("kind").map_err(db::sql_error)?;
        let encoded: String = row.try_get("data").map_err(db::sql_error)?;
        let data: Value = serde_json::from_str(&encoded).map_err(db::json_error)?;
        revision::validate_declared(&data)?;
        let (current, _) = input_revision::resolve(&kind, &data, source.revision_basis)?;
        if current != source.source_revision {
            return Err("action-input-stale: selected resource changed before execution".into());
        }
        inputs.push(json!({"nodeId": source.node_id, "role": if position == 0 {"primary"} else {"source"}, "revisionBasis": source.revision_basis.as_str(), "dataDigest": hex::encode(Sha256::digest(encoded.as_bytes()))}));
    }
    Ok(Value::Array(inputs))
}
