import React, { useState, useEffect } from "react";
import { WifiOff, RefreshCw } from "lucide-react";

export default function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showBanner, setShowBanner] = useState(!navigator.onLine);

  useEffect(() => {
    const goOffline = () => {
      setIsOffline(true);
      setShowBanner(true);
    };
    const goOnline = () => {
      setIsOffline(false);
      setTimeout(() => setShowBanner(false), 3000);
    };

    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!showBanner) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 99998,
        padding: "env(safe-area-inset-top, 0) 0 0",
      }}
    >
      <div
        style={{
          background: isOffline ? "#dc2626" : "#16a34a",
          color: "#fff",
          textAlign: "center",
          padding: "8px 16px",
          fontSize: 13,
          fontWeight: 500,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          transition: "background 0.3s ease",
        }}
      >
        {isOffline ? (
          <>
            <WifiOff size={15} />
            You are offline. Some features may be unavailable.
            <button
              onClick={() => window.location.reload()}
              style={{
                background: "rgba(255,255,255,0.2)",
                border: "none",
                borderRadius: 6,
                padding: "4px 10px",
                color: "#fff",
                fontSize: 12,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <RefreshCw size={12} /> Retry
            </button>
          </>
        ) : (
          "Back online!"
        )}
      </div>
    </div>
  );
}
