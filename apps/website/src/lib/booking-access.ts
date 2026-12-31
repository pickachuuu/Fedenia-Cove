import type { Space } from './spaces';
export const bookingClosed = import.meta.env.BOOKING_CLOSED;
export const bookingLabel = bookingClosed ? 'Opening soon' : 'Book Now';
export const bookingLink = bookingClosed
  ? { role: 'link' as const, 'aria-disabled': true, 'aria-label': 'Online booking opens soon' }
  : { href: import.meta.env.PUBLIC_BOOKING_URL?.trim() || '/accommodation/' };

// The Astro catalog owns the live listing. Keep it with its link, including
// when a staff edit replaces the card or the React island hydrates later.
export function attachBooking(link: HTMLAnchorElement, space: Space) {
  Object.assign(link, { bookingSpace: space });
  link.dataset.book = space.id;
}
