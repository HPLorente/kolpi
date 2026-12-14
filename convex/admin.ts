import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import {
  generateUniqueMemberCode,
  normalizeEmail,
  normalizeUsername,
} from "./lib/memberCode";
import { userRoleValidator } from "./schema";

const MIN_PASSWORD_LENGTH = 10;

function formatPasswordError(
  error:
    | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
    | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
    | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
    | { error: "PASSWORD_TOO_COMMON" },
): string {
  switch (error.error) {
    case "PASSWORD_TOO_SHORT":
      return `Password must be at least ${error.minimumLength} characters long.`;
    case "PASSWORD_TOO_LONG":
      return `Password must be at most ${error.maximumLength} characters long.`;
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Password cannot start or end with spaces.";
    case "PASSWORD_TOO_COMMON":
      return "That password is too common. Please choose a stronger password.";
  }
}

export const listAllUsers = query({
  args: {
    roleFilter: v.union(
      v.literal("all"),
      v.literal("member"),
      v.literal("manager"),
      v.literal("admin"),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("You must be signed in.");
    }
    const caller = await ctx.db.get(userId);
    if (!caller || caller.role !== "admin" || caller.status !== "approved") {
      throw new ConvexError("Admin access is required.");
    }

    const users = await ctx.db.query("users").collect();
    const counts = {
      all: users.length,
      member: 0,
      manager: 0,
      admin: 0,
    };

    for (const u of users) {
      if (u.role === "member") counts.member++;
      else if (u.role === "manager") counts.manager++;
      else if (u.role === "admin") counts.admin++;
    }

    const filtered =
      args.roleFilter === "all"
        ? users
        : users.filter((u) => u.role === args.roleFilter);

    filtered.sort((a, b) => b.createdAt - a.createdAt);

    return {
      counts,
      users: filtered.map((u) => ({
        _id: u._id,
        fullName: u.fullName,
        username: u.username,
        email: u.email,
        phoneNumber: u.phoneNumber,
        role: u.role,
        status: u.status,
        memberCode: u.memberCode,
        createdAt: u.createdAt,
      })),
    };
  },
});

export const createUserAccount = mutation({
  args: {
    fullName: v.string(),
    username: v.string(),
    email: v.string(),
    phoneNumber: v.string(),
    password: v.string(),
    role: userRoleValidator,
  },
  handler: async (ctx, args) => {
    const adminId = await getAuthUserId(ctx);
    if (!adminId) {
      throw new ConvexError("You must be signed in.");
    }

    const caller = await ctx.db.get(adminId);
    if (!caller || caller.role !== "admin" || caller.status !== "approved") {
      throw new ConvexError("Admin access is required to create accounts.");
    }

    const fullName = args.fullName.trim();
    if (fullName.length < 2) {
      throw new ConvexError("Please enter the user's full name.");
    }

    const email = normalizeEmail(args.email);
    const { username, usernameLower } = normalizeUsername(args.username);
    const phoneNumber = args.phoneNumber.trim();
    if (phoneNumber.length < 7) {
      throw new ConvexError("Please enter a valid phone number.");
    }

    const emailMatch = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (emailMatch) {
      throw new ConvexError("An account with this email already exists.");
    }

    const usernameMatch = await ctx.db
      .query("users")
      .withIndex("by_usernameLower", (q) =>
        q.eq("usernameLower", usernameLower),
      )
      .unique();
    if (usernameMatch) {
      throw new ConvexError("That username is already taken.");
    }

    const memberCode = await generateUniqueMemberCode(ctx.db);
    const now = Date.now();

    const userId = await ctx.db.insert("users", {
      fullName,
      username,
      usernameLower,
      email,
      phoneNumber,
      role: args.role,
      status: "approved",
      memberCode,
      createdBy: adminId,
      approvedBy: adminId,
      approvedAt: now,
      createdAt: now,
    });

    const usernameResult = await ctx.runMutation(
      components.authUsername.public.setUsername,
      {
        userId,
        username: usernameLower,
      },
    );
    if (!usernameResult.success) {
      throw new ConvexError(
        usernameResult.userError.error === "USERNAME_TAKEN"
          ? "That username is already taken."
          : "Invalid username format.",
      );
    }

    const passwordResult = await ctx.runMutation(
      components.authPassword.public._internal_dangerous_setPassword,
      {
        userId,
        password: args.password,
        minimumLength: MIN_PASSWORD_LENGTH,
      },
    );
    if (!passwordResult.success) {
      throw new ConvexError(formatPasswordError(passwordResult.userError));
    }

    return {
      userId,
      memberCode,
      role: args.role,
      status: "approved" as const,
    };
  },
});
