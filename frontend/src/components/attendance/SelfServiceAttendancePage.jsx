import React, { useState, useEffect } from "react";
import { FiAlertCircle, FiMapPin, FiClock, FiCalendar } from "react-icons/fi";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import Tier345AttendanceSessionBlock from "../../components/shared/Tier345AttendanceSessionBlock";
import LeaveAbsenteeTab from "../../components/attendance/LeaveAbsenteeTab";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";

const COLORS = {
  background: "#F8F9FA",
  cards: "#FFFFFF",
  border: "#E5E7EB",
  title: "#1F2937",
  body: "#374151",
  muted: "#6B7280",
  primary: "#FF7A00",
  warning: "#F59E0B",
};

/**
 * Shared self-service attendance shell for tiers that only check in/out
 * (tier4 / tier5 / tier8). Adds Leaves & Absentees tab.
 */
export default function SelfServiceAttendancePage({
  tierPath,
  skeletonName,
  skeletonLayout,
  subtitleHint,
}) {
  const [loading, setLoading] = useState(true);
  const [userLocation, setUserLocation] = useState(null);
  const [userName, setUserName] = useState("");
  const [hasSessions, setHasSessions] = useState(false);
  const [activeTab, setActiveTab] = useState("checkin");
  useTabFromUrl(setActiveTab, ["checkin", "leaves"]);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    setUserLocation(user.location_name || "Location Not Set");
    setUserName(`${user.first_name || ""} ${user.last_name || ""}`.trim() || "User");
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <CrmSkeleton name={skeletonName} loading layout={skeletonLayout}>
        <div style={{ minHeight: "100vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: COLORS.background,
        padding: "12px",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          background: COLORS.cards,
          borderRadius: "6px",
          padding: "10px 12px",
          marginBottom: "12px",
          border: `1px solid ${COLORS.border}`,
        }}
      >
        <h1 className="crm-page-header__title">My Attendance</h1>
        <p className="crm-page-header__subtitle">{userName}</p>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "4px 8px",
            background: `${COLORS.primary}15`,
            color: COLORS.primary,
            borderRadius: "4px",
            fontSize: "0.7rem",
            fontWeight: 600,
            marginTop: "4px",
          }}
        >
          <FiMapPin size={10} />
          <span>{userLocation}</span>
        </div>

        <div style={styles.tabs}>
          <button
            type="button"
            style={{
              ...styles.tab,
              ...(activeTab === "checkin" ? styles.tabActive : {}),
            }}
            onClick={() => setActiveTab("checkin")}
          >
            <FiClock size={13} />
            Check-in / Check-out
          </button>
          <button
            type="button"
            style={{
              ...styles.tab,
              ...(activeTab === "leaves" ? styles.tabActive : {}),
            }}
            onClick={() => setActiveTab("leaves")}
          >
            <FiCalendar size={13} />
            Leaves & Absentees
          </button>
        </div>
      </div>

      {activeTab === "checkin" && (
        <>
          {!hasSessions && (
            <div
              style={{
                maxWidth: "520px",
                margin: "0 auto 12px",
                background: "#FEF3C7",
                border: `2px solid ${COLORS.warning}`,
                borderRadius: "8px",
                padding: "12px",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <FiAlertCircle size={20} color={COLORS.warning} style={{ flexShrink: 0 }} />
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    color: "#92400E",
                    marginBottom: "2px",
                  }}
                >
                  Start your day
                </h3>
                <p style={{ margin: 0, fontSize: "0.75rem", color: "#78350F" }}>
                  {subtitleHint ||
                    "You can check in multiple times per day. Each check-out includes a quick rating. Total hours sum all sessions."}
                </p>
              </div>
            </div>
          )}

          <div style={{ maxWidth: "520px", margin: "0 auto" }}>
            <Tier345AttendanceSessionBlock
              tierPath={tierPath}
              layout="full"
              autoCheckoutOnHighRating
              colors={{
                primary: COLORS.primary,
                title: COLORS.title,
                body: COLORS.body,
                muted: COLORS.muted,
                border: COLORS.border,
                card: COLORS.cards,
                warning: COLORS.warning,
              }}
              onSessionsChange={({ hasAny }) => setHasSessions(Boolean(hasAny))}
            />
          </div>
        </>
      )}

      {activeTab === "leaves" && (
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <LeaveAbsenteeTab tierPath={tierPath} embedded />
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>
    </div>
  );
}

const styles = {
  tabs: {
    display: "flex",
    gap: 0,
    borderBottom: `1px solid ${COLORS.border}`,
    marginTop: 12,
  },
  tab: {
    background: "transparent",
    border: "none",
    marginBottom: -1,
    padding: "8px 12px",
    fontSize: "0.75rem",
    color: COLORS.muted,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    fontFamily: "inherit",
    fontWeight: 500,
    boxShadow: "inset 0 -2px 0 transparent",
  },
  tabActive: {
    color: COLORS.primary,
    fontWeight: 700,
    boxShadow: "inset 0 -2px 0 #FF7A00",
  },
};
