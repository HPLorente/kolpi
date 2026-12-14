import { CheckCircle2, Clock, Shield, ShieldCheck, User, XCircle } from "lucide-react";

export type UserRole = "member" | "manager" | "admin";
export type UserStatus = "pending" | "approved" | "rejected";

export function StatusBadge({
  status,
  size = "sm",
}: {
  status: UserStatus;
  size?: "sm" | "md";
}) {
  const sizeClass =
    size === "md"
      ? "px-3 py-1 text-xs font-semibold gap-1.5"
      : "px-2.5 py-0.5 text-xs font-semibold gap-1";

  if (status === "approved") {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-600/20 ${sizeClass}`}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Approved
      </span>
    );
  }

  if (status === "rejected") {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-600/20 ${sizeClass}`}
      >
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        Declined
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-full bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-600/25 ${sizeClass}`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0" />
      Pending Approval
    </span>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  if (role === "admin") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-inset ring-violet-600/20">
        <ShieldCheck className="h-3.5 w-3.5" />
        Admin
      </span>
    );
  }

  if (role === "manager") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-inset ring-sky-600/20">
        <Shield className="h-3.5 w-3.5" />
        Manager
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-600/15">
      <User className="h-3.5 w-3.5" />
      Member
    </span>
  );
}
