import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import potrace from 'potrace';
import * as fontkit from 'fontkit';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../brand/ideas');
const { data: emblemData, info: emblemInfo } = await sharp(path.join(root, 'originals/minglanilla-domed-emblem.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const mask = Buffer.alloc(emblemInfo.width * emblemInfo.height);
for (let i = 0; i < mask.length; i++) mask[i] = emblemData[i * 4 + 3] >= 150 ? 0 : 255;
const bitmap = await sharp(mask, { raw: { width: emblemInfo.width, height: emblemInfo.height, channels: 1 } }).trim({ background: '#FFFFFF', threshold: 1 }).median(3).png().toBuffer();
const bitmapInfo = await sharp(bitmap).metadata();
const tracedEmblem = await new Promise((resolve, reject) => potrace.trace(bitmap, { threshold: 128, turdSize: 12, optTolerance: 0.2, color: 'currentColor', background: 'transparent' }, (error, result) => error ? reject(error) : resolve(result)));
const emblemPath = tracedEmblem.match(/<path\b[^>]*d="([^"]+)"/)[1];
const emblemSource = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bitmapInfo.width} ${bitmapInfo.height}" fill="currentColor"><path d="${emblemPath}" fill-rule="evenodd"/></svg>`;
await fs.writeFile(path.join(root, 'originals/minglanilla-domed-emblem.svg'), emblemSource);
const letteringSource = await fs.readFile(path.join(root, 'svg/07-the-cliffside-cove-master.svg'), 'utf8');
const [, , emblemWidth, emblemHeight] = emblemSource.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
const emblem = emblemSource.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/g, '');
const letteringPath = letteringSource.match(/<path d="([^"]+)"/)[1];
const contours = letteringPath.split(/(?=M )/).filter(Boolean).map(data => {
  const numbers = data.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  return { data, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
});
// Copy the actual name and subtitle outlines from the user's preferred version.
const name = contours.filter(c => c.top >= 710 && c.bottom < 830);
const subtitle = contours.filter(c => c.top >= 850);
assert.equal(name.length, 13, 'Cliffside lettering changed; recheck the selected wordmark.');
assert.equal(subtitle.length, 16, 'Cliffside subtitle changed; recheck the selected lettering.');
const nameLeft = Math.min(...name.map(c => c.left));
const nameRight = Math.max(...name.map(c => c.right));
const nameTop = Math.min(...name.map(c => c.top));
const scale = 900 / (nameRight - nameLeft);
const nameX = 500 - ((nameRight + nameLeft) / 2) * scale;
const nameY = 850 - nameTop * scale;
const lettering = `<g transform="translate(${nameX} ${nameY}) scale(${scale})"><path d="${name.map(c => c.data).join(' ')}" fill-rule="evenodd"/></g>`;
const emblemScale = Math.min(680 / emblemWidth, 780 / emblemHeight);
const emblemX = 500 - emblemWidth * emblemScale / 2;
const emblemY = 40 + (780 - emblemHeight * emblemScale) / 2;
const regular = fontkit.openSync(path.join(here, 'node_modules/@fontsource/manrope/files/manrope-latin-400-normal.woff'));
const bold = fontkit.openSync(path.join(here, 'node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff'));
const locationText = 'MINGLANILLA';
function text(text, font, size, tracking, x, baseline) {
  const run = font.layout(text);
  const fontScale = size / font.unitsPerEm;
  const width = run.positions.reduce((sum, p) => sum + p.xAdvance * fontScale, 0) + tracking * (run.glyphs.length - 1);
  let cursor = x;
  const body = run.glyphs.map((glyph, i) => {
    const p = run.positions[i];
    const shape = `<path d="${glyph.path.toSVG()}" transform="translate(${cursor + p.xOffset * fontScale} ${baseline - p.yOffset * fontScale}) scale(${fontScale} ${-fontScale})"/>`;
    cursor += p.xAdvance * fontScale + tracking;
    return shape;
  }).join('');
  return { width, body };
}
const centeredLocation = text(locationText, bold, 43, 6, 0, 1000);
const subtitleTop = Math.min(...subtitle.map(c => c.top));
const subtitleCenter = (Math.min(...subtitle.map(c => c.left)) + Math.max(...subtitle.map(c => c.right))) / 2;
const subtitleScale = 0.68;
const stacked = `<g aria-label="Minglanilla" transform="translate(${500 - centeredLocation.width / 2} 0)">${centeredLocation.body}</g><g transform="translate(${500 - subtitleCenter * subtitleScale} ${1037 - subtitleTop * subtitleScale}) scale(${subtitleScale})"><path d="${subtitle.map(c => c.data).join(' ')}" fill-rule="evenodd"/></g>`;
const descriptor = text('THEMED RESORT', regular, 31, 3.5, 0, 1012);
const inlineLocation = text(locationText, bold, 36, 3.5, 0, 1012);
const totalWidth = descriptor.width + inlineLocation.width + 56;
const start = 500 - totalWidth / 2;
const inline = `<g transform="translate(${start} 0)">${descriptor.body}</g><circle cx="${start + descriptor.width + 28}" cy="1001" r="3.5"/><g aria-label="Minglanilla" transform="translate(${start + descriptor.width + 56} 0)">${inlineLocation.body}</g>`;

const placeName = 'Minglanilla, Cebu';
const place = text(placeName, regular, 48, 1.2, 0, 1006);
const locationLine = `<g aria-label="${placeName}" transform="translate(${500 - place.width / 2} 0)">${place.body}</g>`;
const layouts = [
  { id: '12-the-minglanilla-cove', descriptorArtwork: stacked, height: 1150, label: 'Fedenia Cove Themed Resort Minglanilla', title: 'Fedenia Cove — Minglanilla' },
  { id: '13-the-minglanilla-signature', descriptorArtwork: inline, height: 1150, label: 'Fedenia Cove Themed Resort Minglanilla', title: 'Fedenia Cove — Minglanilla' },
  { id: '14-fedenia-cove-primary', descriptorArtwork: '', height: 1030, label: 'Fedenia Cove', title: 'Fedenia Cove' },
  { id: '15-fedenia-cove-minglanilla-cebu', descriptorArtwork: locationLine, height: 1108, label: `Fedenia Cove — ${placeName}`, title: `Fedenia Cove — ${placeName}` },
];
for (const { id, descriptorArtwork, height, label, title } of layouts) {
  const body = `<g><g transform="translate(${emblemX} ${emblemY}) scale(${emblemScale})">${emblem}</g>${lettering}${descriptorArtwork}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${height}" role="img" aria-label="${label}" fill="currentColor" style="color:#1256A0"><title>${title}</title>${body}</svg>`;
  await fs.writeFile(path.join(root, 'originals', `${id}-extracted.svg`), svg);
  await sharp(Buffer.from(svg)).png().toFile(path.join(root, 'originals', `${id}.png`));
}
await fs.writeFile(path.join(root, 'minglanilla-variant.json'), JSON.stringify({
  emblemSource: 'originals/minglanilla-domed-emblem.png',
  letteringSource: 'svg/07-the-cliffside-cove-master.svg',
  sourceNameLetteringUnchanged: true,
  location: locationText,
  locationFont: 'Manrope Bold 700',
  placements: {
    '12-the-minglanilla-cove': 'Bold location between name and resort subtitle',
    '13-the-minglanilla-signature': 'Resort descriptor and bold location on a single line',
  },
  newLockups: {
    '14-fedenia-cove-primary': { placement: 'Emblem and wordmark' },
    '15-fedenia-cove-minglanilla-cebu': { location: placeName, font: 'Manrope Regular 400', placement: 'Centered below the wordmark' },
  },
}, null, 2));
console.log('Prepared the Minglanilla explorations, primary logo, and centered location lockup.');
