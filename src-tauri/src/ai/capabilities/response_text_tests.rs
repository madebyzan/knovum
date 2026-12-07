use serde::Deserialize;

use super::*;

#[derive(Debug, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Sample {
    value: String,
}

#[test]
fn parses_fenced_reasoning_and_commentary_wrapped_objects() {
    for raw in [
        r#"{"value":"direct"}"#,
        "```json\n{\"value\":\"fenced\"}\n```",
        "```JSON\n{\"value\":\"upper\"}\n```",
        "<think>reasoning</think>\n{\"value\":\"thought\"}",
        "Note {placeholder} before:\n```json\n{\"value\":\"after-braces\"}\n```\nDone.",
    ] {
        let parsed: Sample = parse_json_object(raw).expect("valid wrapped object should parse");
        assert!(!parsed.value.is_empty());
    }
}

#[test]
fn rejects_invalid_or_unknown_field_payloads() {
    for raw in [
        "plain text without json",
        "```json\n{}\n```",
        r#"{"value":"ok","extra":1}"#,
        r#"{"value":"unterminated""#,
    ] {
        assert!(parse_json_object::<Sample>(raw).is_err());
    }
}
