import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { bucket, photoPath } from './photo-storage.ts';
import type { AccommodationType } from './preview-data.ts';
import { photoDimensions, photoSizes } from './photos.ts';

// Scheduled and sample messages do not already have the room catalog.
export async function mailRooms(admin: SupabaseClient, property: string): Promise<AccommodationType[]> {
  try {
    const { data } = await admin.rpc('read_operations_demo', { p_property_id: property, p_actor_id: null });
    return data?.rooms ?? [];
  } catch { return []; }
}

export function emailMedia(admin: SupabaseClient, property: string, rooms: AccommodationType[]) {
  return { rooms, async thumbnail(id: string) {
    const { data } = await admin.storage.from(bucket).download(photoPath(property, id, 'thumbnail'));
    if (!data?.size || data.size > 200_000) return;
    const bytes = new Uint8Array(await data.arrayBuffer());
    const size = photoDimensions(bytes);
    if (size && size.every(n => n > 0 && n <= photoSizes.thumbnail)) return bytes;
  }};
}
