import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery } from "convex/react";
import {
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Gift,
  LogOut,
  UserPlus,
} from "lucide-react";
import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { RoleBadge, type UserRole } from "./StatusBadge";

interface NavItem {
  to: string;
  label: string;
  icon: typeof CreditCard;
  badge?: number;
}

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const currentUser = useQuery(api.users.getCurrentUser);

  const canManage =
    currentUser?.role === "manager" || currentUser?.role === "admin";

  const pendingSummary = useQuery(
    api.manager.listMembers,
    canManage ? { statusFilter: "pending" } : "skip",
  );
  const pendingCount = pendingSummary?.counts.pending ?? 0;

  const navItems: NavItem[] = [];
  if (currentUser?.role === "admin") {
    navItems.push({ to: "/admin", label: "Accounts", icon: UserPlus });
  }
  if (canManage) {
    navItems.push({
      to: "/manager",
      label: "Approvals",
      icon: ClipboardCheck,
      badge: pendingCount > 0 ? pendingCount : undefined,
    });
    navItems.push({
      to: "/benefits",
      label: "Benefits",
      icon: Gift,
    });
  }
  navItems.push({
    to: "/book",
    label: canManage ? "Desk" : "Book",
    icon: CalendarDays,
  });
  navItems.push({ to: "/card", label: "My Pass", icon: CreditCard });

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      {/* Top App Bar */}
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
                {currentUser && (
                  <RoleBadge role={currentUser.role as UserRole} />
                )}
              </div>
              {currentUser && (
                <p className="text-xs text-slate-500">
                  @{currentUser.username}
                </p>
              )}
            </div>
          </div>

          {/* Desktop Navigation Pills */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                      isActive
                        ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/20"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
        <div className="mb-5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          )}
        </div>
        {children}
      </main>

      {/* Mobile & Tablet Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md safe-pb lg:hidden"
      >
        <div
          className="mx-auto grid max-w-lg px-2 pt-1.5"
          style={{
            gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`,
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl py-1 text-xs font-semibold transition ${
                    isActive
                      ? "text-emerald-700"
                      : "text-slate-500 hover:text-slate-800"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`relative flex h-7 w-12 items-center justify-center rounded-full transition ${
                        isActive ? "bg-emerald-100/90" : ""
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      {item.badge !== undefined && (
                        <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-amber-500 px-1 py-0.5 text-center text-[10px] font-bold leading-none text-white">
                          {item.badge}
                        </span>
                      )}
                    </span>
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
