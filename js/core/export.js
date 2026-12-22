// Files you can take elsewhere: spreadsheets and calendar reminders.

import { addDays } from './format.js';

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(Math.round(value * 100) / 100);
  let t = String(value);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export const toCSV = (headers, rows) => [headers, ...rows].map((r) => r.map(cell).join(',') + '\r\n').join('');

const plain = (iso) => iso.replace(/-/g, '');
const escapeText = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function calendarFile({ id, title, date, notes = '' }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Packs//Restock//EN',
    'BEGIN:VEVENT',
    `UID:restock-${id}-${plain(date)}@packs`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
    `DTSTART;VALUE=DATE:${plain(date)}`,
    `DTEND;VALUE=DATE:${plain(addDays(date, 1))}`,
    `SUMMARY:${escapeText(title)}`,
    ...(notes ? [`DESCRIPTION:${escapeText(notes)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(title)}`,
    'TRIGGER;RELATED=START:PT9H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function googleCalendarLink({ title, date, notes = '' }) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${plain(date)}/${plain(addDays(date, 1))}`,
    details: notes,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}
