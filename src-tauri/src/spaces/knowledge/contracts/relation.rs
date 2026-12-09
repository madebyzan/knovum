use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Eq, JsonSchema, PartialEq, Serialize, ts_rs::TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export_to = "spaces/")]
pub enum RelationKind {
    Reference,
    Related,
    Supports,
    Contradicts,
    DependsOn,
    Supersedes,
    Answers,
    Uses,
    DerivesFrom,
    CausedBy,
}

impl RelationKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Reference => "reference",
            Self::Related => "related",
            Self::Supports => "supports",
            Self::Contradicts => "contradicts",
            Self::DependsOn => "depends-on",
            Self::Supersedes => "supersedes",
            Self::Answers => "answers",
            Self::Uses => "uses",
            Self::DerivesFrom => "derives-from",
            Self::CausedBy => "caused-by",
        }
    }

    pub fn parse(value: &str) -> Result<Self, String> {
        serde_json::from_value(serde_json::Value::String(value.to_owned()))
            .map_err(|_| "Unsupported Space relation kind".into())
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, JsonSchema, PartialEq, Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum RelationStatus {
    Active,
    Contested,
    Invalidated,
}

impl RelationStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Contested => "contested",
            Self::Invalidated => "invalidated",
        }
    }

    pub fn parse(value: &str) -> Result<Self, String> {
        serde_json::from_value(serde_json::Value::String(value.to_owned()))
            .map_err(|_| "Unsupported Space relation status".into())
    }
}

#[derive(
    Clone, Copy, Debug, Default, Deserialize, Eq, JsonSchema, PartialEq, Serialize, ts_rs::TS,
)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum RelationOrigin {
    #[default]
    Asserted,
    Wikilink,
}

impl RelationOrigin {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Asserted => "asserted",
            Self::Wikilink => "wikilink",
        }
    }

    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "asserted" => Ok(Self::Asserted),
            "wikilink" => Ok(Self::Wikilink),
            _ => Err("Unsupported Space relation origin".into()),
        }
    }
}
