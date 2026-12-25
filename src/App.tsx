import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';

import { Composer } from './components/Composer';
import { RoutedDetail } from './components/RoutedDetail';
import { RoutedList, routedEmailKey } from './components/RoutedList';
import { SentList } from './components/SentList';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { useI18n } from './i18n';
import { formatAddress } from './lib/format';
import { ensureNotificationPermission, notifyNewRoutedEmails } from './lib/notify';
import {
  buildReplyFromRouted,
  deleteSentRecord,
  fetchRoutedEmails,
  getBootstrapState,
  isTauriRuntime,
  saveSettings,
  sendEmail,
  syncCloudflareAccount,
  testSmtpConnection,
} from './lib/tauri';
import type {
  AccountDiscovery,
  ActiveTab,
  AppConfig,
  ComposeDraft,
  RoutedEmail,
  SaveSettingsInput,
  SendEmailResult,
  SendMailCommandInput,
  SentMailRecord,
  TokenStorageBackend,
} from './types/mail';

function createEmptyDraft(config: AppConfig | null): ComposeDraft {
  return {
    fromAddress: config?.default_from_address ?? '',
    fromName: config?.default_sender_name ?? '',
    toText: '',
    ccText: '',
    bccText: '',
    replyToText: '',
    subject: '',
    markdown: '',
    inReplyTo: '',
    references: [],
    replyContext: null,
    attachments: [],
    inlineImages: [],
  };
}

export function App() {
  const { locale, t } = useI18n();
  const inTauri = isTauriRuntime();

  const [activeTab, setActiveTab] = useState<ActiveTab>('routed');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [hasToken, setHasToken] = useState(false);
  const [tokenHint, setTokenHint] = useState<string | null>(null);
  const [tokenStorage, setTokenStorage] = useState<TokenStorageBackend>('none');
  const [hasSmtpPassword, setHasSmtpPassword] = useState(false);
  const [smtpPasswordHint, setSmtpPasswordHint] = useState<string | null>(null);
  const [smtpPasswordStorage, setSmtpPasswordStorage] =
    useState<TokenStorageBackend>('none');
  const [config, setConfig] = useState<AppConfig>({
    send_provider: 'cloudflare_api',
    smtp: {
      host: '',
      port: 465,
      security: 'tls',
      username: '',
    },
    account_id_override: null,
    default_sender_name: null,
    default_from_address: null,
    enabled_zone_ids: [],
    default_days: 7,
    auto_refresh_seconds: 30,
    notify_on_new_mail: true,
    cached_discovery: null,
  });

  const [days, setDays] = useState(7);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [routedEmails, setRoutedEmails] = useState<RoutedEmail[]>([]);
  const [routedWarnings, setRoutedWarnings] = useState<string[]>([]);
  const [routedLoading, setRoutedLoading] = useState(false);
  const [routedSyncingBg, setRoutedSyncingBg] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [newEmailKeys, setNewEmailKeys] = useState<Set<string>>(() => new Set());
  const [, setTimeTick] = useState(0);
  const [routedError, setRoutedError] = useState<string | null>(null);
  const [selectedRoutedKey, setSelectedRoutedKey] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const knownKeysRef = useRef<Set<string>>(new Set());
  const knownScopeRef = useRef<string | null>(null);
  const lastSyncedAtRef = useRef<number>(0);
  const notifyEnabledRef = useRef<boolean>(true);
  const localeRef = useRef(locale);

  notifyEnabledRef.current = config.notify_on_new_mail ?? true;
  localeRef.current = locale;

  const [sentHistory, setSentHistory] = useState<SentMailRecord[]>([]);
  const [draft, setDraft] = useState<ComposeDraft>(() => createEmptyDraft(null));
  const [sending, setSending] = useState(false);
  const [lastSendResult, setLastSendResult] = useState<SendEmailResult | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const loadRouted = useCallback(
    async (
      lookbackDays: number,
      zoneFilterId: string | null,
      options?: { silent?: boolean },
    ) => {
      const silent = options?.silent ?? false;

      if (inFlightRef.current) {
        return;
      }

      inFlightRef.current = true;

      if (silent) {
        setRoutedSyncingBg(true);
      } else {
        setRoutedLoading(true);
        setRoutedError(null);
      }

      try {
        const res = await fetchRoutedEmails(
          lookbackDays,
          zoneFilterId ? [zoneFilterId] : null,
          200,
        );

        const scopeKey = `${lookbackDays}:${zoneFilterId ?? '*'}`;
        const nextKeys = res.emails.map(routedEmailKey);

        if (knownScopeRef.current === scopeKey) {
          const arrivedEmails: RoutedEmail[] = [];
          const arrivedKeys: string[] = [];

          for (let i = 0; i < res.emails.length; i += 1) {
            const k = nextKeys[i];

            if (!knownKeysRef.current.has(k)) {
              arrivedKeys.push(k);
              arrivedEmails.push(res.emails[i]);
            }
          }

          if (arrivedKeys.length > 0) {
            setNewEmailKeys((prev) => {
              const updated = new Set(prev);

              for (const k of arrivedKeys) {
                updated.add(k);
              }

              return updated;
            });

            if (notifyEnabledRef.current) {
              void notifyNewRoutedEmails(arrivedEmails, localeRef.current);
            }
          }
        } else {
          knownScopeRef.current = scopeKey;
          setNewEmailKeys(new Set());
        }

        knownKeysRef.current = new Set(nextKeys);

        const syncedNow = Date.now();
        lastSyncedAtRef.current = syncedNow;
        setLastSyncedAt(syncedNow);
        setRoutedEmails(res.emails);
        setRoutedWarnings(res.warnings);
        setRoutedError(null);
      } catch (err) {
        if (!silent) {
          setRoutedError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        inFlightRef.current = false;
        setRoutedLoading(false);
        setRoutedSyncingBg(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!inTauri) {
      return;
    }

    let cancelled = false;

    const init = async () => {
      try {
        const boot = await getBootstrapState();

        if (cancelled) {
          return;
        }

        setHasToken(boot.has_token);
        setTokenHint(boot.token_hint);
        setTokenStorage(boot.token_storage);
        setHasSmtpPassword(boot.has_smtp_password);
        setSmtpPasswordHint(boot.smtp_password_hint);
        setSmtpPasswordStorage(boot.smtp_password_storage);
        setConfig(boot.config);
        setSentHistory(boot.sent_history);
        setDays(boot.config.default_days || 7);

        setDraft((prev) => ({
          ...prev,
          fromAddress: prev.fromAddress || boot.config.default_from_address || '',
          fromName: prev.fromName || boot.config.default_sender_name || '',
        }));

        if (boot.has_token) {
          void loadRouted(boot.config.default_days || 7, null);
        } else if (boot.config.send_provider === 'smtp' && boot.config.smtp.host.trim()) {
          setActiveTab('compose');
        } else {
          setSettingsOpen(true);
        }
      } catch (err) {
        if (!cancelled) {
          setRoutedError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [inTauri, loadRouted]);

  // Background auto-refresh polling + instant sync on window focus / visibility return.
  const autoRefreshSeconds = config.auto_refresh_seconds ?? 30;
  const notifyOnNewMail = config.notify_on_new_mail ?? true;

  useEffect(() => {
    if (inTauri && hasToken && notifyOnNewMail) {
      void ensureNotificationPermission();
    }
  }, [inTauri, hasToken, notifyOnNewMail]);

  useEffect(() => {
    if (!inTauri || !hasToken || autoRefreshSeconds <= 0) {
      return;
    }

    const pollId = window.setInterval(() => {
      if (notifyOnNewMail || document.visibilityState === 'visible') {
        void loadRouted(days, selectedZoneId, { silent: true });
      }
    }, autoRefreshSeconds * 1000);

    const handleResume = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastSyncedAtRef.current >= 5000
      ) {
        void loadRouted(days, selectedZoneId, { silent: true });
      }
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [
    inTauri,
    hasToken,
    autoRefreshSeconds,
    notifyOnNewMail,
    days,
    selectedZoneId,
    loadRouted,
  ]);

  // Keep relative timestamps fresh while idle.
  useEffect(() => {
    if (!inTauri) {
      return;
    }

    const tickId = window.setInterval(() => {
      setTimeTick((n) => n + 1);
    }, 30_000);

    return () => window.clearInterval(tickId);
  }, [inTauri]);

  const visibleRoutedEmails = useMemo(() => {
    if (!selectedZoneId) {
      return routedEmails;
    }

    return routedEmails.filter((item) => item.zone_id === selectedZoneId);
  }, [routedEmails, selectedZoneId]);

  const selectedRoutedEmail = useMemo(() => {
    if (!selectedRoutedKey) {
      return visibleRoutedEmails[0] ?? null;
    }

    return (
      visibleRoutedEmails.find((e) => routedEmailKey(e) === selectedRoutedKey) ??
      visibleRoutedEmails[0] ??
      null
    );
  }, [visibleRoutedEmails, selectedRoutedKey]);

  const handleReplyRouted = useCallback(
    async (email: RoutedEmail) => {
      const key = routedEmailKey(email);
      setNewEmailKeys((prev) => {
        if (!prev.has(key)) {
          return prev;
        }

        const next = new Set(prev);
        next.delete(key);
        return next;
      });

      const preset = await buildReplyFromRouted(email);

      setLastSendResult(null);
      setSendError(null);
      setDraft({
        fromAddress: preset.from_address || config.default_from_address || '',
        fromName: config.default_sender_name ?? '',
        toText: preset.to_name
          ? formatAddress({ address: preset.to_address, name: preset.to_name })
          : preset.to_address,
        ccText: '',
        bccText: '',
        replyToText: '',
        subject: preset.subject,
        markdown: '',
        inReplyTo: preset.in_reply_to ?? '',
        references: preset.references,
        replyContext: {
          sourceKind: 'routed',
          originalFrom: email.from || t('unknownValue'),
          originalTo: email.to || email.zone_name,
          originalSubject: email.subject || t('noSubject'),
          originalDatetime: email.datetime,
        },
        attachments: [],
        inlineImages: [],
      });

      setActiveTab('compose');
    },
    [config.default_from_address, config.default_sender_name, t],
  );

  const handleNewCompose = useCallback(() => {
    setLastSendResult(null);
    setSendError(null);
    setDraft(createEmptyDraft(config));
    setActiveTab('compose');
  }, [config]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewCompose();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (
        !isEditing &&
        !settingsOpen &&
        activeTab === 'routed' &&
        e.key.toLowerCase() === 'r' &&
        selectedRoutedEmail
      ) {
        e.preventDefault();
        void handleReplyRouted(selectedRoutedEmail);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleNewCompose, handleReplyRouted, selectedRoutedEmail, settingsOpen]);

  const handleSaveSettings = async (input: SaveSettingsInput) => {
    const updated = await saveSettings(input);

    setHasToken(updated.has_token);
    setTokenHint(updated.token_hint);
    setTokenStorage(updated.token_storage);
    setHasSmtpPassword(updated.has_smtp_password);
    setSmtpPasswordHint(updated.smtp_password_hint);
    setSmtpPasswordStorage(updated.smtp_password_storage);
    setConfig(updated.config);
    setDays(updated.config.default_days || 7);

    if (updated.has_token) {
      void loadRouted(updated.config.default_days || 7, selectedZoneId);
    } else {
      setRoutedEmails([]);
    }
  };

  const handleSyncAccount = async (
    tokenOverride: string | null,
  ): Promise<AccountDiscovery> => {
    const discovery = await syncCloudflareAccount(tokenOverride);

    if (!tokenOverride) {
      setConfig((prev) => ({ ...prev, cached_discovery: discovery }));
    }

    return discovery;
  };

  const handleChangeDays = (nextDays: number) => {
    setDays(nextDays);

    if (hasToken) {
      void loadRouted(nextDays, selectedZoneId);
    }
  };

  const handleSelectZone = (zoneId: string | null) => {
    setSelectedZoneId(zoneId);
    setSelectedRoutedKey(null);
  };

  const handleSendMail = async (payload: SendMailCommandInput) => {
    setSending(true);
    setSendError(null);
    setLastSendResult(null);

    try {
      const output = await sendEmail(payload);

      setLastSendResult(output.result);
      setSentHistory((prev) => [output.record, ...prev]);
      setDraft(createEmptyDraft(config));
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleFollowUpSent = (record: SentMailRecord) => {
    const nextRefs = Array.from(
      new Set([...record.references, record.result.message_id].filter(Boolean)),
    );
    const subject = /^re:/i.test(record.subject)
      ? record.subject
      : `Re: ${record.subject}`;

    setLastSendResult(null);
    setSendError(null);
    setDraft({
      fromAddress: record.from.address,
      fromName: record.from.name ?? config.default_sender_name ?? '',
      toText: record.to.map(formatAddress).join(', '),
      ccText: record.cc.map(formatAddress).join(', '),
      bccText: record.bcc.map(formatAddress).join(', '),
      replyToText: record.reply_to ? formatAddress(record.reply_to) : '',
      subject,
      markdown: '',
      inReplyTo: record.result.message_id,
      references: nextRefs,
      replyContext: {
        sourceKind: 'sent',
        originalFrom: record.from.address,
        originalTo: record.to.map((r) => r.address).join(', '),
        originalSubject: record.subject,
        originalDatetime: record.sent_at,
      },
      attachments: [],
      inlineImages: [],
    });

    setActiveTab('compose');
  };

  const handleReuseSentAsDraft = (record: SentMailRecord) => {
    setLastSendResult(null);
    setSendError(null);
    setDraft({
      fromAddress: record.from.address,
      fromName: record.from.name ?? config.default_sender_name ?? '',
      toText: record.to.map(formatAddress).join(', '),
      ccText: record.cc.map(formatAddress).join(', '),
      bccText: record.bcc.map(formatAddress).join(', '),
      replyToText: record.reply_to ? formatAddress(record.reply_to) : '',
      subject: record.subject,
      markdown: record.markdown,
      inReplyTo: '',
      references: [],
      replyContext: null,
      attachments: [],
      inlineImages: [],
    });

    setActiveTab('compose');
  };

  const handleDeleteSent = async (id: string) => {
    const updated = await deleteSentRecord(id);
    setSentHistory(updated);
  };

  if (!inTauri) {
    return (
      <div className="flex h-full items-center justify-center bg-stone-50 p-6">
        <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
            <Terminal className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-stone-900">{t('nonTauriTitle')}</h1>
          <p className="mt-2 text-xs leading-relaxed text-stone-500">
            {t('nonTauriBody')}
          </p>
          <pre className="mt-3 rounded-lg bg-stone-100 px-3 py-2 font-mono text-xs text-stone-800">
            pnpm tauri dev
          </pre>
        </div>
      </div>
    );
  }

  const selectedZoneName =
    config.cached_discovery?.zones.find((z) => z.zone.id === selectedZoneId)?.zone.name ??
    null;

  const hasActiveDraft = Boolean(
    draft.toText.trim() ||
      draft.subject.trim() ||
      draft.markdown.trim() ||
      draft.attachments.length > 0 ||
      draft.inlineImages.length > 0,
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-white text-stone-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewCompose={handleNewCompose}
        onOpenSettings={() => setSettingsOpen(true)}
        hasToken={hasToken}
        discovery={config.cached_discovery}
        enabledZoneIds={config.enabled_zone_ids}
        selectedZoneId={selectedZoneId}
        onSelectZoneId={handleSelectZone}
        routedEmails={routedEmails}
        newRoutedCount={newEmailKeys.size}
        sentCount={sentHistory.length}
        hasActiveDraft={hasActiveDraft}
      />

      {activeTab === 'routed' && (
        <div className="flex h-full min-w-0 flex-1 overflow-hidden">
          <RoutedList
            emails={visibleRoutedEmails}
            newEmailKeys={newEmailKeys}
            warnings={routedWarnings}
            loading={routedLoading}
            syncingBackground={routedSyncingBg}
            autoRefreshSeconds={autoRefreshSeconds}
            lastSyncedAt={lastSyncedAt}
            error={routedError}
            hasToken={hasToken}
            days={days}
            onChangeDays={handleChangeDays}
            selectedZoneName={selectedZoneName}
            selectedKey={selectedRoutedEmail ? routedEmailKey(selectedRoutedEmail) : null}
            onSelectEmail={(email) => {
              const key = routedEmailKey(email);
              setSelectedRoutedKey(key);
              setNewEmailKeys((prev) => {
                if (!prev.has(key)) {
                  return prev;
                }

                const next = new Set(prev);
                next.delete(key);
                return next;
              });
            }}
            onReplyEmail={(email) => void handleReplyRouted(email)}
            onRefresh={() => void loadRouted(days, selectedZoneId)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          <RoutedDetail
            email={selectedRoutedEmail}
            onReply={(email) => void handleReplyRouted(email)}
            onNewCompose={handleNewCompose}
          />
        </div>
      )}

      {activeTab === 'compose' && (
        <Composer
          draft={draft}
          onChangeDraft={setDraft}
          onResetDraft={() => {
            setLastSendResult(null);
            setSendError(null);
            setDraft(createEmptyDraft(config));
          }}
          discovery={config.cached_discovery}
          hasToken={hasToken}
          defaultProvider={config.send_provider}
          smtpConfig={config.smtp}
          sending={sending}
          lastResult={lastSendResult}
          sendError={sendError}
          onSend={handleSendMail}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {activeTab === 'sent' && (
        <SentList
          records={sentHistory}
          onFollowUp={handleFollowUpSent}
          onReuseAsDraft={handleReuseSentAsDraft}
          onDelete={(id) => void handleDeleteSent(id)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        hasToken={hasToken}
        tokenHint={tokenHint}
        tokenStorage={tokenStorage}
        hasSmtpPassword={hasSmtpPassword}
        smtpPasswordHint={smtpPasswordHint}
        smtpPasswordStorage={smtpPasswordStorage}
        config={config}
        onSave={handleSaveSettings}
        onSyncAccount={handleSyncAccount}
        onTestSmtp={testSmtpConnection}
      />
    </div>
  );
}

export default App;
