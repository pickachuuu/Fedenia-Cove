'use server';

import { cookies } from 'next/headers';
import { discardPreview, previewCookie, previewId } from './temporary-workspace';

export async function setEmptyPreview(enabled: boolean) {
  if (process.env.NODE_ENV !== 'development') return;
  const jar = await cookies();
  const current = await previewId();
  if (enabled && !current) {
    jar.set(previewCookie, crypto.randomUUID(), { path: '/', httpOnly: true, sameSite: 'strict' });
  } else if (!enabled && current) {
    discardPreview(current);
    jar.delete(previewCookie);
  }
}
