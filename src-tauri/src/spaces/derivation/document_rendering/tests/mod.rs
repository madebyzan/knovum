use super::{action::validate_request, clean_display_title, rendered_file_name};
use crate::spaces::{
    actions::catalog::parameters::{DocumentOutputFormat, RenderDocumentFormat},
    derivation::{
        document_rendering::action::RenderDocumentRequest, input_revision::RevisionBasis,
        source_inputs::SourceInput,
    },
};

fn base_request() -> RenderDocumentRequest {
    RenderDocumentRequest {
        id: "run-1".into(),
        space_id: "space-1".into(),
        output_node_id: "run-1-output".into(),
        inputs: vec![],
        format: RenderDocumentFormat::Pdf,
        title: None,
        markdown: None,
    }
}

#[test]
fn validates_source_and_inline_markdown_exclusivity() {
    assert!(validate_request(&base_request()).is_err());

    let mut inline_missing_title = base_request();
    inline_missing_title.markdown = Some("# Hello\n\nBody".into());
    assert!(validate_request(&inline_missing_title).is_err());

    let mut inline_valid = base_request();
    inline_valid.title = Some("Quarterly Report".into());
    inline_valid.markdown = Some("# Quarterly Report\n\nBody".into());
    assert!(validate_request(&inline_valid).is_ok());

    let source = SourceInput {
        node_id: "node-1".into(),
        role: "primary".into(),
        source_revision: "rev-1".into(),
        revision_basis: RevisionBasis::Knowledge,
    };

    let mut both = inline_valid;
    both.inputs = vec![source.clone()];
    assert!(validate_request(&both).is_err());

    let mut single_source = base_request();
    single_source.inputs = vec![source.clone()];
    assert!(validate_request(&single_source).is_ok());

    let mut multiple_sources = base_request();
    multiple_sources.inputs = vec![source.clone(), source];
    assert!(validate_request(&multiple_sources).is_err());
}

#[test]
fn strips_matching_extension_and_sanitizes_rendered_file_names() {
    assert_eq!(
        clean_display_title("Annual Review.pdf", RenderDocumentFormat::Pdf),
        "Annual Review"
    );
    assert_eq!(
        clean_display_title("Annual Review.PDF", RenderDocumentFormat::Pdf),
        "Annual Review"
    );
    assert_eq!(
        clean_display_title("总结", RenderDocumentFormat::Pdf),
        "总结"
    );
    assert_eq!(
        clean_display_title("总结.PDF", RenderDocumentFormat::Pdf),
        "总结"
    );
    assert_eq!(
        clean_display_title(".pdf", RenderDocumentFormat::Pdf),
        "Document"
    );
    assert_eq!(
        rendered_file_name("Q4: Revenue / Margin?", RenderDocumentFormat::Docx),
        "Q4- Revenue - Margin-.docx"
    );
    assert_eq!(DocumentOutputFormat::Markdown.render_format(), None);
    assert_eq!(
        DocumentOutputFormat::Pptx.render_format(),
        Some(RenderDocumentFormat::Pptx)
    );
    assert_eq!(RenderDocumentFormat::Txt.extension(), "txt");
}
