import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const sql = await readFile(path.join(root, 'cloudbase/migrations/20261203006500_announcement_presentation.sql'), 'utf8');
const execute = promisify(execFile);
const cli = process.env.TCB_BIN || '/home/agent/.local/bin/tcb';

try {
  await execute(cli, ['db', 'execute', '-e', config.envId, '--role', 'cloudbase_postgres', '--sql', sql, '--json'], { maxBuffer: 1024 * 1024 });
  process.stdout.write('CloudBase announcement presentation migration applied.\n');
} catch (cause) {
  throw new Error(`CloudBase announcement presentation migration failed (${cause.code || 'CLI error'}).`);
}
