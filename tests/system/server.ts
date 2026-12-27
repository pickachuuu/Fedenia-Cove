// Only the disposable SQL adapter and local HTTP listener are reachable.
const [address, property, websitePort] = Deno.args;
if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Local database adapter required');
const config: Record<string,string> = {
  SUPABASE_URL: 'http://' + address, SUPABASE_SERVICE_ROLE_KEY: 'mock',
  RESEND_BOOKINGS_API_KEY: 'mock',
  DEMO_WEBSITE_ORIGIN: 'http://127.0.0.1:' + websitePort,
  OPERATIONS_PROPERTY_ID: property, DEMO_CHECKOUT_KEY: 'test-checkout',
};
Deno.env.get = key => config[key];

// Capture the outgoing demo messages locally so tests can follow the actual private link.
const mail: { to: string[]; text: string }[] = [];
const localFetch = globalThis.fetch;
globalThis.fetch = (async (input, init) => {
  if (input === 'https://api.resend.com/emails') {
    const { to, text } = JSON.parse(String(init?.body));
    mail.push({ to, text });
    return Response.json({ id: crypto.randomUUID() });
  }
  return localFetch(input, init);
}) as typeof fetch;

type Handler = (request: Request) => Promise<Response>;
const serve = Deno.serve;
const routes = new Map<string,Handler>();
const functions = {
  'operations-demo': () => import('../../supabase/functions/operations-demo/index.ts'),
  'guest-checkout': () => import('../../supabase/functions/guest-checkout/index.ts'),
  'guest-availability': () => import('../../supabase/functions/guest-availability/index.ts'),
};
for (const [route,load] of Object.entries(functions)) {
  Object.assign(Deno,{serve:(handler:Handler) => routes.set('/functions/v1/' + route,handler)});
  await load();
}
Object.assign(Deno,{serve});
serve({hostname:'127.0.0.1',port:0,onListen:({port}) => console.log(port)}, request => {
  if (new URL(request.url).pathname === '/test-mail') return Response.json(mail);
  const handle = routes.get(new URL(request.url).pathname);
  return handle ? handle(request) : new Response(null,{status:404});
});
