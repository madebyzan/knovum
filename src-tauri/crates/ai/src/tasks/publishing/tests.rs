use super::input;
use crate::{
    contracts::TaskTargetSelection,
    tasks::text::{
        SocialPostAuthorKind, SocialPostGenerationCommandRequest, SocialPostLength,
        SocialPostSourceCitation, SocialPostSourceFragment, SocialPostTone,
    },
};

fn base_request() -> SocialPostGenerationCommandRequest {
    SocialPostGenerationCommandRequest {
        target: TaskTargetSelection::Model {
            connection_id: "conn-1".into(),
            model_id: "gpt-4o".into(),
            temperature: 0.4,
        },
        platform_id: "wechat_official".into(),
        platform_guide: "Long-form Chinese article with clear sections and digest.".into(),
        tone: SocialPostTone::Insightful,
        length: SocialPostLength::Standard,
        target_language: "zh-CN".into(),
        include_citations: true,
        audience: Some("Product builders".into()),
        custom_instruction: None,
        previous_draft: None,
        visual_asset_path: None,
        sources: vec![
            SocialPostSourceFragment {
                node_id: "node-1".into(),
                title: "Knowledge Synthesis".into(),
                author_kind: SocialPostAuthorKind::UserNote,
                content: "Personal takeaways from reading three papers.".into(),
                citations: vec![],
            },
            SocialPostSourceFragment {
                node_id: "node-2".into(),
                title: "External Report".into(),
                author_kind: SocialPostAuthorKind::QuotedSource,
                content: "Quoted finding: local-first apps preserve user agency.".into(),
                citations: vec![SocialPostSourceCitation {
                    label: "Ink & Switch Essay".into(),
                    url: Some("https://www.inkandswitch.com/local-first/".into()),
                }],
            },
        ],
    }
}

#[test]
fn builds_grounded_prompt_with_authorship_and_citations() {
    let task = input(&base_request()).expect("valid request");
    assert!(task.system_prompt.contains("NEVER invent facts"));
    assert!(task.system_prompt.contains("===TITLE==="));
    assert!(task.instruction.contains("wechat_official"));
    assert!(task.instruction.contains("Product builders"));
    assert!(task.text.contains("[USER_NOTE]"));
    assert!(task.text.contains("[QUOTED_SOURCE]"));
    assert!(task
        .text
        .contains("https://www.inkandswitch.com/local-first/"));
}

#[test]
fn omits_verified_citations_block_when_citations_disabled() {
    let mut request = base_request();
    request.include_citations = false;
    let task = input(&request).expect("valid request");
    assert!(!task.text.contains("Verified Citations:"));
    assert!(task
        .instruction
        .contains("Do not append external link lists"));
}

#[test]
fn rejects_empty_sources() {
    let mut request = base_request();
    request.sources.clear();
    let error = input(&request).expect_err("empty sources should fail");
    assert!(error.message.contains("At least one source node"));
}

#[test]
fn includes_media_only_grounding_rule_in_system_prompt() {
    let task = input(&base_request()).expect("valid request");
    assert!(task.system_prompt.contains("MEDIA-ONLY SOURCES"));
    assert!(task.system_prompt.contains("[MEDIA_METADATA_ONLY]"));
}
