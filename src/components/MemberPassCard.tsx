import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Calendar,
  Check,
  Copy,
  Mail,
  Maximize2,
  Phone,
  Sparkles,
  X,
} from "lucide-react";
import { formatDate, getQrPayload } from "../lib/format";
import { RoleBadge, StatusBadge, type UserRole, type UserStatus } from "./StatusBadge";

export interface MemberCardUser {
  fullName: string;
  username: string;
  email: string;
  phoneNumber: string;
  role: UserRole;
  status: UserStatus;
  memberCode: string;
  createdAt: number;
  approvedAt?: number;
}

export function MemberPassCard({ user }: { user: MemberCardUser }) {
  const [copied, setCopied] = useState(false);
  const [enlarged, setEnlarged] = useState(false);

  const qrValue = getQrPayload(user.memberCode);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(user.memberCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS contexts
    }
  };

  return (
    <>
      <div className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-900/5 ring-1 ring-slate-200/80">
        {/* Card Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-800 px-6 pb-7 pt-6 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-lime-300/15 blur-2xl"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">
                Kolpi Pickleball Club
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                {user.fullName || user.username}
              </h2>
              <p className="mt-0.5 text-sm text-emerald-100/90">
                @{user.username}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <StatusBadge status={user.status} size="md" />
              <RoleBadge role={user.role} />
            </div>
          </div>
        </div>

        {/* QR Code Section */}
        <div className="px-6 pb-6 pt-6">
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-6">
            <button
              type="button"
              onClick={() => setEnlarged(true)}
              className="group relative rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition active:scale-[0.98] hover:ring-emerald-400"
              aria-label="Enlarge QR Code"
            >
              <QRCodeSVG
                value={qrValue}
                size={196}
                level="M"
                bgColor="#ffffff"
                fgColor="#0f172a"
              />
              <span className="mt-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 group-hover:text-emerald-700">
                <Maximize2 className="h-3.5 w-3.5" />
                Tap to enlarge for scanning
              </span>
            </button>

            {/* Unique Member ID */}
            <div className="mt-5 flex flex-col items-center">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                Unique Member ID
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="rounded-xl bg-white px-4 py-1.5 font-mono text-lg font-bold tracking-wider text-slate-900 ring-1 ring-slate-200">
                  {user.memberCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95"
                  aria-label="Copy Member ID"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Status Callout Banner */}
          {user.status === "pending" && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950">
              <p className="font-semibold">Waiting for Manager Approval</p>
              <p className="mt-1 text-amber-900/80">
                Your unique ID and QR code are ready. Once a court manager
                approves your registration, this badge will automatically update
                to <span className="font-semibold">Approved</span> to unlock
                your member benefits.
              </p>
            </div>
          )}

          {user.status === "approved" && (
            <div className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-950">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Membership Active</p>
                <p className="mt-0.5 text-emerald-900/80">
                  Show this QR code to the court manager at the desk to enjoy
                  your active member benefits.
                </p>
              </div>
            </div>
          )}

          {user.status === "rejected" && (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-950">
              <p className="font-semibold">Registration Declined</p>
              <p className="mt-1 text-rose-900/80">
                Your membership request was declined by a court manager. Please
                speak with the front desk if you think this was a mistake.
              </p>
            </div>
          )}

          {/* Profile Info Grid */}
          <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 text-sm sm:grid-cols-3">
            <div className="flex items-center gap-2.5 text-slate-600">
              <Mail className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate">{user.email}</span>
            </div>
            <div className="flex items-center gap-2.5 text-slate-600">
              <Phone className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate">{user.phoneNumber || "—"}</span>
            </div>
            <div className="flex items-center gap-2.5 text-slate-600">
              <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Joined {formatDate(user.createdAt)}</span>
            </div>
          </dl>
        </div>
      </div>

      {/* Fullscreen High-Contrast QR Modal */}
      {enlarged && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/85 p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged Membership QR Code"
          onClick={() => setEnlarged(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <StatusBadge status={user.status} size="md" />
              <button
                type="button"
                onClick={() => setEnlarged(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                aria-label="Close enlarged QR code"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <h3 className="mt-4 text-xl font-bold text-slate-900">
              {user.fullName}
            </h3>
            <p className="text-sm text-slate-500">@{user.username}</p>

            <div className="mt-5 flex justify-center rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <QRCodeSVG
                value={qrValue}
                size={256}
                level="M"
                bgColor="#ffffff"
                fgColor="#0f172a"
              />
            </div>

            <p className="mt-4 font-mono text-xl font-bold tracking-widest text-slate-900">
              {user.memberCode}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Present this code to the court manager
            </p>
          </div>
        </div>
      )}
    </>
  );
}
