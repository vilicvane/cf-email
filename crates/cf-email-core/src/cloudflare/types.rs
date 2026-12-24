use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct CfEnvelope<T> {
    pub success: bool,

    #[serde(default)]
    pub errors: Vec<CfApiMessage>,

    pub result: Option<T>,

    #[serde(default)]
    pub result_info: Option<CfResultInfo>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct CfApiMessage {
    #[serde(default)]
    pub code: Option<i64>,

    #[serde(default)]
    pub message: String,
}

impl CfApiMessage {
    pub fn format_display(&self) -> String {
        match self.code {
            Some(code) => format!("[{code}] {}", self.message),
            None => self.message.clone(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct CfResultInfo {
    #[serde(default)]
    pub total_pages: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ZoneInfo {
    pub id: String,
    pub name: String,
    pub status: String,
    pub account_id: String,
    pub account_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ZoneRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoutingAddressRule {
    pub id: String,
    pub address: String,
    pub enabled: bool,
    pub destinations: Vec<String>,
    pub action_type: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SendingSubdomain {
    pub tag: String,
    pub name: String,
    pub enabled: bool,
    pub return_path_domain: Option<String>,
    pub dkim_selector: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ZoneEmailOverview {
    pub zone: ZoneInfo,
    pub routing_addresses: Vec<RoutingAddressRule>,
    pub catch_all_enabled: Option<bool>,
    pub sending_subdomains: Vec<SendingSubdomain>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountDiscovery {
    pub account_id: Option<String>,
    pub account_name: Option<String>,
    pub zones: Vec<ZoneEmailOverview>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RoutedEmail {
    pub session_id: Option<String>,
    pub zone_id: String,
    pub zone_name: String,
    pub datetime: String,
    pub message_id: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
    pub subject: Option<String>,
    pub status: Option<String>,
    pub action: Option<String>,
    pub spf: Option<String>,
    pub dkim: Option<String>,
    pub dmarc: Option<String>,
    pub arc: Option<String>,
    pub error_detail: Option<String>,
    pub is_ndr: Option<bool>,
    pub is_spam: Option<bool>,
    pub spam_score: Option<f64>,
    pub spam_threshold: Option<f64>,

    #[serde(default)]
    pub merged_stages: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RoutedEmailsResponse {
    pub emails: Vec<RoutedEmail>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmailAddress {
    pub address: String,

    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

impl EmailAddress {
    pub fn bare(address: impl Into<String>) -> Self {
        Self {
            address: address.into(),
            name: None,
        }
    }

    pub fn named(address: impl Into<String>, name: impl Into<String>) -> Self {
        let name = name.into();
        let trimmed = name.trim();

        Self {
            address: address.into(),
            name: if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            },
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AttachmentDisposition {
    Attachment,
    Inline,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachmentInput {
    pub filename: String,
    pub mime_type: String,
    pub data_base64: String,
    pub disposition: AttachmentDisposition,

    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SendEmailRequest {
    pub account_id: String,
    pub from: EmailAddress,

    #[serde(default)]
    pub to: Vec<EmailAddress>,

    #[serde(default)]
    pub cc: Vec<EmailAddress>,

    #[serde(default)]
    pub bcc: Vec<EmailAddress>,

    #[serde(default)]
    pub reply_to: Option<EmailAddress>,

    pub subject: String,

    #[serde(default)]
    pub text: Option<String>,

    #[serde(default)]
    pub html: Option<String>,

    #[serde(default)]
    pub attachments: Vec<AttachmentInput>,

    #[serde(default)]
    pub in_reply_to: Option<String>,

    #[serde(default)]
    pub references: Vec<String>,

    #[serde(default)]
    pub extra_headers: HashMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SendEmailResult {
    pub message_id: String,

    #[serde(default)]
    pub delivered: Vec<String>,

    #[serde(default)]
    pub queued: Vec<String>,

    #[serde(default)]
    pub permanent_bounces: Vec<String>,

    #[serde(default)]
    pub suppressed_recipients: Vec<String>,
}
