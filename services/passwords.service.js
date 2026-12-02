/**
 * FILE: services/passwords.service.js — Temporary passwords and password rules
 *
 * PURPOSE: One place for how staff passwords are made and checked.
 *   tempPassword()      a random temporary password an admin gives a new or reset account
 *                       (e.g. "k7m2-x9q4-rt8w-b3nh": about 79 bits, no 0/o or 1/l mix-ups)
 *   checkNewPassword()  the rules for a password someone chooses themselves
 *   hash()              bcrypt with the same cost as every other password (db/seeds/01_admin_user.js)
 * USED BY: controllers/team.controller.js, controllers/account.controller.js
 */

const crypto = require('crypto');
const bcrypt = require('bcrypt');

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const MIN_LENGTH = 12;
const MAX_BYTES = 72; // bcrypt ignores anything past 72 bytes, so longer would give a false sense of strength

function tempPassword() {
  const chars = Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return chars.join('').match(/.{4}/g).join('-');
}

/**
 * @returns {string|null} a message to show, or null if the password is acceptable
 */
function checkNewPassword(password, { email = '' } = {}) {
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters. A few unrelated words works well.`;
  if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) return 'Use 72 characters or fewer.';
  if (email && password.toLowerCase().includes(email.toLowerCase().split('@')[0])) return 'Don’t include your email name in your password.';
  if (/^(.)\1+$/.test(password)) return 'Choose something less predictable than one repeated character.';
  return null;
}

const hash = (password) => bcrypt.hash(password, 12);

module.exports = { tempPassword, checkNewPassword, hash, MIN_LENGTH };
