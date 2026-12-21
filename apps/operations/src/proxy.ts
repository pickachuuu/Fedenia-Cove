import type { SetAllCookies } from '@supabase/ssr';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createSessionClient, expiredSessionCookie, getAuthConfig, isSessionCookie } from './lib/supabase';

export async function proxy(request: NextRequest) {
  const settings = getAuthConfig();
  const entries: Parameters<SetAllCookies>[0] = [];
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  const isLogin = request.nextUrl.pathname === '/login';
  const [loginIssue, duplicateIssue] = request.nextUrl.searchParams.getAll('session');
  const sessionCookies = request.cookies.getAll().filter(({ name }) => isSessionCookie(name));
  let issue: 'expired' | 'unavailable' | undefined;

  const isLoginFallback = isLogin && duplicateIssue === undefined && (loginIssue === 'expired' || loginIssue === 'unavailable');
  if (settings && sessionCookies.length && !isLoginFallback && !(isLogin && request.method === 'POST')) {
    const deadline = AbortSignal.timeout(4000);
    const supabase = createSessionClient(settings, {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value } of cookiesToSet) {
          if (value) request.cookies.set(name, value);
          else request.cookies.delete(name);
        }
        entries.push(...cookiesToSet);
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
      },
    }, deadline);

    // Supabase retries failed refreshes internally. Bound both the wait and the network calls.
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<null>((resolve) => deadline.addEventListener('abort', () => resolve(null), { once: true })),
    ]);

    if (!result?.data.user) {
      const error = result?.error;
      const unavailable = !result || isAuthRetryableFetchError(error) || error?.status === 429 || (error?.status ?? 0) >= 500;
      issue = unavailable ? 'unavailable' : 'expired';

      if (unavailable) {
        // Keep the browser's session on outages. Persist a rotation if it already succeeded.
        if (!entries.some(({ value }) => value)) entries.length = 0;
      } else {
        const names = new Set([...sessionCookies, ...entries].map(({ name }) => name).filter(isSessionCookie));
        entries.push(...Array.from(names, expiredSessionCookie));
      }

      for (const { name } of request.cookies.getAll()) {
        if (isSessionCookie(name)) request.cookies.delete(name);
      }
    }
  }

  const isNavigation = request.method === 'GET' || request.method === 'HEAD';
  const response = issue && isNavigation
    ? NextResponse.redirect(new URL(`/login?session=${issue}`, request.url))
    : NextResponse.next({ request });
  for (const { name, value, options } of entries) response.cookies.set(name, value, options);
  headers.forEach((value, name) => response.headers.set(name, value));
  return response;
}

export const config = { matcher: ['/', '/login', '/reservations/:path*', '/guests', '/calendar', '/accommodations', '/activities', '/settings', '/reports', '/team', '/activity'] };
