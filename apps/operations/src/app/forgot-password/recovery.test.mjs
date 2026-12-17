import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { staffPasswordMinLength } from '../../../../../supabase/functions/_shared/team-types.ts';

// Import the actual server action. Replace its three Next-only dependencies just for this module.
let calls;
let active;
let used;
let requestError;
let updateError;

export { staffPasswordMinLength };
export const getAuthConfig = () => ({ propertyId: 'property' });
export const clearSessionCookies = () => calls.push('clear');
export function checkStaffAccess(_, user, property) {
  calls.push(['membership', user.id, property]);
  return { role: active ? 'reservations_staff' : null };
}
export const createTransientAuthClient = () => ({ auth: {
  resetPasswordForEmail(email) {
    calls.push(['request', email]);
    return { error: requestError };
  },
  verifyOtp({ email, type, token }) {
    calls.push(['verify', email, type]);
    if (used || token !== '12345678') return { error: { status: 403 }, data: {} };
    used = true;
    return { data: { session: {}, user: { id: 'staff' } } };
  },
  updateUser() {
    calls.push('update');
    return { error: updateError };
  },
  async signOut({ scope }) {
    calls.push(['sign-out', scope]);
  },
} });

const entry = new URL('./actions.ts', import.meta.url).href;
const mocks = new Set(['../../features/team/types', '../../lib/staff-session', '../../lib/supabase']);
let recoverPassword;
test.before(async () => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (context.parentURL === entry && mocks.has(name)) return { url: import.meta.url, shortCircuit: true };
      return next(name, context);
    },
  });
  try {
    ({ recoverPassword } = await import(entry));
  } finally {
    hooks.deregister();
  }
});

const email = 'team@example.test';
const password = 'mock-password-123';
function submit(fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ email, password, confirmation: password, code: '12345678', intent: 'verify', ...fields })) {
    form.set(key, value);
  }
  return recoverPassword({ step: 'verify', email }, form);
}

test.beforeEach(() => {
  calls = [];
  active = true;
  used = false;
  requestError = updateError = null;
});

test('recovery response is identical for normal, unknown and throttled accounts', async () => {
  for (const status of [0, 400, 429]) {
    requestError = status ? { status } : null;
    assert.deepEqual(await submit({ intent: 'request' }), { step: 'verify', email });
  }
  assert.deepEqual(calls, Array(3).fill(['request',email]));
  requestError = { status: 503 };
  assert.equal((await submit({ intent: 'request' })).step, 'request');
});

test('invalid format, mismatched password and UTF-8 size violations never spend the code', async () => {
  for (const fields of [{ code: 'aa' }, { confirmation: 'other' }, { email: 'invalid' },
    { password: 'short', confirmation: 'short' }, { password: 'é'.repeat(37), confirmation: 'é'.repeat(37) }]) {
    assert.ok((await submit(fields)).error);
  }
  assert.deepEqual(calls, []);
});

test('recovery verifies the code and property membership, revokes the transient session and blocks reuse', async () => {
  assert.deepEqual(await submit(), { step: 'done' });
  assert.deepEqual(calls, [['verify',email,'recovery'], ['membership','staff','property'], 'update', 'clear', ['sign-out','local']]);
  calls = [];
  assert.ok((await submit()).error);
  assert.deepEqual(calls, [['verify',email,'recovery'], ['sign-out','local']]);
});

test('inactive staff cannot reset and a rejected update requests a fresh code', async () => {
  active = false;
  assert.ok((await submit()).error);
  assert.ok(!calls.includes('update'));
  assert.deepEqual(calls.at(-1), ['sign-out','local']);
  active = true;
  used = false;
  updateError = { code: 'weak_password' };
  assert.equal((await submit()).step, 'request');
  assert.equal(calls.includes('clear'),false);
  assert.deepEqual(calls.at(-1), ['sign-out','local']);
});
