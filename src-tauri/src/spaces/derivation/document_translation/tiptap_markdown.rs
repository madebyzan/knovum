use serde_json::Value;

/// Converts Knovum TipTap JSON (`doc`) into structured Markdown so headings, lists, tables,
/// blockquotes, code blocks, inline math, images, links, and wikilinks round-trip cleanly.
pub(crate) fn tiptap_doc_to_markdown(doc: &Value) -> String {
    let mut blocks = Vec::new();
    if let Some(children) = doc.get("content").and_then(Value::as_array) {
        for child in children {
            let rendered = render_tiptap_block(child, 0);
            if !rendered.trim().is_empty() {
                blocks.push(rendered);
            }
        }
    }
    blocks.join("\n\n")
}

fn render_tiptap_block(node: &Value, depth: usize) -> String {
    if depth > 32 {
        return String::new();
    }
    let kind = node.get("type").and_then(Value::as_str).unwrap_or_default();
    match kind {
        "heading" => {
            let level = node
                .get("attrs")
                .and_then(|a| a.get("level"))
                .and_then(Value::as_u64)
                .unwrap_or(2)
                .clamp(1, 6) as usize;
            let text = render_tiptap_inlines(node);
            format!("{} {text}", "#".repeat(level))
        }
        "paragraph" => render_tiptap_inlines(node),
        "codeBlock" => {
            let language = node
                .get("attrs")
                .and_then(|a| a.get("language"))
                .and_then(Value::as_str)
                .unwrap_or_default();
            let code = collect_raw_text(node);
            format!("```{language}\n{code}\n```")
        }
        "blockquote" => render_child_blocks(node, depth + 1)
            .lines()
            .map(|line| format!("> {line}"))
            .collect::<Vec<_>>()
            .join("\n"),
        "bulletList" => render_list(node, depth + 1, ListKind::Bullet),
        "orderedList" => render_list(node, depth + 1, ListKind::Ordered),
        "taskList" => render_list(node, depth + 1, ListKind::Task),
        "table" => render_tiptap_table(node),
        "horizontalRule" => "---".to_owned(),
        "image" => render_tiptap_image(node),
        "blockMath" => {
            let latex = node
                .get("attrs")
                .and_then(|a| a.get("latex"))
                .and_then(Value::as_str)
                .unwrap_or_default();
            format!("$$\n{latex}\n$$")
        }
        _ => render_child_blocks(node, depth + 1),
    }
}

#[derive(Clone, Copy)]
enum ListKind {
    Bullet,
    Ordered,
    Task,
}

fn render_list(node: &Value, depth: usize, kind: ListKind) -> String {
    let Some(items) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    let mut lines = Vec::new();
    for (index, item) in items.iter().enumerate() {
        let prefix = match kind {
            ListKind::Bullet => "- ".to_owned(),
            ListKind::Ordered => format!("{}. ", index + 1),
            ListKind::Task => {
                let checked = item
                    .get("attrs")
                    .and_then(|a| a.get("checked"))
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                if checked { "- [x] " } else { "- [ ] " }.to_owned()
            }
        };
        let body = render_child_blocks(item, depth + 1);
        for (line_idx, line) in body.lines().enumerate() {
            if line_idx == 0 {
                lines.push(format!("{prefix}{line}"));
            } else {
                lines.push(format!("  {line}"));
            }
        }
    }
    lines.join("\n")
}

fn render_tiptap_table(node: &Value) -> String {
    let Some(rows) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    let mut rendered_rows = Vec::new();
    for row in rows {
        let cells = row
            .get("content")
            .and_then(Value::as_array)
            .map(|list| {
                list.iter()
                    .map(|cell| {
                        render_child_blocks(cell, 1)
                            .replace('\n', " ")
                            .replace('|', "\\|")
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        if !cells.is_empty() {
            rendered_rows.push(cells);
        }
    }
    let Some(first) = rendered_rows.first() else {
        return String::new();
    };
    let col_count = first.len();
    let mut out = Vec::with_capacity(rendered_rows.len() + 1);
    out.push(format!("| {} |", first.join(" | ")));
    out.push(format!("| {} |", vec!["---"; col_count].join(" | ")));
    for row in rendered_rows.iter().skip(1) {
        out.push(format!("| {} |", row.join(" | ")));
    }
    out.join("\n")
}

fn render_tiptap_image(node: &Value) -> String {
    let attrs = node.get("attrs");
    let src = attrs
        .and_then(|a| a.get("src"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    let alt = attrs
        .and_then(|a| a.get("alt"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    if src.is_empty() {
        String::new()
    } else {
        format!("![{alt}]({src})")
    }
}

fn render_child_blocks(node: &Value, depth: usize) -> String {
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    children
        .iter()
        .map(|child| render_tiptap_block(child, depth))
        .filter(|value| !value.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn render_tiptap_inlines(node: &Value) -> String {
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    let mut out = String::new();
    for child in children {
        let kind = child
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or_default();
        match kind {
            "text" => {
                let raw = child
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                out.push_str(&apply_tiptap_marks(raw, child.get("marks")));
            }
            "hardBreak" => out.push_str("  \n"),
            "image" => out.push_str(&render_tiptap_image(child)),
            "inlineMath" => {
                let latex = child
                    .get("attrs")
                    .and_then(|a| a.get("latex"))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                out.push_str(&format!("${latex}$"));
            }
            "wikiLink" => {
                let attrs = child.get("attrs");
                let target = attrs
                    .and_then(|a| a.get("targetTitle").or_else(|| a.get("label")))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                let alias = attrs
                    .and_then(|a| a.get("alias"))
                    .and_then(Value::as_str)
                    .filter(|v| !v.is_empty());
                if let Some(alias) = alias {
                    out.push_str(&format!("[[{target}|{alias}]]"));
                } else if !target.is_empty() {
                    out.push_str(&format!("[[{target}]]"));
                }
            }
            _ => out.push_str(&render_tiptap_inlines(child)),
        }
    }
    out
}

fn apply_tiptap_marks(raw: &str, marks: Option<&Value>) -> String {
    let Some(marks) = marks.and_then(Value::as_array) else {
        return raw.to_owned();
    };
    let mut text = raw.to_owned();
    for mark in marks {
        let kind = mark.get("type").and_then(Value::as_str).unwrap_or_default();
        text = match kind {
            "code" => format!("`{text}`"),
            "bold" => format!("**{text}**"),
            "italic" => format!("*{text}*"),
            "strike" => format!("~~{text}~~"),
            "link" => {
                let href = mark
                    .get("attrs")
                    .and_then(|a| a.get("href"))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                if href.is_empty() {
                    text
                } else {
                    format!("[{text}]({href})")
                }
            }
            _ => text,
        };
    }
    text
}

fn collect_raw_text(node: &Value) -> String {
    let mut out = String::new();
    if let Some(text) = node.get("text").and_then(Value::as_str) {
        out.push_str(text);
    }
    if let Some(children) = node.get("content").and_then(Value::as_array) {
        for child in children {
            out.push_str(&collect_raw_text(child));
        }
    }
    out
}
