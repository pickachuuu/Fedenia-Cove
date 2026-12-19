import { staffEndpoint, TeamError, uuidPattern } from '../_shared/team.ts';
import { maxUploadBytes, readPhoto, variants } from '../_shared/demo/photos.ts';
import { bucket, photoPath, sweepPhotos } from '../_shared/demo/photo-storage.ts';

Deno.serve(staffEndpoint(async (request, { admin, propertyId, actorId, role, permissions }) => {
  if (!permissions.includes('accommodations.view')) throw new TeamError(403, 'Spaces access required.');
  const storage = admin.storage.from(bucket);
  async function photo(action: string, id?: string) {
    const { data, error } = await admin.rpc('demo_space_photo', {
      p_property_id: propertyId, p_actor_id: actorId, p_action: action, p_id: id ?? null,
    });
    if (error) throw new TeamError(503, 'Space photo storage is unavailable.');
    return data as string | null;
  }

  if (request.headers.get('content-type')?.startsWith('application/json')) {
    const input = await request.json().catch(() => null);
    if (!input || !uuidPattern.test(input.id) || !variants.includes(input.size)) {
      throw new TeamError(400, 'Invalid photo request.');
    }
    if (!await photo('read', input.id)) throw new TeamError(404, 'Photo unavailable.');
    if (input.delivery === 'validate') return { authorized: true };
    if (input.delivery === 'bytes') {
      const { data, error } = await storage.download(photoPath(propertyId, input.id, input.size));
      if (error || !data.size) throw new TeamError(503, 'Photo unavailable.');
      return data;
    }
    // Older Operations deployments still expect a short-lived link.
    const { data, error } = await storage.createSignedUrl(photoPath(propertyId, input.id, input.size), 120);
    if (error) throw new TeamError(404, 'Photo unavailable.');
    return { url: data.signedUrl };
  }

  if (role !== 'resort_admin') throw new TeamError(403, 'Admin access required.');
  if (Number(request.headers.get('content-length')) > maxUploadBytes) throw new TeamError(413, 'Photo too large.');
  const form = await request.formData().catch(() => null);
  const files = form && await readPhoto(form);
  if (!files) throw new TeamError(400, 'Invalid optimized photo. Choose a different image.');
  const { data: config, error } = await admin.storage.getBucket(bucket);
  if (error || config.public) throw new TeamError(503, 'Set up the private resort-media bucket first.');
  await sweepPhotos(admin, propertyId);
  const id = await photo('begin');
  if (!id) throw new TeamError(503, 'Unable to prepare upload.');
  try {
    for (const size of variants) {
      const upload = await storage.upload(photoPath(propertyId, id, size), files[size], {
        contentType: 'image/webp', upsert: false,
      });
      if (upload.error) throw upload.error;
    }
    if (!await photo('ready', id)) throw new Error('Upload expired');
    return { id };
  } catch {
    await photo('discard', id);
    await sweepPhotos(admin, propertyId);
    throw new TeamError(503, 'Could not store this photo. Retry the upload.');
  }
}));
