# CF Email

[English](README.md) · **简体中文**

基于 **Tauri 2 + Rust + React / TypeScript** 的轻量桌面邮件客户端，专为使用 **Cloudflare Email Routing** 收信的场景打造，支持通过 **Cloudflare Email Service（REST API）** 或任意 **SMTP 服务器** 直接发信与回复路由邮件。

![CF Email 最近路由邮件界面](docs/screenshot-inbox-zh.png)

<details>
<summary>Markdown 分屏撰写与内联图片预览</summary>

![CF Email Markdown 撰写界面](docs/screenshot-compose-zh.png)

</details>

## 核心能力

1. **直接发送邮件（Cloudflare API / SMTP 双渠道）**：支持通过 Cloudflare Email Service REST API 或任意 SMTP 服务器（STARTTLS / SSL-TLS / 明文，如 Resend、Amazon SES、Gmail、Cloudflare SMTP 等）发信；自动发现已配置的路由地址、Catch-All 状态与发送子域，同时配置两种渠道时可在撰写页底部一键切换。
2. **回复最近路由的邮件（零额外服务端部署）**：通过 Cloudflare GraphQL Analytics API（`emailRoutingAdaptive`，保留近 31 天）拉取最近路由日志，自动合并 Email Worker 产生的成对多阶段记录并解码 RFC 2047 中文邮件头，一键以原路由地址回信并自动携带规范化的 `Re:` 主题、`In-Reply-To` 与 `References` 线程头。
3. **Markdown 撰写 + 附件与内联图片**：
   - 分屏 Markdown 编辑器与实时邮件 HTML 预览（内置兼容 Gmail / Apple Mail / Outlook 的内联样式，发送时同时附带纯文本回退）。
   - 支持 **`Ctrl+V` / `⌘V` 直接粘贴截图**或拖入图片，自动生成 `cid:` 内联图片并实时预览，发送时仅附带正文中实际引用的内联图片（Cloudflare API 与 SMTP MIME 均完整支持）。
   - 支持原生文件选择器与拖拽添加附件，实时显示 Cloudflare **25 MiB** 邮件总体积估算。
4. **本地发送记录、密钥安全与中英双语**：
   - Cloudflare API Token 与 SMTP 密码均优先保存在系统钥匙串（Windows 凭据管理器 / macOS 钥匙串 / Linux Secret Service），无钥匙串环境自动降级为 `0600` 权限本地文件。
   - 发送记录保存在本机应用数据目录，支持同线程继续回复。
   - 内置 **English / 简体中文** 界面即时切换。

## 前置配置说明

- **Cloudflare API 发信**：在 Cloudflare 域名中开启 **Email Service → Email Sending**（发往外部非验证收件人需要 Workers Paid 计划），并在 API Token 中授予 `Account · Email Sending: Edit`。
- **SMTP 发信**：在设置中切换发信渠道为 **SMTP 服务器**，填入服务器地址、端口、加密方式（`STARTTLS` / `SSL/TLS` / `无加密`）、用户名与密码，支持内置一键连接测试。
- **拉取最近路由邮件（Cloudflare Email Routing）**：创建 Cloudflare **Custom API Token** 并授予：
  - **Zone** → `Zone: Read`（自动发现域名与 Account ID）
  - **Zone** → `Analytics: Read`（拉取近 31 天路由日志）
  - **Zone** → `Email Routing Rules: Read`（自动补全已配置路由地址，可选）
  - 请同时确认 **Account Resources** 与 **Zone Resources** 已包含对应账号与域名。

## 开发与构建

```bash
# 安装前端依赖
pnpm install

# 启动 Tauri 桌面开发模式
pnpm tauri dev

# 构建安装包
pnpm tauri build
```

### GitHub Actions 自动构建

- **CI**（`.github/workflows/ci.yml`）：在每次 `main` 推送与 PR 自动运行 Rust 单测 / Clippy、前端类型检查、单元测试与生产构建。
- **多平台自动发布**（`.github/workflows/release.yml`）：构建 macOS（Apple Silicon / Intel）、Linux x64 及 Windows x64（安装包 + 单文件便携版 `cf-email-windows-x64.exe`）。
  - 每次代码推送到 `main`（或手动触发 `workflow_dispatch`）都会反复更新同一个滚动 **`latest`** Release，避免产生过多版本 Release。
  - 推送 `v*` 标签（如 `git tag v0.1.0 && git push origin v0.1.0`）时仍会创建独立版本号的 Draft Release。

### Linux 构建依赖（Ubuntu / Debian）

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

## 测试与检查

```bash
# Rust 核心库单元与 HTTP Mock 测试
cargo test -p cf-email-core
cargo clippy -p cf-email-core --all-targets -- -D warnings

# 前端类型检查、单元测试与生产构建
pnpm typecheck
pnpm test
pnpm build
```

## 开源协议

[MIT](LICENSE)
