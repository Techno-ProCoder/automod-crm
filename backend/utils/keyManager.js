const { queryOne, upsert } = require("./pg");
const cryptoUtils = require("./crypto");

/**
 * Key Management System for End-to-End Encryption
 * Handles encryption key generation, storage, and exchange
 */

// Store a user's public key
async function storePublicKey(userId, publicKey) {
  try {
    const { data, error } = await upsert(
      "user_encryption_keys",
      {
        user_id: userId,
        public_key: publicKey,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      ["user_id"]
    );

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error storing public key:", error);
    throw new Error("Failed to store public key");
  }
}

// Get a user's public key
async function getPublicKey(userId) {
  try {
    const { data, error } = await queryOne(
      `SELECT public_key, created_at FROM user_encryption_keys WHERE user_id = $1`,
      [userId]
    );

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error getting public key:", error);
    return null;
  }
}

// Generate and store a new key pair for a user
async function generateUserKeyPair(userId) {
  try {
    const keyPair = cryptoUtils.generateKeyPair();

    // Store only the public key on the server
    await storePublicKey(userId, keyPair.publicKey);

    return {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey, // This should be stored securely on client side
    };
  } catch (error) {
    console.error("Error generating key pair:", error);
    throw new Error("Failed to generate key pair");
  }
}

// Create a shared secret key for a conversation
async function createSharedKey(senderId, receiverId) {
  try {
    // Generate a random symmetric key for this conversation
    const sharedKey = cryptoUtils.generateKey();
    const keyId = cryptoUtils.generateSecureRandom(16);

    // Get both users' public keys
    const senderPublicKey = await getPublicKey(senderId);
    const receiverPublicKey = await getPublicKey(receiverId);

    if (!senderPublicKey || !receiverPublicKey) {
      throw new Error("Public keys not found for both users");
    }

    // Encrypt the shared key with both users' public keys
    const senderEncryptedKey = cryptoUtils.encryptKeyWithRSA(sharedKey, senderPublicKey.public_key);
    const receiverEncryptedKey = cryptoUtils.encryptKeyWithRSA(sharedKey, receiverPublicKey.public_key);

    // Store the encrypted keys
    const { data, error } = await upsert(
      "conversation_keys",
      {
        key_id: keyId,
        sender_id: senderId,
        receiver_id: receiverId,
        sender_encrypted_key: senderEncryptedKey,
        receiver_encrypted_key: receiverEncryptedKey,
        created_at: new Date().toISOString(),
      },
      ["key_id"]
    );

    if (error) throw error;

    return {
      keyId: keyId,
      sharedKey: sharedKey, // This should be stored securely on client side
      senderEncryptedKey: senderEncryptedKey,
      receiverEncryptedKey: receiverEncryptedKey,
    };
  } catch (error) {
    console.error("Error creating shared key:", error);
    throw new Error("Failed to create shared key");
  }
}

// Get the shared key for a conversation
async function getSharedKey(keyId, userId, privateKey) {
  try {
    const { data, error } = await queryOne(
      `SELECT sender_encrypted_key, receiver_encrypted_key, sender_id, receiver_id
       FROM conversation_keys WHERE key_id = $1`,
      [keyId]
    );

    if (error) throw error;

    // Determine which encrypted key to use based on user role
    let encryptedKey;
    if (data.sender_id === userId) {
      encryptedKey = data.sender_encrypted_key;
    } else if (data.receiver_id === userId) {
      encryptedKey = data.receiver_encrypted_key;
    } else {
      throw new Error("User not authorized to access this key");
    }

    // Decrypt the shared key using user's private key
    const sharedKey = cryptoUtils.decryptKeyWithRSA(encryptedKey, privateKey);

    return sharedKey;
  } catch (error) {
    console.error("Error getting shared key:", error);
    throw new Error("Failed to get shared key");
  }
}

// Encrypt a message for a conversation
async function encryptMessageForConversation(message, senderId, receiverId, senderPrivateKey) {
  try {
    // Get or create shared key for this conversation
    let sharedKey;
    let keyId;

    // Try to find existing conversation key
    const { data: existingKey } = await queryOne(
      `SELECT key_id FROM conversation_keys
       WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
       LIMIT 1`,
      [senderId, receiverId]
    );

    if (existingKey) {
      keyId = existingKey.key_id;
      sharedKey = await getSharedKey(keyId, senderId, senderPrivateKey);
    } else {
      // Create new shared key
      const keyData = await createSharedKey(senderId, receiverId);
      keyId = keyData.keyId;
      sharedKey = keyData.sharedKey;
    }

    // Encrypt the message
    const iv = cryptoUtils.generateIV();
    const encryptedData = cryptoUtils.encryptMessage(message, sharedKey, iv);

    return {
      keyId: keyId,
      encryptedData: encryptedData,
    };
  } catch (error) {
    console.error("Error encrypting message:", error);
    throw new Error("Failed to encrypt message");
  }
}

// Decrypt a message from a conversation
async function decryptMessageFromConversation(encryptedData, keyId, userId, privateKey) {
  try {
    // Get the shared key
    const sharedKey = await getSharedKey(keyId, userId, privateKey);

    // Decrypt the message
    const decryptedMessage = cryptoUtils.decryptMessage(encryptedData, sharedKey);

    return decryptedMessage;
  } catch (error) {
    console.error("Error decrypting message:", error);
    throw new Error("Failed to decrypt message");
  }
}

module.exports = {
  storePublicKey,
  getPublicKey,
  generateUserKeyPair,
  createSharedKey,
  getSharedKey,
  encryptMessageForConversation,
  decryptMessageFromConversation,
};
