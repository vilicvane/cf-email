pub mod routing;
pub mod sending;
pub mod types;
pub mod zones;

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};
use serde::de::DeserializeOwned;

use crate::cloudflare::types::CfEnvelope;
use crate::error::{CoreError, Result};

pub const DEFAULT_API_BASE_URL: &str = "https://api.cloudflare.com/client/v4";

#[derive(Debug, Clone)]
pub struct CloudflareClient {
    http: reqwest::Client,
    api_base_url: String,
}

impl CloudflareClient {
    pub fn new(api_token: &str) -> Result<Self> {
        Self::with_base_url(api_token, DEFAULT_API_BASE_URL)
    }

    pub fn with_base_url(api_token: &str, api_base_url: impl Into<String>) -> Result<Self> {
        let token = api_token.trim();

        if token.is_empty() {
            return Err(CoreError::NotConfigured(
                "Cloudflare API token is empty".to_string(),
            ));
        }

        let auth_value = HeaderValue::from_str(&format!("Bearer {token}")).map_err(|_| {
            CoreError::Validation("API token contains invalid header characters".to_string())
        })?;

        let mut default_headers = HeaderMap::new();
        default_headers.insert(AUTHORIZATION, auth_value);
        default_headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

        let http = reqwest::Client::builder()
            .default_headers(default_headers)
            .user_agent("cf-email/0.1.0")
            .build()?;

        let base = api_base_url.into().trim_end_matches('/').to_string();

        Ok(Self {
            http,
            api_base_url: base,
        })
    }

    pub(crate) fn http(&self) -> &reqwest::Client {
        &self.http
    }

    pub(crate) fn url(&self, path: &str) -> String {
        format!("{}{}", self.api_base_url, path)
    }

    pub(crate) async fn parse_envelope<T: DeserializeOwned>(
        response: reqwest::Response,
    ) -> Result<(T, Option<types::CfResultInfo>)> {
        let status = response.status().as_u16();
        let body = response.text().await?;

        let envelope: CfEnvelope<T> = serde_json::from_str(&body).map_err(|err| {
            if !(200..300).contains(&status) {
                CoreError::cloudflare_api(status, vec![body.clone()])
            } else {
                CoreError::Json(err)
            }
        })?;

        if !envelope.success || !(200..300).contains(&status) {
            let messages = envelope
                .errors
                .iter()
                .map(types::CfApiMessage::format_display)
                .collect();

            return Err(CoreError::cloudflare_api(status, messages));
        }

        let result = envelope.result.ok_or_else(|| {
            CoreError::cloudflare_api(
                status,
                vec!["Cloudflare API returned success without a result payload".to_string()],
            )
        })?;

        Ok((result, envelope.result_info))
    }
}
