import axios from 'axios';
import { getApiPrefix } from '../utils/apiPrefix';

// Base API URL - change this to your backend URL
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Create axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // 10 seconds
});

// Request interceptor to add token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    config.headers['X-Client-Timezone-Offset'] = String(new Date().getTimezoneOffset());
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (error.response) {
      // Handle specific error codes
      if (error.response.status === 401) {
        // Token expired or invalid
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('isAuthenticated');
        localStorage.removeItem('userEmail');

        // Redirect to login if not already there
        const publicAuthPaths = ['/login', '/signup', '/forgot-password'];
        if (!publicAuthPaths.some((p) => window.location.pathname.includes(p))) {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

// Authentication APIs
export const authAPI = {
  // Signup
  signup: async (userData) => {
    const response = await api.post('/auth/signup', userData);
    return response.data;
  },

  // Login
  login: async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },

  // Logout
  logout: async () => {
    const response = await api.post('/auth/logout');
    return response.data;
  },

  // Get user profile
  getProfile: async () => {
    const response = await api.get('/auth/profile');
    return response.data;
  },

  // Refresh token
  refreshToken: async (refreshToken) => {
    const response = await api.post('/auth/refresh', { refreshToken });
    return response.data;
  },
};

// Password Reset APIs
export const passwordResetAPI = {
  // Request password reset
  requestReset: async (email) => {
    const response = await api.post('/password-reset/request', { email });
    return response.data;
  },

  // Verify OTP before setting new password
  verifyOtp: async (email, otp) => {
    const response = await api.post('/password-reset/verify-otp', { email, otp });
    return response.data;
  },

  // Reset password with email + OTP
  resetPassword: async (email, token, password, confirmPassword) => {
    const response = await api.post('/password-reset/reset', {
      email,
      token,
      password,
      confirmPassword,
    });
    return response.data;
  },

  // Change password (authenticated)
  changePassword: async (currentPassword, newPassword, confirmPassword) => {
    const response = await api.post('/password-reset/change', {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    return response.data;
  },

  // Verify reset token
  verifyResetToken: async (token) => {
    const response = await api.get(`/password-reset/verify/${token}`);
    return response.data;
  },
};

// Customers APIs
export const customersAPI = {
  getAll: async () => {
    const response = await api.get('/customers');
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/customers/${id}`);
    return response.data;
  },

  create: async (customerData) => {
    const response = await api.post('/customers', customerData);
    return response.data;
  },

  update: async (id, customerData) => {
    const response = await api.put(`/customers/${id}`, customerData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/customers/${id}`);
    return response.data;
  },
};

// Staff APIs
export const staffAPI = {
  getAll: async () => {
    const response = await api.get('/staff');
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/staff/${id}`);
    return response.data;
  },

  create: async (staffData) => {
    const response = await api.post('/staff', staffData);
    return response.data;
  },

  update: async (id, staffData) => {
    const response = await api.put(`/staff/${id}`, staffData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/staff/${id}`);
    return response.data;
  },
};

// Job create + billing can involve many step assignments and invoice rows
const JOB_MUTATION_TIMEOUT_MS = 60000;

// Jobs APIs
export const jobsAPI = {
  getAll: async () => {
    const response = await api.get('/jobs');
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/jobs/${id}`);
    return response.data;
  },

  create: async (jobData) => {
    const response = await api.post('/jobs', jobData, { timeout: JOB_MUTATION_TIMEOUT_MS });
    return response.data;
  },

  update: async (id, jobData) => {
    const response = await api.put(`/jobs/${id}`, jobData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/jobs/${id}`);
    return response.data;
  },

  /** Tier 1–3: pending delay approvals (Tier 4/5 reported step delays). */
  getPendingDelayApprovals: async () => {
    const response = await api.get('/jobs/delay-approvals/pending');
    return response.data;
  },

  /** Tier 1–3: approve or deny a delay request; logs reviewer and note. */
  reviewDelayRequest: async (delayId, { decision, note }) => {
    const response = await api.post(`/jobs/delay-approvals/${delayId}/review`, {
      decision,
      note: note || '',
    });
    return response.data;
  },

  /** Persist customer signature (PNG data URL) from Service Job Card. */
  saveCustomerSignature: async (jobId, signatureDataUrl) => {
    const response = await api.put(`/jobs/${jobId}`, {
      customer_signature: signatureDataUrl || null,
    });
    return response.data;
  },

  /** Email Service Job Card PDF (client-built) via MAIL_SCRIPT — same path as invoice email. */
  sendJobCardEmail: async (jobId, { pdfBase64, fileName, customEmail } = {}) => {
    const response = await api.post(
      `/jobs/${jobId}/send-job-card`,
      { pdfBase64, fileName, customEmail },
      { timeout: 120000 }
    );
    return response.data;
  },
};

// Tier 1 Bookings APIs (works for both tier1 and tier1a)
export const tier1BookingsAPI = {
  getAll: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/schedule/bookings`, { params });
    return response.data;
  },

  getById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/schedule/bookings/${id}`);
    return response.data;
  },

  create: async (bookingData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/schedule/bookings`, bookingData);
    return response.data;
  },

  update: async (id, bookingData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/schedule/bookings/${id}`, bookingData);
    return response.data;
  },

  delete: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/schedule/bookings/${id}`);
    return response.data;
  },

  getWaitlist: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/schedule/waitlist`, { params });
    return response.data;
  },

  moveFromWaitlist: async (waitlistId) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/schedule/move-from-waitlist`, { waitlist_id: waitlistId });
    return response.data;
  },

  getStats: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/schedule/stats`, { params });
    return response.data;
  },
};

// Tier 1 Bays APIs (works for both tier1 and tier1a)
export const tier1BaysAPI = {
  getByLocation: async (locationId) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/bays/location/${locationId}`);
    return response.data;
  },

  getById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/bays/${id}`);
    return response.data;
  },

  create: async (locationId, bayData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/bays/location/${locationId}`, bayData);
    return response.data;
  },

  update: async (id, bayData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/bays/${id}`, bayData);
    return response.data;
  },

  delete: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/bays/${id}`);
    return response.data;
  },

  toggleStatus: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.patch(`/${prefix}/bays/${id}/toggle`);
    return response.data;
  },
};

// Tier 1 Location APIs (works for both tier1 and tier1a)
export const tier1LocationsAPI = {
  getAll: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/locations`, { params });
    return response.data;
  },

  getById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/locations/${id}`);
    return response.data;
  },

  create: async (locationData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/locations`, locationData);
    return response.data;
  },

  update: async (id, locationData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/locations/${id}`, locationData);
    return response.data;
  },

  delete: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/locations/${id}`);
    return response.data;
  },

  toggleStatus: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.patch(`/${prefix}/locations/${id}/toggle`);
    return response.data;
  },
};

// Tier 1 Services APIs (works for both tier1 and tier1a)
export const tier1ServicesAPI = {
  getAll: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/services`, { params });
    return response.data;
  },

  getById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/services/${id}`);
    return response.data;
  },

  create: async (serviceData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/services`, serviceData);
    return response.data;
  },

  update: async (id, serviceData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/services/${id}`, serviceData);
    return response.data;
  },

  delete: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/services/${id}`);
    return response.data;
  },

  getCategories: async () => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/services/categories/list`);
    return response.data;
  },
};

// Tier 1 Expertise APIs (works for both tier1 and tier1a)
export const tier1ExpertiseAPI = {
  getAll: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/expertise`, { params });
    return response.data;
  },

  getById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/expertise/${id}`);
    return response.data;
  },

  create: async (expertiseData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/expertise`, expertiseData);
    return response.data;
  },

  update: async (id, expertiseData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/expertise/${id}`, expertiseData);
    return response.data;
  },

  delete: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/expertise/${id}`);
    return response.data;
  },

  getCategories: async () => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/expertise/categories/list`);
    return response.data;
  },
};

// Tier 0 APIs
export const tier0API = {
  // Dashboard & Analytics
  getDashboardStats: async (params) => {
    const response = await api.get('/tier0/analytics/dashboard', { params });
    return response.data;
  },

  getRevenueAnalytics: async (params) => {
    const response = await api.get('/tier0/analytics/revenue', { params });
    return response.data;
  },

  getCompanyPerformance: async (params) => {
    const response = await api.get('/tier0/analytics/company-performance', { params });
    return response.data;
  },

  getLocationRankings: async (params) => {
    const response = await api.get('/tier0/analytics/location-rankings', { params });
    return response.data;
  },

  getUserActivityMetrics: async (params) => {
    const response = await api.get('/tier0/analytics/user-activity', { params });
    return response.data;
  },

  // Companies
  getAllCompanies: async () => {
    const response = await api.get('/tier0/companies');
    return response.data;
  },

  getCompanyById: async (id) => {
    const response = await api.get(`/tier0/companies/${id}`);
    return response.data;
  },

  createCompany: async (companyData) => {
    const response = await api.post('/tier0/companies', companyData);
    return response.data;
  },

  updateCompany: async (id, companyData) => {
    const response = await api.put(`/tier0/companies/${id}`, companyData);
    return response.data;
  },

  deleteCompany: async (id) => {
    const response = await api.delete(`/tier0/companies/${id}`);
    return response.data;
  },

  getCompanyStats: async (id) => {
    const response = await api.get(`/tier0/companies/${id}/stats`);
    return response.data;
  },

  // Locations
  getAllLocations: async (params) => {
    const response = await api.get('/tier0/locations', { params });
    return response.data;
  },

  getLocationById: async (id) => {
    const response = await api.get(`/tier0/locations/${id}`);
    return response.data;
  },

  createLocation: async (locationData) => {
    const response = await api.post('/tier0/locations', locationData);
    return response.data;
  },

  updateLocation: async (id, locationData) => {
    const response = await api.put(`/tier0/locations/${id}`, locationData);
    return response.data;
  },

  deleteLocation: async (id) => {
    const response = await api.delete(`/tier0/locations/${id}`);
    return response.data;
  },

  getLocationStats: async (id) => {
    const response = await api.get(`/tier0/locations/${id}/stats`);
    return response.data;
  },

  // User Management
  getAllUsers: async (params) => {
    const response = await api.get('/tier0/users', { params });
    return response.data;
  },

  getAllStaff: async (params) => {
    const response = await api.get('/tier0/users/staff', { params });
    return response.data;
  },

  getUserById: async (id) => {
    const response = await api.get(`/tier0/users/${id}`);
    return response.data;
  },

  createUser: async (userData) => {
    const response = await api.post('/tier0/users', userData);
    return response.data;
  },

  updateUser: async (id, userData) => {
    const response = await api.put(`/tier0/users/${id}`, userData);
    return response.data;
  },

  changeUserPassword: async (id, newPassword, confirmPassword) => {
    const response = await api.put(`/tier0/users/${id}/change-password`, {
      new_password: newPassword,
      confirm_password: confirmPassword
    });
    return response.data;
  },

  deleteUser: async (id) => {
    const response = await api.delete(`/tier0/users/${id}`);
    return response.data;
  },

  assignUserToCompany: async (id, assignmentData) => {
    const response = await api.put(`/tier0/users/${id}/assign`, assignmentData);
    return response.data;
  },

  fixStaffUserIds: async () => {
    const response = await api.post('/tier0/users/fix-staff-user-ids');
    return response.data;
  },

  getPendingUsers: async () => {
    const response = await api.get('/tier0/users/pending');
    return response.data;
  },

  getUserStatsByTier: async () => {
    const response = await api.get('/tier0/users/stats/by-tier');
    return response.data;
  },

  // Audit Logs
  getAuditLogs: async (params) => {
    const response = await api.get('/tier0/audit-logs', { params });
    return response.data;
  },

  getAuditLogById: async (id) => {
    const response = await api.get(`/tier0/audit-logs/${id}`);
    return response.data;
  },

  getAuditLogStats: async (params) => {
    const response = await api.get('/tier0/audit-logs/stats', { params });
    return response.data;
  },

  getRecentActivities: async (params) => {
    const response = await api.get('/tier0/audit-logs/recent', { params });
    return response.data;
  },

  exportAuditLogs: async (params) => {
    const response = await api.get('/tier0/audit-logs/export', { params });
    return response.data;
  },


  // System Health
  getSystemHealthMetrics: async () => {
    const response = await api.get('/tier0/system-health/metrics');
    return response.data;
  },

  getSystemAlerts: async (params) => {
    const response = await api.get('/tier0/system-health/alerts', { params });
    return response.data;
  },

  getSystemStatus: async () => {
    const response = await api.get('/tier0/system-health/status');
    return response.data;
  },

  // Database Admin
  getDatabaseMetrics: async () => {
    const response = await api.get('/tier0/database/metrics');
    return response.data;
  },

  getTableDetails: async () => {
    const response = await api.get('/tier0/database/tables');
    return response.data;
  },

  getRecentBackups: async (params) => {
    const response = await api.get('/tier0/database/backups', { params });
    return response.data;
  },

  getRecentQueries: async (params) => {
    const response = await api.get('/tier0/database/queries', { params });
    return response.data;
  },

  exportDatabase: async () => {
    const response = await api.post('/tier0/database/export');
    return response.data;
  },

  importDatabase: async (data) => {
    const response = await api.post('/tier0/database/import', data);
    return response.data;
  },

  // Tier Permissions
  getAllTierPermissions: async (params) => {
    const response = await api.get('/tier0/tier-permissions', { params });
    return response.data;
  },

  getCompanyTierPermissions: async (companyId, tierLevel) => {
    const response = await api.get(`/tier0/tier-permissions/company/${companyId}/tier/${tierLevel}`);
    return response.data;
  },

  getTierPermissionById: async (id) => {
    const response = await api.get(`/tier0/tier-permissions/${id}`);
    return response.data;
  },

  updateTierPermission: async (id, permissionData) => {
    const response = await api.put(`/tier0/tier-permissions/${id}`, permissionData);
    return response.data;
  },

  bulkUpdateTierPermissions: async (companyId, tierLevel, permissions) => {
    const response = await api.put(`/tier0/tier-permissions/company/${companyId}/tier/${tierLevel}/bulk`, { permissions });
    return response.data;
  },

  resetCompanyPermissions: async (companyId) => {
    const response = await api.post(`/tier0/tier-permissions/company/${companyId}/reset`);
    return response.data;
  },

  cloneTierPermissions: async (sourceCompanyId, targetCompanyId) => {
    const response = await api.post('/tier0/tier-permissions/clone', {
      source_company_id: sourceCompanyId,
      target_company_id: targetCompanyId
    });
    return response.data;
  },

  getAvailableModules: async () => {
    const response = await api.get('/tier0/tier-permissions/modules');
    return response.data;
  },

  // Feedback tickets (unified feedback from all tiers)
  getFeedbackTickets: async (params) => {
    const response = await api.get('/tier0/feedback', { params });
    return response.data;
  },

  getFeedbackById: async (id) => {
    const response = await api.get(`/tier0/feedback/${id}`);
    return response.data;
  },

  updateFeedbackTicket: async (id, data) => {
    const response = await api.patch(`/tier0/feedback/${id}`, data);
    return response.data;
  },
};

// Tier 2 Bookings APIs
export const tier2BookingsAPI = {
  getAll: async (params) => {
    const response = await api.get('/tier2/schedule/bookings', { params });
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/tier2/schedule/bookings/${id}`);
    return response.data;
  },

  create: async (bookingData) => {
    const response = await api.post('/tier2/schedule/bookings', bookingData);
    return response.data;
  },

  update: async (id, bookingData) => {
    const response = await api.put(`/tier2/schedule/bookings/${id}`, bookingData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/tier2/schedule/bookings/${id}`);
    return response.data;
  },

  getWaitlist: async (params) => {
    const response = await api.get('/tier2/schedule/waitlist', { params });
    return response.data;
  },

  moveFromWaitlist: async (waitlistId) => {
    const response = await api.post('/tier2/schedule/move-from-waitlist', { waitlist_id: waitlistId });
    return response.data;
  },

  getStats: async (params) => {
    const response = await api.get('/tier2/schedule/stats', { params });
    return response.data;
  },
};

// Tier 2 Bays APIs
export const tier2BaysAPI = {
  getByLocation: async (locationId) => {
    const response = await api.get(`/tier2/bays/location/${locationId}`);
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/tier2/bays/${id}`);
    return response.data;
  },

  create: async (locationId, bayData) => {
    const response = await api.post(`/tier2/bays/location/${locationId}`, bayData);
    return response.data;
  },

  update: async (id, bayData) => {
    const response = await api.put(`/tier2/bays/${id}`, bayData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/tier2/bays/${id}`);
    return response.data;
  },

  toggleStatus: async (id) => {
    const response = await api.patch(`/tier2/bays/${id}/toggle`);
    return response.data;
  },
};

// Tier 2 APIs
export const tier2API = {
  // Dashboard & Analytics
  getDashboardStats: async () => {
    const response = await api.get('/tier2/analytics/dashboard');
    return response.data;
  },

  getRevenueAnalytics: async (params) => {
    const response = await api.get('/tier2/analytics/revenue', { params });
    return response.data;
  },

  getJobsAnalytics: async (params) => {
    const response = await api.get('/tier2/analytics/jobs', { params });
    return response.data;
  },

  // Profile
  getProfile: async () => {
    const response = await api.get('/tier2/profile');
    return response.data;
  },

  updateProfile: async (profileData) => {
    const response = await api.put('/tier2/profile', profileData);
    return response.data;
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await api.put('/tier2/profile/change-password', {
      current_password: currentPassword,
      new_password: newPassword
    });
    return response.data;
  },

  // Locations
  getAllLocations: async (params) => {
    const response = await api.get('/tier2/locations', { params });
    return response.data;
  },

  getLocationById: async (id) => {
    const response = await api.get(`/tier2/locations/${id}`);
    return response.data;
  },

  createLocation: async (locationData) => {
    const response = await api.post('/tier2/locations', locationData);
    return response.data;
  },

  updateLocation: async (id, locationData) => {
    const response = await api.put(`/tier2/locations/${id}`, locationData);
    return response.data;
  },

  deleteLocation: async (id) => {
    const response = await api.delete(`/tier2/locations/${id}`);
    return response.data;
  },

  toggleLocationStatus: async (id) => {
    const response = await api.patch(`/tier2/locations/${id}/toggle`);
    return response.data;
  },

  // Invoices (Read-only for Tier 2)
  getAllInvoices: async (params) => {
    const response = await api.get('/tier2/invoices', { params });
    return response.data;
  },

  getInvoiceById: async (id) => {
    const response = await api.get(`/tier2/invoices/${id}`);
    return response.data;
  },

  getInvoiceStats: async () => {
    const response = await api.get('/tier2/invoices/stats');
    return response.data;
  },

  // Attendance
  getAllAttendance: async (params) => {
    const response = await api.get('/tier2/attendance', { params });
    return response.data;
  },

  getAttendanceById: async (id) => {
    const response = await api.get(`/tier2/attendance/${id}`);
    return response.data;
  },

  getAttendanceStats: async () => {
    const response = await api.get('/tier2/attendance/stats');
    return response.data;
  },

  getStaffAttendanceSummary: async () => {
    const response = await api.get('/tier2/attendance/summary');
    return response.data;
  },

  markAttendance: async (attendanceData) => {
    const response = await api.post('/tier2/attendance', attendanceData);
    return response.data;
  },

  bulkMarkAttendance: async (attendanceData) => {
    const response = await api.post('/tier2/attendance/bulk', attendanceData);
    return response.data;
  },

  updateAttendance: async (id, attendanceData) => {
    const response = await api.patch(`/tier2/attendance/${id}`, attendanceData);
    return response.data;
  },

  deleteAttendance: async (id) => {
    const response = await api.delete(`/tier2/attendance/${id}`);
    return response.data;
  },

  // Services
  getAllServices: async () => {
    const response = await api.get('/tier2/services');
    return response.data;
  },

  getServiceById: async (id) => {
    const response = await api.get(`/tier2/services/${id}`);
    return response.data;
  },

  createService: async (serviceData) => {
    const response = await api.post('/tier2/services', serviceData);
    return response.data;
  },

  updateService: async (id, serviceData) => {
    const response = await api.put(`/tier2/services/${id}`, serviceData);
    return response.data;
  },

  deleteService: async (id) => {
    const response = await api.delete(`/tier2/services/${id}`);
    return response.data;
  },

  getServiceCategories: async () => {
    const response = await api.get('/tier2/services/categories/list');
    return response.data;
  },

  getServiceStats: async () => {
    const response = await api.get('/tier2/services/stats/summary');
    return response.data;
  },

  // Messages
  getContacts: async () => {
    const response = await api.get('/tier2/messages/contacts');
    return response.data;
  },

  getConversation: async (contactId) => {
    const response = await api.get(`/tier2/messages/conversation/${contactId}`);
    return response.data;
  },

  sendMessage: async (messageData) => {
    const response = await api.post('/tier2/messages/send', messageData);
    return response.data;
  },

  // Notifications
  getAllNotifications: async (params) => {
    const response = await api.get('/tier2/notifications', { params });
    return response.data;
  },

  getNotificationStats: async () => {
    const response = await api.get('/tier2/notifications/stats');
    return response.data;
  },

  createNotification: async (notificationData) => {
    const response = await api.post('/tier2/notifications', notificationData);
    return response.data;
  },

  createSystemNotification: async (notificationData) => {
    const response = await api.post('/tier2/notifications/system', notificationData);
    return response.data;
  },

  markAsRead: async (id) => {
    const response = await api.patch(`/tier2/notifications/${id}/read`);
    return response.data;
  },

  markAllAsRead: async () => {
    const response = await api.patch('/tier2/notifications/mark-all-read');
    return response.data;
  },

  deleteNotification: async (id) => {
    const response = await api.delete(`/tier2/notifications/${id}`);
    return response.data;
  },

  // Reports (Read-only for Tier 2)
  getAllReports: async (params) => {
    const response = await api.get('/tier2/reports', { params });
    return response.data;
  },

  getReportById: async (id) => {
    const response = await api.get(`/tier2/reports/${id}`);
    return response.data;
  },

  generateSalesReport: async (reportData) => {
    const response = await api.post('/tier2/reports/generate/sales', reportData);
    return response.data;
  },

  generateJobsReport: async (reportData) => {
    const response = await api.post('/tier2/reports/generate/jobs', reportData);
    return response.data;
  },

  generateStaffPerformanceReport: async (reportData) => {
    const response = await api.post('/tier2/reports/generate/staff-performance', reportData);
    return response.data;
  },

  // Performance
  getPerformanceStats: async () => {
    const response = await api.get('/tier2/performance/stats');
    return response.data;
  },

  getJobsForEvaluation: async () => {
    const response = await api.get('/tier2/performance/jobs-for-evaluation');
    return response.data;
  },

  submitEvaluation: async (evaluationData) => {
    const response = await api.post('/tier2/performance/submit-evaluation', evaluationData);
    return response.data;
  },

  getStaffPerformance: async () => {
    const response = await api.get('/tier2/performance/staff-performance');
    return response.data;
  },

  // Inventory
  getAllInventory: async (params) => {
    const response = await api.get('/tier2/inventory', { params });
    return response.data;
  },

  getInventoryById: async (id) => {
    const response = await api.get(`/tier2/inventory/${id}`);
    return response.data;
  },

  getInventoryStats: async () => {
    const response = await api.get('/tier2/inventory/stats');
    return response.data;
  },

  getLowStockAlerts: async () => {
    const response = await api.get('/tier2/inventory/low-stock');
    return response.data;
  },

  createInventory: async (inventoryData) => {
    const response = await api.post('/tier2/inventory', inventoryData);
    return response.data;
  },

  adjustStock: async (id, stockData) => {
    const response = await api.post(`/tier2/inventory/${id}/adjust-stock`, stockData);
    return response.data;
  },

  updateInventory: async (id, inventoryData) => {
    const response = await api.patch(`/tier2/inventory/${id}`, inventoryData);
    return response.data;
  },

  deleteInventory: async (id) => {
    const response = await api.delete(`/tier2/inventory/${id}`);
    return response.data;
  },
};

// Tier 3 Bookings APIs
export const tier3BookingsAPI = {
  getAll: async (params) => {
    const response = await api.get('/tier3/schedule/bookings', { params });
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/tier3/schedule/bookings/${id}`);
    return response.data;
  },

  create: async (bookingData) => {
    const response = await api.post('/tier3/schedule/bookings', bookingData);
    return response.data;
  },

  update: async (id, bookingData) => {
    const response = await api.put(`/tier3/schedule/bookings/${id}`, bookingData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/tier3/schedule/bookings/${id}`);
    return response.data;
  },

  getWaitlist: async (params) => {
    const response = await api.get('/tier3/schedule/waitlist', { params });
    return response.data;
  },

  moveFromWaitlist: async (waitlistId) => {
    const response = await api.post('/tier3/schedule/move-from-waitlist', { waitlist_id: waitlistId });
    return response.data;
  },

  getStats: async (params) => {
    const response = await api.get('/tier3/schedule/stats', { params });
    return response.data;
  },
};

// Tier 3 Bays APIs
export const tier3BaysAPI = {
  getByLocation: async (locationId) => {
    const response = await api.get(`/tier3/bays/location/${locationId}`);
    return response.data;
  },

  getById: async (id) => {
    const response = await api.get(`/tier3/bays/${id}`);
    return response.data;
  },

  create: async (locationId, bayData) => {
    const response = await api.post(`/tier3/bays/location/${locationId}`, bayData);
    return response.data;
  },

  update: async (id, bayData) => {
    const response = await api.put(`/tier3/bays/${id}`, bayData);
    return response.data;
  },

  delete: async (id) => {
    const response = await api.delete(`/tier3/bays/${id}`);
    return response.data;
  },

  toggleStatus: async (id) => {
    const response = await api.patch(`/tier3/bays/${id}/toggle`);
    return response.data;
  },
};

// Tier 3 APIs
export const tier3API = {
  // Dashboard & Analytics
  getDashboardStats: async () => {
    const response = await api.get('/tier3/analytics/dashboard');
    return response.data;
  },

  getRevenueAnalytics: async (params) => {
    const response = await api.get('/tier3/analytics/revenue', { params });
    return response.data;
  },

  getJobsAnalytics: async (params) => {
    const response = await api.get('/tier3/analytics/jobs', { params });
    return response.data;
  },

  // Profile
  getProfile: async () => {
    const response = await api.get('/tier3/profile');
    return response.data;
  },

  updateProfile: async (profileData) => {
    const response = await api.put('/tier3/profile', profileData);
    return response.data;
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await api.put('/tier3/profile/change-password', {
      current_password: currentPassword,
      new_password: newPassword
    });
    return response.data;
  },

  // Locations
  getAllLocations: async (params) => {
    const response = await api.get('/tier3/locations', { params });
    return response.data;
  },

  getLocationById: async (id) => {
    const response = await api.get(`/tier3/locations/${id}`);
    return response.data;
  },

  // Vehicles
  getAllVehicles: async (params) => {
    const response = await api.get('/tier3/vehicles', { params });
    return response.data;
  },

  getVehicleById: async (id) => {
    const response = await api.get(`/tier3/vehicles/${id}`);
    return response.data;
  },

  createVehicle: async (vehicleData) => {
    const response = await api.post('/tier3/vehicles', vehicleData);
    return response.data;
  },

  updateVehicle: async (id, vehicleData) => {
    const response = await api.put(`/tier3/vehicles/${id}`, vehicleData);
    return response.data;
  },

  deleteVehicle: async (id) => {
    const response = await api.delete(`/tier3/vehicles/${id}`);
    return response.data;
  },

  // Services
  getAllServices: async () => {
    const response = await api.get('/tier3/services');
    return response.data;
  },

  getServiceById: async (id) => {
    const response = await api.get(`/tier3/services/${id}`);
    return response.data;
  },

  // Messages
  getContacts: async () => {
    const response = await api.get('/tier3/messages/contacts');
    return response.data;
  },

  getConversation: async (contactId) => {
    const response = await api.get(`/tier3/messages/conversation/${contactId}`);
    return response.data;
  },

  sendMessage: async (messageData) => {
    const response = await api.post('/tier3/messages/send', messageData);
    return response.data;
  },

  // Notifications
  getAllNotifications: async (params) => {
    const response = await api.get('/tier3/notifications', { params });
    return response.data;
  },

  getNotificationStats: async () => {
    const response = await api.get('/tier3/notifications/stats');
    return response.data;
  },

  markAsRead: async (id) => {
    const response = await api.patch(`/tier3/notifications/${id}/read`);
    return response.data;
  },

  markAllAsRead: async () => {
    const response = await api.patch('/tier3/notifications/mark-all-read');
    return response.data;
  },

  deleteNotification: async (id) => {
    const response = await api.delete(`/tier3/notifications/${id}`);
    return response.data;
  },

  // Reports (Read-only for Tier 3)
  getAllReports: async (params) => {
    const response = await api.get('/tier3/reports', { params });
    return response.data;
  },

  getReportById: async (id) => {
    const response = await api.get(`/tier3/reports/${id}`);
    return response.data;
  },

  generateSalesReport: async (reportData) => {
    const response = await api.post('/tier3/reports/generate/sales', reportData);
    return response.data;
  },

  generateJobsReport: async (reportData) => {
    const response = await api.post('/tier3/reports/generate/jobs', reportData);
    return response.data;
  },

  generateStaffPerformanceReport: async (reportData) => {
    const response = await api.post('/tier3/reports/generate/staff-performance', reportData);
    return response.data;
  },

  // Performance
  getPerformanceStats: async () => {
    const response = await api.get('/tier3/performance/stats');
    return response.data;
  },

  getJobsForEvaluation: async () => {
    const response = await api.get('/tier3/performance/jobs-for-evaluation');
    return response.data;
  },

  submitEvaluation: async (evaluationData) => {
    const response = await api.post('/tier3/performance/submit-evaluation', evaluationData);
    return response.data;
  },

  getStaffPerformance: async () => {
    const response = await api.get('/tier3/performance/staff-performance');
    return response.data;
  },

  // Inventory
  getAllInventory: async (params) => {
    const response = await api.get('/tier3/inventory', { params });
    return response.data;
  },

  getInventoryById: async (id) => {
    const response = await api.get(`/tier3/inventory/${id}`);
    return response.data;
  },

  getInventoryStats: async () => {
    const response = await api.get('/tier3/inventory/stats');
    return response.data;
  },

  getLowStockAlerts: async () => {
    const response = await api.get('/tier3/inventory/low-stock');
    return response.data;
  },

  // Invoices
  getAllInvoices: async (params) => {
    const response = await api.get('/tier3/invoices', { params });
    return response.data;
  },

  getInvoiceById: async (id) => {
    const response = await api.get(`/tier3/invoices/${id}`);
    return response.data;
  },

  getInvoiceStats: async () => {
    const response = await api.get('/tier3/invoices/stats');
    return response.data;
  },

  // Attendance
  getAllAttendance: async (params) => {
    const response = await api.get('/tier3/attendance', { params });
    return response.data;
  },

  getAttendanceById: async (id) => {
    const response = await api.get(`/tier3/attendance/${id}`);
    return response.data;
  },

  getAttendanceStats: async () => {
    const response = await api.get('/tier3/attendance/stats');
    return response.data;
  },

  getStaffAttendanceSummary: async () => {
    const response = await api.get('/tier3/attendance/summary');
    return response.data;
  },

  markAttendance: async (attendanceData) => {
    const response = await api.post('/tier3/attendance', attendanceData);
    return response.data;
  },

  bulkMarkAttendance: async (attendanceData) => {
    const response = await api.post('/tier3/attendance/bulk', attendanceData);
    return response.data;
  },

  updateAttendance: async (id, attendanceData) => {
    const response = await api.patch(`/tier3/attendance/${id}`, attendanceData);
    return response.data;
  },

  deleteAttendance: async (id) => {
    const response = await api.delete(`/tier3/attendance/${id}`);
    return response.data;
  },

  // Schedule
  getAllSchedules: async (params) => {
    const response = await api.get('/tier3/schedule', { params });
    return response.data;
  },

  getScheduleById: async (id) => {
    const response = await api.get(`/tier3/schedule/${id}`);
    return response.data;
  },

  createSchedule: async (scheduleData) => {
    const response = await api.post('/tier3/schedule', scheduleData);
    return response.data;
  },

  updateSchedule: async (id, scheduleData) => {
    const response = await api.put(`/tier3/schedule/${id}`, scheduleData);
    return response.data;
  },

  deleteSchedule: async (id) => {
    const response = await api.delete(`/tier3/schedule/${id}`);
    return response.data;
  },
};

export default api;

// Tier 1A APIs
export const tier1aAPI = {
  // Purchase Orders pending Tier1A finalization
  getPendingPOs: async (params) => {
    const response = await api.get('/tier1a/purchase-orders', { params });
    return response.data;
  },
  finalizePO: async (id) => {
    const response = await api.post(`/tier1a/purchase-orders/${id}/finalize`);
    return response.data;
  },
  // Stock Transfers pending Tier1A finalization
  getPendingTransfers: async (params) => {
    const response = await api.get('/tier1a/stock-transfers', { params });
    return response.data;
  },
  finalizeTransfer: async (id) => {
    const response = await api.post(`/tier1a/stock-transfers/${id}/finalize`);
    return response.data;
  },
};

// Leads allotted APIs (Tier 1, 1A & Tier 2) — base path `/api/{tier}/leads-allotted`
export const leadsAllottedAPI = {
  getLeads: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/leads`, { params });
    return response.data;
  },

  getLeadById: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/leads/${id}`);
    return response.data;
  },

  getLeadHistory: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/leads/${id}/history`);
    return response.data;
  },

  getLeadFollowups: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/leads/${id}/followups`);
    return response.data;
  },

  createLeadFollowup: async (id, payload) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads/${id}/followups`, payload);
    return response.data;
  },

  updateFollowupStatus: async (followupId, payload) => {
    const prefix = getApiPrefix();
    const response = await api.patch(`/${prefix}/leads-allotted/followups/${followupId}`, payload);
    return response.data;
  },

  listPendingFollowups: async () => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/followups`);
    return response.data;
  },

  addLeadNote: async (leadId, payload) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads/${leadId}/notes`, payload);
    return response.data;
  },

  sendFollowupMeetingEmail: async (leadId, followupId, payload) => {
    const prefix = getApiPrefix();
    const response = await api.post(
      `/${prefix}/leads-allotted/leads/${leadId}/followups/${followupId}/send-email`,
      payload
    );
    return response.data;
  },

  syncLeadsFromMeta: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads/sync-from-meta`, {}, { params });
    return response.data;
  },

  /** Tier 1 / 1A: create a manual CRM lead (POST /leads-allotted/leads). */
  createLead: async (payload) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads`, payload);
    return response.data;
  },

  syncLeads: async () => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads/sync`);
    return response.data;
  },

  assignLeads: async (assignmentData) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/leads-allotted/leads/assign`, assignmentData);
    return response.data;
  },

  updateLeadStatus: async (id, statusData) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/leads-allotted/leads/${id}/status`, statusData);
    return response.data;
  },

  getTeamMembers: async () => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/team-members`);
    return response.data;
  },

  getStats: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/stats`, { params });
    return response.data;
  },

  checkConversion: async (mobile) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/check-conversion`, {
      params: { mobile }
    });
    return response.data;
  },

  matchLeadByPhone: async (phone) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/leads/match-phone`, {
      params: { phone },
    });
    return response.data;
  },

  getMyLeadPerformance: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/leads-allotted/performance`, { params });
    return response.data;
  },
};

/** @deprecated Use leadsAllottedAPI */
export const salesAPI = leadsAllottedAPI;

// Customer Connect APIs (Tier 1)
export const customerConnectAPI = {
  // Get stats for dashboard
  getStats: async () => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/customer-connect/stats`);
    return response.data;
  },

  // Get jobs for email selection
  getJobs: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/customer-connect/jobs`, { params });
    return response.data;
  },

  // Get customers for marketing emails
  getCustomers: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/customer-connect/customers`, { params });
    return response.data;
  },

  // Preview job status email
  previewJobEmail: async (jobId) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/customer-connect/jobs/${jobId}/preview`);
    return response.data;
  },

  // Send job status email
  sendJobEmail: async (jobId, customEmail = null) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/customer-connect/jobs/${jobId}/send`, { customEmail });
    return response.data;
  },

  // Send marketing emails to multiple customers
  sendMarketingEmail: async (data) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/customer-connect/marketing/send`, data);
    return response.data;
  },

  // Get email logs
  getEmailLogs: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/customer-connect/logs`, { params });
    return response.data;
  }
};

// Job Billing APIs
export const jobBillingAPI = {
  // Create billing for a job
  createBilling: async (billingData) => {
    const response = await api.post('/job-billing/create', billingData, {
      timeout: JOB_MUTATION_TIMEOUT_MS,
    });
    return response.data;
  },

  createWithJob: async (payload) => {
    const response = await api.post('/job-billing/create-with-job', payload, {
      timeout: JOB_MUTATION_TIMEOUT_MS,
    });
    return response.data;
  },

  // Get billing for a specific job
  getJobBilling: async (jobId) => {
    const response = await api.get(`/job-billing/job/${jobId}`);
    return response.data;
  },

  // Complete payment for a job (remaining balance)
  completePayment: async (jobId, paymentData) => {
    const response = await api.post(`/job-billing/job/${jobId}/pay`, paymentData);
    return response.data;
  },

  // Add service charge to an in-progress job invoice (upsell)
  addServiceCharge: async (jobId, chargeData) => {
    const response = await api.post(`/job-billing/job/${jobId}/add-service-charge`, chargeData);
    return response.data;
  },

  // Get services with prices for billing form
  getServicesForBilling: async (serviceIds) => {
    const response = await api.get('/job-billing/services', {
      params: { service_ids: serviceIds?.join(',') }
    });
    return response.data;
  },

  // Get SKUs by service IDs (for items used in job billing)
  getSKUsByServiceIds: async (serviceIds) => {
    const response = await api.get('/job-billing/skus-by-services', {
      params: { service_ids: serviceIds?.join(',') }
    });
    return response.data;
  },

  // Check for pending payments on completed jobs
  getPendingPayments: async (locationId) => {
    const response = await api.get('/job-billing/pending', {
      params: { location_id: locationId }
    });
    return response.data;
  }
};

// Invoice PDF APIs (download + email to customer)
const INVOICE_EMAIL_TIMEOUT_MS = 120000;

export const invoicePdfAPI = {
  sendInvoiceEmail: async (jobId) => {
    const response = await api.post(
      `/invoice-pdf/job/${jobId}/send`,
      {},
      { timeout: INVOICE_EMAIL_TIMEOUT_MS }
    );
    return response.data;
  },

  sendRefundEmail: async (jobId) => {
    const response = await api.post(
      `/invoice-pdf/refund/${jobId}/send`,
      {},
      { timeout: INVOICE_EMAIL_TIMEOUT_MS }
    );
    return response.data;
  },
};

// Refunds APIs
export const refundsAPI = {
  // Process a refund for a job
  processRefund: async (jobId, refundData) => {
    const response = await api.post(`/refunds/job/${jobId}`, refundData);
    return response.data;
  },

  // Get refund details for a specific job
  getJobRefund: async (jobId) => {
    const response = await api.get(`/refunds/job/${jobId}`);
    return response.data;
  },

  // Get billing info for refund (shows collected amount)
  getJobBillingForRefund: async (jobId) => {
    const response = await api.get(`/refunds/job/${jobId}/billing`);
    return response.data;
  },

  // Get all refunded jobs
  getRefundedJobs: async (params) => {
    const response = await api.get('/refunds', { params });
    return response.data;
  },

  // Get refund statistics
  getRefundStats: async (params) => {
    const response = await api.get('/refunds/stats', { params });
    return response.data;
  }
};

// Company expenses (Billing & Invoices — location-scoped; Tier 3 = own location only)
export const companyExpensesAPI = {
  list: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/company-expenses`, { params });
    return response.data;
  },
  create: async (payload) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/company-expenses`, payload);
    return response.data;
  },
  update: async (id, payload) => {
    const prefix = getApiPrefix();
    const response = await api.put(`/${prefix}/company-expenses/${id}`, payload);
    return response.data;
  },
  remove: async (id) => {
    const prefix = getApiPrefix();
    const response = await api.delete(`/${prefix}/company-expenses/${id}`);
    return response.data;
  },
  uploadBill: async (id, file) => {
    const prefix = getApiPrefix();
    const formData = new FormData();
    formData.append('bill', file);
    const response = await api.post(`/${prefix}/company-expenses/${id}/bill`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return response.data;
  },
  /** Returns full axios response (blob + headers) for opening in a new tab */
  downloadBillFile: async (id) => {
    const prefix = getApiPrefix();
    return api.get(`/${prefix}/company-expenses/${id}/bill/file`, {
      responseType: 'blob',
      timeout: 120000,
    });
  },
};

// Cash Reconciliation APIs
export const cashReconciliationAPI = {
  // Get total cash from invoices for a specific date
  // For tier3, locationId is optional (backend uses req.user.locationId automatically)
  // For tier1/tier2, locationId should be provided
  getDailyCashTotal: async (date, locationId) => {
    const prefix = getApiPrefix();
    const params = locationId ? `?location_id=${locationId}` : '';
    const response = await api.get(`/${prefix}/invoices/cash-reconciliation/${date}${params}`);
    return response.data;
  },

  // Submit daily cash reconciliation
  submitCashReconciliation: async (data) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/invoices/cash-reconciliation`, data);
    return response.data;
  },

  // Get cash reconciliation logs
  getReconciliationLogs: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/invoices/cash-reconciliation/logs`, { params });
    return response.data;
  }
};

// Cash Collection (Skim) APIs
export const cashCollectionAPI = {
  // Get cash collection entries
  getCashCollectionEntries: async (params) => {
    const prefix = getApiPrefix();
    const response = await api.get(`/${prefix}/invoices/cash-collection`, { params });
    return response.data;
  },

  // Get cash collection entry for a specific date
  getCashCollectionByDate: async (date, locationId) => {
    const prefix = getApiPrefix();
    const params = locationId ? `?location_id=${locationId}` : '';
    const response = await api.get(`/${prefix}/invoices/cash-collection/${date}${params}`);
    return response.data;
  },

  // Submit cash collection entry
  submitCashCollection: async (data) => {
    const prefix = getApiPrefix();
    const response = await api.post(`/${prefix}/invoices/cash-collection`, data);
    return response.data;
  }
};

// Onboarding APIs (Tier 0)
export const onboardingAPI = {
  getTemplateInfo: async () => {
    const response = await api.get('/tier0/onboarding/templates/info');
    return response.data;
  },

  downloadTemplate: async (type) => {
    const response = await api.get(`/tier0/onboarding/templates/${type}`, {
      responseType: 'blob',
    });
    return response.data;
  },

  previewFile: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/tier0/onboarding/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  processOnboarding: async (files) => {
    const formData = new FormData();
    Object.entries(files).forEach(([key, file]) => {
      formData.append(key, file);
    });
    const response = await api.post('/tier0/onboarding/process', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return response.data;
  },

  processCompanyOnly: async (file) => {
    const formData = new FormData();
    formData.append('company', file);
    const response = await api.post('/tier0/onboarding/company', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return response.data;
  },

  processStep: async (companyId, step, file) => {
    const formData = new FormData();
    formData.append('companyId', companyId);
    formData.append('step', step);
    formData.append('file', file);
    const response = await api.post('/tier0/onboarding/step', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return response.data;
  },

  exportData: async (type, companyId) => {
    const response = await api.get(`/tier0/onboarding/export/${type}`, {
      params: companyId ? { companyId } : {},
      responseType: 'blob',
      timeout: 120000,
    });
    return response.data;
  },

  listData: async (type, companyId) => {
    const response = await api.get(`/tier0/onboarding/data/${type}`, {
      params: companyId ? { companyId } : {},
      timeout: 60000,
    });
    return response.data;
  },
};