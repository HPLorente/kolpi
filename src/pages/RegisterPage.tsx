import { useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useConvex, useConvexAuth, useMutation, useQuery } from "convex/react";
import { Eye, EyeOff, Loader2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { MemberBenefitsList } from "../components/MemberBenefitsList";
import { defaultRouteForRole } from "../components/ProtectedRoute";
import type { UserRole } from "../components/StatusBadge";
import { extractErrorMessage } from "../lib/format";

export function RegisterPage() {
  const { signUp, pending } = useSignUpWithUsernamePassword(api.auth);
  const completeProfile = useMutation(api.users.completeRegistrationProfile);
  const convex = useConvex();
  const navigate = useNavigate();
  const { isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Only auto-redirect once profile details are populated (avoid redirecting mid-registration)
  if (isAuthenticated && currentUser && currentUser.fullName && !saving) {
    return (
      <Navigate to={defaultRouteForRole(currentUser.role as UserRole)} replace />
    );
  }

  const submitting = saving || pending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanFullName = fullName.trim();
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phoneNumber.trim();

    if (cleanFullName.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,24}$/.test(cleanUsername)) {
      setError(
        "Username must be 3-24 characters using letters, numbers, '.', '_', or '-'.",
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (cleanPhone.length < 7) {
      setError("Please enter a valid phone number.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const availability = await convex.query(
        api.users.checkRegistrationAvailability,
        {
          username: cleanUsername,
          email: cleanEmail,
        },
      );

      if (availability.usernameTaken) {
        setError("That username is already taken. Please choose another.");
        return;
      }
      if (availability.emailTaken) {
        setError("An account with this email already exists.");
        return;
      }

      const result = await signUp({
        username: cleanUsername.toLowerCase(),
        password,
      });

      if (result.status !== "complete") {
        switch (result.userError.error) {
          case "USERNAME_TAKEN":
            setError("That username is already taken.");
            return;
          case "PASSWORD_TOO_SHORT":
            setError(
              `Password must be at least ${result.userError.minimumLength} characters long.`,
            );
            return;
          case "PASSWORD_TOO_COMMON":
            setError(
              "That password is too common. Please choose a stronger password.",
            );
            return;
          case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
            setError("Password cannot start or end with spaces.");
            return;
          default:
            setError("Please check your username and password and try again.");
            return;
        }
      }

      await completeProfile({
        fullName: cleanFullName,
        username: cleanUsername,
        email: cleanEmail,
        phoneNumber: cleanPhone,
      });

      navigate("/card", { replace: true });
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Unable to complete registration. Please try again.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <img
            src="/icon.svg"
            alt="Kolpi Pickleball"
            className="mx-auto h-12 w-12 rounded-2xl shadow-lg shadow-black/20 ring-2 ring-white/20"
          />
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
            Player Registration
          </h1>
          <p className="mt-1 text-sm text-emerald-100/85">
            Create your membership to receive your unique ID &amp; QR pass
          </p>
        </div>

        <MemberBenefitsList variant="preview" />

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
                htmlFor="reg-fullname"
                className="block text-sm font-semibold text-slate-700"
              >
                Full Name
              </label>
              <input
                id="reg-fullname"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Juan Dela Cruz"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                required
              />
            </div>

            <div>
              <label
                htmlFor="reg-username"
                className="block text-sm font-semibold text-slate-700"
              >
                Username
              </label>
              <input
                id="reg-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="juandelacruz"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                required
              />
              <p className="mt-1 text-xs text-slate-500">
                3–24 characters (letters, numbers, ., _, -)
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="reg-phone"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Phone Number
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0917 123 4567"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="block text-sm font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="reg-password"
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
            </div>

            <div>
              <label
                htmlFor="reg-confirm"
                className="block text-sm font-semibold text-slate-700"
              >
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Creating Membership...
                </>
              ) : (
                <>
                  <UserPlus className="h-5 w-5" />
                  Register Membership
                </>
              )}
            </button>
          </form>

          <div className="mt-6 space-y-2 border-t border-slate-100 pt-5 text-center">
            <p className="text-sm text-slate-600">
              Already registered?{" "}
              <Link
                to="/login"
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Sign In
              </Link>
            </p>
            <p className="text-xs text-slate-500">
              Want to reserve right away?{" "}
              <Link
                to="/book"
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Book a Court as Guest
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
