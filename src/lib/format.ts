import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { DraftAttachment, DraftInlineImage, EmailAddress } from '../types/mail';

export const MAX_MESSAGE_BYTES = 25 * 1024 * 1024;

export function parseSingleAddress(raw: string): EmailAddress | null {
  const trimmed = raw.trim();

  if (!trimmed) {
    return null;
  }

  const lt = trimmed.lastIndexOf('<');
  const gt = trimmed.lastIndexOf('>');

  if (lt !== -1 && gt > lt) {
    const address = trimmed.slice(lt + 1, gt).trim();

    if (!address) {
      return null;
    }

    const name = trimmed.slice(0, lt).trim().replace(/^"(.*)"$/, '$1').trim();

    return name ? { address, name } : { address };
  }

  return { address: trimmed };
}

export function parseAddressList(input: string): EmailAddress[] {
  const results: EmailAddress[] = [];
  let current = '';
  let inQuotes = false;

  for (const ch of input) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }

    if (!inQuotes && (ch === ',' || ch === ';' || ch === '\n')) {
      const parsed = parseSingleAddress(current);

      if (parsed) {
        results.push(parsed);
      }

      current = '';
      continue;
    }

    current += ch;
  }

  const tail = parseSingleAddress(current);

  if (tail) {
    results.push(tail);
  }

  return results;
}

export function formatAddress(addr: EmailAddress): string {
  const name = addr.name?.trim();

  if (!name) {
    return addr.address;
  }

  if (name.includes(',') || name.includes('"')) {
    return `"${name.replaceAll('"', '\\"')}" <${addr.address}>`;
  }

  return `${name} <${addr.address}>`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(iso: string, locale: Locale = 'en'): string {
  const timestamp = Date.parse(iso);

  if (Number.isNaN(timestamp)) {
    return iso;
  }

  const diffMs = Date.now() - timestamp;
  const diffSec = Math.floor(diffMs / 1000);

  if (diffSec < 60) {
    return translate(locale, 'justNow');
  }

  const diffMin = Math.floor(diffSec / 60);

  if (diffMin < 60) {
    return translate(locale, 'minutesAgo', { n: diffMin });
  }

  const diffHour = Math.floor(diffMin / 60);

  if (diffHour < 24) {
    return translate(locale, 'hoursAgo', { n: diffHour });
  }

  const diffDay = Math.floor(diffHour / 24);

  if (diffDay < 7) {
    return translate(locale, 'daysAgo', { n: diffDay });
  }

  const date = new Date(timestamp);

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatDateTime(iso: string, locale: Locale = 'en'): string {
  const timestamp = Date.parse(iso);

  if (Number.isNaN(timestamp)) {
    return iso;
  }

  return new Intl.DateTimeFormat(locale === 'zh-CN' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

export function sanitizeContentId(filename: string, existingIds: Set<string>): string {
  const stem = filename
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);

  const base = stem ? `img-${stem}` : 'img-inline';
  let candidate = base;
  let counter = 2;

  while (existingIds.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }

  return candidate;
}

export function estimatePayloadBytes(
  subject: string,
  text: string,
  html: string,
  attachments: DraftAttachment[],
  referencedInlineImages: DraftInlineImage[],
): number {
  const encoder = new TextEncoder();
  const bodySize =
    encoder.encode(subject).length +
    encoder.encode(text).length +
    encoder.encode(html).length;

  const attachmentSize = attachments.reduce(
    (sum, item) => sum + item.dataBase64.length + item.filename.length + item.mimeType.length + 128,
    0,
  );

  const inlineSize = referencedInlineImages.reduce(
    (sum, item) =>
      sum +
      item.dataBase64.length +
      item.filename.length +
      item.mimeType.length +
      item.contentId.length +
      128,
    0,
  );

  return bodySize + attachmentSize + inlineSize + 1024;
}

export function isValidEmailFormat(address: string): boolean {
  const trimmed = address.trim();

  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }

  const parts = trimmed.split('@');

  return parts.length === 2 && parts[0].length > 0 && parts[1].includes('.') && !parts[1].startsWith('.') && !parts[1].endsWith('.');
}
