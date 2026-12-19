import type { PhotoSize } from './photos.ts';

export function guestPhotoUrls(origin: string, id: string) {
  const url = new URL('/functions/v1/guest-photo', origin);
  url.searchParams.set('id', id);
  const image = (size: PhotoSize) => {
    url.searchParams.set('size', size);
    return url.href;
  };
  return { thumbnail: image('thumbnail'), card: image('card'), gallery: image('gallery') };
}

// Each replacement gets a new UUID. Existing variants are never overwritten.
export function photoTag(id: string, size: PhotoSize) {
  return '"webp-' + id + '-' + size + '"';
}

export function matchesPhoto(request: Request, tag: string) {
  const value = request.headers.get('if-none-match');
  return value === '*' || value?.split(',').some(item => item.trim().replace(/^W\//, '') === tag) === true;
}
