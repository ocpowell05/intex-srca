/**
 * FILE: knexfile.js — Knex configuration
 *
 * PURPOSE: Postgres connection settings per environment (development / production),
 *          read from .env. Points migrations at db/migrations and seeds at db/seeds.
 * USED BY: config/db.js, and the knex CLI (npx knex migrate:latest, npx knex seed:run)
 */
