import 'server-only';

import { createServerClient, type CookieMethodsServer, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

export function getAuthConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const propertyId = process.env.OPERATIONS_PROPERTY_ID?.trim();

  if (!url || !key?.startsWith('sb_publishable_') || !propertyId ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(propertyId)) {
    return null;
  }

  const endpoint = URL.parse(url);
  if (!endpoint || endpoint.username || endpoint.password) return null;

  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && loopback)) return null;

  return { url, key, propertyId };
}

type AuthConfig = NonNullable<ReturnType<typeof getAuthConfig>>;

const secure = process.env.NODE_ENV === 'production';
const sessionCookieName = secure ? '__Host-fedenia-operations-auth' : 'fedenia-operations-auth';
const cookieOptions: CookieOptions = {
  path: '/',
  httpOnly: true,
  secure,
  sameSite: 'lax',
};

export const fetchUncached: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });

export function createTransientAuthClient(config: AuthConfig) {
  return createClient(config.url, config.key, {
    global: { fetch: fetchUncached },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function createSessionClient(config: AuthConfig, cookieMethods: CookieMethodsServer, signal?: AbortSignal) {
  return createServerClient(config.url, config.key, {
    global: { fetch: (input, init) => fetchUncached(input, signal ? { ...init, signal } : init) },
    cookieOptions: { ...cookieOptions, name: sessionCookieName },
    cookies: cookieMethods,
  });
}

export async function createRequestClient(config: AuthConfig, writable = false) {
  const store = await cookies();

  return createSessionClient(config, {
    getAll: () => store.getAll(),
    setAll(entries) {
      if (!writable) return;
      for (const { name, value, options } of entries) store.set(name, value, options);
    },
  });
}

export function isSessionCookie(name: string) {
  return name === sessionCookieName || name.startsWith(`${sessionCookieName}.`);
}

export function expiredSessionCookie(name: string) {
  return { name, value: '', options: { ...cookieOptions, expires: new Date(0), maxAge: 0 } };
}

export async function clearSessionCookies() {
  const store = await cookies();

  for (const { name } of store.getAll()) {
    if (isSessionCookie(name)) {
      const { value, options } = expiredSessionCookie(name);
      store.set(name, value, options);
    }
  }
}
