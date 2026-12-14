import { useQuery } from "convex/react";
import { CheckCircle2, Gift, Lock } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { type BenefitIconKey, getBenefitIcon } from "../lib/benefitIcons";
import type { UserStatus } from "./StatusBadge";

interface PassBenefitsProps {
  variant: "pass";
  status: UserStatus;
}

interface PreviewBenefitsProps {
  variant: "preview";
}

type MemberBenefitsListProps = PassBenefitsProps | PreviewBenefitsProps;

export function MemberBenefitsList(props: MemberBenefitsListProps) {
  const benefits = useQuery(api.benefits.listActiveBenefits);

  if (props.variant === "preview") {
    if (!benefits || benefits.length === 0) {
      return null;
    }

    return (
      <section
        aria-label="Member Benefits Preview"
        className="mb-5 rounded-2xl border border-white/15 bg-white/10 p-4 text-white backdrop-blur-sm"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-lime-300">
          <Gift className="h-3.5 w-3.5" />
          <span>Included Member Perks</span>
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {benefits.map((benefit) => {
            const Icon = getBenefitIcon(benefit.icon as BenefitIconKey);
            return (
              <li
                key={benefit._id}
                className="flex items-start gap-2.5 rounded-xl bg-white/10 px-3 py-2.5"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lime-300/20 text-lime-200">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold leading-snug text-white">
                    {benefit.title}
                  </p>
                  {benefit.badgeText && (
                    <span className="mt-1 inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
                      {benefit.badgeText}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  // Pass variant (shown below QR pass on /card)
  if (benefits === undefined) {
    return (
      <div className="animate-pulse rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200/80">
        <div className="h-5 w-36 rounded bg-slate-200" />
        <div className="mt-4 space-y-3">
          <div className="h-16 rounded-2xl bg-slate-100" />
          <div className="h-16 rounded-2xl bg-slate-100" />
        </div>
      </div>
    );
  }

  if (benefits.length === 0) {
    return null;
  }

  const isApproved = props.status === "approved";
  const isPending = props.status === "pending";

  return (
    <section
      aria-label="Member Benefits"
      className="overflow-hidden rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200/80"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              isApproved
                ? "bg-emerald-100 text-emerald-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <Gift className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900">
              Member Benefits
            </h2>
            <p className="text-xs text-slate-500">
              {isApproved
                ? "Included with your active Kolpi pass"
                : isPending
                  ? "Available as soon as a manager approves you"
                  : "Available to approved club members"}
            </p>
          </div>
        </div>

        {isApproved ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Active
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
              isPending
                ? "bg-amber-50 text-amber-900 ring-amber-600/20"
                : "bg-slate-100 text-slate-600 ring-slate-500/15"
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            {isPending ? "Unlocks on Approval" : "Locked"}
          </span>
        )}
      </div>

      <ul className="mt-4 space-y-3">
        {benefits.map((benefit) => {
          const Icon = getBenefitIcon(benefit.icon as BenefitIconKey);
          return (
            <li
              key={benefit._id}
              className={`flex items-start gap-3.5 rounded-2xl border p-3.5 transition ${
                isApproved
                  ? "border-slate-200/80 bg-slate-50/70"
                  : "border-slate-200/70 bg-slate-50/40 opacity-80"
              }`}
            >
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isApproved
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "bg-slate-200/80 text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {benefit.title}
                  </h3>
                  {benefit.badgeText && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isApproved
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      {benefit.badgeText}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {benefit.description}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
