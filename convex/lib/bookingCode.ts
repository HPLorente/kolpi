import type { GenericDatabaseReader } from "convex/server";

// Unambiguous uppercase alphabet (excludes 0, O, 1, I, L)
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;
const PREFIX = "BK";

// Kolpi Pickleball Club operates in Philippine Standard Time (UTC+8, no DST).
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export const SLOT_STEP_MINUTES = 60;
export const ALLOWED_DURATIONS = [60, 120, 180, 240] as const;
export const MAX_ADVANCE_BOOKING_DAYS = 30;
export const MAX_AVAILABILITY_SPAN_DAYS = 14;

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
  return Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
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
