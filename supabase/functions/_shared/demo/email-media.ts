import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { bucket, photoPath } from './photo-storage.ts';
import type { AccommodationType } from './preview-data.ts';
import { emailThumbnail } from './email-covers.ts';

// Queued and sample messages do not already have the room catalog.
export async function mailRooms(admin: SupabaseClient, property: string): Promise<AccommodationType[]> {
  try {
    const { data } = await admin.rpc('read_operations_demo', { p_property_id: property, p_actor_id: null })
      .abortSignal(AbortSignal.timeout(3000));
    return data?.rooms ?? [];
  } catch { return []; }
}

export function emailMedia(admin: SupabaseClient, property: string, rooms: AccommodationType[]) {
  return { rooms, async thumbnail(id: string) {
    const { data } = await admin.storage.from(bucket).download(photoPath(property, id, 'thumbnail'));
    return emailThumbnail(data);
  }};
}
