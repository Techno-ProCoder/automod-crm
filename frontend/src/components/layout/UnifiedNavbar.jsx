import React, { useState, useRef, useEffect } from "react";
import { Bell, Home, LayoutDashboard, Loader2, LogOut, Menu, MessageSquare, User } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { useNotificationStats } from "../../contexts/NotificationStatsContext";
import { useMessageStats } from "../../contexts/MessageStatsContext";
import { getUserDashboardPath } from "../../utils/getUserDashboardPath";
import { getUserProfilePath } from "../../utils/getUserProfilePath";
import automodLogo from "../../assets/automod_logo.png";

const BRAND_ORANGE = "#E35600";
export default function UnifiedNavbar({ onMenuClick }) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);
  const notificationStats = useNotificationStats();
  const messageStats = useMessageStats();
  const notificationCount = notificationStats?.unreadCount ?? 0;
  const messageCount = messageStats?.unreadChatsCount ?? 0;
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setDropdownOpen(false);
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const getUserDisplayName = () => {
    if (user?.firstName && user?.lastName)
      return `${user.firstName} ${user.lastName}`.trim();
    if (user?.name) return String(user.name).trim();
    if (user?.businessName) return user.businessName;
    return user?.email || "User";
  };

  const getUserInitial = () => {
    const displayName = getUserDisplayName();
    if (displayName && displayName !== "User") {
      const firstPart = displayName.split(/\s+/)[0];
      return (firstPart?.[0] || displayName[0]).toUpperCase();
    }
    if (user?.email) return user.email[0].toUpperCase();
    return "U";
  };

  const getUserTierLabel = () => {
    const tier = user?.tierLevel ?? user?.tier_level;
    if (tier == null || tier === "") return "—";
    const n = Number(tier);
    if (Number.isNaN(n)) return "—";
    if (n === 11) return "Tier 1A";
    if (n === 6) return "Warehouse Manager";
    if (n === 7) return "Command Station";
    if (n === 8) return "Driver";
    return `Tier ${n}`;
  };

  // Get current tier from URL path (tier1a before tier1 so more specific match first)
  const getCurrentTier = () => {
    const path = window.location.pathname;
    if (path.includes('/tier1a/')) return '1a';
    if (path.includes('/tier1/')) return 1;
    if (path.includes('/tier2/')) return 2;
    if (path.includes('/tier3/')) return 3;
    if (path.includes('/tier4/')) return 4;
    if (path.includes('/tier5/')) return 5;
    if (path.includes('/tier6/')) return 6;
    if (path.includes('/tier7/')) return 7;
    if (path.includes('/tier8/')) return 8;
    return 1;
  };

  const currentTier = getCurrentTier();

  const navbarStyle = {
    height: "64px",
    backgroundColor: "#FFFFFF",
    borderBottom: "1px solid #E5E5E5",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 1rem",
    boxSizing: "border-box",
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.06)",
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    width: "100%",
    backdropFilter: "blur(8px)",
  };

  const brandHeadingStyle = {
    display: "flex",
    alignItems: "center",
    gap: isMobile ? "0.45rem" : "0.65rem",
    margin: 0,
    fontSize: isMobile ? "1.125rem" : "1.375rem",
    fontWeight: "700",
    letterSpacing: "-0.025em",
    lineHeight: 1,
    minWidth: 0,
  };

  /** Keeps "Auto" + "Mod" flush; h1 gap only between logo and this block */
  const brandNameStyle = {
    display: "inline-flex",
    alignItems: "center",
    whiteSpace: "nowrap",
  };

  const rightSectionStyle = {
    display: "flex",
    alignItems: "center",
    gap: "1rem",
    position: "relative",
  };

  const userProfilePillStyle = {
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    padding: isMobile ? "0.25rem" : "0.375rem 0.75rem 0.375rem 0.375rem",
    borderRadius: "9999px",
    backgroundColor: "#f9f9f9",
    border: "1px solid #E5E5E5",
    cursor: "pointer",
    transition: "all 0.2s ease",
    maxWidth: isMobile ? "44px" : "240px",
  };

  const avatarStyle = {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    background: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "0.875rem",
    fontWeight: "600",
    color: "#fff",
    flexShrink: 0,
    boxShadow: "0 2px 4px rgba(255, 122, 0, 0.3)",
  };

  const userInfoStyle = {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    overflow: "hidden",
  };

  const userNameStyle = {
    fontSize: "0.875rem",
    fontWeight: "600",
    color: "#2E2E2E",
    lineHeight: 1.2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };

  const userTierStyle = {
    fontSize: "0.75rem",
    fontWeight: "400",
    color: "#6B7280",
    lineHeight: 1.2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };

  const iconButtonStyle = {
    position: "relative",
    color: "#2E2E2E",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    textDecoration: "none",
    padding: "0.5rem",
    borderRadius: "8px",
    transition: "all 0.2s ease",
    backgroundColor: "#f9f9f9",
    border: "1px solid #E5E5E5",
  };

  const notificationBadgeStyle = {
    position: "absolute",
    top: "2px",
    right: "2px",
    background: "#FF7A00",
    color: "#fff",
    fontSize: "11px",
    fontWeight: "700",
    padding: "2px 6px",
    borderRadius: "999px",
    minWidth: "18px",
    height: "18px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const dropdownMenuStyle = {
    position: "absolute",
    top: "calc(100% + 8px)",
    right: "0",
    backgroundColor: "#ffffff",
    borderRadius: "8px",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.1)",
    border: "1px solid #E5E5E5",
    minWidth: "220px",
    zIndex: 1001,
    display: dropdownOpen ? "block" : "none",
    overflow: "hidden",
  };

  const dropdownUserHeaderStyle = {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    padding: "0.875rem 1rem",
    backgroundColor: "#f9f9f9",
    borderBottom: "1px solid #E5E5E5",
  };

  const dropdownAvatarStyle = {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    background: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "0.9375rem",
    fontWeight: "600",
    color: "#fff",
    flexShrink: 0,
    boxShadow: "0 2px 4px rgba(255, 122, 0, 0.3)",
  };

  const dropdownItemStyle = {
    padding: "0.75rem 1rem",
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    color: "#4B4B4B",
    textDecoration: "none",
    transition: "all 0.2s ease",
    border: "none",
    background: "none",
    width: "100%",
    textAlign: "left",
    fontSize: "0.875rem",
    cursor: "pointer",
  };

  const dropdownDividerStyle = {
    height: "1px",
    backgroundColor: "#E5E5E5",
    margin: "0.25rem 0",
  };

  return (
    <header style={navbarStyle}>
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        {isMobile && (
          <button
            onClick={onMenuClick}
            style={{
              background: "none",
              border: "none",
              color: "#2E2E2E",
              fontSize: "1.5rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0.5rem",
              borderRadius: "8px",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "#F5F5F5";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <Menu size={24} />
          </button>
        )}
        <Link
          to="/"
          style={{ ...brandHeadingStyle, textDecoration: "none", cursor: "pointer" }}
          title="Go to homepage"
        >
          <img
            src={automodLogo}
            alt=""
            style={{
              height: isMobile ? 36 : 48,
              width: "auto",
              maxWidth: isMobile ? 120 : 170,
              objectFit: "contain",
              display: "block",
              flexShrink: 0,
            }}
          />
          <span style={brandNameStyle}>
            <span style={{ color: "#2E2E2E" }}>Auto</span>
            <span style={{ color: BRAND_ORANGE }}>Mod</span>
          </span>
        </Link>
        {user?.isFranchiseStaff && !isMobile && (
          <span style={{
            fontSize: '0.7rem',
            fontWeight: '600',
            color: '#7C3AED',
            background: 'rgba(124, 58, 237, 0.08)',
            border: '1px solid rgba(124, 58, 237, 0.25)',
            padding: '3px 10px',
            borderRadius: '16px',
            marginLeft: '0.75rem',
            letterSpacing: '0.3px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            whiteSpace: 'nowrap'
          }}>
            <span style={{ fontSize: '0.65rem' }}>&#9670;</span>
            {user.franchiseLocationName || 'Franchise'}
          </span>
        )}
      </div>

      <div style={rightSectionStyle} ref={dropdownRef}>
        {currentTier !== 7 && (
          <>
            {/* Messages Icon */}
            <Link
              to={`/tier${currentTier}/messages`}
              style={iconButtonStyle}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#F5F5F5";
                e.currentTarget.style.color = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "#f9f9f9";
                e.currentTarget.style.color = "#2E2E2E";
              }}
            >
              <MessageSquare size={22} />
              {messageCount > 0 && (
                <span style={notificationBadgeStyle}>
                  {messageCount > 99 ? "99+" : messageCount}
                </span>
              )}
            </Link>

            {/* Notifications Icon */}
            <Link
              to={`/tier${currentTier}/notifications`}
              style={iconButtonStyle}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#F5F5F5";
                e.currentTarget.style.color = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "#f9f9f9";
                e.currentTarget.style.color = "#2E2E2E";
              }}
            >
              <Bell size={22} />
              {notificationCount > 0 && (
                <span style={notificationBadgeStyle}>
                  {notificationCount > 99 ? '99+' : notificationCount}
                </span>
              )}
            </Link>
          </>
        )}

        {/* User menu — click to open/close */}
        <div style={{ position: "relative" }}>
          <div
            style={userProfilePillStyle}
            onClick={() => setDropdownOpen((open) => !open)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setDropdownOpen((open) => !open);
              }
            }}
            role="button"
            tabIndex={0}
            aria-haspopup="true"
            aria-expanded={dropdownOpen}
            title={`${getUserDisplayName()} — ${getUserTierLabel()}`}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "#F5F5F5";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "#f9f9f9";
            }}
          >
            <div style={avatarStyle}>{getUserInitial()}</div>
            {!isMobile && (
              <div style={userInfoStyle}>
                <span style={userNameStyle}>{getUserDisplayName()}</span>
                <span style={userTierStyle}>{getUserTierLabel()}</span>
              </div>
            )}
          </div>

          <div style={dropdownMenuStyle}>
            <div style={dropdownUserHeaderStyle}>
              <div style={dropdownAvatarStyle}>{getUserInitial()}</div>
              <div style={userInfoStyle}>
                <span style={userNameStyle}>{getUserDisplayName()}</span>
                <span style={userTierStyle}>{getUserTierLabel()}</span>
              </div>
            </div>
            <Link
              to="/"
              style={dropdownItemStyle}
              onClick={() => setDropdownOpen(false)}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#F5F5F5";
                e.currentTarget.style.color = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = "#4B4B4B";
              }}
            >
              <Home size={16} />
              Home
            </Link>
            <Link
              to={getUserDashboardPath(user)}
              style={dropdownItemStyle}
              onClick={() => setDropdownOpen(false)}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#F5F5F5";
                e.currentTarget.style.color = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = "#4B4B4B";
              }}
            >
              <LayoutDashboard size={16} />
              Dashboard
            </Link>
            <Link
              to={getUserProfilePath(user)}
              style={dropdownItemStyle}
              onClick={() => setDropdownOpen(false)}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#F5F5F5";
                e.currentTarget.style.color = "#FF7A00";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = "#4B4B4B";
              }}
            >
              <User size={16} />
              Profile
            </Link>
            <div style={dropdownDividerStyle} />
            <button
              type="button"
              style={{
                ...dropdownItemStyle,
                color: "#DC2626",
                opacity: isLoggingOut ? 0.6 : 1,
                cursor: isLoggingOut ? "not-allowed" : "pointer",
              }}
              onClick={handleLogout}
              disabled={isLoggingOut}
              onMouseEnter={(e) => {
                if (!isLoggingOut) e.currentTarget.style.backgroundColor = "#FEE2E2";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              {isLoggingOut ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <LogOut size={16} />
              )}
              {isLoggingOut ? "Logging out..." : "Logout"}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}