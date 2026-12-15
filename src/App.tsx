import { useConvexAuth, useQuery } from "convex/react";
import { Navigate, Route, Routes } from "react-router-dom";
import { api } from "../convex/_generated/api";
import {
  defaultRouteForRole,
  LoadingScreen,
  ProtectedRoute,
} from "./components/ProtectedRoute";
import type { UserRole } from "./components/StatusBadge";
import { AdminAccountsPage } from "./pages/AdminAccountsPage";
import { BenefitsManagePage } from "./pages/BenefitsManagePage";
import { BookingPage } from "./pages/BookingPage";
import { LoginPage } from "./pages/LoginPage";
import { ManagerQueuePage } from "./pages/ManagerQueuePage";
import { MemberCardPage } from "./pages/MemberCardPage";
import { RegisterPage } from "./pages/RegisterPage";

function HomeRedirect() {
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

  return (
    <Navigate to={defaultRouteForRole(currentUser.role as UserRole)} replace />
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/book" element={<BookingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/card"
        element={
          <ProtectedRoute>
            <MemberCardPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/manager"
        element={
          <ProtectedRoute allowedRoles={["manager", "admin"]}>
            <ManagerQueuePage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/benefits"
        element={
          <ProtectedRoute allowedRoles={["manager", "admin"]}>
            <BenefitsManagePage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <AdminAccountsPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
