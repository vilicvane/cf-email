import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Inbox,
  Languages,
  Mail,
  PenSquare,
  Send,
  Settings,
} from 'lucide-react';

import { useI18n } from '../i18n';
import type { AccountDiscovery, ActiveTab, RoutedEmail } from '../types/mail';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onNewCompose: () => void;
  onOpenSettings: () => void;
  hasToken: boolean;
  discovery: AccountDiscovery | null;
  enabledZoneIds: string[];
  selectedZoneId: string | null;
  onSelectZoneId: (zoneId: string | null) => void;
  routedEmails: RoutedEmail[];
  newRoutedCount: number;
  sentCount: number;
  hasActiveDraft: boolean;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  onNewCompose,
  onOpenSettings,
  hasToken,
  discovery,
  enabledZoneIds,
  selectedZoneId,
  onSelectZoneId,
  routedEmails,
  newRoutedCount,
  sentCount,
  hasActiveDraft,
}: SidebarProps) {
  const { locale, setLocale, t } = useI18n();
  const allZones = discovery?.zones ?? [];

  const zones =
    enabledZoneIds.length > 0
      ? allZones.filter((z) => enabledZoneIds.includes(z.zone.id))
      : [...allZones].sort((a, b) => {
          const scoreA =
            (a.sending_subdomains.some((s) => s.enabled) ? 2 : 0) +
            (a.routing_addresses.length > 0 || a.catch_all_enabled ? 1 : 0);
          const scoreB =
            (b.sending_subdomains.some((s) => s.enabled) ? 2 : 0) +
            (b.routing_addresses.length > 0 || b.catch_all_enabled ? 1 : 0);

          if (scoreA !== scoreB) {
            return scoreB - scoreA;
          }

          return a.zone.name.localeCompare(b.zone.name);
        });

  const countByZone = new Map<string, number>();

  for (const email of routedEmails) {
    countByZone.set(email.zone_id, (countByZone.get(email.zone_id) ?? 0) + 1);
  }

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-stone-200 bg-stone-100/80 select-none">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-xs">
          <Mail className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-stone-900">
            CF Email
          </div>
          <div className="truncate text-[11px] text-stone-500">
            {t('appSubtitle')}
          </div>
        </div>
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={onNewCompose}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-orange-600 px-3 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-orange-700 active:scale-[0.99]"
        >
          <PenSquare className="h-4 w-4" />
          <span>{t('newEmail')}</span>
          <span className="ml-auto rounded bg-orange-500/70 px-1.5 py-0.5 text-[10px] font-normal text-orange-50">
            ⌘N
          </span>
        </button>
      </div>

      <nav className="space-y-0.5 px-2">
        <NavItem
          icon={<Inbox className="h-4 w-4" />}
          label={t('navRouted')}
          active={activeTab === 'routed'}
          badge={
            newRoutedCount > 0
              ? `+${newRoutedCount}`
              : routedEmails.length > 0
                ? String(routedEmails.length)
                : undefined
          }
          highlightBadge={newRoutedCount > 0}
          onClick={() => onSelectTab('routed')}
        />
        <NavItem
          icon={<PenSquare className="h-4 w-4" />}
          label={t('navCompose')}
          active={activeTab === 'compose'}
          dot={hasActiveDraft}
          onClick={() => onSelectTab('compose')}
        />
        <NavItem
          icon={<Send className="h-4 w-4" />}
          label={t('navSent')}
          active={activeTab === 'sent'}
          badge={sentCount > 0 ? String(sentCount) : undefined}
          onClick={() => onSelectTab('sent')}
        />
      </nav>

      <div className="mt-5 flex min-h-0 flex-1 flex-col px-2">
        <div className="mb-1.5 flex items-center justify-between px-2.5 text-[11px] font-medium tracking-wider text-stone-400 uppercase">
          <span>
            {t('domainsHeading')}
            {zones.length > 0 && (
              <span className="ml-1.5 font-normal tabular-nums">{zones.length}</span>
            )}
          </span>
          {allZones.length > 0 && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="cursor-pointer text-[10px] font-normal tracking-normal text-stone-400 normal-case hover:text-orange-600"
            >
              {t('manageDomains')}
            </button>
          )}
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {zones.length > 1 && (
            <button
              type="button"
              onClick={() => {
                onSelectZoneId(null);
                onSelectTab('routed');
              }}
              className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                selectedZoneId === null && activeTab === 'routed'
                  ? 'bg-stone-200/80 font-medium text-stone-900'
                  : 'text-stone-600 hover:bg-stone-200/50 hover:text-stone-900'
              }`}
            >
              <Globe className="h-3.5 w-3.5 shrink-0 text-stone-400" />
              <span className="truncate">{t('allEnabledDomains')}</span>
              {routedEmails.length > 0 && (
                <span className="ml-auto text-[11px] text-stone-400 tabular-nums">
                  {routedEmails.length}
                </span>
              )}
            </button>
          )}

          {zones.map((overview) => {
            const isSelected = selectedZoneId === overview.zone.id && activeTab === 'routed';
            const sendingReady = overview.sending_subdomains.some((s) => s.enabled);
            const count = countByZone.get(overview.zone.id) ?? 0;

            return (
              <button
                key={overview.zone.id}
                type="button"
                onClick={() => {
                  onSelectZoneId(overview.zone.id);
                  onSelectTab('routed');
                }}
                title={
                  sendingReady
                    ? t('sendingEnabledTooltip', { domain: overview.zone.name })
                    : overview.zone.name
                }
                className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                  isSelected
                    ? 'bg-stone-200/80 font-medium text-stone-900'
                    : 'text-stone-600 hover:bg-stone-200/50 hover:text-stone-900'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    sendingReady ? 'bg-emerald-500' : 'bg-stone-300'
                  }`}
                />
                <span className="truncate">{overview.zone.name}</span>
                {count > 0 && (
                  <span className="ml-auto text-[11px] text-stone-400 tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}

          {zones.length === 0 && (
            <div className="px-2.5 py-2 text-[11px] leading-relaxed text-stone-400">
              {hasToken ? t('syncDomainsHint') : t('configTokenHint')}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 border-t border-stone-200 p-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-stone-200/70"
        >
          <Settings className="h-4 w-4 shrink-0 text-stone-500" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-stone-800">
              {discovery?.account_name || t('accountAndSettings')}
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              {hasToken ? (
                <>
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                  <span className="truncate text-stone-500">{t('connectedCloudflare')}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-3 w-3 shrink-0 text-amber-600" />
                  <span className="truncate text-amber-700">{t('tokenRequired')}</span>
                </>
              )}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setLocale(locale === 'en' ? 'zh-CN' : 'en')}
          title={t('switchLanguageTooltip')}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-900"
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{locale === 'en' ? '中' : 'EN'}</span>
        </button>
      </div>
    </aside>
  );
}

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  badge?: string;
  highlightBadge?: boolean;
  dot?: boolean;
  onClick: () => void;
}

function NavItem({
  icon,
  label,
  active,
  badge,
  highlightBadge,
  dot,
  onClick,
}: NavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
        active
          ? 'bg-white font-medium text-stone-900 shadow-2xs ring-1 ring-stone-200/80'
          : 'text-stone-600 hover:bg-stone-200/55 hover:text-stone-900'
      }`}
    >
      <span className={active ? 'text-orange-600' : 'text-stone-400'}>{icon}</span>
      <span className="truncate">{label}</span>
      {dot && !badge && (
        <span className="ml-auto h-2 w-2 rounded-full bg-orange-500" />
      )}
      {badge && (
        <span
          className={`ml-auto rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
            highlightBadge
              ? 'bg-orange-600 font-semibold text-white'
              : active
                ? 'bg-orange-100 font-medium text-orange-700'
                : 'bg-stone-200/80 text-stone-500'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
