import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";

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

export const listMembers = query({
  args: {
    statusFilter: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("all"),
    ),
  },
  handler: async (ctx, args) => {
    await requireManagerOrAdmin(ctx);

    const allMembers = await ctx.db
      .query("users")
      .withIndex("by_role_status", (q) => q.eq("role", "member"))
      .collect();

    const counts = {
      pending: 0,
      approved: 0,
      rejected: 0,
      all: allMembers.length,
    };

    for (const member of allMembers) {
      if (member.status === "pending") counts.pending++;
      else if (member.status === "approved") counts.approved++;
      else if (member.status === "rejected") counts.rejected++;
    }

    const filtered =
      args.statusFilter === "all"
        ? allMembers
        : allMembers.filter((m) => m.status === args.statusFilter);

    filtered.sort(
      (a, b) =>
        (b.createdAt ?? b._creationTime) - (a.createdAt ?? a._creationTime),
    );

    return {
      counts,
      members: filtered.map((m) => ({
        _id: m._id,
        fullName: m.fullName,
        username: m.username,
        email: m.email,
        phoneNumber: m.phoneNumber,
        status: m.status,
        memberCode: m.memberCode,
        createdAt: m.createdAt,
        approvedAt: m.approvedAt,
      })),
    };
  },
});

export const approveMember = mutation({
  args: { memberId: v.id("users") },
  handler: async (ctx, args) => {
    const manager = await requireManagerOrAdmin(ctx);
    const target = await ctx.db.get(args.memberId);

    if (!target) {
      throw new ConvexError("Member not found.");
    }
    if (target.role !== "member") {
      throw new ConvexError("Only member registrations can be approved here.");
    }

    await ctx.db.patch(args.memberId, {
      status: "approved",
      approvedBy: manager._id,
      approvedAt: Date.now(),
    });

    return { ok: true };
  },
});

export const rejectMember = mutation({
  args: { memberId: v.id("users") },
  handler: async (ctx, args) => {
    const manager = await requireManagerOrAdmin(ctx);
    const target = await ctx.db.get(args.memberId);

    if (!target) {
      throw new ConvexError("Member not found.");
    }
    if (target.role !== "member") {
      throw new ConvexError("Only member registrations can be updated here.");
    }

    await ctx.db.patch(args.memberId, {
      status: "rejected",
      approvedBy: manager._id,
      approvedAt: Date.now(),
    });

    return { ok: true };
  },
});
