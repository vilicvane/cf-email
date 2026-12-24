use std::collections::HashMap;

use chrono::{Duration, SecondsFormat, Utc};
use serde::de::{self, Deserializer};
use serde::{Deserialize, Serialize};

use crate::cloudflare::CloudflareClient;
use crate::cloudflare::types::{RoutedEmail, RoutedEmailsResponse, ZoneRef};
use crate::error::{CoreError, Result};
use crate::mime_header::decode_rfc2047;
use crate::reply::{normalize_message_id, parse_mailbox};

const EMAIL_ROUTING_ACTIVITY_QUERY: &str = r#"
query EmailRoutingActivity($zoneTag: String!, $filter: EmailRoutingAdaptiveFilter_InputObject, $limit: Int!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      emailRoutingAdaptive(
        filter: $filter
        limit: $limit
        orderBy: [datetime_DESC]
      ) {
        datetime
        id: sessionId
        messageId
        from
        to
        subject
        status
        action
        spf
        dkim
        dmarc
        arc
        errorDetail
        isNDR
        isSpam
        spamThreshold
        spamScore
      }
    }
  }
}
"#;

#[derive(Debug, Serialize)]
struct GraphQlRequest {
    query: &'static str,
    variables: GraphQlVariables,
}

#[derive(Debug, Serialize)]
struct GraphQlVariables {
    #[serde(rename = "zoneTag")]
    zone_tag: String,
    filter: GraphQlTimeFilter,
    limit: u32,
}

#[derive(Debug, Serialize)]
struct GraphQlTimeFilter {
    datetime_geq: String,
    datetime_leq: String,
}

#[derive(Debug, Deserialize)]
struct GraphQlEnvelope {
    #[serde(default)]
    data: Option<GraphQlData>,

    #[serde(default)]
    errors: Option<Vec<GraphQlErrorItem>>,
}

#[derive(Debug, Deserialize)]
struct GraphQlErrorItem {
    message: String,
}

#[derive(Debug, Deserialize)]
struct GraphQlData {
    viewer: Option<GraphQlViewer>,
}

#[derive(Debug, Deserialize)]
struct GraphQlViewer {
    #[serde(default)]
    zones: Vec<GraphQlZone>,
}

#[derive(Debug, Deserialize)]
struct GraphQlZone {
    #[serde(default, rename = "emailRoutingAdaptive")]
    email_routing_adaptive: Vec<RawRoutedEvent>,
}

#[derive(Debug, Deserialize)]
struct RawRoutedEvent {
    #[serde(default)]
    datetime: String,

    #[serde(default)]
    id: Option<String>,

    #[serde(default, rename = "messageId")]
    message_id: Option<String>,

    #[serde(default)]
    from: Option<String>,

    #[serde(default)]
    to: Option<String>,

    #[serde(default)]
    subject: Option<String>,

    #[serde(default)]
    status: Option<String>,

    #[serde(default)]
    action: Option<String>,

    #[serde(default)]
    spf: Option<String>,

    #[serde(default)]
    dkim: Option<String>,

    #[serde(default)]
    dmarc: Option<String>,

    #[serde(default)]
    arc: Option<String>,

    #[serde(default, rename = "errorDetail")]
    error_detail: Option<String>,

    #[serde(default, rename = "isNDR", deserialize_with = "deserialize_opt_bool_or_int")]
    is_ndr: Option<bool>,

    #[serde(default, rename = "isSpam", deserialize_with = "deserialize_opt_bool_or_int")]
    is_spam: Option<bool>,

    #[serde(default, rename = "spamScore")]
    spam_score: Option<f64>,

    #[serde(default, rename = "spamThreshold")]
    spam_threshold: Option<f64>,
}

fn deserialize_opt_bool_or_int<'de, D>(deserializer: D) -> std::result::Result<Option<bool>, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum BoolOrInt {
        Bool(bool),
        Int(i64),
        Uint(u64),
        Str(String),
    }

    match Option::<BoolOrInt>::deserialize(deserializer)? {
        None => Ok(None),
        Some(BoolOrInt::Bool(v)) => Ok(Some(v)),
        Some(BoolOrInt::Int(v)) => Ok(Some(v != 0)),
        Some(BoolOrInt::Uint(v)) => Ok(Some(v != 0)),
        Some(BoolOrInt::Str(s)) => match s.trim().to_ascii_lowercase().as_str() {
            "1" | "true" => Ok(Some(true)),
            "0" | "false" | "" => Ok(Some(false)),
            other => Err(de::Error::custom(format!("unexpected boolean value '{other}'"))),
        },
    }
}

impl CloudflareClient {
    pub async fn list_zone_routed_emails(
        &self,
        zone: &ZoneRef,
        days: u32,
        limit: u32,
    ) -> Result<Vec<RoutedEmail>> {
        let clamped_days = days.clamp(1, 31) as i64;
        let clamped_limit = limit.clamp(1, 500);

        let now = Utc::now();

        // Stay safely inside Cloudflare's 31-day Email Routing Analytics retention window.
        let lookback = Duration::days(clamped_days).min(Duration::days(30) + Duration::hours(23));
        let start = now - lookback;
        let end = now + Duration::minutes(1);

        let payload = GraphQlRequest {
            query: EMAIL_ROUTING_ACTIVITY_QUERY,
            variables: GraphQlVariables {
                zone_tag: zone.id.clone(),
                filter: GraphQlTimeFilter {
                    datetime_geq: start.to_rfc3339_opts(SecondsFormat::Secs, true),
                    datetime_leq: end.to_rfc3339_opts(SecondsFormat::Secs, true),
                },
                limit: clamped_limit,
            },
        };

        let response = self
            .http()
            .post(self.url("/graphql"))
            .json(&payload)
            .send()
            .await?;

        let status = response.status().as_u16();
        let body = response.text().await?;

        if !(200..300).contains(&status) {
            return Err(CoreError::cloudflare_api(status, vec![body]));
        }

        let parsed: GraphQlEnvelope = serde_json::from_str(&body)?;

        if let Some(errors) = parsed.errors
            && !errors.is_empty()
        {
            let messages = errors.into_iter().map(|e| e.message).collect();

            return Err(CoreError::graphql(messages));
        }

        let raw_events: Vec<RoutedEmail> = parsed
            .data
            .and_then(|d| d.viewer)
            .map(|v| v.zones)
            .unwrap_or_default()
            .into_iter()
            .flat_map(|z| z.email_routing_adaptive)
            .map(|ev| {
                let decoded_from = ev.from.map(|s| decode_rfc2047(&s));
                let decoded_to = ev.to.map(|s| clean_routed_to(&decode_rfc2047(&s)));
                let decoded_subject = ev.subject.map(|s| decode_rfc2047(&s));
                let stage_label = format_stage_label(ev.status.as_deref(), ev.action.as_deref());

                RoutedEmail {
                    session_id: ev.id,
                    zone_id: zone.id.clone(),
                    zone_name: zone.name.clone(),
                    datetime: ev.datetime,
                    message_id: ev.message_id,
                    from: decoded_from,
                    to: decoded_to,
                    subject: decoded_subject,
                    status: ev.status,
                    action: ev.action,
                    spf: ev.spf,
                    dkim: ev.dkim,
                    dmarc: ev.dmarc,
                    arc: ev.arc,
                    error_detail: ev.error_detail,
                    is_ndr: ev.is_ndr,
                    is_spam: ev.is_spam,
                    spam_score: ev.spam_score,
                    spam_threshold: ev.spam_threshold,
                    merged_stages: stage_label.into_iter().collect(),
                }
            })
            .collect();

        Ok(merge_duplicate_routed_events(raw_events))
    }

    pub async fn list_recent_routed_emails(
        &self,
        zones: &[ZoneRef],
        days: u32,
        limit_per_zone: u32,
    ) -> Result<RoutedEmailsResponse> {
        if zones.is_empty() {
            return Ok(RoutedEmailsResponse {
                emails: Vec::new(),
                warnings: Vec::new(),
            });
        }

        let mut handles = tokio::task::JoinSet::new();

        for zone in zones.iter().cloned() {
            let client = self.clone();

            handles.spawn(async move {
                let res = client
                    .list_zone_routed_emails(&zone, days, limit_per_zone)
                    .await;

                (zone, res)
            });
        }

        let mut emails = Vec::new();
        let mut warnings = Vec::new();

        while let Some(joined) = handles.join_next().await {
            if let Ok((zone, res)) = joined {
                match res {
                    Ok(mut zone_emails) => emails.append(&mut zone_emails),
                    Err(err) => warnings.push(format!("{}: {err}", zone.name)),
                }
            }
        }

        emails.sort_by(|a, b| b.datetime.cmp(&a.datetime));

        Ok(RoutedEmailsResponse { emails, warnings })
    }
}

fn clean_routed_to(raw: &str) -> String {
    let trimmed = raw.trim();
    let parsed = parse_mailbox(trimmed);

    if parsed.address.is_empty() {
        return trimmed.to_string();
    }

    match parsed.name.as_deref() {
        Some(name) if name.eq_ignore_ascii_case(&parsed.address) => parsed.address,
        _ => trimmed.to_string(),
    }
}

fn format_stage_label(status: Option<&str>, action: Option<&str>) -> Option<String> {
    let status = status.map(str::trim).filter(|s| !s.is_empty());
    let action = action
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("unknown"));

    match (status, action) {
        (Some(s), Some(a)) if !s.eq_ignore_ascii_case(a) => Some(format!("{s} ({a})")),
        (Some(s), _) => Some(s.to_string()),
        (None, Some(a)) => Some(a.to_string()),
        (None, None) => None,
    }
}

fn status_rank(email: &RoutedEmail) -> u8 {
    let status = email.status.as_deref().unwrap_or_default().to_ascii_lowercase();
    let action = email.action.as_deref().unwrap_or_default().to_ascii_lowercase();

    if status.contains("deliver") || status.contains("forward") || action.contains("forward") {
        3
    } else if status.contains("queue") || status.contains("handl") {
        2
    } else if status.contains("drop") || status.contains("reject") || status.contains("fail") {
        1
    } else {
        0
    }
}

fn is_meaningful_auth(val: Option<&str>) -> bool {
    matches!(
        val.map(str::trim).map(str::to_ascii_lowercase).as_deref(),
        Some(s) if !s.is_empty() && s != "none" && s != "unknown"
    )
}

fn pick_auth(primary: Option<String>, secondary: Option<String>) -> Option<String> {
    if is_meaningful_auth(primary.as_deref()) {
        primary
    } else if is_meaningful_auth(secondary.as_deref()) {
        secondary
    } else {
        primary.or(secondary)
    }
}

fn pick_preferred_from(a: Option<String>, b: Option<String>) -> Option<String> {
    match (a, b) {
        (Some(x), Some(y)) => {
            let px = parse_mailbox(&x);
            let py = parse_mailbox(&y);

            match (px.name.is_some(), py.name.is_some()) {
                (true, false) => Some(x),
                (false, true) => Some(y),
                _ => {
                    // Prefer the cleaner form without extra outer quotes around an ASCII name.
                    if x.starts_with('"') && !y.starts_with('"') {
                        Some(y)
                    } else {
                        Some(x)
                    }
                }
            }
        }
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (None, None) => None,
    }
}

fn pick_preferred_to(a: Option<String>, b: Option<String>) -> Option<String> {
    match (a, b) {
        (Some(x), Some(y)) => {
            if x.len() <= y.len() {
                Some(x)
            } else {
                Some(y)
            }
        }
        (Some(x), None) => Some(x),
        (None, Some(y)) => Some(y),
        (None, None) => None,
    }
}

fn dedup_key(email: &RoutedEmail) -> Option<(String, String, String)> {
    let identity = email
        .message_id
        .as_deref()
        .and_then(normalize_message_id)
        .or_else(|| {
            email
                .session_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|s| format!("session:{s}"))
        })?;

    let to_addr = email
        .to
        .as_deref()
        .map(|s| parse_mailbox(s).address.to_ascii_lowercase())
        .unwrap_or_default();

    Some((email.zone_id.clone(), identity, to_addr))
}

/// Merges multi-stage Cloudflare Email Routing events (such as an Email Worker ingress
/// event logged as `dropped` paired with its `message.forward()` `delivered` event) into
/// a single deduplicated entry per email.
pub fn merge_duplicate_routed_events(events: Vec<RoutedEmail>) -> Vec<RoutedEmail> {
    let mut index_by_key: HashMap<(String, String, String), usize> = HashMap::new();
    let mut merged: Vec<RoutedEmail> = Vec::with_capacity(events.len());

    for event in events {
        let Some(key) = dedup_key(&event) else {
            merged.push(event);
            continue;
        };

        if let Some(&idx) = index_by_key.get(&key) {
            let existing = &mut merged[idx];
            merge_into(existing, event);
        } else {
            index_by_key.insert(key, merged.len());
            merged.push(event);
        }
    }

    merged.sort_by(|a, b| b.datetime.cmp(&a.datetime));

    merged
}

fn merge_into(existing: &mut RoutedEmail, incoming: RoutedEmail) {
    let (mut primary, secondary) = if status_rank(&incoming) > status_rank(existing)
        || (status_rank(&incoming) == status_rank(existing) && incoming.datetime > existing.datetime)
    {
        (incoming, existing.clone())
    } else {
        (existing.clone(), incoming)
    };

    let mut stages = Vec::new();
    let mut chronological = [
        (secondary.datetime.clone(), secondary.merged_stages),
        (
            primary.datetime.clone(),
            std::mem::take(&mut primary.merged_stages),
        ),
    ];
    chronological.sort_by(|a, b| a.0.cmp(&b.0));

    for (_, list) in chronological {
        for stage in list {
            if stages.last().map(String::as_str) != Some(stage.as_str()) {
                stages.push(stage);
            }
        }
    }

    primary.session_id = primary.session_id.or(secondary.session_id);
    primary.message_id = primary.message_id.or(secondary.message_id);

    if secondary.datetime > primary.datetime {
        primary.datetime = secondary.datetime;
    }

    primary.from = pick_preferred_from(primary.from, secondary.from);
    primary.to = pick_preferred_to(primary.to, secondary.to);

    if primary.subject.as_deref().map(str::trim).unwrap_or_default().is_empty() {
        primary.subject = secondary.subject;
    }

    primary.spf = pick_auth(primary.spf, secondary.spf);
    primary.dkim = pick_auth(primary.dkim, secondary.dkim);
    primary.dmarc = pick_auth(primary.dmarc, secondary.dmarc);
    primary.arc = pick_auth(primary.arc, secondary.arc);

    if status_rank(&primary) >= 3 {
        primary.error_detail = None;
    } else {
        primary.error_detail = primary.error_detail.or(secondary.error_detail);
    }

    primary.is_ndr = match (primary.is_ndr, secondary.is_ndr) {
        (Some(true), _) | (_, Some(true)) => Some(true),
        (a, b) => a.or(b),
    };

    primary.is_spam = match (primary.is_spam, secondary.is_spam) {
        (Some(true), _) | (_, Some(true)) => Some(true),
        (a, b) => a.or(b),
    };

    primary.spam_score = match (primary.spam_score, secondary.spam_score) {
        (Some(a), Some(b)) => Some(a.max(b)),
        (a, b) => a.or(b),
    };

    primary.spam_threshold = match (primary.spam_threshold, secondary.spam_threshold) {
        (Some(a), Some(b)) if a > 0.0 => Some(a.max(b)),
        (Some(_), Some(b)) if b > 0.0 => Some(b),
        (a, b) => a.or(b),
    };

    primary.merged_stages = stages;
    *existing = primary;
}
