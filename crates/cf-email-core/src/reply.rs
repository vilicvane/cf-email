use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::cloudflare::types::RoutedEmail;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedMailbox {
    pub address: String,
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReplyPreset {
    pub from_address: String,
    pub to_address: String,
    pub to_name: Option<String>,
    pub subject: String,
    pub in_reply_to: Option<String>,
    pub references: Vec<String>,
}

pub fn parse_mailbox(raw: &str) -> ParsedMailbox {
    let trimmed = raw.trim();

    if let (Some(lt), Some(gt)) = (trimmed.rfind('<'), trimmed.rfind('>'))
        && lt < gt
    {
        let address = trimmed[lt + 1..gt].trim().to_string();
        let name_part = trimmed[..lt].trim().trim_matches('"').trim();
        let name = if name_part.is_empty() {
            None
        } else {
            Some(name_part.to_string())
        };

        return ParsedMailbox { address, name };
    }

    ParsedMailbox {
        address: trimmed.to_string(),
        name: None,
    }
}

pub fn normalize_message_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();

    if trimmed.is_empty() {
        return None;
    }

    let inner = trimmed
        .strip_prefix('<')
        .unwrap_or(trimmed)
        .strip_suffix('>')
        .unwrap_or(trimmed)
        .trim();

    if inner.is_empty() {
        return None;
    }

    Some(format!("<{inner}>"))
}

pub fn normalize_reply_subject(subject: Option<&str>) -> String {
    let trimmed = subject.unwrap_or_default().trim();

    if trimmed.is_empty() {
        return String::new();
    }

    let lower = trimmed.to_ascii_lowercase();

    if lower.starts_with("re:") {
        let rest = trimmed["re:".len()..].trim_start();

        return format!("Re: {rest}");
    }

    if lower.starts_with("re：") {
        let rest = trimmed["re：".len()..].trim_start();

        return format!("Re: {rest}");
    }

    format!("Re: {trimmed}")
}

pub fn build_reply_headers(
    in_reply_to: Option<&str>,
    existing_references: &[String],
) -> HashMap<String, String> {
    let mut headers = HashMap::new();
    let normalized_reply_to = in_reply_to.and_then(normalize_message_id);

    let mut seen = HashSet::new();
    let mut refs = Vec::new();

    for reference in existing_references {
        if let Some(id) = normalize_message_id(reference)
            && seen.insert(id.clone())
        {
            refs.push(id);
        }
    }

    if let Some(ref reply_id) = normalized_reply_to {
        headers.insert("In-Reply-To".to_string(), reply_id.clone());

        if seen.insert(reply_id.clone()) {
            refs.push(reply_id.clone());
        }
    }

    if !refs.is_empty() {
        headers.insert("References".to_string(), refs.join(" "));
    }

    headers
}

pub fn build_reply_preset(email: &RoutedEmail) -> ReplyPreset {
    let original_from = parse_mailbox(email.from.as_deref().unwrap_or_default());
    let original_to = parse_mailbox(email.to.as_deref().unwrap_or_default());
    let in_reply_to = email.message_id.as_deref().and_then(normalize_message_id);
    let references = in_reply_to.clone().into_iter().collect();

    ReplyPreset {
        from_address: original_to.address,
        to_address: original_from.address,
        to_name: original_from.name,
        subject: normalize_reply_subject(email.subject.as_deref()),
        in_reply_to,
        references,
    }
}
