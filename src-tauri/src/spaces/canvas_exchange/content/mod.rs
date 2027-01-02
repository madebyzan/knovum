use serde_json::{json, Value};

use super::contracts::{JsonCanvasNodeV1, TextNodeV1};
use crate::spaces::assets::PreparedAsset;

const SYSTEM_OBJECT_TYPE_IDS: [&str; 6] = [
    "system:claim",
    "system:evidence",
    "system:question",
    "system:decision",
    "system:concept",
    "system:experiment",
];

fn knowledge_object_payload(node: &TextNodeV1) -> Result<Option<Value>, String> {
    let Some(raw) = node.extensions.get("knovum") else {
        return Ok(None);
    };
    let object = raw
        .as_object()
        .ok_or("JSON Canvas knovum extension must be an object")?;
    let object_type_id = object
        .get("objectTypeId")
        .and_then(Value::as_str)
        .filter(|id| SYSTEM_OBJECT_TYPE_IDS.contains(id))
        .ok_or("JSON Canvas knovum.objectTypeId is missing or unsupported")?;
    let title = object
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|title| !title.is_empty())
        .ok_or("JSON Canvas knovum.title must be a non-empty string")?;
    let status = object
        .get("status")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|status| !status.is_empty())
        .ok_or("JSON Canvas knovum.status must be a non-empty string")?;
    let properties = object
        .get("properties")
        .filter(|value| value.is_object())
        .ok_or("JSON Canvas knovum.properties must be an object")?;
    Ok(Some(json!({
        "kind": "object",
        "objectTypeId": object_type_id,
        "title": title,
        "status": status,
        "properties": properties,
    })))
}

pub(super) fn payload(
    node: &JsonCanvasNodeV1,
    note_title: &str,
    asset: Option<PreparedAsset>,
) -> Result<Value, String> {
    match node {
        JsonCanvasNodeV1::Text(node) => {
            if let Some(object_payload) = knowledge_object_payload(node)? {
                return Ok(object_payload);
            }
            let first = node
                .text
                .split('\n')
                .next()
                .ok_or("Invalid note text")?
                .trim_end_matches('\r');
            let title: String = first
                .chars()
                .scan(0, |units, character| {
                    *units += character.len_utf16();
                    (*units <= 80).then_some(character)
                })
                .collect();
            let title = if title.is_empty() { note_title } else { &title };
            let paragraphs: Vec<_> = node
                .text
                .split('\n')
                .map(|line| {
                    let line = line.trim_end_matches('\r');
                    if line.is_empty() {
                        json!({"type":"paragraph"})
                    } else {
                        json!({"type":"paragraph","content":[{"type":"text","text":line}]})
                    }
                })
                .collect();
            Ok(
                json!({"kind":"note","title":title,"plainText":node.text,"tiptapContent":{"type":"doc","content":paragraphs}}),
            )
        }
        JsonCanvasNodeV1::Link(node) => {
            let url = website_url(&node.url)?;
            if !matches!(url.scheme(), "http" | "https") {
                return Err("JSON Canvas link must use HTTP or HTTPS".into());
            }
            let host = url.host_str().ok_or("JSON Canvas link has no host")?;
            let title = host.strip_prefix("www.").unwrap_or(host);
            Ok(
                json!({"kind":"website","title":title,"siteName":title,"url":url.as_str(),"metadataState":"idle"}),
            )
        }
        JsonCanvasNodeV1::File(_) => crate::spaces::assets::node_payload::from_import(
            asset.ok_or("JSON Canvas file has no prepared resource")?,
        ),
        JsonCanvasNodeV1::Group(_) => Err("A visual group is not a content node".into()),
    }
}

fn website_url(value: &str) -> Result<reqwest::Url, String> {
    let input = value.trim();
    if input.is_empty()
        || input.encode_utf16().count() > 4096
        || input.chars().any(char::is_whitespace)
    {
        return Err("JSON Canvas link is not an HTTP URL".into());
    }
    let candidate = if input.contains("://") {
        input.to_owned()
    } else if input.contains('.') {
        format!("https://{input}")
    } else {
        return Err("JSON Canvas link is not an HTTP URL".into());
    };
    reqwest::Url::parse(&candidate).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests;
