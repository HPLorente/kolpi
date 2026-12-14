import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const userRoleValidator = v.union(
  v.literal("member"),
  v.literal("manager"),
  v.literal("admin"),
);

export const userStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
);

export const benefitIconValidator = v.union(
  v.literal("percent"),
  v.literal("sparkles"),
  v.literal("award"),
  v.literal("users"),
  v.literal("gift"),
  v.literal("clock"),
);

export default defineSchema({
  users: defineTable({
    fullName: v.string(),
    username: v.string(),
    usernameLower: v.string(),
    email: v.string(),
    phoneNumber: v.string(),
    role: userRoleValidator,
    status: userStatusValidator,
    memberCode: v.string(), // Unique ID e.g. "PB-7K3M9Q"
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.number()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_usernameLower", ["usernameLower"])
    .index("by_memberCode", ["memberCode"])
    .index("by_role_status", ["role", "status"]),

  memberBenefits: defineTable({
    title: v.string(),
    description: v.string(),
    badgeText: v.optional(v.string()),
    icon: benefitIconValidator,
    isActive: v.boolean(),
    sortOrder: v.number(),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_sortOrder", ["sortOrder"])
    .index("by_isActive_and_sortOrder", ["isActive", "sortOrder"]),
});
