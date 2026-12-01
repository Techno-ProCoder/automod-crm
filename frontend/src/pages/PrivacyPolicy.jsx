import React from "react";
import { Link } from "react-router-dom";
import { FiArrowLeft, FiShield, FiMail } from "react-icons/fi";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

const sections = [
  {
    title: "1. Information We Collect",
    content: [
      "When you use AutoMOD CRM and connect it to Meta (Facebook) services, we may collect the following information:",
      "• **Account Information:** Name, email address, and profile details provided during registration.",
      "• **Meta Integration Data:** Facebook Page IDs, Ad Account IDs, Lead Ad form data, and access tokens required to operate the integration.",
      "• **Lead Data:** Contact information submitted through Meta Lead Ads forms, including names, phone numbers, email addresses, and any custom fields defined in your lead forms.",
      "• **Usage Data:** Log data, IP addresses, browser type, pages visited, and timestamps for security and analytics purposes.",
      "• **Business Data:** Workshop details, customer records, job data, and inventory information you enter into the CRM.",
    ],
  },
  {
    title: "2. How We Use Your Information",
    content: [
      "We use the collected information solely to provide and improve AutoMOD CRM services:",
      "• To sync and display Meta Lead Ads data inside your CRM dashboard.",
      "• To send automated notifications and reminders to your team.",
      "• To generate reports and analytics for your business.",
      "• To authenticate users and maintain session security.",
      "• To comply with Meta Platform Terms and applicable data protection laws.",
      "We do not sell, rent, or share your personal data with third parties for marketing purposes.",
    ],
  },
  {
    title: "3. Meta Platform Data",
    content: [
      "AutoMOD CRM integrates with the Meta (Facebook) Platform to retrieve lead and ad data. By connecting your Meta account:",
      "• You authorize AutoMOD CRM to access your Meta Pages, Ad Accounts, and Lead Ads data as permitted by your granted permissions.",
      "• Meta lead data is stored securely in your CRM and is only accessible to authorized users within your organization.",
      "• We comply with Meta's Platform Terms and Data Policy. We do not use Meta data for purposes beyond what is disclosed here.",
      "• You can revoke AutoMOD CRM's access to your Meta account at any time via Facebook Settings → Apps and Websites.",
    ],
  },
  {
    title: "4. Data Storage & Security",
    content: [
      "• All data is stored on Supabase (PostgreSQL), hosted on secure cloud infrastructure.",
      "• Access tokens and sensitive credentials are encrypted at rest.",
      "• We use HTTPS/TLS for all data in transit.",
      "• Role-based access control (RBAC) ensures each team member only sees data relevant to their tier.",
      "• We perform regular security reviews and follow industry best practices.",
    ],
  },
  {
    title: "5. Data Retention",
    content: [
      "• CRM data (customers, jobs, leads) is retained for as long as your account is active.",
      "• On account deletion, all associated data is permanently removed within 30 days.",
      "• Meta access tokens are invalidated immediately upon disconnecting the integration.",
      "• Notification and audit logs are retained for a maximum of 90 days.",
    ],
  },
  {
    title: "6. Your Rights",
    content: [
      "You have the right to:",
      "• **Access:** Request a copy of the personal data we hold about you.",
      "• **Correction:** Request correction of inaccurate or incomplete data.",
      "• **Deletion:** Request deletion of your personal data (see Data Deletion section below).",
      "• **Portability:** Request your data in a machine-readable format.",
      "• **Objection:** Object to certain types of data processing.",
      "To exercise any of these rights, contact us at the email address below.",
    ],
  },
  {
    title: "7. Data Deletion",
    content: [
      "To request deletion of your data associated with AutoMOD CRM's Meta integration:",
      "• Email us at automodcrm@gmail.com with the subject line: 'Data Deletion Request'.",
      "• Include your registered email address and the Meta User ID (if known).",
      "• We will process your request within 30 days and confirm deletion via email.",
      "You can also use Facebook's built-in data deletion flow via Settings → Apps and Websites → AutoMOD CRM → Remove.",
    ],
  },
  {
    title: "8. Cookies",
    content: [
      "AutoMOD CRM uses minimal cookies strictly necessary for authentication and session management. We do not use tracking or advertising cookies. You can disable cookies in your browser settings, though this may affect functionality.",
    ],
  },
  {
    title: "9. Third-Party Services",
    content: [
      "AutoMOD CRM integrates with the following third-party services, each governed by their own privacy policies:",
      "• **Meta (Facebook):** facebook.com/policy.php",
      "• **Supabase:** supabase.com/privacy",
      "• **Google (email/scripts):** policies.google.com/privacy",
      "We are not responsible for the privacy practices of these third-party services.",
    ],
  },
  {
    title: "10. Changes to This Policy",
    content: [
      "We may update this Privacy Policy from time to time. When we do, we will revise the 'Last Updated' date at the top of this page. Continued use of AutoMOD CRM after changes constitutes acceptance of the updated policy.",
    ],
  },
  {
    title: "11. Contact Us",
    content: [
      "If you have any questions, concerns, or requests regarding this Privacy Policy, please contact us:",
      "• **Email:** automodcrm@gmail.com",
      "• **Subject:** Privacy Policy Inquiry",
      "We aim to respond to all privacy-related requests within 5 business days.",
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

export default function PrivacyPolicy() {
  return (
    <div className="auth-page legal-page">
      <HomepageNavbar dark />
      <AuthPageBackground />

      <main className="legal-page-main">
        <div className="legal-hero">
          <span className="am-eyebrow">
            <span className="am-dot" />
            <FiShield size={13} style={{ marginRight: 4 }} />
            Legal
          </span>
          <h1 className="legal-hero-title">Privacy Policy</h1>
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
              This Privacy Policy describes how <strong>AutoMOD CRM</strong> collects, uses, and
              protects your information when you use our automotive CRM platform and its integrations,
              including the Meta (Facebook) Lead Ads integration. By using AutoMOD CRM, you agree to
              the practices described in this policy.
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
              <div className="legal-cta-title">Questions about your data?</div>
              <div className="legal-cta-sub">
                We&apos;re happy to help with any privacy-related questions or requests.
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
