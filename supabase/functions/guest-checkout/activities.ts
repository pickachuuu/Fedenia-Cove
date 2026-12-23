import { isActivity, type Selection } from '../_shared/demo/commerce.ts';
import type { Reservation, ResortPolicy } from '../_shared/demo/preview-data.ts';

export function activityError(policy?: ResortPolicy, selection?: Selection, original?: Reservation) {
  const locked = new Set(policy?.catalog?.addons.filter(isActivity).map(item => item.id));
  for (const line of original?.adjustments ?? []) {
    if (line.addonId && isActivity(line)) locked.add(line.addonId);
  }
  for (const id of locked) {
    if ((selection?.extras?.[id] ?? 0) !== (original?.selection?.extras?.[id] ?? 0)) {
      return { error: 'Please contact the resort to arrange activities.' };
    }
  }
}
