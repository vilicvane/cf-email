import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CopyPlus,
  Image,
  Paperclip,
  Reply,
  Search,
  Send,
  Trash2,
} from 'lucide-react';

import { useI18n } from '../i18n';
import { formatAddress, formatDateTime, formatRelativeTime } from '../lib/format';
import type { SentMailRecord } from '../types/mail';

interface SentListProps {
  records: SentMailRecord[];
  onFollowUp: (record: SentMailRecord) => void;
  onReuseAsDraft: (record: SentMailRecord) => void;
  onDelete: (id: string) => void;
}

export function SentList({
  records,
  onFollowUp,
  onReuseAsDraft,
  onDelete,
}: SentListProps) {
  const { locale, t } = useI18n();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.id ?? null);
  const [bodyMode, setBodyMode] = useState<'preview' | 'markdown'>('preview');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) {
      return records;
    }

    return records.filter((item) => {
      const haystacks = [
        item.subject,
        item.from.address,
        ...item.to.map((r) => r.address),
        item.markdown,
        item.result.message_id,
      ];

      return haystacks.some((s) => s.toLowerCase().includes(q));
    });
  }, [records, search]);

  const selected =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const sanitizedHtml = useMemo(() => {
    if (!selected?.html) {
      return '';
    }

    return DOMPurify.sanitize(selected.html);
  }, [selected]);

  return (
    <div className="flex h-full flex-1 overflow-hidden">
      <section className="flex h-full w-[380px] shrink-0 flex-col border-r border-stone-200 bg-white">
        <div className="space-y-2.5 border-b border-stone-200 px-3.5 py-3">
          <div>
            <h1 className="text-sm font-semibold text-stone-900">{t('sentTitle')}</h1>
            <p className="text-[11px] text-stone-400">{t('sentSubtitle')}</p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchSentPlaceholder')}
              className="w-full rounded-lg border border-stone-200 bg-stone-50/70 py-1.5 pr-3 pl-8 text-xs text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-stone-100 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-400">
                <Send className="h-4 w-4" />
              </div>
              <p className="text-sm font-medium text-stone-700">{t('noSentTitle')}</p>
              <p className="mt-1 text-xs text-stone-400">{t('noSentBody')}</p>
            </div>
          ) : (
            filtered.map((item) => {
              const isSelected = selected?.id === item.id;
              const hasIssues =
                item.result.permanent_bounces.length > 0 ||
                item.result.suppressed_recipients.length > 0;

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`cursor-pointer px-3.5 py-3 transition ${
                    isSelected
                      ? 'bg-orange-50/75 shadow-[inset_3px_0_0_0_#ea580c]'
                      : 'hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-stone-900">
                      {item.to.map((r) => r.address).join(', ')}
                    </span>
                    <span className="shrink-0 text-[11px] text-stone-400 tabular-nums">
                      {formatRelativeTime(item.sent_at, locale)}
                    </span>
                  </div>

                  <div className="mt-1 truncate text-[13px] font-medium text-stone-800">
                    {item.subject}
                  </div>

                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                    <span className="truncate font-mono text-[10px] text-stone-400">
                      from {item.from.address}
                    </span>

                    {item.attachment_names.length > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px]">
                        <Paperclip className="h-2.5 w-2.5" />
                        {item.attachment_names.length}
                      </span>
                    )}

                    {item.inline_image_count > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px]">
                        <Image className="h-2.5 w-2.5" />
                        {item.inline_image_count}
                      </span>
                    )}

                    {hasIssues && (
                      <span className="ml-auto rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                        {t('sentIssueBadge')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <main className="flex-1 overflow-y-auto bg-stone-50/50 p-6">
        {!selected ? (
          <div className="flex h-full items-center justify-center text-xs text-stone-400">
            {t('selectSentHint')}
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs text-stone-400 tabular-nums">
                  {t('sentAtLabel', { time: formatDateTime(selected.sent_at, locale) })}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-stone-900">
                  {selected.subject}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onFollowUp(selected)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-orange-700"
                >
                  <Reply className="h-3.5 w-3.5" />
                  {t('followUpBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => onReuseAsDraft(selected)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                  {t('reuseDraftBtn')}
                </button>
                <button
                  type="button"
                  title={t('deleteRecordTitle')}
                  onClick={() => onDelete(selected.id)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4 text-xs shadow-2xs">
              <InfoLine label="From" value={formatAddress(selected.from)} mono />
              <InfoLine
                label="To"
                value={selected.to.map(formatAddress).join(', ')}
              />
              {selected.cc.length > 0 && (
                <InfoLine
                  label="Cc"
                  value={selected.cc.map(formatAddress).join(', ')}
                />
              )}
              {selected.bcc.length > 0 && (
                <InfoLine
                  label="Bcc"
                  value={selected.bcc.map(formatAddress).join(', ')}
                />
              )}
              {selected.reply_to && (
                <InfoLine label="Reply-To" value={formatAddress(selected.reply_to)} />
              )}
              <InfoLine label="Message-ID" value={selected.result.message_id} mono />
              {selected.in_reply_to && (
                <InfoLine label="In-Reply-To" value={selected.in_reply_to} mono />
              )}
              {selected.attachment_names.length > 0 && (
                <InfoLine
                  label={t('metaAttachments')}
                  value={selected.attachment_names.join(' · ')}
                />
              )}

              <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-2">
                {selected.result.delivered.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    {t('statusDelivered', { list: selected.result.delivered.join(', ') })}
                  </span>
                )}
                {selected.result.queued.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-1 text-[11px] text-sky-700">
                    <Clock className="h-3 w-3" />
                    {t('statusQueued', { list: selected.result.queued.join(', ') })}
                  </span>
                )}
                {selected.result.permanent_bounces.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
                    <AlertCircle className="h-3 w-3" />
                    {t('statusBounced', {
                      list: selected.result.permanent_bounces.join(', '),
                    })}
                  </span>
                )}
                {selected.result.suppressed_recipients.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    <AlertCircle className="h-3 w-3" />
                    {t('statusSuppressed', {
                      list: selected.result.suppressed_recipients.join(', '),
                    })}
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs">
              <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2">
                <span className="text-xs font-medium text-stone-500">
                  {t('bodyHeading')}
                </span>
                <div className="inline-flex rounded-md bg-stone-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBodyMode('preview')}
                    className={`cursor-pointer rounded px-2 py-0.5 ${
                      bodyMode === 'preview'
                        ? 'bg-white font-medium text-stone-900 shadow-2xs'
                        : 'text-stone-500'
                    }`}
                  >
                    {t('bodyPreviewTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBodyMode('markdown')}
                    className={`cursor-pointer rounded px-2 py-0.5 ${
                      bodyMode === 'markdown'
                        ? 'bg-white font-medium text-stone-900 shadow-2xs'
                        : 'text-stone-500'
                    }`}
                  >
                    {t('bodyMarkdownTab')}
                  </button>
                </div>
              </div>

              <div className="p-5">
                {bodyMode === 'preview' && sanitizedHtml ? (
                  <div
                    className="text-sm"
                    dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                  />
                ) : (
                  <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap text-stone-700">
                    {selected.markdown}
                  </pre>
                )}

                {selected.inline_image_count > 0 && bodyMode === 'preview' && (
                  <p className="mt-4 text-[11px] text-stone-400">
                    {t('inlineCacheNote', { count: selected.inline_image_count })}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function InfoLine({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-2">
      <span className="text-stone-400">{label}</span>
      <span className={`break-all text-stone-800 ${mono ? 'font-mono text-[11px]' : ''}`}>
        {value}
      </span>
    </div>
  );
}
