use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use lettre::message::header::ContentType;
use lettre::message::{Attachment, Mailbox, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{Address, AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};
use uuid::Uuid;

use crate::cloudflare::sending::validate_message_fields;
use crate::cloudflare::types::{
    AttachmentDisposition, EmailAddress, SendEmailRequest, SendEmailResult,
};
use crate::config::{SmtpConfig, SmtpSecurity};
use crate::error::{CoreError, Result};
use crate::reply::build_reply_headers;

const SMTP_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone)]
pub struct SmtpClient {
    config: SmtpConfig,
    password: Option<String>,
}

impl SmtpClient {
    pub fn new(config: SmtpConfig, password: Option<String>) -> Result<Self> {
        let host = config.host.trim();

        if host.is_empty() {
            return Err(CoreError::NotConfigured(
                "SMTP host is not configured".to_string(),
            ));
        }

        if config.port == 0 {
            return Err(CoreError::Validation("SMTP port must be greater than 0".to_string()));
        }

        Ok(Self {
            config: SmtpConfig {
                host: host.to_string(),
                port: config.port,
                security: config.security,
                username: config.username.trim().to_string(),
            },
            password: password.filter(|p| !p.is_empty()),
        })
    }

    fn build_transport(&self) -> Result<AsyncSmtpTransport<Tokio1Executor>> {
        let mut builder = match self.config.security {
            SmtpSecurity::StartTls => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(
                &self.config.host,
            )
            .map_err(|e| CoreError::Smtp(format!("Failed to configure STARTTLS: {e}")))?,
            SmtpSecurity::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(&self.config.host)
                .map_err(|e| CoreError::Smtp(format!("Failed to configure TLS: {e}")))?,
            SmtpSecurity::None => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&self.config.host)
            }
        }
        .port(self.config.port)
        .timeout(Some(SMTP_TIMEOUT));

        if !self.config.username.is_empty() || self.password.is_some() {
            let credentials = Credentials::new(
                self.config.username.clone(),
                self.password.clone().unwrap_or_default(),
            );
            builder = builder.credentials(credentials);
        }

        Ok(builder.build())
    }

    pub async fn test_connection(&self) -> Result<()> {
        let transport = self.build_transport()?;

        let ok = transport
            .test_connection()
            .await
            .map_err(|e| CoreError::Smtp(format!("Connection test failed: {e}")))?;

        if !ok {
            return Err(CoreError::Smtp(
                "SMTP server rejected the connection check".to_string(),
            ));
        }

        Ok(())
    }

    pub async fn send_email(&self, req: &SendEmailRequest) -> Result<SendEmailResult> {
        let (message, message_id) = build_mime_message(req)?;
        let transport = self.build_transport()?;

        transport
            .send(message)
            .await
            .map_err(|e| CoreError::Smtp(format!("Failed to send email via SMTP: {e}")))?;

        let delivered = req
            .to
            .iter()
            .chain(req.cc.iter())
            .chain(req.bcc.iter())
            .map(|r| r.address.trim().to_string())
            .collect();

        Ok(SendEmailResult {
            message_id,
            delivered,
            queued: Vec::new(),
            permanent_bounces: Vec::new(),
            suppressed_recipients: Vec::new(),
        })
    }
}

fn to_mailbox(label: &str, addr: &EmailAddress) -> Result<Mailbox> {
    let parsed: Address = addr.address.trim().parse().map_err(|e| {
        CoreError::Validation(format!("{label} address '{}' is invalid: {e}", addr.address))
    })?;

    let name = addr
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);

    Ok(Mailbox::new(name, parsed))
}

fn parse_content_type(mime: &str) -> ContentType {
    let trimmed = mime.trim();

    if !trimmed.is_empty()
        && let Ok(ct) = ContentType::parse(trimmed)
    {
        return ct;
    }

    ContentType::parse("application/octet-stream").expect("static content-type must parse")
}

fn generate_message_id(from_address: &str) -> String {
    let domain = from_address
        .trim()
        .rsplit_once('@')
        .map(|(_, d)| d)
        .filter(|d| !d.is_empty())
        .unwrap_or("localhost");

    format!("<{}@{domain}>", Uuid::new_v4())
}

pub fn build_mime_message(req: &SendEmailRequest) -> Result<(Message, String)> {
    validate_message_fields(req)?;

    let message_id = generate_message_id(&req.from.address);

    let mut builder = Message::builder()
        .from(to_mailbox("From", &req.from)?)
        .subject(req.subject.trim())
        .message_id(Some(message_id.clone()));

    for recipient in &req.to {
        builder = builder.to(to_mailbox("To", recipient)?);
    }

    for recipient in &req.cc {
        builder = builder.cc(to_mailbox("Cc", recipient)?);
    }

    for recipient in &req.bcc {
        builder = builder.bcc(to_mailbox("Bcc", recipient)?);
    }

    if let Some(reply_to) = &req.reply_to {
        builder = builder.reply_to(to_mailbox("Reply-To", reply_to)?);
    }

    let reply_headers = build_reply_headers(req.in_reply_to.as_deref(), &req.references);

    if let Some(in_reply_to) = reply_headers.get("In-Reply-To") {
        builder = builder.in_reply_to(in_reply_to.clone());
    }

    if let Some(references) = reply_headers.get("References") {
        builder = builder.references(references.clone());
    }

    let text_part = req
        .text
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| SinglePart::plain(s.to_string()));

    let html_part = req
        .html
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| SinglePart::html(s.to_string()));

    let mut inline_parts = Vec::new();
    let mut regular_parts = Vec::new();

    for item in &req.attachments {
        let bytes = BASE64_STANDARD.decode(item.data_base64.trim()).map_err(|e| {
            CoreError::Validation(format!(
                "Attachment '{}' has invalid base64 content: {e}",
                item.filename
            ))
        })?;

        let content_type = parse_content_type(&item.mime_type);
        let filename = item.filename.trim().to_string();

        match item.disposition {
            AttachmentDisposition::Inline => {
                let cid = item
                    .content_id
                    .as_deref()
                    .map(str::trim)
                    .unwrap_or_default()
                    .to_string();

                let part =
                    Attachment::new_inline_with_name(cid, filename).body(bytes, content_type);
                inline_parts.push(part);
            }
            AttachmentDisposition::Attachment => {
                let part = Attachment::new(filename).body(bytes, content_type);
                regular_parts.push(part);
            }
        }
    }

    let message = match (text_part, html_part, inline_parts.is_empty(), regular_parts.is_empty()) {
        (Some(text), None, true, true) => builder
            .singlepart(text)
            .map_err(|e| CoreError::Smtp(format!("Failed to assemble MIME message: {e}")))?,
        (None, Some(html), true, true) => builder
            .singlepart(html)
            .map_err(|e| CoreError::Smtp(format!("Failed to assemble MIME message: {e}")))?,
        (Some(text), None, true, false) => {
            let mut mixed = MultiPart::mixed().singlepart(text);

            for att in regular_parts {
                mixed = mixed.singlepart(att);
            }

            builder
                .multipart(mixed)
                .map_err(|e| CoreError::Smtp(format!("Failed to assemble MIME message: {e}")))?
        }
        (None, Some(html), true, false) => {
            let mut mixed = MultiPart::mixed().singlepart(html);

            for att in regular_parts {
                mixed = mixed.singlepart(att);
            }

            builder
                .multipart(mixed)
                .map_err(|e| CoreError::Smtp(format!("Failed to assemble MIME message: {e}")))?
        }
        (text_opt, html_opt, _, _) => {
            let content_body = build_content_multipart(text_opt, html_opt, inline_parts);

            let final_multipart = if regular_parts.is_empty() {
                content_body
            } else {
                let mut mixed = MultiPart::mixed().multipart(content_body);

                for att in regular_parts {
                    mixed = mixed.singlepart(att);
                }

                mixed
            };

            builder
                .multipart(final_multipart)
                .map_err(|e| CoreError::Smtp(format!("Failed to assemble MIME message: {e}")))?
        }
    };

    Ok((message, message_id))
}

fn build_content_multipart(
    text_part: Option<SinglePart>,
    html_part: Option<SinglePart>,
    inline_parts: Vec<SinglePart>,
) -> MultiPart {
    match (text_part, html_part) {
        (Some(text), Some(html)) if !inline_parts.is_empty() => {
            let mut related = MultiPart::related().singlepart(html);

            for inline in inline_parts {
                related = related.singlepart(inline);
            }

            MultiPart::alternative()
                .singlepart(text)
                .multipart(related)
        }
        (Some(text), Some(html)) => MultiPart::alternative().singlepart(text).singlepart(html),
        (None, Some(html)) => {
            let mut related = MultiPart::related().singlepart(html);

            for inline in inline_parts {
                related = related.singlepart(inline);
            }

            related
        }
        (Some(text), None) => {
            let mut mixed = MultiPart::mixed().singlepart(text);

            for inline in inline_parts {
                mixed = mixed.singlepart(inline);
            }

            mixed
        }
        (None, None) => MultiPart::mixed().singlepart(SinglePart::plain(String::new())),
    }
}
