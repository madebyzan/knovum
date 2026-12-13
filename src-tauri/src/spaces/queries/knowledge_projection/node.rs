use serde_json::{json, Map, Value};
use sqlx::{Row, SqliteConnection};

use super::{
    chunks_outline::{query_heading_outline, query_outline},
    structure::load_single_node_membership,
};
use crate::spaces::db;

const OUTLINE_CHUNK_LIMIT: i64 = 12;
const INLINE_ANNOTATION_LIMIT: i64 = 50;
const INLINE_TEXT_CHAR_LIMIT: usize = 1_500;
const UI_ONLY_FIELDS: &[&str] = &[
    "previewPath",
    "faviconPath",
    "previewImagePath",
    "waveform",
    "waveformPeaks",
];

struct LoadedNodeRecord {
    id: String,
    kind: String,
    raw_payload: Value,
    asset_revision: Option<String>,
    knowledge_revision: Option<Value>,
    source_revision: Option<Value>,
    created_at: i64,
    updated_at: i64,
}

/// L1 progressive-disclosure node overview for Agents: returns compact semantic metadata,
/// bounded inline text preview for long documents, structural outline chunks (`summary`/`chapter`),
/// and `totalChunks`/`chunkRoles`/`nextChunksOffset` for on-demand `read-node-chunks` pagination.
pub(crate) async fn load_node(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<Value, String> {
    let record = fetch_record(connection, space_id, node_id).await?;
    let projected_payload = project_agent_payload(record.raw_payload);
    let outline = query_outline(connection, space_id, node_id, OUTLINE_CHUNK_LIMIT).await?;
    let headings = query_heading_outline(connection, space_id, node_id).await?;
    let membership = load_single_node_membership(connection, space_id, node_id).await?;
    let annotation_count =
        crate::spaces::knowledge::annotations::count_for_node(connection, space_id, node_id)
            .await?;
    let annotations = if annotation_count > 0 {
        crate::spaces::knowledge::annotations::list_for_node(
            connection,
            space_id,
            node_id,
            Some(INLINE_ANNOTATION_LIMIT),
        )
        .await?
    } else {
        Vec::new()
    };

    let mut response = json!({
        "id": record.id,
        "kind": record.kind,
        "knowledgeRevision": record.knowledge_revision,
        "sourceRevision": record.source_revision,
        "assetRevision": record.asset_revision,
        "locked": membership.locked,
        "data": projected_payload,
        "totalChunks": outline.total_chunks,
        "chunks": outline.chunks,
        "createdAt": record.created_at,
        "updatedAt": record.updated_at,
    });
    if let Some(section_id) = membership.section_id {
        response["sectionId"] = Value::String(section_id);
    }
    if let Some(group_id) = membership.group_id {
        response["groupId"] = Value::String(group_id);
    }
    if !annotations.is_empty() {
        response["annotationCount"] = Value::from(annotation_count);
        response["annotations"] = Value::Array(
            annotations
                .into_iter()
                .map(|annotation| {
                    json!({
                        "id": annotation.id,
                        "kind": annotation.kind,
                        "locator": annotation.locator,
                        "quote": annotation.quote,
                        "body": annotation.body,
                        "promotedNodeId": annotation.promoted_node_id,
                    })
                })
                .collect(),
        );
    }
    if !headings.is_empty() {
        response["outline"] = Value::Array(headings);
    }
    if let Some(next_offset) = outline.next_offset {
        response["nextChunksOffset"] = Value::from(next_offset);
    }
    if !outline.roles.is_empty() {
        response["chunkRoles"] = Value::Object(outline.roles);
    }
    Ok(response)
}

/// Internal full-record loader for host context resolution and asset access, bypassing
/// L1 agent truncation and chunk outline queries.
pub(crate) async fn load_node_record(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<Value, String> {
    let record = fetch_record(connection, space_id, node_id).await?;
    Ok(json!({
        "id": record.id,
        "kind": record.kind,
        "knowledgeRevision": record.knowledge_revision,
        "sourceRevision": record.source_revision,
        "assetRevision": record.asset_revision,
        "data": record.raw_payload,
        "createdAt": record.created_at,
        "updatedAt": record.updated_at,
    }))
}

async fn fetch_record(
    connection: &mut SqliteConnection,
    space_id: &str,
    node_id: &str,
) -> Result<LoadedNodeRecord, String> {
    let row = sqlx::query(
        "SELECT id,kind,data,created_at,updated_at FROM spaces_nodes \
         WHERE space_id=$1 AND id=$2 AND deleted_at IS NULL AND kind NOT IN ('credential','portal')",
    )
    .bind(space_id)
    .bind(node_id)
    .fetch_optional(&mut *connection)
    .await
    .map_err(db::sql_error)?
    .ok_or("node-unavailable: node does not exist in the requested Space")?;
    let raw_payload = parse_json(row.try_get("data").map_err(db::sql_error)?)?;
    let asset_revision = asset_revision(&raw_payload)?;
    let knowledge_revision = raw_payload.get("knowledgeRevision").cloned();
    let source_revision = raw_payload.get("sourceRevision").cloned();
    Ok(LoadedNodeRecord {
        id: row.try_get("id").map_err(db::sql_error)?,
        kind: row.try_get("kind").map_err(db::sql_error)?,
        raw_payload,
        asset_revision,
        knowledge_revision,
        source_revision,
        created_at: row.try_get("created_at").map_err(db::sql_error)?,
        updated_at: row.try_get("updated_at").map_err(db::sql_error)?,
    })
}

/// Strips redundant editor ASTs, word-level transcript arrays, UI-only preview fields, and
/// oversized inline bodies so Agents inspect L1 structure without dumping full documents.
fn project_agent_payload(mut payload: Value) -> Value {
    let Some(object) = payload.as_object_mut() else {
        return payload;
    };
    for key in UI_ONLY_FIELDS {
        object.remove(*key);
    }
    if object.get("plainText").and_then(Value::as_str).is_some() {
        object.remove("tiptapContent");
    }
    truncate_oversized_inline_text(object, "plainText");
    truncate_oversized_inline_text(object, "text");
    if let Some(media) = object
        .get_mut("mediaKnowledge")
        .and_then(Value::as_object_mut)
    {
        if let Some(transcript) = media.remove("transcript") {
            let segment_count = transcript
                .get("segments")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            let speaker_count = transcript
                .get("speakerTracks")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            media.insert(
                "transcriptMetadata".into(),
                json!({
                    "id": transcript.get("id"),
                    "revision": transcript.get("revision"),
                    "durationMs": transcript.get("durationMs"),
                    "segmentCount": segment_count,
                    "speakerCount": speaker_count,
                }),
            );
        }
    }
    payload
}

fn truncate_oversized_inline_text(object: &mut Map<String, Value>, field: &str) {
    let Some(text) = object.get(field).and_then(Value::as_str) else {
        return;
    };
    let char_count = text.chars().count();
    if char_count <= INLINE_TEXT_CHAR_LIMIT {
        return;
    }
    let preview: String = text.chars().take(INLINE_TEXT_CHAR_LIMIT).collect();
    object.remove(field);
    object.insert(
        "contentPreview".into(),
        Value::String(format!("{preview}…")),
    );
    object.insert("contentLength".into(), Value::from(char_count as u64));
    object.insert("contentTruncated".into(), Value::Bool(true));
}

fn asset_revision(payload: &Value) -> Result<Option<String>, String> {
    if payload.get("assetPath").is_none() || payload.get("sourceRevision").is_none() {
        return Ok(None);
    }
    let kind = payload["kind"]
        .as_str()
        .ok_or("Resource kind is unavailable")?;
    use crate::spaces::derivation::input_revision::{resolve, RevisionBasis};
    let basis = if kind == "image" {
        RevisionBasis::Rendered
    } else {
        RevisionBasis::Asset
    };
    resolve(kind, payload, basis).map(|(revision, _)| Some(revision))
}

fn parse_json(raw: String) -> Result<Value, String> {
    serde_json::from_str(&raw).map_err(db::json_error)
}
