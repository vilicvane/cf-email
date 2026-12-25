use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::cloudflare::types::AccountDiscovery;
use crate::error::Result;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SendProvider {
    #[default]
    CloudflareApi,
    Smtp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SmtpSecurity {
    StartTls,
    #[default]
    Tls,
    None,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SmtpConfig {
    #[serde(default)]
    pub host: String,

    #[serde(default = "default_smtp_port")]
    pub port: u16,

    #[serde(default)]
    pub security: SmtpSecurity,

    #[serde(default)]
    pub username: String,
}

fn default_smtp_port() -> u16 {
    465
}

impl Default for SmtpConfig {
    fn default() -> Self {
        Self {
            host: String::new(),
            port: default_smtp_port(),
            security: SmtpSecurity::Tls,
            username: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default)]
    pub send_provider: SendProvider,

    #[serde(default)]
    pub smtp: SmtpConfig,

    #[serde(default)]
    pub account_id_override: Option<String>,

    #[serde(default)]
    pub default_sender_name: Option<String>,

    #[serde(default)]
    pub default_from_address: Option<String>,

    #[serde(default)]
    pub enabled_zone_ids: Vec<String>,

    #[serde(default = "default_lookback_days")]
    pub default_days: u32,

    #[serde(default = "default_auto_refresh_seconds")]
    pub auto_refresh_seconds: u32,

    #[serde(default = "default_notify_on_new_mail")]
    pub notify_on_new_mail: bool,

    #[serde(default)]
    pub cached_discovery: Option<AccountDiscovery>,
}

fn default_lookback_days() -> u32 {
    7
}

fn default_auto_refresh_seconds() -> u32 {
    30
}

fn default_notify_on_new_mail() -> bool {
    true
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            send_provider: SendProvider::CloudflareApi,
            smtp: SmtpConfig::default(),
            account_id_override: None,
            default_sender_name: None,
            default_from_address: None,
            enabled_zone_ids: Vec::new(),
            default_days: default_lookback_days(),
            auto_refresh_seconds: default_auto_refresh_seconds(),
            notify_on_new_mail: default_notify_on_new_mail(),
            cached_discovery: None,
        }
    }
}

impl AppConfig {
    pub fn effective_account_id(&self) -> Option<String> {
        self.account_id_override
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| {
                self.cached_discovery
                    .as_ref()
                    .and_then(|d| d.account_id.clone())
            })
    }
}

#[derive(Debug, Clone)]
pub struct ConfigStore {
    path: PathBuf,
}

impl ConfigStore {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        Self {
            path: dir.as_ref().join("config.json"),
        }
    }

    pub fn load(&self) -> Result<AppConfig> {
        if !self.path.exists() {
            return Ok(AppConfig::default());
        }

        let content = fs::read_to_string(&self.path)?;
        let config = serde_json::from_str(&content)?;

        Ok(config)
    }

    pub fn save(&self, config: &AppConfig) -> Result<()> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)?;
        }

        let serialized = serde_json::to_string_pretty(config)?;
        let temp_path = self.path.with_extension("json.tmp");

        fs::write(&temp_path, serialized)?;
        fs::rename(&temp_path, &self.path)?;

        Ok(())
    }
}
