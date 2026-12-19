export const maxPhotos = 10;
export const photoSizes = { thumbnail: 400, card: 960, gallery: 1920 };
export type PhotoSize = keyof typeof photoSizes;
export const variants = Object.keys(photoSizes) as PhotoSize[];
export const maxPhotoBytes = 2_000_000;
export const maxUploadBytes = 4_000_000;
export type PhotoFiles = Record<PhotoSize, File>;

// The optimizer flattens transparency. Accept one still WebP frame and no
// EXIF, animation, trailing payloads or additional chunks.
export function photoDimensions(bytes: Uint8Array) {
  if (bytes.length < 26 || bytes.length > maxPhotoBytes) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (offset: number) => view.getUint32(offset, true);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  const length = word(16);
  if (tag(0) !== 'RIFF' || word(4) !== bytes.length - 8 || tag(8) !== 'WEBP' ||
      length + 20 + (length % 2) !== bytes.length) return;
  if (tag(12) === 'VP8 ' && length > 10 && !(bytes[20] & 1) &&
      bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
    return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
  }
  if (tag(12) === 'VP8L' && bytes[20] === 0x2f && !(word(21) >>> 29)) {
    return [(word(21) & 0x3fff) + 1, ((word(21) >>> 14) & 0x3fff) + 1];
  }
}

export async function readPhoto(form: FormData): Promise<PhotoFiles | undefined> {
  const files = {} as PhotoFiles;
  if (Array.from(form.keys()).length !== variants.length) return;
  for (const size of variants) {
    const file = form.get(size);
    if (!(file instanceof File) || file.type !== 'image/webp' || file.size > maxPhotoBytes) return;
    const dimensions = photoDimensions(new Uint8Array(await file.arrayBuffer()));
    if (!dimensions || dimensions.some(n => n < 1 || n > photoSizes[size])) return;
    files[size] = file;
  }
  return files;
}
