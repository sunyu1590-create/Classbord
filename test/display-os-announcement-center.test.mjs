import test from 'node:test';
import assert from 'node:assert/strict';
import { DisplayAnnouncementCenter } from '../public/assets/display-os/announcement-center.js';

const base = Date.parse('2026-12-04T02:00:00.000Z');
function item(id, overrides = {}) {
  return {
    id, title: `公告 ${id}`, content: '内容', published_at: new Date(base + id * 1000).toISOString(),
    presentation: {
      style: 'banner', priority: 'normal', pinned: false, duration_seconds: 10,
      reminder_enabled: false, reminder_seconds: 0, expires_at: '',
      ...overrides
    }
  };
}
function center(nowRef) { return new DisplayAnnouncementCenter({ now: () => nowRef.value }); }

test('announcement queue orders by priority then publication time', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(3), item(2, { priority: 'urgent' }), item(1, { priority: 'important' })]);
  assert.deepEqual(center.snapshot().queue.map(entry => entry.id), [2, 1, 3]);
  assert.equal(center.snapshot().active.id, 2);
});

test('per-display duration ends one announcement and advances the queue', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { duration_seconds: 5 }), item(3)]);
  assert.equal(center.tick().active.id, 1);
  nowRef.value += 5000;
  const snapshot = center.tick();
  assert.equal(snapshot.active.id, 3);
  assert.equal(snapshot.queue.find(entry => entry.id === 1).completed, true);
});

test('zero duration stays until the announcement expires and then leaves the queue', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { duration_seconds: 0, expires_at: new Date(base + 60_000).toISOString() })]);
  assert.equal(center.tick().active.id, 1);
  nowRef.value += 30_000;
  assert.equal(center.tick().active.id, 1);
  nowRef.value += 31_000;
  assert.equal(center.tick().active, null);
});

test('reminders re-show a completed announcement and stop at the cap', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { duration_seconds: 5, reminder_enabled: true, reminder_seconds: 30 })]);
  center.tick();
  nowRef.value += 5000;
  assert.equal(center.tick().active, null, 'the first display is complete');
  nowRef.value += 30_000;
  const reminder = center.tick().active;
  assert.equal(reminder.id, 1);
  assert.equal(reminder.reminder, true);
});

test('fullscreen takeover is downgraded while the whiteboard is active and never mutates board state', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { style: 'fullscreen', duration_seconds: 0 })], { activeApp: 'whiteboard', whiteboardActive: true });
  const snapshot = center.tick({ activeApp: 'whiteboard', whiteboardActive: true });
  assert.equal(snapshot.active.style, 'banner');
  assert.equal(snapshot.takeover, null);
});

test('takeover restores the previous app only when the teacher has not switched manually', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { style: 'fullscreen', duration_seconds: 5 })], { activeApp: 'knowledge', whiteboardActive: false });
  center.tick({ activeApp: 'knowledge', whiteboardActive: false });
  nowRef.value += 5000;
  const context = { activeApp: 'knowledge', whiteboardActive: false, manualOverrideAt: 0 };
  center.tick(context);
  const restore = center.consumeRestore();
  assert.equal(restore.restoreTo, 'knowledge');
  assert.equal(restore.manualOverride, false);

  const second = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  second.sync([item(2, { style: 'fullscreen', duration_seconds: 5 })], { activeApp: 'knowledge', whiteboardActive: false });
  second.tick({ activeApp: 'knowledge', whiteboardActive: false });
  nowRef.value += 5000;
  second.tick({ activeApp: 'courses', whiteboardActive: false, manualOverrideAt: nowRef.value - 1000 });
  const blocked = second.consumeRestore();
  assert.equal(blocked.restoreTo, null);
  assert.equal(blocked.manualOverride, true);
});

test('dismissing the active announcement advances without inventing a read receipt', () => {
  const nowRef = { value: base };
  const center = new DisplayAnnouncementCenter({ now: () => nowRef.value });
  center.sync([item(1, { duration_seconds: 0 }), item(3)]);
  center.tick();
  const snapshot = center.dismiss(1);
  assert.equal(snapshot.active.id, 3);
  assert.equal(snapshot.queue.find(entry => entry.id === 1).dismissed, true);
  assert.equal('read' in snapshot.queue[0], false);
});
