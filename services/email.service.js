/**
 * FILE: services/email.service.js
 *
 * PURPOSE: Send email (SMTP settings from .env). Templates: auto-reply to inquiry submitter, alert
 *          staff about a new inquiry, notify a staff member they were assigned a contact, the
 *          stale-inquiry reminder, and a staff member's own reply to an inquiry (sendReply, Reply-To: them).
 * USED BY: Page 4 (inquiry submit), Page 5 (owner assignment), services/staleInquiry.job
 *
 * Without SMTP_HOST (local development) emails are printed to the console instead of sent.
 * Sending never throws: a mail problem is logged and the function returns false, so a slow or
 * broken mail server can't stop a form from saving.
 */

const nodemailer = require('nodemailer');
const { INTERESTS } = require('../config/constants');

const APP_URL = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const FROM = process.env.MAIL_FROM || 'SRCA <no-reply@example.org>';

let transport = null;
if (process.env.SMTP_HOST) {
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
} else if (process.env.NODE_ENV === 'production') {
  console.warn('WARNING: SMTP_HOST is not set. Emails (auto-replies, staff alerts) will only be logged.');
}

const labelFor = (list, value) => list.find((o) => o.value === value)?.label || value;
const fullName = (c) => [c.first_name, c.last_name].filter(Boolean).join(' ');
const contactUrl = (contactId) => `${APP_URL}/admin/crm/${contactId}`;

async function send({ to, subject, text, replyTo }) {
  const recipients = [].concat(to).filter(Boolean);
  if (recipients.length === 0) return false;
  if (!transport) {
    console.log(`[email not sent: no SMTP_HOST] To: ${recipients.join(', ')}${replyTo ? ` (Reply-To: ${replyTo})` : ''} | ${subject}\n${text}\n`);
    return true;
  }
  try {
    await transport.sendMail({ from: FROM, to: recipients, subject, text, replyTo });
    return true;
  } catch (err) {
    console.error(`Email "${subject}" to ${recipients.join(', ')} failed:`, err.message);
    return false;
  }
}

// To the person who filled in the Get Involved form.
function sendInquiryAutoReply(contact) {
  if (!contact.email) return Promise.resolve(false);
  return send({
    to: contact.email,
    subject: 'Thank you for reaching out to Solomon Rise & Care Association',
    text: [
      `Hi ${contact.first_name},`,
      '',
      'Thank you for getting in touch with the Solomon Rise & Care Association (SRCA). We have received your message,',
      'and a member of our team will reply within five business days.',
      '',
      'If you need to add anything in the meantime, just reply to this email.',
      '',
      'With thanks,',
      'The SRCA team',
      APP_URL,
    ].join('\n'),
  });
}

// To the contact's owner (or the admins, if nobody owns it yet) when a new inquiry arrives.
function sendNewInquiryAlert(recipients, contact, inquiry) {
  return send({
    to: recipients.map((r) => r.email),
    subject: `New inquiry: ${fullName(contact)}${contact.organization_name ? ` (${contact.organization_name})` : ''}`,
    text: [
      `${fullName(contact)} sent an inquiry through the Get Involved form.`,
      '',
      `Interest: ${labelFor(INTERESTS, inquiry.interest)}`,
      inquiry.message ? `Message: ${inquiry.message}` : 'No message.',
      '',
      `Open the record: ${contactUrl(contact.id)}`,
      'Please reply within five business days. Unanswered inquiries are flagged after that.',
    ].join('\n'),
  });
}

// To a staff member who was just made owner of a contact.
function sendOwnerAssigned(owner, contact, assignedBy) {
  return send({
    to: owner.email,
    subject: `You're now the contact owner for ${fullName(contact)}`,
    text: [
      `Hi ${owner.name},`,
      '',
      `${assignedBy?.name || 'An SRCA admin'} assigned ${fullName(contact)}${contact.organization_name ? ` (${contact.organization_name})` : ''} to you in the CRM.`,
      '',
      `Open the record: ${contactUrl(contact.id)}`,
    ].join('\n'),
  });
}

// Reminder that an inquiry has had no staff response for 5 business days.
function sendStaleReminder(recipients, contact, inquiry) {
  return send({
    to: recipients.map((r) => r.email),
    subject: `Needs a response: ${fullName(contact)}`,
    text: [
      `The inquiry from ${fullName(contact)} (${labelFor(INTERESTS, inquiry.interest)}) has had no staff response`,
      'for five business days.',
      '',
      `Open the record and reply, or mark it as responded: ${contactUrl(contact.id)}`,
    ].join('\n'),
  });
}

// A staff member's reply to an inquiry (written or edited on the contact page). Replies go to that staff member.
function sendReply(contact, subject, body, staff) {
  if (!contact.email) return Promise.resolve(false);
  return send({ to: contact.email, subject, text: body, replyTo: staff.email ? `${staff.name} <${staff.email}>` : undefined });
}

module.exports = { sendInquiryAutoReply, sendNewInquiryAlert, sendOwnerAssigned, sendStaleReminder, sendReply };
