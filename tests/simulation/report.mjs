import { audit } from './audit.mjs';
import { resort } from './resort.mjs';
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.simulation/output');
const file = (name) => resolve(root, name);
const outputs = [
  'catalog.json',
  'catalog.html',
  'evidence.json',
  'report.json',
  'report.html',
  'payments.log',
  'failures.log',
  'stress.log',
  'browser.log',
];
const savedRuns = [30, 60, 90];
const archiveFiles = ['evidence.json', 'report.json', 'report.html'];
const archived = (days, name) => days + 'days-' + name;
export function write(name, value) {
  if (!outputs.includes(name)) throw Error('Unknown output');
  mkdirSync(root, { recursive: true });
  writeFileSync(file(name) + '.tmp', typeof value === 'string' ? value : JSON.stringify(value));
  renameSync(file(name) + '.tmp', file(name));
  return file(name);
}
export function reset() {
  for (const name of outputs) for (const suffix of ['', '.tmp']) rmSync(file(name) + suffix, { force: true });
  for (const days of savedRuns)
    for (const name of archiveFiles) rmSync(file(archived(days, name)), { force: true });
}
export function readEvidence() {
  return JSON.parse(readFileSync(file('evidence.json'), 'utf8'));
}
const money = (value) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value / 100);
const esc = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const page = (
  title,
  subtitle,
  body,
) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Fedenia Cove</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#112f52;font:16px/1.5 system-ui;background:#f3f7fb}
header{background:#1256a0;color:white;padding:42px 5%}header small{font-weight:650;letter-spacing:.13em}
h1,h2,p{margin:0}h1{font-size:clamp(26px,4vw,48px);letter-spacing:-.04em}h2{margin:30px 0 12px;font-size:21px}
main{max-width:1350px;margin:0 auto;padding:0 5% 48px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,236px),1fr));gap:14px}
article,.table,details{background:white;border:1px solid #d8e4ed;border-radius:12px;overflow:hidden}
article div,details{padding:16px}article p,td,main small{font-size:14px}article b{font-size:23px;display:block;color:#1256a0}
.bars{display:flex;gap:3px;height:135px;align-items:end;border-bottom:1px solid #1256a0;background:linear-gradient(#e3eef9,#f3f7fb)}
.bars div{background:#1256a0;flex:1;min-width:0}.bars div:hover{background:#097c84}.ends{display:flex;justify-content:space-between}
@media(max-width:650px){.bars{gap:1px}}
img{display:block;width:100%;aspect-ratio:1.7;object-fit:cover}
.table{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}
td,th{padding:10px;text-align:right;border-bottom:1px solid #e6eef3}th{font-size:13px;background:#e8f1fa}
td:first-child,th:first-child{text-align:left}.error{color:#94232a}.ok{color:#156348}
summary{cursor:pointer;font-weight:bold}details,footer{margin-top:22px}a{color:#1256a0}code{overflow-wrap:anywhere}
@media print{.table{overflow:visible}td,th{padding:4px;font-size:9px}}
</style><header><small>FEDENIA COVE &nbsp; / &nbsp; LOCAL SIMULATION</small><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></header>
<main>${body}<footer><small>Fictional guests and inventory. All times are Manila local. No funds were transferred.</small></footer></main></html>`;
const card = (label, value) => `<article><div><small>${esc(label)}</small><b>${esc(value)}</b></div></article>`;
export function catalog(start) {
  const data = resort(start);
  write('catalog.json', data);
  const cards = data.rooms
    .map(
      (
        r,
      ) => `<article><img alt="" src="../../apps/website/public/booking-concepts/${data.photos[r.photoIds[0]]}-card.webp">
    <div><strong>${esc(r.name)}</strong><p>${r.capacity} ${r.capacity === 1 ? 'unit' : 'units'} · Up to ${r.occupancy} guests each</p>
    <p>${r.rates.map((rate) => (rate.kind === 'day' ? 'Day use' : 'Nightly') + ' ' + money(rate.price)).join('<br>')}</p>
    <small>${r.cleaning} min cleaning</small></div></article>`,
    )
    .join('');
  const path = write(
    'catalog.html',
    page(
      'Mock accommodation catalog',
      '20 types · 50 physical units · Existing resort photos',
      '<h2>Rooms, villas and day visits</h2><section class="grid">' + cards + '</section>',
    ),
  );
  console.log('Catalog:', path);
}
export function publish(run) {
  const { issues, totals, daily } = audit(run);
  const counts = {};
  const rows = run.activity.map((row, i) => {
    for (const [key, n] of Object.entries(row)) if (key !== 'date') counts[key] = (counts[key] ?? 0) + n;
    return { ...row, ...daily[i] };
  });
  const { days, start, seed, demand, postgres } = run;
  const replay =
    'npm run simulation -- --start=' +
    start +
    ' --days=' +
    days +
    ' --seed=' +
    seed +
    ' --demand=' +
    demand +
    (postgres ? '' : ' --memory');
  const net = totals.collected - totals.refunded;
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  const occupied = sum('occupied'),
    sellable = sum('sellable');
  const percentage = (used, capacity) => (capacity ? ((used * 100) / capacity).toFixed(1) + '%' : 'Unavailable');
  const summary = {
    days,
    start,
    seed,
    demand,
    postgres: !!postgres,
    counts,
    totals: { ...totals, net, occupied, sellable, roomRevenue: sum('roomRevenue') },
    issues,
    daily: rows,
    replay,
  };
  write('report.json', JSON.stringify(summary, null, 2));
  const cards = [
    ['Attempts', counts.attempts],
    ['Confirmed at purchase', counts.confirmed],
    ['Sold out for request', counts.unavailable],
    ['Expired holds', counts.expired],
    ['Booked value', money(totals.booked)],
    ['Net receipts', money(net)],
    ['Refunds', money(totals.refunded)],
    ['Outstanding', money(totals.outstanding)],
  ]
    .map((pair) => card(...pair))
    .join('');
  const bars = rows
    .map(
      (r) =>
        `<div title="${esc(r.date)} · ${percentage(r.occupied, r.sellable)}" style="height:${r.sellable ? (100 * r.occupied) / r.sellable : 0}%"></div>`,
    )
    .join('');
  const dailyRows = rows
    .map(
      (r) =>
        '<tr>' +
        [
          r.date,
          percentage(r.occupied, r.sellable),
          money(r.roomRevenue),
          r.attempts,
          r.confirmed,
          r.unavailable,
          r.cancelled,
          r.checkIns,
          r.checkOuts,
          r.noShows,
          money(r.collected),
          money(r.refunded),
        ]
          .map((x) => '<td>' + esc(x) + '</td>')
          .join('') +
        '</tr>',
    )
    .join('');
  const html = page(
    days + ' days of resort operations',
    start +
      ' to ' +
      rows.at(-1).date +
      ' · Seed ' +
      seed +
      ' · ' +
      (postgres ? 'PostgreSQL checkpoints' : 'In memory'),
    `<h2 class="${issues.length ? 'error' : 'ok'}">${issues.length ? issues.length + ' discrepancies' : 'All simulation checks passed'}</h2>
    ${issues.length ? '<ol>' + issues.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' : ''}
    <section class="grid">${cards}</section>
    <h2>Overnight occupancy · ${percentage(occupied, sellable)}</h2>
    <p>${occupied} of ${sellable} sellable room nights · ${money(sum('roomRevenue'))} in room revenue</p>
    <div class="bars" aria-hidden="true">${bars}</div><div class="ends"><small>${esc(start)}</small><small>${esc(rows.at(-1).date)}</small></div>
    <h2>Stay activity</h2>
    <p>${counts.cancelled} cancellations · ${counts.noShows} no-shows · ${counts.extensions} extensions · ${counts.closures} closures · ${counts.returning} repeat bookings</p>
    <p>${counts.declines} declined attempts · ${counts.retries} repeated payment requests · ${counts.checkIns} arrivals · ${counts.checkOuts} departures</p>
    <h2>Daily desk totals</h2>
    <div class="table"><table><thead><tr><th>Date</th><th>Occupancy</th><th>Room revenue</th><th>Attempts</th><th>Confirmed</th><th>Unavailable</th><th>Cancelled</th><th>In</th><th>Out</th><th>No-show</th><th>Collected</th><th>Refunded</th></tr></thead><tbody>${dailyRows}</tbody></table></div>
    <details><summary>How to read and replay this run</summary>
    <p>Confirmations include later cancellations and no-shows. Booked value includes only stays still confirmed. Net receipts include retained no-show payments. Outstanding balances include guests due after the last day.</p>
    <p><code>${esc(replay)}</code></p><a href="catalog.html">View inventory</a> · <a href="report.json">Daily results</a> · <a href="evidence.json">Event log and records</a></details>`,
  );
  const path = write('report.html', html);
  if (savedRuns.includes(days)) {
    for (const name of archiveFiles) {
      if (name === 'report.html') {
        const links = html.replace(/href="(report|evidence)\.json"/g, 'href="' + days + 'days-$1.json"');
        writeFileSync(file(archived(days, name)), links);
      } else copyFileSync(file(name), file(archived(days, name)));
    }
  }
  console.table(counts);
  console.table(
    Object.fromEntries(
      Object.entries({ ...totals, net, roomRevenue: sum('roomRevenue') }).map(([key, n]) => [key, money(n)]),
    ),
  );
  console.log('Overnight occupancy:', percentage(occupied, sellable));
  console.log('Discrepancies:', issues.length, '\nReport:', path, '\nReplay:', replay);
  if (issues.length) {
    console.error(issues.slice(0, 12).join('\n'));
    process.exitCode = 1;
  }
}
