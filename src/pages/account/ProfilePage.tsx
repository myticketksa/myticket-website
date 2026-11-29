import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useGetFavoritesQuery } from '@/app/api/accountApis'
import { useGetOrdersQuery } from '@/app/api/ordersApi'
import { useAppSelector } from '@/app/hooks'
import { formatAuthWalletBalance, selectAuthUser, selectIsAuthenticated } from '@/features/auth/authSlice'
import {
  ArrowRightIcon,
  HeartIcon,
  UserIcon,
  WalletIcon,
} from '@/components/icons'
import { Avatar, MoneyAmount, StatusBadge } from '@/components/data-display'
import { Button } from '@/components/ui'
import { PageSection } from '@/layouts'
import { AccountWalletCard } from '@/pages/_account/AccountAside'
import { mapFavoriteRecord } from '@/lib/favorites/mapFavoriteRecord'
import { isTicketOrder, mapOrderToMyTicket, type MyTicketCard } from '@/lib/api/mappers/orders'
import { useSignOut } from '@/lib/auth/useSignOut'

const SETTINGS_TILE_KEYS = [
  {
    key: 'personal',
    href: '/settings',
    icon: UserIcon,
  },
  {
    key: 'wallet',
    href: '/wallet',
    icon: WalletIcon,
  },
  {
    key: 'favorites',
    href: '/favorites',
    icon: HeartIcon,
  },
  // No notifications tile: there's no such page (it opened "not found");
  // they're read from the bell at the top.
] as const

/**
 * Profile / account home — Figma `207:10412`.
 * Full-bleed under AccountLayout (no 964/320 split).
 */
function initialsFromName(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('')
  )
}

function daysUntil(countdown: string | undefined): number | undefined {
  const match = countdown?.match(/(\d+)/)
  if (!match) return undefined
  const days = Number(match[1])
  return Number.isFinite(days) ? days : undefined
}

function seatLine(ticket: MyTicketCard): string {
  const tier = ticket.facts.find((fact) => fact.label === 'TIER')?.value
  const seats = ticket.facts.find((fact) => fact.label === 'SEATS')?.value
  return [tier, seats].filter((value) => value && value !== '—').join(' · ')
}
function formatMemberSince(value: string | undefined, language: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return undefined
  const locale = language.startsWith('ar') ? 'ar' : 'en'
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  }).format(date)
}

export function ProfilePage() {
  const { t, i18n } = useTranslation(['account', 'catalog'])
  const user = useAppSelector(selectAuthUser)
  const isAuthenticated = useAppSelector(selectIsAuthenticated)
  const { signOut, isLoading: logoutLoading } = useSignOut()
  const { data: favorites } = useGetFavoritesQuery()
  const { data: orders, isLoading: ordersLoading } = useGetOrdersQuery(undefined, {
    skip: !isAuthenticated,
  })
  // The signed-in user's own data. Sample "Sara Al-Harbi" figures (Riyadh,
  // 14 attended, 3 upcoming, a wallet balance) used to fill any gap.
  const displayName = user?.name ?? ''
  const initials = user?.name ? initialsFromName(user.name) : ''
  const walletLabel = formatAuthWalletBalance(user?.walletBalance)
  const memberSince = formatMemberSince(user?.created_at, i18n.language)

  const savedItems = useMemo(() => {
    if (!favorites?.length) return []
    return favorites
      .map((row) => mapFavoriteRecord(row))
      .filter((row): row is NonNullable<typeof row> => row != null)
      .slice(0, 4)
  }, [favorites])
  const savedCount = favorites?.length ?? savedItems.length

  const upcomingTickets = useMemo(() => {
    if (!orders?.length) return []
    return orders
      .filter(isTicketOrder)
      .map(mapOrderToMyTicket)
      .filter((ticket) => ticket.status === 'UPCOMING' || ticket.status === 'AWAITING SEAT')
  }, [orders])
  const nextNights = upcomingTickets.slice(0, 3)
  const attendedCount = useMemo(
    () =>
      (orders ?? [])
        .filter(isTicketOrder)
        .map(mapOrderToMyTicket)
        .filter((ticket) => ticket.status === 'PAST').length,
    [orders],
  )
  const countLabel = (value: number) => (ordersLoading ? '—' : String(value))
  const nearestDays = upcomingTickets.reduce<number | undefined>((nearest, ticket) => {
    const days = daysUntil(ticket.countdown)
    if (days == null) return nearest
    return nearest == null ? days : Math.min(nearest, days)
  }, undefined)

  return (
    <>
      <PageSection padTop={24} padBottom={0}>
        <div className="flex flex-col gap-lg lg:flex-row lg:items-start">
          {/* Profile identity card — stacks cleanly under ~1024px */}
          <div className="flex min-w-0 flex-1 flex-col gap-lg rounded-[20px] border border-border-default bg-surface-default p-lg sm:gap-xl sm:rounded-[24px] sm:p-3xl">
            <div className="flex items-start gap-lg sm:items-center sm:gap-xl">
              <Avatar
                initials={initials}
                size="lg"
                className="!size-[64px] shrink-0 !bg-surface-inverse !text-[20px] !text-bg-page sm:!size-[84px] sm:!text-[26px]"
              />
              <div className="min-w-0 flex-1">
                <h1 className="text-[24px] leading-[1.15] font-extrabold tracking-[-0.6px] text-balance break-words text-ink-primary sm:text-[32px] sm:tracking-[-0.8px]">
                  {displayName}
                </h1>
                {memberSince ? (
                  <p className="mt-sm text-[13px] text-pretty text-ink-secondary sm:text-[14px]">
                    {t('profile.memberSince', { since: memberSince })}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-sm border-t border-border-divider pt-lg sm:flex sm:flex-wrap sm:items-center sm:gap-xl sm:border-0 sm:pt-0">
              <div className="min-w-0 text-center sm:text-start">
                <p className="text-[18px] font-extrabold tabular-nums text-ink-primary sm:text-[22px]">
                  {countLabel(upcomingTickets.length)}
                </p>
                <p className="mt-[2px] text-[11px] text-ink-muted sm:text-[12px]">
                  {t('profile.upcoming')}
                </p>
              </div>
              <div className="min-w-0 text-center sm:text-start">
                <p className="text-[18px] font-extrabold tabular-nums text-ink-primary sm:text-[22px]">
                  {countLabel(attendedCount)}
                </p>
                <p className="mt-[2px] text-[11px] text-ink-muted sm:text-[12px]">
                  {t('profile.attended')}
                </p>
              </div>
              <div className="min-w-0 text-center sm:text-start">
                <p className="truncate text-[18px] font-extrabold text-ink-primary sm:text-[22px]">
                  <MoneyAmount value={walletLabel} />
                </p>
                <p className="mt-[2px] text-[11px] text-ink-muted sm:text-[12px]">
                  {t('profile.wallet')}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-md">
              <Link to="/settings" className="w-full sm:w-auto">
                <Button variant="secondary" size="md" className="w-full min-h-[44px] sm:w-auto">
                  {t('profile.editProfile')}
                </Button>
              </Link>
              <Button
                variant="destructive"
                size="md"
                className="w-full min-h-[44px] sm:w-auto"
                loading={logoutLoading}
                onClick={() => void signOut()}
              >
                {t('profile.signOut')}
              </Button>
            </div>
          </div>

          <div className="w-full shrink-0 lg:max-w-[320px] lg:w-[320px]">
            <AccountWalletCard />
          </div>
        </div>
      </PageSection>

      <PageSection padTop={32} padBottom={0}>
        <div className="mb-lg flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-md">
          <div className="min-w-0">
            <h2 className="text-[22px] font-extrabold text-balance text-ink-primary sm:text-[24px]">
              {t('profile.settingsTitle')}
            </h2>
            <p className="mt-xs text-[13px] text-pretty text-ink-secondary sm:text-[14px]">
              {t('profile.settingsSubtitle')}
            </p>
          </div>
          <Link
            to="/settings"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink-brand sm:min-h-0"
          >
            {t('profile.openSettings')}
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-md sm:grid-cols-2 lg:grid-cols-4">
          {SETTINGS_TILE_KEYS.map((tile) => {
            const Icon = tile.icon
            const title = t(`profile.settingsTiles.${tile.key}.title`)
            const desc = t(`profile.settingsTiles.${tile.key}.desc`)
            return (
              <Link
                key={tile.key}
                to={tile.href}
                className="flex min-h-[44px] flex-col rounded-[18px] border border-border-default bg-surface-default p-lg transition-colors hover:border-border-brand sm:p-xl"
              >
                <div className="flex items-start justify-between gap-md">
                  <Icon size={15} className="text-ink-brand" />
                  <ArrowRightIcon size={14} className="text-ink-muted" />
                </div>
                <p className="mt-md text-[16px] font-bold text-ink-primary">{title}</p>
                <p className="mt-sm text-[13px] text-pretty text-ink-secondary">{desc}</p>
                {/* Only tiles with a real figure get a badge; the rest carried
                    sample states ("3 saved", "2FA on", "2 confirmed"). */}
                {tile.href === '/wallet' || tile.key === 'favorites' ? (
                  <div className="mt-lg">
                    <StatusBadge tone="successTint">
                      {tile.href === '/wallet' ? (
                        <MoneyAmount value={walletLabel} />
                      ) : (
                        String(savedCount)
                      )}
                    </StatusBadge>
                  </div>
                ) : null}
              </Link>
            )
          })}
        </div>
      </PageSection>

      {!ordersLoading && nextNights.length > 0 && (
      <PageSection padTop={32} padBottom={0}>
        <div className="mb-lg flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-lg">
          <div className="min-w-0">
            <h2 className="text-[22px] font-extrabold text-balance text-ink-primary sm:text-[24px]">
              {t('profile.nextNights')}
            </h2>
            <p className="mt-xs text-[13px] text-pretty text-ink-secondary sm:text-[14px]">
              {nearestDays != null
                ? t('profile.nextNightsMeta', {
                    count: upcomingTickets.length,
                    days: nearestDays,
                  })
                : t('profile.nextNightsCount', { count: upcomingTickets.length })}
            </p>
          </div>
          <Link
            to="/my-tickets"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink-brand sm:min-h-0"
          >
            {t('profile.seeAllTickets')}
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-lg md:grid-cols-2 lg:grid-cols-3">
          {nextNights.map((ticket) => {
            const days = daysUntil(ticket.countdown)
            const statusKey = `tickets.status.${ticket.status}`
            const statusText = t(statusKey)
            const seat = seatLine(ticket)
            const tone =
              ticket.status === 'UPCOMING'
                ? 'successTint'
                : ticket.status === 'AWAITING SEAT'
                  ? 'brandTint'
                  : 'infoTint'
            return (
              <article
                key={ticket.id}
                className="overflow-hidden rounded-[20px] border border-border-default bg-surface-default"
              >
                <div className="relative aspect-[16/9] sm:aspect-auto sm:h-[140px]">
                  {ticket.cover ? (
                    <img
                      src={ticket.cover}
                      alt=""
                      className="absolute inset-0 size-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-bg-tint-brand" />
                  )}
                  {days != null && (
                    <span className="absolute top-md start-md rounded-[12px] bg-surface-inverse px-[10px] py-[5px] text-[11px] font-bold text-bg-page uppercase">
                      {t('profile.inDays', { count: days })}
                    </span>
                  )}
                </div>
                <div className="p-lg">
                  <StatusBadge tone={tone}>
                    {statusText === statusKey ? ticket.status : statusText}
                  </StatusBadge>
                  <p className="mt-md text-[16px] font-bold text-balance text-ink-primary">
                    {ticket.title}
                  </p>
                  <p className="mt-xs text-[13px] text-ink-secondary">{ticket.meta}</p>
                  {seat ? (
                    <p className="mt-xs text-[13px] font-medium text-ink-muted">{seat}</p>
                  ) : null}
                  <div className="mt-lg">
                    <Link to={`/my-tickets/${ticket.id}`} className="block">
                      <Button variant="primary" size="sm" className="w-full min-h-[44px]">
                        {t('profile.showQr')}
                      </Button>
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </PageSection>
      )}

      <PageSection padTop={32} padBottom={96}>
        <div className="mb-lg flex flex-col gap-sm sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-md">
          <h2 className="text-[22px] font-extrabold text-balance text-ink-primary sm:text-[24px]">
            {t('profile.savedForLater')}
          </h2>
          <Link
            to="/favorites"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold text-ink-brand sm:min-h-0"
          >
            {t('profile.seeAllSaved', { count: savedCount })}
          </Link>
        </div>
        {savedItems.length === 0 ? (
          <p className="rounded-[16px] border border-border-default bg-surface-default px-lg py-lg text-[14px] text-ink-secondary sm:px-xl">
            {t('favorites.emptyTitle')}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-md md:grid-cols-4">
            {savedItems.map((item) => (
              <Link
                key={`${item.source}-${item.itemId}`}
                to={item.href}
                className="overflow-hidden rounded-[16px] border border-border-default bg-surface-default transition-colors hover:border-border-brand"
              >
                <div className="relative aspect-[4/3]">
                  {item.cover ? (
                    <img
                      src={item.cover}
                      alt=""
                      className="absolute inset-0 size-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-bg-tint-brand" />
                  )}
                </div>
                <div className="p-md">
                  <p className="line-clamp-2 text-[13px] font-bold text-ink-primary sm:text-[14px]">
                    {item.title}
                  </p>
                  <p className="mt-[2px] truncate text-[11px] text-ink-muted sm:text-[12px]">
                    {t(`catalog:pages.kind${item.kind}`)}
                    {item.place ? ` · ${item.place}` : ''}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </PageSection>
    </>
  )
}
