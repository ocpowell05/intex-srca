/**
 * FILE: knexfile.js — Knex configuration
 *
 * PURPOSE: Postgres connection settings per environment (development / production),
 *          read from .env. Points migrations at db/migrations and seeds at db/seeds.
 * USED BY: config/db.js, and the knex CLI (npx knex migrate:latest, npx knex seed:run)
 */

require('dotenv').config({ quiet: true });

const shared = {
  client: 'pg',
  connection: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  },
  migrations: { directory: './db/migrations' },
  seeds: { directory: './db/seeds' },
};

module.exports = {
  development: shared,
  production: { ...shared, pool: { min: 2, max: 10 } },
};
