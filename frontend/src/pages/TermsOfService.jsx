import React from "react";
import { Link } from "react-router-dom";
import { FiArrowLeft, FiFileText, FiMail } from "react-icons/fi";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

const sections = [
  {
    title: "1. Acceptance of Terms",
    content: [
      "By creating an account or using AutoMOD CRM, you agree to these Terms of Service and our Privacy Policy.",
      "If you do not agree, you must not use the platform. If you are registering on behalf of a business, you confirm that you have authority to bind that business to these terms.",
    ],
  },
  {
    title: "2. Description of Service",
    content: [
      "AutoMOD CRM is an automotive CRM and operations management platform designed for detailing studios, PPF shops, tinting centres, car accessory stores, modification workshops, and multi-location automotive brands.",
      "The service may include lead management, job cards, scheduling, inventory, billing, customer communication, reporting, and third-party integrations such as Meta Lead Ads.",
      "We may update, improve, or discontinue features at any time. Material changes will be communicated through the platform or by email where appropriate.",
    ],
  },
  {
    title: "3. Account Registration & Access",
    content: [
      "• You must provide accurate registration information and keep your account credentials secure.",
      "• You are responsible for all activity under your account.",
      "• New accounts may require administrator approval before full access is granted.",
      "• We may suspend or terminate accounts that violate these terms, applicable law, or platform security requirements.",
      "• Access levels and permissions are assigned by your organization administrator according to role-based tiers.",
    ],
  },
  {
    title: "4. Acceptable Use",
    content: [
      "You agree not to:",
      "• Use AutoMOD CRM for unlawful, fraudulent, or abusive purposes.",
      "• Upload malicious code or attempt to disrupt platform security or availability.",
      "• Access data belonging to other companies or users without authorization.",
      "• Reverse engineer, scrape, or resell the service except as expressly permitted.",
      "• Misuse integrations (including Meta) in violation of third-party platform policies.",
      "You are responsible for ensuring your use of customer, lead, and business data complies with applicable privacy and marketing laws.",
    ],
  },
  {
    title: "5. Customer & Business Data",
    content: [
      "You retain ownership of the business and customer data you enter into AutoMOD CRM.",
      "You grant us a limited license to host, process, and display that data solely to provide and support the service.",
      "You are responsible for obtaining any required consents from your customers and staff for data you store or process through the platform.",
      "Our handling of personal data is described in our Privacy Policy.",
    ],
  },
  {
    title: "6. Third-Party Integrations",
    content: [
      "AutoMOD CRM may connect to third-party services such as Meta, email providers, payment processors, or cloud infrastructure partners.",
      "Your use of those integrations is subject to the third party's own terms and policies.",
      "We are not responsible for outages, policy changes, or data practices of third-party services outside our reasonable control.",
      "You may disconnect integrations at any time through your account settings, subject to any data already synced into the CRM.",
    ],
  },
  {
    title: "7. Subscription, Billing & Trials",
    content: [
      "Some features may be offered on a trial, pilot, or paid subscription basis as agreed with your organization.",
      "Pricing, billing cycles, and payment terms will be communicated separately or within your service agreement.",
      "Failure to pay applicable fees may result in suspension of access after reasonable notice, except where prohibited by law.",
      "Unless otherwise stated, fees are non-refundable for periods already billed.",
    ],
  },
  {
    title: "8. Intellectual Property",
    content: [
      "AutoMOD CRM, including its software, branding, design, and documentation, is owned by us or our licensors.",
      "These terms do not grant you ownership of the platform. You receive a limited, non-exclusive, non-transferable right to use the service for your internal business operations.",
      "Feedback or suggestions you provide may be used by us without obligation to compensate you.",
    ],
  },
  {
    title: "9. Availability & Disclaimer",
    content: [
      "We strive to keep AutoMOD CRM available and reliable, but the service is provided on an **\"as is\"** and **\"as available\"** basis.",
      "We do not guarantee uninterrupted access, error-free operation, or that the platform will meet every business requirement without configuration.",
      "To the maximum extent permitted by law, we disclaim implied warranties of merchantability, fitness for a particular purpose, and non-infringement.",
    ],
  },
  {
    title: "10. Limitation of Liability",
    content: [
      "To the maximum extent permitted by law, AutoMOD CRM and its operators will not be liable for indirect, incidental, special, consequential, or punitive damages, including lost profits, lost data, or business interruption.",
      "Our total liability for any claim relating to the service will not exceed the amount paid by you to us for the service in the twelve (12) months before the event giving rise to the claim, or one hundred US dollars (USD $100) if no fees were paid.",
      "Some jurisdictions do not allow certain limitations, so these limits may not apply to you in full.",
    ],
  },
  {
    title: "11. Termination",
    content: [
      "You may stop using the service at any time. Your organization administrator or our support team may request account closure.",
      "We may suspend or terminate access for breach of these terms, security risk, non-payment, or legal requirement.",
      "Upon termination, your right to access the platform ends. Data retention and deletion are handled as described in our Privacy Policy.",
    ],
  },
  {
    title: "12. Changes to These Terms",
    content: [
      "We may update these Terms of Service from time to time. When we do, we will revise the 'Last Updated' date at the top of this page.",
      "Continued use of AutoMOD CRM after changes become effective constitutes acceptance of the updated terms. Material changes may also be communicated by email or in-app notice.",
    ],
  },
  {
    title: "13. Contact Us",
    content: [
      "If you have questions about these Terms of Service, contact us:",
      "• **Email:** automodcrm@gmail.com",
      "• **Subject:** Terms of Service Inquiry",
      "We aim to respond within 5 business days.",
    ],
  },
];

function renderLine(line, idx) {
  const parts = line.split(/\*\*(.*?)\*\*/g);
  if (parts.length === 1) {
    return <p key={idx} className="legal-text">{line}</p>;
  }
  return (
    <p key={idx} className="legal-text">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="legal-text-strong">
            {part}
          </strong>
        ) : (
          part
        )
      )}
    </p>
  );
}

export default function TermsOfService() {
  return (
    <div className="auth-page legal-page">
      <HomepageNavbar dark />
      <AuthPageBackground />

      <main className="legal-page-main">
        <div className="legal-hero">
          <span className="am-eyebrow">
            <span className="am-dot" />
            <FiFileText size={13} style={{ marginRight: 4 }} />
            Legal
          </span>
          <h1 className="legal-hero-title">Terms of Service</h1>
          <p className="legal-hero-sub">AutoMOD CRM — Automotive CRM Software</p>
          <p className="legal-hero-date">
            Last Updated:{" "}
            {new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
          </p>
        </div>

        <div className="legal-content">
          <Link to="/" className="auth-link legal-back-link">
            <FiArrowLeft size={15} />
            Back to Home
          </Link>

          <div className="legal-intro">
            <p>
              These Terms of Service govern your access to and use of <strong>AutoMOD CRM</strong>.
              Please read them carefully before creating an account or using the platform. By
              registering or continuing to use the service, you agree to be bound by these terms
              and our{" "}
              <Link to="/privacy-policy" className="auth-link">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          <div className="legal-sections">
            {sections.map((section) => (
              <section key={section.title} className="legal-section">
                <h2>{section.title}</h2>
                <div>{section.content.map((line, idx) => renderLine(line, idx))}</div>
              </section>
            ))}
          </div>

          <div className="legal-cta">
            <div>
              <div className="legal-cta-title">Questions about these terms?</div>
              <div className="legal-cta-sub">
                Contact us if you need clarification before signing up.
              </div>
            </div>
            <a href="mailto:automodcrm@gmail.com" className="am-btn am-btn-primary">
              <FiMail size={15} />
              Contact Us
            </a>
          </div>
        </div>

        <footer className="legal-footer">
          <p>
            © {new Date().getFullYear()} AutoMOD CRM. The operating system for automotive businesses.{" "}
            <Link to="/terms" className="auth-link">
              Terms of Service
            </Link>
            {" · "}
            <Link to="/privacy-policy" className="auth-link">
              Privacy Policy
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}
