use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

const SERVICE_NAME: &str = "dev.vilicvane.cf-email";
const ACCOUNT_KEY: &str = "cloudflare_api_token";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenStorageBackend {
    None,
    SystemKeyring,
    LocalFile,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct FallbackSecretsFile {
    cloudflare_api_token: Option<String>,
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
        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, ACCOUNT_KEY) {
            match entry.get_password() {
                Ok(token) if !token.trim().is_empty() => {
                    return Ok((Some(token), TokenStorageBackend::SystemKeyring));
                }
                Ok(_) | Err(keyring::Error::NoEntry) => {}
                Err(_) => {}
            }
        }

        if self.fallback_path.exists() {
            let content = fs::read_to_string(&self.fallback_path)
                .map_err(|e| format!("Failed to read fallback secret file: {e}"))?;

            let parsed: FallbackSecretsFile = serde_json::from_str(&content)
                .map_err(|e| format!("Failed to parse fallback secret file: {e}"))?;

            if let Some(token) = parsed
                .cloudflare_api_token
                .filter(|t| !t.trim().is_empty())
            {
                return Ok((Some(token), TokenStorageBackend::LocalFile));
            }
        }

        Ok((None, TokenStorageBackend::None))
    }

    pub fn set_token(&self, raw_token: &str) -> Result<TokenStorageBackend, String> {
        let token = raw_token.trim();

        if token.is_empty() {
            self.clear_token()?;

            return Ok(TokenStorageBackend::None);
        }

        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, ACCOUNT_KEY)
            && entry.set_password(token).is_ok()
        {
            let _ = self.remove_fallback_file();

            return Ok(TokenStorageBackend::SystemKeyring);
        }

        self.write_fallback_token(token)?;

        Ok(TokenStorageBackend::LocalFile)
    }

    pub fn clear_token(&self) -> Result<(), String> {
        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, ACCOUNT_KEY) {
            let _ = entry.delete_credential();
        }

        self.remove_fallback_file()?;

        Ok(())
    }

    pub fn format_hint(token: &str) -> String {
        let trimmed = token.trim();
        let chars: Vec<char> = trimmed.chars().collect();

        if chars.len() <= 8 {
            return "••••".to_string();
        }

        let tail: String = chars[chars.len() - 4..].iter().collect();

        format!("••••{tail}")
    }

    fn write_fallback_token(&self, token: &str) -> Result<(), String> {
        if let Some(parent) = self.fallback_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create config directory: {e}"))?;
        }

        let payload = FallbackSecretsFile {
            cloudflare_api_token: Some(token.to_string()),
        };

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

    fn remove_fallback_file(&self) -> Result<(), String> {
        if self.fallback_path.exists() {
            fs::remove_file(&self.fallback_path)
                .map_err(|e| format!("Failed to delete fallback secret file: {e}"))?;
        }

        Ok(())
    }
}
