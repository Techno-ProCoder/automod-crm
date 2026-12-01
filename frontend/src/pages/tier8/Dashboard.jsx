import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Briefcase, CheckCircle, Clock, Calendar, MapPin, Truck, Target } from "lucide-react";
import { getApiUrl } from "../../utils/apiPrefix";
import { showError } from "../../components/shared/NotificationContainer";
import { localDayToUtcBoundsISO, todayLocalDateStr, nowLocalTimeString } from "../../utils/attendanceLocalDay";
import { liveTotalWorkingSeconds, useNowTickWhileOpen } from "../../utils/attendanceLiveTotal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const COLORS = {
  background: "#FFFFFF",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  title: "#1A1A1A",
  muted: "#6B7280",
  primary: "#FF7A00",
  success: "#10B981",
  warning: "#F59E0B",
};

function formatRelocationLabel(status) {
  const s = status || "at_parking";
  if (s === "at_workshop") return "At Workshop";
  if (s === "back_to_parking") return "Back at Parking";
  return "At Parking";
}

export default function Tier8Dashboard() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [attendanceToday, setAttendanceToday] = useState(null);
  const [jobStats, setJobStats] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    setUserLocation(user.location_name || "Location Not Set");
    fetchMyData();
  }, []);

  const fetchMyData = async (opts = {}) => {
    try {
      const token = localStorage.getItem("accessToken");
      const todayBounds = localDayToUtcBoundsISO(todayLocalDateStr());
      const [jobsRes, attendanceRes, statsRes] = await Promise.allSettled([
        axios.get(getApiUrl("jobs"), { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(getApiUrl("attendance/today"), {
          headers: { Authorization: `Bearer ${token}` },
          params: { day_start: todayBounds.start, day_end: todayBounds.end },
        }),
        axios.get(getApiUrl("jobs/stats"), { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (jobsRes.status === "fulfilled") setJobs(jobsRes.value.data?.jobs || []);
      if (attendanceRes.status === "fulfilled") {
        setAttendanceToday(attendanceRes.value.data?.success ? attendanceRes.value.data : null);
      }
      if (statsRes.status === "fulfilled") setJobStats(statsRes.value.data?.stats || null);
      setLoading(false);
    } catch (err) {
      console.error("Error fetching data:", err);
      setLoading(false);
    }
  };

  const markCheckIn = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const todayBounds = localDayToUtcBoundsISO(todayLocalDateStr());
      await axios.post(
        getApiUrl("attendance/check-in"),
        {
          local_time: nowLocalTimeString(),
          ...(todayBounds ? { day_start: todayBounds.start, day_end: todayBounds.end } : {}),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchMyData();
    } catch (error) {
      console.error("Error marking check-in:", error);
      showError("Error", error.response?.data?.message || "Failed to check in");
    }
  };

  const formatTotalToday = (sec) => {
    if (sec == null || sec < 0) return "0m";
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return h <= 0 ? `${m}m` : `${h}h ${m}m`;
  };

  const sessions = attendanceToday?.sessions || [];
  const openSession = attendanceToday?.openSession;
  const totalWorkingSeconds = attendanceToday?.totalWorkingSeconds ?? 0;
  const nowMs = useNowTickWhileOpen(openSession);
  const totalWorkingSecondsDisplay = liveTotalWorkingSeconds(totalWorkingSeconds, openSession, nowMs);
  const hasAttendanceActivity = Boolean(openSession || sessions.length > 0);

  const needsAction = jobs.filter((j) => {
    const reloc = j.relocation_status || "at_parking";
    return reloc === "at_parking" || (reloc === "at_workshop" && j.status === "completed");
  }).length;

  useLiveRefresh(fetchMyData, { interval: REFRESH_INTERVALS.OPERATIONAL });

  return (
    <CrmSkeleton name="tier8-dashboard" loading={loading} layout="tier5-dashboard">
      <div style={{ padding: 12, background: COLORS.background, minHeight: "100vh", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ marginBottom: 12 }}>
        <h1 className="crm-page-header__title">Driver Dashboard</h1>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, color: COLORS.muted, fontSize: "0.75rem" }}>
            <MapPin size={12} />
            <span>{userLocation}</span>
          </div>
        </div>

        <div
          style={{
            background: COLORS.primary,
            color: "white",
            borderRadius: 6,
            padding: "12px 14px",
            marginBottom: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Calendar size={16} />
            <div>
              <h2 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 600 }}>Today&apos;s Attendance</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.75rem", opacity: 0.9 }}>
                {new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
              </p>
            </div>
          </div>
          {hasAttendanceActivity ? (
            <button
              type="button"
              onClick={() => (openSession ? navigate("/tier8/attendance") : markCheckIn())}
              style={{
                padding: "6px 14px",
                background: "white",
                color: COLORS.primary,
                border: "none",
                borderRadius: 4,
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {openSession ? "Check out & rate" : `Total ${formatTotalToday(totalWorkingSecondsDisplay)} · Check in again`}
            </button>
          ) : (
            <button
              type="button"
              onClick={markCheckIn}
              style={{
                padding: "8px 16px",
                background: "white",
                color: COLORS.primary,
                border: "none",
                borderRadius: 4,
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Check In Now
            </button>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
            marginBottom: 12,
          }}
        >
          {[
            { icon: Briefcase, label: "Branch Jobs", value: jobStats?.total ?? jobs.length, color: "#3B82F6" },
            { icon: Truck, label: "At Workshop", value: jobStats?.at_workshop ?? 0, color: COLORS.warning },
            { icon: CheckCircle, label: "Back at Parking", value: jobStats?.back_to_parking ?? 0, color: COLORS.success },
            { icon: Target, label: "Needs Action", value: needsAction, color: "#EF4444" },
            { icon: Clock, label: "In Progress", value: jobStats?.in_progress ?? 0, color: COLORS.muted },
          ].map((stat, idx) => (
            <div
              key={idx}
              style={{
                background: "white",
                borderRadius: 6,
                padding: 10,
                border: `1px solid ${COLORS.border}`,
                borderLeft: `3px solid ${stat.color}`,
              }}
            >
              <p style={{ fontSize: "0.65rem", color: COLORS.muted, margin: "0 0 2px" }}>{stat.label}</p>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, margin: 0, color: COLORS.title }}>{stat.value}</h3>
            </div>
          ))}
        </div>

        <div style={{ background: "white", borderRadius: 6, padding: 12, border: `1px solid ${COLORS.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: "0.9rem", fontWeight: 600, color: COLORS.title }}>Recent Branch Jobs</h2>
            <button
              type="button"
              onClick={() => navigate("/tier8/jobs?tab=driving-jobs")}
              style={{
                padding: "6px 12px",
                background: `${COLORS.primary}15`,
                color: COLORS.primary,
                border: "none",
                borderRadius: 4,
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Open Driver Job →
            </button>
          </div>
          {jobs.slice(0, 5).map((job) => (
            <div
              key={job.id}
              style={{
                padding: 10,
                marginBottom: 8,
                background: COLORS.cards,
                borderRadius: 4,
                borderLeft: `3px solid ${COLORS.primary}`,
              }}
            >
              <strong>{job.job_code || job.human_code || `Job #${job.id}`}</strong>
              <span style={{ marginLeft: 8, fontSize: "0.75rem", color: COLORS.muted }}>
                {job.vehicle || "—"} · {formatRelocationLabel(job.relocation_status)}
              </span>
            </div>
          ))}
          {jobs.length === 0 && (
            <p style={{ color: COLORS.muted, fontSize: "0.8rem", margin: 0 }}>No jobs at this branch.</p>
          )}
        </div>
      </div>
    </CrmSkeleton>
  );
}
