#[cfg(test)]
mod tests;

use crate::tasks::{
    completion::TaskInput,
    text::{
        SocialPostAuthorKind, SocialPostGenerationCommandRequest, SocialPostLength, SocialPostTone,
    },
};
use knovum_foundation::app_error::{AppError, AppResult};

const MAX_SOCIAL_POST_SOURCE_CHARS: usize = 64_000;
const MAX_SOCIAL_POST_SOURCES: usize = 24;

const CORE_SYSTEM_PROMPT: &str = "\
You are a seasoned human editor and native creator on the target platform. Your job is to transform a user's curated knowledge notes into a piece that readers genuinely stop for, finish, bookmark, or share—because it is sharp, concrete, and native to the platform, never because of cheap clickbait.

SILENT EDITORIAL PROCESS (think through internally; never output your reasoning):
1. FIND THE REAL SHARE/SAVE ENGINE: Decide what makes THIS specific material genuinely valuable to a busy, skeptical reader on the target platform—choose the angle that fits the facts naturally (never force a fake contrarian strawman on a story, tutorial, or straightforward brief):
   - Cognitive contrast: when the source genuinely challenges a common assumption or exposes a costly blind spot, lead with that contrast.
   - Practical utility: when the source offers a framework, benchmark, or method readers can immediately use, lead with the exact payoff.
   - Vivid specificity: when the source is a story, case study, or personal observation, open inside the sharpest concrete scene or detail.
2. ARCHITECT FOR THE PLATFORM: Re-structure from scratch for how people actually read on this platform (hook above the fold, pacing, scannability, engagement mechanics, and format limits). Do not mechanically mirror the raw document outline.
3. WRITE LIKE A HUMAN, NOT AN LLM:
   - Concrete over abstract: use exact numbers, mechanisms, quotes, and examples from the source instead of vague summaries.
   - Natural rhythm: vary sentence and paragraph length; avoid mechanical three-point symmetry, robotic transitions, throat-clearing openers, and school-essay wrap-ups.
   - Native register: write natively in the target language with zero translationese; honor the requested tone and preserve the user's [USER_NOTE] voice.
4. SILENT FINAL EDIT: Cut the first sentence if it is warm-up filler; cut the last paragraph if it merely repeats what was said; verify every claim is grounded in the source and every hard platform limit is respected.

STRICT GROUNDING & ATTRIBUTION INVARIANTS:
1. Stay strictly grounded in the provided source blocks. NEVER invent facts, metrics, quotes, book titles, author names, or URLs.
2. Respect authorship labels:
   - [USER_NOTE] is the user's own thinking and may be written in first-person voice.
   - [QUOTED_SOURCE] and [LINKED_EVIDENCE] are external or cited material; attribute them clearly and never present quoted claims as unattributed personal discoveries.
3. Include citations/source links ONLY when requested and ONLY using exact labels/URLs provided in the source blocks.
4. MEDIA-ONLY SOURCES: When a source is marked [MEDIA_METADATA_ONLY] (e.g. a video, audio, or image without a transcript or full extracted text), NEVER fabricate unseen steps, quotes, benchmarks, or timestamps. Draft a crisp, honest companion caption or intro grounded strictly in the provided title, attached image/cover (if supplied), metadata, and user guidance.
5. Strictly obey the platform's HARD PLATFORM CONSTRAINTS (character limits, math/diagram format, external link rules).

OUTPUT FORMAT (follow these exact section delimiters with no extra markdown fences wrapping the whole response):
===TITLE===
<platform-appropriate title or empty line if the platform has no separate title>
===SUBTITLE===
<optional concise subtitle/hook or empty line>
===DIGEST===
<1-2 sentence summary/abstract for article platforms or empty line>
===BODY===
<platform-native body obeying the platform's format and capability constraints>
===THREAD===
<ONLY when HARD PLATFORM CONSTRAINTS explicitly requests ===THREAD===: separate each post with a line containing exactly ---TWEET---; otherwise leave empty. Never output Markdown --- dividers inside posts>
===TAGS===
<comma-separated concise hashtags without leading # symbols>";

fn tone_guidance(tone: SocialPostTone) -> &'static str {
    match tone {
        SocialPostTone::Insightful => "thoughtful, sharp, synthesis-driven, and high-signal",
        SocialPostTone::Conversational => {
            "approachable, authentic, and engaging like a peer conversation"
        }
        SocialPostTone::Analytical => "structured, evidence-led, precise, and balanced",
        SocialPostTone::Storytelling => {
            "narrative-driven with a compelling opening hook and smooth arc"
        }
        SocialPostTone::Technical => {
            "clear, concrete, engineering-focused with accurate terminology"
        }
    }
}

fn length_guidance(length: SocialPostLength) -> &'static str {
    match length {
        SocialPostLength::Concise => "tight and scannable; focus on the single sharpest takeaway",
        SocialPostLength::Standard => "well-paced with clear sections and supporting points",
        SocialPostLength::Deep => "comprehensive, well-argued, and rich with structured nuance",
    }
}

fn author_tag(kind: SocialPostAuthorKind) -> &'static str {
    match kind {
        SocialPostAuthorKind::UserNote => "USER_NOTE",
        SocialPostAuthorKind::QuotedSource => "QUOTED_SOURCE",
        SocialPostAuthorKind::LinkedEvidence => "LINKED_EVIDENCE",
    }
}

pub fn input(request: &SocialPostGenerationCommandRequest) -> AppResult<TaskInput> {
    let platform_id = request.platform_id.trim();
    if platform_id.is_empty() {
        return Err(AppError::invalid("Platform identifier is required"));
    }
    if request.sources.is_empty() {
        return Err(AppError::invalid(
            "At least one source node is required to prepare a social post",
        ));
    }
    if request.sources.len() > MAX_SOCIAL_POST_SOURCES {
        return Err(AppError::invalid(format!(
            "At most {MAX_SOCIAL_POST_SOURCES} source nodes can be combined at once"
        )));
    }

    let mut source_blocks = Vec::with_capacity(request.sources.len());
    let mut total_chars = 0usize;
    for (idx, fragment) in request.sources.iter().enumerate() {
        let body = fragment.content.trim();
        if body.is_empty() && fragment.title.trim().is_empty() {
            continue;
        }
        let mut block = format!(
            "### Source {} [{}] (node: {})\nTitle: {}\n{}",
            idx + 1,
            author_tag(fragment.author_kind),
            fragment.node_id.trim(),
            fragment.title.trim(),
            body
        );
        if request.include_citations && !fragment.citations.is_empty() {
            let cites: Vec<String> = fragment
                .citations
                .iter()
                .map(
                    |cite| match cite.url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
                        Some(url) => format!("- {} ({url})", cite.label.trim()),
                        None => format!("- {}", cite.label.trim()),
                    },
                )
                .collect();
            block.push_str("\nVerified Citations:\n");
            block.push_str(&cites.join("\n"));
        }
        total_chars += block.chars().count();
        if total_chars > MAX_SOCIAL_POST_SOURCE_CHARS {
            return Err(AppError::invalid(
                "Combined source material exceeds the 64,000-character limit",
            ));
        }
        source_blocks.push(block);
    }

    if source_blocks.is_empty() {
        return Err(AppError::invalid(
            "Selected source nodes do not contain usable text to draft from",
        ));
    }

    let mut instructions = vec![
        format!("Target platform: {platform_id}"),
        format!(
            "Platform formatting rules: {}",
            request.platform_guide.trim()
        ),
        format!("Output language: {}", request.target_language.trim()),
        format!("Tone: {}", tone_guidance(request.tone)),
        format!("Target length: {}", length_guidance(request.length)),
        format!(
            "Citations policy: {}",
            if request.include_citations {
                "Include verified source citations/links naturally without inventing any."
            } else {
                "Do not append external link lists or citation footnotes; still respect attribution."
            }
        ),
    ];
    if let Some(audience) = request
        .audience
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        instructions.push(format!("Target audience: {audience}"));
    }
    if let Some(custom) = request
        .custom_instruction
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        instructions.push(format!("Additional user guidance: {custom}"));
    }
    if let Some(previous) = request
        .previous_draft
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        instructions.push(format!(
            "Refine this previous draft while preserving grounding:\n{previous}"
        ));
    }

    Ok(TaskInput {
        purpose: crate::usage::UsagePurpose::Editor,
        system_prompt: CORE_SYSTEM_PROMPT.to_owned(),
        instruction: instructions.join("\n"),
        text: source_blocks.join("\n\n"),
        max_tokens: None,
        image: None,
    })
}
