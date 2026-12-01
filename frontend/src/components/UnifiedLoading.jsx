import React from "react";

const FONT = "'Inter', system-ui, -apple-system, sans-serif";

const SIZE_PX = { sm: 24, md: 36, lg: 48 };
const BORDER_W = { sm: 2, md: 3, lg: 4 };

/**
 * Brand ring spinner — uses global `.crm-loading-ring` in index.css.
 */
export function LoadingSpinner({
  size = "md",
  className = "",
  trackColor,
  accentColor,
  style: styleProp,
}) {
  const px = SIZE_PX[size] ?? SIZE_PX.md;
  const bw = BORDER_W[size] ?? BORDER_W.md;
  const style = {
    width: px,
    height: px,
    borderWidth: bw,
    flexShrink: 0,
    ...(trackColor || accentColor
      ? {
          borderColor: trackColor ?? "#E5E7EB",
          borderTopColor: accentColor ?? "#FF7A00",
        }
      : {}),
    ...styleProp,
  };
  return (
    <div
      className={`crm-loading-ring ${className}`.trim()}
      style={style}
      role="status"
      aria-label="Loading"
    />
  );
}

/** Centered block for tabs, modals, and in-page sections. */
export function InlineLoading({
  message,
  minHeight = "120px",
  gap = 12,
  size = "md",
  trackColor,
  accentColor,
  containerStyle,
  textStyle,
  className = "",
}) {
  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight,
        gap,
        ...(containerStyle || {}),
      }}
    >
      <LoadingSpinner size={size} trackColor={trackColor} accentColor={accentColor} />
      {message != null && message !== "" ? (
        <p
          style={{
            margin: 0,
            fontSize: 13,
            color: "#6B7280",
            fontWeight: 500,
            textAlign: "center",
            ...(textStyle || {}),
          }}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Full-width loading state (inside layout) or full viewport (auth bootstrap).
 */
export function PageLoading({
  message = "Loading...",
  minHeight = "90vh",
  fullViewport = false,
  background = "#FFFFFF",
  trackColor,
  accentColor,
  messageStyle,
}) {
  const mh = fullViewport ? "100vh" : minHeight;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        minHeight: mh,
        width: "100%",
        boxSizing: "border-box",
        background,
        fontFamily: FONT,
      }}
    >
      <LoadingSpinner size="md" trackColor={trackColor} accentColor={accentColor} />
      {message != null && message !== "" ? (
        <p
          style={{
            color: "#6B7280",
            margin: "16px 0 0",
            fontSize: 14,
            fontWeight: 500,
            ...(messageStyle || {}),
          }}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

export default PageLoading;
