use chrono::{DateTime, Local};
#[cfg(knovum_supported_desktop)]
use tauri::{AppHandle, Emitter};

#[cfg(knovum_supported_desktop)]
use super::capture::capture_into_space;
use super::contracts::{CaptureContent, CaptureRequest};
#[cfg(knovum_supported_desktop)]
use crate::foundation::tauri_events::SPACES_EXTERNAL_CHANGED;

#[cfg(knovum_supported_desktop)]
const VOICE_INBOX_ACTOR: &str = "voice-to-inbox";
const MAX_VOICE_TITLE_CHARS: usize = 64;

#[cfg(knovum_supported_desktop)]
pub(crate) async fn capture_voice_to_inbox(
    app: AppHandle,
    text: String,
    source_application_name: Option<String>,
    captured_at_ms: u64,
) -> Result<String, String> {
    let request = build_voice_inbox_capture_request(
        &text,
        source_application_name.as_deref(),
        captured_at_ms,
    )?;
    let outcome = capture_into_space(&app, VOICE_INBOX_ACTOR, None, request)
        .await
        .map_err(|error| error.to_string())?;
    let _ = app.emit(SPACES_EXTERNAL_CHANGED, &outcome.space_id);
    Ok(outcome.node_id)
}

pub(crate) fn build_voice_inbox_capture_request(
    raw_text: &str,
    source_application_name: Option<&str>,
    captured_at_ms: u64,
) -> Result<CaptureRequest, String> {
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Err("Dictation transcript is empty".into());
    }
    let title = derive_voice_note_title(trimmed);
    let body = format_voice_note_body(trimmed, source_application_name, captured_at_ms);
    Ok(CaptureRequest {
        space_id: None,
        section_id: None,
        title: Some(title),
        tags: vec!["voice-note".into()],
        deduplicate: false,
        idempotency_key: None,
        content: CaptureContent::Note {
            text: body,
            markdown: true,
        },
    })
}

fn derive_voice_note_title(transcript: &str) -> String {
    let first_line = transcript
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("Voice note");
    let first_sentence = first_line
        .split(['.', '!', '?', '。', '！', '？'])
        .map(str::trim)
        .find(|segment| !segment.is_empty())
        .unwrap_or(first_line);
    let chars: Vec<char> = first_sentence.chars().collect();
    if chars.len() <= MAX_VOICE_TITLE_CHARS {
        return first_sentence.to_owned();
    }
    let truncated: String = chars[..MAX_VOICE_TITLE_CHARS.saturating_sub(1)]
        .iter()
        .collect();
    format!("{}…", truncated.trim_end())
}

fn format_voice_note_body(
    transcript: &str,
    source_application_name: Option<&str>,
    captured_at_ms: u64,
) -> String {
    let timestamp = DateTime::from_timestamp_millis(captured_at_ms as i64).map(|utc| {
        utc.with_timezone(&Local)
            .format("%Y-%m-%d %H:%M")
            .to_string()
    });
    let mut context_parts = Vec::new();
    if let Some(formatted) = timestamp {
        context_parts.push(formatted);
    }
    if let Some(app_name) = source_application_name
        .map(str::trim)
        .filter(|name| !name.is_empty())
    {
        context_parts.push(format!("From {app_name}"));
    }
    if context_parts.is_empty() {
        transcript.to_owned()
    } else {
        format!("{transcript}\n\n_{}_", context_parts.join(" · "))
    }
}
