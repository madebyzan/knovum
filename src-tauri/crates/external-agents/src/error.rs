use knovum_foundation_core::app_error::{AppError, AppErrorCode};

pub(super) fn map_acp_error(error: agent_client_protocol::Error) -> AppError {
    use agent_client_protocol::ErrorCode;
    let code = match error.code {
        ErrorCode::InvalidRequest | ErrorCode::InvalidParams => AppErrorCode::InvalidRequest,
        ErrorCode::AuthRequired => AppErrorCode::AuthenticationFailed,
        ErrorCode::RequestCancelled => AppErrorCode::Cancelled,
        ErrorCode::InternalError => AppErrorCode::Internal,
        _ => AppErrorCode::ProviderRequestFailed,
    };
    AppError::new(code, error.to_string())
}
