import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const sql = await readFile(path.join(root, 'cloudbase/migrations/20261129003700_desktop_clock_wallpaper_library.sql'), 'utf8');
const execFileAsync = promisify(execFile);
const cli = process.env.TCB_BIN || '/home/agent/.local/bin/tcb';

try {
  await execFileAsync(cli, ['db','execute','-e',config.envId,'--role','cloudbase_postgres','--sql',sql,'--json'], { maxBuffer: 2 * 1024 * 1024 });
  process.stdout.write('CloudBase 20261129003700 desktop clock wallpaper library migration applied.\n');
} catch (cause) {
  throw new Error(`CloudBase wallpaper library migration failed (${cause.code || 'CLI error'}).`);
}
