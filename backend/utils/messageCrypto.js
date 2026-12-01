const crypto = require("crypto");

/** Stored as: crmenc:v1:<iv_hex>:<auth_tag_hex>:<ciphertext_hex> */
const PREFIX = "crmenc:v1:";
const ALGORITHM = "aes-256-gcm";

function getMessageEncryptionKey() {
  const raw =
    process.env.MESSAGE_ENCRYPTION_KEY ||
    process.env.INTEGRATION_ENCRYPTION_KEY ||
    process.env.JWT_SECRET;
  if (!raw) return null;
  return crypto.createHash("sha256").update(String(raw)).digest();
}

function isEncryptedMessageText(value) {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/**
 * Encrypt message body before persisting to the database.
 * @param {string} plaintext
 * @returns {string}
 */
function encryptMessageText(plaintext) {
  if (plaintext == null) return plaintext;
  const text = String(plaintext);
  if (text === "") return text;

  const key = getMessageEncryptionKey();
  if (!key) {
    throw new Error(
      "MESSAGE_ENCRYPTION_KEY (or INTEGRATION_ENCRYPTION_KEY / JWT_SECRET) is required to store messages securely"
    );
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");
  return `${PREFIX}${iv.toString("hex")}:${tag}:${encrypted}`;
}

/**
 * Decrypt stored message body for API responses. Legacy plain-text rows pass through.
 * @param {string|null|undefined} value
 * @returns {string|null|undefined}
 */
function decryptMessageText(value) {
  if (value == null || value === "") return value;
  if (!isEncryptedMessageText(value)) return value;

  const key = getMessageEncryptionKey();
  if (!key) {
    return "[Encrypted message — set MESSAGE_ENCRYPTION_KEY on the server]";
  }

  try {
    const body = value.slice(PREFIX.length);
    const [ivHex, tagHex, encHex] = body.split(":");
    if (!ivHex || !tagHex || !encHex) return value;

    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    let decrypted = decipher.update(encHex, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch (err) {
    return "[Unable to decrypt message]";
  }
}

module.exports = {
  PREFIX,
  isEncryptedMessageText,
  encryptMessageText,
  decryptMessageText,
};
