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
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf'
};

await rm(dist, { recursive: true, force: true });
const serverDir = path.join(dist, 'server');
const metadataDir = path.join(dist, '.openai');
const migrationsDir = path.join(metadataDir, 'drizzle');
await Promise.all([mkdir(serverDir, { recursive: true }), mkdir(metadataDir, { recursive: true }), mkdir(migrationsDir, { recursive: true })]);

const assets = {};
for (const file of await listFiles(publicDir)) {
  const contents = await readFile(path.join(publicDir, file));
  const urlPath = `/${file.split(path.sep).join('/')}`;
  const contentType = mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const binary = contentType.startsWith('font/');
  assets[urlPath] = { contentType, ...(binary ? { encoding: 'base64', body: contents.toString('base64') } : { body: contents.toString('utf8') }) };
}

const lucideIcons = [
  'layout-dashboard', 'library-big', 'plus', 'monitor-play', 'ellipsis', 'file-pen', 'clock', 'trash-2', 'settings',
  'search', 'calendar-days', 'list-video', 'refresh-cw', 'eye', 'wifi', 'wifi-off', 'chevron-left', 'chevron-right',
  'pencil', 'save', 'rotate-ccw', 'sliders-horizontal', 'bold', 'italic', 'list', 'list-ordered', 'quote', 'heading-2',
  'code', 'link', 'image', 'video', 'x', 'circle-alert', 'file-text', 'file-clock', 'database', 'download', 'upload',
  'chevron-down', 'chevron-up', 'external-link', 'copy', 'rotate-cw', 'calendar-clock', 'circle-check', 'arrow-left', 'check', 'trash'
];
const lucideDir = path.join(root, 'node_modules', 'lucide-static', 'icons');
for (const icon of lucideIcons) {
  const contents = await readFile(path.join(lucideDir, `${icon}.svg`), 'utf8');
  assets[`/assets/icons/${icon}.svg`] = { contentType: 'image/svg+xml', body: contents };
}

const source = await readFile(workerSource, 'utf8');
const assetToken = "'__CLASSNOTE_ASSET_JSON__'";
if (!source.includes(assetToken)) throw new Error('Worker asset insertion point was not found.');
// Use a replacement callback so `$` sequences in embedded assets (such as the
// `$$` DOM helper in admin.js) are not interpreted as String.replace tokens.
await writeFile(path.join(serverDir, 'index.js'), source.replace(assetToken, () => JSON.stringify(JSON.stringify(assets))));
await cp(path.join(root, '.openai', 'hosting.json'), path.join(metadataDir, 'hosting.json'));
for (const file of await listFiles(path.join(root, 'drizzle'))) {
  const target = path.join(migrationsDir, file);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(root, 'drizzle', file), target);
}

console.log(`Built Worker and embedded ${Object.keys(assets).length} local assets.`);
