import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Phone,
  Search,
  Shield,
  ShieldCheck,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import { AppShell } from "../components/AppShell";
import {
  RoleBadge,
  StatusBadge,
  type UserRole,
  type UserStatus,
} from "../components/StatusBadge";
import { extractErrorMessage, formatDate } from "../lib/format";

type RoleFilter = "all" | UserRole;

const ROLE_OPTIONS: {
  value: UserRole;
  label: string;
  description: string;
  icon: typeof User;
}[] = [
  {
    value: "member",
    label: "Member",
    description: "Court player with QR pass",
    icon: User,
  },
  {
    value: "manager",
    label: "Manager",
    description: "Approves member sign-ups",
    icon: Shield,
  },
  {
    value: "admin",
    label: "Admin",
    description: "Creates all role accounts",
    icon: ShieldCheck,
  },
];

export function AdminAccountsPage() {
  const [activeTab, setActiveTab] = useState<"create" | "directory">("create");

  // Create Account form state
  const [role, setRole] = useState<UserRole>("manager");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{
    fullName: string;
    username: string;
    role: UserRole;
    memberCode: string;
  } | null>(null);

  // Directory state
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [search, setSearch] = useState("");

  const createUserAccount = useMutation(api.admin.createUserAccount);
  const directory = useQuery(api.admin.listAllUsers, { roleFilter });

  const filteredUsers = useMemo(() => {
    const list = directory?.users ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phoneNumber.toLowerCase().includes(q) ||
        u.memberCode.toLowerCase().includes(q),
    );
  }, [directory?.users, search]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedBanner(null);

    if (fullName.trim().length < 2) {
      setError("Please enter the account holder's full name.");
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,24}$/.test(username.trim())) {
      setError(
        "Username must be 3-24 characters using letters, numbers, '.', '_', or '-'.",
      );
      return;
    }
    if (phoneNumber.trim().length < 7) {
      setError("Please enter a valid phone number.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await createUserAccount({
        fullName: fullName.trim(),
        username: username.trim(),
        email: email.trim().toLowerCase(),
        phoneNumber: phoneNumber.trim(),
        password,
        role,
      });

      setCreatedBanner({
        fullName: fullName.trim(),
        username: username.trim(),
        role: result.role,
        memberCode: result.memberCode,
      });
      setFullName("");
      setUsername("");
      setEmail("");
      setPhoneNumber("");
      setPassword("");
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to create account."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Account Management"
      subtitle="Create Member, Manager, or Admin accounts and manage the club roster"
    >
      {/* Mobile / Tablet Section Switcher */}
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("create")}
          className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${
            activeTab === "create"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <UserPlus className="h-4 w-4" />
          Create Account
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("directory")}
          className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${
            activeTab === "directory"
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="h-4 w-4" />
          All Accounts
          {directory && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
              {directory.counts.all}
            </span>
          )}
        </button>
      </div>

      {activeTab === "create" ? (
        <div className="mx-auto max-w-2xl rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200/80 sm:p-7">
          {createdBanner && (
            <div
              role="status"
              className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">
                  Account created for {createdBanner.fullName}
                </p>
                <p className="mt-1 text-emerald-900/85">
                  Role:{" "}
                  <span className="font-semibold capitalize">
                    {createdBanner.role}
                  </span>{" "}
                  &middot; Username:{" "}
                  <span className="font-semibold">
                    @{createdBanner.username}
                  </span>{" "}
                  &middot; ID:{" "}
                  <span className="font-mono font-bold">
                    {createdBanner.memberCode}
                  </span>
                </p>
                <p className="mt-1 text-xs text-emerald-800/80">
                  The account is active immediately and ready to sign in.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Role Picker */}
            <div>
              <span className="block text-sm font-semibold text-slate-700">
                Account Role
              </span>
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {ROLE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = role === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRole(opt.value)}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition active:scale-[0.98] ${
                        selected
                          ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`h-4 w-4 ${
                            selected ? "text-emerald-700" : "text-slate-400"
                          }`}
                        />
                        <span
                          className={`text-sm font-bold ${
                            selected ? "text-emerald-900" : "text-slate-800"
                          }`}
                        >
                          {opt.label}
                        </span>
                      </div>
                      <span className="mt-1 text-xs text-slate-500">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="admin-fullname"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Full Name
                </label>
                <input
                  id="admin-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Maria Santos"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Username
                </label>
                <input
                  id="admin-username"
                  type="text"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="mariasantos"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="maria@kolpi.club"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="admin-phone"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Phone Number
                </label>
                <input
                  id="admin-phone"
                  type="tel"
                  inputMode="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0917 555 0192"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-semibold text-slate-700"
              >
                Initial Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 10 characters"
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-4 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Admin-created accounts are automatically approved and assigned a
                unique ID &amp; QR code.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Creating Account...
                </>
              ) : (
                <>
                  <UserPlus className="h-5 w-5" />
                  Create {role.charAt(0).toUpperCase() + role.slice(1)} Account
                </>
              )}
            </button>
          </form>
        </div>
      ) : (
        <div>
          {/* Role Filter Pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {(
              [
                { key: "all", label: "All", count: directory?.counts.all },
                {
                  key: "member",
                  label: "Members",
                  count: directory?.counts.member,
                },
                {
                  key: "manager",
                  label: "Managers",
                  count: directory?.counts.manager,
                },
                {
                  key: "admin",
                  label: "Admins",
                  count: directory?.counts.admin,
                },
              ] as { key: RoleFilter; label: string; count?: number }[]
            ).map((pill) => {
              const active = roleFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setRoleFilter(pill.key)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-emerald-700 text-white shadow-sm"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{pill.label}</span>
                  {pill.count !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {pill.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search accounts by name, @username, email, or Member ID"
              className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {directory === undefined ? (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200"
                />
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <Users className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-base font-semibold text-slate-800">
                No accounts found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Adjust your search or create a new account from the Create
                Account tab.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredUsers.map((u) => (
                <article
                  key={u._id}
                  className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200/90"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-slate-900">
                        {u.fullName}
                      </h3>
                      <p className="text-xs text-slate-500">@{u.username}</p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <RoleBadge role={u.role as UserRole} />
                      <StatusBadge status={u.status as UserStatus} />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-800">
                      {u.memberCode}
                    </span>
                    <span>Created {formatDate(u.createdAt)}</span>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      <span className="truncate">{u.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <span>{u.phoneNumber || "—"}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
