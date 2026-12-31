import { report } from '../../supabase/functions/_shared/demo/reports.ts';
// A loopback-only Supabase substitute. Exercise the built Next app and real demo
// commands without signing into, reading from or writing to any hosted system.
import http from 'node:http';
import https from 'node:https';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { today } from '@internationalized/date';
import { permissionsForStaffRole } from '../../supabase/functions/_shared/staff-permissions.ts';
import { createWorkspace } from '../../supabase/functions/_shared/demo/workspace.ts';
import { staffSnapshot } from '../../supabase/functions/_shared/demo/snapshot.ts';
import { demoRequest } from '../../supabase/functions/_shared/demo/commands.ts';
import { allowed, applyChange } from '../../supabase/functions/operations-demo/actions.ts';
import { readPhoto } from '../../supabase/functions/_shared/demo/photos.ts';

export const base = 'https://127.0.0.1:4672';
const user = { id: crypto.randomUUID(), email: 'staff@example.test', email_confirmed_at: new Date().toISOString(), user_metadata: { full_name: 'Test Staff' } };
const token = ['{"alg":"HS256"}', JSON.stringify({ sub: user.id, exp: Math.floor(Date.now()/1000)+3600 }), 'sample']
  .map(v => Buffer.from(v).toString('base64url')).join('.');
const auth = { access_token: token, token_type: 'bearer', refresh_token: 'mock', expires_in: 3600, user };

export const staffIdentity = { user:user.id, token };

export async function startFixture(system) {
  const photos = new Map();
  // Production auth uses __Host- cookies. Provide HTTPS even on WebKit, with
  // an ephemeral loopback certificate kept only in this process.
  const pem = execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048',
    '-keyout','/dev/stdout','-out','/dev/stdout','-days','1','-subj','/CN=127.0.0.1'],
    {stdio:['ignore','pipe','ignore']});
  const proxy = https.createServer({key:pem,cert:pem}, (req,res) => {
    const upstream = http.request({host:'127.0.0.1',port:4671,method:req.method,path:req.url,
      headers:{...req.headers,'x-forwarded-proto':'https'}}, response => {
      res.writeHead(response.statusCode,response.headers);
      response.pipe(res);
    });
    upstream.on('error',()=>{ res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  const day = today('Asia/Manila').toString();
  const store = createWorkspace(day, 'Test Staff', true);
  let version = 1;
  const state = { role: 'resort_admin', paused: [], sends: [], changes: [], store, day, photos };
  function handle(path, data) {
    const role = state.role;
    const permissions = role === 'calendar' ? ['calendar.view'] : permissionsForStaffRole(role);
    if (path.endsWith('/token')) return auth;
    if (path.endsWith('/user')) return user;
    if (path.endsWith('/staff_role_for_member')) return [{ role, label: role, permissions }];
    if (path.endsWith('/team-list')) return { members: [], invitations: [] };
    if (path.endsWith('/activity-log')) return { rows: [], total: 0 };
    if (!path.endsWith('/operations-demo')) return {};
    if (data.continuity?.action==='ack') return {ok:true};
    if (data.report && role==='resort_admin') {
      if (state.reportMode==='error') return {error:'Unavailable'};
      if (state.reportMode==='legacy') return {metrics:{Reservations:999}};
      return report(store.getState().rooms,store.getState().reservations,data.report);
    }
    if (data.emailSettings) {
      const {kind,action,enabled} = data.emailSettings;
      if (action === 'toggle') state.paused = enabled ? [] : [kind];
      if (action === 'test') { state.sends.push(kind); return { accepted: true }; }
      return { paused: state.paused, tests: {} };
    }
    const input = demoRequest.parse(data.activityPhotoRequest ?? data.unitRequest ?? data.spaceRequest ?? data.guestRequest);
    if (input.change) {
      if (!allowed(input.change, role, permissions)) return {error:'Action not permitted.'};
      if (input.version !== version) return {stale:true,error:'Demo data changed. Reload before saving.'};
      const result = applyChange(store, input.change, permissions.includes('guests.view'), role === 'resort_admin');
      if (result.error) return result;
      state.changes.push(input.change.kind);
      version++;
    }
    return { snapshot: { ...staffSnapshot(store.getState(), version, permissions),
      ...(permissions.includes('communications.view') ? {testRecipient:'inbox@example.test'} : {}) } };
  }
  const mock = http.createServer(async (req,res) => {
    if (req.url.endsWith('/space-media') && req.headers['content-type']?.includes('multipart/form-data')) {
      const form = await new Response(req, { headers: req.headers }).formData();
      const files = await readPhoto(form);
      const id = crypto.randomUUID();
      if (files) photos.set(id, files);
      res.writeHead(files ? 200 : 400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(files ? { id } : { error:'Invalid photo' }));
      return;
    }
    let body = '';
    for await (const part of req) body += part;
    try {
      if (system && (req.url === '/functions/v1/operations-demo' || req.url === '/functions/v1/operations-payments' || req.url === '/rest/v1/rpc/staff_role_for_member')) {
        const origin = req.url.startsWith('/functions/') ? system.origin : 'http://' + system.local;
        const response = await fetch(origin + req.url, {
          method:'POST', body, headers:{Authorization:req.headers.authorization ?? '', 'Content-Type':'application/json'},
        });
        res.writeHead(response.status,{'Content-Type':'application/json'});
        res.end(await response.text());
        return;
      }
      const input = body ? JSON.parse(body) : {};
      if (req.url.endsWith('/space-media')) {
        const file = photos.get(input.id)?.[input.size];
        if (!file || (!store.getState().rooms.some(room => room.photoIds?.includes(input.id)) && !store.getState().policy.catalog?.addons.some(a => a.photoId === input.id))) {
          res.writeHead(404, { 'Content-Type':'application/json' });
          res.end(JSON.stringify({ error:'Photo unavailable.' }));
        } else if (input.delivery === 'validate') {
          res.writeHead(200, { 'Content-Type':'application/json' });
          res.end(JSON.stringify({ authorized:true }));
        } else {
          res.writeHead(200, { 'Content-Type':'application/octet-stream' });
          res.end(Buffer.from(await file.arrayBuffer()));
        }
        return;
      }
      const result = handle(req.url.split('?')[0], input);
      res.writeHead(200, { 'Content-Type':'application/json' });
      res.end(JSON.stringify(result));
    } catch (error) {
      console.error(error);
      res.writeHead(500); res.end();
    }
  });
  mock.listen(4670,'127.0.0.1');
  await once(mock, 'listening');
  const next = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','apps/operations','-H','127.0.0.1','-p','4671'], {
    env: { ...process.env, SUPABASE_URL:'http://127.0.0.1:4670', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_mock',
      OPERATIONS_PROPERTY_ID:system?.property ?? crypto.randomUUID(), OPERATIONS_PREVIEW_RESERVATIONS:'true', NEXT_TELEMETRY_DISABLED:'1' },
    stdio: ['ignore','pipe','inherit'],
  });
  const close = () => { next.kill(); proxy.close(); proxy.closeAllConnections(); mock.close(); mock.closeAllConnections(); };
  try {
    await new Promise((resolve,reject) => {
      next.stdout.on('data', v => { if (v.toString().includes('Ready')) resolve(); });
      next.once('exit', () => reject(new Error('Next server exited. Build Operations first and check ports 4670–4671.')));
    });
    proxy.listen(4672,'127.0.0.1');
    await once(proxy,'listening');
    return {state,close};
  } catch (error) { close(); throw error; }
}

export async function signIn(page) {
  await page.goto(base + '/login');
  await page.locator('[name=email]').fill(user.email);
  await page.locator('[name=password]').fill('mock-only-test-password');
  await page.getByRole('button',{name:'Sign in'}).click();
  await page.waitForURL(base+'/');
}
