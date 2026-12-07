import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOverviewModel, normalizeOverviewConfig } from '../public/assets/display-os/overview-engine.js';
import { normalizeKnowledgeMode, paginateBlocks, resolvePageForBlock } from '../public/assets/display-os/knowledge-paginator.js';
import {
  buildHoneycombLayout,
  computeMediaTransform,
  honeycombCellScale,
  normalizeMediaQueue,
  zoomCanvasAroundPoint
} from '../public/assets/display-os/media-studio.js';

test('overview adaptive layout expands remaining modules when empty modules are hidden', () => {
  const model = buildOverviewModel({
    state: {
      settings: { time_zone: 'Asia/Shanghai' },
      courses: [{ id: 1, weekday: 1, title: '数学', start_time: '08:00', end_time: '09:00' }],
      tasks: [],
      announcement: null
    },
    entries: [{ id: 10, title: '今日要点', content: '内容', date: '2026-12-07' }],
    overviewConfig: { preset: 'adaptive', hide_empty: true },
    now: new Date('2026-12-07T00:30:00Z')
  });
  assert.equal(model.preset, 'adaptive');
  assert.equal(model.spans.clock, 6);
  assert.equal(model.spans.course, 6);
  assert.equal(model.spans.knowledge, 12);
  assert.equal(model.visibleModules.some(m => m.id === 'tasks'), false);
  assert.equal(model.visibleModules.some(m => m.id === 'announcement'), false);
});

test('overview clock-focused and structured presets normalize safely', () => {
  const cfg = normalizeOverviewConfig({ preset: 'clock-focused', show_seconds: true });
  assert.equal(cfg.preset, 'clock-focused');
  assert.equal(cfg.show_seconds, true);
  assert.equal(normalizeOverviewConfig({ preset: 'invalid' }).preset, 'adaptive');
});

test('knowledge paginator splits at semantic block boundaries and preserves reading position', () => {
  assert.equal(normalizeKnowledgeMode('dual'), 'standard');
  assert.equal(normalizeKnowledgeMode('editorial'), 'standard');
  assert.equal(normalizeKnowledgeMode('board'), 'board');
  assert.equal(normalizeKnowledgeMode('immersive'), 'immersive');

  const pages = paginateBlocks([200, 200, 200, 350, 180], 500, 16);
  assert.deepEqual(pages, [
    { start: 0, end: 2 },
    { start: 2, end: 3 },
    { start: 3, end: 4 },
    { start: 4, end: 5 }
  ]);
  assert.equal(resolvePageForBlock(pages, 3), 2);
});

test('media studio normalizes queue, computes contain/rotation transform, and builds non-overlapping honeycomb', () => {
  const queue = normalizeMediaQueue([
    { media_id: 7, kind: 'image', url: '/api/media/7', width: 1600, height: 900 },
    { media_id: 8, kind: 'video', url: '/api/media/8' }
  ], 'class-1');
  assert.equal(queue[0].id, '7');
  assert.equal(queue[0].thumbUrl, '/api/media/7');
  assert.equal(queue[1].classId, 'class-1');

  const fit = computeMediaTransform({ viewportWidth: 1920, viewportHeight: 1080, naturalWidth: 800, naturalHeight: 1600, rotation: 90 });
  assert.ok(fit.fitScale > 1);
  assert.equal(fit.rotation, 90);

  const hexes = buildHoneycombLayout(25, 90, 14);
  assert.equal(hexes.length, 25);
  assert.equal(hexes[0].x, 0);
  assert.equal(hexes[0].y, 0);
  // No two cells closer than 2 * radius
  for (let i = 0; i < hexes.length; i++) {
    for (let j = i + 1; j < hexes.length; j++) {
      const dist = Math.hypot(hexes[i].x - hexes[j].x, hexes[i].y - hexes[j].y);
      assert.ok(dist >= 150, `Cells ${i} and ${j} too close: ${dist}`);
    }
  }
  assert.ok(honeycombCellScale(960, 540, 1920, 1080) > honeycombCellScale(100, 100, 1920, 1080));

  const zoomed = zoomCanvasAroundPoint({ offsetX: 0, offsetY: 0, scale: 1, nextScale: 2, anchorX: 1160, anchorY: 640, centerX: 960, centerY: 540 });
  assert.equal(zoomed.scale, 2);
  assert.equal(zoomed.offsetX, -200);
  assert.equal(zoomed.offsetY, -100);
});
