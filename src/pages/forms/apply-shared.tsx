import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '@/components/navigation'
import { NotificationsMenu } from '@/components/navigation/NotificationsMenu'
import { Button, Checkbox } from '@/components/ui'
import { useGetMyApplicationQuery } from '@/app/api/accountApis'
import { useAppSelector } from '@/app/hooks'
import { selectAuthUser, selectIsAuthenticated } from '@/features/auth/authSlice'
import i18n from '@/i18n/config'

export type ApplicationRole = 'vendor' | 'talent' | 'organizer'
type ApplicationRow = { type?: string; application?: Record<string, unknown> }

/**
 * Where this account's requests stand (29 Nov 2026): its own request of this
 * kind, and any other one still open or approved — an account holds one
 * role, and the server refuses a second request while one is.
 */
export function useApplicationStatus(kind: ApplicationRole) {
  const user = useAppSelector(selectAuthUser)
  const isAuthenticated = useAppSelector(selectIsAuthenticated)
  const { data, isLoading } = useGetMyApplicationQuery(undefined, {
    skip: !isAuthenticated,
    refetchOnMountOrArgChange: true,
    // Asked again every minute and on returning to the tab, so a request
    // approved while the page is open flips to "accepted" by itself.
    pollingInterval: 60_000,
    refetchOnFocus: true,
    skipPollingIfUnfocused: true,
  })
  const rows =
    (data?.applications as ApplicationRow[] | undefined) ?? (data?.type ? [data as ApplicationRow] : [])
  const request = rows.find((row) => row.type === kind)?.application
  const status = user?.role === kind ? 'approved' : (request?.status as string | undefined)
  const otherRow = rows.find(
    (row) => row.type !== kind && ['pending', 'approved'].includes(String(row.application?.status)),
  )
  // The account's role says it too, should no request be on file.
  const heldRole = (['vendor', 'talent', 'organizer'] as const).find((role) => role === user?.role && role !== kind)
  const other = otherRow
    ? { type: otherRow.type as ApplicationRole, status: String(otherRow.application?.status) }
    : heldRole
      ? { type: heldRole, status: 'approved' }
      : undefined
  const reason = request?.rejectionReason ? String(request.rejectionReason) : undefined

  return { isLoading, status, request, other, reason }
}

/**
 * The request's outcome in place of the form: accepted, under review,
 * rejected (with a way to apply again), or another role already held.
 * Nothing when the form should show.
 */
export function ApplicationStatusPanel({
  status,
  other,
  reason,
  onApplyAgain,
  acceptedExtra,
}: {
  status?: string
  other?: { type: ApplicationRole; status: string }
  reason?: string
  onApplyAgain: () => void
  /** What to do next once accepted (the organizer's dashboard). */
  acceptedExtra?: ReactNode
}) {
  const { t } = useTranslation('forms')
  const card = 'rounded-[18px] border border-border-default bg-surface-default px-[22px] py-[22px]'

  if (status === 'approved') {
    return (
      <div className="rounded-[18px] border border-state-success-border bg-state-success-tint px-[22px] py-[22px]">
        <p className="text-[18px] font-bold text-state-success">{t('applicationStatus.acceptedTitle')}</p>
        {acceptedExtra}
      </div>
    )
  }
  if (status === 'pending') {
    return (
      <div className={card}>
        <p className="text-[18px] font-bold text-ink-primary">{t('applicationStatus.pendingTitle')}</p>
        <p className="mt-[6px] text-[14px] text-ink-secondary">{t('applicationStatus.pendingBody')}</p>
      </div>
    )
  }
  if (other) {
    const role = t(`applicationStatus.roles.${other.type}`)
    return (
      <div className={card}>
        <p className="text-[16px] font-semibold text-ink-primary">
          {other.status === 'approved'
            ? t('applicationStatus.otherApproved', { role })
            : t('applicationStatus.otherPending', { role })}
        </p>
        <p className="mt-[6px] text-[14px] text-ink-secondary">{t('applicationStatus.oneRole')}</p>
      </div>
    )
  }
  if (status === 'rejected') {
    return (
      <div className={card}>
        <p className="text-[18px] font-bold text-ink-primary">{t('applicationStatus.rejectedTitle')}</p>
        {reason ? (
          <p className="mt-[6px] text-[14px] text-ink-secondary">{t('applicationStatus.rejectedReason', { reason })}</p>
        ) : null}
        <Button type="button" size="lg" className="mt-[16px] w-full" onClick={onApplyAgain}>
          {t('applicationStatus.applyAgain')}
        </Button>
      </div>
    )
  }
  return null
}

/** Whether the panel stands in for the form. */
export function applicationBlocksForm(
  state: { status?: string; other?: unknown },
  reapplying: boolean,
): boolean {
  return (
    state.status === 'approved' ||
    state.status === 'pending' ||
    Boolean(state.other) ||
    (state.status === 'rejected' && !reapplying)
  )
}

function initialsFromName(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '—'
  )
}

export function AccountDonePanel({
  initials,
  title,
  subtitle,
}: {
  initials?: string
  title?: string
  subtitle: ReactNode
}) {
  const { t } = useTranslation('forms')
  const user = useAppSelector(selectAuthUser)
  const displayName = user?.name?.trim() || t('accountDone.fallbackName')
  const firstName = displayName.split(/\s+/)[0] || displayName
  const resolvedInitials = initials ?? (user?.name ? initialsFromName(user.name) : '—')
  const resolvedTitle = title ?? t('accountDone.title', { name: firstName })

  return (
    <div className="flex gap-[12px] rounded-[16px] border border-state-success-border bg-state-success-tint px-lg py-md sm:gap-[16px] sm:px-[20px] sm:py-[18px]">
      <div className="flex size-[40px] shrink-0 items-center justify-center rounded-[22px] bg-brand-gradient text-[14px] font-bold text-ink-inverse sm:size-[44px] sm:text-[15px]">
        {resolvedInitials}
      </div>
      <div className="min-w-0">
        <p className="text-[14px] font-bold text-state-success sm:text-[15px]">{resolvedTitle}</p>
        <p className="mt-[2px] text-[12px] text-pretty text-ink-secondary sm:text-[13px]">{subtitle}</p>
      </div>
    </div>
  )
}

/** Shared review helpers — kept for when apply steps 2–5 are designed. */
export function ReviewSummary({
  rows,
}: {
  rows: { label: string; value: string }[]
}) {
  const { t } = useTranslation('forms')
  return (
    <div className="rounded-[16px] border border-border-default bg-bg-page px-lg py-md sm:px-[18px] sm:py-[16px]">
      <p className="text-[14px] font-bold text-ink-primary">{t('review.heading')}</p>
      <dl className="mt-[12px] flex flex-col gap-[12px]">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-col gap-[2px] text-[13.5px] sm:flex-row sm:items-start sm:justify-between sm:gap-[16px]"
          >
            <dt className="shrink-0 font-medium text-ink-muted">{row.label}</dt>
            <dd className="min-w-0 break-words font-semibold text-ink-primary sm:text-end">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function ReviewTerms({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean
  onCheckedChange: (next: boolean) => void
  label: string
}) {
  return (
    <Checkbox
      id="apply-terms"
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(value === true)}
      label={label}
      className="items-start gap-[10px] [&_label]:leading-[1.45]"
    />
  )
}

export function joinOrDash(values: string[], empty?: string) {
  return values.length > 0
    ? values.join(', ')
    : (empty ?? i18n.t('forms:review.notSet'))
}

/** The two kinds of facility request, as the app's Facilities tabs: a service provider or an event organizer. */
export function FacilitiesTabs({ active }: { active: 'vendor' | 'organizer' }) {
  const { t } = useTranslation('forms')
  const tabs = [
    { key: 'vendor', to: '/apply/facilities', label: t('facilitiesTabs.vendor') },
    { key: 'organizer', to: '/apply/organizer', label: t('facilitiesTabs.organizer') },
  ] as const
  return (
    <nav aria-label={t('facilitiesTabs.label')} className="flex gap-[4px] rounded-[14px] border border-border-default bg-surface-default p-[4px]">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          replace
          aria-current={tab.key === active ? 'page' : undefined}
          className={
            tab.key === active
              ? 'flex-1 rounded-[10px] bg-bg-tint-brand px-[12px] py-[9px] text-center text-[14px] font-bold text-ink-brand'
              : 'flex-1 rounded-[10px] px-[12px] py-[9px] text-center text-[14px] font-semibold text-ink-secondary hover:text-ink-primary'
          }
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

/**
 * The application pages' top bar: the logo home, the notifications bell,
 * and back. The bell is here too (29 Nov 2026): these pages had none, so
 * someone waiting on their request never saw it approved.
 */
export function FacilitiesTopBar() {
  const { t } = useTranslation(['common', 'nav'])
  const navigate = useNavigate()
  const isAuthenticated = useAppSelector(selectIsAuthenticated)
  return (
    <div className="border-b border-border-default bg-bg-page">
      <div className="mx-auto flex h-[64px] w-full max-w-[var(--container-page)] items-center justify-between gap-md px-page-gutter sm:h-[72px]">
        <Link to="/" className="shrink-0" aria-label={t('nav:home')}>
          <Logo height={34} />
        </Link>
        <div className="flex items-center gap-md">
          {isAuthenticated ? <NotificationsMenu /> : null}
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="shrink-0 text-[13px] font-semibold text-ink-secondary hover:text-ink-brand"
          >
            {t('common:actions.back')}
          </button>
        </div>
      </div>
    </div>
  )
}
