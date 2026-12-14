import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  generateUniqueMemberCode,
  normalizeEmail,
  normalizeUsername,
} from "./lib/memberCode";

/**
 * Auth callback invoked automatically by Convex Auth when a new player
 * completes signUpWithUsernamePassword. Public sign-ups ALWAYS start as
 * role="member" and status="pending" with a server-generated unique memberCode.
 */
export const createUserFromAuth = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    const memberCode = await generateUniqueMemberCode(ctx.db);
    return await ctx.db.insert("users", {
      fullName: "",
      username: "",
      usernameLower: "",
      email: "",
      phoneNumber: "",
      role: "member",
      status: "pending",
      memberCode,
      createdAt: Date.now(),
    });
  },
});

/**
 * Checks whether a username and email are available before submitting
 * player self-registration.
 */
export const checkRegistrationAvailability = query({
  args: {
    username: v.string(),
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const emailLower = args.email.trim().toLowerCase();
    const usernameLower = args.username.trim().toLowerCase();

    const existingEmail = emailLower
      ? await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", emailLower))
          .unique()
      : null;

    const existingUsernameInDb = usernameLower
      ? await ctx.db
          .query("users")
          .withIndex("by_usernameLower", (q) =>
            q.eq("usernameLower", usernameLower),
          )
          .unique()
      : null;

    const existingUsernameInAuth = usernameLower
      ? await ctx.runQuery(components.authUsername.public.getUserIdByUsername, {
          username: usernameLower,
        })
      : null;

    return {
      emailTaken: existingEmail !== null,
      usernameTaken:
        existingUsernameInDb !== null || existingUsernameInAuth !== null,
    };
  },
});

/**
 * Saves the player's profile details immediately after signUpWithUsernamePassword.
 * Never allows changing role or status.
 */
export const completeRegistrationProfile = mutation({
  args: {
    fullName: v.string(),
    username: v.string(),
    email: v.string(),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new ConvexError("You must be signed in to complete registration.");
    }

    const user = await ctx.db.get(userId);
    if (!user) {
      throw new ConvexError("User record not found.");
    }

    const fullName = args.fullName.trim();
    if (fullName.length < 2) {
      throw new ConvexError("Please enter your full name.");
    }

    const email = normalizeEmail(args.email);
    const { username, usernameLower } = normalizeUsername(args.username);
    const phoneNumber = args.phoneNumber.trim();
    if (phoneNumber.length < 7) {
      throw new ConvexError("Please enter a valid phone number.");
    }

    const existingEmail = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existingEmail && existingEmail._id !== userId) {
      throw new ConvexError("An account with this email already exists.");
    }

    const existingUsername = await ctx.db
      .query("users")
      .withIndex("by_usernameLower", (q) =>
        q.eq("usernameLower", usernameLower),
      )
      .unique();
    if (existingUsername && existingUsername._id !== userId) {
      throw new ConvexError("That username is already taken.");
    }

    await ctx.db.patch(userId, {
      fullName,
      username,
      usernameLower,
      email,
      phoneNumber,
    });

    return { ok: true, memberCode: user.memberCode };
  },
});

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      return null;
    }
    return {
      _id: user._id,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      phoneNumber: user.phoneNumber,
      role: user.role,
      status: user.status,
      memberCode: user.memberCode,
      approvedAt: user.approvedAt,
      createdAt: user.createdAt,
    };
  },
});

/**
 * Resolves either a username or an email address to the account's username
 * so users can sign in with either one.
 */
export const resolveLoginUsername = query({
  args: { identifier: v.string() },
  handler: async (ctx, args) => {
    const trimmed = args.identifier.trim();
    if (!trimmed) {
      return null;
    }
    if (trimmed.includes("@")) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", trimmed.toLowerCase()))
        .unique();
      return user?.usernameLower ?? null;
    }
    return trimmed.toLowerCase();
  },
});
