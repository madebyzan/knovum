use serde_json::json;

use super::{
    segments::{
        detect_source_language, protect_markdown_segment, restore_protected_segment,
        split_markdown_segments,
    },
    source_extract::extract_from_payload,
    tiptap_markdown::tiptap_doc_to_markdown,
};

#[test]
fn protects_code_math_urls_images_wikilinks_and_citations_round_trip() {
    let source = "\
# Overview [C1]

See `cargo test --lib` and [Knovum](https://knovum.app/mcp) plus [[Design Doc|spec]].

![Architecture diagram](/assets/arch.png)

Inline math $E = mc^2$ and value 42.

```rust
fn main() {
    println!(\"do not translate\");
}
```";

    let protected = protect_markdown_segment(source);
    assert!(!protected.masked.contains("cargo test --lib"));
    assert!(!protected.masked.contains("https://knovum.app/mcp"));
    assert!(!protected.masked.contains("/assets/arch.png"));
    assert!(!protected.masked.contains("[[Design Doc|spec]]"));
    assert!(!protected.masked.contains("[C1]"));
    assert!(!protected.masked.contains("do not translate"));
    assert!(!protected.masked.contains("E = mc^2"));
    // Human-readable link label, alt text, and heading prose remain translatable.
    assert!(protected.masked.contains("Overview"));
    assert!(protected.masked.contains("Architecture diagram"));
    assert!(protected.masked.contains("[Knovum]"));

    let (restored, missing) = restore_protected_segment(&protected.masked, &protected.placeholders);
    assert!(missing.is_empty());
    assert_eq!(restored, source);
}

#[test]
fn reports_missing_protection_tokens_when_model_drops_one() {
    let source = "Run `pnpm check` and see [C2].";
    let protected = protect_markdown_segment(source);
    let broken = protected.masked.replace("⟪KNT_1⟫", "");
    let (_, missing) = restore_protected_segment(&broken, &protected.placeholders);
    assert_eq!(missing, vec![1]);
}

#[test]
fn splits_long_documents_without_breaking_fenced_code_or_tables() {
    let table = "| Metric | Value |\n| --- | --- |\n| Latency | 12ms |";
    let code = "```ts\nconst x = 1;\n\nconst y = 2;\n```";
    let prose = "Paragraph content for chunking verification. ".repeat(50);
    let doc = format!("# Section 1\n\n{prose}\n\n{table}\n\n# Section 2\n\n{prose}\n\n{code}");

    let segments = split_markdown_segments(&doc);
    assert!(segments.len() >= 2);
    assert!(segments.iter().any(|s| s.contains(table)));
    assert!(segments.iter().any(|s| s.contains(code)));
}

#[test]
fn detects_primary_source_language_by_script() {
    assert_eq!(
        detect_source_language("这是一篇关于知识工作空间的中文技术文档。"),
        Some("zh-CN")
    );
    assert_eq!(
        detect_source_language("これは日本語のドキュメント翻訳テストです。"),
        Some("ja")
    );
    assert_eq!(
        detect_source_language("이것은 한국어 문서 번역 테스트입니다."),
        Some("ko")
    );
    assert_eq!(
        detect_source_language("This is an English research article with structured citations."),
        Some("en")
    );
}

#[test]
fn converts_rich_tiptap_document_to_markdown_preserving_tables_lists_and_links() {
    let doc = json!({
        "type": "doc",
        "content": [
            {
                "type": "heading",
                "attrs": { "level": 2 },
                "content": [{ "type": "text", "text": "Summary" }]
            },
            {
                "type": "paragraph",
                "content": [
                    { "type": "text", "text": "Bold ", "marks": [{ "type": "bold" }] },
                    { "type": "text", "text": "link", "marks": [{ "type": "link", "attrs": { "href": "https://knovum.app" } }] }
                ]
            },
            {
                "type": "table",
                "content": [
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Col" }] }] },
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Val" }] }] }
                        ]
                    },
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "A" }] }] },
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "100" }] }] }
                        ]
                    }
                ]
            }
        ]
    });

    let md = tiptap_doc_to_markdown(&doc);
    assert!(md.contains("## Summary"));
    assert!(md.contains("**Bold **[link](https://knovum.app)"));
    assert!(md.contains("| Col | Val |\n| --- | --- |\n| A | 100 |"));
}

#[test]
fn file_extraction_surfaces_scanned_and_embedded_image_warnings() {
    let payload = json!({
        "kind": "file",
        "title": "Report.pdf",
        "extractedText": "Page 1 body text.",
        "documentCoverage": {
            "pagesRequiringRecognition": [2, 3],
            "resources": [{ "id": "img-1" }]
        }
    });
    let extracted = extract_from_payload("file", &payload, json!([])).unwrap();
    assert_eq!(extracted.title, "Report.pdf");
    assert_eq!(extracted.warnings.len(), 2);
    assert!(extracted.warnings[0].contains("2 scanned page"));
    assert!(extracted.warnings[1].contains("1 embedded figure"));
}
