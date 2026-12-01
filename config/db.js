/**
 * FILE: config/db.js — Shared database connection
 *
 * PURPOSE: Create and export ONE Knex instance using knexfile.js for the current environment.
 * USED BY: every file in models/ (models are the only layer that should touch the DB directly)
 */

const knex = require('knex');
const config = require('../knexfile');

module.exports = knex(config[process.env.NODE_ENV || 'development']);
