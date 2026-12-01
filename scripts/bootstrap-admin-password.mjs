import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { chmod, copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(root, '../../data');
const secretPath = process.env.CLOUDBASE_RUNTIME_SECRETS || path.join(dataDir, 'classnote-cloudbase-runtime-secrets.json');
const passwordPath = process.env.CLASSNOTE_ADMIN_PASSWORD_FILE || path.join(dataDir, 'classnote-admin-initial-password.txt');
const secrets = JSON.parse(await readFile(secretPath, 'utf8'));
const rotate = process.argv.includes('--rotate');

if (Buffer.byteLength(secrets.SESSION_SECRET || '') < 32) throw new Error('The private runtime secret file has no valid SESSION_SECRET.');
if (secrets.ADMIN_PASSWORD_HASH && !rotate) throw new Error('ADMIN_PASSWORD_HASH is already configured. Use --rotate only when you intend to replace it.');

const password = randomBytes(24).toString('base64url');
const salt = randomBytes(16);
const iterations = 210000;
const digest = pbkdf2Sync(`${password}\0${secrets.SESSION_SECRET}`, salt, iterations, 32, 'sha256').toString('base64url');
const updated = { ...secrets, ADMIN_PASSWORD_HASH: `pbkdf2-sha256$${iterations}$${salt.toString('base64url')}$${digest}` };
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = `${secretPath}.before-admin-auth-${stamp}`;

await copyFile(secretPath, backupPath);
await chmod(backupPath, 0o600);
await writeFile(secretPath, `${JSON.stringify(updated, null, 2)}\n`, { mode: 0o600 });
await chmod(secretPath, 0o600);
await writeFile(passwordPath, `${password}\n`, { mode: 0o600 });
await chmod(passwordPath, 0o600);

console.log(`Administrator hash configured in the private runtime secret file.`);
console.log(`Keep the generated password private: ${passwordPath}`);
console.log(`Original runtime secrets backed up to: ${backupPath}`);
