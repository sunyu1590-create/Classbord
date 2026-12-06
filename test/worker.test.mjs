import assert from 'node:assert/strict';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { applyLocalMigrations, loadLocalMigrations } from '../scripts/local-db-schema.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const localMigrations = await loadLocalMigrations();

class D1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) } };
  }
}

function makeD1(database, registry = null) {
  const adapter = {
    prepare(sql) { return new D1Statement(database, sql); },
    async batch(statements) {
      const transaction = database.transaction(() => statements.map(statement => statement.run()));
      return transaction();
    }
  };
  if (registry) {
    adapter.forClass = classId => {
      if (classId === 'default') return adapter;
      if (!registry.has(classId)) {
        const tenantDb = new Database(':memory:');
        applyLocalMigrations(tenantDb, localMigrations);
        registry.set(classId, { database: tenantDb, adapter: makeD1(tenantDb) });
      }
      return registry.get(classId).adapter;
    };
    adapter.closeAll = () => { for (const value of registry.values()) value.database.close(); registry.clear(); };
  }
  return adapter;
}

function makeR2() {
  const objects = new Map();
  return {
    async put(key, body, options = {}) {
      const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(String(body));
      objects.set(key, { bytes, metadata: options.customMetadata || {}, httpMetadata: options.httpMetadata || {}, uploaded: new Date(), size: bytes.byteLength });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      const bytes = object.bytes;
      return { body: new Response(bytes).body, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), size: object.size, httpMetadata: object.httpMetadata, customMetadata: object.metadata };
    },
    async list({ prefix }) {
      return { objects: [...objects.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({
        key, size: value.size, uploaded: value.uploaded, customMetadata: value.metadata
      })), truncated: false };
    },
    async delete(key) { objects.delete(key); }
  };
}

test('desktop clock migration folds old standby settings and removes builtin wallpapers safely', () => {
  const database = new Database(':memory:');
  try {
    const clockMigrationIndex=localMigrations.findIndex(source=>source.includes('standby_clock_style'));
    assert.ok(clockMigrationIndex>=0);
    applyLocalMigrations(database, localMigrations.slice(0, clockMigrationIndex));
    const legacy = JSON.parse(database.prepare('SELECT settings FROM display_state WHERE id=1').get().settings);
    legacy.mode = 'standby'; legacy.standby_clock_style = 'dot'; legacy.standby_clock_hour12 = true; legacy.standby_clock_weekday = true; legacy.auto_standby = true; legacy.screen_saver_type = 'fluid-glass'; legacy.body_size = 33;
    database.prepare('UPDATE display_state SET settings=? WHERE id=1').run(JSON.stringify(legacy));
    database.exec(localMigrations[clockMigrationIndex]);
    const settings = JSON.parse(database.prepare('SELECT settings FROM display_state WHERE id=1').get().settings);
    assert.equal(settings.mode, 'desktop_clock');
    assert.equal(settings.desktop_clock_style, 'dot');
    assert.equal(settings.desktop_clock_hour12, true);
    assert.equal(settings.desktop_clock_weekday, true);
    assert.equal(settings.body_size, 33);
    assert.equal('standby_clock_style' in settings, false);
    assert.equal('standby_clock_hour12' in settings, false);
    assert.equal('standby_clock_weekday' in settings, false);
    assert.equal('auto_standby' in settings, false);
    assert.equal('screen_saver_type' in settings, false);
    assert.equal(database.prepare('SELECT wallpaper_id FROM class_wallpapers WHERE class_id=?').get('default').wallpaper_id, '');
  } finally { database.close(); }
});

test('announcement presentation migration preserves existing records with legacy rendering', () => {
  const database = new Database(':memory:');
  try {
    const migrationIndex=localMigrations.findIndex(source=>source.includes('ADD COLUMN `category`'));
    assert.ok(migrationIndex>0);
    applyLocalMigrations(database,localMigrations.slice(0,migrationIndex));
    const inserted=database.prepare("INSERT INTO classroom_announcements(title,content,status,created_at,updated_at) VALUES(?,?,'published',?,?)")
      .run('既有公告','迁移前正文','2026-12-01T08:00:00.000Z','2026-12-01T08:00:00.000Z');
    database.exec(localMigrations[migrationIndex]);
    const row=database.prepare('SELECT title,content,category,priority,display_style FROM classroom_announcements WHERE id=?').get(Number(inserted.lastInsertRowid));
    assert.deepEqual(row,{title:'既有公告',content:'迁移前正文',category:'daily',priority:'normal',display_style:'legacy'});
  } finally { database.close(); }
});

test('ClassNote Worker API preserves publishing and data-management rules', async () => {
  const temporaryDir = await mkdtemp(path.join(tmpdir(), 'classnote-worker-test-'));
  const sqlite = new Database(path.join(temporaryDir, 'test.sqlite'));
  applyLocalMigrations(sqlite, localMigrations);
  const tenantRegistry = new Map();
  const env = {
    DB: makeD1(sqlite, tenantRegistry),
    BUCKET: makeR2(),
    SESSION_SECRET: 'test-session-secret-0123456789abcdef-0123456789abcdef',
    BACKUP_RETENTION: '20'
  };
  const adminPassword = 'ClassNote-Test-Only-Password-2026';
  const passwordSalt = Buffer.from('0123456789abcdef');
  const passwordDigest = pbkdf2Sync(`${adminPassword}\0${env.SESSION_SECRET}`, passwordSalt, 210000, 32, 'sha256').toString('base64url');
  env.ADMIN_PASSWORD_HASH = `pbkdf2-sha256$210000$${passwordSalt.toString('base64url')}$${passwordDigest}`;
  const base = 'https://classnote.test';
  let defaultCookie = '';
  let defaultCsrf = '';
  let selectedDisplayTerminalId = '';
  const pairedTerminalCredentials = new Map();
  const pairingCodeTerminals = new Map();

  async function call(route, { method = 'GET', body, raw, type, cookie, csrf, range, origin, anonymous = false, extraHeaders = {} } = {}) {
    if (!anonymous) {
      if (cookie === undefined) cookie = defaultCookie;
      if (csrf === undefined) csrf = defaultCsrf;
    }
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (raw !== undefined) headers.set('Content-Type', type);
    if (cookie) headers.set('Cookie', cookie);
    if (csrf) headers.set('X-CSRF-Token', csrf);
    if (range) headers.set('Range', range);
    if (origin) headers.set('Origin', origin);
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
    const requestPath = new URL(`${base}${route}`).pathname;
    const deviceTargetRoutes = /^\/api\/admin\/(?:display(?:\/|$)|display-os(?:\/|$)|whiteboard(?:\/|$)|display-config\/|desktop-clock\/fonts(?:\/|$)|display-scenarios(?:\/|$)|information-layouts\/[^/]+\/activate$|media\/(?:queue(?:\/|$)|play$|playlists\/[^/]+\/apply$))/;
    if (selectedDisplayTerminalId && deviceTargetRoutes.test(requestPath) && !headers.has('X-ClassNote-Target-Terminal')) {
      headers.set('X-ClassNote-Target-Terminal', selectedDisplayTerminalId);
    }
    if (requestPath === '/api/display/state' && selectedDisplayTerminalId && !headers.has('X-ClassNote-Preview-Class') && !headers.has('X-ClassNote-Terminal')) {
      const credentials = pairedTerminalCredentials.get(selectedDisplayTerminalId);
      if (credentials) {
        headers.set('X-ClassNote-Terminal', selectedDisplayTerminalId);
        headers.set('X-ClassNote-Terminal-Token', credentials.token);
      }
    }
    const request = new Request(`${base}${route}`, {
      method,
      headers,
      body: raw === undefined ? body === undefined ? undefined : JSON.stringify(body) : raw
    });
    const response = await worker.fetch(request, env);
    const text = await response.text();
    const isJson = response.headers.get('Content-Type')?.includes('json');
    const result = isJson ? JSON.parse(text) : null;
    if (requestPath === '/api/display/pairing-code' && response.ok && result?.data?.code && body?.terminal_id && body?.terminal_token) {
      pairingCodeTerminals.set(result.data.code, { terminalId: body.terminal_id, token: body.terminal_token });
    }
    if (requestPath === '/api/admin/devices/pair' && response.ok) {
      const paired = pairingCodeTerminals.get(body?.code);
      if (paired) {
        pairedTerminalCredentials.set(paired.terminalId, { token: paired.token });
        selectedDisplayTerminalId = paired.terminalId;
      }
    }
    if (/^\/api\/admin\/devices\/[A-Za-z0-9_-]{16,80}\/unbind$/.test(requestPath) && response.ok && selectedDisplayTerminalId === requestPath.split('/')[4]) {
      selectedDisplayTerminalId = '';
    }
    return { response, text, result };
  }

  try {
    let result = await call('/');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /教室大屏/);
    assert.match(result.response.headers.get('Content-Security-Policy'), /style-src-attr 'unsafe-inline'/);
    result = await call('/admin.html');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /assets\/admin-v2\/app\.js/);
    assert.match(result.text, /assets\/admin-v2\/tokens\.css/);
    assert.match(result.text, /assets\/admin-v2\/app\.css/);
    assert.match(result.text, /markdown-renderer\.js/);
    assert.match(result.text, /katex\.min\.css/);
    assert.match(result.text, /id="auth-root"/);
    assert.match(result.text, /id="app-shell"/);
    assert.match(result.text, /id="page-root"/);
    assert.doesNotMatch(result.text, /assets\/admin\.js|assets\/industrial\.css|assets\/design-tokens\.css/);
    const adminViews = await call('/assets/admin-v2/views.js');
    assert.equal(adminViews.response.status, 200);
    assert.match(adminViews.text, /data-format="bold"/);
    assert.match(adminViews.text, /data-action="preview-entry"/);
    assert.match(adminViews.text, /data-action="apply-media-queue"/);
    assert.match(adminViews.text, /data-action="batch-display-style"/);
    const adminApp = await call('/assets/admin-v2/app.js');
    assert.equal(adminApp.response.status, 200);
    assert.match(adminApp.text, /function uploadEditorMedia/);
    assert.match(adminApp.text, /return 'icon-only'/, 'icon-only is the default navigation style');
    assert.match(adminApp.text, /nav-button__label/, 'labels exist only for the explicit alternate navigation style');
    assert.match(adminApp.text, /function mountDisplayPreviewFrame/);
    assert.match(adminApp.text, /未选择大屏/);
    assert.doesNotMatch(adminApp.text, /先选择一台在线大屏，才能开始远程白板/);
    const adminViewsSource = adminViews.text;
    assert.match(adminViewsSource, /value="icon-only"/);
    assert.match(adminViewsSource, /value="labels"/);
    const adminIcons = await call('/assets/admin-v2/icons.js');
    assert.equal(adminIcons.response.status, 200);
    assert.match(adminIcons.text, /fill="none" stroke="currentColor"/);
    assert.match(adminIcons.text, /Unknown local icon/);
    const adminCss = await call('/assets/admin-v2/app.css');
    assert.equal(adminCss.response.status, 200);
    assert.match(adminCss.text, /backdrop-filter:\s*blur\(var\(--cn-glass-blur\)\)/);
    assert.match(adminApp.text, /nav\.classList\.add\('glass'\)/);
    assert.match(adminCss.text, /\.feature-row/);
    assert.match(adminCss.text, /\.whiteboard-layout/);
    assert.match(adminCss.text, /@media \(max-width: 359px\)[\s\S]*?\.whiteboard-page-control/);
    assert.match(adminCss.text, /@media \(orientation: landscape\)[\s\S]*?\.whiteboard-drawing-toolbar \{ bottom: 64px; \}/);
    assert.doesNotMatch(result.text, /大屏实时控制台/);
    assert.doesNotMatch(result.text, /CLASSROOM WORKSPACE|CLASSNOTE \/ DISPLAY|CLASSNOTE \/ CONTROL|CLASSNOTE \/ WORKSPACE/);
    assert.doesNotMatch(result.text, /__CLASSNOTE_(?:VERSION|BUILD)__/);
    assert.match(result.text, /<meta name="classnote-version" content="\d+\.\d+\.\d+"/);
    const staticIcons = [...new Set([...result.text.matchAll(/data-lucide="([a-z0-9-]+)"/g)].map(match => match[1]))];
    const staticIconResponses = await Promise.all(staticIcons.map(name => call(`/assets/icons/${name}.svg`)));
    for (let index = 0; index < staticIcons.length; index++) assert.equal(staticIconResponses[index].response.status, 200, `missing Lucide icon asset: ${staticIcons[index]}`);
    result = await call('/display.html');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /id="desktop-clock-screen"/);
    assert.match(result.text, /id="desktop-clock-time"/);
    assert.doesNotMatch(result.text, /standby-screen|standby-clock|screen-saver/i);
    assert.match(result.text, /assets\/industrial\.css/);
    assert.match(result.text, /assets\/fonts\/oppo-sans-4\.0\.ttf/);
    assert.match(result.text, /whiteboard-geometry\.js/);
    assert.match(result.text, /classnote-interactions\.js/);
    assert.doesNotMatch(result.text, /<(?:script|link)[^>]+(?:src|href)="https?:\/\//i, 'display scripts, styles, fonts, and icon libraries should be served locally');
    const displayIcons = [...new Set([...result.text.matchAll(/data-lucide="([a-z0-9-]+)"/g)].map(match => match[1]))];
    const displayIconResponses = await Promise.all(displayIcons.map(name => call(`/assets/icons/${name}.svg`)));
    for (let index = 0; index < displayIcons.length; index++) assert.equal(displayIconResponses[index].response.status, 200, `missing local display icon asset: ${displayIcons[index]}`);
    for (const tool of ['ruler','triangle','protractor','compass','axes']) assert.match(result.text, new RegExp(`value="${tool}"`));
    assert.doesNotMatch(result.text, /__CLASSNOTE_(?:VERSION|BUILD)__/);
    result = await call('/assets/whiteboard-geometry.js');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /drawGeometry/);
    assert.match(result.text, /protractor/);
    result = await call('/assets/industrial.css');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /font-family:\s*"OPPO Sans 4\.0"/);
    assert.match(result.text, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
    result = await call('/assets/design-tokens.css');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /--cn-dark-bg:\s*#101113/);
    assert.match(result.text, /--cn-dark-action:\s*#91a9cb/);
    assert.match(result.text, /--cn-light-action:\s*#687f9f/);
    assert.match(result.text, /--cn-radius-button:\s*9px/);
    assert.match(result.text, /--cn-motion-page:\s*300ms/);
    assert.match(result.text, /--cn-glass-blur:\s*10px/);
    assert.match(result.text, /--cn-font-sans:\s*"OPPO Sans 4\.0"/);
    assert.match(result.text, /--surface-soft:\s*var\(--panel-soft\)/);
    result = await call('/assets/display.css');
    assert.match(result.text, /desktop-clock-group\[data-clock-style="flip"\]/);
    assert.match(result.text, /desktop-clock-wallpaper-image/);
    assert.match(result.text, /whiteboard-screen\[data-background-tone="dark"\] \.display-whiteboard-header/);
    assert.doesNotMatch(result.text, /whiteboard-screen\[data-background="(?:green|graphite|blue)"\] \{ background:[^}]*color:/);
    result = await call('/assets/classnote-interactions.js');
    assert.match(result.text, /nativeControlSelector='\[data-native-control\],\.sr-only'/);
    assert.match(result.text, /controlsWithin\(root,'select'\)/);
    result = await call('/assets/icons/monitor.svg');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /<svg/);
    result = await call('/assets/icons/message-square.svg');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /<svg/);
    result = await call('/assets/icons/settings-2.svg');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /<svg/);
    result = await call('/assets/markdown-renderer.js');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /math_block/);
    result = await call('/assets/admin.js');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /api\/admin\/schedule-specials\?date=/);
    assert.doesNotMatch(result.text, /api\/admin\/special-schedule\?date=/);
    assert.doesNotMatch(result.text, /setServiceState\(/);
    assert.equal((await call('/assets/screen-saver.js')).response.status, 404);
    assert.equal((await call('/assets/screen-saver.css')).response.status, 404);
    for (const wallpaper of ['soft-architecture','quiet-ocean','moon-surface','mountain-dawn']) assert.equal((await call(`/assets/wallpapers/${wallpaper}.svg`)).response.status, 404);
    result = await call('/vendor/three.module.js');
    assert.equal(result.response.status, 404);
    result = await call('/vendor/qrcode-generator.mjs');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /export default qrcode/);
    assert.equal((await call('/vendor/qrcode-generator.js')).response.status, 404);
    const oppoFontHead=await worker.fetch(new Request(`${base}/assets/fonts/oppo-sans-4.0.ttf`,{method:'HEAD'}),env);
    assert.equal(oppoFontHead.status,200);
    assert.equal(oppoFontHead.headers.get('Content-Type'),'font/ttf');
    const oppoLicense=await call('/assets/fonts/oppo-sans-4.0-license.txt');
    assert.equal(oppoLicense.response.status,200);
    assert.match(oppoLicense.text,/Copyright 2024 Guangdong OPPO Mobile Telecommunications Corp\., Ltd\./);
    const fontResponse = await worker.fetch(new Request(`${base}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`), env);
    assert.equal(fontResponse.status, 200);
    assert.equal(fontResponse.headers.get('Content-Type'), 'font/woff2');
    assert.deepEqual([...new Uint8Array(await fontResponse.arrayBuffer()).slice(0, 4)], [119, 79, 70, 50]);

    sqlite.prepare('UPDATE admin_security_settings SET login_enabled=0,password_hash=? WHERE id=1').run(env.ADMIN_PASSWORD_HASH);
    env.RUNTIME_PLATFORM = '腾讯云 CVM / SQLite / 本地对象存储';
    result = await call('/api/admin/session');
    assert.equal(result.response.status, 401);
    assert.equal((await call('/api/admin/classes')).response.status, 401);
    const legacySid = 'admin_legacy-session-issued-with-login-disabled';
    const legacySignature = createHmac('sha256', env.SESSION_SECRET).update(legacySid).digest('base64url');
    const legacyExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    sqlite.prepare('INSERT INTO admin_sessions(sid,csrf_token,expires_at,created_at,active_class_id) VALUES(?,?,?,?,?)')
      .run(legacySid, 'legacy-csrf-token', legacyExpiry, new Date().toISOString(), 'default');
    assert.equal((await call('/api/admin/session', { cookie: `classnote.sid=${legacySid}.${legacySignature}`, anonymous: true })).response.status, 401,
      'sessions issued by legacy anonymous login must fail closed after migration');
    assert.equal((await call('/api/admin/login', { method: 'POST', body: { password: adminPassword } })).response.status, 403);
    assert.equal((await call('/api/admin/login', { method: 'POST', body: { password: 'wrong-password-2026' }, origin: base })).response.status, 401);
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await call('/api/admin/login', { method: 'POST', body: { password: 'wrong-password-2026' }, origin: base })).response.status, 401);
    }
    const limitedLogin = await call('/api/admin/login', { method: 'POST', body: { password: adminPassword }, origin: base });
    assert.equal(limitedLogin.response.status, 429);
    assert.ok(Number(limitedLogin.response.headers.get('Retry-After')) > 0);
    sqlite.prepare('DELETE FROM admin_login_attempt_limits').run();
    result = await call('/api/admin/login', { method: 'POST', body: { password: adminPassword }, origin: base });
    assert.equal(result.response.status, 200, result.text);
    const csrf = result.result.data.csrf_token;
    const cookie = result.response.headers.get('Set-Cookie').split(';')[0];
    defaultCookie = cookie;
    defaultCsrf = csrf;
    assert.match(result.response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Secure/);
    assert.equal((await call('/api/admin/session', { cookie })).result.data.authenticated, true);
    assert.equal((await call('/api/admin/security', { cookie })).result.data.login_enabled, true);
    const disabledSecurity = await call('/api/admin/security', { method: 'PUT', body: { login_enabled: false }, cookie, csrf });
    assert.equal(disabledSecurity.response.status, 409);
    let systemStatus = await call('/api/admin/status', { cookie });
    assert.equal(systemStatus.response.status, 200, systemStatus.text);
    assert.equal(systemStatus.result.data.node, env.RUNTIME_PLATFORM);
    assert.equal(systemStatus.result.data.database.status, 'unavailable');
    assert.equal(systemStatus.result.data.database_size_bytes, null);
    assert.equal(systemStatus.result.data.backup_storage.status, 'available');
    env.DATABASE_CAPABILITIES = { dialect: 'sqlite', label: 'test SQLite adapter', async getMetrics() { return { size_bytes: 4096 }; } };
    systemStatus = await call('/api/admin/status', { cookie });
    assert.equal(systemStatus.result.data.database.dialect, 'sqlite');
    assert.equal(systemStatus.result.data.database_size_bytes, 4096);
    assert.equal(systemStatus.result.data.node, 'test SQLite adapter');
    result = await call('/api/display/state');
    assert.equal(result.result.data.settings.mode, 'standard');
    assert.equal(result.result.data.settings.desktop_clock_style, 'digital');
    assert.equal('screen_saver_type' in result.result.data.settings, false);
    assert.equal('standby_clock_style' in result.result.data.settings, false);
    assert.equal(result.result.data.control.source, 'history');
    assert.equal((await call('/api/admin/courses', { method: 'POST', body: { weekday: 1, title: 'No token', start_time: '08:00', end_time: '08:45' }, anonymous: true })).response.status, 401);
    result = await call('/api/admin/courses', { method: 'POST', body: { weekday: 1, title: '数学', start_time: '08:00', end_time: '08:45', notes: '第一节' }, cookie, csrf });
    assert.equal(result.response.status, 201);
    let courseId = result.result.data.id;
    assert.ok(Number.isSafeInteger(courseId) && courseId > 0);
    assert.equal((await call('/api/admin/courses', { method: 'POST', body: { weekday: 1, title: '冲突课程', start_time: '08:30', end_time: '09:00' }, cookie, csrf })).response.status, 409);
    assert.equal((await call('/api/admin/courses', { method: 'POST', body: { weekday: 8, title: '无效', start_time: '08:30', end_time: '09:00' }, cookie, csrf })).response.status, 400);
    const extraCourses=[];
    for(let index=0;index<8;index++){
      const hour=9+index;
      const created=await call('/api/admin/courses',{method:'POST',body:{weekday:1,title:`周一课程 ${index+1}`,start_time:`${String(hour).padStart(2,'0')}:00`,end_time:`${String(hour).padStart(2,'0')}:45`,notes:''},cookie,csrf});
      assert.equal(created.response.status,201);extraCourses.push(created.result.data);
    }
    let weeklyCourses=(await call('/api/admin/courses')).result.data;
    assert.equal(weeklyCourses.filter(item=>item.weekday===1).length,9,'the weekly schedule must allow more than four courses in a day');
    let courseTemplate=await call('/api/admin/course-templates',{method:'POST',body:{name:'自动化测试课程表',courses:weeklyCourses.map(({weekday,title,start_time,end_time,notes})=>({weekday,title,start_time,end_time,notes}))},cookie,csrf});
    assert.equal(courseTemplate.response.status,201);assert.equal(courseTemplate.result.data.courses.length,9);
    assert.equal((await call(`/api/admin/course-templates/${courseTemplate.result.data.id}/apply`,{method:'POST',body:{confirm_replace:true},cookie,csrf})).response.status,200);
    weeklyCourses=(await call('/api/admin/courses')).result.data;assert.equal(weeklyCourses.filter(item=>item.weekday===1).length,9);
    courseId=weeklyCourses.find(item=>item.title==='数学').id;
    let copiedDay=await call('/api/admin/courses/copy-day',{method:'POST',body:{source_weekday:1,target_weekday:7},cookie,csrf});
    assert.equal(copiedDay.response.status,201);assert.equal(copiedDay.result.data.count,9);
    assert.equal((await call('/api/admin/courses/copy-day',{method:'POST',body:{source_weekday:1,target_weekday:7},cookie,csrf})).response.status,409,'overlapping day copy must be rejected');
    const sundayCourses=(await call('/api/admin/courses')).result.data.filter(item=>item.weekday===7);
    for(const item of sundayCourses)assert.equal((await call(`/api/admin/courses/${item.id}`,{method:'DELETE',cookie,csrf})).response.status,200);
    assert.equal((await call(`/api/admin/course-templates/${courseTemplate.result.data.id}`,{method:'DELETE',cookie,csrf})).response.status,200);
    result = await call('/api/admin/tasks', { method: 'POST', body: { title: '完成练习', content: '第 3 页 1—5 题', due_date: '2026-10-01', show_on_display: true }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const taskId = result.result.data.id;
    assert.ok(Number.isSafeInteger(taskId) && taskId > 0);
    assert.equal(result.result.data.priority, 'normal', 'legacy task creation defaults to normal priority');
    assert.equal(result.result.data.pinned, 0, 'legacy task creation defaults to unpinned');
    result = await call(`/api/admin/tasks/${taskId}`, { method: 'PUT', body: { title: '完成练习', content: '第 3 页 1—5 题', due_date: '2026-10-01', status: 'open', show_on_display: true, priority: 'urgent', pinned: true }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.priority, 'urgent');
    assert.equal(result.result.data.pinned, 1);
    result = await call(`/api/admin/tasks/${taskId}`, { method: 'PUT', body: { title: '完成练习', content: '旧客户端编辑', due_date: '2026-10-01', status: 'open', show_on_display: true }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.priority, 'urgent', 'older clients that omit task metadata preserve it');
    assert.equal(result.result.data.pinned, 1, 'older clients that omit task metadata preserve pin state');
    result = await call(`/api/admin/tasks/${taskId}`, { method: 'PUT', body: { title: '完成练习', content: '', due_date: '', status: 'open', show_on_display: true, priority: 'critical', pinned: false }, cookie, csrf });
    assert.equal(result.response.status, 400, 'unsupported task priorities are rejected');
    result = await call('/api/admin/tasks');
    assert.equal(result.result.data[0].id, taskId, 'urgent pinned open tasks are ordered before regular tasks');
    const taskSubjectResult=await call('/api/admin/knowledge/subjects',{method:'POST',body:{name:'任务数学'},cookie,csrf});
    assert.equal(taskSubjectResult.response.status,201);const taskSubjectId=taskSubjectResult.result.data.id;
    assert.equal((await call('/api/admin/tasks',{method:'POST',body:{title:'不存在学科',subject_id:'sub_missing_subject'},cookie,csrf})).response.status,400,'task subject IDs must belong to the active class');
    const invalidRepeat = await call('/api/admin/tasks', { method:'POST', body:{title:'缺少截止时间的重复任务',repeat_rule:'weekly'}, cookie, csrf });
    assert.equal(invalidRepeat.response.status,400,'recurring tasks require a due date');
    result = await call('/api/admin/tasks', { method:'POST', body:{title:'每周练习',content:'完成本周练习',due_date:'2026-12-04',status:'open',repeat_rule:'weekly',subject_id:taskSubjectId,show_on_display:true,priority:'high',pinned:true}, cookie, csrf });
    assert.equal(result.response.status,201);assert.equal(result.result.data.repeat_rule,'weekly');assert.equal(result.result.data.subject_id,taskSubjectId);
    const recurringTaskId=result.result.data.id;
    const recurringSeries=sqlite.prepare('SELECT recurrence_series_id FROM learning_tasks WHERE id=?').get(recurringTaskId).recurrence_series_id;
    assert.match(recurringSeries,/^[A-F0-9]{32}$/);
    const completeRecurring=()=>call(`/api/admin/tasks/${recurringTaskId}`,{method:'PUT',body:{title:'每周练习',content:'完成本周练习',due_date:'2026-12-04',status:'done',repeat_rule:'weekly',show_on_display:true,priority:'high',pinned:true},cookie,csrf});
    result=await completeRecurring();assert.equal(result.response.status,200);
    let occurrences=sqlite.prepare('SELECT id,due_date,status,show_on_display,priority,pinned FROM learning_tasks WHERE recurrence_series_id=? ORDER BY due_date').all(recurringSeries);
    assert.equal(occurrences.length,2,'completion creates exactly one next occurrence');
    assert.deepEqual(occurrences.map(item=>[item.due_date,item.status]),[['2026-12-04','done'],['2026-12-11','open']]);
    assert.deepEqual([occurrences[1].show_on_display,occurrences[1].priority,occurrences[1].pinned,sqlite.prepare('SELECT subject_id FROM learning_tasks WHERE id=?').get(occurrences[1].id).subject_id],[1,'high',1,taskSubjectId],'the next occurrence preserves classroom metadata');
    result=await completeRecurring();assert.equal(result.response.status,200);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM learning_tasks WHERE recurrence_series_id=?').get(recurringSeries).count,2,'repeating completion of an already completed task does not duplicate the next occurrence');
    result=await call(`/api/admin/tasks/${recurringTaskId}`,{method:'PUT',body:{title:'每周练习',content:'完成本周练习',due_date:'2026-12-04',status:'open',repeat_rule:'weekly',show_on_display:true,priority:'high',pinned:true},cookie,csrf});
    assert.equal(result.response.status,200);result=await completeRecurring();assert.equal(result.response.status,200);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM learning_tasks WHERE recurrence_series_id=?').get(recurringSeries).count,2,'reopening and re-completing the same period remains idempotent');
    const nextOccurrence=occurrences[1];
    result=await call('/api/admin/tasks/batch',{method:'POST',body:{action:'complete',ids:[nextOccurrence.id]},cookie,csrf});
    assert.equal(result.result.data.succeeded,1);
    assert.equal(sqlite.prepare('SELECT due_date FROM learning_tasks WHERE recurrence_series_id=? AND status=\'open\'').get(recurringSeries).due_date,'2026-12-18','batch completion advances the next occurrence');
    assert.equal((await call('/api/display/state')).result.data.tasks.some(item=>item.title==='每周练习'&&item.subject==='任务数学'),true,'the display task feed resolves the class subject name');
    const dailyTask=await call('/api/admin/tasks',{method:'POST',body:{title:'每日练习',due_date:'2026-12-02',repeat_rule:'daily'},cookie,csrf});
    assert.equal(dailyTask.response.status,201);
    assert.equal((await call(`/api/admin/tasks/${dailyTask.result.data.id}`,{method:'PUT',body:{title:'每日练习',due_date:'2026-12-02',status:'done',repeat_rule:'daily',show_on_display:false},cookie,csrf})).response.status,200);
    assert.equal(sqlite.prepare('SELECT due_date FROM learning_tasks WHERE recurrence_series_id=(SELECT recurrence_series_id FROM learning_tasks WHERE id=?) ORDER BY due_date DESC LIMIT 1').get(dailyTask.result.data.id).due_date,'2026-12-03');
    const weekdayTask=await call('/api/admin/tasks',{method:'POST',body:{title:'工作日练习',due_date:'2026-12-04',repeat_rule:'weekdays'},cookie,csrf});
    assert.equal(weekdayTask.response.status,201);
    assert.equal((await call(`/api/admin/tasks/${weekdayTask.result.data.id}`,{method:'PUT',body:{title:'工作日练习',due_date:'2026-12-04',status:'done',repeat_rule:'weekdays'},cookie,csrf})).response.status,200);
    assert.equal(sqlite.prepare('SELECT due_date FROM learning_tasks WHERE recurrence_series_id=(SELECT recurrence_series_id FROM learning_tasks WHERE id=?) ORDER BY due_date DESC LIMIT 1').get(weekdayTask.result.data.id).due_date,'2026-12-07','weekday recurrence skips Saturday and Sunday');
    const stoppedOccurrence=sqlite.prepare('SELECT id,due_date FROM learning_tasks WHERE recurrence_series_id=? AND status=\'open\'').get(recurringSeries);
    result=await call(`/api/admin/tasks/${stoppedOccurrence.id}`,{method:'PUT',body:{title:'每周练习',content:'停止重复',due_date:stoppedOccurrence.due_date,status:'open',repeat_rule:'none',show_on_display:true,priority:'high',pinned:true},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.recurrence_series_id,null,'stopping a task series clears its recurrence link');
    result=await call(`/api/admin/tasks/${stoppedOccurrence.id}`,{method:'PUT',body:{title:'每周练习',content:'停止重复',due_date:stoppedOccurrence.due_date,status:'done',repeat_rule:'none',show_on_display:true,priority:'high',pinned:true},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM learning_tasks WHERE recurrence_series_id=?').get(recurringSeries).count,2,'a stopped next occurrence is detached from the series and does not generate another period');
    assert.equal((await call(`/api/admin/tasks/${recurringTaskId}`,{method:'PUT',body:{title:'已完成周期',content:'',due_date:'2026-12-04',status:'done',repeat_rule:'weekly',show_on_display:true,priority:'high',pinned:true},cookie,csrf})).response.status,200);
    assert.equal((await call(`/api/admin/tasks/${recurringTaskId}`,{method:'PUT',body:{title:'已完成周期',content:'',due_date:'2026-12-04',status:'done',repeat_rule:'daily',show_on_display:true,priority:'high',pinned:true},cookie,csrf})).response.status,409,'editing a completed recurrence cannot silently rewrite an already-created next period');
    assert.equal((await call(`/api/admin/knowledge/subjects/${encodeURIComponent(taskSubjectId)}`,{method:'DELETE',cookie,csrf})).response.status,200);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM learning_tasks WHERE subject_id=?').get(taskSubjectId).count,0,'deleting a class subject moves linked tasks to uncategorized');
    result = await call('/api/admin/announcements', { method: 'POST', body: { title: '课间通知', content: '请整理实验器材。', pinned: true, display_duration_seconds: 120, reminder_enabled: true, reminder_duration_seconds: 3 }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const announcementId = result.result.data.id;
    assert.equal(result.result.data.pinned, 1);
    assert.equal(result.result.data.display_duration_seconds, 120);
    assert.equal(result.result.data.reminder_duration_seconds, 3);
    assert.ok(Number.isSafeInteger(announcementId) && announcementId > 0);
    result = await call(`/api/admin/announcements/${announcementId}/publish`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    const initialAnnouncementPublicationId = result.result.data.publication_id;
    assert.ok(initialAnnouncementPublicationId);
    result = await call('/api/display/state');
    assert.equal(result.result.data.announcement.id, announcementId);
    assert.equal(result.result.data.announcement.reminder_enabled, 1);
    assert.equal(result.result.data.announcement.reminder_duration_seconds, 3);
    assert.equal(result.result.data.tasks.some(task => task.id === taskId), true);
    result = await call(`/api/admin/announcements/${announcementId}/pause`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.status, 'paused');
    assert.ok(result.result.data.paused_remaining_seconds > 0);
    const announcementPausedAt = result.result.data.paused_at;
    result = await call(`/api/admin/announcements/${announcementId}`, { method: 'PUT', body: {
      title: '课间通知已修改', content: '编辑公告时保持暂停状态。', preserve_status: true,
      pinned: true, display_duration_seconds: 120, reminder_enabled: true, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.status, 'paused', 'editing a paused announcement in preserve mode must not resume it');
    assert.equal(result.result.data.paused_at, announcementPausedAt);
    assert.equal(result.result.data.publication_id, initialAnnouncementPublicationId, 'editing without republishing must retain the publication identity');
    assert.equal((await call('/api/display/state')).result.data.announcement, null, 'a paused announcement must stop displaying immediately');
    assert.equal((await call('/api/admin/announcements')).result.data.find(item => item.id === announcementId).status, 'paused');
    result = await call(`/api/admin/announcements/${announcementId}/resume`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.status, 'published');
    assert.equal(result.result.data.publication_id, initialAnnouncementPublicationId, 'resuming must retain the publication identity so the first reminder is not repeated');
    assert.equal((await call('/api/display/state')).result.data.announcement.id, announcementId, 'resume restores the active announcement');
    assert.equal((await call(`/api/admin/announcements/${announcementId}/stop`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    result = await call('/api/display/state');
    assert.equal(result.result.data.announcement, null);
    result = await call(`/api/admin/announcements/${announcementId}/publish`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.notEqual(result.result.data.publication_id, initialAnnouncementPublicationId, 'a deliberate republish creates a new reminder identity');
    await call(`/api/admin/announcements/${announcementId}/stop`, { method: 'POST', body: {}, cookie, csrf });

    result = await call('/api/admin/announcements', { method: 'POST', body: {
      title: '原子发布回归', content: '保存与立即展示由单次请求完成。', publish_now: true,
      pinned: false, display_duration_seconds: 0, reminder_enabled: false, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const lifecycleAnnouncementId = result.result.data.id;
    assert.equal(result.result.data.status, 'published');
    assert.equal((await call('/api/display/state')).result.data.announcement.id, lifecycleAnnouncementId);
    sqlite.exec("CREATE TRIGGER fail_announcement_publish_log BEFORE INSERT ON system_logs WHEN NEW.action='announcement.update_publish' BEGIN SELECT RAISE(ABORT,'forced audit failure'); END");
    result = await call(`/api/admin/announcements/${lifecycleAnnouncementId}`, { method: 'PUT', body: {
      title: '不应保存的修改', content: '事务失败时内容和发布状态都应回滚。', publish_now: true,
      pinned: false, display_duration_seconds: 0, reminder_enabled: false, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(result.response.status, 500, 'a failed atomic audit batch must be reported as an error');
    const unchangedAnnouncement = sqlite.prepare('SELECT title,content,status FROM classroom_announcements WHERE id=?').get(lifecycleAnnouncementId);
    assert.equal(unchangedAnnouncement.title, '原子发布回归');
    assert.equal(unchangedAnnouncement.content, '保存与立即展示由单次请求完成。');
    assert.equal(unchangedAnnouncement.status, 'published', 'the published record must remain unchanged when the atomic batch fails');
    sqlite.exec('DROP TRIGGER fail_announcement_publish_log');
    assert.equal((await call(`/api/admin/announcements/${lifecycleAnnouncementId}/pause`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    result = await call(`/api/admin/announcements/${lifecycleAnnouncementId}`, { method: 'DELETE', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/admin/announcements')).result.data.some(item => item.id === lifecycleAnnouncementId), false);
    result = await call('/api/admin/announcements?view=trash');
    const trashedAnnouncement = result.result.data.find(item => item.id === lifecycleAnnouncementId);
    assert.ok(trashedAnnouncement);
    assert.equal(trashedAnnouncement.status, 'paused', 'moving a paused announcement to trash preserves its lifecycle state');
    assert.equal((await call(`/api/admin/announcements/${lifecycleAnnouncementId}/restore`, { method: 'POST', body: {}, cookie, csrf })).result.data.status, 'paused');
    assert.equal((await call('/api/display/state')).result.data.announcement, null, 'restoring a paused announcement must not publish it');
    assert.equal((await call(`/api/admin/announcements/${lifecycleAnnouncementId}/resume`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    assert.equal((await call('/api/display/state')).result.data.announcement.id, lifecycleAnnouncementId);
    await call(`/api/admin/announcements/${lifecycleAnnouncementId}`, { method: 'DELETE', body: {}, cookie, csrf });
    assert.equal((await call(`/api/admin/announcements/${lifecycleAnnouncementId}/permanent`, { method: 'DELETE', cookie, csrf })).response.status, 200);
    assert.equal(sqlite.prepare('SELECT id FROM classroom_announcements WHERE id=?').get(lifecycleAnnouncementId), undefined);

    result = await call('/api/admin/announcements', { method: 'POST', body: {
      title: '暂停期间过期回归', content: '绝对有效期不随暂停冻结。', publish_now: true,
      expires_at: new Date(Date.now() + 60_000).toISOString(), display_duration_seconds: 0,
      reminder_enabled: false, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const expiryWhilePausedId = result.result.data.id;
    assert.equal((await call(`/api/admin/announcements/${expiryWhilePausedId}/pause`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    sqlite.prepare('UPDATE classroom_announcements SET expires_at=? WHERE id=?').run(new Date(Date.now() - 1000).toISOString(), expiryWhilePausedId);
    assert.equal((await call('/api/admin/announcements')).result.data.find(item => item.id === expiryWhilePausedId).status, 'expired', 'a paused item whose absolute expiry passed must be projected as expired');
    result = await call(`/api/admin/announcements/${expiryWhilePausedId}/resume`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.status, 'expired');

    result = await call('/api/admin/announcements', { method: 'POST', body: {
      title: '暂停中的计划公告', content: '暂停时刻已过但不提前展示。', scheduled_at: new Date(Date.now() + 60_000).toISOString(),
      expires_at: '', display_duration_seconds: 0, reminder_enabled: false, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const pausedScheduleId = result.result.data.id;
    assert.equal((await call(`/api/admin/announcements/${pausedScheduleId}/pause`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    sqlite.prepare('UPDATE classroom_announcements SET scheduled_at=? WHERE id=?').run(new Date(Date.now() - 1000).toISOString(), pausedScheduleId);
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    assert.equal(sqlite.prepare('SELECT status FROM classroom_announcements WHERE id=?').get(pausedScheduleId).status, 'scheduled', 'scheduler must not publish a paused scheduled announcement');
    assert.equal((await call('/api/display/state')).result.data.announcement, null);
    result = await call(`/api/admin/announcements/${pausedScheduleId}/resume`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.result.data.status, 'published', 'a due scheduled announcement starts when resumed');
    assert.equal((await call('/api/display/state')).result.data.announcement.id, pausedScheduleId);
    await call(`/api/admin/announcements/${pausedScheduleId}/stop`, { method: 'POST', body: {}, cookie, csrf });

    const futureAnnouncement = await call('/api/admin/announcements', { method: 'POST', body: {
      title: '调度只读回归', content: 'GET 不推进状态', scheduled_at: new Date(Date.now() + 60_000).toISOString(),
      expires_at: '', pinned: false, display_duration_seconds: 0, reminder_enabled: false, reminder_duration_seconds: 3
    }, cookie, csrf });
    assert.equal(futureAnnouncement.response.status, 201);
    sqlite.prepare("UPDATE classroom_announcements SET scheduled_at=?,status='scheduled' WHERE id=?")
      .run(new Date(Date.now() - 1000).toISOString(), futureAnnouncement.result.data.id);
    const displayRead = await call('/api/display/state');
    assert.equal(displayRead.result.data.announcement.id, futureAnnouncement.result.data.id);
    await call('/api/admin/announcements');
    assert.equal(sqlite.prepare('SELECT status FROM classroom_announcements WHERE id=?').get(futureAnnouncement.result.data.id).status, 'scheduled', 'GET must not write announcement schedule transitions');
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    assert.equal(sqlite.prepare('SELECT status FROM classroom_announcements WHERE id=?').get(futureAnnouncement.result.data.id).status, 'published', 'the scheduler owns announcement transitions');
    await call(`/api/admin/announcements/${futureAnnouncement.result.data.id}`, { method: 'DELETE', body: {}, cookie, csrf });

    const priorityAnnouncement = await call('/api/admin/announcements', { method: 'POST', body: {
      title:'重要公告',content:'普通重要级用于验证优先级排序。',publish_now:true,category:'important',priority:'important',display_style:'banner',
      display_duration_seconds:0,reminder_enabled:false,reminder_duration_seconds:3
    }, cookie, csrf });
    assert.equal(priorityAnnouncement.response.status,201);
    assert.equal(priorityAnnouncement.result.data.display_style,'banner');
    const compatibilityEdit=await call(`/api/admin/announcements/${priorityAnnouncement.result.data.id}`,{method:'PUT',body:{
      title:'重要公告兼容编辑',content:'未传入新字段的旧客户端不得清除展示配置。',preserve_status:true
    },cookie,csrf});
    assert.equal(compatibilityEdit.response.status,200);
    assert.equal(compatibilityEdit.result.data.category,'important');
    assert.equal(compatibilityEdit.result.data.priority,'important');
    assert.equal(compatibilityEdit.result.data.display_style,'banner');
    const urgentAnnouncement = await call('/api/admin/announcements', { method: 'POST', body: {
      title:'紧急公告',content:'紧急级公告应优先显示。',publish_now:true,category:'urgent',priority:'urgent',display_style:'ticker',
      display_duration_seconds:0,reminder_enabled:false,reminder_duration_seconds:3
    }, cookie, csrf });
    assert.equal(urgentAnnouncement.response.status,201);
    let activeAnnouncementResult=await call('/api/display/state');
    assert.equal(activeAnnouncementResult.result.data.announcement.id,urgentAnnouncement.result.data.id);
    assert.equal(activeAnnouncementResult.result.data.announcement.category,'urgent');
    assert.equal(activeAnnouncementResult.result.data.announcement.priority,'urgent');
    assert.equal(activeAnnouncementResult.result.data.announcement.display_style,'ticker');
    await call(`/api/admin/announcements/${urgentAnnouncement.result.data.id}/stop`,{method:'POST',body:{},cookie,csrf});
    activeAnnouncementResult=await call('/api/display/state');
    assert.equal(activeAnnouncementResult.result.data.announcement.id,priorityAnnouncement.result.data.id,'after the urgent announcement ends, the next eligible priority becomes active');
    const adminOnlyAnnouncement=await call('/api/admin/announcements',{method:'POST',body:{
      title:'仅管理端记录',content:'不应进入大屏状态。',category:'daily',priority:'normal',display_style:'admin_only',display_duration_seconds:0,reminder_enabled:false,reminder_duration_seconds:3
    },cookie,csrf});
    assert.equal(adminOnlyAnnouncement.response.status,201);
    assert.equal(adminOnlyAnnouncement.result.data.status,'draft');
    assert.equal((await call(`/api/admin/announcements/${adminOnlyAnnouncement.result.data.id}/publish`,{method:'POST',body:{},cookie,csrf})).response.status,409);
    assert.equal((await call('/api/display/state')).result.data.announcement.id,priorityAnnouncement.result.data.id,'management-only announcements never replace display content');
    assert.equal((await call('/api/admin/announcements',{method:'POST',body:{title:'无效分类',content:'invalid',category:'invalid'},cookie,csrf})).response.status,400);
    await call(`/api/admin/announcements/${priorityAnnouncement.result.data.id}/stop`,{method:'POST',body:{},cookie,csrf});
    await call(`/api/admin/announcements/${adminOnlyAnnouncement.result.data.id}`,{method:'DELETE',body:{},cookie,csrf});
    assert.equal((await call('/api/admin/workspace/preferences', { method: 'PUT', body: { quick_tools: ['random-draw'] }, cookie, csrf })).response.status, 400);
    result = await call('/api/admin/workspace/preferences', { method: 'PUT', body: { quick_tools: ['courses','whiteboard','media'], search_history: ['课间通知'] }, cookie, csrf });
    assert.equal(result.response.status, 200);
    const workspace = await call('/api/admin/workspace/preferences');
    assert.deepEqual(workspace.result.data.quick_tools, ['courses','whiteboard','media']);
    assert.equal(Object.hasOwn(workspace.result.data, 'recent_items'), false);
    result = await call('/api/admin/workspace/preferences', { method: 'PUT', body: { quick_tools: ['queue','display-control','courses'] }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.deepEqual((await call('/api/admin/workspace/preferences')).result.data.quick_tools, ['queue','display-control','courses']);

    const todayParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date()).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));
    const scheduleDate = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
    result = await call('/api/admin/schedule-specials', { method:'POST', body:{ schedule_date:scheduleDate, action:'add', title:'临时实验课', start_time:'22:00', end_time:'23:00', notes:'专项验证 notes-match-xyz' }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const specialId=result.result.data.id;
    assert.equal((await call(`/api/admin/schedule-specials?date=${scheduleDate}`)).result.data[0].title,'临时实验课');
    assert.equal((await call('/api/admin/search/global?q=notes-match-xyz')).result.data.groups.flatMap(group=>group.items).some(item=>item.title==='临时实验课'),true);
    result = await call('/api/admin/search/global?q=临时实验课');
    assert.equal(result.result.data.groups.flatMap(group=>group.items).some(item=>item.title==='临时实验课'),true);
    assert.equal((await call(`/api/admin/schedule-specials/${specialId}`, { method:'DELETE', cookie, csrf })).response.status,200);

    const remoteWhiteboardTerminalId='test-whiteboard-terminal-0002', remoteWhiteboardToken='c'.repeat(43);
    result=await call('/api/display/pairing-code',{method:'POST',body:{terminal_id:remoteWhiteboardTerminalId,terminal_token:remoteWhiteboardToken,terminal_name:'白板测试终端'}});
    assert.equal(result.response.status,201);
    result=await call('/api/admin/devices/pair',{method:'POST',body:{code:result.result.data.code,terminal_name:'白板测试终端'},cookie,csrf});
    assert.equal(result.response.status,200);
    const remoteWhiteboardHeaders={'X-ClassNote-Terminal':remoteWhiteboardTerminalId,'X-ClassNote-Terminal-Token':remoteWhiteboardToken};
    result=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:remoteWhiteboardTerminalId,terminal_token:remoteWhiteboardToken,terminal_name:'白板测试终端',mode:'whiteboard',kind:'screen',interaction_state:{active_tool:'whiteboard',whiteboard_active:true,whiteboard_local_active:false}},extraHeaders:remoteWhiteboardHeaders});
    assert.equal(result.response.status,200);
    selectedDisplayTerminalId=remoteWhiteboardTerminalId;
    assert.equal((await call('/api/admin/whiteboard/status')).result.data.revision,0);
    assert.equal(Object.hasOwn((await call('/api/admin/whiteboard/status')).result.data,'document'),false);
    const whiteboardModeSettings=(await call('/api/admin/display/settings')).result.data.settings;
    await call('/api/admin/display/settings',{method:'PUT',body:{settings:{...whiteboardModeSettings,mode:'whiteboard'}},cookie,csrf});
    const initialWhiteboardState=await call('/api/display/state?whiteboard_revision=-1',{extraHeaders:remoteWhiteboardHeaders});
    assert.equal(Object.hasOwn(initialWhiteboardState.result.data.whiteboard,'document'),true,'a screen must fetch remote strokes on its first board revision');
    const unchangedWhiteboardState=await call('/api/display/state?whiteboard_revision=0',{extraHeaders:remoteWhiteboardHeaders});
    assert.equal(Object.hasOwn(unchangedWhiteboardState.result.data.whiteboard,'document'),false,'an unchanged board revision must not resend the vector document');
    await call('/api/admin/display/settings',{method:'PUT',body:{settings:whiteboardModeSettings},cookie,csrf});
    assert.equal((await call('/api/display/whiteboard',{method:'POST',body:{strokes:[{private:'local'}]},extraHeaders:remoteWhiteboardHeaders})).response.status,403);
    result=await call('/api/display/whiteboard/ownership',{method:'POST',body:{active:true},extraHeaders:remoteWhiteboardHeaders});
    assert.equal(result.response.status,200);
    assert.equal((await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin'},cookie,csrf})).response.status,409);
    assert.equal((await call('/api/admin/display/control',{method:'PUT',body:{source:'history',entry_id:null,page:1},cookie,csrf})).response.status,200,'local whiteboard ownership must not block unrelated display controls');
    await call('/api/display/whiteboard/ownership',{method:'POST',body:{active:false},extraHeaders:remoteWhiteboardHeaders});
    const beginRemoteWhiteboard=async(session_id='')=>{const started=await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin',...(session_id?{session_id}:{})},cookie,csrf});assert.equal(started.response.status,200);return{session_id:started.result.data.session_id,revision:started.result.data.revision,document:started.result.data.document};};
    let remoteBoardSession=await beginRemoteWhiteboard();
    assert.equal(remoteBoardSession.document.strokes.length,0,'a new remote whiteboard session starts with a cleared document');
    const remoteControlledDisplayState=await call('/api/display/state?whiteboard_revision=-1',{extraHeaders:remoteWhiteboardHeaders});
    assert.equal(remoteControlledDisplayState.result.data.whiteboard.remote_active,true,'Display OS receives the active remote ownership state');
    assert.equal(remoteControlledDisplayState.result.data.whiteboard.document.active_page_id,remoteBoardSession.document.active_page_id,'the active remote session document is delivered to the paired screen');
    assert.equal((await call('/api/display/whiteboard/ownership',{method:'POST',body:{active:true},extraHeaders:remoteWhiteboardHeaders})).response.status,409,'a local Display OS session cannot take ownership away from an active remote session');
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:remoteBoardSession.session_id,base_revision:remoteBoardSession.revision,stroke:{tool:'pen',color:'#FFFFFF',width:3,points:[{x:0.1,y:0.2},{x:0.8,y:0.7}]}},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.document.strokes.length,1);
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'undo',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,0);assert.equal(result.result.data.document.redo.length,1);
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'redo',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,1);
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'background',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision,background:'graphite',background_color:'#191B1F'},cookie,csrf});
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'page_create',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision,stroke:{tool:'pen',color:'#FFFFFF',width:3,points:[{x:0.3,y:0.4}]}},cookie,csrf});
    assert.equal(result.result.data.document.pages.length,2);
    const endedRemoteWhiteboard=await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:remoteBoardSession.session_id},cookie,csrf});
    assert.equal(endedRemoteWhiteboard.result.data.document.pages.length,1,'ending a remote session clears its page history');
    assert.equal(endedRemoteWhiteboard.result.data.document.pages[0].strokes.length,0,'ending a remote session removes the session strokes immediately');
    assert.equal(endedRemoteWhiteboard.result.data.document.pages[0].background,'graphite','ending a remote session preserves the active background');
    const invalidStrokeSession=await beginRemoteWhiteboard();
    assert.equal(invalidStrokeSession.document.pages.length,1,'a new session discards all previous pages');
    assert.equal(invalidStrokeSession.document.pages[0].background,'graphite','a new session keeps the selected whiteboard background');
    assert.equal(invalidStrokeSession.document.pages[0].background_color,'#191B1F','a new session keeps the selected background color');
    assert.equal(invalidStrokeSession.document.pages[0].strokes.length,0,'a new session removes old strokes from every page');
    assert.equal(invalidStrokeSession.document.pages[0].redo.length,0,'a new session removes redo history');
    assert.equal((await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:invalidStrokeSession.session_id,base_revision:invalidStrokeSession.revision,stroke:{tool:'text',points:[{x:0.2,y:0.3}]}},cookie,csrf})).response.status,400);
    assert.equal((await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:invalidStrokeSession.session_id,base_revision:invalidStrokeSession.revision,stroke:{tool:'image',media_id:'m'.repeat(24),points:[{x:0.2,y:0.3},{x:0.6,y:0.7}]}},cookie,csrf})).response.status,409,'a well-formed image id must still resolve to a live image in the active class');
    await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:invalidStrokeSession.session_id},cookie,csrf});
    remoteBoardSession=await beginRemoteWhiteboard();
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:remoteBoardSession.session_id,base_revision:remoteBoardSession.revision,stroke:{tool:'text',color:'#AACCEE',width:4,text:'课堂重点',points:[{x:0.2,y:0.3}]}},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.document.strokes[0].text,'课堂重点');
    const whiteboardCurrentRevision=result.result.data.revision;
    result=await call('/api/admin/whiteboard/snapshots',{method:'POST',body:{title:'几何复习板书'},cookie,csrf});
    assert.equal(result.response.status,201);const whiteboardSnapshotId=result.result.data.id;
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'clear',session_id:remoteBoardSession.session_id,confirm:true,base_revision:whiteboardCurrentRevision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,0);
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'undo',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,1,'undo restores the strokes removed by clear');
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'redo',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,0,'redo reapplies clear');
    result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'undo',session_id:remoteBoardSession.session_id,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,1);
    result=await call(`/api/admin/whiteboard/snapshots/${whiteboardSnapshotId}/restore`,{method:'POST',body:{confirm:true,base_revision:result.result.data.revision},cookie,csrf});
    assert.equal(result.result.data.document.strokes.length,1);
    assert.equal((await call('/api/admin/whiteboard/snapshots')).result.data[0].title,'几何复习板书');
    await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:remoteBoardSession.session_id},cookie,csrf});
    const staleStrokeSession=await beginRemoteWhiteboard();
    assert.equal((await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:staleStrokeSession.session_id,base_revision:0,stroke:{tool:'pen',points:[{x:0,y:0}]}},cookie,csrf})).response.status,409);
    await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:staleStrokeSession.session_id},cookie,csrf});
    result=await call('/api/admin/whiteboard');
    let geometryRevision=result.result.data.revision;
    remoteBoardSession=await beginRemoteWhiteboard();geometryRevision=remoteBoardSession.revision;
    for(const tool of ['ruler','triangle','protractor','compass','axes']){
      result=await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:remoteBoardSession.session_id,base_revision:geometryRevision,stroke:{tool,color:'#202020',width:3,points:[{x:.2,y:.25},{x:.7,y:.7}]}},cookie,csrf});
      assert.equal(result.response.status,200,`${tool} should be accepted by the shared whiteboard API`);
      assert.equal(result.result.data.document.strokes.at(-1).tool,tool);
      geometryRevision=result.result.data.revision;
    }
    sqlite.prepare('UPDATE display_terminals SET last_seen=? WHERE terminal_id=?').run(new Date(Date.now()-31000).toISOString(),remoteWhiteboardTerminalId);

    result=await call('/api/admin/information-layouts',{method:'POST',body:{name:'测试布局',preset:'custom',widgets:[{id:'clock_1',type:'clock',x:0,y:0,w:5,h:2},{id:'qr_1',type:'qr',title:'课堂资料',x:6,y:0,w:4,h:3,settings:{value:'https://example.com/class'}}]},cookie,csrf});
    assert.equal(result.response.status,201);const layoutId=result.result.data.id;
    assert.equal((await call('/api/admin/information-layouts',{method:'POST',body:{name:'非法布局',widgets:[{type:'clock',x:11,y:0,w:2,h:1}]},cookie,csrf})).response.status,400);
    const previousTarget=selectedDisplayTerminalId;
    const layoutDevices=[['test-layout-terminal-0004','d'.repeat(43),'布局测试设备 D'],['test-layout-terminal-0005','e'.repeat(43),'布局测试设备 E']];
    for(const [id,token,name] of layoutDevices){
      const pairing=await call('/api/display/pairing-code',{method:'POST',body:{terminal_id:id,terminal_token:token,terminal_name:name}});
      assert.equal(pairing.response.status,201,pairing.text);
      assert.equal((await call('/api/admin/devices/pair',{method:'POST',body:{code:pairing.result.data.code,terminal_name:name},cookie,csrf})).response.status,200);
      assert.equal((await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:id,terminal_token:token,terminal_name:name,mode:'standard',page:1,kind:'screen'}})).response.status,200);
    }
    const deviceBLayout=await call('/api/admin/information-layouts/apply',{method:'POST',body:{layout_id:layoutId,terminal_ids:layoutDevices.map(([id])=>id)},cookie,csrf});
    assert.equal(deviceBLayout.response.status,202,deviceBLayout.text);assert.equal(deviceBLayout.result.data.devices.length,2);
    assert.deepEqual(deviceBLayout.result.data.devices.map(item=>item.terminal_id).sort(),layoutDevices.map(([id])=>id).sort());
    const [layoutDeviceD,layoutDeviceE]=layoutDevices;
    const deviceBState=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':layoutDeviceD[0],'X-ClassNote-Terminal-Token':layoutDeviceD[1]}});
    const deviceCState=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':layoutDeviceE[0],'X-ClassNote-Terminal-Token':layoutDeviceE[1]}});
    assert.equal(deviceBState.result.data.information_layout.id,`layout_${layoutId}`);
    assert.equal(deviceCState.result.data.information_layout.id,`layout_${layoutId}`);
    const secondDeviceLayout=await call('/api/admin/information-layouts',{method:'POST',body:{name:'仅供大屏 B',preset:'single',widgets:[{id:'clock_b',type:'clock',x:0,y:0,w:12,h:6}]},cookie,csrf});
    assert.equal(secondDeviceLayout.response.status,201);
    assert.equal((await call(`/api/admin/information-layouts/${secondDeviceLayout.result.data.id}/activate`,{method:'PUT',body:{},cookie,csrf,extraHeaders:{'X-ClassNote-Target-Terminal':layoutDeviceD[0]}})).response.status,200);
    const updatedDeviceB=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':layoutDeviceD[0],'X-ClassNote-Terminal-Token':layoutDeviceD[1]}});
    const untouchedDeviceC=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':layoutDeviceE[0],'X-ClassNote-Terminal-Token':layoutDeviceE[1]}});
    assert.equal(updatedDeviceB.result.data.information_layout.name,'仅供大屏 B');
    assert.equal(untouchedDeviceC.result.data.information_layout.id,`layout_${layoutId}`,'activating a layout for one device must not overwrite another device');
    for(const [id] of layoutDevices)await call(`/api/admin/devices/${id}/unbind`,{method:'POST',body:{},cookie,csrf});
    selectedDisplayTerminalId=previousTarget;
    assert.equal((await call(`/api/admin/information-layouts/${layoutId}/activate`,{method:'PUT',body:{},cookie,csrf})).response.status,200);
    result=await call('/api/display/state');assert.equal(result.result.data.settings.mode,'information');assert.ok([layoutId,`layout_${layoutId}`].includes(result.result.data.information_layout.id));
    result=await call('/api/admin/display-plans',{method:'POST',body:{name:'当天演示计划',plan_date:scheduleDate,start_time:'00:00',end_time:'23:59',priority:100,enabled:true,settings:{mode:'desktop_clock'}},cookie,csrf});
    assert.equal(result.response.status,201);const planId=result.result.data.id;
    const revisionBeforePlanRead=sqlite.prepare('SELECT config_revision FROM display_state WHERE id=1').get().config_revision;
    const commandsBeforePlanRead=sqlite.prepare('SELECT COUNT(*) AS count FROM display_commands').get().count;
    result=await call('/api/display/state');assert.equal(result.result.data.active_plan.id,planId);assert.equal(result.result.data.settings.mode,'desktop_clock');
    assert.equal(sqlite.prepare('SELECT config_revision FROM display_state WHERE id=1').get().config_revision,revisionBeforePlanRead,'display state GET must not persist plan commands');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM display_commands').get().count,commandsBeforePlanRead,'display state GET must not create commands');
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    assert.ok(sqlite.prepare('SELECT config_revision FROM display_state WHERE id=1').get().config_revision>revisionBeforePlanRead,'scheduled processing must persist the matching plan');
    await call(`/api/admin/display-plans/${planId}`,{method:'DELETE',cookie,csrf});
    result=await call('/api/display/state');assert.equal(result.result.data.settings.mode,'information');
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    result=await call('/api/admin/display-scenarios');assert.ok(result.result.data.some(item=>item.name==='开始上课'));
    result=await call('/api/admin/display-scenarios',{method:'POST',body:{name:'自定义沉浸场景',icon:'monitor-play',settings:{mode:'immersive',theme:'dark'}},cookie,csrf});
    assert.equal(result.response.status,201);const scenarioId=result.result.data.id;
    await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:remoteWhiteboardTerminalId,terminal_token:remoteWhiteboardToken,terminal_name:'白板测试终端',mode:'whiteboard',kind:'screen'},extraHeaders:{'X-ClassNote-Terminal':remoteWhiteboardTerminalId,'X-ClassNote-Terminal-Token':remoteWhiteboardToken}});
    result=await call(`/api/admin/display-scenarios/${scenarioId}/apply`,{method:'PUT',body:{},cookie,csrf});assert.equal(result.response.status,200);assert.equal(result.result.data.command.status,'pending');
    const pendingDisplayCommand=result.result.data.command;
    const commandById=await call(`/api/admin/display/commands?ids=${encodeURIComponent(pendingDisplayCommand.command_id)}`,{cookie});
    assert.equal(commandById.response.status,200);assert.equal(commandById.result.data[0].status,'pending');
    assert.equal(commandById.result.data[0].target_terminal_id,remoteWhiteboardTerminalId);
    const activeCommands=await call('/api/admin/display/commands?active=1',{cookie});
    assert.ok(activeCommands.result.data.some(command=>command.command_id===pendingDisplayCommand.command_id),'pending terminal command must be recoverable after a page reload');
    result=await call('/api/admin/display/settings',{method:'PUT',body:{settings:{mode:'standard'}},cookie,csrf});assert.equal(result.response.status,200);
    assert.equal((await call(`/api/admin/display-scenarios/${scenarioId}`,{method:'DELETE',cookie,csrf})).response.status,200);

    assert.ok((await call('/api/admin/display-config/history')).result.data.some(item => item.action === 'settings'));
    result=await call('/api/admin/display/settings',{method:'PUT',body:{settings:{mode:'standard',theme:'dark',title_size:50}},cookie,csrf});
    assert.equal(result.response.status,200);
    result=await call('/api/admin/display-config/presets',{method:'POST',body:{name:'测试展示预设',settings:{mode:'immersive',theme:'light',title_size:60}},cookie,csrf});
    assert.equal(result.response.status,201);const displayPresetId=result.result.data.id;
    assert.equal((await call('/api/admin/display-config/presets',{method:'POST',body:{name:'测试展示预设',settings:{}},cookie,csrf})).response.status,409);
    result=await call(`/api/admin/display-config/presets/${displayPresetId}`,{method:'PUT',body:{name:'已编辑展示预设',settings:{mode:'immersive',theme:'dark',title_size:62}},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.name,'已编辑展示预设');assert.equal(result.result.data.settings.title_size,62);
    result=await call('/api/admin/display-config/presets',{method:'POST',body:{name:'展示预设副本',settings:result.result.data.settings},cookie,csrf});
    assert.equal(result.response.status,201);const displayPresetCopyId=result.result.data.id;
    result=await call(`/api/admin/display-config/presets/${displayPresetId}/apply`,{method:'POST',body:{},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.settings.mode,'immersive');assert.equal(result.result.data.settings.title_size,62);
    result=await call('/api/admin/display-config/history',{cookie});
    assert.ok(result.result.data.some(item=>item.action==='preset'&&!item.is_undone));
    result=await call('/api/admin/display-config/history/action',{method:'POST',body:{action:'undo'},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.settings.mode,'standard');assert.equal(result.result.data.settings.title_size,50);
    result=await call('/api/admin/display-config/history/action',{method:'POST',body:{action:'redo'},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.settings.mode,'immersive');assert.equal(result.result.data.settings.title_size,62);
    assert.equal((await call(`/api/admin/display-config/presets/${displayPresetCopyId}`,{method:'DELETE',cookie,csrf})).response.status,200);
    assert.equal((await call(`/api/admin/display-config/presets/${displayPresetId}`,{method:'DELETE',cookie,csrf})).response.status,200);

    assert.equal((await call(`/api/admin/tasks/${taskId}`, { method: 'DELETE', cookie, csrf })).response.status, 200);
    assert.equal((await call('/api/admin/tasks')).result.data.some(item => item.id === taskId), false, 'trashed tasks leave the active list');
    assert.equal((await call('/api/admin/tasks?view=trash')).result.data.some(item => item.id === taskId && item.deleted_at), true);
    assert.equal((await call(`/api/admin/tasks/${taskId}/restore`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    assert.equal((await call('/api/admin/tasks')).result.data.some(item => item.id === taskId), true, 'restored task returns to the active list');
    assert.equal((await call(`/api/admin/tasks/${taskId}/archive`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    assert.equal((await call('/api/admin/tasks?view=archived')).result.data.some(item => item.id === taskId && item.archived_at), true);
    assert.equal((await call(`/api/admin/tasks/${taskId}/unarchive`, { method: 'POST', body: {}, cookie, csrf })).response.status, 200);
    const batchTasks = await Promise.all(['批量任务甲','批量任务乙'].map(title => call('/api/admin/tasks', { method:'POST', body:{title,content:'batch test'}, cookie, csrf })));
    const batchTaskIds = batchTasks.map(item => item.result.data.id);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'complete',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.response.status,200); assert.equal(result.result.data.succeeded,2); assert.equal(result.result.data.failed,0);
    assert.equal((await call('/api/admin/tasks')).result.data.filter(item => batchTaskIds.includes(item.id) && item.status === 'done').length,2);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'trash',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.result.data.succeeded,2);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'restore',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.result.data.succeeded,2);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'archive',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.result.data.succeeded,2);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'unarchive',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.result.data.succeeded,2);
    result = await call('/api/admin/tasks/batch', { method:'POST', body:{action:'trash',ids:batchTaskIds}, cookie, csrf });
    assert.equal(result.result.data.succeeded,2);
    assert.equal((await call(`/api/admin/tasks/${batchTaskIds[0]}/permanent`, { method:'DELETE', cookie, csrf })).response.status,200);
    result = await call('/api/admin/tasks?view=trash');
    assert.equal(result.result.data.some(item => item.id === batchTaskIds[0]),false);
    assert.equal(result.result.data.some(item => item.id === batchTaskIds[1]),true);
    assert.equal((await call('/api/admin/tasks/batch', { method:'POST', body:{action:'archive',ids:[]}, cookie, csrf })).response.status,400);
    assert.equal((await call(`/api/admin/courses/${courseId}`, { method: 'DELETE', cookie, csrf })).response.status, 200);
    assert.equal((await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { mode: 'immersive' } }, anonymous: true })).response.status, 401);
    result = await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { mode: 'immersive', theme: 'light', title_size: 64, library_visible: false, layout: 'equal', black_screen: true, frozen: true } }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.mode, 'immersive');
    assert.equal(result.result.data.settings.title_size, 64);
    assert.equal(result.result.data.settings.layout, 'equal');
    assert.equal(result.result.data.settings.black_screen, true);
    assert.equal(result.result.data.settings.frozen, true);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { body_size: 100 } }, cookie, csrf
    })).response.status, 400);
    result = await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { desktop_clock_style: 'dot', desktop_clock_dot_size: 9, desktop_clock_seconds: true, countdown_duration_seconds: 60, countdown_end_behavior: 'desktop_clock' } }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.desktop_clock_style, 'dot');
    assert.equal(result.result.data.settings.desktop_clock_dot_size, 9);
    result = await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { desktop_clock_transition: 'scroll', desktop_clock_transition_duration: .55 } }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.desktop_clock_transition, 'scroll');
    assert.equal(result.result.data.settings.desktop_clock_transition_duration, .55);
    result = await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { display_transition_effect: 'veil', display_transition_duration: .45, display_motion_profile: 'balanced' } }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.display_transition_effect, 'veil');
    assert.equal(result.result.data.settings.display_transition_duration, .45);
    assert.equal(result.result.data.settings.display_motion_profile, 'balanced');
    for (const display_transition_effect of ['spatial-reflow','glass-focus','layered-reveal','light-curtain','spatial-travel','module-recompose']) {
      result = await call('/api/admin/display/settings', {
        method: 'PUT', body: { settings: { display_transition_effect, display_transition_duration: 1.1 } }, cookie, csrf
      });
      assert.equal(result.response.status, 200, `new transition id ${display_transition_effect} must be accepted`);
      assert.equal(result.result.data.settings.display_transition_effect, display_transition_effect);
      assert.equal(result.result.data.settings.display_transition_duration, 1.1);
    }
    for (const display_transition_effect of ['fade','push','zoom','blur','veil','dissolve']) {
      result = await call('/api/admin/display/settings', {
        method: 'PUT', body: { settings: { display_transition_effect } }, cookie, csrf
      });
      assert.equal(result.response.status, 200, `legacy transition id ${display_transition_effect} must remain readable`);
      assert.equal(result.result.data.settings.display_transition_effect, display_transition_effect);
    }
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { display_transition_effect: 'flash' } }, cookie, csrf
    })).response.status, 400);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { display_transition_duration: 1.9 } }, cookie, csrf
    })).response.status, 400);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { display_motion_profile: 'unbounded' } }, cookie, csrf
    })).response.status, 400);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { desktop_clock_transition: 'teleport' } }, cookie, csrf
    })).response.status, 400);
    assert.equal((await call('/api/admin/display/settings', {
      method: 'PUT', body: { settings: { desktop_clock_transition_duration: 2 } }, cookie, csrf
    })).response.status, 400);
    for (const desktop_clock_style of ['digital','dot','seven_segment','flip','outline','pixel','particles','analog']) {
      result = await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { desktop_clock_style } }, cookie, csrf });
      assert.equal(result.response.status, 200);
      assert.equal(result.result.data.settings.desktop_clock_style, desktop_clock_style);
    }
    assert.equal((await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { desktop_clock_style: 'matrix' } }, cookie, csrf })).response.status, 400);
    const legacySettings = JSON.parse(sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId).settings);
    legacySettings.mode='standby'; legacySettings.desktop_clock_style='digital'; legacySettings.standby_clock_style='dot'; legacySettings.screen_saver_type = 'fluid-glass'; legacySettings.auto_standby=true; legacySettings.title_size = 66;
    sqlite.prepare('UPDATE display_device_states SET settings_json=? WHERE terminal_id=?').run(JSON.stringify(legacySettings), selectedDisplayTerminalId);
    result = await call('/api/admin/display/settings');
    assert.equal(result.result.data.settings.mode, 'desktop_clock');
    assert.equal(result.result.data.settings.desktop_clock_style, 'dot');
    assert.equal('screen_saver_type' in result.result.data.settings, false);
    assert.equal('auto_standby' in result.result.data.settings, false);
    assert.equal(result.result.data.settings.title_size, 66);
    assert.equal('screen_saver_dynamic' in result.result.data.settings, false);
    result = await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { screen_saver_type: 'ambient' } }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'start' }, anonymous: true })).response.status, 401);
    result = await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { display_style: 'apple' } }, cookie, csrf });
    assert.equal(result.result.data.settings.display_style, 'apple', 'Apple display style is persisted in the selected terminal settings');
    result = await call('/api/admin/display/settings', { method: 'PUT', body: { settings: { display_style: 'unknown-style' } }, cookie, csrf });
    assert.equal(result.result.data.settings.display_style, 'classic', 'unknown display styles safely fall back to classic');
    result = await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'start' }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.countdown_status, 'running');
    assert.ok(Date.parse(result.result.data.settings.countdown_end_at) > Date.now());
    result = await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'pause' }, cookie, csrf });
    assert.equal(result.result.data.settings.countdown_status, 'paused');
    assert.ok(result.result.data.settings.countdown_remaining_seconds > 0);
    result = await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'resume' }, cookie, csrf });
    assert.equal(result.result.data.settings.countdown_status, 'running');
    result = await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'reset' }, cookie, csrf });
    assert.equal(result.result.data.settings.countdown_status, 'idle');
    await call('/api/admin/display/countdown', { method: 'POST', body: { action: 'start' }, cookie, csrf });
    const countdownRow = sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId);
    const expiredCountdown = JSON.parse(countdownRow.settings);
    expiredCountdown.countdown_end_at = new Date(Date.now() - 1000).toISOString();
    sqlite.prepare('UPDATE display_device_states SET settings_json=? WHERE terminal_id=?').run(JSON.stringify(expiredCountdown), selectedDisplayTerminalId);
    result = await call('/api/admin/display/settings', { extraHeaders: { 'X-ClassNote-Target-Terminal': selectedDisplayTerminalId } });
    assert.equal(result.result.data.settings.countdown_status, 'finished', 'read-side projection must reflect an expired timer before the scheduler tick');
    assert.equal(JSON.parse(sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId).settings).countdown_status, 'running', 'a GET must not persist the projected timer state');
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    assert.equal(JSON.parse(sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId).settings).countdown_status, 'finished', 'the scheduler persists the timer transition');
    result = await call('/api/display/state');
    assert.equal(result.result.data.settings.countdown_status, 'finished');
    assert.equal(result.result.data.settings.mode, 'desktop_clock');
    assert.equal((await call('/api/admin/display/timer', { method: 'POST', body: { action: 'start', timer_type: 'countup' }, anonymous: true })).response.status, 401);
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'start', timer_type: 'countup', display_mode: 'floating', title: '答题用时' }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.timer_status, 'running');
    assert.equal(result.result.data.settings.timer_type, 'countup');
    assert.equal(result.result.data.settings.timer_display_mode, 'floating');
    assert.equal(result.result.data.settings.mode, 'desktop_clock', 'floating timer does not take over the full display mode');
    assert.ok(Date.parse(result.result.data.settings.timer_started_at));
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'pause', timer_type: 'countup' }, cookie, csrf });
    assert.equal(result.result.data.settings.timer_status, 'paused');
    assert.equal(result.result.data.settings.timer_started_at, '');
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'reset', timer_type: 'countup' }, cookie, csrf });
    assert.equal(result.result.data.settings.timer_elapsed_seconds, 0);
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'start', timer_type: 'countdown', display_mode: 'fullscreen', duration_seconds: 300 }, cookie, csrf });
    assert.equal(result.result.data.settings.mode, 'countdown', 'fullscreen timer switches the display mode');
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'end' }, cookie, csrf });
    assert.equal(result.result.data.settings.mode, 'desktop_clock', 'ending a fullscreen timer restores the preceding display mode');
    assert.equal((await call('/api/admin/display/timer', { method: 'POST', body: { action: 'start', timer_type: 'date', target_at: '2020-01-01T00:00:00.000Z' }, cookie, csrf })).response.status, 400);
    result = await call('/api/admin/display/timer', { method: 'POST', body: { action: 'start', timer_type: 'focus', title: '专注练习', focus_seconds: 60, break_seconds: 30, cycles: 2 }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.settings.timer_phase, 'focus');
    let focusSettings = JSON.parse(sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId).settings);
    focusSettings.countdown_end_at = new Date(Date.now() - 1000).toISOString();
    sqlite.prepare('UPDATE display_device_states SET settings_json=? WHERE terminal_id=?').run(JSON.stringify(focusSettings), selectedDisplayTerminalId);
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    result = await call('/api/display/state');
    assert.equal(result.result.data.settings.timer_phase, 'break');
    focusSettings = JSON.parse(sqlite.prepare('SELECT settings_json AS settings FROM display_device_states WHERE terminal_id=?').get(selectedDisplayTerminalId).settings);
    focusSettings.countdown_end_at = new Date(Date.now() - 1000).toISOString();
    sqlite.prepare('UPDATE display_device_states SET settings_json=? WHERE terminal_id=?').run(JSON.stringify(focusSettings), selectedDisplayTerminalId);
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    result = await call('/api/display/state');
    assert.equal(result.result.data.settings.timer_phase, 'focus');
    assert.equal(result.result.data.settings.timer_cycle_index, 2);
    assert.equal((await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'No token', content: 'x' }
    , anonymous: true })).response.status, 401);
    assert.equal((await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-02-30', title: '', content: 'x' }, cookie, csrf
    })).response.status, 400);
    const createdSubject = await call('/api/admin/knowledge/subjects', { method: 'POST', body: { name: '回归数学' }, cookie, csrf });
    assert.equal(createdSubject.response.status, 201);
    const subjectId = createdSubject.result.data.id;
    const createdTag = await call('/api/admin/knowledge/tags', { method: 'POST', body: { name: '回归导数', color: '#5E8BC5' }, cookie, csrf });
    assert.equal(createdTag.response.status, 201);
    const tagId = createdTag.result.data.id;
    const knowledgeCountsBefore = (await call('/api/admin/knowledge/counts')).result.data;
    assert.equal((await call('/api/admin/knowledge/counts', { anonymous:true })).response.status, 401, 'knowledge category counts require an authenticated administrator');
    result = await call('/api/admin/knowledge/metadata');
    assert.equal(result.result.data.subjects.some(item => item.id === subjectId), true);
    assert.equal(result.result.data.tags.some(item => item.id === tagId), true);
    await call('/api/admin/drafts/2026-10-01', {
      method: 'PUT', body: { title: 'Draft before publish', content: 'Draft body.', subject_id: subjectId, tag_ids: [tagId] }, cookie, csrf
    });
    await call('/api/admin/drafts/2026-10-01', {
      method: 'PUT', body: { title: 'Draft before publish updated', content: 'Updated draft body.', subject_id: subjectId, tag_ids: [tagId] }, cookie, csrf
    });
    await call('/api/admin/drafts/2026-10-01', {
      method: 'PUT', body: { title: 'Draft before publish updated again', content: 'Updated without category fields.' }, cookie, csrf
    });
    const savedDraft = (await call('/api/admin/drafts/2026-10-01')).result.data;
    assert.equal(savedDraft.title, 'Draft before publish updated again');
    assert.equal(savedDraft.subject_id, subjectId);
    assert.deepEqual(savedDraft.tag_ids, [tagId]);
    let knowledgeCounts = (await call('/api/admin/knowledge/counts')).result.data;
    assert.equal(knowledgeCounts.drafts, knowledgeCountsBefore.drafts + 1);
    assert.equal(knowledgeCounts.published, knowledgeCountsBefore.published);

    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Fractions', content: 'A published note about 导数.', subject_id: subjectId, tag_ids: [tagId], request_id: 'publish-request-0000000001' }, cookie, csrf
    });
    assert.equal(result.response.status, 201);
    const entryId = result.result.data.id;
    knowledgeCounts = (await call('/api/admin/knowledge/counts')).result.data;
    assert.equal(knowledgeCounts.published, knowledgeCountsBefore.published + 1);
    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Fractions', content: 'A published note about 导数.', subject_id: subjectId, tag_ids: [tagId], request_id: 'publish-request-0000000001' }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.id, entryId);
    assert.equal(result.result.data.replayed, true);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM knowledge_versions WHERE entry_id=?').get(entryId).count, 1);
    assert.equal((await call('/api/admin/drafts/2026-10-01')).result.data, null);
    result = await call(`/api/admin/knowledge/entries?q=${encodeURIComponent('回归导数')}&limit=20&offset=0`);
    assert.equal(result.result.data.items.some(item => item.id === entryId && item.subject?.id === subjectId && item.tags.some(tag => tag.id === tagId)), true, 'Chinese tag search returns the real categorized record');
    result = await call(`/api/admin/entries/${entryId}`, { method: 'PUT', body: { date: '2026-10-01', title: 'Fractions', content: 'A published note about 导数.', subject_id: subjectId, tag_ids: [tagId] }, cookie, csrf });
    assert.equal(result.result.data.changed, false, 'unchanged category metadata does not create a new content version');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM knowledge_versions WHERE entry_id=?').get(entryId).count, 1);
    result = await call('/api/admin/knowledge/batch', { method: 'POST', body: { ids: [entryId], action: 'favorite', value: true }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call('/api/admin/knowledge/entries?favorite=1&limit=20&offset=0');
    assert.equal(result.result.data.items.some(item => item.id === entryId && item.favorite), true);
    result = await call('/api/admin/knowledge/recent?limit=20&offset=0');
    assert.equal(result.result.data.items.some(item => item.id === entryId && item.kind === 'published'), true);
    assert.equal((await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Changed payload', content: 'A published note.', request_id: 'publish-request-0000000001' }, cookie, csrf
    })).response.status, 409);
    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-01', title: 'Duplicate', content: 'Must not replace.' }, cookie, csrf
    });
    assert.equal(result.response.status, 409);
    assert.equal(result.result.data.existing_entry.id, entryId);
    assert.equal(result.result.data.edit_path, `/admin.html?edit=${entryId}`);
    result = await call('/api/admin/search?q=Fractions&limit=10&offset=0');
    assert.equal(result.result.data[0].id, entryId);
    assert.equal(result.result.data[0].status, 'published');
    result = await call('/api/admin/search?q=2026-10-01&limit=10&offset=0');
    assert.equal(result.result.data.some(entry => entry.id === entryId), true);

    const extraEntries = [];
    for (const [date, title] of [['2026-10-02', 'Pagination two'], ['2026-10-03', 'Pagination three']]) {
      const created = await call('/api/admin/entries', { method: 'POST', body: { date, title, content: 'Page test.' }, cookie, csrf });
      assert.equal(created.response.status, 201);
      extraEntries.push(created.result.data.id);
    }
    const pageOne = await call('/api/admin/entries?limit=1&offset=0');
    const pageTwo = await call('/api/admin/entries?limit=1&offset=1');
    assert.equal(pageOne.result.data.length, 1);
    assert.equal(pageTwo.result.data.length, 1);
    assert.notEqual(pageOne.result.data[0].id, pageTwo.result.data[0].id);
    assert.equal((await call('/api/admin/entries?limit=101')).response.status, 400);
    for (const extraId of extraEntries) await call(`/api/admin/entries/${extraId}`, { method: 'DELETE', cookie, csrf });

    result = await call('/api/admin/queue', { method: 'PUT', body: { ids: [entryId] }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call('/api/queue');
    assert.deepEqual(result.result.data.map(item => item.id), [entryId]);
    result = await call('/api/admin/display/control', {
      method: 'PUT', body: { source: 'queue', entry_id: entryId, page: 2 }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.control.page, 2);
    result = await call('/api/display/state');
    assert.equal(result.result.data.control.entry_id, entryId);
    assert.equal(result.result.data.control.source, 'queue');
    assert.equal((await call('/api/admin/display/control', { method: 'PUT', body: { entry_id: 999999 }, anonymous: true })).response.status, 401);
    assert.equal((await call('/api/display/heartbeat', {
      method: 'POST', body: { terminal_id: 'test-screen-terminal-0001', entry_id: entryId, page: 2, mode: 'immersive', kind: 'screen' }, origin: 'https://attacker.test'
    })).response.status, 403);
    const displayState = (await call('/api/display/state')).result.data;
    const terminalId = 'test-screen-terminal-0001';
    const terminalToken = 'a'.repeat(43);
    result = await call('/api/display/pairing-code', { method: 'POST', body: { terminal_id: terminalId, terminal_token: terminalToken, terminal_name: '待配对大屏' } });
    assert.equal(result.response.status, 201);
    const pairingCode = result.result.data.code;
    assert.match(pairingCode, /^\d{6}$/);
    assert.equal((await call('/api/display/state', { extraHeaders: { 'X-ClassNote-Terminal': terminalId } })).response.status, 409);
    const wrongPairingCode=`${pairingCode[0]==='9'?'8':String(Number(pairingCode[0])+1)}${pairingCode.slice(1)}`;
    assert.equal((await call('/api/admin/devices/pair', { method:'POST', body:{ code:wrongPairingCode }, cookie, csrf })).response.status, 400);
    result = await call('/api/admin/devices/pair', { method:'POST', body:{ code:pairingCode, terminal_name:'课堂大屏' }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/display/pairing-status', { method:'POST', body:{ terminal_id:terminalId, code:pairingCode } })).result.data.paired, true);
    result = await call('/display-os.html');
    assert.equal(result.response.status, 200);
    assert.match(result.text, /assets\/display-os\/shell\.css/);
    assert.match(result.text, /assets\/display-os\/app\.js/);
    assert.match(result.text, /assets\/display-os\/experience\.css/);
    assert.match(result.text, /assets\/system-transition\.js/);
    assert.match(result.text, /assets\/display-os\/boot-guard\.js/);
    assert.doesNotMatch(result.text, /assets\/display\.css|assets\/display\.js/);
    assert.match(result.text, /dos-course-notice-root/);
    assert.match(result.text, /dos-topbar-activity/);
    const transitionAsset = await call('/assets/system-transition.js');
    assert.equal(transitionAsset.response.status, 200);
    assert.match(transitionAsset.text, /classnote-system-ready/);
    const liveActivityIcon = await call('/assets/icons/activity.svg');
    assert.equal(liveActivityIcon.response.status, 200);
    assert.match(liveActivityIcon.response.headers.get('Content-Type') || '', /image\/svg\+xml/);
    const classicPage = await call('/display.html');
    assert.equal(classicPage.response.status, 200);
    assert.match(classicPage.text, /assets\/system-transition\.js/);
    const displayOsPreview = await call('/display-os.html?preview=1&class_id=default');
    assert.equal(displayOsPreview.response.status, 200);
    result = await call('/api/admin/display-os/config', { cookie });
    assert.equal(result.response.status, 200, result.text);
    assert.equal(result.result.data.scope, 'default');
    assert.equal(result.result.data.settings.show_topbar, true, 'fresh Display OS configuration shows the system bar');
    assert.equal(result.result.data.settings.show_dock, true, 'fresh Display OS configuration shows the Dock');
    assert.equal(result.result.data.settings.dock_auto_hide, false, 'legacy auto-hide is disabled by default');
    assert.equal(result.result.data.settings.reading_layout, 'editorial', 'fresh Display OS configuration uses the balanced reader layout');
    const classDisplayOsDefault = { ...result.result.data.settings, theme: 'dark', title_size: 70, show_topbar:false, show_dock:false, dock_auto_hide:true, desktop_app_ids:['media','knowledge'], dock_app_ids:['timer','clock'] };
    selectedDisplayTerminalId = '';
    result = await call('/api/admin/display-os/config', { method:'PUT', body:{ settings:classDisplayOsDefault, base_revision:0 }, cookie, csrf });
    assert.equal(result.response.status, 200, result.text);
    assert.equal(result.result.data.scope, 'default');
    assert.equal(result.result.data.settings.show_topbar, false);
    assert.equal(result.result.data.settings.show_dock, false);
    assert.equal(result.result.data.settings.dock_auto_hide,true);
    assert.deepEqual(result.result.data.settings.desktop_app_ids,['media','knowledge']);
    assert.deepEqual(result.result.data.settings.dock_app_ids,['timer','clock']);
    selectedDisplayTerminalId = terminalId;
    result = await call('/api/admin/display-os/config', { cookie });
    assert.equal(result.result.data.scope, 'default', 'terminal without an override reads the class default');
    const terminalDisplayOsConfig = { ...result.result.data.settings, theme:'light', title_size:75 };
    result = await call('/api/admin/display-os/config', { method:'PUT', body:{ settings:terminalDisplayOsConfig, base_revision:result.result.data.revision }, cookie, csrf });
    assert.equal(result.response.status, 200, result.text);
    assert.equal(result.result.data.scope, 'terminal');
    assert.equal(result.result.data.settings.theme, 'light');
    assert.equal((await call('/api/admin/display-os/config', { cookie })).result.data.settings.title_size, 75);
    selectedDisplayTerminalId = '';
    assert.equal((await call('/api/admin/display-os/config', { cookie })).result.data.settings.title_size, 70, 'terminal override must not modify class defaults');
    selectedDisplayTerminalId = terminalId;
    assert.equal((await call('/api/admin/display-os/config', { method:'PUT', body:{ settings:{ ...terminalDisplayOsConfig, theme:'ultraviolet' }, base_revision:2 }, cookie, csrf })).response.status, 400, 'server validates Display OS settings');
    assert.equal((await call('/api/admin/display-os/config', { method:'PUT', body:{ settings:terminalDisplayOsConfig, base_revision:0 }, cookie, csrf })).response.status, 409, 'stale Display OS configuration writes are rejected');
    result = await call('/api/admin/display-os/system', { cookie });
    assert.equal(result.response.status, 200, result.text);
    assert.equal(result.result.data.active_system, 'classic');
    const osSwitch = await call('/api/admin/display-os/system', { method:'PUT', body:{ system_id:'display-os', base_revision:result.result.data.system_revision }, cookie, csrf });
    assert.equal(osSwitch.response.status, 202, osSwitch.text);
    assert.equal(osSwitch.result.data.status, 'offline-pending');
    const staleHeartbeat = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'classic', system_revision:0, mode:'standard', page:1, kind:'screen' } });
    assert.equal(staleHeartbeat.response.status, 200, staleHeartbeat.text);
    assert.equal(staleHeartbeat.result.data.active_system, 'classic', 'a late heartbeat from an earlier system revision cannot acknowledge a newer switch');
    const appliedHeartbeat = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'display-os', system_revision:osSwitch.result.data.system_revision, display_os_config_revision:2, mode:'standard', page:1, kind:'screen' } });
    assert.equal(appliedHeartbeat.response.status, 200, appliedHeartbeat.text);
    assert.equal(appliedHeartbeat.result.data.active_system, 'display-os');
    assert.equal((await call('/api/admin/display-os/system', { cookie })).result.data.active_system, 'display-os');
    const returnSwitch = await call('/api/admin/display-os/system', { method:'PUT', body:{ system_id:'classic', base_revision:osSwitch.result.data.system_revision }, cookie, csrf });
    assert.equal(returnSwitch.response.status, 202, returnSwitch.text);
    const fallbackHeartbeat = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'classic', system_revision:returnSwitch.result.data.system_revision, mode:'standard', page:1, kind:'screen' } });
    assert.equal(fallbackHeartbeat.response.status, 200, fallbackHeartbeat.text);
    assert.equal(fallbackHeartbeat.result.data.active_system, 'classic');
    const failedSwitch = await call('/api/admin/display-os/system', { method:'PUT', body:{ system_id:'display-os', base_revision:returnSwitch.result.data.system_revision }, cookie, csrf });
    assert.equal(failedSwitch.response.status, 202, failedSwitch.text);
    const failedInitHeartbeat = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'classic', system_revision:failedSwitch.result.data.system_revision, system_error:'测试初始化失败', mode:'standard', page:1, kind:'screen' } });
    assert.equal(failedInitHeartbeat.response.status, 200, failedInitHeartbeat.text);
    assert.equal(failedInitHeartbeat.result.data.active_system, 'classic');
    assert.equal(failedInitHeartbeat.result.data.desired_system, 'classic', 'Display OS initialization failure returns desired state to the last active system');
    assert.match(failedInitHeartbeat.result.data.system_error, /测试初始化失败/);
    const recoveredDisplayOs = await call('/api/admin/display-os/system', { method:'PUT', body:{ system_id:'display-os', base_revision:failedInitHeartbeat.result.data.system_revision }, cookie, csrf });
    assert.equal(recoveredDisplayOs.response.status, 202, recoveredDisplayOs.text);
    const displayOsCapabilities=['apps.open','apps.return-home','windows.multiwindow','windows.side-by-side','windows.stacked','windows.floating','windows.picture-in-picture','windows.focus','windows.minimize','windows.close','apps.knowledge.navigate','apps.courses.view','apps.timer.control','apps.media.control','desktop.config','desktop.dock.order','desktop.dock.auto-hide','screen.capture'];
    const runningDisplayOs = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'display-os', system_revision:recoveredDisplayOs.result.data.system_revision, display_os_config_revision:2, display_os_runtime:{protocol_version:1,system_version:'2.5.0',build_id:'test-build',app_ids:['home','knowledge','information','courses','clock','whiteboard','media','timer','announcements','scenes','diagnostics','settings'],capabilities:[...displayOsCapabilities,'unexpected.capability']}, mode:'standard', page:1, kind:'screen', interaction_state:{active_app:'home',display_os_window_state:{mainApp:'home',secondaryApp:null,layout:'single',ratio:.5,focusedWindow:'main',secondaryMinimized:false,recentApps:['home']}} } });
    assert.equal(runningDisplayOs.result.data.active_system, 'display-os');
    const automationHeaders={'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken};
    const advancedRuntime={protocol_version:1,system_version:'2.5.0',build_id:'test-build',app_ids:['home','knowledge','information','courses','clock','whiteboard','media','timer','announcements','scenes','diagnostics','settings'],capabilities:displayOsCapabilities};
    let appCatalog=await call('/api/admin/display-os/apps',{cookie});
    assert.equal(appCatalog.response.status,200,appCatalog.text);
    assert.equal(appCatalog.result.data.runtime.protocol_version,1);
    assert.equal(appCatalog.result.data.runtime.system_version,'2.5.0');
    assert.deepEqual(appCatalog.result.data.runtime.capabilities,displayOsCapabilities,'unknown capability claims are discarded while supported capabilities are retained');
    assert.equal(appCatalog.result.data.window_state.main_app,'home');
    assert.equal(appCatalog.result.data.apps.find(app=>app.id==='knowledge').remotely_openable,true);
    const openDisplayApp=await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'knowledge',request_id:'request_1234567890'},cookie,csrf});
    assert.equal(openDisplayApp.response.status,202,openDisplayApp.text);
    assert.equal(openDisplayApp.result.data.status,'pending','admin receives a queued state, never a fabricated success');
    assert.equal(openDisplayApp.result.data.target_terminal_id,terminalId);
    const appDeliveryState=await call('/api/display/state',{extraHeaders:automationHeaders});
    const appDelivery=appDeliveryState.result.data.display_os_automation.deliveries.find(item=>item.executionId===openDisplayApp.result.data.execution_id);
    assert.equal(appDelivery.actions[0].appId,'knowledge','the active Display OS runtime receives the selected application command');
    const appAck=await call('/api/display/automation/ack',{method:'POST',body:{execution_id:openDisplayApp.result.data.execution_id,status:'applied',detail:'已打开知识展示',results:[{type:'app',ok:true,detail:'已打开知识展示'}]},extraHeaders:automationHeaders});
    assert.equal(appAck.response.status,200,appAck.text);
    appCatalog=await call(`/api/admin/display-os/apps?execution_id=${encodeURIComponent(openDisplayApp.result.data.execution_id)}`,{cookie});
    assert.equal(appCatalog.result.data.execution.status,'applied','the app action is complete only after terminal acknowledgement');
    const windowOpen=await call('/api/admin/display-os/control',{method:'POST',body:{category:'window',operation:'open-secondary',app_id:'timer',request_id:'window_request_001'},cookie,csrf});
    assert.equal(windowOpen.response.status,202,windowOpen.text);
    const windowDeliveryState=await call('/api/display/state',{extraHeaders:automationHeaders});
    const windowDelivery=windowDeliveryState.result.data.display_os_automation.deliveries.find(item=>item.executionId===windowOpen.result.data.execution_id);
    assert.deepEqual(windowDelivery.actions[0],{type:'window-control',operation:'open-secondary',appId:'timer'});
    const windowAck=await call('/api/display/automation/ack',{method:'POST',body:{execution_id:windowOpen.result.data.execution_id,status:'applied',detail:'副窗口已打开',results:[{type:'window-control',ok:true,detail:'副窗口已打开'}]},extraHeaders:automationHeaders});
    assert.equal(windowAck.response.status,200,windowAck.text);
    const windowStateHeartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_runtime:advancedRuntime,kind:'screen',interaction_state:{active_app:'home',display_os_window_state:{mainApp:'home',secondaryApp:'timer',layout:'side-by-side',ratio:.55,focusedWindow:'secondary',secondaryMinimized:false,recentApps:['timer','home']}}}});
    assert.equal(windowStateHeartbeat.response.status,200,windowStateHeartbeat.text);
    appCatalog=await call('/api/admin/display-os/apps',{cookie});
    assert.equal(appCatalog.result.data.window_state.secondary_app,'timer',JSON.stringify({windowStateHeartbeat:windowStateHeartbeat.result,appCatalog:appCatalog.result}));
    assert.equal(appCatalog.result.data.window_state.focused_window,'secondary');
    await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_runtime:advancedRuntime,kind:'screen',interaction_state:{active_app:'knowledge',display_os_window_state:{mainApp:'knowledge',secondaryApp:null,layout:'single',ratio:.5,focusedWindow:'main',secondaryMinimized:false,recentApps:['knowledge']}}}});
    const appSpecificControl=await call('/api/admin/display-os/control',{method:'POST',body:{category:'app',operation:'next',app_id:'knowledge',request_id:'knowledge_next_001'},cookie,csrf});
    assert.equal(appSpecificControl.response.status,202,appSpecificControl.text);
    const appSpecificDeliveryState=await call('/api/display/state',{extraHeaders:automationHeaders});
    const appSpecificDelivery=appSpecificDeliveryState.result.data.display_os_automation.deliveries.find(item=>item.executionId===appSpecificControl.result.data.execution_id);
    assert.deepEqual(appSpecificDelivery.actions[0],{type:'app-control',appId:'knowledge',operation:'next'});
    assert.equal((await call('/api/display/automation/ack',{method:'POST',body:{execution_id:appSpecificControl.result.data.execution_id,status:'applied',detail:'已翻到下一条知识点',results:[{type:'app-control',ok:true,detail:'已翻到下一条知识点'}]},extraHeaders:automationHeaders})).response.status,200);
    const coursesAppHeartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_runtime:advancedRuntime,kind:'screen',interaction_state:{active_app:'courses',display_os_window_state:{mainApp:'courses',secondaryApp:null,layout:'single',ratio:.5,focusedWindow:'main',secondaryMinimized:false,recentApps:['courses']}}}});
    assert.equal(coursesAppHeartbeat.response.status,200,coursesAppHeartbeat.text);
    const courseTimelineControl=await call('/api/admin/display-os/control',{method:'POST',body:{category:'app',operation:'set-view',app_id:'courses',value:'timeline',request_id:'course_view_timeline_001'},cookie,csrf});
    assert.equal(courseTimelineControl.response.status,202,courseTimelineControl.text);
    const courseTimelineState=await call('/api/display/state',{extraHeaders:automationHeaders});
    const courseTimelineDelivery=courseTimelineState.result.data.display_os_automation.deliveries.find(item=>item.executionId===courseTimelineControl.result.data.execution_id);
    assert.deepEqual(courseTimelineDelivery.actions[0],{type:'app-control',appId:'courses',operation:'set-view',value:'timeline'});
    assert.equal((await call('/api/display/automation/ack',{method:'POST',body:{execution_id:courseTimelineControl.result.data.execution_id,status:'applied',detail:'已切换到时间轴课程视图',results:[{type:'app-control',ok:true,detail:'已切换到时间轴课程视图'}]},extraHeaders:automationHeaders})).response.status,200);
    const screenshotHeartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_runtime:advancedRuntime,kind:'screen',interaction_state:{active_app:'home',screen_capture_active:true}}});
    assert.equal(screenshotHeartbeat.response.status,200);
    const fakeJpeg=new Uint8Array([0xff,0xd8,0xff,0xd9]);
    const uploadedFrame=await call('/api/display/screen-frame',{method:'POST',raw:fakeJpeg,type:'image/jpeg',extraHeaders:{...automationHeaders,'X-ClassNote-Frame-Width':'320','X-ClassNote-Frame-Height':'180'}});
    assert.equal(uploadedFrame.response.status,201,uploadedFrame.text);
    const frameMetadata=await call('/api/admin/display-os/screen-frame?metadata=1',{cookie});
    assert.equal(frameMetadata.response.status,200);
    assert.equal(frameMetadata.result.data.available,true);
    assert.equal(frameMetadata.result.data.width,320);
    const realFrame=await call('/api/admin/display-os/screen-frame',{cookie});
    assert.equal(realFrame.response.status,200);
    assert.equal(realFrame.response.headers.get('Content-Type'),'image/jpeg');
    assert.equal((await call('/api/display/screen-frame',{method:'POST',raw:fakeJpeg,type:'image/jpeg',extraHeaders:{...automationHeaders,'X-ClassNote-Frame-Width':'320','X-ClassNote-Frame-Height':'180'}})).response.status,429,'terminal screenshot rate limit protects the small server');
    assert.equal(appCatalog.result.data.apps.find(app=>app.id==='whiteboard').remotely_openable,false,'whiteboard is not advertised as remotely openable without an active controlled session');
    assert.equal((await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'whiteboard'},cookie,csrf})).response.status,409,'the Display OS app catalog cannot bypass remote whiteboard session ownership');
    const displayOsBoardSession=await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin'},cookie,csrf});
    assert.equal(displayOsBoardSession.response.status,200,displayOsBoardSession.text);
    appCatalog=await call('/api/admin/display-os/apps',{cookie});
    assert.equal(appCatalog.result.data.whiteboard_remote_active,true);
    assert.equal(appCatalog.result.data.apps.find(app=>app.id==='whiteboard').remotely_openable,true,'whiteboard becomes available after a remote session is acquired');
    const openRemoteWhiteboard=await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'whiteboard',request_id:'request_whiteboard_001'},cookie,csrf});
    assert.equal(openRemoteWhiteboard.response.status,202,openRemoteWhiteboard.text);
    const whiteboardDeliveryState=await call('/api/display/state',{extraHeaders:automationHeaders});
    const whiteboardDelivery=whiteboardDeliveryState.result.data.display_os_automation.deliveries.find(item=>item.executionId===openRemoteWhiteboard.result.data.execution_id);
    assert.equal(whiteboardDelivery.actions[0].appId,'whiteboard');
    assert.equal(whiteboardDelivery.actions[0].remoteControl,true,'the Display OS receives the explicit remote-control lease signal');
    const whiteboardAppAck=await call('/api/display/automation/ack',{method:'POST',body:{execution_id:openRemoteWhiteboard.result.data.execution_id,status:'applied',detail:'已打开远程白板',results:[{type:'app',ok:true,detail:'已打开远程白板'}]},extraHeaders:automationHeaders});
    assert.equal(whiteboardAppAck.response.status,200,whiteboardAppAck.text);
    appCatalog=await call(`/api/admin/display-os/apps?execution_id=${encodeURIComponent(openRemoteWhiteboard.result.data.execution_id)}`,{cookie});
    assert.equal(appCatalog.result.data.execution.status,'applied','the remote whiteboard launch is complete only after terminal acknowledgement');
    assert.equal((await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:displayOsBoardSession.result.data.session_id},cookie,csrf})).response.status,200);
    assert.equal((await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'not-registered'},cookie,csrf})).response.status,400);
    const runtimeReport=displayOsRuntime=>({terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_runtime:displayOsRuntime,kind:'screen'});
    await call('/api/display/heartbeat',{method:'POST',body:{...runtimeReport(runningDisplayOs.result.data.display_os_runtime),interaction_state:{active_app:'home',local_controls_enabled:false}}});
    assert.equal((await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'clock'},cookie,csrf})).response.status,409,'remote app launch respects the terminal remote-control lock');
    await call('/api/display/heartbeat',{method:'POST',body:{...runtimeReport(runningDisplayOs.result.data.display_os_runtime),interaction_state:{active_app:'whiteboard',whiteboard_active:true,whiteboard_local_active:true,local_controls_enabled:true}}});
    assert.equal((await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'knowledge'},cookie,csrf})).response.status,409,'remote app switching does not interrupt a locally occupied whiteboard');
    await call('/api/display/heartbeat',{method:'POST',body:{...runtimeReport(runningDisplayOs.result.data.display_os_runtime),interaction_state:{active_app:'home',local_controls_enabled:true}}});
    const noSelectedTarget=selectedDisplayTerminalId;selectedDisplayTerminalId='';
    assert.equal((await call('/api/admin/display-os/apps',{method:'POST',body:{app_id:'clock'},cookie,csrf})).response.status,409,'app commands cannot broadcast when there is no explicitly selected device');
    selectedDisplayTerminalId=noSelectedTarget;
    assert.equal((await call('/api/display/automation',{extraHeaders:{'X-ClassNote-Terminal':terminalId}})).response.status,403,'automation rules require the paired terminal credential');
    let automation=await call('/api/display/automation',{extraHeaders:automationHeaders});
    assert.equal(automation.response.status,200,automation.text);assert.equal(automation.result.data.revision,0);
    const automationRule={id:'knowledge-trigger',name:'知识更新切场景',enabled:true,sceneId:'teaching-scene',trigger:{type:'knowledge-updated',time:'08:00',date:'',weekdays:[1,2,3,4,5],idleMinutes:15},skipWhileWhiteboard:true,skipWhileLocked:true,updatedAt:Date.now()};
    automation=await call('/api/display/automation',{method:'PUT',body:{base_revision:0,rules:[automationRule],paused:false,hold_until:''},extraHeaders:automationHeaders});
    assert.equal(automation.response.status,200,automation.text);assert.equal(automation.result.data.revision,1);assert.equal(automation.result.data.rules[0].revision,1);
    assert.equal((await call('/api/display/automation',{method:'PUT',body:{base_revision:0,rules:[automationRule]},extraHeaders:automationHeaders})).response.status,409,'stale automation updates are rejected');
    assert.equal((await call('/api/display/automation',{method:'PUT',body:{base_revision:1,rules:[automationRule],unexpected:true},extraHeaders:automationHeaders})).response.status,400,'unknown automation fields are rejected');
    sqlite.prepare('UPDATE display_terminals SET last_seen=? WHERE terminal_id=?').run(new Date(Date.now()-60_000).toISOString(),terminalId);
    sqlite.prepare("INSERT INTO system_logs(action,target,details,created_at) VALUES('entry.publish','test','{}',?)").run(new Date().toISOString());
    assert.equal(await worker.scheduled({cron:''},env),true,'the existing minute scheduler evaluates active Display OS automation rules');
    let automationState=await call('/api/display/state',{extraHeaders:automationHeaders});
    assert.equal(automationState.response.status,200,automationState.text);
    let deliveries=automationState.result.data.display_os_automation.deliveries;
    assert.ok(deliveries.length>=1,'the server scheduler creates a recoverable delivery during the five-minute reconnect window');
    assert.ok(deliveries.every(delivery=>delivery.sceneId==='teaching-scene'));
    const executionId=deliveries[0].executionId;
    const appliedAck=await call('/api/display/automation/ack',{method:'POST',body:{execution_id:executionId,status:'applied',detail:'场景已切换'},extraHeaders:automationHeaders});
    assert.equal(appliedAck.response.status,200,appliedAck.text);
    assert.equal((await call('/api/display/automation/ack',{method:'POST',body:{execution_id:executionId,status:'applied'},extraHeaders:automationHeaders})).result.data.replayed,true,'duplicate terminal acknowledgements are idempotent');
    for(const delivery of deliveries.slice(1))await call('/api/display/automation/ack',{method:'POST',body:{execution_id:delivery.executionId,status:'applied',detail:'场景已切换'},extraHeaders:automationHeaders});
    automationState=await call('/api/display/state',{extraHeaders:automationHeaders});
    assert.equal(automationState.result.data.display_os_automation.deliveries.length,0,'completed deliveries are not redelivered');
    assert.equal(automationState.result.data.display_os_automation.history.find(item=>item.executionId===executionId).status,'applied');
    const deviceAutomation=await call('/api/display/automation',{extraHeaders:{'X-ClassNote-Terminal':remoteWhiteboardTerminalId,'X-ClassNote-Terminal-Token':remoteWhiteboardToken}});
    assert.equal(deviceAutomation.response.status,200,deviceAutomation.text);assert.equal(deviceAutomation.result.data.rules.length,0,'automation rules are isolated per terminal');
    const localBoardHeartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'课堂大屏',system_id:'display-os',system_revision:recoveredDisplayOs.result.data.system_revision,display_os_config_revision:2,mode:'whiteboard',page:1,kind:'screen',interaction_state:{whiteboard_active:true,whiteboard_local_active:true,teaching_locked:true,idle_seconds:600}}});
    assert.equal(localBoardHeartbeat.response.status,200,localBoardHeartbeat.text);
    const storedInteraction=JSON.parse(sqlite.prepare('SELECT interaction_state_json FROM display_terminals WHERE terminal_id=?').get(terminalId).interaction_state_json);
    assert.equal(storedInteraction.teaching_locked,true);assert.ok(Date.parse(storedInteraction.last_activity_at));
    sqlite.prepare("INSERT INTO system_logs(action,target,details,created_at) VALUES('entry.publish','board-test','{}',?)").run(new Date(Date.now()+10).toISOString());
    const protectedAutomation=await call('/api/display/state',{extraHeaders:automationHeaders});
    assert.equal(protectedAutomation.result.data.display_os_automation.deliveries.length,0,'whiteboard ownership skips an automation trigger');
    assert.equal(protectedAutomation.result.data.display_os_automation.history[0].status,'skipped');
    const browserRecovery = await call('/api/display/heartbeat', { method:'POST', body:{ terminal_id:terminalId, terminal_token:terminalToken, terminal_name:'课堂大屏', system_id:'classic', system_revision:recoveredDisplayOs.result.data.system_revision, system_error:'Display OS crashed after launch', mode:'standard', page:1, kind:'screen' } });
    assert.equal(browserRecovery.response.status, 200, browserRecovery.text);
    assert.equal(browserRecovery.result.data.active_system, 'classic', 'the actual recovery runtime, not the failed OS, becomes active');
    assert.equal(browserRecovery.result.data.desired_system, 'classic', 'a Classic OS recovery heartbeat rolls back both the actual and desired runtime');
    const forbiddenDisplayOsConfig = await call('/api/admin/display-os/config', { anonymous:true });
    assert.equal(forbiddenDisplayOsConfig.response.status, 401, 'Display OS configuration is behind normal admin authentication');
    const fontBytes=Uint8Array.from([119,79,70,50,0,1,2,3]);
    result=await call('/api/admin/desktop-clock/fonts',{method:'POST',raw:fontBytes,type:'font/woff2',extraHeaders:{'X-Filename':'ClassNote-Mono.woff2','X-Font-Name':'ClassNote Mono'}});
    assert.equal(result.response.status,201,result.text);
    const fontId=result.result.data.id;
    assert.equal((await call(`/api/admin/desktop-clock/fonts/${fontId}`)).response.status,200);
    result=await call(`/api/display/desktop-clock/fonts/${fontId}`,{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(result.response.status,200);
    assert.equal(result.response.headers.get('Content-Type'),'font/woff2');
    assert.equal((await call('/api/admin/display/settings',{method:'PUT',body:{settings:{desktop_clock_font:'custom',desktop_clock_custom_font_id:fontId}},cookie,csrf})).response.status,200);
    result=await call(`/api/admin/desktop-clock/fonts/${fontId}`,{method:'DELETE'});
    assert.equal(result.response.status,200,result.text);
    result=await call('/api/admin/display/settings');
    assert.equal(result.result.data.settings.desktop_clock_font,'oppo-sans');
    assert.equal(result.result.data.settings.desktop_clock_custom_font_id,'');
    const deviceB='test-screen-terminal-0002',deviceC='test-screen-terminal-0003';
    const tokenB='b'.repeat(43),tokenC='c'.repeat(43);
    for(const [id,token,name] of [[deviceB,tokenB,'大屏 B'],[deviceC,tokenC,'大屏 C']]){
      const pairing=await call('/api/display/pairing-code',{method:'POST',body:{terminal_id:id,terminal_token:token,terminal_name:name}});
      assert.equal(pairing.response.status,201,pairing.text);
      const paired=await call('/api/admin/devices/pair',{method:'POST',body:{code:pairing.result.data.code,terminal_name:name},cookie,csrf});
      assert.equal(paired.response.status,200,paired.text);
      const heartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:id,terminal_token:token,terminal_name:name,mode:'standard',page:1,kind:'screen'}});
      assert.equal(heartbeat.response.status,200,heartbeat.text);
    }
    const target=(id)=>({'X-ClassNote-Target-Terminal':id});
    for(const [id,mode] of [[terminalId,'standard'],[deviceB,'desktop_clock'],[deviceC,'immersive']]){
      const response=await call(`/api/admin/devices/${id}/mode`,{method:'POST',body:{mode},cookie,csrf});
      assert.equal(response.response.status,202,response.text);
      assert.equal(response.result.data.settings.mode,mode);
    }
    for(const [id,mode] of [[terminalId,'standard'],[deviceB,'desktop_clock'],[deviceC,'immersive']]){
      const response=await call('/api/admin/display/settings',{cookie,extraHeaders:target(id)});
      assert.equal(response.result.data.settings.mode,mode,`display settings leaked across devices: ${id}`);
      const commands=sqlite.prepare("SELECT target_terminal_id,status FROM display_commands WHERE command_type='settings' AND target_terminal_id=? ORDER BY created_at DESC LIMIT 1").get(id);
      assert.equal(commands?.target_terminal_id,id);
    }
    const savedTargetBeforeNoSelection=selectedDisplayTerminalId;
    selectedDisplayTerminalId='';
    const commandCountBeforeNoSelection=sqlite.prepare('SELECT COUNT(*) AS count FROM display_commands').get().count;
    const noTargetStatus=await call('/api/admin/display/status',{cookie,csrf});
    assert.equal(noTargetStatus.result.data.terminal,null,'without an explicit terminal, status must not leak the most recently seen device');
    assert.equal(noTargetStatus.result.data.online,false);
    const noTargetWhiteboard=await call('/api/admin/whiteboard/status',{cookie,csrf});
    assert.equal(noTargetWhiteboard.result.data.ownership.state,'DISCONNECTED','whiteboard ownership must follow the selected terminal, not a global latest device');
    assert.equal((await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin'},cookie,csrf})).response.status,409,'remote whiteboard must require an explicitly selected terminal');
    const noTargetSave=await call('/api/admin/display/settings',{method:'PUT',body:{settings:{mode:'standard'}},cookie,csrf});
    assert.equal(noTargetSave.response.status,200);
    assert.equal(noTargetSave.result.data.command.status,'unassigned','saving class defaults without a selected screen must not create a terminal command');
    assert.equal(noTargetSave.result.data.command.target_terminal_id,null);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM display_commands').get().count,commandCountBeforeNoSelection,'no target must never be inferred from a most-recently-seen device');
    selectedDisplayTerminalId=savedTargetBeforeNoSelection;
    const batchA=await call(`/api/admin/devices/${terminalId}/mode`,{method:'POST',body:{mode:'standard'},cookie,csrf});
    const batchC=await call(`/api/admin/devices/${deviceC}/mode`,{method:'POST',body:{mode:'standard'},cookie,csrf});
    assert.equal(batchA.response.status,202);assert.equal(batchC.response.status,202);
    assert.equal((await call('/api/admin/display/settings',{cookie,extraHeaders:target(deviceB)})).result.data.settings.mode,'desktop_clock','batch changes must leave an unselected device unchanged');
    for(const [id,token,name] of [[terminalId,terminalToken,'大屏 A'],[deviceB,tokenB,'大屏 B'],[deviceC,tokenC,'大屏 C']]){
      const heartbeat=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:id,terminal_token:token,terminal_name:name,mode:'standard',page:1,kind:'screen'}});
      assert.equal(heartbeat.response.status,200,heartbeat.text);
    }
    const blackScreenBatchKey='batch-black-screen-test-0001';
    const blackScreenBatch=await call('/api/admin/display/commands/batch',{method:'POST',body:{target_terminal_ids:[terminalId,deviceB],operation:'black_screen_on',idempotency_key:blackScreenBatchKey},cookie,csrf});
    assert.equal(blackScreenBatch.response.status,202,blackScreenBatch.text);
    assert.equal(blackScreenBatch.result.data.devices.length,2);
    assert.ok(blackScreenBatch.result.data.devices.every(item=>item.status==='pending'&&item.command.target_terminal_id===item.terminal_id));
    assert.equal((await call('/api/admin/display/settings',{cookie,extraHeaders:target(terminalId)})).result.data.settings.black_screen,true);
    assert.equal((await call('/api/admin/display/settings',{cookie,extraHeaders:target(deviceB)})).result.data.settings.black_screen,true);
    assert.equal((await call('/api/admin/display/settings',{cookie,extraHeaders:target(deviceC)})).result.data.settings.black_screen,false,'batch operations must not change unselected terminals');
    const sameBatchRetry=await call('/api/admin/display/commands/batch',{method:'POST',body:{target_terminal_ids:[terminalId,deviceB],operation:'black_screen_on',idempotency_key:blackScreenBatchKey},cookie,csrf});
    assert.ok(sameBatchRetry.result.data.devices.every(item=>item.deduplicated),'repeating the same batch idempotency key must reuse commands');
    const blackScreenCommands=sqlite.prepare("SELECT target_terminal_id AS terminal_id,command_id FROM display_commands WHERE target_terminal_id IN (?,?) AND command_type='settings' AND payload LIKE ? ORDER BY created_at DESC").all(terminalId,deviceB,'%"batch_operation":"black_screen_on"%');
    assert.equal(blackScreenCommands.length,2,'one batch submission must create at most one task for each selected terminal');
    sqlite.prepare("UPDATE display_commands SET status='applied',applied_at=? WHERE command_id=?").run(new Date().toISOString(),blackScreenCommands.find(item=>item.terminal_id===terminalId).command_id);
    sqlite.prepare("UPDATE display_commands SET status='failed',error='测试终端拒绝应用' WHERE command_id=?").run(blackScreenCommands.find(item=>item.terminal_id===deviceB).command_id);
    const retryOnlyFailed=await call('/api/admin/display/commands/batch',{method:'POST',body:{target_terminal_ids:[deviceB],operation:'black_screen_on',idempotency_key:'batch-black-screen-retry-0001'},cookie,csrf});
    assert.equal(retryOnlyFailed.result.data.devices.length,1);
    assert.equal(retryOnlyFailed.result.data.devices[0].terminal_id,deviceB,'a retry can target only the failed terminal');
    assert.equal(sqlite.prepare('SELECT status FROM display_commands WHERE command_id=?').get(blackScreenCommands.find(item=>item.terminal_id===terminalId).command_id).status,'applied','retrying a batch must not resubmit an already successful terminal');
    const syncBatch=await call('/api/admin/display/commands/batch',{method:'POST',body:{target_terminal_ids:[terminalId,deviceB],operation:'sync',idempotency_key:'batch-sync-test-0001'},cookie,csrf});
    assert.equal(syncBatch.response.status,202,syncBatch.text);
    assert.equal(syncBatch.result.data.devices.length,2);
    assert.equal((await call('/api/admin/display/settings',{cookie,extraHeaders:target(deviceC)})).result.data.settings.black_screen,false,'batch sync must leave unselected screens untouched');
    result = await call('/api/admin/devices');
    assert.equal(result.result.data.filter(device => [terminalId,deviceB,deviceC].includes(device.terminal_id)&&device.status==='bound').length,3);
    selectedDisplayTerminalId = terminalId;
    let latestDisplayState = (await call('/api/display/state')).result.data;
    // Leaving a locally used whiteboard must work while the local control lock
    // is on and must not erase the shared whiteboard document.
    const savedBoard = { pages:[{id:'saved_page',name:'第 1 页',background:'white',background_color:'#FFFFFF',strokes:[{tool:'pen',color:'#202020',width:4,points:[{x:.1,y:.2},{x:.8,y:.7}]}],redo:[]}],active_page_id:'saved_page' };
    sqlite.prepare('UPDATE whiteboard_state SET document_json=?,revision=revision+1,updated_at=? WHERE class_id=?').run(JSON.stringify(savedBoard),new Date().toISOString(),'default');
    const lockedBoardSettings={...(await call('/api/admin/display/settings',{extraHeaders:{'X-ClassNote-Target-Terminal':terminalId}})).result.data.settings,mode:'whiteboard',local_controls_enabled:false};
    assert.equal((await call('/api/admin/display/settings',{method:'PUT',body:{settings:lockedBoardSettings},cookie,csrf,extraHeaders:{'X-ClassNote-Target-Terminal':terminalId}})).response.status,200);
    const localExit=await call('/api/display/local-control',{method:'POST',body:{action:'mode',mode:'standard'},extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(localExit.response.status,202,localExit.text,'local exit is queued for terminal confirmation but must not be blocked by the local lock');
    const afterLocalExit=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(afterLocalExit.result.data.settings.mode,'standard');
    assert.equal((await call('/api/admin/whiteboard')).result.data.document.pages[0].strokes.length,1,'leaving whiteboard preserves saved strokes');
    const emptyWeather=await call('/api/admin/information-layouts',{method:'POST',body:{name:'空坐标天气测试',preset:'custom',widgets:[{id:'weather_empty',type:'weather',geometry_unit:'percent',x:0,y:0,w:40,h:30,settings:{latitude:'',longitude:''}}]},cookie,csrf});
    assert.equal(emptyWeather.response.status,400,'weather widgets cannot silently use zero coordinates');
    await call('/api/admin/display/settings',{method:'PUT',body:{settings:latestDisplayState.settings},cookie,csrf,extraHeaders:{'X-ClassNote-Target-Terminal':terminalId}});
    latestDisplayState=(await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}})).result.data;
    await call('/api/display/heartbeat', {
      method: 'POST', body: {
        terminal_id: terminalId, terminal_token: terminalToken, terminal_name: '课堂大屏', resolution: '1920x1080', user_agent: 'Test Browser',
        uptime_seconds: 120, latency_ms: 38, entry_id: entryId, page: 2, mode: 'immersive', kind: 'screen',
        received_config_revision: latestDisplayState.config_revision, applied_config_revision: latestDisplayState.config_revision,
        received_control_revision: latestDisplayState.control.revision, applied_control_revision: latestDisplayState.control.revision,
        interaction_state: {
          active_tool: 'annotation', whiteboard_active: false, annotation_active: true, whiteboard_page: 3,
          whiteboard_pages: 5, whiteboard_sync: '已同步', timer_status: 'running', timer_type: 'countdown',
          timer_remaining_seconds: 241, image_zoom_active: true, image_zoom_scale: 1.75,
          fullscreen: true, toolbar_visible: false, local_controls_enabled: true
        }
      }
    });
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.online, true);
    assert.equal(result.result.data.online_state, 'online');
    assert.equal(result.result.data.entry_id, entryId);
    assert.equal(result.result.data.terminal.name, '课堂大屏');
    assert.equal(result.result.data.terminal.resolution, '1920x1080');
    assert.equal(result.result.data.terminal.latency_ms, 38);
    const { last_activity_at:lastActivityAt, teaching_locked:teachingLocked, network_reconnected_at:networkReconnectedAt, ...legacyInteractionState } = result.result.data.terminal.interaction_state;
    assert.ok(Number.isFinite(Date.parse(lastActivityAt)), 'the terminal interaction snapshot stores a validated last-activity timestamp');
    assert.equal(teachingLocked, false);
    assert.ok(Number.isFinite(Date.parse(networkReconnectedAt)), 'the terminal interaction snapshot records when this stale terminal reconnected');
    assert.deepEqual(legacyInteractionState, {
      active_tool: 'annotation', active_app: 'home', do_not_disturb: false, focus_mode: false, manual_scene_at: '', whiteboard_active: false, whiteboard_local_active: false, whiteboard_state: 'IDLE',
      whiteboard_remote_session_id: '', whiteboard_remote_expires_at: '', annotation_active: true, whiteboard_page: 3,
      whiteboard_pages: 5, whiteboard_sync: '已同步', timer_status: 'running', timer_type: 'countdown',
      timer_remaining_seconds: 241, display_os_window_state: null,
      display_os_media_state: { kind: '', playing: false, index: 0, count: 0, current_time: 0, duration: 0 }, screen_capture_active: false,
      image_zoom_active: true, image_zoom_scale: 1.75,
      fullscreen: true, toolbar_visible: false, local_controls_enabled: true
    });
    assert.equal(result.result.data.sync_status, 'applied');
    assert.equal((await call('/api/admin/students', { anonymous: true })).response.status, 401);
    assert.equal((await call('/api/admin/students')).response.status, 404);
    assert.equal((await call('/api/admin/students', { method:'POST', body:{ students:[{name:'未保存'}] }, cookie, csrf })).response.status, 404);
    assert.equal((await call('/api/display/students')).response.status, 401);
    const terminalHeaders = { 'X-ClassNote-Terminal':terminalId, 'X-ClassNote-Terminal-Token':terminalToken };
    assert.equal((await call('/api/display/students', { extraHeaders:terminalHeaders })).response.status, 404);
    assert.equal((await call('/api/display/roll-call', { method:'POST', body:{ action:'draw', session_id:'lesson_session_2026', count:1 }, extraHeaders:terminalHeaders })).response.status, 404);
    // Preserve existing legacy records for backup and recovery; they are no longer accessible as a product feature.
    const legacyTimestamp=new Date().toISOString(),legacyStudentIds=[];
    for(const [name,group] of [['林予安','第一组'],['周以宁','第一组'],['陈知夏','第二组']]){
      const inserted=sqlite.prepare("INSERT INTO class_students(class_id,name,group_name,status,created_at,updated_at) VALUES('default',?,?,'active',?,?)").run(name,group,legacyTimestamp,legacyTimestamp);legacyStudentIds.push(Number(inserted.lastInsertRowid));
    }
    for(const [index,studentId] of legacyStudentIds.entries())sqlite.prepare('INSERT INTO classroom_roll_call_draws(class_id,session_id,draw_id,student_id,drawn_at) VALUES(?,?,?,?,?)').run('default','legacy_session_2026',`legacy_draw_${index+1}`,studentId,legacyTimestamp);
    result = await call('/api/admin/display/status');
    const realScreenSeenAt = result.result.data.last_seen;
    await call('/api/display/heartbeat', {
      method: 'POST', body: { terminal_id: terminalId, entry_id: entryId, page: 1, mode: 'standard', kind: 'preview' }
    });
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.mode, 'immersive');
    assert.equal(result.result.data.last_seen, realScreenSeenAt);
    sqlite.prepare("UPDATE display_terminals SET last_seen=? WHERE terminal_id=?").run(new Date(Date.now() - 20000).toISOString(), terminalId);
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.online_state, 'unstable');
    assert.equal(result.result.data.online, false);
    sqlite.prepare("UPDATE display_terminals SET last_seen=? WHERE terminal_id=?").run(new Date(Date.now() - 31000).toISOString(), terminalId);
    result = await call('/api/admin/display/status');
    assert.equal(result.result.data.online_state, 'offline');
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [999999] }, cookie, csrf })).response.status, 400);
    assert.equal((await call('/api/admin/queue', { method: 'PUT', body: { ids: [] }, anonymous: true })).response.status, 401);

    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
    assert.equal((await call('/api/admin/media', { method: 'POST', raw: png, type: 'image/png', anonymous: true })).response.status, 401);
    result = await call('/api/admin/media', { method: 'POST', raw: png, type: 'image/png', cookie, csrf });
    assert.equal(result.response.status, 201);
    const imageUrl = result.result.data.url;
    const customWallpaperId = imageUrl.split('/').pop();
    const previousImageBoardTarget=selectedDisplayTerminalId;
    selectedDisplayTerminalId=remoteWhiteboardTerminalId;
    result=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:remoteWhiteboardTerminalId,terminal_token:remoteWhiteboardToken,terminal_name:'白板测试终端',mode:'whiteboard',kind:'screen',interaction_state:{active_tool:'whiteboard',whiteboard_active:true,whiteboard_local_active:false}},extraHeaders:remoteWhiteboardHeaders});
    assert.equal(result.response.status,200,'the image insertion test refreshes a real paired terminal heartbeat');
    const imageBoardStart=await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin',session_id:remoteBoardSession.session_id},cookie,csrf});
    assert.equal(imageBoardStart.response.status,200,imageBoardStart.text);
    const imageBoardPush=await call('/api/admin/whiteboard',{method:'POST',body:{action:'push',session_id:imageBoardStart.result.data.session_id,base_revision:imageBoardStart.result.data.revision,stroke:{tool:'image',media_id:customWallpaperId,color:'#FFFFFF',width:1,points:[{x:.12,y:.16},{x:.42,y:.52}]}},cookie,csrf});
    assert.equal(imageBoardPush.response.status,200,'a live class image can be inserted as a remote whiteboard object');
    assert.equal(imageBoardPush.result.data.document.strokes.at(-1).media_id,customWallpaperId);
    assert.equal((await call(`/api/admin/media/${customWallpaperId}`,{method:'DELETE',cookie,csrf})).response.status,409,'media referenced by the active whiteboard document cannot be moved to trash');
    const imageBoardClear=await call('/api/admin/whiteboard',{method:'POST',body:{action:'clear',session_id:imageBoardStart.result.data.session_id,base_revision:imageBoardPush.result.data.revision,confirm:true},cookie,csrf});
    assert.equal(imageBoardClear.response.status,200);
    await call('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:imageBoardStart.result.data.session_id},cookie,csrf});
    selectedDisplayTerminalId=previousImageBoardTarget;
    result = await call('/api/admin/integrity', { cookie });
    assert.equal(result.result.data.media_integrity.status, 'ok');
    assert.equal(result.result.data.media_integrity.checked, 1);
    await env.BUCKET.delete(`media/image/${customWallpaperId}`);
    result = await call('/api/admin/integrity', { cookie });
    assert.equal(result.result.data.integrity, 'failed');
    assert.equal(result.result.data.media_integrity.missing_count, 1);
    assert.equal(result.result.data.violations.some(item => item.type === 'missing_media_objects'), true);
    await env.BUCKET.put(`media/image/${customWallpaperId}`, png, { httpMetadata: { contentType: 'image/png' } });
    const libraryBeforeUpload=await call('/api/admin/desktop-clock/wallpapers');
    assert.equal(libraryBeforeUpload.response.status,200);
    assert.equal(libraryBeforeUpload.result.data.some(item=>item.id===customWallpaperId),false,'ordinary media must not be listed as a clock wallpaper');
    result=await call('/api/admin/desktop-clock/wallpapers',{method:'POST',raw:png,type:'image/png',extraHeaders:{'X-Filename':'Clock Background.png','X-Asset-Name':'Clock Background'}});
    assert.equal(result.response.status,201,result.text);
    const dedicatedWallpaperId=result.result.data.id;
    assert.equal(result.result.data.name,'Clock Background');
    result=await call('/api/admin/desktop-clock/wallpapers');
    assert.equal(result.result.data.some(item=>item.id===dedicatedWallpaperId),true);
    assert.equal(result.result.data.find(item=>item.id===dedicatedWallpaperId).kind,'image');
    assert.equal(result.result.data.some(item=>item.id===customWallpaperId),false);
    result=await call(`/api/admin/desktop-clock/wallpapers/${dedicatedWallpaperId}`,{method:'PUT',body:{name:'Renamed Clock'}});
    assert.equal(result.response.status,200);
    assert.equal(result.result.data.name,'Renamed Clock');
    result=await call(`/api/admin/desktop-clock/wallpapers/${dedicatedWallpaperId}`);
    assert.equal(result.response.status,200);
    assert.equal(result.response.headers.get('Content-Type'),'image/png');
    result=await call(`/api/display/desktop-clock/wallpapers/${dedicatedWallpaperId}`,{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(result.response.status,200,result.text);
    assert.equal(result.response.headers.get('Content-Type'),'image/png');
    result=await call(`/api/admin/desktop-clock/wallpapers/${dedicatedWallpaperId}`,{method:'DELETE'});
    assert.equal(result.response.status,200,result.text);
    assert.equal((await call(`/api/admin/desktop-clock/wallpapers/${dedicatedWallpaperId}`)).response.status,404);
    result=await call(`/api/admin/media/${customWallpaperId}`,{method:'PUT',body:{filename:'Classroom wallpaper'}});
    assert.equal(result.response.status,200);
    assert.equal(result.result.data.filename,'Classroom wallpaper');
    result = await call('/api/admin/wallpaper',{method:'PUT',body:{wallpaper_id:'built-in:quiet-ocean',settings:{fit:'cover',focus_x:44,focus_y:60,overlay:.3}},cookie,csrf});
    assert.equal(result.response.status,400);
    result = await call('/api/admin/wallpaper',{method:'PUT',body:{wallpaper_id:`custom:${customWallpaperId}`,settings:{fit:'cover',focus_x:44,focus_y:60,overlay:.3}},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.wallpaper_id,`custom:${customWallpaperId}`);
    result = await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(result.result.data.wallpaper.wallpaper_id,`custom:${customWallpaperId}`);
    result = await call(`/api/admin/devices/${terminalId}/wallpaper`,{method:'PUT',body:{wallpaper_id:`custom:${customWallpaperId}`},cookie,csrf});
    assert.equal(result.response.status,200);
    result = await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(result.result.data.wallpaper.wallpaper_id,`custom:${customWallpaperId}`);
    assert.equal((await call(`/api/admin/devices/${terminalId}/wallpaper`,{method:'DELETE',cookie,csrf})).response.status,200);
    result = await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}});
    assert.equal(result.result.data.wallpaper.wallpaper_id,`custom:${customWallpaperId}`);
    result = await call(imageUrl);
    assert.equal(result.response.headers.get('Content-Type'), 'image/png');
    assert.equal(Buffer.from(result.text).length > 0, true);
    result = await call(imageUrl, { range: 'bytes=0-3' });
    assert.equal(result.response.status, 206);
    assert.equal(result.response.headers.get('Content-Range'), 'bytes 0-3/10');
    assert.equal((await call('/api/admin/media', { method: 'POST', raw: new TextEncoder().encode('<svg>'), type: 'image/svg+xml', cookie, csrf })).response.status, 400);
    const mp4 = Uint8Array.from([0, 0, 0, 12, 102, 116, 121, 112, 105, 115, 111, 109]);
    result = await call('/api/admin/media', { method: 'POST', raw: mp4, type: 'video/mp4', cookie, csrf });
    assert.equal(result.response.status, 201);
    result = await call(result.result.data.url, { range: 'bytes=4-7' });
    assert.equal(result.response.status, 206);
    assert.equal(result.response.headers.get('Content-Type'), 'video/mp4');
    const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
    result = await call('/api/admin/media', { method:'POST', raw:pdf, type:'application/pdf', cookie, csrf });
    assert.equal(result.response.status,201);assert.equal(result.result.data.kind,'pdf');
    const pdfUrl=result.result.data.url;result=await call(pdfUrl);assert.equal(result.response.headers.get('Content-Type'),'application/pdf');assert.equal(result.text.startsWith('%PDF-1.4'),true);
    const pdfAssetId=pdfUrl.split('/').at(-1);
    result=await call(`/api/admin/media/${pdfAssetId}/use`,{method:'POST',body:{},cookie,csrf});assert.equal(result.response.status,200);const mediaLastUsedAt=result.result.data.last_used_at;assert.ok(mediaLastUsedAt);
    result=await call('/api/admin/media');assert.equal(result.result.data.find(item=>item.id===pdfAssetId).last_used_at,mediaLastUsedAt,'recent-use metadata is returned by the library endpoint');
    const mediaModeBeforeQueue=(await call('/api/display/state')).result.data.settings.mode;
    result=await call('/api/admin/media/queue',{method:'PUT',body:{playback_mode:'restore',items:[{media_id:pdfAssetId,duration_seconds:30,fit:'contain'}]},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.items[0].duration,30);assert.equal(result.result.data.playback_mode,'restore');assert.equal(result.result.data.command,null);
    result=await call('/api/display/state');assert.equal(result.result.data.settings.mode,mediaModeBeforeQueue,'saving a queue must not change the screen mode');assert.equal(result.result.data.media_queue[0].kind,'pdf');
    result=await call('/api/admin/media/queue/apply',{method:'POST',body:{playback_mode:'restore',switch_mode:false},cookie,csrf});
    assert.equal(result.response.status,200);assert.equal(result.result.data.command,null);assert.equal(result.result.data.terminal_id,terminalId);
    result=await call('/api/display/state');assert.equal(result.result.data.settings.mode,mediaModeBeforeQueue,'applying playback rules alone must not switch display mode');assert.equal(result.result.data.media_playback_mode,'restore');
    const collection=await call('/api/admin/media/collections',{method:'POST',body:{name:'回归媒体合集'},cookie,csrf});assert.equal(collection.response.status,201);
    result=await call(`/api/admin/media/collections/${collection.result.data.id}`,{method:'PUT',body:{items:[pdfAssetId]},cookie,csrf});assert.equal(result.response.status,200);
    result=await call('/api/admin/media/collections');assert.equal(result.result.data.find(row=>row.id===collection.result.data.id).items[0].media_id,pdfAssetId);
    const createdPlaylist=await call(`/api/admin/media/collections/${collection.result.data.id}/to-playlist`,{method:'POST',body:{name:'回归播放列表'},cookie,csrf});assert.equal(createdPlaylist.response.status,201);
    result=await call(`/api/admin/media/playlists/${createdPlaylist.result.data.id}`,{method:'PUT',body:{name:'回归播放列表',playback_mode:'loop',items:[{media_id:pdfAssetId,duration_seconds:45,fit:'contain',video_end_behavior:'next'}]},cookie,csrf});assert.equal(result.response.status,200);
    result=await call(`/api/admin/media/playlists/${createdPlaylist.result.data.id}/apply`,{method:'POST',body:{switch_mode:false},cookie,csrf});assert.equal(result.response.status,200);assert.equal(result.result.data.command,null);
    result=await call(`/api/admin/media/${pdfAssetId}`,{method:'DELETE',cookie,csrf});assert.equal(result.response.status,409,'a resource currently queued on a terminal must not be removed');
    assert.ok(await env.BUCKET.get(`media/pdf/${pdfAssetId}`),'a rejected deletion must preserve the private object');
    await call('/api/admin/media/queue',{method:'PUT',body:{items:[]},cookie,csrf});
    sqlite.prepare('DELETE FROM display_device_media_queue WHERE terminal_id=?').run(terminalId);
    result=await call(`/api/admin/media/${pdfAssetId}`,{method:'DELETE',cookie,csrf});
    assert.equal(result.response.status,200,result.text);assert.equal(result.result.data.id,pdfAssetId);
    assert.ok(await env.BUCKET.get(`media/pdf/${pdfAssetId}`),'moving an item to trash must preserve its private object');
    assert.equal((await call('/api/admin/media')).result.data.some(item=>item.id===pdfAssetId),false,'trashed resources must leave the active library');
    assert.equal((await call('/api/admin/media/trash')).result.data.some(item=>item.id===pdfAssetId),true,'trashed resources must be listed in the media recycle bin');
    result=await call(`/api/admin/media/${pdfAssetId}/restore`,{method:'POST',body:{},cookie,csrf});assert.equal(result.response.status,200,result.text);
    assert.equal((await call('/api/admin/media')).result.data.some(item=>item.id===pdfAssetId),true,'restore must return the asset to the active library');
    result=await call(`/api/admin/media/${pdfAssetId}`,{method:'DELETE',cookie,csrf});assert.equal(result.response.status,200,result.text);
    result=await call(`/api/admin/media/${pdfAssetId}/permanent`,{method:'DELETE',cookie,csrf});assert.equal(result.response.status,200,result.text);
    assert.equal(await env.BUCKET.get(`media/pdf/${pdfAssetId}`),null,'permanent deletion removes the private object after confirming storage');
    assert.equal((await call('/api/admin/media/trash')).result.data.some(item=>item.id===pdfAssetId),false,'permanent deletion removes the trash record');

    const publishAt = new Date(Date.now() + 60000).toISOString();
    assert.equal((await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: 'Scheduled', content: 'Later', publish_at: publishAt }, anonymous: true })).response.status, 401);
    result = await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: 'Scheduled', content: 'Later', subject_id: subjectId, tag_ids: [tagId], publish_at: publishAt }, cookie, csrf });
    assert.equal(result.response.status, 201);
    const scheduleId = result.result.data.id;
    result = await call(`/api/admin/scheduled/${scheduleId}`, { method: 'PUT', body: { date: '2026-11-15', title: 'Updated schedule', content: 'Later', subject_id: subjectId, tag_ids: [tagId], publish_at: publishAt }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call(`/api/admin/scheduled/${scheduleId}`, { method: 'PUT', body: { date: '2026-11-15', title: 'Updated schedule without legacy category fields', content: 'Later', publish_at: publishAt }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.subject_id, subjectId);
    assert.deepEqual(result.result.data.tag_ids, [tagId]);
    assert.equal((await call('/api/knowledge')).result.data.some(entry => entry.date === '2026-11-15'), false);
    assert.equal((await call('/api/admin/scheduled', { method: 'POST', body: { date: '2026-11-15', title: '', content: 'Duplicate', publish_at: publishAt }, cookie, csrf })).response.status, 409);
    sqlite.prepare('UPDATE scheduled_entries SET publish_at=? WHERE id=?').run('2020-01-01T00:00:00.000Z', scheduleId);
    assert.equal(await worker.scheduled({ cron: '' }, env), true);
    result = await call('/api/knowledge');
    assert.equal(result.result.data.some(entry => entry.date === '2026-11-15'), true);
    assert.equal((await call('/api/admin/scheduled')).result.data.some(entry => entry.id === scheduleId), false);
    const scheduledEntryId = sqlite.prepare('SELECT id FROM knowledge_entries WHERE date=?').get('2026-11-15').id;
    assert.equal(sqlite.prepare('SELECT subject_id FROM knowledge_entries WHERE id=?').get(scheduledEntryId).subject_id, subjectId, 'scheduled publishing preserves its subject');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM knowledge_entry_tags WHERE entry_id=? AND tag_id=?').get(scheduledEntryId, tagId).count, 1, 'scheduled publishing preserves its tags');
    await call(`/api/admin/entries/${scheduledEntryId}`, { method: 'DELETE', cookie, csrf });

    await call('/api/admin/drafts/2026-10-02', {
      method: 'PUT', body: { title: 'Private draft', content: 'Not public.' }, cookie, csrf
    });
    result = await call('/api/knowledge');
    assert.deepEqual(result.result.data.map(entry => entry.id), [entryId]);

    result = await call(`/api/admin/entries/${entryId}`, {
      method: 'PUT', body: { date: '2026-10-01', title: 'Fractions revised', content: 'A new version.' }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(sqlite.prepare('SELECT subject_id FROM knowledge_entries WHERE id=?').get(entryId).subject_id, subjectId, 'editing without the legacy subject field preserves the existing subject');
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM knowledge_entry_tags WHERE entry_id=? AND tag_id=?').get(entryId, tagId).count, 1, 'editing without tag fields preserves existing tags');
    result = await call(`/api/admin/entries/${entryId}/versions`);
    assert.equal(result.result.data.length, 2);
    const original = result.result.data.find(version => version.version_number === 1);
    result = await call(`/api/admin/entries/${entryId}/versions/${original.id}/restore`, { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.result.data.version, 3);

    const countsBeforeTrash = (await call('/api/admin/knowledge/counts')).result.data;
    await call(`/api/admin/entries/${entryId}`, { method: 'DELETE', body: {}, cookie, csrf });
    result = await call('/api/knowledge');
    assert.deepEqual(result.result.data, []);
    result = await call('/api/queue');
    assert.deepEqual(result.result.data, []);
    result = await call('/api/admin/trash');
    assert.equal(result.result.data[0].id, entryId);
    knowledgeCounts = (await call('/api/admin/knowledge/counts')).result.data;
    assert.equal(knowledgeCounts.trash, countsBeforeTrash.trash + 1);
    assert.equal(knowledgeCounts.published, countsBeforeTrash.published - 1);
    await call(`/api/admin/trash/${entryId}/restore`, { method: 'POST', body: {}, cookie, csrf });
    result = await call('/api/knowledge');
    assert.equal(result.result.data[0].id, entryId);
    result = await call('/api/queue');
    assert.equal(result.result.data[0].id, entryId);

    result = await call('/api/admin/import', {
      method: 'POST', cookie, csrf,
      body: { format: 'json', text: JSON.stringify([
        { date: '2026-10-04', title: 'Imported', content: 'Valid record.' },
        { date: '2026-10-04', title: 'Duplicate import', content: 'Skipped.' },
        { date: '2026-02-30', title: 'Invalid', content: 'Skipped.' }
      ]) }
    });
    assert.equal(result.result.data.imported, 1);
    assert.equal(result.result.data.skipped, 2);
    assert.equal(result.result.data.conflicts.length, 1);

    await call('/api/admin/courses', { method: 'POST', body: { weekday: 2, title: '快照课程', start_time: '09:00', end_time: '09:40' }, cookie, csrf });
    await call('/api/admin/tasks', { method: 'POST', body: { title: '快照任务', content: '保留任务', due_date:'2026-10-06', subject_id:subjectId, show_on_display: true, priority: 'high', pinned: true, repeat_rule:'weekly' }, cookie, csrf });

    result = await call('/api/admin/backups', { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 201);
    const filename = result.result.data.filename;
    const snapshot = await call(`/api/admin/backups/${encodeURIComponent(filename)}/download`);
    assert.equal(Array.isArray(snapshot.result.class_schedule), true);
    assert.equal(snapshot.result.knowledge_subjects.some(item => item.id === subjectId), true);
    assert.equal(snapshot.result.knowledge_tags.some(item => item.id === tagId), true);
    assert.equal(snapshot.result.knowledge_entry_user_state.some(item => item.entry_id === entryId && item.favorite === 1), true);
    assert.equal(snapshot.result.whiteboard_snapshots.some(item=>item.title==='几何复习板书'),true);
    assert.equal(snapshot.result.class_schedule.some(item => item.title === '快照课程'), true);
    assert.equal(snapshot.result.learning_tasks.some(item => item.title === '快照任务' && item.priority === 'high' && item.pinned === 1 && item.repeat_rule==='weekly' && /^[A-F0-9]{32}$/.test(item.recurrence_series_id) && item.subject_id===subjectId), true);
    assert.equal(snapshot.result.class_students.length, 3);
    assert.equal(snapshot.result.classroom_roll_call_draws.length, 3);
    assert.equal(typeof snapshot.result.display_state.settings, 'string');
    await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-10-05', title: 'After snapshot', content: 'Should roll back.' }, cookie, csrf
    });
    result = await call(`/api/admin/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST', body: { confirm: true }, cookie, csrf
    });
    assert.equal(result.response.status, 200);
    assert.equal(result.result.data.pre_restore_backup, true);
    result = await call('/api/knowledge');
    assert.equal(result.result.data.some(entry => entry.date === '2026-10-05'), false);
    assert.equal((await call('/api/admin/courses')).result.data.some(item => item.title === '快照课程'), true);
    assert.equal((await call('/api/admin/tasks')).result.data.some(item => item.title === '快照任务' && item.priority === 'high' && item.pinned === 1 && item.repeat_rule==='weekly' && item.recurrence_series_id && item.subject_id===subjectId), true, 'backup restore preserves task priority, pin, recurrence and subject metadata');
    result = await call(`/api/admin/knowledge/entries?q=${encodeURIComponent('回归导数')}&limit=20&offset=0`);
    assert.equal(result.result.data.items.some(item => item.id === entryId && item.favorite && item.subject?.id === subjectId && item.tags.some(tag => tag.id === tagId)), true, 'backup restore preserves knowledge metadata and personal state');
    assert.equal((await call('/api/admin/students')).response.status, 404,'student roster endpoints stay unavailable after restore');
    assert.equal(Number(sqlite.prepare('SELECT COUNT(*) AS count FROM class_students').get().count),3,'historic student records remain preserved in the database');
    assert.equal(Number(sqlite.prepare('SELECT COUNT(*) AS count FROM classroom_roll_call_draws').get().count),3,'historic roll-call records remain preserved in the database');
    assert.equal((await call('/api/admin/whiteboard/snapshots')).result.data.some(item=>item.title==='几何复习板书'),true);
    result = await call('/api/admin/backups');
    assert.equal(result.result.data.filter(backup => backup.kind === 'pre-restore').length, 1);
    result = await call('/api/admin/integrity');
    assert.equal(result.result.data.integrity, 'ok');
    assert.equal(result.result.data.foreign_key_violations, 0);
    result=await call(`/api/admin/backups/${encodeURIComponent(filename)}`,{method:'DELETE',cookie,csrf});
    assert.equal(result.response.status,200,result.text);
    assert.equal((await call('/api/admin/backups')).result.data.some(item=>item.filename===filename),false,'deleted backup no longer appears in metadata listing');
    assert.equal((await call(`/api/admin/backups/${encodeURIComponent(filename)}/download`)).response.status,404,'deleted backup object is no longer downloadable');

    const classCreated = await call('/api/admin/classes', {
      method: 'POST', body: { name: '隔离测试班级', class_code: 'ISOLATION_TEST', notes: 'API tenant isolation' }, cookie, csrf
    });
    assert.equal(classCreated.response.status, 201);
    const classId = classCreated.result.data.class_id;
    result = await call('/api/admin/classes/active', { method: 'PUT', body: { class_id: classId }, cookie, csrf });
    assert.equal(result.response.status, 200);
    result = await call('/api/admin/session', { cookie });
    assert.equal(result.result.data.active_class_id, classId);
    result = await call('/api/admin/knowledge/metadata', { cookie });
    assert.equal(result.result.data.subjects.some(item => item.id === taskSubjectId), false, 'knowledge subjects from the default class are not exposed in another class');
    assert.equal((await call('/api/admin/tasks', { method:'POST', body:{title:'跨班级学科任务',subject_id:taskSubjectId}, cookie, csrf })).response.status, 400, 'a task cannot reference a subject owned by another class');
    const isolatedTaskSubject = await call('/api/admin/knowledge/subjects', { method:'POST', body:{name:'隔离班级任务学科'}, cookie, csrf });
    assert.equal(isolatedTaskSubject.response.status, 201);
    const isolatedTask = await call('/api/admin/tasks', { method:'POST', body:{title:'隔离班级任务',subject_id:isolatedTaskSubject.result.data.id}, cookie, csrf });
    assert.equal(isolatedTask.response.status, 201);
    result = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-12-01', title: '隔离内容', content: '只属于测试班级。' }, cookie, csrf
    });
    assert.equal(result.response.status, 201);
    const classEntryId = result.result.data.id;
    result = await call('/api/admin/entries', { cookie });
    assert.deepEqual(result.result.data.map(entry => entry.id), [classEntryId]);
    result = await call('/api/display/state', { extraHeaders: { 'X-ClassNote-Preview-Class': classId }, cookie });
    assert.equal(result.response.status, 200);
    result = await call(`/api/knowledge/${classEntryId}`, { extraHeaders: { 'X-ClassNote-Preview-Class': classId }, cookie });
    assert.equal(result.result.data.title, '隔离内容');
    result = await call('/api/admin/classes/active', { method: 'PUT', body: { class_id: 'default' }, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/admin/tasks', { cookie })).result.data.some(item => item.title === '隔离班级任务'), false, 'tasks remain isolated when switching back to the default class');
    result=await call(`/api/admin/devices/${deviceC}/move`,{method:'POST',body:{target_class_id:classId},cookie,csrf});
    assert.equal(result.response.status,200,result.text);
    assert.equal((await call('/api/admin/devices',{cookie})).result.data.some(item=>item.terminal_id===deviceC),false,'moved terminal is no longer listed in its source class');
    result=await call('/api/admin/classes/active',{method:'PUT',body:{class_id:classId},cookie,csrf});
    assert.equal(result.response.status,200);
    assert.equal((await call('/api/admin/devices',{cookie})).result.data.some(item=>item.terminal_id===deviceC&&item.status==='bound'),true,'terminal appears in its destination class');
    result=await call(`/api/admin/devices/${deviceC}/mode`,{method:'POST',body:{mode:'desktop_clock'},cookie,csrf});
    assert.equal(result.response.status,202,result.text);
    result=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Preview-Class':classId,'X-ClassNote-Preview-Terminal':deviceC},cookie});
    assert.equal(result.response.status,200,result.text);
    assert.equal(result.result.data.settings.mode,'desktop_clock','authenticated preview loads the selected terminal-scoped display state');
    result=await call('/api/display/state',{extraHeaders:{'X-ClassNote-Preview-Class':classId,'X-ClassNote-Preview-Terminal':deviceB},cookie});
    assert.equal(result.response.status,403,'preview cannot read a terminal bound to another class');
    result=await call(`/api/admin/devices/${deviceC}/move`,{method:'POST',body:{target_class_id:'default'},cookie,csrf});
    assert.equal(result.response.status,200,result.text);
    result=await call('/api/admin/classes/active',{method:'PUT',body:{class_id:'default'},cookie,csrf});
    assert.equal(result.response.status,200);
    result = await call('/api/admin/entries');
    assert.equal(result.result.data.some(entry => entry.title === '隔离内容'), false);
    result = await call(`/api/knowledge/${classEntryId}`);
    assert.notEqual(result.result.data.title, '隔离内容');
    result = await call('/api/admin/classes');
    assert.equal(result.result.data.find(row => row.class_id === classId).entry_count, 1);
    await call('/api/admin/classes/active',{method:'PUT',body:{class_id:'default'},cookie,csrf});
    result=await call(`/api/admin/devices/${terminalId}/unbind`,{method:'POST',body:{},cookie,csrf});
    assert.equal(result.response.status,200);
    result=await call('/api/admin/display/status');
    assert.notEqual(result.result.data.terminal?.id,terminalId,'after unbinding, status falls back to a different currently bound screen');
    assert.equal((await call('/api/display/state',{extraHeaders:{'X-ClassNote-Terminal':terminalId,'X-ClassNote-Terminal-Token':terminalToken}})).response.status,409);
    const rebindToken='b'.repeat(43);
    result=await call('/api/display/pairing-code',{method:'POST',body:{terminal_id:terminalId,terminal_token:rebindToken,terminal_name:'副屏'}});
    assert.equal(result.response.status,201);
    const rebindCode=result.result.data.code;
    await call('/api/admin/classes/active',{method:'PUT',body:{class_id:classId},cookie,csrf});
    result=await call('/api/admin/devices/pair',{method:'POST',body:{code:rebindCode,terminal_name:'副屏'},cookie,csrf});
    assert.equal(result.response.status,200);
    result=await call('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:rebindToken,terminal_name:'副屏',mode:'standard',page:1,kind:'screen'}});
    assert.equal(result.response.status,200);
    pairedTerminalCredentials.set(terminalId,{token:rebindToken});
    result=await call('/api/admin/devices',{cookie});
    assert.equal(result.result.data.some(device=>device.terminal_id===terminalId&&device.online_state==='online'),true,JSON.stringify(result.result.data));
    assert.equal((await call('/api/admin/display/status',{cookie})).result.data.online_state,'online');
    assert.equal((await call(`/api/admin/devices/${terminalId}`,{method:'DELETE',cookie,csrf})).response.status,409,'bound terminal records cannot be deleted before unbinding');
    result=await call(`/api/admin/devices/${terminalId}/unbind`,{method:'POST',body:{},cookie,csrf});
    assert.equal(result.response.status,200);
    result=await call(`/api/admin/devices/${terminalId}`,{method:'DELETE',cookie,csrf});
    assert.equal(result.response.status,200,result.text);
    assert.equal((await call('/api/admin/devices',{cookie})).result.data.some(item=>item.terminal_id===terminalId),false,'an unbound terminal record can be deleted independently');
    assert.equal((await call('/api/admin/classes',{cookie})).result.data.find(row=>row.class_id===classId).entry_count,1,'deleting a terminal does not delete class content');

    const targetClass = await call('/api/admin/classes', {
      method: 'POST', body: { name: '复制目标班级', class_code: 'COPY_TARGET' }, cookie, csrf
    });
    assert.equal(targetClass.response.status, 201);
    const imageBytes = new Uint8Array([137,80,78,71,13,10,26,10]);
    const upload = await call('/api/admin/media', {
      method: 'POST', raw: imageBytes, type: 'image/png', cookie, csrf,
      extraHeaders: { 'X-Filename': encodeURIComponent('课堂示意图.png') }
    });
    assert.equal(upload.response.status, 201);
    const sourceMediaUrl = upload.result.data.url;
    const copySource = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-12-03', title: '带图片的知识点', content: `![示意图](${sourceMediaUrl})` }, cookie, csrf
    });
    assert.equal(copySource.response.status, 201);
    const secondCopySource = await call('/api/admin/entries', {
      method: 'POST', body: { date: '2026-12-04', title: '批量复制的第二条', content: '保留来源班级的正文与日期。' }, cookie, csrf
    });
    assert.equal(secondCopySource.response.status, 201);
    const copyResult = await call(`/api/admin/classes/${targetClass.result.data.class_id}/copy-entries`, {
      method: 'POST', body: { entry_ids: [copySource.result.data.id, secondCopySource.result.data.id] }, cookie, csrf
    });
    assert.equal(copyResult.response.status, 201, copyResult.text);
    assert.equal(copyResult.result.data.entries.length, 2);
    assert.equal(copyResult.result.data.media_count, 1);
    await call('/api/admin/classes/active', { method: 'PUT', body: { class_id: targetClass.result.data.class_id }, cookie, csrf });
    const targetEntries = await call('/api/admin/entries', { cookie });
    assert.equal(targetEntries.result.data.length, 2);
    const copiedImageEntry = targetEntries.result.data.find(entry => entry.title === '带图片的知识点');
    const copiedPlainEntry = targetEntries.result.data.find(entry => entry.title === '批量复制的第二条');
    assert.ok(copiedImageEntry);
    assert.ok(copiedPlainEntry);
    assert.equal(copiedPlainEntry.date, '2026-12-04');
    const copiedUrlMatch = copiedImageEntry.content.match(/\/api\/media\/image\/([A-Za-z0-9_-]+)/);
    assert.ok(copiedUrlMatch);
    assert.notEqual(copiedUrlMatch[1], sourceMediaUrl.split('/').pop());
    const copiedMedia = (await call('/api/admin/media', { cookie })).result.data.find(asset => asset.id === copiedUrlMatch[1]);
    assert.ok(copiedMedia);
    assert.equal((await call(`/api/media/image/${copiedUrlMatch[1]}`, { cookie, extraHeaders: { 'X-ClassNote-Preview-Class': targetClass.result.data.class_id } })).response.status, 200);
    await call('/api/admin/classes/active', { method: 'PUT', body: { class_id: classId }, cookie, csrf });
    const duplicateCopy = await call(`/api/admin/classes/${targetClass.result.data.class_id}/copy-entries`, {
      method: 'POST', body: { entry_ids: [copySource.result.data.id] }, cookie, csrf
    });
    assert.equal(duplicateCopy.response.status, 409);
    result = await call('/api/admin/logout', { method: 'POST', body: {}, cookie, csrf });
    assert.equal(result.response.status, 200);
    assert.equal((await call('/api/admin/session', { anonymous: true })).response.status, 401);
  } finally {
    env.DB.closeAll();
    sqlite.close();
    await rm(temporaryDir, { recursive: true, force: true });
  }
});
