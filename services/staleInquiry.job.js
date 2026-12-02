/**
 * FILE: services/staleInquiry.job.js
 *
 * PURPOSE: Scheduled job (started from index.js). Flags inquiries with no staff response after
 *          5 BUSINESS days (weekends and Solomon Islands public holidays skipped; see
 *          services/businessDays.service.js) and emails the contact's owner, or the admins if
 *          nobody owns it. Each inquiry is emailed about once.
 * USED BY: Page 5 (stale flag shown on the board, the "Needs a response" count and the sidebar badge)
 *
 * Runs at startup and then at the top of every hour. Safe with two app servers: flagging is
 * idempotent and claimForReminder() marks the reminder as sent in the same statement that picks it.
 */

const cron = require('node-cron');
const Inquiry = require('../models/inquiry.model');
const Contact = require('../models/contact.model');
const User = require('../models/user.model');
const Holiday = require('../models/holiday.model');
const { sendStaleReminder } = require('./email.service');
const { localDay, businessDaysBetween } = require('./businessDays.service');
const { STALE_AFTER_BUSINESS_DAYS } = require('../config/constants');

const DAY_MS = 24 * 60 * 60 * 1000;

async function flagOverdue(now = new Date()) {
  // Nothing sent in the last 5 calendar days can be 5 business days old, so skip those rows early.
  const candidates = await Inquiry.getUnansweredUnflagged(new Date(now.getTime() - STALE_AFTER_BUSINESS_DAYS * DAY_MS));
  if (candidates.length === 0) return [];

  const oldest = candidates.reduce((min, i) => (i.submitted_at < min ? i.submitted_at : min), now);
  const holidays = await Holiday.getDatesFrom(localDay(oldest));
  const overdue = candidates.filter((i) => businessDaysBetween(i.submitted_at, now, holidays) >= STALE_AFTER_BUSINESS_DAYS);

  const flagged = await Inquiry.flagStale(overdue.map((i) => i.id));
  for (const row of flagged) {
    await Contact.logActivity({ contact_id: row.contact_id, actor_id: null, activity_type: 'stale_flagged', details: { inquiry_id: row.id } });
  }
  return flagged;
}

async function sendReminders() {
  const claimed = await Inquiry.claimForReminder();
  if (claimed.length === 0) return 0;
  const admins = await User.getAdmins();

  for (const inquiry of claimed) {
    const contact = await Contact.getById(inquiry.contact_id);
    if (!contact) continue;
    const recipients = contact.owner_email ? [{ name: contact.owner_name, email: contact.owner_email }] : admins;
    if (await sendStaleReminder(recipients, contact, inquiry)) {
      await Contact.logActivity({
        contact_id: contact.id,
        actor_id: null,
        activity_type: 'email_sent',
        to_value: 'Stale-inquiry reminder',
        details: { inquiry_id: inquiry.id, to: recipients.map((r) => r.email) },
      });
    }
  }
  return claimed.length;
}

async function run() {
  try {
    const flagged = await flagOverdue();
    const reminded = await sendReminders();
    if (flagged.length || reminded) console.log(`Stale inquiries: ${flagged.length} flagged, ${reminded} reminder(s) sent.`);
  } catch (err) {
    console.error('Stale-inquiry job failed:', err);
  }
}

function start() {
  cron.schedule('0 * * * *', run);
  setTimeout(run, 10 * 1000); // once shortly after startup, without slowing the boot
}

module.exports = { start, run, flagOverdue };
