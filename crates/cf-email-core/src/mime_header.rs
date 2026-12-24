use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use encoding_rs::Encoding;

/// Decodes RFC 2047 encoded-words (`=?charset?B|Q?text?=`) in mail headers such as
/// `Subject`, `From`, and `To`.
///
/// Adjacent encoded-words separated only by whitespace have that whitespace ignored per
/// RFC 2047 Section 6.2, and consecutive runs sharing the same charset are decoded together
/// so multi-byte characters split across chunks remain intact.
pub fn decode_rfc2047(input: &str) -> String {
    if !input.contains("=?") {
        return input.to_string();
    }

    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut pos = 0usize;

    let mut pending_charset: Option<String> = None;
    let mut pending_bytes: Vec<u8> = Vec::new();
    let mut pending_ws = String::new();

    while pos < bytes.len() {
        if let Some((token_end, charset, decoded_chunk)) = parse_encoded_word(input, pos) {
            let normalized_charset = normalize_charset(&charset);

            match pending_charset.as_deref() {
                Some(prev) if prev == normalized_charset => {
                    pending_bytes.extend_from_slice(&decoded_chunk);
                }
                Some(prev) => {
                    flush_charset_bytes(prev, &pending_bytes, &mut out);
                    pending_bytes.clear();
                    pending_charset = Some(normalized_charset);
                    pending_bytes.extend_from_slice(&decoded_chunk);
                }
                None => {
                    pending_charset = Some(normalized_charset);
                    pending_bytes.extend_from_slice(&decoded_chunk);
                }
            }

            pending_ws.clear();
            pos = token_end;
            continue;
        }

        // If we just decoded an encoded-word and see whitespace, buffer it until we know
        // whether another encoded-word immediately follows.
        if pending_charset.is_some() && bytes[pos].is_ascii_whitespace() {
            let start = pos;

            while pos < bytes.len() && bytes[pos].is_ascii_whitespace() {
                pos += 1;
            }

            pending_ws.push_str(&input[start..pos]);
            continue;
        }

        if let Some(charset) = pending_charset.take() {
            flush_charset_bytes(&charset, &pending_bytes, &mut out);
            pending_bytes.clear();
            out.push_str(&pending_ws);
            pending_ws.clear();
        }

        let ch = input[pos..].chars().next().unwrap();
        out.push(ch);
        pos += ch.len_utf8();
    }

    if let Some(charset) = pending_charset.take() {
        flush_charset_bytes(&charset, &pending_bytes, &mut out);
        out.push_str(&pending_ws);
    }

    out
}

fn parse_encoded_word(input: &str, start: usize) -> Option<(usize, String, Vec<u8>)> {
    let rest = input.get(start..)?;

    if !rest.starts_with("=?") {
        return None;
    }

    let after_prefix = &rest[2..];
    let q1 = after_prefix.find('?')?;
    let charset_raw = &after_prefix[..q1];

    if charset_raw.is_empty() || charset_raw.chars().any(char::is_whitespace) {
        return None;
    }

    // RFC 2231 allows an optional language tag after `*` (e.g. `utf-8*en`).
    let charset = charset_raw.split('*').next().unwrap_or(charset_raw);

    let after_q1 = &after_prefix[q1 + 1..];
    let q2 = after_q1.find('?')?;
    let encoding = &after_q1[..q2];

    if encoding.len() != 1 {
        return None;
    }

    let after_q2 = &after_q1[q2 + 1..];
    let end_rel = after_q2.find("?=")?;
    let encoded_text = &after_q2[..end_rel];

    if encoded_text.chars().any(char::is_whitespace) {
        return None;
    }

    let decoded = match encoding.as_bytes()[0].to_ascii_uppercase() {
        b'B' => decode_base64_lenient(encoded_text)?,
        b'Q' => decode_q_encoding(encoded_text)?,
        _ => return None,
    };

    let total_len = 2 + q1 + 1 + q2 + 1 + end_rel + 2;

    Some((start + total_len, charset.to_string(), decoded))
}

fn decode_base64_lenient(encoded: &str) -> Option<Vec<u8>> {
    if let Ok(bytes) = BASE64_STANDARD.decode(encoded) {
        return Some(bytes);
    }

    // Some mailers omit trailing `=` padding.
    let remainder = encoded.len() % 4;

    if remainder == 0 {
        return None;
    }

    let mut padded = encoded.to_string();

    for _ in 0..(4 - remainder) {
        padded.push('=');
    }

    BASE64_STANDARD.decode(padded).ok()
}

fn decode_q_encoding(encoded: &str) -> Option<Vec<u8>> {
    let bytes = encoded.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0usize;

    while i < bytes.len() {
        match bytes[i] {
            b'_' => {
                out.push(b' ');
                i += 1;
            }
            b'=' => {
                let hex = encoded.get(i + 1..i + 3)?;
                let val = u8::from_str_radix(hex, 16).ok()?;
                out.push(val);
                i += 3;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }

    Some(out)
}

fn normalize_charset(charset: &str) -> String {
    charset.trim().to_ascii_lowercase()
}

fn flush_charset_bytes(charset: &str, bytes: &[u8], out: &mut String) {
    if charset == "utf-8" || charset == "utf8" {
        out.push_str(&String::from_utf8_lossy(bytes));
        return;
    }

    if let Some(enc) = Encoding::for_label(charset.as_bytes()) {
        let (decoded, _, _) = enc.decode(bytes);
        out.push_str(&decoded);
        return;
    }

    out.push_str(&String::from_utf8_lossy(bytes));
}
