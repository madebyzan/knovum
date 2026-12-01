use serde_json::{json, Value};

use super::PreparedNode;

pub(super) fn prepare(title: &str, content: &str) -> PreparedNode {
    PreparedNode {
        kind: "note",
        width: 320.0,
        height: 220.0,
        data: json!({
            "kind": "note",
            "title": title,
            "plainText": content,
            "tiptapContent": tiptap_document(content),
        }),
        embedded_node_ids: Vec::new(),
    }
}

fn tiptap_document(content: &str) -> Value {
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
