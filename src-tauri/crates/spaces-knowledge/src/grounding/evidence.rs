//! The indexed passages a Run read, numbered once per Run.
//!
//! Every search result and node read handed to an Agent carries the passage's
//! `cite` id (`C1`, `C2`, …), whichever Agent asked and however it reached
//! Knovum. An answer cites `[C2]`; when it is stored, the markers resolve to
//! Grounded citations, so the reader opens the exact chunk and locator the
//! Agent saw. Passage text, locator and title are copied from the chunk row,
//! never from the tool payload, and node and chunk ids are stored identities,
//! not references: deleting or editing a source never rewrites what was read.

use std::collections::{HashMap, HashSet};

use serde_json::{json, Value};
use sqlx::{Row, SqliteConnection};

use super::prompt::{collect_citation_ordinals, rewrite_citation_markers_with};
use knovum_spaces_db as db;

/// What a tool returned, and so where its passages are.
#[derive(Clone, Copy)]
pub enum Reading {
    /// A search projection: an array of matches, each one chunk.
    Search,
    /// A node read or paginated chunk read: an object with its indexed `chunks`.
    Node,
}

impl Reading {
    pub fn of_action(action_id: &str) -> Option<Self> {
        match action_id {
            "search-nodes" => Some(Self::Search),
            "read-node" | "read-node-chunks" => Some(Self::Node),
            _ => None,
        }
    }
}

pub struct ResolvedRunCitation {
    pub source_node_id: String,
    pub source_revision: String,
    pub locator: Value,
    pub quote: String,
}

/// Resolves a citation marker issued during `run_id` (such as `"C12"`) into authoritative
/// provenance fields from `spaces_run_citations`, verified against `space_id`.
pub async fn resolve_run_citation(
    connection: &mut SqliteConnection,
    space_id: &str,
    run_id: &str,
    cite_id: &str,
) -> Result<ResolvedRunCitation, String> {
    let ordinal = parse_cite_id(cite_id)?;
    let row = sqlx::query(
        "SELECT r.node_id, r.source_revision, r.locator, r.quote \
         FROM spaces_run_citations r \
         JOIN spaces_semantic_nodes n ON n.id = r.node_id AND n.space_id = $1 \
         WHERE r.run_id = $2 AND r.ordinal = $3",
    )
    .bind(space_id)
    .bind(run_id)
    .bind(ordinal)
    .fetch_optional(&mut *connection)
    .await
    .map_err(db::sql_error)?
    .ok_or_else(|| {
        format!(
            "citation-unavailable: citeId {cite_id} was not issued in this run or its node is no longer in this Space"
        )
    })?;
    let raw_locator: String = row.try_get("locator").map_err(db::sql_error)?;
    Ok(ResolvedRunCitation {
        source_node_id: row.try_get("node_id").map_err(db::sql_error)?,
        source_revision: row.try_get("source_revision").map_err(db::sql_error)?,
        locator: serde_json::from_str(&raw_locator).map_err(db::json_error)?,
        quote: row.try_get("quote").map_err(db::sql_error)?,
    })
}

pub fn parse_cite_id(cite_id: &str) -> Result<i64, String> {
    let trimmed = cite_id.trim();
    let digits = trimmed
        .strip_prefix('C')
        .ok_or_else(|| format!("citation-invalid: citeId must have the form C1, got {cite_id}"))?;
    let ordinal = digits
        .parse::<i64>()
        .map_err(|_| format!("citation-invalid: citeId must have the form C1, got {cite_id}"))?;
    if ordinal <= 0 {
        return Err(format!(
            "citation-invalid: citeId ordinal must be positive, got {cite_id}"
        ));
    }
    Ok(ordinal)
}

/// Adds the Run's `cite` id to every passage in `result`, numbering passages
/// the Run has not read before.
pub async fn number_passages(
    connection: &mut SqliteConnection,
    run_id: &str,
    reading: Reading,
    result: &mut Value,
) -> Result<(), String> {
    let passages = match reading {
        Reading::Search => {
            if result.is_array() {
                result.as_array_mut()
            } else {
                result.get_mut("results").and_then(Value::as_array_mut)
            }
        }
        Reading::Node => result.get_mut("chunks").and_then(Value::as_array_mut),
    }
    .ok_or("citation-reading-invalid: the result carries no passages")?;
    let chunk_key = match reading {
        Reading::Search => "chunkId",
        Reading::Node => "id",
    };
    for passage in passages {
        let chunk_id = text(passage, chunk_key)?.to_owned();
        let revision = text(passage, "sourceRevision")?.to_owned();
        if let Some(ordinal) = ordinal(connection, run_id, &chunk_id, &revision).await? {
            passage["cite"] = Value::String(format!("C{ordinal}"));
        }
    }
    Ok(())
}

/// Finalized Markdown text and structured citations resolved against one Run's issued passages.
pub struct FinalizedRunCitations {
    pub text: String,
    pub citations: Vec<Value>,
    pub cited_node_ids: Vec<String>,
}

/// The Grounded citations an answer's `[Cn]` markers refer to, in index
/// order. A marker the Run never issued is left as plain text.
pub async fn cite_answer(
    connection: &mut SqliteConnection,
    run_id: &str,
    answer: &str,
) -> Result<Vec<Value>, String> {
    let cited = collect_citation_ordinals(answer);
    if cited.is_empty() {
        return Ok(Vec::new());
    }
    let rows = sqlx::query(
        "SELECT r.ordinal,r.chunk_id,r.node_id,r.node_title,r.source_revision,r.locator,r.quote,
           EXISTS(SELECT 1 FROM spaces_current_knowledge_chunks c
             WHERE c.id=r.chunk_id AND c.source_revision=r.source_revision) AS current
         FROM spaces_run_citations r
         WHERE r.run_id=$1 AND r.ordinal IN (SELECT value FROM json_each($2))
         ORDER BY r.ordinal",
    )
    .bind(run_id)
    .bind(sqlx::types::Json(&cited))
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;
    rows.iter()
        .map(|row| {
            let ordinal: i64 = row.try_get("ordinal").map_err(db::sql_error)?;
            citation_from_row(row, ordinal)
        })
        .collect()
}

/// Finalizes `[Cn]` markers in a conversation answer against the Run's issued passages:
/// compacts valid markers to sequential `[C1]..[Ck]` across any authorized Space the Run read,
/// builds matching Grounded citation snapshots, and strips unissued markers outside code spans/fences.
pub async fn finalize_answer_citations(
    connection: &mut SqliteConnection,
    run_id: &str,
    text: &str,
) -> Result<FinalizedRunCitations, String> {
    finalize_citations_inner(connection, None, run_id, text, None).await
}

/// Rewrites `[Cn]` markers in a Run-authored Markdown document to compact sequential `[C1]..[Ck]`
/// in order of first appearance, strips unissued markers outside code spans/fences, and builds
/// matching Grounded citation snapshots plus live cited node IDs belonging to `space_id`.
///
/// Pass `exclude_node_id` when updating an existing node so a document never cites itself.
pub async fn finalize_run_citations(
    connection: &mut SqliteConnection,
    space_id: &str,
    run_id: &str,
    text: &str,
    exclude_node_id: Option<&str>,
) -> Result<FinalizedRunCitations, String> {
    finalize_citations_inner(connection, Some(space_id), run_id, text, exclude_node_id).await
}

async fn finalize_citations_inner(
    connection: &mut SqliteConnection,
    space_id: Option<&str>,
    run_id: &str,
    text: &str,
    exclude_node_id: Option<&str>,
) -> Result<FinalizedRunCitations, String> {
    let candidates = collect_citation_ordinals(text);
    if candidates.is_empty() {
        return Ok(FinalizedRunCitations {
            text: text.to_owned(),
            citations: Vec::new(),
            cited_node_ids: Vec::new(),
        });
    }
    let rows = sqlx::query(
        "SELECT r.ordinal,r.chunk_id,r.node_id,r.node_title,r.source_revision,r.locator,r.quote,
           EXISTS(SELECT 1 FROM spaces_current_knowledge_chunks c
             WHERE c.id=r.chunk_id AND c.source_revision=r.source_revision
               AND ($3 IS NULL OR c.space_id=$3)) AS current
         FROM spaces_run_citations r
         WHERE r.run_id=$1 AND r.ordinal IN (SELECT value FROM json_each($2))
           AND ($4 IS NULL OR r.node_id<>$4)",
    )
    .bind(run_id)
    .bind(sqlx::types::Json(&candidates))
    .bind(space_id)
    .bind(exclude_node_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(db::sql_error)?;
    let mut rows_by_ordinal = HashMap::with_capacity(rows.len());
    for row in rows {
        let ordinal: i64 = row.try_get("ordinal").map_err(db::sql_error)?;
        if let Ok(key) = usize::try_from(ordinal) {
            rows_by_ordinal.insert(key, row);
        }
    }
    let (rewritten, ordered) =
        rewrite_citation_markers_with(text, |ordinal| rows_by_ordinal.contains_key(&ordinal));
    let mut citations = Vec::with_capacity(ordered.len());
    let mut cited_node_ids = Vec::new();
    let mut seen_nodes = HashSet::new();
    for (compact_index, original_ordinal) in ordered {
        let Some(row) = rows_by_ordinal.get(&original_ordinal) else {
            continue;
        };
        let citation = citation_from_row(row, compact_index as i64)?;
        if citation["state"] == "current" {
            if let Some(node_id) = citation["nodeId"].as_str() {
                if seen_nodes.insert(node_id.to_owned()) {
                    cited_node_ids.push(node_id.to_owned());
                }
            }
        }
        citations.push(citation);
    }
    Ok(FinalizedRunCitations {
        text: rewritten,
        citations,
        cited_node_ids,
    })
}

async fn ordinal(
    connection: &mut SqliteConnection,
    run_id: &str,
    chunk_id: &str,
    revision: &str,
) -> Result<Option<i64>, String> {
    sqlx::query_scalar(
        "INSERT INTO spaces_run_citations(run_id,ordinal,chunk_id,source_revision,node_id,node_title,locator,quote,created_at)
         SELECT $1,(SELECT COALESCE(MAX(ordinal),0)+1 FROM spaces_run_citations WHERE run_id=$1),
           c.id,c.source_revision,c.node_id,
           substr(COALESCE(NULLIF(trim(json_extract(n.data,'$.title')),''),n.kind),1,512),
           c.locator,substr(c.text,1,16000),$4
         FROM spaces_current_knowledge_chunks c
         JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id
         WHERE c.id=$2 AND c.source_revision=$3
         ON CONFLICT(run_id,chunk_id,source_revision) DO UPDATE SET ordinal=ordinal
         RETURNING ordinal",
    )
    .bind(run_id)
    .bind(chunk_id)
    .bind(revision)
    .bind(knovum_foundation::clock::unix_time_millis()?)
    .fetch_optional(&mut *connection)
    .await
    .map_err(db::sql_error)
}

fn citation_from_row(row: &sqlx::sqlite::SqliteRow, index: i64) -> Result<Value, String> {
    let locator: String = row.try_get("locator").map_err(db::sql_error)?;
    let mut citation = json!({
        "index": index,
        "nodeTitle": row.try_get::<String, _>("node_title").map_err(db::sql_error)?,
        "sourceRevision": row.try_get::<String, _>("source_revision").map_err(db::sql_error)?,
        "locator": serde_json::from_str::<Value>(&locator).map_err(db::json_error)?,
        "quote": row.try_get::<String, _>("quote").map_err(db::sql_error)?,
        "state": "detached",
    });
    if row.try_get::<bool, _>("current").map_err(db::sql_error)? {
        citation["state"] = "current".into();
        citation["chunkId"] = row
            .try_get::<String, _>("chunk_id")
            .map_err(db::sql_error)?
            .into();
        citation["nodeId"] = row
            .try_get::<String, _>("node_id")
            .map_err(db::sql_error)?
            .into();
    }
    Ok(citation)
}

fn text<'a>(value: &'a Value, key: &str) -> Result<&'a str, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("citation-reading-invalid: passage {key} is missing"))
}
