'use client';

import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { bookingEmailHtml } from '../../../../../supabase/functions/_shared/demo/booking-email';
import { emailCovers } from '../../../../../supabase/functions/_shared/demo/email-covers';
import { useReservationPreview } from '../reservations/reservation-preview';
import { photoUrl } from '../space-photos/upload';

// Load through the authenticated Spaces route outside the sandboxed document.
export function EmailPreview({ title, message }: {
  title: string;
  message: Parameters<typeof bookingEmailHtml>[0];
}) {
  const { workspace, previewId } = useReservationPreview();
  const rooms = useStore(workspace, state => state.rooms);
  const key = JSON.stringify(emailCovers(message, rooms));
  const [images, setImages] = useState<{ key: string; urls: (string | undefined)[] }>();

  useEffect(() => {
    const controller = new AbortController();
    const ids: (string | null)[] = JSON.parse(key);
    async function load(id: string | null) {
      if (!id) return;
      try {
        const response = await fetch(photoUrl(previewId, id), { signal: controller.signal });
        if (!response.ok) return;
        const file = await response.blob();
        if (file.type !== 'image/webp') return;
        return await new Promise<string | undefined>(resolve => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
          reader.readAsDataURL(file);
        });
      } catch { return undefined; }
    }
    void Promise.all(ids.map(load)).then(urls => {
      if (!controller.signal.aborted) setImages({ key, urls });
    });
    return () => controller.abort();
  }, [key, previewId]);

  return <iframe title={title} sandbox="" srcDoc={bookingEmailHtml(message, 'preview', images?.key === key ? images.urls : [])} />;
}
