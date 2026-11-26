import { access, copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builtWorker = path.join(root, 'dist', 'server', 'index.js');
const runtime = path.join(root, 'cloudbase', 'runtime');
await access(builtWorker);
await mkdir(runtime, { recursive: true });
await copyFile(builtWorker, path.join(runtime, 'worker.bundle.js'));
console.log('Prepared the current ClassNote interface and API for CloudBase Run.');
