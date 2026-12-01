import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const execFileAsync = promisify(execFile);
const cli = process.env.TCB_BIN || '/home/agent/.local/bin/tcb';
const disableLoginForRecovery = process.argv.includes('--disable-login');

async function execute(sql) {
  try {
    const { stdout } = await execFileAsync(cli, ['db', 'execute', '-e', config.envId, '--role', 'cloudbase_postgres', '--sql', sql, '--json'], { maxBuffer: 1024 * 1024 });
    return JSON.parse(stdout)?.data || {};
  } catch (cause) {
    throw new Error(`CloudBase PostgreSQL migration failed (${cause.code || 'CLI error'}).`);
  }
}

await execute(`CREATE TABLE IF NOT EXISTS public.admin_security_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  login_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (login_enabled IN (0, 1)),
  password_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
)`);
await execute(`INSERT INTO public.admin_security_settings (id, login_enabled, password_hash, updated_at)
  VALUES (1, 1, '', '') ON CONFLICT (id) DO NOTHING`);
await execute(`DO $$
DECLARE v_role TEXT;
BEGIN
  FOR v_role IN SELECT rolname FROM pg_roles WHERE rolname LIKE 'cloudbase_postgres_postgres_%' OR rolname='cloudbase_postgres'
  LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.admin_security_settings TO %I', v_role);
  END LOOP;
END;
$$`);
if (disableLoginForRecovery) {
  await execute(`UPDATE public.admin_security_settings SET login_enabled=0,
    updated_at=to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') WHERE id=1`);
}
const rows = await execute('SELECT login_enabled, (password_hash <> \'\') AS has_password FROM public.admin_security_settings WHERE id=1');
const columns = rows.Columns || [];
const values = JSON.parse(rows.Rows?.[0] || '[]');
const current = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
console.log(JSON.stringify({ migration: '20261128003200_admin_security_settings', login_enabled: Number(current.login_enabled) !== 0, has_password: Boolean(current.has_password), recovery_disabled: disableLoginForRecovery }));
