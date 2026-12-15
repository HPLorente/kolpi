export type CourtId = "court-1" | "court-2";
export type PricingTier = "member" | "non-member";
export type Span = [number, number];

export interface BusyBlock {
  span: Span;
  label: string;
  kind: "booked" | "past";
}

export interface SlotDay {
  date: string; // YYYY-MM-DD
  open: Span;
  busy: Span[];
  busyBlocks?: BusyBlock[];
}

export interface CourtInfo {
  id: CourtId;
  name: string;
  shortLabel: string;
  subtitle: string;
  surface: string;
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

export interface BookingRecord {
  id: string; // e.g. "BK-7K3M9Q"
  courtId: CourtId;
  date: string; // YYYY-MM-DD
  startMinutes: number; // 480..1320 (multiple of 60)
  endMinutes: number; // 540..1380 (multiple of 60)
  durationMinutes: number; // 60 | 120 | 180 | 240
  pricingTier: PricingTier;
  ratePerHour: number; // 400 | 450
  totalAmount: number;
  bookerName: string;
  bookerPhone: string;
  bookerEmail?: string;
  memberCode?: string;
  userId?: string;
  createdAt: number;
}

export interface CreateBookingInput {
  courtId: CourtId;
  date: string;
  startMinutes: number;
  durationMinutes: number;
  bookerName: string;
  bookerPhone: string;
  bookerEmail?: string;
  currentUser: BookingUserLike | null | undefined;
}

export const COURTS: readonly CourtInfo[] = [
  {
    id: "court-1",
    name: "Court 1",
    shortLabel: "C1",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
  },
  {
    id: "court-2",
    name: "Court 2",
    shortLabel: "C2",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
  },
] as const;

export const OPEN_MINUTES = 8 * 60; // 8:00 AM (480)
export const CLOSE_MINUTES = 23 * 60; // 11:00 PM (1380)
export const SLOT_STEP_MINUTES = 60; // Strictly 1-hour increments
export const BOOKING_DURATIONS = [60, 120, 180, 240] as const;
export const BOOKING_WINDOW_DAYS = 7;

export const MEMBER_HOURLY_RATE = 400;
export const NON_MEMBER_HOURLY_RATE = 450;

const STORAGE_KEY = "kolpi.bookings.v1";
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function getCourtById(courtId: CourtId): CourtInfo {
  const court = COURTS.find((c) => c.id === courtId);
  return court ?? COURTS[0];
}

export function resolvePricing(
  user: BookingUserLike | null | undefined,
): PricingContext {
  if (!user) {
    return {
      tier: "non-member",
      ratePerHour: NON_MEMBER_HOURLY_RATE,
      status: "guest",
      savingsPerHour: 0,
    };
  }
  if (user.status === "approved") {
    return {
      tier: "member",
      ratePerHour: MEMBER_HOURLY_RATE,
      status: "approved",
      savingsPerHour: NON_MEMBER_HOURLY_RATE - MEMBER_HOURLY_RATE,
    };
  }
  return {
    tier: "non-member",
    ratePerHour: NON_MEMBER_HOURLY_RATE,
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
 * Returns the earliest bookable whole-hour slot (in minutes from midnight)
 * for today based on `now`. Any hour already in progress is unavailable.
 */
export function getNextBookableHourMinutes(now: Date = new Date()): number {
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const hasElapsedIntoHour = now.getMinutes() > 0 || now.getSeconds() > 0;
  const nextHour = hasElapsedIntoHour
    ? (Math.floor(currentMinutes / 60) + 1) * 60
    : currentMinutes;
  return Math.max(OPEN_MINUTES, Math.min(CLOSE_MINUTES, nextHour));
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
  courtId: CourtId,
  bookings: BookingRecord[],
  now: Date = new Date(),
  count: number = BOOKING_WINDOW_DAYS,
): SlotDay[] {
  const dateKeys = getUpcomingDateKeys(count, now);
  const todayKey = toLocalDateKey(now);
  const todayCutoff = getNextBookableHourMinutes(now);

  return dateKeys.map((date) => {
    const courtBookings = bookings
      .filter((b) => b.courtId === courtId && b.date === date)
      .sort((a, b) => a.startMinutes - b.startMinutes);

    const rawBusy: Span[] = courtBookings.map(
      (b): Span => [b.startMinutes, b.endMinutes],
    );
    const busyBlocks: BusyBlock[] = [];

    if (date === todayKey && todayCutoff > OPEN_MINUTES) {
      const clampedCutoff = Math.min(CLOSE_MINUTES, todayCutoff);
      rawBusy.push([OPEN_MINUTES, clampedCutoff]);
      busyBlocks.push({
        span: [OPEN_MINUTES, clampedCutoff],
        label: "Past",
        kind: "past",
      });
    }

    for (const booking of courtBookings) {
      const start =
        date === todayKey
          ? Math.max(booking.startMinutes, todayCutoff)
          : booking.startMinutes;
      if (booking.endMinutes > start) {
        busyBlocks.push({
          span: [start, booking.endMinutes],
          label: `Booked · ${booking.bookerName.split(" ")[0]}`,
          kind: "booked",
        });
      }
    }

    return {
      date,
      open: [OPEN_MINUTES, CLOSE_MINUTES],
      busy: mergeSpans(rawBusy, OPEN_MINUTES, CLOSE_MINUTES),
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

export function hasOverlap(
  courtId: CourtId,
  date: string,
  startMinutes: number,
  endMinutes: number,
  existingBookings: BookingRecord[],
): boolean {
  return existingBookings.some(
    (b) =>
      b.courtId === courtId &&
      b.date === date &&
      startMinutes < b.endMinutes &&
      endMinutes > b.startMinutes,
  );
}

export function validateBookingInput(
  input: CreateBookingInput,
  existingBookings: BookingRecord[],
  now: Date = new Date(),
): { ok: true } | { ok: false; error: string } {
  if (input.courtId !== "court-1" && input.courtId !== "court-2") {
    return { ok: false, error: "Please select Court 1 or Court 2." };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Please choose a valid booking date." };
  }

  const todayKey = toLocalDateKey(now);
  if (input.date < todayKey) {
    return { ok: false, error: "Past dates cannot be booked." };
  }

  if (
    input.startMinutes % SLOT_STEP_MINUTES !== 0 ||
    input.durationMinutes % SLOT_STEP_MINUTES !== 0
  ) {
    return { ok: false, error: "Court bookings must be on exact hourly slots." };
  }

  if (
    !(BOOKING_DURATIONS as readonly number[]).includes(input.durationMinutes)
  ) {
    return { ok: false, error: "Please choose a duration between 1 and 4 hours." };
  }

  const endMinutes = input.startMinutes + input.durationMinutes;
  if (input.startMinutes < OPEN_MINUTES || endMinutes > CLOSE_MINUTES) {
    return {
      ok: false,
      error: "Bookings must be within court hours (8:00 AM – 11:00 PM).",
    };
  }

  if (input.date === todayKey) {
    const earliestToday = getNextBookableHourMinutes(now);
    if (input.startMinutes < earliestToday) {
      return {
        ok: false,
        error: "That time slot has already started or passed for today.",
      };
    }
  }

  if (
    hasOverlap(
      input.courtId,
      input.date,
      input.startMinutes,
      endMinutes,
      existingBookings,
    )
  ) {
    return {
      ok: false,
      error: "This slot overlaps an existing booking on the selected court.",
    };
  }

  const cleanName = input.bookerName.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: "Please enter the player's full name." };
  }

  const cleanPhone = input.bookerPhone.trim();
  if (cleanPhone.length < 7) {
    return { ok: false, error: "Please enter a valid contact phone number." };
  }

  const cleanEmail = input.bookerEmail?.trim();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  return { ok: true };
}

export function generateBookingReference(existingIds: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let seg = "";
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < 6; i++) {
        seg += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
      }
    } else {
      for (let i = 0; i < 6; i++) {
        seg += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
      }
    }
    const candidate = `BK-${seg}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `BK-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export function createBookingRecord(
  input: CreateBookingInput,
  existingBookings: BookingRecord[],
  now: Date = new Date(),
): { ok: true; booking: BookingRecord } | { ok: false; error: string } {
  const validation = validateBookingInput(input, existingBookings, now);
  if (!validation.ok) {
    return validation;
  }

  const pricing = resolvePricing(input.currentUser);
  const endMinutes = input.startMinutes + input.durationMinutes;
  const totalAmount = calculateTotalPrice(
    input.durationMinutes,
    pricing.ratePerHour,
  );
  const existingIds = new Set(existingBookings.map((b) => b.id));
  const cleanEmail = input.bookerEmail?.trim().toLowerCase() || undefined;

  const booking: BookingRecord = {
    id: generateBookingReference(existingIds),
    courtId: input.courtId,
    date: input.date,
    startMinutes: input.startMinutes,
    endMinutes,
    durationMinutes: input.durationMinutes,
    pricingTier: pricing.tier,
    ratePerHour: pricing.ratePerHour,
    totalAmount,
    bookerName: input.bookerName.trim(),
    bookerPhone: input.bookerPhone.trim(),
    bookerEmail: cleanEmail,
    memberCode:
      pricing.tier === "member" ? input.currentUser?.memberCode : undefined,
    userId: input.currentUser?._id,
    createdAt: now.getTime(),
  };

  return { ok: true, booking };
}

export function loadStoredBookings(): BookingRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BookingRecord =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        (item.courtId === "court-1" || item.courtId === "court-2") &&
        typeof item.date === "string" &&
        typeof item.startMinutes === "number" &&
        typeof item.endMinutes === "number" &&
        typeof item.durationMinutes === "number" &&
        typeof item.totalAmount === "number" &&
        typeof item.bookerName === "string",
    );
  } catch {
    return [];
  }
}

export function saveStoredBookings(bookings: BookingRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
