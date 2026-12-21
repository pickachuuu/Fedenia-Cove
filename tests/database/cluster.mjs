import { execFileSync } from 'node:child_process';
import { cpSync, renameSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

// This harness cannot accept an existing DB URL. Only an ephemeral, socket-only cluster.
export async function cluster(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fcpg-'));
  const bin = process.env.PG_BIN ?? '';
  const run = (tool, ...args) => execFileSync(join(bin, tool), ['-D', join(dir, 'data'), ...args],
    { cwd:dir, encoding:'utf8', env: {PATH:process.env.PATH, LANG:'C', LC_ALL:'C'} });
  const connect = () => new pg.Pool({ host:dir, port:5432, user:'postgres', database:'postgres', max:16 });
  let pool = connect();
  let started = false;
  t.after(async () => {
    await pool.end();
    if (started) run('pg_ctl','stop','-m','fast','-w');
    rmSync(dir, {recursive:true,force:true});
  });
  run('initdb','--no-locale','-E','UTF8','-A','trust','-U','postgres');
  const start = () => run('pg_ctl','start','-l',join(dir,'postgres.log'),'-w','-o',`-k '${dir}' -c listen_addresses='' -c port=5432`);
  start();
  started = true;
  await pool.query(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text, encrypted_password text, raw_app_meta_data jsonb,raw_user_meta_data jsonb,
      email_confirmed_at timestamptz, invited_at timestamptz, deleted_at timestamptz,
      is_anonymous boolean default false, is_sso_user boolean default false);
    create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    grant usage on schema auth to authenticated;
  `);
  const files = readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
  for (const file of files) {
    if (file.endsWith('_demo_email_cron.sql')) continue; // Requires hosted pg_net and vault.
    try { await pool.query(readFileSync(join('supabase/migrations',file),'utf8')); }
    catch (error) { throw new Error(file + ': ' + error.message + ' at ' + error.position); }
  }
  async function restoreCopy(recover) {
    await pool.end();
    run('pg_ctl','stop','-m','fast','-w');
    started = false;
    renameSync(join(dir,'data'),join(dir,'cold-backup'));
    const source=join(dir,'cold-backup'), target=join(dir,'data');
    if (recover) recover(source,target,dir);
    else cpSync(source,target,{recursive:true});
    start();
    started = true;
    pool = connect();
    return pool;
  }
  return { pool, restoreCopy };
}
