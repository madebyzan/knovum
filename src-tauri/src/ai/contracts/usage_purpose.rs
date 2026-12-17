use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ts_rs::TS, schemars::JsonSchema)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum UsagePurpose {
    BuiltinAgent,
    Editor,
    Knowledge,
    KnowledgeIndexing,
    Translation,
    VisualAnalysis,
}

impl UsagePurpose {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::BuiltinAgent => "builtin_agent",
            Self::Editor => "editor",
            Self::Knowledge => "knowledge",
            Self::KnowledgeIndexing => "knowledge_indexing",
            Self::Translation => "translation",
            Self::VisualAnalysis => "visual_analysis",
        }
    }
}
