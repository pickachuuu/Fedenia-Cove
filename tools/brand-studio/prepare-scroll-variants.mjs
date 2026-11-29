import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import potrace from 'potrace';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../brand/ideas');
const gateway = await fs.readFile(path.join(root, 'svg/02-the-aegean-gateway-mark.svg'), 'utf8');
const gatewayPath = gateway.match(/<path d="([^"]+)"/)[1];
const [,, width, height] = gateway.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
for (const [id, sourceName] of [
  ['10-the-parchment-gateway', 'english-scroll.png'],
  ['11-the-hellenic-scroll', 'greek-scroll.png'],
]) {
  const { data, info } = await sharp(path.join(root, 'originals', sourceName)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= 150 ? 0 : 255;
  const bitmap = await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } }).trim({ background: '#FFFFFF', threshold: 1 }).png().toBuffer();
  const size = await sharp(bitmap).metadata();
  const traced = await new Promise((resolve, reject) => potrace.trace(bitmap, { threshold: 128, turdSize: 6, optTolerance: 0.15, color: 'currentColor', background: 'transparent' }, (e, r) => e ? reject(e) : resolve(r)));
  const scrollPath = traced.match(/<path\b[^>]*d="([^"]+)"/)[1];
  const scale = Math.min(450 / size.width, 270 / size.height);
  const x = width / 2 - size.width * scale / 2;
  const y = 720 - size.height * scale / 2;
  const body = `<g><path d="${gatewayPath}" fill-rule="evenodd"/><g transform="translate(${x} ${y}) scale(${scale})"><path d="${scrollPath}" fill-rule="evenodd"/></g></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="currentColor" style="color:#1256A0"><title>Fedenia Cove parchment gateway</title>${body}</svg>`;
  await fs.writeFile(path.join(root, 'originals', `${id}-extracted.svg`), svg);
  await sharp(Buffer.from(svg)).png().toFile(path.join(root, 'originals', `${id}.png`));
}
console.log('Prepared English and Greek parchment gateways with unchanged architectural frame.');
