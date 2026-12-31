import { attachBooking } from './booking-access';
import { showPhoto } from './space-galleries';
import { setTitle, type Space } from './spaces';
import { roomPath } from './room-details';

export function createSpaceCard(template: HTMLTemplateElement, space: Space) {
  const article = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  article.id = space.id;
  article.dataset.type = space.listing.category;
  article.dataset.day = String(space.dayUse);
  article.dataset.overnight = String(space.overnight);
  const heading = article.querySelector('h2')!;
  setTitle(heading, space);
  heading.id = space.id + '-title';
  article.setAttribute('aria-labelledby', heading.id);
  article.querySelector('[data-guests]')!.textContent = String(space.sleeps);
  if (space.sleeps === 1) article.querySelector('[data-unit]')!.textContent = 'guest';
  article.querySelector('p')!.textContent = space.listing.description;
  const item = article.querySelector('[data-feature]')!;
  for (const feature of space.listing.features) {
    const row = item.cloneNode() as HTMLElement;
    row.textContent = feature;
    item.before(row);
  }
  item.remove();
  for (const link of article.querySelectorAll<HTMLAnchorElement>('[data-tour]')) {
    link.href = roomPath('accommodation', space.id);
    link.setAttribute('aria-label', 'Explore ' + space.name);
  }
  const book = article.querySelector<HTMLAnchorElement>('[data-book]');
  if (book) {
    book.href = roomPath('book', space.id);
    attachBooking(book, space);
  }
  const photos = article.querySelector<HTMLElement>('.photos')!;
  if (space.photos.length) {
    showPhoto(photos.querySelector('img')!, space, 0, 'card');
    const print = photos.querySelector('button')!;
    for (let i = 1; i < space.photos.length; i++) {
      const button = print.cloneNode(true) as HTMLButtonElement;
      const image = button.querySelector('img')!;
      showPhoto(image, space, i, 'card');
      button.setAttribute('aria-label', 'Open ' + image.alt);
      if (i <= 2) print.before(button);
      else { image.hidden = true; photos.append(image); }
    }
    print.remove();
  } else photos.remove();
  return article;
}
