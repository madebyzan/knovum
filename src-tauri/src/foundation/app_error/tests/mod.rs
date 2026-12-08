use super::{AppError, AppErrorCode};

#[test]
fn codes_are_explicit_and_messages_are_never_parsed() {
    for message in [
        "conversation-upload-size: too large",
        "authorization-grant-expired",
        "failed",
    ] {
        let error = AppError::from(message);
        assert_eq!(error.code, AppErrorCode::OperationFailed);
        assert_eq!(error.message, message);
    }
}

#[test]
fn all_product_failures_use_the_same_wire_contract() {
    for (code, wire) in [
        (AppErrorCode::NotConfigured, "not_configured"),
        (AppErrorCode::AuthenticationFailed, "authentication_failed"),
        (
            AppErrorCode::SpaceEditRevisionConflict,
            "space_edit_revision_conflict",
        ),
        (AppErrorCode::Cancelled, "cancelled"),
    ] {
        let error = AppError::new(code, "Failure detail");
        assert_eq!(code.as_str(), wire);
        assert_eq!(
            serde_json::to_value(error).unwrap(),
            serde_json::json!({"code": wire, "message": "Failure detail"})
        );
    }
}

#[test]
fn all_error_codes_serialize_as_snake_case_matching_as_str() {
    let schema = schemars::schema_for!(AppErrorCode);
    let values = schema.get("enum").unwrap().as_array().unwrap();
    assert!(!values.is_empty());
    for value in values {
        let wire = value.as_str().unwrap();
        assert!(
            wire.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_'),
            "AppErrorCode wire value must be snake_case: {wire}"
        );
        let parsed: AppErrorCode = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(parsed.as_str(), wire);
    }
}

#[test]
fn app_error_converts_into_string() {
    let error = AppError::invalid("invalid payload");
    let message: String = error.into();
    assert_eq!(message, "invalid payload");
}

#[test]
fn missing_configuration_is_told_by_its_code_not_its_message() {
    assert!(AppError::not_configured("No route").is_not_configured());
    assert!(!AppError::from("not_configured: written into a message").is_not_configured());
    assert!(!AppError::new(AppErrorCode::AuthenticationFailed, "Rejected key").is_not_configured());
}
