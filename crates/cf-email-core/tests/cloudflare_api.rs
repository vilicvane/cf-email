use std::collections::HashMap;

use cf_email_core::CloudflareClient;
use cf_email_core::cloudflare::sending::{MAX_MESSAGE_BYTES, validate_send_request};
use cf_email_core::cloudflare::types::{
    AttachmentDisposition, AttachmentInput, EmailAddress, SendEmailRequest, ZoneRef,
};
use serde_json::json;
use wiremock::matchers::{body_partial_json, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

#[tokio::test]
async fn send_email_serializes_exact_cloudflare_schema_with_inline_and_reply_headers() {
    let server = MockServer::start().await;

    Mock::given(method("POST"))
        .and(path("/accounts/acc-123/email/sending/send"))
        .and(header("authorization", "Bearer test-token"))
        .and(body_partial_json(json!({
            "from": {
                "address": "me@example.com",
                "name": "Alice"
            },
            "to": ["bob@remote.org"],
            "subject": "Re: Quarterly Update",
            "headers": {
                "In-Reply-To": "<orig-1@remote.org>",
                "References": "<root-0@remote.org> <orig-1@remote.org>"
            },
            "attachments": [
                {
                    "content": "SGVsbG8=",
                    "disposition": "attachment",
                    "filename": "notes.txt",
                    "type": "text/plain"
                },
                {
                    "content": "iVBORw0KGgo=",
                    "disposition": "inline",
                    "filename": "chart.png",
                    "type": "image/png",
                    "content_id": "img-chart"
                }
            ]
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true,
            "errors": [],
            "messages": [],
            "result": {
                "message_id": "<sent-99@example.com>",
                "delivered": ["bob@remote.org"],
                "queued": [],
                "permanent_bounces": [],
                "suppressed_recipients": []
            }
        })))
        .expect(1)
        .mount(&server)
        .await;

    let client = CloudflareClient::with_base_url("test-token", server.uri()).unwrap();

    let req = SendEmailRequest {
        account_id: "acc-123".to_string(),
        from: EmailAddress::named("me@example.com", "Alice"),
        to: vec![EmailAddress::bare("bob@remote.org")],
        cc: vec![],
        bcc: vec![],
        reply_to: None,
        subject: "Re: Quarterly Update".to_string(),
        text: Some("See chart attached.".to_string()),
        html: Some("<p>See chart:</p><img src=\"cid:img-chart\" />".to_string()),
        attachments: vec![
            AttachmentInput {
                filename: "notes.txt".to_string(),
                mime_type: "text/plain".to_string(),
                data_base64: "SGVsbG8=".to_string(),
                disposition: AttachmentDisposition::Attachment,
                content_id: None,
            },
            AttachmentInput {
                filename: "chart.png".to_string(),
                mime_type: "image/png".to_string(),
                data_base64: "iVBORw0KGgo=".to_string(),
                disposition: AttachmentDisposition::Inline,
                content_id: Some("img-chart".to_string()),
            },
        ],
        in_reply_to: Some("orig-1@remote.org".to_string()),
        references: vec!["<root-0@remote.org>".to_string()],
        extra_headers: HashMap::new(),
    };

    let result = client.send_email(&req).await.unwrap();

    assert_eq!(result.message_id, "<sent-99@example.com>");
    assert_eq!(result.delivered, vec!["bob@remote.org"]);
}

#[tokio::test]
async fn send_email_surfaces_cloudflare_error_messages() {
    let server = MockServer::start().await;

    Mock::given(method("POST"))
        .and(path("/accounts/acc-123/email/sending/send"))
        .respond_with(ResponseTemplate::new(403).set_body_json(json!({
            "success": false,
            "errors": [
                { "code": 10000, "message": "Authentication error" }
            ],
            "messages": [],
            "result": null
        })))
        .mount(&server)
        .await;

    let client = CloudflareClient::with_base_url("bad-token", server.uri()).unwrap();

    let req = SendEmailRequest {
        account_id: "acc-123".to_string(),
        from: EmailAddress::bare("me@example.com"),
        to: vec![EmailAddress::bare("bob@remote.org")],
        cc: vec![],
        bcc: vec![],
        reply_to: None,
        subject: "Test".to_string(),
        text: Some("Hello".to_string()),
        html: None,
        attachments: vec![],
        in_reply_to: None,
        references: vec![],
        extra_headers: HashMap::new(),
    };

    let err = client.send_email(&req).await.unwrap_err().to_string();

    assert!(err.contains("403"));
    assert!(err.contains("Authentication error"));
}

#[tokio::test]
async fn discover_account_merges_zones_rules_and_sending_subdomains() {
    let server = MockServer::start().await;

    Mock::given(method("GET"))
        .and(path("/zones"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true,
            "errors": [],
            "result": [
                {
                    "id": "zone-1",
                    "name": "example.com",
                    "status": "active",
                    "account": { "id": "acc-123", "name": "Personal" }
                }
            ],
            "result_info": { "page": 1, "total_pages": 1 }
        })))
        .mount(&server)
        .await;

    Mock::given(method("GET"))
        .and(path("/zones/zone-1/email/routing/rules"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true,
            "errors": [],
            "result": [
                {
                    "id": "rule-1",
                    "enabled": true,
                    "matchers": [{ "type": "literal", "field": "to", "value": "hi@example.com" }],
                    "actions": [{ "type": "forward", "value": ["dest@gmail.com"] }]
                }
            ],
            "result_info": { "page": 1, "total_pages": 1 }
        })))
        .mount(&server)
        .await;

    Mock::given(method("GET"))
        .and(path("/zones/zone-1/email/routing/rules/catch_all"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true,
            "errors": [],
            "result": { "enabled": true }
        })))
        .mount(&server)
        .await;

    Mock::given(method("GET"))
        .and(path("/zones/zone-1/email/sending/subdomains"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true,
            "errors": [],
            "result": [
                {
                    "tag": "sub-1",
                    "name": "example.com",
                    "enabled": true,
                    "return_path_domain": "cf-bounce.example.com"
                }
            ]
        })))
        .mount(&server)
        .await;

    let client = CloudflareClient::with_base_url("token", server.uri()).unwrap();
    let discovery = client.discover_account().await.unwrap();

    assert_eq!(discovery.account_id.as_deref(), Some("acc-123"));
    assert_eq!(discovery.zones.len(), 1);
    assert_eq!(discovery.zones[0].routing_addresses.len(), 1);
    assert_eq!(discovery.zones[0].routing_addresses[0].address, "hi@example.com");
    assert_eq!(discovery.zones[0].catch_all_enabled, Some(true));
    assert_eq!(discovery.zones[0].sending_subdomains[0].name, "example.com");
}

#[tokio::test]
async fn list_recent_routed_emails_merges_and_sorts_across_zones() {
    let server = MockServer::start().await;

    Mock::given(method("POST"))
        .and(path("/graphql"))
        .and(body_partial_json(json!({ "variables": { "zoneTag": "z1" } })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": {
                "viewer": {
                    "zones": [{
                        "emailRoutingAdaptive": [{
                            "datetime": "2026-12-24T10:00:00Z",
                            "id": "s1",
                            "messageId": "<m1@sender.org>",
                            "from": "alice@sender.org",
                            "to": "hi@one.example",
                            "subject": "Older mail",
                            "status": "delivered",
                            "action": "forward",
                            "spf": "pass",
                            "dkim": "pass",
                            "dmarc": "pass",
                            "isNDR": 0,
                            "isSpam": 0,
                            "spamScore": 1,
                            "spamThreshold": 5
                        }]
                    }]
                }
            }
        })))
        .mount(&server)
        .await;

    Mock::given(method("POST"))
        .and(path("/graphql"))
        .and(body_partial_json(json!({ "variables": { "zoneTag": "z2" } })))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": {
                "viewer": {
                    "zones": [{
                        "emailRoutingAdaptive": [{
                            "datetime": "2026-12-24T12:30:00Z",
                            "id": "s2",
                            "messageId": "<m2@sender.org>",
                            "from": "bob@sender.org",
                            "to": "support@two.example",
                            "subject": "Newer mail",
                            "status": "delivered",
                            "action": "forward",
                            "isNDR": 0,
                            "isSpam": 1
                        }]
                    }]
                }
            }
        })))
        .mount(&server)
        .await;

    let client = CloudflareClient::with_base_url("token", server.uri()).unwrap();

    let response = client
        .list_recent_routed_emails(
            &[
                ZoneRef {
                    id: "z1".to_string(),
                    name: "one.example".to_string(),
                },
                ZoneRef {
                    id: "z2".to_string(),
                    name: "two.example".to_string(),
                },
            ],
            7,
            50,
        )
        .await
        .unwrap();

    assert!(response.warnings.is_empty());
    assert_eq!(response.emails.len(), 2);
    assert_eq!(response.emails[0].subject.as_deref(), Some("Newer mail"));
    assert_eq!(response.emails[0].is_spam, Some(true));
    assert_eq!(response.emails[0].is_ndr, Some(false));
    assert_eq!(response.emails[1].subject.as_deref(), Some("Older mail"));
    assert_eq!(response.emails[1].is_spam, Some(false));
}

#[tokio::test]
async fn list_zone_routed_emails_merges_worker_dropped_and_delivered_pairs_and_decodes_rfc2047() {
    let server = MockServer::start().await;

    Mock::given(method("POST"))
        .and(path("/graphql"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": {
                "viewer": {
                    "zones": [{
                        "emailRoutingAdaptive": [
                            {
                                "datetime": "2026-12-24T11:02:41Z",
                                "id": "sess-pair",
                                "messageId": "<pair@remote.org>",
                                "from": "\"张三\" <alice@remote.org>",
                                "to": "\"inbox@example.com\" <inbox@example.com>",
                                "subject": "=?utf-8?B?6L2s5Y+ROiDpobnnm67lkajmiqU=?=",
                                "status": "delivered",
                                "action": "unknown",
                                "spf": "none",
                                "dkim": "none",
                                "dmarc": "none",
                                "arc": "pass",
                                "isNDR": 0,
                                "isSpam": 0
                            },
                            {
                                "datetime": "2026-12-24T11:02:40Z",
                                "id": "sess-pair",
                                "messageId": "<pair@remote.org>",
                                "from": "=?utf-8?B?5byg5LiJ?= <alice@remote.org>",
                                "to": "inbox@example.com",
                                "subject": "转发: 项目周报",
                                "status": "dropped",
                                "action": "worker",
                                "spf": "pass",
                                "dkim": "pass",
                                "dmarc": "pass",
                                "arc": "none",
                                "isNDR": 0,
                                "isSpam": 0
                            }
                        ]
                    }]
                }
            }
        })))
        .mount(&server)
        .await;

    let client = CloudflareClient::with_base_url("token", server.uri()).unwrap();

    let emails = client
        .list_zone_routed_emails(
            &ZoneRef {
                id: "z-example".to_string(),
                name: "example.com".to_string(),
            },
            7,
            50,
        )
        .await
        .unwrap();

    assert_eq!(emails.len(), 1);

    let item = &emails[0];
    assert_eq!(item.status.as_deref(), Some("delivered"));
    assert_eq!(item.subject.as_deref(), Some("转发: 项目周报"));
    assert_eq!(item.from.as_deref(), Some("张三 <alice@remote.org>"));
    assert_eq!(item.to.as_deref(), Some("inbox@example.com"));
    assert_eq!(item.spf.as_deref(), Some("pass"));
    assert_eq!(item.dkim.as_deref(), Some("pass"));
    assert_eq!(item.dmarc.as_deref(), Some("pass"));
    assert_eq!(item.arc.as_deref(), Some("pass"));
    assert_eq!(item.merged_stages, vec!["dropped (worker)", "delivered"]);
}

#[test]
fn validate_send_request_rejects_invalid_inline_and_oversize_payload() {
    let base = SendEmailRequest {
        account_id: "acc-123".to_string(),
        from: EmailAddress::bare("me@example.com"),
        to: vec![EmailAddress::bare("bob@remote.org")],
        cc: vec![],
        bcc: vec![],
        reply_to: None,
        subject: "Test".to_string(),
        text: Some("Hello".to_string()),
        html: None,
        attachments: vec![],
        in_reply_to: None,
        references: vec![],
        extra_headers: HashMap::new(),
    };

    assert!(validate_send_request(&base).is_ok());

    let mut missing_cid = base.clone();
    missing_cid.attachments.push(AttachmentInput {
        filename: "pic.png".to_string(),
        mime_type: "image/png".to_string(),
        data_base64: "AAAA".to_string(),
        disposition: AttachmentDisposition::Inline,
        content_id: None,
    });

    assert!(validate_send_request(&missing_cid).is_err());

    let mut huge = base;
    huge.attachments.push(AttachmentInput {
        filename: "huge.bin".to_string(),
        mime_type: "application/octet-stream".to_string(),
        data_base64: "A".repeat(MAX_MESSAGE_BYTES + 1),
        disposition: AttachmentDisposition::Attachment,
        content_id: None,
    });

    assert!(validate_send_request(&huge).is_err());
}
