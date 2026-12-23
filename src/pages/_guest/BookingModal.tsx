import { contactPhone } from "@/lib/contactPhone";
import { useEffect, useMemo, useState } from "react";
import { TripPolicyDialog } from "./TripPolicyDialog";
import { useTranslation } from "react-i18next";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CloseIcon, MinusIcon, PlusIcon } from "@/components/icons";
import { Button, Select, TextInput } from "@/components/ui";
import { useGetCountriesQuery } from "@/app/api/accountApis";
import { BotCheckWidget } from "@/components/BotCheckWidget";
import { cn } from "@/lib/cn";
import { formatMoneySar } from "@/lib/api/locale";
import { getActiveLocale } from "@/i18n/config";
import type { EventSession, SupplierTerms } from "@/lib/api/mappers/events";
import { sessionRemaining } from "@/lib/api/mappers/events";
import { formatRange, SessionPicker } from "./SessionPicker";
import { ActivitySlotPicker } from "./ActivitySlotPicker";
import type { ActivitySlot } from "@/app/api/eventsApi";
import type { BookingPaymentMethod } from "@/lib/purchase/paymentBrand";

export type { BookingPaymentMethod } from "@/lib/purchase/paymentBrand";

/**
 * Booking modal — mirrors the mobile app's EventDetails flow:
 * type + showtime → per-ticket name + seat grid → promo/pay.
 *
 * Assigned seating uses the same grey/black/orange seat icons as the app
 * and filters the grid to the chosen ticket type.
 */

export const MAX_TICKETS = 6;

/** Chunk size for large halls — same as the mobile app seat range filter. */
const SEAT_CHUNK = 300;

export type SeatOption = {
  id: number;
  label: string;
  row?: string;
  number?: number;
  ticketTypeId?: number;
  sessionId?: number;
  accessible?: boolean;
  /** Sold / held / reserved — not pickable. */
  taken: boolean;
};

export type BookingLine = {
  name: string;
  /** A supplier's trip mixes guest kinds in one booking: each guest's own type. */
  typeId?: number;
  seatId?: number;
  /** A sports ticket's holder (Ministry of Sport rules): ISO country codes, YYYY-MM-DD. */
  nationality?: string;
  residence?: string;
  birthDate?: string;
  gender?: "male" | "female";
};

const holderComplete = (line: BookingLine) => Boolean(line.name.trim() && line.nationality && line.residence && line.birthDate && line.gender);

export interface BookingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventTitle: string;
  /** Ticket types on sale for the chosen showtime. */
  types: { id: number; name: string; price: number; disabled?: boolean; supplierGuest?: string }[];
  sessions: EventSession[];
  seats: SeatOption[];
  /** Assigned seating asks for a seat per ticket; free seating does not. */
  assignedSeating: boolean;
  /**
   * Free entry, not free seating. The payment step then skips the method
   * picker and the promo field — there is nothing to charge.
   */
  freeEntry?: boolean;
  seatsLoading?: boolean;
  /** Parent refetches seats for this showtime (app: `?session=`). */
  onSessionChange?: (sessionId: number | undefined) => void;
  busy?: boolean;
  onConfirm: (booking: {
    typeId: number;
    sessionId: number;
    time: string | null;
    lines: BookingLine[];
    supplierTermsAccepted: boolean;
    /** Its own tick: their details shared with the trip's operator. */
    supplierDataConsent?: boolean;
    contactPhone?: string;
    expectedAmount?: number;
    botCheckToken?: string;
    promoCode: string;
    method: BookingPaymentMethod;
  }) => void;
  /**
   * Apply: the parent makes the order and applies the code, as the app does,
   * and answers with the new total (null when it was refused).
   */
  onApplyPromo?: (
    booking: { typeId: number; sessionId: number; time: string | null; lines: BookingLine[]; supplierTermsAccepted: boolean; supplierDataConsent?: boolean; contactPhone?: string; expectedAmount?: number; botCheckToken?: string },
    code: string,
  ) => Promise<{ amount: number; before: number } | null>;
  /** The applied code is taken off: the parent cancels the order it made. */
  onDiscardPromo?: () => void;
  /** Changes when the parent dropped that order, so the applied code goes too. */
  promoResetSignal?: number;
  /**
   * Booking one activity of the event (27 Oct 2026): its days and times
   * replace the showtime list, and the chosen time goes with the order.
   */
  activitySlots?: ActivitySlot[];
  activitySlotsLoading?: boolean;
  /** Goes on any ticket left without a name. */
  accountName?: string;
  /** Hours before the start that refunds close; null = no refunds. Shown at checkout only. */
  refundUntilHours?: number | null;
  /** Most tickets one person may hold for the event. */
  maxPerPerson?: number | null;
  /** A trip run by another company (Al-Haddad Scuba): its terms are ticked before paying. */
  supplier?: SupplierTerms | null;
  /** The account has no number: a trip's operator needs one to reach them. */
  askContactPhone?: boolean;
  /** Sports events: each ticket carries its holder's nationality, residence, birth date and gender. */
  holderDetails?: boolean;
  /** Sports events: "I'm not a robot" before the order is made (null: not asked). */
  botCheckSiteKey?: string | null;
  /** Changes when the server refused the check, so it is asked again. */
  botCheckResetSignal?: number;
}


export function BookingModal({
  open,
  onOpenChange,
  eventTitle,
  types,
  sessions,
  seats,
  assignedSeating,
  freeEntry = false,
  seatsLoading,
  onSessionChange,
  busy,
  onConfirm,
  onApplyPromo,
  onDiscardPromo,
  promoResetSignal,
  activitySlots,
  activitySlotsLoading,
  accountName,
  refundUntilHours,
  maxPerPerson,
  supplier,
  askContactPhone = false,
  holderDetails = false,
  botCheckSiteKey = null,
  botCheckResetSignal = 0,
}: BookingModalProps) {
  const { data: countries = [] } = useGetCountriesQuery(undefined, { skip: !holderDetails || !open });
  const [botToken, setBotToken] = useState<string | null>(null);
  const isActivity = activitySlots !== undefined;
  const { t } = useTranslation(["catalog", "checkout", "common"]);
  const locale = getActiveLocale() === "ar" ? "ar-SA" : "en-SA";
  const selectableTypes = types.filter((type) => !type.disabled);

  const [typeId, setTypeId] = useState<number | undefined>();
  const [sessionId, setSessionId] = useState<number | undefined>();
  const [time, setTime] = useState<string | null>(null);
  const [lines, setLines] = useState<BookingLine[]>([]);
  const [promoCode, setPromoCode] = useState("");
  /** The code the API accepted and the order's total after it. */
  /** The code the API accepted, the order's total before it and after it. */
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    amount: number;
    before: number;
  } | null>(null);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [method, setMethod] = useState<BookingPaymentMethod>("card");
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // On its own (owner, 7 Dec 2026): agreeing to their details going to the operator.
  const [consentGiven, setConsentGiven] = useState(false);
  const [phone, setPhone] = useState("");
  const needsPhone = Boolean(supplier) && askContactPhone;
  const [policyOpen, setPolicyOpen] = useState(false);

  // Reopening starts clean; a half-filled booking from last time is worse than
  // an empty one.
  useEffect(() => {
    if (!open) return;
    const initialSession =
      sessions.length === 1 ? sessions[0]?.id : undefined;
    setTypeId(selectableTypes[0]?.id);
    setSessionId(isActivity ? undefined : initialSession);
    setTime(null);
    setLines([]);
    setPromoCode("");
    setAppliedPromo(null);
    setError("");
    setStep(0);
    setTermsAccepted(false);
    setConsentGiven(false);
    onSessionChange?.(initialSession);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (promoResetSignal) setAppliedPromo(null);
  }, [promoResetSignal]);

  // Changing the date clears the seats chosen under the old one, as the
  // original does — a seat belongs to one showtime.
  function chooseSession(next: number) {
    setSessionId(next);
    setLines((current) =>
      current.map((line) => ({ ...line, seatId: undefined })),
    );
    setError("");
    onSessionChange?.(next);
  }

  function chooseType(next: number) {
    setTypeId(next);
    setLines((current) =>
      current.map((line) => ({ ...line, seatId: undefined })),
    );
    setError("");
  }

  const activeSession = sessions.find((session) => session.id === sessionId);

  /** Seats for this showtime + ticket type — same scoping as the app TicketRow. */
  const seatsForType = useMemo(() => {
    return seats.filter((seat) => {
      if (
        typeId != null &&
        seat.ticketTypeId != null &&
        seat.ticketTypeId !== typeId
      ) {
        return false;
      }
      if (
        sessionId != null &&
        seat.sessionId != null &&
        seat.sessionId !== sessionId
      ) {
        return false;
      }
      return true;
    });
  }, [seats, sessionId, typeId]);

  const activeSlot = isActivity
    ? activitySlots.find((slot) => slot.sessionId === sessionId && (slot.time ?? null) === time)
    : undefined;
  const chosenType = types.find((type) => type.id === typeId);
  // A supplier's trip costs that time's price, not the "from" price on its
  // type; a whole-boat charter is priced as one adult.
  const priceOf = (type: (typeof types)[number] | undefined) => {
    const slotPrice = type?.supplierGuest && activeSlot?.prices
      ? activeSlot.prices[type.supplierGuest === "boat" ? "adult" : type.supplierGuest] ?? activeSlot.prices.adult
      : undefined;
    return slotPrice ?? type?.price ?? types[0]?.price ?? 0;
  };
  const unitPrice = priceOf(chosenType);
  // An Al-Haddad trip with adults, children and infants (8 Dec 2026: one type
  // for every guest meant a family couldn't book): a count for each kind.
  const mixGuests = Boolean(supplier) && selectableTypes.length > 1 && selectableTypes.every((type) => type.supplierGuest && type.supplierGuest !== "boat");
  const lineType = (line: BookingLine) => types.find((type) => type.id === (line.typeId ?? typeId));
  const countOf = (id: number) => lines.filter((line) => (line.typeId ?? typeId) === id).length;
  function setCount(id: number, count: number) {
    setLines((current) => {
      const others = current.filter((line) => (line.typeId ?? typeId) !== id);
      const mine = current.filter((line) => (line.typeId ?? typeId) === id).slice(0, count);
      while (mine.length < count) mine.push({ name: "", typeId: id });
      // Kept in the order of the types, so each guest lines up with their ticket.
      return [...others, ...mine].sort(
        (a, b) => selectableTypes.findIndex((type) => type.id === (a.typeId ?? typeId)) - selectableTypes.findIndex((type) => type.id === (b.typeId ?? typeId)),
      );
    });
    setError("");
  }
  // The price already has the night's offer in it — ticket types are read from
  // the chosen session, which reports `discountedPrice`. Subtracting the offer
  // again charged 59 for a ticket priced 84. The offer is shown as information,
  // never applied twice.
  const subtotal = mixGuests ? lines.reduce((sum, line) => sum + priceOf(lineType(line)), 0) : unitPrice * lines.length;
  const offerDiscount = 0;
  // After Apply the API's own figures are used: what the order cost and what
  // it costs now are what will be charged.
  const beforePromo = appliedPromo ? appliedPromo.before : Math.max(0, subtotal - offerDiscount);
  const totalDue = appliedPromo ? appliedPromo.amount : beforePromo;
  const promoDiscount = appliedPromo ? Math.max(0, beforePromo - appliedPromo.amount) : 0;

  const remaining = isActivity
    ? (activeSlot?.left ?? undefined)
    : activeSession ? sessionRemaining(activeSession) : undefined;
  const ceiling = Math.min(MAX_TICKETS, remaining ?? MAX_TICKETS, maxPerPerson ?? MAX_TICKETS);
  const canAdd = Boolean(sessionId) && lines.length < ceiling;
  const canRemove = lines.length > 0;

  const STEPS = [
    t("detail.stepWhen"),
    t("detail.stepWho"),
    t("detail.stepPay"),
  ];

  /** Each step is checked on its own, in the order the original validates. */
  function validate(index: number): string {
    if (index === 0) {
      if (!typeId) return t("detail.pickTicketType");
      if (!sessionId) return isActivity ? t("detail.pickDay") : t("detail.pickShowtime");
      if (isActivity && activitySlots.some((slot) => slot.time) && !time) return t("detail.pickTime");
      return "";
    }
    if (index === 1) {
      if (lines.length === 0) return t("detail.addAtLeastOne");
      if (mixGuests && lines.some((line) => lineType(line)?.supplierGuest !== "adult") && !lines.some((line) => lineType(line)?.supplierGuest === "adult"))
        return t("detail.supplierAdultRequired");
      if (assignedSeating) {
        if (lines.some((line) => line.seatId == null))
          return t("detail.seatRequired");
        const seen = new Set(lines.map((line) => line.seatId));
        if (seen.size !== lines.length) return t("detail.seatDuplicate");
      }
      if (holderDetails && !lines.every(holderComplete)) return t("detail.holderDetailsRequired");
      return "";
    }
    if (index === 2 && needsPhone && !contactPhone(phone)) return t("checkout:checkout.contactPhoneInvalid");
    if (index === 2 && supplier && (!termsAccepted || !consentGiven)) return t("checkout:checkout.supplierTermsRequired");
    if (index === 2 && botCheckSiteKey && !botToken && !appliedPromo) return t("detail.botCheckRequired");
    return "";
  }

  function next() {
    const message = validate(step);
    if (message) return setError(message);
    setError("");
    setStep((current) => Math.min(STEPS.length - 1, current + 1));
  }

  function back() {
    setError("");
    // The applied code belongs to an order for these exact tickets; changing
    // them gives that order back.
    if (appliedPromo) removePromo();
    setStep((current) => Math.max(0, current - 1));
  }

  function removePromo() {
    onDiscardPromo?.();
    setAppliedPromo(null);
    setPromoCode("");
  }

  async function applyPromo() {
    const code = promoCode.trim();
    if (!code || !onApplyPromo || applyingPromo) return;
    if (needsPhone && !contactPhone(phone)) return setError(t("checkout:checkout.contactPhoneInvalid"));
    if (supplier && (!termsAccepted || !consentGiven)) return setError(t("checkout:checkout.supplierTermsRequired"));
    if (botCheckSiteKey && !botToken) return setError(t("detail.botCheckRequired"));
    for (let index = 0; index < STEPS.length - 1; index += 1) {
      const message = validate(index);
      if (message) {
        setStep(index);
        return setError(message);
      }
    }
    setError("");
    setApplyingPromo(true);
    const result = await onApplyPromo(
      { typeId: typeId!, sessionId: sessionId!, time, lines, supplierTermsAccepted: termsAccepted, supplierDataConsent: consentGiven, contactPhone: needsPhone ? contactPhone(phone) ?? undefined : undefined, expectedAmount: supplier ? subtotal : undefined, botCheckToken: botToken ?? undefined },
      code,
    );
    setApplyingPromo(false);
    if (result) setAppliedPromo({ code, ...result });
  }

  function submit() {
    // A code typed but not applied is applied first, so the buyer sees the
    // new total before paying it.
    if (!freeEntry && !appliedPromo && promoCode.trim() && onApplyPromo) {
      void applyPromo();
      return;
    }
    for (let index = 0; index < STEPS.length; index += 1) {
      const message = validate(index);
      if (message) {
        setStep(index);
        return setError(message);
      }
    }
    setError("");
    onConfirm({
      typeId: typeId!,
      sessionId: sessionId!,
      time,
      lines,
      supplierTermsAccepted: termsAccepted,
      supplierDataConsent: consentGiven,
      contactPhone: needsPhone ? contactPhone(phone) ?? undefined : undefined,
      expectedAmount: supplier ? subtotal : undefined,
      botCheckToken: botToken ?? undefined,
      promoCode: freeEntry ? "" : (appliedPromo?.code ?? promoCode.trim()),
      method,
    });
  }

  function toggleSeat(lineIndex: number, seatId: number) {
    setLines((current) =>
      current.map((line, i) => {
        if (i !== lineIndex) return line;
        if (line.seatId === seatId) return { ...line, seatId: undefined };
        return { ...line, seatId };
      }),
    );
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-surface-inverse/55 backdrop-blur-[1.5px]" />
        <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col overflow-y-auto rounded-t-[22px] bg-bg-page p-xl outline-none sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[90dvh] sm:max-w-[480px] sm:rounded-[22px]">
          <div className="mb-lg flex items-start justify-between gap-md">
            <div className="flex flex-col gap-[2px]">
              <DialogPrimitive.Title className="text-[17px] font-bold text-ink-primary">
                {t("detail.bookNow")}
              </DialogPrimitive.Title>
              <span className="text-[13px] text-ink-secondary">{eventTitle}</span>
            </div>
            <DialogPrimitive.Close
              aria-label={t("common:actions.close")}
              className="shrink-0 rounded-full p-[6px] text-ink-secondary hover:text-ink-primary"
            >
              <CloseIcon size={18} />
            </DialogPrimitive.Close>
          </div>

          <ol className="mb-lg flex items-center gap-[6px]">
            {STEPS.map((label, index) => (
              <li key={index} className="flex flex-1 flex-col gap-[6px]">
                <span
                  className={cn(
                    "h-[3px] rounded-full",
                    index <= step ? "bg-ink-brand-mid" : "bg-border-default",
                  )}
                />
                <span
                  className={cn(
                    "text-[12px]",
                    index === step
                      ? "font-semibold text-ink-primary"
                      : "text-ink-muted",
                  )}
                >
                  {label}
                </span>
              </li>
            ))}
          </ol>

          {step === 0 && selectableTypes.length > 1 && !mixGuests && (
            <fieldset className="mb-lg flex flex-col gap-xs">
              <legend className="mb-xs text-[13px] font-semibold text-ink-primary">
                {t("detail.reservationType")}
              </legend>
              <div className="flex flex-col gap-[6px]">
                {selectableTypes.map((type) => (
                  <label
                    key={type.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-md rounded-[14px] border px-[14px] py-[10px]",
                      typeId === type.id
                        ? "border-border-brand bg-bg-tint-brand"
                        : "border-border-default bg-surface-default",
                    )}
                  >
                    <span className="text-[14px] text-ink-primary">
                      {type.name}
                    </span>
                    <span className="flex items-center gap-sm">
                      <span className="ltr-run text-[14px] text-ink-secondary">
                        {/* A supplier's trip: that time's own price once it's picked;
                            until then only "From" the lowest coming day (2 Dec 2026:
                            the list said 320 and the booking cost 400). */}
                        {type.supplierGuest
                          ? activeSlot?.prices
                            ? formatMoneySar(activeSlot.prices[type.supplierGuest === "boat" ? "adult" : type.supplierGuest] ?? activeSlot.prices.adult)
                            : t("detail.activityFrom", { price: formatMoneySar(type.price) })
                          : formatMoneySar(type.price)}
                      </span>
                      <input
                        type="radio"
                        name="booking-type"
                        checked={typeId === type.id}
                        onChange={() => chooseType(type.id)}
                        className="size-[16px] accent-[var(--color-ink-brand-mid)]"
                      />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {step === 0 && isActivity && (
            <ActivitySlotPicker
              className="mb-lg"
              slots={activitySlots}
              loading={activitySlotsLoading}
              sessionId={sessionId}
              time={time}
              needed={lines.length}
              onSelect={(nextSession, nextTime) => {
                setSessionId(nextSession);
                setTime(nextTime);
                setError("");
              }}
            />
          )}

          {step === 0 && !isActivity && (
            <SessionPicker
              className="mb-lg"
              sessions={sessions}
              selectedId={sessionId}
              onSelect={chooseSession}
            />
          )}

          {step === 1 && mixGuests && (
            <div className="mb-lg flex flex-col gap-[6px]">
              {selectableTypes.map((type) => {
                const count = countOf(type.id);
                return (
                  <div key={type.id} className="flex items-center justify-between gap-md rounded-[14px] border border-border-default bg-surface-default px-[14px] py-[10px]">
                    <span className="flex flex-col">
                      <span className="text-[14px] font-semibold text-ink-primary">{type.name}</span>
                      <span className="ltr-run text-[12.5px] text-ink-secondary">{formatMoneySar(priceOf(type))}</span>
                    </span>
                    <div className="flex items-center gap-[10px]">
                      <button
                        type="button"
                        aria-label={`${t("detail.removeTicket")} — ${type.name}`}
                        disabled={count === 0}
                        onClick={() => setCount(type.id, count - 1)}
                        className={cn(
                          "flex size-[34px] items-center justify-center rounded-[12px] border border-border-default",
                          count > 0 ? "text-ink-primary" : "cursor-not-allowed text-ink-disabled",
                        )}
                      >
                        <MinusIcon size={16} />
                      </button>
                      <span className="ltr-run min-w-[1.5ch] text-center text-[15px] font-semibold tabular-nums text-ink-primary">{count}</span>
                      <button
                        type="button"
                        aria-label={`${t("detail.addTicket")} — ${type.name}`}
                        disabled={!canAdd}
                        onClick={() => setCount(type.id, count + 1)}
                        className={cn(
                          "flex size-[34px] items-center justify-center rounded-[12px] border border-border-default",
                          canAdd ? "text-ink-primary" : "cursor-not-allowed text-ink-disabled",
                        )}
                      >
                        <PlusIcon size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {step === 1 && !mixGuests && (
            <div className="mb-lg flex items-center justify-between gap-md">
              <span className="text-[14px] font-semibold text-ink-primary">
                {t("detail.ticketsNumber")}
              </span>
              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  aria-label={t("detail.removeTicket")}
                  disabled={!canRemove}
                  onClick={() => setLines((current) => current.slice(0, -1))}
                  className={cn(
                    "flex size-[34px] items-center justify-center rounded-[12px] border border-border-default",
                    canRemove
                      ? "text-ink-primary"
                      : "cursor-not-allowed text-ink-disabled",
                  )}
                >
                  <MinusIcon size={16} />
                </button>
                <span className="ltr-run min-w-[1.5ch] text-center text-[15px] font-semibold tabular-nums text-ink-primary">
                  {lines.length}
                </span>
                <button
                  type="button"
                  aria-label={t("detail.addTicket")}
                  disabled={!canAdd}
                  onClick={() =>
                    setLines((current) => [...current, { name: "" }])
                  }
                  className={cn(
                    "flex size-[34px] items-center justify-center rounded-[12px] border border-border-default",
                    canAdd
                      ? "text-ink-primary"
                      : "cursor-not-allowed text-ink-disabled",
                  )}
                >
                  <PlusIcon size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 1 && maxPerPerson ? (
            <p className="mb-md text-[13px] text-ink-secondary">{t("detail.perPersonLimit", { count: maxPerPerson })}</p>
          ) : null}


          {step === 1 &&
            lines.map((line, index) => {
              const takenByOthers = new Set(
                lines
                  .filter((_, i) => i !== index)
                  .map((other) => other.seatId)
                  .filter((id): id is number => Number.isInteger(id)),
              );
              const selected = seatsForType.find(
                (seat) => seat.id === line.seatId,
              );
              return (
                <div
                  key={index}
                  className="mb-sm flex flex-col gap-xs rounded-[14px] border border-border-default bg-surface-default p-[14px]"
                >
                  <span className="text-[13px] font-semibold text-ink-primary">
                    {mixGuests
                      ? `${lineType(line)?.name ?? ""} ${lines.slice(0, index + 1).filter((other) => lineType(other)?.id === lineType(line)?.id).length}`
                      : t("detail.ticketNumber", { n: index + 1 })}
                  </span>
                  <TextInput
                    value={line.name}
                    placeholder={t(holderDetails ? "detail.attendeeNameRequired" : "detail.attendeeNameOptional")}
                    aria-label={t("detail.attendeeNameFor", { n: index + 1 })}
                    onChange={(event) => {
                      setLines((current) =>
                        current.map((item, i) =>
                          i === index
                            ? { ...item, name: event.target.value }
                            : item,
                        ),
                      );
                    }}
                    className="bg-bg-page"
                  />
                  {/* Sports events: the holder's name as on their ID, required. */}
                  {holderDetails ? (
                    <span className="text-[12px] text-ink-secondary">{t("detail.attendeeNameAsId")}</span>
                  ) : accountName && !line.name.trim() ? (
                    <span className="text-[12px] text-ink-secondary">
                      {t("detail.attendeeNameDefault", { name: accountName })}
                    </span>
                  ) : null}
                  {holderDetails ? (
                    <HolderFields
                      line={line}
                      countries={countries}
                      onChange={(patch) =>
                        setLines((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))
                      }
                    />
                  ) : null}
                  {assignedSeating && (
                    <div className="mt-xs rounded-[11px] bg-white px-[12px] py-[12px]">
                      <div className="mb-sm flex items-center justify-between gap-md">
                        <span className="text-[12px] font-semibold text-ink-primary">
                          {t("detail.seatNumber")}
                        </span>
                        <span
                          className={cn(
                            "text-[12px] font-semibold",
                            selected
                              ? "text-ink-brand-mid"
                              : "text-ink-muted",
                          )}
                        >
                          {selected?.label ?? t("detail.seatNotSelected")}
                        </span>
                      </div>
                      {seatsLoading ? (
                        <p className="py-lg text-center text-[12px] text-ink-secondary">
                          {t("common:states.loading")}
                        </p>
                      ) : seatsForType.length === 0 ? (
                        <p className="rounded-[10px] bg-bg-warm px-[10px] py-[6px] text-center text-[13px] text-ink-secondary">
                          {t("detail.noSeats")}
                        </p>
                      ) : (
                        <SeatMapGrid
                          seats={seatsForType}
                          takenIds={takenByOthers}
                          value={line.seatId}
                          onToggle={(seatId) => toggleSeat(index, seatId)}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

          {step === 2 && (
            <section className="mb-lg flex flex-col gap-[8px] rounded-[16px] border border-border-default bg-surface-default p-md">
              <p className="text-[15px] font-bold text-ink-primary">{eventTitle}</p>
              {activeSession ? (
                <p className="ltr-run text-[13px] text-ink-secondary">
                  {formatRange(activeSession, locale)}
                </p>
              ) : null}
              {(mixGuests ? selectableTypes.filter((type) => countOf(type.id) > 0) : types.filter((type) => type.id === typeId)).map((type) => (
                <div key={type.id} className="flex items-center justify-between gap-md text-[14px]">
                  <span className="text-ink-primary">{type.name}</span>
                  <span className="ltr-run text-ink-secondary">
                    {mixGuests ? countOf(type.id) : lines.length} × {formatMoneySar(priceOf(type))}
                  </span>
                </div>
              ))}
              <ul className="flex flex-col gap-[4px] border-t border-border-default pt-[8px] text-[13px] text-ink-secondary">
                {lines.map((line, index) => {
                  const seat = seats.find((option) => option.id === line.seatId);
                  return (
                    <li key={index} className="flex items-center justify-between gap-md">
                      <span className="min-w-0 truncate">{line.name.trim() || accountName}</span>
                      {seat ? <span className="ltr-run shrink-0">{seat.label}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {step === 2 && !freeEntry && (
            <div className="mb-lg mt-sm flex flex-col gap-[6px]">
              <div className="flex items-center gap-xs">
                <TextInput
                  value={promoCode}
                  onChange={(event) => setPromoCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void applyPromo();
                    }
                  }}
                  disabled={Boolean(appliedPromo) || applyingPromo}
                  placeholder={t("checkout:checkout.promoPlaceholder")}
                  aria-label={t("checkout:checkout.promoLabel")}
                  className="bg-surface-default"
                />
                {appliedPromo ? (
                  <Button variant="secondary" size="md" className="shrink-0" onClick={removePromo}>
                    {t("common:actions.remove")}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="md"
                    className="shrink-0"
                    loading={applyingPromo}
                    disabled={!promoCode.trim() || busy}
                    onClick={() => void applyPromo()}
                  >
                    {t("checkout:checkout.promoApply")}
                  </Button>
                )}
              </div>
              {appliedPromo ? (
                <p className="text-[12.5px] font-semibold text-state-success">
                  {t("checkout:checkout.promoApplied")}
                </p>
              ) : null}
            </div>
          )}

          {step === 2 && lines.length > 0 && (
            <div className="mb-lg flex flex-col gap-[6px] border-t border-border-default pt-md">
              <Row
                label={t("checkout:checkout.originalAmount")}
                value={formatMoneySar(beforePromo)}
              />
              {offerDiscount > 0 && (
                <Row
                  label={t("checkout:checkout.offerDiscount")}
                  value={`− ${formatMoneySar(offerDiscount)}`}
                />
              )}
              {appliedPromo && promoDiscount > 0 && (
                <div className="flex items-center justify-between gap-md">
                  <span className="text-[14px] text-state-success">
                    {t("checkout:checkout.promoDiscount")} · {appliedPromo.code}
                  </span>
                  <span className="ltr-run text-[14px] font-semibold text-state-success">
                    − {formatMoneySar(promoDiscount)}
                  </span>
                </div>
              )}
              <div className="mt-[4px] flex items-center justify-between gap-md">
                <span className="text-[15px] font-semibold text-ink-primary">
                  {t("checkout:checkout.total")}
                </span>
                <span className="flex items-baseline gap-[8px]">
                  {appliedPromo && promoDiscount > 0 ? (
                    <span className="ltr-run text-[14px] text-ink-muted line-through">
                      {formatMoneySar(beforePromo)}
                    </span>
                  ) : null}
                  <span className="ltr-run text-[18px] font-semibold text-ink-primary">
                    {formatMoneySar(totalDue)}
                  </span>
                </span>
              </div>
              <span className="text-[12px] text-ink-muted">
                {t("checkout:checkout.vatIncluded")}
              </span>
            </div>
          )}

          {/* A trip run by another company: what happens after paying (their guest-details
              form above all, owner 7 Dec 2026), then its terms and, on its own, consent to
              sharing the customer's details with it — both ticked before paying. */}
          {step === 2 && supplier && (
            <div className="mb-lg">
              <div className="mb-md rounded-lg border border-border-default p-md">
                <p className="mb-xs text-[14px] font-semibold text-ink-primary">{t("checkout:checkout.supplierStepsTitle")}</p>
                <ol className="space-y-xs text-[13px] text-ink-primary">
                  {(["supplierStep1", "supplierStep2", "supplierStep3"] as const).map((key, i) => (
                    <li key={key} className="flex items-start gap-sm">
                      <span className="mt-[1px] inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-white">{i + 1}</span>
                      <span>{t(`checkout:checkout.${key}`, { name: supplier.name })}</span>
                    </li>
                  ))}
                </ol>
              </div>
              {needsPhone && (
                <label className="mb-md block text-[14px] text-ink-primary">
                  <span className="font-semibold">{t("checkout:checkout.contactPhone")}</span>
                  <input
                    type="tel"
                    dir="ltr"
                    autoComplete="tel"
                    value={phone}
                    placeholder="05XXXXXXXX"
                    onChange={(event) => {
                      setPhone(event.target.value);
                      setError("");
                    }}
                    className="mt-xs h-[44px] w-full rounded-lg border border-border-default bg-surface-default px-md text-[15px] text-ink-primary outline-none focus:border-brand-primary"
                  />
                  <span className="mt-[4px] block text-[12px] text-ink-muted">{t("checkout:checkout.contactPhoneHint", { name: supplier.name })}</span>
                </label>
              )}
              <label className="flex cursor-pointer items-start gap-sm text-[14px] text-ink-primary">
                <input
                  type="checkbox"
                  className="mt-[3px] h-4 w-4 accent-brand-primary"
                  checked={termsAccepted}
                  onChange={(event) => {
                    setTermsAccepted(event.target.checked);
                    setError("");
                  }}
                />
                <span>{t("checkout:checkout.supplierTermsAgree", { name: supplier.name })}</span>
              </label>
              <label className="mt-sm flex cursor-pointer items-start gap-sm text-[14px] text-ink-primary">
                <input
                  type="checkbox"
                  className="mt-[3px] h-4 w-4 accent-brand-primary"
                  checked={consentGiven}
                  onChange={(event) => {
                    setConsentGiven(event.target.checked);
                    setError("");
                  }}
                />
                <span>{t("checkout:checkout.supplierConsentAgree", { name: supplier.name })}</span>
              </label>
              <div className="mt-xs ps-lg text-[13px]">
                {/* Our booking & cancellation policy for this trip, never the operator's own pages (7 Dec 2026). */}
                <button type="button" className="text-ink-brand underline" onClick={() => setPolicyOpen(true)}>
                  {t("checkout:checkout.supplierPolicyLink")}
                </button>
              </div>
              <TripPolicyDialog open={policyOpen} onOpenChange={setPolicyOpen} />
              <p className="mt-xs ps-lg text-[12px] text-ink-muted">
                {t("checkout:checkout.supplierTermsNote", { name: supplier.name })}
              </p>
            </div>
          )}

          {step === 2 && botCheckSiteKey && !appliedPromo && (
            <BotCheckWidget
              siteKey={botCheckSiteKey}
              lang={getActiveLocale()}
              resetSignal={botCheckResetSignal}
              onToken={(token) => {
                setBotToken(token);
                if (token) setError("");
              }}
            />
          )}

          {/* The refund policy appears here, at checkout, and nowhere else. */}
          {step === 2 && !freeEntry && refundUntilHours !== undefined && (
            <p className="mb-lg text-[13px] text-ink-secondary">
              {refundUntilHours == null
                ? t("checkout:checkout.refundPolicyNone")
                : refundUntilHours % 24 === 0 && refundUntilHours > 24
                  ? t("checkout:checkout.refundPolicyDays", { count: refundUntilHours / 24 })
                  : t("checkout:checkout.refundPolicyHours", { count: refundUntilHours })}{" "}
              <a href="/legal?doc=policies" target="_blank" rel="noopener noreferrer" className="text-ink-brand underline">
                {t("checkout:checkout.policiesLink")}
              </a>
            </p>
          )}

          {step === 2 && !freeEntry && (
            <fieldset className="mb-lg flex flex-col gap-xs">
              <legend className="mb-xs text-[13px] font-semibold text-ink-primary">
                {t("checkout:checkout.paymentMethod")}
              </legend>
              <div className="flex flex-col gap-[6px]">
                {(
                  [
                    ["card", t("checkout:checkout.methods.card")],
                    ["apple", t("checkout:checkout.methods.apple")],
                    ["wallet", t("checkout:checkout.methods.wallet")],
                  ] as const
                ).map(([id, label]) => (
                  <label
                    key={id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-md rounded-[14px] border px-[14px] py-[10px]",
                      method === id
                        ? "border-border-brand bg-bg-tint-brand"
                        : "border-border-default bg-surface-default",
                    )}
                  >
                    <span className="text-[14px] text-ink-primary">{label}</span>
                    <input
                      type="radio"
                      name="booking-method"
                      checked={method === id}
                      onChange={() => setMethod(id)}
                      className="size-[16px] accent-[var(--color-ink-brand-mid)]"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {error && (
            <p className="mb-sm text-center text-[13px] text-state-danger">
              {error}
            </p>
          )}

          <div className="flex items-center gap-sm">
            {step > 0 && (
              <Button variant="secondary" onClick={back} className="flex-1">
                {t("common:actions.back")}
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button onClick={next} className="flex-1">
                {t("common:actions.next")}
              </Button>
            ) : (
              <Button onClick={submit} disabled={busy} className="flex-1">
                {busy
                  ? t("detail.claiming")
                  : freeEntry
                    ? t("detail.getFree", { count: lines.length })
                    : t("detail.payNow", { total: formatMoneySar(totalDue) })}
              </Button>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * Mobile-app seat grid: row labels, chair icons (grey / black / orange),
 * optional 300-seat range chunks for large halls.
 */
function SeatMapGrid({
  seats,
  takenIds,
  value,
  onToggle,
}: {
  seats: SeatOption[];
  takenIds: Set<number>;
  value?: number;
  onToggle: (seatId: number) => void;
}) {
  const { t } = useTranslation(["catalog", "checkout"]);
  const [rangeFilter, setRangeFilter] = useState<number | null>(null);

  const seatRows = useMemo(() => {
    const map = new Map<string, SeatOption[]>();
    seats.forEach((seat) => {
      const row = seat.row || "?";
      const list = map.get(row) ?? [];
      list.push(seat);
      map.set(row, list);
    });
    return Array.from(map.entries()).map(([row, list]) => [
      row,
      list.sort(
        (a, b) => (a.number ?? 0) - (b.number ?? 0),
      ) as SeatOption[],
    ]) as [string, SeatOption[]][];
  }, [seats]);

  const seatRanges = useMemo(() => {
    const buckets = new Map<number, number>();
    seatRows.forEach(([, list]) => {
      list.forEach((seat) => {
        const n = Number(seat.number);
        if (!Number.isFinite(n)) return;
        const start = Math.floor((n - 1) / SEAT_CHUNK) * SEAT_CHUNK + 1;
        const current = buckets.get(start);
        buckets.set(start, current ? Math.max(current, n) : n);
      });
    });
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a - b)
      .map(([start, end]) => ({ start, end }));
  }, [seatRows]);

  const visibleRows = useMemo(() => {
    if (rangeFilter == null) return seatRows;
    return seatRows.filter(([, list]) => {
      const n = Number(list[0]?.number);
      return (
        Number.isFinite(n) &&
        n >= rangeFilter &&
        n < rangeFilter + SEAT_CHUNK
      );
    });
  }, [seatRows, rangeFilter]);

  const activeRange = seatRanges.find((r) => r.start === rangeFilter);

  return (
    <div className="flex flex-col gap-sm">
      {seatRanges.length > 1 && (
        <label className="flex items-center justify-between gap-md rounded-full border border-border-default bg-bg-warm px-[12px] py-[8px]">
          <span className="text-[12px] font-semibold text-ink-primary">
            {activeRange
              ? `${activeRange.start}–${activeRange.end}`
              : t("detail.seatRangeAll")}
          </span>
          <select
            className="bg-transparent text-[12px] text-ink-brand-mid outline-none"
            value={rangeFilter ?? ""}
            aria-label={t("detail.seatRangeTitle")}
            onChange={(event) => {
              const raw = event.target.value;
              setRangeFilter(raw === "" ? null : Number(raw));
            }}
          >
            <option value="">{t("detail.seatRangeAll")}</option>
            {seatRanges.map((range) => (
              <option key={range.start} value={range.start}>
                {range.start}–{range.end}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="max-h-[280px] overflow-y-auto pr-[2px]">
        {visibleRows.map(([row, list]) => (
          <div key={row} className="mb-[12px] flex items-start gap-[8px]">
            <span className="mt-[5px] w-[18px] shrink-0 text-center text-[10px] font-bold text-ink-muted">
              {row}
            </span>
            <div className="flex flex-1 flex-wrap gap-x-[12px] gap-y-[14px]">
              {list.map((seat) => {
                const mine = seat.id === value;
                const heldByOther = !mine && takenIds.has(seat.id);
                const sold = (seat.taken || heldByOther) && !mine;
                const icon = mine
                  ? "/icons/seats/black-seat.svg"
                  : sold
                    ? "/icons/seats/orange-seat.svg"
                    : "/icons/seats/gray-seat.svg";
                const numberSize =
                  String(seat.number ?? seat.label).length >= 4 ? 6 : 8;

                return (
                  <button
                    key={seat.id}
                    type="button"
                    disabled={sold}
                    aria-pressed={mine}
                    aria-label={seat.label}
                    onClick={() => onToggle(seat.id)}
                    className={cn(
                      "relative flex size-[22px] items-center justify-center",
                      sold && "cursor-not-allowed",
                    )}
                  >
                    {seat.accessible ? (
                      <>
                        <span
                          className="absolute -top-[11px] w-[22px] text-center font-bold text-ink-muted"
                          style={{ fontSize: numberSize }}
                        >
                          {seat.number ?? seat.label}
                        </span>
                        <img
                          src="/icons/seats/special-needs.svg"
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          className="h-[18px] w-[18px] object-contain"
                        />
                      </>
                    ) : (
                      <>
                        <img
                          src={icon}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                          className="h-[22px] w-[22px] object-contain"
                        />
                        <span
                          className="absolute top-[3px] w-[22px] text-center font-bold text-white"
                          style={{ fontSize: numberSize }}
                        >
                          {seat.number ?? seat.label}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-md gap-y-sm border-t border-[#ECECEC] pt-sm">
        <Legend
          icon="/icons/seats/gray-seat.svg"
          label={t("checkout:seats.legend.available")}
        />
        <Legend
          icon="/icons/seats/black-seat.svg"
          label={t("checkout:seats.legend.selected")}
        />
        <Legend
          icon="/icons/seats/orange-seat.svg"
          label={t("checkout:seats.legend.sold")}
        />
        <div className="flex items-center gap-sm">
          <img
            src="/icons/seats/special-needs.svg"
            alt=""
            aria-hidden="true"
            className="h-[14px] w-[14px] object-contain"
          />
          <span className="text-[11px] text-ink-primary">
            {t("checkout:seats.legend.accessible")}
          </span>
        </div>
      </div>
    </div>
  );
}

function Legend({ icon, label }: { icon: string; label: string }) {
  return (
    <div className="flex items-center gap-sm">
      <img
        src={icon}
        alt=""
        aria-hidden="true"
        className="h-[15px] w-[15px] object-contain"
      />
      <span className="text-[11px] text-ink-secondary">{label}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-md">
      <span className="text-[14px] text-ink-secondary">{label}</span>
      <span className="ltr-run text-[14px] text-ink-primary">{value}</span>
    </div>
  );
}

/** A sports ticket's holder: nationality, country of residence, birth date, gender. */
function HolderFields({
  line,
  countries,
  onChange,
}: {
  line: BookingLine;
  countries: { code: string; name: { ar: string; en: string } }[];
  onChange: (patch: Partial<BookingLine>) => void;
}) {
  const { t } = useTranslation("catalog");
  const lang = getActiveLocale();
  // Most holders live in Saudi Arabia: start there, changeable.
  useEffect(() => {
    if (!line.residence) onChange({ residence: "SA" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const options = countries.map((c) => (
    <option key={c.code} value={c.code}>
      {c.name[lang] ?? c.name.en}
    </option>
  ));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mt-xs grid grid-cols-1 gap-xs sm:grid-cols-2">
      {/* Labelled above, like the birth date: once chosen, both show a country and looked the same. */}
      <label className="flex flex-col gap-[4px] text-[12px] text-ink-secondary">
        {t("detail.holderNationality")}
        <Select
          value={line.nationality ?? ""}
          onChange={(event) => onChange({ nationality: event.target.value || undefined })}
          className="bg-bg-page"
        >
          <option value="">{t("detail.holderNationality")}</option>
          {options}
        </Select>
      </label>
      <label className="flex flex-col gap-[4px] text-[12px] text-ink-secondary">
        {t("detail.holderResidence")}
        <Select
          value={line.residence ?? ""}
          onChange={(event) => onChange({ residence: event.target.value || undefined })}
          className="bg-bg-page"
        >
          <option value="">{t("detail.holderResidence")}</option>
          {options}
        </Select>
      </label>
      <label className="flex flex-col gap-[4px] text-[12px] text-ink-secondary">
        {t("detail.holderBirthDate")}
        <TextInput
          type="date"
          max={today}
          min="1900-01-01"
          value={line.birthDate ?? ""}
          onChange={(event) => onChange({ birthDate: event.target.value || undefined })}
          className="bg-bg-page"
        />
      </label>
      <div role="radiogroup" aria-label={t("detail.holderGender")} className="flex items-end gap-xs">
        {(["male", "female"] as const).map((gender) => (
          <button
            key={gender}
            type="button"
            role="radio"
            aria-checked={line.gender === gender}
            onClick={() => onChange({ gender })}
            className={cn(
              "h-input flex-1 rounded-input border text-[14px] font-semibold",
              line.gender === gender
                ? "border-border-focus bg-surface-default text-ink-primary"
                : "border-border-default bg-bg-page text-ink-secondary",
            )}
          >
            {t(gender === "male" ? "detail.holderMale" : "detail.holderFemale")}
          </button>
        ))}
      </div>
    </div>
  );
}
