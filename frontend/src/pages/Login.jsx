import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiMail, FiLock, FiEye, FiEyeOff, FiTruck, FiArrowRight } from "react-icons/fi";
import { useAuth } from "../contexts/AuthContext";
import Lottie from "lottie-react";
import loginAnimation from "../assets/lottie-animations/login.json";
import HomepageNavbar from "../components/layout/HomepageNavbar";
import AuthPageBackground from "../components/auth/AuthPageBackground";
import "../components/home/homepage.css";

export default function Login() {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (!formData.email || !formData.password) {
      setError("Please fill in all fields");
      setLoading(false);
      return;
    }

    if (!/\S+@\S+\.\S+/.test(formData.email)) {
      setError("Please enter a valid email address");
      setLoading(false);
      return;
    }

    try {
      const response = await login(formData.email, formData.password);

      if (response.success) {
        const tierLevel = response.user.tierLevel;
        if (tierLevel === 0) {
          navigate("/tier0/dashboard");
        } else if (tierLevel && tierLevel > 0) {
          const tierPath = tierLevel === 11 ? "/tier1a/dashboard" : `/tier${tierLevel}/dashboard`;
          navigate(tierPath);
        } else {
          navigate("/pending-assignment");
        }
      } else {
        setError(response.error || "Login failed. Please try again.");
      }
    } catch (err) {
      console.error("Login error:", err);
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <HomepageNavbar dark />
      <AuthPageBackground />
      <main className="auth-page-main">
        <div className="auth-layout login-container">
          <div className="auth-animation-wrap animation-container">
            <Lottie
              animationData={loginAnimation}
              style={{ width: "100%", maxWidth: 650, height: "auto" }}
              loop
              autoplay
            />
          </div>

          <div className="auth-form-wrap form-container">
            <div className="auth-card">
              <div className="auth-card-header">
                <div className="auth-card-logo">
                  <FiTruck size={24} />
                </div>
                <h1 className="auth-card-title">Welcome back</h1>
                <p className="auth-card-subtitle">Sign in to your AutoMOD CRM workspace</p>
              </div>

              {error && <div className="auth-error">{error}</div>}

              <form onSubmit={handleSubmit} className="auth-form">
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
                  <FiLock className="auth-input-icon" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Password"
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

                <div className="auth-form-row">
                  <label className="auth-checkbox-label">
                    <input type="checkbox" disabled={loading} />
                    Remember me
                  </label>
                  <Link to="/forgot-password" className="auth-link">
                    Forgot password?
                  </Link>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="am-btn am-btn-primary auth-btn-submit"
                >
                  {loading ? (
                    <>
                      <span className="auth-btn-spinner" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Continue
                      <FiArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>

              <p className="auth-footer-text">
                Don&apos;t have an account?{" "}
                <Link to="/signup" className="auth-link">
                  Book a free demo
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
