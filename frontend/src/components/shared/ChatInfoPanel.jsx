import React, { useState, useEffect, useMemo, useCallback } from "react";
import axios from "axios";
import {
  FiX,
  FiInfo,
  FiMail,
  FiPhone,
  FiBriefcase,
  FiUserPlus,
  FiUserMinus,
  FiSearch,
  FiUsers,
} from "react-icons/fi";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { showError, showSuccess } from "./NotificationContainer";

const PRIMARY = "#FF7A00";
const BG = "#FFFFFF";
const PANEL_BG = "#F0F2F5";
const TEXT = "#111B21";
const MUTED = "#667781";
const BORDER = "#E9EDEF";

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

function contactStaffId(c, isTier5) {
  if (c.staffId != null) return Number(c.staffId);
  if (c.staff_id != null) return Number(c.staff_id);
  if (isTier5) return Number(c.id);
  return null;
}

function contactDisplayName(c) {
  if (c.name) return c.name;
  return `${c.first_name || ""} ${c.last_name || ""}`.trim() || "Unknown";
}

function InfoRow({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "12px 0" }}>
      <Icon size={18} color={MUTED} style={{ marginTop: 2, flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: "0.75rem", color: MUTED, marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: "0.9rem", color: TEXT, wordBreak: "break-word" }}>{value}</div>
      </div>
    </div>
  );
}

export default function ChatInfoPanel({
  open,
  onClose,
  mode,
  contact,
  groupId,
  contacts = [],
  onGroupUpdated,
}) {
  const isTier5 = getApiPrefix() === "tier5";
  const [groupInfo, setGroupInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [addSearch, setAddSearch] = useState("");
  const [selectedToAdd, setSelectedToAdd] = useState([]);
  const [actionLoading, setActionLoading] = useState(false);

  const authHeaders = useCallback(() => {
    const token = localStorage.getItem("accessToken");
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchGroupInfo = useCallback(async () => {
    if (!groupId) return;
    try {
      setLoading(true);
      const res = await axios.get(getApiUrl(`messages/groups/${groupId}/info`), {
        headers: authHeaders(),
      });
      if (res.data?.success) setGroupInfo(res.data.group);
    } catch (err) {
      showError(
        "Could not load group info",
        err.response?.data?.error || "Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [groupId, authHeaders]);

  useEffect(() => {
    if (!open) {
      setShowAddMembers(false);
      setAddSearch("");
      setSelectedToAdd([]);
      setGroupInfo(null);
      return;
    }
    if (mode === "group" && groupId) fetchGroupInfo();
  }, [open, mode, groupId, fetchGroupInfo]);

  const memberStaffIds = useMemo(
    () => new Set((groupInfo?.members || []).map((m) => m.staffId)),
    [groupInfo]
  );

  const addableContacts = useMemo(() => {
    return (contacts || [])
      .map((c) => ({
        ...c,
        staffId: contactStaffId(c, isTier5),
        displayName: contactDisplayName(c),
      }))
      .filter((c) => c.staffId && !memberStaffIds.has(c.staffId));
  }, [contacts, isTier5, memberStaffIds]);

  const filteredAddable = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    if (!q) return addableContacts;
    return addableContacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.role || "").toLowerCase().includes(q)
    );
  }, [addableContacts, addSearch]);

  const handleAddMembers = async () => {
    if (selectedToAdd.length === 0) return;
    try {
      setActionLoading(true);
      const res = await axios.post(
        getApiUrl(`messages/groups/${groupId}/members`),
        { memberStaffIds: selectedToAdd },
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        setGroupInfo(res.data.group);
        setShowAddMembers(false);
        setSelectedToAdd([]);
        showSuccess("Members added", "New participants joined the group.");
        onGroupUpdated?.(res.data.group);
      }
    } catch (err) {
      showError("Could not add members", err.response?.data?.error || "Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveMember = async (staffId) => {
    if (!window.confirm("Remove this person from the group?")) return;
    try {
      setActionLoading(true);
      const res = await axios.delete(
        getApiUrl(`messages/groups/${groupId}/members/${staffId}`),
        { headers: authHeaders() }
      );
      if (res.data?.success) {
        setGroupInfo(res.data.group);
        showSuccess("Member removed", "They were removed from the group.");
        onGroupUpdated?.(res.data.group);
      }
    } catch (err) {
      showError("Could not remove member", err.response?.data?.error || "Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  if (!open) return null;

  const isGroup = mode === "group";
  const title = isGroup ? groupInfo?.name || "Group info" : contactDisplayName(contact);
  const subtitle = isGroup
    ? groupInfo
      ? `${groupInfo.memberCount} participant${groupInfo.memberCount === 1 ? "" : "s"}`
      : "Loading..."
    : contact?.role || "";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 20,
        background: "rgba(11, 20, 26, 0.35)",
        display: "flex",
        justifyContent: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 360,
          height: "100%",
          background: BG,
          display: "flex",
          flexDirection: "column",
          boxShadow: "-4px 0 24px rgba(0,0,0,0.12)",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "12px 14px",
            background: PANEL_BG,
            borderBottom: `1px solid ${BORDER}`,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "transparent", cursor: "pointer", padding: 4, display: "flex" }}
          >
            <FiX size={22} color={MUTED} />
          </button>
          <span style={{ fontWeight: 600, color: TEXT, fontSize: "0.95rem" }}>
            {showAddMembers ? "Add participants" : "Contact info"}
          </span>
        </div>

        {showAddMembers ? (
          <>
            <div style={{ padding: "10px 12px", borderBottom: `1px solid ${BORDER}` }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: PANEL_BG,
                  borderRadius: 8,
                  padding: "8px 12px",
                }}
              >
                <FiSearch color={MUTED} size={16} />
                <input
                  type="text"
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="Search contacts"
                  style={{
                    border: "none",
                    outline: "none",
                    flex: 1,
                    background: "transparent",
                    fontSize: "0.875rem",
                  }}
                />
              </div>
            </div>
            <div style={{ flex: 1, overflowY: "auto" }}>
              {filteredAddable.map((c) => {
                const picked = selectedToAdd.includes(c.staffId);
                return (
                  <div
                    key={c.staffId}
                    onClick={() =>
                      setSelectedToAdd((prev) =>
                        picked ? prev.filter((id) => id !== c.staffId) : [...prev, c.staffId]
                      )
                    }
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "10px 14px",
                      cursor: "pointer",
                      borderBottom: `1px solid ${BORDER}`,
                      background: picked ? "#FFF3E6" : BG,
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: "50%",
                        background: "#2E2E2E",
                        color: "#fff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 600,
                        fontSize: "0.85rem",
                      }}
                    >
                      {getInitials(c.displayName)}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500, color: TEXT }}>{c.displayName}</div>
                      {c.role ? <div style={{ fontSize: "0.75rem", color: MUTED }}>{c.role}</div> : null}
                    </div>
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: "50%",
                        border: `2px solid ${picked ? PRIMARY : "#8696A0"}`,
                        background: picked ? PRIMARY : "transparent",
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div style={{ padding: 12, borderTop: `1px solid ${BORDER}`, display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setShowAddMembers(false);
                  setSelectedToAdd([]);
                }}
                style={{
                  flex: 1,
                  padding: "10px",
                  border: `1px solid ${BORDER}`,
                  borderRadius: 8,
                  background: BG,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddMembers}
                disabled={actionLoading || selectedToAdd.length === 0}
                style={{
                  flex: 1,
                  padding: "10px",
                  border: "none",
                  borderRadius: 8,
                  background: selectedToAdd.length > 0 ? PRIMARY : "#CED0D1",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: selectedToAdd.length > 0 ? "pointer" : "not-allowed",
                }}
              >
                Add ({selectedToAdd.length})
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Profile hero */}
            <div
              style={{
                padding: "28px 16px 20px",
                textAlign: "center",
                background: PANEL_BG,
                borderBottom: `1px solid ${BORDER}`,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: "50%",
                  margin: "0 auto 12px",
                  background: isGroup
                    ? `linear-gradient(135deg, ${PRIMARY}, #E56B00)`
                    : "#2E2E2E",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: isGroup ? undefined : "1.75rem",
                  fontWeight: 600,
                }}
              >
                {isGroup ? <FiUsers size={40} /> : getInitials(title)}
              </div>
              <div style={{ fontWeight: 600, fontSize: "1.15rem", color: TEXT }}>{title}</div>
              {subtitle ? (
                <div style={{ fontSize: "0.85rem", color: MUTED, marginTop: 4 }}>{subtitle}</div>
              ) : null}
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 16px" }}>
              {isGroup ? (
                loading ? (
                  <div style={{ padding: 24, textAlign: "center", color: MUTED }}>Loading...</div>
                ) : (
                  <>
                    {groupInfo?.createdByName ? (
                      <div style={{ padding: "14px 0", borderBottom: `1px solid ${BORDER}` }}>
                        <div style={{ fontSize: "0.75rem", color: MUTED, marginBottom: 4 }}>Created by</div>
                        <div style={{ fontSize: "0.9rem", color: TEXT }}>{groupInfo.createdByName}</div>
                      </div>
                    ) : null}

                    {groupInfo?.isCreator && (
                      <button
                        type="button"
                        onClick={() => setShowAddMembers(true)}
                        disabled={actionLoading}
                        style={{
                          width: "100%",
                          marginTop: 14,
                          padding: "10px 12px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 8,
                          border: `1px solid ${PRIMARY}`,
                          borderRadius: 8,
                          background: "#FFF3E6",
                          color: PRIMARY,
                          fontWeight: 600,
                          fontSize: "0.875rem",
                          cursor: "pointer",
                        }}
                      >
                        <FiUserPlus size={16} />
                        Add participants
                      </button>
                    )}

                    <div style={{ marginTop: 16 }}>
                      <div style={{ fontSize: "0.8rem", color: MUTED, fontWeight: 600, marginBottom: 8 }}>
                        {groupInfo?.memberCount || 0} participants
                      </div>
                      {(groupInfo?.members || []).map((m) => (
                        <div
                          key={m.staffId}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 0",
                            borderBottom: `1px solid ${BORDER}`,
                          }}
                        >
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: "50%",
                              background: "#2E2E2E",
                              color: "#fff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 600,
                              fontSize: "0.85rem",
                            }}
                          >
                            {getInitials(m.name)}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 500, color: TEXT, fontSize: "0.9rem" }}>
                              {m.name}
                              {m.isCreator ? (
                                <span style={{ color: PRIMARY, fontSize: "0.75rem", marginLeft: 6 }}>
                                  Admin
                                </span>
                              ) : null}
                            </div>
                            {m.role ? (
                              <div style={{ fontSize: "0.75rem", color: MUTED }}>{m.role}</div>
                            ) : null}
                          </div>
                          {groupInfo?.isCreator && !m.isCreator && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.staffId)}
                              disabled={actionLoading}
                              title="Remove from group"
                              style={{
                                border: "none",
                                background: "#FEE2E2",
                                color: "#DC2626",
                                borderRadius: 6,
                                padding: "6px 8px",
                                cursor: "pointer",
                                display: "flex",
                              }}
                            >
                              <FiUserMinus size={16} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )
              ) : (
                <div style={{ paddingTop: 8 }}>
                  <InfoRow icon={FiBriefcase} label="Role" value={contact?.role} />
                  <InfoRow icon={FiMail} label="Email" value={contact?.email} />
                  <InfoRow icon={FiPhone} label="Mobile" value={contact?.mobile} />
                  <InfoRow
                    icon={FiInfo}
                    label="Status"
                    value={contact?.status ? contact.status.charAt(0).toUpperCase() + contact.status.slice(1) : null}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
