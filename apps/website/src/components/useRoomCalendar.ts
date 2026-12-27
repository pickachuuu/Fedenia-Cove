import { useEffect, useRef, useState } from 'react';

type Month = { unavailable: Set<string>; expires: number };

export function useRoomCalendar(room: string | undefined, arrivalMonth: string, day = false, interval?: { start: number; end: number }, arrival?: string) {
  const [visibleMonth, setMonth] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; unavailable?: Set<string> }>();
  const recent = useRef(new Map<string, Month>());
  // Warm the initial month while the booking page loads. A stay quote always
  // performs its own live inventory check, independent of these calendar hints.
  const month = visibleMonth || arrivalMonth;
  const key = room ? new URLSearchParams({ room, month, ...(day ? { mode: 'day' } : arrival ? { arrival } : {}),
    ...(day && interval ? { start: String(interval.start), end: String(interval.end) } : {}) }).toString() : '';

  useEffect(() => {
    if (!key) return;
    const cache = recent.current;
    const now = Date.now();
    for (const [query, data] of cache) {
      if (data.expires <= now) cache.delete(query);
    }
    const cached = cache.get(key);
    if (cached) {
      setResult({ key, unavailable: cached.unavailable });
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    let active = true;
    async function load() {
      const response = await fetch(import.meta.env.PUBLIC_SUPABASE_URL + '/functions/v1/guest-availability?' + key, {
        headers: { apikey: import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY },
        signal: controller.signal, cache: 'no-store',
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data.unavailable)) throw Error();
      if (!active) return;
      const unavailable = new Set<string>(data.unavailable);
      cache.set(key, { unavailable, expires: Date.now() + 30_000 });
      setResult({ key, unavailable });
    }
    load().catch(() => {
      if (active) setResult({ key });
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [key, retry]);

  const current = result?.key === key ? result : undefined;
  return {
    setMonth(next: string) {
      if (key && next === month && current && (recent.current.get(key)?.expires ?? 0) <= Date.now()) {
        setResult(undefined);
        setRetry(n => n + 1);
      }
      setMonth(next);
    },
    unavailable: current?.unavailable,
    failed: current && !current.unavailable,
    loading: !current,
  };
}
