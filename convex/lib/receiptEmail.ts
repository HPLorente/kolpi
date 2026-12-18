import { Resend } from "@convex-dev/resend";
import { components } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { env, type MutationCtx } from "../_generated/server";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface ReceiptEmailBookingData {
  _id: Id<"bookings"> | string;
  bookingCode: string;
  courtName: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  bookerName: string;
  bookerEmail?: string;
  memberCode?: string;
  pricingTier: "member" | "non-member";
  ratePerHour: number;
  totalAmount: number;
  status: "pending_payment" | "confirmed" | "cancelled" | "expired";
  paymentStatus: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  paymentMethod?: string;
  receiptEmailSentAt?: number;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return `${WEEKDAYS[dt.getUTCDay()]}, ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;
}

function formatMinutes12h(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const hours24 = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, "0")} ${period}`;
}

function formatPaymentMethod(method?: string): string {
  switch (method) {
    case "cash":
      return "Cash (Court Desk)";
    case "gcash_desk":
      return "GCash (Court Desk)";
    case "bank_transfer":
      return "Bank Transfer";
    case "gcash":
      return "GCash";
    case "maya":
      return "Maya";
    case "card":
      return "Card";
    default:
      return "Paid";
  }
}

function formatPhp(amount: number): string {
  return `Php ${amount.toLocaleString("en-US")}`;
}

/**
 * Pure builder for the booking confirmation & payment receipt email.
 */
export function buildBookingReceiptEmail(booking: ReceiptEmailBookingData): {
  subject: string;
  html: string;
  text: string;
} {
  const dateLabel = formatDateLabel(booking.date);
  const timeRange = `${formatMinutes12h(booking.startMinutes)} - ${formatMinutes12h(booking.endMinutes)}`;
  const hours = booking.durationMinutes / 60;
  const durationLabel = hours === 1 ? "1 hour" : `${hours} hours`;
  const rateLabel =
    booking.pricingTier === "member"
      ? `Member Rate (${formatPhp(booking.ratePerHour)}/hr)`
      : `Non-Member Rate (${formatPhp(booking.ratePerHour)}/hr)`;
  const totalLabel = formatPhp(booking.totalAmount);
  const paymentLabel = formatPaymentMethod(booking.paymentMethod);

  const subject = `Kolpi Court Booking Receipt — ${booking.bookingCode} (${booking.courtName}, ${dateLabel})`;

  const textLines = [
    "KOLPI PICKLEBALL CLUB — BOOKING RECEIPT",
    "========================================",
    `Booking Reference: ${booking.bookingCode}`,
    `Status: Confirmed & Paid`,
    "",
    `Player: ${booking.bookerName}${booking.memberCode ? ` (${booking.memberCode})` : ""}`,
    `Court: ${booking.courtName}`,
    `Date: ${dateLabel}`,
    `Time: ${timeRange} (${durationLabel})`,
    `Rate: ${rateLabel}`,
    `Payment Method: ${paymentLabel}`,
    `Total Paid: ${totalLabel}`,
    "",
    "Please present your booking reference code at the court desk before play.",
    "Cancellations by players are allowed up to 2 hours before start time. For assistance, contact the Kolpi Court desk.",
  ];

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#065f46;padding:24px 28px;color:#ffffff;">
          <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;font-weight:700;">Kolpi Pickleball Club</p>
          <h1 style="margin:6px 0 0;font-size:22px;line-height:1.25;font-weight:700;">Booking Confirmed &amp; Paid</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:24px 28px;">
          <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:14px 16px;text-align:center;margin-bottom:20px;">
            <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#047857;font-weight:700;">Booking Reference</p>
            <p style="margin:4px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:800;color:#064e3b;letter-spacing:0.06em;">${escapeHtml(booking.bookingCode)}</p>
          </div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;border-collapse:collapse;">
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Player</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(booking.bookerName)}${booking.memberCode ? ` <span style="color:#047857;font-family:monospace;font-size:12px;">(${escapeHtml(booking.memberCode)})</span>` : ""}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Court</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(booking.courtName)}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Date</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(dateLabel)}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Time</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(timeRange)} (${escapeHtml(durationLabel)})</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Rate</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(rateLabel)}</td></tr>
            <tr><td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Payment</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(paymentLabel)}</td></tr>
            <tr><td style="padding:12px 0 0;font-weight:700;font-size:15px;">Total Paid</td><td style="padding:12px 0 0;text-align:right;font-weight:800;font-size:18px;color:#047857;">${escapeHtml(totalLabel)}</td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#64748b;">
            Present your booking reference <strong>${escapeHtml(booking.bookingCode)}</strong> at the court desk before play.
            Cancellations are allowed up to 2 hours before start time.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject,
    html,
    text: textLines.join("\n"),
  };
}

export interface SendReceiptResult {
  sent: boolean;
  reason?:
    | "not_confirmed_or_paid"
    | "no_email"
    | "already_sent"
    | "not_configured";
  emailId?: string;
}

/**
 * Enqueues a booking receipt email via @convex-dev/resend when a booking is
 * confirmed and paid. Safe to call directly inside mutations (atomic + durable).
 * Gracefully skips if RESEND_API_KEY is not configured in Convex env vars.
 */
export async function sendBookingReceiptEmail(
  ctx: MutationCtx,
  booking: ReceiptEmailBookingData & { _id: Id<"bookings"> },
  options?: {
    force?: boolean;
    env?: {
      RESEND_API_KEY?: string;
      RESEND_FROM_EMAIL?: string;
      RESEND_TEST_MODE?: string;
    };
  },
): Promise<SendReceiptResult> {
  if (booking.status !== "confirmed" || booking.paymentStatus !== "paid") {
    return { sent: false, reason: "not_confirmed_or_paid" };
  }

  const recipient = booking.bookerEmail?.trim();
  if (!recipient) {
    return { sent: false, reason: "no_email" };
  }

  if (booking.receiptEmailSentAt && !options?.force) {
    return { sent: false, reason: "already_sent" };
  }

  const apiKey = options?.env ? options.env.RESEND_API_KEY : env.RESEND_API_KEY;

  if (!apiKey || !apiKey.trim()) {
    return { sent: false, reason: "not_configured" };
  }

  const from =
    (options?.env
      ? options.env.RESEND_FROM_EMAIL
      : env.RESEND_FROM_EMAIL
    )?.trim() || "Kolpi Court <onboarding@resend.dev>";

  const testModeRaw = options?.env
    ? options.env.RESEND_TEST_MODE
    : env.RESEND_TEST_MODE;
  const testMode = testModeRaw === "true";

  const resend = new Resend(components.resend, {
    apiKey: apiKey.trim(),
    testMode,
  });

  const { subject, html, text } = buildBookingReceiptEmail(booking);

  const emailId = await resend.sendEmail(ctx, {
    from,
    to: recipient,
    subject,
    html,
    text,
    idempotencyKey: options?.force
      ? undefined
      : `booking-receipt:${booking._id}`,
  });

  const now = Date.now();
  await ctx.db.patch(booking._id, {
    receiptEmailId: String(emailId),
    receiptEmailSentAt: now,
    updatedAt: now,
  });

  return { sent: true, emailId: String(emailId) };
}
