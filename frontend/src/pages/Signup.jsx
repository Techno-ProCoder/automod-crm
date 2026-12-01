import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiMail,
  FiLock,
  FiEye,
  FiEyeOff,
  FiArrowRight,
  FiUser,
  FiPhone,
  FiCheck,
  FiX,
} from "react-icons/fi";
import { FaCar } from "react-icons/fa";
import Lottie from "lottie-react";
import { normalizeEmail } from "../utils/emailNormalize";
import signupAnimation from "../assets/lottie-animations/signup.json";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

export default function Signup() {
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    agreeToTerms: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [passwordValidation, setPasswordValidation] = useState({
    length: false,
    uppercase: false,
    lowercase: false,
    number: false,
    specialChar: false,
  });
  const navigate = useNavigate();

  const validatePassword = (password) => {
    setPasswordValidation({
      length: password.length >= 8,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      number: /\d/.test(password),
      specialChar: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password),
    });
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    if (error) setError("");

    if (name === "password") {
      validatePassword(value);
    }
  };

  const validateForm = () => {
    if (
      !formData.firstName ||
      !formData.lastName ||
      !formData.email ||
      !formData.phone ||
      !formData.password ||
      !formData.confirmPassword
    ) {
      setError("Please fill in all fields");
      return false;
    }

    if (!/\S+@\S+\.\S+/.test(formData.email)) {
      setError("Please enter a valid email address");
      return false;
    }

    if (!/^\+?[\d\s\-()]{10,}$/.test(formData.phone)) {
      setError("Please enter a valid phone number");
      return false;
    }

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return false;
    }

    if (!Object.values(passwordValidation).every(Boolean)) {
      setError("Password does not meet requirements");
      return false;
    }

    if (!formData.agreeToTerms) {
      setError("Please agree to the terms and conditions");
      return false;
    }

    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { authAPI } = await import("../services/api");

      const response = await authAPI.signup({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: normalizeEmail(formData.email),
        phone: formData.phone,
        password: formData.password,
        confirmPassword: formData.confirmPassword,
        agreeToTerms: formData.agreeToTerms,
      });

      if (response.success) {
        navigate("/login", {
          state: {
            message: response.message || "Account created. Please wait for admin approval.",
          },
        });
      } else {
        setError(response.message || "Failed to create account. Please try again.");
      }
    } catch (err) {
      console.error("Signup error:", err);

      if (err.response?.data?.message) {
        setError(err.response.data.message);
      } else if (err.response?.data?.errors) {
        setError(err.response.data.errors.join(", "));
      } else if (err.message === "Network Error") {
        setError("Cannot connect to server. Please check your connection.");
      } else {
        setError("Failed to create account. Please try again.");
      }
    } finally {
      setLoading(false);
    }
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
      <main className="auth-page-main">
        <div className="auth-layout signup-container">
          <div className="auth-animation-wrap animation-container">
            <Lottie
              animationData={signupAnimation}
              style={{ width: "100%", maxWidth: 500, height: "auto" }}
              loop
              autoplay
            />
          </div>

          <div className="auth-form-wrap form-container">
            <div className="auth-card signup-card-scroll">
              <div className="auth-card-header">
                <div className="auth-card-logo">
                  <FaCar size={22} />
                </div>
                <h1 className="auth-card-title">Create your workspace</h1>
                <p className="auth-card-subtitle">
                  Start managing every bay, job &amp; visit in one place
                </p>
              </div>

              {error && <div className="auth-error">{error}</div>}

              <form onSubmit={handleSubmit} className="auth-form" style={{ gap: "0.75rem" }}>
                <div className="auth-name-row signup-name-row">
                  <div className="auth-input-group">
                    <FiUser className="auth-input-icon" />
                    <input
                      type="text"
                      name="firstName"
                      placeholder="First name"
                      value={formData.firstName}
                      onChange={handleChange}
                      className="auth-input"
                      disabled={loading}
                    />
                  </div>
                  <div className="auth-input-group">
                    <FiUser className="auth-input-icon" />
                    <input
                      type="text"
                      name="lastName"
                      placeholder="Last name"
                      value={formData.lastName}
                      onChange={handleChange}
                      className="auth-input"
                      disabled={loading}
                    />
                  </div>
                </div>

                <div className="auth-input-group">
                  <FiMail className="auth-input-icon" />
                  <input
                    type="email"
                    name="email"
                    placeholder="Work email address"
                    value={formData.email}
                    onChange={handleChange}
                    className="auth-input"
                    disabled={loading}
                  />
                </div>

                <div className="auth-input-group">
                  <FiPhone className="auth-input-icon" />
                  <input
                    type="tel"
                    name="phone"
                    placeholder="Phone number"
                    value={formData.phone}
                    onChange={handleChange}
                    className="auth-input"
                    disabled={loading}
                  />
                </div>

                <div className="auth-input-group">
                  <FiLock className="auth-input-icon" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Create password"
                    value={formData.password}
                    onChange={handleChange}
                    className="auth-input"
                    disabled={loading}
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
                    name="confirmPassword"
                    placeholder="Confirm password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    className="auth-input"
                    disabled={loading}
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

                {formData.password && (
                  <div className="auth-password-rules">
                    <div className="auth-password-rules-title">Password Requirements:</div>
                    {renderValidationItem(passwordValidation.length, "At least 8 characters")}
                    {renderValidationItem(passwordValidation.uppercase, "One uppercase letter")}
                    {renderValidationItem(passwordValidation.lowercase, "One lowercase letter")}
                    {renderValidationItem(passwordValidation.number, "One number")}
                    {renderValidationItem(passwordValidation.specialChar, "One special character")}
                  </div>
                )}

                <div className="auth-terms-row">
                  <input
                    type="checkbox"
                    name="agreeToTerms"
                    checked={formData.agreeToTerms}
                    onChange={handleChange}
                    disabled={loading}
                  />
                  <label className="auth-terms-label">
                    I agree to the{" "}
                    <Link to="/terms" className="auth-link">
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link to="/privacy-policy" className="auth-link">
                      Privacy Policy
                    </Link>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="am-btn am-btn-primary auth-btn-submit"
                >
                  {loading ? (
                    <>
                      <span className="auth-btn-spinner" />
                      Creating workspace...
                    </>
                  ) : (
                    <>
                      Book a Free Demo
                      <FiArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>

              <p className="auth-footer-text">
                Already have an account?{" "}
                <Link to="/login" className="auth-link">
                  Sign in here
                </Link>
              </p>

              <Link to="/" className="auth-link auth-back-link">
                ← Back to Homepage
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
