import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { chromium, firefox, webkit } from 'playwright';

// Run the production Next forms against a loopback-only Auth double.
// No live account, session cookie or email provider is needed.
const base = 'http://127.0.0.1:4651';
const email = 'recovery@example.test';
const user = { id: crypto.randomUUID(), email, email_confirmed_at:new Date().toISOString() };
const jwt = ['{"alg":"HS256"}',JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}),'mock']
  .map(value=>Buffer.from(value).toString('base64url')).join('.');
const session = { access_token:jwt, token_type:'bearer', refresh_token:'mock', expires_in:3600, user };

test('password recovery in Operations', {timeout:100000}, async t=>{
  let codes=0, writes=0, verifications=0;
  const mock=http.createServer(async (req,res)=>{
    let body='';
    for await (const part of req) body+=part;
    const data=JSON.parse(body||'{}');
    const path=req.url.split('?')[0];
    const reply=(value,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(value));
    };
    if(path.endsWith('/recover') && data.email===email) { codes++; return reply({}); }
    if(path.endsWith('/verify')) {
      verifications++;
      if(data.token!=='12345678' || data.type!=='recovery'||data.email!==email)
        return reply({message:'Invalid code',code:'otp_expired'},403);
      return reply(session);
    }
    if(path.endsWith('/staff_role_for_member')) return reply([{role:'reservations_staff',permissions:['reservations.view']}]);
    if(path.endsWith('/user')){
      if(req.method==='PUT' && data.password==='fictional-password-01') writes++;
      return reply(user);
    }
    return reply({});
  });
  mock.listen(4650,'127.0.0.1');
  await once(mock,'listening');
  t.after(()=>{mock.close();mock.closeAllConnections();});
  const next=spawn(process.execPath,['node_modules/next/dist/bin/next','start','apps/operations','-H','127.0.0.1','-p','4651'],{
    env:{...process.env,SUPABASE_URL:'http://127.0.0.1:4650',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',
      OPERATIONS_PROPERTY_ID:crypto.randomUUID(),NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','inherit'],
  });
  t.after(()=>next.kill());
  await new Promise((resolve,reject)=>{
    next.stdout.on('data',chunk=>{if (chunk.toString().includes('Ready'))resolve();});
    next.once('exit',()=>reject(Error('Build Operations first and check ports 4650 and 4651.')));
  });
  for(const engine of (process.env.UI_BROWSERS||'chromium').split(',')) {
    await t.test(engine+' request, resend, mismatch, invalid code and successful reset',async sub=>{
      codes=writes=verifications=0;
      const browser=await ({chromium,firefox,webkit})[engine].launch({timeout:15000});
      sub.after(()=>browser.close());
      const page=await browser.newPage({viewport:{width:375,height:812},reducedMotion:'reduce'});
      page.setDefaultTimeout(6500);
      await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      await page.goto(base+'/forgot-password');
      const button=name=>page.getByRole('button',{name,exact:true}).click();
      const fill=(name,value)=>page.locator('[name="'+name+'"]').fill(value);
      const request=async()=>{
        await fill('email',email);
        await button('Send reset code');
        await page.locator('[name=code]').waitFor();
      };
      await request();
      await button('Change email or request another code');
      await request();
      assert.equal(codes,2);
      const submit=async(code,confirm='fictional-password-01')=>{
        await fill('code',code);
        await fill('password','fictional-password-01');
        await fill('confirmation',confirm);
        await button('Reset password');
      };
      await submit('12345678','fictional-password-02');
      await page.getByText(/same password in both fields/).waitFor();
      assert.equal(verifications,0);
      await submit('00000000');
      await page.getByText(/invalid or expired/).waitFor();
      assert.equal(writes,0);
      await submit('12345678');
      await page.getByText(/has been reset/).waitFor();
      assert.equal(writes,1);
      assert.equal(verifications,2);
      assert.equal((await page.context().cookies()).filter(c=>c.name.includes('operations-auth')).length,0);
      await page.getByText('Back to sign in').click();
      await page.waitForURL(base+'/login');
    });
  }
});
