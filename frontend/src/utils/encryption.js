/**
 * Frontend Encryption Utilities
 * Handles client-side encryption/decryption for end-to-end messaging
 */

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

class EncryptionManager {
  constructor() {
    this.privateKey = null;
    this.publicKey = null;
    this.conversationKeys = new Map(); // Store shared keys for conversations
  }

  // Initialize encryption for the current user
  async initializeEncryption() {
    try {
      // Check if keys exist in localStorage
      const storedKeys = localStorage.getItem('userEncryptionKeys');
      
      if (storedKeys) {
        const keys = JSON.parse(storedKeys);
        this.privateKey = keys.privateKey;
        this.publicKey = keys.publicKey;
        return true;
      } else {
        return await this.generateNewKeys();
      }
    } catch (error) {
      console.error('Error initializing encryption:', error);
      return false;
    }
  }

  // Generate new encryption keys
  async generateNewKeys() {
    try {
      const response = await fetch(`${API_URL}/tier1/messages/generate-keys`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error('Failed to generate keys');
      }

      const data = await response.json();
      
      if (data.success) {
        this.privateKey = data.privateKey;
        this.publicKey = data.publicKey;
        
        // Store keys securely in localStorage
        localStorage.setItem('userEncryptionKeys', JSON.stringify({
          privateKey: this.privateKey,
          publicKey: this.publicKey
        }));

        return true;
      } else {
        throw new Error(data.error || 'Failed to generate keys');
      }
    } catch (error) {
      console.error('Error generating keys:', error);
      return false;
    }
  }

  // Get public key for a user
  async getPublicKey(userId) {
    try {
      const response = await fetch(`${API_URL}/tier1/messages/public-key/${userId}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to get public key');
      }

      const data = await response.json();
      return data.success ? data.publicKey : null;
    } catch (error) {
      console.error('Error getting public key:', error);
      return null;
    }
  }

  // Encrypt a message for a specific recipient
  async encryptMessage(message, recipientId) {
    try {
      if (!this.privateKey) {
        throw new Error('Private key not available');
      }

      const response = await fetch(`${API_URL}/tier1/messages/encrypt`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: message,
          receiverId: recipientId,
          senderPrivateKey: this.privateKey
        })
      });

      if (!response.ok) {
        throw new Error('Failed to encrypt message');
      }

      const data = await response.json();
      
      if (data.success) {
        return {
          encryptedData: data.encryptedData,
          keyId: data.keyId
        };
      } else {
        throw new Error(data.error || 'Failed to encrypt message');
      }
    } catch (error) {
      console.error('Error encrypting message:', error);
      throw error;
    }
  }

  // Decrypt a message
  async decryptMessage(encryptedData, keyId) {
    try {
      if (!this.privateKey) {
        throw new Error('Private key not available');
      }

      const response = await fetch(`${API_URL}/tier1/messages/decrypt`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          encryptedData: encryptedData,
          keyId: keyId,
          privateKey: this.privateKey
        })
      });

      if (!response.ok) {
        throw new Error('Failed to decrypt message');
      }

      const data = await response.json();
      
      if (data.success) {
        return data.decryptedMessage;
      } else {
        throw new Error(data.error || 'Failed to decrypt message');
      }
    } catch (error) {
      console.error('Error decrypting message:', error);
      throw error;
    }
  }

  // Send an encrypted message
  async sendEncryptedMessage(message, recipientId) {
    try {
      // First encrypt the message
      const encryptionResult = await this.encryptMessage(message, recipientId);
      
      // Then send the encrypted message
      const response = await fetch(`${API_URL}/tier1/messages/send`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          toUserId: recipientId,
          encryptedData: encryptionResult.encryptedData,
          keyId: encryptionResult.keyId
        })
      });

      if (!response.ok) {
        throw new Error('Failed to send encrypted message');
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error sending encrypted message:', error);
      throw error;
    }
  }

  // Process received messages (decrypt if encrypted)
  async processReceivedMessages(messages) {
    const processedMessages = [];
    
    for (const message of messages) {
      if (message.isEncrypted && message.encryptedContent && message.keyId) {
        try {
          // Decrypt the message
          const decryptedText = await this.decryptMessage(message.encryptedContent, message.keyId);
          processedMessages.push({
            ...message,
            text: decryptedText,
            isDecrypted: true
          });
        } catch (error) {
          console.error('Failed to decrypt message:', error);
          // Add the message with an error indicator
          processedMessages.push({
            ...message,
            text: '[Encrypted message - decryption failed]',
            isDecrypted: false,
            decryptionError: true
          });
        }
      } else {
        // Plain text message
        processedMessages.push({
          ...message,
          isDecrypted: true
        });
      }
    }
    
    return processedMessages;
  }

  // Check if encryption is available
  isEncryptionAvailable() {
    return !!(this.privateKey && this.publicKey);
  }

  // Clear stored keys (for logout)
  clearKeys() {
    this.privateKey = null;
    this.publicKey = null;
    this.conversationKeys.clear();
    localStorage.removeItem('userEncryptionKeys');
  }
}

// Create a singleton instance
const encryptionManager = new EncryptionManager();

export default encryptionManager;
