use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

const SERVICE_NAME: &str = "dev.vilicvane.cf-email";
const CF_TOKEN_KEY: &str = "cloudflare_api_token";
const SMTP_PASSWORD_KEY: &str = "smtp_password";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenStorageBackend {
    None,
    SystemKeyring,
    LocalFile,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    CloudflareToken,
    SmtpPassword,
}

impl SecretKind {
    fn account_key(self) -> &'static str {
        match self {
            Self::CloudflareToken => CF_TOKEN_KEY,
            Self::SmtpPassword => SMTP_PASSWORD_KEY,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct FallbackSecretsFile {
    #[serde(default)]
    cloudflare_api_token: Option<String>,

    #[serde(default)]
    smtp_password: Option<String>,
}

#[derive(Debug, Clone)]
pub struct TokenStore {
    fallback_path: PathBuf,
}

impl TokenStore {
    pub fn new(config_dir: impl AsRef<Path>) -> Self {
        Self {
            fallback_path: config_dir.as_ref().join("secrets.json"),
        }
    }

    pub fn get_token(&self) -> Result<(Option<String>, TokenStorageBackend), String> {
        self.get_secret(SecretKind::CloudflareToken)
    }

    pub fn set_token(&self, raw_token: &str) -> Result<TokenStorageBackend, String> {
        self.set_secret(SecretKind::CloudflareToken, raw_token.trim())
    }

    pub fn clear_token(&self) -> Result<(), String> {
        self.clear_secret(SecretKind::CloudflareToken)
    }

    pub fn get_smtp_password(&self) -> Result<(Option<String>, TokenStorageBackend), String> {
        self.get_secret(SecretKind::SmtpPassword)
    }

    pub fn set_smtp_password(&self, raw_password: &str) -> Result<TokenStorageBackend, String> {
        // Preserve leading/trailing spaces in SMTP passwords if any, only treat empty as clear.
        self.set_secret(SecretKind::SmtpPassword, raw_password)
    }

    pub fn clear_smtp_password(&self) -> Result<(), String> {
        self.clear_secret(SecretKind::SmtpPassword)
    }

    fn get_secret(&self, kind: SecretKind) -> Result<(Option<String>, TokenStorageBackend), String> {
        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, kind.account_key()) {
            match entry.get_password() {
                Ok(secret) if !secret.is_empty() => {
                    return Ok((Some(secret), TokenStorageBackend::SystemKeyring));
                }
                Ok(_) | Err(keyring::Error::NoEntry) => {}
                Err(_) => {}
            }
        }

        if let Some(parsed) = self.read_fallback_file()? {
            let value = match kind {
                SecretKind::CloudflareToken => parsed.cloudflare_api_token,
                SecretKind::SmtpPassword => parsed.smtp_password,
            };

            if let Some(secret) = value.filter(|s| !s.is_empty()) {
                return Ok((Some(secret), TokenStorageBackend::LocalFile));
            }
        }

        Ok((None, TokenStorageBackend::None))
    }

    fn set_secret(&self, kind: SecretKind, value: &str) -> Result<TokenStorageBackend, String> {
        if value.is_empty() {
            self.clear_secret(kind)?;

            return Ok(TokenStorageBackend::None);
        }

        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, kind.account_key())
            && entry.set_password(value).is_ok()
        {
            let _ = self.update_fallback_secret(kind, None);

            return Ok(TokenStorageBackend::SystemKeyring);
        }

        self.update_fallback_secret(kind, Some(value.to_string()))?;

        Ok(TokenStorageBackend::LocalFile)
    }

    fn clear_secret(&self, kind: SecretKind) -> Result<(), String> {
        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, kind.account_key()) {
            let _ = entry.delete_credential();
        }

        self.update_fallback_secret(kind, None)?;

        Ok(())
    }

    pub fn format_hint(secret: &str) -> String {
        let trimmed = secret.trim();
        let chars: Vec<char> = trimmed.chars().collect();

        if chars.len() <= 8 {
            return "••••".to_string();
        }

        let tail: String = chars[chars.len() - 4..].iter().collect();

        format!("••••{tail}")
    }

    fn read_fallback_file(&self) -> Result<Option<FallbackSecretsFile>, String> {
        if !self.fallback_path.exists() {
            return Ok(None);
        }

        let content = fs::read_to_string(&self.fallback_path)
            .map_err(|e| format!("Failed to read fallback secret file: {e}"))?;

        let parsed: FallbackSecretsFile = serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse fallback secret file: {e}"))?;

        Ok(Some(parsed))
    }

    fn update_fallback_secret(
        &self,
        kind: SecretKind,
        value: Option<String>,
    ) -> Result<(), String> {
        let mut payload = self.read_fallback_file()?.unwrap_or_default();

        match kind {
            SecretKind::CloudflareToken => payload.cloudflare_api_token = value,
            SecretKind::SmtpPassword => payload.smtp_password = value,
        }

        if payload.cloudflare_api_token.is_none() && payload.smtp_password.is_none() {
            if self.fallback_path.exists() {
                fs::remove_file(&self.fallback_path)
                    .map_err(|e| format!("Failed to delete fallback secret file: {e}"))?;
            }

            return Ok(());
        }

        if let Some(parent) = self.fallback_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create config directory: {e}"))?;
        }

        let serialized = serde_json::to_string_pretty(&payload)
            .map_err(|e| format!("Failed to serialize fallback secret: {e}"))?;

        let temp_path = self.fallback_path.with_extension("json.tmp");
        fs::write(&temp_path, serialized)
            .map_err(|e| format!("Failed to write fallback secret file: {e}"))?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;

            let _ = fs::set_permissions(&temp_path, fs::Permissions::from_mode(0o600));
        }

        fs::rename(&temp_path, &self.fallback_path)
            .map_err(|e| format!("Failed to commit fallback secret file: {e}"))?;

        Ok(())
    }
}
