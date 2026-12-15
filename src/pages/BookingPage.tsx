import { useConvexAuth, useQuery } from "convex/react";
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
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
import { AppShell } from "../components/AppShell";
import SlotPicker, {
  type SelectedSlot,
} from "../components/kokonutui/slot-picker";
import {
  BOOKING_DURATIONS,
  BOOKING_WINDOW_DAYS,
  type BookingRecord,
  buildSlotDaysForCourt,
  calculateTotalPrice,
  countAvailableHours,
  type CourtId,
  COURTS,
  createBookingRecord,
  formatDurationHours,
  formatFullDateLabel,
  formatPhp,
  formatTimeRange,
  getCourtById,
  getUpcomingDateKeys,
  loadStoredBookings,
  MEMBER_HOURLY_RATE,
  NON_MEMBER_HOURLY_RATE,
  resolvePricing,
  saveStoredBookings,
} from "../lib/booking";

export function BookingPage() {
  const { isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  const [bookings, setBookings] = useState<BookingRecord[]>(() =>
    loadStoredBookings(),
  );
  const [selectedCourt, setSelectedCourt] = useState<CourtId>("court-1");
  const [now] = useState<Date>(() => new Date());

  const dateKeys = useMemo(
    () => getUpcomingDateKeys(BOOKING_WINDOW_DAYS, now),
    [now],
  );

  // Build SlotDay arrays for both courts so selector cards show live open hours
  const daysByCourt = useMemo(() => {
    return {
      "court-1": buildSlotDaysForCourt(
        "court-1",
        bookings,
        now,
        BOOKING_WINDOW_DAYS,
      ),
      "court-2": buildSlotDaysForCourt(
        "court-2",
        bookings,
        now,
        BOOKING_WINDOW_DAYS,
      ),
    };
  }, [bookings, now]);

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const initialDays = buildSlotDaysForCourt(
      "court-1",
      loadStoredBookings(),
      now,
      BOOKING_WINDOW_DAYS,
    );
    const firstWithOpen = initialDays.find((d) => countAvailableHours(d) > 0);
    return firstWithOpen?.date ?? dateKeys[0];
  });

  const [selectedSlot, setSelectedSlot] = useState<SelectedSlot | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [lastBooking, setLastBooking] = useState<BookingRecord | null>(null);
  const [scheduleScope, setScheduleScope] = useState<"court" | "all">("court");

  const confirmPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saveStoredBookings(bookings);
  }, [bookings]);

  const pricing = useMemo(() => resolvePricing(currentUser), [currentUser]);
  const activeCourtInfo = getCourtById(selectedCourt);
  const activeCourtDays = daysByCourt[selectedCourt];

  const handleCourtSwitch = (courtId: CourtId) => {
    if (courtId === selectedCourt) return;
    setSelectedCourt(courtId);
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

  const handleConfirmSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedSlot) {
      setFormError("Please pick an hourly time slot on the court schedule first.");
      return;
    }

    const bookerName = currentUser ? currentUser.fullName : guestName;
    const bookerPhone = currentUser ? currentUser.phoneNumber : guestPhone;
    const bookerEmail = currentUser ? currentUser.email : guestEmail;

    const result = createBookingRecord(
      {
        courtId: selectedCourt,
        date: selectedSlot.date,
        startMinutes: selectedSlot.start,
        durationMinutes: selectedSlot.minutes,
        bookerName,
        bookerPhone,
        bookerEmail,
        currentUser: currentUser ?? null,
      },
      bookings,
      new Date(),
    );

    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setBookings((prev) => [...prev, result.booking]);
    setLastBooking(result.booking);
    setSelectedSlot(null);
    setFormError(null);
    if (!currentUser) {
      setGuestName("");
      setGuestPhone("");
      setGuestEmail("");
    }
  };

  const handleCancelBooking = (bookingId: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
    if (lastBooking?.id === bookingId) {
      setLastBooking(null);
    }
  };

  const bookingsForSelectedDate = useMemo(() => {
    return bookings
      .filter(
        (b) =>
          b.date === selectedDate &&
          (scheduleScope === "all" || b.courtId === selectedCourt),
      )
      .sort((a, b) =>
        a.startMinutes !== b.startMinutes
          ? a.startMinutes - b.startMinutes
          : a.courtId.localeCompare(b.courtId),
      );
  }, [bookings, scheduleScope, selectedCourt, selectedDate]);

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
                  Member Rate Active — {formatPhp(MEMBER_HOURLY_RATE)}/hr
                </p>
                <span className="rounded-full bg-emerald-600/15 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  Save {formatPhp(pricing.savingsPerHour)}/hr
                </span>
              </div>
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
                Standard Rate Applied — {formatPhp(NON_MEMBER_HOURLY_RATE)}/hr
              </p>
              <p className="mt-0.5 text-xs text-amber-900/85">
                {pricing.status === "pending"
                  ? "Your membership is currently pending approval. The Php 400/hr member rate unlocks automatically once a court manager approves your pass."
                  : "Your membership pass is not currently active. Standard Php 450/hr court rates apply."}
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
                Guest Rate: {formatPhp(NON_MEMBER_HOURLY_RATE)}/hr · Members:{" "}
                <span className="text-emerald-700">
                  {formatPhp(MEMBER_HOURLY_RATE)}/hr
                </span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Book directly as a guest, or sign in with your approved club
                account to unlock the Php 400/hr member rate.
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
                    {lastBooking.id}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  <span className="font-semibold">
                    {getCourtById(lastBooking.courtId).name}
                  </span>{" "}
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
              {COURTS.map((court) => {
                const isSelected = selectedCourt === court.id;
                const dayData = daysByCourt[court.id].find(
                  (d) => d.date === selectedDate,
                );
                const openHours = dayData ? countAvailableHours(dayData) : 0;

                return (
                  <button
                    key={court.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleCourtSwitch(court.id)}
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
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${openHours > 0
                            ? isSelected
                              ? "bg-emerald-600 text-white"
                              : "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                          }`}
                      >
                        {openHours > 0 ? `${openHours}h open` : "Full"}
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
                Click or drag on rail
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

        {/* Right Column: Booking Summary & Confirmation + Day Schedule */}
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
                  <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                    <span className="font-bold text-slate-900">Total</span>
                    <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                      {formatPhp(selectedTotal)}
                    </span>
                  </div>
                </div>

                {/* Booker Details (Auto-filled for signed-in users, editable form for guests) */}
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
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99]"
                >
                  <CalendarDays className="size-4" />
                  Confirm Booking · {formatPhp(selectedTotal)}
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
                        {formatPhp(MEMBER_HOURLY_RATE)} / hr
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">
                        Non-Members / Guests
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatPhp(NON_MEMBER_HOURLY_RATE)} / hr
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Booked Slots List for Selected Date */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Reserved Slots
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

            {bookingsForSelectedDate.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                No reservations yet for{" "}
                {scheduleScope === "court" ? activeCourtInfo.name : "either court"}{" "}
                on this day.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {bookingsForSelectedDate.map((booking) => (
                  <li
                    key={booking.id}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          {getCourtById(booking.courtId).name}
                        </span>
                        <span className="text-xs font-bold text-slate-900 tabular-nums">
                          {formatTimeRange(
                            booking.startMinutes,
                            booking.endMinutes,
                          )}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-600">
                        {booking.bookerName} ·{" "}
                        <span className="font-semibold text-slate-800">
                          {formatPhp(booking.totalAmount)}
                        </span>{" "}
                        (
                        {booking.pricingTier === "member"
                          ? "Member"
                          : "Guest"}
                        )
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        Ref: {booking.id}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCancelBooking(booking.id)}
                      aria-label={`Cancel booking ${booking.id}`}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="size-3.5" />
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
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
