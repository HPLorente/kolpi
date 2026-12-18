import { useMutation } from "convex/react";
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  MailCheck,
  Search,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../../convex/_generated/api";
import {
  type BookingReceipt,
  checkInStatusLabel,
  downloadBookingIcs,
  formatBookingCopyText,
  formatFullDateLabel,
  formatPhp,
  formatTimeRange,
  paymentStatusLabel,
} from "../lib/booking";
import { extractErrorMessage } from "../lib/format";

export function GuestBookingLookup() {
  const lookupBooking = useMutation(api.bookings.lookupGuestBooking);

  const [open, setOpen] = useState(false);
  const [bookingCode, setBookingCode] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BookingReceipt | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const data = await lookupBooking({
        bookingCode: bookingCode.trim().toUpperCase(),
        phoneNumber: phoneNumber.trim(),
      });
      setResult({
        ...data,
        _id: String(data._id),
      });
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "No booking found matching that reference code and phone number.",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(formatBookingCopyText(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Search className="size-4" />
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900">Find My Booking</p>
            <p className="text-xs text-slate-500">
              Look up a guest reservation with your BK code &amp; phone
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="size-4 shrink-0 text-slate-400" />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="lookup-code"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Booking Reference
                </label>
                <input
                  id="lookup-code"
                  type="text"
                  value={bookingCode}
                  onChange={(e) => setBookingCode(e.target.value.toUpperCase())}
                  placeholder="BK-7K3M9Q"
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="lookup-phone"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Phone Number
                </label>
                <input
                  id="lookup-phone"
                  type="tel"
                  inputMode="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0917 123 4567"
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Searching...
                </>
              ) : (
                <>
                  <Search className="size-3.5" />
                  Check Reservation Status
                </>
              )}
            </button>
          </form>

          {result && (
            <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-emerald-900">
                  {result.bookingCode}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      result.status === "confirmed"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {result.status === "confirmed" ? "Confirmed" : "Cancelled"}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                    {paymentStatusLabel(
                      result.paymentStatus,
                      result.paymentMethod,
                    )}
                  </span>
                  {result.checkInStatus && result.checkInStatus !== "pending" && (
                    <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {checkInStatusLabel(result.checkInStatus)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 space-y-1 text-slate-700">
                <p>
                  <span className="font-semibold text-slate-900">
                    {result.courtName}
                  </span>{" "}
                  · {formatFullDateLabel(result.date)}
                </p>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {formatTimeRange(result.startMinutes, result.endMinutes)}
                </p>
                <p>
                  Player:{" "}
                  <span className="font-semibold">{result.bookerName}</span> ·
                  Total:{" "}
                  <span className="font-bold text-emerald-800">
                    {formatPhp(result.totalAmount)}
                  </span>
                </p>
                {result.receiptEmailSentAt && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <MailCheck className="size-3.5" />
                    Receipt emailed
                  </p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="size-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      Copy Details
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => downloadBookingIcs(result)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <CalendarPlus className="size-3.5" />
                  Add to Calendar
                </button>
              </div>

              <p className="mt-3 border-t border-emerald-200/70 pt-2.5 text-[11px] text-slate-500">
                Need to cancel or adjust a guest booking? Please contact the
                Kolpi Court desk with your reference code.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
