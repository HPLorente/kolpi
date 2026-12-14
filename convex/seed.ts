import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import {
  generateUniqueMemberCode,
  normalizeEmail,
  normalizeUsername,
} from "./lib/memberCode";

const MIN_PASSWORD_LENGTH = 10;

/**
 * CLI-only bootstrap helper to create the very first Admin account.
 * Run with:
 *   npx convex run seed:createInitialAdmin '{"fullName":"Court Admin","username":"admin","email":"admin@kolpi.club","phoneNumber":"09170000000","password":"CourtAdmin!2026"}'
 */
export const createInitialAdmin = internalMutation({
  args: {
    fullName: v.string(),
    username: v.string(),
    email: v.string(),
    phoneNumber: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const existingAdmin = await ctx.db
      .query("users")
      .withIndex("by_role_status", (q) =>
        q.eq("role", "admin").eq("status", "approved"),
      )
      .first();

    if (existingAdmin) {
      throw new ConvexError(
        "An approved admin already exists. Sign in as that admin to create more accounts.",
      );
    }

    const fullName = args.fullName.trim();
    const email = normalizeEmail(args.email);
    const { username, usernameLower } = normalizeUsername(args.username);
    const phoneNumber = args.phoneNumber.trim();

    const emailMatch = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (emailMatch) {
      throw new ConvexError("An account with this email already exists.");
    }

    const memberCode = await generateUniqueMemberCode(ctx.db);
    const now = Date.now();

    const userId = await ctx.db.insert("users", {
      fullName,
      username,
      usernameLower,
      email,
      phoneNumber,
      role: "admin",
      status: "approved",
      memberCode,
      approvedAt: now,
      createdAt: now,
    });

    const usernameResult = await ctx.runMutation(
      components.authUsername.public.setUsername,
      { userId, username: usernameLower },
    );
    if (!usernameResult.success) {
      throw new ConvexError(`Username error: ${usernameResult.userError.error}`);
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
      throw new ConvexError(`Password error: ${passwordResult.userError.error}`);
    }

    return {
      userId,
      memberCode,
      username,
      email,
      role: "admin" as const,
      status: "approved" as const,
    };
  },
});
