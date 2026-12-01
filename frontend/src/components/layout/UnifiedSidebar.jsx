import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { getTabsForMenuItem } from "../../utils/sidebarTabConfig";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Calendar,
  Package,
  FileText,
  UserCheck,
  DollarSign,
  Star,
  MessageSquare,
  Bell,
  MapPin,
  CalendarCheck,
  Wrench,
  Award,
  Key,
  Shield,
  ClipboardList,
  TrendingUp,
  Settings,
  Mail,
  Gift,
  Warehouse,
  ShoppingCart,
  Truck,
  FileBox,
  Percent,
  Activity,
  ChevronRight,
} from "lucide-react";

const TIER7_COLLAPSED_WIDTH = 56;
const SIDEBAR_EXPANDED_WIDTH = 220;
const SIDEBAR_FLYOUT_Z_INDEX = 10050;

const UnifiedSidebar = ({ isOpen, isMobile, onClose, onWidthChange }) => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [hoveredItem, setHoveredItem] = useState(null);
  const [expandedDropdown, setExpandedDropdown] = useState(null);
  const [tier7Hovered, setTier7Hovered] = useState(false);
  const [flyoutPos, setFlyoutPos] = useState(null);
  const itemRefs = useRef({});
  const hideFlyoutTimeoutRef = useRef(null);

  const clearHideFlyoutTimeout = useCallback(() => {
    if (hideFlyoutTimeoutRef.current) {
      clearTimeout(hideFlyoutTimeoutRef.current);
      hideFlyoutTimeoutRef.current = null;
    }
  }, []);

  const scheduleHideFlyout = useCallback(() => {
    clearHideFlyoutTimeout();
    hideFlyoutTimeoutRef.current = setTimeout(() => {
      setHoveredItem(null);
      setFlyoutPos(null);
    }, 120);
  }, [clearHideFlyoutTimeout]);

  const updateFlyoutPosition = useCallback((path) => {
    const el = itemRefs.current[path];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setFlyoutPos({
      top: rect.top,
      left: rect.right + 6,
    });
  }, []);

  const showFlyout = useCallback((path) => {
    clearHideFlyoutTimeout();
    setHoveredItem(path);
    if (!isMobile) {
      requestAnimationFrame(() => updateFlyoutPosition(path));
    }
  }, [clearHideFlyoutTimeout, isMobile, updateFlyoutPosition]);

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
  const routePrefix = `/tier${currentTier}`;
  const isTier7 = currentTier === 7;
  const isTier7Collapsed = isTier7 && !isMobile && !tier7Hovered;
  const sidebarWidth = isTier7 && !isMobile
    ? (tier7Hovered ? SIDEBAR_EXPANDED_WIDTH : TIER7_COLLAPSED_WIDTH)
    : SIDEBAR_EXPANDED_WIDTH;

  useEffect(() => {
    if (!onWidthChange) return;
    onWidthChange(isMobile ? 0 : sidebarWidth);
  }, [sidebarWidth, isMobile, onWidthChange]);

  // Reset hover/expand state when location changes to ensure transforms are reset
  useEffect(() => {
    setHoveredItem(null);
    setExpandedDropdown(null);
    setFlyoutPos(null);
  }, [location.pathname, searchParams.get("tab")]);

  useEffect(() => {
    if (!hoveredItem || isMobile) return undefined;

    const handleReposition = () => updateFlyoutPosition(hoveredItem);
    window.addEventListener("resize", handleReposition);
    const navEl = document.querySelector(".sidebar-nav-scroll");
    navEl?.addEventListener("scroll", handleReposition, { passive: true });

    return () => {
      window.removeEventListener("resize", handleReposition);
      navEl?.removeEventListener("scroll", handleReposition);
    };
  }, [hoveredItem, isMobile, sidebarWidth, updateFlyoutPosition]);

  useEffect(() => () => clearHideFlyoutTimeout(), [clearHideFlyoutTimeout]);

  // Define menu items based on tier
  const getMenuItems = (tier) => {
    const baseItems = [
      { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
      { path: `${routePrefix}/customers`, icon: Users, label: 'Customers' },
      { path: `${routePrefix}/jobs`, icon: Briefcase, label: 'Jobs' },
      { path: `${routePrefix}/staff`, icon: UserCheck, label: 'Staff' },
      { path: `${routePrefix}/attendance`, icon: CalendarCheck, label: 'Attendance' },
      { path: `${routePrefix}/inventory`, icon: Package, label: 'Inventory' },
      { path: `${routePrefix}/reports`, icon: FileText, label: 'Reports' },
      { path: `${routePrefix}/messages`, icon: MessageSquare, label: 'Messages' },
      { path: `${routePrefix}/notifications`, icon: Bell, label: 'Notifications' },
    ];

    // Tier-specific items
    switch (tier) {
      case 1:
      case '1a':
        return [
          ...baseItems,
          { path: `${routePrefix}/locations`, icon: MapPin, label: 'Locations' },
          { path: `${routePrefix}/services`, icon: Wrench, label: 'Services' },
          { path: `${routePrefix}/expertise`, icon: Award, label: 'Expertise' },
          { path: `${routePrefix}/schedule`, icon: Calendar, label: 'Booking' },
          { path: `${routePrefix}/leads-allotted`, icon: TrendingUp, label: 'Leads Management' },
          { path: `${routePrefix}/meta-dashboard`, icon: Activity, label: 'Meta Dashboard' },
          { path: `${routePrefix}/billing`, icon: DollarSign, label: 'Billing & Invoices' },
          { path: `${routePrefix}/offers`, icon: Gift, label: 'Customer Offerings' },
          // { path: `${routePrefix}/performance`, icon: Star, label: 'Performance' },
          { path: `${routePrefix}/customer-connect`, icon: Mail, label: 'Customer Connect' },
          { path: `${routePrefix}/integration-settings`, icon: Settings, label: 'Integration Settings' }
        ];
      case 2:
        return [
          ...baseItems,
          { path: `${routePrefix}/locations`, icon: MapPin, label: 'Locations' },
          { path: `${routePrefix}/services`, icon: Wrench, label: 'Services' },
          { path: `${routePrefix}/expertise`, icon: Award, label: 'Expertise' },
          { path: `${routePrefix}/schedule`, icon: Calendar, label: 'Booking' },
          { path: `${routePrefix}/leads-allotted`, icon: TrendingUp, label: 'Leads Management' },
          { path: `${routePrefix}/billing`, icon: DollarSign, label: 'Billing & Invoices' },
          // { path: `${routePrefix}/performance`, icon: Star, label: 'Performance' }
        ];
      case 3:
        return [
          ...baseItems,
          { path: `${routePrefix}/services`, icon: Wrench, label: 'Services' },
          { path: `${routePrefix}/schedule`, icon: Calendar, label: 'Booking' },
          { path: `${routePrefix}/leads-allotted`, icon: TrendingUp, label: 'Leads Management' },
          { path: `${routePrefix}/billing`, icon: DollarSign, label: 'Billing & Invoices' },
          { path: `${routePrefix}/customer-connect`, icon: Mail, label: 'Customer Connect' },
          // { path: `${routePrefix}/performance`, icon: Star, label: 'Performance' }
        ];
      case 4:
        return [
          { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
          // { path: `${routePrefix}/customers`, icon: Users, label: 'Customers' },
          { path: `${routePrefix}/jobs`, icon: Briefcase, label: 'Jobs' },
          { path: `${routePrefix}/attendance`, icon: CalendarCheck, label: 'Attendance' },
          // { path: `${routePrefix}/schedule`, icon: Calendar, label: 'Booking' },
          { path: `${routePrefix}/messages`, icon: MessageSquare, label: 'Messages' },
          { path: `${routePrefix}/notifications`, icon: Bell, label: 'Notifications' },
        ];
      case 5:
        return [
          { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
          { path: `${routePrefix}/jobs`, icon: Briefcase, label: 'My Jobs' },
          { path: `${routePrefix}/attendance`, icon: CalendarCheck, label: 'Attendance' },
          { path: `${routePrefix}/messages`, icon: MessageSquare, label: 'Messages' },
          { path: `${routePrefix}/notifications`, icon: Bell, label: 'Notifications' }
        ];
      case 7:
        return [
          { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Command Station' },
        ];
      case 8:
        return [
          { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
          { path: `${routePrefix}/jobs`, icon: Briefcase, label: 'My Jobs' },
          { path: `${routePrefix}/attendance`, icon: CalendarCheck, label: 'Attendance' },
          { path: `${routePrefix}/messages`, icon: MessageSquare, label: 'Messages' },
          { path: `${routePrefix}/notifications`, icon: Bell, label: 'Notifications' }
        ];
      case 6:
        // Store Owner / Warehouse Manager
        return [
          { path: `${routePrefix}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
          { path: `${routePrefix}/inventory`, icon: Package, label: 'Inventory' },
          { path: `${routePrefix}/sku-discounts`, icon: Percent, label: 'SKU Discounts' },
          { path: `${routePrefix}/purchase-orders`, icon: ShoppingCart, label: 'Purchase Orders' },
          { path: `${routePrefix}/internal-orders`, icon: FileBox, label: 'Branch Orders' },
          { path: `${routePrefix}/vendors`, icon: Truck, label: 'Vendors' },
          { path: `${routePrefix}/messages`, icon: MessageSquare, label: 'Messages' },
          { path: `${routePrefix}/notifications`, icon: Bell, label: 'Notifications' }
        ];
      default:
        return baseItems;
    }
  };

  const menuItems = getMenuItems(currentTier);

  const renderFlyout = () => {
    if (isMobile || !hoveredItem || !flyoutPos) return null;

    const flyoutItem = menuItems.find((menuItem) => menuItem.path === hoveredItem);
    const flyoutTabs = flyoutItem ? getTabsForMenuItem(flyoutItem.path, currentTier) : null;
    if (!flyoutItem || !Array.isArray(flyoutTabs) || flyoutTabs.length === 0) return null;

    const isFlyoutParentActive =
      location.pathname === flyoutItem.path || location.pathname.startsWith(`${flyoutItem.path}/`);
    const flyoutCurrentTab = searchParams.get("tab");

    return createPortal(
      <div
        className="nav-dropdown-flyout"
        style={{ top: flyoutPos.top, left: flyoutPos.left, zIndex: SIDEBAR_FLYOUT_Z_INDEX }}
        onMouseEnter={() => showFlyout(hoveredItem)}
        onMouseLeave={scheduleHideFlyout}
      >
        <div className="nav-dropdown">
          {flyoutTabs.map((tab) => {
            const tabHref = `${flyoutItem.path}?tab=${tab.id}`;
            const isTabActive =
              isFlyoutParentActive &&
              (flyoutCurrentTab === tab.id || (!flyoutCurrentTab && tab.id === flyoutTabs[0]?.id));

            return (
              <NavLink
                key={tab.id}
                to={tabHref}
                className="nav-dropdown-item"
                style={{
                  display: "block",
                  padding: "0.4rem 0.65rem",
                  color: isTabActive ? "#FF7A00" : "#EAEAEA",
                  backgroundColor: isTabActive ? "rgba(255, 122, 0, 0.14)" : "transparent",
                  textDecoration: "none",
                  fontSize: "0.78rem",
                  fontWeight: isTabActive ? 600 : 500,
                  whiteSpace: "nowrap",
                  lineHeight: 1.3,
                }}
              >
                {tab.label}
              </NavLink>
            );
          })}
        </div>
      </div>,
      document.body
    );
  };

  return (
    <>
      {isMobile && isOpen && (
        <div
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            zIndex: 998,
            backdropFilter: "blur(3px)",
          }}
        ></div>
      )}

      <aside
        onMouseEnter={() => {
          if (isTier7 && !isMobile) setTier7Hovered(true);
        }}
        onMouseLeave={() => {
          if (isTier7 && !isMobile) setTier7Hovered(false);
        }}
        style={{
          width: `${sidebarWidth}px`,
          height: "calc(100vh - 64px)",
          backgroundColor: "#2E2E2E",
          color: "#EAEAEA",
          position: "fixed",
          top: "64px",
          left: 0,
          zIndex: 999,
          transform: isOpen
            ? "translateX(0)"
            : isMobile
            ? `translateX(-${SIDEBAR_EXPANDED_WIDTH}px)`
            : "translateX(0)",
          transition: "width 0.25s ease-in-out, transform 0.4s ease",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          borderRight: "1px solid #3D3D3D",
          boxShadow: isTier7Collapsed ? "2px 0 8px rgba(0,0,0,0.08)" : "none",
        }}
      >
        <style>
          {`
            /* Scroll only the nav; scrollbar appears when content exceeds viewport (overflow-y: auto). */
            .sidebar-nav-scroll {
              overflow-y: auto;
              overflow-x: hidden;
              scrollbar-width: thin;
              scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
            }
            .sidebar-nav-scroll::-webkit-scrollbar {
              width: 6px;
            }
            .sidebar-nav-scroll::-webkit-scrollbar-track {
              background: transparent;
            }
            .sidebar-nav-scroll::-webkit-scrollbar-thumb {
              background: rgba(255, 255, 255, 0.22);
              border-radius: 3px;
            }
            .sidebar-nav-scroll::-webkit-scrollbar-thumb:hover {
              background: rgba(255, 255, 255, 0.35);
            }
            
            .nav-item {
              position: relative;
              overflow: hidden;
              min-height: 34px;
              flex-shrink: 0;
            }

            .nav-item::before {
              content: '';
              position: absolute;
              top: 0;
              left: -100%;
              width: 100%;
              height: 100%;
              background: linear-gradient(90deg, transparent, rgba(255, 122, 0, 0.2), transparent);
              transition: left 0.6s ease;
              pointer-events: none;
            }

            .nav-item:hover::before {
              left: 100%;
            }

            .nav-item-wrapper {
              display: flex;
              flex-direction: column;
              flex-shrink: 0;
            }

            .nav-dropdown-box {
              margin: 4px 0 2px;
              padding: 4px;
              background: rgba(0, 0, 0, 0.22);
              border: 1px solid rgba(255, 122, 0, 0.28);
              border-radius: 8px;
            }

            .nav-dropdown-flyout {
              position: fixed;
              z-index: ${SIDEBAR_FLYOUT_Z_INDEX};
              min-width: 190px;
              padding: 6px;
              background: #2E2E2E;
              border: 1px solid rgba(255, 122, 0, 0.35);
              border-radius: 8px;
              box-shadow: 4px 6px 20px rgba(0, 0, 0, 0.4);
              pointer-events: auto;
            }

            .nav-dropdown {
              display: flex;
              flex-direction: column;
              gap: 1px;
            }

            .nav-dropdown-item {
              border-radius: 5px;
            }

            .nav-dropdown-item:hover {
              background: rgba(255, 122, 0, 0.12) !important;
            }
          `}
        </style>

        {/* Franchise indicator header */}
        {user?.isFranchiseStaff && !isTier7Collapsed && (
          <div style={{
            flexShrink: 0,
            padding: "0.65rem 0.85rem",
            margin: "0.5rem 0.75rem 0",
            background: "linear-gradient(135deg, rgba(124, 58, 237, 0.15), rgba(139, 92, 246, 0.08))",
            border: "1px solid rgba(124, 58, 237, 0.3)",
            borderRadius: "8px",
            textAlign: "center"
          }}>
            <div style={{
              fontSize: "0.65rem",
              fontWeight: "600",
              color: "#c4b5fd",
              textTransform: "uppercase",
              letterSpacing: "1px",
              marginBottom: "2px"
            }}>
              Franchise
            </div>
            <div style={{
              fontSize: "0.8rem",
              fontWeight: "600",
              color: "#e9d5ff",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap"
            }}>
              {user.franchiseLocationName || "My Franchise"}
            </div>
          </div>
        )}

        <nav
          className="sidebar-nav-scroll"
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0,
            padding: isTier7Collapsed ? "0.75rem 0.5rem" : "0.75rem",
            paddingBottom: "1rem",
            gap: "0.25rem",
          }}
        >
          {menuItems.map((item) => {
            const isHovered = hoveredItem === item.path;
            const tabs = !isTier7Collapsed ? getTabsForMenuItem(item.path, currentTier) : null;
            const hasTabs = Array.isArray(tabs) && tabs.length > 0;
            const isParentActive = location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
            const currentTab = searchParams.get("tab");
            const showDropdown = hasTabs && (
              isMobile ? expandedDropdown === item.path : isHovered
            );

            const navLinkStyle = ({ isActive }) => {
              const active = isActive || isParentActive;
              const highlighted = active || isHovered;
              return {
                display: "flex",
                alignItems: "center",
                justifyContent: isTier7Collapsed ? "center" : "flex-start",
                gap: isTier7Collapsed ? 0 : "0.5rem",
                minHeight: "34px",
                color: active ? "#FFFFFF" : highlighted ? "#FFFFFF" : "#EAEAEA",
                backgroundColor: active ? "#FF7A00" : isHovered ? "rgba(255, 122, 0, 0.1)" : "transparent",
                padding: isTier7Collapsed ? "0.5rem" : "0.5rem 0.45rem 0.5rem 0.75rem",
                borderRadius: "8px",
                margin: 0,
                textDecoration: "none",
                fontWeight: 500,
                fontSize: "0.85rem",
                lineHeight: 1.2,
                transition: "background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease",
                border: active ? "1px solid rgba(255, 122, 0, 0.35)" : isHovered ? "1px solid rgba(255, 122, 0, 0.2)" : "1px solid transparent",
                boxShadow: "none",
                width: "100%",
                boxSizing: "border-box",
                position: "relative",
                overflow: "hidden",
              };
            };

            const renderNavLabel = () => (
              <span
                style={{
                  letterSpacing: "0.2px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  opacity: isTier7Collapsed ? 0 : 1,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                {item.label}
              </span>
            );

            const renderChevronSlot = () => {
              if (isTier7Collapsed || !hasTabs) return null;
              return (
                <span
                  style={{
                    marginLeft: "auto",
                    paddingLeft: "0.15rem",
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    minWidth: 14,
                  }}
                >
                  <ChevronRight
                    size={14}
                    style={{
                      opacity: 0.55,
                      transform: showDropdown ? "rotate(90deg)" : "rotate(0deg)",
                      transition: "transform 0.15s ease",
                    }}
                  />
                </span>
              );
            };

            const navLinkContent = (
              <>
                <item.icon
                  size={16}
                  color="currentColor"
                  className="nav-icon"
                  style={{ flexShrink: 0 }}
                />
                {renderNavLabel()}
                {renderChevronSlot()}
              </>
            );

            const dropdownItems = hasTabs && showDropdown && isMobile && (
              <div className="nav-dropdown-box">
                <div className="nav-dropdown">
                  {tabs.map((tab) => {
                    const tabHref = `${item.path}?tab=${tab.id}`;
                    const isTabActive =
                      isParentActive && (currentTab === tab.id || (!currentTab && tab.id === tabs[0]?.id));

                    return (
                      <NavLink
                        key={tab.id}
                        to={tabHref}
                        className="nav-dropdown-item"
                        onClick={isMobile ? onClose : undefined}
                        style={{
                          display: "block",
                          padding: "0.35rem 0.55rem",
                          color: isTabActive ? "#FF7A00" : "#B8B8B8",
                          backgroundColor: isTabActive ? "rgba(255, 122, 0, 0.14)" : "transparent",
                          textDecoration: "none",
                          fontSize: "0.74rem",
                          fontWeight: isTabActive ? 600 : 500,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          lineHeight: 1.25,
                        }}
                      >
                        {tab.label}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );

            if (!hasTabs) {
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className="nav-item"
                  title={isTier7Collapsed ? item.label : undefined}
                  style={navLinkStyle}
                  onMouseEnter={() => setHoveredItem(item.path)}
                  onMouseLeave={() => setHoveredItem(null)}
                  onClick={isMobile ? onClose : undefined}
                >
                  {navLinkContent}
                </NavLink>
              );
            }

            return (
              <div
                key={item.path}
                ref={(el) => {
                  itemRefs.current[item.path] = el;
                }}
                className="nav-item-wrapper"
                onMouseEnter={() => showFlyout(item.path)}
                onMouseLeave={() => {
                  if (!isMobile) scheduleHideFlyout();
                }}
              >
                <NavLink
                  to={item.path}
                  className="nav-item"
                  title={isTier7Collapsed ? item.label : undefined}
                  style={navLinkStyle}
                  onClick={(e) => {
                    if (isMobile) {
                      e.preventDefault();
                      setExpandedDropdown(expandedDropdown === item.path ? null : item.path);
                    }
                  }}
                >
                  {navLinkContent}
                </NavLink>
                {dropdownItems}
              </div>
            );
          })}
        </nav>

        {!isTier7Collapsed && (
        <div
          style={{
            flexShrink: 0,
            padding: "0.75rem",
            fontSize: "0.7rem",
            textAlign: "center",
            color: "#9CA3AF",
            borderTop: "1px solid #3D3D3D",
            backgroundColor: "#2E2E2E",
          }}
        >
          © 2025 AutoModCRM
        </div>
        )}
      </aside>
      {renderFlyout()}
    </>
  );
};

export default UnifiedSidebar;