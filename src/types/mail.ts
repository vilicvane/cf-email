export type TokenStorageBackend = 'none' | 'system_keyring' | 'local_file';

export type SendProvider = 'cloudflare_api' | 'smtp';

export type SmtpSecurity = 'start_tls' | 'tls' | 'none';

export interface SmtpConfig {
  host: string;
  port: number;
  security: SmtpSecurity;
  username: string;
}

export interface ZoneInfo {
  id: string;
  name: string;
  status: string;
  account_id: string;
  account_name: string;
}

export interface RoutingAddressRule {
  id: string;
  address: string;
  enabled: boolean;
  destinations: string[];
  action_type: string;
}

export interface SendingSubdomain {
  tag: string;
  name: string;
  enabled: boolean;
  return_path_domain: string | null;
  dkim_selector: string | null;
}

export interface ZoneEmailOverview {
  zone: ZoneInfo;
  routing_addresses: RoutingAddressRule[];
  catch_all_enabled: boolean | null;
  sending_subdomains: SendingSubdomain[];
  warnings: string[];
}

export interface AccountDiscovery {
  account_id: string | null;
  account_name: string | null;
  zones: ZoneEmailOverview[];
  warnings: string[];
}

export interface AppConfig {
  send_provider: SendProvider;
  smtp: SmtpConfig;
  account_id_override: string | null;
  default_sender_name: string | null;
  default_from_address: string | null;
  enabled_zone_ids: string[];
  default_days: number;
  auto_refresh_seconds: number;
  notify_on_new_mail: boolean;
  cached_discovery: AccountDiscovery | null;
}

export interface RoutedEmail {
  session_id: string | null;
  zone_id: string;
  zone_name: string;
  datetime: string;
  message_id: string | null;
  from: string | null;
  to: string | null;
  subject: string | null;
  status: string | null;
  action: string | null;
  spf: string | null;
  dkim: string | null;
  dmarc: string | null;
  arc: string | null;
  error_detail: string | null;
  is_ndr: boolean | null;
  is_spam: boolean | null;
  spam_score: number | null;
  spam_threshold: number | null;
  merged_stages: string[];
}

export interface RoutedEmailsResponse {
  emails: RoutedEmail[];
  warnings: string[];
}

export interface EmailAddress {
  address: string;
  name?: string | null;
}

export type AttachmentDisposition = 'attachment' | 'inline';

export interface AttachmentInput {
  filename: string;
  mime_type: string;
  data_base64: string;
  disposition: AttachmentDisposition;
  content_id?: string | null;
}

export interface SendEmailResult {
  message_id: string;
  delivered: string[];
  queued: string[];
  permanent_bounces: string[];
  suppressed_recipients: string[];
}

export interface SentMailRecord {
  id: string;
  sent_at: string;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  reply_to: EmailAddress | null;
  subject: string;
  markdown: string;
  html: string | null;
  attachment_names: string[];
  inline_image_count: number;
  in_reply_to: string | null;
  references: string[];
  result: SendEmailResult;
}

export interface BootstrapState {
  has_token: boolean;
  token_hint: string | null;
  token_storage: TokenStorageBackend;
  has_smtp_password: boolean;
  smtp_password_hint: string | null;
  smtp_password_storage: TokenStorageBackend;
  config: AppConfig;
  sent_history: SentMailRecord[];
}

export interface SaveSettingsInput {
  send_provider: SendProvider;
  smtp: SmtpConfig;
  smtp_password: string | null;
  clear_smtp_password: boolean;
  api_token: string | null;
  clear_token: boolean;
  account_id_override: string | null;
  default_sender_name: string | null;
  default_from_address: string | null;
  enabled_zone_ids: string[];
  default_days: number;
  auto_refresh_seconds: number;
  notify_on_new_mail: boolean;
}

export interface ReplyPreset {
  from_address: string;
  to_address: string;
  to_name: string | null;
  subject: string;
  in_reply_to: string | null;
  references: string[];
}

export interface ReadFileAttachmentResult {
  filename: string;
  mime_type: string;
  size_bytes: number;
  data_base64: string;
}

export interface SendMailCommandInput {
  provider_override?: SendProvider | null;
  account_id: string | null;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  reply_to: EmailAddress | null;
  subject: string;
  markdown: string;
  text: string | null;
  html: string | null;
  attachments: AttachmentInput[];
  in_reply_to: string | null;
  references: string[];
  extra_headers: Record<string, string>;
}

export interface SendMailCommandOutput {
  result: SendEmailResult;
  record: SentMailRecord;
}

export interface DraftAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface DraftInlineImage {
  contentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface ReplyContext {
  sourceKind: 'routed' | 'sent';
  originalFrom: string;
  originalTo: string;
  originalSubject: string;
  originalDatetime: string;
}

export interface ComposeDraft {
  fromAddress: string;
  fromName: string;
  toText: string;
  ccText: string;
  bccText: string;
  replyToText: string;
  subject: string;
  markdown: string;
  inReplyTo: string;
  references: string[];
  replyContext: ReplyContext | null;
  attachments: DraftAttachment[];
  inlineImages: DraftInlineImage[];
}

export type ActiveTab = 'routed' | 'compose' | 'sent';
