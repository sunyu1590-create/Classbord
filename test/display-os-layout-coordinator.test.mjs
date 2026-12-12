import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDisplayLayout } from '../public/assets/display-os/layout-coordinator.js';

test('workspace always spans full viewport while overlay safe zones track topbar, Dock and activity', () => {
  const layout = computeDisplayLayout({
    width: 1920, height: 1080, topbar: { bottom: 72 }, dock: { top: 1000 },
    activity: { height: 120 }, activityHidden: false, dockPosition: 'bottom', gap: 12
  });
  assert.equal(layout.top, 0);
  assert.equal(layout.bottom, 0);
  assert.equal(layout.left, 0);
  assert.equal(layout.right, 0);
  assert.equal(layout.topbarSafeTop, 84);
  assert.equal(layout.dockSafeBottom, 92);
  assert.equal(layout.activityBottom, 92);
  assert.equal(layout.floatingBottom, 224);
  assert.equal(layout.scrollSafeBottom, 224);
  assert.equal(layout.noticeTop, 96);
});

test('hidden chrome releases floating safe zones without resizing the workspace', () => {
  const layout = computeDisplayLayout({
    width: 390, height: 844, safeTop: 20, safeBottom: 28,
    topbar: { bottom: 64 }, dock: { top: 780 }, activity: { height: 52 },
    topbarHidden: true, dockHidden: true, activityHidden: true, gap: 12
  });
  assert.equal(layout.top, 0);
  assert.equal(layout.bottom, 0);
  assert.equal(layout.topbarSafeTop, 20);
  assert.equal(layout.dockSafeBottom, 28);
  assert.equal(layout.floatingBottom, 28);
  assert.equal(layout.activityBottom, 28);
});

test('top-positioned activity shifts floatingTop and noticeTop below header without shrinking workspace', () => {
  const layout = computeDisplayLayout({
    width: 1280, height: 720, topbar: { bottom: 60 }, dock: { top: 654 },
    activity: { height: 96 }, activityHidden: false, activityPosition: 'top', gap: 10
  });
  assert.equal(layout.top, 0);
  assert.equal(layout.bottom, 0);
  assert.equal(layout.activityTop, 70);
  assert.equal(layout.floatingTop, 176);
  assert.equal(layout.dockSafeBottom, 76);
  assert.equal(layout.noticeTop, 186);
});

test('a left Dock exposes dockSafeLeft while workspace remains full bleed', () => {
  const left = computeDisplayLayout({ width: 1440, height: 900, topbar: { bottom: 70 }, dock: { right: 80 }, dockPosition: 'left', gap: 12 });
  assert.equal(left.left, 0);
  assert.equal(left.top, 0);
  assert.equal(left.dockSafeLeft, 92);
  assert.equal(left.topbarSafeTop, 82);
  const embedded = computeDisplayLayout({ width: 800, height: 600, safeTop: 12, safeBottom: 20, embedded: true });
  const board = computeDisplayLayout({ width: 800, height: 600, safeTop: 12, safeBottom: 20, whiteboard: true });
  assert.equal(embedded.top, 0);
  assert.equal(embedded.bottom, 0);
  assert.deepEqual(board, embedded);
});
