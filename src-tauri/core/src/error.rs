use serde::Serialize;

pub type Result<T> = std::result::Result<T, Error>;

/// Stable identifiers the UI maps to localized messages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorCode {
    Cancelled,
    EmptyResponse,
    InvalidUrl,
    MissingKey,
    MissingModel,
    ModelNotFound,
    RateLimited,
    Rejected,
    ServerError,
    Timeout,
    Unauthorized,
    Unreachable,
}

#[derive(Debug, Clone, Serialize)]
pub struct Error {
    pub code: ErrorCode,
    /// Technical detail, usually the provider's own words. Never contains keys.
    pub detail: String,
}

impl Error {
    pub fn new(code: ErrorCode, detail: impl Into<String>) -> Self {
        Self { code, detail: detail.into() }
    }

    /// Whether the same request may succeed if it is simply sent again.
    pub fn is_transient(&self) -> bool {
        matches!(
            self.code,
            ErrorCode::EmptyResponse
                | ErrorCode::RateLimited
                | ErrorCode::ServerError
                | ErrorCode::Unreachable
        )
    }

    pub(crate) fn from_status(status: u16, body: &str) -> Self {
        let detail = provider_message(body);
        let lower = detail.to_lowercase();
        let code = match status {
            401 | 403 => ErrorCode::Unauthorized,
            404 => ErrorCode::ModelNotFound,
            408 | 504 => ErrorCode::Timeout,
            429 => ErrorCode::RateLimited,
            // Gemini reports a bad key as a plain 400.
            400 if lower.contains("api key") => ErrorCode::Unauthorized,
            400..=499 => ErrorCode::Rejected,
            _ => ErrorCode::ServerError,
        };
        Self::new(code, format!("HTTP {status}: {detail}"))
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}: {}", self.code, self.detail)
    }
}

impl std::error::Error for Error {}

impl From<reqwest::Error> for Error {
    fn from(error: reqwest::Error) -> Self {
        let code = if error.is_timeout() && !error.is_connect() {
            ErrorCode::Timeout
        } else {
            ErrorCode::Unreachable
        };
        Self::new(code, error.without_url().to_string())
    }
}

/// Pull the human-readable message out of the usual JSON error envelopes.
pub(crate) fn provider_message(body: &str) -> String {
    let parsed: Option<serde_json::Value> = serde_json::from_str(body).ok();
    let message = parsed.as_ref().and_then(|value| {
        value
            .pointer("/error/message")
            .or_else(|| value.pointer("/0/error/message"))
            .or_else(|| value.get("error"))
            .or_else(|| value.get("message"))
            .and_then(|m| m.as_str())
    });
    message.unwrap_or(body).trim().chars().take(400).collect()
}
