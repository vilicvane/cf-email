use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::cloudflare::types::{EmailAddress, SendEmailResult};
use crate::error::Result;

const MAX_HISTORY_RECORDS: usize = 500;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SentMailRecord {
    pub id: String,
    pub sent_at: DateTime<Utc>,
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
    pub html: Option<String>,

    #[serde(default)]
    pub attachment_names: Vec<String>,

    #[serde(default)]
    pub inline_image_count: usize,

    #[serde(default)]
    pub in_reply_to: Option<String>,

    #[serde(default)]
    pub references: Vec<String>,

    pub result: SendEmailResult,
}

impl SentMailRecord {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        from: EmailAddress,
        to: Vec<EmailAddress>,
        cc: Vec<EmailAddress>,
        bcc: Vec<EmailAddress>,
        reply_to: Option<EmailAddress>,
        subject: String,
        markdown: String,
        html: Option<String>,
        attachment_names: Vec<String>,
        inline_image_count: usize,
        in_reply_to: Option<String>,
        references: Vec<String>,
        result: SendEmailResult,
    ) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            sent_at: Utc::now(),
            from,
            to,
            cc,
            bcc,
            reply_to,
            subject,
            markdown,
            html,
            attachment_names,
            inline_image_count,
            in_reply_to,
            references,
            result,
        }
    }
}

#[derive(Debug, Clone)]
pub struct SentHistoryStore {
    path: PathBuf,
}

impl SentHistoryStore {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        Self {
            path: dir.as_ref().join("sent_history.json"),
        }
    }

    pub fn list(&self) -> Result<Vec<SentMailRecord>> {
        if !self.path.exists() {
            return Ok(Vec::new());
        }

        let content = fs::read_to_string(&self.path)?;
        let records = serde_json::from_str(&content)?;

        Ok(records)
    }

    pub fn append(&self, record: SentMailRecord) -> Result<Vec<SentMailRecord>> {
        let mut records = self.list()?;
        records.insert(0, record);
        records.truncate(MAX_HISTORY_RECORDS);

        self.write_all(&records)?;

        Ok(records)
    }

    pub fn delete(&self, id: &str) -> Result<Vec<SentMailRecord>> {
        let mut records = self.list()?;
        records.retain(|item| item.id != id);

        self.write_all(&records)?;

        Ok(records)
    }

    fn write_all(&self, records: &[SentMailRecord]) -> Result<()> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)?;
        }

        let serialized = serde_json::to_string_pretty(records)?;
        let temp_path = self.path.with_extension("json.tmp");

        fs::write(&temp_path, serialized)?;
        fs::rename(&temp_path, &self.path)?;

        Ok(())
    }
}
