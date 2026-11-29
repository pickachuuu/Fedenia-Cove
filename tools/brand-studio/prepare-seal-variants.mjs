import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import potrace from 'potrace';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../brand/ideas');
const seal = await fs.readFile(path.join(root, 'svg/03-the-sanctuary-seal-mark.svg'), 'utf8');
const original = seal.match(/<path d="([^"]+)"/)[1].split(/(?=M )/).filter(Boolean);
assert.equal(original.length, 81);
const retained = original.slice(0, 71).join(' ');
const { data, info } = await sharp(path.join(root, 'originals/santorini-village-vignette.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const mask = Buffer.alloc(info.width * info.height);
for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= 150 ? 0 : 255;
const bitmap = await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } }).trim({ background: '#FFFFFF', threshold: 1 }).median(3).png().toBuffer();
const size = await sharp(bitmap).metadata();
const traced = await new Promise((resolve, reject) => potrace.trace(bitmap, { threshold: 128, turdSize: 8, optTolerance: 0.2, color: 'currentColor', background: 'transparent' }, (e, r) => e ? reject(e) : resolve(r)));
const village = traced.match(/<path\b[^>]*d="([^"]+)"/)[1];
const scale = Math.min(350 / size.width, 145 / size.height);
const villageX = 556 - size.width * scale / 2;
const villageY = 1020 + (145 - size.height * scale) / 2;
const body = `<g><path d="${retained}" fill-rule="evenodd"/><g transform="translate(${villageX} ${villageY}) scale(${scale})"><path d="${village}" fill-rule="evenodd"/></g></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1109 1250" fill="currentColor" style="color:#1256A0"><title>The Santorini Sanctuary</title>${body}</svg>`;
await fs.writeFile(path.join(root, 'originals/09-the-santorini-sanctuary-extracted.svg'), svg);
await sharp(Buffer.from(svg)).png().toFile(path.join(root, 'originals/09-the-santorini-sanctuary.png'));

const cameo = await fs.readFile(path.join(root, 'originals/archive/05-the-cove-cameo-before-sun-removal.svg'), 'utf8');
const cameoContours = cameo.match(/<path d="([^"]+)"/)[1].split(/(?=M )/).filter(Boolean);
const removed = [59, 63, 66, 69, 70];
const cameoBody = `<g><path d="${cameoContours.filter((_, i) => !removed.includes(i)).join(' ')}" fill-rule="evenodd"/></g>`;
const cameoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1206 1248" fill="currentColor" style="color:#1256A0"><title>The Cove Cameo without sun and water</title>${cameoBody}</svg>`;
await fs.writeFile(path.join(root, 'originals/05-the-cove-cameo-extracted.svg'), cameoSvg);
await sharp(Buffer.from(cameoSvg)).png().toFile(path.join(root, 'originals/05-the-cove-cameo.png'));
await fs.writeFile(path.join(root, 'seal-variant-provenance.json'), JSON.stringify({
  sanctuaryVariant: { id: '09-the-santorini-sanctuary', source: 'svg/03-the-sanctuary-seal-mark.svg', retainedContours: 71, removedLandscapeContours: [71,72,73,74,75,76,77,78,79,80], portraitHandAndFrameCoordinatesUnchanged: true, newArtwork: 'originals/santorini-village-vignette.png' },
  cameoEdit: { source: 'originals/archive/05-the-cove-cameo-before-sun-removal.svg', removedSunAndWaterContours: removed, remainingCoordinatesUnchanged: true }
}, null, 2));
console.log('Prepared Santorini Sanctuary with original portrait and frame; removed Cameo sun and water.');
