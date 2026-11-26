import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const serviceName = process.env.CLOUDBASE_SERVICE_NAME || config.serviceName || 'classnote';
const secretPath = process.env.CLOUDBASE_RUNTIME_SECRETS || path.resolve(root, '../../data/classnote-cloudbase-runtime-secrets.json');
const secrets = JSON.parse(await readFile(secretPath, 'utf8'));
if (!secrets.CLOUDBASE_STORAGE_API_KEY || Buffer.byteLength(secrets.SESSION_SECRET || '') < 32) {
  throw new Error('The private CloudBase runtime secret file is incomplete.');
}

const envParams = {
  CLOUDBASE_ENV_ID: config.envId,
  CLOUDBASE_REGION: config.region,
  CLOUDBASE_STORAGE_BUCKET: 'classnote-private',
  CLOUDBASE_STORAGE_API_KEY: secrets.CLOUDBASE_STORAGE_API_KEY,
  SESSION_SECRET: secrets.SESSION_SECRET,
  BACKUP_RETENTION: '20'
};
const args = [
  'cloudrun', 'deploy',
  '--env-id', config.envId,
  '--service-name', serviceName,
  '--source', '.',
  '--port', '3000',
  '--install-dependency', 'true',
  '--min-num', '0',
  '--max-num', '1',
  '--open-access-types', 'PUBLIC',
  '--env-params', JSON.stringify(envParams),
  '--wait', '--json', '--force'
];

const child = spawn(process.env.TCB_BIN || 'tcb', args, { cwd: root, stdio: ['inherit', 'pipe', 'pipe'], shell: false });
let stdout = '';
let stderr = '';
child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
const code = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('close', resolve);
});
for (const secret of [secrets.CLOUDBASE_STORAGE_API_KEY, secrets.SESSION_SECRET]) {
  stdout = stdout.replaceAll(secret, '[redacted]');
  stderr = stderr.replaceAll(secret, '[redacted]');
}
if (stdout) process.stdout.write(stdout);
if (stderr) process.stderr.write(stderr);
if (code !== 0) process.exitCode = code || 1;
