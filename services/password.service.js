/**
 * FILE: services/password.service.js
 *
 * PURPOSE: One place for password rules and hashing, so the seed, the Team accounts page and the
 *          change-password page agree.
 *   - hash(password): bcrypt, cost 12 (the same cost the login timing check assumes)
 *   - newTemporaryPassword(): 16 random characters in groups of four, e.g. "k7m2-px9q-4rtw-h3nb".
 *     No 0/o or 1/l, so it can be read out or typed without mistakes.
 *   - problemWith(password, { email }): an error message, or null if the password is acceptable.
 * USED BY: controllers/users.controller.js, controllers/account.controller.js
 */

const crypto = require('crypto');
const bcrypt = require('bcrypt');

const COST = 12;
const MIN_LENGTH = 12;
const MAX_LENGTH = 200;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function hash(password) {
  return bcrypt.hash(password, COST);
}

function newTemporaryPassword() {
  const chars = Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return chars.join('').match(/.{4}/g).join('-');
}

function problemWith(password, { email } = {}) {
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (password.length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;
  if (email && password.toLowerCase().includes(String(email).split('@')[0].toLowerCase())) {
    return "Don't include your email name in your password.";
  }
  return null;
}

module.exports = { hash, newTemporaryPassword, problemWith, MIN_LENGTH, MAX_LENGTH };
