import { rememberSpaces } from '../lib/spaces';
import type { Addon } from '../../../../supabase/functions/_shared/demo/commerce';
import { useEffect, useState } from 'react';
import type { Room } from '../lib/booking-preview';

type ResponseState = { modes?: { day: string[]; overnight: string[] }; maintenance?: string; addons?:Addon[]; fee?:number; version?: number; terms?: string; depositPercent?: number; dates: string; options?: Room[]; error?: string };

export function useAvailability(arrival: string, departure: string, valid: boolean) {
  const dates = valid ? new URLSearchParams({ arrival, departure }).toString() : '';
  const [result, setResult] = useState<ResponseState>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setResult(undefined); setAttempt(n => n + 1); };

  useEffect(() => {
    if (!dates) {
      // An inactive filter may be reopened much later. Keep its mode hints only.
      setResult(previous => previous && { dates: '', modes: previous.modes });
      return;
    }
    let controller: AbortController | undefined;
    let timeout: number;
    let reconnect: number;
    async function load() {
      window.clearTimeout(reconnect);
      controller?.abort();
      window.clearTimeout(timeout);
      const request = controller = new AbortController();
      timeout = window.setTimeout(() => request.abort(), 15000);
      try {
        const url = import.meta.env.PUBLIC_SUPABASE_URL;
        const apikey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
        if (!url || !apikey) throw Error('Missing website configuration');
        const response = await fetch(url + '/functions/v1/guest-availability?' + dates,
          { headers: { apikey }, signal: request.signal, cache: 'no-store' });
        if (!response.ok) throw Error('Unavailable');
        const { modes, options, addons, fee, maintenance, restriction, terms, version, depositPercent } = await response.json();
        if (!Array.isArray(options)) throw Error('Invalid availability');
        if (controller !== request) return;
        if (arrival !== departure && !modes?.day.length) rememberSpaces(options, maintenance);
        if (maintenance) reconnect = window.setTimeout(refresh, 30000);
        setResult(restriction ? { dates, modes, error: restriction } : { dates, modes, maintenance, options, addons, fee, terms, version, depositPercent });
      } catch {
        if (controller === request) {
          unavailable();
          reconnect = window.setTimeout(refresh, 30000);
        }
      } finally {
        if (controller === request) window.clearTimeout(timeout);
      }
    }
    function unavailable() {
      controller?.abort();
      controller = undefined;
      window.clearTimeout(timeout);
      setResult({ dates, error: 'We couldn’t check availability. Please try again.' });
    }
    window.addEventListener('offline', unavailable);
    window.addEventListener('online', refresh);
    function refresh() { if (document.visibilityState === 'visible') void load(); }
    function restore(event: PageTransitionEvent) { if (event.persisted) refresh(); }
    void load();
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('offline', unavailable);
      window.removeEventListener('online', refresh);
      window.clearTimeout(reconnect);
      window.clearInterval(timer);
      window.clearTimeout(timeout);
      controller?.abort();
      controller = undefined;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', restore);
    };
  }, [dates, attempt, arrival, departure]);

  return { ...(dates === result?.dates ? result : {}), modes: result?.modes, retry };
}
