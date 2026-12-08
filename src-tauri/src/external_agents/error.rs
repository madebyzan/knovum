use crate::foundation::app_error::{AppError, AppErrorCode};

impl From<agent_client_protocol::Error> for AppError {
    fn from(error: agent_client_protocol::Error) -> Self {
        use agent_client_protocol::ErrorCode;
        let code = match error.code {
            ErrorCode::InvalidRequest | ErrorCode::InvalidParams => AppErrorCode::InvalidRequest,
            ErrorCode::AuthRequired => AppErrorCode::AuthenticationFailed,
            ErrorCode::RequestCancelled => AppErrorCode::Cancelled,
            ErrorCode::InternalError => AppErrorCode::Internal,
            _ => AppErrorCode::ProviderRequestFailed,
        };
        Self::new(code, error.to_string())
    }
}
