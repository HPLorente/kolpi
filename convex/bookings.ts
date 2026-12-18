import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  ALLOWED_DURATIONS,
  diffDateKeys,
  doesCourtBlockApply,
  enumerateDateKeys,
  generateUniqueBookingCode,
  getManilaClock,
  GUEST_ADVANCE_DAYS,
  isBlockingStatus,
  isBookingUpcoming,
  isCancellationAllowedForPlayer,
  isValidDateKey,
  MAX_ACTIVE_BOOKINGS_PER_PLAYER,
  MAX_ADVANCE_BOOKING_DAYS,
  MAX_AVAILABILITY_SPAN_DAYS,
  MAX_DAILY_HOURS_PER_PLAYER,
  MEMBER_ADVANCE_DAYS,
  normalizePhoneNumber,
  SLOT_STEP_MINUTES,
} from "./lib/bookingCode";
import { normalizeEmail } from "./lib/memberCode";
import { rateLimiter } from "./lib/rateLimit";
import { sendBookingReceiptEmail } from "./lib/receiptEmail";
import { bookingCheckInValidator, courtSlugValidator } from "./schema";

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

async function getActiveCourtBlocks(ctx: QueryCtx | MutationCtx) {
  const [singleBlocks, weeklyBlocks] = await Promise.all([
    ctx.db
      .query("courtBlocks")
      .withIndex("by_isActive_and_scheduleType", (q) =>
        q.eq("isActive", true).eq("scheduleType", "single"),
      )
      .take(100),
    ctx.db
      .query("courtBlocks")
      .withIndex("by_isActive_and_scheduleType", (q) =>
        q.eq("isActive", true).eq("scheduleType", "weekly"),
      )
      .take(100),
  ]);
  return [...singleBlocks, ...weeklyBlocks];
}

async function findOverlappingCourtBlock(
  ctx: QueryCtx | MutationCtx,
  courtSlug: "court-1" | "court-2",
  date: string,
  startMinutes: number,
  endMinutes: number,
) {
  const blocks = await getActiveCourtBlocks(ctx);
  return (
    blocks.find(
      (b) =>
        doesCourtBlockApply(b, courtSlug, date) &&
        startMinutes < b.endMinutes &&
        endMinutes > b.startMinutes,
    ) ?? null
  );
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
 * Merges active bookings and active single/weekly court blocks without ever
 * exposing other players' PII (names, phones, or emails).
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

    const [rows, activeBlocks] = await Promise.all([
      ctx.db
        .query("bookings")
        .withIndex("by_date_and_startMinutes", (q) =>
          q.gte("date", args.startDate).lte("date", args.endDate),
        )
        .order("asc")
        .take(500),
      getActiveCourtBlocks(ctx),
    ]);

    const bookingItems = rows
      .filter((b) => isBlockingStatus(b.status))
      .map((b) => ({
        _id: String(b._id),
        kind: "booking" as const,
        courtSlug: b.courtSlug,
        date: b.date,
        startMinutes: b.startMinutes,
        endMinutes: b.endMinutes,
        status: b.status as "confirmed" | "pending_payment",
        isOwnBooking: callerId !== null && b.userId === callerId,
        blockTitle: null as string | null,
      }));

    const dateKeys = enumerateDateKeys(args.startDate, args.endDate);
    const courtSlugs: Array<"court-1" | "court-2"> = ["court-1", "court-2"];
    const blockItems: Array<{
      _id: string;
      kind: "block";
      courtSlug: "court-1" | "court-2";
      date: string;
      startMinutes: number;
      endMinutes: number;
      status: "confirmed";
      isOwnBooking: boolean;
      blockTitle: string | null;
    }> = [];

    for (const block of activeBlocks) {
      for (const dateKey of dateKeys) {
        for (const courtSlug of courtSlugs) {
          if (doesCourtBlockApply(block, courtSlug, dateKey)) {
            blockItems.push({
              _id: `block:${block._id}:${courtSlug}:${dateKey}`,
              kind: "block",
              courtSlug,
              date: dateKey,
              startMinutes: block.startMinutes,
              endMinutes: block.endMinutes,
              status: "confirmed",
              isOwnBooking: false,
              blockTitle: block.title,
            });
          }
        }
      }
    }

    return [...bookingItems, ...blockItems];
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
      checkInStatus: b.checkInStatus ?? "pending",
      bookerName: b.bookerName,
      memberCode: b.memberCode ?? null,
      receiptEmailSentAt: b.receiptEmailSentAt ?? null,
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
      checkInStatus: b.checkInStatus ?? "pending",
      receiptEmailSentAt: b.receiptEmailSentAt ?? null,
      createdByStaffId: b.createdByStaffId ?? null,
      createdAt: b.createdAt,
      cancelledAt: b.cancelledAt ?? null,
    }));
  },
});

/**
 * Staff Desk query supporting either a specific date view or a search across
 * recent bookings by booking code (BK-XXXXXX), player name, phone, or member ID.
 */
export const listDeskBookings = query({
  args: {
    date: v.optional(v.string()),
    searchText: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    const search = (args.searchText ?? "").trim().toLowerCase();
    const searchDigits = normalizePhoneNumber(search);

    let rows;
    if (search.length > 0) {
      const recent = await ctx.db.query("bookings").order("desc").take(250);
      rows = recent.filter((b) => {
        if (b.bookingCode.toLowerCase().includes(search)) return true;
        if (b.bookerName.toLowerCase().includes(search)) return true;
        if (b.bookerPhone.toLowerCase().includes(search)) return true;
        if (
          searchDigits.length >= 4 &&
          (b.bookerPhoneNormalized ?? normalizePhoneNumber(b.bookerPhone)).includes(
            searchDigits,
          )
        ) {
          return true;
        }
        if (b.memberCode && b.memberCode.toLowerCase().includes(search)) {
          return true;
        }
        return false;
      });
    } else {
      if (!args.date || !isValidDateKey(args.date)) {
        throw new ConvexError("Please provide a valid date (YYYY-MM-DD).");
      }
      rows = await ctx.db
        .query("bookings")
        .withIndex("by_date_and_startMinutes", (q) => q.eq("date", args.date!))
        .order("asc")
        .take(100);
    }

    let confirmed = 0;
    let paid = 0;
    let unpaid = 0;
    let checkedIn = 0;

    for (const b of rows) {
      if (isBlockingStatus(b.status)) {
        confirmed++;
        if (b.paymentStatus === "paid") paid++;
        else unpaid++;
        if (b.checkInStatus === "checked_in") checkedIn++;
      }
    }

    return {
      counts: {
        total: rows.length,
        confirmed,
        paid,
        unpaid,
        checkedIn,
      },
      bookings: rows.map((b) => ({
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
        checkInStatus: b.checkInStatus ?? "pending",
        receiptEmailSentAt: b.receiptEmailSentAt ?? null,
        createdByStaffId: b.createdByStaffId ?? null,
        createdAt: b.createdAt,
        cancelledAt: b.cancelledAt ?? null,
      })),
    };
  },
});

/**
 * Staff helper query listing approved members for the Walk-In / Phone Booking form.
 */
export const searchApprovedMembers = query({
  args: {},
  handler: async (ctx) => {
    await requireManagerOrAdmin(ctx);

    const members = await ctx.db
      .query("users")
      .withIndex("by_role_status", (q) =>
        q.eq("role", "member").eq("status", "approved"),
      )
      .take(100);

    return members
      .map((m) => ({
        _id: m._id,
        fullName: m.fullName,
        username: m.username,
        phoneNumber: m.phoneNumber,
        email: m.email,
        memberCode: m.memberCode,
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  },
});

/**
 * Public mutation to create a court reservation (guests or signed-in users).
 * Enforces:
 * - Server-derived identity & approved-member (Php 400/hr) vs guest (Php 450/hr) pricing
 * - Tiered advance window (14 days approved members, 7 days guests/unapproved)
 * - Rate limiting on public guest bookings
 * - Per-player/phone caps (max 2 active upcoming bookings, max 4 hrs/day)
 * - Active court blocks & atomic overlap protection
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
    let bookerPhoneNormalized: string;
    let bookerEmail: string | undefined;
    let memberCode: string | undefined;
    let pricingTier: "member" | "non-member";
    let ratePerHour: number;
    let isApprovedMember = false;

    if (userId) {
      const caller = await ctx.db.get(userId);
      if (!caller) {
        throw new ConvexError("Account record not found. Please sign in again.");
      }
      if (caller.role === "manager" || caller.role === "admin") {
        throw new ConvexError(
          "Managers and admins cannot self-book here. Use the Court Desk to record walk-in bookings or add court blocks.",
        );
      }
      bookerName = caller.fullName.trim();
      bookerPhone = caller.phoneNumber.trim();
      bookerPhoneNormalized = normalizePhoneNumber(bookerPhone);
      bookerEmail = caller.email.trim().toLowerCase() || undefined;

      if (bookerName.length < 2 || bookerPhone.length < 7) {
        throw new ConvexError(
          "Your account profile is incomplete. Please contact the court desk.",
        );
      }

      if (caller.status === "approved") {
        isApprovedMember = true;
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
        throw new ConvexError(
          "Please enter the player's full name (2–80 chars).",
        );
      }

      const cleanPhone = (args.guestPhone ?? "").trim();
      const normPhone = normalizePhoneNumber(cleanPhone);
      if (cleanPhone.length < 7 || cleanPhone.length > 25 || normPhone.length < 7) {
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
      bookerPhoneNormalized = normPhone;
      pricingTier = "non-member";
      ratePerHour = court.nonMemberHourlyRate;
    }

    // Tiered advance booking window (inclusive of today: 0..window-1 days ahead)
    const maxAdvanceDays = isApprovedMember
      ? MEMBER_ADVANCE_DAYS
      : GUEST_ADVANCE_DAYS;
    const daysAhead = diffDateKeys(manila.dateKey, args.date);
    if (daysAhead >= maxAdvanceDays) {
      throw new ConvexError(
        isApprovedMember
          ? `Approved members can book up to ${MEMBER_ADVANCE_DAYS} days in advance.`
          : `Non-members can book up to ${GUEST_ADVANCE_DAYS} days in advance. Sign in with an approved membership for ${MEMBER_ADVANCE_DAYS}-day priority access.`,
      );
    }

    // Rate limit public guest bookings
    if (!userId) {
      const globalLimit = await rateLimiter.limit(ctx, "guestBookingGlobal");
      if (!globalLimit.ok) {
        throw new ConvexError(
          "Booking traffic is busy right now. Please try again in a moment.",
        );
      }
      const phoneLimit = await rateLimiter.limit(ctx, "guestBookingByPhone", {
        key: bookerPhoneNormalized,
      });
      if (!phoneLimit.ok) {
        throw new ConvexError(
          "Too many booking attempts for this phone number. Please wait before trying again.",
        );
      }
    }

    // Anti-hoarding caps: max 2 active upcoming bookings & max 4 hrs/day per player/phone
    const playerBookings = userId
      ? await ctx.db
          .query("bookings")
          .withIndex("by_userId_and_date", (q) =>
            q.eq("userId", userId).gte("date", manila.dateKey),
          )
          .take(50)
      : await ctx.db
          .query("bookings")
          .withIndex("by_bookerPhoneNormalized_and_date", (q) =>
            q
              .eq("bookerPhoneNormalized", bookerPhoneNormalized)
              .gte("date", manila.dateKey),
          )
          .take(50);

    const activeUpcoming = playerBookings.filter(
      (b) =>
        isBlockingStatus(b.status) &&
        isBookingUpcoming(b.date, b.endMinutes, now),
    );

    if (activeUpcoming.length >= MAX_ACTIVE_BOOKINGS_PER_PLAYER) {
      throw new ConvexError(
        `You already have ${MAX_ACTIVE_BOOKINGS_PER_PLAYER} active upcoming bookings. Complete or cancel an existing reservation before booking another.`,
      );
    }

    const minutesOnTargetDate = activeUpcoming
      .filter((b) => b.date === args.date)
      .reduce((sum, b) => sum + b.durationMinutes, 0);

    if (
      minutesOnTargetDate + args.durationMinutes >
      MAX_DAILY_HOURS_PER_PLAYER * 60
    ) {
      throw new ConvexError(
        `Players can reserve at most ${MAX_DAILY_HOURS_PER_PLAYER} hours per day.`,
      );
    }

    // Check active court blocks (Open Play, Maintenance, Tournament, etc.)
    const blockingEvent = await findOverlappingCourtBlock(
      ctx,
      court.slug,
      args.date,
      args.startMinutes,
      endMinutes,
    );
    if (blockingEvent) {
      throw new ConvexError(
        `${court.name} is blocked for ${blockingEvent.title} during that hour.`,
      );
    }

    // Atomic overlap check against existing bookings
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
      bookerPhoneNormalized,
      bookerEmail,
      memberCode,
      pricingTier,
      ratePerHour,
      totalAmount,
      currency: "PHP",
      status: "confirmed",
      paymentStatus: "unpaid",
      paymentMethod: "pay_at_court",
      checkInStatus: "pending",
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
      checkInStatus: "pending" as const,
      bookerName,
      memberCode: memberCode ?? null,
      receiptEmailSentAt: null,
      createdAt: now,
    };
  },
});

/**
 * Staff mutation to book a court on behalf of a walk-in/Messenger guest
 * (Php 450/hr) or an existing approved member (Php 400/hr).
 * Exempt from player booking caps and rate limits; triggers Resend receipt
 * email automatically if created as confirmed + paid with an email address.
 */
export const createStaffBooking = mutation({
  args: {
    courtSlug: courtSlugValidator,
    date: v.string(),
    startMinutes: v.number(),
    durationMinutes: v.number(),
    customerKind: v.union(v.literal("guest"), v.literal("member")),
    memberUserId: v.optional(v.id("users")),
    customerName: v.optional(v.string()),
    customerPhone: v.optional(v.string()),
    customerEmail: v.optional(v.string()),
    paymentStatus: v.union(v.literal("unpaid"), v.literal("paid")),
    paymentMethod: v.optional(
      v.union(
        v.literal("pay_at_court"),
        v.literal("cash"),
        v.literal("gcash_desk"),
        v.literal("bank_transfer"),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const staff = await requireManagerOrAdmin(ctx);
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

    let linkedUserId = undefined;
    let bookerName: string;
    let bookerPhone: string;
    let bookerPhoneNormalized: string;
    let bookerEmail: string | undefined;
    let memberCode: string | undefined;
    let pricingTier: "member" | "non-member";
    let ratePerHour: number;

    if (args.customerKind === "member") {
      if (!args.memberUserId) {
        throw new ConvexError("Please select an approved club member.");
      }
      const member = await ctx.db.get(args.memberUserId);
      if (!member || member.status !== "approved") {
        throw new ConvexError(
          "Selected account is not an approved club member.",
        );
      }
      linkedUserId = member._id;
      bookerName = member.fullName.trim();
      bookerPhone = member.phoneNumber.trim();
      bookerPhoneNormalized = normalizePhoneNumber(bookerPhone);
      bookerEmail = member.email.trim().toLowerCase() || undefined;
      memberCode = member.memberCode;
      pricingTier = "member";
      ratePerHour = court.memberHourlyRate;
    } else {
      const cleanName = (args.customerName ?? "").trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new ConvexError("Please enter the customer's full name.");
      }
      const cleanPhone = (args.customerPhone ?? "").trim();
      const normPhone = normalizePhoneNumber(cleanPhone);
      if (cleanPhone.length < 7 || cleanPhone.length > 25 || normPhone.length < 7) {
        throw new ConvexError("Please enter a valid contact phone number.");
      }
      const rawEmail = (args.customerEmail ?? "").trim();
      if (rawEmail) {
        try {
          bookerEmail = normalizeEmail(rawEmail);
        } catch {
          throw new ConvexError("Please enter a valid email address.");
        }
      }
      bookerName = cleanName;
      bookerPhone = cleanPhone;
      bookerPhoneNormalized = normPhone;
      pricingTier = "non-member";
      ratePerHour = court.nonMemberHourlyRate;
    }

    const blockingEvent = await findOverlappingCourtBlock(
      ctx,
      court.slug,
      args.date,
      args.startMinutes,
      endMinutes,
    );
    if (blockingEvent) {
      throw new ConvexError(
        `${court.name} is blocked for ${blockingEvent.title} during that hour.`,
      );
    }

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
        "This slot overlaps an existing booking on the selected court.",
      );
    }

    const totalAmount = (args.durationMinutes / 60) * ratePerHour;
    const bookingCode = await generateUniqueBookingCode(ctx.db);
    const paymentMethod =
      args.paymentStatus === "paid"
        ? (args.paymentMethod && args.paymentMethod !== "pay_at_court"
            ? args.paymentMethod
            : "cash")
        : "pay_at_court";
    const paidAt = args.paymentStatus === "paid" ? now : undefined;

    const bookingId = await ctx.db.insert("bookings", {
      bookingCode,
      courtId: court._id,
      courtSlug: court.slug,
      courtName: court.name,
      date: args.date,
      startMinutes: args.startMinutes,
      endMinutes,
      durationMinutes: args.durationMinutes,
      userId: linkedUserId,
      bookerName,
      bookerPhone,
      bookerPhoneNormalized,
      bookerEmail,
      memberCode,
      pricingTier,
      ratePerHour,
      totalAmount,
      currency: "PHP",
      status: "confirmed",
      paymentStatus: args.paymentStatus,
      paymentMethod,
      paidAt,
      checkInStatus: "pending",
      createdByStaffId: staff._id,
      createdAt: now,
      updatedAt: now,
    });

    let receiptEmailSent = false;
    if (args.paymentStatus === "paid") {
      const emailRes = await sendBookingReceiptEmail(ctx, {
        _id: bookingId,
        bookingCode,
        courtName: court.name,
        date: args.date,
        startMinutes: args.startMinutes,
        endMinutes,
        durationMinutes: args.durationMinutes,
        bookerName,
        bookerEmail,
        memberCode,
        pricingTier,
        ratePerHour,
        totalAmount,
        status: "confirmed",
        paymentStatus: "paid",
        paymentMethod,
      });
      receiptEmailSent = emailRes.sent;
    }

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
      paymentStatus: args.paymentStatus,
      paymentMethod,
      bookerName,
      memberCode: memberCode ?? null,
      receiptEmailSent,
      createdAt: now,
    };
  },
});

/**
 * Staff mutation to mark a reservation Paid (Cash / GCash / Bank Transfer) or
 * Unpaid. Automatically sends the Resend receipt email once when transitioning
 * a confirmed booking to Paid (if an email address is on file).
 */
export const markBookingPayment = mutation({
  args: {
    bookingId: v.id("bookings"),
    paymentStatus: v.union(v.literal("paid"), v.literal("unpaid")),
    paymentMethod: v.optional(
      v.union(
        v.literal("cash"),
        v.literal("gcash_desk"),
        v.literal("bank_transfer"),
        v.literal("pay_at_court"),
      ),
    ),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    const booking = await ctx.db.get(args.bookingId);
    if (!booking) {
      throw new ConvexError("Booking not found.");
    }
    if (booking.status === "cancelled" || booking.status === "expired") {
      throw new ConvexError("Cannot update payment on an inactive booking.");
    }

    const now = Date.now();
    const nextMethod =
      args.paymentStatus === "paid"
        ? (args.paymentMethod && args.paymentMethod !== "pay_at_court"
            ? args.paymentMethod
            : "cash")
        : "pay_at_court";

    await ctx.db.patch(args.bookingId, {
      paymentStatus: args.paymentStatus,
      paymentMethod: nextMethod,
      paidAt: args.paymentStatus === "paid" ? now : undefined,
      updatedAt: now,
    });

    let receiptEmailSent = false;
    let receiptEmailReason: string | null = null;

    if (args.paymentStatus === "paid" && booking.status === "confirmed") {
      const res = await sendBookingReceiptEmail(ctx, {
        ...booking,
        paymentStatus: "paid",
        paymentMethod: nextMethod,
      });
      receiptEmailSent = res.sent;
      receiptEmailReason = res.reason ?? null;
    }

    return {
      ok: true,
      paymentStatus: args.paymentStatus,
      paymentMethod: nextMethod,
      receiptEmailSent,
      receiptEmailReason,
    };
  },
});

/**
 * Staff mutation to manually resend the Resend booking receipt email for a
 * confirmed and paid booking.
 */
export const resendBookingReceipt = mutation({
  args: {
    bookingId: v.id("bookings"),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    const booking = await ctx.db.get(args.bookingId);
    if (!booking) {
      throw new ConvexError("Booking not found.");
    }
    if (booking.status !== "confirmed" || booking.paymentStatus !== "paid") {
      throw new ConvexError(
        "Receipts can only be emailed for confirmed and paid bookings.",
      );
    }
    if (!booking.bookerEmail) {
      throw new ConvexError("This booking does not have an email address on file.");
    }

    const res = await sendBookingReceiptEmail(ctx, booking, { force: true });
    if (!res.sent) {
      if (res.reason === "not_configured") {
        throw new ConvexError(
          "Email receipts are not configured yet. Set RESEND_API_KEY in Convex environment variables.",
        );
      }
      throw new ConvexError("Unable to send receipt email right now.");
    }

    return { ok: true, emailId: res.emailId ?? null };
  },
});

/**
 * Staff mutation to record front-desk attendance (Checked In, No-Show, or Pending).
 */
export const updateCheckInStatus = mutation({
  args: {
    bookingId: v.id("bookings"),
    checkInStatus: bookingCheckInValidator,
  },
  handler: async (ctx, args) => {
    const staff = await requireManagerOrAdmin(ctx);

    const booking = await ctx.db.get(args.bookingId);
    if (!booking) {
      throw new ConvexError("Booking not found.");
    }
    if (booking.status === "cancelled" || booking.status === "expired") {
      throw new ConvexError("Cannot check in an inactive booking.");
    }

    const now = Date.now();
    await ctx.db.patch(args.bookingId, {
      checkInStatus: args.checkInStatus,
      checkedInAt: args.checkInStatus === "pending" ? undefined : now,
      checkedInBy: args.checkInStatus === "pending" ? undefined : staff._id,
      updatedAt: now,
    });

    return { ok: true, checkInStatus: args.checkInStatus };
  },
});

/**
 * Public read-only booking lookup for guests using their BK-XXXXXX reference
 * code and contact phone number. Rate-limited per booking code to prevent probing.
 */
export const lookupGuestBooking = mutation({
  args: {
    bookingCode: v.string(),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const cleanCode = args.bookingCode.trim().toUpperCase();
    const phoneNorm = normalizePhoneNumber(args.phoneNumber);

    if (!/^BK-[A-Z0-9]{6}$/.test(cleanCode)) {
      throw new ConvexError(
        "Please enter a valid booking reference (e.g. BK-7K3M9Q).",
      );
    }
    if (phoneNorm.length < 7) {
      throw new ConvexError("Please enter the phone number used when booking.");
    }

    const limit = await rateLimiter.limit(ctx, "guestLookupByCode", {
      key: cleanCode,
    });
    if (!limit.ok) {
      throw new ConvexError(
        "Too many lookup attempts for that reference code. Please wait a minute.",
      );
    }

    const booking = await ctx.db
      .query("bookings")
      .withIndex("by_bookingCode", (q) => q.eq("bookingCode", cleanCode))
      .unique();

    if (!booking) {
      throw new ConvexError(
        "No booking found matching that reference code and phone number.",
      );
    }

    const storedPhone =
      booking.bookerPhoneNormalized ??
      normalizePhoneNumber(booking.bookerPhone);
    if (storedPhone !== phoneNorm) {
      throw new ConvexError(
        "No booking found matching that reference code and phone number.",
      );
    }

    return {
      _id: booking._id,
      bookingCode: booking.bookingCode,
      courtSlug: booking.courtSlug,
      courtName: booking.courtName,
      date: booking.date,
      startMinutes: booking.startMinutes,
      endMinutes: booking.endMinutes,
      durationMinutes: booking.durationMinutes,
      bookerName: booking.bookerName,
      pricingTier: booking.pricingTier,
      ratePerHour: booking.ratePerHour,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      paymentMethod: booking.paymentMethod ?? null,
      checkInStatus: booking.checkInStatus ?? "pending",
      memberCode: booking.memberCode ?? null,
      receiptEmailSentAt: booking.receiptEmailSentAt ?? null,
      createdAt: booking.createdAt,
    };
  },
});

/**
 * Cancels an active reservation. Allowed for:
 * - Booking owner (signed-in user), at least 2 hours before start time (Manila UTC+8)
 * - Approved Manager or Admin (can override cutoff anytime)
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
    if (
      !isStaff &&
      !isCancellationAllowedForPlayer(booking.date, booking.startMinutes, now)
    ) {
      throw new ConvexError(
        "Bookings can only be cancelled at least 2 hours before start time. Please contact the court desk for assistance.",
      );
    }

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
