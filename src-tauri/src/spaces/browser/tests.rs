use super::contracts::{SpaceBrowserAction, SpaceBrowserUserAgent};

#[test]
fn space_browser_action_and_user_agent_deserialize_snake_case() {
    assert_eq!(
        serde_json::from_str::<SpaceBrowserAction>("\"back\"").unwrap(),
        SpaceBrowserAction::Back
    );
    assert_eq!(
        serde_json::from_str::<SpaceBrowserAction>("\"forward\"").unwrap(),
        SpaceBrowserAction::Forward
    );
    assert_eq!(
        serde_json::from_str::<SpaceBrowserAction>("\"reload\"").unwrap(),
        SpaceBrowserAction::Reload
    );
    assert_eq!(
        serde_json::from_str::<SpaceBrowserAction>("\"stop\"").unwrap(),
        SpaceBrowserAction::Stop
    );
    assert_eq!(
        serde_json::from_str::<SpaceBrowserUserAgent>("\"desktop\"").unwrap(),
        SpaceBrowserUserAgent::Desktop
    );
    assert_eq!(
        serde_json::from_str::<SpaceBrowserUserAgent>("\"mobile\"").unwrap(),
        SpaceBrowserUserAgent::Mobile
    );
}
