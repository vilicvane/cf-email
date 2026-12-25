import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  Bold,
  CheckCircle2,
  Cloud,
  Code,
  Columns2,
  Eye,
  FileCode2,
  FileText,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Paperclip,
  PenLine,
  Quote,
  Reply,
  RotateCcw,
  Send,
  Server,
  Trash2,
  X,
} from 'lucide-react';

import { useI18n } from '../i18n';
import {
  MAX_MESSAGE_BYTES,
  estimatePayloadBytes,
  formatBytes,
  isValidEmailFormat,
  parseAddressList,
  parseSingleAddress,
  sanitizeContentId,
} from '../lib/format';
import {
  extractReferencedContentIds,
  markdownToPlainText,
  renderMarkdownToEmailHtml,
  renderMarkdownToPreviewHtml,
} from '../lib/markdown';
import { isTauriRuntime, pickFilesNative, readBrowserFileAsBase64 } from '../lib/tauri';
import type {
  AccountDiscovery,
  AttachmentInput,
  ComposeDraft,
  DraftAttachment,
  DraftInlineImage,
  ReadFileAttachmentResult,
  SendEmailResult,
  SendMailCommandInput,
  SendProvider,
  SmtpConfig,
} from '../types/mail';

interface ComposerProps {
  draft: ComposeDraft;
  onChangeDraft: (updater: (prev: ComposeDraft) => ComposeDraft) => void;
  onResetDraft: () => void;
  discovery: AccountDiscovery | null;
  hasToken: boolean;
  defaultProvider: SendProvider;
  smtpConfig: SmtpConfig;
  sending: boolean;
  lastResult: SendEmailResult | null;
  sendError: string | null;
  onSend: (payload: SendMailCommandInput) => Promise<void>;
  onOpenSettings: () => void;
}

type EditorViewMode = 'write' | 'split' | 'preview';

export function Composer({
  draft,
  onChangeDraft,
  onResetDraft,
  discovery,
  hasToken,
  defaultProvider,
  smtpConfig,
  sending,
  lastResult,
  sendError,
  onSend,
  onOpenSettings,
}: ComposerProps) {
  const { locale, t } = useI18n();
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
  const [activeProvider, setActiveProvider] = useState<SendProvider>(defaultProvider);
  const [showCcBcc, setShowCcBcc] = useState(
    Boolean(draft.ccText || draft.bccText || draft.replyToText),
  );
  const [showThreadHeaders, setShowThreadHeaders] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<'editor' | 'attachments' | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const inlineImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveProvider(defaultProvider);
  }, [defaultProvider]);

  const hasSmtp = Boolean(smtpConfig.host.trim());
  const canSendCurrent = activeProvider === 'smtp' ? hasSmtp : hasToken;

  useEffect(() => {
    if (draft.ccText || draft.bccText || draft.replyToText) {
      setShowCcBcc(true);
    }
  }, [draft.ccText, draft.bccText, draft.replyToText]);

  const fromSuggestions = useMemo(() => {
    const items = new Set<string>();

    for (const overview of discovery?.zones ?? []) {
      for (const rule of overview.routing_addresses) {
        if (rule.enabled) {
          items.add(rule.address);
        }
      }
    }

    return Array.from(items).sort();
  }, [discovery]);

  const sendingDomains = useMemo(() => {
    const domains = new Set<string>();

    for (const overview of discovery?.zones ?? []) {
      for (const sub of overview.sending_subdomains) {
        if (sub.enabled) {
          domains.add(sub.name.toLowerCase());
        }
      }
    }

    return domains;
  }, [discovery]);

  const fromDomainWarning = useMemo(() => {
    if (activeProvider !== 'cloudflare_api') {
      return null;
    }

    const addr = draft.fromAddress.trim().toLowerCase();
    const at = addr.lastIndexOf('@');

    if (at <= 0 || sendingDomains.size === 0) {
      return null;
    }

    const domain = addr.slice(at + 1);

    if (sendingDomains.has(domain)) {
      return null;
    }

    for (const allowed of sendingDomains) {
      if (allowed.startsWith('*.') && domain.endsWith(allowed.slice(1))) {
        return null;
      }
    }

    return t('fromDomainWarn', { domain });
  }, [activeProvider, draft.fromAddress, sendingDomains, t]);

  const referencedCids = useMemo(
    () => extractReferencedContentIds(draft.markdown),
    [draft.markdown],
  );

  const referencedInlineImages = useMemo(
    () => draft.inlineImages.filter((img) => referencedCids.has(img.contentId)),
    [draft.inlineImages, referencedCids],
  );

  const emailHtml = useMemo(
    () => renderMarkdownToEmailHtml(draft.markdown),
    [draft.markdown],
  );

  const plainText = useMemo(
    () => markdownToPlainText(draft.markdown, locale),
    [draft.markdown, locale],
  );

  const previewHtml = useMemo(() => {
    const raw = renderMarkdownToPreviewHtml(draft.markdown, draft.inlineImages, locale);

    return DOMPurify.sanitize(raw, {
      ADD_ATTR: ['target', 'rel'],
    });
  }, [draft.markdown, draft.inlineImages, locale]);

  const estimatedBytes = useMemo(
    () =>
      estimatePayloadBytes(
        draft.subject,
        plainText,
        emailHtml,
        draft.attachments,
        referencedInlineImages,
      ),
    [draft.subject, plainText, emailHtml, draft.attachments, referencedInlineImages],
  );

  const sizePercent = Math.min(100, Math.round((estimatedBytes / MAX_MESSAGE_BYTES) * 100));
  const isOverSize = estimatedBytes > MAX_MESSAGE_BYTES;

  const insertAtCursor = (
    snippet: string,
    wrapSelection?: { prefix: string; suffix: string; placeholder: string },
  ) => {
    const el = textareaRef.current;

    if (!el) {
      onChangeDraft((prev) => ({ ...prev, markdown: `${prev.markdown}${snippet}` }));
      return;
    }

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const current = draft.markdown;

    let replacement = snippet;
    let nextCursorStart = start + snippet.length;
    let nextCursorEnd = nextCursorStart;

    if (wrapSelection) {
      const selected = current.slice(start, end) || wrapSelection.placeholder;
      replacement = `${wrapSelection.prefix}${selected}${wrapSelection.suffix}`;
      nextCursorStart = start + wrapSelection.prefix.length;
      nextCursorEnd = nextCursorStart + selected.length;
    }

    const updated = current.slice(0, start) + replacement + current.slice(end);
    onChangeDraft((prev) => ({ ...prev, markdown: updated }));

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursorStart, nextCursorEnd);
    });
  };

  const addInlineImagesFromResults = (files: ReadFileAttachmentResult[]) => {
    if (files.length === 0) {
      return;
    }

    const existingIds = new Set(draft.inlineImages.map((item) => item.contentId));
    const added: DraftInlineImage[] = [];

    for (const file of files) {
      const contentId = sanitizeContentId(file.filename, existingIds);
      existingIds.add(contentId);

      added.push({
        contentId,
        filename: file.filename,
        mimeType: file.mime_type || 'image/png',
        sizeBytes: file.size_bytes,
        dataBase64: file.data_base64,
      });
    }

    const markdownSnippets = added
      .map((img) => `![${img.filename}](cid:${img.contentId})`)
      .join('\n');

    const el = textareaRef.current;
    const start = el ? el.selectionStart : draft.markdown.length;
    const end = el ? el.selectionEnd : draft.markdown.length;

    onChangeDraft((prev) => {
      const prefix = prev.markdown.slice(0, start);
      const suffix = prev.markdown.slice(end);
      const sepBefore = prefix.length > 0 && !prefix.endsWith('\n') ? '\n' : '';
      const sepAfter = suffix.length > 0 && !suffix.startsWith('\n') ? '\n' : '';

      return {
        ...prev,
        markdown: `${prefix}${sepBefore}${markdownSnippets}${sepAfter}${suffix}`,
        inlineImages: [...prev.inlineImages, ...added],
      };
    });
  };

  const addAttachmentsFromResults = (files: ReadFileAttachmentResult[]) => {
    if (files.length === 0) {
      return;
    }

    const added: DraftAttachment[] = files.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      filename: file.filename,
      mimeType: file.mime_type || 'application/octet-stream',
      sizeBytes: file.size_bytes,
      dataBase64: file.data_base64,
    }));

    onChangeDraft((prev) => ({
      ...prev,
      attachments: [...prev.attachments, ...added],
    }));
  };

  const handlePickAttachments = async () => {
    setLocalError(null);

    if (isTauriRuntime()) {
      try {
        const picked = await pickFilesNative({ multiple: true, imagesOnly: false });
        addAttachmentsFromResults(picked);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    attachmentInputRef.current?.click();
  };

  const handlePickInlineImages = async () => {
    setLocalError(null);

    if (isTauriRuntime()) {
      try {
        const picked = await pickFilesNative({
          multiple: true,
          imagesOnly: true,
          imageFilterLabel: t('imageFileFilterName'),
        });
        addInlineImagesFromResults(picked);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    inlineImageInputRef.current?.click();
  };

  const handleBrowserFileInput = async (files: FileList | null, asInline: boolean) => {
    if (!files || files.length === 0) {
      return;
    }

    setLocalError(null);

    try {
      const results = await Promise.all(
        Array.from(files).map((file) => readBrowserFileAsBase64(file)),
      );

      if (asInline) {
        addInlineImagesFromResults(results);
      } else {
        addAttachmentsFromResults(results);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleEditorPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);

    if (imageFiles.length === 0) {
      return;
    }

    e.preventDefault();
    setLocalError(null);

    try {
      const results = await Promise.all(
        imageFiles.map(async (file, index) => {
          const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const named =
            file.name && file.name !== 'image.png'
              ? file
              : new File([file], `paste-${Date.now()}-${index + 1}.${ext}`, {
                  type: file.type,
                });

          return readBrowserFileAsBase64(named);
        }),
      );

      addInlineImagesFromResults(results);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleEditorDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragTarget(null);

    const files = Array.from(e.dataTransfer.files);

    if (files.length === 0) {
      return;
    }

    setLocalError(null);

    const images = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));

    try {
      if (images.length > 0) {
        const inlineResults = await Promise.all(images.map(readBrowserFileAsBase64));
        addInlineImagesFromResults(inlineResults);
      }

      if (others.length > 0) {
        const attachmentResults = await Promise.all(others.map(readBrowserFileAsBase64));
        addAttachmentsFromResults(attachmentResults);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAttachmentsDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragTarget(null);

    const files = Array.from(e.dataTransfer.files);

    if (files.length === 0) {
      return;
    }

    setLocalError(null);

    try {
      const results = await Promise.all(files.map(readBrowserFileAsBase64));
      addAttachmentsFromResults(results);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmit = async () => {
    setLocalError(null);

    if (!canSendCurrent) {
      onOpenSettings();
      return;
    }

    const fromAddress = draft.fromAddress.trim();

    if (!isValidEmailFormat(fromAddress)) {
      setLocalError(t('errInvalidFrom'));
      return;
    }

    const to = parseAddressList(draft.toText);
    const cc = parseAddressList(draft.ccText);
    const bcc = parseAddressList(draft.bccText);

    if (to.length + cc.length + bcc.length === 0) {
      setLocalError(t('errMissingRecipient'));
      return;
    }

    for (const addr of [...to, ...cc, ...bcc]) {
      if (!isValidEmailFormat(addr.address)) {
        setLocalError(t('errInvalidRecipient', { address: addr.address }));
        return;
      }
    }

    const replyTo = draft.replyToText.trim()
      ? parseSingleAddress(draft.replyToText)
      : null;

    if (replyTo && !isValidEmailFormat(replyTo.address)) {
      setLocalError(t('errInvalidReplyTo', { address: replyTo.address }));
      return;
    }

    if (!draft.subject.trim()) {
      setLocalError(t('errMissingSubject'));
      return;
    }

    if (!draft.markdown.trim()) {
      setLocalError(t('errMissingBody'));
      return;
    }

    if (isOverSize) {
      setLocalError(t('errOverSize'));
      return;
    }

    const attachments: AttachmentInput[] = [
      ...draft.attachments.map((att) => ({
        filename: att.filename,
        mime_type: att.mimeType,
        data_base64: att.dataBase64,
        disposition: 'attachment' as const,
      })),
      ...referencedInlineImages.map((img) => ({
        filename: img.filename,
        mime_type: img.mimeType,
        data_base64: img.dataBase64,
        disposition: 'inline' as const,
        content_id: img.contentId,
      })),
    ];

    await onSend({
      provider_override: activeProvider,
      account_id: null,
      from: draft.fromName.trim()
        ? { address: fromAddress, name: draft.fromName.trim() }
        : { address: fromAddress },
      to,
      cc,
      bcc,
      reply_to: replyTo,
      subject: draft.subject.trim(),
      markdown: draft.markdown,
      text: plainText || draft.markdown.trim(),
      html: emailHtml || null,
      attachments,
      in_reply_to: draft.inReplyTo.trim() || null,
      references: draft.references.filter((r) => r.trim().length > 0),
      extra_headers: {},
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !sending) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const activeError = localError || sendError;

  const replyLabel = draft.replyContext
    ? draft.replyContext.sourceKind === 'routed'
      ? t('replyFromRoutedLabel')
      : t('followUpSentLabel')
    : t('replyModeFallback');

  return (
    <main
      className="flex h-full flex-1 flex-col overflow-hidden bg-white"
      onKeyDown={handleKeyDown}
    >
      <input
        ref={attachmentInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleBrowserFileInput(e.target.files, false);
          e.target.value = '';
        }}
      />
      <input
        ref={inlineImageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleBrowserFileInput(e.target.files, true);
          e.target.value = '';
        }}
      />

      {(draft.replyContext || draft.inReplyTo) && (
        <div className="border-b border-orange-200/80 bg-orange-50/70 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-orange-950">
              <Reply className="h-3.5 w-3.5 shrink-0 text-orange-600" />
              <span className="font-medium">{replyLabel}</span>
              {draft.replyContext && (
                <span className="truncate text-orange-800/80">
                  {draft.replyContext.originalFrom} → {draft.replyContext.originalTo}
                </span>
              )}
              {draft.inReplyTo && (
                <code className="hidden rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-orange-900 sm:inline">
                  In-Reply-To: {draft.inReplyTo}
                </code>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowThreadHeaders((v) => !v)}
                className="cursor-pointer text-[11px] font-medium text-orange-700 hover:underline"
              >
                {showThreadHeaders ? t('hideThreadHeaders') : t('editThreadHeaders')}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    inReplyTo: '',
                    references: [],
                    replyContext: null,
                  }))
                }
                className="cursor-pointer rounded p-0.5 text-orange-700 hover:bg-orange-200/50"
                title={t('clearThreadTitle')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {showThreadHeaders && (
            <div className="mt-2 grid grid-cols-1 gap-2 border-t border-orange-200/60 pt-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-0.5 block text-[10px] font-medium text-orange-900">
                  In-Reply-To Message-ID
                </span>
                <input
                  type="text"
                  value={draft.inReplyTo}
                  onChange={(e) =>
                    onChangeDraft((prev) => ({ ...prev, inReplyTo: e.target.value }))
                  }
                  placeholder="<message-id@example.com>"
                  className="w-full rounded border border-orange-200 bg-white px-2 py-1 font-mono text-[11px] text-stone-800 focus:border-orange-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-0.5 block text-[10px] font-medium text-orange-900">
                  {t('referencesLabel')}
                </span>
                <input
                  type="text"
                  value={draft.references.join(' ')}
                  onChange={(e) =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      references: e.target.value
                        .split(/\s+/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  placeholder="<root@example.com> <prev@example.com>"
                  className="w-full rounded border border-orange-200 bg-white px-2 py-1 font-mono text-[11px] text-stone-800 focus:border-orange-500 focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>
      )}

      <div className="divide-y divide-stone-100 border-b border-stone-200 px-5 text-sm">
        <div className="flex flex-wrap items-center gap-2 py-2">
          <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
            {t('fieldFrom')}
          </label>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <input
              type="email"
              list="cf-from-addresses"
              value={draft.fromAddress}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, fromAddress: e.target.value }))
              }
              placeholder={t('fromPlaceholder')}
              className="min-w-[220px] flex-1 font-mono text-xs text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:outline-none"
            />
            <datalist id="cf-from-addresses">
              {fromSuggestions.map((addr) => (
                <option key={addr} value={addr} />
              ))}
            </datalist>

            <input
              type="text"
              value={draft.fromName}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, fromName: e.target.value }))
              }
              placeholder={t('fromNamePlaceholder')}
              className="w-44 rounded-md border border-stone-200/80 bg-stone-50/70 px-2 py-1 text-xs text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {fromDomainWarning && (
          <div className="flex items-center gap-1.5 py-1.5 text-[11px] text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{fromDomainWarning}</span>
          </div>
        )}

        <div className="flex items-center gap-2 py-2">
          <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
            {t('fieldTo')}
          </label>
          <input
            type="text"
            value={draft.toText}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, toText: e.target.value }))
            }
            placeholder={t('toPlaceholder')}
            className="min-w-0 flex-1 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowCcBcc((v) => !v)}
            className="shrink-0 cursor-pointer rounded px-2 py-0.5 text-[11px] text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            {showCcBcc ? t('hideCcBcc') : t('showCcBcc')}
          </button>
          {!draft.inReplyTo && (
            <button
              type="button"
              onClick={() => setShowThreadHeaders((v) => !v)}
              className="shrink-0 cursor-pointer rounded px-2 py-0.5 text-[11px] text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              {t('manualThreadHeaders')}
            </button>
          )}
        </div>

        {!draft.replyContext && !draft.inReplyTo && showThreadHeaders && (
          <div className="flex items-center gap-2 py-2">
            <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
              In-Reply-To
            </label>
            <input
              type="text"
              value={draft.inReplyTo}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, inReplyTo: e.target.value }))
              }
              placeholder={t('inReplyToPlaceholder')}
              className="min-w-0 flex-1 font-mono text-xs text-stone-800 placeholder:font-sans placeholder:text-stone-400 focus:outline-none"
            />
          </div>
        )}

        {showCcBcc && (
          <>
            <div className="flex items-center gap-2 py-2">
              <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
                {t('fieldCc')}
              </label>
              <input
                type="text"
                value={draft.ccText}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, ccText: e.target.value }))
                }
                placeholder={t('multiAddrPlaceholder')}
                className="min-w-0 flex-1 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 py-2">
              <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
                {t('fieldBcc')}
              </label>
              <input
                type="text"
                value={draft.bccText}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, bccText: e.target.value }))
                }
                placeholder={t('multiAddrPlaceholder')}
                className="min-w-0 flex-1 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 py-2">
              <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
                {t('fieldReplyTo')}
              </label>
              <input
                type="text"
                value={draft.replyToText}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, replyToText: e.target.value }))
                }
                placeholder={t('replyToPlaceholder')}
                className="min-w-0 flex-1 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none"
              />
            </div>
          </>
        )}

        <div className="flex items-center gap-2 py-2.5">
          <label className="w-16 shrink-0 text-xs font-medium text-stone-400">
            {t('fieldSubject')}
          </label>
          <input
            type="text"
            value={draft.subject}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, subject: e.target.value }))
            }
            placeholder={t('subjectPlaceholder')}
            className="min-w-0 flex-1 text-sm font-medium text-stone-900 placeholder:font-normal placeholder:text-stone-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Markdown toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50/70 px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarBtn
            icon={<Bold className="h-3.5 w-3.5" />}
            title={t('tbBold')}
            onClick={() =>
              insertAtCursor('', { prefix: '**', suffix: '**', placeholder: t('phBold') })
            }
          />
          <ToolbarBtn
            icon={<Italic className="h-3.5 w-3.5" />}
            title={t('tbItalic')}
            onClick={() =>
              insertAtCursor('', { prefix: '*', suffix: '*', placeholder: t('phItalic') })
            }
          />
          <ToolbarBtn
            icon={<Heading2 className="h-3.5 w-3.5" />}
            title={t('tbHeading')}
            onClick={() =>
              insertAtCursor('', { prefix: '## ', suffix: '', placeholder: t('phHeading') })
            }
          />
          <ToolbarBtn
            icon={<Quote className="h-3.5 w-3.5" />}
            title={t('tbQuote')}
            onClick={() =>
              insertAtCursor('', { prefix: '> ', suffix: '', placeholder: t('phQuote') })
            }
          />
          <ToolbarBtn
            icon={<List className="h-3.5 w-3.5" />}
            title={t('tbList')}
            onClick={() =>
              insertAtCursor('', { prefix: '- ', suffix: '', placeholder: t('phList') })
            }
          />
          <ToolbarBtn
            icon={<Code className="h-3.5 w-3.5" />}
            title={t('tbInlineCode')}
            onClick={() =>
              insertAtCursor('', { prefix: '`', suffix: '`', placeholder: 'code' })
            }
          />
          <ToolbarBtn
            icon={<FileCode2 className="h-3.5 w-3.5" />}
            title={t('tbCodeBlock')}
            onClick={() =>
              insertAtCursor('', {
                prefix: '```\n',
                suffix: '\n```',
                placeholder: 'code block',
              })
            }
          />
          <ToolbarBtn
            icon={<Link2 className="h-3.5 w-3.5" />}
            title={t('tbLink')}
            onClick={() =>
              insertAtCursor('', {
                prefix: '[',
                suffix: '](https://)',
                placeholder: t('phLink'),
              })
            }
          />

          <div className="mx-1.5 h-4 w-px bg-stone-200" />

          <button
            type="button"
            onClick={() => void handlePickInlineImages()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-orange-700 transition hover:bg-orange-100/70"
            title={t('inlineImageTooltip')}
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>{t('inlineImageBtn')}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-stone-400 lg:inline">
            {t('pasteTip')}
          </span>

          <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5 text-[11px]">
            {(
              [
                { id: 'write', label: t('modeWrite'), icon: <PenLine className="h-3 w-3" /> },
                { id: 'split', label: t('modeSplit'), icon: <Columns2 className="h-3 w-3" /> },
                { id: 'preview', label: t('modePreview'), icon: <Eye className="h-3 w-3" /> },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  viewMode === mode.id
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {mode.icon}
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Editor & Live Preview */}
      <div
        className={`relative flex min-h-0 flex-1 overflow-hidden ${
          dragTarget === 'editor' ? 'ring-2 ring-orange-400 ring-inset' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragTarget('editor');
        }}
        onDragLeave={() => setDragTarget(null)}
        onDrop={(e) => void handleEditorDrop(e)}
      >
        {(viewMode === 'write' || viewMode === 'split') && (
          <div
            className={`flex h-full flex-col ${
              viewMode === 'split' ? 'w-1/2 border-r border-stone-200' : 'w-full'
            }`}
          >
            <textarea
              ref={textareaRef}
              value={draft.markdown}
              onChange={(e) =>
                onChangeDraft((prev) => ({ ...prev, markdown: e.target.value }))
              }
              onPaste={(e) => void handleEditorPaste(e)}
              placeholder={t('editorPlaceholder')}
              className="h-full w-full resize-none bg-white p-5 font-mono text-[13px] leading-relaxed text-stone-800 placeholder:font-sans placeholder:text-stone-400 focus:outline-none"
            />
          </div>
        )}

        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            className={`h-full overflow-y-auto bg-stone-50/40 p-5 ${
              viewMode === 'split' ? 'w-1/2' : 'w-full'
            }`}
          >
            {previewHtml ? (
              <div
                className="mx-auto max-w-2xl rounded-xl border border-stone-200/80 bg-white p-6 shadow-2xs"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-stone-400">
                {t('previewEmptyPlaceholder')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Images Strip */}
      {draft.inlineImages.length > 0 && (
        <div className="border-t border-stone-200 bg-stone-50/70 px-4 py-2">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-stone-500">
            <span>
              {t('inlineTraySummary', {
                used: referencedInlineImages.length,
                total: draft.inlineImages.length,
              })}
            </span>
            <span className="text-stone-400">{t('inlineTrayHint')}</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {draft.inlineImages.map((img) => {
              const isUsed = referencedCids.has(img.contentId);

              return (
                <div
                  key={img.contentId}
                  className={`flex shrink-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${
                    isUsed
                      ? 'border-stone-200 bg-white'
                      : 'border-amber-200 bg-amber-50/70'
                  }`}
                >
                  <img
                    src={`data:${img.mimeType};base64,${img.dataBase64}`}
                    alt={img.filename}
                    className="h-8 w-8 rounded object-cover ring-1 ring-stone-200"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      insertAtCursor(`![${img.filename}](cid:${img.contentId})`)
                    }
                    className="cursor-pointer text-left"
                    title={t('inlineInsertTitle')}
                  >
                    <div className="max-w-[140px] truncate text-[11px] font-medium text-stone-800">
                      {img.filename}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <code className="font-mono text-stone-500">cid:{img.contentId}</code>
                      {!isUsed && (
                        <span className="text-amber-700">{t('inlineUnusedTag')}</span>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        inlineImages: prev.inlineImages.filter(
                          (item) => item.contentId !== img.contentId,
                        ),
                      }))
                    }
                    className="cursor-pointer rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-rose-600"
                    title={t('inlineRemoveTitle')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Attachments Bar & Size Meter */}
      <div
        className={`border-t border-stone-200 bg-stone-50/50 px-4 py-2 ${
          dragTarget === 'attachments' ? 'bg-orange-50 ring-2 ring-orange-400 ring-inset' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragTarget('attachments');
        }}
        onDragLeave={() => setDragTarget(null)}
        onDrop={(e) => void handleAttachmentsDrop(e)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePickAttachments()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 shadow-2xs transition hover:border-orange-300 hover:text-orange-700"
          >
            <Paperclip className="h-3.5 w-3.5" />
            {t('addAttachmentBtn')}
          </button>

          {draft.attachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex max-w-[230px] items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-700"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-stone-400" />
              <span className="truncate font-medium">{att.filename}</span>
              <span className="shrink-0 text-[10px] text-stone-400 tabular-nums">
                {formatBytes(att.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    attachments: prev.attachments.filter((item) => item.id !== att.id),
                  }))
                }
                className="cursor-pointer rounded p-0.5 text-stone-400 hover:text-rose-600"
                title={t('removeAttachmentTitle')}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}

          <div className="ml-auto flex items-center gap-2 text-[11px] text-stone-500 tabular-nums">
            <span>{t('estimatedSize', { size: formatBytes(estimatedBytes) })}</span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full transition-all ${
                  isOverSize
                    ? 'bg-rose-600'
                    : sizePercent > 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${sizePercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer / Status / Send */}
      <div className="border-t border-stone-200 bg-white px-5 py-3">
        {activeError && (
          <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{activeError}</span>
          </div>
        )}

        {lastResult && !activeError && (
          <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="font-medium">{t('mailSentTitle')}</span>
            <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] text-emerald-800">
              {lastResult.message_id}
            </code>
            {lastResult.delivered.length > 0 && (
              <span>{t('deliveredCount', { count: lastResult.delivered.length })}</span>
            )}
            {lastResult.queued.length > 0 && (
              <span>{t('queuedCount', { count: lastResult.queued.length })}</span>
            )}
            {lastResult.permanent_bounces.length > 0 && (
              <span className="text-rose-700">
                {t('bouncedList', { list: lastResult.permanent_bounces.join(', ') })}
              </span>
            )}
            {lastResult.suppressed_recipients.length > 0 && (
              <span className="text-amber-800">
                {t('suppressedList', { list: lastResult.suppressed_recipients.join(', ') })}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onResetDraft();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-stone-500 transition hover:bg-stone-100 hover:text-stone-800"
          >
            {draft.replyContext ? (
              <RotateCcw className="h-3.5 w-3.5" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            {t('clearDraftBtn')}
          </button>

          <div className="flex items-center gap-2.5">
            {hasToken && hasSmtp ? (
              <div className="inline-flex items-center rounded-lg bg-stone-100 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveProvider('cloudflare_api')}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    activeProvider === 'cloudflare_api'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <Cloud className="h-3 w-3" />
                  {t('providerCloudflareShort')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveProvider('smtp')}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    activeProvider === 'smtp'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  <Server className="h-3 w-3" />
                  {t('providerSmtpShort')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-stone-600 transition hover:border-orange-300 hover:text-stone-900"
              >
                {activeProvider === 'smtp' ? (
                  <Server className="h-3 w-3 text-stone-500" />
                ) : (
                  <Cloud className="h-3 w-3 text-stone-500" />
                )}
                {canSendCurrent ? (
                  <span>
                    {t('sendChannelLabel')}:{' '}
                    {activeProvider === 'smtp'
                      ? `${t('providerSmtpShort')} (${smtpConfig.host})`
                      : t('providerCloudflareShort')}
                  </span>
                ) : (
                  <span className="text-amber-700">{t('providerNotConfiguredHint')}</span>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={sending || isOverSize}
              onClick={() => void handleSubmit()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-orange-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-orange-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>
                {sending
                  ? activeProvider === 'smtp'
                    ? t('sendingSmtpBtn')
                    : t('sendingBtn')
                  : t('sendBtn')}
              </span>
              <span className="rounded bg-orange-500/70 px-1.5 py-0.5 text-[10px] font-normal text-orange-50">
                ⌘↵
              </span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

function ToolbarBtn({
  icon,
  title,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900"
    >
      {icon}
    </button>
  );
}
