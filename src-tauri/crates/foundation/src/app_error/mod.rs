use serde::Serialize;

mod code;

pub use code::AppErrorCode;

pub type AppResult<T> = Result<T, AppError>;

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export_to = "core/")]
pub struct AppError {
    pub code: AppErrorCode,
    pub message: String,
}

impl AppError {
    pub fn new(code: AppErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    /// Whether the work can run once the person completes its configuration, rather than having
    /// failed while running.
    pub fn is_not_configured(&self) -> bool {
        self.code == AppErrorCode::NotConfigured
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::InvalidRequest, message)
    }

    pub fn action_input_invalid(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::ActionInputInvalid, message)
    }

    pub fn not_configured(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::NotConfigured, message)
    }

    pub fn unsupported(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::UnsupportedProvider, message)
    }

    pub fn capability_not_supported(provider: &str, capability: &str) -> Self {
        Self::new(
            AppErrorCode::CapabilityNotSupported,
            format!("Provider '{provider}' does not support '{capability}'"),
        )
    }

    pub fn cancelled(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Cancelled, message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(AppErrorCode::Internal, message)
    }
}

impl From<String> for AppError {
    fn from(message: String) -> Self {
        Self::new(AppErrorCode::OperationFailed, message)
    }
}

impl From<&str> for AppError {
    fn from(message: &str) -> Self {
        message.to_owned().into()
    }
}

impl From<AppError> for String {
    fn from(error: AppError) -> Self {
        error.message
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
mod tests;
