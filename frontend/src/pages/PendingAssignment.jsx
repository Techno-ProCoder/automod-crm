import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiClock, FiMail, FiUser, FiLogOut, FiRefreshCw } from "react-icons/fi";
import { authAPI } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import CrmSkeleton from "../components/shared/CrmSkeleton";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

export default function PendingAssignment() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navigate = useNavigate();
  const { logout } = useAuth();

  useEffect(() => {
    checkUserStatus();
  }, []);

  const checkUserStatus = async () => {
    try {
      setLoading(true);
      const response = await authAPI.getProfile();

      if (response.success) {
        const userData = response.data.user;
        setUser(userData);

        if (userData.tierLevel !== null && userData.tierLevel !== undefined) {
          if (userData.tierLevel === 0) {
            navigate("/tier0/dashboard");
          } else {
            navigate("/admin-dashboard");
          }
          return;
        }
      }
    } catch (error) {
      console.error("Error checking user status:", error);
      if (error.response?.status === 401) {
        await logout();
        navigate("/login");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setCheckingStatus(true);
    await checkUserStatus();
    setCheckingStatus(false);
  };

  const handleSignOut = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/login");
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <CrmSkeleton name="pending-assignment" loading layout="pending-assignment">
        <div style={{ minHeight: "100vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className="auth-page">
      <HomepageNavbar dark />
      <AuthPageBackground />
      <main className="auth-page-main auth-page-main--centered">
        <div className="auth-card auth-card--wide">
          <div className="auth-card-header">
            <div className="auth-card-logo">
              <FiClock size={24} />
            </div>
            <h1 className="auth-card-title">Account Pending Assignment</h1>
            <p className="auth-card-subtitle">
              Your account has been created successfully, but you&apos;re waiting for company and
              role assignment from an administrator.
            </p>
          </div>

          {user && (
            <div className="auth-user-info">
              <div className="auth-user-info-item">
                <FiUser />
                <span>Name: {user.name}</span>
              </div>
              <div className="auth-user-info-item">
                <FiMail />
                <span>Email: {user.email}</span>
              </div>
              <div className="auth-user-info-item">
                <FiClock />
                <span>Status: Pending Assignment</span>
              </div>
            </div>
          )}

          <div className="auth-action-row">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={checkingStatus}
              className="am-btn am-btn-primary"
            >
              {checkingStatus ? (
                <>
                  <span className="auth-btn-spinner" />
                  Checking...
                </>
              ) : (
                <>
                  <FiRefreshCw size={16} />
                  Check Status
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={isLoggingOut}
              className="am-btn am-btn-ghost auth-btn-danger"
            >
              {isLoggingOut ? (
                <>
                  <span className="auth-btn-spinner" />
                  Signing out...
                </>
              ) : (
                <>
                  <FiLogOut size={16} />
                  Sign Out
                </>
              )}
            </button>
          </div>

          <div className="auth-alert">
            <p>
              <strong>What happens next?</strong>
              <br />
              An administrator will assign you to a company and set your role permissions.
              You&apos;ll receive an email notification once your account is ready to use.
            </p>
          </div>

          <Link to="/" className="auth-link auth-back-link">
            ← Back to Homepage
          </Link>
        </div>
      </main>
    </div>
  );
}
