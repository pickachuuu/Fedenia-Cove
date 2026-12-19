# Spaces photos

In Operations, open **Spaces → Add space** or **Edit → Details**. Drop photos into the Photos area or select **Upload photos**. Choose **Set cover** or move a photo to the first position. Click an arched thumbnail to inspect the full frame. Review and save the space to commit the gallery.

Each accommodation type or facility can have up to ten photos. Resort Admins with Spaces access can change them. Staff with Spaces access can open a saved cover to browse the gallery. The shared demo stores photos privately. Temporary workspaces use process memory only and limit each workspace to 100 stored photos, including drafts. In local development, select **Dev tools → Hide all entries** to try a new space without a bucket. Switching back discards the temporary workspace.

## Shared demo setup

1. In the Supabase project used by Operations, create a **private** Storage bucket called `resort-media`. Set the per-file limit to 2 MB and restrict MIME types to `image/webp`. Leave browser policies empty and check that existing broad policies do not grant access to this bucket.
2. Apply migrations in order through `20261219000100_guest_photo.sql`. This creates a private upload registry and service-role RPCs alongside the existing versioned demo workspace. No backfill is needed.
3. Deploy both functions from the repository root against the same project, with the same `OPERATIONS_PROPERTY_ID` secret as the existing staff functions.

   ```sh
   supabase functions deploy space-media --project-ref "$PROJECT_REF"
   supabase functions deploy operations-demo --project-ref "$PROJECT_REF"
   ```

4. Install dependencies from the lockfile and run Operations. The existing shared demo flag still applies. Keep the service role key in Supabase only.
5. As an admin, upload two non-sensitive sample photos, change the cover, save and reload. Verify the cover on desktop and phone. Verify that a staff member without edit access cannot upload. Remove the test photos and save. Check the Edge Function logs if storage cleanup was deferred.

## Processing and lifecycle

The browser accepts JPEG, PNG, WebP and HEIC/HEIF files up to 25 MB, with a 64 megapixel processing limit. A worker processes one file at a time. It applies orientation, flattens transparency onto white, and exports new WebP pixels without source metadata. Only the three optimized variants leave the browser. The arch is a display crop.

| Variant | Long edge | Soft target |
| --- | ---: | ---: |
| Thumbnail | 400 px | 60 KB |
| Card | 960 px | 180 KB |
| Gallery | 1920 px | 500 KB |

The Edge Function checks membership, property, permissions, file types, WebP headers, dimensions and byte limits. Each upload uses a unique folder under `<property>/spaces/<photo UUID>/`. Saved rooms store ordered photo IDs. Operations uses private browser caching with mandatory revalidation. Each request checks staff access and the saved photo before returning WebP bytes or a bodyless 304. Temporary workspaces always use no-store. The older signed-link protocol remains available during rollout. The public `guest-availability` function returns stable image links for the six demo types listed in `guest-catalog.ts`. Availability and pricing responses remain uncached. Treat the saved galleries for those types as public. Draft uploads and unlisted types stay private. Email templates have no storage access.

Saving atomically attaches the uploading admin's complete drafts to the space and retires removed IDs. An abandoned draft expires after 24 hours. Cleanup runs on subsequent shared uploads and gallery saves, in batches of 30. A failed cleanup is retried on the next such action. Expiry alone does not run a background task. Fresh guest photo requests check publication at the origin. Previously downloaded copies can be reused for up to 30 minutes after removal. Replacement uploads always get new URLs.

## Photo cache rollout

1. Apply `20261219000100_guest_photo.sql` after the photo registry migration. The lookup is service-role only. Keep the bucket private.
2. Deploy `supabase functions deploy guest-photo` with the repository configuration and the same property as Operations. Verify a listed photo returns WebP with a 30-minute lifetime and an ETag. Repeat with If-None-Match and expect 304. Check an unlisted ID returns 404 with no-store.
3. Deploy `supabase functions deploy space-media`, then `supabase functions deploy guest-availability`. Deploy Operations and the website. Redeploy both guest functions whenever the catalog changes.
4. In browser network tools with caching enabled, open the list, a room and the list again. The card should be reused while availability refreshes. The large gallery image is a separate download. In Operations verify an authorized conditional request returns 304 and lost access returns an error.
5. If the public endpoint fails, roll back guest-availability to the signed-link version first. Keep guest-photo available for active pages. Older Operations clients can still request signed links.

## Local checks

Run `npm test`, `npm run build:operations`, `npm run test:browser` and `npm run test:database` with the prerequisites in the [QA checklist](qa-checklist.md). Set `HEIC_FIXTURE` to a local sample .heic path to exercise HEIC decoding in the photo browser test. Browser and database tests use isolated fixtures and never touch the shared bucket.
