import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';

import { translate, type Locale } from '../i18n';
import type { RoutedEmail } from '../types/mail';
import { isTauriRuntime } from './tauri';

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  try {
    let granted = await isPermissionGranted();

    if (!granted) {
      const permission = await requestPermission();
      granted = permission === 'granted';
    }

    return granted;
  } catch {
    return false;
  }
}

export async function notifyNewRoutedEmails(
  arrivedEmails: RoutedEmail[],
  locale: Locale,
): Promise<void> {
  const cleanEmails = arrivedEmails.filter((item) => !item.is_spam);

  if (cleanEmails.length === 0) {
    return;
  }

  const granted = await ensureNotificationPermission();

  if (!granted) {
    return;
  }

  const first = cleanEmails[0];
  const from = first.from?.trim() || translate(locale, 'unknownSender');
  const subject = first.subject?.trim() || translate(locale, 'noSubject');
  const target = first.to?.trim() || first.zone_name;

  try {
    if (cleanEmails.length === 1) {
      sendNotification({
        title: translate(locale, 'notifySingleTitle', { to: target }),
        body: `${from}\n${subject}`,
      });
    } else {
      sendNotification({
        title: translate(locale, 'notifyMultiTitle', { count: cleanEmails.length }),
        body: `${from} — ${subject}`,
      });
    }
  } catch {
    // Notification delivery failures should never interrupt mail polling.
  }
}

export async function sendTestDesktopNotification(locale: Locale): Promise<boolean> {
  const granted = await ensureNotificationPermission();

  if (!granted) {
    return false;
  }

  sendNotification({
    title: translate(locale, 'notifyTestTitle'),
    body: translate(locale, 'notifyTestBody'),
  });

  return true;
}
