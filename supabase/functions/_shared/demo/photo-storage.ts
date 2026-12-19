import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { variants, type PhotoSize } from './photos.ts';

export const bucket = 'resort-media';
export const photoPath = (property: string, id: string, size: PhotoSize) =>
  `${property}/spaces/${id}/${size}.webp`;

export async function sweepPhotos(admin: SupabaseClient, propertyId: string) {
  try {
    const args = { p_property_id: propertyId };
    const { data, error } = await admin.rpc('demo_photo_cleanup', args);
    if (error) throw error;
    const expired: string[] = data ?? [];
    if (!expired.length) return;
    const paths = expired.flatMap(id => variants.map(size => photoPath(propertyId, id, size)));
    const removed = await admin.storage.from(bucket).remove(paths);
    if (removed.error) throw removed.error;
    const ack = await admin.rpc('demo_photo_cleanup', { ...args, p_removed: expired });
    if (ack.error) throw ack.error;
  } catch {
    console.error('Space photo cleanup deferred.');
  }
}
