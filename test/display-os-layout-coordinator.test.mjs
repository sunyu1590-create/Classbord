import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDisplayLayout } from '../public/assets/display-os/layout-coordinator.js';

test('workspace reservation follows measured topbar, Dock and expanded activity dimensions', () => {
  const layout = computeDisplayLayout({
    width: 1920, height: 1080, topbar: { bottom: 72 }, dock: { top: 1000 },
    activity: { height: 120 }, activityHidden: false, dockPosition: 'bottom', gap: 12
  });
  assert.equal(layout.top, 84);
  assert.equal(layout.activityBottom, 92);
  assert.equal(layout.bottom, 224);
  assert.equal(layout.noticeTop, 96);
});

test('hidden chrome releases its workspace area and does not leave invisible hit targets reserved', () => {
  const layout = computeDisplayLayout({
    width: 390, height: 844, safeTop: 20, safeBottom: 28,
    topbar: { bottom: 64 }, dock: { top: 780 }, activity: { height: 52 },
    topbarHidden: true, dockHidden: true, activityHidden: true, gap: 12
  });
  assert.equal(layout.top, 20);
  assert.equal(layout.bottom, 28);
  assert.equal(layout.activityBottom, 28);
});

test('top-positioned activity extends below the header without duplicating the capsule', () => {
  const layout = computeDisplayLayout({
    width: 1280, height: 720, topbar: { bottom: 60 }, dock: { top: 654 },
    activity: { height: 96 }, activityHidden: false, activityPosition: 'top', gap: 10
  });
  assert.equal(layout.activityTop, 70);
  assert.equal(layout.top, 176);
  assert.equal(layout.bottom, 76);
  assert.equal(layout.noticeTop, 186);
});

test('a left Dock reserves horizontal room while embedded and whiteboard surfaces remain full bleed', () => {
  const left = computeDisplayLayout({ width: 1440, height: 900, topbar: { bottom: 70 }, dock: { right: 80 }, dockPosition: 'left', gap: 12 });
  assert.equal(left.left, 92);
  assert.equal(left.top, 82);
  const embedded = computeDisplayLayout({ width: 800, height: 600, safeTop: 12, safeBottom: 20, embedded: true });
  const board = computeDisplayLayout({ width: 800, height: 600, safeTop: 12, safeBottom: 20, whiteboard: true });
  assert.deepEqual(embedded, { top:0,right:0,bottom:0,left:0,activityTop:0,activityBottom:0,noticeTop:12 });
  assert.deepEqual(board, embedded);
});
