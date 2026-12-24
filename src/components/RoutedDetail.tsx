import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Info,
  MailOpen,
  Reply,
  ShieldCheck,
} from 'lucide-react';

import { useI18n } from '../i18n';
import { formatDateTime } from '../lib/format';
import type { RoutedEmail } from '../types/mail';

interface RoutedDetailProps {
  email: RoutedEmail | null;
  onReply: (email: RoutedEmail) => void;
  onNewCompose: () => void;
}

function authBadgeClass(value: string | null): string {
  const normalized = (value ?? '').toLowerCase();

  if (normalized === 'pass') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }

  if (normalized === 'fail' || normalized === 'softfail') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }

  return 'bg-stone-100 text-stone-500 border-stone-200';
}

export function RoutedDetail({ email, onReply, onNewCompose }: RoutedDetailProps) {
  const { locale, t } = useI18n();
  const [copiedId, setCopiedId] = useState(false);

  if (!email) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-stone-50/50 px-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-stone-200 bg-white text-stone-400 shadow-2xs">
          <MailOpen className="h-5 w-5" />
        </div>
        <h2 className="text-sm font-medium text-stone-700">{t('selectRoutedTitle')}</h2>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-stone-400">
          {t('selectRoutedBody')}
        </p>
        <button
          type="button"
          onClick={onNewCompose}
          className="mt-4 cursor-pointer rounded-lg border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs transition hover:border-orange-300 hover:text-orange-700"
        >
          {t('composeNewBtn')}
        </button>
      </main>
    );
  }

  const handleCopyMessageId = async () => {
    if (!email.message_id) {
      return;
    }

    await navigator.clipboard.writeText(email.message_id);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  return (
    <main className="flex-1 overflow-y-auto bg-stone-50/50 p-6">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span className="rounded-md bg-stone-200/70 px-2 py-0.5 font-medium text-stone-700">
                {email.zone_name}
              </span>
              <span className="tabular-nums">{formatDateTime(email.datetime, locale)}</span>
              {email.status && (
                <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700">
                  {email.status}
                  {email.action && email.action.toLowerCase() !== 'unknown'
                    ? ` · ${email.action}`
                    : ''}
                </span>
              )}
            </div>

            <h2 className="text-lg leading-snug font-semibold text-stone-900">
              {email.subject?.trim() || t('noSubject')}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onReply(email)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-orange-700 active:scale-[0.99]"
          >
            <Reply className="h-4 w-4" />
            <span>{t('replyThisEmail')}</span>
          </button>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-2xs">
          <dl className="space-y-3 text-sm">
            <MetaRow label={t('metaFrom')}>
              <span className="font-medium break-all text-stone-900">
                {email.from || t('unknownValue')}
              </span>
            </MetaRow>

            <MetaRow label={t('metaRoutedTo')}>
              <span className="inline-flex rounded-md bg-orange-50 px-2 py-0.5 font-mono text-xs font-medium break-all text-orange-800 ring-1 ring-orange-200/80">
                {email.to || t('unknownValue')}
              </span>
            </MetaRow>

            <MetaRow label={t('metaMessageId')}>
              {email.message_id ? (
                <div className="flex items-center gap-2">
                  <code className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs break-all text-stone-700">
                    {email.message_id}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyMessageId}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-stone-200 px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-50"
                  >
                    {copiedId ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        {t('copied')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        {t('copy')}
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <span className="text-xs text-amber-700">{t('noMessageIdNote')}</span>
              )}
            </MetaRow>

            <MetaRow label={t('metaAuth')}>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['SPF', 'DKIM', 'DMARC', 'ARC'] as const).map((label) => {
                  const val =
                    label === 'SPF'
                      ? email.spf
                      : label === 'DKIM'
                        ? email.dkim
                        : label === 'DMARC'
                          ? email.dmarc
                          : email.arc;

                  return (
                    <span
                      key={label}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${authBadgeClass(val)}`}
                    >
                      <ShieldCheck className="h-3 w-3 opacity-75" />
                      {label}: {val || 'none'}
                    </span>
                  );
                })}
              </div>
            </MetaRow>

            {(email.is_spam !== null || email.spam_score !== null) && (
              <MetaRow label={t('metaSpam')}>
                <span className="text-xs text-stone-600 tabular-nums">
                  {email.is_spam ? t('spamFlagged') : t('spamClean')}
                  {email.spam_score !== null &&
                    ` · ${t('spamScore', { score: email.spam_score })}`}
                  {email.spam_threshold !== null &&
                    ` / ${t('spamThreshold', { threshold: email.spam_threshold })}`}
                </span>
              </MetaRow>
            )}

            {email.merged_stages.length > 1 && (
              <MetaRow label={t('metaStages')}>
                <span className="text-xs text-stone-500">
                  {t('mergedStagesDesc', {
                    count: email.merged_stages.length,
                    stages: email.merged_stages.join(' → '),
                  })}
                </span>
              </MetaRow>
            )}
          </dl>

          {email.error_detail && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">{t('routingErrorTitle')}</div>
                <div className="mt-0.5 font-mono text-[11px] break-all">
                  {email.error_detail}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-stone-200/80 bg-white/70 px-4 py-3.5 text-xs leading-relaxed text-stone-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
          <div>
            {t('analyticsNoticePrefix')}
            <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px]">
              Message-ID
            </code>
            {t('analyticsNoticeMiddle')}
            <strong className="font-medium text-stone-800">{t('replyThisEmail')}</strong>
            {t('analyticsNoticeMiddle2')}
            <code className="font-mono text-[11px]">
              {email.to || t('defaultRoutedAddrFallback')}
            </code>
            {t('analyticsNoticeSuffix')}
          </div>
        </div>
      </div>
    </main>
  );
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[118px_1fr] items-baseline gap-3">
      <dt className="text-xs font-medium text-stone-400">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
