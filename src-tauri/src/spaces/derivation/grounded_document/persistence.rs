use std::collections::{HashMap, HashSet};

use serde_json::Value;
use sqlx::{Row, Sqlite, Transaction};
use tauri::AppHandle;

use super::GenerateGroundedDocumentRequest;
use crate::{
    external_agents::ExternalAgentKind,
    spaces::{
        db,
        derivation::{
            inputs::{self, DerivationInput},
            source_inputs,
        },
        knowledge::{grounding, input_revision::RevisionBasis},
    },
};
use knovum_ai::{contracts::ExecutionSource, contracts::ModelExecutionTarget};

const GROUNDED_DOCUMENT_ACTION: &str = "generate-document";

/// Completed grounded Markdown document produced by a conversational Agent Run.
pub(crate) struct AgentGroundedDocument<'a> {
    pub space_id: &'a str,
    pub output_node_id: &'a str,
    pub run_id: &'a str,
    pub source_node_ids: &'a [String],
    pub citations: &'a [Value],
    pub now: i64,
}

pub async fn start(
    app: &AppHandle,
    request: &GenerateGroundedDocumentRequest,
    authority: &crate::spaces::derivation::contracts::ExecutionAuthority,
) -> Result<(), String> {
    validate_request(request)?;
    let pool = db::pool(app).await?;
    let mut tx = db::begin_write(pool).await?;
    authority.require_active(&mut *tx).await?;
    source_inputs::pin_for_output(
        &mut tx,
        &request.space_id,
        &request.output_node_id,
        &request.inputs,
    )
    .await?;
    let now = crate::foundation::clock::unix_time_millis()?;
    sqlx::query(
        "INSERT INTO spaces_knowledge_derivations(id,space_id,output_node_id,action_kind,action_version,engine,status,created_at,updated_at) VALUES($1,$2,$3,(SELECT json_extract(input_snapshot,'$.actionId') FROM spaces_runs WHERE id=$1 AND kind='action'),1,'knovum-grounded-ai:1','running',$4,$4)",
    )
    .bind(&request.id)
    .bind(&request.space_id)
    .bind(&request.output_node_id)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(db::sql_error)?;
    inputs::insert(
        &mut tx,
        &request.id,
        &source_inputs::records(&request.inputs),
    )
    .await?;
    tx.commit().await.map_err(db::sql_error)
}

pub async fn fail(app: &AppHandle, derivation_id: &str, message: &str) -> Result<(), String> {
    crate::spaces::derivation::failure::fail_message(app, derivation_id, message).await
}

/// Persists the `spaces_grounded_documents` row for a completed derivation. Rendered file outputs
/// also persist their canonical authored Markdown so external exports can produce a pure standalone
/// document without workspace citation markers or reference lists.
pub(crate) async fn insert_grounded_row(
    tx: &mut Transaction<'_, Sqlite>,
    derivation_id: &str,
    citations: &Value,
    execution_source: &ExecutionSource,
    source_markdown: Option<&str>,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO spaces_grounded_documents(derivation_id,citations,execution_source,source_markdown) VALUES($1,$2,$3,$4)",
    )
    .bind(derivation_id)
    .bind(sqlx::types::Json(citations))
    .bind(sqlx::types::Json(execution_source))
    .bind(source_markdown)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(())
}

/// Saves completed grounded-document derivation metadata (derivation, pinned inputs, citations,
/// and actual execution source) for a Markdown node created or re-grounded by an Agent Run.
///
/// Returns `Ok(false)` when the Run has no Agent execution source or no live Space inputs exist.
pub(crate) async fn save_agent_document(
    tx: &mut Transaction<'_, Sqlite>,
    doc: AgentGroundedDocument<'_>,
) -> Result<bool, String> {
    if doc.source_node_ids.is_empty() {
        return Ok(false);
    }
    let Some(execution_source) = resolve_run_execution_source(tx, doc.run_id).await? else {
        return Ok(false);
    };
    execution_source.validate()?;
    let resolved_inputs =
        resolve_live_inputs(tx, doc.space_id, doc.output_node_id, doc.source_node_ids).await?;
    if resolved_inputs.is_empty() {
        return Ok(false);
    }
    sqlx::query("DELETE FROM spaces_knowledge_derivations WHERE output_node_id=$1")
        .bind(doc.output_node_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    let derivation_id = uuid::Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO spaces_knowledge_derivations(
           id,space_id,output_node_id,action_kind,action_version,engine,status,error,created_at,updated_at,completed_at
         ) VALUES($1,$2,$3,$4,1,$5,'completed','',$6,$6,$6)",
    )
    .bind(&derivation_id)
    .bind(doc.space_id)
    .bind(doc.output_node_id)
    .bind(GROUNDED_DOCUMENT_ACTION)
    .bind(execution_source.engine())
    .bind(doc.now)
    .execute(&mut **tx)
    .await
    .map_err(db::sql_error)?;

    let derivation_inputs = resolved_inputs
        .iter()
        .enumerate()
        .map(|(index, input)| DerivationInput {
            node_id: &input.node_id,
            role: if index == 0 { "primary" } else { "source" },
            source_revision: &input.source_revision,
            revision_basis: input.revision_basis,
        })
        .collect::<Vec<_>>();
    inputs::insert(tx, &derivation_id, &derivation_inputs).await?;
    insert_grounded_row(
        tx,
        &derivation_id,
        &Value::Array(doc.citations.to_vec()),
        &execution_source,
        None,
    )
    .await?;
    Ok(true)
}

pub(crate) async fn has_grounded_document(
    tx: &mut Transaction<'_, Sqlite>,
    output_node_id: &str,
) -> Result<bool, String> {
    let exists: Option<i64> = sqlx::query_scalar(
        "SELECT 1 FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed' LIMIT 1",
    )
    .bind(output_node_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    Ok(exists.is_some())
}

/// Synchronizes an existing grounded Markdown document's stored citations after an in-place edit
/// in its existing citation namespace: retains every citation whose `[Ck]` marker still appears
/// in `updated_text` (preserving index stability) and prunes removed markers.
pub(crate) async fn sync_preserved_citations(
    tx: &mut Transaction<'_, Sqlite>,
    output_node_id: &str,
    updated_text: &str,
) -> Result<(), String> {
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT d.id, g.citations \
         FROM spaces_knowledge_derivations d \
         JOIN spaces_grounded_documents g ON g.derivation_id=d.id \
         WHERE d.output_node_id=$1 AND d.status='completed'",
    )
    .bind(output_node_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let Some((derivation_id, raw_citations)) = row else {
        return Ok(());
    };
    let existing: Vec<Value> = serde_json::from_str(&raw_citations).map_err(db::json_error)?;
    if existing.is_empty() {
        return Ok(());
    }
    let referenced: HashSet<i64> = grounding::prompt::collect_citation_ordinals(updated_text)
        .into_iter()
        .collect();
    let retained: Vec<Value> = existing
        .into_iter()
        .filter(|citation| {
            citation
                .get("index")
                .and_then(Value::as_i64)
                .is_some_and(|index| referenced.contains(&index))
        })
        .collect();
    sqlx::query("UPDATE spaces_grounded_documents SET citations=$1 WHERE derivation_id=$2")
        .bind(sqlx::types::Json(&retained))
        .bind(derivation_id)
        .execute(&mut **tx)
        .await
        .map_err(db::sql_error)?;
    Ok(())
}

fn validate_request(request: &GenerateGroundedDocumentRequest) -> Result<(), String> {
    if request.id.trim().is_empty()
        || request.space_id.trim().is_empty()
        || request.output_node_id.trim().is_empty()
        || request.purpose.trim().is_empty()
    {
        return Err("Grounded document request is invalid".into());
    }
    source_inputs::require_led(&request.inputs)
}

struct ResolvedSourceInput {
    node_id: String,
    source_revision: String,
    revision_basis: RevisionBasis,
}

async fn resolve_live_inputs(
    tx: &mut Transaction<'_, Sqlite>,
    space_id: &str,
    output_node_id: &str,
    source_node_ids: &[String],
) -> Result<Vec<ResolvedSourceInput>, String> {
    let mut seen = HashSet::with_capacity(source_node_ids.len());
    let mut ordered_ids = Vec::with_capacity(source_node_ids.len());
    for node_id in source_node_ids {
        if node_id != output_node_id && seen.insert(node_id.as_str()) {
            ordered_ids.push(node_id.as_str());
        }
    }
    if ordered_ids.is_empty() {
        return Ok(Vec::new());
    }
    let rows = sqlx::query(
        "SELECT id, data FROM spaces_nodes \
         WHERE space_id=$1 AND deleted_at IS NULL \
           AND id IN (SELECT value FROM json_each($2))",
    )
    .bind(space_id)
    .bind(sqlx::types::Json(&ordered_ids))
    .fetch_all(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    let mut data_by_id = HashMap::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(db::sql_error)?;
        let encoded: String = row.try_get("data").map_err(db::sql_error)?;
        data_by_id.insert(id, encoded);
    }
    let mut resolved = Vec::with_capacity(data_by_id.len());
    for node_id in ordered_ids {
        let Some(encoded) = data_by_id.get(node_id) else {
            continue;
        };
        let data: Value = serde_json::from_str(encoded).map_err(db::json_error)?;
        if let Some((revision_basis, source_revision)) = resolve_revision(&data) {
            resolved.push(ResolvedSourceInput {
                node_id: node_id.to_owned(),
                source_revision,
                revision_basis,
            });
        }
    }
    Ok(resolved)
}

fn resolve_revision(data: &Value) -> Option<(RevisionBasis, String)> {
    [
        (RevisionBasis::Knowledge, "knowledgeRevision"),
        (RevisionBasis::Asset, "sourceRevision"),
    ]
    .into_iter()
    .find_map(|(basis, field)| {
        data.get(field)
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .map(|value| (basis, value.to_owned()))
    })
}

async fn resolve_run_execution_source(
    tx: &mut Transaction<'_, Sqlite>,
    run_id: &str,
) -> Result<Option<ExecutionSource>, String> {
    let external_runtime: Option<String> = sqlx::query_scalar(
        "SELECT runtime_kind FROM spaces_external_agent_conversations WHERE run_id=$1",
    )
    .bind(run_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if let Some(raw_kind) = external_runtime {
        let runtime_kind: ExternalAgentKind =
            serde_json::from_value(Value::String(raw_kind)).map_err(db::json_error)?;
        return Ok(Some(ExecutionSource::Agent { runtime_kind }));
    }
    let builtin_target: Option<String> = sqlx::query_scalar(
        "SELECT s.frozen_target \
         FROM spaces_builtin_agent_tasks t \
         JOIN spaces_builtin_agent_execution_segments s ON s.id=t.segment_id \
         WHERE t.run_id=$1",
    )
    .bind(run_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(db::sql_error)?;
    if let Some(encoded) = builtin_target {
        let target: ModelExecutionTarget =
            serde_json::from_str(&encoded).map_err(db::json_error)?;
        return Ok(Some(ExecutionSource::Model {
            provider: target.provider,
            model: target.model,
        }));
    }
    Ok(None)
}
