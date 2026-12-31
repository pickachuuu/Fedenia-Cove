'use server';

import { requireStaffPage } from '../../../lib/require-staff-session';
import { createRequestClient, getAuthConfig } from '../../../lib/supabase';
import type { PaymentAction, PaymentReport } from '../../../../../../supabase/functions/_shared/payments/types';

export async function paymentAction(day: string, action: PaymentAction) {
  const staff = await requireStaffPage('/reservations');
  const config = getAuthConfig();
  if (!config || !staff.permissions.includes('reservations.view')) return null;
  const client = await createRequestClient(config);
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) return null;
  const { data, error } = await client.functions.invoke<PaymentReport>('operations-payments', {
    body: { day, action },
    headers: { Authorization: 'Bearer ' + session.access_token },
  });
  return error || !data?.payments ? null : data;
}
