use serde_json::{json, Value};

pub(super) fn payload(title: &str, content: &str) -> Value {
    json!({
        "kind": "note",
        "title": title,
        "plainText": content,
        "tiptapContent": tiptap_document(content),
    })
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
