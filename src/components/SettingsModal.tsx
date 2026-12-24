import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react';

import { useI18n, type Locale } from '../i18n';
import type {
  AccountDiscovery,
  AppConfig,
  SaveSettingsInput,
  TokenStorageBackend,
} from '../types/mail';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  hasToken: boolean;
  tokenHint: string | null;
  tokenStorage: TokenStorageBackend;
  config: AppConfig;
  onSave: (input: SaveSettingsInput) => Promise<void>;
  onSyncAccount: (tokenOverride: string | null) => Promise<AccountDiscovery>;
}

export function SettingsModal({
  open,
  onClose,
  hasToken,
  tokenHint,
  tokenStorage,
  config,
  onSave,
  onSyncAccount,
}: SettingsModalProps) {
  const { locale, setLocale, t } = useI18n();
  const [apiToken, setApiToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [clearToken, setClearToken] = useState(false);
  const [accountIdOverride, setAccountIdOverride] = useState('');
  const [defaultSenderName, setDefaultSenderName] = useState('');
  const [defaultFromAddress, setDefaultFromAddress] = useState('');
  const [defaultDays, setDefaultDays] = useState(7);
  const [enabledZoneIds, setEnabledZoneIds] = useState<string[]>([]);

  const [discovery, setDiscovery] = useState<AccountDiscovery | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    setApiToken('');
    setClearToken(false);
    setAccountIdOverride(config.account_id_override ?? '');
    setDefaultSenderName(config.default_sender_name ?? '');
    setDefaultFromAddress(config.default_from_address ?? '');
    setDefaultDays(config.default_days || 7);
    setEnabledZoneIds(config.enabled_zone_ids ?? []);
    setDiscovery(config.cached_discovery ?? null);
    setFeedback(null);
  }, [open, config]);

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

  if (!open) {
    return null;
  }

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
        api_token: apiToken.trim() ? apiToken.trim() : null,
        clear_token: clearToken,
        account_id_override: accountIdOverride.trim() || null,
        default_sender_name: defaultSenderName.trim() || null,
        default_from_address: defaultFromAddress.trim() || null,
        enabled_zone_ids: enabledZoneIds,
        default_days: defaultDays,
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

  const storageLabel =
    tokenStorage === 'system_keyring'
      ? t('storageKeyring')
      : tokenStorage === 'local_file'
        ? t('storageLocalFile')
        : t('storageNone');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/35 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-stone-900">{t('settingsTitle')}</h2>
              <p className="text-xs text-stone-500">
                {t('settingsSubtitle', { storage: storageLabel })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-800">
                Cloudflare API Token
              </label>
              {hasToken && !clearToken && (
                <div className="flex items-center gap-2 text-[11px]">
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
                <span className="text-[11px] text-rose-600">{t('clearTokenPending')}</span>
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
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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

            <div className="rounded-xl border border-stone-200/90 bg-stone-50/80 p-3 text-[11px] leading-relaxed text-stone-600">
              <div className="mb-1 font-semibold text-stone-700">
                {t('permissionsHeading')}
              </div>
              <ul className="list-disc space-y-0.5 pl-4">
                <li>
                  <span className="font-medium text-stone-800">{t('permEmailSending')}</span>{' '}
                  {t('permEmailSendingDesc')}
                </li>
                <li>
                  <span className="font-medium text-stone-800">{t('permZoneAnalytics')}</span>{' '}
                  {t('permZoneAnalyticsDesc')}
                </li>
                <li>
                  <span className="font-medium text-stone-800">{t('permRoutingRules')}</span>{' '}
                  {t('permRoutingRulesDesc')}
                </li>
              </ul>
              <div className="mt-1.5 text-stone-500">{t('permResourcesHint')}</div>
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

          {discovery && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-stone-800">
                  {t('discoveredDomainsHeading')}
                </h3>
                {discovery.account_id && (
                  <span className="font-mono text-[11px] text-stone-400">
                    Account: {discovery.account_id}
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

              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-stone-200 p-2">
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
                        <div className="flex flex-wrap items-center gap-2">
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
                                list: item.routing_addresses.map((r) => r.address).join(', '),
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

          <section className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                {t('defaultSenderNameLabel')}
              </label>
              <input
                type="text"
                value={defaultSenderName}
                onChange={(e) => setDefaultSenderName(e.target.value)}
                placeholder={t('defaultSenderNamePlaceholder')}
                className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                {t('defaultFromLabel')}
              </label>
              <input
                type="email"
                value={defaultFromAddress}
                onChange={(e) => setDefaultFromAddress(e.target.value)}
                placeholder={t('defaultFromPlaceholder')}
                className="w-full rounded-lg border border-stone-200 px-3 py-1.5 font-mono text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                {t('accountIdOverrideLabel')}
              </label>
              <input
                type="text"
                value={accountIdOverride}
                onChange={(e) => setAccountIdOverride(e.target.value)}
                placeholder={discovery?.account_id || t('accountIdOverridePlaceholder')}
                className="w-full rounded-lg border border-stone-200 px-3 py-1.5 font-mono text-xs text-stone-900 placeholder:font-sans focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                {t('defaultDaysLabel')}
              </label>
              <select
                value={defaultDays}
                onChange={(e) => setDefaultDays(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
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
                className="w-full rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-900 focus:border-orange-500 focus:outline-none"
              >
                <option value="en">English</option>
                <option value="zh-CN">简体中文</option>
              </select>
            </div>
          </section>

          <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-stone-200 px-3.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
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
        </form>
      </div>
    </div>
  );
}
