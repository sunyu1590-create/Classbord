import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRemoteWhiteboardPage } from '../public/assets/display-os/whiteboard-protocol.js';

test('remote whiteboard normalized points map to local canvas coordinates and preserve pen pressure', () => {
  const page = normalizeRemoteWhiteboardPage({
    name: '第一页', background: 'white',
    strokes: [{ tool: 'pen', points: [{ x: 0.25, y: 0.75, p: 0.4 }, { x: 0.8, y: 0.1 }] }]
  });
  assert.equal(page.title, '第一页');
  assert.deepEqual(page.history[0].points[0], { x: 0.25, y: 0.75, p: 0.4, nx: 0.25, ny: 0.75, pressure: 0.4 });
  assert.equal(page.history[0].points[1].nx, 0.8);
  assert.equal(page.history[0].points[1].ny, 0.1);
});

test('remote whiteboard backgrounds map to the Display OS palette without changing custom colors', () => {
  assert.equal(normalizeRemoteWhiteboardPage({ background: 'lined' }).background, 'lines');
  assert.equal(normalizeRemoteWhiteboardPage({ background: 'dot' }).background, 'dots');
  assert.deepEqual(
    [normalizeRemoteWhiteboardPage({ background: 'green' }).background, normalizeRemoteWhiteboardPage({ background: 'green' }).backgroundColor],
    ['custom', '#E5EFE3']
  );
  assert.deepEqual(
    [normalizeRemoteWhiteboardPage({ background: 'custom', background_color: '#123abc' }).background, normalizeRemoteWhiteboardPage({ background: 'custom', background_color: '#123abc' }).backgroundColor],
    ['custom', '#123ABC']
  );
  assert.equal(normalizeRemoteWhiteboardPage({ background: 'unsupported' }).background, 'white');
});
