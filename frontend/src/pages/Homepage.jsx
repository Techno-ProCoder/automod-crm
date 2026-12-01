import React, { useEffect, useState, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, useInView } from "framer-motion";
import { FiArrowRight, FiCheck, FiPlus, FiMinus, FiArrowUp } from "react-icons/fi";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import InteractiveHero from "../components/home/InteractiveHero.jsx";
import FloatingLines from "../components/home/FloatingLines.jsx";
import Icon from "../components/home/icons.jsx";
import { useCountUp } from "../components/home/useCountUp";
import {
  PAIN_POINTS,
  PRODUCT_FEATURES,
  SOLUTIONS,
  WORKFLOW,
  COMPARE,
  REPORT_METRICS,
  FAQ,
} from "../components/home/heroData";
import "../components/home/homepage.css";

const fadeUp = {
  hidden: { opacity: 0, y: 28 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: "easeOut" } },
};

function Reveal({ children, delay = 0, className, id, eager = false }) {
  return (
    <motion.div
      id={id}
      className={className}
      variants={fadeUp}
      initial={eager ? "visible" : "hidden"}
      whileInView="visible"
      viewport={{ once: true, amount: eager ? 0 : 0.12 }}
      transition={{ delay }}
    >
      {children}
    </motion.div>
  );
}

function Metric({ val, label, prefix = "", suffix = "", decimals = 0 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const display = useCountUp(val, { decimals, start: inView, duration: 1700 });
  return (
    <div className="am-metric" ref={ref}>
      <div className="am-metric-val">
        {prefix}
        {display}
        {suffix}
      </div>
      <div className="am-metric-label">{label}</div>
    </div>
  );
}

function FaqItem({ q, a, isOpen, onToggle }) {
  return (
    <div className="am-faq-item">
      <button className="am-faq-q" onClick={onToggle} aria-expanded={isOpen}>
        {q}
        <span className="am-faq-icon">
          {isOpen ? <FiMinus size={18} /> : <FiPlus size={18} />}
        </span>
      </button>
      <motion.div
        initial={false}
        animate={{ height: isOpen ? "auto" : 0, opacity: isOpen ? 1 : 0 }}
        transition={{ duration: 0.3, ease: "easeInOut" }}
        style={{ overflow: "hidden" }}
      >
        <div className="am-faq-a">{a}</div>
      </motion.div>
    </div>
  );
}

export default function Homepage() {
  const location = useLocation();
  const [openFaq, setOpenFaq] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const [linesMounted, setLinesMounted] = useState(false);
  const linesBgRef = useRef(null);
  const linesRenderRef = useRef(false);
  const linesOpacityRef = useRef(0);

  // Smooth-scroll to hash targets coming from the navbar.
  useEffect(() => {
    if (!location.hash) return;
    const el = document.getElementById(location.hash.replace("#", ""));
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [location]);

  useEffect(() => {
    let scrollRaf = 0;

    const updateLines = () => {
      scrollRaf = 0;

      const nextShowTop = window.scrollY > 600;
      setShowTop((prev) => (prev === nextShowTop ? prev : nextShowTop));

      const hero = document.getElementById("home");
      if (!hero) return;

      const heroBottom = hero.getBoundingClientRect().bottom;
      const vh = window.innerHeight;
      let opacity = 0;

      if (heroBottom < vh) {
        opacity =
          heroBottom <= 0 ? 1 : Math.min(1, (vh - heroBottom) / (vh * 0.3));
      }

      if (Math.abs(opacity - linesOpacityRef.current) > 0.015) {
        linesOpacityRef.current = opacity;
        if (linesBgRef.current) {
          linesBgRef.current.style.opacity = String(opacity);
        }
      }

      const shouldRender = opacity > 0.02;
      linesRenderRef.current = shouldRender;
      if (shouldRender) {
        setLinesMounted((prev) => (prev ? prev : true));
      }
    };

    const onScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(updateLines);
    };

    updateLines();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
    };
  }, []);

  // Basic on-page SEO for the homepage (SPA).
  useEffect(() => {
    const prevTitle = document.title;
    document.title = "AutoMOD CRM | Automotive CRM Software for Car Businesses";
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    const prevDesc = meta.getAttribute("content");
    meta.setAttribute(
      "content",
      "AutoMOD CRM helps detailing studios, PPF shops, tinting centres and car accessory businesses manage leads, jobs, technicians, inventory, customer updates and reports from one platform."
    );
    return () => {
      document.title = prevTitle;
      if (prevDesc !== null) meta.setAttribute("content", prevDesc);
    };
  }, []);

  return (
    <div className="am-home">
      <HomepageNavbar dark />

      <InteractiveHero />

      <div
        ref={linesBgRef}
        className="am-floating-lines-bg"
        aria-hidden="true"
        style={{ opacity: 0 }}
      >
        {linesMounted ? (
          <FloatingLines
            renderActiveRef={linesRenderRef}
            enabledWaves={["middle", "bottom"]}
            lineCount={6}
            lineDistance={8}
            bendRadius={8}
            bendStrength={-2}
            interactive={false}
            parallax={false}
            animationSpeed={0.85}
            maxPixelRatio={1}
            targetFps={30}
            gradientStart="#f28010"
            gradientMid="#c6582e"
            gradientEnd="#6a6a6a"
          />
        ) : null}
      </div>

      <div className="am-home-content">

      {/* ---------------- PAIN POINTS ---------------- */}
      <section id="about" className="am-section am-section-first">
        <div className="am-wrap">
          <Reveal eager>
            <span className="am-eyebrow">
              <span className="am-dot" /> The problem
            </span>
            <h2 className="am-section-title">
              Growing automotive businesses need more than{" "}
              <span className="am-accent">WhatsApp and Excel</span>
            </h2>
            <p className="am-section-sub">
              When your business starts handling more cars, more services, more staff and more
              customer expectations, manual tracking starts breaking down.
            </p>
          </Reveal>

          <div className="am-grid am-grid-3" style={{ marginTop: "2.5rem" }}>
            {PAIN_POINTS.map((p, i) => (
              <Reveal key={p.title} delay={(i % 3) * 0.08}>
                <div className="am-tile" style={{ height: "100%" }}>
                  <div className="am-tile-ico">
                    <Icon name={p.icon} size={20} />
                  </div>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- PRODUCT OVERVIEW ---------------- */}
      <section id="features" className="am-section am-section-alt">
        <div className="am-wrap">
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> One platform
            </span>
            <h2 className="am-section-title">
              One CRM to manage your complete{" "}
              <span className="am-accent">automotive workflow</span>
            </h2>
            <p className="am-section-sub">
              AutoMOD CRM is designed around the real workflow of automotive service and accessory
              businesses — from lead capture to job completion, billing, customer updates and
              performance reporting.
            </p>
          </Reveal>

          <div className="am-grid am-grid-4" style={{ marginTop: "2.5rem" }}>
            {PRODUCT_FEATURES.map((f, i) => (
              <Reveal key={f.t} delay={(i % 4) * 0.06}>
                <div className="am-tile" style={{ height: "100%" }}>
                  <div className="am-tile-ico">
                    <Icon name={f.icon} size={20} />
                  </div>
                  <h3 style={{ marginBottom: 0 }}>{f.t}</h3>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- SOLUTIONS ---------------- */}
      <section id="solutions" className="am-section">
        <div className="am-wrap">
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> Solutions
            </span>
            <h2 className="am-section-title">
              Built for every type of modern{" "}
              <span className="am-accent">automotive business</span>
            </h2>
          </Reveal>

          <div className="am-grid am-grid-3" style={{ marginTop: "2.5rem" }}>
            {SOLUTIONS.map((s, i) => (
              <Reveal key={s.title} delay={(i % 3) * 0.08}>
                <div className="am-tile" style={{ height: "100%" }}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- WORKFLOW ---------------- */}
      <section id="workflow" className="am-section am-section-alt">
        <div className="am-wrap">
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> Workflow
            </span>
            <h2 className="am-section-title">
              From enquiry to delivery — <span className="am-accent">everything stays connected</span>
            </h2>
          </Reveal>

          <div className="am-timeline" style={{ marginTop: "2.5rem" }}>
            {WORKFLOW.map((w, i) => (
              <Reveal key={w.t} delay={i * 0.05}>
                <div className="am-step">
                  <div className="am-step-num">{i + 1}</div>
                  <div>
                    <h4>{w.t}</h4>
                    <p>{w.d}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- WHY AUTOMOD ---------------- */}
      <section className="am-section">
        <div className="am-wrap">
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> Why AutoMOD
            </span>
            <h2 className="am-section-title">
              Why AutoMOD CRM works better than a <span className="am-accent">generic CRM</span>
            </h2>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="am-compare-wrap">
            <table className="am-compare">
              <thead>
                <tr>
                  <th>Generic CRM</th>
                  <th style={{ color: "var(--am-primary)" }}>AutoMOD CRM</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([a, b]) => (
                  <tr key={b}>
                    <td>{a}</td>
                    <td className="am-col-am">
                      <FiCheck
                        size={14}
                        style={{ marginRight: 6, verticalAlign: "-2px", color: "var(--am-primary)" }}
                      />
                      {b}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------- REPORTS ---------------- */}
      <section id="reports" className="am-section am-section-alt">
        <div className="am-wrap">
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> Reports &amp; analytics
            </span>
            <h2 className="am-section-title">
              See what is happening across your business in <span className="am-accent">real time</span>
            </h2>
            <p className="am-section-sub">
              AutoMOD CRM gives owners and managers a clear view of daily jobs, delayed jobs,
              completed jobs, revenue, top services, technician performance and branch-wise trends.
            </p>
          </Reveal>

          <div className="am-grid am-grid-3" style={{ marginTop: "2.5rem" }}>
            {REPORT_METRICS.map((m) => (
              <Metric key={m.label} {...m} />
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section id="faq" className="am-section">
        <div className="am-wrap" style={{ maxWidth: 820 }}>
          <Reveal>
            <span className="am-eyebrow">
              <span className="am-dot" /> FAQ
            </span>
            <h2 className="am-section-title">Frequently asked questions</h2>
          </Reveal>

          <div style={{ marginTop: "2rem" }}>
            {FAQ.map((f, i) => (
              <FaqItem
                key={f.q}
                q={f.q}
                a={f.a}
                isOpen={openFaq === i}
                onToggle={() => setOpenFaq(openFaq === i ? -1 : i)}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- GLOBAL CTA ---------------- */}
      <section id="contact" className="am-section" style={{ paddingTop: 0 }}>
        <div className="am-wrap">
          <Reveal>
            <div className="am-cta-band">
              <h2 className="am-section-title" style={{ margin: "0 auto 0.8rem", maxWidth: 720 }}>
                Ready to run your automotive business from{" "}
                <span className="am-accent">one CRM?</span>
              </h2>
              <p className="am-section-sub" style={{ margin: "0 auto 1.8rem" }}>
                AutoMOD CRM helps your team manage leads, job cards, bays, technicians, inventory,
                customer updates and reports without scattered WhatsApp chats or Excel sheets.
              </p>
              <div className="am-hero-cta-band">
                <Link to="/signup" className="am-btn am-btn-primary">
                  Book a Free Demo <FiArrowRight size={18} />
                </Link>
                <Link to="/login" className="am-btn am-btn-ghost">
                  Sign in to workspace
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------- FOOTER ---------------- */}
      <footer className="am-footer">
        <div className="am-wrap">
          <div className="am-footer-grid">
            <div>
              <div style={{ fontWeight: 800, fontSize: "1.2rem", marginBottom: "0.8rem" }}>
                <span style={{ color: "#fff" }}>Auto</span>
                <span style={{ color: "var(--am-primary)" }}>MOD</span>
                <span style={{ color: "#fff" }}> CRM</span>
              </div>
              <p style={{ fontSize: "0.9rem", maxWidth: 320 }}>
                AutoMOD CRM is an automotive CRM and operations management platform built for
                detailing studios, PPF shops, tinting centres, car accessory stores, modification
                workshops and multi-location automotive brands.
              </p>
            </div>

            <div>
              <h5>Product</h5>
              <a href="#features">Automotive CRM Software</a>
              <a href="#features">Lead Management</a>
              <a href="#features">Job Card Management</a>
              <a href="#features">Inventory Management</a>
              <a href="#reports">Reports &amp; Analytics</a>
            </div>

            <div>
              <h5>Solutions</h5>
              <a href="#solutions">Car Detailing Software</a>
              <a href="#solutions">PPF Shop Software</a>
              <a href="#solutions">Ceramic Coating Software</a>
              <a href="#solutions">Window Tinting Software</a>
              <a href="#solutions">Multi-location CRM</a>
            </div>

            <div>
              <h5>Company</h5>
              <a href="#about">About</a>
              <a href="#contact">Contact</a>
              <Link to="/signup">Book Demo</Link>
              <Link to="/privacy-policy">Privacy Policy</Link>
            </div>
          </div>

          <div
            style={{
              borderTop: "1px solid var(--am-border)",
              marginTop: "2.5rem",
              paddingTop: "1.5rem",
              textAlign: "center",
              fontSize: "0.82rem",
            }}
          >
            © {new Date().getFullYear()} AutoMOD CRM. The operating system for automotive businesses.
          </div>
        </div>
      </footer>
      </div>

      {/* scroll-to-top */}
      <motion.button
        type="button"
        aria-label="Scroll to top"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: showTop ? 1 : 0, scale: showTop ? 1 : 0.8 }}
        transition={{ duration: 0.25 }}
        style={{
          position: "fixed",
          right: "max(1.5rem, env(safe-area-inset-right, 0px))",
          bottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))",
          width: 50,
          height: 50,
          borderRadius: "999px",
          border: "none",
          cursor: "pointer",
          zIndex: 1100,
          background: "linear-gradient(135deg, #ff6b00, #ff8c42)",
          color: "#0a0a0a",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 10px 30px rgba(255,107,0,0.4)",
          pointerEvents: showTop ? "auto" : "none",
        }}
      >
        <FiArrowUp size={22} />
      </motion.button>
    </div>
  );
}
