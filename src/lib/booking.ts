export type CourtId = "court-1" | "court-2";
export type PricingTier = "member" | "non-member";
export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "cancelled"
  | "expired";
export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "failed"
  | "refunded";
export type CheckInStatus = "pending" | "checked_in" | "no_show";
export type Span = [number, number];

export interface BusyBlock {
  span: Span;
  label: string;
  kind: "booked" | "past" | "block";
}

export interface SlotDay {
  date: string; // YYYY-MM-DD
  open: Span;
  busy: Span[];
  busyBlocks?: BusyBlock[];
}

export interface CourtInfo {
  slug: CourtId;
  name: string;
  subtitle: string;
  surface: string;
  openMinutes: number;
  closeMinutes: number;
  memberHourlyRate: number;
  nonMemberHourlyRate: number;
}

export interface BookingUserLike {
  _id?: string;
  fullName: string;
  username?: string;
  email?: string;
  phoneNumber?: string;
  role: string;
  status: string;
  memberCode?: string;
}

export interface PricingContext {
  tier: PricingTier;
  ratePerHour: number;
  status: "approved" | "pending" | "rejected" | "guest";
  savingsPerHour: number;
}

export interface AvailabilitySlot {
  _id?: string;
  kind?: "booking" | "block";
  courtSlug: CourtId;
  date: string; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  status: "confirmed" | "pending_payment";
  isOwnBooking?: boolean;
  blockTitle?: string | null;
  label?: string;
}

export interface BookingReceipt {
  _id: string;
  bookingCode: string;
  courtSlug: CourtId;
  courtName: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  pricingTier: PricingTier;
  ratePerHour: number;
  totalAmount: number;
  currency: "PHP";
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: string | null;
  checkInStatus?: CheckInStatus;
  bookerName: string;
  memberCode: string | null;
  receiptEmailSentAt?: number | null;
  createdAt: number;
}

export const OPEN_MINUTES = 8 * 60; // 8:00 AM (480)
export const CLOSE_MINUTES = 23 * 60; // 11:00 PM (1380)
export const SLOT_STEP_MINUTES = 60; // Strictly 1-hour increments
export const BOOKING_DURATIONS = [60, 120, 180, 240] as const;

export const GUEST_ADVANCE_DAYS = 7;
export const MEMBER_ADVANCE_DAYS = 14;
export const BOOKING_WINDOW_DAYS = GUEST_ADVANCE_DAYS;
export const PLAYER_CANCEL_CUTOFF_MINUTES = 120;

export const MEMBER_HOURLY_RATE = 400;
export const NON_MEMBER_HOURLY_RATE = 450;

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export const DEFAULT_COURTS: readonly CourtInfo[] = [
  {
    slug: "court-1",
    name: "Court 1",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
    openMinutes: OPEN_MINUTES,
    closeMinutes: CLOSE_MINUTES,
    memberHourlyRate: MEMBER_HOURLY_RATE,
    nonMemberHourlyRate: NON_MEMBER_HOURLY_RATE,
  },
  {
    slug: "court-2",
    name: "Court 2",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
    openMinutes: OPEN_MINUTES,
    closeMinutes: CLOSE_MINUTES,
    memberHourlyRate: MEMBER_HOURLY_RATE,
    nonMemberHourlyRate: NON_MEMBER_HOURLY_RATE,
  },
] as const;

const GUEST_RECEIPTS_SESSION_KEY = "kolpi.guestReceipts.v1";

export function getCourtBySlug(
  courts: readonly CourtInfo[],
  slug: CourtId,
): CourtInfo {
  return (
    courts.find((c) => c.slug === slug) ??
    DEFAULT_COURTS.find((c) => c.slug === slug) ??
    DEFAULT_COURTS[0]
  );
}

export function resolvePricing(
  user: BookingUserLike | null | undefined,
  rates: { memberHourlyRate: number; nonMemberHourlyRate: number } = {
    memberHourlyRate: MEMBER_HOURLY_RATE,
    nonMemberHourlyRate: NON_MEMBER_HOURLY_RATE,
  },
): PricingContext {
  if (!user) {
    return {
      tier: "non-member",
      ratePerHour: rates.nonMemberHourlyRate,
      status: "guest",
      savingsPerHour: 0,
    };
  }
  if (user.status === "approved") {
    return {
      tier: "member",
      ratePerHour: rates.memberHourlyRate,
      status: "approved",
      savingsPerHour: Math.max(
        0,
        rates.nonMemberHourlyRate - rates.memberHourlyRate,
      ),
    };
  }
  return {
    tier: "non-member",
    ratePerHour: rates.nonMemberHourlyRate,
    status: user.status === "pending" ? "pending" : "rejected",
    savingsPerHour: 0,
  };
}

export function calculateTotalPrice(
  durationMinutes: number,
  ratePerHour: number,
): number {
  if (durationMinutes <= 0 || durationMinutes % SLOT_STEP_MINUTES !== 0) {
    throw new Error("Booking duration must be a positive multiple of 1 hour.");
  }
  return (durationMinutes / 60) * ratePerHour;
}

export function formatPhp(amount: number): string {
  return `Php ${amount.toLocaleString("en-PH")}`;
}

export function formatMinutesTo12Hour(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

export function formatHourShort(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12} ${period}`;
}

export function formatTimeRange(
  startMinutes: number,
  endMinutes: number,
): string {
  return `${formatMinutesTo12Hour(startMinutes)} – ${formatMinutesTo12Hour(endMinutes)}`;
}

export function formatDurationHours(durationMinutes: number): string {
  const hours = durationMinutes / 60;
  return hours === 1 ? "1 hr" : `${hours} hrs`;
}

export function paymentStatusLabel(
  paymentStatus: string,
  paymentMethod?: string | null,
): string {
  if (paymentStatus === "paid") {
    if (paymentMethod === "cash") return "Paid (Cash)";
    if (paymentMethod === "gcash_desk" || paymentMethod === "gcash") {
      return "Paid (GCash)";
    }
    if (paymentMethod === "bank_transfer") return "Paid (Bank)";
    return "Paid";
  }
  switch (paymentStatus) {
    case "pending":
      return "Payment Pending";
    case "refunded":
      return "Refunded";
    case "failed":
      return "Payment Failed";
    default:
      return "Pay at Court";
  }
}

export function checkInStatusLabel(status?: CheckInStatus | null): string {
  switch (status) {
    case "checked_in":
      return "Checked In";
    case "no_show":
      return "No-Show";
    default:
      return "Not Checked In";
  }
}

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatFullDateLabel(dateKey: string): string {
  const date = parseLocalDateKey(dateKey);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function getUpcomingDateKeys(
  count: number = BOOKING_WINDOW_DAYS,
  now: Date = new Date(),
): string[] {
  const keys: string[] = [];
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    keys.push(toLocalDateKey(d));
  }
  return keys;
}

/**
 * Returns true if the booking is inside the 2-hour player cancellation cutoff
 * (or has already started/passed) in Asia/Manila (UTC+8).
 */
export function isWithinPlayerCancelCutoff(
  dateKey: string,
  startMinutes: number,
  nowMs: number = Date.now(),
  cutoffMinutes: number = PLAYER_CANCEL_CUTOFF_MINUTES,
): boolean {
  const [y, m, d] = dateKey.split("-").map(Number);
  const slotStartUtcMs =
    Date.UTC(y, (m || 1) - 1, d || 1) -
    MANILA_OFFSET_MS +
    startMinutes * 60 * 1000;
  return slotStartUtcMs - nowMs < cutoffMinutes * 60 * 1000;
}

/**
 * Returns the earliest bookable whole-hour slot (in minutes from midnight)
 * for today based on `now`. Any hour already in progress is unavailable.
 */
export function getNextBookableHourMinutes(
  now: Date = new Date(),
  openMinutes: number = OPEN_MINUTES,
  closeMinutes: number = CLOSE_MINUTES,
): number {
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const hasElapsedIntoHour = now.getMinutes() > 0 || now.getSeconds() > 0;
  const nextHour = hasElapsedIntoHour
    ? (Math.floor(currentMinutes / 60) + 1) * 60
    : currentMinutes;
  return Math.max(openMinutes, Math.min(closeMinutes, nextHour));
}

export function mergeSpans(
  spans: Span[],
  minBound: number = OPEN_MINUTES,
  maxBound: number = CLOSE_MINUTES,
): Span[] {
  const clamped = spans
    .map(
      ([s, e]): Span => [Math.max(minBound, s), Math.min(maxBound, e)],
    )
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged: Span[] = [];
  for (const span of clamped) {
    const prev = merged[merged.length - 1];
    if (!prev || span[0] > prev[1]) {
      merged.push([span[0], span[1]]);
    } else if (span[1] > prev[1]) {
      prev[1] = span[1];
    }
  }
  return merged;
}

export function getFreeSpans(day: SlotDay): Span[] {
  const [openStart, openEnd] = day.open;
  const mergedBusy = mergeSpans(day.busy, openStart, openEnd);
  const free: Span[] = [];
  let cursor = openStart;
  for (const [bStart, bEnd] of mergedBusy) {
    if (bStart > cursor) {
      free.push([cursor, bStart]);
    }
    cursor = Math.max(cursor, bEnd);
  }
  if (cursor < openEnd) {
    free.push([cursor, openEnd]);
  }
  return free;
}

export function countAvailableHours(day: SlotDay): number {
  return getFreeSpans(day).reduce((total, [start, end]) => {
    const alignedStart = Math.ceil(start / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
    const alignedEnd = Math.floor(end / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
    return total + Math.max(0, (alignedEnd - alignedStart) / SLOT_STEP_MINUTES);
  }, 0);
}

export function buildSlotDaysForCourt(
  courtSlug: CourtId,
  availability: readonly AvailabilitySlot[],
  now: Date = new Date(),
  count: number = BOOKING_WINDOW_DAYS,
  bounds: { openMinutes: number; closeMinutes: number } = {
    openMinutes: OPEN_MINUTES,
    closeMinutes: CLOSE_MINUTES,
  },
): SlotDay[] {
  const dateKeys = getUpcomingDateKeys(count, now);
  const todayKey = toLocalDateKey(now);
  const todayCutoff = getNextBookableHourMinutes(
    now,
    bounds.openMinutes,
    bounds.closeMinutes,
  );

  return dateKeys.map((date) => {
    const courtSlots = availability
      .filter((s) => s.courtSlug === courtSlug && s.date === date)
      .sort((a, b) => a.startMinutes - b.startMinutes);

    const rawBusy: Span[] = courtSlots.map(
      (s): Span => [s.startMinutes, s.endMinutes],
    );
    const busyBlocks: BusyBlock[] = [];

    if (date === todayKey && todayCutoff > bounds.openMinutes) {
      const clampedCutoff = Math.min(bounds.closeMinutes, todayCutoff);
      rawBusy.push([bounds.openMinutes, clampedCutoff]);
      busyBlocks.push({
        span: [bounds.openMinutes, clampedCutoff],
        label: "Past",
        kind: "past",
      });
    }

    for (const slot of courtSlots) {
      const start =
        date === todayKey
          ? Math.max(slot.startMinutes, todayCutoff)
          : slot.startMinutes;
      if (slot.endMinutes > start) {
        if (slot.kind === "block") {
          busyBlocks.push({
            span: [start, slot.endMinutes],
            label: slot.blockTitle || "Club Block",
            kind: "block",
          });
        } else {
          const label =
            slot.label ??
            (slot.isOwnBooking
              ? "Your Booking"
              : slot.status === "pending_payment"
                ? "On Hold"
                : "Booked");
          busyBlocks.push({
            span: [start, slot.endMinutes],
            label,
            kind: "booked",
          });
        }
      }
    }

    return {
      date,
      open: [bounds.openMinutes, bounds.closeMinutes],
      busy: mergeSpans(rawBusy, bounds.openMinutes, bounds.closeMinutes),
      busyBlocks,
    };
  });
}

/**
 * Returns every whole-hour start time (in minutes from midnight) on `day`
 * where a booking of `durationMinutes` fits without overlapping any busy span.
 */
export function getValidStartTimes(
  day: SlotDay,
  durationMinutes: number,
  stepMinutes: number = SLOT_STEP_MINUTES,
): number[] {
  const out: number[] = [];
  for (let t = day.open[0]; t + durationMinutes <= day.open[1]; t += stepMinutes) {
    if (!day.busy.some(([a, b]) => t < b && t + durationMinutes > a)) {
      out.push(t);
    }
  }
  return out;
}

/** Finds the closest valid start time to `target` minutes. */
export function findNearestStart(starts: number[], target: number): number | null {
  let best: number | null = null;
  for (const s of starts) {
    if (best === null || Math.abs(s - target) < Math.abs(best - target)) {
      best = s;
    }
  }
  return best;
}

/** Formats a clean plain-text booking receipt for 1-click clipboard copy. */
export function formatBookingCopyText(receipt: {
  bookingCode: string;
  courtName: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  bookerName: string;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod?: string | null;
}): string {
  return [
    `Kolpi Pickleball Club — Court Booking`,
    `Ref: ${receipt.bookingCode}`,
    `Court: ${receipt.courtName}`,
    `Date: ${formatFullDateLabel(receipt.date)}`,
    `Time: ${formatTimeRange(receipt.startMinutes, receipt.endMinutes)} (${formatDurationHours(receipt.durationMinutes)})`,
    `Player: ${receipt.bookerName}`,
    `Total: ${formatPhp(receipt.totalAmount)} (${paymentStatusLabel(receipt.paymentStatus, receipt.paymentMethod)})`,
  ].join("\n");
}

function formatIcsUtcStamp(utcMs: number): string {
  const d = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** Generates a standard .ics calendar event string for a Kolpi booking. */
export function buildBookingIcs(receipt: {
  bookingCode: string;
  courtName: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  bookerName: string;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod?: string | null;
}): string {
  const [y, m, d] = receipt.date.split("-").map(Number);
  const midnightManilaUtc = Date.UTC(y, (m || 1) - 1, d || 1) - MANILA_OFFSET_MS;
  const startUtc = midnightManilaUtc + receipt.startMinutes * 60 * 1000;
  const endUtc = midnightManilaUtc + receipt.endMinutes * 60 * 1000;

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

  const description = [
    `Booking Reference: ${receipt.bookingCode}`,
    `Court: ${receipt.courtName}`,
    `Player: ${receipt.bookerName}`,
    `Total: ${formatPhp(receipt.totalAmount)} (${paymentStatusLabel(receipt.paymentStatus, receipt.paymentMethod)})`,
    `Present your booking reference at the court desk before play.`,
  ].join("\n");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kolpi Pickleball Club//Court Booking//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${receipt.bookingCode}@kolpi.club`,
    `DTSTAMP:${formatIcsUtcStamp(Date.now())}`,
    `DTSTART:${formatIcsUtcStamp(startUtc)}`,
    `DTEND:${formatIcsUtcStamp(endUtc)}`,
    `SUMMARY:${escapeIcs(`Kolpi Pickleball — ${receipt.courtName} (${receipt.bookingCode})`)}`,
    `LOCATION:${escapeIcs("Kolpi Pickleball Club")}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function downloadBookingIcs(
  receipt: Parameters<typeof buildBookingIcs>[0],
): void {
  if (typeof window === "undefined") return;
  const ics = buildBookingIcs(receipt);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kolpi-${receipt.bookingCode.toLowerCase()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Lightweight sessionStorage helper solely for showing unauthenticated guests
 * the confirmation receipts they just created in the current browser tab.
 * All authoritative court availability comes from Convex.
 */
export function loadGuestSessionReceipts(): BookingReceipt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(GUEST_RECEIPTS_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BookingReceipt =>
        item &&
        typeof item === "object" &&
        typeof item._id === "string" &&
        typeof item.bookingCode === "string" &&
        (item.courtSlug === "court-1" || item.courtSlug === "court-2"),
    );
  } catch {
    return [];
  }
}

export function saveGuestSessionReceipts(receipts: BookingReceipt[]): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      GUEST_RECEIPTS_SESSION_KEY,
      JSON.stringify(receipts.slice(0, 20)),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
