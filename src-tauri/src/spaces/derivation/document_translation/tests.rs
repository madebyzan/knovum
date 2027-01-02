use serde_json::{json, Value};

use super::{
    language_detection::detect_source_language,
    output_format_for_source,
    segmentation::split_markdown_segments,
    source_extraction::extract_from_payload,
    syntax_protection::{protect_markdown_segment, restore_protected_segment},
    tiptap_markdown::tiptap_doc_to_markdown,
};
use crate::spaces::{
    actions::catalog::parameters::RenderDocumentFormat,
    enrichment::recognized_text::RecognizedTextReading,
};

#[test]
fn protects_code_math_urls_images_wikilinks_and_citations_round_trip() {
    let source = "\
# Overview

Use `cargo test --lib` to verify [the guide](https://knovum.app/docs?a=1) and [[Design Spec]] [C1, C2].

![Diagram](knovum-node://img-1)

$$E = mc^2$$ and inline $x_i + y_i$.

```rust
fn main() {
    println!(\"hello\");
}
```
";
    let protected = protect_markdown_segment(source);
    assert!(
        !protected.masked.contains("cargo test --lib"),
        "inline code should be tokenized: {}",
        protected.masked
    );
    assert!(
        !protected.masked.contains("https://knovum.app/docs?a=1"),
        "link URL should be tokenized: {}",
        protected.masked
    );
    assert!(
        protected.masked.contains("the guide"),
        "link label should remain translatable: {}",
        protected.masked
    );
    assert!(
        protected.masked.contains("Diagram"),
        "image alt text should remain translatable: {}",
        protected.masked
    );
    assert!(
        !protected.masked.contains("knovum-node://img-1"),
        "image destination should be tokenized: {}",
        protected.masked
    );
    assert!(
        !protected.masked.contains("[[Design Spec]]"),
        "wikilink should be tokenized: {}",
        protected.masked
    );
    assert!(
        !protected.masked.contains("[C1, C2]"),
        "citation anchor should be tokenized: {}",
        protected.masked
    );
    assert!(
        !protected.masked.contains("fn main()"),
        "fenced code block should be tokenized: {}",
        protected.masked
    );

    let (restored, missing) = restore_protected_segment(&protected.masked, &protected.placeholders);
    assert!(missing.is_empty());
    assert_eq!(restored, source);
}

#[test]
fn reports_missing_protection_tokens_when_model_drops_one() {
    let source = "Check `foo()` and `bar()` now.";
    let protected = protect_markdown_segment(source);
    let dropped = protected.masked.replacen("⟪KNT_1⟫", "", 1);
    let (_, missing) = restore_protected_segment(&dropped, &protected.placeholders);
    assert_eq!(missing, vec![1]);
}

#[test]
fn splits_long_documents_without_breaking_fenced_code_or_tables() {
    let para = "This is a moderately long paragraph describing architecture. ".repeat(40);
    let table = "| Col A | Col B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |";
    let code = "```ts\nconst x = 1;\n\nconst y = 2;\n```";
    let doc = format!("# Section 1\n\n{para}\n\n{table}\n\n<!-- Page 2 -->\n\n{para}\n\n{code}");
    let segments = split_markdown_segments(&doc);
    assert!(segments.len() >= 2);
    assert!(segments.iter().any(|segment| segment.contains(table)));
    assert!(segments.iter().any(|segment| segment.contains(code)));
    assert!(segments
        .iter()
        .any(|segment| segment.starts_with("<!-- Page 2 -->")));
}

#[test]
fn detects_primary_source_language_by_script() {
    assert_eq!(
        detect_source_language("这是一个关于知识库架构与文档翻译引擎的详细说明。"),
        Some("zh-CN")
    );
    assert_eq!(
        detect_source_language("これはドキュメント翻訳エンジンの日本語テストです。"),
        Some("ja")
    );
    assert_eq!(
        detect_source_language(
            "This is an English technical specification for document pipelines."
        ),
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
                "content": [{ "type": "text", "text": "Roadmap" }]
            },
            {
                "type": "bulletList",
                "content": [
                    {
                        "type": "listItem",
                        "content": [{
                            "type": "paragraph",
                            "content": [
                                { "type": "text", "text": "Ship ", "marks": [{ "type": "bold" }] },
                                {
                                    "type": "text",
                                    "text": "Docs",
                                    "marks": [{ "type": "link", "attrs": { "href": "https://knovum.app" } }]
                                }
                            ]
                        }]
                    }
                ]
            },
            {
                "type": "table",
                "content": [
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Metric" }] }] },
                            { "type": "tableHeader", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Value" }] }] }
                        ]
                    },
                    {
                        "type": "tableRow",
                        "content": [
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Latency" }] }] },
                            { "type": "tableCell", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "12ms" }] }] }
                        ]
                    }
                ]
            }
        ]
    });

    let md = tiptap_doc_to_markdown(&doc);
    assert!(md.contains("## Roadmap"));
    assert!(md.contains("- **Ship **[Docs](https://knovum.app)"));
    assert!(md.contains("| Metric | Value |"));
    assert!(md.contains("| Latency | 12ms |"));
}

#[test]
fn file_extraction_integrates_recognized_ocr_and_reports_only_unrecognized_pages_and_figures() {
    let payload = json!({
        "title": "Scan.pdf",
        "sourceRevision": "rev-1",
        "extractedText": "Page 1 abstract.",
        "documentCoverage": {
            "sourceRevision": "rev-1",
            "resources": [
                { "id": "res-p2", "path": "/assets/p2.png" },
                { "id": "res-p3", "path": "/assets/p3.png" },
                { "id": "res-fig1", "path": "/assets/fig1.png" }
            ],
            "occurrences": [
                { "resourceId": "res-p2", "location": { "kind": "pdf", "page": 2 } },
                { "resourceId": "res-p3", "location": { "kind": "pdf", "page": 3 } },
                { "resourceId": "res-fig1", "location": { "kind": "slides", "slide": 1 } }
            ]
        }
    });
    let readings = vec![RecognizedTextReading {
        resource_id: Some("res-p2".into()),
        text: "Recognized page two findings.".into(),
    }];
    let extracted = extract_from_payload("file", &payload, Value::Array(vec![]), &readings, &[])
        .expect("file should extract");
    assert!(extracted.markdown.contains("Page 1 abstract."));
    assert!(extracted.markdown.contains("Recognized page two findings."));
    assert_eq!(extracted.warnings.len(), 2);
    assert!(extracted.warnings[0].contains("1 scanned PDF page(s)"));
    assert!(extracted.warnings[1].contains("1 embedded figure/image region(s)"));
}

#[test]
fn file_extraction_falls_back_to_source_chunks_when_extracted_text_is_omitted() {
    let payload = json!({
        "title": "LongPaper.pdf",
        "sourceRevision": "rev-2"
    });
    let chunks = vec![
        "First section text.".to_owned(),
        "Second section text.".to_owned(),
    ];
    let extracted = extract_from_payload("file", &payload, Value::Array(vec![]), &[], &chunks)
        .expect("chunk fallback should extract");
    assert_eq!(
        extracted.markdown,
        "First section text.\n\nSecond section text."
    );
    assert!(extracted.warnings.is_empty());
}

#[test]
fn protects_multibyte_cjk_and_emoji_markdown_without_char_boundary_panics() {
    let source = "\
# 规范驱动开发 (Specification-Driven Development, SDD)

## 规范驱动开发核心流程

参考 [[规范驱动开发]] 与 [官方文档](https://knovum.app/docs) 以及 https://example.com/spec [C1, C2] 🚀。

```python
print(\"你好世界\")
```
";
    let protected = protect_markdown_segment(source);
    assert!(protected.masked.contains("规范驱动开发"));
    assert!(!protected.masked.contains("[[规范驱动开发]]"));
    assert!(!protected.masked.contains("https://knovum.app/docs"));
    assert!(!protected.masked.contains("https://example.com/spec"));
    assert!(!protected.masked.contains("[C1, C2]"));
    let (restored, missing) = restore_protected_segment(&protected.masked, &protected.placeholders);
    assert!(missing.is_empty());
    assert_eq!(restored, source);
}

#[test]
fn preserves_source_node_format_for_rendered_files_and_markdown_documents() {
    assert_eq!(
        output_format_for_source("file", &json!({ "fileName": "Spec.PDF" })),
        Some(RenderDocumentFormat::Pdf)
    );
    assert_eq!(
        output_format_for_source("file", &json!({ "fileName": "Report.docx" })),
        Some(RenderDocumentFormat::Docx)
    );
    assert_eq!(
        output_format_for_source("file", &json!({ "fileName": "Deck.pptx" })),
        Some(RenderDocumentFormat::Pptx)
    );
    assert_eq!(
        output_format_for_source("file", &json!({ "assetPath": "/space/notes.txt" })),
        Some(RenderDocumentFormat::Txt)
    );
    assert_eq!(
        output_format_for_source("file", &json!({ "fileName": "Article.htm" })),
        Some(RenderDocumentFormat::Html)
    );
    assert_eq!(
        output_format_for_source("file", &json!({ "fileName": "README.md" })),
        None
    );
    assert_eq!(output_format_for_source("markdown", &json!({})), None);
    assert_eq!(output_format_for_source("note", &json!({})), None);
    assert_eq!(output_format_for_source("website", &json!({})), None);
}

#[test]
fn leaves_mermaid_markdown_fences_and_cjk_status_badges_translatable_while_protecting_code() {
    let source = "\
状态：`已完成` / `进行中` / `待评审`，保留 `A[Start] --> B[Result]` 与 `print(\"你好\")`。

```mermaid
flowchart LR
  subgraph 质量与安全
    A[漏洞修复] --> B[法语站点]
  end
```

```markdown
### N. 事项名称
- **状态**: 已完成
```

```rust
let status = \"已完成\";
```
";
    let protected = protect_markdown_segment(source);
    assert!(protected.masked.contains("`已完成`"));
    assert!(protected.masked.contains("`进行中`"));
    assert!(protected.masked.contains("`待评审`"));
    assert!(!protected.masked.contains("A[Start] --> B[Result]"));
    assert!(!protected.masked.contains("print(\"你好\")"));
    assert!(protected.masked.contains("质量与安全"));
    assert!(protected.masked.contains("漏洞修复"));
    assert!(protected.masked.contains("### N. 事项名称"));
    assert!(!protected.masked.contains("let status ="));

    let (restored, missing) = restore_protected_segment(&protected.masked, &protected.placeholders);
    assert!(missing.is_empty());
    assert_eq!(restored, source);
}

#[test]
fn restores_placeholders_in_single_pass_without_reexpanding_literal_tokens() {
    let source = "Keep `⟪KNT_1⟫` and `second()` distinct.";
    let protected = protect_markdown_segment(source);
    let (restored, missing) = restore_protected_segment(&protected.masked, &protected.placeholders);
    assert!(missing.is_empty());
    assert_eq!(restored, source);
}
