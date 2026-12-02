/**
 * FILE: services/formatters.js — Dates, money and labels for staff views
 *
 * PURPOSE: One place for how the CRM shows dates (in Solomon Islands time), amounts and option
 *          labels, so every staff page reads the same. Exposed to views as `fmt` (see crm.routes.js).
 * USED BY: controllers/crm.controller.js, views/admin/crm/*
 */

const { TIME_ZONE, PILLARS } = require('../config/constants');
const { localDay } = require('./businessDays.service');

const shortFmt = new Intl.DateTimeFormat('en-AU', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('en-AU', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-AU', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit' });

// "Today", "Yesterday", "30 Nov" (this year) or "30 Nov 2025".
function shortDate(value) {
  if (!value) return '';
  const day = localDay(value);
  const today = localDay(new Date());
  if (day === today) return 'Today';
  if (day === localDay(Date.now() - 24 * 60 * 60 * 1000)) return 'Yesterday';
  return day.slice(0, 4) === today.slice(0, 4) ? shortFmt.format(new Date(value)) : longFmt.format(new Date(value));
}

const date = (value) => (value ? longFmt.format(new Date(value)) : '');
const dateTime = (value) => (value ? `${shortDate(value)}, ${timeFmt.format(new Date(value))}` : '');
// Date-only columns (e.g. contact_donations.occurred_on) come back as local-midnight Dates; show them as written.
const calendarDate = (value) => (value ? new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '');
// "2026-12-02 14:05" in Solomon Islands time: sorts correctly in a spreadsheet (CSV export).
const sortableFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const sortable = (value) => (value ? sortableFmt.format(new Date(value)) : '');
const money = (amount, currency = 'SBD') => `${currency} ${Number(amount).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Label for a value from a config/constants.js list; falls back to the raw value.
const label = (list, value) => list.find((o) => (o.value ?? o.key) === value)?.label ?? value ?? '';

// "Basic needs" instead of "Basic Human Needs", for tight spaces like board cards.
const shortPillar = (key) => PILLARS.find((p) => p.key === key)?.short ?? key ?? '';

const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

module.exports = { shortDate, date, dateTime, calendarDate, sortable, money, label, shortPillar, initials };
