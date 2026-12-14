mod protocol;
pub(crate) mod speech_rate;
#[cfg(test)]
mod tests;

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::ai::tasks::completion::TaskInput;
use crate::foundation::app_error::AppResult;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BatchLineInput {
    pub id: usize,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<u64>,
}

pub(crate) fn input(text: String, target_language: String) -> AppResult<TaskInput> {
    dubbing_input(text, target_language, None, &[])
}

pub(crate) fn dubbing_input(
    text: String,
    target_language: String,
    duration_ms: Option<u64>,
    terms: &[String],
) -> AppResult<TaskInput> {
    let language = protocol::language_name(&target_language)?;
    let term_clause = term_preservation_clause(terms);
    let prompt = match duration_ms {
        Some(ms) if ms > 0 => {
            let seconds = (ms as f64) / 1000.0;
            format!(
                "You are an expert dubbing localization adapter. Translate the dialogue into natural spoken {language}.{term_clause} \
                 This line must fit a physical speech duration window of {seconds:.2}s ({ms}ms). \
                 Adapt phrasing and syllable density according to natural spoken rhythm so that the target dialogue \
                 can be comfortably spoken at an authentic conversational cadence within this exact time window. \
                 Preserve character intent, emotional weight, proper nouns, and subtext. Return only the translated dialogue."
            )
        }
        _ => format!(
            "Translate the user text into {language}.{term_clause} Preserve meaning, structure, formatting, and proper nouns. Return only the translation."
        ),
    };
    Ok(TaskInput {
        purpose: crate::ai::usage::UsagePurpose::Translation,
        system_prompt: prompt,
        instruction: String::new(),
        text,
        max_tokens: None,
        image: None,
    })
}

pub(crate) fn dubbing_batch_input(
    lines: &[BatchLineInput],
    target_language: String,
    terms: &[String],
) -> AppResult<TaskInput> {
    let language = protocol::language_name(&target_language)?;
    let term_clause = term_preservation_clause(terms);
    let system_prompt = format!(
        "You are an expert dubbing localization adapter. Translate the dialogue lines into natural spoken {language}. \
         Maintain natural conversational flow, authentic rhythm, character intent, and emotional weight across the entire dialogue.{term_clause} \
         For lines specifying a physical duration limit (duration_ms), adapt the phrasing and syllable density so the line can be comfortably delivered within that window. \
         Format your response strictly as a JSON array of objects with the structure: [{{\"id\": <number>, \"translation\": \"<translated text>\"}}]. \
         Do NOT include markdown code fences, preambles, or commentary. Return only the JSON array."
    );
    let text = serde_json::to_string(lines).map_err(|error| {
        crate::foundation::app_error::AppError::new(
            crate::foundation::app_error::AppErrorCode::JsonError,
            error.to_string(),
        )
    })?;
    Ok(TaskInput {
        purpose: crate::ai::usage::UsagePurpose::Translation,
        system_prompt,
        instruction: String::new(),
        text,
        max_tokens: None,
        image: None,
    })
}

pub(crate) fn parse_batch_output(raw_output: &str) -> Result<HashMap<usize, String>, String> {
    let text = raw_output.trim();
    let text = text
        .strip_prefix("```json")
        .or_else(|| text.strip_prefix("```"))
        .unwrap_or(text);
    let text = text.strip_suffix("```").unwrap_or(text).trim();

    let start = text
        .find('[')
        .ok_or("No JSON array start found in batch translation output")?;
    let end = text
        .rfind(']')
        .ok_or("No JSON array end found in batch translation output")?;
    let slice = &text[start..=end];

    #[derive(Deserialize)]
    struct BatchLineOutput {
        id: usize,
        translation: String,
    }

    let parsed: Vec<BatchLineOutput> = serde_json::from_str(slice)
        .map_err(|error| format!("Failed to parse batch translation JSON: {error}"))?;

    let mut map = HashMap::with_capacity(parsed.len());
    for item in parsed {
        let clean = item.translation.trim().to_owned();
        if !clean.is_empty() {
            map.insert(item.id, clean);
        }
    }
    Ok(map)
}

pub(crate) fn validate_language(language_code: &str) -> AppResult<()> {
    protocol::language_name(language_code).map(|_| ())
}

pub(crate) fn validate_target(target_language: &str) -> AppResult<()> {
    validate_language(target_language)
}

/// Builds a faithful, structure-preserving translation prompt for a Markdown document segment.
/// Opaque protection tokens (`⟪KNT_0⟫`, ...) carry verbatim code blocks, inline code, LaTeX math,
/// URLs, image paths, wikilink targets, and grounded citation markers so the model cannot alter them.
pub(crate) fn document_segment_input(
    segment: String,
    target_language: &str,
    source_language: Option<&str>,
) -> AppResult<TaskInput> {
    let target_name = protocol::language_name(target_language)?;
    let source_clause = match source_language
        .map(str::trim)
        .filter(|value| !value.is_empty() && !value.eq_ignore_ascii_case("auto"))
    {
        Some(source) => format!(
            " The source language is {}.",
            protocol::language_name(source)?
        ),
        None => " Detect the source language automatically at block and span level.".to_owned(),
    };
    let system_prompt = format!(
        "You are a faithful technical and editorial document translator. Translate the Markdown document segment into {target_name}.{source_clause} \
         If a paragraph, heading, or span is already written in {target_name}, keep it unchanged. \
         Rules:\n\
         1. Translate faithfully and completely. Do NOT summarize, omit, add commentary, or rewrite tone.\n\
         2. Preserve exact Markdown structure: heading levels, lists, task lists, blockquotes, inline backticks, emphasis, footnotes, page boundary comments, and Markdown table columns/pipes/alignment rows.\n\
         3. Inside `mermaid` fenced blocks, keep Mermaid directives, syntax, node IDs, and arrows intact while translating human-readable node, subgraph, and edge labels. Inside `markdown` or `text` fenced blocks, translate human-readable prose and templates while keeping the fence and formatting intact.\n\
         4. Preserve every placeholder token matching `⟪KNT_<digits>⟫` verbatim in its exact syntactic position (never translate, rename, duplicate, or drop a token).\n\
         5. Never mutate numeric values, units, chart/table data values, formulas, file paths, identifiers, or literal constants. Translate only human-readable prose, headings, captions, alt text, and labels.\n\
         6. Return ONLY the translated Markdown segment with no wrapping code fences or preamble."
    );
    Ok(TaskInput {
        purpose: crate::ai::usage::UsagePurpose::Translation,
        system_prompt,
        instruction: String::new(),
        text: segment,
        max_tokens: None,
        image: None,
    })
}

pub(crate) fn document_title_input(
    title: String,
    target_language: &str,
    source_language: Option<&str>,
) -> AppResult<TaskInput> {
    let target_name = protocol::language_name(target_language)?;
    let source_clause = match source_language
        .map(str::trim)
        .filter(|value| !value.is_empty() && !value.eq_ignore_ascii_case("auto"))
    {
        Some(source) => format!(" from {}", protocol::language_name(source)?),
        None => String::new(),
    };
    Ok(TaskInput {
        purpose: crate::ai::usage::UsagePurpose::Translation,
        system_prompt: format!(
            "Translate the document title{source_clause} into {target_name}. Preserve proper nouns, version numbers, and identifiers. Return only the single-line translated title without quotes."
        ),
        instruction: String::new(),
        text: title,
        max_tokens: Some(128),
        image: None,
    })
}

/// Builds the shortening round for an adaptation whose estimated spoken duration clearly exceeds
/// its physical window. `previous_duration_ms` must exceed `duration_ms`; callers gate on
/// [`speech_rate::requires_reduction`].
pub(crate) fn dubbing_reduction_input(
    text: String,
    target_language: String,
    duration_ms: u64,
    previous_translation: &str,
    previous_duration_ms: u64,
    terms: &[String],
) -> AppResult<TaskInput> {
    let language = protocol::language_name(&target_language)?;
    let window_seconds = duration_ms as f64 / 1000.0;
    let spoken_seconds = previous_duration_ms as f64 / 1000.0;
    let reduction_percent = ((spoken_seconds - window_seconds) / spoken_seconds * 100.0).round();
    let term_clause = term_preservation_clause(terms);
    Ok(TaskInput {
        purpose: crate::ai::usage::UsagePurpose::Translation,
        system_prompt: format!(
            "You are an expert dubbing localization adapter. Your previous {language} adaptation is estimated to be spoken in {spoken_seconds:.2}s, \
             but its physical speech duration window is only {window_seconds:.2}s.{term_clause} \
             Rewrite the adaptation roughly {reduction_percent:.0}% shorter in spoken duration so it can be delivered at a natural conversational \
             cadence within the window. Keep character intent, emotional weight, proper nouns, and subtext as far as the shorter form allows. \
             Return only the shortened adaptation."
        ),
        instruction: format!("Previous adaptation:\n{previous_translation}"),
        text,
        max_tokens: None,
        image: None,
    })
}

fn term_preservation_clause(terms: &[String]) -> String {
    let filtered: Vec<&str> = terms
        .iter()
        .map(|term| term.trim())
        .filter(|term| !term.is_empty())
        .collect();
    if filtered.is_empty() {
        String::new()
    } else {
        format!(
            " Do NOT translate, transliterate, or alter the following proper nouns and terms; preserve them exactly as written: [{}].",
            filtered.join(", ")
        )
    }
}
