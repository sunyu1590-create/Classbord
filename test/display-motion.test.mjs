import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = {};
await import('../public/assets/display-motion.js');
const engine = window.ClassNoteDisplayMotion;

test('display motion registers six distinct advanced effects and documented legacy ids', () => {
  assert.equal(engine.definitions.length, 6);
  assert.deepEqual(engine.definitions.map(item => item.id), [
    'spatial-reflow','glass-focus','layered-reveal','light-curtain','spatial-travel','module-recompose'
  ]);
  assert.equal(new Set(engine.definitions.map(item => item.name)).size, 6);
  assert.deepEqual(engine.legacy, {
    fade:'crossfade', push:'spatial-travel', zoom:'spatial-reflow', blur:'glass-focus', veil:'layered-reveal', dissolve:'module-recompose'
  });
  assert.equal(engine.effectId('veil'), 'layered-reveal');
  assert.equal(engine.effectId('unknown'), 'spatial-reflow');
});
