import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import axios from "axios";
import { FiSend, FiSearch, FiChevronLeft, FiUsers, FiMessageCircle, FiPlus, FiInfo } from "react-icons/fi";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { showError } from "./NotificationContainer";
import CrmSkeleton from "./CrmSkeleton";
import ChatMessagesThread from "./ChatMessagesThread";
import NewChatGroupModal from "./NewChatGroupModal";
import ChatInfoPanel from "./ChatInfoPanel";
import { notifyMessageStatsRefresh } from "../../contexts/MessageStatsContext";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import {
  setActiveMessageConversationKey,
  clearActiveMessageConversationKey,
  directConversationKey,
  groupConversationKey,
} from "../../utils/messageInboundSync";

const PRIMARY = "#FF7A00";
const PRIMARY_HOVER = "#E56B00";
const BORDER = "#E5E5E5";
const MUTED = "#667781";
const TITLE = "#111B21";
const SIDEBAR_BG = "#FFFFFF";
const LIST_HOVER = "#F5F6F6";
const LIST_ACTIVE = "#FFF3E6";

function formatListTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear()
  ) {
    return "Yesterday";
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getInitials(name) {
  if (!name) return "?";
  return name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function normalizeContacts(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload?.success && Array.isArray(payload.contacts)) return payload.contacts;
  return [];
}

function normalizeMessages(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload?.success && Array.isArray(payload.messages)) return payload.messages;
  return [];
}

function contactDisplayName(c) {
  if (c.name) return c.name;
  return `${c.first_name || ""} ${c.last_name || ""}`.trim() || "Unknown";
}

function contactId(c) {
  return c.id ?? c.user_id;
}

function resolveActiveConversationKey(selectedChat, selectedGroup, isTier5) {
  if (selectedGroup) return groupConversationKey(selectedGroup.id);
  if (!selectedChat) return null;
  const staffId =
    selectedChat.staffId ??
    selectedChat.staff_id ??
    (isTier5 ? contactId(selectedChat) : null);
  return staffId != null ? directConversationKey(staffId) : null;
}

export default function StaffMessagesApp({
  title = "Messages",
  subtitle = "Chat with your team",
  headerExtra = null,
  skeletonName = "tier1-messages",
}) {
  const isTier5 = getApiPrefix() === "tier5";

  const [activeTab, setActiveTab] = useState("chats");
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [conversations, setConversations] = useState({});
  const [groupConversations, setGroupConversations] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedChat, setSelectedChat] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [messageInput, setMessageInput] = useState("");
  const [search, setSearch] = useState("");
  const [isMobileView, setIsMobileView] = useState(window.innerWidth < 1024);
  const [showChat, setShowChat] = useState(false);
  const [showNewGroupForm, setShowNewGroupForm] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);

  const selectedChatRef = useRef(null);
  const selectedGroupRef = useRef(null);
  selectedChatRef.current = selectedChat;
  selectedGroupRef.current = selectedGroup;

  const authHeaders = useCallback(() => {
    const token = localStorage.getItem("accessToken");
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchContacts = useCallback(async (silent = false) => {
    try {
      const response = await axios.get(getApiUrl("messages/contacts"), {
        headers: authHeaders(),
      });
      setContacts(normalizeContacts(response.data));
      if (!silent) setError(null);
      notifyMessageStatsRefresh();
    } catch (err) {
      if (!silent) {
        const msg =
          err.response?.data?.message ||
          err.response?.data?.error ||
          "Failed to fetch contacts";
        setError(msg);
      }
    }
  }, [authHeaders]);

  const fetchGroups = useCallback(async () => {
    try {
      const response = await axios.get(getApiUrl("messages/groups"), {
        headers: authHeaders(),
      });
      if (response.data?.success) {
        setGroups(response.data.groups || []);
      }
    } catch (err) {
      console.error("Error fetching groups:", err);
    }
  }, [authHeaders]);

  const fetchDirectConversation = useCallback(
    async (id) => {
      try {
        const response = await axios.get(getApiUrl(`messages/conversation/${id}`), {
          headers: authHeaders(),
        });
        setConversations((prev) => ({
          ...prev,
          [id]: normalizeMessages(response.data),
        }));
      } catch (err) {
        console.error("Error fetching conversation:", err);
      }
    },
    [authHeaders]
  );

  const fetchGroupConversation = useCallback(
    async (groupId) => {
      try {
        const response = await axios.get(getApiUrl(`messages/groups/${groupId}/messages`), {
          headers: authHeaders(),
        });
        if (response.data?.success) {
          setGroupConversations((prev) => ({
            ...prev,
            [groupId]: response.data.messages || [],
          }));
        }
      } catch (err) {
        console.error("Error fetching group conversation:", err);
      }
    },
    [authHeaders]
  );

  const markDirectRead = useCallback(
    async (id) => {
      try {
        await axios.patch(getApiUrl(`messages/conversation/${id}/read`), null, {
          headers: authHeaders(),
        });
        setContacts((prev) =>
          prev.map((c) => (contactId(c) === id ? { ...c, unreadCount: 0 } : c))
        );
        notifyMessageStatsRefresh();
      } catch (err) {
        console.error("Error marking conversation read:", err);
      }
    },
    [authHeaders]
  );

  const markGroupRead = useCallback(
    async (groupId) => {
      try {
        await axios.patch(getApiUrl(`messages/groups/${groupId}/read`), null, {
          headers: authHeaders(),
        });
        setGroups((prev) =>
          prev.map((g) => (g.id === groupId ? { ...g, unreadCount: 0 } : g))
        );
        notifyMessageStatsRefresh();
      } catch (err) {
        console.error("Error marking group read:", err);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await Promise.all([fetchContacts(), fetchGroups()]);
      setLoading(false);
    };
    load();
  }, [fetchContacts, fetchGroups]);

  const silentPoll = useCallback(async () => {
    await Promise.all([fetchContacts(true), fetchGroups()]);
    const chat = selectedChatRef.current;
    const group = selectedGroupRef.current;
    if (chat) {
      const id = contactId(chat);
      await fetchDirectConversation(id);
      markDirectRead(id);
    }
    if (group) {
      await fetchGroupConversation(group.id);
      markGroupRead(group.id);
    }
    notifyMessageStatsRefresh();
  }, [
    fetchContacts,
    fetchGroups,
    fetchDirectConversation,
    fetchGroupConversation,
    markDirectRead,
    markGroupRead,
  ]);

  const silentPollRef = useRef(silentPoll);
  silentPollRef.current = silentPoll;

  useSilentPoll(() => silentPollRef.current(), REFRESH_INTERVALS.OPERATIONAL);

  // Faster refresh while a chat is open so read receipts update quickly for the sender.
  useEffect(() => {
    const READ_RECEIPT_POLL_MS = 3000;
    if (selectedGroup) {
      const groupId = selectedGroup.id;
      const intervalId = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        fetchGroupConversation(groupId);
      }, READ_RECEIPT_POLL_MS);
      return () => clearInterval(intervalId);
    }
    if (!selectedChat) return undefined;
    const id = contactId(selectedChat);
    const intervalId = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchDirectConversation(id);
    }, READ_RECEIPT_POLL_MS);
    return () => clearInterval(intervalId);
  }, [selectedChat, selectedGroup, fetchDirectConversation, fetchGroupConversation]);

  useEffect(() => {
    const onFocus = () => silentPollRef.current();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    setActiveMessageConversationKey(
      resolveActiveConversationKey(selectedChat, selectedGroup, isTier5)
    );
  }, [selectedChat, selectedGroup, isTier5]);

  useEffect(() => {
    return () => clearActiveMessageConversationKey();
  }, []);

  useEffect(() => {
    setShowInfoPanel(false);
  }, [selectedChat, selectedGroup]);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobileView(mobile);
      if (!mobile) setShowChat(false);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const unreadChatsTabCount = useMemo(
    () => contacts.filter((c) => (c.unreadCount || 0) > 0).length,
    [contacts]
  );
  const unreadGroupsTabCount = useMemo(
    () => groups.filter((g) => (g.unreadCount || 0) > 0).length,
    [groups]
  );

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => contactDisplayName(c).toLowerCase().includes(q));
  }, [contacts, search]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => (g.name || "").toLowerCase().includes(q));
  }, [groups, search]);

  const handleSelectContact = (user) => {
    setSelectedGroup(null);
    setSelectedChat(user);
    const id = contactId(user);
    fetchDirectConversation(id);
    markDirectRead(id);
    if (isMobileView) setShowChat(true);
  };

  const handleSelectGroup = (group) => {
    setSelectedChat(null);
    setSelectedGroup(group);
    fetchGroupConversation(group.id);
    markGroupRead(group.id);
    if (isMobileView) setShowChat(true);
  };

  const handleBack = () => {
    setShowChat(false);
    setShowInfoPanel(false);
  };

  const handleSend = async () => {
    const text = messageInput.trim();
    if (!text) return;

    try {
      if (selectedGroup) {
        await axios.post(
          getApiUrl(`messages/groups/${selectedGroup.id}/send`),
          { text },
          { headers: authHeaders() }
        );
        setMessageInput("");
        fetchGroupConversation(selectedGroup.id);
        fetchGroups();
        notifyMessageStatsRefresh();
        return;
      }

      if (!selectedChat) return;
      const id = contactId(selectedChat);
      const payload = isTier5
        ? { contactId: id, content: text }
        : { toUserId: id, text };
      await axios.post(getApiUrl("messages/send"), payload, { headers: authHeaders() });
      setMessageInput("");
      fetchDirectConversation(id);
      setContacts((prev) =>
        prev.map((c) =>
          contactId(c) === id
            ? { ...c, lastMessage: text, lastMessageTime: new Date().toISOString() }
            : c
        )
      );
      notifyMessageStatsRefresh();
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.response?.data?.error ||
        "Failed to send message";
      showError("Could not send message", msg);
    }
  };

  const activeMessages = selectedGroup
    ? groupConversations[selectedGroup.id] || []
    : selectedChat
      ? conversations[contactId(selectedChat)] || []
      : [];

  const activeTitle = selectedGroup
    ? selectedGroup.name
    : selectedChat
      ? contactDisplayName(selectedChat)
      : null;

  const activeSubtitle = selectedGroup
    ? `${selectedGroup.memberCount || 0} members`
    : selectedChat?.role || "";

  const listItems =
    activeTab === "groups" ? filteredGroups : filteredContacts;

  const renderListItem = (item) => {
    if (activeTab === "groups") {
      const isActive = selectedGroup?.id === item.id;
      return (
        <div
          key={item.id}
          onClick={() => handleSelectGroup(item)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            padding: "12px 16px",
            cursor: "pointer",
            background: isActive ? LIST_ACTIVE : "transparent",
            borderBottom: `1px solid ${BORDER}`,
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => {
            if (!isActive) e.currentTarget.style.background = LIST_HOVER;
          }}
          onMouseLeave={(e) => {
            if (!isActive) e.currentTarget.style.background = "transparent";
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              background: `linear-gradient(135deg, ${PRIMARY} 0%, ${PRIMARY_HOVER} 100%)`,
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <FiUsers size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span
                style={{
                  fontWeight: item.unreadCount > 0 ? 700 : 500,
                  color: TITLE,
                  fontSize: "0.95rem",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.name}
              </span>
              {item.lastMessageTime ? (
                <span style={{ fontSize: "0.72rem", color: MUTED, flexShrink: 0 }}>
                  {formatListTime(item.lastMessageTime)}
                </span>
              ) : null}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 2 }}>
              <span
                style={{
                  fontSize: "0.8rem",
                  color: MUTED,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  flex: 1,
                }}
              >
                {item.lastMessage || `${item.memberCount || 0} members`}
              </span>
              {item.unreadCount > 0 ? (
                <span
                  style={{
                    background: PRIMARY,
                    color: "#fff",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    minWidth: 20,
                    height: 20,
                    borderRadius: 999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "0 6px",
                    flexShrink: 0,
                  }}
                >
                  {item.unreadCount > 99 ? "99+" : item.unreadCount}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      );
    }

    const isActive = selectedChat && contactId(selectedChat) === contactId(item);
    const name = contactDisplayName(item);
    return (
      <div
        key={contactId(item)}
        onClick={() => handleSelectContact(item)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "12px 16px",
          cursor: "pointer",
          background: isActive ? LIST_ACTIVE : "transparent",
          borderBottom: `1px solid ${BORDER}`,
          transition: "background 0.15s",
        }}
        onMouseEnter={(e) => {
          if (!isActive) e.currentTarget.style.background = LIST_HOVER;
        }}
        onMouseLeave={(e) => {
          if (!isActive) e.currentTarget.style.background = "transparent";
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            background: "#2E2E2E",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 600,
            fontSize: "0.85rem",
            flexShrink: 0,
          }}
        >
          {getInitials(name)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <span
              style={{
                fontWeight: item.unreadCount > 0 ? 700 : 500,
                color: TITLE,
                fontSize: "0.95rem",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {name}
            </span>
            {item.lastMessageTime ? (
              <span style={{ fontSize: "0.72rem", color: MUTED, flexShrink: 0 }}>
                {formatListTime(item.lastMessageTime)}
              </span>
            ) : null}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 2 }}>
            <span
              style={{
                fontSize: "0.8rem",
                color: MUTED,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                flex: 1,
              }}
            >
              {item.lastMessage || item.role || "Start a conversation"}
            </span>
            {item.unreadCount > 0 ? (
              <span
                style={{
                  background: PRIMARY,
                  color: "#fff",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  minWidth: 20,
                  height: 20,
                  borderRadius: 999,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "0 6px",
                  flexShrink: 0,
                }}
              >
                {item.unreadCount > 99 ? "99+" : item.unreadCount}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  const tabBtn = (tab, label, count) => {
    const active = activeTab === tab;
    return (
      <button
        type="button"
        onClick={() => setActiveTab(tab)}
        style={{
          flex: 1,
          border: "none",
          background: active ? "#fff" : "transparent",
          color: active ? PRIMARY : MUTED,
          fontWeight: active ? 700 : 500,
          fontSize: "0.85rem",
          padding: "10px 8px",
          cursor: "pointer",
          borderBottom: active ? `2px solid ${PRIMARY}` : "2px solid transparent",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        }}
      >
        {label}
        {count > 0 ? (
          <span
            style={{
              background: active ? PRIMARY : "#8696A0",
              color: "#fff",
              fontSize: "0.65rem",
              fontWeight: 700,
              minWidth: 18,
              height: 18,
              borderRadius: 999,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 5px",
            }}
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 64px)",
        background: "#F0F2F5",
        overflow: "hidden",
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}
    >
      <div style={{ display: "flex", flex: 1, overflow: "hidden", minHeight: 0 }}>
        {/* Left sidebar — WhatsApp-style list */}
        <div
          style={{
            width: isMobileView && showChat ? 0 : 380,
            maxWidth: isMobileView && !showChat ? "100%" : 380,
            flexShrink: 0,
            display: "flex",
            flexDirection: "column",
            background: SIDEBAR_BG,
            borderRight: `1px solid ${BORDER}`,
            overflow: "hidden",
            ...(isMobileView && {
              width: showChat ? 0 : "100%",
              position: showChat ? "absolute" : "relative",
              left: showChat ? "-100%" : 0,
              zIndex: 10,
            }),
          }}
        >
          <div style={{ padding: "16px 16px 8px", borderBottom: `1px solid ${BORDER}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 700, color: TITLE }}>{title}</h1>
                <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: MUTED }}>{subtitle}</p>
              </div>
              {headerExtra}
            </div>
          </div>

          <div style={{ display: "flex", borderBottom: `1px solid ${BORDER}`, background: "#FAFAFA" }}>
            {tabBtn("chats", "Chats", unreadChatsTabCount)}
            {tabBtn("groups", "Groups", unreadGroupsTabCount)}
          </div>

          {activeTab === "groups" && (
            <div
              style={{
                padding: "8px 12px",
                borderBottom: `1px solid ${BORDER}`,
                display: "flex",
                justifyContent: "flex-end",
                background: "#FAFAFA",
              }}
            >
              <button
                type="button"
                onClick={() => setShowNewGroupForm(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  border: "none",
                  borderRadius: 6,
                  background: PRIMARY,
                  color: "#fff",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <FiPlus size={14} />
                New Group
              </button>
            </div>
          )}

          <div style={{ padding: "8px 12px", borderBottom: `1px solid ${BORDER}` }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                background: "#F0F2F5",
                borderRadius: 8,
                padding: "8px 12px",
                gap: 8,
              }}
            >
              <FiSearch color={MUTED} size={16} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={activeTab === "groups" ? "Search groups..." : "Search chats..."}
                style={{
                  border: "none",
                  outline: "none",
                  flex: 1,
                  background: "transparent",
                  fontSize: "0.875rem",
                  color: TITLE,
                }}
              />
            </div>
          </div>

          <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
            {loading && listItems.length === 0 ? (
              <CrmSkeleton name={`${skeletonName}-contacts`} loading layout="tier1-messages">
                <div style={{ minHeight: 280, width: "100%" }} />
              </CrmSkeleton>
            ) : listItems.length > 0 ? (
              listItems.map(renderListItem)
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 32,
                  color: MUTED,
                  gap: 8,
                }}
              >
                {activeTab === "groups" ? <FiUsers size={40} /> : <FiMessageCircle size={40} />}
                <p style={{ margin: 0, fontSize: "0.85rem" }}>
                  {activeTab === "groups"
                    ? "No groups yet. Tap New Group to create one."
                    : "No chats found"}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right chat panel */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            minWidth: 0,
            background: "#fff",
            position: "relative",
            ...(isMobileView && {
              position: "absolute",
              left: showChat ? 0 : "100%",
              width: "100%",
              height: "100%",
              transition: "left 0.25s ease",
            }),
          }}
        >
          {activeTitle ? (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 16px",
                  borderBottom: `1px solid ${BORDER}`,
                  background: "#F0F2F5",
                  flexShrink: 0,
                }}
              >
                {isMobileView && (
                  <button
                    type="button"
                    onClick={handleBack}
                    style={{
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      padding: 4,
                      display: "flex",
                    }}
                  >
                    <FiChevronLeft size={22} color={TITLE} />
                  </button>
                )}
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    background: selectedGroup
                      ? `linear-gradient(135deg, ${PRIMARY}, ${PRIMARY_HOVER})`
                      : "#2E2E2E",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                  }}
                >
                  {selectedGroup ? <FiUsers size={18} /> : getInitials(activeTitle)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, color: TITLE, fontSize: "1rem" }}>{activeTitle}</div>
                  {activeSubtitle ? (
                    <div style={{ fontSize: "0.75rem", color: MUTED }}>{activeSubtitle}</div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setShowInfoPanel(true)}
                  title="Contact info"
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    padding: 8,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: MUTED,
                    flexShrink: 0,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(0,0,0,0.06)";
                    e.currentTarget.style.color = PRIMARY;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.color = MUTED;
                  }}
                >
                  <FiInfo size={20} />
                </button>
              </div>

              <ChatInfoPanel
                open={showInfoPanel}
                onClose={() => setShowInfoPanel(false)}
                mode={selectedGroup ? "group" : "contact"}
                contact={selectedChat}
                groupId={selectedGroup?.id}
                contacts={contacts}
                onGroupUpdated={(updated) => {
                  setSelectedGroup((prev) =>
                    prev ? { ...prev, name: updated.name, memberCount: updated.memberCount } : prev
                  );
                  fetchGroups();
                }}
              />

              <ChatMessagesThread
                messages={activeMessages}
                showReadReceipts
                isMine={(m) => {
                  if (m.from === "me") return true;
                  if (selectedGroup) return false;
                  if (isTier5 && selectedChat && m.sender_id != null) {
                    return Number(m.sender_id) !== Number(contactId(selectedChat));
                  }
                  return false;
                }}
                getText={(m) => m.text ?? m.content ?? m.message_text ?? ""}
                getCreatedAtRaw={(m) => m.createdAt ?? m.created_at ?? m.sent_at}
                getSenderLabel={
                  selectedGroup
                    ? (m) => (m.from !== "me" ? m.from || m.senderName : null)
                    : undefined
                }
              />

              <div
                style={{
                  display: "flex",
                  gap: 10,
                  padding: "10px 16px",
                  background: "#F0F2F5",
                  borderTop: `1px solid ${BORDER}`,
                  flexShrink: 0,
                }}
              >
                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder="Type a message"
                  style={{
                    flex: 1,
                    padding: "10px 16px",
                    borderRadius: 24,
                    border: `1px solid ${BORDER}`,
                    outline: "none",
                    fontSize: "0.9rem",
                    background: "#fff",
                  }}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                />
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!messageInput.trim()}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    border: "none",
                    background: messageInput.trim() ? PRIMARY : "#CED0D1",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: messageInput.trim() ? "pointer" : "not-allowed",
                  }}
                >
                  <FiSend size={18} />
                </button>
              </div>
            </>
          ) : loading ? (
            <CrmSkeleton name={`${skeletonName}-placeholder`} loading layout="tier1-messages">
              <div style={{ minHeight: 320, width: "100%" }} />
            </CrmSkeleton>
          ) : (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: MUTED,
                gap: 12,
                background: "linear-gradient(180deg, #FFF9F4 0%, #FFF3E8 100%)",
              }}
            >
              <div
                style={{
                  width: 80,
                  height: 80,
                  borderRadius: "50%",
                  background: "rgba(255, 122, 0, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: PRIMARY,
                }}
              >
                <FiMessageCircle size={36} />
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontWeight: 600, color: TITLE, marginBottom: 4 }}>
                  {error ? `Error: ${error}` : "AutoMod Messages"}
                </div>
                <div style={{ fontSize: "0.85rem" }}>
                  {error
                    ? "Try refreshing the page"
                    : "Select a chat or group to start messaging"}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <NewChatGroupModal
        open={showNewGroupForm}
        onClose={() => setShowNewGroupForm(false)}
        contacts={contacts}
        onSuccess={(group) => {
          fetchGroups();
          notifyMessageStatsRefresh();
          setSelectedChat(null);
          setSelectedGroup(group);
          setActiveTab("groups");
          fetchGroupConversation(group.id);
          markGroupRead(group.id);
          if (isMobileView) setShowChat(true);
        }}
      />
    </div>
  );
}
