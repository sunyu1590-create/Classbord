import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_SCENE_TEMPLATES, DisplaySceneManager } from '../public/assets/display-os/scene-manager.js';

function storage(){const values=new Map();return{values,getItem(key){return values.get(key)||null;},setItem(key,value){values.set(key,String(value));}};}
const apps=[{id:'home',windowable:false},{id:'settings',windowable:false},{id:'knowledge'},{id:'information'},{id:'courses'},{id:'clock'},{id:'whiteboard',windowable:false,exclusiveSurface:true},{id:'timer'},{id:'announcements'}];

test('scene templates use registered Display OS apps and keep whiteboard exclusive',()=>{
  const manager=new DisplaySceneManager({storage:storage(),key:'scenes:test',apps});
  assert.equal(DISPLAY_SCENE_TEMPLATES.length,6);
  const scenes=manager.list();assert.equal(scenes.length,6);
  const board=manager.get('board');assert.equal(board.appId,'whiteboard');assert.equal(board.secondaryAppId,null);assert.equal(board.layout,'single');
  assert.equal(manager.get('pre-class').secondaryAppId,'courses');
});

test('scene edits, copies, ordering and deletion persist only within the supplied scope',()=>{
  const store=storage(),manager=new DisplaySceneManager({storage:store,key:'scenes:class-a-terminal-1',apps});
  const custom=manager.duplicate('study');manager.update(custom.id,{name:'安静自习',appId:'clock',secondaryAppId:'whiteboard',layout:'pip'});
  assert.equal(manager.get(custom.id).name,'安静自习');assert.equal(manager.get(custom.id).secondaryAppId,null,'exclusive app cannot be restored as a secondary window');
  assert.equal(manager.move(custom.id,-1),true);assert.equal(manager.list()[5].id,custom.id);
  const restored=new DisplaySceneManager({storage:store,key:'scenes:class-a-terminal-1',apps});
  assert.equal(restored.get(custom.id).appId,'clock');assert.equal(restored.remove(custom.id),true);assert.equal(restored.get(custom.id),null);
  const otherScope=new DisplaySceneManager({storage:store,key:'scenes:class-b-terminal-1',apps});assert.equal(otherScope.list().length,6);
  assert.throws(()=>restored.remove('study'),/内置场景不能删除/);
});

test('scenes reject unregistered primary apps and sanitize saved text',()=>{
  const manager=new DisplaySceneManager({storage:storage(),apps});
  assert.throws(()=>manager.create({name:'坏场景',appId:'shell'}),/无效/);
  const scene=manager.create({name:'<b>课堂</b>\n教學',appId:'knowledge',secondaryAppId:'knowledge',layout:'single'});
  assert.equal(scene.name,'<b>课堂</b> 教學');assert.equal(scene.secondaryAppId,null);
});
