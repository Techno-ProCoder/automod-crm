import React, { useMemo, useRef, useEffect } from "react";
import {
  CRM_CHAT_PANEL_BG,
  buildChatTimeline,
  formatBubbleTime,
  resolveMessageReadStatus,
} from "../../utils/chatMessageDisplay";
import MessageReadTicks from "./MessageReadTicks";

const PRIMARY = "#FF7A00";

/**
 * WhatsApp-style thread: date chips + inline time on bubbles; orange-themed chat background.
 */
export default function ChatMessagesThread({
  messages,
  isMine,
  getText,
  getCreatedAtRaw,
  getSenderLabel,
  getReadStatus,
  showReadReceipts = true,
  style,
  className,
}) {
  const timeline = useMemo(
    () =>
      buildChatTimeline(messages, {
        isMine,
        getText,
        getCreatedAtRaw,
        getSenderLabel,
        getReadStatus:
          getReadStatus ?? ((m) => resolveMessageReadStatus(m)),
      }),
    [messages, isMine, getText, getCreatedAtRaw, getSenderLabel, getReadStatus]
  );

  const bottomRef = useRef(null);
  const prevLenRef = useRef(messages?.length ?? 0);

  useEffect(() => {
    const len = messages?.length ?? 0;
    if (len !== prevLenRef.current) {
      prevLenRef.current = len;
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  return (
    <div
      className={className}
      style={{
        flex: 1,
        padding: "12px",
        overflowY: "auto",
        background: CRM_CHAT_PANEL_BG,
        backgroundAttachment: "local",
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        minHeight: 0,
        ...style,
      }}
    >
      {timeline.map((row) => {
        if (row.type === "day") {
          return (
            <div
              key={row.key}
              style={{
                display: "flex",
                justifyContent: "center",
                margin: "8px 0",
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#5C4033",
                  background: "rgba(255, 255, 255, 0.92)",
                  padding: "6px 14px",
                  borderRadius: "999px",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                  border: "1px solid rgba(255, 122, 0, 0.2)",
                }}
              >
                {row.label}
              </span>
            </div>
          );
        }

        const mine = row.isMine;
        const timeStr = row.at ? formatBubbleTime(row.at) : "";
        const senderLabel = !mine && row.senderLabel ? row.senderLabel : null;

        return (
          <div
            key={row.key}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: mine ? "flex-end" : "flex-start",
              gap: "2px",
            }}
          >
            {senderLabel ? (
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  color: PRIMARY,
                  marginLeft: mine ? 0 : "4px",
                  marginRight: mine ? "4px" : 0,
                }}
              >
                {senderLabel}
              </span>
            ) : null}
            <div
              style={{
                display: "flex",
                justifyContent: mine ? "flex-end" : "flex-start",
                width: "100%",
              }}
            >
            <div
              style={{
                maxWidth: "min(75%, 520px)",
                padding: "6px 10px 8px 10px",
                borderRadius: mine ? "10px 10px 4px 10px" : "10px 10px 10px 4px",
                backgroundColor: mine ? PRIMARY : "#FFFFFF",
                color: mine ? "#FFFFFF" : "#1A1A1A",
                border: mine ? "none" : "1px solid rgba(229, 229, 229, 0.95)",
                boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "flex-end",
                  gap: "6px 8px",
                }}
              >
                <span
                  style={{
                    fontSize: "0.9rem",
                    lineHeight: 1.45,
                    wordBreak: "break-word",
                    flex: "1 1 auto",
                    minWidth: 0,
                    textAlign: "left",
                  }}
                >
                  {row.text}
                </span>
                {timeStr || (mine && showReadReceipts) ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "flex-end",
                      gap: 2,
                      fontSize: "11px",
                      opacity: mine ? 0.88 : 0.55,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      alignSelf: "flex-end",
                      lineHeight: 1.2,
                    }}
                  >
                    {timeStr ? <span>{timeStr}</span> : null}
                    {mine && showReadReceipts ? (
                      <MessageReadTicks isRead={row.isRead} />
                    ) : null}
                  </span>
                ) : null}
              </div>
            </div>
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} aria-hidden="true" />
    </div>
  );
}
