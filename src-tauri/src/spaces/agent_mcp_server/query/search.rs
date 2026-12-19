use rmcp::ErrorData as McpError;
use serde_json::Value;

use super::super::{arguments::SearchNodesArgs, json_text, mcp_error, SpaceMcpServer};
use super::{acquire_reader, number_if_present};
use crate::spaces::{
    db,
    ingestion::{
        contracts::AuthorizedSpace,
        knowledge_match::{authorized_spaces, enrich_search_response},
    },
    knowledge::grounding::Reading,
    queries::knowledge_projection::{self, SearchFilter, SearchOutputMode},
};

const MAX_MULTI_SPACE_SEARCH: usize = 24;

pub(in crate::spaces::agent_mcp_server) async fn search_nodes(
    server: &SpaceMcpServer,
    args: SearchNodesArgs,
) -> Result<String, McpError> {
    let single_space_id = args
        .space_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_owned);
    let requested_multi = args.space_ids.as_ref().map(|ids| {
        ids.iter()
            .map(|id| id.trim().to_owned())
            .filter(|id| !id.is_empty())
            .collect::<Vec<_>>()
    });
    if single_space_id.is_some() && requested_multi.as_ref().is_some_and(|v| !v.is_empty()) {
        return Err(mcp_error(
            "search-nodes-invalid: pass either spaceId or spaceIds, not both",
        ));
    }

    let query = args
        .query
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let url = args
        .url
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    if query.is_none() && url.is_none() {
        return Err(mcp_error(
            "search-nodes-invalid: at least one of query or url is required",
        ));
    }

    let target_single = single_space_id.or_else(|| {
        if requested_multi.as_ref().is_some_and(|v| !v.is_empty()) {
            None
        } else {
            server.space_scope.clone()
        }
    });

    if let Some(space_id) = target_single {
        server.require_read(&space_id).await?;
        let run_id = server.active_run_id()?;
        return search_single_space(server, &space_id, run_id.as_deref(), query, url, args).await;
    }

    if args
        .section_id
        .as_deref()
        .is_some_and(|id| !id.trim().is_empty())
    {
        return Err(mcp_error(
            "search-nodes-invalid: sectionId filter requires a single spaceId",
        ));
    }
    search_multi_space(server, requested_multi, query, url, args).await
}

async fn search_single_space(
    server: &SpaceMcpServer,
    space_id: &str,
    run_id: Option<&str>,
    query: Option<String>,
    url: Option<String>,
    args: SearchNodesArgs,
) -> Result<String, McpError> {
    let mode = args.mode;
    let limit = args.limit.clamp(1, 100);
    let mut results = if let Some(ref q) = query {
        knowledge_projection::search_knowledge_hybrid(
            &server.app,
            space_id,
            &SearchFilter {
                query: q.clone(),
                limit,
                node_ids: args.node_ids,
                roles: args.roles,
                kind: args.kind,
                tag: args.tag,
                section_id: args.section_id,
                mode,
            },
        )
        .await
        .map_err(mcp_error)?
    } else {
        Value::Array(Vec::new())
    };

    if mode == SearchOutputMode::Passages {
        if let Some(run_id) = run_id {
            number_if_present(&server.app, run_id, Reading::Search, &mut results).await?;
        }
    }

    if url.is_none() && !args.include_objects {
        return json_text(results);
    }

    let mut reader = acquire_reader(&server.app).await?;
    let title: String = sqlx::query_scalar("SELECT title FROM spaces WHERE id=$1")
        .bind(space_id)
        .fetch_optional(&mut *reader)
        .await
        .map_err(db::sql_error)
        .map_err(mcp_error)?
        .unwrap_or_default();
    let spaces = [AuthorizedSpace {
        id: space_id.to_owned(),
        title,
    }];
    let payload = enrich_search_response(
        &mut reader,
        &spaces,
        results,
        url.as_deref(),
        query.as_deref(),
        args.include_objects,
        limit as usize,
    )
    .await
    .map_err(mcp_error)?;
    json_text(payload)
}

async fn search_multi_space(
    server: &SpaceMcpServer,
    requested_space_ids: Option<Vec<String>>,
    query: Option<String>,
    url: Option<String>,
    args: SearchNodesArgs,
) -> Result<String, McpError> {
    if let Some(ref ids) = requested_space_ids {
        for id in ids {
            server.require_read(id).await?;
        }
    }
    let pool = db::pool(&server.app).await.map_err(mcp_error)?;
    let allowed = server
        .mode
        .external_policy()
        .and_then(|policy| policy.allowed_space_ids.as_ref());
    let spaces = authorized_spaces(pool, allowed, requested_space_ids.as_deref())
        .await
        .map_err(mcp_error)?;
    let scoped_spaces = &spaces[..spaces.len().min(MAX_MULTI_SPACE_SEARCH)];
    let limit = args.limit.clamp(1, 100);

    let mut ranked_results: Vec<(usize, f64, Value)> = Vec::new();
    if let Some(ref q) = query {
        let space_refs: Vec<&str> = scoped_spaces.iter().map(|s| s.id.as_str()).collect();
        let shared_vector =
            knowledge_projection::embed_search_query(&server.app, q, &space_refs).await;
        let per_space_limit = limit.min(20);
        for space in scoped_spaces {
            let hits = match knowledge_projection::search_knowledge_hybrid_with_vector(
                &server.app,
                &space.id,
                &SearchFilter {
                    query: q.clone(),
                    limit: per_space_limit,
                    node_ids: args.node_ids.clone(),
                    roles: args.roles.clone(),
                    kind: args.kind.clone(),
                    tag: args.tag.clone(),
                    section_id: None,
                    mode: args.mode,
                },
                shared_vector.as_deref(),
            )
            .await
            {
                Ok(Value::Array(hits)) => hits,
                Ok(_) => continue,
                Err(error) => {
                    log::warn!("Multi-space search skipped space {}: {error}", space.id);
                    continue;
                }
            };
            for (position, mut hit) in hits.into_iter().enumerate() {
                let strength = hit
                    .get("rank")
                    .and_then(Value::as_f64)
                    .map(f64::abs)
                    .unwrap_or(0.0);
                if let Some(obj) = hit.as_object_mut() {
                    obj.insert("spaceId".into(), Value::String(space.id.clone()));
                    obj.insert("spaceTitle".into(), Value::String(space.title.clone()));
                }
                ranked_results.push((position, strength, hit));
            }
        }
        // Interleave top-ranked hits from every Space first (position ASC), breaking ties by match strength DESC.
        ranked_results.sort_by(|left, right| {
            left.0
                .cmp(&right.0)
                .then_with(|| right.1.total_cmp(&left.1))
        });
        ranked_results.truncate(limit as usize);
    }
    let results = Value::Array(ranked_results.into_iter().map(|(_, _, hit)| hit).collect());

    let mut reader = acquire_reader(&server.app).await?;
    let payload = enrich_search_response(
        &mut reader,
        scoped_spaces,
        results,
        url.as_deref(),
        query.as_deref(),
        args.include_objects,
        limit as usize,
    )
    .await
    .map_err(mcp_error)?;
    json_text(payload)
}
