import { guestCatalog } from '../_shared/demo/guest-catalog.ts';
import { matchesPhoto, photoTag } from '../_shared/demo/photo-cache.ts';
import { variants, type PhotoSize } from '../_shared/demo/photos.ts';

type Store = {
  roomFor(id: string): Promise<string | null>;
  download(id: string, size: PhotoSize): Promise<Blob | null>;
};

const fail = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function servePhoto(request: Request, store: Store) {
  if (request.method !== 'GET') return fail(405);
  const params = new URL(request.url).searchParams;
  const id = params.get('id');
  const size = params.get('size') as PhotoSize;
  if (params.size !== 2 || !id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    || !variants.includes(size)) return fail(400);

  try {
    const room = await store.roomFor(id);
    if (!room || (!guestCatalog.has(room) && !room.startsWith('published:'))) return fail(404);
    const tag = photoTag(id, size);
    const headers = {
      'Cache-Control': 'public, max-age=1800, must-revalidate',
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      ETag: tag,
    };
    if (matchesPhoto(request, tag)) return new Response(null, { status: 304, headers });
    const file = await store.download(id, size);
    return file?.size ? new Response(file, { headers }) : fail(404);
  } catch {
    return fail(503);
  }
}
