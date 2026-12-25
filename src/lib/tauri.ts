import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

import type {
  AccountDiscovery,
  BootstrapState,
  ReadFileAttachmentResult,
  ReplyPreset,
  RoutedEmail,
  RoutedEmailsResponse,
  SaveSettingsInput,
  SendMailCommandInput,
  SendMailCommandOutput,
  SentMailRecord,
  SmtpConfig,
} from '../types/mail';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function getBootstrapState(): Promise<BootstrapState> {
  return invoke<BootstrapState>('get_bootstrap_state');
}

export async function saveSettings(input: SaveSettingsInput): Promise<BootstrapState> {
  return invoke<BootstrapState>('save_settings', { input });
}

export async function testSmtpConnection(
  smtp: SmtpConfig,
  passwordOverride: string | null = null,
): Promise<void> {
  return invoke<void>('test_smtp_connection', {
    smtp,
    passwordOverride,
  });
}

export async function syncCloudflareAccount(
  tokenOverride: string | null = null,
): Promise<AccountDiscovery> {
  return invoke<AccountDiscovery>('sync_cloudflare_account', {
    tokenOverride,
  });
}

export async function fetchRoutedEmails(
  days: number,
  zoneIds: string[] | null = null,
  limitPerZone = 200,
): Promise<RoutedEmailsResponse> {
  return invoke<RoutedEmailsResponse>('fetch_routed_emails', {
    days,
    zoneIds,
    limitPerZone,
  });
}

export async function buildReplyFromRouted(email: RoutedEmail): Promise<ReplyPreset> {
  return invoke<ReplyPreset>('build_reply_from_routed', { email });
}

export async function readAttachmentFile(path: string): Promise<ReadFileAttachmentResult> {
  return invoke<ReadFileAttachmentResult>('read_attachment_file', { path });
}

export async function sendEmail(input: SendMailCommandInput): Promise<SendMailCommandOutput> {
  return invoke<SendMailCommandOutput>('send_email', { input });
}

export async function listSentHistory(): Promise<SentMailRecord[]> {
  return invoke<SentMailRecord[]>('list_sent_history');
}

export async function deleteSentRecord(id: string): Promise<SentMailRecord[]> {
  return invoke<SentMailRecord[]>('delete_sent_record', { id });
}

export async function pickFilesNative(options: {
  multiple?: boolean;
  imagesOnly?: boolean;
  imageFilterLabel?: string;
}): Promise<ReadFileAttachmentResult[]> {
  const selected = await open({
    multiple: options.multiple ?? true,
    directory: false,
    filters: options.imagesOnly
      ? [
          {
            name: options.imageFilterLabel ?? 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
          },
        ]
      : undefined,
  });

  if (!selected) {
    return [];
  }

  const paths = Array.isArray(selected) ? selected : [selected];
  const results: ReadFileAttachmentResult[] = [];

  for (const path of paths) {
    results.push(await readAttachmentFile(path));
  }

  return results;
}

export function readBrowserFileAsBase64(file: File): Promise<ReadFileAttachmentResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error(`Failed to read file ${file.name}`));
        return;
      }

      const commaIdx = result.indexOf(',');
      const dataBase64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;

      resolve({
        filename: file.name || 'image.png',
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        data_base64: dataBase64,
      });
    };

    reader.onerror = () => reject(new Error(`Failed to read file ${file.name}`));
    reader.readAsDataURL(file);
  });
}
