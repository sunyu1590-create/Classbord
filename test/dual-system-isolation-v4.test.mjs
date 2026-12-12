import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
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

function makeD1(database, registry = new Map()) {
  const adapter = {
    prepare(sql) { return new D1Statement(database, sql); },
    async batch(statements) {
      const tx = database.transaction(() => statements.map(s => s.run()));
      return tx();
    }
  };
  adapter.forClass = classId => {
    if (classId === 'default') return adapter;
    if (!registry.has(classId)) {
      const tenantDb = new Database(':memory:');
      applyLocalMigrations(tenantDb, localMigrations);
      registry.set(classId, { database: tenantDb, adapter: makeD1(tenantDb) });
    }
    return registry.get(classId).adapter;
  };
  adapter.closeAll = () => {
    for (const v of registry.values()) v.database.close();
    registry.clear();
  };
  return adapter;
}

function createTestEnv() {
  const database = new Database(':memory:');
  applyLocalMigrations(database, localMigrations);
  const DB = makeD1(database);
  const SESSION_SECRET = 'test-session-secret-0123456789abcdef-0123456789abcdef';
  const adminPassword = 'TestAdminPassword2026!';
  const passwordSalt = Buffer.from('0123456789abcdef');
  const passwordDigest = pbkdf2Sync(`${adminPassword}\0${SESSION_SECRET}`, passwordSalt, 210000, 32, 'sha256').toString('base64url');
  const env = {
    DB,
    SESSION_SECRET,
    ADMIN_PASSWORD_HASH: `pbkdf2-sha256$210000$${passwordSalt.toString('base64url')}$${passwordDigest}`,
    BUCKET: {
      async put() {},
      async get() { return null; },
      async list() { return { objects: [], truncated: false }; },
      async delete() {}
    }
  };
  return { database, env, adminPassword, close() { DB.closeAll(); database.close(); } };
}

async function loginAdmin(env, password) {
  const res = await worker.fetch(new Request('https://classnote.test/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://classnote.test' },
    body: JSON.stringify({ password })
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  const setCookie = res.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  assert.ok(cookie.includes('='));
  return { cookie, csrf: body.data?.csrf_token || body.csrf_token || '' };
}

async function apiJson(env, auth, path, options = {}) {
  const headers = {
    Origin: 'https://classnote.test',
    Cookie: auth.cookie,
    ...(auth.csrf ? { 'X-CSRF-Token': auth.csrf } : {}),
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {})
  };
  const res = await worker.fetch(new Request(`https://classnote.test${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  }), env);
  const envelope = await res.json();
  return { status: res.status, data: envelope?.data ?? envelope, envelope };
}

test('Classic OS and Display OS GET/PUT responses share canonical envelope and stay strictly isolated', async () => {
  const ctx = createTestEnv();
  try {
    const auth = await loginAdmin(ctx.env, ctx.adminPassword);

    // 1. Verify canonical GET envelope parity
    const classicGet = await apiJson(ctx.env, auth, '/api/admin/display/settings');
    const dosGet = await apiJson(ctx.env, auth, '/api/admin/display-os/config');
    assert.equal(classicGet.status, 200);
    assert.equal(dosGet.status, 200);

    for (const [label, res, expectedSys] of [
      ['classic', classicGet.data, 'classic'],
      ['display-os', dosGet.data, 'display-os']
    ]) {
      assert.equal(res.system, expectedSys, `${label} system tag`);
      assert.equal(typeof res.settings, 'object', `${label} settings object`);
      assert.equal(typeof res.revision, 'number', `${label} revision number`);
      assert.equal(typeof res.config_revision, 'number', `${label} config_revision number`);
      assert.equal(res.revision, res.config_revision, `${label} revision matches config_revision`);
      assert.equal(res.schema_version, 2, `${label} schema_version`);
      assert.ok(['default', 'terminal'].includes(res.scope), `${label} scope`);
      assert.ok('target_terminal_id' in res, `${label} target_terminal_id`);
      assert.ok('updated_at' in res, `${label} updated_at`);
      assert.ok('command' in res, `${label} command`);
    }

    // 2. Mutate Classic OS settings with full fields
    const classicPut1 = await apiJson(ctx.env, auth, '/api/admin/display/settings', {
      method: 'PUT',
      body: {
        settings: {
          theme: 'light',
          title_size: 72,
          body_size: 36,
          auto_page_turn: true,
          page_interval: 25,
          display_transition_effect: 'glass-focus',
          display_motion_profile: 'performance',
          display_transition_duration: 0.8,
          whiteboard_smoothing: 'smooth',
          information_show_courses: false
        }
      }
    });
    assert.equal(classicPut1.status, 200);
    assert.equal(classicPut1.data.system, 'classic');
    assert.equal(classicPut1.data.settings.theme, 'light');
    assert.equal(classicPut1.data.settings.title_size, 72);
    assert.equal(classicPut1.data.settings.auto_page_turn, true);
    assert.equal(classicPut1.data.settings.display_transition_effect, 'glass-focus');
    assert.equal(classicPut1.data.settings.whiteboard_smoothing, 'smooth');
    assert.equal(classicPut1.data.settings.information_show_courses, false);

    // 3. Verify Display OS was NOT mutated by Classic OS save
    const dosAfterClassic = await apiJson(ctx.env, auth, '/api/admin/display-os/config');
    assert.equal(dosAfterClassic.data.settings.theme, dosGet.data.settings.theme);
    assert.equal(dosAfterClassic.data.settings.title_size, dosGet.data.settings.title_size);
    assert.equal(dosAfterClassic.data.revision, dosGet.data.revision);

    // 4. Mutate Display OS settings including independent motion + new fields
    const dosSettingsNext = structuredClone(dosAfterClassic.data.settings);
    dosSettingsNext.theme = 'dark';
    dosSettingsNext.title_size = 80;
    dosSettingsNext.reading_layout = 'dual';
    dosSettingsNext.desktop_tile_gap = 24;
    dosSettingsNext.desktop_wallpaper_cycle_seconds = 120;
    dosSettingsNext.motion = {
      enabled: true,
      effect: 'editorial-slide',
      profile: 'rich',
      duration_ms: 950,
      intensity: 80,
      respect_reduced_motion: false
    };
    dosSettingsNext.overview = {
      ...(dosSettingsNext.overview || {}),
      preset: 'clock-focused',
      show_date: false,
      show_weekday: false,
      show_seconds: true
    };
    dosSettingsNext.knowledge = {
      ...(dosSettingsNext.knowledge || {}),
      default_mode: 'board',
      show_date: false,
      carousel_enabled: true,
      carousel_interval_seconds: 45
    };
    dosSettingsNext.media = {
      ...(dosSettingsNext.media || {}),
      default_view: 'filmstrip',
      slideshow_enabled: true,
      slideshow_interval_seconds: 18
    };

    const dosPut = await apiJson(ctx.env, auth, '/api/admin/display-os/config', {
      method: 'PUT',
      body: { settings: dosSettingsNext, base_revision: dosAfterClassic.data.revision }
    });
    assert.equal(dosPut.status, 200);
    assert.equal(dosPut.data.system, 'display-os');
    assert.equal(dosPut.data.settings.theme, 'dark');
    assert.equal(dosPut.data.settings.title_size, 80);
    assert.equal(dosPut.data.settings.reading_layout, 'dual');
    assert.equal(dosPut.data.settings.desktop_tile_gap, 24);
    assert.equal(dosPut.data.settings.desktop_wallpaper_cycle_seconds, 120);
    assert.equal(dosPut.data.settings.motion.effect, 'editorial-slide');
    assert.equal(dosPut.data.settings.motion.profile, 'rich');
    assert.equal(dosPut.data.settings.motion.duration_ms, 950);
    assert.equal(dosPut.data.settings.motion.intensity, 80);
    assert.equal(dosPut.data.settings.motion.respect_reduced_motion, false);
    assert.equal(dosPut.data.settings.overview.show_date, false);
    assert.equal(dosPut.data.settings.overview.show_weekday, false);
    assert.equal(dosPut.data.settings.knowledge.show_date, false);
    assert.equal(dosPut.data.settings.knowledge.carousel_interval_seconds, 45);
    assert.equal(dosPut.data.settings.media.slideshow_interval_seconds, 18);

    // 5. Verify Classic OS was NOT mutated by Display OS save, AND partial Classic update does not wipe fields
    const classicAfterDos = await apiJson(ctx.env, auth, '/api/admin/display/settings');
    assert.equal(classicAfterDos.data.settings.theme, 'light');
    assert.equal(classicAfterDos.data.settings.title_size, 72);
    assert.equal(classicAfterDos.data.settings.auto_page_turn, true);
    assert.equal(classicAfterDos.data.settings.display_transition_effect, 'glass-focus');

    const classicPartialPut = await apiJson(ctx.env, auth, '/api/admin/display/settings', {
      method: 'PUT',
      body: { settings: { ...classicAfterDos.data.settings, body_size: 40 } }
    });
    assert.equal(classicPartialPut.status, 200);
    assert.equal(classicPartialPut.data.settings.body_size, 40);
    assert.equal(classicPartialPut.data.settings.auto_page_turn, true);
    assert.equal(classicPartialPut.data.settings.display_transition_effect, 'glass-focus');
    assert.equal(classicPartialPut.data.settings.whiteboard_smoothing, 'smooth');
  } finally {
    ctx.close();
  }
});

test('Classic OS config history undo/redo and presets CRUD work without affecting Display OS', async () => {
  const ctx = createTestEnv();
  try {
    const auth = await loginAdmin(ctx.env, ctx.adminPassword);

    // Save two Classic OS states
    await apiJson(ctx.env, auth, '/api/admin/display/settings', {
      method: 'PUT',
      body: { settings: { theme: 'light', title_size: 66 } }
    });
    const presetCreate = await apiJson(ctx.env, auth, '/api/admin/display-config/presets', {
      method: 'POST',
      body: { name: '早读大字预设', settings: { theme: 'light', title_size: 66 } }
    });
    assert.equal(presetCreate.status, 201);
    assert.ok(presetCreate.data.id);

    // Backdate first history row so the second save creates a distinct undo entry
    ctx.database.prepare("UPDATE display_config_history SET created_at='2026-01-01T00:00:00.000Z'").run();
    await apiJson(ctx.env, auth, '/api/admin/display/settings', {
      method: 'PUT',
      body: { settings: { theme: 'dark', title_size: 50 } }
    });

    // Undo should revert to light / 66
    const undoRes = await apiJson(ctx.env, auth, '/api/admin/display-config/history/action', {
      method: 'POST',
      body: { action: 'undo' }
    });
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.data.settings.theme, 'light');
    assert.equal(undoRes.data.settings.title_size, 66);

    // Redo should restore dark / 50
    const redoRes = await apiJson(ctx.env, auth, '/api/admin/display-config/history/action', {
      method: 'POST',
      body: { action: 'redo' }
    });
    assert.equal(redoRes.status, 200);
    assert.equal(redoRes.data.settings.theme, 'dark');
    assert.equal(redoRes.data.settings.title_size, 50);

    // Apply preset should restore light / 66
    const applyRes = await apiJson(ctx.env, auth, `/api/admin/display-config/presets/${presetCreate.data.id}/apply`, {
      method: 'POST',
      body: {}
    });
    assert.equal(applyRes.status, 200);
    assert.equal(applyRes.data.settings.theme, 'light');
    assert.equal(applyRes.data.settings.title_size, 66);

    // Delete preset
    const delRes = await apiJson(ctx.env, auth, `/api/admin/display-config/presets/${presetCreate.data.id}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 200);
  } finally {
    ctx.close();
  }
});
