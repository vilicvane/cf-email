use std::collections::HashMap;
use std::fs;
use std::path::Path;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use cf_email_core::cloudflare::sending::MAX_MESSAGE_BYTES;
use cf_email_core::cloudflare::types::{
    AccountDiscovery, AttachmentDisposition, AttachmentInput, EmailAddress, RoutedEmail,
    RoutedEmailsResponse, SendEmailRequest, SendEmailResult, ZoneRef,
};
use cf_email_core::reply::{ReplyPreset, build_reply_preset};
use cf_email_core::{
    AppConfig, CloudflareClient, SendProvider, SentMailRecord, SmtpClient, SmtpConfig,
};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::AppState;
use crate::secrets::{TokenStorageBackend, TokenStore};

#[derive(Debug, Clone, Serialize)]
pub struct BootstrapState {
    pub has_token: bool,
    pub token_hint: Option<String>,
    pub token_storage: TokenStorageBackend,
    pub has_smtp_password: bool,
    pub smtp_password_hint: Option<String>,
    pub smtp_password_storage: TokenStorageBackend,
    pub config: AppConfig,
    pub sent_history: Vec<SentMailRecord>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveSettingsInput {
    pub send_provider: SendProvider,
    pub smtp: SmtpConfig,
    pub smtp_password: Option<String>,
    pub clear_smtp_password: Option<bool>,
    pub api_token: Option<String>,
    pub clear_token: Option<bool>,
    pub account_id_override: Option<String>,
    pub default_sender_name: Option<String>,
    pub default_from_address: Option<String>,
    pub enabled_zone_ids: Vec<String>,
    pub default_days: u32,

    #[serde(default = "default_auto_refresh_seconds")]
    pub auto_refresh_seconds: u32,

    #[serde(default = "default_notify_on_new_mail")]
    pub notify_on_new_mail: bool,
}

fn default_auto_refresh_seconds() -> u32 {
    30
}

fn default_notify_on_new_mail() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
pub struct ReadFileAttachmentResult {
    pub filename: String,
    pub mime_type: String,
    pub size_bytes: usize,
    pub data_base64: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SendMailCommandInput {
    #[serde(default)]
    pub provider_override: Option<SendProvider>,

    pub account_id: Option<String>,
    pub from: EmailAddress,
    pub to: Vec<EmailAddress>,

    #[serde(default)]
    pub cc: Vec<EmailAddress>,

    #[serde(default)]
    pub bcc: Vec<EmailAddress>,

    #[serde(default)]
    pub reply_to: Option<EmailAddress>,

    pub subject: String,
    pub markdown: String,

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

#[derive(Debug, Clone, Serialize)]
pub struct SendMailCommandOutput {
    pub result: SendEmailResult,
    pub record: SentMailRecord,
}

fn build_bootstrap_state(state: &AppState) -> Result<BootstrapState, String> {
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Internal lock poisoned".to_string())?;

    let (token, token_storage) = state.token_store.get_token()?;
    let has_token = token.is_some();
    let token_hint = token.as_deref().map(TokenStore::format_hint);

    let (smtp_password, smtp_password_storage) = state.token_store.get_smtp_password()?;
    let has_smtp_password = smtp_password.is_some();
    let smtp_password_hint = smtp_password.as_deref().map(TokenStore::format_hint);

    let config = state
        .config_store
        .load()
        .map_err(|e| format!("Failed to load config: {e}"))?;

    let sent_history = state
        .history_store
        .list()
        .map_err(|e| format!("Failed to load sent history: {e}"))?;

    Ok(BootstrapState {
        has_token,
        token_hint,
        token_storage,
        has_smtp_password,
        smtp_password_hint,
        smtp_password_storage,
        config,
        sent_history,
    })
}

fn require_token(state: &AppState, override_token: Option<String>) -> Result<String, String> {
    if let Some(token) = override_token.filter(|t| !t.trim().is_empty()) {
        return Ok(token);
    }

    let (stored, _) = state.token_store.get_token()?;

    stored.ok_or_else(|| {
        "Cloudflare API token is not configured. Please add it in Settings.".to_string()
    })
}

fn clean_optional(value: Option<String>) -> Option<String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

#[tauri::command]
pub fn get_bootstrap_state(state: State<'_, AppState>) -> Result<BootstrapState, String> {
    build_bootstrap_state(&state)
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    input: SaveSettingsInput,
) -> Result<BootstrapState, String> {
    {
        let _guard = state
            .io_lock
            .lock()
            .map_err(|_| "Internal lock poisoned".to_string())?;

        if input.clear_token.unwrap_or(false) {
            state.token_store.clear_token()?;
        } else if let Some(token) = input.api_token.as_deref().filter(|t| !t.trim().is_empty()) {
            state.token_store.set_token(token)?;
        }

        if input.clear_smtp_password.unwrap_or(false) {
            state.token_store.clear_smtp_password()?;
        } else if let Some(password) = input.smtp_password.as_deref().filter(|p| !p.is_empty()) {
            state.token_store.set_smtp_password(password)?;
        }

        let mut config = state
            .config_store
            .load()
            .map_err(|e| format!("Failed to load config: {e}"))?;

        config.send_provider = input.send_provider;
        config.smtp = SmtpConfig {
            host: input.smtp.host.trim().to_string(),
            port: input.smtp.port,
            security: input.smtp.security,
            username: input.smtp.username.trim().to_string(),
        };
        config.account_id_override = clean_optional(input.account_id_override);
        config.default_sender_name = clean_optional(input.default_sender_name);
        config.default_from_address = clean_optional(input.default_from_address);
        config.enabled_zone_ids = input.enabled_zone_ids;
        config.default_days = input.default_days.clamp(1, 31);
        config.auto_refresh_seconds = if input.auto_refresh_seconds == 0 {
            0
        } else {
            input.auto_refresh_seconds.clamp(10, 3600)
        };
        config.notify_on_new_mail = input.notify_on_new_mail;

        state
            .config_store
            .save(&config)
            .map_err(|e| format!("Failed to save config: {e}"))?;
    }

    build_bootstrap_state(&state)
}

#[tauri::command]
pub async fn test_smtp_connection(
    state: State<'_, AppState>,
    smtp: SmtpConfig,
    password_override: Option<String>,
) -> Result<(), String> {
    let password = match password_override.filter(|p| !p.is_empty()) {
        Some(pw) => Some(pw),
        None => {
            let _guard = state
                .io_lock
                .lock()
                .map_err(|_| "Internal lock poisoned".to_string())?;

            let (stored, _) = state.token_store.get_smtp_password()?;
            stored
        }
    };

    let client = SmtpClient::new(smtp, password).map_err(|e| e.to_string())?;
    client.test_connection().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sync_cloudflare_account(
    state: State<'_, AppState>,
    token_override: Option<String>,
) -> Result<AccountDiscovery, String> {
    let persist_cache = token_override
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .is_none();

    let token = require_token(&state, token_override)?;
    let client = CloudflareClient::new(&token).map_err(|e| e.to_string())?;
    let discovery = client
        .discover_account()
        .await
        .map_err(|e| e.to_string())?;

    if persist_cache {
        let _guard = state
            .io_lock
            .lock()
            .map_err(|_| "Internal lock poisoned".to_string())?;

        let mut config = state
            .config_store
            .load()
            .map_err(|e| format!("Failed to load config: {e}"))?;

        config.cached_discovery = Some(discovery.clone());

        state
            .config_store
            .save(&config)
            .map_err(|e| format!("Failed to persist account cache: {e}"))?;
    }

    Ok(discovery)
}

#[tauri::command]
pub async fn fetch_routed_emails(
    state: State<'_, AppState>,
    days: u32,
    zone_ids: Option<Vec<String>>,
    limit_per_zone: Option<u32>,
) -> Result<RoutedEmailsResponse, String> {
    let token = require_token(&state, None)?;
    let client = CloudflareClient::new(&token).map_err(|e| e.to_string())?;

    let mut config = {
        let _guard = state
            .io_lock
            .lock()
            .map_err(|_| "Internal lock poisoned".to_string())?;

        state
            .config_store
            .load()
            .map_err(|e| format!("Failed to load config: {e}"))?
    };

    let discovery = match config.cached_discovery.clone() {
        Some(cached) if !cached.zones.is_empty() => cached,
        _ => {
            let fresh = client
                .discover_account()
                .await
                .map_err(|e| e.to_string())?;

            config.cached_discovery = Some(fresh.clone());

            let _guard = state
                .io_lock
                .lock()
                .map_err(|_| "Internal lock poisoned".to_string())?;

            let _ = state.config_store.save(&config);

            fresh
        }
    };

    let filter_ids = zone_ids
        .filter(|ids| !ids.is_empty())
        .unwrap_or_else(|| config.enabled_zone_ids.clone());

    let target_zones: Vec<ZoneRef> = discovery
        .zones
        .iter()
        .filter(|z| filter_ids.is_empty() || filter_ids.contains(&z.zone.id))
        .map(|z| ZoneRef {
            id: z.zone.id.clone(),
            name: z.zone.name.clone(),
        })
        .collect();

    if target_zones.is_empty() {
        return Ok(RoutedEmailsResponse {
            emails: Vec::new(),
            warnings: vec![
                "No Cloudflare zones found. Ensure the API token has Zone:Read permission and Zone Resources configured.".to_string(),
            ],
        });
    }

    client
        .list_recent_routed_emails(&target_zones, days, limit_per_zone.unwrap_or(100))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn build_reply_from_routed(email: RoutedEmail) -> ReplyPreset {
    build_reply_preset(&email)
}

#[tauri::command]
pub fn read_attachment_file(path: String) -> Result<ReadFileAttachmentResult, String> {
    let file_path = Path::new(&path);

    let metadata = fs::metadata(file_path)
        .map_err(|e| format!("Failed to read file metadata '{}': {e}", file_path.display()))?;

    let size_bytes = metadata.len() as usize;

    // Base64 expands data by ~33%; fail fast before reading huge files into memory.
    if size_bytes > MAX_MESSAGE_BYTES {
        return Err(format!(
            "File size ({:.2} MiB) exceeds Cloudflare's 25 MiB email limit",
            size_bytes as f64 / (1024.0 * 1024.0)
        ));
    }

    let bytes = fs::read(file_path)
        .map_err(|e| format!("Failed to read file '{}': {e}", file_path.display()))?;

    let filename = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "attachment".to_string());

    let mime_type = mime_guess::from_path(file_path)
        .first_or_octet_stream()
        .essence_str()
        .to_string();

    let data_base64 = BASE64_STANDARD.encode(&bytes);

    Ok(ReadFileAttachmentResult {
        filename,
        mime_type,
        size_bytes: bytes.len(),
        data_base64,
    })
}

#[tauri::command]
pub async fn send_email(
    state: State<'_, AppState>,
    input: SendMailCommandInput,
) -> Result<SendMailCommandOutput, String> {
    let config = {
        let _guard = state
            .io_lock
            .lock()
            .map_err(|_| "Internal lock poisoned".to_string())?;

        state
            .config_store
            .load()
            .map_err(|e| format!("Failed to load config: {e}"))?
    };

    let provider = input.provider_override.unwrap_or(config.send_provider);

    let attachment_names: Vec<String> = input
        .attachments
        .iter()
        .filter(|a| a.disposition == AttachmentDisposition::Attachment)
        .map(|a| a.filename.clone())
        .collect();

    let inline_image_count = input
        .attachments
        .iter()
        .filter(|a| a.disposition == AttachmentDisposition::Inline)
        .count();

    let result = match provider {
        SendProvider::CloudflareApi => {
            let token = require_token(&state, None)?;

            let account_id = clean_optional(input.account_id)
                .or_else(|| config.effective_account_id())
                .ok_or_else(|| {
                    "Cloudflare Account ID is missing. Sync your account or set Account ID manually in Settings.".to_string()
                })?;

            let req = SendEmailRequest {
                account_id,
                from: input.from.clone(),
                to: input.to.clone(),
                cc: input.cc.clone(),
                bcc: input.bcc.clone(),
                reply_to: input.reply_to.clone(),
                subject: input.subject.clone(),
                text: input.text.clone(),
                html: input.html.clone(),
                attachments: input.attachments,
                in_reply_to: input.in_reply_to.clone(),
                references: input.references.clone(),
                extra_headers: input.extra_headers,
            };

            let client = CloudflareClient::new(&token).map_err(|e| e.to_string())?;
            client.send_email(&req).await.map_err(|e| e.to_string())?
        }
        SendProvider::Smtp => {
            let smtp_password = {
                let _guard = state
                    .io_lock
                    .lock()
                    .map_err(|_| "Internal lock poisoned".to_string())?;

                let (stored, _) = state.token_store.get_smtp_password()?;
                stored
            };

            let req = SendEmailRequest {
                account_id: String::new(),
                from: input.from.clone(),
                to: input.to.clone(),
                cc: input.cc.clone(),
                bcc: input.bcc.clone(),
                reply_to: input.reply_to.clone(),
                subject: input.subject.clone(),
                text: input.text.clone(),
                html: input.html.clone(),
                attachments: input.attachments,
                in_reply_to: input.in_reply_to.clone(),
                references: input.references.clone(),
                extra_headers: input.extra_headers,
            };

            let client = SmtpClient::new(config.smtp, smtp_password).map_err(|e| e.to_string())?;
            client.send_email(&req).await.map_err(|e| e.to_string())?
        }
    };

    let record = SentMailRecord::new(
        input.from,
        input.to,
        input.cc,
        input.bcc,
        input.reply_to,
        input.subject,
        input.markdown,
        input.html,
        attachment_names,
        inline_image_count,
        input.in_reply_to,
        input.references,
        result.clone(),
    );

    {
        let _guard = state
            .io_lock
            .lock()
            .map_err(|_| "Internal lock poisoned".to_string())?;

        state
            .history_store
            .append(record.clone())
            .map_err(|e| format!("Email sent, but failed to save local history: {e}"))?;
    }

    Ok(SendMailCommandOutput { result, record })
}

#[tauri::command]
pub fn list_sent_history(state: State<'_, AppState>) -> Result<Vec<SentMailRecord>, String> {
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Internal lock poisoned".to_string())?;

    state
        .history_store
        .list()
        .map_err(|e| format!("Failed to load sent history: {e}"))
}

#[tauri::command]
pub fn delete_sent_record(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<SentMailRecord>, String> {
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Internal lock poisoned".to_string())?;

    state
        .history_store
        .delete(&id)
        .map_err(|e| format!("Failed to delete sent record: {e}"))
}
