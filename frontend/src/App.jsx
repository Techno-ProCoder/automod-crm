import React, { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { setupNumberInputBehavior } from "./utils/numberInput";
import { AuthProvider } from "./contexts/AuthContext";
import { NotificationStatsProvider } from "./contexts/NotificationStatsContext";
import { MessageStatsProvider } from "./contexts/MessageStatsContext";
import { CompanyLocaleProvider } from "./contexts/CompanyLocaleContext";
import Layout from "./components/layout/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import NotificationContainer from "./components/shared/NotificationContainer";
import PWAInstallPrompt from "./components/shared/PWAInstallPrompt";
import OfflineBanner from "./components/shared/OfflineBanner";

// Public pages
import Homepage from "./pages/Homepage";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import Signup from "./pages/Signup";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";

// Protected pages
import Customers from "./pages/tier1/Customers";
import Jobs from "./pages/tier1/Jobs";
import Schedule from "./pages/tier1/Schedule";
import Services from "./pages/tier1/Services";
import Expertise from "./pages/tier1/Expertise";
import Inventory from "./pages/tier1/Inventory";
import Staff from "./pages/tier1/Staff";
import Attendance from "./pages/tier1/Attendance";
// import Performance from "./pages/tier1/Performance";
import Billing from "./pages/tier1/Billing";
import Reports from "./pages/tier1/Reports";
import Notifications from "./pages/tier1/Notifications";
import Messages from "./pages/tier1/Messages";
import Profile from "./pages/tier1/Profile";
import LeadsAllotted from "./pages/tier1/leads-allotted/LeadsAllotted";
import MetaDashboard from "./pages/tier1/MetaDashboard";
import IntegrationSettings from "./pages/tier1/IntegrationSettings";
import CustomerConnect from "./pages/tier1/CustomerConnect";
import Offers from "./pages/tier1/Offers";
import PendingAssignment from "./pages/PendingAssignment";

// Tier 0 pages
import Tier0Layout from "./components/layout/Tier0Layout";
import Tier0Dashboard from "./pages/tier0/Dashboard";
import Tier0UserManagement from "./pages/tier0/UserManagement";
import Tier0Companies from "./pages/tier0/Companies";
import Tier0Locations from "./pages/tier0/Locations";
import Tier0SystemAnalytics from "./pages/tier0/SystemAnalytics";
import Tier0AuditLogs from "./pages/tier0/AuditLogs";
import Tier0SystemHealth from "./pages/tier0/SystemHealth";
import Tier0DatabaseAdmin from "./pages/tier0/DatabaseAdmin";
import Tier0Onboarding from "./pages/tier0/Onboarding";

// Unified Layout for Tiers 1-5
import UnifiedLayout from "./components/layout/UnifiedLayout";
import Tier1Dashboard from "./pages/tier1/Dashboard";
import Tier1Locations from "./pages/tier1/Locations";
import Tier2Dashboard from "./pages/tier2/Dashboard";
import Tier2Locations from "./pages/tier2/Locations";
import Tier2Billing from "./pages/tier2/Billing";
import Tier2Reports from "./pages/tier2/Reports";
// import Tier2Performance from "./pages/tier2/Performance";
import Tier2Schedule from "./pages/tier2/Schedule";
import Tier2Messages from "./pages/tier2/Messages";
import Tier2Notifications from "./pages/tier2/Notifications";
import Tier2Attendance from "./pages/tier2/Attendance";
import Tier2Expertise from "./pages/tier2/Expertise";
import Tier2Profile from "./pages/tier2/Profile";
import Tier3Dashboard from "./pages/tier3/Dashboard";
import Tier3Customers from "./pages/tier3/Customers";
import Tier3Jobs from "./pages/tier3/Jobs";
import Tier3Inventory from "./pages/tier3/Inventory";
import Tier3Attendance from "./pages/tier3/Attendance";
import Tier3Reports from "./pages/tier3/Reports";
import Tier3Services from "./pages/tier3/Services";
import Tier3Schedule from "./pages/tier3/Schedule";
import Tier3Billing from "./pages/tier3/Billing";
// import Tier3Performance from "./pages/tier3/Performance";
import Tier3Messages from "./pages/tier3/Messages";
import Tier3Notifications from "./pages/tier3/Notifications";
import Tier3Profile from "./pages/tier3/Profile";
import Tier4Dashboard from "./pages/tier4/Dashboard";
import Tier4Jobs from "./pages/tier4/Jobs";
// import Tier4Customers from "./pages/tier4/Customers";
import Tier4Attendance from "./pages/tier4/Attendance";
import Tier4Notifications from "./pages/tier4/Notifications";
import Tier4Profile from "./pages/tier4/Profile";
// import Tier4Schedule from "./pages/tier4/Schedule";
import Tier4Settings from "./pages/tier4/Settings";
import Tier4Messages from "./pages/tier4/Messages";
import Tier5Dashboard from "./pages/tier5/Dashboard";
import Tier5MyJobs from "./pages/tier5/MyJobs";
import Tier5Attendance from "./pages/tier5/Attendance";
import Tier5Messages from "./pages/tier5/Messages";
import Tier5Notifications from "./pages/tier5/Notifications";
import Tier5JobDetails from "./pages/tier5/JobDetails";
import Tier5Profile from "./pages/tier5/Profile";

// Tier 8 Driver / SKH pages
import Tier8Dashboard from "./pages/tier8/Dashboard";
import Tier8MyJobs from "./pages/tier8/MyJobs";
import Tier8Attendance from "./pages/tier8/Attendance";
import Tier8Messages from "./pages/tier8/Messages";
import Tier8Notifications from "./pages/tier8/Notifications";
import Tier8Profile from "./pages/tier8/Profile";

// Tier 6 Store Owner pages
import Tier6Dashboard from "./pages/tier6/Dashboard";
import Tier6Inventory from "./pages/tier6/Inventory";
import Tier6PurchaseOrders from "./pages/tier6/PurchaseOrders";
import Tier6InternalOrders from "./pages/tier6/InternalOrders";
import Tier6Vendors from "./pages/tier6/Vendors";
import Tier6SkuDiscounts from "./pages/tier6/SkuDiscounts";
import Tier6Messages from "./pages/tier6/Messages";

// Tier 7 Command Station
import CommandStation from "./pages/tier7/CommandStation";

// Shared pages
import SharedProfile from "./pages/shared/Profile";
import SharedMessages from "./pages/shared/Messages";
import SharedNotifications from "./pages/shared/Notifications";
import SharedAttendance from "./pages/shared/Attendance";
import ManualDump from "./pages/shared/ManualDump";
import SharedFeedback from "./pages/shared/Feedback";
// Tier 1A pages (reuse Tier 1 components)
import Tier1AInventoryApproval from "./pages/tier1A/InventoryApproval";
import Tier0Feedback from "./pages/tier0/Feedback";


function App() {
  useEffect(() => setupNumberInputBehavior(), []);

  return (
    <AuthProvider>
      <NotificationStatsProvider>
      <MessageStatsProvider>
      <CompanyLocaleProvider>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Homepage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/pending-assignment" element={<PendingAssignment />} />

        {/* Protected Routes */}
        <Route
          path="/customers"
          element={
            <ProtectedRoute>
              <Layout>
                <Customers />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/jobs"
          element={
            <ProtectedRoute>
              <Layout>
                <Jobs />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/schedule"
          element={
            <ProtectedRoute>
              <Layout>
                <Schedule />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventory"
          element={
            <ProtectedRoute>
              <Layout>
                <Inventory />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute>
              <Layout>
                <Staff />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/attendance"
          element={
            <ProtectedRoute>
              <Layout>
                <Attendance />
              </Layout>
            </ProtectedRoute>
          }
        />
        {/* <Route 
          path="/performance" 
          element={
            <ProtectedRoute>
              <Layout>
                <Performance />
              </Layout>
            </ProtectedRoute>
          } 
        /> */}
        <Route
          path="/billing"
          element={
            <ProtectedRoute>
              <Layout>
                <Billing />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/reports"
          element={
            <ProtectedRoute>
              <Layout>
                <Reports />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <Layout>
                <Notifications />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/messages"
          element={
            <ProtectedRoute>
              <Layout>
                <Messages />
              </Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Layout>
                <Profile />
              </Layout>
            </ProtectedRoute>
          }
        />

        {/* Tier 1 Admin Routes */}
        <Route
          path="/tier1/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier1Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/customers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Customers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Jobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/schedule"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Schedule />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/staff"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Staff />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/locations"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier1Locations />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/services"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Services />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/expertise"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Expertise />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/inventory"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Inventory />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/billing"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Billing />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/reports"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Reports />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* <Route 
          path="/tier1/performance" 
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Performance />
              </UnifiedLayout>
            </ProtectedRoute>
          } 
        /> */}
        <Route
          path="/tier1/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/tier1/sales" element={<Navigate to="/tier1/leads-allotted" replace />} />
        <Route
          path="/tier1/leads-allotted"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <LeadsAllotted />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/meta-dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <MetaDashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/integration-settings"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <IntegrationSettings />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/customer-connect"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <CustomerConnect />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/offers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Offers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 1A Routes (reusing Tier 1 pages) */}
        <Route
          path="/tier1a/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier1Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/customers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Customers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Jobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/schedule"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Schedule />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/staff"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Staff />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/locations"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier1Locations />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/services"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Services />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/expertise"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Expertise />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/inventory"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Inventory />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/billing"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Billing />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/reports"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Reports />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* <Route 
          path="/tier1a/performance" 
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Performance />
              </UnifiedLayout>
            </ProtectedRoute>
          } 
        /> */}
        <Route
          path="/tier1a/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/inventory-approvals"
          element={<Navigate to="/tier1a/inventory?tab=approvals" replace />}
        />
        <Route
          path="/tier1a/staff-approval"
          element={<Navigate to="/tier1a/staff?tab=approvals" replace />}
        />
        <Route
          path="/tier1a/staff-approvals"
          element={<Navigate to="/tier1a/staff?tab=approvals" replace />}
        />
        <Route path="/tier1a/sales" element={<Navigate to="/tier1a/leads-allotted" replace />} />
        <Route
          path="/tier1a/leads-allotted"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <LeadsAllotted />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/meta-dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <MetaDashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/integration-settings"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <IntegrationSettings />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/customer-connect"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <CustomerConnect />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/offers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Offers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier1a/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 2 Area Manager Routes */}
        <Route
          path="/tier2/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/customers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Customers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Jobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/staff"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Staff />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/inventory"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Inventory />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/reports"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Reports />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/services"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Services />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/expertise"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Expertise />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/locations"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Locations />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/schedule"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Schedule />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/billing"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Billing />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* <Route 
          path="/tier2/performance" 
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Performance />
              </UnifiedLayout>
            </ProtectedRoute>
          } 
        /> */}
        <Route
          path="/tier2/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier2Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/tier2/sales" element={<Navigate to="/tier2/leads-allotted" replace />} />
        <Route
          path="/tier2/leads-allotted"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <LeadsAllotted />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier2/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 3 Store Manager Routes */}
        <Route
          path="/tier3/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/customers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Customers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Jobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/staff"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Staff />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/inventory"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Inventory />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/internal-orders"
          element={<Navigate to="/tier3/inventory?tab=warehouse-orders" replace />}
        />
        <Route
          path="/tier3/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/reports"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Reports />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/services"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Services />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/schedule"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Schedule />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/tier3/sales" element={<Navigate to="/tier3/leads-allotted" replace />} />
        <Route
          path="/tier3/leads-allotted"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <LeadsAllotted />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/billing"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Billing />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/customer-connect"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <CustomerConnect />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* <Route 
          path="/tier3/performance" 
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Performance />
              </UnifiedLayout>
            </ProtectedRoute>
          } 
        /> */}
        <Route
          path="/tier3/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier3Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier3/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 4 Sales Rep Routes */}
        <Route
          path="/tier4/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Jobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* Tier 4 Customers page disabled — restore route + import Tier4Customers to re-enable */}
        {/* <Route
          path="/tier4/customers"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Customers />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        /> */}
        <Route
          path="/tier4/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        {/* Tier 4 Booking/Schedule page disabled — restore route + import Tier4Schedule to re-enable */}
        {/* <Route
          path="/tier4/schedule"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Schedule />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        /> */}
        <Route
          path="/tier4/settings"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier4Settings />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier4/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 5 Operations Staff Routes */}
        <Route
          path="/tier5/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5MyJobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/jobs/:id"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5JobDetails />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier5Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier5/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 8 Driver / SKH Routes */}
        <Route
          path="/tier8/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/driving-jobs"
          element={<Navigate to="/tier8/jobs?tab=driving-jobs" replace />}
        />
        <Route
          path="/tier8/jobs"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8MyJobs />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/attendance"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8Attendance />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier8Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier8/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 6 Store Owner (Warehouse Manager) Routes */}
        <Route
          path="/tier6/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6Dashboard />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/inventory"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6Inventory />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/sku-discounts"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6SkuDiscounts />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/purchase-orders"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6PurchaseOrders />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/vendors"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6Vendors />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/internal-orders"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6InternalOrders />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/messages"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Tier6Messages />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/notifications"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Notifications />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <Profile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/manual-dump"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <ManualDump />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier6/feedback"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedFeedback />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 7 Command Station (read-only warehouse jobs board) */}
        <Route
          path="/tier7"
          element={
            <ProtectedRoute>
              <Navigate to="/tier7/dashboard" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier7/dashboard"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <CommandStation />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier7/profile"
          element={
            <ProtectedRoute>
              <UnifiedLayout>
                <SharedProfile />
              </UnifiedLayout>
            </ProtectedRoute>
          }
        />

        {/* Tier 0 Super Admin Routes */}
        <Route
          path="/tier0/dashboard"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0Dashboard />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/user-management"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0UserManagement />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/companies"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0Companies />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/locations"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0Locations />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/system-analytics"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0SystemAnalytics />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/audit-logs"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0AuditLogs />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/system-health"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0SystemHealth />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/database"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0DatabaseAdmin />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/onboarding"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0Onboarding />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/tier0/feedback"
          element={
            <ProtectedRoute>
              <Tier0Layout>
                <Tier0Feedback />
              </Tier0Layout>
            </ProtectedRoute>
          }
        />

        {/* Default redirect for authenticated users */}
        <Route path="/dashboard" element={<Navigate to="/tier1/dashboard" replace />} />
      </Routes>
      <NotificationContainer />
      <PWAInstallPrompt />
      <OfflineBanner />
      </CompanyLocaleProvider>
      </MessageStatsProvider>
      </NotificationStatsProvider>
    </AuthProvider>
  );
}

export default App;