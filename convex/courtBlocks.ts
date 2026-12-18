import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { isValidDateKey, SLOT_STEP_MINUTES } from "./lib/bookingCode";
import {
  courtBlockReasonValidator,
  courtBlockScheduleTypeValidator,
  courtBlockTargetValidator,
} from "./schema";

const OPEN_MINUTES = 8 * 60; // 8:00 AM
const CLOSE_MINUTES = 23 * 60; // 11:00 PM
const MAX_COURT_BLOCKS = 100;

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

/**
 * Staff query listing all single-date and recurring weekly court blocks.
 */
export const listCourtBlocks = query({
  args: {},
  handler: async (ctx) => {
    await requireManagerOrAdmin(ctx);

    const blocks = await ctx.db
      .query("courtBlocks")
      .order("desc")
      .take(MAX_COURT_BLOCKS);

    return blocks.map((b) => ({
      _id: b._id,
      title: b.title,
      reason: b.reason,
      courtTarget: b.courtTarget,
      scheduleType: b.scheduleType,
      date: b.date ?? null,
      daysOfWeek: b.daysOfWeek ?? [],
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
      isActive: b.isActive,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    }));
  },
});

/**
 * Staff mutation to block Court 1, Court 2, or Both Courts for a single date
 * or recurring weekly schedule (e.g., Open Play, Maintenance, Tournament).
 */
export const createCourtBlock = mutation({
  args: {
    title: v.string(),
    reason: courtBlockReasonValidator,
    courtTarget: courtBlockTargetValidator,
    scheduleType: courtBlockScheduleTypeValidator,
    date: v.optional(v.string()),
    daysOfWeek: v.optional(v.array(v.number())),
    startMinutes: v.number(),
    endMinutes: v.number(),
  },
  handler: async (ctx, args) => {
    const staff = await requireManagerOrAdmin(ctx);

    const title = args.title.trim();
    if (title.length < 2 || title.length > 60) {
      throw new ConvexError("Block title must be between 2 and 60 characters.");
    }

    if (
      !Number.isInteger(args.startMinutes) ||
      !Number.isInteger(args.endMinutes) ||
      args.startMinutes % SLOT_STEP_MINUTES !== 0 ||
      args.endMinutes % SLOT_STEP_MINUTES !== 0
    ) {
      throw new ConvexError("Court blocks must start and end on whole hours.");
    }

    if (
      args.startMinutes < OPEN_MINUTES ||
      args.endMinutes > CLOSE_MINUTES ||
      args.endMinutes <= args.startMinutes
    ) {
      throw new ConvexError(
        "Court block hours must be within 8:00 AM – 11:00 PM with end time after start time.",
      );
    }

    let date: string | undefined;
    let daysOfWeek: number[] | undefined;

    if (args.scheduleType === "single") {
      if (!args.date || !isValidDateKey(args.date)) {
        throw new ConvexError("Please select a valid date for this block.");
      }
      date = args.date;
    } else {
      const rawDays = args.daysOfWeek ?? [];
      const uniqueDays = Array.from(new Set(rawDays))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        .sort((a, b) => a - b);
      if (uniqueDays.length === 0) {
        throw new ConvexError(
          "Please select at least one day of the week for a weekly block.",
        );
      }
      daysOfWeek = uniqueDays;
    }

    const existing = await ctx.db
      .query("courtBlocks")
      .take(MAX_COURT_BLOCKS);
    if (existing.length >= MAX_COURT_BLOCKS) {
      throw new ConvexError(
        `You can have at most ${MAX_COURT_BLOCKS} court blocks. Delete old blocks first.`,
      );
    }

    const now = Date.now();
    const blockId = await ctx.db.insert("courtBlocks", {
      title,
      reason: args.reason,
      courtTarget: args.courtTarget,
      scheduleType: args.scheduleType,
      date,
      daysOfWeek,
      startMinutes: args.startMinutes,
      endMinutes: args.endMinutes,
      isActive: true,
      createdBy: staff._id,
      createdAt: now,
      updatedAt: now,
    });

    return { blockId };
  },
});

export const toggleCourtBlock = mutation({
  args: {
    blockId: v.id("courtBlocks"),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);
    const block = await ctx.db.get(args.blockId);
    if (!block) {
      throw new ConvexError("Court block not found.");
    }
    const nextActive = !block.isActive;
    await ctx.db.patch(args.blockId, {
      isActive: nextActive,
      updatedAt: Date.now(),
    });
    return { ok: true, isActive: nextActive };
  },
});

export const deleteCourtBlock = mutation({
  args: {
    blockId: v.id("courtBlocks"),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);
    const block = await ctx.db.get(args.blockId);
    if (!block) {
      throw new ConvexError("Court block not found.");
    }
    await ctx.db.delete(args.blockId);
    return { ok: true };
  },
});
