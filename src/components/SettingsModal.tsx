import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  RefreshCw,
  Send,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';

import { useI18n, type Locale } from '../i18n';
import { sendTestDesktopNotification } from '../lib/notify';
import type {
  AccountDiscovery,
  AppConfig,
  SaveSettingsInput,
  SendProvider,
  SmtpConfig,
  SmtpSecurity,
  TokenStorageBackend,
} from '../types/mail';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  hasToken: boolean;
  tokenHint: string | null;
  tokenStorage: TokenStorageBackend;
  hasSmtpPassword: boolean;
  smtpPasswordHint: string | null;
  smtpPasswordStorage: TokenStorageBackend;
  config: AppConfig;
  onSave: (input: SaveSettingsInput) => Promise<void>;
  onSyncAccount: (tokenOverride: string | null) => Promise<AccountDiscovery>;
  onTestSmtp: (smtp: SmtpConfig, passwordOverride: string | null) => Promise<void>;
}

type SettingsTab = 'cloudflare' | 'outbound' | 'general';

const DEFAULT_SMTP_PORTS: Record<SmtpSecurity, number> = {
  tls: 465,
  start_tls: 587,
  none: 25,
};

const SMTP_PRESETS: { label: string; host: string; port: number; security: SmtpSecurity }[] = [
  { label: 'Cloudflare SMTP', host: 'smtp.mx.cloudflare.net', port: 465, security: 'tls' },
  { label: 'Resend', host: 'smtp.resend.com', port: 465, security: 'tls' },
  { label: 'Gmail', host: 'smtp.gmail.com', port: 465, security: 'tls' },
  { label: 'Fastmail', host: 'smtp.fastmail.com', port: 465, security: 'tls' },
];

export function SettingsModal({
  open,
  onClose,
  hasToken,
  tokenHint,
  tokenStorage,
  hasSmtpPassword,
  smtpPasswordHint,
  smtpPasswordStorage,
  config,
  onSave,
  onSyncAccount,
  onTestSmtp,
}: SettingsModalProps) {
  const { locale, setLocale, t } = useI18n();

  const [activeTab, setActiveTab] = useState<SettingsTab>('cloudflare');
  const [showPermissionsGuide, setShowPermissionsGuide] = useState(!hasToken);

  const [sendProvider, setSendProvider] = useState<SendProvider>('cloudflare_api');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecurity, setSmtpSecurity] = useState<SmtpSecurity>('tls');
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [clearSmtpPassword, setClearSmtpPassword] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpFeedback, setSmtpFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const [apiToken, setApiToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [clearToken, setClearToken] = useState(false);
  const [accountIdOverride, setAccountIdOverride] = useState('');
  const [defaultSenderName, setDefaultSenderName] = useState('');
  const [defaultFromAddress, setDefaultFromAddress] = useState('');
  const [defaultDays, setDefaultDays] = useState(7);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState(30);
  const [notifyOnNewMail, setNotifyOnNewMail] = useState(true);
  const [notifyFeedback, setNotifyFeedback] = useState<string | null>(null);
  const [enabledZoneIds, setEnabledZoneIds] = useState<string[]>([]);

  const [discovery, setDiscovery] = useState<AccountDiscovery | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setShowPermissionsGuide(!hasToken);
    setSendProvider(config.send_provider ?? 'cloudflare_api');
    setSmtpHost(config.smtp?.host ?? '');
    setSmtpPort(config.smtp?.port || 465);
    setSmtpSecurity(config.smtp?.security ?? 'tls');
    setSmtpUsername(config.smtp?.username ?? '');
    setSmtpPassword('');
    setClearSmtpPassword(false);
    setSmtpFeedback(null);

    setApiToken('');
    setClearToken(false);
    setAccountIdOverride(config.account_id_override ?? '');
    setDefaultSenderName(config.default_sender_name ?? '');
    setDefaultFromAddress(config.default_from_address ?? '');
    setDefaultDays(config.default_days || 7);
    setAutoRefreshSeconds(config.auto_refresh_seconds ?? 30);
    setNotifyOnNewMail(config.notify_on_new_mail ?? true);
    setNotifyFeedback(null);
    setEnabledZoneIds(config.enabled_zone_ids ?? []);
    setDiscovery(config.cached_discovery ?? null);
    setFeedback(null);
  }, [open, config, hasToken]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const discoveredSendingDomains = useMemo(() => {
    const domains: string[] = [];

    for (const item of discovery?.zones ?? []) {
      for (const sub of item.sending_subdomains) {
        if (sub.enabled) {
          domains.push(sub.name);
        }
      }
    }

    return domains;
  }, [discovery]);

  const discoveredFromAddresses = useMemo(() => {
    const addrs = new Set<string>();

    for (const item of discovery?.zones ?? []) {
      for (const rule of item.routing_addresses) {
        if (rule.enabled) {
          addrs.add(rule.address);
        }
      }
    }

    return Array.from(addrs).sort();
  }, [discovery]);

  if (!open) {
    return null;
  }

  const handleChangeSmtpSecurity = (next: SmtpSecurity) => {
    const prevDefault = DEFAULT_SMTP_PORTS[smtpSecurity];

    setSmtpSecurity(next);

    if (smtpPort === prevDefault || smtpPort === 0) {
      setSmtpPort(DEFAULT_SMTP_PORTS[next]);
    }
  };

  const applySmtpPreset = (preset: (typeof SMTP_PRESETS)[number]) => {
    setSmtpHost(preset.host);
    setSmtpPort(preset.port);
    setSmtpSecurity(preset.security);
    setSmtpFeedback(null);
  };

  const currentSmtpConfig = (): SmtpConfig => ({
    host: smtpHost.trim(),
    port: Number(smtpPort) || DEFAULT_SMTP_PORTS[smtpSecurity],
    security: smtpSecurity,
    username: smtpUsername.trim(),
  });

  const handleTestSmtp = async () => {
    setTestingSmtp(true);
    setSmtpFeedback(null);

    try {
      const smtp = currentSmtpConfig();
      const passwordOverride = clearSmtpPassword
        ? null
        : smtpPassword.length > 0
          ? smtpPassword
          : null;

      await onTestSmtp(smtp, passwordOverride);
      setSmtpFeedback({
        type: 'ok',
        text: t('smtpTestSuccess', { host: smtp.host, port: smtp.port }),
      });
    } catch (err) {
      setSmtpFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleTestSync = async () => {
    setSyncing(true);
    setFeedback(null);

    try {
      const override = apiToken.trim() ? apiToken.trim() : null;
      const result = await onSyncAccount(override);
      setDiscovery(result);

      if (result.zones.length === 0) {
        setFeedback({
          type: 'err',
          text: t('syncZeroZonesErr'),
        });
      } else {
        setFeedback({
          type: 'ok',
          text: t('syncSuccessMsg', {
            count: result.zones.length,
            account: result.account_id ? ` (Account: ${result.account_id.slice(0, 8)}...)` : '',
          }),
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      await onSave({
        send_provider: sendProvider,
        smtp: currentSmtpConfig(),
        smtp_password: smtpPassword.length > 0 ? smtpPassword : null,
        clear_smtp_password: clearSmtpPassword,
        api_token: apiToken.trim() ? apiToken.trim() : null,
        clear_token: clearToken,
        account_id_override: accountIdOverride.trim() || null,
        default_sender_name: defaultSenderName.trim() || null,
        default_from_address: defaultFromAddress.trim() || null,
        enabled_zone_ids: enabledZoneIds,
        default_days: defaultDays,
        auto_refresh_seconds: autoRefreshSeconds,
        notify_on_new_mail: notifyOnNewMail,
      });

      if (apiToken.trim() && !clearToken) {
        try {
          await onSyncAccount(null);
        } catch {
          // Non-fatal: settings are already saved; user can inspect errors on refresh.
        }
      }

      onClose();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleZone = (zoneId: string) => {
    setEnabledZoneIds((prev) =>
      prev.includes(zoneId) ? prev.filter((id) => id !== zoneId) : [...prev, zoneId],
    );
  };

  const effectiveStorage =
    tokenStorage !== 'none' ? tokenStorage : smtpPasswordStorage;

  const storageLabel =
    effectiveStorage === 'system_keyring'
      ? t('storageKeyring')
      : effectiveStorage === 'local_file'
        ? t('storageLocalFile')
        : t('storageNone');

  const effectiveAccountId =
    accountIdOverride.trim() || discovery?.account_id || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/35 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[620px] max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-stone-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <Settings className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-semibold text-stone-900">{t('settingsTitle')}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Left Rail + Right Content */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <nav className="flex w-48 shrink-0 flex-col gap-1 border-r border-stone-200 bg-stone-50/80 p-2.5 select-none">
            <SettingsTabButton
              active={activeTab === 'cloudflare'}
              icon={<Cloud className="h-4 w-4" />}
              label={t('settingsTabCloudflare')}
              badge={
                hasToken && !clearToken ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                ) : null
              }
              onClick={() => setActiveTab('cloudflare')}
            />
            <SettingsTabButton
              active={activeTab === 'outbound'}
              icon={<Send className="h-4 w-4" />}
              label={t('settingsTabOutbound')}
              badge={
                <span className="rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                  {sendProvider === 'smtp' ? 'SMTP' : 'CF'}
                </span>
              }
              onClick={() => setActiveTab('outbound')}
            />
            <SettingsTabButton
              active={activeTab === 'general'}
              icon={<SlidersHorizontal className="h-4 w-4" />}
              label={t('settingsTabGeneral')}
              onClick={() => setActiveTab('general')}
            />
          </nav>

          <div className="flex-1 overflow-y-auto p-6">
            {/* TAB 1: Cloudflare */}
            {activeTab === 'cloudflare' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    {t('settingsTabCloudflare')}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {t('settingsCloudflareDesc')}
                  </p>
                </div>

                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-stone-700">
                      Cloudflare API Token
                    </label>
                    {hasToken && !clearToken && (
                      <div className="flex shrink-0 items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">
                          <Shield className="h-3 w-3" />
                          {t('tokenSavedBadge', { hint: tokenHint ?? '' })}
                        </span>
                        <button
                          type="button"
                          onClick={() => setClearToken(true)}
                          className="cursor-pointer text-rose-600 hover:underline"
                        >
                          {t('clearTokenBtn')}
                        </button>
                      </div>
                    )}
                    {clearToken && (
                      <span className="text-[11px] text-rose-600">
                        {t('clearTokenPending')}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={apiToken}
                        onChange={(e) => {
                          setApiToken(e.target.value);
                          if (clearToken) {
                            setClearToken(false);
                          }
                        }}
                        placeholder={
                          hasToken ? t('tokenPlaceholderSaved') : t('tokenPlaceholderEmpty')
                        }
                        className="w-full rounded-lg border border-stone-200 py-2 pr-9 pl-3 font-mono text-xs text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-orange-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken((v) => !v)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-stone-400 hover:text-stone-700"
                      >
                        {showToken ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestSync}
                      disabled={syncing || (!hasToken && !apiToken.trim())}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      {t('testAndSyncBtn')}
                    </button>
                  </div>

                  {sendProvider === 'smtp' && (
                    <p className="text-[11px] text-stone-400">{t('cfTokenOptionalNote')}</p>
                  )}

                  <div className="rounded-xl border border-stone-200/90 bg-stone-50/70">
                    <button
                      type="button"
                      onClick={() => setShowPermissionsGuide((v) => !v)}
                      className="flex w-full cursor-pointer items-center gap-1.5 px-3 py-2 text-left text-[11px] font-medium text-stone-600 hover:text-stone-900"
                    >
                      {showPermissionsGuide ? (
                        <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-stone-400" />
                      )}
                      {t('togglePermissionsGuide')}
                    </button>

                    {showPermissionsGuide && (
                      <div className="border-t border-stone-200/70 px-3 pt-2 pb-3 text-[11px] leading-relaxed text-stone-600">
                        <ul className="list-disc space-y-0.5 pl-4">
                          <li>
                            <span className="font-medium text-stone-800">
                              {t('permEmailSending')}
                            </span>{' '}
                            {t('permEmailSendingDesc')}
                          </li>
                          <li>
                            <span className="font-medium text-stone-800">
                              {t('permZoneAnalytics')}
                            </span>{' '}
                            {t('permZoneAnalyticsDesc')}
                          </li>
                          <li>
                            <span className="font-medium text-stone-800">
                              {t('permRoutingRules')}
                            </span>{' '}
                            {t('permRoutingRulesDesc')}
                          </li>
                        </ul>
                        <div className="mt-1.5 text-stone-500">
                          {t('permResourcesHint')}
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {feedback && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                      feedback.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {feedback.type === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span className="break-words">{feedback.text}</span>
                  </div>
                )}

                <section>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    {t('accountIdOverrideLabel')}
                  </label>
                  <input
                    type="text"
                    value={accountIdOverride}
                    onChange={(e) => setAccountIdOverride(e.target.value)}
                    placeholder={
                      discovery?.account_id || t('accountIdOverridePlaceholder')
                    }
                    className="w-full rounded-lg border border-stone-200 px-3 py-1.5 font-mono text-xs text-stone-900 placeholder:font-sans focus:border-orange-500 focus:outline-none"
                  />
                </section>

                {discovery && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-medium text-stone-700">
                        {t('discoveredDomainsHeading')}
                      </h4>
                      {discovery.account_id && (
                        <span className="font-mono text-[11px] text-stone-400">
                          {discovery.account_id.slice(0, 10)}…
                        </span>
                      )}
                    </div>

                    {discovery.warnings.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                        {discovery.warnings.map((w, i) => (
                          <div key={i} className="break-words">
                            ⚠ {w}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-stone-200 p-2">
                      {discovery.zones.map((item) => {
                        const checked = enabledZoneIds.includes(item.zone.id);
                        const sendingDomains = item.sending_subdomains
                          .filter((s) => s.enabled)
                          .map((s) => s.name);

                        return (
                          <label
                            key={item.zone.id}
                            className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-stone-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleZone(item.zone.id)}
                              className="mt-0.5 h-3.5 w-3.5 rounded accent-orange-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-stone-900">
                                  {item.zone.name}
                                </span>
                                {sendingDomains.length > 0 ? (
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                    {t('sendingEnabledBadge', {
                                      domains: sendingDomains.join(', '),
                                    })}
                                  </span>
                                ) : (
                                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                                    {t('sendingMissingBadge')}
                                  </span>
                                )}
                                {item.catch_all_enabled && (
                                  <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] text-orange-700">
                                    Catch-All
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-stone-500">
                                {item.routing_addresses.length > 0
                                  ? t('routingAddrsList', {
                                      list: item.routing_addresses
                                        .map((r) => r.address)
                                        .join(', '),
                                    })
                                  : t('noLiteralRules')}
                              </div>
                            </div>
                          </label>
                        );
                      })}

                      {discovery.zones.length === 0 && (
                        <div className="py-4 text-center text-xs text-stone-400">
                          {t('noDomainsFound')}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* TAB 2: Outbound Mail */}
            {activeTab === 'outbound' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    {t('settingsTabOutbound')}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {t('settingsOutboundDesc')}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSendProvider('cloudflare_api')}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-left transition ${
                      sendProvider === 'cloudflare_api'
                        ? 'border-orange-500 bg-orange-50/60 ring-1 ring-orange-500/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <Cloud
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        sendProvider === 'cloudflare_api'
                          ? 'text-orange-600'
                          : 'text-stone-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900">
                        {t('providerCloudflareTitle')}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-stone-500">
                        {t('providerCloudflareDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSendProvider('smtp')}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-left transition ${
                      sendProvider === 'smtp'
                        ? 'border-orange-500 bg-orange-50/60 ring-1 ring-orange-500/20'
                        : 'border-stone-200 bg-white hover:bg-stone-50'
                    }`}
                  >
                    <Server
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        sendProvider === 'smtp' ? 'text-orange-600' : 'text-stone-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900">
                        {t('providerSmtpTitle')}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-stone-500">
                        {t('providerSmtpDesc')}
                      </div>
                    </div>
                  </button>
                </div>

                {sendProvider === 'cloudflare_api' ? (
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-4 text-xs">
                    {hasToken && !clearToken ? (
                      <>
                        <div className="flex items-center gap-2 font-medium text-emerald-700">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>{t('cfOutboundSummaryTitle')}</span>
                        </div>
                        <dl className="space-y-2 border-t border-stone-200/70 pt-3">
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-stone-400">{t('cfOutboundAccountRow')}</dt>
                            <dd className="font-mono text-[11px] text-stone-800">
                              {effectiveAccountId || '—'}
                            </dd>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-stone-400">{t('cfOutboundDomainsRow')}</dt>
                            <dd className="text-stone-700">
                              {discoveredSendingDomains.length > 0
                                ? discoveredSendingDomains.join(', ')
                                : t('cfOutboundNoDomains')}
                            </dd>
                          </div>
                        </dl>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-3 text-amber-800">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{t('cfOutboundMissingToken')}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cloudflare')}
                          className="shrink-0 cursor-pointer rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-orange-700 ring-1 ring-stone-200 hover:bg-orange-50"
                        >
                          {t('cfOutboundGoToTab')}
                        </button>
                      </div>
                    )}

                    <p className="border-t border-stone-200/70 pt-2.5 text-[11px] leading-relaxed text-stone-500">
                      {t('cfOutboundPlanNote')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-xl border border-stone-200 bg-stone-50/60 p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-stone-400">
                        {t('smtpPresetsLabel')}:
                      </span>
                      {SMTP_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applySmtpPreset(preset)}
                          className="cursor-pointer rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] text-stone-600 transition hover:border-orange-300 hover:text-orange-700"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-[1fr_88px_148px] gap-2.5">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-stone-700">
                          {t('smtpHostLabel')}
                        </label>
                        <input
                          type="text"
                          value={smtpHost}
                          onChange={(e) => setSmtpHost(e.target.value)}
                          placeholder={t('smtpHostPlaceholder')}
                          className="w-full rounded-lg border border-stone-200 bg-white px-3 py-1.5 font-mono text-xs text-stone-900 placeholder:font-sans focus:border-orange-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-stone-700">
                          {t('smtpPortLabel')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={smtpPort}
                          onChange={(e) => setSmtpPort(Number(e.target.value))}
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-xs text-stone-900 tabular-nums focus:border-orange-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-stone-700">
                          {t('smtpSecurityLabel')}
                        </label>
                        <select
                          value={smtpSecurity}
                          onChange={(e) =>
                            handleChangeSmtpSecurity(e.target.value as SmtpSecurity)
                          }
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
                        >
                          <option value="tls">{t('smtpSecTls')}</option>
                          <option value="start_tls">{t('smtpSecStartTls')}</option>
                          <option value="none">{t('smtpSecNone')}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-stone-700">
                        {t('smtpUsernameLabel')}
                      </label>
                      <input
                        type="text"
                        value={smtpUsername}
                        onChange={(e) => setSmtpUsername(e.target.value)}
                        placeholder={t('smtpUsernamePlaceholder')}
                        className="w-full rounded-lg border border-stone-200 bg-white px-3 py-1.5 font-mono text-xs text-stone-900 placeholder:font-sans focus:border-orange-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          {t('smtpPasswordLabel')}
                        </label>
                        {hasSmtpPassword && !clearSmtpPassword && (
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">
                              <Shield className="h-3 w-3" />
                              {t('tokenSavedBadge', { hint: smtpPasswordHint ?? '' })}
                            </span>
                            <button
                              type="button"
                              onClick={() => setClearSmtpPassword(true)}
                              className="cursor-pointer text-rose-600 hover:underline"
                            >
                              {t('clearTokenBtn')}
                            </button>
                          </div>
                        )}
                        {clearSmtpPassword && (
                          <span className="text-[11px] text-rose-600">
                            {t('smtpPasswordClearPending')}
                          </span>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type={showSmtpPassword ? 'text' : 'password'}
                            value={smtpPassword}
                            onChange={(e) => {
                              setSmtpPassword(e.target.value);
                              if (clearSmtpPassword) {
                                setClearSmtpPassword(false);
                              }
                            }}
                            placeholder={
                              hasSmtpPassword
                                ? t('smtpPasswordPlaceholderSaved')
                                : t('smtpPasswordPlaceholderEmpty')
                            }
                            className="w-full rounded-lg border border-stone-200 bg-white py-1.5 pr-9 pl-3 font-mono text-xs text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-orange-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSmtpPassword((v) => !v)}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-stone-400 hover:text-stone-700"
                          >
                            {showSmtpPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleTestSmtp}
                          disabled={testingSmtp || !smtpHost.trim()}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${testingSmtp ? 'animate-spin' : ''}`}
                          />
                          {t('testSmtpBtn')}
                        </button>
                      </div>
                    </div>

                    {smtpFeedback && (
                      <div
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                          smtpFeedback.type === 'ok'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                        }`}
                      >
                        {smtpFeedback.type === 'ok' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="break-words">{smtpFeedback.text}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: General */}
            {activeTab === 'general' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    {t('settingsTabGeneral')}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {t('settingsGeneralDesc')}
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-stone-700">
                        {t('defaultSenderNameLabel')}
                      </label>
                      <input
                        type="text"
                        value={defaultSenderName}
                        onChange={(e) => setDefaultSenderName(e.target.value)}
                        placeholder={t('defaultSenderNamePlaceholder')}
                        className="w-full rounded-lg border border-stone-200 px-3 py-2 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-stone-700">
                        {t('defaultFromLabel')}
                      </label>
                      <input
                        type="email"
                        list="cf-settings-default-from"
                        value={defaultFromAddress}
                        onChange={(e) => setDefaultFromAddress(e.target.value)}
                        placeholder={t('defaultFromPlaceholder')}
                        className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-xs text-stone-900 placeholder:font-sans focus:border-orange-500 focus:outline-none"
                      />
                      <datalist id="cf-settings-default-from">
                        {discoveredFromAddresses.map((addr) => (
                          <option key={addr} value={addr} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-stone-700">
                        {t('defaultDaysLabel')}
                      </label>
                      <select
                        value={defaultDays}
                        onChange={(e) => setDefaultDays(Number(e.target.value))}
                        className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
                      >
                        <option value={1}>{t('daysOption1')}</option>
                        <option value={7}>{t('daysOption7')}</option>
                        <option value={14}>{t('daysOption14')}</option>
                        <option value={31}>{t('daysOption31')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-stone-700">
                        {t('languageLabel')}
                      </label>
                      <select
                        value={locale}
                        onChange={(e) => setLocale(e.target.value as Locale)}
                        className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
                      >
                        <option value="en">English</option>
                        <option value="zh-CN">简体中文</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      {t('autoRefreshLabel')}
                    </label>
                    <select
                      value={autoRefreshSeconds}
                      onChange={(e) => setAutoRefreshSeconds(Number(e.target.value))}
                      className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-900 focus:border-orange-500 focus:outline-none sm:max-w-xs"
                    >
                      <option value={0}>{t('autoRefreshOff')}</option>
                      <option value={15}>{t('autoRefresh15s')}</option>
                      <option value={30}>{t('autoRefresh30s')}</option>
                      <option value={60}>{t('autoRefresh60s')}</option>
                      <option value={300}>{t('autoRefresh5m')}</option>
                    </select>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-stone-400">
                      {t('autoRefreshHint')}
                    </p>
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={notifyOnNewMail}
                          onChange={(e) => {
                            setNotifyOnNewMail(e.target.checked);
                            setNotifyFeedback(null);
                          }}
                          className="mt-0.5 h-4 w-4 rounded accent-orange-600"
                        />
                        <div>
                          <div className="text-xs font-medium text-stone-800">
                            {t('notifyNewMailLabel')}
                          </div>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-stone-500">
                            {t('notifyNewMailDesc')}
                          </p>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={async () => {
                          setNotifyFeedback(null);
                          const ok = await sendTestDesktopNotification(locale);
                          if (!ok) {
                            setNotifyFeedback(t('notifyTestDenied'));
                          }
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 transition hover:border-orange-300 hover:text-orange-700"
                      >
                        <Bell className="h-3 w-3" />
                        {t('notifyTestBtn')}
                      </button>
                    </div>

                    {notifyFeedback && (
                      <p className="mt-2 text-[11px] text-rose-700">{notifyFeedback}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-stone-200 bg-stone-50/70 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
            <Shield className="h-3.5 w-3.5 text-stone-400" />
            {t('settingsSubtitle', { storage: storageLabel })}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              {t('cancelBtn')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-lg bg-orange-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-orange-700 disabled:opacity-50"
            >
              {saving ? t('savingBtn') : t('saveSettingsBtn')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function SettingsTabButton({
  active,
  icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition ${
        active
          ? 'bg-white font-semibold text-stone-900 shadow-2xs ring-1 ring-stone-200/90'
          : 'font-medium text-stone-600 hover:bg-stone-200/50 hover:text-stone-900'
      }`}
    >
      <span className={active ? 'text-orange-600' : 'text-stone-400'}>{icon}</span>
      <span className="truncate">{label}</span>
      {badge && <span className="ml-auto flex items-center">{badge}</span>}
    </button>
  );
}
