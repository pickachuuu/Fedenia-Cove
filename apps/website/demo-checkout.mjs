import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

// Development only. The static site and the public availability endpoint cannot write bookings.
export default function demoCheckout() {
  return {
    name: 'local-demo-checkout',
    apply: 'serve',
    config(_, { mode }) {
      const enabled = !!loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'DEMO_CHECKOUT_KEY').DEMO_CHECKOUT_KEY;
      return { define: { "import.meta.env.DEV_CHECKOUT": JSON.stringify(enabled) } };
    },
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, ['DEMO_CHECKOUT_KEY', 'PUBLIC_SUPABASE_URL']);
      server.middlewares.use('/api/demo-checkout', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const fail = status => {
          res.statusCode = status;
          res.end(JSON.stringify({error:'Local demo checkout is unavailable.'}));
        };
        const host = req.headers.host;
        if (req.method !== 'POST' || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
            req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') return fail(403);
        if (!env.DEMO_CHECKOUT_KEY || !env.PUBLIC_SUPABASE_URL) return fail(503);
        try {
          let body = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 512 * 1024) return fail(413);
          }
          const upstream = await fetch(env.PUBLIC_SUPABASE_URL + '/functions/v1/guest-checkout', {
            method:'POST', headers:{'Content-Type':'application/json','X-Demo-Key':env.DEMO_CHECKOUT_KEY},
            body, redirect:'error', signal:AbortSignal.timeout(15000),
          });
          if (![200,400,409].includes(upstream.status)) return fail(503);
          res.statusCode = upstream.status;
          res.end(await upstream.text());
        } catch { fail(503); }
      });
    },
  };
}
