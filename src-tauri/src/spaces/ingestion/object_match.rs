use std::collections::BTreeMap;

use serde_json::Value;
use sqlx::{types::Json, Executor, Row, Sqlite};

use super::{contracts::KnowledgeObjectMatch, knowledge_match::AuthorizedSpace};
use crate::{foundation::app_error::AppError, spaces::db};

pub(crate) async fn match_knowledge_objects<'e, E>(
    executor: E,
    spaces: &[AuthorizedSpace],
    query: &str,
    limit: usize,
) -> Result<Vec<KnowledgeObjectMatch>, AppError>
where
    E: Executor<'e, Database = Sqlite>,
{
    let terms = extract_match_terms(query);
    if terms.is_empty() {
        return Ok(Vec::new());
    }
    let scoped_spaces = &spaces[..spaces.len().min(24)];
    let space_titles: BTreeMap<&str, &str> = scoped_spaces
        .iter()
        .map(|s| (s.id.as_str(), s.title.as_str()))
        .collect();
    let space_ids: Vec<&str> = scoped_spaces.iter().map(|s| s.id.as_str()).collect();
    let rows = sqlx::query(
        "SELECT id, space_id, object_type_id, \
                json_extract(data, '$.title') AS title, \
                json_extract(data, '$.status') AS status, \
                json_extract(data, '$.summary') AS summary, \
                json_extract(data, '$.properties') AS properties \
         FROM spaces_nodes \
         WHERE kind='object' AND deleted_at IS NULL \
           AND space_id IN (SELECT value FROM json_each($1)) \
         ORDER BY updated_at DESC LIMIT 600",
    )
    .bind(Json(&space_ids))
    .fetch_all(executor)
    .await
    .map_err(db::sql_error)?;

    let mut scored: Vec<(usize, KnowledgeObjectMatch)> = Vec::new();
    for row in rows {
        let title: String = row
            .try_get::<Option<String>, _>("title")
            .map_err(db::sql_error)?
            .unwrap_or_default();
        let summary: Option<String> = row.try_get("summary").map_err(db::sql_error)?;
        let raw_props: Option<String> = row.try_get("properties").map_err(db::sql_error)?;
        let mut haystack = String::with_capacity(title.len() + 128);
        haystack.push_str(&title);
        if let Some(ref text) = summary {
            haystack.push(' ');
            haystack.push_str(text);
        }
        if let Some(ref json_props) = raw_props {
            if let Ok(parsed) = serde_json::from_str::<Value>(json_props) {
                collect_string_values(&parsed, &mut haystack);
            }
        }
        let lowered = haystack.to_lowercase();
        let hits = terms
            .iter()
            .filter(|term| lowered.contains(term.as_str()))
            .count();
        if hits == 0 {
            continue;
        }
        let space_id: String = row.try_get("space_id").map_err(db::sql_error)?;
        let space_title = space_titles
            .get(space_id.as_str())
            .copied()
            .unwrap_or_default()
            .to_owned();
        scored.push((
            hits,
            KnowledgeObjectMatch {
                node_id: row.try_get("id").map_err(db::sql_error)?,
                space_id,
                space_title,
                object_type_id: row
                    .try_get::<Option<String>, _>("object_type_id")
                    .map_err(db::sql_error)?
                    .unwrap_or_default(),
                title,
                status: row.try_get("status").map_err(db::sql_error)?,
                summary,
            },
        ));
    }
    scored.sort_by_key(|entry| std::cmp::Reverse(entry.0));
    Ok(scored
        .into_iter()
        .take(limit)
        .map(|(_, item)| item)
        .collect())
}

fn extract_match_terms(query: &str) -> Vec<String> {
    let mut terms = Vec::new();
    for token in query.split(|ch: char| !ch.is_alphanumeric() && ch != '_' && ch != '-') {
        let lower = token.trim().to_lowercase();
        if lower.chars().count() < 2 {
            continue;
        }
        if lower.chars().any(is_cjk) && lower.chars().count() > 4 {
            let chars: Vec<char> = lower.chars().collect();
            for pair in chars.windows(2).take(8) {
                let gram: String = pair.iter().collect();
                if !terms.contains(&gram) {
                    terms.push(gram);
                }
            }
        } else if !terms.contains(&lower) {
            terms.push(lower);
        }
        if terms.len() >= 12 {
            break;
        }
    }
    terms
}

fn is_cjk(ch: char) -> bool {
    matches!(
        ch as u32,
        0x4E00..=0x9FFF | 0x3400..=0x4DBF | 0x3040..=0x30FF | 0xAC00..=0xD7AF
    )
}

fn collect_string_values(value: &Value, out: &mut String) {
    match value {
        Value::String(text) => {
            out.push(' ');
            out.push_str(text);
        }
        Value::Array(items) => {
            for item in items {
                collect_string_values(item, out);
            }
        }
        Value::Object(map) => {
            for item in map.values() {
                collect_string_values(item, out);
            }
        }
        _ => {}
    }
}
