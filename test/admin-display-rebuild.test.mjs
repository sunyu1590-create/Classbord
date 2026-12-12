import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCommandLifecycle,
  searchSettingsFeatures,
  validateDesktopAndDockConfig
} from '../public/assets/shared/display-feature-registry.js';
import { ScreenFrameStore } from '../public/assets/shared/screen-frame-protocol.js';

test('feature registry search finds matching settings and respects active OS', () => {
  const dockHits = searchSettingsFeatures('Dock', 'display-os');
  assert.ok(dockHits.length >= 4);
  const classicDockHits = searchSettingsFeatures('Dock', 'classic');
  assert.equal(classicDockHits.length, 0);
  const mediaHits = searchSettingsFeatures('蜂窝', 'display-os');
  assert.ok(mediaHits.some(item => item.id === 'media.default_view'));
});

test('desktop and dock validator rejects empty desktop, empty visible dock, or unreachable navigation', () => {
  assert.equal(validateDesktopAndDockConfig({ desktop_app_ids: [], dock_app_ids: ['knowledge'] }).valid, false);
  assert.equal(validateDesktopAndDockConfig({ desktop_app_ids: ['knowledge'], dock_app_ids: [], show_dock: true }).valid, false);
  assert.equal(validateDesktopAndDockConfig({ desktop_app_ids: ['knowledge'], dock_app_ids: [], show_dock: false, show_topbar: false, startup_app: 'knowledge' }).valid, false);
  const ok = validateDesktopAndDockConfig({ desktop_app_ids: ['knowledge', 'media', 'knowledge'], dock_app_ids: ['knowledge', 'media'], startup_app: 'home' });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.desktop_app_ids, ['knowledge', 'media']);
});

test('command lifecycle distinguishes applied from frame-confirmed', () => {
  const applied = formatCommandLifecycle({ command_id: 'cmd_1', status: 'applied' }, null);
  assert.equal(applied.phase, 'applied');
  assert.equal(applied.frameConfirmed, false);

  const confirmed = formatCommandLifecycle({ command_id: 'cmd_1', status: 'applied' }, { available: true, command_id: 'cmd_1' });
  assert.equal(confirmed.phase, 'confirmed');
  assert.equal(confirmed.frameConfirmed, true);
});

test('ScreenFrameStore rejects terminal mismatch, out-of-order, duplicate, and stale frames', () => {
  const store = new ScreenFrameStore();
  // Wrong terminal rejected
  const mismatch = store.acceptFrame({
    selectedTerminalId: 'term_A',
    terminalId: 'term_B',
    sessionId: 'sess_1',
    frameId: 1,
    capturedAt: '2026-12-07T02:00:00.000Z',
    objectUrl: 'blob:1'
  });
  assert.equal(mismatch.accepted, false);
  assert.equal(mismatch.reason, 'terminal-mismatch');

  // First valid frame accepted
  const f1 = store.acceptFrame({
    selectedTerminalId: 'term_A',
    terminalId: 'term_A',
    sessionId: 'sess_1',
    frameId: 5,
    capturedAt: '2026-12-07T02:00:05.000Z',
    width: 1920,
    height: 1080,
    objectUrl: 'blob:5'
  });
  assert.equal(f1.accepted, true);

  // Out-of-order frame in same session rejected
  const oldFrame = store.acceptFrame({
    selectedTerminalId: 'term_A',
    terminalId: 'term_A',
    sessionId: 'sess_1',
    frameId: 4,
    capturedAt: '2026-12-07T02:00:04.000Z',
    objectUrl: 'blob:4'
  });
  assert.equal(oldFrame.accepted, false);
  assert.equal(oldFrame.reason, 'out-of-order-frame');

  // Duplicate frame rejected
  const dup = store.acceptFrame({
    selectedTerminalId: 'term_A',
    terminalId: 'term_A',
    sessionId: 'sess_1',
    frameId: 5,
    capturedAt: '2026-12-07T02:00:05.000Z',
    objectUrl: 'blob:5b'
  });
  assert.equal(dup.accepted, false);
  assert.equal(dup.reason, 'duplicate-frame');

  // Offline freshness never claims live
  const offlineFresh = store.evaluateFreshness('term_A', { online: false, now: Date.parse('2026-12-07T02:00:08.000Z') });
  assert.equal(offlineFresh.status, 'offline-last');
  const liveFresh = store.evaluateFreshness('term_A', { online: true, now: Date.parse('2026-12-07T02:00:08.000Z') });
  assert.equal(liveFresh.status, 'live');
});
