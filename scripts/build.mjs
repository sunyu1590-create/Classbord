import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const publicDir = path.join(root, 'public');
const workerSource = path.join(root, 'worker', 'index.js');

async function listFiles(dir, prefix = '') {
  const files = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, item.name);
    if (item.isDirectory()) files.push(...await listFiles(path.join(dir, item.name), relative));
    else if (item.isFile()) files.push(relative);
  }
  return files;
}

const mimeTypes = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};

await rm(dist, { recursive: true, force: true });
const serverDir = path.join(dist, 'server');
const metadataDir = path.join(dist, '.openai');
const migrationsDir = path.join(metadataDir, 'drizzle');
await Promise.all([mkdir(serverDir, { recursive: true }), mkdir(metadataDir, { recursive: true }), mkdir(migrationsDir, { recursive: true })]);

const assets = {};
for (const file of await listFiles(publicDir)) {
  const contents = await readFile(path.join(publicDir, file), 'utf8');
  const urlPath = `/${file.split(path.sep).join('/')}`;
  assets[urlPath] = { contentType: mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream', body: contents };
}

const source = await readFile(workerSource, 'utf8');
const assetToken = "'__CLASSNOTE_ASSET_JSON__'";
if (!source.includes(assetToken)) throw new Error('Worker asset insertion point was not found.');
await writeFile(path.join(serverDir, 'index.js'), source.replace(assetToken, JSON.stringify(JSON.stringify(assets))));
await cp(path.join(root, '.openai', 'hosting.json'), path.join(metadataDir, 'hosting.json'));
for (const file of await listFiles(path.join(root, 'drizzle'))) {
  const target = path.join(migrationsDir, file);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(root, 'drizzle', file), target);
}

console.log(`Built Worker and embedded ${Object.keys(assets).length} local assets.`);
