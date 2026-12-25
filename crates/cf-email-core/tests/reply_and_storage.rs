use cf_email_core::cloudflare::types::{EmailAddress, RoutedEmail, SendEmailResult};
use cf_email_core::mime_header::decode_rfc2047;
use cf_email_core::reply::{
    build_reply_headers, build_reply_preset, normalize_message_id, normalize_reply_subject,
    parse_mailbox,
};
use cf_email_core::{
    AppConfig, ConfigStore, SendProvider, SentHistoryStore, SentMailRecord, SmtpConfig,
    SmtpSecurity,
};
use tempfile::tempdir;

#[test]
fn decode_rfc2047_decodes_utf8_base64_quoted_printable_and_adjacent_words() {
    assert_eq!(
        decode_rfc2047("=?utf-8?B?6L2s5Y+ROiDpobnnm67lkajmiqU=?="),
        "转发: 项目周报"
    );

    assert_eq!(
        decode_rfc2047("=?utf-8?B?5byg5LiJ?= <alice@remote.org>"),
        "张三 <alice@remote.org>"
    );

    // Adjacent encoded-words separated by whitespace must join without spurious spaces.
    assert_eq!(
        decode_rfc2047("=?UTF-8?B?5L2g5aW9?= =?UTF-8?B?5LiW55WM?="),
        "你好世界"
    );

    // Q-encoding with underscores -> spaces and hex bytes.
    assert_eq!(
        decode_rfc2047("=?utf-8?Q?Hello_World_=E2=9C=93?="),
        "Hello World ✓"
    );

    // Malformed tokens remain intact without panicking.
    assert_eq!(decode_rfc2047("plain =?bad subject"), "plain =?bad subject");
}

#[test]
fn parse_mailbox_handles_named_quoted_and_bare_addresses() {
    let named = parse_mailbox(r#""Alice, Corp" <alice@example.com>"#);
    assert_eq!(named.address, "alice@example.com");
    assert_eq!(named.name.as_deref(), Some("Alice, Corp"));

    let angle = parse_mailbox("<bob@example.com>");
    assert_eq!(angle.address, "bob@example.com");
    assert_eq!(angle.name, None);

    let bare = parse_mailbox("  carol@example.com  ");
    assert_eq!(bare.address, "carol@example.com");
    assert_eq!(bare.name, None);
}

#[test]
fn reply_subject_and_threading_headers_normalize_cleanly() {
    assert_eq!(normalize_reply_subject(Some("Invoice #42")), "Re: Invoice #42");
    assert_eq!(normalize_reply_subject(Some("RE: Invoice #42")), "Re: Invoice #42");
    assert_eq!(normalize_reply_subject(Some("Re：中文主题")), "Re: 中文主题");
    assert_eq!(normalize_reply_subject(Some("   ")), "");

    assert_eq!(
        normalize_message_id("abc@mail.example"),
        Some("<abc@mail.example>".to_string())
    );
    assert_eq!(
        normalize_message_id(" <abc@mail.example> "),
        Some("<abc@mail.example>".to_string())
    );

    let headers = build_reply_headers(
        Some("msg-2@example.com"),
        &[
            "<msg-1@example.com>".to_string(),
            "msg-2@example.com".to_string(),
        ],
    );

    assert_eq!(
        headers.get("In-Reply-To").map(String::as_str),
        Some("<msg-2@example.com>")
    );
    assert_eq!(
        headers.get("References").map(String::as_str),
        Some("<msg-1@example.com> <msg-2@example.com>")
    );
}

#[test]
fn build_reply_preset_swaps_from_and_to_using_routed_recipient() {
    let routed = RoutedEmail {
        session_id: Some("sess-1".to_string()),
        zone_id: "z1".to_string(),
        zone_name: "example.com".to_string(),
        datetime: "2026-12-24T12:00:00Z".to_string(),
        message_id: Some("orig-42@external.org".to_string()),
        from: Some("External Sender <sender@external.org>".to_string()),
        to: Some("billing@example.com".to_string()),
        subject: Some("Order Confirmation".to_string()),
        status: Some("delivered".to_string()),
        action: Some("forward".to_string()),
        spf: Some("pass".to_string()),
        dkim: Some("pass".to_string()),
        dmarc: Some("pass".to_string()),
        arc: None,
        error_detail: None,
        is_ndr: Some(false),
        is_spam: Some(false),
        spam_score: None,
        spam_threshold: None,
        merged_stages: vec!["delivered (forward)".to_string()],
    };

    let preset = build_reply_preset(&routed);

    assert_eq!(preset.from_address, "billing@example.com");
    assert_eq!(preset.to_address, "sender@external.org");
    assert_eq!(preset.to_name.as_deref(), Some("External Sender"));
    assert_eq!(preset.subject, "Re: Order Confirmation");
    assert_eq!(preset.in_reply_to.as_deref(), Some("<orig-42@external.org>"));
    assert_eq!(preset.references, vec!["<orig-42@external.org>"]);
}

#[test]
fn config_and_sent_history_stores_persist_round_trip() {
    let dir = tempdir().unwrap();
    let config_store = ConfigStore::new(dir.path());

    let cfg = AppConfig {
        send_provider: SendProvider::Smtp,
        smtp: SmtpConfig {
            host: "smtp.example.com".to_string(),
            port: 465,
            security: SmtpSecurity::Tls,
            username: "mailer@example.com".to_string(),
        },
        account_id_override: Some("acc-999".to_string()),
        default_sender_name: Some("Alex".to_string()),
        default_from_address: Some("hi@example.com".to_string()),
        enabled_zone_ids: vec!["z1".to_string()],
        default_days: 14,
        auto_refresh_seconds: 15,
        notify_on_new_mail: true,
        cached_discovery: None,
    };

    config_store.save(&cfg).unwrap();
    let loaded = config_store.load().unwrap();

    assert_eq!(loaded, cfg);
    assert_eq!(loaded.effective_account_id().as_deref(), Some("acc-999"));

    let history_store = SentHistoryStore::new(dir.path());

    let record = SentMailRecord::new(
        EmailAddress::named("hi@example.com", "Alex"),
        vec![EmailAddress::bare("friend@remote.org")],
        vec![],
        vec![],
        None,
        "Hello".to_string(),
        "Hi there!".to_string(),
        Some("<p>Hi there!</p>".to_string()),
        vec!["spec.pdf".to_string()],
        1,
        Some("<prev@remote.org>".to_string()),
        vec!["<prev@remote.org>".to_string()],
        SendEmailResult {
            message_id: "<new@example.com>".to_string(),
            delivered: vec!["friend@remote.org".to_string()],
            queued: vec![],
            permanent_bounces: vec![],
            suppressed_recipients: vec![],
        },
    );

    let record_id = record.id.clone();
    let after_append = history_store.append(record).unwrap();

    assert_eq!(after_append.len(), 1);
    assert_eq!(history_store.list().unwrap().len(), 1);

    let after_delete = history_store.delete(&record_id).unwrap();
    assert!(after_delete.is_empty());
}
