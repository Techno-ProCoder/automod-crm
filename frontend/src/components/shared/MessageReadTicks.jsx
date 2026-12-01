import React from "react";

/** Grey single tick (sent) or blue double tick (read by all recipients). */
export default function MessageReadTicks({ isRead }) {
  const color = isRead ? "#53BDEB" : "rgba(255, 255, 255, 0.78)";
  return (
    <span
      aria-label={isRead ? "Read" : "Sent"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        lineHeight: 0,
        marginLeft: 2,
      }}
    >
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-hidden="true">
        <path
          d="M11.071 0.653a.75.75 0 0 1 1.06 0l.707.707a.75.75 0 0 1 0 1.06L5.707 9.553a.75.75 0 0 1-1.06 0L2.16 6.06a.75.75 0 0 1 1.06-1.06l2.134 2.134L11.07.653Z"
          fill={color}
          transform={isRead ? "translate(0, 1)" : undefined}
        />
        {isRead ? (
          <path
            d="M11.071 0.653a.75.75 0 0 1 1.06 0l.707.707a.75.75 0 0 1 0 1.06L5.707 9.553a.75.75 0 0 1-1.06 0L2.16 6.06a.75.75 0 0 1 1.06-1.06l2.134 2.134L11.07.653Z"
            fill={color}
            transform="translate(5, 0)"
          />
        ) : null}
      </svg>
    </span>
  );
}
