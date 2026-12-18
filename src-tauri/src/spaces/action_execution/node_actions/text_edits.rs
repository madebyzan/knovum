use super::{markdown, validate_text, MAX_CONTENT_UTF16};
use crate::{foundation::app_error::AppError, spaces::actions::catalog::parameters::NodeTextEdit};

pub(super) fn resolve_body(
    current: &str,
    content: Option<&str>,
    edits: Option<&[NodeTextEdit]>,
    markdown_title: Option<&str>,
) -> Result<Option<String>, AppError> {
    if let Some(raw) = content {
        let valid = validate_text("update-node", raw, "content", MAX_CONTENT_UTF16)?;
        let body = match markdown_title {
            Some(title) => markdown::strip_duplicate_heading(valid, title),
            None => valid.to_owned(),
        };
        return Ok(Some(body));
    }
    let Some(edits) = edits else {
        return Ok(None);
    };
    if edits.is_empty() {
        return Err(AppError::invalid("update-node edits must not be empty"));
    }
    let mut text = current.to_owned();
    for (index, edit) in edits.iter().enumerate() {
        if edit.old_text.is_empty() {
            return Err(AppError::invalid(format!(
                "update-node edit #{index} oldText must not be empty"
            )));
        }
        let matches = text.matches(&edit.old_text).count();
        if matches == 0 {
            return Err(AppError::invalid(format!(
                "update-node-edit-not-found: edit #{index} oldText was not found in the current document"
            )));
        }
        if matches > 1 && !edit.replace_all {
            return Err(AppError::invalid(format!(
                "update-node-edit-ambiguous: edit #{index} oldText matched {matches} places; provide more surrounding context or set replaceAll=true"
            )));
        }
        text = if edit.replace_all {
            text.replace(&edit.old_text, &edit.new_text)
        } else {
            text.replacen(&edit.old_text, &edit.new_text, 1)
        };
    }
    let validated = validate_text("update-node", &text, "content", MAX_CONTENT_UTF16)?;
    Ok(Some(validated.to_owned()))
}
