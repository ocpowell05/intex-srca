/**
 * FILE: knexfile.js — Knex configuration
 *
 * PURPOSE: Postgres connection settings per environment (development / production),
 *          read from .env. Points migrations at db/migrations and seeds at db/seeds.
 * USED BY: config/db.js, and the knex CLI (npx knex migrate:latest, npx knex seed:run)
 *
 * SSL: the AWS RDS database refuses unencrypted connections (rds.force_ssl=1), so production
 *      always connects over TLS and verifies the server certificate against Amazon's RDS
 *      certificate bundle (db/certs/rds-global-bundle.pem, downloaded from
 *      https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem). The global bundle
 *      covers every AWS region, so it keeps working if the database ever moves.
 *      Local development usually runs Postgres without SSL; set DB_SSL=true to turn it on.
 */

require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');

const useSsl = process.env.NODE_ENV === 'production' || process.env.DB_SSL === 'true';

const shared = {
  client: 'pg',
  connection: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: useSsl
      ? {
          ca: fs.readFileSync(path.join(__dirname, 'db', 'certs', 'rds-global-bundle.pem'), 'utf8'),
          rejectUnauthorized: true, // never accept an unverified database certificate
        }
      : false,
  },
  migrations: { directory: './db/migrations' },
  seeds: { directory: './db/seeds' },
};

module.exports = {
  development: shared,
  production: { ...shared, pool: { min: 2, max: 10 } },
};
