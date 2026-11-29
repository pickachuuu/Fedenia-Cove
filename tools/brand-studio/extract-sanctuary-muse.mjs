import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(here, '../../brand/ideas');
const sourcePath = path.join(output, 'svg/03-the-sanctuary-seal-mark.svg');
const source = await fs.readFile(sourcePath, 'utf8');
const d = source.match(/<path d="([^"]+)"/)[1];
const contours = d.split(/(?=M )/).filter(Boolean).map((data, index) => {
  const nums = data.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const xs = nums.filter((_, i) => i % 2 === 0);
  const ys = nums.filter((_, i) => i % 2 === 1);
  return { index, data, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
});
const outer = contours[21];
assert.ok(outer.top > 330 && outer.top < 335 && outer.bottom > 1000 && outer.right < 801, 'Sanctuary source changed; recheck portrait contour selection.');
// These are the existing woman's outer contour and its original facial, hair,
// clothing, and hand details. Copy their coordinate strings without changing them.
// Contour 61 belongs to the adjacent column, despite falling inside the portrait bounds.
const selected = contours.filter(c => c.index !== 61 && c.left >= outer.left - 0.01 && c.right <= outer.right + 0.01 && c.top >= outer.top - 0.01 && c.bottom <= outer.bottom + 5);
assert.equal(selected.length, 29);
assert.ok(selected.some(c => c.index === 58), 'Original hollow index-finger contour must be retained.');
const portraitData = selected.map(c => c.data).join(' ');
for (const contour of selected) assert.ok(d.includes(contour.data));
const left = Math.floor(Math.min(...selected.map(c => c.left))) - 20;
const top = Math.floor(Math.min(...selected.map(c => c.top))) - 20;
const width = Math.ceil(Math.max(...selected.map(c => c.right))) - left + 20;
const height = Math.ceil(Math.max(...selected.map(c => c.bottom))) - top + 20;
const portrait = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="currentColor" style="color:#1256A0"><title>Quiet Muse — exact portrait from The Sanctuary Seal</title><g transform="translate(${-left} ${-top})"><path d="${portraitData}" fill-rule="evenodd"/></g></svg>`;
await fs.writeFile(path.join(output, 'originals/01-the-quiet-muse-extracted.svg'), portrait);
await sharp(Buffer.from(portrait)).png().toFile(path.join(output, 'originals/01-the-quiet-muse.png'));
await fs.writeFile(path.join(output, 'sanctuary-extraction.json'), JSON.stringify({
  method: 'Exact existing SVG contours copied from the Sanctuary Seal; no generation, redrawing, or retracing of portrait geometry.',
  source: 'svg/03-the-sanctuary-seal-mark.svg',
  sourceSHA256: createHash('sha256').update(source).digest('hex'),
  contourIndices: selected.map(c => c.index),
  coordinatesUnchanged: true,
  extractedPortrait: 'originals/01-the-quiet-muse-extracted.svg'
}, null, 2));
console.log(`Copied ${selected.length} original Sanctuary portrait contours verbatim, including its hand and transparent interiors.`);
