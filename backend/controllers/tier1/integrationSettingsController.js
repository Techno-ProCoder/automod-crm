const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const crypto = require("crypto");

// Encryption configuration - must match leadsAllottedController getDecryptedCredentials
const ALGORITHM = "aes-256-cbc";
const getEncryptionKey = () => {
  if (process.env.INTEGRATION_ENCRYPTION_KEY) {
    return process.env.INTEGRATION_ENCRYPTION_KEY.padEnd(32).slice(0, 32);
  }
  if (process.env.JWT_SECRET) {
    return crypto.createHash("sha256").update(process.env.JWT_SECRET).digest("hex").slice(0, 32);
  }
  return null;
};

// Generate a random IV
const generateIV = () => crypto.randomBytes(16);

// Encrypt credentials
const encryptCredentials = (credentials) => {
  try {
    const encKey = getEncryptionKey();
    if (!encKey) {
      throw new Error("Set INTEGRATION_ENCRYPTION_KEY or JWT_SECRET in environment for credential encryption");
    }
    const iv = generateIV();
    const key = Buffer.from(String(encKey).padEnd(32).slice(0, 32), "utf8");
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    
    const jsonString = JSON.stringify(credentials);
    let encrypted = cipher.update(jsonString, "utf8", "hex");
    encrypted += cipher.final("hex");
    
    return {
      encrypted,
      iv: iv.toString("hex"),
      keyId: "v1" // Version identifier for key rotation
    };
  } catch (error) {
    console.error("Encryption error:", error);
    throw new Error("Failed to encrypt credentials");
  }
};

// Decrypt credentials
const decryptCredentials = (encryptedData, iv) => {
  try {
    const encKey = getEncryptionKey();
    if (!encKey) throw new Error("Encryption key not configured");
    const key = Buffer.from(String(encKey).padEnd(32).slice(0, 32), "utf8");
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, "hex"));
    
    let decrypted = decipher.update(encryptedData, "hex", "utf8");
    decrypted += decipher.final("utf8");
    
    return JSON.parse(decrypted);
  } catch (error) {
    console.error("Decryption error:", error);
    throw new Error("Failed to decrypt credentials");
  }
};

// Mask sensitive values for display
const maskCredential = (value) => {
  if (!value) return null;
  if (value.length <= 8) return "••••••••";
  return value.slice(0, 4) + "••••••••" + value.slice(-4);
};

// Integration types configuration
const INTEGRATION_TYPES = {
  meta: {
    name: "Meta (Facebook/Instagram)",
    fields: [
      { key: "app_id", label: "App ID", type: "text", required: false },
      { key: "app_secret", label: "App Secret", type: "password", required: false },
      { key: "user_access_token", label: "User access token", type: "password", required: false },
      { key: "access_token", label: "System access token (optional fallback)", type: "password", required: false },
      { key: "user_id", label: "User ID", type: "text", required: false },
      { key: "ad_account_id", label: "Ad Account ID", type: "text", required: false },
      { key: "page_id", label: "Page ID", type: "text", required: false },
      { key: "page_access_token", label: "Page access token", type: "password", required: false },
      { key: "pixel_id", label: "Pixel ID", type: "text", required: false },
      { key: "verify_token", label: "Webhook verify token", type: "password", required: false },
    ],
  },
  google_ads: {
    name: "Google Ads",
    fields: [
      { key: "developer_token", label: "Developer Token", type: "password", required: true },
      { key: "client_id", label: "Client ID", type: "text", required: true },
      { key: "client_secret", label: "Client Secret", type: "password", required: true },
      { key: "refresh_token", label: "Refresh Token", type: "password", required: true },
      { key: "customer_id", label: "Customer ID", type: "text", required: true }
    ]
  },
  google_my_business: {
    name: "Google My Business",
    fields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
      { key: "location_id", label: "GMB Location ID", type: "text", required: true }
    ]
  },
  whatsapp_business: {
    name: "WhatsApp Business",
    fields: [
      { key: "phone_number_id", label: "Phone Number ID", type: "text", required: true },
      { key: "access_token", label: "Access Token", type: "password", required: true },
      { key: "business_account_id", label: "Business Account ID", type: "text", required: false }
    ]
  }
};

// Get all integration types
exports.getIntegrationTypes = async (req, res) => {
  try {
    res.json({
      success: true,
      integrationTypes: Object.entries(INTEGRATION_TYPES).map(([key, config]) => ({
        key,
        name: config.name,
        fields: config.fields.map(f => ({ ...f, value: undefined })) // Don't expose field structure details
      }))
    });
  } catch (err) {
    console.error("Error fetching integration types:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch integration types",
      error: err.message
    });
  }
};

// Get all credentials for a company (masked)
exports.getCredentials = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id } = req.query;

    let sql = `SELECT ic.id, ic.company_id, ic.location_id, ic.integration_type, ic.is_active,
                      ic.verification_status, ic.last_verified_at, ic.created_at, ic.updated_at,
                      json_build_object('id', l.id, 'name', l.name) AS location
               FROM integration_credentials ic
               LEFT JOIN locations l ON l.id = ic.location_id
               WHERE ic.company_id = $1`;
    const params = [companyId];

    if (location_id) {
      params.push(location_id);
      sql += ` AND (ic.location_id IS NULL OR ic.location_id = $${params.length})`;
    }
    sql += ` ORDER BY ic.integration_type`;

    const { data, error } = await query(sql, params);

    if (error && (error.code === "42P01" || String(error.message || "").includes("integration_credentials"))) {
      return res.json({
        success: true,
        credentials: [],
        message: "Integration credentials table not yet created. Please run the database migration.",
      });
    }
    
    if (error) throw error;

    res.json({
      success: true,
      credentials: (data || []).map(cred => ({
        ...cred,
        location_name: cred.location?.name || "All Locations (Company-wide)"
      }))
    });
  } catch (err) {
    console.error("Error fetching credentials:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch credentials",
      error: err.message
    });
  }
};

// Get single credential with decrypted values (for editing)
exports.getCredentialById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT * FROM integration_credentials WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Credential not found" });
    }

    // Decrypt and mask credentials
    let decryptedCreds = {};
    try {
      decryptedCreds = decryptCredentials(data.credentials_encrypted, data.encryption_iv);
    } catch (decryptError) {
      console.error("Error decrypting credentials:", decryptError);
    }

    // Mask the credential values
    const maskedCreds = {};
    const config = INTEGRATION_TYPES[data.integration_type];
    if (config) {
      config.fields.forEach(field => {
        const value = decryptedCreds[field.key];
        maskedCreds[field.key] = field.type === "password" ? maskCredential(value) : value;
      });
    }

    res.json({
      success: true,
      credential: {
        id: data.id,
        company_id: data.company_id,
        location_id: data.location_id,
        integration_type: data.integration_type,
        is_active: data.is_active,
        verification_status: data.verification_status,
        last_verified_at: data.last_verified_at,
        created_at: data.created_at,
        updated_at: data.updated_at,
        credentials: maskedCreds,
        fields: config?.fields || []
      }
    });
  } catch (err) {
    console.error("Error fetching credential:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch credential",
      error: err.message
    });
  }
};

// Create or update credential
exports.upsertCredential = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { integration_type, location_id, credentials, is_active = true } = req.body;

    // Validate integration type
    if (!INTEGRATION_TYPES[integration_type]) {
      return res.status(400).json({
        success: false,
        message: `Invalid integration type: ${integration_type}`
      });
    }

    // Validate required fields
    const config = INTEGRATION_TYPES[integration_type];
    const missingFields = config.fields
      .filter(f => f.required && !credentials[f.key])
      .map(f => f.label);

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Missing required fields: ${missingFields.join(", ")}`
      });
    }

    // Check if credential already exists
    let existingSql = `SELECT id, credentials_encrypted, encryption_iv FROM integration_credentials
      WHERE company_id = $1 AND integration_type = $2`;
    const existingParams = [companyId, integration_type];
    if (location_id) {
      existingParams.push(location_id);
      existingSql += ` AND location_id = $${existingParams.length}`;
    } else {
      existingSql += ` AND location_id IS NULL`;
    }

    const { data: existing } = await queryOne(existingSql, existingParams);

    // If updating, merge with existing credentials (for partial updates)
    let finalCredentials = credentials;
    if (existing) {
      try {
        const existingCreds = decryptCredentials(existing.credentials_encrypted, existing.encryption_iv);
        // Only update fields that are provided and not masked
        finalCredentials = { ...existingCreds };
        Object.keys(credentials).forEach(key => {
          const value = credentials[key];
          // Don't update if value is masked (starts with •)
          if (value && !value.startsWith("••••")) {
            finalCredentials[key] = value;
          }
        });
      } catch (e) {
        // If decryption fails, use new credentials entirely
        finalCredentials = credentials;
      }
    }

    if (integration_type === "meta") {
      const hasToken = (k) => {
        const v = finalCredentials[k];
        return v && String(v).trim() && !String(v).startsWith("••••");
      };
      if (!hasToken("user_access_token") && !hasToken("access_token")) {
        return res.status(400).json({
          success: false,
          message: "Meta: enter at least one of User access token or System access token.",
        });
      }
    }

    // Encrypt credentials
    const { encrypted, iv, keyId } = encryptCredentials(finalCredentials);

    const payload = {
      company_id: companyId,
      location_id: location_id || null,
      integration_type,
      credentials_encrypted: encrypted,
      encryption_iv: iv,
      encryption_key_id: keyId,
      is_active,
      verification_status: "pending",
      updated_by: userId,
      updated_at: new Date().toISOString()
    };

    let result;
    if (existing) {
      const { data, error } = await updateOne("integration_credentials", payload, "id = $1", [existing.id]);
      if (error) throw error;
      result = data;
    } else {
      payload.created_by = userId;
      payload.created_at = new Date().toISOString();
      const { data, error } = await insert("integration_credentials", payload);
      if (error) throw error;
      result = data;
    }

    res.json({
      success: true,
      message: existing ? "Credential updated successfully" : "Credential created successfully",
      credential: {
        id: result.id,
        integration_type: result.integration_type,
        location_id: result.location_id,
        is_active: result.is_active,
        verification_status: result.verification_status
      }
    });
  } catch (err) {
    console.error("Error saving credential:", err);
    
    // Handle case where table doesn't exist
    if (err.code === 'PGRST205' || err.message?.includes('integration_credentials')) {
      return res.status(400).json({
        success: false,
        message: "Integration credentials table not found. Please run the database migration first.",
        error: "Table does not exist"
      });
    }
    
    res.status(500).json({
      success: false,
      message: "Failed to save credential",
      error: err.message
    });
  }
};

// Delete credential
exports.deleteCredential = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("integration_credentials", "id = $1 AND company_id = $2", [id, companyId]);

    if (error) throw error;

    res.json({
      success: true,
      message: "Credential deleted successfully"
    });
  } catch (err) {
    console.error("Error deleting credential:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete credential",
      error: err.message
    });
  }
};

// Toggle credential active status
exports.toggleCredential = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { is_active } = req.body;

    const { data, error } = await updateOne(
      "integration_credentials",
      { is_active, updated_by: userId, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Credential not found" });
    }

    res.json({
      success: true,
      message: `Credential ${is_active ? "enabled" : "disabled"} successfully`,
      credential: data
    });
  } catch (err) {
    console.error("Error toggling credential:", err);
    res.status(500).json({
      success: false,
      message: "Failed to toggle credential",
      error: err.message
    });
  }
};

// Verify credential (test connection)
exports.verifyCredential = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    const { data: cred, error } = await queryOne(
      `SELECT * FROM integration_credentials WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;
    if (!cred) {
      return res.status(404).json({ success: false, message: "Credential not found" });
    }

    // Decrypt credentials
    let credentials;
    try {
      credentials = decryptCredentials(cred.credentials_encrypted, cred.encryption_iv);
    } catch (decryptError) {
      return res.status(400).json({
        success: false,
        message: "Failed to decrypt credentials",
        verification_status: "invalid"
      });
    }

    // Verify based on integration type
    let verificationResult = { valid: false, message: "Verification not implemented" };

    if (cred.integration_type === "meta") {
      verificationResult = await verifyMetaCredentials(credentials);
    } else if (cred.integration_type === "google_ads") {
      verificationResult = await verifyGoogleAdsCredentials(credentials);
    } else {
      verificationResult = { valid: true, message: "Credentials saved (verification not available)" };
    }

    // Update verification status
    await updateOne(
      "integration_credentials",
      {
        verification_status: verificationResult.valid ? "valid" : "invalid",
        last_verified_at: new Date().toISOString(),
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    res.json({
      success: true,
      verification: verificationResult
    });
  } catch (err) {
    console.error("Error verifying credential:", err);
    res.status(500).json({
      success: false,
      message: "Failed to verify credential",
      error: err.message
    });
  }
};

// Helper: Verify Meta credentials (same token resolution as metaCredentials / former META_USER_ACCESS_TOKEN || META_ACCESS_TOKEN)
async function verifyMetaCredentials(credentials) {
  try {
    const accessToken = (
      (credentials.user_access_token && String(credentials.user_access_token).trim()) ||
      (credentials.access_token && String(credentials.access_token).trim()) ||
      ""
    );
    if (!accessToken) {
      return {
        valid: false,
        message:
          "Meta verification failed: no access token found. Enter User access token or System access token (same as when using env).",
      };
    }

    const axios = require("axios");
    const response = await axios.get(`https://graph.facebook.com/v21.0/me`, {
      params: { access_token: accessToken, fields: "id,name" },
      timeout: 10000,
    });

    if (response.data && response.data.id) {
      return { valid: true, message: "Meta credentials verified successfully" };
    }
    return { valid: false, message: "Invalid Meta credentials" };
  } catch (error) {
    const message = error.response?.data?.error?.message || error.message || "Verification failed";
    return { valid: false, message: `Meta verification failed: ${message}` };
  }
}

// Helper: Verify Google Ads credentials
async function verifyGoogleAdsCredentials(credentials) {
  // Google Ads API verification would require OAuth flow
  // For now, just check if all required fields are present
  if (
    credentials.developer_token &&
    credentials.client_id &&
    credentials.client_secret &&
    credentials.refresh_token &&
    credentials.customer_id
  ) {
    return { valid: true, message: "Google Ads credentials saved (OAuth verification required)" };
  }
  return { valid: false, message: "Missing required Google Ads credentials" };
}

// Get decrypted credentials for internal use (used by sales sync)
exports.getDecryptedCredentials = async (companyId, integrationType, locationId = null) => {
  try {
    // First try to get location-specific credential
    if (locationId) {
      const { data: locationCred } = await queryOne(
        `SELECT * FROM integration_credentials
         WHERE company_id = $1 AND integration_type = $2 AND is_active = true AND location_id = $3`,
        [companyId, integrationType, locationId]
      );
      if (locationCred) {
        return decryptCredentials(locationCred.credentials_encrypted, locationCred.encryption_iv);
      }
    }

    const { data: companyCred } = await queryOne(
      `SELECT * FROM integration_credentials
       WHERE company_id = $1 AND integration_type = $2 AND is_active = true AND location_id IS NULL`,
      [companyId, integrationType]
    );

    if (companyCred) {
      return decryptCredentials(companyCred.credentials_encrypted, companyCred.encryption_iv);
    }

    return null;
  } catch (error) {
    console.error("Error getting decrypted credentials:", error);
    return null;
  }
};

























