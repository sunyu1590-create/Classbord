import test from 'node:test';
import assert from 'node:assert/strict';
import { DisplayAutomationEngine } from '../public/assets/display-os/automation-engine.js';
import { DisplayWindowManager } from '../public/assets/display-os/window-manager.js';
import { DisplaySceneManager } from '../public/assets/display-os/scene-manager.js';
import {
  applyDisplaySettingsSnapshot,
  createDisplaySettingsSnapshot,
  exportDisplaySettingsSnapshot,
  memoryStorage,
  validateDisplaySettingsSnapshot
} from '../public/assets/display-os/settings-snapshot.js';

const apps = [
  {id:'home',windowable:false},
  {id:'knowledge',windowable:true},
  {id:'information',windowable:true},
  {id:'courses',windowable:true},
  {id:'clock',windowable:true},
  {id:'whiteboard',windowable:false,exclusiveSurface:true},
  {id:'media',windowable:true,mediaExclusive:true},
  {id:'timer',windowable:true},
  {id:'announcements',windowable:true}
];

function makeSnapshot() {
  const local=memoryStorage();
  const windows=new DisplayWindowManager({terminalId:'source',apps,storage:local,viewport:()=>({width:1440,height:900})});
  windows.openMain('knowledge');
  const scenes=new DisplaySceneManager({storage:local,key:'scenes',apps});
  const scene=scenes.create({id:'math-class',name:'数学课',appId:'knowledge',motionProfile:'balanced'});
  const automation=new DisplayAutomationEngine({storage:local,key:'automation',sceneIds:()=>scenes.list().map(item=>item.id)});
  automation.create({id:'math-0800',name:'数学早课',enabled:true,sceneId:scene.id,trigger:{type:'time',time:'08:00',weekdays:[1,2,3,4,5]}});
  return createDisplaySettingsSnapshot({
    clock:{style:'analog',effect:'crossfade',showSeconds:true,layouts:[{id:'minimal',name:'简洁',settings:{style:'digital'}}],activeLayoutId:'minimal'},
    windows:windows.snapshot,
    motion:{effect:'glass',profile:'adaptive',duration:900,intensity:40},
    liveActivities:{enabled:true,types:{timer:false},position:'top'},
    whiteboard:{penType:'brush',pens:{pen:{color:'#223344',width:4,opacity:1},brush:{color:'#123456',width:7,opacity:.7}},recentColors:['#aabbcc','#223344'],shapeType:'arrow',color:'#123456',width:7,opacity:.7,eraserWidth:30,eraserMode:'stroke',background:'custom',backgroundColor:'#eeeeee'},
    readingLayout:'dual',
    scenes,
    automation,
    focus:true,
    focusPreferences:{doNotDisturb:true,teachingLocked:true,hideDock:true},
    activeSceneId:scene.id
  });
}

test('new Display OS preference snapshots default to the balanced reading layout',()=>{
  assert.equal(createDisplaySettingsSnapshot({}).preferences.readingLayout,'editorial');
});

test('settings snapshot exports only Display OS preferences and disables imported automation',()=>{
  const snapshot=makeSnapshot();
  const text=exportDisplaySettingsSnapshot(snapshot);
  assert.doesNotMatch(text,/terminalToken|authorization|password|secret/i);
  const restored=validateDisplaySettingsSnapshot(text,{apps});
  assert.equal(restored.system,'display-os');
  assert.equal(restored.preferences.clock.style,'analog');
  assert.equal(restored.preferences.windows.mainApp,'knowledge');
  assert.equal(restored.preferences.whiteboard.penType,'brush');
  assert.equal(restored.preferences.whiteboard.opacity,.7);
  assert.deepEqual(restored.preferences.whiteboard.pens.brush,{color:'#123456',width:7,opacity:.7});
  assert.deepEqual(restored.preferences.whiteboard.pens.pen,{color:'#223344',width:4,opacity:1});
  assert.deepEqual(restored.preferences.whiteboard.recentColors,['#aabbcc','#223344']);
  assert.equal(restored.preferences.whiteboard.eraserMode,'stroke');
  assert.equal(restored.preferences.whiteboard.background,'custom');
  assert.equal(restored.preferences.whiteboard.backgroundColor,'#eeeeee');
  assert.equal(restored.classroom.scenes.scenes.some(item=>item.id==='math-class'),true);
  assert.equal(restored.classroom.automation.rules[0].enabled,false);
  assert.equal(restored.classroom.automation.paused,true);
  assert.equal(restored.classroom.focus,false);
  assert.equal(restored.classroom.focusPreferences.hideDock,true);
});

test('snapshot import writes current terminal and class keys without touching other data',()=>{
  const storage=memoryStorage({'classnote.display.credential':'keep-local-secret','unrelated':'preserve'});
  const result=applyDisplaySettingsSnapshot(makeSnapshot(),{storage,terminalId:'target-terminal',scope:'target-terminal.class-a',apps});
  assert.equal(result.appliedKeys,11);
  assert.equal(result.sceneCount>=7,true);
  assert.equal(result.automationCount,1);
  assert.equal(result.automationsDisabled,true);
  assert.equal(storage.getItem('classnote.display.credential'),'keep-local-secret');
  assert.equal(storage.getItem('unrelated'),'preserve');
  assert.equal(JSON.parse(storage.getItem('classnote.display-os.automation.v1.target-terminal.class-a')).paused,true);
  assert.equal(JSON.parse(storage.getItem('classnote.display-os.automation.v1.target-terminal.class-a')).rules[0].enabled,false);
  assert.equal(storage.getItem('classnote.display-os.app.target-terminal'),null);
});

test('snapshot validation rejects another system, unknown keys, and unsupported app references',()=>{
  const original=makeSnapshot();
  assert.throws(()=>validateDisplaySettingsSnapshot({...original,system:'classic-os'},{apps}),/Display OS/);
  assert.throws(()=>validateDisplaySettingsSnapshot({...original,unexpected:'payload'},{apps}),/不支持的字段/);
  const invalid=structuredClone(original);
  invalid.preferences.windows.mainApp='missing-app';
  assert.throws(()=>validateDisplaySettingsSnapshot(invalid,{apps}),/不存在的主应用/);
});

test('storage write failure rolls back every target key',()=>{
  const values=new Map([['classnote.display-os.clock.target','old-clock']]);
  let writes=0;
  const storage={
    getItem:key=>values.has(key)?values.get(key):null,
    setItem(key,value){writes++;if(writes===4)throw new Error('quota');values.set(key,String(value));},
    removeItem:key=>values.delete(key)
  };
  assert.throws(()=>applyDisplaySettingsSnapshot(makeSnapshot(),{storage,terminalId:'target',scope:'target.class-a',apps}),/已尝试恢复旧值/);
  assert.deepEqual([...values.entries()],[['classnote.display-os.clock.target','old-clock']]);
});
