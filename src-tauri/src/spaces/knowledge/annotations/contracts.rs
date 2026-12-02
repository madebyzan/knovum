use schemars::JsonSchema;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub enum AnnotationKind {
    Highlight,
    Comment,
    Area,
    Ink,
}

impl AnnotationKind {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Highlight => "highlight",
            Self::Comment => "comment",
            Self::Area => "area",
            Self::Ink => "ink",
        }
    }

    pub(crate) fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "highlight" => Ok(Self::Highlight),
            "comment" => Ok(Self::Comment),
            "area" => Ok(Self::Area),
            "ink" => Ok(Self::Ink),
            _ => Err(format!("Unsupported annotation kind '{raw}'")),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct InkPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct InkStroke {
    pub points: Vec<InkPoint>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, JsonSchema, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct AnnotationStyle {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stroke_width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ink_strokes: Option<Vec<InkStroke>>,
}

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct NodeAnnotation {
    pub id: String,
    pub space_id: String,
    pub node_id: String,
    pub source_revision: String,
    pub kind: AnnotationKind,
    #[ts(type = "Record<string, unknown>")]
    pub locator: Value,
    pub quote: String,
    pub body: String,
    pub style: AnnotationStyle,
    pub promoted_node_id: Option<String>,
    pub actor_kind: String,
    pub actor_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct CreateNodeAnnotationRequest {
    pub id: String,
    pub space_id: String,
    pub node_id: String,
    pub source_revision: String,
    pub kind: AnnotationKind,
    #[ts(type = "Record<string, unknown>")]
    pub locator: Value,
    #[serde(default)]
    pub quote: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub style: AnnotationStyle,
}

#[derive(Clone, Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct UpdateNodeAnnotationRequest {
    pub space_id: String,
    pub annotation_id: String,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub style: Option<AnnotationStyle>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub promoted_node_id: Option<Option<String>>,
}

#[derive(Clone, Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct DeleteNodeAnnotationRequest {
    pub space_id: String,
    pub annotation_id: String,
}

#[derive(Clone, Debug, Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[ts(export_to = "../../../features/spaces/contracts/generated/")]
pub struct ListNodeAnnotationsRequest {
    pub space_id: String,
    pub node_id: String,
}
