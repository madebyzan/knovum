use std::path::Path;

use super::super::{
    content,
    contracts::{JsonCanvasDocumentV1, JsonCanvasNodeV1},
    validation,
};
use super::*;
use crate::spaces::knowledge::contracts::RelationKind;

const LOCALES: [LocalePreference; 11] = [
    LocalePreference::English,
    LocalePreference::SimplifiedChinese,
    LocalePreference::TraditionalChinese,
    LocalePreference::Japanese,
    LocalePreference::Korean,
    LocalePreference::French,
    LocalePreference::German,
    LocalePreference::Spanish,
    LocalePreference::BrazilianPortuguese,
    LocalePreference::Italian,
    LocalePreference::Russian,
];

#[test]
fn every_language_bundles_a_valid_sample_whose_files_and_knovum_extensions_are_valid() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    for locale in LOCALES {
        let path = root.join(relative_path(locale).unwrap());
        let raw = std::fs::read_to_string(&path).unwrap();
        let document: JsonCanvasDocumentV1 = serde_json::from_str(&raw).unwrap();
        validation::validate(&document).unwrap();
        let mut object_count = 0;
        let mut markdown_count = 0;
        for node in &document.nodes {
            match node {
                JsonCanvasNodeV1::File(file) => {
                    let asset_path = path.parent().unwrap().join(&file.file);
                    assert!(asset_path.is_file(), "missing asset {:?}", asset_path);
                    if file.file.ends_with(".md") {
                        markdown_count += 1;
                    }
                }
                JsonCanvasNodeV1::Text(_) => {
                    let payload = content::payload(node, "Note", None).unwrap();
                    if payload["kind"] == "object" {
                        object_count += 1;
                    }
                }
                _ => {}
            }
        }
        assert!(object_count >= 4, "sample should showcase knowledge objects");
        assert!(markdown_count >= 1, "sample should include a rich Markdown document");
        for edge in &document.edges {
            if let Some(kind) = edge
                .extensions
                .get("knovum")
                .and_then(|v| v.get("relationKind"))
                .and_then(|v| v.as_str())
            {
                RelationKind::parse(kind).unwrap();
            }
        }
    }
}
