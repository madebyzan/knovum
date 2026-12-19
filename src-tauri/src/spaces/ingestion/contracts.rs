use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WebpageSectionInput {
    #[serde(default)]
    pub heading: Option<String>,
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum CaptureContent {
    Webpage {
        url: String,
        #[serde(default, rename = "canonicalUrl")]
        canonical_url: Option<String>,
        #[serde(default, rename = "pageTitle")]
        page_title: Option<String>,
        #[serde(default, rename = "siteName")]
        site_name: Option<String>,
        #[serde(default)]
        description: Option<String>,
        #[serde(default, rename = "contentPreview")]
        content_preview: Option<String>,
        #[serde(default)]
        sections: Vec<WebpageSectionInput>,
    },
    Selection {
        text: String,
        #[serde(default, rename = "sourceUrl")]
        source_url: Option<String>,
        #[serde(default, rename = "sourceTitle")]
        source_title: Option<String>,
        #[serde(default)]
        note: Option<String>,
    },
    Note {
        text: String,
        #[serde(default)]
        markdown: bool,
    },
    Code {
        code: String,
        language: String,
        #[serde(default, rename = "fileName")]
        file_name: Option<String>,
    },
    Image {
        #[serde(rename = "imageUrl")]
        image_url: String,
        #[serde(default, rename = "fileName")]
        file_name: Option<String>,
    },
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CaptureRequest {
    /// Target Space ID; defaults to Inbox when omitted.
    #[serde(default)]
    pub space_id: Option<String>,
    /// Optional target Section ID inside the Space (grid-aware placement + auto-fit).
    #[serde(default)]
    pub section_id: Option<String>,
    /// Optional explicit node title override.
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Deduplicate webpages against canonical URLs already present in the target Space.
    #[serde(default = "default_deduplicate")]
    pub deduplicate: bool,
    /// Optional client idempotency key for safe retries.
    #[serde(default)]
    pub idempotency_key: Option<String>,
    pub content: CaptureContent,
}

#[derive(Clone, Debug)]
pub struct BinaryCaptureRequest {
    pub space_id: Option<String>,
    pub section_id: Option<String>,
    pub title: Option<String>,
    pub file_name: Option<String>,
    pub tags: Vec<String>,
    pub idempotency_key: Option<String>,
    pub content_type: String,
}

fn default_deduplicate() -> bool {
    true
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct CaptureOutcome {
    pub node_id: String,
    pub space_id: String,
    pub kind: String,
    pub title: String,
    pub already_exists: bool,
    pub edit_revision: Option<i64>,
    pub knowledge_revision: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct KnowledgeMatchRequest {
    #[serde(default)]
    pub query: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    /// Optional subset of Spaces to match against (intersected with client's authorized Spaces).
    #[serde(default)]
    pub space_ids: Option<Vec<String>>,
    #[serde(default)]
    pub limit: Option<u8>,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct DuplicateNodeMatch {
    pub node_id: String,
    pub space_id: String,
    pub space_title: String,
    pub title: String,
    pub url: String,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct SemanticNodeMatch {
    pub node_id: String,
    pub space_id: String,
    pub space_title: String,
    pub kind: String,
    pub title: String,
    pub excerpt: String,
    pub score: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeObjectMatch {
    pub node_id: String,
    pub space_id: String,
    pub space_title: String,
    pub object_type_id: String,
    pub title: String,
    pub status: Option<String>,
    pub summary: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, JsonSchema, TS)]
#[ts(export_to = "spaces/")]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeMatchResponse {
    pub duplicates: Vec<DuplicateNodeMatch>,
    pub related: Vec<SemanticNodeMatch>,
    pub objects: Vec<KnowledgeObjectMatch>,
}

pub(super) const MAX_CODE_PREVIEW_BYTES: usize = 512 * 1024;

pub(crate) struct AuthorizedSpace {
    pub(crate) id: String,
    pub(crate) title: String,
}

pub(crate) struct PreparedCapture {
    pub(crate) kind: &'static str,
    pub(crate) title: String,
    pub(crate) width: f64,
    pub(crate) height: f64,
    pub(crate) data: Value,
    pub(crate) created_asset_path: Option<String>,
}

pub(crate) fn sanitize_tags(tags: &[String]) -> Result<Vec<String>, String> {
    if tags.len() > 64 {
        return Err("Capture supports at most 64 tags".into());
    }
    let mut cleaned = Vec::new();
    for tag in tags {
        let trimmed = tag.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.encode_utf16().count() > 80 {
            return Err("Tag exceeds maximum length of 80 characters".into());
        }
        if !cleaned.iter().any(|existing: &String| existing == trimmed) {
            cleaned.push(trimmed.to_owned());
        }
    }
    Ok(cleaned)
}
