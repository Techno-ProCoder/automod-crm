import React from "react";
import { motion, useTransform, useMotionTemplate } from "framer-motion";
import Icon from "./icons.jsx";
import { useCountUp } from "./useCountUp";

function Stat({ value, decimals = 0 }) {
  const display = useCountUp(value, { decimals, duration: 1600 });
  return <b>{display}</b>;
}

function CardBody({ m }) {
  switch (m.type) {
    case "donut":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
          <div
            className="am-donut"
            style={{ "--v": m.donut, position: "relative" }}
          >
            <span className="am-donut-label">{m.donut}%</span>
          </div>
          <div style={{ flex: 1 }}>
            {m.checklist.map((c) => (
              <div key={c} className="am-fcard-row">
                <span>{c}</span>
                <span style={{ color: "#6ee7b7", fontWeight: 700 }}>OK</span>
              </div>
            ))}
          </div>
        </div>
      );
    case "people":
      return (
        <div>
          {m.people.map((p) => (
            <div
              key={p.name}
              className="am-fcard-row"
              style={{ gap: "0.5rem", justifyContent: "flex-start" }}
            >
              <span className="am-avatar">{p.initials}</span>
              <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                <b style={{ fontSize: "0.76rem" }}>{p.name}</b>
                <span style={{ fontSize: "0.66rem" }}>{p.meta}</span>
              </span>
            </div>
          ))}
        </div>
      );
    case "tech":
      return (
        <div>
          {m.tech.map((t) => (
            <div key={t.name} className="am-fcard-row" style={{ gap: "0.5rem" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <span className="am-avatar">{t.initials}</span>
                <span style={{ fontSize: "0.74rem", color: "#fff" }}>{t.name}</span>
              </span>
              <span className={`am-pill ${t.status.cls}`}>{t.status.text}</span>
            </div>
          ))}
        </div>
      );
    case "bars":
      return (
        <div>
          <div className="am-bars">
            {m.bars.map((h, i) => (
              <motion.span
                key={i}
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: h / 100 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.6, ease: "easeOut" }}
              />
            ))}
          </div>
          <div style={{ marginTop: "0.5rem" }}>
            {m.rows.map((r) => (
              <div key={r.label} className="am-fcard-row">
                <span>{r.label}</span>
                <span style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <Stat value={r.value} />
                  {r.pill && <span className={`am-pill ${r.pill.cls}`}>{r.pill.text}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    case "timeline":
      return (
        <div>
          {m.timeline.map((e) => (
            <div key={e.d} className="am-fcard-row">
              <span style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background: "var(--am-primary)",
                  }}
                />
                {e.t}
              </span>
              <span style={{ fontSize: "0.7rem" }}>{e.d}</span>
            </div>
          ))}
        </div>
      );
    case "revenue":
      return (
        <div>
          <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem" }}>
            <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "#fff" }}>
              ₹{m.revenue}
            </span>
            <span className="am-pill am-pill-green">{m.delta}</span>
          </div>
          <div className="am-bars" style={{ height: 30 }}>
            {m.spark.map((h, i) => (
              <motion.span
                key={i}
                initial={{ scaleY: 0 }}
                whileInView={{ scaleY: h / 100 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05, duration: 0.5, ease: "easeOut" }}
              />
            ))}
          </div>
          <div className="am-fcard-row" style={{ marginTop: "0.35rem" }}>
            <span>Total jobs</span>
            <Stat value={1429} />
          </div>
        </div>
      );
    case "rows":
    default:
      return (
        <div>
          {m.rows.map((r) => (
            <div key={r.label} className="am-fcard-row">
              <span>{r.label}</span>
              <span style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <Stat value={r.value} />
                {r.pill && <span className={`am-pill ${r.pill.cls}`}>{r.pill.text}</span>}
              </span>
            </div>
          ))}
        </div>
      );
  }
}

// Desktop: cards start clustered near the car (right) and travel to their
// final orbit positions as the user scrolls, fading/scaling in along the way.
function DesktopCard({ m, progress, floatDelay }) {
  const leftN = useTransform(progress, [0, 0.5], [m.start.left, m.pos.left]);
  const topN = useTransform(progress, [0, 0.5], [m.start.top, m.pos.top]);
  const left = useMotionTemplate`${leftN}%`;
  const top = useMotionTemplate`${topN}%`;
  const scale = useTransform(progress, [0, 0.5], [0.78, 1.08]);
  const opacity = useTransform(progress, m.appear, [m.startOpacity, 1]);

  return (
    <motion.div className="am-fcard" style={{ left, top, scale, opacity }}>
      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 6 + floatDelay, repeat: Infinity, ease: "easeInOut", delay: floatDelay }}
      >
        <div className="am-fcard-inner">
          <div className="am-fcard-head">
            <span className="am-fcard-ico">
              <Icon name={m.icon} size={16} />
            </span>
            <span className="am-fcard-title">{m.title}</span>
          </div>
          <CardBody m={m} />
        </div>
      </motion.div>
    </motion.div>
  );
}

// Mobile: simple entrance, normal flow.
function MobileCard({ m, index }) {
  return (
    <motion.div
      className="am-fcard"
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.5, delay: (index % 3) * 0.08 }}
    >
      <div className="am-fcard-inner">
        <div className="am-fcard-head">
          <span className="am-fcard-ico">
            <Icon name={m.icon} size={16} />
          </span>
          <span className="am-fcard-title">{m.title}</span>
        </div>
        <CardBody m={m} />
      </div>
    </motion.div>
  );
}

export default function FloatingCard({ m, progress, isMobile, index }) {
  if (isMobile) return <MobileCard m={m} index={index} />;
  return <DesktopCard m={m} progress={progress} floatDelay={(index % 7) * 0.55} />;
}
