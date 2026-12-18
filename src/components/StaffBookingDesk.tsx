import { useMutation, useQuery } from "convex/react";
import {
  Ban,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Mail,
  MailCheck,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Wallet,
} from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  BOOKING_DURATIONS,
  checkInStatusLabel,
  type CourtId,
  formatDurationHours,
  formatFullDateLabel,
  formatMinutesTo12Hour,
  formatPhp,
  formatTimeRange,
  MEMBER_HOURLY_RATE,
  NON_MEMBER_HOURLY_RATE,
  paymentStatusLabel,
  toLocalDateKey,
} from "../lib/booking";
import { extractErrorMessage } from "../lib/format";

type DeskTab = "reservations" | "walkin" | "blocks";
type ReservationFilter = "all" | "unpaid" | "paid" | "checked_in";

const START_HOURS = Array.from({ length: 15 }, (_, i) => (8 + i) * 60); // 8am..10pm
const END_HOURS = Array.from({ length: 15 }, (_, i) => (9 + i) * 60); // 9am..11pm
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const REASON_LABELS: Record<string, string> = {
  open_play: "Open Play",
  maintenance: "Maintenance",
  tournament: "Tournament",
  private_event: "Private Event",
};

export function StaffBookingDesk() {
  const [subTab, setSubTab] = useState<DeskTab>("reservations");
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  // --- Reservations tab state ---
  const [deskDate, setDeskDate] = useState(todayKey);
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState<ReservationFilter>("all");
  const [deskFeedback, setDeskFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  const deskData = useQuery(api.bookings.listDeskBookings, {
    date: deskDate,
    searchText: searchText.trim() || undefined,
  });

  const markPayment = useMutation(api.bookings.markBookingPayment);
  const updateCheckIn = useMutation(api.bookings.updateCheckInStatus);
  const resendReceipt = useMutation(api.bookings.resendBookingReceipt);
  const cancelBooking = useMutation(api.bookings.cancelBooking);

  // --- Walk-In tab state ---
  const approvedMembers = useQuery(
    api.bookings.searchApprovedMembers,
    subTab === "walkin" ? {} : "skip",
  );
  const createStaffBooking = useMutation(api.bookings.createStaffBooking);

  const [customerKind, setCustomerKind] = useState<"guest" | "member">("guest");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [walkInCourt, setWalkInCourt] = useState<CourtId>("court-1");
  const [walkInDate, setWalkInDate] = useState(todayKey);
  const [walkInStart, setWalkInStart] = useState<number>(14 * 60); // 2:00 PM
  const [walkInDuration, setWalkInDuration] = useState<number>(60);
  const [walkInPayOption, setWalkInPayOption] = useState<
    "unpaid" | "cash" | "gcash_desk"
  >("unpaid");
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);
  const [walkInFeedback, setWalkInFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // --- Court Blocks tab state ---
  const courtBlocks = useQuery(
    api.courtBlocks.listCourtBlocks,
    subTab === "blocks" ? {} : "skip",
  );
  const createCourtBlock = useMutation(api.courtBlocks.createCourtBlock);
  const toggleCourtBlock = useMutation(api.courtBlocks.toggleCourtBlock);
  const deleteCourtBlock = useMutation(api.courtBlocks.deleteCourtBlock);

  const [blockTitle, setBlockTitle] = useState("");
  const [blockReason, setBlockReason] = useState<
    "open_play" | "maintenance" | "tournament" | "private_event"
  >("open_play");
  const [blockTarget, setBlockTarget] = useState<"court-1" | "court-2" | "both">(
    "both",
  );
  const [blockSchedule, setBlockSchedule] = useState<"single" | "weekly">(
    "single",
  );
  const [blockDate, setBlockDate] = useState(todayKey);
  const [blockDays, setBlockDays] = useState<number[]>([2, 4]); // Tue, Thu
  const [blockStart, setBlockStart] = useState<number>(18 * 60); // 6 PM
  const [blockEnd, setBlockEnd] = useState<number>(21 * 60); // 9 PM
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [blockFeedback, setBlockFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const filteredBookings = useMemo(() => {
    const list = deskData?.bookings ?? [];
    if (filter === "all") return list;
    return list.filter((b) => {
      const isActive =
        b.status === "confirmed" || b.status === "pending_payment";
      if (!isActive) return false;
      if (filter === "paid") return b.paymentStatus === "paid";
      if (filter === "unpaid") return b.paymentStatus !== "paid";
      if (filter === "checked_in") return b.checkInStatus === "checked_in";
      return true;
    });
  }, [deskData, filter]);

  const filteredMembers = useMemo(() => {
    const list = approvedMembers ?? [];
    const q = memberSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.phoneNumber.toLowerCase().includes(q),
    );
  }, [approvedMembers, memberSearch]);

  const handleMarkPaid = async (
    bookingId: Id<"bookings">,
    method: "cash" | "gcash_desk",
  ) => {
    setDeskFeedback(null);
    setBusyBookingId(bookingId);
    try {
      const res = await markPayment({
        bookingId,
        paymentStatus: "paid",
        paymentMethod: method,
      });
      const emailNote = res.receiptEmailSent
        ? " Receipt email sent."
        : res.receiptEmailReason === "no_email"
          ? " (No email on file.)"
          : res.receiptEmailReason === "not_configured"
            ? " (Set RESEND_API_KEY in Convex env to enable email receipts.)"
            : "";
      setDeskFeedback({
        kind: "success",
        text: `Marked paid via ${method === "cash" ? "Cash" : "GCash"}.${emailNote}`,
      });
    } catch (err) {
      setDeskFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not update payment status."),
      });
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleMarkUnpaid = async (bookingId: Id<"bookings">) => {
    setDeskFeedback(null);
    setBusyBookingId(bookingId);
    try {
      await markPayment({
        bookingId,
        paymentStatus: "unpaid",
        paymentMethod: "pay_at_court",
      });
      setDeskFeedback({ kind: "success", text: "Payment reset to Pay at Court." });
    } catch (err) {
      setDeskFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not reset payment status."),
      });
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleCheckIn = async (
    bookingId: Id<"bookings">,
    nextStatus: "checked_in" | "no_show" | "pending",
  ) => {
    setDeskFeedback(null);
    setBusyBookingId(bookingId);
    try {
      await updateCheckIn({ bookingId, checkInStatus: nextStatus });
      setDeskFeedback({
        kind: "success",
        text: `Attendance updated to ${checkInStatusLabel(nextStatus)}.`,
      });
    } catch (err) {
      setDeskFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not update check-in status."),
      });
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleResendReceipt = async (bookingId: Id<"bookings">) => {
    setDeskFeedback(null);
    setBusyBookingId(bookingId);
    try {
      await resendReceipt({ bookingId });
      setDeskFeedback({
        kind: "success",
        text: "Receipt email queued via Resend.",
      });
    } catch (err) {
      setDeskFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not resend receipt email."),
      });
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleCancel = async (bookingId: Id<"bookings">) => {
    setDeskFeedback(null);
    setBusyBookingId(bookingId);
    try {
      const res = await cancelBooking({ bookingId });
      setDeskFeedback({
        kind: "success",
        text: `Booking ${res.bookingCode} cancelled and slot freed.`,
      });
    } catch (err) {
      setDeskFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not cancel booking."),
      });
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleWalkInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setWalkInFeedback(null);
    setWalkInSubmitting(true);
    try {
      const res = await createStaffBooking({
        courtSlug: walkInCourt,
        date: walkInDate,
        startMinutes: walkInStart,
        durationMinutes: walkInDuration,
        customerKind,
        memberUserId:
          customerKind === "member" && selectedMemberId
            ? (selectedMemberId as Id<"users">)
            : undefined,
        customerName:
          customerKind === "guest" ? customerName.trim() : undefined,
        customerPhone:
          customerKind === "guest" ? customerPhone.trim() : undefined,
        customerEmail:
          customerKind === "guest" && customerEmail.trim()
            ? customerEmail.trim()
            : undefined,
        paymentStatus: walkInPayOption === "unpaid" ? "unpaid" : "paid",
        paymentMethod:
          walkInPayOption === "unpaid" ? "pay_at_court" : walkInPayOption,
      });

      setWalkInFeedback({
        kind: "success",
        text: `Booked ${res.bookingCode} for ${res.bookerName} (${res.courtName}, ${formatPhp(res.totalAmount)}).${res.receiptEmailSent ? " Receipt email sent." : ""}`,
      });
      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
    } catch (err) {
      setWalkInFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not create walk-in booking."),
      });
    } finally {
      setWalkInSubmitting(false);
    }
  };

  const handleToggleWeekday = (day: number) => {
    setBlockDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
  };

  const handleBlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBlockFeedback(null);
    setBlockSubmitting(true);
    try {
      await createCourtBlock({
        title: blockTitle.trim(),
        reason: blockReason,
        courtTarget: blockTarget,
        scheduleType: blockSchedule,
        date: blockSchedule === "single" ? blockDate : undefined,
        daysOfWeek: blockSchedule === "weekly" ? blockDays : undefined,
        startMinutes: blockStart,
        endMinutes: blockEnd,
      });
      setBlockTitle("");
      setBlockFeedback({
        kind: "success",
        text: "Court block saved and immediately applied to the schedule.",
      });
    } catch (err) {
      setBlockFeedback({
        kind: "error",
        text: extractErrorMessage(err, "Could not create court block."),
      });
    } finally {
      setBlockSubmitting(false);
    }
  };

  const walkInRate =
    customerKind === "member" ? MEMBER_HOURLY_RATE : NON_MEMBER_HOURLY_RATE;
  const walkInTotal = (walkInDuration / 60) * walkInRate;

  return (
    <div className="space-y-5">
      {/* Staff Desk Sub-Navigation */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {(
          [
            {
              id: "reservations",
              label: "Reservations",
              icon: ClipboardList,
            },
            {
              id: "walkin",
              label: "Walk-In Booking",
              icon: UserPlus,
            },
            {
              id: "blocks",
              label: "Court Blocks",
              icon: Ban,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RESERVATIONS */}
      {subTab === "reservations" && (
        <div className="space-y-4">
          {deskFeedback && (
            <div
              role="status"
              className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                deskFeedback.kind === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {deskFeedback.text}
            </div>
          )}

          <div className="rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="desk-date"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Schedule Date
                </label>
                <input
                  id="desk-date"
                  type="date"
                  value={deskDate}
                  onChange={(e) => setDeskDate(e.target.value)}
                  disabled={searchText.trim().length > 0}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div className="sm:col-span-8">
                <label
                  htmlFor="desk-search"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Search Across Bookings
                </label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="desk-search"
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="BK-XXXXXX, player name, phone, or PB member ID..."
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
            </div>

            {/* Filter pills + counts */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "all", label: `All (${deskData?.counts.total ?? 0})` },
                  {
                    id: "unpaid",
                    label: `Unpaid (${deskData?.counts.unpaid ?? 0})`,
                  },
                  {
                    id: "paid",
                    label: `Paid (${deskData?.counts.paid ?? 0})`,
                  },
                  {
                    id: "checked_in",
                    label: `Checked In (${deskData?.counts.checkedIn ?? 0})`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    filter === pill.id
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Reservations List */}
          {deskData === undefined ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              Loading desk reservations...
            </div>
          ) : filteredBookings.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No matching reservations found
              {searchText.trim()
                ? ` for "${searchText.trim()}".`
                : ` for ${formatFullDateLabel(deskDate)}.`}
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredBookings.map((b) => {
                const isActive =
                  b.status === "confirmed" || b.status === "pending_payment";
                const isBusy = busyBookingId === b._id;
                return (
                  <li
                    key={b._id}
                    className={`rounded-3xl border bg-white p-4 shadow-sm ${
                      isActive
                        ? "border-slate-200/90"
                        : "border-slate-200/60 opacity-65"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            {b.courtName}
                          </span>
                          <span className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatTimeRange(b.startMinutes, b.endMinutes)}
                          </span>
                          <span className="text-xs text-slate-500">
                            · {formatFullDateLabel(b.date)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900">
                          {b.bookerName}{" "}
                          <span className="font-normal text-slate-500">
                            · {b.bookerPhone}
                          </span>
                        </p>
                        {b.bookerEmail && (
                          <p className="text-xs text-slate-500">
                            {b.bookerEmail}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="font-mono text-xs font-bold text-emerald-900">
                          {b.bookingCode}
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatPhp(b.totalAmount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {b.pricingTier === "member"
                            ? `Member${b.memberCode ? ` · ${b.memberCode}` : ""}`
                            : "Guest"}
                        </p>
                      </div>
                    </div>

                    {/* Status badges */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isActive
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {isActive ? "Confirmed" : "Cancelled"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          b.paymentStatus === "paid"
                            ? "bg-emerald-600 text-white"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {paymentStatusLabel(b.paymentStatus, b.paymentMethod)}
                      </span>
                      {isActive && b.checkInStatus !== "pending" && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            b.checkInStatus === "checked_in"
                              ? "bg-slate-900 text-white"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {checkInStatusLabel(b.checkInStatus)}
                        </span>
                      )}
                      {b.receiptEmailSentAt && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                          <MailCheck className="size-3" />
                          Receipt Emailed
                        </span>
                      )}
                    </div>

                    {/* Staff Actions */}
                    {isActive && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                        {b.paymentStatus !== "paid" ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkPaid(b._id, "cash")}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <Wallet className="size-3.5" />
                              Paid (Cash)
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleMarkPaid(b._id, "gcash_desk")
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-600 px-2.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
                            >
                              <Wallet className="size-3.5" />
                              Paid (GCash)
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkUnpaid(b._id)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              Mark Unpaid
                            </button>
                            {b.bookerEmail && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResendReceipt(b._id)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 disabled:opacity-50"
                              >
                                <Mail className="size-3.5" />
                                Resend Receipt
                              </button>
                            )}
                          </>
                        )}

                        {b.checkInStatus !== "checked_in" ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCheckIn(b._id, "checked_in")}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                          >
                            <UserCheck className="size-3.5 text-emerald-700" />
                            Check In
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCheckIn(b._id, "pending")}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            Undo Check-In
                          </button>
                        )}

                        {b.checkInStatus !== "no_show" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCheckIn(b._id, "no_show")}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-amber-200 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                          >
                            <UserX className="size-3.5" />
                            No-Show
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCancel(b._id)}
                          className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                          Cancel
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* TAB 2: WALK-IN / PHONE BOOKING */}
      {subTab === "walkin" && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Book on Behalf of Player
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Record walk-in or Messenger reservations without player booking caps.
          </p>

          {walkInFeedback && (
            <div
              role="status"
              className={`mt-4 flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
                walkInFeedback.kind === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {walkInFeedback.kind === "success" && (
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
              )}
              <span>{walkInFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleWalkInSubmit} className="mt-4 space-y-4">
            {/* Guest vs Approved Member */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCustomerKind("guest")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  customerKind === "guest"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <p className="font-bold">Walk-In Guest</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  {formatPhp(NON_MEMBER_HOURLY_RATE)}/hr
                </p>
              </button>
              <button
                type="button"
                onClick={() => setCustomerKind("member")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  customerKind === "member"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <p className="font-bold">Approved Member</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  {formatPhp(MEMBER_HOURLY_RATE)}/hr
                </p>
              </button>
            </div>

            {customerKind === "member" ? (
              <div className="space-y-2">
                <label
                  htmlFor="walkin-member-search"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Select Approved Member *
                </label>
                <input
                  id="walkin-member-search"
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Filter by name, @username, phone, or PB code..."
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                >
                  <option value="">Choose a member...</option>
                  {filteredMembers.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.fullName} (@{m.username} · {m.memberCode})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="walkin-name"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Customer Name *
                  </label>
                  <input
                    id="walkin-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="walkin-phone"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Phone Number *
                  </label>
                  <input
                    id="walkin-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0917 123 4567"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="walkin-email"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Email (Optional, for receipt)
                  </label>
                  <input
                    id="walkin-email"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="player@email.com"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>
            )}

            {/* Court, Date, Start, Duration */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label
                  htmlFor="walkin-court"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Court
                </label>
                <select
                  id="walkin-court"
                  value={walkInCourt}
                  onChange={(e) => setWalkInCourt(e.target.value as CourtId)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  <option value="court-1">Court 1</option>
                  <option value="court-2">Court 2</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="walkin-date"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Date
                </label>
                <input
                  id="walkin-date"
                  type="date"
                  min={todayKey}
                  value={walkInDate}
                  onChange={(e) => setWalkInDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="walkin-start"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Start Hour
                </label>
                <select
                  id="walkin-start"
                  value={walkInStart}
                  onChange={(e) => setWalkInStart(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  {START_HOURS.map((m) => (
                    <option key={m} value={m}>
                      {formatMinutesTo12Hour(m)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="walkin-duration"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Duration
                </label>
                <select
                  id="walkin-duration"
                  value={walkInDuration}
                  onChange={(e) => setWalkInDuration(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                >
                  {BOOKING_DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {formatDurationHours(d)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Payment Option */}
            <div>
              <span className="block text-xs font-semibold text-slate-600">
                Payment Collection
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "unpaid", label: "Pay Later" },
                    { id: "cash", label: "Paid (Cash)" },
                    { id: "gcash_desk", label: "Paid (GCash)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWalkInPayOption(opt.id)}
                    className={`h-9 rounded-xl border text-xs font-semibold transition ${
                      walkInPayOption === opt.id
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={walkInSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {walkInSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Creating Reservation...
                </>
              ) : (
                <>
                  <CalendarDays className="size-4" />
                  Save Walk-In Booking · {formatPhp(walkInTotal)}
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: COURT BLOCKS */}
      {subTab === "blocks" && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              Add Court Block
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Block hours for Open Play, tournaments, or maintenance on single
              dates or recurring weekly schedules.
            </p>

            {blockFeedback && (
              <div
                role="status"
                className={`mt-4 rounded-2xl border px-4 py-3 text-xs font-medium ${
                  blockFeedback.kind === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-800"
                }`}
              >
                {blockFeedback.text}
              </div>
            )}

            <form onSubmit={handleBlockSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="block-title"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Block Title *
                  </label>
                  <input
                    id="block-title"
                    type="text"
                    value={blockTitle}
                    onChange={(e) => setBlockTitle(e.target.value)}
                    placeholder="e.g. Evening Open Play or Court Maintenance"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="block-reason"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Reason
                  </label>
                  <select
                    id="block-reason"
                    value={blockReason}
                    onChange={(e) =>
                      setBlockReason(
                        e.target.value as
                          | "open_play"
                          | "maintenance"
                          | "tournament"
                          | "private_event",
                      )
                    }
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="open_play">Open Play</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="tournament">Tournament</option>
                    <option value="private_event">Private Event</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="block text-xs font-semibold text-slate-600">
                    Courts to Block
                  </span>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "court-1", label: "Court 1" },
                        { id: "court-2", label: "Court 2" },
                        { id: "both", label: "Both Courts" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBlockTarget(opt.id)}
                        className={`h-9 rounded-xl border text-xs font-semibold transition ${
                          blockTarget === opt.id
                            ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-600">
                    Schedule Type
                  </span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBlockSchedule("single")}
                      className={`h-9 rounded-xl border text-xs font-semibold transition ${
                        blockSchedule === "single"
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Single Date
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockSchedule("weekly")}
                      className={`h-9 rounded-xl border text-xs font-semibold transition ${
                        blockSchedule === "weekly"
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Weekly Recurring
                    </button>
                  </div>
                </div>
              </div>

              {blockSchedule === "single" ? (
                <div>
                  <label
                    htmlFor="block-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Date
                  </label>
                  <input
                    id="block-date"
                    type="date"
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 sm:max-w-xs"
                    required
                  />
                </div>
              ) : (
                <div>
                  <span className="block text-xs font-semibold text-slate-600">
                    Repeat Every
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {WEEKDAY_LABELS.map((label, dayIdx) => {
                      const active = blockDays.includes(dayIdx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => handleToggleWeekday(dayIdx)}
                          className={`h-9 min-w-11 rounded-xl border px-2.5 text-xs font-semibold transition ${
                            active
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                <div>
                  <label
                    htmlFor="block-start"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Start Time
                  </label>
                  <select
                    id="block-start"
                    value={blockStart}
                    onChange={(e) => setBlockStart(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {START_HOURS.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutesTo12Hour(m)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="block-end"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    End Time
                  </label>
                  <select
                    id="block-end"
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {END_HOURS.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutesTo12Hour(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={blockSubmitting}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {blockSubmitting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
                Add Court Block
              </button>
            </form>
          </div>

          {/* Existing Court Blocks */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">
              Configured Court Blocks
            </h3>
            {courtBlocks === undefined ? (
              <p className="mt-3 text-xs text-slate-400">Loading blocks...</p>
            ) : courtBlocks.length === 0 ? (
              <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                No court blocks configured yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {courtBlocks.map((b) => (
                  <li
                    key={b._id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                      b.isActive
                        ? "border-indigo-100 bg-indigo-50/40"
                        : "border-slate-100 bg-slate-50/70 opacity-65"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">
                          {b.title}
                        </span>
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          {REASON_LABELS[b.reason] ?? b.reason}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                          {b.courtTarget === "both"
                            ? "Both Courts"
                            : b.courtTarget === "court-1"
                              ? "Court 1"
                              : "Court 2"}
                        </span>
                        {!b.isActive && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {b.scheduleType === "single" && b.date
                          ? formatFullDateLabel(b.date)
                          : `Every ${b.daysOfWeek.map((d) => WEEKDAY_LABELS[d]).join(", ")}`}{" "}
                        ·{" "}
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatTimeRange(b.startMinutes, b.endMinutes)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleCourtBlock({ blockId: b._id })}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {b.isActive ? (
                          <>
                            <PauseCircle className="size-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <PlayCircle className="size-3.5 text-emerald-700" />
                            Resume
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCourtBlock({ blockId: b._id })}
                        aria-label={`Delete block ${b.title}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
