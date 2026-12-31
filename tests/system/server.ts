// Only the disposable SQL adapter and local HTTP listener are reachable.
const [address, property, websitePort] = Deno.args;
if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('Local database adapter required');
const config: Record<string,string> = {
  SUPABASE_URL: 'http://' + address, SUPABASE_SERVICE_ROLE_KEY: 'mock',
  RESEND_BOOKINGS_API_KEY: 'mock',
  DEMO_WEBSITE_ORIGIN: 'http://127.0.0.1:' + websitePort,
  OPERATIONS_PROPERTY_ID: property, DEMO_CHECKOUT_KEY: 'test-checkout',
};
if(Deno.args[3]==='payments') Object.assign(config,{
  PAYMONGO_MODE:'test',PAYMONGO_MERCHANT_ID:'org_test',PAYMONGO_SECRET_KEY:'sk_test_fixture',
  PAYMONGO_WEBHOOK_SECRET:'fixture',PAYMONGO_PAYMENT_METHODS:'gcash,card,paymaya,qrph',
  BOOKING_WEBSITE_ORIGIN:config.DEMO_WEBSITE_ORIGIN,BOOKING_TEST_RECIPIENT:'guest@example.test',
  PAYMENT_SCHEDULE_KEY:'schedule',ONLINE_PAYMENTS_ENABLED:'true'
});
Deno.env.get = key => config[key];
let loseSessionResponse=false;
let refuseMail=false;
const sessions=new Map<string,{id:string;attributes:{status:string;reference_number:string;checkout_url:string;payments:unknown[]}}>();

// Capture the outgoing demo messages locally so tests can follow the actual private link.
const mail: { to: string[]; text: string; inlineImages:string[] }[] = [];
const localFetch = globalThis.fetch;
globalThis.fetch = (async (input, init) => {
  if (input === 'https://api.resend.com/emails') {
    if(refuseMail){refuseMail=false;return new Response(null,{status:429});}
    const { to, text, html, attachments } = JSON.parse(String(init?.body));
    const inlineImages = attachments.filter((file: {content_id:string;content:string}) =>
      file.content && html.includes(`src="cid:${file.content_id}"`)).map((file: {content_id:string}) => file.content_id);
    mail.push({ to, text, inlineImages });
    return Response.json({ id: crypto.randomUUID() });
  }
  if(typeof input==='string'&&input.startsWith('https://api.paymongo.com/')){
    const path=new URL(input).pathname;
    const headers=new Headers(init?.headers);
    if(headers.get('Authorization')!=='Basic '+btoa('sk_test_fixture:'))return new Response(null,{status:403});
    if(path==='/v1/payments/pay_visit'){
      return Response.json({data:{id:'pay_visit',attributes:{amount:100000,currency:'PHP',livemode:false,
        refunds:[{id:'ref_checked',attributes:{payment_id:'pay_visit',amount:5000,currency:'PHP',
          status:'succeeded',reason:'requested_by_customer',updated_at:Math.floor(Date.now()/1000)}}]}}});
    }
    if(path==='/v2/checkout_sessions'){
      const a=JSON.parse(String(init?.body)).data.attributes;
      if(headers.get('Idempotency-Key')!==a.reference_number||a.line_items[0].currency!=='PHP')return new Response(null,{status:400});
      const id='cs_'+a.reference_number;
      if(!sessions.has(id))sessions.set(id,{id,attributes:{...a,livemode:false,payments:[],status:'active',checkout_url:'https://checkout.paymongo.com/'+id}});
      if(loseSessionResponse){loseSessionResponse=false;throw Error('Lost create response');}
      return Response.json({data:{id,type:'checkout_session',attributes:{
        livemode:false,checkout_url:sessions.get(id)!.attributes.checkout_url
      }}});
    }
    const session=sessions.get(path.split('/')[3]);
    if(!session)return new Response(null,{status:404});
    if(path.endsWith('/expire'))session.attributes.status='expired';
    return Response.json({data:session});
  }
  return localFetch(input, init);
}) as typeof fetch;

type Handler = (request: Request) => Promise<Response>;
const serve = Deno.serve;
const routes = new Map<string,Handler>();
const functions = {
  'booking-checkout':()=>import('../../supabase/functions/booking-checkout/index.ts'),
  'paymongo-webhook':()=>import('../../supabase/functions/paymongo-webhook/index.ts'),
  'payment-reconciliation':()=>import('../../supabase/functions/payment-reconciliation/index.ts'),
  'operations-payments':()=>import('../../supabase/functions/operations-payments/index.ts'),
  'operations-demo': () => import('../../supabase/functions/operations-demo/index.ts'),
  'guest-checkout': () => import('../../supabase/functions/guest-checkout/index.ts'),
  'guest-availability': () => import('../../supabase/functions/guest-availability/index.ts'),
};
for (const [route,load] of Object.entries(functions)) {
  Object.assign(Deno,{serve:(handler:Handler) => routes.set('/functions/v1/' + route,handler)});
  await load();
}
Object.assign(Deno,{serve});
serve({hostname:'127.0.0.1',port:0,onListen:({port}) => console.log(port)}, async request => {
  if(new URL(request.url).pathname==='/test-outage'){
    const options=await request.json();
    loseSessionResponse=!!options.create;
    refuseMail=!!options.mail;
    if(typeof options.enabled==='boolean')config.ONLINE_PAYMENTS_ENABLED=String(options.enabled);
    return Response.json({});
  }
  if(new URL(request.url).pathname==='/test-sessions'){
    if(request.method==='POST'){
      const {id,payment,expired}=await request.json();
      if(expired) sessions.get(id)!.attributes.status='expired';
      if(payment) sessions.get(id)!.attributes.payments.push(payment);
    }
    return Response.json([...sessions.values()]);
  }
  if (new URL(request.url).pathname === '/test-mail') return Response.json(mail);
  const handle = routes.get(new URL(request.url).pathname);
  return handle ? handle(request) : new Response(null,{status:404});
});
