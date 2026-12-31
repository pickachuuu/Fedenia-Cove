import type { Communication } from './communications.ts';

import header from './booking-header.json' with { type: 'json' };

// Email-safe PNG export of apps/website/src/assets/folio-cove.svg.
import cove from './booking-cove.json' with { type: 'json' };
// Byte-for-byte copies of the website's booking-concepts/{villa,room}-1-thumb.webp.
// Static imports keep the fictional gallery available in both Next and Supabase.
import samples from './booking-samples.json' with { type: 'json' };

export const bookingCove = { filename: 'booking-cove.png', content_id: 'booking-cove', content: cove.png };
export const bookingHeader = { filename: 'booking-header.jpg', content_id: 'booking-header', content: header.jpeg };
const sampleVilla = { filename: 'sample-villa.webp', content_id: 'sample-villa', content: samples.villa };
const sampleRoom = { filename: 'sample-room.webp', content_id: 'sample-room', content: samples.room };
export const bookingImages = [bookingHeader, bookingCove, sampleVilla, sampleRoom];
type Content = Pick<Communication, 'subject' | 'body' | 'kind' | 'rooms'> & Partial<Pick<Communication, 'guestId'>>;
type Mode = 'email' | 'preview';

function inlineImage(image: typeof bookingHeader, mode: Mode) {
  const format = image.filename.split('.').pop();
  return mode === 'preview' ? 'data:image/' + (format === 'jpg' ? 'jpeg' : format) + ';base64,' + image.content
    : 'cid:' + image.content_id;
}

function roomImages(message: Content, mode: Mode, covers: (string | undefined)[]) {
  if (message.guestId !== 'sample' || !message.rooms) return covers;
  return message.rooms.map(({ id, name }, index) => {
    if (covers[index]) return covers[index];
    if (id === 'villa' && name === 'Sample Cove Villa') return inlineImage(sampleVilla, mode);
    if (id === 'guest-room' && name === 'Sample Guest Room') return inlineImage(sampleRoom, mode);
  });
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, key => entities[key]);

const rule = '1px solid #dbe5ef';
const muted = 'color:#516579;font-size:13px';
const table = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;border-collapse:collapse;font:15px/1.45 Arial,sans-serif;color:#102c48;overflow-wrap:anywhere">';

// Only derive a stamp from the known saved date format. Keep legacy dates verbatim.
function calendarDay(value: string) {
  const date = value.split(' at ')[0];
  const match = date.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (!match) return;
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(match[1]);
  const day = new Date(Date.UTC(Number(match[3]), month, Number(match[2])));
  if (day.getUTCMonth() === month && day.getUTCDate() === Number(match[2])) return day.getTime() / 86_400_000;
}

function nightStamp(dates: string[]) {
  const [start, end] = dates.map(calendarDay);
  if (start === undefined || end === undefined || end <= start) return '';
  const nights = end - start;
  return `<td width="64" align="center">
    <div style="width:50px;padding:6px 0;border:1px dashed #1256a0;border-radius:50%;outline:1px solid #1256a0;outline-offset:3px;transform:rotate(-9deg);color:#1256a0;font:11px/14px Arial,sans-serif">
      <span style="font:24px/24px Georgia,serif">${nights}</span><br>${nights === 1 ? 'night' : 'nights'}
    </div></td>`;
}

function dateCell(label: string, value: string, second = false) {
  const [date, time] = value.split(' at ');
  return `<td align="${second ? 'right' : 'left'}" style="padding:4px 0">
    <span style="${muted}">${label}</span><br>
    <strong style="font-size:15px">${escapeHtml(date)}</strong><br>
    <span style="font-size:14px">${escapeHtml(time)}</span></td>`;
}

function detailRow(label: string, value: string, emphasis = false) {
  const style = emphasis
    ? 'padding:10px 0 0;border-top:' + rule + ';color:#1256a0;font-size:17px;font-weight:bold'
    : 'padding:3px 0';
  const formatted = escapeHtml(value).replace(/(\d{1,2}:\d{2}) (AM|PM)$/, '$1&nbsp;$2');
  return `<tr><td style="${style}">${escapeHtml(label)}</td>
    <td align="right" style="${style};font-variant-numeric:tabular-nums">${formatted}</td></tr>`;
}

function ticket(title: string, reference: string, illustration: string, content: string) {
  return `<div style="overflow-wrap:anywhere;margin:22px 0 24px;border:1px solid #dbe5ef;border-radius:16px;overflow:hidden;background:white;box-shadow:0 6px 18px rgba(16,56,95,.08)">
    ${table}<tr>
      <td bgcolor="#1256a0" style="border-radius:15px 0 0 0;padding:14px 0 14px 16px;color:white">
        <h2 style="margin:0 0 4px;font:normal 26px/1.15 Georgia,serif">${escapeHtml(title)}</h2>
        ${reference ? `<strong style="font-size:14px;overflow-wrap:anywhere">${escapeHtml(reference)}</strong>` : ''}
      </td>
      <td bgcolor="#1256a0" width="44%" valign="bottom" align="right" style="border-radius:0 15px 0 0">
        <img src="${illustration}" alt="" width="186" style="display:block;width:100%;max-width:186px;height:auto">
      </td>
    </tr></table>${content}</div>`;
}

function actionButton(label: string, url?: string) {
  // Keep a filled button even in clients that strip background styles from links.
  const style = 'display:block;border:12px solid #1256a0;border-left-width:24px;border-right-width:24px;border-radius:28px;background-color:#1256a0;color:#ffffff!important;font:bold 16px/22px Arial,sans-serif;text-decoration:none!important';
  const action = url ? `<a href="${escapeHtml(url)}" style="${style}"><span style="color:#ffffff;text-decoration:none">${label}</span></a>`
    : `<span style="${style}">${label}</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td align="center" style="padding:18px 0 22px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
        <tr><td align="center" bgcolor="#1256a0" style="border-radius:28px;mso-padding-alt:12px 24px">${action}</td></tr>
      </table>
    </td></tr></table>`;
}

const privateLink = /^https?:\/\/[^/\s]+\/manage-booking\/#[-a-f0-9]+$/;

function accessTicket([reference, instructions, link, expiry]: string[], illustration: string, mode: 'email' | 'preview') {
  const live = mode === 'email' && privateLink.test(link);
  return ticket('Private access', reference, illustration, `
    <div style="padding:20px 16px 0;text-align:center">${escapeHtml(instructions)}</div>
    ${actionButton('Open my booking', live ? link : undefined)}
    <div style="background:#edf5fc;border-top:1px dashed #98b6d2;padding:12px 16px;text-align:center;${muted}">
      ${escapeHtml(expiry || 'Single use · Valid for 15 minutes')}${live ? '' : '<br>This sample link is inactive.'}
    </div>`);
}

// Both saved formats have a reference, accommodations and two scheduled times.
// Unknown snapshots fall back to the complete escaped text below.
function staySummary(text: string, illustration: string, covers: (string | undefined)[], payment?: string) {
  const [reference, rooms, ...lines] = text.split('\n');
  const prefix = 'Booking reference: ';
  if (!reference.startsWith(prefix) || !rooms) return;
  const dates = lines.find(line => line.includes(' – '))?.split(' – ') ??
    lines.filter(line => /^(?:Original )?(?:arrival|departure): /i.test(line)).map(line => line.slice(line.indexOf(': ') + 2));
  if (dates.length !== 2 || !dates.every(date => date.includes(' at '))) return;
  const dayVisit = dates[0].split(' at ')[0] === dates[1].split(' at ')[0];
  const original = lines.some(line => line.startsWith('Original arrival:'));
  const extra = lines.filter(line => !line.includes(' – ') && !/^(?:Original )?(?:arrival|departure): /i.test(line));
  if (extra.some(line => !line.includes(': '))) return;
  const units = rooms.replace(/^Accommodation: /, '').split(/, (?=\d+ × )/);
  const hasPhotos = covers.length === units.length && covers.some(Boolean);
  const unitRows = units.map((unit, index) => {
    const src = covers[index];
    const photo = hasPhotos ? `<td width="88" valign="middle" style="padding:8px 0">
      ${src ? `<img src="${escapeHtml(src)}" width="76" height="57" alt="" style="display:block;width:76px;height:57px;object-fit:cover;border-radius:8px;border:0">` : ''}
    </td>` : '';
    const group = unit.match(/^(\d+) × (.+)$/);
    return `<tr>${photo}<td valign="middle" style="padding:8px 4px 8px 0;font-weight:bold">${escapeHtml(group?.[2] ?? unit)}</td>
      <td width="36" align="right" valign="middle" style="padding:3px 0">${group ? '× ' + group[1] : ''}</td></tr>`;
  }).join('');
  const guests = extra.find(line => /^Guests: \d+$/.test(line));
  const count = guests?.slice('Guests: '.length);
  const fields = extra.filter(line => line !== guests).map(line => {
    const at = line.indexOf(': ');
    return detailRow(line.slice(0, at), line.slice(at + 2));
  }).join('');
  return ticket(dayVisit ? 'Your visit' : 'Your stay', reference, illustration, `
    <div style="padding:16px">
      ${table}<tr>${dateCell(original ? 'Original arrival' : dayVisit ? 'Visit starts' : 'Check-in', dates[0])}${nightStamp(dates)}${dateCell(original ? 'Original departure' : dayVisit ? 'Visit ends' : 'Check-out', dates[1], true)}</tr></table>
      <div style="border-top:${rule};margin-top:14px;padding-top:14px">
        ${table}<tr><td style="${muted}">Accommodation</td>
          <td align="right" style="${muted}">${count ? count + (count === '1' ? ' guest' : ' guests') : ''}</td></tr></table>
        ${table}${unitRows}</table>
      </div>
    </div>
    ${fields || payment ? slip(fields + (payment ?? '')) : ''}`);
}

function slip(rows: string) {
  return `<div style="background:#edf5fc;border-top:1px dashed #98b6d2;padding:14px 16px 18px">
    ${table}${rows}</table></div>`;
}

function paymentSummary(text: string) {
  const match = text.match(/^Total: (.+)\nPaid: (.+)\n(Balance|Overpayment): (.+)$/);
  if (!match) return;
  return `<tr><td colspan="2" style="padding:4px 0 8px;font:normal 21px/1.3 Georgia,serif">Payment summary</td></tr>
    ${detailRow('Total', match[1])}${detailRow('Paid', match[2])}
    <tr><td colspan="2" height="7" style="font-size:0;line-height:0">&nbsp;</td></tr>
    ${detailRow(match[3], match[4], true)}`;
}

// Render the saved snapshot, so a later change to guest details cannot rewrite history.
export function bookingEmailHtml(message: Content, mode: Mode = 'email', covers: (string | undefined)[] = [], manageUrl?: string) {
  const src = inlineImage(bookingHeader, mode);
  const illustration = inlineImage(bookingCove, mode);
  const blocks = message.body.split('\n\n');
  if (blocks.length === 2 && privateLink.test(blocks[1])) blocks.unshift('');
  const payment = blocks[3] && paymentSummary(blocks[3]);
  const stay = blocks[2] && staySummary(blocks[2], illustration, roomImages(message, mode, covers), payment);
  // Older private links predate the dedicated template kind.
  const access = message.kind === 'access' || privateLink.test(blocks[2]);
  const request = message.kind === 'update' && /^(?:(Change|Cancellation) request · |Checkout payment )/.test(blocks[0]) &&
    blocks[1]?.startsWith('Booking ');
  const paragraphs = blocks.map((text, index) => {
    if (access && blocks.length >= 3) {
      if (index === 0) return accessTicket(blocks, illustration, mode);
      if (index < (message.kind === 'access' ? 4 : 3)) return '';
    }
    if (request && index < 2) {
      if (index === 1) return '';
      return ticket('Your request', 'Booking reference: ' + blocks[1].slice('Booking '.length), illustration,
        `<div style="padding:16px;font-weight:bold">${escapeHtml(text)}</div>`);
    }
    if (index === 2 && stay) return stay;
    if (index === 3 && payment) return stay ? '' : slip(payment);
    if (text === 'Manage Booking on the resort website using your booking reference and email.' ||
        text === 'Open Manage Booking on the resort website to review your reservation.') {
      return `<p style="margin:0 0 16px">${escapeHtml(text)}</p>` +
        actionButton('Manage Booking', mode === 'email' ? manageUrl : undefined);
    }
    const rows = escapeHtml(text).replace(/\n/g, '<br>');
    return '<p style="margin:0 0 16px;overflow-wrap:anywhere">' + rows + '</p>';
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(message.subject)}</title></head>
<body style="margin:0;background:#f4f7fa;color:#102c48;font:15px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;max-width:560px;background:white;text-align:left;overflow-wrap:anywhere">
<tr><td style="padding:0;background:#1256a0"><img src="${src}" width="560" alt="Fedenia Cove" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:white;font:bold 18px/48px Arial,sans-serif;text-align:center"></td></tr>
<tr><td style="padding:22px 4% 4px">
<p style="margin:0;color:#496075;font-size:13px">Test email · Sample booking only</p>
<h1 style="margin:6px 0 18px;font:normal 32px/1.2 Georgia,serif;color:#102c48">${escapeHtml(message.subject.split(' · ')[0])}</h1>
${paragraphs}</td></tr>
<tr><td style="padding:14px 4%;border-top:1px solid #dbe5ef;font-size:13px;color:#516579">All times are Philippine time (UTC+8).</td></tr>
</table></td></tr></table></body></html>`;
}
