use std::collections::{hash_map::Entry, HashMap};

use serde_json::{json, Value};

use super::excerpt::build_excerpt;
use super::search::{SearchOutputMode, MAX_EXCERPT_CHARS};
use crate::spaces::knowledge::retrieval;

pub(super) fn finalize_search_output(
    passages: Vec<Value>,
    limit: usize,
    mode: SearchOutputMode,
) -> Value {
    match mode {
        SearchOutputMode::Passages => Value::Array(passages.into_iter().take(limit).collect()),
        SearchOutputMode::Nodes => Value::Array(aggregate_by_node(passages, limit)),
    }
}

fn aggregate_by_node(passages: Vec<Value>, limit: usize) -> Vec<Value> {
    let mut order: Vec<Value> = Vec::new();
    let mut index_by_node_id: HashMap<String, usize> = HashMap::new();
    for passage in passages {
        let Some(node_id) = passage
            .get("nodeId")
            .and_then(Value::as_str)
            .map(str::to_owned)
        else {
            continue;
        };
        if let Some(&slot) = index_by_node_id.get(&node_id) {
            if let Some(count) = order[slot]["matchCount"].as_u64() {
                order[slot]["matchCount"] = Value::from(count + 1);
            }
            continue;
        }
        let mut entry = json!({
            "nodeId": node_id,
            "kind": passage["kind"],
            "title": passage["title"],
            "matchCount": 1u64,
            "topChunkId": passage["chunkId"],
            "topPreview": passage["preview"],
            "topLocator": passage["locator"],
        });
        if let Some(rank) = passage.get("rank").filter(|value| value.is_number()) {
            entry["rank"] = rank.clone();
        }
        if let Some(role) = passage.get("role").filter(|value| !value.is_null()) {
            entry["topRole"] = role.clone();
        }
        index_by_node_id.insert(node_id, order.len());
        order.push(entry);
    }
    order.into_iter().take(limit).collect()
}

pub(super) fn matches_role(item: &Value, roles: Option<&[String]>) -> bool {
    let Some(roles) = roles else {
        return true;
    };
    item.get("metadata")
        .and_then(|meta| meta.get("role"))
        .and_then(Value::as_str)
        .is_some_and(|role| roles.iter().any(|allowed| allowed == role))
}

pub(super) fn project_semantic_match(item: Value, terms: &[String]) -> Value {
    let preview = item
        .get("text")
        .and_then(Value::as_str)
        .map(|text| build_excerpt(text, terms, MAX_EXCERPT_CHARS))
        .unwrap_or_default();
    let mut projected = json!({
        "nodeId": item["nodeId"],
        "kind": item["nodeKind"],
        "title": item["nodeTitle"],
        "preview": preview,
        "rank": item["score"],
        "chunkId": item["chunkId"],
        "sourceRevision": item["sourceRevision"],
        "locator": item["locator"],
    });
    if let Some(role) = item
        .get("metadata")
        .and_then(|meta| meta.get("role"))
        .and_then(Value::as_str)
    {
        projected["role"] = Value::String(role.to_owned());
    }
    projected
}

pub(super) fn fuse_matches(lexical: Vec<Value>, semantic: Vec<Value>, limit: usize) -> Vec<Value> {
    let mut ranked: HashMap<String, (Value, f64)> = HashMap::new();
    for (index, item) in lexical.into_iter().enumerate() {
        insert_ranked(&mut ranked, item, retrieval::hybrid::rrf_rank_score(index));
    }
    for (index, item) in semantic.into_iter().enumerate() {
        insert_ranked(&mut ranked, item, retrieval::hybrid::rrf_rank_score(index));
    }
    let mut values = ranked.into_values().collect::<Vec<_>>();
    values.sort_by(|left, right| right.1.total_cmp(&left.1));
    values
        .into_iter()
        .take(limit)
        .map(|(item, _)| item)
        .collect()
}

fn insert_ranked(ranked: &mut HashMap<String, (Value, f64)>, item: Value, score: f64) {
    let Some(chunk_id) = item
        .get("chunkId")
        .and_then(Value::as_str)
        .map(str::to_owned)
    else {
        return;
    };
    match ranked.entry(chunk_id) {
        Entry::Occupied(mut entry) => entry.get_mut().1 += score,
        Entry::Vacant(entry) => {
            entry.insert((item, score));
        }
    }
}
