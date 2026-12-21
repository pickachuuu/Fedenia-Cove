import type { Space } from './spaces';

export function showPhoto(image: HTMLImageElement, space: Space, index: number, size: 'card' | 'thumbnail' | 'gallery') {
  const photo = space.photos[index];
  image.alt = space.listing.captions[index] || space.name + ' · Photo ' + (index + 1);
  image.dataset.full = photo.gallery;
  image.addEventListener('error', () => {
    image.alt = 'Photo unavailable';
    image.removeAttribute('src');
  }, { once: true });
  image.src = photo[size];
}
