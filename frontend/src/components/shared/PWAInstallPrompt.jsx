import React, { useState, useEffect } from "react";
import { Download, X } from "lucide-react";

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone;
    if (isStandalone) return;

    const dismissed = sessionStorage.getItem("pwa-install-dismissed");
    if (dismissed) return;

    const ua = window.navigator.userAgent;
    const iOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    setIsIOS(iOS);

    if (iOS) {
      setShowPrompt(true);
      return;
    }

    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowPrompt(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowPrompt(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    sessionStorage.setItem("pwa-install-dismissed", "1");
  };

  if (!showPrompt) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "env(safe-area-inset-bottom, 16px)",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 99999,
        width: "calc(100% - 32px)",
        maxWidth: 420,
      }}
    >
      <div
        style={{
          background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)",
          borderRadius: 16,
          padding: "16px 20px",
          display: "flex",
          alignItems: "center",
          gap: 14,
          boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
          border: "1px solid rgba(249,115,22,0.3)",
        }}
      >
        <img
          src="/icons/icon-96x96.png"
          alt="AutoMod"
          style={{ width: 48, height: 48, borderRadius: 10, flexShrink: 0 }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p
            style={{
              color: "#fff",
              fontWeight: 600,
              fontSize: 14,
              margin: 0,
              lineHeight: 1.3,
            }}
          >
            Install AutoMod CRM
          </p>
          <p
            style={{
              color: "#94a3b8",
              fontSize: 12,
              margin: "4px 0 0",
              lineHeight: 1.3,
            }}
          >
            {isIOS
              ? "Tap the share button, then \"Add to Home Screen\" to receive push notifications"
              : "Install the app and enable notifications to receive alerts on your phone"}
          </p>
        </div>

        {!isIOS && (
          <button
            onClick={handleInstall}
            style={{
              background: "#f97316",
              border: "none",
              borderRadius: 10,
              padding: "8px 16px",
              color: "#fff",
              fontWeight: 600,
              fontSize: 13,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            <Download size={16} />
            Install
          </button>
        )}

        <button
          onClick={handleDismiss}
          aria-label="Dismiss"
          style={{
            background: "transparent",
            border: "none",
            color: "#64748b",
            cursor: "pointer",
            padding: 4,
            flexShrink: 0,
            display: "flex",
          }}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
