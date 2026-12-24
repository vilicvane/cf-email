# CF Email

基于 **Tauri 2 + Rust + React / TypeScript** 的轻量桌面邮件客户端，专为使用 **Cloudflare Email Routing** 接收邮件、并通过 **Cloudflare Email Service（Email Sending REST API）** 直接发信或回复路由邮件的场景打造。

## 核心能力

1. **直接发送邮件**：支持任意已启用 Cloudflare Email Sending 的域名邮箱发信，自动发现并提示你在 Cloudflare 上配置的路由地址与发送子域，支持 `From` 昵称、`To` / `Cc` / `Bcc` / `Reply-To`。
2. **回复最近路由的邮件（零额外服务端部署）**：通过 Cloudflare GraphQL Analytics API（`emailRoutingAdaptive`，保留近 31 天）拉取各域名的最近路由日志，一键以原路由收件地址回信，并自动携带规范化的 `Re:` 主题、`In-Reply-To` 与 `References` 邮件线程头。
3. **Markdown 撰写 + 附件与内联图片**：
   - 分屏 Markdown 编辑器与实时邮件 HTML 预览（内置邮件客户端友好的内联样式，发送时同时附带纯文本回退）。
   - 支持 **`Ctrl+V` / `⌘V` 直接粘贴截图**或拖入图片，自动生成 `cid:` 内联图片并实时预览，发送时仅附带正文中实际引用的内联图片。
   - 支持多文件附件（原生系统文件对话框与拖拽），实时显示 Cloudflare **25 MiB** 邮件总体积估算。
4. **本地发送记录与密钥安全**：API Token 优先保存在系统钥匙串（Windows Credential Manager / macOS Keychain / Linux Secret Service），发送成功的邮件记录保存在本机应用数据目录，支持同线程继续回复。

## 前置要求（Cloudflare 侧）

1. 域名已接入 Cloudflare，并开启 **Email Routing**（收信路由）及 **Email Service → Email Sending**（发信；发往外部非验证收件人需要 Workers Paid 计划）。
2. 在 Cloudflare Dashboard 创建一个 **Custom API Token**，推荐权限：
   - **Account** → `Email Sending: Edit`（发信必需）
   - **Zone** → `Zone: Read`（自动发现域名与 Account ID）
   - **Zone** → `Analytics: Read`（拉取近 31 天路由日志）
   - **Zone** → `Email Routing Rules: Read`（自动补全已配置路由地址，可选）

## 开发与构建

```bash
# 安装前端依赖
pnpm install

# 启动 Tauri 桌面开发模式（需在有图形界面和 WebView 依赖的系统上运行，如 Windows / macOS / 桌面 Linux）
pnpm tauri dev

# 构建安装包
pnpm tauri build
```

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
