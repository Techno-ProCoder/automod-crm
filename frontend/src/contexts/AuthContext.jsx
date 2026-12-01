import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { authAPI } from "../services/api";
import { clearMetaDashboardBundle } from "../utils/metaDashboardSessionCache";
import { unsubscribeFromPush } from "../utils/pushNotifications";
import { normalizeEmail } from "../utils/emailNormalize";

const AuthContext = createContext();

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);

/** @returns {undefined} when no provider or (during dev HMR) mismatched context module instance */
export const useAuthOptional = () => useContext(AuthContext);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const logoutInProgressRef = useRef(false);

  useEffect(() => {
    // Check for existing authentication on app load
    const checkAuthStatus = async () => {
      try {
        const authStatus = localStorage.getItem("isAuthenticated");
        const accessToken = localStorage.getItem("accessToken");
        
        if (authStatus === "true" && accessToken) {
          // Verify token with backend
          const response = await authAPI.getProfile();
          if (response.success) {
            const userData = response.data.user;
            setIsAuthenticated(true);
            setUser(userData);
            
            // Update localStorage with fresh user data including location and franchise
            localStorage.setItem("userData", JSON.stringify({
              ...userData,
              location_id: userData.location_id,
              location_name: userData.location_name,
              isFranchiseStaff: userData.isFranchiseStaff || false,
              franchiseLocationId: userData.franchiseLocationId || null,
              franchiseLocationName: userData.franchiseLocationName || null
            }));
          } else {
            // Token invalid, clear storage
            clearMetaDashboardBundle();
            localStorage.removeItem("isAuthenticated");
            localStorage.removeItem("accessToken");
            localStorage.removeItem("refreshToken");
            localStorage.removeItem("userEmail");
            localStorage.removeItem("userName");
            localStorage.removeItem("userTier");
            localStorage.removeItem("userData");
            setIsAuthenticated(false);
            setUser(null);
          }
        } else {
          setIsAuthenticated(false);
          setUser(null);
        }
      } catch (error) {
        console.error("Error checking auth status:", error);
        // Clear invalid data
        clearMetaDashboardBundle();
        localStorage.removeItem("isAuthenticated");
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("userEmail");
        localStorage.removeItem("userName");
        localStorage.removeItem("userTier");
        localStorage.removeItem("userData");
        setIsAuthenticated(false);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    checkAuthStatus();
  }, []);

  const login = async (email, password) => {
    try {
      // Call the real API (canonicalize email so Gmail dots/+tag don't break lookup)
      const response = await authAPI.login({
        email: normalizeEmail(email),
        password,
        rememberMe: false
      });

      if (response.success) {
        // Store auth tokens and user data
        localStorage.setItem("accessToken", response.data.tokens.accessToken);
        localStorage.setItem("refreshToken", response.data.tokens.refreshToken);
        localStorage.setItem("isAuthenticated", "true");
        localStorage.setItem("userEmail", response.data.user.email);
        localStorage.setItem("userName", response.data.user.name);
        localStorage.setItem("userTier", response.data.user.tierLevel);
        
        // Store user data with location and franchise information
        localStorage.setItem("userData", JSON.stringify({
          ...response.data.user,
          location_id: response.data.user.location_id,
          location_name: response.data.user.location_name,
          isFranchiseStaff: response.data.user.isFranchiseStaff || false,
          franchiseLocationId: response.data.user.franchiseLocationId || null,
          franchiseLocationName: response.data.user.franchiseLocationName || null
        }));
        
        setUser(response.data.user);
        setIsAuthenticated(true);
        logoutInProgressRef.current = false;
        
        return { success: true, user: response.data.user };
      } else {
        return { success: false, error: response.message || "Login failed. Please try again." };
      }
    } catch (error) {
      console.error("Login error:", error);
      
      // Handle specific error messages from backend
      if (error.response?.data?.message) {
        return { success: false, error: error.response.data.message };
      } else if (error.message === "Network Error") {
        return { success: false, error: "Cannot connect to server. Please check your connection." };
      } else {
        return { success: false, error: "Invalid email or password. Please try again." };
      }
    }
  };

  const signup = async (userData) => {
    try {
      const response = await authAPI.signup(userData);

      if (response.success) {
        // Backend now returns pending status without tokens
        const returnedUser = response.data.user;
        return { success: true, user: returnedUser, message: response.message };
      } else {
        return { success: false, error: response.message || "Signup failed. Please try again." };
      }
    } catch (error) {
      console.error("Signup error:", error);
      if (error.response?.data?.message) {
        return { success: false, error: error.response.data.message };
      }
      if (error.message === "Network Error") {
        return { success: false, error: "Cannot connect to server. Please check your connection." };
      }
      return { success: false, error: "Signup failed. Please try again." };
    }
  };

  const logout = async () => {
    if (logoutInProgressRef.current) return;
    logoutInProgressRef.current = true;

    try {
      const token = localStorage.getItem("accessToken");
      const tasks = [withTimeout(unsubscribeFromPush(), 2500)];
      if (token) {
        tasks.push(withTimeout(authAPI.logout(), 5000));
      }
      await Promise.allSettled(tasks);
    } catch (error) {
      console.error("Logout error:", error);
      // Continue with local logout even if API call fails
    } finally {
      clearMetaDashboardBundle();
      // Clear all auth data
      localStorage.removeItem("isAuthenticated");
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      localStorage.removeItem("userEmail");
      localStorage.removeItem("userName");
      localStorage.removeItem("userTier");
      localStorage.removeItem("userData");
      
      setUser(null);
      setIsAuthenticated(false);
      logoutInProgressRef.current = false;
    }
  };

  const updateUser = (updatedUserData) => {
    try {
      const currentUserData = localStorage.getItem("userData");
      const userData = currentUserData ? JSON.parse(currentUserData) : {};
      
      const newUserData = { ...userData, ...updatedUserData };
      
      localStorage.setItem("userData", JSON.stringify(newUserData));
      setUser(prevUser => ({
        ...prevUser,
        ...newUserData,
      }));
      
      return { success: true };
    } catch (error) {
      console.error("Update user error:", error);
      return { success: false, error: "Failed to update user data." };
    }
  };

  const value = {
    user,
    isAuthenticated,
    loading,
    login,
    signup,
    logout,
    updateUser,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

