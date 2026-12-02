/**
 * FILE: services/businessDays.service.js
 *
 * PURPOSE: Count business days (Monday–Friday, minus Solomon Islands public holidays) in SRCA's
 *          time zone. Used for the "no staff response after 5 business days" flag on Page 5.
 * USED BY: services/staleInquiry.job.js, controllers/crm.controller.js (days-waiting label)
 *
 * Rule: an inquiry is stale once 5 FULL business days have passed after the day it arrived.
 *   Sent Monday → Tue, Wed, Thu, Fri, Mon are the five days → flagged from Tuesday.
 */

const { TIME_ZONE } = require('../config/constants');

const DAY_MS = 24 * 60 * 60 * 1000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

// 'YYYY-MM-DD' for the calendar day `date` falls on in Solomon Islands time.
const localDay = (date) => dayFormat.format(new Date(date));

// Step through calendar days as UTC-midnight dates (no daylight saving to trip over).
const toUtc = (day) => new Date(`${day}T00:00:00Z`);
const fromUtc = (d) => d.toISOString().slice(0, 10);

/**
 * Business days strictly between the day `from` falls on and the day `to` falls on.
 * @param {Date|string} from
 * @param {Date|string} to
 * @param {Set<string>} holidays 'YYYY-MM-DD' strings
 */
function businessDaysBetween(from, to, holidays = new Set()) {
  const end = toUtc(localDay(to));
  let count = 0;
  for (let d = new Date(toUtc(localDay(from)).getTime() + DAY_MS); d < end; d = new Date(d.getTime() + DAY_MS)) {
    const weekday = d.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidays.has(fromUtc(d))) count += 1;
  }
  return count;
}

module.exports = { localDay, businessDaysBetween };
