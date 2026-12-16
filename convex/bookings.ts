import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  ALLOWED_DURATIONS,
  diffDateKeys,
  generateUniqueBookingCode,
  getManilaClock,
  isBlockingStatus,
  isValidDateKey,
  MAX_ADVANCE_BOOKING_DAYS,
  MAX_AVAILABILITY_SPAN_DAYS,
  SLOT_STEP_MINUTES,
} from "./lib/bookingCode";
import { normalizeEmail } from "./lib/memberCode";
import { courtSlugValidator } from "./schema";

export const DEFAULT_COURTS = [
  {
    slug: "court-1" as const,
    name: "Court 1",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
    openMinutes: 8 * 60, // 8:00 AM
    closeMinutes: 23 * 60, // 11:00 PM
    memberHourlyRate: 400,
    nonMemberHourlyRate: 450,
    isActive: true,
    sortOrder: 0,
  },
  {
    slug: "court-2" as const,
    name: "Court 2",
    subtitle: "Standard Indoor Pickleball Court",
    surface: "Pro Cushioned Acrylic",
    openMinutes: 8 * 60, // 8:00 AM
    closeMinutes: 23 * 60, // 11:00 PM
    memberHourlyRate: 400,
    nonMemberHourlyRate: 450,
    isActive: true,
    sortOrder: 1,
  },
] as const;

async function requireManagerOrAdmin(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new ConvexError("You must be signed in.");
  }
  const caller = await ctx.db.get(userId);
  if (
    !caller ||
    caller.status !== "approved" ||
    (caller.role !== "manager" && caller.role !== "admin")
  ) {
    throw new ConvexError("Manager or Admin access is required.");
  }
  return caller;
}

async function ensureDefaultCourts(ctx: MutationCtx) {
  const now = Date.now();
  let inserted = 0;

  for (const item of DEFAULT_COURTS) {
    const existing = await ctx.db
      .query("courts")
      .withIndex("by_slug", (q) => q.eq("slug", item.slug))
      .unique();
    if (!existing) {
      await ctx.db.insert("courts", {
        slug: item.slug,
        name: item.name,
        subtitle: item.subtitle,
        surface: item.surface,
        openMinutes: item.openMinutes,
        closeMinutes: item.closeMinutes,
        memberHourlyRate: item.memberHourlyRate,
        nonMemberHourlyRate: item.nonMemberHourlyRate,
        isActive: item.isActive,
        sortOrder: item.sortOrder,
        createdAt: now,
        updatedAt: now,
      });
      inserted++;
    }
  }

  return { inserted, total: DEFAULT_COURTS.length };
}

/**
 * Public query listing active courts ordered by sortOrder.
 * Falls back cleanly to default Court 1 & Court 2 metadata until seeded.
 */
export const listCourts = query({
  args: {},
  handler: async (ctx) => {
    const courts = await ctx.db
      .query("courts")
      .withIndex("by_isActive_and_sortOrder", (q) => q.eq("isActive", true))
      .order("asc")
      .take(20);

    if (courts.length === 0) {
      return DEFAULT_COURTS.map((c) => ({
        slug: c.slug,
        name: c.name,
        subtitle: c.subtitle,
        surface: c.surface,
        openMinutes: c.openMinutes,
        closeMinutes: c.closeMinutes,
        memberHourlyRate: c.memberHourlyRate,
        nonMemberHourlyRate: c.nonMemberHourlyRate,
        sortOrder: c.sortOrder,
        seeded: false,
      }));
    }

    return courts.map((c) => ({
      slug: c.slug,
      name: c.name,
      subtitle: c.subtitle,
      surface: c.surface,
      openMinutes: c.openMinutes,
      closeMinutes: c.closeMinutes,
      memberHourlyRate: c.memberHourlyRate,
      nonMemberHourlyRate: c.nonMemberHourlyRate,
      sortOrder: c.sortOrder,
      seeded: true,
    }));
  },
});

/**
 * Public privacy-safe availability query for the booking calendar window.
 * Never returns other players' PII (names, phones, or emails).
 */
export const listAvailability = query({
  args: {
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    if (!isValidDateKey(args.startDate) || !isValidDateKey(args.endDate)) {
      throw new ConvexError("Invalid date range.");
    }
    const spanDays = diffDateKeys(args.startDate, args.endDate);
    if (spanDays < 0 || spanDays > MAX_AVAILABILITY_SPAN_DAYS) {
      throw new ConvexError(
        `Availability window must be between 0 and ${MAX_AVAILABILITY_SPAN_DAYS} days.`,
      );
    }

    const callerId = await getAuthUserId(ctx);

    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_date_and_startMinutes", (q) =>
        q.gte("date", args.startDate).lte("date", args.endDate),
      )
      .order("asc")
      .take(500);

    return rows
      .filter((b) => isBlockingStatus(b.status))
      .map((b) => ({
        _id: b._id,
        courtSlug: b.courtSlug,
        date: b.date,
        startMinutes: b.startMinutes,
        endMinutes: b.endMinutes,
        status: b.status,
        isOwnBooking: callerId !== null && b.userId === callerId,
      }));
  },
});

/**
 * Authenticated query returning the signed-in user's own reservations.
 */
export const listMyBookings = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_userId_and_date", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);

    return rows.map((b) => ({
      _id: b._id,
      bookingCode: b.bookingCode,
      courtSlug: b.courtSlug,
      courtName: b.courtName,
      date: b.date,
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
      durationMinutes: b.durationMinutes,
      pricingTier: b.pricingTier,
      ratePerHour: b.ratePerHour,
      totalAmount: b.totalAmount,
      currency: b.currency,
      status: b.status,
      paymentStatus: b.paymentStatus,
      paymentMethod: b.paymentMethod ?? null,
      bookerName: b.bookerName,
      memberCode: b.memberCode ?? null,
      createdAt: b.createdAt,
      cancelledAt: b.cancelledAt ?? null,
    }));
  },
});

/**
 * Staff query (Approved Manager or Admin) returning full reservation details
 * for a given date across all courts.
 */
export const listBookingsByDate = query({
  args: {
    date: v.string(),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    if (!isValidDateKey(args.date)) {
      throw new ConvexError("Please provide a valid date (YYYY-MM-DD).");
    }

    const rows = await ctx.db
      .query("bookings")
      .withIndex("by_date_and_startMinutes", (q) => q.eq("date", args.date))
      .order("asc")
      .take(100);

    return rows.map((b) => ({
      _id: b._id,
      bookingCode: b.bookingCode,
      courtSlug: b.courtSlug,
      courtName: b.courtName,
      date: b.date,
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
      durationMinutes: b.durationMinutes,
      userId: b.userId ?? null,
      bookerName: b.bookerName,
      bookerPhone: b.bookerPhone,
      bookerEmail: b.bookerEmail ?? null,
      memberCode: b.memberCode ?? null,
      pricingTier: b.pricingTier,
      ratePerHour: b.ratePerHour,
      totalAmount: b.totalAmount,
      currency: b.currency,
      status: b.status,
      paymentStatus: b.paymentStatus,
      paymentMethod: b.paymentMethod ?? null,
      createdAt: b.createdAt,
      cancelledAt: b.cancelledAt ?? null,
    }));
  },
});

/**
 * Public mutation to create a court reservation (guests or signed-in users).
 * Derives user identity, approved-member pricing, total amount, and overlap
 * protection strictly server-side inside Convex's serializable transaction.
 */
export const createBooking = mutation({
  args: {
    courtSlug: courtSlugValidator,
    date: v.string(),
    startMinutes: v.number(),
    durationMinutes: v.number(),
    guestName: v.optional(v.string()),
    guestPhone: v.optional(v.string()),
    guestEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Ensure default courts exist on first write in a fresh deployment
    await ensureDefaultCourts(ctx);

    const court = await ctx.db
      .query("courts")
      .withIndex("by_slug", (q) => q.eq("slug", args.courtSlug))
      .unique();

    if (!court || !court.isActive) {
      throw new ConvexError("Selected court is not available for booking.");
    }

    if (!isValidDateKey(args.date)) {
      throw new ConvexError("Please choose a valid booking date.");
    }

    const now = Date.now();
    const manila = getManilaClock(now, court.openMinutes, court.closeMinutes);

    if (args.date < manila.dateKey) {
      throw new ConvexError("Past dates cannot be booked.");
    }
    if (diffDateKeys(manila.dateKey, args.date) > MAX_ADVANCE_BOOKING_DAYS) {
      throw new ConvexError(
        `Bookings can be made up to ${MAX_ADVANCE_BOOKING_DAYS} days in advance.`,
      );
    }

    if (
      !Number.isInteger(args.startMinutes) ||
      !Number.isInteger(args.durationMinutes) ||
      args.startMinutes % SLOT_STEP_MINUTES !== 0 ||
      args.durationMinutes % SLOT_STEP_MINUTES !== 0
    ) {
      throw new ConvexError("Court bookings must be on exact hourly slots.");
    }

    if (
      !(ALLOWED_DURATIONS as readonly number[]).includes(args.durationMinutes)
    ) {
      throw new ConvexError("Please choose a duration between 1 and 4 hours.");
    }

    const endMinutes = args.startMinutes + args.durationMinutes;
    if (
      args.startMinutes < court.openMinutes ||
      endMinutes > court.closeMinutes
    ) {
      throw new ConvexError(
        "Bookings must be within court hours (8:00 AM – 11:00 PM).",
      );
    }

    if (
      args.date === manila.dateKey &&
      args.startMinutes < manila.nextBookableMinutes
    ) {
      throw new ConvexError(
        "That time slot has already started or passed for today.",
      );
    }

    // Resolve caller identity & pricing strictly server-side
    const userId = await getAuthUserId(ctx);
    let bookerName: string;
    let bookerPhone: string;
    let bookerEmail: string | undefined;
    let memberCode: string | undefined;
    let pricingTier: "member" | "non-member";
    let ratePerHour: number;

    if (userId) {
      const caller = await ctx.db.get(userId);
      if (!caller) {
        throw new ConvexError("Account record not found. Please sign in again.");
      }
      bookerName = caller.fullName.trim();
      bookerPhone = caller.phoneNumber.trim();
      bookerEmail = caller.email.trim().toLowerCase() || undefined;

      if (bookerName.length < 2 || bookerPhone.length < 7) {
        throw new ConvexError(
          "Your account profile is incomplete. Please contact the court desk.",
        );
      }

      if (caller.status === "approved") {
        pricingTier = "member";
        ratePerHour = court.memberHourlyRate;
        memberCode = caller.memberCode;
      } else {
        pricingTier = "non-member";
        ratePerHour = court.nonMemberHourlyRate;
      }
    } else {
      const cleanName = (args.guestName ?? "").trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new ConvexError("Please enter the player's full name (2–80 chars).");
      }

      const cleanPhone = (args.guestPhone ?? "").trim();
      if (cleanPhone.length < 7 || cleanPhone.length > 25) {
        throw new ConvexError("Please enter a valid contact phone number.");
      }

      const rawEmail = (args.guestEmail ?? "").trim();
      if (rawEmail) {
        try {
          bookerEmail = normalizeEmail(rawEmail);
        } catch {
          throw new ConvexError("Please enter a valid email address.");
        }
      }

      bookerName = cleanName;
      bookerPhone = cleanPhone;
      pricingTier = "non-member";
      ratePerHour = court.nonMemberHourlyRate;
    }

    // Atomic overlap check within this serializable mutation
    const sameDayBookings = await ctx.db
      .query("bookings")
      .withIndex("by_courtId_and_date", (q) =>
        q.eq("courtId", court._id).eq("date", args.date),
      )
      .take(50);

    const conflict = sameDayBookings.some(
      (b) =>
        isBlockingStatus(b.status) &&
        args.startMinutes < b.endMinutes &&
        endMinutes > b.startMinutes,
    );

    if (conflict) {
      throw new ConvexError(
        "This slot overlaps an existing booking on the selected court. Please pick another hour.",
      );
    }

    const totalAmount = (args.durationMinutes / 60) * ratePerHour;
    const bookingCode = await generateUniqueBookingCode(ctx.db);

    const bookingId = await ctx.db.insert("bookings", {
      bookingCode,
      courtId: court._id,
      courtSlug: court.slug,
      courtName: court.name,
      date: args.date,
      startMinutes: args.startMinutes,
      endMinutes,
      durationMinutes: args.durationMinutes,
      userId: userId ?? undefined,
      bookerName,
      bookerPhone,
      bookerEmail,
      memberCode,
      pricingTier,
      ratePerHour,
      totalAmount,
      currency: "PHP",
      // Stored directly as confirmed/unpaid now; payment gateway will later use pending_payment -> confirmed
      status: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod: "pay_at_court",
      createdAt: now,
      updatedAt: now,
    });

    return {
      _id: bookingId,
      bookingCode,
      courtSlug: court.slug,
      courtName: court.name,
      date: args.date,
      startMinutes: args.startMinutes,
      endMinutes,
      durationMinutes: args.durationMinutes,
      pricingTier,
      ratePerHour,
      totalAmount,
      currency: "PHP" as const,
      status: "confirmed" as const,
      paymentStatus: "unpaid" as const,
      paymentMethod: "pay_at_court",
      bookerName,
      memberCode: memberCode ?? null,
      createdAt: now,
    };
  },
});

/**
 * Cancels an active reservation. Allowed for the booking owner (signed-in user)
 * or an approved Manager/Admin. Preserves the row for audit history while
 * immediately freeing the court slot.
 */
export const cancelBooking = mutation({
  args: {
    bookingId: v.id("bookings"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("You must be signed in to cancel a booking.");
    }

    const caller = await ctx.db.get(userId);
    if (!caller) {
      throw new ConvexError("Account record not found.");
    }

    const booking = await ctx.db.get(args.bookingId);
    if (!booking) {
      throw new ConvexError("Booking not found.");
    }

    const isOwner = booking.userId === caller._id;
    const isStaff =
      caller.status === "approved" &&
      (caller.role === "manager" || caller.role === "admin");

    if (!isOwner && !isStaff) {
      throw new ConvexError(
        "You do not have permission to cancel this booking.",
      );
    }

    if (booking.status === "cancelled" || booking.status === "expired") {
      throw new ConvexError("This booking is already cancelled.");
    }

    const now = Date.now();
    await ctx.db.patch(args.bookingId, {
      status: "cancelled",
      cancelledAt: now,
      cancelledBy: caller._id,
      updatedAt: now,
    });

    return { ok: true, bookingCode: booking.bookingCode };
  },
});

/**
 * CLI bootstrap helper:
 *   npx convex run bookings:seedDefaultCourtsInternal '{}'
 */
export const seedDefaultCourtsInternal = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await ensureDefaultCourts(ctx);
  },
});
