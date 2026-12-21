import { matchesPhoto, photoTag } from '../../../../../../supabase/functions/_shared/demo/photo-cache';
import { getStaffSession } from '../../../lib/staff-session';
import { createRequestClient, getAuthConfig } from '../../../lib/supabase';
import { previewId, temporaryWorkspace } from '../../../lib/temporary-workspace';
import { maxUploadBytes, readPhoto, variants, type PhotoSize } from '../../../../../../supabase/functions/_shared/demo/photos';
import { FunctionsHttpError } from '@supabase/supabase-js';

const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

async function handle(request: Request) {
  const upload = request.method === 'POST';
  if (upload && request.headers.get('sec-fetch-site') !== 'same-origin') return fail('Invalid origin.', 403);
  const config = getAuthConfig();
  const staff = await getStaffSession();
  if (!config || !staff?.permissions.includes('accommodations.view') || (upload && staff.role !== 'resort_admin')) {
    return fail('Sign in with Spaces access.', 403);
  }
  const query = new URL(request.url).searchParams;
  const temporary = await previewId();
  if (temporary !== query.get('preview')) return fail('Workspace changed. Reload before continuing.', 409);
  const id = query.get('id') ?? '';
  const size = query.get('size') as PhotoSize;
  if (!upload && !variants.includes(size)) return fail('Invalid size.');
  if (upload && Number(request.headers.get('content-length')) > maxUploadBytes) return fail('Photo too large.', 413);
  const form = upload ? await request.formData().catch(() => null) : null;
  if (upload && !form) return fail('Invalid upload.');

  if (temporary) {
    const preview = temporaryWorkspace(temporary, staff.actor);
    const { rooms, policy } = preview.store.getState();
    const used = new Set(rooms.flatMap(room => room.photoIds ?? []));
    for (const activity of policy.catalog?.addons ?? []) if (activity.photoId) used.add(activity.photoId);
    if (form) {
      const files = await readPhoto(form);
      if (!files) return fail('Invalid optimized photo.');
      for (const [key, value] of preview.photos) {
        if (!used.has(key) && value.created < Date.now() - 86400000) preview.photos.delete(key);
      }
      if (preview.photos.size >= 100) return fail('Temporary photo limit reached. Reset this workspace.');
      const key = crypto.randomUUID();
      preview.photos.set(key, { files, created: Date.now() });
      return Response.json({ id: key });
    }
    const file = preview.photos.get(id)?.files[size];
    return file && used.has(id) ? new Response(file, { headers: { 'Cache-Control': 'private, no-store' } }) : fail('Photo unavailable.', 404);
  }
  if (process.env.NODE_ENV !== 'development' && process.env.OPERATIONS_PREVIEW_RESERVATIONS !== 'true') {
    return fail('Shared spaces are disabled.', 403);
  }
  const client = await createRequestClient(config);
  const { data: { session } } = await client.auth.getSession();
  if (!session) return fail('Sign in again.', 401);
  const tag = photoTag(id, size);
  const validate = !upload && matchesPhoto(request, tag);
  const { data, error } = await client.functions.invoke('space-media', {
    body: form ?? { id, size, delivery: validate ? 'validate' : 'bytes' }, headers: { Authorization: 'Bearer ' + session.access_token },
  });
  if (error instanceof FunctionsHttpError) {
    const problem = await error.context.json().catch(() => null);
    if (problem?.error) return fail(problem.error, error.context.status);
  }
  if (upload && data?.id) return Response.json({ id: data.id });
  // Keep photos working while a property still runs the signed-link function.
  if (!upload && data?.url) return new Response(null, {
    status: 302, headers: { Location: data.url, 'Cache-Control': 'private, no-store' },
  });
  const headers = { 'Cache-Control': 'private, no-cache, must-revalidate', ETag: tag };
  if (validate && data?.authorized === true) return new Response(null, { status: 304, headers });
  if (!upload && data instanceof Blob && data.size) return new Response(data, {
    headers: { ...headers, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' },
  });
  return fail('Photo storage unavailable. Check the media setup and retry.', 503);
}

export { handle as GET, handle as POST };
