import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const publicDir = path.join(root, 'public');
const workerSource = path.join(root, 'worker', 'index.js');
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const buildDate = new Date().toISOString();
const run = promisify(execFile);
const requestedCommit = String(process.env.CLASSNOTE_BUILD_COMMIT || '').trim();
if (requestedCommit && !/^[a-f0-9]{40,64}$/i.test(requestedCommit)) {
  throw new Error('CLASSNOTE_BUILD_COMMIT must be a full Git commit SHA.');
}
let fullCommit = '';
let cleanCommit = false;
try {
  fullCommit = (await run('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
  await run('git', ['diff', '--quiet', 'HEAD', '--'], { cwd: root });
  cleanCommit = true;
} catch { cleanCommit = false; }
const commitSha = requestedCommit || (cleanCommit && /^[a-f0-9]{40,64}$/i.test(fullCommit) ? fullCommit : '');
const buildId = commitSha ? commitSha.slice(0, 12) : `dev-${buildDate.replaceAll(/[^0-9]/g, '').slice(0, 14)}`;

// Admin v2 uses the official Lucide SVG path data, bundled locally so the UI
// keeps currentColor/theming without depending on an icon CDN or font file.
const adminIconAliases = {
  home: 'house', book: 'library-big', monitor: 'monitor', grid: 'layout-grid', plus: 'plus',
  search: 'search', settings: 'settings', back: 'arrow-left', chevron: 'chevron-right',
  down: 'chevron-down', close: 'x', calendar: 'calendar-days', clock: 'clock-3',
  task: 'list-checks', users: 'users-round', device: 'monitor', image: 'image', bell: 'bell',
  plan: 'calendar-clock', board: 'pen-tool', layers: 'layers-3', play: 'play', pause: 'pause',
  refresh: 'refresh-cw', upload: 'upload', trash: 'trash-2', edit: 'square-pen', more: 'ellipsis',
  copy: 'copy', check: 'check', alert: 'triangle-alert', file: 'file', filter: 'list-filter',
  star: 'star', globe: 'globe', bookOpen: 'book-open', sun: 'sun', moon: 'moon', menu: 'menu',
  checkCircle: 'circle-check', fileEdit: 'file-pen', pencil: 'pencil', eraser: 'eraser', lock: 'lock', info: 'info',
  undo: 'undo-2', redo: 'redo-2', chevronLeft: 'chevron-left', chevronRight: 'chevron-right',
  fullscreen: 'maximize', imagePlus: 'image-plus', moreVertical: 'ellipsis-vertical'
};
const adminIconDir = path.join(root, 'node_modules', 'lucide-static', 'icons');
const adminIconEntries = await Promise.all(Object.entries(adminIconAliases).map(async ([alias, name]) => {
  const svg = await readFile(path.join(adminIconDir, `${name}.svg`), 'utf8');
  const body = svg.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)?.[1]?.trim();
  if (!body) throw new Error(`Lucide SVG is malformed: ${name}.svg`);
  return [alias, body];
}));
await writeFile(path.join(publicDir, 'assets/admin-v2/lucide-icons.generated.js'),
  `// Generated from lucide-static ${JSON.parse(await readFile(path.join(root, 'node_modules/lucide-static/package.json'), 'utf8')).version}; do not hand edit.\nexport const lucidePaths = Object.freeze(${JSON.stringify(Object.fromEntries(adminIconEntries))});\n`);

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
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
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
  let contents = await readFile(path.join(publicDir, file));
  const urlPath = `/${file.split(path.sep).join('/')}`;
  const contentType = mimeTypes[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const binary = contentType.startsWith('font/');
  if (!binary && /\.(?:m?js)$/i.test(file)) {
    const source = contents.toString('utf8');
    contents = Buffer.from(source.replace(/((?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"])(\.{1,2}\/[^'"]+)(['"])/g, (match, prefix, specifier, suffix) => {
      if (/(?:\?|&)v=/.test(specifier)) return match;
      return `${prefix}${specifier}${specifier.includes('?') ? '&' : '?'}v=${encodeURIComponent(buildId)}${suffix}`;
    }));
  }
  if (!binary && path.extname(file).toLowerCase() === '.html') {
    contents = Buffer.from(contents.toString('utf8')
      .replaceAll('__CLASSNOTE_VERSION__', packageJson.version)
      .replaceAll('__CLASSNOTE_BUILD__', buildDate)
      .replaceAll('__CLASSNOTE_COMMIT__', commitSha || 'uncommitted')
      .replaceAll('__CLASSNOTE_BUILD_ID__', buildId));
  }
  assets[urlPath] = { contentType, ...(binary ? { encoding: 'base64', body: contents.toString('base64') } : { body: contents.toString('utf8') }) };
}
const directDependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };
const componentLicenses = [];
for (const name of Object.keys(directDependencies).sort()) {
  try {
    const metadata = JSON.parse(await readFile(path.join(root, 'node_modules', name, 'package.json'), 'utf8'));
    const license = typeof metadata.license === 'string' ? metadata.license : Array.isArray(metadata.licenses) ? metadata.licenses.map(item => item.type).filter(Boolean).join(' OR ') : '';
    componentLicenses.push({ name: metadata.name || name, version: metadata.version || '', license: license || '未在已安装包元数据中声明' });
  } catch {
    componentLicenses.push({ name, version: '', license: '构建时无法读取许可证元数据' });
  }
}
const releaseManifest = JSON.parse(await readFile(path.join(publicDir, 'assets/releases.json'), 'utf8'));
if (!Array.isArray(releaseManifest)) throw new Error('Release history must be a JSON array.');
const seenReleaseIds = new Set(), seenVersions = new Set();
for (const item of releaseManifest) {
  if (!item || typeof item !== 'object' || typeof item.version !== 'string' || !item.version.trim() || typeof item.releaseId !== 'string' || !item.releaseId.trim() || typeof item.title !== 'string' || !Array.isArray(item.sections)) throw new Error('Release history contains an invalid entry.');
  if (seenReleaseIds.has(item.releaseId) || seenVersions.has(item.version)) throw new Error(`Release history contains a duplicate id or version: ${item.version}`);
  seenReleaseIds.add(item.releaseId); seenVersions.add(item.version);
  for (const dateField of ['publishedAt','buildAt']) if (item[dateField] !== null && item[dateField] !== undefined && !Number.isFinite(Date.parse(item[dateField]))) throw new Error(`Invalid ${dateField} in release history ${item.version}.`);
  for (const section of item.sections) if (typeof section?.title !== 'string' || !Array.isArray(section.items) || section.items.some(value => typeof value !== 'string')) throw new Error(`Invalid release sections in ${item.version}.`);
}
assets['/assets/build-info.json'] = { contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: packageJson.version, buildAt: buildDate, commitSha, buildId }) };
assets['/assets/open-source-components.json'] = { contentType: 'application/json; charset=utf-8', body: JSON.stringify(componentLicenses) };
const lucideIcons = [
  'layout-dashboard', 'library-big', 'plus', 'monitor', 'monitor-play', 'move-up-right', 'circle', 'ellipsis', 'file-pen', 'clock', 'trash-2', 'settings', 'settings-2',
  'search', 'calendar-days', 'list-video', 'refresh-cw', 'eye', 'wifi', 'wifi-off', 'chevron-left', 'chevron-right',
  'pencil', 'save', 'rotate-ccw', 'sliders-horizontal', 'bold', 'italic', 'list', 'list-ordered', 'quote', 'heading-2',
  'code', 'link', 'image', 'video', 'x', 'circle-alert', 'file-text', 'file-clock', 'database', 'download', 'upload',
  'chevron-down', 'chevron-up', 'external-link', 'copy', 'rotate-cw', 'calendar-clock', 'circle-check', 'arrow-left', 'check', 'trash',
  'monitor-off', 'pause', 'sun-moon', 'folder-cog', 'activity', 'play', 'clock-3', 'timer', 'sparkles', 'bell',
  'blend', 'waves', 'boxes', 'globe', 'wind', 'list-checks', 'megaphone', 'circle-stop', 'maximize', 'minimize', 'grid-2x2', 'repeat-2', 'layers-3', 'send'
  , 'square-pen', 'images', 'layout-grid', 'calendar-plus', 'panels-top-left', 'book-open', 'moon', 'cloud-sun', 'qr-code', 'image-plus', 'file', 'file-plus', 'highlighter', 'arrow-up', 'arrow-down', 'check', 'x', 'circle-help', 'info', 'history', 'tags', 'list-filter', 'life-buoy', 'shield-check', 'message-square', 'school', 'log-out', 'command', 'search-x', 'calendar-range', 'user-round-plus', 'users-round', 'archive', 'archive-restore', 'user-round-check', 'shuffle', 'focus', 'scan-search',
  'minus', 'eraser', 'paint-bucket', 'maximize-2', 'pipette', 'hand', 'grip-vertical', 'pointer', 'move', 'square', 'type', 'ruler', 'triangle', 'axis-3d', 'circle', 'undo-2', 'redo-2', 'pen-tool', 'pen', 'paintbrush', 'link-2', 'triangle-alert', 'octagon-alert', 'bookmark-plus', 'arrow-up-right', 'eye-off', 'lock', 'bring-to-front', 'send-to-back', 'upload-cloud', 'zoom-in', 'zoom-out', 'folder-plus', 'list-plus', 'circle-play',
  'star', 'star-off', 'pin', 'pin-off', 'notebook-pen', 'hexagon', 'film', 'chevrons-up-down'
];
const lucideDir = path.join(root, 'node_modules', 'lucide-static', 'icons');
for (const icon of lucideIcons) {
  const contents = await readFile(path.join(lucideDir, `${icon}.svg`), 'utf8');
  assets[`/assets/icons/${icon}.svg`] = { contentType: 'image/svg+xml', body: contents };
}
const embeddedIconNames = new Set(lucideIcons);
for (const [assetPath, asset] of Object.entries(assets)) {
  if (!assetPath.endsWith('.html')) continue;
  for (const [, iconName] of asset.body.matchAll(/data-lucide="([a-z0-9-]+)"/g)) {
    if (!embeddedIconNames.has(iconName)) throw new Error(`HTML refers to an icon that is not embedded locally: ${assetPath} → ${iconName}`);
  }
}
assets['/vendor/qrcode-generator.mjs'] = { contentType: 'text/javascript; charset=utf-8', body: await readFile(path.join(root,'node_modules','qrcode-generator','dist','qrcode.mjs'),'utf8') };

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

console.log(`Built Worker and embedded ${Object.keys(assets).length} local assets (version ${packageJson.version}, build ${buildId}).`);
