use std::collections::HashSet;

use serde_json::{json, Value};
use sqlx::{sqlite::SqliteRow, QueryBuilder, Row, Sqlite, SqliteConnection};

use super::excerpt::build_excerpt;
use super::search::{SearchFilter, MAX_EXCERPT_CHARS};
use super::structure::section_descendant_node_ids;
use crate::spaces::{
    db,
    knowledge::search_plan::{self, KnowledgeSearchPlan},
};

pub(super) async fn search_lexical_passages(
    connection: &mut SqliteConnection,
    space_id: &str,
    filter: &SearchFilter,
    limit: i64,
) -> Result<Vec<Value>, String> {
    let plan = build_validated_plan(&filter.query)?;
    let resolved_node_ids = resolve_scope_node_ids(connection, space_id, filter).await?;
    if resolved_node_ids.as_ref().is_some_and(Vec::is_empty) {
        return Ok(Vec::new());
    }
    search_lexical_passages_scoped(
        connection,
        space_id,
        filter,
        &plan,
        resolved_node_ids.as_deref(),
        limit,
    )
    .await
}

pub(super) fn build_validated_plan(raw_query: &str) -> Result<KnowledgeSearchPlan, String> {
    let trimmed = raw_query.trim();
    if trimmed.is_empty() {
        return Err("invalid-query: query must be non-empty".into());
    }
    let plan = search_plan::build(trimmed)?;
    if plan.branches.is_empty() {
        return Err("invalid-query: query must contain searchable text".into());
    }
    Ok(plan)
}

pub(super) async fn search_lexical_passages_scoped(
    connection: &mut SqliteConnection,
    space_id: &str,
    filter: &SearchFilter,
    plan: &KnowledgeSearchPlan,
    resolved_node_ids: Option<&[String]>,
    limit: i64,
) -> Result<Vec<Value>, String> {
    let node_ids = non_empty(resolved_node_ids);
    let roles = non_empty(filter.roles.as_deref());
    if let Some(ref fts_query) = plan.fts_query {
        let rows = search_fts(connection, space_id, fts_query, node_ids, roles, limit).await?;
        rows.into_iter()
            .map(|row| decode_search_projection(row, None))
            .collect()
    } else {
        let rows =
            search_substring(connection, space_id, &plan.branches, node_ids, roles, limit).await?;
        rows.into_iter()
            .map(|row| decode_search_projection(row, Some(&plan.terms)))
            .collect()
    }
}

pub(super) async fn resolve_scope_node_ids(
    connection: &mut SqliteConnection,
    space_id: &str,
    filter: &SearchFilter,
) -> Result<Option<Vec<String>>, String> {
    let kind = filter
        .kind
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let tag = filter
        .tag
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let section_id = filter
        .section_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    if kind.is_none() && tag.is_none() && section_id.is_none() {
        return Ok(filter.node_ids.clone());
    }
    let mut allowed: Option<Vec<String>> = filter.node_ids.clone();
    if let Some(sec_id) = section_id {
        let sec_nodes = section_descendant_node_ids(connection, space_id, sec_id).await?;
        allowed = Some(match allowed {
            Some(existing) => {
                let sec_set: HashSet<&str> = sec_nodes.iter().map(String::as_str).collect();
                existing
                    .into_iter()
                    .filter(|id| sec_set.contains(id.as_str()))
                    .collect()
            }
            None => sec_nodes,
        });
    }
    if kind.is_none() && tag.is_none() {
        return Ok(allowed);
    }
    let mut sql = QueryBuilder::<Sqlite>::new("SELECT id FROM spaces_nodes WHERE space_id=");
    sql.push_bind(space_id.to_owned())
        .push(" AND deleted_at IS NULL AND kind NOT IN ('credential','portal')");
    if let Some(k) = kind {
        sql.push(" AND kind=").push_bind(k.to_owned());
    }
    if let Some(t) = tag {
        sql.push(
            " AND EXISTS (SELECT 1 FROM json_each(COALESCE(json_extract(data,'$.tags'), '[]')) \
               WHERE value=",
        )
        .push_bind(t.to_owned())
        .push(")");
    }
    if let Some(ids) = allowed.as_deref() {
        if ids.is_empty() {
            return Ok(Some(Vec::new()));
        }
        sql.push(" AND id IN (SELECT value FROM json_each(")
            .push_bind(sqlx::types::Json(ids.to_vec()))
            .push("))");
    }
    let matched: Vec<String> = sql
        .build_query_scalar()
        .fetch_all(&mut *connection)
        .await
        .map_err(db::sql_error)?;
    Ok(Some(matched))
}

async fn search_fts(
    connection: &mut SqliteConnection,
    space_id: &str,
    fts_query: &str,
    node_ids: Option<&[String]>,
    roles: Option<&[String]>,
    limit: i64,
) -> Result<Vec<SqliteRow>, String> {
    let mut sql = QueryBuilder::<Sqlite>::new(
        "SELECT spaces_knowledge_fts.node_id AS id, n.kind, \
           json_extract(n.data,'$.title') AS title, \
           snippet(spaces_knowledge_fts,3,'‹','›',' … ',28) AS preview, \
           bm25(spaces_knowledge_fts) AS rank, c.id AS chunk_id, c.source_revision, \
           c.locator, json_extract(c.metadata,'$.role') AS role, n.updated_at \
         FROM spaces_knowledge_fts \
         JOIN spaces_current_knowledge_chunks c ON c.id=spaces_knowledge_fts.chunk_id \
         JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE spaces_knowledge_fts.space_id=",
    );
    sql.push_bind(space_id.to_owned())
        .push(" AND spaces_knowledge_fts MATCH ")
        .push_bind(fts_query.to_owned());
    push_scope_filters(&mut sql, node_ids, roles);
    sql.push(" ORDER BY rank LIMIT ").push_bind(limit);
    sql.build()
        .fetch_all(&mut *connection)
        .await
        .map_err(db::sql_error)
}

async fn search_substring(
    connection: &mut SqliteConnection,
    space_id: &str,
    branches: &[Vec<String>],
    node_ids: Option<&[String]>,
    roles: Option<&[String]>,
    limit: i64,
) -> Result<Vec<SqliteRow>, String> {
    let mut sql = QueryBuilder::<Sqlite>::new(
        "SELECT c.node_id AS id, n.kind, json_extract(n.data,'$.title') AS title, \
           c.text AS preview, -1.0 AS rank, c.id AS chunk_id, c.source_revision, \
           c.locator, json_extract(c.metadata,'$.role') AS role, n.updated_at \
         FROM spaces_current_knowledge_chunks c \
         JOIN spaces_semantic_nodes n ON n.id=c.node_id AND n.space_id=c.space_id \
         WHERE c.space_id=",
    );
    sql.push_bind(space_id.to_owned());
    sql.push(" AND (");
    for (branch_index, branch_terms) in branches.iter().enumerate() {
        if branch_index > 0 {
            sql.push(" OR ");
        }
        sql.push("(");
        for (term_index, term) in branch_terms.iter().enumerate() {
            if term_index > 0 {
                sql.push(" AND ");
            }
            sql.push("instr(lower(c.text), lower(")
                .push_bind(term.clone())
                .push(")) > 0");
        }
        sql.push(")");
    }
    sql.push(")");
    push_scope_filters(&mut sql, node_ids, roles);
    sql.push(" ORDER BY c.updated_at DESC LIMIT ")
        .push_bind(limit);
    sql.build()
        .fetch_all(&mut *connection)
        .await
        .map_err(db::sql_error)
}

fn push_scope_filters(
    sql: &mut QueryBuilder<Sqlite>,
    node_ids: Option<&[String]>,
    roles: Option<&[String]>,
) {
    if let Some(ids) = node_ids {
        sql.push(" AND c.node_id IN (SELECT value FROM json_each(")
            .push_bind(sqlx::types::Json(ids.to_vec()))
            .push("))");
    }
    if let Some(roles) = roles {
        sql.push(" AND json_extract(c.metadata,'$.role') IN (SELECT value FROM json_each(")
            .push_bind(sqlx::types::Json(roles.to_vec()))
            .push("))");
    }
}

fn decode_search_projection(
    row: SqliteRow,
    excerpt_terms: Option<&[String]>,
) -> Result<Value, String> {
    let raw_preview: String = row.try_get("preview").map_err(db::sql_error)?;
    let preview = match excerpt_terms {
        Some(terms) => build_excerpt(&raw_preview, terms, MAX_EXCERPT_CHARS),
        None => raw_preview,
    };
    let mut item = json!({
        "nodeId": row.try_get::<String, _>("id").map_err(db::sql_error)?,
        "kind": row.try_get::<String, _>("kind").map_err(db::sql_error)?,
        "title": row.try_get::<Option<String>, _>("title").map_err(db::sql_error)?,
        "preview": preview,
        "rank": row.try_get::<f64, _>("rank").map_err(db::sql_error)?,
        "updatedAt": row.try_get::<i64, _>("updated_at").map_err(db::sql_error)?,
        "chunkId": row.try_get::<String, _>("chunk_id").map_err(db::sql_error)?,
        "sourceRevision": row.try_get::<String, _>("source_revision").map_err(db::sql_error)?,
        "locator": serde_json::from_str::<Value>(&row.try_get::<String, _>("locator").map_err(db::sql_error)?).map_err(db::json_error)?,
    });
    if let Some(role) = row
        .try_get::<Option<String>, _>("role")
        .map_err(db::sql_error)?
    {
        item["role"] = Value::String(role);
    }
    Ok(item)
}

pub(super) fn non_empty(items: Option<&[String]>) -> Option<&[String]> {
    items.filter(|slice| !slice.is_empty())
}
