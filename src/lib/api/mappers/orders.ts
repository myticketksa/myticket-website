import i18n from '@/i18n/config'
import {
  formatApiDate,
  formatEventDate,
  formatMoneySar,
  localizedString,
  pickLocalized,
} from '@/lib/api/locale'

type ApiRecord = Record<string, unknown>

export type OrderConfirmationTicket = {
  id: string
  seat: string
  gate: string
  /** Value encoded into the QR (`scanToken` preferred). */
  qrValue: string
  ticketTypeLabel: string
  scanStatus: string
  /** Run by another company (Al-Haddad): their ticket is scanned, not this code. */
  supplier?: string | null
}

export type OrderConfirmationLineItem = {
  label: string
  quantity: number
  unitPrice: string
  subtotal: string
}

export type OrderConfirmationPaymentLine = {
  label: string
  amount: string
}

export type OrderConfirmationView = {
  email: string
  ticketCount: number
  reference: string
  placedAt: string
  eventTitle: string
  eventMeta: string
  eventPlace: string
  eventStart: string
  eventCover: string
  eventSlug: string
  shortDescription: string
  seatingType: 'free' | 'assigned'
  tierLabel: string
  unitPrice: string
  holder: string
  tickets: OrderConfirmationTicket[]
  lineItems: OrderConfirmationLineItem[]
  subtotal: string
  serviceFee: string | null
  vat: string | null
  total: string
  /** Payment breakdown rows taken only from API fields that are present. */
  paymentLines: OrderConfirmationPaymentLine[]
  cashback: string | null
  paymentStatus: string
  orderStatus: string
}

function asRecord(value: unknown): ApiRecord | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as ApiRecord)
    : undefined
}

function formatSeatLabel(seat: unknown, fallback = '—'): string {
  if (seat == null) return fallback
  if (typeof seat === 'string' || typeof seat === 'number') {
    const text = String(seat).trim()
    return text || fallback
  }
  const record = asRecord(seat)
  if (!record) return fallback

  const label = localizedString(record.label)
  if (label) return label

  const row = localizedString(record.row)
  const number = record.number ?? record.seat_number ?? record.seatNumber
  if (row && number != null && String(number).trim()) {
    return i18n.t('common:labels.rowSeat', { row, seat: number })
  }
  if (row) return i18n.t('common:labels.row', { row })
  return fallback
}

function money(value: unknown, fallback = '0.00'): string {
  if (value == null || value === '') return fallback
  const formatted = formatMoneySar(value, fallback)
  if (formatted === 'Free' || formatted === 'مجاني') return '0.00'
  // Keep two-decimal checkout style when formatMoneySar drops cents on whole numbers.
  const n = Number(value)
  if (Number.isFinite(n)) {
    return n.toLocaleString('en-SA', {
      numberingSystem: 'latn',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }
  return formatted
}

function hasMoneyValue(value: unknown): boolean {
  if (value == null || value === '') return false
  const n = Number(value)
  if (Number.isFinite(n)) return true
  return String(value).trim().length > 0
}

function ticketQrValue(ticket: ApiRecord, fallbackId: string): string {
  const raw =
    ticket.scanToken ??
    ticket.scan_token ??
    ticket.qrCode ??
    ticket.qr_code ??
    ticket.qr ??
    ticket.code ??
    ticket.ticket_code ??
    ticket.barcode ??
    ticket.id ??
    fallbackId
  return String(raw).trim() || fallbackId
}

function freeSeatLabel(seatingType: 'free' | 'assigned'): string {
  return seatingType === 'free' ? 'General admission' : '—'
}

function mapTickets(
  order: ApiRecord,
  seatingType: 'free' | 'assigned',
  fallbackTier: string,
): OrderConfirmationTicket[] {
  const tickets = order.tickets
  if (Array.isArray(tickets) && tickets.length > 0) {
    return tickets.map((item, index) => {
      const ticket = asRecord(item) ?? {}
      const fromTicket = formatSeatLabel(ticket.seat, '')
      const fromOrderSeats = Array.isArray(order.seats)
        ? formatSeatLabel(order.seats[index], '')
        : ''
      const seatRecord = asRecord(ticket.seat)
      const gateFromSeat =
        localizedString(seatRecord?.gate ?? seatRecord?.entry) ||
        localizedString(ticket.gate ?? ticket.entry)
      const id = String(ticket.id ?? ticket.ticket_number ?? `MT-${index + 1}`)
      const seat =
        fromTicket ||
        fromOrderSeats ||
        (ticket.seat == null ? freeSeatLabel(seatingType) : '—')
      return {
        id,
        seat,
        gate: gateFromSeat || '—',
        qrValue: ticketQrValue(ticket, id),
        supplier: typeof ticket.supplier === 'string' ? ticket.supplier : null,
        ticketTypeLabel:
          localizedString(ticket.ticketType ?? ticket.ticket_type, fallbackTier) ||
          fallbackTier,
        scanStatus: localizedString(
          ticket.scanStatus ?? ticket.scan_status,
          '—',
        ),
      }
    })
  }

  const seats = order.seats
  if (Array.isArray(seats) && seats.length > 0) {
    return seats.map((item, index) => {
      const seat = asRecord(item) ?? {}
      const id = String(seat.seat_id ?? seat.id ?? `MT-${index + 1}`)
      return {
        id,
        seat: formatSeatLabel(item),
        gate: localizedString(seat.gate ?? seat.entry, '—'),
        qrValue: ticketQrValue(seat, id),
        ticketTypeLabel: fallbackTier,
        scanStatus: '—',
      }
    })
  }

  return []
}

function mapLineItems(
  order: ApiRecord,
  fallbackTier: string,
  quantity: number,
  unitPriceRaw: unknown,
  subtotalRaw: unknown,
): OrderConfirmationLineItem[] {
  const items = order.items
  if (Array.isArray(items) && items.length > 0) {
    return items.map((item) => {
      const row = asRecord(item) ?? {}
      const type = asRecord(row.ticketType ?? row.ticket_type)
      const label =
        localizedString(type?.name) ||
        localizedString(row.name ?? row.ticketType) ||
        fallbackTier
      const qty = Number(row.quantity) || 1
      return {
        label,
        quantity: qty,
        unitPrice: money(row.unitPrice ?? row.unit_price ?? type?.price ?? 0),
        subtotal: money(row.subtotal ?? row.total ?? 0),
      }
    })
  }

  return [
    {
      label: fallbackTier,
      quantity,
      unitPrice: money(unitPriceRaw),
      subtotal: money(subtotalRaw),
    },
  ]
}

/**
 * Map `GET /tickets/orders/:id` (sample: nested event, ticketType, tickets[].scanToken)
 * into the order-confirmation page view model. UI-agnostic — strings only.
 * Payment rows are only included when the API provides corresponding fields.
 */
export function mapOrderConfirmation(
  order: ApiRecord,
  opts: { orderId?: string; email?: string; holder?: string } = {},
): OrderConfirmationView {
  const event = asRecord(order.event)
  const ticketType = asRecord(order.ticketType ?? order.ticket_type)
  const seatingRaw = String(
    event?.seatingType ?? event?.seating_type ?? order.seatingType ?? 'assigned',
  ).toLowerCase()
  const seatingType = seatingRaw === 'free' ? 'free' : 'assigned'

  const firstTicket = Array.isArray(order.tickets) ? asRecord(order.tickets[0]) : undefined
  const tierName =
    localizedString(ticketType?.name) ||
    localizedString(firstTicket?.ticketType) ||
    i18n.t('common:labels.ticket')
  const tierLabel = tierName.toUpperCase()

  const tickets = mapTickets(order, seatingType, tierName)

  const eventTitle =
    (event && pickLocalized(event, ['title', 'name'])) ||
    localizedString(order.event_title ?? order.title, 'Your event')

  const eventStart = event
    ? formatEventDate(event.startTime ?? event.starts_at ?? event.date)
    : ''
  const eventPlace =
    (event && pickLocalized(event, ['place', 'venue', 'location'])) ||
    localizedString(order.venue ?? order.place) ||
    localizedString(event?.place)
  const eventMeta = [eventStart, eventPlace].filter(Boolean).join(' · ') || '—'
  const shortDescription =
    (event && pickLocalized(event, ['short_description', 'shortDescription', 'description'])) ||
    ''
  const eventCover = localizedString(event?.cover ?? event?.banner ?? order.cover)
  const eventSlug = localizedString(event?.slug)

  const quantity = Number(order.quantity ?? tickets.length) || tickets.length || 1
  const unitPriceRaw = ticketType?.price
  const unitPrice = Number(unitPriceRaw)
  const amount = Number(order.amount ?? order.total)

  let itemsSubtotal: number | undefined
  if (Array.isArray(order.items) && order.items.length > 0) {
    const sum = order.items.reduce((acc, item) => {
      const row = asRecord(item)
      const n = Number(row?.subtotal)
      return Number.isFinite(n) ? acc + n : acc
    }, 0)
    if (sum > 0) itemsSubtotal = sum
  }

  const computedSubtotal =
    Number.isFinite(unitPrice) && quantity > 0 ? unitPrice * quantity : undefined
  const subtotalRaw =
    order.subtotal ??
    order.items_total ??
    order.itemsTotal ??
    itemsSubtotal ??
    computedSubtotal ??
    amount
  const serviceFeeRaw = order.service_fee ?? order.serviceFee ?? order.platform_fee ?? order.fees
  const vatRaw = order.vat ?? order.tax ?? order.tax_amount ?? order.taxAmount
  const totalRaw = order.total ?? order.amount ?? amount

  const placedRaw = order.created_at ?? order.placed_at ?? order.createdAt
  const placedAt = formatApiDate(placedRaw) || localizedString(placedRaw) || '—'

  const paymentStatus = localizedString(
    order.paymentStatus ?? order.payment_status,
  ).toLowerCase()
  const orderStatus = localizedString(
    order.orderStatus ?? order.order_status ?? order.status,
  ).toLowerCase()

  const paymentMethod = localizedString(
    order.paymentMethod ??
      order.payment_method ??
      order.payment_channel ??
      order.paymentChannel ??
      order.paymentBrand ??
      order.payment_brand ??
      order.brand ??
      order.method,
  )
  const cardLast4 = localizedString(
    order.card_last4 ?? order.cardLast4 ?? order.last4 ?? order.card_last_four,
  )
  const walletRaw = order.wallet_paid ?? order.wallet_amount ?? order.walletPaid ?? order.walletAmount
  const cardRaw =
    order.card_paid ??
    order.card_amount ??
    order.cardPaid ??
    order.cardAmount ??
    order.paid_by_card ??
    order.paidByCard
  const cashbackRaw = order.cashback ?? order.cashback_earned ?? order.cashbackEarned

  const paymentLines: OrderConfirmationPaymentLine[] = []
  if (hasMoneyValue(walletRaw) && Number(walletRaw) !== 0) {
    paymentLines.push({ label: 'wallet', amount: money(walletRaw) })
  }
  if (hasMoneyValue(cardRaw) && Number(cardRaw) !== 0) {
    const label =
      paymentMethod && cardLast4
        ? `${paymentMethod} ···· ${cardLast4}`
        : paymentMethod || (cardLast4 ? `···· ${cardLast4}` : 'card')
    paymentLines.push({ label, amount: money(cardRaw) })
  } else if (paymentMethod && !hasMoneyValue(walletRaw)) {
    if (hasMoneyValue(totalRaw)) {
      paymentLines.push({
        label: cardLast4 ? `${paymentMethod} ···· ${cardLast4}` : paymentMethod,
        amount: money(totalRaw),
      })
    }
  }

  const orderIdFallback = String(order.id ?? opts.orderId ?? '—')
  const mappedTickets =
    tickets.length > 0
      ? tickets
      : [
          {
            id: orderIdFallback,
            seat: formatSeatLabel(order.seat, freeSeatLabel(seatingType)),
            gate: localizedString(order.gate ?? order.entry, '—'),
            qrValue: ticketQrValue(order, orderIdFallback),
            ticketTypeLabel: tierName,
            scanStatus: '—',
          },
        ]

  const lineItems = mapLineItems(order, tierName, quantity, unitPriceRaw, subtotalRaw)

  return {
    email: opts.email || localizedString(order.email ?? order.customer_email) || '—',
    ticketCount: quantity,
    reference: String(order.reference ?? order.order_number ?? order.id ?? opts.orderId ?? '—'),
    placedAt,
    eventTitle,
    eventMeta,
    eventPlace: eventPlace || '—',
    eventStart: eventStart || '—',
    eventCover,
    eventSlug,
    shortDescription,
    seatingType,
    tierLabel,
    unitPrice: money(unitPriceRaw ?? lineItems[0]?.unitPrice),
    holder:
      opts.holder ||
      localizedString(order.holder ?? order.customer_name) ||
      'Ticket holder',
    tickets: mappedTickets,
    lineItems,
    subtotal: money(subtotalRaw),
    serviceFee: hasMoneyValue(serviceFeeRaw) ? money(serviceFeeRaw) : null,
    vat: hasMoneyValue(vatRaw) ? money(vatRaw) : null,
    total: money(totalRaw),
    paymentLines,
    cashback:
      hasMoneyValue(cashbackRaw) && Number(cashbackRaw) !== 0 ? money(cashbackRaw) : null,
    paymentStatus,
    orderStatus,
  }
}

export type MyTicketCard = {
  id: string
  orderId: string
  title: string
  /** City / venue place string from the event. */
  city: string
  /** Formatted event start time. */
  startTime: string
  /** Formatted order / reservation date. */
  orderDate: string
  /** Legacy combined meta — kept for gift/detail fallbacks. */
  meta: string
  status: 'UPCOMING' | 'AWAITING SEAT' | 'PAST' | 'TRANSFERRED' | 'LISTED'
  countdown?: string
  facts: { label: string; value: string }[]
  note?: string
  cover: string
  actions: Array<'qr' | 'transfer' | 'resell' | 'refund'>
  /** True when paymentStatus is succeeded / paid / completed. */
  paid: boolean
  paymentStatus?: string
}

/** Paid enough to use QR / gift / refund / resell. */
export function isOrderPaid(order: ApiRecord | undefined): boolean {
  if (!order) return false
  const payment = localizedString(order.paymentStatus ?? order.payment_status).toLowerCase()
  return (
    payment === 'succeeded' ||
    payment === 'paid' ||
    payment === 'completed' ||
    payment.includes('success')
  )
}

/**
 * Whether an order belongs in My Tickets. As in the app, unpaid, abandoned and
 * failed checkouts are not tickets yet — the website listed them too.
 */
export function isTicketOrder(order: ApiRecord): boolean {
  const status = localizedString(order.orderStatus ?? order.order_status).toLowerCase()
  return isOrderPaid(order) || status === 'approved'
}

function countdownFromStart(startTime: unknown): string | undefined {
  const raw = localizedString(startTime)
  if (!raw) return undefined
  const start = new Date(raw)
  if (Number.isNaN(start.getTime())) return undefined
  const diffMs = start.getTime() - Date.now()
  if (diffMs <= 0) return undefined
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000))
  if (days <= 0) return undefined
  return i18n.t('common:labels.inDays', { count: days })
}

function seatFacts(order: ApiRecord): { tier: string; row: string; seats: string } {
  const ticketType = asRecord(order.ticketType ?? order.ticket_type)
  const tier = localizedString(ticketType?.name, i18n.t('common:labels.ticket'))

  const seats = Array.isArray(order.seats) ? order.seats : []
  const ticketSeats = Array.isArray(order.tickets)
    ? order.tickets
        .map((item) => formatSeatLabel(asRecord(item)?.seat, ''))
        .filter(Boolean)
    : []

  const labels =
    seats.length > 0
      ? seats.map((item) => formatSeatLabel(item)).filter((label) => label !== '—')
      : ticketSeats

  const row =
    localizedString(asRecord(order.seat)?.row) ||
    localizedString(asRecord(seats[0])?.row) ||
    '—'

  return {
    tier,
    row,
    seats: labels.length > 0 ? labels.join(', ') : String(order.quantity ?? '—'),
  }
}

function resolveTicketStatus(order: ApiRecord): MyTicketCard['status'] {
  const payment = localizedString(order.paymentStatus ?? order.payment_status).toLowerCase()
  const orderStatus = localizedString(order.orderStatus ?? order.order_status ?? order.status).toLowerCase()
  const event = asRecord(order.event)
  const startRaw = event?.startTime ?? event?.starts_at ?? order.starts_at
  const start = startRaw ? new Date(String(startRaw)) : null
  // The API says when every date of the order is over (end time, or midnight
  // Riyadh with none). Going by the start filed a ticket bought for a running
  // festival under Past. The start is only a fallback for older replies.
  const isPast =
    typeof order.isOver === 'boolean'
      ? order.isOver
      : start != null && !Number.isNaN(start.getTime()) && start.getTime() < Date.now()

  if (orderStatus.includes('transfer')) return 'TRANSFERRED'
  if (orderStatus.includes('list') || orderStatus.includes('resale')) return 'LISTED'
  if (isPast) return 'PAST'
  if (payment.includes('pending') && !labelsHasSeat(order)) return 'AWAITING SEAT'
  return 'UPCOMING'
}

function labelsHasSeat(order: ApiRecord) {
  if (Array.isArray(order.seats) && order.seats.length > 0) return true
  if (!Array.isArray(order.tickets)) return false
  return order.tickets.some((item) => asRecord(item)?.seat != null)
}

/**
 * Map `GET /tickets/orders` rows into the My Tickets card view model.
 * Sample: nested `event`, `ticketType`, `tickets[].seat`, `seats[]`, payment/order status.
 */
export function mapOrderToMyTicket(order: ApiRecord): MyTicketCard {
  const event = asRecord(order.event)
  const id = String(order.id ?? order.order_id ?? '')
  const title =
    (event && pickLocalized(event, ['title', 'name'])) ||
    localizedString(
      order.event_title ?? order.title,
      i18n.t('common:labels.orderNumber', { id: id || '—' }),
    )

  const when = event
    ? formatEventDate(event.startTime ?? event.starts_at ?? event.date)
    : formatApiDate(order.starts_at ?? order.date)
  const place =
    (event && pickLocalized(event, ['place', 'venue', 'location', 'city'])) ||
    localizedString(order.venue ?? order.place ?? order.city)
  const meta = [when, place].filter(Boolean).join(' · ') || '—'
  const orderDate = formatApiDate(order.created_at ?? order.createdAt ?? order.placed_at) || '—'

  const cover = localizedString(
    event?.cover ?? event?.banner ?? order.cover ?? order.image,
  )
  const { tier, row, seats } = seatFacts(order)
  const status = resolveTicketStatus(order)
  const payment = localizedString(order.paymentStatus ?? order.payment_status).toLowerCase()
  const paid = isOrderPaid(order)

  const baseActions: MyTicketCard['actions'] =
    status === 'PAST'
      ? ['qr']
      : status === 'TRANSFERRED'
        ? ['qr']
        : status === 'LISTED'
          ? ['qr']
          : ['qr', 'transfer', 'resell', 'refund']

  return {
    id: id || title,
    orderId: String(order.reference ?? order.order_number ?? id),
    title,
    // The event's city (Jeddah), not its venue; the venue when the API sends no city.
    city: (event && localizedString(event.city)) || place || '—',
    startTime: when || '—',
    orderDate,
    meta,
    status,
    countdown: status === 'UPCOMING' || status === 'AWAITING SEAT'
      ? countdownFromStart(event?.startTime ?? event?.starts_at)
      : undefined,
    facts: [
      { label: 'TIER', value: tier },
      { label: 'ROW', value: row },
      { label: 'SEATS', value: seats },
      { label: 'GATE', value: localizedString(order.gate ?? order.entry, '—') },
    ],
    note:
      !paid || payment === 'pending'
        ? 'Payment pending'
        : order.note
          ? String(order.note)
          : undefined,
    cover,
    actions: baseActions,
    paid,
    paymentStatus: payment || undefined,
  }
}

export type OrderTicketSeatView = {
  id: string
  ticketTypeLabel: string
  /** The activity inside the event it's for (an Al-Haddad trip); empty when none. */
  activity?: string
  scanStatus: string
  gate: string
  block: string
  row: string
  seat: string
  /** Value encoded into the QR (ticket id / qr code from API). */
  qrValue: string
  /** The name typed for this ticket at booking; empty when none was. */
  holderName: string
  /** Given away: no code here (it's the recipient's), and who has it. */
  gifted?: boolean
  giftedTo?: string | null
  /** Run by another company (Al-Haddad): their ticket is scanned, not this code. */
  supplier?: string | null
  /** When its entry opens and closes ("18:00 – 21:30"), set per ticket type. */
  entry?: string | null
  /** A sports ticket's holder (Ministry of Sport rules): shown on the ticket. */
  holder?: {
    nationality: string
    residence: string
    birthDate: string | null
    gender: string | null
    phone: string | null
    email: string | null
  } | null
}

export type OrderDetailView = {
  id: string
  orderId: string
  title: string
  meta: string
  city: string
  startTime: string
  cover: string
  quantity: number
  paid: boolean
  paymentStatus: string
  paymentLabel: string
  paymentMethod: string
  purchasedAt: string
  pricePaid: string
  platformFee: string
  seatingType: 'free' | 'assigned'
  tickets: OrderTicketSeatView[]
  organizerName: string
}

function seatField(seat: unknown, key: string): string {
  const record = asRecord(seat)
  if (!record) return ''
  return localizedString(record[key] ?? record[`${key}_name`])
}

/**
 * Map `GET /tickets/orders/:id` into the ticket detail page view model.
 * Free seating (`seat: null`) keeps the field grid with em dashes / GA — stable layout.
 */
export function mapOrderToDetailView(
  order: ApiRecord,
  opts: { holderName?: string } = {},
): OrderDetailView {
  const event = asRecord(order.event)
  const ticketType = asRecord(order.ticketType ?? order.ticket_type)
  const id = String(order.id ?? order.order_id ?? '')
  const title =
    (event && pickLocalized(event, ['title', 'name'])) ||
    localizedString(
      order.event_title ?? order.title,
      i18n.t('common:labels.orderNumber', { id: id || '—' }),
    )
  const when = event
    ? formatEventDate(event.startTime ?? event.starts_at ?? event.date)
    : formatApiDate(order.created_at)
  const place =
    (event && pickLocalized(event, ['place', 'venue', 'location', 'city'])) ||
    localizedString(order.venue ?? order.place ?? order.city)
  const seatingRaw = String(event?.seatingType ?? event?.seating_type ?? 'assigned').toLowerCase()
  const seatingType = seatingRaw === 'free' ? 'free' : 'assigned'
  const paid = isOrderPaid(order)
  const payment = localizedString(order.paymentStatus ?? order.payment_status, 'pending')
  const paymentMethod = localizedString(
    order.paymentMethod ??
      order.payment_method ??
      order.payment_channel ??
      order.paymentChannel ??
      order.method,
    paid ? i18n.t('common:labels.card') : '—',
  )
  const tierName = localizedString(ticketType?.name, i18n.t('common:labels.ticket'))

  const rawTickets = Array.isArray(order.tickets) ? order.tickets : []
  // Who has each ticket given away (the account's name, or the address it was
  // sent to). A claimed gift's tickets have left the order; they're listed too.
  const gifts = Array.isArray(order.gifts) ? order.gifts.map((g) => asRecord(g) ?? {}) : []
  const giftedTo = new Map<string, string | null>()
  const giftedAway: OrderTicketSeatView[] = []
  const present = new Set(rawTickets.map((t) => String(asRecord(t)?.id ?? '')))
  for (const gift of gifts) {
    const to = localizedString(gift.to) || null
    for (const raw of Array.isArray(gift.tickets) ? gift.tickets : []) {
      const t = asRecord(raw) ?? {}
      const tid = String(t.id ?? '')
      giftedTo.set(tid, to)
      if (tid && !present.has(tid)) {
        giftedAway.push({
          id: tid,
          ticketTypeLabel: localizedString(t.ticketType, tierName),
          scanStatus: 'gifted',
          gate: '—',
          block: seatingType === 'free' ? i18n.t('common:labels.general') : '—',
          row: '—',
          seat: seatingType === 'free' ? 'GA' : '—',
          qrValue: '',
          holderName: localizedString(t.holderName),
          gifted: true,
          giftedTo: to,
        })
      }
    }
  }
  const mapped: OrderTicketSeatView[] = [
    ...rawTickets.map((item, index) => {
      const ticket = asRecord(item) ?? {}
      const seat = ticket.seat
      const hasSeat = seat != null && typeof seat === 'object'
      const ticketId = String(ticket.id ?? `${id}-${index + 1}`)
      const gifted = String(ticket.scanStatus ?? ticket.scan_status ?? '') === 'gifted'
      return {
        id: ticketId,
        ticketTypeLabel: localizedString(ticket.ticketType ?? ticket.ticket_type, tierName),
        activity: localizedString(ticket.activity),
        scanStatus: localizedString(ticket.scanStatus ?? ticket.scan_status, payment),
        // The ticket type's gate, else the seat's.
        gate: localizedString(ticket.gate) || (hasSeat ? seatField(seat, 'gate') || '—' : '—'),
        entry: ticket.entryFrom ? `${String(ticket.entryFrom)}${ticket.entryUntil ? ` – ${String(ticket.entryUntil)}` : ''}` : null,
        block: hasSeat
          ? seatField(seat, 'block') || seatField(seat, 'section') || '—'
          : seatingType === 'free'
            ? i18n.t('common:labels.general')
            : '—',
        row: hasSeat ? seatField(seat, 'row') || '—' : '—',
        seat: hasSeat
          ? seatField(seat, 'number') ||
            seatField(seat, 'seat_number') ||
            formatSeatLabel(seat, '—')
          : seatingType === 'free'
            ? 'GA'
            : '—',
        qrValue: gifted ? '' : ticketQrValue(ticket, ticketId),
        holderName: localizedString(ticket.holderName ?? ticket.holder_name),
        holder: ticket.holderNationality
          ? {
              nationality: String(ticket.holderNationalityName ?? ticket.holderNationality),
              residence: String(ticket.holderResidenceName ?? ticket.holderResidence ?? ''),
              birthDate: ticket.holderBirthDate ? String(ticket.holderBirthDate) : null,
              gender: ticket.holderGender ? String(ticket.holderGender) : null,
              phone: ticket.holderPhone ? `+${String(ticket.holderPhone).replace(/^\+/, '')}` : null,
              email: ticket.holderEmail ? String(ticket.holderEmail) : null,
            }
          : null,
        supplier: typeof ticket.supplier === 'string' ? ticket.supplier : null,
        gifted,
        giftedTo: gifted ? giftedTo.get(ticketId) ?? null : null,
      }
    }),
    ...giftedAway,
  ]
  const tickets: OrderTicketSeatView[] =
    mapped.length > 0
      ? mapped
      : [
          {
            id: id || '1',
            ticketTypeLabel: tierName,
            scanStatus: payment,
            gate: '—',
            block: seatingType === 'free' ? i18n.t('common:labels.general') : '—',
            row: '—',
            seat: seatingType === 'free' ? 'GA' : '—',
            qrValue: ticketQrValue(order, id || '1'),
            holderName: '',
          },
        ]

  const feeRaw = order.service_fee ?? order.serviceFee ?? order.platform_fee ?? order.fees
  void opts

  return {
    id: id || title,
    orderId: String(order.reference ?? order.order_number ?? id),
    title,
    meta: [when, place].filter(Boolean).join(' · ') || '—',
    // The event's city (Jeddah), not its venue; the venue when the API sends no city.
    city: (event && localizedString(event.city)) || place || '—',
    startTime: when || '—',
    cover: localizedString(event?.cover ?? event?.banner ?? order.cover),
    quantity: Number(order.quantity ?? tickets.length) || tickets.length || 1,
    paid,
    paymentStatus: payment,
    paymentLabel: paid
      ? i18n.t('common:labels.paid')
      : i18n.t('common:labels.paymentPending'),
    paymentMethod,
    purchasedAt: formatApiDate(order.created_at ?? order.placed_at) || '—',
    pricePaid: money(order.amount ?? order.total),
    platformFee: feeRaw == null || feeRaw === '' ? '—' : money(feeRaw),
    seatingType,
    tickets,
    organizerName: localizedString(
      asRecord(event?.organizer)?.name ?? order.organizer_name,
      i18n.t('common:labels.organizer'),
    ),
  }
}

