use serde::de::DeserializeOwned;

pub(crate) fn strip_markdown_fences(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        let after_header = rest
            .find('\n')
            .map(|newline| &rest[newline + 1..])
            .unwrap_or(rest);
        let body = after_header
            .trim_end()
            .strip_suffix("```")
            .unwrap_or(after_header);
        return body.trim();
    }
    trimmed
}

/// Parses a structured JSON object returned by a model or Desktop Agent completion.
///
/// Unwraps inline reasoning tags (`<think>`, `<reasoning>`), Markdown code fences, and
/// surrounding commentary while keeping target schema deserialization strictly validated.
pub(crate) fn parse_json_object<T: DeserializeOwned>(raw: &str) -> Result<T, serde_json::Error> {
    let cleaned = strip_leading_reasoning(raw.trim());
    let unfenced = strip_markdown_fences(cleaned);
    let first_error = match serde_json::from_str::<T>(unfenced) {
        Ok(parsed) => return Ok(parsed),
        Err(error) => error,
    };

    let mut last_candidate_error = None;
    let mut cursor = 0;
    while cursor < unfenced.len() {
        let Some((start, end)) = next_json_object_span(&unfenced[cursor..]) else {
            break;
        };
        let abs_start = cursor + start;
        let abs_end = cursor + end;
        let candidate = &unfenced[abs_start..=abs_end];
        if candidate != unfenced {
            match serde_json::from_str::<T>(candidate) {
                Ok(parsed) => return Ok(parsed),
                Err(error) => last_candidate_error = Some(error),
            }
        }
        cursor = abs_end + 1;
    }

    Err(last_candidate_error.unwrap_or(first_error))
}

fn strip_leading_reasoning(mut text: &str) -> &str {
    loop {
        let trimmed = text.trim_start();
        let lower = trimmed.to_ascii_lowercase();
        let closing = if lower.starts_with("<think>") {
            "</think>"
        } else if lower.starts_with("<reasoning>") {
            "</reasoning>"
        } else {
            return trimmed;
        };
        let Some(end) = lower.find(closing) else {
            return trimmed;
        };
        text = &trimmed[end + closing.len()..];
    }
}

fn next_json_object_span(text: &str) -> Option<(usize, usize)> {
    let mut start = None;
    let mut depth = 0usize;
    let mut in_string = false;
    let mut escaped = false;
    for (idx, ch) in text.char_indices() {
        if in_string {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }
        match ch {
            '"' if start.is_some() => in_string = true,
            '{' => {
                if start.is_none() {
                    start = Some(idx);
                }
                depth += 1;
            }
            '}' if depth > 0 => {
                depth -= 1;
                if depth == 0 {
                    return Some((start?, idx));
                }
            }
            _ => {}
        }
    }
    None
}

#[cfg(test)]
#[path = "response_text_tests.rs"]
mod tests;
