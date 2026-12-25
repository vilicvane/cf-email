pub mod cloudflare;
pub mod config;
pub mod error;
pub mod history;
pub mod mime_header;
pub mod reply;
pub mod smtp;

pub use cloudflare::CloudflareClient;
pub use config::{AppConfig, ConfigStore, SendProvider, SmtpConfig, SmtpSecurity};
pub use error::{CoreError, Result};
pub use history::{SentHistoryStore, SentMailRecord};
pub use smtp::SmtpClient;
