import { useConvexAuth, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import type { UserRole } from "./StatusBadge";

export function defaultRouteForRole(role: UserRole): string {
  if (role === "admin") return "/admin";
  if (role === "manager") return "/manager";
  return "/card";
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50 p-6">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-700" />
      <p className="text-sm font-medium text-slate-500">
        Loading Kolpi Court...
      </p>
    </div>
  );
}

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: ReactNode;
}) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const currentUser = useQuery(
    api.users.getCurrentUser,
    isAuthenticated ? {} : "skip",
  );

  if (isLoading || (isAuthenticated && currentUser === undefined)) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated || !currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (
    allowedRoles &&
    !allowedRoles.includes(currentUser.role as UserRole)
  ) {
    return (
      <Navigate to={defaultRouteForRole(currentUser.role as UserRole)} replace />
    );
  }

  return <>{children}</>;
}
