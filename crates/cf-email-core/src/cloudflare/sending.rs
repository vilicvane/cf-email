use std::collections::{HashMap, HashSet};

use serde::Serialize;

use crate::cloudflare::CloudflareClient;
use crate::cloudflare::types::{
    AttachmentDisposition, AttachmentInput, EmailAddress, SendEmailRequest, SendEmailResult,
};
use crate::error::{CoreError, Result};
use crate::reply::build_reply_headers;

pub const MAX_MESSAGE_BYTES: usize = 25 * 1024 * 1024;
pub const MAX_RECIPIENTS: usize = 50;

#[derive(Debug, Serialize)]
#[serde(untagged)]
enum WireAddress {
    Plain(String),
    Named { address: String, name: String },
}

impl From<&EmailAddress> for WireAddress {
    fn from(value: &EmailAddress) -> Self {
        let address = value.address.trim().to_string();

        match value.name.as_deref().map(str::trim) {
            Some(name) if !name.is_empty() => Self::Named {
                address,
                name: name.to_string(),
            },
            _ => Self::Plain(address),
        }
    }
}

#[derive(Debug, Serialize)]
struct WireAttachment {
    content: String,
    disposition: AttachmentDisposition,
    filename: String,

    #[serde(rename = "type")]
    mime_type: String,

    #[serde(skip_serializing_if = "Option::is_none")]
    content_id: Option<String>,
}

#[derive(Debug, Serialize)]
struct WireSendPayload {
    from: WireAddress,

    #[serde(skip_serializing_if = "Vec::is_empty")]
    to: Vec<WireAddress>,

    #[serde(skip_serializing_if = "Vec::is_empty")]
    cc: Vec<WireAddress>,

    #[serde(skip_serializing_if = "Vec::is_empty")]
    bcc: Vec<WireAddress>,

    #[serde(skip_serializing_if = "Option::is_none")]
    reply_to: Option<WireAddress>,

    subject: String,

    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,

    #[serde(skip_serializing_if = "Option::is_none")]
    html: Option<String>,

    #[serde(skip_serializing_if = "Vec::is_empty")]
    attachments: Vec<WireAttachment>,

    #[serde(skip_serializing_if = "HashMap::is_empty")]
    headers: HashMap<String, String>,
}

fn validate_email_address(label: &str, addr: &EmailAddress) -> Result<()> {
    let trimmed = addr.address.trim();

    if trimmed.is_empty() {
        return Err(CoreError::Validation(format!("{label} address is required")));
    }

    if trimmed.chars().any(char::is_whitespace) {
        return Err(CoreError::Validation(format!(
            "{label} address '{trimmed}' contains whitespace"
        )));
    }

    let Some((local, domain)) = trimmed.split_once('@') else {
        return Err(CoreError::Validation(format!(
            "{label} address '{trimmed}' must contain '@'"
        )));
    };

    if local.is_empty() || domain.is_empty() || !domain.contains('.') || domain.contains('@') {
        return Err(CoreError::Validation(format!(
            "{label} address '{trimmed}' is not a valid email address"
        )));
    }

    Ok(())
}

pub fn estimate_payload_size(req: &SendEmailRequest) -> usize {
    let body_bytes = req.subject.len()
        + req.text.as_deref().map(str::len).unwrap_or(0)
        + req.html.as_deref().map(str::len).unwrap_or(0);

    let attachment_bytes: usize = req
        .attachments
        .iter()
        .map(|a| a.data_base64.len() + a.filename.len() + a.mime_type.len() + 128)
        .sum();

    body_bytes + attachment_bytes + 1024
}

pub fn validate_send_request(req: &SendEmailRequest) -> Result<()> {
    if req.account_id.trim().is_empty() {
        return Err(CoreError::NotConfigured(
            "Cloudflare Account ID is not configured".to_string(),
        ));
    }

    validate_message_fields(req)
}

pub fn validate_message_fields(req: &SendEmailRequest) -> Result<()> {
    validate_email_address("From", &req.from)?;

    let total_recipients = req.to.len() + req.cc.len() + req.bcc.len();

    if total_recipients == 0 {
        return Err(CoreError::Validation(
            "At least one recipient (To, Cc, or Bcc) is required".to_string(),
        ));
    }

    if total_recipients > MAX_RECIPIENTS {
        return Err(CoreError::Validation(format!(
            "Total recipients ({total_recipients}) exceed Cloudflare's limit of {MAX_RECIPIENTS}"
        )));
    }

    for recipient in &req.to {
        validate_email_address("To", recipient)?;
    }

    for recipient in &req.cc {
        validate_email_address("Cc", recipient)?;
    }

    for recipient in &req.bcc {
        validate_email_address("Bcc", recipient)?;
    }

    if let Some(reply_to) = &req.reply_to {
        validate_email_address("Reply-To", reply_to)?;
    }

    if req.subject.trim().is_empty() {
        return Err(CoreError::Validation("Subject is required".to_string()));
    }

    let has_text = req
        .text
        .as_deref()
        .is_some_and(|text| !text.trim().is_empty());
    let has_html = req
        .html
        .as_deref()
        .is_some_and(|html| !html.trim().is_empty());

    if !has_text && !has_html {
        return Err(CoreError::Validation(
            "Email body cannot be empty".to_string(),
        ));
    }

    let mut content_ids = HashSet::new();

    for attachment in &req.attachments {
        validate_attachment(attachment, &mut content_ids)?;
    }

    let estimated_size = estimate_payload_size(req);

    if estimated_size > MAX_MESSAGE_BYTES {
        return Err(CoreError::Validation(format!(
            "Estimated message size ({:.2} MiB) exceeds Cloudflare's 25 MiB limit",
            estimated_size as f64 / (1024.0 * 1024.0)
        )));
    }

    Ok(())
}

fn validate_attachment(
    attachment: &AttachmentInput,
    seen_content_ids: &mut HashSet<String>,
) -> Result<()> {
    if attachment.filename.trim().is_empty() {
        return Err(CoreError::Validation(
            "Attachment filename cannot be empty".to_string(),
        ));
    }

    if attachment.data_base64.trim().is_empty() {
        return Err(CoreError::Validation(format!(
            "Attachment '{}' has empty content",
            attachment.filename
        )));
    }

    if attachment.disposition == AttachmentDisposition::Inline {
        let Some(cid) = attachment
            .content_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            return Err(CoreError::Validation(format!(
                "Inline attachment '{}' must specify a content_id",
                attachment.filename
            )));
        };

        if !seen_content_ids.insert(cid.to_string()) {
            return Err(CoreError::Validation(format!(
                "Duplicate inline content_id '{cid}'"
            )));
        }
    }

    Ok(())
}

impl CloudflareClient {
    pub async fn send_email(&self, req: &SendEmailRequest) -> Result<SendEmailResult> {
        validate_send_request(req)?;

        let mut headers = build_reply_headers(req.in_reply_to.as_deref(), &req.references);

        for (key, value) in &req.extra_headers {
            let trimmed_key = key.trim();
            let trimmed_val = value.trim();

            if !trimmed_key.is_empty() && !trimmed_val.is_empty() {
                headers.insert(trimmed_key.to_string(), trimmed_val.to_string());
            }
        }

        let attachments = req
            .attachments
            .iter()
            .map(|a| WireAttachment {
                content: a.data_base64.clone(),
                disposition: a.disposition,
                filename: a.filename.trim().to_string(),
                mime_type: if a.mime_type.trim().is_empty() {
                    "application/octet-stream".to_string()
                } else {
                    a.mime_type.trim().to_string()
                },
                content_id: if a.disposition == AttachmentDisposition::Inline {
                    a.content_id.as_deref().map(|s| s.trim().to_string())
                } else {
                    None
                },
            })
            .collect();

        let text = req
            .text
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(ToString::to_string);

        let html = req
            .html
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(ToString::to_string);

        let payload = WireSendPayload {
            from: WireAddress::from(&req.from),
            to: req.to.iter().map(WireAddress::from).collect(),
            cc: req.cc.iter().map(WireAddress::from).collect(),
            bcc: req.bcc.iter().map(WireAddress::from).collect(),
            reply_to: req.reply_to.as_ref().map(WireAddress::from),
            subject: req.subject.trim().to_string(),
            text,
            html,
            attachments,
            headers,
        };

        let url = self.url(&format!(
            "/accounts/{}/email/sending/send",
            req.account_id.trim()
        ));

        let response = self.http().post(url).json(&payload).send().await?;
        let (result, _) = Self::parse_envelope::<SendEmailResult>(response).await?;

        Ok(result)
    }
}
