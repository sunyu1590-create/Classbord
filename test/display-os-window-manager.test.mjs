import assert from 'node:assert/strict';
import test from 'node:test';
import { DisplayWindowManager, orderedWorkspaceApps } from '../public/assets/display-os/window-manager.js';

const apps = [
  { id:'home', windowable:false },
  { id:'knowledge', minWidth:300, minHeight:220 },
  { id:'clock', minWidth:220, minHeight:160 },
  { id:'media', mediaExclusive:true },
  { id:'whiteboard', windowable:false, exclusiveSurface:true },
  { id:'settings', windowable:false }
];

test('desktop and Dock app lists preserve configured visibility and order', () => {
  assert.deepEqual(orderedWorkspaceApps(apps, ['clock','knowledge','clock','not-installed']).map(app=>app.id), ['clock','knowledge']);
  assert.deepEqual(orderedWorkspaceApps(apps, []).map(app=>app.id), []);
  assert.deepEqual(orderedWorkspaceApps(apps, undefined).map(app=>app.id), ['knowledge','clock','media','whiteboard']);
});

function harness({ width=1440, height=900, storage=new Map() }={}) {
  const adapter = {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { storage.set(key, value); }
  };
  const manager = new DisplayWindowManager({ terminalId:'terminal-a', apps, storage:adapter, viewport:()=>({width,height}) });
  return { manager, storage };
}

test('window state is isolated to a terminal and restored from serialized preferences', () => {
  const { manager, storage } = harness();
  manager.openMain('knowledge');
  manager.openSecondary('clock');
  manager.setLayout('floating');
  manager.setFloatingRect({ x:0.95, y:0.95, width:0.7, height:0.7 });
  const saved = JSON.parse(storage.get(manager.key));
  assert.equal(saved.mainApp, 'knowledge');
  assert.equal(saved.secondaryApp, 'clock');
  assert.deepEqual(saved.floatingRect, { x:0.30000000000000004, y:0.30000000000000004, width:0.7, height:0.7, viewportWidth:1440, viewportHeight:900 });
  const restored = new DisplayWindowManager({ terminalId:'terminal-a', apps, storage:{getItem:key=>storage.get(key)}, viewport:()=>({width:1440,height:900}) });
  assert.equal(restored.snapshot.layout, 'floating');
  assert.equal(restored.snapshot.secondaryApp, 'clock');
  const otherTerminal = new DisplayWindowManager({ terminalId:'terminal-b', apps, storage:{getItem:key=>storage.get(key)}, viewport:()=>({width:1440,height:900}) });
  assert.equal(otherTerminal.snapshot.mainApp, 'home');
});

test('window manager enforces one secondary app and app capability constraints', () => {
  const { manager } = harness();
  manager.openMain('knowledge');
  manager.openSecondary('clock');
  assert.throws(()=>manager.openSecondary('knowledge'), /twice/);
  assert.throws(()=>manager.openSecondary('whiteboard'), /full teaching workspace/);
  assert.throws(()=>manager.openSecondary('settings'), /full teaching workspace/);
  assert.throws(()=>manager.openSecondary('unknown'), /cannot be opened/);
  manager.closeSecondary();
  manager.openMain('whiteboard');
  assert.throws(()=>manager.setLayout('floating'), /full teaching workspace/);
});

test('layout constraints honor actual viewport and app minimum dimensions', () => {
  const small = harness({width:500,height:390}).manager;
  small.openMain('knowledge');
  small.openSecondary('clock');
  assert.equal(small.snapshot.layout, 'floating');
  assert.throws(()=>small.setLayout('side-by-side'), /at least 680 CSS pixels/);
  assert.throws(()=>small.setLayout('stacked'), /at least 460 CSS pixels/);
  const large = harness().manager;
  large.openMain('knowledge');
  large.openSecondary('clock');
  large.setLayout('side-by-side');
  large.setRatio(0.95);
  assert.equal(large.snapshot.ratio, 0.7);
});

test('minimize, restore, focus and close preserve recent app history accurately', () => {
  const { manager } = harness();
  manager.openMain('knowledge');
  manager.openSecondary('clock');
  manager.minimizeSecondary();
  assert.equal(manager.snapshot.secondaryMinimized, true);
  assert.equal(manager.snapshot.focusedWindow, 'main');
  manager.restoreSecondary();
  assert.equal(manager.snapshot.secondaryMinimized, false);
  assert.equal(manager.snapshot.focusedWindow, 'secondary');
  assert.deepEqual(manager.snapshot.recentApps.slice(0,2), ['clock','knowledge']);
  manager.closeSecondary();
  assert.equal(manager.snapshot.layout, 'single');
  assert.equal(manager.snapshot.secondaryApp, null);
});
