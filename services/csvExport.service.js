/**
 * FILE: services/csvExport.service.js
 *
 * PURPOSE: Convert a filtered CRM query result into a CSV download. ADMIN ONLY — route must enforce requireRole('admin').
 * USED BY: Page 5
 *
 * Values that start with = + - @ (or a tab / carriage return) get a leading apostrophe, so a
 * spreadsheet shows them as text instead of running them as formulas (CSV injection). Contact
 * details come from a public form, so this matters.
 */

function cell(value) {
  if (value == null) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {object[]} rows
 * @param {{ header: string, value: (row) => any }[]} columns
 * @returns {string} CSV text with a UTF-8 byte-order mark, so Excel reads accented names correctly
 */
function toCsv(rows, columns) {
  const lines = [columns.map((c) => cell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

module.exports = { toCsv };
