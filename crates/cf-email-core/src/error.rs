use thiserror::Error;

pub type Result<T> = std::result::Result<T, CoreError>;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("HTTP request failed: {0}")]
    Http(#[from] reqwest::Error),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Cloudflare API error (HTTP {status}): {summary}")]
    CloudflareApi {
        status: u16,
        messages: Vec<String>,
        summary: String,
    },

    #[error("Cloudflare GraphQL error: {summary}")]
    GraphQl {
        messages: Vec<String>,
        summary: String,
    },

    #[error("SMTP error: {0}")]
    Smtp(String),

    #[error("Validation error: {0}")]
    Validation(String),

    #[error("Not configured: {0}")]
    NotConfigured(String),
}

impl CoreError {
    pub fn cloudflare_api(status: u16, messages: Vec<String>) -> Self {
        let summary = if messages.is_empty() {
            format!("unexpected status {status}")
        } else {
            messages.join("; ")
        };

        Self::CloudflareApi {
            status,
            messages,
            summary,
        }
    }

    pub fn graphql(messages: Vec<String>) -> Self {
        let summary = if messages.is_empty() {
            "unknown GraphQL error".to_string()
        } else {
            messages.join("; ")
        };

        Self::GraphQl { messages, summary }
    }
}
