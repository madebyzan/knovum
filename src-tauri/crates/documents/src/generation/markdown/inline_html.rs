use super::super::document::Inline;

/// Inline HTML formatting tag recognized during Markdown inline parsing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum InlineMark {
    Underline,
    Highlight(Option<[u8; 3]>),
    Color([u8; 3]),
    Subscript,
    Superscript,
}

impl InlineMark {
    pub(super) const fn tag_name(self) -> &'static str {
        match self {
            Self::Underline => "u",
            Self::Highlight(_) => "mark",
            Self::Color(_) => "span",
            Self::Subscript => "sub",
            Self::Superscript => "sup",
        }
    }

    pub(super) fn wrap(self, content: Vec<Inline>) -> Inline {
        match self {
            Self::Underline => Inline::Underline(content),
            Self::Highlight(color) => Inline::Highlight { color, content },
            Self::Color(rgb) => Inline::Color { rgb, content },
            Self::Subscript => Inline::Subscript(content),
            Self::Superscript => Inline::Superscript(content),
        }
    }
}

/// Parses an opening inline formatting HTML tag (`<u>`, `<sub>`, `<sup>`, `<mark>`, `<span style="color:...">`).
pub(super) fn parse_inline_open_tag(raw: &str) -> Option<InlineMark> {
    let trimmed = raw.trim();
    if !trimmed.starts_with('<') || !trimmed.ends_with('>') {
        return None;
    }
    let inner = trimmed[1..trimmed.len() - 1].trim();
    if inner.starts_with('/') || inner.starts_with('!') || inner.ends_with('/') {
        return None;
    }
    let name = inner
        .split(|c: char| c.is_whitespace() || c == '/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    match name.as_str() {
        "u" => Some(InlineMark::Underline),
        "sub" => Some(InlineMark::Subscript),
        "sup" => Some(InlineMark::Superscript),
        "mark" => {
            let color = extract_attr(inner, "data-color")
                .and_then(|v| parse_css_color(&v))
                .or_else(|| {
                    extract_attr(inner, "style")
                        .and_then(|s| {
                            extract_css_property(&s, "background-color")
                                .or_else(|| extract_css_property(&s, "background"))
                        })
                        .and_then(|v| parse_css_color(&v))
                });
            Some(InlineMark::Highlight(color))
        }
        "span" => {
            let style = extract_attr(inner, "style")?;
            let color_val = extract_css_property(&style, "color")?;
            let rgb = parse_css_color(&color_val)?;
            Some(InlineMark::Color(rgb))
        }
        _ => None,
    }
}

/// Parses a closing inline formatting HTML tag (`</u>`, `</sub>`, `</sup>`, `</mark>`, `</span>`).
pub(super) fn parse_inline_close_tag(raw: &str) -> Option<&'static str> {
    let trimmed = raw.trim();
    if !trimmed.starts_with("</") || !trimmed.ends_with('>') {
        return None;
    }
    let name = trimmed[2..trimmed.len() - 1].trim().to_ascii_lowercase();
    match name.as_str() {
        "u" => Some("u"),
        "mark" => Some("mark"),
        "span" => Some("span"),
        "sub" => Some("sub"),
        "sup" => Some("sup"),
        _ => None,
    }
}

/// Parses hex (`#rgb`, `#rrggbb`), `rgb(...)`, `rgba(...)`, CSS theme variables, and named colors.
pub(super) fn parse_css_color(value: &str) -> Option<[u8; 3]> {
    let value = value.trim();
    if let Some(hex) = value.strip_prefix('#') {
        return parse_hex(hex);
    }
    let lower = value.to_ascii_lowercase();
    if let Some(inner) = lower
        .strip_prefix("rgb(")
        .or_else(|| lower.strip_prefix("rgba("))
        .and_then(|s| s.strip_suffix(')'))
    {
        let mut parts = inner.split(',').map(|p| p.trim());
        let r = parts.next()?.parse::<u8>().ok()?;
        let g = parts.next()?.parse::<u8>().ok()?;
        let b = parts.next()?.parse::<u8>().ok()?;
        return Some([r, g, b]);
    }
    match lower.as_str() {
        "black" => Some([0x11, 0x18, 0x27]),
        "white" => Some([0xFF, 0xFF, 0xFF]),
        "red" => Some([0xDC, 0x26, 0x26]),
        "orange" => Some([0xD9, 0x77, 0x06]),
        "yellow" => Some([0xCA, 0x8A, 0x04]),
        "green" => Some([0x16, 0xA3, 0x4A]),
        "blue" => Some([0x25, 0x63, 0xEB]),
        "purple" => Some([0x7C, 0x3A, 0xED]),
        "pink" => Some([0xDB, 0x27, 0x77]),
        "gray" | "grey" => Some([0x6B, 0x72, 0x80]),
        "var(--color-content-yellow-subtle)" => Some([0xFE, 0xF0, 0x8A]),
        "var(--color-content-green-subtle)" => Some([0xBB, 0xF7, 0xD0]),
        "var(--color-content-blue-subtle)" => Some([0xBF, 0xDB, 0xFE]),
        "var(--color-content-pink-subtle)" => Some([0xFB, 0xCF, 0xE8]),
        "var(--color-content-purple-subtle)" => Some([0xE9, 0xD5, 0xFF]),
        "var(--color-content-red-subtle)" => Some([0xFE, 0xCA, 0xCA]),
        "var(--color-content-gray-subtle)" => Some([0xE5, 0xE7, 0xEB]),
        _ => None,
    }
}

fn parse_hex(hex: &str) -> Option<[u8; 3]> {
    let expanded;
    let hex = if hex.len() == 3 {
        expanded = hex.chars().flat_map(|c| [c, c]).collect::<String>();
        expanded.as_str()
    } else {
        hex
    };
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let number = u32::from_str_radix(hex, 16).ok()?;
    Some([(number >> 16) as u8, (number >> 8) as u8, number as u8])
}

fn extract_attr(tag_inner: &str, name: &str) -> Option<String> {
    let lowered = tag_inner.to_ascii_lowercase();
    let mut from = 0;
    while let Some(found) = lowered[from..].find(name) {
        let at = from + found;
        from = at + name.len();
        let separated = lowered[..at]
            .chars()
            .next_back()
            .is_none_or(char::is_whitespace);
        if separated && lowered[from..].trim_start().starts_with('=') {
            let assignment = tag_inner[from..].trim_start();
            let value = assignment[1..].trim_start();
            let quote = value.chars().next().filter(|c| *c == '"' || *c == '\'');
            let rest = if quote.is_some() { &value[1..] } else { value };
            let end = match quote {
                Some(q) => rest.find(q),
                None => rest.find(char::is_whitespace),
            };
            return Some(rest[..end.unwrap_or(rest.len())].trim().to_owned());
        }
    }
    None
}

fn extract_css_property(style: &str, property: &str) -> Option<String> {
    for decl in style.split(';') {
        let Some((key, val)) = decl.split_once(':') else {
            continue;
        };
        if key.trim().eq_ignore_ascii_case(property) {
            let val = val.trim();
            if !val.is_empty() {
                return Some(val.to_owned());
            }
        }
    }
    None
}
