// Tier4Settings.jsx
import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiSettings,
  FiSave,
  FiMapPin,
  FiAlertCircle,
  FiBell,
  FiClock,
  FiShield,
  FiUser
} from "react-icons/fi";
import "./tier4.css";
import { TIER1_STATS_GRID, TIER1_CARD_GRID } from "../../utils/tier1Responsive";
import { getCurrencyOptions } from "../../utils/countryConfig";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

export default function Tier4Settings() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [error, setError] = useState(null);

  const defaultStoreHours = {
    monday: { open: "09:00", close: "18:00", closed: false },
    tuesday: { open: "09:00", close: "18:00", closed: false },
    wednesday: { open: "09:00", close: "18:00", closed: false },
    thursday: { open: "09:00", close: "18:00", closed: false },
    friday: { open: "09:00", close: "18:00", closed: false },
    saturday: { open: "09:00", close: "17:00", closed: false },
    sunday: { open: "10:00", close: "16:00", closed: true }
  };

  const [formData, setFormData] = useState({
    store_name: "",
    store_hours: defaultStoreHours,
    notifications: {
      email_notifications: true,
      sms_notifications: false,
      job_reminders: true,
      staff_alerts: true
    },
    preferences: {
      timezone: "Asia/Kolkata",
      currency: "INR",
      date_format: "DD/MM/YYYY",
      language: "en"
    }
  });

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    setUserLocation(user.location_name || "Location Not Set");
    fetchSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchSettings = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError(null);
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${API_URL}/tier1/settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data?.success) {
        const settingsData = response.data.settings || {};
        setSettings(settingsData);

        setFormData((prev) => ({
          ...prev,
          store_name: settingsData.store_name || (userLocation || ""),
          store_hours: settingsData.store_hours || prev.store_hours,
          notifications: settingsData.notifications || prev.notifications,
          preferences: settingsData.preferences || prev.preferences
        }));
      } else {
        setError(response.data?.message || "Failed to load settings from server.");
      }
    } catch (err) {
      console.error("Error fetching settings:", err);
      setError(err?.response?.data?.message || "Network error while fetching settings.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);
      const token = localStorage.getItem("accessToken");
      const response = await axios.patch(`${API_URL}/tier1/settings`, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data?.success) {
        setSettings((s) => ({ ...s, ...formData }));
        showSuccess("Success", "Settings saved successfully!");
      } else {
        const msg = response.data?.message || "Failed to save settings";
        setError(msg);
        showError("Error", msg);
      }
    } catch (err) {
      console.error("Error saving settings:", err);
      const msg = err?.response?.data?.message || "Network error while saving settings.";
      setError(msg);
      showError("Error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleStoreHoursChange = (day, field, value) => {
    setFormData((prev) => ({
      ...prev,
      store_hours: {
        ...prev.store_hours,
        [day]: {
          ...prev.store_hours[day],
          [field]: value
        }
      }
    }));
  };

  const handleNotificationChange = (key, value) => {
    setFormData((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        [key]: value
      }
    }));
  };

  const handlePreferenceChange = (key, value) => {
    setFormData((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        [key]: value
      }
    }));
  };
  useLiveRefresh(fetchSettings);


  if (loading) {
    return (
      <CrmSkeleton name="tier4-settings-page" loading layout="tier4-settings-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div style={styles.page}>
      {/* header */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}><FiSettings style={{ marginRight: 8 }} /> Store Settings</h1>
          <div style={styles.locationBadge}><FiMapPin /> {userLocation}</div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {error && <div style={styles.errorPill}><FiAlertCircle style={{ marginRight: 8 }} /> {error}</div>}
          <button onClick={handleSave} disabled={saving} style={saving ? styles.saveBtnDisabled : styles.saveBtn}>
            <FiSave /> {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {/* sections container */}
      <div className={`tier1-card-grid ${TIER1_STATS_GRID}`} style={styles.sectionsContainer}>
        {/* Store Information */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <FiUser /> <h3 style={styles.sectionTitle}>Store Information</h3>
          </div>

          <div style={styles.sectionBody}>
            <div style={styles.formRow}>
              <label style={styles.label}>Store Name</label>
              <input
                style={styles.input}
                placeholder="Enter store name"
                value={formData.store_name}
                onChange={(e) => setFormData({ ...formData, store_name: e.target.value })}
              />
            </div>
          </div>
        </section>

        {/* Store Hours */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <FiClock /> <h3 style={styles.sectionTitle}>Store Hours</h3>
          </div>

          <div style={{ ...styles.sectionBody, padding: 10 }}>
            <div style={styles.hoursGrid}>
              {Object.entries(formData.store_hours).map(([day, hours]) => {
                const dayLabel = day.charAt(0).toUpperCase() + day.slice(1);
                return (
                  <div key={day} style={styles.dayRow}>
                    <div style={styles.dayHeader}>
                      <div style={{ fontWeight: 600, textTransform: "capitalize", fontSize: 13 }}>{dayLabel}</div>
                      <label style={styles.closedLabel}>
                        <input
                          type="checkbox"
                          checked={!!hours.closed}
                          onChange={(e) => handleStoreHoursChange(day, "closed", e.target.checked)}
                        />
                        <span style={{ marginLeft: 6, fontSize: 13, color: "#6B7280" }}>Closed</span>
                      </label>
                    </div>

                    {!hours.closed ? (
                      <div style={styles.timeRow}>
                        <input
                          type="time"
                          value={hours.open}
                          onChange={(e) => handleStoreHoursChange(day, "open", e.target.value)}
                          style={styles.timeInput}
                        />
                        <div style={styles.timeDash}>—</div>
                        <input
                          type="time"
                          value={hours.close}
                          onChange={(e) => handleStoreHoursChange(day, "close", e.target.value)}
                          style={styles.timeInput}
                        />
                      </div>
                    ) : (
                      <div style={{ color: "#9CA3AF", fontSize: 13, padding: "6px 0" }}>Closed</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Notifications */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <FiBell /> <h3 style={styles.sectionTitle}>Notifications</h3>
          </div>

          <div style={styles.sectionBody}>
            <div style={styles.vstack}>
              {[
                { key: "email_notifications", title: "Email Notifications", desc: "Receive notifications via email" },
                { key: "sms_notifications", title: "SMS Notifications", desc: "Receive notifications via SMS" },
                { key: "job_reminders", title: "Job Reminders", desc: "Get reminders for upcoming jobs" },
                { key: "staff_alerts", title: "Staff Alerts", desc: "Get alerts about staff activities" }
              ].map((item) => (
                <div key={item.key} style={styles.toggleRow}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{item.title}</div>
                    <div style={{ color: "#6B7280", fontSize: 13 }}>{item.desc}</div>
                  </div>

                  <label style={styles.switch}>
                    <input
                      type="checkbox"
                      checked={!!formData.notifications[item.key]}
                      onChange={(e) => handleNotificationChange(item.key, e.target.checked)}
                    />
                    <span style={styles.slider}></span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Preferences */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <FiSettings /> <h3 style={styles.sectionTitle}>Preferences</h3>
          </div>

          <div style={styles.sectionBody}>
            <div style={styles.prefGrid}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Timezone</label>
                <select
                  style={styles.select}
                  value={formData.preferences.timezone}
                  onChange={(e) => handlePreferenceChange("timezone", e.target.value)}
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="America/New_York">America/New_York (EST)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                  <option value="Europe/London">Europe/London (GMT)</option>
                </select>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Currency</label>
                <select
                  style={styles.select}
                  value={formData.preferences.currency}
                  onChange={(e) => handlePreferenceChange("currency", e.target.value)}
                >
                  {getCurrencyOptions().map(c => (
                    <option key={c.code} value={c.code}>{c.name} ({c.symbol})</option>
                  ))}
                </select>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Date Format</label>
                <select
                  style={styles.select}
                  value={formData.preferences.date_format}
                  onChange={(e) => handlePreferenceChange("date_format", e.target.value)}
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </select>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Language</label>
                <select
                  style={styles.select}
                  value={formData.preferences.language}
                  onChange={(e) => handlePreferenceChange("language", e.target.value)}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Access Level Info */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <FiShield /> <h3 style={styles.sectionTitle}>Access Level</h3>
          </div>

          <div style={styles.sectionBody}>
            <div style={styles.accessRow}>
              <div style={styles.accessIcon}><FiShield /></div>
              <div>
                <div style={{ fontWeight: 700 }}>Store Manager (Tier 3)</div>
                <div style={{ color: "#6B7280", fontSize: 13 }}>You have full access to manage your assigned store location</div>
              </div>
            </div>

            <div style={styles.accessRow}>
              <div style={styles.accessIcon}><FiMapPin /></div>
              <div>
                <div style={{ fontWeight: 700 }}>Location Restricted</div>
                <div style={{ color: "#6B7280", fontSize: 13 }}>All settings and operations are limited to: {userLocation}</div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------------------- STYLES ---------------------- */
const accent = "#FF7A00";
const muted = "#6B7280";
const cardBorder = "#E5E7EB";
const pageBg = "#FFFFFF";

const styles = {
  page: {
    background: pageBg,
    minHeight: "100vh",
    width: "100%",
    padding: 12,
    boxSizing: "border-box",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 8,
    border: `1px solid ${cardBorder}`,
    background: "#FFFFFF",
    marginBottom: 10
  },

  title: {
    margin: 0,
    fontSize: 18,
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontWeight: 700
  },

  locationBadge: {
    marginTop: 6,
    display: "inline-flex",
    gap: 8,
    alignItems: "center",
    padding: "4px 8px",
    borderRadius: 14,
    background: "#EEF2FF",
    color: "#3730A3",
    fontSize: 12,
    fontWeight: 600
  },

  saveBtn: {
    background: accent,
    color: "#fff",
    border: "none",
    padding: "8px 12px",
    borderRadius: 8,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    fontWeight: 700
  },

  saveBtnDisabled: {
    background: "#FDEAD9",
    color: "#B45309",
    border: "none",
    padding: "8px 12px",
    borderRadius: 8,
    display: "inline-flex",
    alignItems: "center",
    gap: 8
  },

  centerBox: {
    border: `1px solid ${cardBorder}`,
    borderRadius: 8,
    padding: 18,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
    background: "#FFFFFF"
  },

  spinner: {
    width: 36,
    height: 36,
    border: "4px solid #EAEAEA",
    borderTopColor: accent,
    borderRadius: "50%",
    animation: "settings-spin 1s linear infinite"
  },

  sectionsContainer: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
    gap: 10
  },

  sectionCard: {
    background: "#FFFFFF",
    border: `1px solid ${cardBorder}`,
    borderRadius: 8,
    padding: 12,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: 8
  },

  sectionHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8
  },

  sectionTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 700
  },

  sectionBody: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    paddingTop: 4
  },

  formRow: {
    display: "flex",
    flexDirection: "column",
    gap: 6
  },

  label: {
    fontSize: 13,
    color: muted
  },

  input: {
    padding: "8px 10px",
    borderRadius: 6,
    border: `1px solid ${cardBorder}`,
    fontSize: 14,
    outline: "none"
  },

  hoursGrid: {
    display: "flex",
    flexDirection: "column",
    gap: 8
  },

  dayRow: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    borderBottom: "1px dashed #F3F4F6",
    paddingBottom: 8
  },

  dayHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },

  closedLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    color: muted
  },

  timeRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginTop: 4
  },

  timeInput: {
    padding: "6px 8px",
    borderRadius: 6,
    border: `1px solid ${cardBorder}`
  },

  timeDash: { color: muted, fontSize: 14 },

  vstack: { display: "flex", flexDirection: "column", gap: 12 },

  toggleRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    padding: "6px 0",
    borderBottom: "1px solid #F3F4F6"
  },

  switch: {
    position: "relative",
    display: "inline-block",
    width: 44,
    height: 26
  },

  slider: {
    position: "absolute",
    cursor: "pointer",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#E5E7EB",
    borderRadius: 26,
    transition: ".2s"
  },

  prefGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
    gap: 10
  },

  formGroup: { display: "flex", flexDirection: "column", gap: 6 },

  select: {
    padding: "8px 10px",
    borderRadius: 6,
    border: `1px solid ${cardBorder}`
  },

  accessRow: {
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    paddingTop: 6
  },

  accessIcon: {
    width: 44,
    height: 44,
    borderRadius: 8,
    background: "#F3F4F6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8
  },

  errorPill: {
    background: "#FEF3F2",
    border: "1px solid #FECACA",
    color: "#B91C1C",
    padding: "6px 10px",
    borderRadius: 8,
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13
  }
};

/* small behaviour for the toggle input (we style the span slider but need actual checkbox input) */
/* We'll add minimal runtime styling to reflect the checked state of switches */
(function addSwitchStyles() {
  if (typeof document === "undefined") return;
  const id = "tier4-settings-switch-styles";
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = `
    /* spinner keyframes */
    @keyframes settings-spin { to { transform: rotate(360deg); } }

    /* toggle input base */
    .tier4-switch-input { display: none; }

    /* build visible slider from sibling span */
    .tier4-switch-wrapper { position: relative; display: inline-block; width: 44px; height: 26px; }
    .tier4-switch-wrapper input { position: absolute; opacity: 0; width: 0; height: 0; }
    .tier4-switch-wrapper span {
      position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0;
      background: #E5E7EB; border-radius: 26px; transition: .18s;
    }
    .tier4-switch-wrapper span:before {
      content: ""; position: absolute; height: 20px; width: 20px; left: 3px; bottom: 3px;
      background: #fff; border-radius: 50%; box-shadow: 0 1px 2px rgba(0,0,0,0.06); transition: .18s;
    }
    .tier4-switch-wrapper input:checked + span { background: ${accent}; }
    .tier4-switch-wrapper input:checked + span:before { transform: translateX(18px); }

    /* keep the pages responsive */
    @media (max-width: 780px) {
      .tier4-settings-responsive-stack { display: block; }
    }
  `;
  document.head.appendChild(style);
})();

