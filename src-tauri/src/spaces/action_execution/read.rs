use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use sqlx::{Sqlite, Transaction};
use tauri::AppHandle;

use super::ImmediateActionRequest;
use crate::foundation::app_error::AppError;
use crate::spaces::{
    actions::catalog::parameters::{
        AiModelsParameters, KnowledgeEventsParameters, KnowledgeHealthParameters,
        ListNodesParameters, NodeChunksParameters, NodeParameters, ProvenanceParameters,
        RelationPathParameters, RelationsParameters, SearchNodesParameters,
    },
    db,
    ingestion::{contracts::AuthorizedSpace, knowledge_match::enrich_search_response},
    queries::knowledge_projection::{self, ChunkReadFilter, NodeListFilter, SearchFilter},
};

pub(super) fn handles(action_id: &str) -> bool {
    matches!(
        action_id,
        "list-nodes"
            | "search-nodes"
            | "read-node"
            | "read-node-chunks"
            | "get-structure"
            | "list-object-types"
            | "list-relations"
            | "list-provenance"
            | "list-node-annotations"
            | "list-knowledge-events"
            | "find-relation-path"
            | "list-knowledge-health"
            | "list-ai-models"
    )
}

pub(super) async fn execute(
    tx: &mut Transaction<'_, Sqlite>,
    request: ImmediateActionRequest<'_>,
) -> Result<Value, AppError> {
    let ImmediateActionRequest {
        app,
        space_id,
        action_id,
        parameters,
        pre_tx,
        ..
    } = request;
    match action_id {
        "list-nodes" => {
            let input: ListNodesParameters = parse(parameters)?;
            let page = knowledge_projection::list_nodes(
                tx,
                space_id,
                &NodeListFilter {
                    offset: i64::from(input.offset),
                    limit: i64::from(input.limit),
                    kind: input.kind,
                    tag: input.tag,
                    section_id: input.section_id,
                },
            )
            .await?;
            Ok(serde_json::to_value(page).map_err(db::json_error)?)
        }
        "search-nodes" => {
            let input: SearchNodesParameters = parse(parameters)?;
            execute_single_space_search(tx, app, space_id, input, pre_tx.search_vector.as_deref())
                .await
        }
        "read-node" => {
            let input: NodeParameters = parse(parameters)?;
            Ok(knowledge_projection::load_node(tx, space_id, &input.node_id).await?)
        }
        "read-node-chunks" => {
            let input: NodeChunksParameters = parse(parameters)?;
            Ok(knowledge_projection::load_node_chunks(
                tx,
                space_id,
                &input.node_id,
                ChunkReadFilter {
                    role: input.role,
                    offset: i64::from(input.offset),
                    limit: i64::from(input.limit),
                    around_chunk_id: input.around_chunk_id,
                    context_chunks: input.context_chunks.map(i64::from),
                },
            )
            .await?)
        }
        "get-structure" => {
            let overview = knowledge_projection::load_structure_overview(tx, space_id).await?;
            Ok(serde_json::to_value(overview).map_err(db::json_error)?)
        }
        "list-object-types" => Ok(knowledge_projection::list_object_types(tx, space_id).await?),
        "list-relations" => {
            let input: RelationsParameters = parse(parameters)?;
            Ok(knowledge_projection::list_relations(
                tx,
                space_id,
                input.node_id.as_deref(),
                input.kind.as_deref(),
                i64::from(input.limit),
            )
            .await?)
        }
        "list-provenance" => {
            let input: ProvenanceParameters = parse(parameters)?;
            Ok(knowledge_projection::list_provenance(
                tx,
                space_id,
                &input.target_kind,
                &input.target_id,
            )
            .await?)
        }
        "list-node-annotations" => {
            let input: NodeParameters = parse(parameters)?;
            let annotations = crate::spaces::knowledge::annotations::list_for_node(
                tx,
                space_id,
                &input.node_id,
                None,
            )
            .await?;
            Ok(serde_json::to_value(annotations).map_err(db::json_error)?)
        }
        "list-knowledge-events" => {
            let input: KnowledgeEventsParameters = parse(parameters)?;
            Ok(knowledge_projection::list_knowledge_events(
                tx,
                space_id,
                input.entity_kind.as_deref(),
                input.entity_id.as_deref(),
                i64::from(input.limit),
            )
            .await?)
        }
        "find-relation-path" => {
            let input: RelationPathParameters = parse(parameters)?;
            let path = knowledge_projection::find_relation_path(
                tx,
                space_id,
                &input.source_id,
                &input.target_id,
                usize::from(input.max_depth).clamp(1, 12),
            )
            .await?;
            Ok(json!({ "path": path }))
        }
        "list-knowledge-health" => {
            let input: KnowledgeHealthParameters = parse(parameters)?;
            let issues = crate::spaces::knowledge::health::list_in_connection(
                tx,
                space_id,
                input.kind.as_deref(),
            )
            .await?;
            Ok(json!({ "issues": issues }))
        }
        "list-ai-models" => {
            let app = app.ok_or("action-executor-unavailable: app context is required")?;
            let input: AiModelsParameters = parse(parameters)?;
            let models = knovum_ai::settings::list_available_models(
                &crate::ai::runtime(app),
                input.capability,
            )?;
            Ok(json!({ "models": models }))
        }
        _ => Err("action-executor-unavailable: immediate Action has no registered handler".into()),
    }
}

async fn execute_single_space_search(
    tx: &mut Transaction<'_, Sqlite>,
    app: Option<&AppHandle>,
    space_id: &str,
    input: SearchNodesParameters,
    precomputed_vector: Option<&[f32]>,
) -> Result<Value, AppError> {
    let query = input
        .query
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let url = input
        .url
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if query.is_none() && url.is_none() {
        return Err(AppError::invalid(
            "search-nodes requires at least one of query or url",
        ));
    }

    let results = if let Some(q) = query {
        let filter = SearchFilter {
            query: q.to_owned(),
            limit: i64::from(input.limit),
            node_ids: input.node_ids,
            roles: input.roles,
            kind: input.kind,
            tag: input.tag,
            section_id: input.section_id,
            mode: input.mode,
        };
        if let Some(app) = app {
            knowledge_projection::search_knowledge_hybrid_with_vector(
                app,
                space_id,
                &filter,
                precomputed_vector,
            )
            .await?
        } else {
            knowledge_projection::search_knowledge(tx, space_id, &filter).await?
        }
    } else {
        Value::Array(Vec::new())
    };

    if url.is_none() && !input.include_objects {
        return Ok(results);
    }

    let title: String = sqlx::query_scalar("SELECT title FROM spaces WHERE id=$1")
        .bind(space_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(db::sql_error)?
        .unwrap_or_default();
    let spaces = [AuthorizedSpace {
        id: space_id.to_owned(),
        title,
    }];
    enrich_search_response(
        tx,
        &spaces,
        results,
        url,
        query,
        input.include_objects,
        usize::from(input.limit),
    )
    .await
}

fn parse<T: DeserializeOwned>(parameters: &Value) -> Result<T, AppError> {
    serde_json::from_value(parameters.clone()).map_err(|error| db::json_error(error).into())
}
