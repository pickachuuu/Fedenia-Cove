import type { Communication } from './communications.ts';

import header from './booking-header.json' with { type: 'json' };

export const bookingHeader = { filename: 'booking-header.jpg', content_id: 'booking-header', content: header.jpeg };
type Content = Pick<Communication, 'subject' | 'body' | 'kind'>;

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, key => entities[key]);

const rule = '1px solid #dbe5ef';
const muted = 'color:#516579;font-size:13px';
const table = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;border-collapse:collapse;font:15px/1.45 Arial,sans-serif;color:#18344f;overflow-wrap:anywhere">';

function dateCell(label: string, value: string, second = false) {
  const [date, time] = value.split(' at ');
  const spacing = second ? 'border-left:' + rule + ';padding-left:16px' : 'padding-right:12px';
  return `<td width="50%" valign="top" style="${spacing}">
    <span style="${muted}">${label}</span><br>
    <strong style="font-size:16px">${escapeHtml(date)}</strong><br>
    <span style="font-size:14px">${escapeHtml(time)}</span></td>`;
}

function detailRow(label: string, value: string, emphasis = false) {
  const style = emphasis
    ? 'padding:10px 0 0;border-top:' + rule + ';color:#1256a0;font-size:17px;font-weight:bold'
    : 'padding:3px 0';
  return `<tr><td style="${style}">${escapeHtml(label)}</td>
    <td align="right" style="${style};font-variant-numeric:tabular-nums">${escapeHtml(value)}</td></tr>`;
}

// Both saved formats have a reference, accommodations and two scheduled times.
// Unknown snapshots fall back to the complete escaped text below.
function staySummary(text: string) {
  const [reference, rooms, ...lines] = text.split('\n');
  const prefix = 'Booking reference: ';
  if (!reference.startsWith(prefix) || !rooms) return;
  const dates = lines.find(line => line.includes(' – '))?.split(' – ') ??
    lines.filter(line => /^(?:Original )?(?:arrival|departure): /i.test(line)).map(line => line.slice(line.indexOf(': ') + 2));
  if (dates.length !== 2 || !dates.every(date => date.includes(' at '))) return;
  const original = lines.some(line => line.startsWith('Original arrival:'));
  const extra = lines.filter(line => !line.includes(' – ') && !/^(?:Original )?(?:arrival|departure): /i.test(line));
  if (extra.some(line => !line.includes(': '))) return;
  const units = rooms.replace(/^Accommodation: /, '').split(/, (?=\d+ × )/);
  const unitRows = units.map(unit => {
    const group = unit.match(/^(\d+) × (.+)$/);
    return `<tr><td style="padding:3px 8px 3px 0">${escapeHtml(group?.[2] ?? unit)}</td>
      <td width="48" align="right" valign="top" style="padding:3px 0">${group ? '× ' + group[1] : ''}</td></tr>`;
  }).join('');
  const guests = extra.find(line => /^Guests: \d+$/.test(line));
  const count = guests?.slice('Guests: '.length);
  const fields = extra.filter(line => line !== guests).map(line => {
    const at = line.indexOf(': ');
    return detailRow(line.slice(0, at), line.slice(at + 2));
  }).join('');
  return `<div style="padding:4px 0 20px">
    ${table}<tr><td style="${muted};padding-bottom:10px">Booking reference</td>
      <td align="right" style="padding-bottom:10px;font-weight:bold;color:#1256a0">${escapeHtml(reference.slice(prefix.length))}</td></tr></table>
    ${table}<tr><td style="border-top:${rule};border-bottom:${rule};padding:14px 0">
      ${table}<tr>${dateCell(original ? 'Original arrival' : 'Arrival', dates[0])}${dateCell(original ? 'Original departure' : 'Departure', dates[1], true)}</tr></table>
    </td></tr></table>
    ${table}<tr><td style="padding:14px 0 3px;${muted}">Accommodation</td>
      <td align="right" style="padding:14px 0 3px;${muted}">${count ? count + (count === '1' ? ' guest' : ' guests') : ''}</td></tr></table>
    ${table}${unitRows}</table>
    ${fields ? table + '<tr><td colspan="2" height="10"></td></tr>' + fields + '</table>' : ''}
  </div>`;
}

function paymentSummary(text: string) {
  const match = text.match(/^Total: (.+)\nPaid: (.+)\n(Balance|Overpayment): (.+)$/);
  if (!match) return;
  return `<div style="padding-bottom:24px">
    ${table}<tr><td colspan="2" style="border-top:${rule};padding:14px 0 6px;font-weight:bold;font-size:16px">Payment summary</td></tr>
    ${detailRow('Total', match[1])}${detailRow('Paid', match[2])}
    <tr><td colspan="2" height="7" style="font-size:0;line-height:0">&nbsp;</td></tr>
    ${detailRow(match[3], match[4], true)}</table></div>`;
}

// Render the saved snapshot, so a later change to guest details cannot rewrite history.
export function bookingEmailHtml(message: Content, mode: 'email' | 'preview' = 'email') {
  const src = mode === 'preview' ? 'data:image/jpeg;base64,' + header.jpeg : 'cid:' + bookingHeader.content_id;
  const paragraphs = message.body.split('\n\n').map((text, index) => {
    const summary = index === 2 ? staySummary(text) : index === 3 ? paymentSummary(text) : undefined;
    if (summary) return summary;
    const rows = escapeHtml(text).replace(/\n/g, '<br>');
    return '<p style="margin:0 0 16px;overflow-wrap:anywhere">' + rows + '</p>';
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(message.subject)}</title></head>
<body style="margin:0;background:#f4f7fa;color:#18344f;font:15px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:white;text-align:left">
<tr><td style="padding:0;background:#1256a0"><img src="${src}" width="560" alt="Fedenia Cove" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:white;font:bold 18px/48px Arial,sans-serif;text-align:center"></td></tr>
<tr><td style="padding:20px 24px 4px">
<p style="margin:0;color:#745315;font-size:13px">Test email · Sample booking only</p>
<h1 style="margin:6px 0 18px;font-size:22px;line-height:1.3;color:#1256a0">${escapeHtml(message.subject.split(' · ')[0])}</h1>
${paragraphs}</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #dbe5ef;font-size:13px;color:#516579">All times are Philippine time (UTC+8).</td></tr>
</table></td></tr></table></body></html>`;
}
