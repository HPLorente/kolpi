import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  LogIn,
  MapPin,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AppShell } from "../components/AppShell";
import SlotPicker, {
  type SelectedSlot,
} from "../components/kokonutui/slot-picker";
import {
  type AvailabilitySlot,
  BOOKING_DURATIONS,
  BOOKING_WINDOW_DAYS,
  type BookingReceipt,
  buildSlotDaysForCourt,
  calculateTotalPrice,
  countAvailableHours,
  type CourtId,
  type CourtInfo,
  DEFAULT_COURTS,
  formatDurationHours,
  formatFullDateLabel,
  formatPhp,
  formatTimeRange,
  getCourtBySlug,
  getUpcomingDateKeys,
  loadGuestSessionReceipts,
  resolvePricing,
  saveGuestSessionReceipts,
} from "../lib/booking";
import { extractErrorMessage } from "../lib/format";

function paymentStatusLabel(paymentStatus: string): string {
  switch (paymentStatus) {
    case "paid":
      return "Paid";
    case "pending":
      return "Payment Pending";
    case "refunded":
      return "Refunded";
    case "failed":
      return "Payment Failed";
    default:
      return "Pay at Court";
  }
}

export function BookingPage() {
  const { isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  const isApprovedStaff = Boolean(
    currentUser &&
    currentUser.status === "approved" &&
    (currentUser.role === "manager" || currentUser.role === "admin"),
  );

  const [now] = useState<Date>(() => new Date());
  const dateKeys = useMemo(
    () => getUpcomingDateKeys(BOOKING_WINDOW_DAYS, now),
    [now],
  );
  const startDate = dateKeys[0];
  const endDate = dateKeys[dateKeys.length - 1];

  // Live Convex subscriptions
  const courtsQuery = useQuery(api.bookings.listCourts);
  const availabilityQuery = useQuery(api.bookings.listAvailability, {
    startDate,
    endDate,
  });
  const myBookingsQuery = useQuery(
    api.bookings.listMyBookings,
    isAuthenticated ? {} : "skip",
  );

  const [selectedCourt, setSelectedCourt] = useState<CourtId>("court-1");
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const initialDays = buildSlotDaysForCourt(
      "court-1",
      [],
      now,
      BOOKING_WINDOW_DAYS,
    );
    const firstWithOpen = initialDays.find((d) => countAvailableHours(d) > 0);
    return firstWithOpen?.date ?? startDate;
  });

  const staffDayBookingsQuery = useQuery(
    api.bookings.listBookingsByDate,
    isApprovedStaff ? { date: selectedDate } : "skip",
  );

  const createBooking = useMutation(api.bookings.createBooking);
  const cancelBooking = useMutation(api.bookings.cancelBooking);

  const [selectedSlot, setSelectedSlot] = useState<SelectedSlot | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [lastBooking, setLastBooking] = useState<BookingReceipt | null>(null);
  const [guestReceipts, setGuestReceipts] = useState<BookingReceipt[]>(() =>
    loadGuestSessionReceipts(),
  );
  const [scheduleScope, setScheduleScope] = useState<"court" | "all">("court");

  const confirmPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saveGuestSessionReceipts(guestReceipts);
  }, [guestReceipts]);

  const courts: readonly CourtInfo[] = useMemo(() => {
    if (!courtsQuery || courtsQuery.length === 0) {
      return DEFAULT_COURTS;
    }
    return courtsQuery.map((c) => ({
      slug: c.slug,
      name: c.name,
      subtitle: c.subtitle,
      surface: c.surface,
      openMinutes: c.openMinutes,
      closeMinutes: c.closeMinutes,
      memberHourlyRate: c.memberHourlyRate,
      nonMemberHourlyRate: c.nonMemberHourlyRate,
    }));
  }, [courtsQuery]);

  // Enhance availability labels with player first names only for approved staff on selectedDate
  const availabilitySlots: AvailabilitySlot[] = useMemo(() => {
    const base = availabilityQuery ?? [];
    const staffMap = new Map<string, string>();
    if (isApprovedStaff && staffDayBookingsQuery) {
      for (const b of staffDayBookingsQuery) {
        if (b.status === "confirmed" || b.status === "pending_payment") {
          const first = b.bookerName.split(" ")[0] || b.bookerName;
          staffMap.set(b._id, `Booked · ${first}`);
        }
      }
    }

    return base.map((slot) => ({
      _id: slot._id,
      courtSlug: slot.courtSlug,
      date: slot.date,
      startMinutes: slot.startMinutes,
      endMinutes: slot.endMinutes,
      status:
        slot.status === "pending_payment" ? "pending_payment" : "confirmed",
      isOwnBooking: slot.isOwnBooking,
      label: staffMap.get(slot._id),
    }));
  }, [availabilityQuery, isApprovedStaff, staffDayBookingsQuery]);

  const activeCourtInfo = getCourtBySlug(courts, selectedCourt);

  const daysByCourt = useMemo(() => {
    const c1 = getCourtBySlug(courts, "court-1");
    const c2 = getCourtBySlug(courts, "court-2");
    return {
      "court-1": buildSlotDaysForCourt(
        "court-1",
        availabilitySlots,
        now,
        BOOKING_WINDOW_DAYS,
        { openMinutes: c1.openMinutes, closeMinutes: c1.closeMinutes },
      ),
      "court-2": buildSlotDaysForCourt(
        "court-2",
        availabilitySlots,
        now,
        BOOKING_WINDOW_DAYS,
        { openMinutes: c2.openMinutes, closeMinutes: c2.closeMinutes },
      ),
    };
  }, [availabilitySlots, courts, now]);

  const pricing = useMemo(
    () =>
      resolvePricing(currentUser, {
        memberHourlyRate: activeCourtInfo.memberHourlyRate,
        nonMemberHourlyRate: activeCourtInfo.nonMemberHourlyRate,
      }),
    [
      activeCourtInfo.memberHourlyRate,
      activeCourtInfo.nonMemberHourlyRate,
      currentUser,
    ],
  );

  const activeCourtDays = daysByCourt[selectedCourt];
  const loadingAvailability = availabilityQuery === undefined;

  const handleCourtSwitch = (courtSlug: CourtId) => {
    if (courtSlug === selectedCourt) return;
    setSelectedCourt(courtSlug);
    setSelectedSlot(null);
    setFormError(null);
  };

  const handleSlotBookClick = (slot: SelectedSlot) => {
    setSelectedSlot(slot);
    setFormError(null);
    confirmPanelRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const handleConfirmSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedSlot) {
      setFormError(
        "Please pick an hourly time slot on the court schedule first.",
      );
      return;
    }

    if (!currentUser) {
      if (guestName.trim().length < 2) {
        setFormError("Please enter the player's full name.");
        return;
      }
      if (guestPhone.trim().length < 7) {
        setFormError("Please enter a valid contact phone number.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const receipt = await createBooking({
        courtSlug: selectedCourt,
        date: selectedSlot.date,
        startMinutes: selectedSlot.start,
        durationMinutes: selectedSlot.minutes,
        guestName: currentUser ? undefined : guestName.trim(),
        guestPhone: currentUser ? undefined : guestPhone.trim(),
        guestEmail:
          currentUser || !guestEmail.trim() ? undefined : guestEmail.trim(),
      });

      const typedReceipt: BookingReceipt = {
        ...receipt,
        _id: receipt._id,
        courtSlug: receipt.courtSlug,
      };

      setLastBooking(typedReceipt);
      setSelectedSlot(null);
      setFormError(null);

      if (!currentUser) {
        setGuestReceipts((prev) => [typedReceipt, ...prev]);
        setGuestName("");
        setGuestPhone("");
        setGuestEmail("");
      }
    } catch (err) {
      setFormError(
        extractErrorMessage(
          err,
          "Unable to complete booking. Please try again.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: Id<"bookings">) => {
    setActionError(null);
    setCancellingId(bookingId);
    try {
      await cancelBooking({ bookingId });
      if (lastBooking?._id === bookingId) {
        setLastBooking(null);
      }
    } catch (err) {
      setActionError(
        extractErrorMessage(err, "Unable to cancel booking right now."),
      );
    } finally {
      setCancellingId(null);
    }
  };

  const staffScheduleList = useMemo(() => {
    if (!staffDayBookingsQuery) return [];
    return staffDayBookingsQuery.filter(
      (b) => scheduleScope === "all" || b.courtSlug === selectedCourt,
    );
  }, [scheduleScope, selectedCourt, staffDayBookingsQuery]);

  const myActiveBookings = useMemo(() => {
    if (!myBookingsQuery) return [];
    return myBookingsQuery.filter(
      (b) => b.status === "confirmed" || b.status === "pending_payment",
    );
  }, [myBookingsQuery]);

  const guestReceiptsForDay = useMemo(() => {
    return guestReceipts.filter(
      (b) =>
        b.date === selectedDate &&
        (scheduleScope === "all" || b.courtSlug === selectedCourt),
    );
  }, [guestReceipts, scheduleScope, selectedCourt, selectedDate]);

  const selectedTotal = selectedSlot
    ? calculateTotalPrice(selectedSlot.minutes, pricing.ratePerHour)
    : null;

  const content = (
    <div className="space-y-6">
      {/* Pricing & Member Status Banner */}
      {pricing.status === "approved" && currentUser ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <BadgeCheck className="size-5" aria-hidden />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-emerald-950">
                  Member Rate Active —{" "}
                  {formatPhp(activeCourtInfo.memberHourlyRate)}/hr
                </p>
                <span className="rounded-full bg-emerald-600/15 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  Save {formatPhp(pricing.savingsPerHour)}/hr
                </span>
              </div>
              <p className="mt-0.5 text-xs text-emerald-800/90">
                Booking as{" "}
                <span className="font-semibold">{currentUser.fullName}</span> (
                {currentUser.memberCode}). Standard non-member rate is{" "}
                {formatPhp(activeCourtInfo.nonMemberHourlyRate)}/hr.
              </p>
            </div>
          </div>
          <Link
            to="/card"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-emerald-300 bg-white px-3.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100/60"
          >
            View My Pass
          </Link>
        </div>
      ) : pricing.status === "pending" || pricing.status === "rejected" ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
              <ShieldAlert className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-bold text-amber-950">
                Standard Rate Applied —{" "}
                {formatPhp(activeCourtInfo.nonMemberHourlyRate)}/hr
              </p>
              <p className="mt-0.5 text-xs text-amber-900/85">
                {pricing.status === "pending"
                  ? `Your membership is currently pending approval. The ${formatPhp(activeCourtInfo.memberHourlyRate)}/hr member rate unlocks automatically once a court manager approves your pass.`
                  : `Your membership pass is not currently active. Standard ${formatPhp(activeCourtInfo.nonMemberHourlyRate)}/hr court rates apply.`}
              </p>
            </div>
          </div>
          <Link
            to="/card"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100/60"
          >
            Check Pass Status
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Guest Rate: {formatPhp(activeCourtInfo.nonMemberHourlyRate)}/hr
                · Members:{" "}
                <span className="text-emerald-700">
                  {formatPhp(activeCourtInfo.memberHourlyRate)}/hr
                </span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Book directly as a guest, or sign in with your approved club
                account to unlock the{" "}
                {formatPhp(activeCourtInfo.memberHourlyRate)}/hr member rate.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/login?next=/book"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800"
            >
              <LogIn className="size-3.5" />
              Member Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <UserPlus className="size-3.5" />
              Join
            </Link>
          </div>
        </div>
      )}

      {/* Confirmation Receipt Banner */}
      {lastBooking && (
        <div
          role="status"
          className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <CheckCircle2 className="size-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-emerald-950">
                    Court Reserved!
                  </h2>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-800">
                    {lastBooking.bookingCode}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {paymentStatusLabel(lastBooking.paymentStatus)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  <span className="font-semibold">{lastBooking.courtName}</span>{" "}
                  · {formatFullDateLabel(lastBooking.date)} ·{" "}
                  <span className="font-semibold">
                    {formatTimeRange(
                      lastBooking.startMinutes,
                      lastBooking.endMinutes,
                    )}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Booked for{" "}
                  <span className="font-semibold text-slate-700">
                    {lastBooking.bookerName}
                  </span>{" "}
                  (
                  {lastBooking.pricingTier === "member"
                    ? `Member · ${formatPhp(lastBooking.ratePerHour)}/hr`
                    : `Non-Member · ${formatPhp(lastBooking.ratePerHour)}/hr`}
                  ) · Total:{" "}
                  <span className="font-bold text-emerald-800">
                    {formatPhp(lastBooking.totalAmount)}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastBooking(null)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Two-Column Booking Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Court Selector + Kokonut UI SlotPicker */}
        <div className="space-y-4 lg:col-span-7">
          {/* Step 1: Select Court */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Choose Court
              </span>
              <span className="text-xs text-slate-500">
                Open daily 8:00 AM – 11:00 PM
              </span>
            </div>
            <div
              className="grid grid-cols-2 gap-3"
              role="radiogroup"
              aria-label="Select pickleball court"
            >
              {courts.map((court) => {
                const isSelected = selectedCourt === court.slug;
                const dayData = daysByCourt[court.slug].find(
                  (d) => d.date === selectedDate,
                );
                const openHours = dayData ? countAvailableHours(dayData) : 0;

                return (
                  <button
                    key={court.slug}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleCourtSwitch(court.slug)}
                    className={`group relative flex flex-col items-start rounded-2xl border p-4 text-left transition ${isSelected
                        ? "border-emerald-600 bg-emerald-50/70 shadow-sm ring-1 ring-emerald-600/20"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                      }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-bold ${isSelected ? "text-emerald-950" : "text-slate-900"
                          }`}
                      >
                        <MapPin
                          className={`size-4 ${isSelected ? "text-emerald-600" : "text-slate-400"
                            }`}
                        />
                        {court.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${loadingAvailability
                            ? "bg-slate-100 text-slate-400"
                            : openHours > 0
                              ? isSelected
                                ? "bg-emerald-600 text-white"
                                : "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                      >
                        {loadingAvailability
                          ? "Syncing..."
                          : openHours > 0
                            ? `${openHours}h open`
                            : "Full"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {court.surface}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Kokonut UI Hourly Slot Picker */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Pick Date, Duration &amp; Hourly Slot
              </span>
              <span className="text-xs text-slate-500">
                {loadingAvailability ? "Loading live slots..." : "Click or drag on rail"}
              </span>
            </div>
            <SlotPicker
              key={selectedCourt}
              court={{
                name: activeCourtInfo.name,
                subtitle: "8:00 AM – 11:00 PM · 1-hour slots",
              }}
              days={activeCourtDays}
              durations={[...BOOKING_DURATIONS]}
              ratePerHour={pricing.ratePerHour}
              selectedDate={selectedDate}
              onDateChange={(date) => {
                setSelectedDate(date);
                setSelectedSlot(null);
                setFormError(null);
              }}
              onSelectSlot={(slot) => {
                setSelectedSlot(slot);
                setFormError(null);
              }}
              onBook={handleSlotBookClick}
              confirmLabel="Review & Book"
            />
          </div>
        </div>

        {/* Right Column: Booking Summary & Confirmation + Reservations List */}
        <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
          {/* Step 3: Summary & Confirm Form */}
          <div
            ref={confirmPanelRef}
            className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                3. Booking Summary
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${pricing.tier === "member"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-700"
                  }`}
              >
                {pricing.tier === "member" ? "Member Rate" : "Non-Member Rate"}
              </span>
            </div>

            {selectedSlot && selectedTotal !== null ? (
              <form onSubmit={handleConfirmSubmit} className="mt-4 space-y-4">
                {formError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                  >
                    {formError}
                  </div>
                )}

                {/* Selected Slot Breakdown */}
                <div className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Court</span>
                    <span className="font-semibold text-slate-900">
                      {activeCourtInfo.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Date</span>
                    <span className="font-semibold text-slate-900">
                      {formatFullDateLabel(selectedSlot.date)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Time</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatTimeRange(
                        selectedSlot.start,
                        selectedSlot.start + selectedSlot.minutes,
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Duration</span>
                    <span className="font-semibold text-slate-900">
                      {formatDurationHours(selectedSlot.minutes)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Rate</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatPhp(pricing.ratePerHour)} / hr
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Payment</span>
                    <span className="font-semibold text-slate-700">
                      Pay at Court Desk
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                    <span className="font-bold text-slate-900">Total</span>
                    <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                      {formatPhp(selectedTotal)}
                    </span>
                  </div>
                </div>

                {/* Booker Details */}
                {currentUser ? (
                  <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5 text-xs">
                    <p className="font-bold text-emerald-950">
                      Booking Under Your Account
                    </p>
                    <p className="mt-1 font-semibold text-slate-800">
                      {currentUser.fullName}
                    </p>
                    <p className="text-slate-600">
                      {currentUser.phoneNumber} · {currentUser.email}
                    </p>
                    {pricing.tier === "member" && (
                      <p className="mt-1 font-mono text-[11px] font-semibold text-emerald-700">
                        Member ID: {currentUser.memberCode}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-slate-700">
                      Guest Contact Details
                    </p>
                    <div>
                      <label
                        htmlFor="booking-guest-name"
                        className="block text-xs font-semibold text-slate-600"
                      >
                        Full Name *
                      </label>
                      <input
                        id="booking-guest-name"
                        type="text"
                        autoComplete="name"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Juan Dela Cruz"
                        className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="booking-guest-phone"
                        className="block text-xs font-semibold text-slate-600"
                      >
                        Phone Number *
                      </label>
                      <input
                        id="booking-guest-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="0917 123 4567"
                        className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="booking-guest-email"
                        className="block text-xs font-semibold text-slate-600"
                      >
                        Email (Optional)
                      </label>
                      <input
                        id="booking-guest-email"
                        type="email"
                        autoComplete="email"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="you@email.com"
                        className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving Reservation...
                    </>
                  ) : (
                    <>
                      <CalendarDays className="size-4" />
                      Confirm Booking · {formatPhp(selectedTotal)}
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
                  <Clock className="mx-auto size-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    No slot selected yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Tap any open hour on the {activeCourtInfo.name} schedule to
                    preview your total and confirm your booking.
                  </p>
                </div>

                {/* Transparent Rate Card */}
                <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Info className="size-3.5 text-emerald-700" />
                    Hourly Court Rates
                  </p>
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">
                        Approved Club Members
                      </span>
                      <span className="font-bold text-emerald-700">
                        {formatPhp(activeCourtInfo.memberHourlyRate)} / hr
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">
                        Non-Members / Guests
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatPhp(activeCourtInfo.nonMemberHourlyRate)} / hr
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Role-Aware Reservations Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
            {actionError && (
              <div
                role="alert"
                className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {actionError}
              </div>
            )}

            {isApprovedStaff ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Court Schedule (Staff)
                    </h3>
                    <p className="text-xs text-slate-500">
                      {formatFullDateLabel(selectedDate)}
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setScheduleScope("court")}
                      className={`rounded-lg px-2.5 py-1 transition ${scheduleScope === "court"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                      {activeCourtInfo.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleScope("all")}
                      className={`rounded-lg px-2.5 py-1 transition ${scheduleScope === "all"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                      All Courts
                    </button>
                  </div>
                </div>

                {staffDayBookingsQuery === undefined ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-400">
                    Loading court schedule...
                  </p>
                ) : staffScheduleList.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                    No reservations yet for{" "}
                    {scheduleScope === "court"
                      ? activeCourtInfo.name
                      : "either court"}{" "}
                    on this day.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {staffScheduleList.map((booking) => {
                      const isActive =
                        booking.status === "confirmed" ||
                        booking.status === "pending_payment";
                      return (
                        <li
                          key={booking._id}
                          className={`flex items-start justify-between gap-3 rounded-2xl border p-3 ${isActive
                              ? "border-slate-100 bg-slate-50/70"
                              : "border-slate-100 bg-slate-50/40 opacity-65"
                            }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                {booking.courtName}
                              </span>
                              <span className="text-xs font-bold text-slate-900 tabular-nums">
                                {formatTimeRange(
                                  booking.startMinutes,
                                  booking.endMinutes,
                                )}
                              </span>
                              {!isActive && (
                                <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  Cancelled
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate text-xs text-slate-700">
                              <span className="font-semibold">
                                {booking.bookerName}
                              </span>{" "}
                              · {booking.bookerPhone}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {formatPhp(booking.totalAmount)} (
                              {booking.pricingTier === "member"
                                ? `Member${booking.memberCode ? ` · ${booking.memberCode}` : ""}`
                                : "Guest"}
                              ) · {paymentStatusLabel(booking.paymentStatus)}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              Ref: {booking.bookingCode}
                            </p>
                          </div>
                          {isActive && (
                            <button
                              type="button"
                              disabled={cancellingId === booking._id}
                              onClick={() => handleCancelBooking(booking._id)}
                              aria-label={`Cancel booking ${booking.bookingCode}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                            >
                              {cancellingId === booking._id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="size-3.5" />
                              )}
                              Cancel
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : isAuthenticated && currentUser ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      My Reservations
                    </h3>
                    <p className="text-xs text-slate-500">
                      Saved to your Kolpi account
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    {myActiveBookings.length} active
                  </span>
                </div>

                {myBookingsQuery === undefined ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-400">
                    Loading your bookings...
                  </p>
                ) : myActiveBookings.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                    You have no active court reservations yet.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {myActiveBookings.map((booking) => (
                      <li
                        key={booking._id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              {booking.courtName}
                            </span>
                            <span className="text-xs font-bold text-slate-900">
                              {formatFullDateLabel(booking.date)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-semibold text-slate-800 tabular-nums">
                            {formatTimeRange(
                              booking.startMinutes,
                              booking.endMinutes,
                            )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {formatPhp(booking.totalAmount)} ·{" "}
                            {paymentStatusLabel(booking.paymentStatus)}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            Ref: {booking.bookingCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={cancellingId === booking._id}
                          onClick={() => handleCancelBooking(booking._id)}
                          aria-label={`Cancel booking ${booking.bookingCode}`}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          {cancellingId === booking._id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Your Recent Bookings
                    </h3>
                    <p className="text-xs text-slate-500">
                      {formatFullDateLabel(selectedDate)}
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setScheduleScope("court")}
                      className={`rounded-lg px-2.5 py-1 transition ${scheduleScope === "court"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                      {activeCourtInfo.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleScope("all")}
                      className={`rounded-lg px-2.5 py-1 transition ${scheduleScope === "all"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                      All Courts
                    </button>
                  </div>
                </div>

                {guestReceiptsForDay.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                    Court availability updates live in real time. Sign in as a
                    member to manage your reservations anytime.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {guestReceiptsForDay.map((booking) => (
                      <li
                        key={booking._id}
                        className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              {booking.courtName}
                            </span>
                            <span className="text-xs font-bold text-slate-900 tabular-nums">
                              {formatTimeRange(
                                booking.startMinutes,
                                booking.endMinutes,
                              )}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-emerald-800">
                            {booking.bookingCode}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {booking.bookerName} ·{" "}
                          <span className="font-semibold text-slate-800">
                            {formatPhp(booking.totalAmount)}
                          </span>{" "}
                          · {paymentStatusLabel(booking.paymentStatus)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (isAuthenticated && currentUser) {
    return (
      <AppShell
        title="Book a Court"
        subtitle="Select Court 1 or Court 2 and reserve hourly slots from 8:00 AM to 11:00 PM"
      >
        {content}
      </AppShell>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md safe-pt">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt="Kolpi Pickleball"
              className="h-9 w-9 rounded-xl shadow-sm"
            />
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  Kolpi Court
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                  Booking
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Open daily 8:00 AM – 11:00 PM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/login?next=/book"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800 sm:text-sm"
            >
              <LogIn className="size-4" />
              <span>Sign In</span>
            </Link>
            <Link
              to="/register"
              className="hidden h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:inline-flex sm:text-sm"
            >
              <UserPlus className="size-4" />
              <span>Register</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-12 pt-6 sm:px-6">
        <div className="mb-5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Book a Court
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Select Court 1 or Court 2 and reserve hourly slots from 8:00 AM to
            11:00 PM
          </p>
        </div>
        {content}
      </main>
    </div>
  );
}
