import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiMenu, FiX, FiLogIn, FiUserPlus, FiLogOut, FiGrid, FiHome, FiUser } from "react-icons/fi";
import { useAuth } from "../../contexts/AuthContext";
import { getUserDashboardPath } from "../../utils/getUserDashboardPath";
import { getUserProfilePath } from "../../utils/getUserProfilePath";
import automodLogo from "../../assets/automod_logo.png";

const BRAND_ORANGE = "#E35600";

export default function HomepageNavbar({ dark = false }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const userMenuRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, loading, logout } = useAuth();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };

    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    handleResize();

    window.addEventListener("scroll", handleScroll);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const navItems = [
    { name: "Home", target: "home" },
    { name: "About", target: "about" },
    { name: "Features", target: "features" },
    { name: "Contact", target: "contact" },
  ];

  const theme = dark
    ? {
        navBg: isScrolled ? "rgba(5, 5, 5, 0.92)" : "rgba(5, 5, 5, 0.55)",
        border: "rgba(255, 255, 255, 0.08)",
        text: "#ffffff",
        subText: "#9ca3af",
        subHover: "#ff6b00",
        shadow: isScrolled ? "0 2px 24px rgba(0, 0, 0, 0.55)" : "none",
        ghostBg: "rgba(255, 255, 255, 0.04)",
        ghostBorder: "rgba(255, 255, 255, 0.18)",
      }
    : {
        navBg: isScrolled ? "rgba(255, 255, 255, 0.98)" : "rgba(255, 255, 255, 0.94)",
        border: "#e2e8f0",
        text: "#111827",
        subText: "#4b5563",
        subHover: "#0ea5e9",
        shadow: isScrolled ? "0 2px 8px rgba(15, 23, 42, 0.08)" : "0 1px 4px rgba(15, 23, 42, 0.03)",
        ghostBg: "transparent",
        ghostBorder: "#111827",
      };

  const navbarStyle = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
    background: theme.navBg,
    backdropFilter: "blur(18px)",
    borderBottom: `1px solid ${theme.border}`,
    transition: "all 0.25s ease",
    padding: "0",
    boxShadow: theme.shadow,
  };

  const navContentStyle = {
    maxWidth: "1200px",
    margin: "0 auto",
    padding: isMobile
      ? `0 max(1rem, env(safe-area-inset-right, 0px)) 0 max(1rem, env(safe-area-inset-left, 0px))`
      : "0 2rem",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    boxSizing: "border-box",
    minWidth: 0,
    height: "64px",
  };

  const logoStyle = {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "1.125rem",
    fontWeight: "700",
    color: "#111827",
    textDecoration: "none",
  };

  const brandNameStyle = {
    display: "inline-flex",
    alignItems: "center",
    whiteSpace: "nowrap",
  };

  const navItemsStyle = {
    display: "flex",
    alignItems: "center",
    gap: "1.5rem",
    listStyle: "none",
    margin: 0,
    padding: 0,
  };

  const navItemStyle = {
    color: theme.subText,
    textDecoration: "none",
    fontWeight: "500",
    transition: "color 0.3s ease",
    cursor: "pointer",
    fontSize: "0.875rem",
    background: "transparent",
    border: "none",
    padding: 0,
  };

  const buttonStyle = {
    background: "#FF7A00",
    color: "white",
    padding: "0.5rem 1rem",
    borderRadius: "6px",
    textDecoration: "none",
    fontWeight: "500",
    transition: "all 0.3s ease",
    border: "none",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    fontSize: "0.875rem",
  };

  const secondaryButtonStyle = {
    background: theme.ghostBg,
    color: theme.text,
    padding: "0.5rem 1rem",
    borderRadius: "6px",
    textDecoration: "none",
    fontWeight: "500",
    transition: "all 0.3s ease",
    border: `1px solid ${theme.ghostBorder}`,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    fontSize: "0.875rem",
  };

  const mobileMenuStyle = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0, 0, 0, 0.55)",
    zIndex: 1001,
    display: isMobileMenuOpen ? "flex" : "none",
    alignItems: "flex-start",
    justifyContent: "flex-end",
    padding: `calc(4.5rem + env(safe-area-inset-top, 0px)) max(1rem, env(safe-area-inset-right, 0px)) calc(1.5rem + env(safe-area-inset-bottom, 0px)) max(1rem, env(safe-area-inset-left, 0px))`,
    boxSizing: "border-box",
  };

  const mobileMenuContentStyle = {
    background: dark ? "linear-gradient(160deg, rgba(17, 17, 17, 0.98), rgba(10, 10, 10, 0.96))" : "white",
    border: dark ? "1px solid rgba(255, 255, 255, 0.1)" : "none",
    borderRadius: "12px",
    padding: "1.5rem",
    width: "min(320px, 100%)",
    maxHeight: "calc(100dvh - 5rem - env(safe-area-inset-top, 0px))",
    overflowY: "auto",
    boxShadow: dark ? "0 10px 40px rgba(0, 0, 0, 0.5)" : "0 10px 25px rgba(0, 0, 0, 0.1)",
    boxSizing: "border-box",
    color: dark ? "#ffffff" : "#111827",
  };

  const mobileNavLinkStyle = {
    ...navItemStyle,
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "0.75rem 0",
    borderBottom: dark ? "1px solid rgba(255, 255, 255, 0.08)" : "1px solid #f3f4f6",
    color: dark ? theme.subText : theme.subText,
  };

  const avatarStyle = {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    background: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "0.875rem",
    fontWeight: "600",
    color: "#fff",
    cursor: "pointer",
    boxShadow: "0 2px 6px rgba(255, 122, 0, 0.35)",
  };

  const userDropdownStyle = {
    position: "absolute",
    top: "calc(100% + 8px)",
    right: 0,
    backgroundColor: "#ffffff",
    borderRadius: "8px",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.12)",
    border: "1px solid #e2e8f0",
    minWidth: "180px",
    zIndex: 1002,
    display: userMenuOpen ? "block" : "none",
    overflow: "hidden",
  };

  const dropdownItemStyle = {
    padding: "0.75rem 1rem",
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    color: "#374151",
    textDecoration: "none",
    fontSize: "0.875rem",
    fontWeight: "500",
    transition: "background 0.2s ease",
    border: "none",
    background: "none",
    width: "100%",
    textAlign: "left",
    cursor: "pointer",
    boxSizing: "border-box",
  };

  const getUserInitials = () => {
    if (user?.firstName && user?.lastName) {
      return `${user.firstName[0]}${user.lastName[0]}`.toUpperCase();
    }
    if (user?.name) {
      const parts = user.name.trim().split(/\s+/);
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return parts[0][0].toUpperCase();
    }
    if (user?.email) return user.email[0].toUpperCase();
    return "U";
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setUserMenuOpen(false);
    setIsMobileMenuOpen(false);
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleNavClick = (targetId, event) => {
    if (event && event.preventDefault) {
      event.preventDefault();
    }

    if (location.pathname !== "/") {
      navigate(`/#${targetId}`);
      setIsMobileMenuOpen(false);
      return;
    }

    if (typeof window === "undefined" || typeof document === "undefined") return;

    const el = document.getElementById(targetId);
    if (!el) return;

    const navbarHeight = 80;
    const elementTop =
      el.getBoundingClientRect().top +
      (window.scrollY || window.pageYOffset || document.documentElement.scrollTop);
    const offset = Math.max(0, elementTop - navbarHeight);

    (document.scrollingElement || document.documentElement || document.body).scrollTo({
      top: offset,
      behavior: "smooth",
    });

    setIsMobileMenuOpen(false);
  };

  const renderAuthActions = (forMobile = false) => {
    if (loading) {
      return <div style={{ width: forMobile ? "100%" : 40, height: 40 }} />;
    }

    if (!isAuthenticated) {
      if (forMobile) {
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem", width: "100%" }}>
            <Link
              to="/login"
              style={{ ...secondaryButtonStyle, width: "100%", textAlign: "center", justifyContent: "center", boxSizing: "border-box" }}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <FiLogIn size={16} />
              Login
            </Link>
            <Link
              to="/signup"
              style={{ ...buttonStyle, width: "100%", textAlign: "center", justifyContent: "center", boxSizing: "border-box" }}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <FiUserPlus size={16} />
              Sign Up
            </Link>
          </div>
        );
      }

      return (
        <>
          <Link
            to="/login"
            style={secondaryButtonStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = dark ? "rgba(255,255,255,0.1)" : "#f9fafb";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = theme.ghostBg;
            }}
          >
            <FiLogIn size={16} />
            Login
          </Link>
          <Link
            to="/signup"
            style={buttonStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "translateY(-1px)";
              e.currentTarget.style.background = "#E56B00";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.background = "#FF7A00";
            }}
          >
            <FiUserPlus size={16} />
            Sign Up
          </Link>
        </>
      );
    }

    const dashboardPath = getUserDashboardPath(user);
    const profilePath = getUserProfilePath(user);

    if (forMobile) {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", width: "100%" }}>
          <Link
            to="/"
            style={{ ...secondaryButtonStyle, width: "100%", textAlign: "center", justifyContent: "center", boxSizing: "border-box" }}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <FiHome size={16} />
            Home
          </Link>
          <Link
            to={dashboardPath}
            style={{ ...buttonStyle, width: "100%", textAlign: "center", justifyContent: "center", boxSizing: "border-box" }}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <FiGrid size={16} />
            Dashboard
          </Link>
          <Link
            to={profilePath}
            style={{ ...secondaryButtonStyle, width: "100%", textAlign: "center", justifyContent: "center", boxSizing: "border-box" }}
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <FiUser size={16} />
            Profile
          </Link>
          <button
            type="button"
            style={{
              ...secondaryButtonStyle,
              width: "100%",
              textAlign: "center",
              justifyContent: "center",
              boxSizing: "border-box",
              color: "#dc2626",
              borderColor: dark ? "rgba(248, 113, 113, 0.35)" : "#fecaca",
              opacity: isLoggingOut ? 0.6 : 1,
              cursor: isLoggingOut ? "not-allowed" : "pointer",
            }}
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? (
              <>
                <span className="auth-btn-spinner" />
                Logging out...
              </>
            ) : (
              <>
                <FiLogOut size={16} />
                Logout
              </>
            )}
          </button>
        </div>
      );
    }

    return (
      <div ref={userMenuRef} style={{ position: "relative" }}>
        <div
          style={avatarStyle}
          title={user?.name || user?.email || "Account"}
          onClick={() => setUserMenuOpen((open) => !open)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setUserMenuOpen((open) => !open);
            }
          }}
          role="button"
          tabIndex={0}
          aria-haspopup="true"
          aria-expanded={userMenuOpen}
        >
          {getUserInitials()}
        </div>
        <div style={userDropdownStyle}>
          <Link
            to="/"
            style={dropdownItemStyle}
            onClick={() => setUserMenuOpen(false)}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#f9fafb";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
          >
            <FiHome size={16} />
            Home
          </Link>
          <Link
            to={dashboardPath}
            style={dropdownItemStyle}
            onClick={() => setUserMenuOpen(false)}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#f9fafb";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
          >
            <FiGrid size={16} />
            Dashboard
          </Link>
          <Link
            to={profilePath}
            style={dropdownItemStyle}
            onClick={() => setUserMenuOpen(false)}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#f9fafb";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
          >
            <FiUser size={16} />
            Profile
          </Link>
          <button
            type="button"
            style={{
              ...dropdownItemStyle,
              color: "#dc2626",
              borderTop: "1px solid #f3f4f6",
              opacity: isLoggingOut ? 0.6 : 1,
              cursor: isLoggingOut ? "not-allowed" : "pointer",
            }}
            onClick={handleLogout}
            disabled={isLoggingOut}
            onMouseEnter={(e) => {
              if (!isLoggingOut) e.currentTarget.style.background = "#fef2f2";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
          >
            {isLoggingOut ? (
              <>
                <span className="auth-btn-spinner" />
                Logging out...
              </>
            ) : (
              <>
                <FiLogOut size={16} />
                Logout
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <nav style={navbarStyle} className="homepage-navbar">
        <div style={navContentStyle} className="homepage-nav-inner">
          <Link to="/" style={logoStyle}>
            <img
              src={automodLogo}
              alt=""
              style={{
                height: isMobile ? 38 : 44,
                width: "auto",
                maxWidth: isMobile ? 120 : 150,
                objectFit: "contain",
                display: "block",
                flexShrink: 0,
              }}
            />
            <span style={brandNameStyle} className="homepage-brand-text">
              <span style={{ color: theme.text }}>Auto</span>
              <span style={{ color: BRAND_ORANGE }}>Mod</span>
            </span>
          </Link>

          <div style={{ ...navItemsStyle, display: !isMobile ? "flex" : "none" }}>
            {navItems.map((item) => (
              <a
                key={item.target}
                href={`#${item.target}`}
                style={navItemStyle}
                onClick={(e) => handleNavClick(item.target, e)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = theme.subHover;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = theme.subText;
                }}
              >
                {item.name}
              </a>
            ))}
          </div>

          <div style={{ display: !isMobile ? "flex" : "none", alignItems: "center", gap: "1rem" }}>
            {renderAuthActions(false)}
          </div>

          <button
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              display: isMobile ? "block" : "none",
              padding: "0.5rem",
              color: "#374151",
            }}
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Open menu"
          >
            <FiMenu size={24} color={theme.text} />
          </button>
        </div>
      </nav>

      <div
        style={mobileMenuStyle}
        role="presentation"
        onClick={() => setIsMobileMenuOpen(false)}
      >
        <div
          style={mobileMenuContentStyle}
          className="homepage-mobile-menu-panel"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "2rem",
            }}
          >
            <Link to="/" style={logoStyle} onClick={() => setIsMobileMenuOpen(false)}>
              <img
                src={automodLogo}
                alt=""
                style={{
                  height: 38,
                  width: "auto",
                  maxWidth: 120,
                  objectFit: "contain",
                  display: "block",
                  flexShrink: 0,
                }}
              />
              <span style={brandNameStyle} className="homepage-brand-text">
                <span style={{ color: theme.text }}>Auto</span>
                <span style={{ color: BRAND_ORANGE }}>Mod</span>
              </span>
            </Link>
            <button
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "0.5rem",
                color: theme.text,
              }}
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="Close menu"
            >
              <FiX size={24} />
            </button>
          </div>

          <div style={{ marginBottom: "2rem" }}>
            {navItems.map((item) => (
              <a
                key={item.target}
                href={`#${item.target}`}
                style={mobileNavLinkStyle}
                onClick={(e) => handleNavClick(item.target, e)}
              >
                {item.name}
              </a>
            ))}
          </div>

          {renderAuthActions(true)}
        </div>
      </div>
    </>
  );
}
