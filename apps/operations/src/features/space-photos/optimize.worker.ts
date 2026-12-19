import webp from '@jsquash/webp/encode';
import { maxPhotoBytes, photoSizes, variants, type PhotoSize } from '../../../../../supabase/functions/_shared/demo/photos';

const budget = { thumbnail: 60_000, card: 180_000, gallery: 500_000 };
const maxPixels = 64_000_000;

async function decode(file: File) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = String.fromCharCode(...header);
  const heif = /^ftyp(heic|heix|hevc|hevx|mif1|msf1)/.test(magic.slice(4));
  if (!heif && !magic.startsWith('\xff\xd8\xff') && !magic.startsWith('\x89PNG\r\n\x1a\n') &&
      !(magic.startsWith('RIFF') && magic.endsWith('WEBP'))) throw new Error('Unsupported format');
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    if (!heif) throw error;
    const decoder = await import('heic-decode');
    const frames = await decoder.all({ buffer: new Uint8Array(await file.arrayBuffer()) });
    try {
      const frame = frames[0];
      if (frame.width * frame.height > maxPixels) throw new Error('Photo too large');
      const { data, width, height } = await frame.decode();
      return await createImageBitmap(new ImageData(data, width, height));
    } finally {
      frames.dispose();
    }
  }
}

async function resize(image: ImageBitmap, size: PhotoSize) {
  const scale = Math.min(1, photoSizes[size] / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  // Encode pixels directly. Native canvas WebP exports vary by browser
  // and may embed extra chunks or silently fall back to PNG.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const encode = async (quality: number) => new Blob([await webp(pixels, { quality })], { type: 'image/webp' });
  let blob = await encode(85);
  for (const quality of [76, 66, 54]) {
    if (blob.size <= budget[size]) break;
    blob = await encode(quality);
  }
  if (blob.size > maxPhotoBytes) throw new Error('Compressed photo too large');
  return blob;
}

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const image = await decode(data);
    try {
      if (image.width * image.height > maxPixels) throw new Error('Photo too large');
      const files = {} as Record<PhotoSize, Blob>;
      for (const size of variants) {
        files[size] = await resize(image, size);
        self.postMessage({ progress: 10 + Object.keys(files).length * 15 });
      }
      self.postMessage({ files });
    } finally {
      image.close();
    }
  } catch {
    self.postMessage({ error: 'Cannot process this photo. Try a smaller JPEG, PNG, WebP or HEIC.' });
  }
};
