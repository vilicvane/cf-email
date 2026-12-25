import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Reply,
  Search,
  Settings,
  ShieldAlert,
} from 'lucide-react';

import { useI18n, type MessageKey } from '../i18n';
import { formatRelativeTime } from '../lib/format';
import type { RoutedEmail } from '../types/mail';

interface RoutedListProps {
  emails: RoutedEmail[];
  newEmailKeys: Set<string>;
  warnings: string[];
  loading: boolean;
  syncingBackground: boolean;
  autoRefreshSeconds: number;
  lastSyncedAt: number | null;
  error: string | null;
  hasToken: boolean;
  days: number;
  onChangeDays: (days: number) => void;
  selectedZoneName: string | null;
  selectedKey: string | null;
  onSelectEmail: (email: RoutedEmail) => void;
  onReplyEmail: (email: RoutedEmail) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

const DAY_OPTIONS: { value: number; key: MessageKey }[] = [
  { value: 1, key: 'day24h' },
  { value: 7, key: 'day7' },
  { value: 14, key: 'day14' },
  { value: 31, key: 'day31' },
];

export function routedEmailKey(email: RoutedEmail): string {
  return [
    email.zone_id,
    email.message_id ?? email.session_id ?? '',
    email.datetime,
    email.to ?? '',
    email.status ?? '',
  ].join('|');
}

function formatIntervalShort(seconds: number, locale: 'en' | 'zh-CN'): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    const mins = seconds / 60;

    return locale === 'zh-CN' ? `${mins} 分钟` : `${mins}m`;
  }

  return locale === 'zh-CN' ? `${seconds} 秒` : `${seconds}s`;
}

export function RoutedList({
  emails,
  newEmailKeys,
  warnings,
  loading,
  syncingBackground,
  autoRefreshSeconds,
  lastSyncedAt,
  error,
  hasToken,
  days,
  onChangeDays,
  selectedZoneName,
  selectedKey,
  onSelectEmail,
  onReplyEmail,
  onRefresh,
  onOpenSettings,
}: RoutedListProps) {
  const { locale, t } = useI18n();
  const [search, setSearch] = useState('');
  const [hideSpam, setHideSpam] = useState(true);
  const [onlyDelivered, setOnlyDelivered] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return emails.filter((item) => {
      if (hideSpam && item.is_spam) {
        return false;
      }

      if (onlyDelivered) {
        const status = (item.status ?? '').toLowerCase();
        const action = (item.action ?? '').toLowerCase();
        const matched =
          status.includes('deliver') ||
          status.includes('forward') ||
          action.includes('forward') ||
          action.includes('deliver');

        if (!matched) {
          return false;
        }
      }

      if (!q) {
        return true;
      }

      return [item.subject, item.from, item.to, item.message_id, item.zone_name]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(q));
    });
  }, [emails, hideSpam, onlyDelivered, search]);

  return (
    <section className="flex h-full w-[380px] shrink-0 flex-col border-r border-stone-200 bg-white">
      <div className="space-y-2.5 border-b border-stone-200 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-stone-900">
              {selectedZoneName
                ? t('routedZoneTitle', { zone: selectedZoneName })
                : t('routedAllTitle')}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-400">
              {hasToken && autoRefreshSeconds > 0 ? (
                <>
                  <span
                    className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                      syncingBackground || loading
                        ? 'animate-pulse bg-orange-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span className="truncate">
                    {syncingBackground
                      ? t('autoRefreshSyncing')
                      : t('autoRefreshStatus', {
                          interval: formatIntervalShort(autoRefreshSeconds, locale),
                          updated: lastSyncedAt
                            ? t('updatedTimeLabel', {
                                time: formatRelativeTime(
                                  new Date(lastSyncedAt).toISOString(),
                                  locale,
                                ),
                              })
                            : t('routedSubtitle'),
                        })}
                  </span>
                </>
              ) : (
                <span className="truncate">
                  {hasToken ? t('autoRefreshManual') : t('routedSubtitle')}
                </span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || syncingBackground || !hasToken}
            title={t('refreshRoutedTitle')}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-stone-200 text-stone-600 transition hover:bg-stone-50 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading || syncingBackground ? 'animate-spin' : ''}`}
            />
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchRoutedPlaceholder')}
            className="w-full rounded-lg border border-stone-200 bg-stone-50/70 py-1.5 pr-3 pl-8 text-xs text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-stone-100 p-0.5">
            {DAY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeDays(opt.value)}
                className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  days === opt.value
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {t(opt.key)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setHideSpam((v) => !v)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[11px] transition ${
                hideSpam
                  ? 'bg-stone-800 text-white'
                  : 'bg-stone-100 text-stone-500 hover:text-stone-800'
              }`}
            >
              {t('filterHideSpam')}
            </button>
            <button
              type="button"
              onClick={() => setOnlyDelivered((v) => !v)}
              className={`cursor-pointer rounded-md px-2 py-1 text-[11px] transition ${
                onlyDelivered
                  ? 'bg-stone-800 text-white'
                  : 'bg-stone-100 text-stone-500 hover:text-stone-800'
              }`}
            >
              {t('filterOnlyForwarded')}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="border-b border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="space-y-1 border-b border-amber-200 bg-amber-50/80 px-3.5 py-2 text-[11px] text-amber-800">
          {warnings.map((w, idx) => (
            <div key={idx} className="break-words">
              ⚠ {w}
            </div>
          ))}
        </div>
      )}

      <div className="flex-1 divide-y divide-stone-100 overflow-y-auto">
        {!hasToken ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Settings className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-stone-800">{t('notConnectedTitle')}</p>
            <p className="mt-1 text-xs leading-relaxed text-stone-500">
              {t('notConnectedBody')}
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-4 cursor-pointer rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-orange-700"
            >
              {t('openSettingsBtn')}
            </button>
          </div>
        ) : loading && emails.length === 0 ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="animate-pulse space-y-2 rounded-lg border border-stone-100 p-3">
                <div className="flex justify-between">
                  <div className="h-3 w-36 rounded bg-stone-200" />
                  <div className="h-3 w-12 rounded bg-stone-100" />
                </div>
                <div className="h-3.5 w-52 rounded bg-stone-200" />
                <div className="h-3 w-28 rounded bg-stone-100" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-stone-700">{t('noRoutedMatchTitle')}</p>
            <p className="mt-1 text-xs text-stone-400">
              {emails.length > 0 ? t('noRoutedFilteredHint') : t('noRoutedEmptyHint')}
            </p>
          </div>
        ) : (
          filtered.map((email) => {
            const key = routedEmailKey(email);
            const isSelected = key === selectedKey;
            const statusText = (email.status || email.action || '').toLowerCase();
            const isFailed =
              statusText.includes('drop') ||
              statusText.includes('reject') ||
              statusText.includes('fail') ||
              Boolean(email.error_detail);

            return (
              <div
                key={key}
                onClick={() => onSelectEmail(email)}
                className={`group relative cursor-pointer px-3.5 py-3 transition ${
                  isSelected
                    ? 'bg-orange-50/75 shadow-[inset_3px_0_0_0_#ea580c]'
                    : 'hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-stone-900">
                    {newEmailKeys.has(key) && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                    )}
                    <span className="truncate">{email.from || t('unknownSender')}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-stone-400 tabular-nums">
                    {formatRelativeTime(email.datetime, locale)}
                  </span>
                </div>

                <div className="mt-1 truncate text-[13px] font-medium text-stone-800">
                  {email.subject?.trim() || t('noSubject')}
                </div>

                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="max-w-[205px] truncate rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-600">
                    → {email.to || email.zone_name}
                  </span>

                  {email.is_spam && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                      <ShieldAlert className="h-2.5 w-2.5" />
                      {t('spamBadge')}
                    </span>
                  )}

                  {isFailed && !email.is_spam && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                      {email.status || email.action}
                    </span>
                  )}

                  <button
                    type="button"
                    title={t('quickReplyTitle')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onReplyEmail(email);
                    }}
                    className="ml-auto flex h-6 cursor-pointer items-center gap-1 rounded-md border border-stone-200 bg-white px-2 text-[11px] font-medium text-stone-700 opacity-0 shadow-2xs transition group-hover:opacity-100 hover:border-orange-300 hover:text-orange-700 focus:opacity-100"
                  >
                    <Reply className="h-3 w-3" />
                    {t('quickReplyBtn')}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
