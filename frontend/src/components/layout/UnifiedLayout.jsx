import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import UnifiedNavbar from "./UnifiedNavbar";
import UnifiedSidebar from "./UnifiedSidebar";
import LiveRefreshBroadcaster from "./LiveRefreshBroadcaster";

const TIER7_SIDEBAR_COLLAPSED = 56;
const DEFAULT_SIDEBAR_WIDTH = 220;

const UnifiedLayout = ({ children }) => {
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);
  const isTier7 = location.pathname.includes("/tier7/");
  const [sidebarWidth, setSidebarWidth] = useState(
    isTier7 ? TIER7_SIDEBAR_COLLAPSED : DEFAULT_SIDEBAR_WIDTH
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!isTier7) {
      setSidebarWidth(DEFAULT_SIDEBAR_WIDTH);
    } else if (!isMobile) {
      setSidebarWidth(TIER7_SIDEBAR_COLLAPSED);
    }
  }, [isTier7, isMobile]);

  useEffect(() => {
    if (isMobile && isSidebarOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isMobile, isSidebarOpen]);

  const contentOffset = !isMobile ? sidebarWidth : 0;

  return (
    <>
    <LiveRefreshBroadcaster />
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100%",
        backgroundColor: "#FFFFFF",
        fontFamily: "'Inter', sans-serif",
        color: "#111827",
        overflow: "hidden",
      }}
    >
      {/* Sidebar */}
      <UnifiedSidebar
        isOpen={isSidebarOpen}
        isMobile={isMobile}
        onClose={() => setIsSidebarOpen(false)}
        onWidthChange={setSidebarWidth}
      />

      {/* Main Content Area */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          overflow: "hidden",
          marginLeft: contentOffset,
          transition: "margin-left 0.25s ease-in-out",
          width: isMobile ? "100%" : `calc(100% - ${contentOffset}px)`,
        }}
      >
        {/* Navbar */}
        <UnifiedNavbar onMenuClick={() => setIsSidebarOpen(!isSidebarOpen)} />

        {/* Scrollable Content */}
        <main
          className="unified-main-content"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "stretch",
            backgroundColor: "#F9FAFB",
            overflowY: "auto",
            overflowX: "hidden",
            padding: 0,
            margin: 0,
            marginTop: "64px", // Navbar height
            minHeight: 0,
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {children}
        </main>
      </div>
    </div>
    </>
  );
};

export default UnifiedLayout;