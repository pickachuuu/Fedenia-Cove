import type { AccommodationType } from './preview-data.ts';
import type { ResortPolicy } from './rates.ts';

export type Category = { id: string; name: string; facility: boolean; archived?: boolean };
const defaults: Category[] = [
  { id: 'room', name: 'Room', facility: false },
  { id: 'villa', name: 'Villa', facility: false },
  { id: 'cottage', name: 'Cottage', facility: false },
  { id: 'hall', name: 'Function hall', facility: true },
];

export const categoriesFor = (policy?: ResortPolicy) => policy?.categories ?? defaults;

// Legacy records only stored their category in the inventory ID.
export function categoryId(item: AccommodationType) {
  return item.category ?? (/^villa(-|$)/.test(item.id) ? 'villa' : /^cottage(-|$)/.test(item.id) ? 'cottage' : 'room');
}

export function changeCategory(policy: ResortPolicy, rooms: AccommodationType[], change: {
  id?: string; name: string; facility: boolean; archived?: boolean;
}): Category[] | string {
  const categories = categoriesFor(policy);
  const current = categories.find(item => item.id === change.id);
  const name = change.name.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 48) return 'Enter a category name of up to 48 characters.';
  if (change.id && !current) return 'This category no longer exists.';
  if (current && current.facility !== change.facility) return 'Create a separate category for a different inventory type.';
  if (categories.some(item => item.id !== change.id && item.name.toLowerCase() === name.toLowerCase())) {
    return 'That category already exists. Check archived categories too.';
  }
  if (change.archived && (!current || rooms.some(room => categoryId(room) === current.id))) {
    return 'Reassign all items in this category before archiving it.';
  }
  const next = { id: current?.id ?? crypto.randomUUID(), name, facility: change.facility, archived: !!change.archived };
  return current ? categories.map(item => item === current ? next : item) : [...categories, next];
}
