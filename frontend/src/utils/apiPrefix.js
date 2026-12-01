/**
 * Utility to get the API prefix based on the current URL path
 * This allows tier1 pages to work for both tier1 and tier1a users
 */
export const getApiPrefix = () => {
  const path = window.location.pathname;
  
  // Check for tier1a first (more specific)
  if (path.includes('/tier1a/')) {
    return 'tier1a';
  }
  
  // Check for other tiers
  if (path.includes('/tier1/')) return 'tier1';
  if (path.includes('/tier2/')) return 'tier2';
  if (path.includes('/tier3/')) return 'tier3';
  if (path.includes('/tier4/')) return 'tier4';
  if (path.includes('/tier5/')) return 'tier5';
  if (path.includes('/tier6/')) return 'tier6';
  if (path.includes('/tier7/')) return 'tier7';
  if (path.includes('/tier8/')) return 'tier8';
  
  // Default to tier1
  return 'tier1';
};

/**
 * Get the full API URL with prefix
 * @param {string} endpoint - The API endpoint (e.g., '/messages/contacts')
 * @returns {string} Full API URL
 */
export const getApiUrl = (endpoint) => {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  const prefix = getApiPrefix();
  // Remove leading slash from endpoint if present
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint.slice(1) : endpoint;
  return `${API_URL}/${prefix}/${cleanEndpoint}`;
};






