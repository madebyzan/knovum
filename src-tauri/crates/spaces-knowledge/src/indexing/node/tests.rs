use super::derived_chunks;
use serde_json::json;

#[test]
fn note_hard_break_is_preserved_in_indexed_text() {
    let data = json!({
        "kind": "note",
        "knowledgeRevision": "node1:note",
        "tiptapContent": {
            "type": "doc",
            "content": [{
                "type": "paragraph",
                "content": [
                    {"type": "text", "text": "first"},
                    {"type": "hardBreak"},
                    {"type": "text", "text": "second"}
                ]
            }]
        }
    });
    let chunks = derived_chunks(&data).unwrap();
    assert_eq!(chunks[0].text, "first\nsecond");
}

#[test]
fn markdown_offsets_follow_crlf_utf16_positions() {
    let data = json!({"kind":"markdown","knowledgeRevision":"node1:test","text":"# A\r\n😀 body\r\n# B\r\nnext"});
    let chunks = derived_chunks(&data).unwrap();
    assert!(chunks.len() >= 2);
    assert!(chunks
        .iter()
        .all(|chunk| chunk.locator["sourceRevision"] == "node1:test"));
}

#[test]
fn markdown_headings_ignore_hash_comments_inside_fenced_code_blocks() {
    let data = json!({
        "kind": "markdown",
        "knowledgeRevision": "node1:fence",
        "text": "# Real Heading\n\n```python\n# Not a heading\nprint('ok')\n```\n\n## Second Heading\nbody"
    });
    let chunks = derived_chunks(&data).unwrap();
    assert_eq!(chunks.len(), 2);
    assert_eq!(chunks[0].metadata["heading"], "Real Heading");
    assert!(chunks[0].text.contains("# Not a heading"));
    assert_eq!(chunks[1].metadata["heading"], "Second Heading");
}

#[test]
fn image_visual_knowledge_generates_derived_chunk() {
    let data = json!({
        "kind":"image",
        "title":"Architecture",
        "fileName":"arch.png",
        "assetPath":"/spaces/arch.png",
        "knowledgeRevision":"node1:visual",
        "visualKnowledge": {
            "sourceRevision":"sha256:asset",
            "description":"A system architecture diagram",
            "detectedText":"Client -> API -> DB",
            "tags":["architecture","diagram"],
            "generatedAt":1,
            "provider":"test",
            "model":"vision"
        }
    });
    let chunks = derived_chunks(&data).unwrap();
    assert_eq!(chunks.len(), 1);
    assert_eq!(chunks[0].kind, "image_description");
    assert_eq!(chunks[0].locator["sourceRevision"], "node1:visual");
    assert_eq!(chunks[0].locator["location"]["kind"], "node");
    assert_eq!(chunks[0].metadata["assetSourceRevision"], "sha256:asset");
    assert!(chunks[0].text.contains("Client -> API -> DB"));
}

#[test]
fn video_visual_knowledge_uses_node_locator() {
    let data = json!({
        "kind":"video",
        "title":"Demo",
        "fileName":"demo.mp4",
        "assetPath":"/spaces/demo.mp4",
        "knowledgeRevision":"node1:video",
        "visualKnowledge": {
            "sourceRevision":"sha256:video",
            "description":"A product demonstration",
            "tags":["demo"],
            "generatedAt":1,
            "provider":"test",
            "model":"vision"
        }
    });
    let chunks = derived_chunks(&data).unwrap();
    assert_eq!(chunks.len(), 1);
    assert_eq!(chunks[0].kind, "video_cover");
    assert_eq!(chunks[0].locator["location"]["kind"], "node");
}
