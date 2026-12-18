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

export const courtSlugValidator = v.union(
  v.literal("court-1"),
  v.literal("court-2"),
);

export const bookingPricingTierValidator = v.union(
  v.literal("member"),
  v.literal("non-member"),
);

export const bookingStatusValidator = v.union(
  v.literal("pending_payment"),
  v.literal("confirmed"),
  v.literal("cancelled"),
  v.literal("expired"),
);

export const paymentStatusValidator = v.union(
  v.literal("unpaid"),
  v.literal("pending"),
  v.literal("paid"),
  v.literal("failed"),
  v.literal("refunded"),
);

export const bookingCheckInValidator = v.union(
  v.literal("pending"),
  v.literal("checked_in"),
  v.literal("no_show"),
);

export const courtBlockReasonValidator = v.union(
  v.literal("open_play"),
  v.literal("maintenance"),
  v.literal("tournament"),
  v.literal("private_event"),
);

export const courtBlockTargetValidator = v.union(
  v.literal("court-1"),
  v.literal("court-2"),
  v.literal("both"),
);

export const courtBlockScheduleTypeValidator = v.union(
  v.literal("single"),
  v.literal("weekly"),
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

  courts: defineTable({
    slug: courtSlugValidator,
    name: v.string(),
    subtitle: v.string(),
    surface: v.string(),
    openMinutes: v.number(), // 480 (8:00 AM)
    closeMinutes: v.number(), // 1380 (11:00 PM)
    memberHourlyRate: v.number(), // 400 PHP
    nonMemberHourlyRate: v.number(), // 450 PHP
    isActive: v.boolean(),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_isActive_and_sortOrder", ["isActive", "sortOrder"]),

  bookings: defineTable({
    bookingCode: v.string(), // Unique ref e.g. "BK-7K3M9Q"
    courtId: v.id("courts"),
    courtSlug: courtSlugValidator,
    courtName: v.string(),
    date: v.string(), // YYYY-MM-DD (Asia/Manila UTC+8)
    startMinutes: v.number(), // 480..1320 (multiple of 60)
    endMinutes: v.number(), // 540..1380 (multiple of 60)
    durationMinutes: v.number(), // 60 | 120 | 180 | 240
    userId: v.optional(v.id("users")),
    bookerName: v.string(),
    bookerPhone: v.string(),
    bookerPhoneNormalized: v.optional(v.string()),
    bookerEmail: v.optional(v.string()),
    memberCode: v.optional(v.string()),
    pricingTier: bookingPricingTierValidator,
    ratePerHour: v.number(),
    totalAmount: v.number(),
    currency: v.literal("PHP"),
    status: bookingStatusValidator,
    paymentStatus: paymentStatusValidator,
    paymentMethod: v.optional(v.string()),
    paymentProvider: v.optional(v.string()),
    paymentReference: v.optional(v.string()),
    holdExpiresAt: v.optional(v.number()),
    paidAt: v.optional(v.number()),
    checkInStatus: v.optional(bookingCheckInValidator),
    checkedInAt: v.optional(v.number()),
    checkedInBy: v.optional(v.id("users")),
    createdByStaffId: v.optional(v.id("users")),
    receiptEmailId: v.optional(v.string()),
    receiptEmailSentAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    cancelledBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_bookingCode", ["bookingCode"])
    .index("by_courtId_and_date", ["courtId", "date"])
    .index("by_date_and_startMinutes", ["date", "startMinutes"])
    .index("by_userId_and_date", ["userId", "date"])
    .index("by_bookerPhoneNormalized_and_date", [
      "bookerPhoneNormalized",
      "date",
    ])
    .index("by_status_and_date", ["status", "date"]),

  courtBlocks: defineTable({
    title: v.string(),
    reason: courtBlockReasonValidator,
    courtTarget: courtBlockTargetValidator,
    scheduleType: courtBlockScheduleTypeValidator,
    date: v.optional(v.string()), // YYYY-MM-DD for scheduleType="single"
    daysOfWeek: v.optional(v.array(v.number())), // 0=Sun..6=Sat for scheduleType="weekly"
    startMinutes: v.number(), // 480..1320 (multiple of 60)
    endMinutes: v.number(), // 540..1380 (multiple of 60)
    isActive: v.boolean(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_isActive_and_scheduleType", ["isActive", "scheduleType"])
    .index("by_date", ["date"]),
});
