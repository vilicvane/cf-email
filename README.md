# CF Email

**English** · [简体中文](README.zh-CN.md)

A lightweight desktop mail client built with **Tauri 2 + Rust + React / TypeScript** for domains using **Cloudflare Email Routing**, with outbound sending via **Cloudflare Email Service (REST API)** or **SMTP**.

![CF Email Routed Inbox](docs/screenshot-inbox.png)

<details>
<summary>Markdown Split Composer &amp; Inline Images</summary>

![CF Email Markdown Composer](docs/screenshot-compose.png)

</details>

## Features

1. **Direct Outbound Sending (Cloudflare API or SMTP)**: Send via Cloudflare Email Service REST API or any SMTP server (STARTTLS / SSL-TLS / Plain, e.g. Resend, Amazon SES, Gmail, Cloudflare SMTP). Auto-discovers Cloudflare Email Routing rules, catch-all status, and enabled sending subdomains; when both channels are configured, switch between them directly in the composer.
2. **Reply to Recently Routed Emails (Zero Extra Backend)**: Queries Cloudflare GraphQL Analytics (`emailRoutingAdaptive`, up to 31 days) to list recent routed emails, deduplicates multi-stage Email Worker (`dropped` + `delivered`) events, decodes RFC 2047 headers, and prefills `From`, `To`, `Re:` subject, `In-Reply-To`, and `References` with one click.
3. **Markdown Composer with Attachments & Inline Images**:
   - Split Markdown editor with live email-safe HTML preview (inline styles compatible with Gmail / Apple Mail / Outlook) and automatic plain-text fallback.
   - Paste screenshots (`Ctrl+V` / `⌘V`) or drag-and-drop images to embed `cid:` inline images automatically; only images referenced in the Markdown body are attached on send (works for both Cloudflare API and SMTP MIME).
   - Native file picker and drag-and-drop attachments with a real-time **25 MiB** encoded payload meter.
4. **Local History, Keychain Storage & Bilingual UI**:
   - API tokens and SMTP passwords are stored in the OS keychain (Windows Credential Manager / macOS Keychain / Linux Secret Service) with `0600` local fallback on headless environments.
   - Sent emails are saved locally for quick threaded follow-ups.
   - Built-in **English / 简体中文** interface switching.

## Prerequisites

- **Cloudflare API Sending**: Enable **Email Service → Email Sending** on your Cloudflare domain *(sending to external recipients requires the Workers Paid plan)* and grant `Account · Email Sending: Edit` on your token.
- **SMTP Sending**: Configure any SMTP host, port, encryption (`STARTTLS` / `SSL/TLS` / `None`), username, and password in Settings, with built-in connection testing.
- **Recent Routed Inbox (Cloudflare Email Routing)**: Create a Cloudflare **Custom API Token** with:
  - **Zone** → `Zone: Read` *(auto-discovers domains and Account ID)*
  - **Zone** → `Analytics: Read` *(fetches up to 31 days of routing logs)*
  - **Zone** → `Email Routing Rules: Read` *(optional, auto-completes configured routing addresses)*
  - Ensure **Account Resources** and **Zone Resources** include your target account and zones.

## Development & Build

```bash
# Install frontend dependencies
pnpm install

# Run in Tauri desktop dev mode
pnpm tauri dev

# Build distributable installers
pnpm tauri build
```

### Automated Releases (GitHub Actions)

- **CI** (`.github/workflows/ci.yml`): runs Rust tests, Clippy, frontend typecheck, unit tests, and production build on pushes and PRs.
- **Multi-platform Release** (`.github/workflows/release.yml`): builds macOS (Apple Silicon & Intel), Linux (x64), and Windows (x64 installers + standalone `cf-email-windows-x64.exe`).
  - Pushing code to `main` (or triggering `workflow_dispatch`) continuously updates a single rolling **`latest`** GitHub Release without creating extra releases.
  - Pushing a `v*` tag (e.g. `git tag v0.1.0 && git push origin v0.1.0`) creates a versioned Draft Release.

### Linux System Dependencies (Ubuntu / Debian)

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

## Testing & Checks

```bash
# Rust core unit & HTTP mock tests
cargo test -p cf-email-core
cargo clippy -p cf-email-core --all-targets -- -D warnings

# Frontend typecheck, unit tests, and production build
pnpm typecheck
pnpm test
pnpm build
```

## License

[MIT](LICENSE)
