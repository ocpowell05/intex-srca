/**
 * Creates the first admin account from .env (ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD).
 * Skips if those aren't set or the email already exists, so it is safe to re-run. Also runs on every
 * production deploy (.ebextensions/01-migrate.config) with the values from the Beanstalk environment.
 * The admin enrolls in MFA on first login.
 */

const bcrypt = require('bcrypt');

exports.seed = async function seed(knex) {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.log('Skipping admin seed: set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
    return;
  }

  await knex('users')
    .insert({
      name: ADMIN_NAME || 'SRCA Admin',
      email: ADMIN_EMAIL.trim().toLowerCase(),
      password_hash: await bcrypt.hash(ADMIN_PASSWORD, 12),
      role: 'admin',
    })
    .onConflict('email')
    .ignore();
};
