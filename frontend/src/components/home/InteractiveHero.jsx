import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useTransform, useMotionTemplate } from "framer-motion";
import { FiArrowRight, FiPlay } from "react-icons/fi";
import carImg from "../../assets/hero-car.png";
import Particles from "./Particles.jsx";
import FloatingCard from "./FloatingCard.jsx";
import { HERO_MODULES } from "./heroData";

const HEAD_WORDS = [
  { t: "Run" },
  { t: "Your" },
  { t: "Automotive" },
  { t: "Business" },
  { t: "Without" },
  { t: "WhatsApp", accent: true },
  { t: "Chaos", accent: true },
  { t: "&" },
  { t: "Excel" },
  { t: "Sheets" },
];

const headContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.055, delayChildren: 0.15 } },
};
const headWord = {
  hidden: { opacity: 0, y: 26, filter: "blur(8px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
  },
};

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth <= 768 : false
  );
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return isMobile;
}

function HeroCopyContent() {
  return (
    <>
      <motion.span
        className="am-eyebrow"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <span className="am-dot" /> Automotive CRM &amp; Operations Platform
      </motion.span>

      <motion.h1
        className="am-hero-title"
        variants={headContainer}
        initial="hidden"
        animate="visible"
      >
        {HEAD_WORDS.map((w, i) => (
          <motion.span
            key={i}
            className={`am-word${w.accent ? " am-accent" : ""}`}
            variants={headWord}
          >
            {w.t}
          </motion.span>
        ))}
      </motion.h1>

      <motion.p
        className="am-hero-desc"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.7 }}
      >
        AutoMOD CRM brings your leads, bookings, job cards, technician tracking, bay status,
        inventory, customer communication and business reports into one operating system.
      </motion.p>

      <motion.div
        className="am-hero-cta"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.85 }}
      >
        <Link to="/signup" className="am-btn am-btn-primary">
          Book a Free Demo <FiArrowRight size={18} />
        </Link>
        <a href="#features" className="am-btn am-btn-ghost">
          <FiPlay size={16} /> Explore Features
        </a>
      </motion.div>
    </>
  );
}

export default function InteractiveHero() {
  const heroRef = useRef(null);
  const isMobile = useIsMobile();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end end"],
  });

  // Car glides from the right (initial) to the centre (mid-scroll) and
  // zooms in gently — no rotation.
  const carLeftN = useTransform(scrollYProgress, [0, 0.5], [70, 50]);
  const carLeft = useMotionTemplate`${carLeftN}%`;
  const carScale = useTransform(scrollYProgress, [0, 1], [0.96, 1.18]);
  const carY = useTransform(scrollYProgress, [0, 1], [0, -10]);
  const carOpacity = useTransform(scrollYProgress, [0, 0.9, 1], [1, 1, 0.4]);

  // Hero copy fades out cleanly before the car reaches the centre.
  const copyOpacity = useTransform(scrollYProgress, [0, 0.14], [1, 0]);
  const copyX = useTransform(scrollYProgress, [0, 0.14], [0, -60]);
  const copyPointer = useTransform(copyOpacity, (v) => (v < 0.1 ? "none" : "auto"));

  // Connection lines draw in once the cards have fanned out.
  const lineLength = useTransform(scrollYProgress, [0.3, 0.6], [0, 1]);
  const lineOpacity = useTransform(scrollYProgress, [0.28, 0.42, 0.85, 1], [0, 0.9, 0.9, 0]);

  // Whole stage gently fades for the transition to the next section.
  const stageOpacity = useTransform(scrollYProgress, [0, 0.88, 1], [1, 1, 0.92]);

  const desktopCar = (
    <motion.div className="am-car-anchor" style={{ left: carLeft }}>
      <motion.div style={{ scale: carScale, y: carY, opacity: carOpacity }}>
        <motion.img
          src={carImg}
          alt="AutoMOD CRM — premium automotive operations platform"
          animate={{ y: [0, -10, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          loading="eager"
        />
      </motion.div>
    </motion.div>
  );

  // ---------- MOBILE ----------
  if (isMobile) {
    return (
      <section id="home" className="am-hero" ref={heroRef}>
        <div className="am-hero-stage">
          <div className="am-hero-bg" />
          <div className="am-hero-grid-lines" />
          <div style={{ position: "relative", zIndex: 6, width: "100%" }}>
            <div className="am-hero-copy">
              <HeroCopyContent />
            </div>
            <div className="am-car">
              <motion.img
                src={carImg}
                alt="AutoMOD CRM"
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                loading="eager"
              />
            </div>
          </div>
        </div>
        <div className="am-mobile-cards">
          {HERO_MODULES.map((m, i) => (
            <FloatingCard key={m.id} m={m} isMobile index={i} />
          ))}
        </div>
      </section>
    );
  }

  // ---------- DESKTOP ----------
  return (
    <section id="home" className="am-hero" ref={heroRef}>
      <motion.div className="am-hero-stage" style={{ opacity: stageOpacity }}>
        <div className="am-hero-bg" />
        <div className="am-hero-grid-lines" />
        <Particles />

        {/* Left-aligned copy (CSS handles vertical centering; inner motion handles scroll fade) */}
        <div className="am-hero-copy">
          <motion.div style={{ opacity: copyOpacity, x: copyX, pointerEvents: copyPointer }}>
            <HeroCopyContent />
          </motion.div>
        </div>

        <div className="am-stage-inner">
          {/* connection lines */}
          <motion.svg
            className="am-lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ opacity: lineOpacity }}
          >
            {HERO_MODULES.map((m) => {
              const tx = m.pos.left + 9;
              const ty = m.pos.top + 8;
              return (
                <g key={m.id}>
                  <motion.path
                    d={`M50 52 L ${tx} ${ty}`}
                    stroke="rgba(255,107,0,0.55)"
                    strokeWidth="0.18"
                    fill="none"
                    style={{ pathLength: lineLength }}
                  />
                  <motion.circle
                    cx={tx}
                    cy={ty}
                    r="0.5"
                    fill="#ff6b00"
                    style={{ opacity: lineLength }}
                  />
                </g>
              );
            })}
          </motion.svg>

          {/* platform follows the car to the centre — stable oval, no rotation */}
          <motion.div className="am-platform" style={{ left: carLeft }}>
            <div className="am-platform-glow" />
            <div className="am-platform-ring" />
          </motion.div>

          {desktopCar}

          {HERO_MODULES.map((m, i) => (
            <FloatingCard key={m.id} m={m} progress={scrollYProgress} isMobile={false} index={i} />
          ))}
        </div>

        <motion.div className="am-scroll-hint" style={{ opacity: copyOpacity }}>
          <div className="am-scroll-mouse">
            <motion.i
              animate={{ y: [0, 10, 0], opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
          Scroll to explore
        </motion.div>

        {/* smooth blend into the next section */}
        <div className="am-hero-fade" />
      </motion.div>
    </section>
  );
}
