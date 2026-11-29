import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../brand/ideas');
const candidates = process.env.BRAND_BROWSER ? [process.env.BRAND_BROWSER] : [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
let executablePath;
for (const candidate of candidates) {
  try { await fs.access(candidate); executablePath = candidate; break; } catch {}
}
if (!executablePath) throw new Error('Set BRAND_BROWSER to your Chrome or Edge executable path.');
const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
assert.ok(!html.includes('__BRAND_DATA__'));
const svgFiles = (await fs.readdir(path.join(root, 'svg'))).filter(name => name.endsWith('.svg'));
const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'));
const conceptCount = manifest.concepts.length;
const paletteCount = manifest.palettes.length;
const extraction = JSON.parse(await fs.readFile(path.join(root, 'sanctuary-extraction.json'), 'utf8'));
const sanctuary = await fs.readFile(path.join(root, extraction.source), 'utf8');
const originalContours = sanctuary.match(/<path d="([^"]+)"/)[1].split(/(?=M )/).filter(Boolean);
const exactPortraitData = extraction.contourIndices.map(index => originalContours[index]).join(' ');
for (const filename of ['originals/01-the-quiet-muse-extracted.svg', 'svg/01-the-quiet-muse-mark.svg', 'svg/01-the-quiet-muse-master.svg']) {
  assert.ok((await fs.readFile(path.join(root, filename), 'utf8')).includes(`d="${exactPortraitData}"`), `${filename} changed the Sanctuary portrait geometry`);
}
assert.equal(svgFiles.length, conceptCount * (paletteCount + 2));
const sealOriginal = sanctuary.match(/<path d="([^"]+)"/)[1].split(/(?=M )/).filter(Boolean);
const variant = await fs.readFile(path.join(root, 'svg/09-the-santorini-sanctuary-mark.svg'), 'utf8');
const gatewayOriginal = (await fs.readFile(path.join(root, 'svg/02-the-aegean-gateway-mark.svg'), 'utf8')).match(/<path d="([^"]+)"/)[1];
for (const id of ['10-the-parchment-gateway','11-the-hellenic-scroll']) {
  assert.ok((await fs.readFile(path.join(root,'svg',`${id}-master.svg`),'utf8')).includes(`d="${gatewayOriginal}"`), 'Parchment variant changed the gateway frame');
}
assert.ok(variant.includes(`d="${sealOriginal.slice(0,71).join(' ')}"`), 'Sanctuary variant changed its approved portrait or frame');
for (const landscape of sealOriginal.slice(71)) assert.ok(!variant.includes(landscape), 'Sun or water remains in new Sanctuary variant');
const cameoBefore = await fs.readFile(path.join(root, 'originals/archive/05-the-cove-cameo-before-sun-removal.svg'), 'utf8');
const cameoAfter = await fs.readFile(path.join(root, 'svg/05-the-cove-cameo-mark.svg'), 'utf8');
const cameoOriginalContours = cameoBefore.match(/<path d="([^"]+)"/)[1].split(/(?=M )/).filter(Boolean);
for (const index of [59,63,66,69,70]) assert.ok(!cameoAfter.includes(cameoOriginalContours[index]), 'Cameo sun or water remains');
for (const name of svgFiles) {
  const source = await fs.readFile(path.join(root, 'svg', name), 'utf8');
  assert.match(source, /<path /);
  assert.ok(!source.includes('<image'), `${name} contains a raster image`);
  assert.ok(!source.includes('<text'), `${name} requires a font`);
  assert.match(source, /viewBox="0 0 /);
}
const errors = [];
const externalRequests = [];
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url())) externalRequests.push(request.url()); });
  await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
  assert.equal(await page.locator('.concept').count(), conceptCount);
  assert.equal(await page.locator('.logo').count(), conceptCount * paletteCount);
  assert.equal(await page.locator('button,input,select,a,header,footer,dialog,h1,h2,h3').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(await page.locator('.logo').first().evaluate(el => getComputedStyle(el).color), 'rgb(18, 86, 160)');
  assert.equal(await page.locator('.logo').nth(1).evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
  assert.equal(await page.locator('.logo svg').nth(1).evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.logo svg')].every(svg => svg.getBoundingClientRect().width > 0 && svg.getBoundingClientRect().height > 0)), true);
  await page.screenshot({ path: path.join(root, 'preview/gallery-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(root, 'preview/gallery-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  console.log(`Verified: ${conceptCount} logo concepts, ${conceptCount * paletteCount} displayed color variations, no controls or decorative sections, responsive layouts, offline loading, and unchanged source geometry.`);
} finally {
  await browser.close();
}
