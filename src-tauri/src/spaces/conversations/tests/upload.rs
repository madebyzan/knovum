use std::path::Path;

use super::{classify, enforce_size, UploadKind};

#[test]
fn upload_validation_returns_explicit_command_codes() {
    assert_eq!(
        classify(Path::new("attachment.exe")).err().unwrap().code,
        crate::foundation::app_error::AppErrorCode::ConversationUploadUnsupported
    );
    assert_eq!(
        enforce_size(UploadKind::Text, 0).err().unwrap().code,
        crate::foundation::app_error::AppErrorCode::ConversationUploadSize
    );
}
