import type { GenericDatabaseReader } from "convex/server";

// Unambiguous uppercase alphabet (excludes 0, O, 1, I, L)
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;
const PREFIX = "BK";

// Kolpi Pickleball Club operates in Philippine Standard Time (UTC+8, no DST).
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SLOT_STEP_MINUTES = 60;
export const ALLOWED_DURATIONS = [60, 120, 180, 240] as const;

export const MEMBER_ADVANCE_DAYS = 14;
export const GUEST_ADVANCE_DAYS = 7;
export const MAX_ADVANCE_BOOKING_DAYS = 30; // Staff may book up to 30 days ahead
export const MAX_AVAILABILITY_SPAN_DAYS = 14;

export const PLAYER_CANCEL_CUTOFF_MINUTES = 120; // 2 hours before start time
export const MAX_ACTIVE_BOOKINGS_PER_PLAYER = 2;
export const MAX_DAILY_HOURS_PER_PLAYER = 4;

function randomSegment(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

/**
 * Generates a unique human-readable booking reference (e.g. "BK-7K3M9Q")
 * verified against the bookings.by_bookingCode index.
 */
export async function generateUniqueBookingCode(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: GenericDatabaseReader<any>,
): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = `${PREFIX}-${randomSegment()}`;
    const existing = await db
      .query("bookings")
      .withIndex("by_bookingCode", (q) => q.eq("bookingCode", candidate))
      .unique();
    if (!existing) {
      return candidate;
    }
  }
  throw new Error(
    "Could not generate a unique booking reference. Please try again.",
  );
}

/**
 * Normalizes Philippine and international phone formats for consistent matching
 * and anti-spam cap enforcement.
 * e.g. "+63 917-123-4567" -> "09171234567", "0917 123 4567" -> "09171234567"
 */
export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("639") && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Converts a UTC epoch timestamp (ms) into Asia/Manila (UTC+8) date key and
 * earliest bookable whole-hour slot in minutes from midnight.
 */
export function getManilaClock(
  nowMs: number,
  openMinutes: number = 480,
  closeMinutes: number = 1380,
): {
  dateKey: string;
  currentMinutes: number;
  nextBookableMinutes: number;
} {
  const shifted = new Date(nowMs + MANILA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const seconds = shifted.getUTCSeconds();

  const currentMinutes = hours * 60 + minutes;
  const hasElapsedIntoHour = minutes > 0 || seconds > 0;
  const nextHour = hasElapsedIntoHour
    ? (Math.floor(currentMinutes / 60) + 1) * 60
    : currentMinutes;

  return {
    dateKey: `${year}-${month}-${day}`,
    currentMinutes,
    nextBookableMinutes: Math.max(openMinutes, Math.min(closeMinutes, nextHour)),
  };
}

/**
 * Converts a Manila dateKey ("YYYY-MM-DD") + minutes-from-midnight into a
 * UTC epoch timestamp (ms).
 */
export function manilaSlotToUtcMs(dateKey: string, minutesFromMidnight: number): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const midnightManilaAsUtc = Date.UTC(y, m - 1, d) - MANILA_OFFSET_MS;
  return midnightManilaAsUtc + minutesFromMidnight * 60 * 1000;
}

/**
 * Returns true iff the slot start time (in Asia/Manila UTC+8) is at least
 * `cutoffMinutes` (default 120 = 2 hours) in the future from `nowMs`.
 */
export function isCancellationAllowedForPlayer(
  dateKey: string,
  startMinutes: number,
  nowMs: number,
  cutoffMinutes: number = PLAYER_CANCEL_CUTOFF_MINUTES,
): boolean {
  const slotStartUtcMs = manilaSlotToUtcMs(dateKey, startMinutes);
  return slotStartUtcMs - nowMs >= cutoffMinutes * 60 * 1000;
}

/**
 * Returns true if the booking slot has not finished yet relative to Manila time.
 */
export function isBookingUpcoming(
  dateKey: string,
  endMinutes: number,
  nowMs: number,
): boolean {
  return manilaSlotToUtcMs(dateKey, endMinutes) > nowMs;
}

/**
 * Validates YYYY-MM-DD format and calendar validity (rejects e.g. 2026-02-30).
 */
export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return false;
  }
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Returns whole calendar days between two valid YYYY-MM-DD date keys (b - a).
 */
export function diffDateKeys(startDateKey: string, endDateKey: string): number {
  const [sy, sm, sd] = startDateKey.split("-").map(Number);
  const [ey, em, ed] = endDateKey.split("-").map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / DAY_MS);
}

/**
 * Enumerates every YYYY-MM-DD date key from startDateKey through endDateKey inclusive.
 */
export function enumerateDateKeys(
  startDateKey: string,
  endDateKey: string,
): string[] {
  const span = diffDateKeys(startDateKey, endDateKey);
  if (span < 0) return [];
  const [sy, sm, sd] = startDateKey.split("-").map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const keys: string[] = [];
  for (let i = 0; i <= span; i++) {
    const dt = new Date(startUtc + i * DAY_MS);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    keys.push(`${y}-${m}-${d}`);
  }
  return keys;
}

/** Returns 0 (Sun) through 6 (Sat) for a YYYY-MM-DD date key. */
export function getWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export interface CourtBlockLike {
  courtTarget: "court-1" | "court-2" | "both";
  scheduleType: "single" | "weekly";
  date?: string;
  daysOfWeek?: number[];
  startMinutes: number;
  endMinutes: number;
  isActive: boolean;
}

/**
 * Checks whether a single-date or recurring-weekly court block applies to
 * the specified courtSlug and dateKey.
 */
export function doesCourtBlockApply(
  block: CourtBlockLike,
  courtSlug: "court-1" | "court-2",
  dateKey: string,
): boolean {
  if (!block.isActive) return false;
  if (block.courtTarget !== "both" && block.courtTarget !== courtSlug) {
    return false;
  }
  if (block.scheduleType === "single") {
    return block.date === dateKey;
  }
  const weekday = getWeekdayFromDateKey(dateKey);
  return Array.isArray(block.daysOfWeek) && block.daysOfWeek.includes(weekday);
}

/**
 * Checks whether a booking document currently occupies/blocks its court slot.
 * Both confirmed reservations and active pending_payment holds block the slot.
 */
export function isBlockingStatus(
  status: "pending_payment" | "confirmed" | "cancelled" | "expired",
): boolean {
  return status === "confirmed" || status === "pending_payment";
}
