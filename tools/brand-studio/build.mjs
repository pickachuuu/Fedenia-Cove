import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import potrace from 'potrace';
import * as fontkit from 'fontkit';

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(here, '../../brand/ideas');
const dep = (p) => path.join(here, 'node_modules', p);
const serifFile = dep('@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff');
const sansFile = dep('@fontsource/manrope/files/manrope-latin-400-normal.woff');
const serif = fontkit.openSync(serifFile);
const sans = fontkit.openSync(sansFile);
const domedEmblem = 'originals/minglanilla-domed-emblem.svg';
const palettes = [
  { id: 'santorini-blue', name: 'Santorini blue', ink: '#1256A0', paper: '#FFFFFF', note: 'The primary identity. Aegean blue on white.' },
  { id: 'whitewashed', name: 'Whitewashed', ink: '#FFFFFF', paper: '#1256A0', note: 'The primary identity reversed. White on blue.' },
  { id: 'aegean-night', name: 'Aegean night', ink: '#F5F0E7', paper: '#0E2C47', note: 'Warm ivory on midnight blue.' },
  { id: 'olive-limestone', name: 'Olive & limestone', ink: '#546349', paper: '#F4F3EA', note: 'An earthy variation for natural materials.' },
  { id: 'sunset-terracotta', name: 'Sunset terracotta', ink: '#A34E39', paper: '#FAEFE4', note: 'A warm variation inspired by the sunset.' },
  { id: 'ink-marble', name: 'Ink & marble', ink: '#242D33', paper: '#FFFFFF', note: 'A monochrome variation for print.' },
];
const concepts = [
  { id: '01-the-quiet-muse', name: 'The Quiet Muse', category: 'Portrait / tranquility', family: 'portrait', description: 'A Greek profile, olive leaves, and a gentle hush. A personal, expressive identity for a place that invites you to slow down.', use: 'Signature branding, spa details, stationery', layout: 'stacked' },
  { id: '02-the-aegean-gateway', name: 'The Aegean Gateway', category: 'Architecture / arrival', family: 'architecture', description: 'Ionic columns frame the Fedenia Cove name. An open arch, olive branches, and a sea motif bring the original references into a resort crest.', use: 'Entrance signage, room keys, resort stationery', layout: 'gateway' },
  { id: '03-the-sanctuary-seal', name: 'The Sanctuary Seal', category: 'Portrait + architecture', family: 'combined', description: 'The hush portrait meets a classical colonnade in an oval seal. A ceremonial expression of quiet, privacy, and Greek architecture.', use: 'Embossed seals, menus, keepsakes', layout: 'stacked' },
  { id: '04-the-ionic-tide', name: 'The Ionic Tide', category: 'Architecture / minimal', family: 'architecture', description: 'A simplified Ionic capital flows into the curve of a cove. The most restrained direction, with a bold silhouette for compact applications.', use: 'Digital branding, embroidery, small signage', layout: 'stacked' },
  { id: '05-the-cove-cameo', name: 'The Cove Cameo', category: 'Portrait + coastal scene', family: 'combined', description: 'A wider cameo pairs the hush gesture with columns, olive branches, and a coastal horizon. The most illustrative and decorative direction.', use: 'Large signage, art prints, premium packaging', layout: 'stacked' },
  { id: '06-the-blue-dome', name: 'The Blue Dome', category: 'New / coastal architecture', family: 'coastal', description: 'A blue dome rests beneath an open arch, with a sea wave sweeping across its base. A clear Santorini silhouette with an elegant serif wordmark.', use: 'Resort entrance, room keys, guest stationery', layout: 'stacked' },
  { id: '07-the-cliffside-cove', name: 'The Cliffside Cove', category: 'New / village and horizon', family: 'coastal', description: 'Stepped whitewashed houses descend toward the sea beneath a round sun. A modern wordmark gives this warm coastal scene a fresh, simple identity.', use: 'Website, pool towels, outdoor signage', layout: 'modern' },
  { id: '08-the-horizon-arch', name: 'The Horizon Arch', category: 'New / minimal coastal emblem', family: 'coastal', description: 'An architectural doorway gathers a sun, a hillside village, and flowing waves into one compact mark. A quiet invitation to the cove.', use: 'App icon, welcome cards, embroidered details', layout: 'stacked' },
  { id: '09-the-santorini-sanctuary', name: 'The Santorini Sanctuary', category: 'New / Sanctuary Seal variant', family: 'combined', description: 'The original Sanctuary portrait, hush gesture, columns, and olive frame above a miniature Santorini village. Whitewashed villas and blue domes replace the sea and sunrise.', use: 'Resort entrance, stationery, embossed seals', layout: 'stacked' },
  { id: '10-the-parchment-gateway', name: 'The Parchment Gateway', family: 'architecture', layout: 'native-lockup' },
  { id: '11-the-hellenic-scroll', name: 'The Hellenic Scroll', family: 'architecture', layout: 'native-lockup' },
  { id: '12-the-minglanilla-cove', name: 'The Minglanilla Cove', family: 'coastal', layout: 'native-lockup' },
  { id: '13-the-minglanilla-signature', name: 'The Minglanilla Signature', family: 'coastal', layout: 'native-lockup' },
  { id: '14-fedenia-cove-primary', name: 'Fedenia Cove — Primary', logoLabel: 'Fedenia Cove', family: 'coastal', layout: 'native-lockup', markSource: domedEmblem },
  { id: '15-fedenia-cove-minglanilla-cebu', name: 'Fedenia Cove — Minglanilla, Cebu', logoLabel: 'Fedenia Cove — Minglanilla, Cebu', family: 'coastal', layout: 'native-lockup', markSource: domedEmblem },
];
await fs.mkdir(path.join(output, 'svg'), { recursive: true });
await fs.mkdir(path.join(output, 'fonts'), { recursive: true });
await fs.mkdir(path.join(output, 'preview'), { recursive: true });

function word(text, font, size, tracking, x, baseline, maxWidth = Infinity) {
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  const width = run.positions.reduce((sum, p) => sum + p.xAdvance * scale, 0) + tracking * (run.glyphs.length - 1);
  const fit = Math.min(1, maxWidth / width);
  let cursor = -width / 2;
  const paths = run.glyphs.map((glyph, i) => {
    const p = run.positions[i];
    const d = glyph.path.toSVG();
    const result = d ? `<path d="${d}" transform="translate(${(cursor + p.xOffset * scale).toFixed(3)} ${(-p.yOffset * scale).toFixed(3)}) scale(${scale.toFixed(6)} ${(-scale).toFixed(6)})"/>` : '';
    cursor += p.xAdvance * scale + tracking;
    return result;
  }).join('');
  return `<g transform="translate(${x} ${baseline}) scale(${fit.toFixed(6)})">${paths}</g>`;
}

function svg(body, viewBox, name, color = '#1256A0') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${name}" style="color:${color}" fill="currentColor"><title>${name}</title>${body}</svg>`;
}

const inventory = [];
for (const concept of concepts) {
  const filename = path.join(output, 'originals', `${concept.id}.png`);
  const { data, info } = await sharp(filename).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = 0, bottom = 0;
  // Use alpha, not hue: this preserves transparent counters and avoids tracing color noise.
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] >= 150) {
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
  }
  if (left >= right || top >= bottom) throw new Error(`No foreground in ${filename}`);
  left = Math.max(0, left - 22); top = Math.max(0, top - 22);
  right = Math.min(info.width - 1, right + 22); bottom = Math.min(info.height - 1, bottom + 22);
  // Native lockups already position every element inside their source canvas.
  if (concept.layout === 'native-lockup') {
    left = 0; top = 0; right = info.width - 1; bottom = info.height - 1;
  }
  const width = right - left + 1, height = bottom - top + 1;
  const mask = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      mask[y * width + x] = data[((y + top) * info.width + x + left) * 4 + 3] >= 150 ? 0 : 255;
    }
  }
  const exactPortrait = Boolean(concept.markSource) || ['01-the-quiet-muse', '05-the-cove-cameo', '09-the-santorini-sanctuary', '10-the-parchment-gateway', '11-the-hellenic-scroll', '12-the-minglanilla-cove', '13-the-minglanilla-signature'].includes(concept.id);
  const directTrace = concept.family === 'coastal' && !exactPortrait;
  let maskImage = sharp(mask, { raw: { width, height, channels: 1 } });
  if (!directTrace) maskImage = maskImage.median(3);
  const bitmap = await maskImage.png().toBuffer();
  const traceOptions = { threshold: 128, turdSize: directTrace ? 4 : 18, optTolerance: directTrace ? 0.1 : 0.45, color: 'currentColor', background: 'transparent' };
  const trace = input => new Promise((resolve, reject) => potrace.trace(input, traceOptions, (error, result) => error ? reject(error) : resolve(result)));
  const traced = exactPortrait ? '' : await trace(bitmap);
  const paths = exactPortrait
    ? (await fs.readFile(path.join(output, 'originals', `${concept.id}-extracted.svg`), 'utf8')).match(/<g\b[^>]*>[\s\S]*<\/g>/)[0]
    : [...traced.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*\/?\s*>/g)].map((match) => `<path d="${match[1]}" fill-rule="evenodd"/>`).join('');
  if (!paths || traced.includes('<image')) throw new Error(`Invalid trace for ${concept.id}`);
  let mark = svg(paths, `0 0 ${width} ${height}`, `${concept.name} — Fedenia Cove emblem`);
  let markViewBox = `0 0 ${width} ${height}`;
  const fitInto = (box) => {
    const scale = Math.min(box.width / width, box.height / height);
    const x = box.x + (box.width - width * scale) / 2;
    const y = box.y + (box.height - height * scale) / 2;
    return `<g transform="translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${scale.toFixed(6)})">${paths}</g>`;
  };
  let body;
  let viewBox;
  if (directTrace) {
    // The entire generated image, including typography, is traced as one composition.
    body = paths;
    viewBox = `0 0 ${width} ${height}`;
    // Emblem-only export crops the blank gap above lettering; it never reshapes paths.
    const emblemHeight = Math.min(height, Math.floor(info.height * 0.70) - top);
    const emblemCrop = await sharp(bitmap).extract({ left: 0, top: 0, width, height: emblemHeight }).png().toBuffer();
    const emblemBuffer = await sharp(emblemCrop).trim({ background: '#FFFFFF', threshold: 1 }).png().toBuffer();
    const emblemInfo = await sharp(emblemBuffer).metadata();
    const emblemTrace = await trace(emblemBuffer);
    const emblemPaths = [...emblemTrace.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*\/?\s*>/g)].map(match => `<path d="${match[1]}" fill-rule="evenodd"/>`).join('');
    markViewBox = `0 0 ${emblemInfo.width} ${emblemInfo.height}`;
    mark = svg(emblemPaths, markViewBox, `${concept.name} — Fedenia Cove emblem`);
    // Measure filled-area agreement between the image and the exported full logo.
    const raster = await sharp(Buffer.from(svg(body, viewBox, concept.name))).resize(width, height).ensureAlpha().raw().toBuffer();
    let intersection = 0, union = 0;
    for (let i = 0; i < mask.length; i++) {
      const originalFilled = mask[i] === 0;
      const vectorFilled = raster[i * 4 + 3] >= 150;
      if (originalFilled && vectorFilled) intersection++;
      if (originalFilled || vectorFilled) union++;
    }
    concept.traceAgreement = intersection / union;
    if (concept.traceAgreement < 0.98) throw new Error(`Trace deviates from generated image: ${concept.id} (${concept.traceAgreement})`);
    console.log(`Direct image/vector agreement: ${(concept.traceAgreement * 100).toFixed(2)}%`);
  } else if (concept.layout === 'native-lockup') {
    body = paths;
    viewBox = `0 0 ${width} ${height}`;
    if (concept.markSource) {
      const source = await fs.readFile(path.join(output, concept.markSource), 'utf8');
      markViewBox = source.match(/viewBox="([^"]+)"/)[1];
      const emblem = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'));
      mark = svg(emblem, markViewBox, 'Fedenia Cove emblem');
    }
  } else if (concept.layout === 'gateway') {
    body = fitInto({ x: 25, y: 25, width: 950, height: 950 }) + word('FEDENIA', serif, 80, 2.6, 500, 501, 365) + word('COVE', serif, 88, 11, 500, 601, 340) + word('THEMED RESORT', sans, 18, 3, 500, 654, 340);
    viewBox = '0 0 1000 1000';
  } else {
    const box = concept.id.startsWith('04') ? { x: 225, y: 40, width: 550, height: 780 } : { x: 80, y: 35, width: 840, height: 820 };
    body = fitInto(box) + word('FEDENIA COVE', concept.layout === 'modern' ? sans : serif, concept.layout === 'modern' ? 72 : 88, concept.layout === 'modern' ? 7 : 4.5, 500, 1000, 860) + word('THEMED RESORT', sans, 23, 5.6, 500, 1063, 650);
    viewBox = '0 0 1000 1130';
  }
  const lockup = svg(body, viewBox, concept.logoLabel ?? `${concept.name} — Fedenia Cove Themed Resort`);
  await fs.writeFile(path.join(output, 'svg', `${concept.id}-mark.svg`), mark);
  await fs.writeFile(path.join(output, 'svg', `${concept.id}-master.svg`), lockup);
  for (const palette of palettes) {
    await fs.writeFile(path.join(output, 'svg', `${concept.id}-${palette.id}.svg`), svg(body, viewBox, `${concept.name} — ${palette.name}`, palette.ink));
  }
  const preview = await sharp(filename).resize({ width: 520, height: 520, fit: 'inside' }).png().toBuffer();
  concept.mark = mark;
  concept.exactPortrait = exactPortrait;
  concept.lockup = lockup;
  concept.originalPreview = `data:image/png;base64,${preview.toString('base64')}`;
  concept.originalPath = `originals/${concept.id}.png`;
  const previewSvg = svg(`<rect x="0" y="0" width="${viewBox.split(' ')[2]}" height="${viewBox.split(' ')[3]}" fill="#FFFFFF"/>${body}`, viewBox, concept.name);
  await sharp(Buffer.from(previewSvg)).resize({ width: 700 }).png().toFile(path.join(output, 'preview', `${concept.id}.png`));
  inventory.push({ id: concept.id, name: concept.name, markViewBox, lockupViewBox: viewBox, originalPath: concept.originalPath, pathCharacters: paths.length, traceAgreement: concept.traceAgreement, method: concept.markSource ? 'Shared emblem and wordmark with outlined typography; see minglanilla-variant.json' : exactPortrait ? 'Existing vector contours reused unchanged; see sanctuary-extraction.json and seal-variant-provenance.json for source and edits' : directTrace ? 'Complete generated logo traced directly, including generated lettering' : 'Emblem trace with outlined typography', palettes: palettes.map((p) => p.id) });
  console.log(`Traced ${concept.name}: ${width}×${height}, ${paths.length.toLocaleString()} path characters`);
}

for (const [folder, filename] of [['cormorant-garamond', 'cormorant-garamond-latin-500-normal.woff2'], ['manrope', 'manrope-latin-400-normal.woff2']]) {
  await fs.copyFile(dep(`@fontsource/${folder}/files/${filename}`), path.join(output, 'fonts', filename));
  await fs.copyFile(dep(`@fontsource/${folder}/LICENSE`), path.join(output, 'fonts', `${folder}-LICENSE.txt`));
}
const photo = await sharp(path.resolve(output, '../..', 'references/theme/resort-theme-reference.png')).resize({ width: 1000 }).jpeg({ quality: 78 }).toBuffer();
const fontSerif = await fs.readFile(path.join(output, 'fonts/cormorant-garamond-latin-500-normal.woff2'));
const fontSans = await fs.readFile(path.join(output, 'fonts/manrope-latin-400-normal.woff2'));
const template = await fs.readFile(path.join(here, 'gallery.template.html'), 'utf8');
const html = template
  .replace('__FONT_SERIF__', fontSerif.toString('base64'))
  .replace('__FONT_SANS__', fontSans.toString('base64'))
  .replace('__THEME_PHOTO__', photo.toString('base64'))
  .replace('__BRAND_DATA__', JSON.stringify({ concepts, palettes }).replaceAll('<', '\\u003c'));
await fs.writeFile(path.join(output, 'index.html'), html);
await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify({ concepts: inventory, palettes, conversion: 'Potrace alpha tracing; genuine filled vector paths, outlined typography, transparent backgrounds. No embedded raster images in SVG downloads.' }, null, 2));
console.log(`Built offline gallery and ${concepts.length * (palettes.length + 2)} SVG files in ${output}`);
