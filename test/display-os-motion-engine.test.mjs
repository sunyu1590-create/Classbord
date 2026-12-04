import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_MOTION_EFFECTS, DISPLAY_MOTION_PROFILES, DisplayMotionController, normalizeMotionPreferences } from '../public/assets/display-os/motion-engine.js';

function memoryStorage() {
  const data = new Map();
  return { data, getItem(key) { return data.get(key) ?? null; }, setItem(key, value) { data.set(key, String(value)); } };
}

function fakeNode() {
  const animations=[];
  return { style:{viewTransitionName:'',setProperty(){}}, dataset:{}, animations,
    animate(keyframes, options) { const animation={keyframes,options,cancelled:false,cancel(){this.cancelled=true;},onfinish:null};animations.push(animation);return animation; },
    querySelector(selector) { return selector==='[data-motion-preview-copy]'?this.copy:null; }, copy:{textContent:''} };
}

test('motion preferences expose six unique effects and four performance profiles', () => {
  assert.equal(DISPLAY_MOTION_EFFECTS.length,6);
  assert.equal(new Set(DISPLAY_MOTION_EFFECTS.map(item=>item.id)).size,6);
  assert.deepEqual(DISPLAY_MOTION_PROFILES.map(item=>item.id),['performance','balanced','enhanced','adaptive']);
});

test('motion preferences validate ranges and fall back to supported values', () => {
  assert.deepEqual(normalizeMotionPreferences({effect:'untrusted',profile:'fastest',duration:5000,intensity:-4,enabled:0}), {
    enabled:true,effect:'spatial',profile:'balanced',duration:1200,intensity:10,respectReducedMotion:true
  });
  assert.equal(normalizeMotionPreferences({duration:777}).duration,800);
});

test('transition uses View Transition API with a unique named surface and cleans up', async () => {
  const storage=memoryStorage(),node=fakeNode(),root={dataset:{},style:{values:new Map(),setProperty(key,value){this.values.set(key,value);}},removeAttribute(key){delete this.dataset.displayMotionEffect;}};
  const doc={documentElement:root,startViewTransition(update){const finished=Promise.resolve().then(update);return {finished,skipTransition(){}};}};
  const controller=new DisplayMotionController({host:node,storage,key:'motion',documentRef:doc,reducedMotion:{matches:false}});
  controller.update({effect:'glass'});
  let updates=0;
  const result=await controller.transition(node,()=>{updates++;});
  assert.equal(result.mechanism,'view-transition');
  assert.equal(updates,1);
  assert.equal(node.style.viewTransitionName,'dos-display-surface');
  assert.equal(root.dataset.displayMotionEffect,undefined);
  assert.equal(JSON.parse(storage.getItem('motion')).effect,'glass');
});

test('cancel interrupts a pending transition before immediate work and clears its surface state', async () => {
  const node=fakeNode(),root={dataset:{},style:{setProperty(){}},removeAttribute(key){delete this.dataset.displayMotionEffect;}};
  let finish,skipped=false;
  const doc={documentElement:root,startViewTransition(update){const finished=new Promise(resolve=>{finish=resolve;});queueMicrotask(update);return {finished,skipTransition(){skipped=true;finish();}};}};
  const controller=new DisplayMotionController({host:node,storage:memoryStorage(),documentRef:doc,reducedMotion:{matches:false}});
  controller.update({effect:'glass'});
  let staleUpdates=0;
  const pending=controller.transition(node,()=>{staleUpdates++;});
  assert.equal(controller.cancel(),true);
  await pending;
  assert.equal(skipped,true);
  assert.equal(staleUpdates,0,'stale transition update does not run after the immediate view is selected');
  assert.equal(root.dataset.displayMotionEffect,undefined,'cancel removes hit-test and transition styling state');
  assert.equal(controller.cancel(),false,'cancelling an idle controller is harmless');
});

test('intentionally skipped browser transition promises do not escape as unhandled abort errors', async () => {
  const node=fakeNode(),root={dataset:{},style:{setProperty(){}},removeAttribute(key){delete this.dataset.displayMotionEffect;}};
  let viewTransition,resolveFinished,rejectUpdated,rejectReady;
  const doc={documentElement:root,startViewTransition(){
    const finished=new Promise(resolve=>{resolveFinished=resolve;});
    viewTransition={finished,updateCallbackDone:new Promise((_,reject)=>{rejectUpdated=reject;}),ready:new Promise((_,reject)=>{rejectReady=reject;}),skipTransition(){rejectUpdated(new DOMException('Transition was skipped.','AbortError'));rejectReady(new DOMException('Transition was skipped.','AbortError'));resolveFinished();}};
    return viewTransition;
  }};
  const controller=new DisplayMotionController({host:node,storage:memoryStorage(),documentRef:doc,reducedMotion:{matches:false}});
  const unhandled=[];const capture=reason=>unhandled.push(reason);process.on('unhandledRejection',capture);
  try{
    const pending=controller.transition(node,()=>{});
    assert.ok(viewTransition);
    controller.cancel();
    await pending;
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(unhandled,[]);
  }finally{process.off('unhandledRejection',capture);}
});

test('fallback keeps updates immediate and runs a distinct enter effect', async () => {
  const node=fakeNode(),controller=new DisplayMotionController({host:node,storage:memoryStorage(),documentRef:{documentElement:{dataset:{},style:{setProperty(){}}}},reducedMotion:{matches:false},viewTransitions:false});
  controller.update({effect:'travel',profile:'enhanced',duration:1000,intensity:80});
  let updated=false;
  const result=await controller.transition(node,()=>{updated=true;});
  assert.equal(updated,true);
  assert.equal(result.mechanism,'fallback');
  assert.equal(node.animations.length,1);
  assert.match(JSON.stringify(node.animations[0].keyframes),/perspective/);
  assert.equal(node.animations[0].options.duration,1000);
});

test('system reduced-motion preference and performance profile skip heavier effects', async () => {
  const node=fakeNode(),controller=new DisplayMotionController({host:node,storage:memoryStorage(),documentRef:{documentElement:{dataset:{},style:{setProperty(){}}}},reducedMotion:{matches:true},viewTransitions:false});
  let updates=0;
  const reduced=await controller.transition(node,()=>{updates++;});
  assert.equal(reduced.reason,'reduced-motion');
  assert.equal(node.animations.length,0);
  assert.equal(updates,1);
  controller.reducedMotion.matches=false;
  controller.update({profile:'performance'});
  const performance=await controller.transition(node,()=>{updates++;});
  assert.equal(performance.reason,'performance');
  assert.equal(updates,2);
  assert.equal(node.animations.length,0);
});

test('diagnostic safe mode keeps motion disabled without overwriting the saved preference', async () => {
  const storage=memoryStorage(),node=fakeNode(),controller=new DisplayMotionController({host:node,storage,key:'motion',documentRef:{documentElement:{dataset:{},style:{setProperty(){}}}},reducedMotion:{matches:false},viewTransitions:false,safeMode:true});
  controller.update({enabled:true,effect:'travel',profile:'enhanced'});
  const result=await controller.transition(node,()=>{});
  assert.equal(result.reason,'safe-mode');
  assert.equal(controller.snapshot().effectiveProfile,'performance');
  assert.equal(controller.snapshot().enabled,true,'safe mode does not rewrite the saved user preference');
  assert.equal(JSON.parse(storage.getItem('motion')).profile,'enhanced');
  assert.equal(node.animations.length,0);
});

test('motion preview toggles a real sample through the shared transition controller', async () => {
  const node=fakeNode(),controller=new DisplayMotionController({host:node,storage:memoryStorage(),documentRef:{documentElement:{dataset:{},style:{setProperty(){}}}},reducedMotion:{matches:false},viewTransitions:false});
  const first=await controller.preview(node,'glass');
  assert.equal(first.mechanism,'fallback');
  assert.equal(node.dataset.previewFrame,'1');
  assert.equal(node.copy.textContent,'知识展示 → 综合信息');
  await controller.preview(node,'glass');
  assert.equal(node.dataset.previewFrame,'0');
  assert.equal(node.copy.textContent,'综合信息 → 知识展示');
});
