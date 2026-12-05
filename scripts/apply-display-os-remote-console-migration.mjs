import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const sql = await readFile(path.join(root, 'cloudbase/migrations/20261205011000_display_os_remote_console.sql'), 'utf8');
const execFileAsync = promisify(execFile);
const cli = process.env.TCB_BIN || '/home/agent/.local/bin/tcb';
try {
  await execFileAsync(cli, ['db','execute','-e',config.envId,'--role','cloudbase_postgres','--sql',sql,'--json'], { maxBuffer: 2 * 1024 * 1024 });
  process.stdout.write('CloudBase Display OS remote console migration applied.\n');
} catch (cause) {
  throw new Error(`CloudBase Display OS remote console migration failed (${cause.code || 'CLI error'}).`);
}
