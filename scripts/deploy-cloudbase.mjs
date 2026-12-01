import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(path.join(root, 'cloudbaserc.json'), 'utf8'));
const serviceName = process.env.CLOUDBASE_SERVICE_NAME || config.serviceName || 'classnote';
// A zero-instance deployment returned 503 during a confirmed classroom cold start.
// Keep one warm container by default; operators can still override this explicitly.
const minInstances = process.env.CLOUDBASE_MIN_NUM || '1';
const secretPath = process.env.CLOUDBASE_RUNTIME_SECRETS || path.resolve(root, '../../data/classnote-cloudbase-runtime-secrets.json');
const secrets = JSON.parse(await readFile(secretPath, 'utf8'));
const adminPasswordHash = String(secrets.ADMIN_PASSWORD_HASH || '');
if (!adminPasswordHash || !/^pbkdf2-sha256\$\d{6}\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/.test(adminPasswordHash)) {
  throw new Error('ADMIN_PASSWORD_HASH is missing or malformed. Run npm run admin:bootstrap-password and keep the password file private.');
}
if (!secrets.CLOUDBASE_STORAGE_API_KEY || Buffer.byteLength(secrets.SESSION_SECRET || '') < 32) {
  throw new Error('The private CloudBase runtime secret file is incomplete.');
}

const envParams = {
  CLOUDBASE_ENV_ID: config.envId,
  CLOUDBASE_REGION: config.region,
  CLOUDBASE_STORAGE_BUCKET: 'classnote-private',
  CLOUDBASE_STORAGE_API_KEY: secrets.CLOUDBASE_STORAGE_API_KEY,
  SESSION_SECRET: secrets.SESSION_SECRET,
  ADMIN_PASSWORD_HASH: adminPasswordHash,
  BACKUP_RETENTION: '20'
};
const secretArgsDir = await mkdtemp(path.join(os.tmpdir(), 'classnote-cloudbase-deploy-'));
const envParamsPath = path.join(secretArgsDir, 'env-params.json');
await writeFile(envParamsPath, JSON.stringify(envParams), { mode: 0o600 });
const args = [
  'cloudrun', 'deploy',
  '--env-id', config.envId,
  '--service-name', serviceName,
  '--source', '.',
  '--port', '3000',
  '--install-dependency', 'true',
  '--min-num', minInstances,
  '--max-num', '1',
  '--open-access-types', 'PUBLIC',
  '--env-params', `@${envParamsPath}`,
  '--wait', '--json', '--force', '--yes'
];

const wrapper = path.join(root, 'scripts', 'cloudbase-cli-wrapper.mjs');
const child = spawn(process.execPath, [wrapper, ...args], { cwd: root, stdio: ['inherit', 'pipe', 'pipe'], shell: false });
let stdout = '';
let stderr = '';
child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
let code;
try {
  code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
} finally {
  await rm(secretArgsDir, { recursive: true, force: true });
}
for (const secret of [secrets.CLOUDBASE_STORAGE_API_KEY, secrets.SESSION_SECRET, adminPasswordHash]) {
  stdout = stdout.replaceAll(secret, '[redacted]');
  stderr = stderr.replaceAll(secret, '[redacted]');
}
if (stdout) process.stdout.write(stdout);
if (stderr) process.stderr.write(stderr);
if (code !== 0) process.exitCode = code || 1;
