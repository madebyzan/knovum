pub(crate) mod derived;
mod insert_rows;
mod lifecycle;
mod space_timestamp;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::spaces::knowledge::indexing::KnowledgeChunkInput;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ts_rs::TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "lowercase")]
pub(crate) enum SizingMode {
    Content,
    Frame,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InsertNode {
    pub id: String,
    pub kind: String,
    pub initial_x: f64,
    pub initial_y: f64,
    pub width: f64,
    pub height: f64,
    pub sizing_mode: SizingMode,
    #[serde(default)]
    pub appearance: Option<Value>,
    #[serde(default)]
    pub file_subpath: Option<String>,
    pub data: Value,
    pub source_chunks: Vec<KnowledgeChunkInput>,
}

pub(in crate::spaces) fn tiptap_document(content: &str) -> Value {
    let paragraphs = content
        .lines()
        .map(|line| {
            if line.is_empty() {
                json!({"type": "paragraph"})
            } else {
                json!({"type": "paragraph", "content": [{"type": "text", "text": line}]})
            }
        })
        .collect::<Vec<_>>();
    json!({"type": "doc", "content": paragraphs})
}

pub(in crate::spaces) use insert_rows::{insert_rows_in_transaction, insert_rows_with_actor};
pub(in crate::spaces) use lifecycle::{
    restore_in_transaction, trash_in_transaction, trash_in_transaction_with_actor,
};
pub(in crate::spaces) use space_timestamp::touch_updated_at;
