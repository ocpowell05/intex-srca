/**
 * FILE: models/holiday.model.js
 *
 * TABLES: public_holidays (holiday_date PK, name)
 * PURPOSE: Solomon Islands public holidays, skipped when counting business days.
 * USED BY: services/staleInquiry.job.js (Page 5 stale-inquiry flag)
 */

const db = require('../config/db');

// Holiday dates as 'YYYY-MM-DD' strings, from `from` (a 'YYYY-MM-DD' string) onward.
async function getDatesFrom(from, trx = db) {
  const rows = await trx('public_holidays')
    .select(trx.raw("to_char(holiday_date, 'YYYY-MM-DD') AS day"))
    .where('holiday_date', '>=', from);
  return new Set(rows.map((r) => r.day));
}

module.exports = { getDatesFrom };
