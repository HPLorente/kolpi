import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { CalendarDays, Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { defaultRouteForRole } from "../components/ProtectedRoute";
import type { UserRole } from "../components/StatusBadge";

export function LoginPage() {
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const convex = useConvex();
  const { isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get("next");
  const safeNext =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : null;

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  if (isAuthenticated && currentUser) {
    return (
      <Navigate
        to={safeNext ?? defaultRouteForRole(currentUser.role as UserRole)}
        replace
      />
    );
  }

  const submitting = resolving || pending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = identifier.trim();
    if (!trimmed || !password) {
      setError("Please enter your username/email and password.");
      return;
    }

    setResolving(true);
    try {
      const resolvedUsername = await convex.query(
        api.users.resolveLoginUsername,
        { identifier: trimmed },
      );

      if (!resolvedUsername) {
        setError("Invalid username/email or password.");
        return;
      }

      const result = await signIn({ username: resolvedUsername, password });
      if (result.status !== "complete") {
        switch (result.userError.error) {
          case "RATE_LIMITED":
            setError(
              "Too many sign-in attempts. Please wait a moment and try again.",
            );
            break;
          case "USER_NOT_FOUND":
          case "INVALID_CREDENTIALS":
          case "PASSWORD_TOO_SHORT":
          case "PASSWORD_TOO_LONG":
          case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
            setError("Invalid username/email or password.");
            break;
          default:
            setError("Could not sign in right now. Please try again.");
        }
      }
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-7 text-center">
          <img
            src="/icon.svg"
            alt="Kolpi Pickleball"
            className="mx-auto h-14 w-14 rounded-2xl shadow-lg shadow-black/20 ring-2 ring-white/20"
          />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Kolpi Pickleball Club
          </h1>
          <p className="mt-1 text-sm text-emerald-100/85">
            Sign in to access your digital court membership pass
          </p>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-2xl shadow-black/20 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="login-identifier"
                className="block text-sm font-semibold text-slate-700"
              >
                Username or Email
              </label>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. juandelacruz or you@email.com"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                required
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <LogIn className="h-5 w-5" />
                  Sign In
                </>
              )}
            </button>
          </form>

          <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-center">
            <p className="text-sm text-slate-600">
              New to the court?{" "}
              <Link
                to="/register"
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Register as a Member
              </Link>
            </p>
            <Link
              to="/book"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100/70"
            >
              <CalendarDays className="h-4 w-4" />
              Book a Court (Public · Php 450/hr)
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
