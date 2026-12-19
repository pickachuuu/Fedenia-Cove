import { emailMedia, mailRooms } from '../_shared/demo/email-media.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { sampleEmail, type TemplateKind } from '../_shared/demo/email-templates.ts';
import { sendTestConfirmation } from '../_shared/demo/resend.ts';

export async function testTemplate(admin: SupabaseClient, property: string, kind: TemplateKind,
  day: string, id: string, mailbox: string, key: string) {
  const args = { p_property_id: property, p_id: id, p_kind: kind };
  const rooms = await mailRooms(admin, property);
  const message = sampleEmail(kind, day, id, rooms);
  const claim = await admin.rpc('demo_template_test', args);
  if (claim.error || !claim.data) return { error: 'This test could not be started. Check the latest result.' };
  const result = await sendTestConfirmation({ ...message, status: 'pending', testRecipient: mailbox }, key, mailbox, fetch, emailMedia(admin, property, rooms));
  const saved = await admin.rpc('demo_template_test', { ...args, p_result: result });
  if (saved.error || !saved.data) return { error: 'Unable to save the result. Check Resend before retrying.' };
  return result.status === 'accepted' ? { accepted: true } : { error: result.reason };
}
