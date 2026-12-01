import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import CrmSkeleton from "./shared/CrmSkeleton";

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <CrmSkeleton name="auth-bootstrap" loading layout="auth-bootstrap">
        <div style={{ minHeight: "100vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Redirect to pending assignment if user has no tier assignment
  if (user && (user.tierLevel === null || user.tierLevel === undefined)) {
    return <Navigate to="/pending-assignment" replace />;
  }

  // Render protected content
  return children;
}