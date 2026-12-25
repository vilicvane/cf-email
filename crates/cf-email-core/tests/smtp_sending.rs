use std::collections::HashMap;

use cf_email_core::cloudflare::types::{
    AttachmentDisposition, AttachmentInput, EmailAddress, SendEmailRequest,
};
use cf_email_core::smtp::build_mime_message;
use cf_email_core::{SmtpClient, SmtpConfig, SmtpSecurity};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

#[test]
fn build_mime_message_includes_reply_headers_inline_cid_and_attachments() {
    let req = SendEmailRequest {
        account_id: String::new(),
        from: EmailAddress::named("hi@example.com", "Alex"),
        to: vec![EmailAddress::named("bob@remote.org", "Bob")],
        cc: vec![EmailAddress::bare("cc@remote.org")],
        bcc: vec![EmailAddress::bare("bcc@remote.org")],
        reply_to: Some(EmailAddress::bare("reply@example.com")),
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

    let (message, message_id) = build_mime_message(&req).unwrap();
    let formatted = String::from_utf8(message.formatted()).unwrap();

    assert!(message_id.starts_with('<') && message_id.ends_with("@example.com>"));
    assert!(formatted.contains("From: Alex <hi@example.com>"));
    assert!(formatted.contains("To: Bob <bob@remote.org>"));
    assert!(formatted.contains("Cc: cc@remote.org"));
    assert!(formatted.contains("Reply-To: reply@example.com"));
    assert!(formatted.contains("In-Reply-To: <orig-1@remote.org>"));
    assert!(formatted.contains("References: <root-0@remote.org> <orig-1@remote.org>"));
    assert!(formatted.contains("multipart/mixed"));
    assert!(formatted.contains("multipart/alternative"));
    assert!(formatted.contains("multipart/related"));
    assert!(formatted.contains("Content-ID: <img-chart>"));
    assert!(formatted.contains("filename=\"notes.txt\""));
    assert!(formatted.contains("filename=\"chart.png\""));
}

async fn spawn_mock_smtp_server() -> (u16, tokio::task::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();

    let handle = tokio::spawn(async move {
        let (stream, _) = listener.accept().await.unwrap();
        let (read_half, mut write_half) = stream.into_split();
        let mut reader = BufReader::new(read_half);
        let mut commands = Vec::new();

        write_half
            .write_all(b"220 mock.smtp.local ESMTP ready\r\n")
            .await
            .unwrap();

        let mut line = String::new();
        let mut in_data = false;

        loop {
            line.clear();
            let n = reader.read_line(&mut line).await.unwrap();

            if n == 0 {
                break;
            }

            if in_data {
                if line == ".\r\n" {
                    in_data = false;
                    write_half.write_all(b"250 OK queued\r\n").await.unwrap();
                }

                continue;
            }

            let trimmed = line.trim_end_matches(['\r', '\n']).to_string();
            let upper = trimmed.to_ascii_uppercase();
            commands.push(trimmed);

            if upper.starts_with("EHLO ") || upper.starts_with("HELO ") {
                write_half
                    .write_all(b"250-mock.smtp.local\r\n250 AUTH PLAIN LOGIN\r\n")
                    .await
                    .unwrap();
            } else if upper.starts_with("AUTH ") {
                write_half
                    .write_all(b"235 Authentication successful\r\n")
                    .await
                    .unwrap();
            } else if upper.starts_with("MAIL FROM:") || upper.starts_with("RCPT TO:") {
                write_half.write_all(b"250 OK\r\n").await.unwrap();
            } else if upper == "DATA" {
                in_data = true;
                write_half
                    .write_all(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                    .await
                    .unwrap();
            } else if upper == "NOOP" {
                write_half.write_all(b"250 OK\r\n").await.unwrap();
            } else if upper == "QUIT" {
                write_half.write_all(b"221 Bye\r\n").await.unwrap();
                break;
            } else {
                write_half.write_all(b"250 OK\r\n").await.unwrap();
            }
        }

        commands
    });

    (port, handle)
}

#[tokio::test]
async fn smtp_client_sends_email_and_tests_connection_against_local_server() {
    let (port, server_handle) = spawn_mock_smtp_server().await;

    let client = SmtpClient::new(
        SmtpConfig {
            host: "127.0.0.1".to_string(),
            port,
            security: SmtpSecurity::None,
            username: "mailer".to_string(),
        },
        Some("secret-pass".to_string()),
    )
    .unwrap();

    let req = SendEmailRequest {
        account_id: String::new(),
        from: EmailAddress::bare("hi@example.com"),
        to: vec![EmailAddress::bare("bob@remote.org")],
        cc: vec![],
        bcc: vec![EmailAddress::bare("hidden@remote.org")],
        reply_to: None,
        subject: "SMTP Test".to_string(),
        text: Some("Hello over SMTP".to_string()),
        html: Some("<p>Hello over SMTP</p>".to_string()),
        attachments: vec![],
        in_reply_to: None,
        references: vec![],
        extra_headers: HashMap::new(),
    };

    let result = client.send_email(&req).await.unwrap();
    let seen_commands = server_handle.await.unwrap();

    assert_eq!(result.delivered, vec!["bob@remote.org", "hidden@remote.org"]);
    assert!(result.message_id.ends_with("@example.com>"));
    assert!(seen_commands.iter().any(|c| c.starts_with("AUTH ")));
    assert!(seen_commands.iter().any(|c| c == "MAIL FROM:<hi@example.com>"));
    assert!(seen_commands.iter().any(|c| c == "RCPT TO:<bob@remote.org>"));
    assert!(seen_commands.iter().any(|c| c == "RCPT TO:<hidden@remote.org>"));

    let (test_port, test_handle) = spawn_mock_smtp_server().await;
    let test_client = SmtpClient::new(
        SmtpConfig {
            host: "127.0.0.1".to_string(),
            port: test_port,
            security: SmtpSecurity::None,
            username: String::new(),
        },
        None,
    )
    .unwrap();

    test_client.test_connection().await.unwrap();
    let _ = test_handle.await.unwrap();
}
