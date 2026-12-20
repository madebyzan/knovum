#[derive(Clone, Copy)]
enum HtmlEscapeMode {
    Text,
    Attribute,
}

pub(super) fn push_escaped_text(output: &mut String, value: &str) {
    push_escaped_xml(output, value, HtmlEscapeMode::Text);
}

pub(super) fn push_escaped_attr(output: &mut String, value: &str) {
    push_escaped_xml(output, value, HtmlEscapeMode::Attribute);
}

fn push_escaped_xml(output: &mut String, value: &str, mode: HtmlEscapeMode) {
    for ch in value.chars() {
        match ch {
            '&' => output.push_str("&amp;"),
            '<' => output.push_str("&lt;"),
            '>' => output.push_str("&gt;"),
            '"' if matches!(mode, HtmlEscapeMode::Attribute) => output.push_str("&quot;"),
            _ => output.push(ch),
        }
    }
}

pub(super) fn push_escaped_href(output: &mut String, value: &str) {
    for ch in value.chars() {
        match ch {
            '&' => output.push_str("&amp;"),
            '"' => output.push_str("%22"),
            '<' => output.push_str("%3C"),
            '>' => output.push_str("%3E"),
            ' ' => output.push_str("%20"),
            _ => output.push(ch),
        }
    }
}
