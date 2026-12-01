import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from 'axios';
import {
  Users,
  Briefcase,
  DollarSign,
  MapPin,
  Package,
  BarChart3,
  CheckCircle,
  Clock,
  TrendingUp,
  ListOrdered,
  Activity,
  Target
} from 'lucide-react';
import { getApiUrl } from '../../utils/apiPrefix';
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

// Color Scheme matching Tier 1
const COLORS = {
  background: "#FFFFFF",
  title: "#1A1A1A",
  body: "#4B4B4B",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  primaryButton: "#FF7A00",
  primaryButtonText: "#FFFFFF",
  hover: "#E56B00",
  icon: "#2E2E2E",
  success: "#10B981",
  error: "#FF5757",
  warning: "#F59E0B",
  graph1: "#FF7A00",
  graph2: "#8A8A8A",
  graph3: "#10B981",
  graph4: "#FFA94D",
};

const cardBase = {
  background: COLORS.cards,
  backdropFilter: "blur(10px)",
  borderRadius: "6px",
  border: `1px solid ${COLORS.border}`,
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  padding: "0.6rem",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  cursor: "default",
  minHeight: "260px",
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
};

const Tier3Dashboard = () => {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [analytics, setAnalytics] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || user.locationName || 'Location Not Set');
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('analytics/dashboard'), {
        headers: { Authorization: `Bearer ${token}` },
        params: { period: 30 },
      });

      if (response.data.success) {
        setAnalytics(response.data.analytics);
      }
      setLoading(false);
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setLoading(false);
    }
  };

  const cardHoverStyle = {
    transform: "translateY(-1px)",
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
    borderColor: COLORS.graph1,
  };

  const cardLeaveStyle = {
    transform: "translateY(0)",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
    borderColor: COLORS.border,
  };

  const jobStatusData = [
    { name: 'Not Started', value: analytics?.jobs?.by_status?.not_started || 0, color: COLORS.graph2 },
    { name: 'Waiting', value: analytics?.jobs?.by_status?.waiting || 0, color: '#64748B' },
    { name: 'In Progress', value: analytics?.jobs?.by_status?.in_progress || 0, color: COLORS.graph4 },
    { name: 'Completed', value: analytics?.jobs?.by_status?.completed || 0, color: COLORS.graph3 },
    { name: 'Cancelled', value: analytics?.jobs?.by_status?.cancelled || 0, color: COLORS.error }
  ];

  const totalJobs = jobStatusData.reduce((sum, job) => sum + job.value, 0);
  const inventoryOnHand = analytics?.inventory?.total ?? 0;

  const statCards = [
    {
      title: 'Store Jobs',
      value: analytics?.jobs?.total || 0,
      icon: Briefcase,
      color: COLORS.graph1,
      subtitle: 'Your location only'
    },
    {
      title: 'Store Revenue',
      value: formatMoney(analytics?.revenue?.total || 0),
      icon: DollarSign,
      color: COLORS.success,
      subtitle: 'Read-only',
      readOnly: true
    },
    {
      title: 'Store Customers',
      value: analytics?.customers?.total || 0,
      icon: Users,
      color: COLORS.warning,
      subtitle: 'Active customers'
    },
    {
      title: 'Store Inventory',
      value: inventoryOnHand,
      icon: Package,
      color: COLORS.graph4,
      subtitle: 'Units in stock'
    }
  ];

  const sectionTitle = {
    fontSize: "0.8rem",
    fontWeight: 700,
    marginBottom: "0.5rem",
    color: COLORS.title,
    letterSpacing: "-0.01em",
    display: "flex",
    alignItems: "center",
    gap: "0.3rem",
  };

  useLiveRefresh(fetchDashboardData);

  return (
    <CrmSkeleton name="tier3-dashboard" loading={loading} layout="tier3-dashboard">
    <div
      style={{
        padding: "0.4rem",
        fontFamily: "Inter, system-ui, sans-serif",
        background: COLORS.background,
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
        minWidth: 0,
      }}
    >
      <style>
        {`
        *::-webkit-scrollbar{width:0;height:0}
        @keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes cardFadeUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .tier3-dashboard-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
          gap: 0.4rem;
          min-width: 0;
        }
        @media (max-width: 640px) {
          .tier3-dashboard-stats {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 380px) {
          .tier3-dashboard-stats {
            grid-template-columns: 1fr;
          }
        }
        .tier3-dashboard-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 0.4rem;
          flex: 1;
          min-width: 0;
        }
        @media (max-width: 1024px) {
          .tier3-dashboard-grid {
            grid-template-columns: 1fr;
          }
        }
        `}
      </style>

      {/* Compact header matching Tier 1 density */}
      <div style={{ marginBottom: "0.1rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
        <div>
          <h1 className="crm-page-header__title">
            Store Manager Dashboard
          </h1>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              marginTop: "2px",
              fontSize: "0.65rem",
              fontWeight: 600,
              color: COLORS.graph1,
            }}
          >
            <MapPin size={10} />
            <span>{userLocation || 'Location Not Set'}</span>
          </div>
        </div>
        <button
          onClick={fetchDashboardData}
          style={{
            background: COLORS.background,
            color: "#344054",
            padding: "4px 8px",
            borderRadius: "4px",
            border: "1px solid #D0D5DD",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: "4px",
            cursor: "pointer",
            fontSize: "0.65rem",
            transition: "all 0.2s ease",
          }}
        >
          ⟳ Refresh
        </button>
      </div>

      {/* Stats Cards */}
      <div className="tier3-dashboard-stats">
        {statCards.map((s, i) => (
          <div
            key={i}
            style={{
              ...cardBase,
              minHeight: 0,
              height: "auto",
              padding: "0.5rem",
              transform: "translateY(20px)",
              opacity: 0,
              animation: `cardFadeUp 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards ${i * 0.1}s`,
              minWidth: 0,
            }}
            onMouseEnter={(e) => {
              Object.assign(e.currentTarget.style, cardHoverStyle);
            }}
            onMouseLeave={(e) => {
              Object.assign(e.currentTarget.style, cardLeaveStyle);
            }}
          >
            <div style={{ display: "flex", alignItems: "center", marginBottom: "0.4rem" }}>
              <div
                style={{
                  position: "relative",
                  padding: "0.3rem",
                  background: `linear-gradient(135deg, ${s.color}, ${s.color}dd)`,
                  width: "1rem",
                  height: "1rem",
                  borderRadius: "50%",
                  boxShadow: `0 1px 4px ${s.color}50`,
                }}
              >
                <s.icon
                  size={10}
                  color="white"
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>
              <div
                style={{
                  marginLeft: "0.4rem",
                  color: COLORS.title,
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  flex: 1,
                }}
              >
                {s.title}
              </div>
            </div>
            <div>
              <p
                style={{
                  margin: "0.1rem 0",
                  color: COLORS.title,
                  fontSize: "1.1rem",
                  fontWeight: 700,
                  textAlign: "left",
                  letterSpacing: "-0.02em",
                }}
              >
                {s.value}
              </p>
              <div
                style={{
                  fontSize: "0.65rem",
                  color: COLORS.body,
                  marginBottom: "0.2rem",
                  fontWeight: 600,
                }}
              >
                {s.readOnly && '🔒 '}
                {s.subtitle}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Main Grid */}
      <div className="tier3-dashboard-grid">
        {/* Job Status Distribution - Tier 1 style flat rows */}
        <div
          style={{
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.2s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div style={sectionTitle}>
            <ListOrdered size={12} color={COLORS.icon} />
            Job Status Distribution
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.6rem", justifyContent: "center", minWidth: 0 }}>
            {jobStatusData.map((job, index) => {
              const percentage = totalJobs > 0 ? (job.value / totalJobs) * 100 : 0;
              return (
                <div key={index} style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.title, minWidth: "70px" }}>
                    {job.name}
                  </div>
                  <div style={{ flex: 1, background: COLORS.border, borderRadius: "4px", height: "8px", overflow: "hidden", minWidth: 0 }}>
                    <div
                      style={{
                        width: `${percentage}%`,
                        height: "100%",
                        background: job.color,
                        borderRadius: "4px",
                        transition: "width 0.8s ease"
                      }}
                    />
                  </div>
                  <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.body, minWidth: "30px", textAlign: "right" }}>
                    {job.value}
                  </div>
                </div>
              );
            })}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.5rem", paddingTop: "0.5rem", borderTop: `1px solid ${COLORS.border}` }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: COLORS.title }}>Total Jobs</div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: COLORS.graph1 }}>{totalJobs}</div>
            </div>
          </div>
        </div>

        {/* Today's Performance */}
        <div
          style={{
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.3s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div style={sectionTitle}>
            <TrendingUp size={12} color={COLORS.icon} />
            Today's Performance
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.35rem", justifyContent: "center" }}>
            {[
              { icon: BarChart3, label: "Active Jobs", value: analytics?.jobs?.by_status?.in_progress || 0, color: COLORS.graph4 },
              { icon: Users, label: "Active Staff", value: analytics?.staff?.active || 0, color: COLORS.graph1 },
              { icon: CheckCircle, label: "Completed", value: analytics?.jobs?.by_status?.completed || 0, color: COLORS.success },
              { icon: Clock, label: "Not Started", value: analytics?.jobs?.by_status?.not_started || 0, color: COLORS.graph2 },
              { icon: Clock, label: "Waiting", value: analytics?.jobs?.by_status?.waiting || 0, color: '#64748B' },
            ].map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  padding: "0.25rem 0",
                }}
              >
                <div
                  style={{
                    width: "1rem",
                    height: "1rem",
                    background: item.color,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <item.icon size={10} color="white" />
                </div>
                <div style={{ flex: 1, fontSize: "0.7rem", fontWeight: 600, color: COLORS.body }}>{item.label}</div>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: COLORS.title }}>{item.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Store Metrics Summary */}
        <div
          style={{
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.4s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div style={sectionTitle}>
            <Activity size={12} color={COLORS.icon} />
            Store Metrics Summary
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.35rem", justifyContent: "center" }}>
            {[
              { icon: Package, label: "Avg Jobs/Day", value: totalJobs > 0 ? Math.round((totalJobs / 30) * 10) / 10 : 0, color: COLORS.graph1 },
              { icon: Users, label: "Customers/Job", value: analytics?.customers?.total && totalJobs > 0 ? Math.round((analytics.customers.total / totalJobs) * 10) / 10 : 0, color: COLORS.graph3 },
              { icon: Target, label: "Completion Rate", value: totalJobs > 0 ? `${Math.round((analytics?.jobs?.by_status?.completed || 0) / totalJobs * 100)}%` : "0%", color: COLORS.success },
              { icon: Clock, label: "Waiting Jobs", value: analytics?.jobs?.by_status?.waiting || 0, color: COLORS.graph2 },
            ].map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  padding: "0.25rem 0",
                }}
              >
                <div
                  style={{
                    width: "1rem",
                    height: "1rem",
                    background: item.color,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <item.icon size={10} color="white" />
                </div>
                <div style={{ flex: 1, fontSize: "0.7rem", fontWeight: 600, color: COLORS.body }}>{item.label}</div>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: COLORS.title }}>{item.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Weekly Overview */}
        <div
          style={{
            ...cardBase,
            animation: "fadeInUp 0.6s ease 0.5s both"
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div style={sectionTitle}>
            <TrendingUp size={12} color={COLORS.icon} />
            Weekly Overview
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.35rem", justifyContent: "center" }}>
            {[
              { label: "Jobs This Period", value: analytics?.jobs?.total || 0 },
              { label: "Completed Jobs", value: analytics?.jobs?.by_status?.completed || 0 },
              { label: "Store Customers", value: analytics?.customers?.total || 0 },
              { label: "Revenue", value: `${getCurrSym()}${((analytics?.revenue?.total || 0) / 1000).toFixed(0)}K` },
              { label: "Units In Stock", value: inventoryOnHand },
            ].map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "0.25rem 0",
                  borderBottom: idx < 4 ? `1px solid ${COLORS.border}` : "none",
                }}
              >
                <div style={{ fontSize: "0.7rem", fontWeight: 600, color: COLORS.body }}>{item.label}</div>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: COLORS.title }}>{item.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
    </CrmSkeleton>
  );
};

export default Tier3Dashboard;
