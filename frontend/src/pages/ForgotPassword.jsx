import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiMail,
  FiLock,
  FiEye,
  FiEyeOff,
  FiArrowRight,
  FiTruck,
  FiKey,
  FiCheck,
  FiX,
} from "react-icons/fi";
import { passwordResetAPI } from "../services/api";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

const STEPS = { EMAIL: "email", OTP: "otp", PASSWORD: "password", DONE: "done" };

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState(STEPS.EMAIL);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [passwordValidation, setPasswordValidation] = useState({
    length: false,
    uppercase: false,
    lowercase: false,
    number: false,
    specialChar: false,
  });

  const validatePassword = (value) => {
    setPasswordValidation({
      length: value.length >= 8,
      uppercase: /[A-Z]/.test(value),
      lowercase: /[a-z]/.test(value),
      number: /\d/.test(value),
      specialChar: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(value),
    });
  };

  const handleSendCode = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!email || !/\S+@\S+\.\S+/.test(email)) {
      setError("Please enter a valid email address");
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetAPI.requestReset(email);
      if (res.success) {
        setInfo("If an account exists for this email, a 6-digit code has been sent. Check your inbox.");
        setStep(STEPS.OTP);
      } else {
        setError(res.message || "Failed to send verification code");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send verification code");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!otp || otp.length !== 6) {
      setError("Enter the 6-digit code from your email");
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetAPI.verifyOtp(email, otp);
      if (res.success) {
        setStep(STEPS.PASSWORD);
      } else {
        setError(res.message || "Invalid verification code");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Invalid or expired verification code");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    const allValid = Object.values(passwordValidation).every(Boolean);
    if (!allValid) {
      setError("Password does not meet all requirements");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetAPI.resetPassword(email, otp, password, confirmPassword);
      if (res.success) {
        setStep(STEPS.DONE);
        setInfo("Your password has been updated. You can sign in now.");
      } else {
        setError(res.message || "Failed to reset password");
      }
    } catch (err) {
      const data = err.response?.data;
      setError(data?.message || "Failed to reset password");
      if (data?.errors?.length) {
        setError([data.message, ...data.errors].filter(Boolean).join(". "));
      }
    } finally {
      setLoading(false);
    }
  };

  const renderStepTitle = () => {
    if (step === STEPS.EMAIL) return "Forgot password";
    if (step === STEPS.OTP) return "Enter verification code";
    if (step === STEPS.PASSWORD) return "Create new password";
    return "Password updated";
  };

  const renderStepSubtitle = () => {
    if (step === STEPS.EMAIL) {
      return "Enter your work email and we will send a one-time code to reset your password.";
    }
    if (step === STEPS.OTP) {
      return `A code was sent to ${email}. Enter it below to continue.`;
    }
    if (step === STEPS.PASSWORD) {
      return "Choose a strong new password for your account.";
    }
    return "You can now sign in with your new password.";
  };

  const renderValidationItem = (passed, label) => (
    <div className="auth-validation-item">
      {passed ? (
        <FiCheck style={{ color: "#6ee7b7" }} />
      ) : (
        <FiX style={{ color: "#fca5a5" }} />
      )}
      <span className={passed ? "auth-validation-pass" : "auth-validation-fail"}>{label}</span>
    </div>
  );

  return (
    <div className="auth-page">
      <HomepageNavbar dark />
      <AuthPageBackground />
      <main className="auth-page-main auth-page-main--centered">
        <div className="auth-card">
          <div className="auth-card-header">
            <div className="auth-card-logo">
              <FiTruck size={24} />
            </div>
            <h1 className="auth-card-title">{renderStepTitle()}</h1>
            <p className="auth-card-subtitle">{renderStepSubtitle()}</p>
          </div>

          {error && <div className="auth-error">{error}</div>}
          {info && <div className="auth-info">{info}</div>}

          {step === STEPS.EMAIL && (
            <form onSubmit={handleSendCode} className="auth-form">
              <div className="auth-input-group">
                <FiMail className="auth-input-icon" />
                <input
                  type="email"
                  placeholder="Work email address"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  className="auth-input"
                  disabled={loading}
                  required
                />
              </div>
              <button type="submit" disabled={loading} className="am-btn am-btn-primary auth-btn-submit">
                {loading ? (
                  <>
                    <span className="auth-btn-spinner" />
                    Sending...
                  </>
                ) : (
                  "Send verification code"
                )}
              </button>
            </form>
          )}

          {step === STEPS.OTP && (
            <form onSubmit={handleVerifyOtp} className="auth-form">
              <div className="auth-input-group">
                <FiKey className="auth-input-icon" />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                    setError("");
                  }}
                  className="auth-input auth-otp-input"
                  disabled={loading}
                  required
                />
              </div>
              <button type="submit" disabled={loading} className="am-btn am-btn-primary auth-btn-submit">
                {loading ? (
                  <>
                    <span className="auth-btn-spinner" />
                    Verifying...
                  </>
                ) : (
                  <>
                    Verify code
                    <FiArrowRight size={18} />
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleSendCode}
                className="auth-text-btn"
              >
                Resend code
              </button>
            </form>
          )}

          {step === STEPS.PASSWORD && (
            <form onSubmit={handleResetPassword} className="auth-form">
              <div className="auth-input-group">
                <FiLock className="auth-input-icon" />
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="New password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    validatePassword(e.target.value);
                    setError("");
                  }}
                  className="auth-input"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="auth-toggle-btn"
                  disabled={loading}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>

              <div className="auth-input-group">
                <FiLock className="auth-input-icon" />
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError("");
                  }}
                  className="auth-input"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="auth-toggle-btn"
                  disabled={loading}
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                >
                  {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>

              <div className="auth-password-rules">
                {renderValidationItem(passwordValidation.length, "At least 8 characters")}
                {renderValidationItem(passwordValidation.uppercase, "One uppercase letter")}
                {renderValidationItem(passwordValidation.lowercase, "One lowercase letter")}
                {renderValidationItem(passwordValidation.number, "One number")}
                {renderValidationItem(passwordValidation.specialChar, "One special character")}
              </div>

              <button type="submit" disabled={loading} className="am-btn am-btn-primary auth-btn-submit">
                {loading ? (
                  <>
                    <span className="auth-btn-spinner" />
                    Updating...
                  </>
                ) : (
                  "Set new password"
                )}
              </button>
            </form>
          )}

          {step === STEPS.DONE && (
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="am-btn am-btn-primary auth-btn-submit"
            >
              Go to login
              <FiArrowRight size={18} />
            </button>
          )}

          <Link to="/login" className="auth-link auth-back-link">
            ← Back to login
          </Link>
        </div>
      </main>
    </div>
  );
}
