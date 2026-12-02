/**
 * FILE: services/secretBox.service.js — Encrypt small secrets at rest
 *
 * PURPOSE: Encrypt users.mfa_secret (TOTP secret) so a database leak alone can't generate login codes.
 *          AES-256-GCM with a key from MFA_ENCRYPTION_KEY (64 hex chars = 32 bytes).
 *          Generate a key: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 * USED BY: controllers/auth.controller.js (MFA enrollment + verification)
 */

const crypto = require('crypto');

function getKey() {
  const hex = process.env.MFA_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('MFA_ENCRYPTION_KEY must be 64 hex characters (see .env.example)');
  }
  return Buffer.from(hex, 'hex');
}

// Returns "iv.tag.ciphertext" (base64 parts).
function encrypt(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decrypt(stored) {
  const [iv, tag, data] = stored.split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
