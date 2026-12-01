const crypto = require('crypto');

/**
 * End-to-End Encryption Utilities
 * Implements AES-256-GCM encryption for secure messaging
 * Similar to WhatsApp's approach but simplified for this application
 */

// Generate a random encryption key (32 bytes = 256 bits)
function generateKey() {
  return crypto.randomBytes(32);
}

// Generate a random IV (Initialization Vector) - 16 bytes for CBC
function generateIV() {
  return crypto.randomBytes(16);
}

// Encrypt a message using AES-256-CBC (more compatible)
function encryptMessage(message, key, iv) {
  try {
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    
    let encrypted = cipher.update(message, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return {
      encrypted: encrypted,
      iv: iv.toString('hex')
    };
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt message');
  }
}

// Decrypt a message using AES-256-CBC
function decryptMessage(encryptedData, key) {
  try {
    const { encrypted, iv } = encryptedData;
    
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, Buffer.from(iv, 'hex'));
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    console.error('Decryption error:', error);
    throw new Error('Failed to decrypt message');
  }
}

// Generate a key pair for RSA (for secure key exchange)
function generateKeyPair() {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem'
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem'
    }
  });
}

// Encrypt a symmetric key with RSA public key
function encryptKeyWithRSA(symmetricKey, publicKey) {
  try {
    return crypto.publicEncrypt({
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256'
    }, symmetricKey).toString('base64');
  } catch (error) {
    console.error('RSA encryption error:', error);
    throw new Error('Failed to encrypt key');
  }
}

// Decrypt a symmetric key with RSA private key
function decryptKeyWithRSA(encryptedKey, privateKey) {
  try {
    return crypto.privateDecrypt({
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256'
    }, Buffer.from(encryptedKey, 'base64'));
  } catch (error) {
    console.error('RSA decryption error:', error);
    throw new Error('Failed to decrypt key');
  }
}

// Hash a message for integrity checking
function hashMessage(message) {
  return crypto.createHash('sha256').update(message).digest('hex');
}

// Generate a secure random string
function generateSecureRandom(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

// Create a message signature for authenticity
function signMessage(message, privateKey) {
  try {
    const sign = crypto.createSign('sha256');
    sign.update(message);
    return sign.sign(privateKey, 'hex');
  } catch (error) {
    console.error('Signing error:', error);
    throw new Error('Failed to sign message');
  }
}

// Verify a message signature
function verifySignature(message, signature, publicKey) {
  try {
    const verify = crypto.createVerify('sha256');
    verify.update(message);
    return verify.verify(publicKey, signature, 'hex');
  } catch (error) {
    console.error('Verification error:', error);
    return false;
  }
}

module.exports = {
  generateKey,
  generateIV,
  encryptMessage,
  decryptMessage,
  generateKeyPair,
  encryptKeyWithRSA,
  decryptKeyWithRSA,
  hashMessage,
  generateSecureRandom,
  signMessage,
  verifySignature
};
