import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_AUTOMATION_TRIGGERS, DisplayAutomationEngine } from '../public/assets/display-os/automation-engine.js';

function storage(){const values=new Map();return{values,getItem(key){return values.get(key)||null;},setItem(key,value){values.set(key,String(value));}};}
const now=Date.parse('2026-12-04T00:00:00.000Z');
function engine(overrides={}){return new DisplayAutomationEngine({storage:storage(),key:'automation:test',sceneIds:()=>['teaching','break'],now:()=>now,...overrides});}

test('automation remains disabled by default and exposes only supported semantic triggers',()=>{
  const scheduler=engine();assert.deepEqual(scheduler.list(),[]);assert.equal(scheduler.snapshot.paused,false);
  assert.deepEqual(DISPLAY_AUTOMATION_TRIGGERS.map(item=>item.id),['time','date-time','course-start','course-end','announcement-published','knowledge-updated','timer-ended','network-online','idle']);
});

test('server snapshots replace stale local automation rules and retain terminal acknowledgements',()=>{
  const scheduler=engine();scheduler.create({id:'old-rule',sceneId:'break',trigger:{type:'time',time:'09:00'}});
  scheduler.replaceFromServer({revision:3,paused:true,holdUntil:'2026-12-04T01:00:00.000Z',rules:[{id:'new-rule',name:'服务端规则',sceneId:'teaching',enabled:true,trigger:{type:'knowledge-updated'},skipWhileWhiteboard:true}],history:[{executionId:'auto_01234567890123456789',ruleId:'new-rule',sceneId:'teaching',status:'applied',detail:'已执行',createdAt:now,finishedAt:'2026-12-04T00:01:00.000Z'}]});
  assert.deepEqual(scheduler.list().map(rule=>rule.id),['new-rule']);assert.equal(scheduler.snapshot.paused,true);assert.equal(scheduler.snapshot.holdUntil,Date.parse('2026-12-04T01:00:00.000Z'));
  assert.equal(scheduler.history()[0].status,'success');assert.equal(scheduler.history()[0].detail,'已执行');
});

test('time rules use the selected class timezone and execute once per scheduled minute',()=>{
  const scheduler=engine();const rule=scheduler.create({id:'morning',name:'早晨上课',sceneId:'teaching',enabled:true,trigger:{type:'time',time:'08:00',weekdays:[5]}});
  assert.equal(rule.enabled,true);
  const args={now:new Date(now),timeZone:'Asia/Shanghai'};
  const due=scheduler.collectDue(args);assert.equal(due.length,1);assert.equal(due[0].sceneId,'teaching');
  assert.equal(scheduler.collectDue(args).length,0,'a repeated scheduler tick cannot execute the same rule twice');
  assert.equal(scheduler.record(due[0].executionId,'success','场景已打开'),true);
  assert.equal(scheduler.history()[0].status,'success');
  assert.equal(scheduler.collectDue({...args,timeZone:'UTC'}).length,0,'the same instant in another timezone is not the scheduled classroom time');
});

test('course edges and network recovery events execute with deduplication',()=>{
  const scheduler=engine();scheduler.create({id:'course',sceneId:'teaching',enabled:true,trigger:{type:'course-start'}});scheduler.create({id:'network',sceneId:'break',enabled:true,trigger:{type:'network-online'}});
  const atCourse=Date.parse('2026-12-04T01:00:00.000Z');
  const courses=scheduler.collectDue({now:new Date(atCourse),timeZone:'Asia/Shanghai',courses:[{id:'math-1',title:'数学',start_time:'09:00',end_time:'09:40'}]});
  assert.equal(courses.length,1);assert.equal(courses[0].ruleId,'course');
  const network=scheduler.collectDue({now:new Date(atCourse+1000),timeZone:'Asia/Shanghai',events:[{type:'network-online',id:'online-1',occurredAt:atCourse+1000}]});
  assert.equal(network.length,1);assert.equal(network[0].ruleId,'network');
  assert.equal(scheduler.collectDue({now:new Date(atCourse+2000),timeZone:'Asia/Shanghai',events:[{type:'network-online',id:'online-1',occurredAt:atCourse+1000}]}).length,0);
});

test('whiteboard and teaching lock protect active teaching from automatic scene changes',()=>{
  const scheduler=engine();scheduler.create({id:'board-guard',sceneId:'break',enabled:true,trigger:{type:'time',time:'08:00',weekdays:[5]}});
  assert.equal(scheduler.collectDue({now:new Date(now),timeZone:'Asia/Shanghai',whiteboardActive:true}).length,0);
  assert.equal(scheduler.history()[0].status,'skipped');assert.match(scheduler.history()[0].detail,/白板正在使用/);
  assert.equal(scheduler.collectDue({now:new Date(now),timeZone:'Asia/Shanghai'}).length,0,'a skipped trigger is not replayed after the protected session');
});

test('paused schedules, hold windows, stale events and invalid references are safe',()=>{
  const scheduler=engine();assert.throws(()=>scheduler.create({sceneId:'not-a-scene',trigger:{type:'time'}}),/无效/);
  scheduler.create({id:'net',sceneId:'teaching',enabled:true,trigger:{type:'network-online'}});
  scheduler.setPaused(true);assert.equal(scheduler.collectDue({now:new Date(now),events:[{type:'network-online',id:'x',occurredAt:now}]}).length,0);scheduler.setPaused(false);
  scheduler.setHoldUntil(new Date(now+60_000).toISOString());assert.equal(scheduler.collectDue({now:new Date(now),events:[{type:'network-online',id:'y',occurredAt:now}]}).length,0);
  scheduler.setHoldUntil('');assert.equal(scheduler.collectDue({now:new Date(now),events:[{type:'network-online',id:'stale',occurredAt:now-120_000}]}).length,0);
  assert.equal(scheduler.duplicate('net').enabled,false);assert.equal(scheduler.remove('net'),true);
});

test('single-date rules require a real date and execute once in the class timezone',()=>{
  const scheduler=engine();assert.throws(()=>scheduler.create({id:'bad-date',sceneId:'teaching',trigger:{type:'date-time',time:'08:00'}}),/无效/);
  scheduler.create({id:'one-date',sceneId:'break',enabled:true,trigger:{type:'date-time',date:'2026-12-04',time:'08:00'}});
  const args={now:new Date(now),timeZone:'Asia/Shanghai'};assert.equal(scheduler.collectDue(args).length,1);assert.equal(scheduler.collectDue(args).length,0);
  assert.equal(scheduler.collectDue({...args,now:new Date(now+24*60*60*1000)}).length,0,'single-date rule is not repeated the next day');
});

test('announcement and knowledge events are idempotent and stale events are discarded',()=>{
  const scheduler=engine();scheduler.create({id:'announcement',sceneId:'teaching',enabled:true,trigger:{type:'announcement-published'}});scheduler.create({id:'knowledge',enabled:true,actions:[{type:'notification',title:'知识更新',message:'知识点已更新'}],trigger:{type:'knowledge-updated'}});
  const events=[{type:'announcement-published',id:'announcement-v4',occurredAt:now},{type:'knowledge-updated',id:'knowledge-v7',occurredAt:now}];
  assert.equal(scheduler.collectDue({now:new Date(now),events}).length,2);assert.equal(scheduler.collectDue({now:new Date(now+1000),events}).length,0);
  assert.equal(scheduler.collectDue({now:new Date(now+180_000),events:[{...events[0],id:'expired',occurredAt:now}]}).length,0);
});

test('long-idle trigger waits for the configured duration and resets after user activity',()=>{
  const scheduler=engine();scheduler.create({id:'idle',sceneId:'break',enabled:true,trigger:{type:'idle',idleMinutes:10}});
  assert.equal(scheduler.collectDue({now:new Date(now+9*60_000),lastInteractionAt:now}).length,0);
  assert.equal(scheduler.collectDue({now:new Date(now+10*60_000),lastInteractionAt:now}).length,1);
  assert.equal(scheduler.collectDue({now:new Date(now+11*60_000),lastInteractionAt:now}).length,0,'one quiet period only creates one execution');
  assert.equal(scheduler.collectDue({now:new Date(now+21*60_000),lastInteractionAt:now+11*60_000}).length,1,'new activity starts a new idle interval');
});

test('rule conditions gate execution and record the real skip reason',()=>{
  const scheduler=engine();
  scheduler.create({id:'gated',name:'仅综合信息页',enabled:true,priority:6,trigger:{type:'time',time:'08:00',weekdays:[5]},conditions:{appIds:['information'],dnd:'off'},actions:[{type:'notification',title:'提醒',message:'请回到综合信息'}],skipWhileWhiteboard:true});
  const args={now:new Date(now),timeZone:'Asia/Shanghai',activeApp:'knowledge',doNotDisturb:false};
  assert.equal(scheduler.collectDue(args).length,0);
  const skipped=scheduler.history()[0];
  assert.equal(skipped.status,'skipped');
  assert.match(skipped.detail,/当前应用/);
  assert.equal(scheduler.collectDue({...args,activeApp:'information'}).length,0,'同一次触发只评估一次，条件不满足不会在下一分钟重放');
  assert.equal(scheduler.preview('gated',{activeApp:'information',weekday:5}).wouldRun,true);
  assert.equal(scheduler.preview('gated',{activeApp:'knowledge',weekday:5}).wouldRun,false);
});

test('higher priority rule claims the screen while the lower one is recorded as skipped',()=>{
  const scheduler=engine();
  scheduler.create({id:'low',name:'低优先级',priority:2,sceneId:'break',enabled:true,trigger:{type:'time',time:'08:00',weekdays:[5]}});
  scheduler.create({id:'high',name:'高优先级',priority:8,sceneId:'teaching',enabled:true,trigger:{type:'time',time:'08:00',weekdays:[5]}});
  const due=scheduler.collectDue({now:new Date(now),timeZone:'Asia/Shanghai'});
  assert.equal(due.length,1);
  assert.equal(due[0].ruleId,'high');
  const skipped=scheduler.history().find(item=>item.ruleId==='low');
  assert.equal(skipped.status,'skipped');
  assert.match(skipped.detail,/更高优先级/);
});

test('action chains keep their order and reject unsupported action types',()=>{
  const scheduler=engine();
  scheduler.create({id:'chain',name:'计时结束收尾',enabled:true,priority:7,trigger:{type:'timer-ended'},actions:[{type:'notification',title:'计时结束',message:'请回到座位'},{type:'focus',doNotDisturb:true},{type:'timer',seconds:300,label:'收心'}]});
  const due=scheduler.collectDue({now:new Date(now),events:[{type:'timer-ended',id:'timer-v1',occurredAt:now}]});
  assert.equal(due.length,1);
  assert.deepEqual(due[0].actions.map(action=>action.type),['notification','focus','timer']);
  assert.equal(due[0].priority,7);
  assert.throws(()=>scheduler.create({id:'script',enabled:true,trigger:{type:'time',time:'09:00'},actions:[{type:'script',code:'alert(1)'}]}),/规则触发条件或目标场景无效|无效/);
  assert.throws(()=>scheduler.create({id:'too-many',enabled:true,trigger:{type:'time',time:'09:00'},actions:Array.from({length:9},()=>({type:'notification',message:'超限'}))}),/规则触发条件或目标场景无效|最多/);
});

test('non-primary actions do not compete for the screen channel',()=>{
  const scheduler=engine();
  scheduler.create({id:'note-a',enabled:true,trigger:{type:'network-online'},actions:[{type:'notification',message:'网络已恢复'}]});
  scheduler.create({id:'note-b',enabled:true,trigger:{type:'network-online'},actions:[{type:'notification',message:'请确认投屏'}]});
  const due=scheduler.collectDue({now:new Date(now),events:[{type:'network-online',id:'net-v1',occurredAt:now}]});
  assert.equal(due.length,2);
  assert.equal(scheduler.history().filter(item=>item.status==='skipped').length,0);
});
