import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type Locale = 'en' | 'zh-CN';

const STORAGE_KEY = 'cf-email-locale';

const en = {
  appSubtitle: 'Cloudflare Routing & Sending',

  // Sidebar
  newEmail: 'Compose',
  navRouted: 'Routed Inbox',
  navCompose: 'Compose / Reply',
  navSent: 'Sent History',
  domainsHeading: 'Domains',
  manageDomains: 'Manage',
  allEnabledDomains: 'All Enabled Domains',
  syncDomainsHint: 'Open Settings to sync domains',
  configTokenHint: 'Configure API token to discover domains',
  sendingEnabledTooltip: '{domain} (Email Sending enabled)',
  accountAndSettings: 'Account & Settings',
  connectedCloudflare: 'Connected',
  tokenRequired: 'API token required',
  switchLanguageTooltip: 'Switch language (EN / 中文)',

  // Routed List
  routedZoneTitle: '{zone} Routing Logs',
  routedAllTitle: 'Recent Routed Emails',
  routedSubtitle: 'Cloudflare GraphQL Analytics · Up to 31 days',
  autoRefreshStatus: 'Auto {interval} · {updated}',
  autoRefreshSyncing: 'Syncing...',
  autoRefreshManual: 'Manual refresh',
  updatedTimeLabel: 'Updated {time}',
  refreshRoutedTitle: 'Refresh routed emails',
  searchRoutedPlaceholder: 'Search sender, recipient, subject, Message-ID...',
  day24h: '24h',
  day7: '7d',
  day14: '14d',
  day31: '31d',
  filterHideSpam: 'Hide Spam',
  filterOnlyForwarded: 'Forwarded',
  notConnectedTitle: 'Cloudflare Not Connected',
  notConnectedBody:
    'Add an API token with Zone, Analytics, and Email Sending permissions to inspect recent routed emails and reply directly.',
  openSettingsBtn: 'Open Settings',
  noRoutedMatchTitle: 'No matching routed emails',
  noRoutedFilteredHint: 'Try clearing the search query or adjusting filters.',
  noRoutedEmptyHint: 'Try expanding the time range (up to 31d) or clicking Refresh.',
  unknownSender: '(Unknown sender)',
  noSubject: '(No subject)',
  spamBadge: 'Spam',
  quickReplyTitle: 'Reply to this email',
  quickReplyBtn: 'Reply',

  // Routed Detail
  selectRoutedTitle: 'Select a routed email to inspect',
  selectRoutedBody:
    'Pick any routed log on the left to reply with the original routed address and Message-ID threading headers, or compose a new email.',
  composeNewBtn: 'Compose New Email',
  replyThisEmail: 'Reply',
  metaFrom: 'From',
  metaRoutedTo: 'Routed To',
  metaMessageId: 'Message-ID',
  metaAuth: 'Authentication',
  metaSpam: 'Spam Check',
  metaStages: 'Routing Stages',
  unknownValue: '(Unknown)',
  copied: 'Copied',
  copy: 'Copy',
  noMessageIdNote:
    'No Message-ID recorded in logs (reply will still send, but may not thread automatically).',
  spamFlagged: 'Flagged as spam',
  spamClean: 'Clean',
  spamScore: 'Score {score}',
  spamThreshold: 'Threshold {threshold}',
  mergedStagesDesc: 'Merged {count} session events ({stages})',
  routingErrorTitle: 'Routing Error Detail',
  analyticsNoticePrefix:
    'Cloudflare Email Routing Analytics stores headers and ',
  analyticsNoticeMiddle:
    ', not message bodies. Read the full message in your forwarded mailbox, then click ',
  analyticsNoticeMiddle2: ' to send from ',
  analyticsNoticeSuffix: ' with proper In-Reply-To & References threading headers.',
  defaultRoutedAddrFallback: 'the routed address',

  // Composer
  replyModeFallback: 'Threaded Reply',
  replyFromRoutedLabel: 'Replying to routed email',
  followUpSentLabel: 'Following up on sent email',
  hideThreadHeaders: 'Hide Headers',
  editThreadHeaders: 'Edit Headers',
  clearThreadTitle: 'Detach reply threading',
  referencesLabel: 'References (space-separated)',
  fieldFrom: 'From',
  fromPlaceholder: 'Select or enter a Cloudflare sending address',
  fromNamePlaceholder: 'Display name (optional)',
  fromDomainWarn:
    'Domain {domain} was not found among enabled Email Sending subdomains (ignore if already onboarded).',
  fieldTo: 'To',
  toPlaceholder: 'alice@example.com, Bob <bob@example.org>',
  hideCcBcc: 'Hide Cc/Bcc',
  showCcBcc: 'Cc / Bcc / Reply-To',
  manualThreadHeaders: 'Thread Headers',
  inReplyToPlaceholder: 'Optional: original Message-ID, e.g. <abc@example.com>',
  fieldCc: 'Cc',
  fieldBcc: 'Bcc',
  fieldReplyTo: 'Reply-To',
  multiAddrPlaceholder: 'Comma-separated addresses',
  replyToPlaceholder: 'Leave empty to default to From address',
  fieldSubject: 'Subject',
  subjectPlaceholder: 'Email subject',
  tbBold: 'Bold',
  tbItalic: 'Italic',
  tbHeading: 'Heading',
  tbQuote: 'Quote',
  tbList: 'Bullet List',
  tbInlineCode: 'Inline Code',
  tbCodeBlock: 'Code Block',
  tbLink: 'Link',
  phBold: 'bold text',
  phItalic: 'italic text',
  phHeading: 'Section heading',
  phQuote: 'Quoted text',
  phList: 'List item',
  phLink: 'link text',
  inlineImageBtn: 'Inline Image',
  inlineImageTooltip: 'Insert inline image (or paste screenshot with Ctrl/Cmd+V)',
  pasteTip: 'Paste screenshots (Ctrl+V) or drop images',
  modeWrite: 'Write',
  modeSplit: 'Split',
  modePreview: 'Preview',
  editorPlaceholder:
    'Write your email in Markdown…\n\n• Paste screenshots (Ctrl+V / ⌘V) to embed cid: inline images automatically\n• Drop images to embed inline, or drop other files to attach them\n• Sends email-safe inline-styled HTML with a plain-text fallback',
  previewEmptyPlaceholder: 'Live email HTML preview will appear here',
  inlineTraySummary: 'Inline images ({used}/{total} referenced)',
  inlineTrayHint: 'Click an image chip to re-insert its Markdown reference',
  inlineInsertTitle: 'Insert at cursor',
  inlineUnusedTag: 'Unused',
  inlineRemoveTitle: 'Remove inline image',
  addAttachmentBtn: 'Attach Files',
  removeAttachmentTitle: 'Remove attachment',
  estimatedSize: 'Est. {size} / 25 MB',
  mailSentTitle: 'Email sent',
  deliveredCount: 'Delivered: {count}',
  queuedCount: 'Queued: {count}',
  bouncedList: 'Bounced: {list}',
  suppressedList: 'Suppressed: {list}',
  clearDraftBtn: 'Clear Draft',
  sendingBtn: 'Sending via Cloudflare...',
  sendingSmtpBtn: 'Sending via SMTP...',
  sendBtn: 'Send Email',
  sendChannelLabel: 'Via',
  providerCloudflareShort: 'Cloudflare API',
  providerSmtpShort: 'SMTP',
  providerNotConfiguredHint: 'Configure sending in Settings',

  // Composer validation
  errInvalidFrom: 'Please enter a valid From email address.',
  errMissingRecipient: 'Please provide at least one recipient (To, Cc, or Bcc).',
  errInvalidRecipient: 'Invalid recipient email address: {address}',
  errInvalidReplyTo: 'Invalid Reply-To email address: {address}',
  errMissingSubject: 'Please enter an email subject.',
  errMissingBody: 'Please enter an email body.',
  errOverSize: 'Estimated email size exceeds Cloudflare\'s 25 MiB limit.',

  // Sent List
  sentTitle: 'Sent History',
  sentSubtitle: 'Stored locally on this machine; supports threaded follow-ups',
  searchSentPlaceholder: 'Search subject, recipient, body...',
  noSentTitle: 'No sent emails yet',
  noSentBody: 'Emails sent from this client will appear here automatically.',
  sentIssueBadge: 'Warning',
  selectSentHint: 'Select a sent email on the left to view details',
  sentAtLabel: 'Sent {time}',
  followUpBtn: 'Follow Up in Thread',
  reuseDraftBtn: 'Reuse as Draft',
  deleteRecordTitle: 'Delete local record',
  metaAttachments: 'Attachments',
  statusDelivered: 'Delivered: {list}',
  statusQueued: 'Queued: {list}',
  statusBounced: 'Bounced: {list}',
  statusSuppressed: 'Suppressed: {list}',
  bodyHeading: 'Message Body',
  bodyPreviewTab: 'Rendered HTML',
  bodyMarkdownTab: 'Markdown',
  inlineCacheNote:
    'Note: This email included {count} inline image(s) (binary image payloads are not cached in local history).',

  // Settings Modal
  settingsTitle: 'Settings',
  settingsSubtitle: 'Credentials are stored locally only ({storage})',
  settingsTabCloudflare: 'Cloudflare',
  settingsTabOutbound: 'Outbound Mail',
  settingsTabGeneral: 'General',
  settingsCloudflareDesc: 'Connect Cloudflare to discover domains and fetch recent routed emails.',
  settingsOutboundDesc: 'Choose how outgoing emails and replies are delivered.',
  settingsGeneralDesc: 'Configure default sender identity, log window, and UI language.',
  storageKeyring: 'OS Keychain',
  storageLocalFile: 'Local 0600 file',
  storageNone: 'Not saved',
  sendProviderHeading: 'Outbound Sending Channel',
  providerCloudflareTitle: 'Cloudflare Email Service API',
  providerCloudflareDesc: 'Send via Cloudflare REST API using your API token',
  providerSmtpTitle: 'SMTP Server',
  providerSmtpDesc: 'Send via any SMTP server (Cloudflare SMTP, Resend, SES, Gmail, etc.)',
  cfOutboundSummaryTitle: 'Cloudflare Email Service Ready',
  cfOutboundMissingToken: 'Cloudflare API token is not configured yet.',
  cfOutboundGoToTab: 'Configure in Cloudflare tab',
  cfOutboundAccountRow: 'Active Account ID',
  cfOutboundDomainsRow: 'Sending Domains',
  cfOutboundNoDomains: 'None detected (sync in Cloudflare tab or verify domain onboarding)',
  cfOutboundPlanNote:
    'External recipients require a Workers Paid plan on Cloudflare Email Service. For third-party relays, switch to SMTP.',
  smtpPresetsLabel: 'Quick presets',
  smtpHostLabel: 'SMTP Host',
  smtpHostPlaceholder: 'e.g. smtp.mx.cloudflare.net or smtp.resend.com',
  smtpPortLabel: 'Port',
  smtpSecurityLabel: 'Encryption',
  smtpSecStartTls: 'STARTTLS (587)',
  smtpSecTls: 'SSL / TLS (465)',
  smtpSecNone: 'None (Plain)',
  smtpUsernameLabel: 'Username (optional)',
  smtpUsernamePlaceholder: 'e.g. resend or user@example.com',
  smtpPasswordLabel: 'Password / App Key',
  smtpPasswordPlaceholderSaved: 'Leave empty to keep saved password, or paste a new one',
  smtpPasswordPlaceholderEmpty: 'Enter SMTP password (leave empty if not required)',
  smtpPasswordClearPending: 'Saved SMTP password will be cleared on save',
  testSmtpBtn: 'Test SMTP',
  smtpTestSuccess: 'SMTP connection verified ({host}:{port})',
  cfTokenOptionalNote: 'Optional for SMTP-only sending; required for Routed Inbox & domain discovery',
  togglePermissionsGuide: 'Required API Token permissions',
  tokenSavedBadge: 'Saved {hint}',
  clearTokenBtn: 'Clear',
  clearTokenPending: 'Stored token will be cleared on save',
  tokenPlaceholderSaved: 'Leave empty to keep current token, or paste a new one',
  tokenPlaceholderEmpty: 'Paste your Cloudflare API token',
  testAndSyncBtn: 'Test & Sync',
  permissionsHeading: 'Recommended Cloudflare API Token Permissions (Custom Token):',
  permEmailSending: 'Account · Email Sending: Edit',
  permEmailSendingDesc: '(required to send emails via Email Service)',
  permZoneAnalytics: 'Zone · Zone: Read + Zone · Analytics: Read',
  permZoneAnalyticsDesc: '(discover domains and fetch 31-day routing logs)',
  permRoutingRules: 'Zone · Email Routing Rules: Read',
  permRoutingRulesDesc: '(auto-complete configured routing addresses, optional)',
  permResourcesHint: 'Ensure Account Resources and Zone Resources include your target account/zones.',
  syncZeroZonesErr:
    'No domains found: ensure the API token has Zone · Zone: Read permission and Zone Resources set to All zones or specific zones.',
  syncSuccessMsg: 'Synced successfully: found {count} domain(s){account}',
  discoveredDomainsHeading: 'Discovered Domains (check to monitor; leave all unchecked for all)',
  sendingEnabledBadge: 'Sending enabled ({domains})',
  sendingMissingBadge: 'No Sending subdomain',
  routingAddrsList: 'Routed addresses: {list}',
  noLiteralRules: 'No literal routing rules',
  noDomainsFound: 'No domains found',
  defaultSenderNameLabel: 'Default Display Name (optional)',
  defaultSenderNamePlaceholder: 'e.g. Alex',
  defaultFromLabel: 'Default From Address (optional)',
  defaultFromPlaceholder: 'e.g. hi@example.com',
  accountIdOverrideLabel: 'Manual Account ID Override (optional)',
  accountIdOverridePlaceholder: 'Auto-discovered from zones; usually not needed',
  defaultDaysLabel: 'Default Routing Log Window',
  daysOption1: 'Last 24 hours',
  daysOption7: 'Last 7 days',
  daysOption14: 'Last 14 days',
  daysOption31: 'Last 31 days (max)',
  autoRefreshLabel: 'Inbox Auto-Refresh',
  autoRefreshOff: 'Off (manual only)',
  autoRefresh15s: 'Every 15 seconds',
  autoRefresh30s: 'Every 30 seconds (recommended)',
  autoRefresh60s: 'Every 60 seconds',
  autoRefresh5m: 'Every 5 minutes',
  autoRefreshHint:
    'Also checks immediately when returning focus to the window (Cloudflare Analytics has ~5–30s indexing latency).',
  notifyNewMailLabel: 'Desktop Notifications for New Mail',
  notifyNewMailDesc:
    'Show OS notifications when new routed emails arrive and keep polling while minimized (spam is ignored).',
  notifyTestBtn: 'Test Notification',
  notifyTestTitle: 'CF Email',
  notifyTestBody: 'Desktop notifications are enabled for incoming routed emails.',
  notifyTestDenied: 'Notification permission was denied by the operating system.',
  notifySingleTitle: 'New routed email · {to}',
  notifyMultiTitle: '{count} new routed emails',
  languageLabel: 'Interface Language',
  cancelBtn: 'Cancel',
  savingBtn: 'Saving...',
  saveSettingsBtn: 'Save Settings',

  // Non-Tauri notice
  nonTauriTitle: 'Launch CF Email via Tauri Desktop',
  nonTauriBody:
    'This page is running in a regular browser and cannot access the OS keychain or Rust Cloudflare API client. Start the desktop app with:',

  // Helpers
  imageFileFilterName: 'Images',
  missingInlineImage: '[Inline image not found: {cid}]',
  plainImagePlaceholder: '[Image: {alt}]',
  plainImageGeneric: '[Image]',
  justNow: 'just now',
  minutesAgo: '{n}m ago',
  hoursAgo: '{n}h ago',
  daysAgo: '{n}d ago',
} as const;

export type MessageKey = keyof typeof en;

const zhCN: Record<MessageKey, string> = {
  appSubtitle: 'Cloudflare Routing & Sending',

  // Sidebar
  newEmail: '写新邮件',
  navRouted: '最近路由邮件',
  navCompose: '撰写 / 回复',
  navSent: '已发送记录',
  domainsHeading: '域名筛选',
  manageDomains: '管理',
  allEnabledDomains: '全部已启用域名',
  syncDomainsHint: '点击设置同步域名列表',
  configTokenHint: '配置 Token 后自动发现域名',
  sendingEnabledTooltip: '{domain}（已启用 Email Sending）',
  accountAndSettings: '账号与设置',
  connectedCloudflare: '已连接 Cloudflare',
  tokenRequired: '需要配置 API Token',
  switchLanguageTooltip: '切换界面语言 (EN / 中文)',

  // Routed List
  routedZoneTitle: '{zone} 路由日志',
  routedAllTitle: '最近路由邮件',
  routedSubtitle: 'Cloudflare GraphQL Analytics · 最多保留 31 天',
  autoRefreshStatus: '自动每 {interval} · {updated}',
  autoRefreshSyncing: '同步中...',
  autoRefreshManual: '手动刷新',
  updatedTimeLabel: '{time}更新',
  refreshRoutedTitle: '刷新路由邮件',
  searchRoutedPlaceholder: '搜索发件人、收件地址、主题、Message-ID...',
  day24h: '24h',
  day7: '7 天',
  day14: '14 天',
  day31: '31 天',
  filterHideSpam: '过滤垃圾',
  filterOnlyForwarded: '仅已转发',
  notConnectedTitle: '尚未连接 Cloudflare',
  notConnectedBody:
    '配置具备 Zone、Analytics 与 Email Sending 权限的 API Token 后，即可查看最近路由邮件并直接回复。',
  openSettingsBtn: '打开账号设置',
  noRoutedMatchTitle: '暂无匹配的路由邮件',
  noRoutedFilteredHint: '可尝试清空搜索词或调整过滤选项。',
  noRoutedEmptyHint: '可切换到更长时间范围（如 31 天）或点击右上角刷新。',
  unknownSender: '(未知发件人)',
  noSubject: '(无主题)',
  spamBadge: 'Spam',
  quickReplyTitle: '直接回复此邮件',
  quickReplyBtn: '回复',

  // Routed Detail
  selectRoutedTitle: '选择一封路由邮件查看详情',
  selectRoutedBody:
    '选中左侧任意记录后，可一键以原路由地址并携带 Message-ID 线程头回复，或直接撰写一封新邮件。',
  composeNewBtn: '撰写新邮件',
  replyThisEmail: '回复此邮件',
  metaFrom: '发件人 (From)',
  metaRoutedTo: '路由收件 (To)',
  metaMessageId: 'Message-ID',
  metaAuth: '邮件认证',
  metaSpam: '垃圾判定',
  metaStages: '路由阶段',
  unknownValue: '(未知)',
  copied: '已复制',
  copy: '复制',
  noMessageIdNote:
    '日志未返回 Message-ID（回复仍可发送，但收件方可能无法自动归入同一会话）',
  spamFlagged: '标记为垃圾邮件',
  spamClean: '正常邮件',
  spamScore: '分数 {score}',
  spamThreshold: '阈值 {threshold}',
  mergedStagesDesc: '已自动合并 {count} 条同会话记录（{stages}）',
  routingErrorTitle: '路由异常详情',
  analyticsNoticePrefix: 'Cloudflare Email Routing Analytics 仅保留邮件元数据与 ',
  analyticsNoticeMiddle: '，不存储邮件正文。请在您转发的目标主力邮箱中查看完整正文；点击右上角',
  analyticsNoticeMiddle2: '会自动以 ',
  analyticsNoticeSuffix: ' 发信，并设置 In-Reply-To 与 References 以保持正确邮件线程。',
  defaultRoutedAddrFallback: '原路由地址',

  // Composer
  replyModeFallback: '线程回复模式',
  replyFromRoutedLabel: '回复路由邮件',
  followUpSentLabel: '同线程跟进已发邮件',
  hideThreadHeaders: '收起线程头',
  editThreadHeaders: '编辑线程头',
  clearThreadTitle: '取消回复线程关联',
  referencesLabel: 'References（空格分隔）',
  fieldFrom: '发件人',
  fromPlaceholder: '选择或输入已配置的 Cloudflare 域名邮箱',
  fromNamePlaceholder: '发件昵称（可选）',
  fromDomainWarn:
    '域名 {domain} 未在已启用的 Email Sending 子域列表中检测到（如已配置可忽略）',
  fieldTo: '收件人',
  toPlaceholder: 'alice@example.com, Bob <bob@example.org>',
  hideCcBcc: '收起抄送',
  showCcBcc: 'Cc / Bcc / Reply-To',
  manualThreadHeaders: '手动线程头',
  inReplyToPlaceholder: '可选：填写原邮件 Message-ID，例如 <abc@example.com>',
  fieldCc: '抄送 Cc',
  fieldBcc: '密送 Bcc',
  fieldReplyTo: 'Reply-To',
  multiAddrPlaceholder: '多个地址用逗号分隔',
  replyToPlaceholder: '留空则默认回复到发件人地址',
  fieldSubject: '主题',
  subjectPlaceholder: '邮件主题',
  tbBold: '加粗',
  tbItalic: '斜体',
  tbHeading: '标题',
  tbQuote: '引用',
  tbList: '列表',
  tbInlineCode: '行内代码',
  tbCodeBlock: '代码块',
  tbLink: '链接',
  phBold: '加粗文本',
  phItalic: '斜体文本',
  phHeading: '小节标题',
  phQuote: '引用内容',
  phList: '列表项',
  phLink: '链接文字',
  inlineImageBtn: '内联图片',
  inlineImageTooltip: '插入内联图片（也可直接 Ctrl+V 粘贴截图）',
  pasteTip: '支持 Ctrl+V 粘贴截图或拖入图片',
  modeWrite: '编辑',
  modeSplit: '分屏',
  modePreview: '预览',
  editorPlaceholder:
    '使用 Markdown 编写邮件正文…\n\n• 可直接粘贴截图（Ctrl+V / ⌘V）自动嵌入 cid: 内联图片\n• 拖入图片自动作为内联图片，拖入其他文件自动作为附件\n• 发送时将自动生成兼容 Gmail / Apple Mail / Outlook 的 HTML 与纯文本回退',
  previewEmptyPlaceholder: '实时邮件 HTML 预览将显示在这里',
  inlineTraySummary: '内联图片（{used}/{total} 张已引用）',
  inlineTrayHint: '点击图片标签可再次插入 Markdown 引用',
  inlineInsertTitle: '点击插入到正文光标处',
  inlineUnusedTag: '未引用',
  inlineRemoveTitle: '移除内联图片',
  addAttachmentBtn: '添加附件',
  removeAttachmentTitle: '移除附件',
  estimatedSize: '估算体积 {size} / 25 MB',
  mailSentTitle: '邮件已发出',
  deliveredCount: '已送达 {count} 人',
  queuedCount: '排队中 {count} 人',
  bouncedList: '退信: {list}',
  suppressedList: '抑制名单: {list}',
  clearDraftBtn: '清空草稿',
  sendingBtn: '正在通过 Cloudflare 发送...',
  sendingSmtpBtn: '正在通过 SMTP 发送...',
  sendBtn: '发送邮件',
  sendChannelLabel: '发信渠道',
  providerCloudflareShort: 'Cloudflare API',
  providerSmtpShort: 'SMTP',
  providerNotConfiguredHint: '请先在设置中配置发信方式',

  // Composer validation
  errInvalidFrom: '请输入有效的发件人邮箱地址（From）',
  errMissingRecipient: '请至少填写一位收件人（To / Cc / Bcc）',
  errInvalidRecipient: '收件人邮箱格式无效：{address}',
  errInvalidReplyTo: 'Reply-To 邮箱格式无效：{address}',
  errMissingSubject: '请填写邮件主题',
  errMissingBody: '请填写邮件正文',
  errOverSize: '邮件及附件总体积超过 Cloudflare 25 MiB 上限，请精简附件或图片',

  // Sent List
  sentTitle: '已发送记录',
  sentSubtitle: '保存在本机应用数据目录，支持同线程继续回复',
  searchSentPlaceholder: '搜索主题、收件人、正文...',
  noSentTitle: '暂无已发送邮件',
  noSentBody: '通过本客户端发出的邮件会自动记录在这里。',
  sentIssueBadge: '部分异常',
  selectSentHint: '选择左侧记录查看发送详情',
  sentAtLabel: '发送于 {time}',
  followUpBtn: '同线程继续回复',
  reuseDraftBtn: '复用草稿',
  deleteRecordTitle: '删除本条本地记录',
  metaAttachments: '附件',
  statusDelivered: '已送达: {list}',
  statusQueued: '排队中: {list}',
  statusBounced: '永久退信: {list}',
  statusSuppressed: '抑制名单: {list}',
  bodyHeading: '正文内容',
  bodyPreviewTab: '渲染预览',
  bodyMarkdownTab: 'Markdown 源码',
  inlineCacheNote:
    '注：此邮件包含 {count} 张内联图片（本地历史不缓存图片二进制数据，仅保留发送元信息）。',

  // Settings Modal
  settingsTitle: '设置',
  settingsSubtitle: '密钥仅保存在本机（{storage}）',
  settingsTabCloudflare: 'Cloudflare 账号',
  settingsTabOutbound: '发信配置',
  settingsTabGeneral: '通用设置',
  settingsCloudflareDesc: '连接 Cloudflare 以自动发现域名、路由地址并拉取近 31 天路由日志。',
  settingsOutboundDesc: '选择发信与回复邮件的投递渠道，支持 Cloudflare API 与自定义 SMTP。',
  settingsGeneralDesc: '配置默认发件人信息、日志时间范围与界面语言。',
  storageKeyring: '系统钥匙串',
  storageLocalFile: '本地受保护文件 (0600)',
  storageNone: '未保存',
  sendProviderHeading: '发信渠道',
  providerCloudflareTitle: 'Cloudflare Email Service API',
  providerCloudflareDesc: '直接通过 Cloudflare REST API 发信',
  providerSmtpTitle: 'SMTP 服务器',
  providerSmtpDesc: '通过任意 SMTP 发信（Cloudflare SMTP、Resend、SES、Gmail 等）',
  cfOutboundSummaryTitle: 'Cloudflare Email Service 已就绪',
  cfOutboundMissingToken: '尚未配置 Cloudflare API Token。',
  cfOutboundGoToTab: '前往 Cloudflare 账号页配置',
  cfOutboundAccountRow: '当前 Account ID',
  cfOutboundDomainsRow: '已启用发信域名',
  cfOutboundNoDomains: '暂未检测到（可在 Cloudflare 账号页点击同步，或确认域名已开启 Email Sending）',
  cfOutboundPlanNote:
    '通过 Cloudflare Email Service 发往外部收件人需要 Workers Paid 计划；如需使用第三方发信服务，可切换到右侧 SMTP 服务器。',
  smtpPresetsLabel: '常用预设',
  smtpHostLabel: 'SMTP 服务器地址',
  smtpHostPlaceholder: '例如：smtp.mx.cloudflare.net 或 smtp.resend.com',
  smtpPortLabel: '端口',
  smtpSecurityLabel: '加密方式',
  smtpSecStartTls: 'STARTTLS (587)',
  smtpSecTls: 'SSL / TLS (465)',
  smtpSecNone: '无加密（明文）',
  smtpUsernameLabel: '用户名（可选）',
  smtpUsernamePlaceholder: '例如：resend 或 user@example.com',
  smtpPasswordLabel: '密码 / 授权码',
  smtpPasswordPlaceholderSaved: '留空则保持当前已保存密码，或输入新密码覆盖',
  smtpPasswordPlaceholderEmpty: '输入 SMTP 密码（无认证可留空）',
  smtpPasswordClearPending: '保存后将清除已存 SMTP 密码',
  testSmtpBtn: '测试 SMTP',
  smtpTestSuccess: 'SMTP 连接测试成功（{host}:{port}）',
  cfTokenOptionalNote: '若仅用 SMTP 发信可不填；拉取最近路由邮件与自动发现域名仍需配置',
  togglePermissionsGuide: '查看所需 API Token 权限说明',
  tokenSavedBadge: '已配置 {hint}',
  clearTokenBtn: '清除',
  clearTokenPending: '保存后将清除已存 Token',
  tokenPlaceholderSaved: '留空则保持当前已保存的 Token，或粘贴新 Token 覆盖',
  tokenPlaceholderEmpty: '粘贴您的 Cloudflare API Token',
  testAndSyncBtn: '测试并同步',
  permissionsHeading: '推荐的 Cloudflare API Token 权限（Custom Token）：',
  permEmailSending: 'Account · Email Sending: Edit',
  permEmailSendingDesc: '（通过 Email Service 发送邮件必需）',
  permZoneAnalytics: 'Zone · Zone: Read + Zone · Analytics: Read',
  permZoneAnalyticsDesc: '（发现域名并拉取近 31 天路由日志）',
  permRoutingRules: 'Zone · Email Routing Rules: Read',
  permRoutingRulesDesc: '（自动填充已配置的路由发件地址，可选）',
  permResourcesHint: '请确保 Account Resources 与 Zone Resources 包含对应账号与域名。',
  syncZeroZonesErr:
    '未发现任何域名：请确认该 API Token 包含 Zone · Zone: Read 权限，且 Zone Resources 已选择 All zones 或具体域名。',
  syncSuccessMsg: '同步成功：发现 {count} 个域名{account}',
  discoveredDomainsHeading: '已发现域名（勾选要监控的域名；全不选则默认全部）',
  sendingEnabledBadge: 'Sending 已启用 ({domains})',
  sendingMissingBadge: '未检测到 Sending 子域',
  routingAddrsList: '路由地址：{list}',
  noLiteralRules: '未发现字面路由规则',
  noDomainsFound: '未发现域名',
  defaultSenderNameLabel: '默认发件人昵称（可选）',
  defaultSenderNamePlaceholder: '例如：Alex',
  defaultFromLabel: '默认发件邮箱（可选）',
  defaultFromPlaceholder: '例如：hi@example.com',
  accountIdOverrideLabel: '手动指定 Account ID（可选覆盖）',
  accountIdOverridePlaceholder: '自动从 Zone 发现，一般无需填写',
  defaultDaysLabel: '默认拉取路由日志天数',
  daysOption1: '最近 24 小时',
  daysOption7: '最近 7 天',
  daysOption14: '最近 14 天',
  daysOption31: '最近 31 天（上限）',
  autoRefreshLabel: '收件箱自动刷新',
  autoRefreshOff: '关闭（仅手动刷新）',
  autoRefresh15s: '每 15 秒',
  autoRefresh30s: '每 30 秒（推荐）',
  autoRefresh60s: '每 60 秒',
  autoRefresh5m: '每 5 分钟',
  autoRefreshHint:
    '切回窗口时也会自动立即同步（Cloudflare Analytics 日志本身约有 5–30 秒入库延迟）。',
  notifyNewMailLabel: '新邮件桌面通知',
  notifyNewMailDesc:
    '收到新路由邮件时弹出系统通知，并在窗口最小化时继续后台轮询（自动忽略垃圾邮件）。',
  notifyTestBtn: '测试通知',
  notifyTestTitle: 'CF Email',
  notifyTestBody: '桌面通知已开启，新路由邮件到达时将提醒你。',
  notifyTestDenied: '系统未授予通知权限，请在系统通知设置中允许 CF Email。',
  notifySingleTitle: '新路由邮件 · {to}',
  notifyMultiTitle: '收到 {count} 封新路由邮件',
  languageLabel: '界面语言',
  cancelBtn: '取消',
  savingBtn: '保存中...',
  saveSettingsBtn: '保存设置',

  // Non-Tauri notice
  nonTauriTitle: '请通过 Tauri 桌面端启动 CF Email',
  nonTauriBody:
    '当前页面运行在普通浏览器环境中，无法访问本机钥匙串与 Rust Cloudflare API 客户端。请在项目目录执行：',

  // Helpers
  imageFileFilterName: '图片文件',
  missingInlineImage: '[未找到内联图片: {cid}]',
  plainImagePlaceholder: '[图片: {alt}]',
  plainImageGeneric: '[图片]',
  justNow: '刚刚',
  minutesAgo: '{n} 分钟前',
  hoursAgo: '{n} 小时前',
  daysAgo: '{n} 天前',
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  en,
  'zh-CN': zhCN,
};

export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const template = dictionaries[locale][key];

  if (!vars) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    name in vars ? String(vars[name]) : `{${name}}`,
  );
}

export function detectInitialLocale(): Locale {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(STORAGE_KEY);

    if (saved === 'en' || saved === 'zh-CN') {
      return saved;
    }

    if (window.navigator.language.toLowerCase().startsWith('zh')) {
      return 'zh-CN';
    }
  }

  return 'en';
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (key, vars) => translate('en', key, vars),
});

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale?: Locale;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(
    () => initialLocale ?? detectInitialLocale(),
  );

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
