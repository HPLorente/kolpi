import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation, mutation, query } from "./_generated/server";
import { benefitIconValidator } from "./schema";

const MAX_BENEFITS = 50;

export const STARTER_BENEFITS = [
  {
    title: "Member Court & Open-Play Rate",
    description:
      "Show your approved QR pass at the desk for discounted court rentals and open-play sessions.",
    badgeText: "Member Rate",
    icon: "percent" as const,
  },
  {
    title: "Free Paddle & Ball Rental",
    description:
      "Complimentary use of house paddles and pickleballs during your booked or open-play sessions.",
    badgeText: "Free Gear",
    icon: "sparkles" as const,
  },
  {
    title: "Loyalty Stamp Card",
    description:
      "Collect a desk stamp every session — complete 10 visits to unlock 1 free open-play session.",
    badgeText: "Play 10, Get 1 Free",
    icon: "award" as const,
  },
  {
    title: "Monthly Guest Pass",
    description:
      "Bring a friend once a month at the member rate to try out Kolpi Pickleball Club.",
    badgeText: "1x / Month",
    icon: "users" as const,
  },
];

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

function validateBenefitFields(input: {
  title: string;
  description: string;
  badgeText?: string;
}) {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 80) {
    throw new ConvexError("Benefit title must be between 2 and 80 characters.");
  }

  const description = input.description.trim();
  if (description.length < 5 || description.length > 240) {
    throw new ConvexError(
      "Benefit description must be between 5 and 240 characters.",
    );
  }

  const cleanedBadge = input.badgeText?.trim();
  if (cleanedBadge && cleanedBadge.length > 30) {
    throw new ConvexError("Badge text must be 30 characters or fewer.");
  }

  return {
    title,
    description,
    badgeText: cleanedBadge ? cleanedBadge : undefined,
  };
}

async function insertStarterBenefits(
  ctx: MutationCtx,
  createdBy?: Id<"users">,
) {
  const existing = await ctx.db
    .query("memberBenefits")
    .withIndex("by_sortOrder")
    .first();

  if (existing) {
    return { inserted: 0, alreadyPopulated: true };
  }

  const now = Date.now();
  for (let i = 0; i < STARTER_BENEFITS.length; i++) {
    const item = STARTER_BENEFITS[i];
    await ctx.db.insert("memberBenefits", {
      title: item.title,
      description: item.description,
      badgeText: item.badgeText,
      icon: item.icon,
      isActive: true,
      sortOrder: i,
      createdBy,
      createdAt: now,
      updatedAt: now,
    });
  }

  return { inserted: STARTER_BENEFITS.length, alreadyPopulated: false };
}

/**
 * Public query used on the Member Pass and Registration screens to display
 * currently active member perks in configured order.
 */
export const listActiveBenefits = query({
  args: {},
  handler: async (ctx) => {
    const benefits = await ctx.db
      .query("memberBenefits")
      .withIndex("by_isActive_and_sortOrder", (q) => q.eq("isActive", true))
      .order("asc")
      .take(MAX_BENEFITS);

    return benefits.map((b) => ({
      _id: b._id,
      title: b.title,
      description: b.description,
      badgeText: b.badgeText ?? null,
      icon: b.icon,
      sortOrder: b.sortOrder,
    }));
  },
});

/**
 * Staff query for Managers & Admins to view and manage all benefits (active and hidden).
 */
export const listAllBenefits = query({
  args: {},
  handler: async (ctx) => {
    await requireManagerOrAdmin(ctx);

    const benefits = await ctx.db
      .query("memberBenefits")
      .withIndex("by_sortOrder")
      .order("asc")
      .take(MAX_BENEFITS);

    let active = 0;
    let hidden = 0;
    for (const b of benefits) {
      if (b.isActive) active++;
      else hidden++;
    }

    return {
      counts: {
        total: benefits.length,
        active,
        hidden,
      },
      benefits: benefits.map((b) => ({
        _id: b._id,
        title: b.title,
        description: b.description,
        badgeText: b.badgeText ?? null,
        icon: b.icon,
        isActive: b.isActive,
        sortOrder: b.sortOrder,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
      })),
    };
  },
});

export const createBenefit = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    badgeText: v.optional(v.string()),
    icon: benefitIconValidator,
  },
  handler: async (ctx, args) => {
    const staff = await requireManagerOrAdmin(ctx);
    const validated = validateBenefitFields(args);

    const existing = await ctx.db
      .query("memberBenefits")
      .withIndex("by_sortOrder")
      .order("asc")
      .take(MAX_BENEFITS);

    if (existing.length >= MAX_BENEFITS) {
      throw new ConvexError(
        `You can have at most ${MAX_BENEFITS} benefits. Please remove an unused one first.`,
      );
    }

    const lastOrder =
      existing.length > 0 ? existing[existing.length - 1].sortOrder : -1;
    const now = Date.now();

    const benefitId = await ctx.db.insert("memberBenefits", {
      title: validated.title,
      description: validated.description,
      badgeText: validated.badgeText,
      icon: args.icon,
      isActive: true,
      sortOrder: lastOrder + 1,
      createdBy: staff._id,
      createdAt: now,
      updatedAt: now,
    });

    return { benefitId };
  },
});

export const updateBenefit = mutation({
  args: {
    benefitId: v.id("memberBenefits"),
    title: v.string(),
    description: v.string(),
    badgeText: v.optional(v.string()),
    icon: benefitIconValidator,
    isActive: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);
    const target = await ctx.db.get(args.benefitId);
    if (!target) {
      throw new ConvexError("Benefit not found.");
    }

    const validated = validateBenefitFields(args);

    await ctx.db.patch(args.benefitId, {
      title: validated.title,
      description: validated.description,
      badgeText: validated.badgeText,
      icon: args.icon,
      isActive: args.isActive,
      updatedAt: Date.now(),
    });

    return { ok: true };
  },
});

export const toggleBenefitActive = mutation({
  args: {
    benefitId: v.id("memberBenefits"),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);
    const target = await ctx.db.get(args.benefitId);
    if (!target) {
      throw new ConvexError("Benefit not found.");
    }

    const nextActive = !target.isActive;
    await ctx.db.patch(args.benefitId, {
      isActive: nextActive,
      updatedAt: Date.now(),
    });

    return { ok: true, isActive: nextActive };
  },
});

export const moveBenefitOrder = mutation({
  args: {
    benefitId: v.id("memberBenefits"),
    direction: v.union(v.literal("up"), v.literal("down")),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    const benefits = await ctx.db
      .query("memberBenefits")
      .withIndex("by_sortOrder")
      .order("asc")
      .take(MAX_BENEFITS);

    const index = benefits.findIndex((b) => b._id === args.benefitId);
    if (index === -1) {
      throw new ConvexError("Benefit not found.");
    }

    const swapIndex = args.direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= benefits.length) {
      return { ok: true };
    }

    const now = Date.now();
    // Normalize sortOrder across the list to guarantee clean sequential ordering
    const reordered = [...benefits];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, moved);

    for (let i = 0; i < reordered.length; i++) {
      const item = reordered[i];
      if (item.sortOrder !== i) {
        await ctx.db.patch(item._id, {
          sortOrder: i,
          updatedAt: now,
        });
      }
    }

    return { ok: true };
  },
});

export const deleteBenefit = mutation({
  args: {
    benefitId: v.id("memberBenefits"),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);
    const target = await ctx.db.get(args.benefitId);
    if (!target) {
      throw new ConvexError("Benefit not found.");
    }

    await ctx.db.delete(args.benefitId);
    return { ok: true };
  },
});

export const seedStarterBenefits = mutation({
  args: {},
  handler: async (ctx) => {
    const staff = await requireManagerOrAdmin(ctx);
    return await insertStarterBenefits(ctx, staff._id);
  },
});

/**
 * CLI bootstrap helper:
 *   npx convex run benefits:seedStarterBenefitsInternal '{}'
 */
export const seedStarterBenefitsInternal = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await insertStarterBenefits(ctx);
  },
});
