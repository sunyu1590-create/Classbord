import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const secretsPath = process.env.CLOUDBASE_RUNTIME_SECRETS || '/workspace/data/classnote-cloudbase-runtime-secrets.json';
const outputPath = process.env.CLASSNOTE_CVM_ENV_FILE || '/workspace/data/classnote-cvm.env';
const secrets = JSON.parse(await readFile(secretsPath, 'utf8'));
if (Buffer.byteLength(secrets.SESSION_SECRET || '') < 32) throw new Error('The source runtime secret file has no valid session secret.');
if (!/^pbkdf2-sha256\$\d{6}\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/.test(secrets.ADMIN_PASSWORD_HASH || '')) {
  throw new Error('The source runtime secret file has no valid administrator password hash.');
}
const quote = value => `'${String(value).replaceAll("'", "\\'")}'`;
const contents = [
  `SESSION_SECRET=${quote(secrets.SESSION_SECRET)}`,
  `ADMIN_PASSWORD_HASH=${quote(secrets.ADMIN_PASSWORD_HASH)}`,
  'CLASSNOTE_SITE_HOST=111.231.136.38',
  'BACKUP_RETENTION=20',
  ''
].join('\n');
await writeFile(outputPath, contents, { mode: 0o600 });
await chmod(outputPath, 0o600);
console.log(`Private CVM environment file created at ${path.resolve(outputPath)}; secret values were not printed.`);
