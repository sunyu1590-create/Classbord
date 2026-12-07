import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  compileMathExpression,
  sampleFunctionSegments,
  createTeachingToolState,
  snapPointToRulerEdge,
  renderTeachingToolSvg,
  buildMultiPagePrintHtml,
} from '../public/assets/display-os/whiteboard-pro.js';
import { targetUrlForSystem } from '../public/assets/display-shell.js';

test('safe math parser evaluates polynomials, trig, implicit multiplication, and constants without eval', () => {
  const f1 = compileMathExpression('x^2 - 2x - 3');
  assert.equal(f1(3), 0);
  assert.equal(f1(-1), 0);
  assert.equal(f1(0), -3);

  const f2 = compileMathExpression('2sin(pi/2) + cos(0)');
  assert.ok(Math.abs(f2(0) - 3) < 1e-9);

  const f3 = compileMathExpression('(x+1)(x-1)');
  assert.equal(f3(4), 15);
});

test('safe math parser rejects unsafe identifiers and invalid syntax', () => {
  assert.throws(() => compileMathExpression('alert(1)'), /不支持的标识符/);
  assert.throws(() => compileMathExpression('window.location'), /不支持的标识符/);
  assert.throws(() => compileMathExpression('process.exit()'), /不支持的标识符/);
  assert.throws(() => compileMathExpression('sin(x'), /缺少右括号/);
  assert.throws(() => compileMathExpression(''), /请输入函数表达式/);
});

test('sampleFunctionSegments splits discontinuous curves like 1/x cleanly', () => {
  const segs = sampleFunctionSegments('1/x', { xMin: -5, xMax: 5, yMin: -5, yMax: 5, steps: 200 });
  assert.ok(segs.length >= 2, '1/x should split across x=0 asymptote');
  const quad = sampleFunctionSegments('x^2 - 4', { xMin: -5, xMax: 5, yMin: -6, yMax: 6, steps: 120 });
  assert.ok(quad.length >= 1 && quad[0].length > 10);
});

test('teaching ruler edge snapping projects nearby points onto top edge', () => {
  const ruler = createTeachingToolState('ruler', 1280, 720);
  ruler.x = 500;
  ruler.y = 300;
  ruler.angle = 0;
  // Top edge is at y = 300 - 72/2 = 264
  const near = snapPointToRulerEdge({ x: 520, y: 272 }, ruler, 24);
  assert.equal(near.snapped, true);
  assert.ok(Math.abs(near.y - 264) < 0.01);
  assert.ok(Math.abs(near.x - 520) < 0.01);

  const far = snapPointToRulerEdge({ x: 520, y: 400 }, ruler, 24);
  assert.equal(far.snapped, false);
  assert.equal(far.y, 400);

  for (const id of ['ruler', 'set-square', 'protractor', 'compass']) {
    const svg = renderTeachingToolSvg(createTeachingToolState(id));
    assert.ok(svg.includes('<svg'), `SVG rendered for ${id}`);
  }
});

test('multi-page print HTML escapes title and includes all pages', () => {
  const html = buildMultiPagePrintHtml(['data:image/png;base64,AAA', 'data:image/png;base64,BBB'], '高一<3>班白板');
  assert.ok(html.includes('高一&lt;3&gt;班白板'));
  assert.ok(html.includes('第 1 / 2 页'));
  assert.ok(html.includes('第 2 / 2 页'));
});

test('persistent fullscreen shell builds shell-flagged URLs without losing query params', () => {
  globalThis.location = { origin: 'http://classnote.test' };
  const urlClassic = targetUrlForSystem('classic', '?class_id=c1&system=display-os');
  assert.equal(urlClassic, '/display.html?class_id=c1&shell=1');
  const urlDos = targetUrlForSystem('display-os', '?class_id=c1');
  assert.equal(urlDos, '/display-os.html?class_id=c1&shell=1');
});

test('architecture invariants: dual-mode viewer without live stream, dark tokens, stacked picker', () => {
  const displayViews = fs.readFileSync('public/assets/admin-v2/display-views.js', 'utf8');
  assert.ok(displayViews.includes('配置渲染'), 'Config render mode present');
  assert.ok(displayViews.includes('最近画面'), 'Last frame mode present');
  assert.ok(!displayViews.includes('实时画面'), 'Live stream tab removed');
  assert.ok(displayViews.includes('cn-app-task-grid'), 'App Task Center grid present');

  const tokens = fs.readFileSync('public/assets/admin-v2/tokens.css', 'utf8');
  assert.ok(tokens.includes('--surface: var(--cn-surface)'), 'Semantic surface alias mapped');
  assert.ok(tokens.includes('--border: var(--cn-line)'), 'Semantic border alias mapped');

  const controlKit = fs.readFileSync('public/assets/admin-v2/control-kit.js', 'utf8');
  assert.ok(controlKit.includes('openStackedPicker'), 'Stacked picker implemented');
  assert.ok(controlKit.includes('cn-picker-backdrop'), 'Stacked picker mounts independently of #layer-root');
});
