import { useMutation, useQuery } from "convex/react";
import {
  Check,
  Clock,
  Loader2,
  Mail,
  Phone,
  Search,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AppShell } from "../components/AppShell";
import { StatusBadge, type UserStatus } from "../components/StatusBadge";
import { extractErrorMessage, formatDateTime } from "../lib/format";

type StatusFilter = "pending" | "approved" | "rejected" | "all";

export function ManagerQueuePage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const data = useQuery(api.manager.listMembers, { statusFilter });
  const approveMember = useMutation(api.manager.approveMember);
  const rejectMember = useMutation(api.manager.rejectMember);

  const filteredMembers = useMemo(() => {
    const members = data?.members ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.phoneNumber.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q),
    );
  }, [data?.members, search]);

  const handleAction = async (
    memberId: Id<"users">,
    memberName: string,
    action: "approve" | "reject",
  ) => {
    setBusyId(memberId);
    setFeedback(null);
    try {
      if (action === "approve") {
        await approveMember({ memberId });
        setFeedback({
          type: "success",
          text: `${memberName}'s membership is now approved.`,
        });
      } else {
        await rejectMember({ memberId });
        setFeedback({
          type: "success",
          text: `${memberName}'s registration was declined.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: extractErrorMessage(err, "Could not update member status."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { key: StatusFilter; label: string; count?: number }[] = [
    { key: "pending", label: "Pending", count: data?.counts.pending },
    { key: "approved", label: "Approved", count: data?.counts.approved },
    { key: "rejected", label: "Declined", count: data?.counts.rejected },
    { key: "all", label: "All", count: data?.counts.all },
  ];

  return (
    <AppShell
      title="Member Approvals"
      subtitle="Review and approve player court membership registrations"
    >
      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                active
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : tab.key === "pending" && tab.count > 0
                        ? "bg-amber-100 text-amber-900"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, @username, phone, or Member ID (PB-...)"
          className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
        />
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Member Cards Grid */}
      {data === undefined ? (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl bg-white p-5 ring-1 ring-slate-200"
            />
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-semibold text-slate-800">
            {search
              ? "No matching players found"
              : statusFilter === "pending"
                ? "All caught up!"
                : "No members in this view"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {search
              ? "Try a different name, username, or member code."
              : statusFilter === "pending"
                ? "New player registrations will appear here automatically."
                : "Switch tabs above to inspect other membership statuses."}
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredMembers.map((member) => {
            const isBusy = busyId === member._id;
            return (
              <article
                key={member._id}
                className="flex flex-col justify-between rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200/90"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold text-slate-900">
                        {member.fullName}
                      </h2>
                      <p className="text-sm text-slate-500">
                        @{member.username}
                      </p>
                    </div>
                    <StatusBadge status={member.status as UserStatus} />
                  </div>

                  <div className="mt-3 inline-block rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-slate-800">
                    {member.memberCode}
                  </div>

                  <dl className="mt-3.5 space-y-1.5 text-sm text-slate-600">
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate">{member.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>{member.phoneNumber || "—"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>Registered {formatDateTime(member.createdAt)}</span>
                    </div>
                  </dl>
                </div>

                {/* Actions */}
                <div className="mt-5 flex items-center gap-2.5 border-t border-slate-100 pt-4">
                  {member.status !== "approved" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(member._id, member.fullName, "approve")
                      }
                      className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      Approve
                    </button>
                  )}

                  {member.status === "pending" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(member._id, member.fullName, "reject")
                      }
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 active:scale-[0.98] disabled:opacity-60"
                    >
                      <X className="h-4 w-4" />
                      Decline
                    </button>
                  )}

                  {member.status === "approved" && (
                    <div className="flex w-full items-center justify-between text-xs text-slate-500">
                      <span>
                        Approved {formatDateTime(member.approvedAt)}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleAction(member._id, member.fullName, "reject")
                        }
                        className="font-semibold text-rose-600 hover:underline disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
