import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AppShell } from "../components/AppShell";
import { MemberBenefitsList } from "../components/MemberBenefitsList";
import { MemberPassCard } from "../components/MemberPassCard";
import type { UserRole, UserStatus } from "../components/StatusBadge";

export function MemberCardPage() {
  const user = useQuery(api.users.getCurrentUser);

  return (
    <AppShell
      title="Membership Pass"
      subtitle="Present your unique ID and QR code at the court desk"
    >
      {user ? (
        <div className="mx-auto max-w-lg space-y-5">
          <MemberPassCard
            user={{
              fullName: user.fullName,
              username: user.username,
              email: user.email,
              phoneNumber: user.phoneNumber,
              role: user.role as UserRole,
              status: user.status as UserStatus,
              memberCode: user.memberCode,
              createdAt: user.createdAt,
              approvedAt: user.approvedAt,
            }}
          />
          <MemberBenefitsList
            variant="pass"
            status={user.status as UserStatus}
          />
        </div>
      ) : (
        <div className="mx-auto max-w-lg animate-pulse rounded-3xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
          <div className="h-6 w-40 rounded bg-slate-200" />
          <div className="mt-6 h-56 rounded-2xl bg-slate-100" />
        </div>
      )}
    </AppShell>
  );
}
