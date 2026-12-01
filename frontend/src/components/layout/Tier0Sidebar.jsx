import React, { useState } from 'react';
import { NavLink, Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Building2, 
  MapPin, 
  Users, 
  BarChart3, 
  FileText, 
  Shield, 
  Database,
  Activity,
  LogOut,
  Loader2,
  Rocket,
  MessageSquare,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getTabsForMenuItem } from '../../utils/sidebarTabConfig';

const Tier0Sidebar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, logout } = useAuth();
  const [hoveredItem, setHoveredItem] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const menuItems = [
    { path: '/tier0/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/tier0/companies', icon: Building2, label: 'Companies' },
    { path: '/tier0/locations', icon: MapPin, label: 'Locations' },
    { path: '/tier0/user-management', icon: Users, label: 'User Management' },
    { path: '/tier0/system-analytics', icon: BarChart3, label: 'System Analytics' },
    { path: '/tier0/audit-logs', icon: FileText, label: 'Audit Logs' },
    { path: '/tier0/system-health', icon: Activity, label: 'System Health' },
    { path: '/tier0/database', icon: Database, label: 'Database Admin' },
    { path: '/tier0/feedback', icon: MessageSquare, label: 'Feedback' },
    { path: '/tier0/onboarding', icon: Rocket, label: 'Onboarding' },
  ];

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const renderMenuItem = (item) => {
    const tabs = getTabsForMenuItem(item.path, 0);
    const hasTabs = Array.isArray(tabs) && tabs.length > 0;
    const isParentActive = location.pathname === item.path;
    const currentTab = searchParams.get('tab');
    const showDropdown = hasTabs && hoveredItem === item.path;

    const linkClass = ({ isActive }) =>
      `sidebar-nav-item ${isActive || (isParentActive && !currentTab) ? 'active' : ''}`;

    if (!hasTabs) {
      return (
        <NavLink
          key={item.path}
          to={item.path}
          className={linkClass}
        >
          <item.icon />
          <span>{item.label}</span>
        </NavLink>
      );
    }

    return (
      <div
        key={item.path}
        className="sidebar-nav-item-wrapper"
        onMouseEnter={() => setHoveredItem(item.path)}
        onMouseLeave={() => setHoveredItem(null)}
      >
        <NavLink to={item.path} className={linkClass}>
          <item.icon />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
          <span style={{ marginLeft: "auto", paddingLeft: "0.15rem", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "flex-end", minWidth: 14 }}>
            <ChevronRight
              size={14}
              className="sidebar-nav-chevron"
              style={{
                transform: showDropdown ? 'rotate(90deg)' : 'rotate(0deg)',
                transition: 'transform 0.15s ease',
                opacity: 0.55,
              }}
            />
          </span>
        </NavLink>
        {showDropdown && (
          <div className="sidebar-nav-dropdown">
            {tabs.map((tab) => {
              const isTabActive = isParentActive && (currentTab === tab.id || (!currentTab && tab.id === tabs[0]?.id));
              return (
                <NavLink
                  key={tab.id}
                  to={`${item.path}?tab=${tab.id}`}
                  className={`sidebar-nav-dropdown-item ${isTabActive ? 'active' : ''}`}
                >
                  {tab.label}
                </NavLink>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="tier0-sidebar">
      {/* Logo/Brand — homepage when logged in */}
      <Link to="/" className="sidebar-brand" title="Go to homepage" style={{ textDecoration: "none", color: "inherit" }}>
        <div className="sidebar-brand-content">
          <div className="sidebar-logo">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <div className="sidebar-brand-text">
            <h2>Superadmin</h2>
            <p>Tier 0 Portal</p>
          </div>
        </div>
      </Link>

      {/* Navigation */}
      <nav className="sidebar-nav">
        {menuItems.map(renderMenuItem)}
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="sidebar-user-avatar">
            <span>{user?.email?.charAt(0).toUpperCase() || 'SA'}</span>
          </div>
          <div className="sidebar-user-info">
            <p className="sidebar-user-name">{user?.name || 'System Admin'}</p>
            <p className="sidebar-user-email">{user?.email || 'admin@system.com'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="sidebar-logout-btn"
        >
          {isLoggingOut ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <LogOut size={18} />
          )}
          <span>{isLoggingOut ? 'Logging out...' : 'Logout'}</span>
        </button>
      </div>
    </div>
  );
};

export default Tier0Sidebar;
