import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { FiX, FiSearch, FiArrowLeft, FiArrowRight, FiUsers, FiCheck } from "react-icons/fi";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { showError, showSuccess } from "./NotificationContainer";

const PRIMARY = "#FF7A00";
const BG = "#FFFFFF";
const PANEL_BG = "#F0F2F5";
const TEXT = "#111B21";
const MUTED = "#667781";
const BORDER = "#E9EDEF";

function contactDisplayName(c) {
  if (c.name) return c.name;
  return `${c.first_name || ""} ${c.last_name || ""}`.trim() || "Unknown";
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

function contactStaffId(c, isTier5) {
  if (c.staffId != null) return Number(c.staffId);
  if (c.staff_id != null) return Number(c.staff_id);
  if (isTier5) return Number(c.id);
  return null;
}

export default function NewChatGroupModal({ open, onClose, onSuccess, contacts = [] }) {
  const isTier5 = getApiPrefix() === "tier5";
  const [step, setStep] = useState("pick");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setStep("pick");
      setSearch("");
      setSelectedIds([]);
      setGroupName("");
      setSubmitting(false);
    }
  }, [open]);

  const pickableContacts = useMemo(() => {
    return (contacts || [])
      .map((c) => ({
        ...c,
        staffId: contactStaffId(c, isTier5),
        displayName: contactDisplayName(c),
      }))
      .filter((c) => c.staffId);
  }, [contacts, isTier5]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pickableContacts;
    return pickableContacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.role || "").toLowerCase().includes(q)
    );
  }, [pickableContacts, search]);

  const selectedContacts = useMemo(
    () => pickableContacts.filter((c) => selectedIds.includes(c.staffId)),
    [pickableContacts, selectedIds]
  );

  const toggleContact = (staffId) => {
    setSelectedIds((prev) =>
      prev.includes(staffId) ? prev.filter((id) => id !== staffId) : [...prev, staffId]
    );
  };

  const handleNext = () => {
    if (selectedIds.length === 0) {
      showError("Select participants", "Choose at least one person for the group.");
      return;
    }
    setStep("name");
  };

  const handleCreate = async () => {
    const name = groupName.trim();
    if (!name) {
      showError("Group name required", "Enter a group subject to continue.");
      return;
    }
    try {
      setSubmitting(true);
      const token = localStorage.getItem("accessToken");
      const response = await axios.post(
        getApiUrl("messages/groups"),
        { name, memberStaffIds: selectedIds },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.data?.success && response.data.group) {
        showSuccess("Group created", `"${name}" is ready to chat.`);
        onSuccess?.(response.data.group);
        onClose?.();
      }
    } catch (err) {
      showError(
        "Could not create group",
        err.response?.data?.error ||
          err.response?.data?.message ||
          "Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10000,
        background: "rgba(11, 20, 26, 0.4)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 400,
          maxHeight: "min(520px, 85vh)",
          background: BG,
          display: "flex",
          flexDirection: "column",
          borderRadius: 10,
          overflow: "hidden",
          boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
        }}
      >
        {/* Header — WhatsApp-style */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 14px",
            background: PANEL_BG,
            borderBottom: `1px solid ${BORDER}`,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => (step === "name" ? setStep("pick") : onClose())}
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
              padding: 4,
              display: "flex",
              color: MUTED,
            }}
          >
            {step === "name" ? <FiArrowLeft size={22} /> : <FiX size={22} />}
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: "0.95rem", color: TEXT }}>
              {step === "pick" ? "Add group participants" : "New group"}
            </div>
            {step === "pick" && selectedIds.length > 0 && (
              <div style={{ fontSize: "0.8rem", color: MUTED, marginTop: 2 }}>
                {selectedIds.length} selected
              </div>
            )}
          </div>
          {step === "pick" && (
            <button
              type="button"
              onClick={handleNext}
              disabled={selectedIds.length === 0}
              style={{
                width: 36,
                height: 36,
                borderRadius: "50%",
                border: "none",
                background: selectedIds.length > 0 ? PRIMARY : "#CED0D1",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: selectedIds.length > 0 ? "pointer" : "not-allowed",
                flexShrink: 0,
              }}
            >
              <FiArrowRight size={20} />
            </button>
          )}
        </div>

        {step === "pick" ? (
          <>
            {/* Selected chips */}
            {selectedContacts.length > 0 && (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  padding: "10px 12px",
                  overflowX: "auto",
                  borderBottom: `1px solid ${BORDER}`,
                  background: BG,
                  flexShrink: 0,
                }}
              >
                {selectedContacts.map((c) => (
                  <div
                    key={c.staffId}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      width: 64,
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ position: "relative" }}>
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
                          fontSize: "0.85rem",
                          fontWeight: 600,
                        }}
                      >
                        {getInitials(c.displayName)}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleContact(c.staffId)}
                        style={{
                          position: "absolute",
                          top: -4,
                          right: -4,
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          border: "none",
                          background: MUTED,
                          color: "#fff",
                          fontSize: 12,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <span
                      style={{
                        fontSize: "0.65rem",
                        color: MUTED,
                        marginTop: 4,
                        maxWidth: 64,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        textAlign: "center",
                      }}
                    >
                      {c.displayName.split(" ")[0]}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Search */}
            <div style={{ padding: "8px 12px", background: BG, flexShrink: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  background: PANEL_BG,
                  borderRadius: 8,
                  padding: "8px 14px",
                }}
              >
                <FiSearch color={MUTED} size={18} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or number"
                  style={{
                    border: "none",
                    outline: "none",
                    flex: 1,
                    background: "transparent",
                    fontSize: "0.9rem",
                    color: TEXT,
                  }}
                />
              </div>
            </div>

            {/* Contact list */}
            <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
              {filteredContacts.length === 0 ? (
                <div style={{ padding: 32, textAlign: "center", color: MUTED, fontSize: "0.9rem" }}>
                  No contacts found
                </div>
              ) : (
                filteredContacts.map((c) => {
                  const selected = selectedIds.includes(c.staffId);
                  return (
                    <div
                      key={c.staffId}
                      onClick={() => toggleContact(c.staffId)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "8px 14px",
                        cursor: "pointer",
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
                          flexShrink: 0,
                        }}
                      >
                        {getInitials(c.displayName)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 500, color: TEXT, fontSize: "0.95rem" }}>
                          {c.displayName}
                        </div>
                        {c.role ? (
                          <div style={{ fontSize: "0.8rem", color: MUTED }}>{c.role}</div>
                        ) : null}
                      </div>
                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          border: `2px solid ${selected ? PRIMARY : "#8696A0"}`,
                          background: selected ? PRIMARY : "transparent",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {selected ? <FiCheck size={14} color="#fff" strokeWidth={3} /> : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
            {/* Group subject step — WhatsApp "New group" */}
            <div
              style={{
                padding: "16px 14px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 16,
                borderBottom: `1px solid ${BORDER}`,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  background: `linear-gradient(135deg, ${PRIMARY}, #E56B00)`,
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <FiUsers size={26} />
              </div>
              <div style={{ width: "100%" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.8rem",
                    color: PRIMARY,
                    marginBottom: 6,
                    fontWeight: 500,
                  }}
                >
                  Group subject
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Type group subject here..."
                  maxLength={100}
                  autoFocus
                  style={{
                    width: "100%",
                    border: "none",
                    borderBottom: `2px solid ${PRIMARY}`,
                    outline: "none",
                    padding: "8px 0",
                    fontSize: "1rem",
                    color: TEXT,
                    boxSizing: "border-box",
                  }}
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                />
              </div>
              <div style={{ fontSize: "0.75rem", color: MUTED, alignSelf: "flex-start" }}>
                {selectedIds.length + 1} participants including you
              </div>
            </div>

            {/* Selected members preview */}
            <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
              {selectedContacts.map((c) => (
                <div
                  key={c.staffId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "10px 16px",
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
                  <span style={{ color: TEXT, fontSize: "0.95rem" }}>{c.displayName}</span>
                </div>
              ))}
            </div>

            <div style={{ padding: "12px 16px", borderTop: `1px solid ${BORDER}`, flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleCreate}
                disabled={submitting || !groupName.trim()}
                style={{
                  width: "100%",
                  padding: "12px",
                  border: "none",
                  borderRadius: 8,
                  background: groupName.trim() && !submitting ? PRIMARY : "#CED0D1",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: "0.95rem",
                  cursor: groupName.trim() && !submitting ? "pointer" : "not-allowed",
                }}
              >
                {submitting ? "Creating..." : "Create group"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
