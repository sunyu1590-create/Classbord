import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveActivities, filterLiveActivities, normalizeLiveActivityPreferences } from '../public/assets/display-os/live-activities.js';

const fixedNow = new Date('2026-12-04T01:30:00.000Z'); // 09:30 in Asia/Shanghai

test('live activities derive a countdown from the real terminal end timestamp',()=>{
  const items=buildLiveActivities({state:{settings:{timer_status:'running',timer_type:'countdown',countdown_end_at:'2026-12-04T01:31:04.000Z',countdown_duration_seconds:600}},now:fixedNow});
  assert.equal(items.length,1);
  assert.equal(items[0].type,'timer');
  assert.equal(items[0].detail,'剩余 00:01:04');
  assert.ok(Math.abs(items[0].progress-.8933333333333333)<1e-10);
});

test('count-up, paused timer and completed status preserve actual server state',()=>{
  const running=buildLiveActivities({state:{settings:{timer_status:'running',timer_type:'countup',timer_elapsed_seconds:35,timer_started_at:'2026-12-04T01:29:00.000Z'}},now:fixedNow})[0];
  assert.equal(running.detail,'已计时 00:01:35');
  const paused=buildLiveActivities({state:{settings:{timer_status:'paused',timer_type:'countdown',countdown_remaining_seconds:80}},now:fixedNow})[0];
  assert.equal(paused.detail,'已暂停 · 00:01:20');
  const finished=buildLiveActivities({state:{settings:{timer_status:'finished'}},now:fixedNow})[0];
  assert.equal(finished.status,'finished');
});

test('course activity uses the configured class timezone and only actual courses',()=>{
  const afterFirstClass=new Date('2026-12-04T01:50:00.000Z');
  const items=buildLiveActivities({state:{settings:{time_zone:'Asia/Shanghai'},courses:[{id:1,title:'数学',start_time:'09:00',end_time:'09:45'},{id:2,title:'物理',start_time:'10:00',end_time:'10:45'}]},now:afterFirstClass});
  assert.equal(items.length,1);
  assert.equal(items[0].title,'下一节 · 物理');
  assert.equal(items[0].detail,'10:00 开始 · 10 分钟后');
  assert.deepEqual(buildLiveActivities({state:{courses:[]},now:afterFirstClass}),[]);
});

test('displayed announcements, active media and recent automation are ranked by attention',()=>{
  const items=buildLiveActivities({state:{announcement:{title:'课间通知'},settings:{timer_status:'running',timer_type:'countdown',countdown_end_at:'2026-12-04T02:00:00Z'}},mediaPlaying:true,automationHistory:[{createdAt:fixedNow.getTime(),ruleName:'课前准备',sceneId:'pre-class',status:'failed',detail:'连接失败'}],now:fixedNow});
  assert.deepEqual(items.map(item=>item.type),['timer','automation','media','announcement']);
  assert.equal(items.find(item=>item.type==='automation').sceneId,'pre-class');
  assert.equal(items.find(item=>item.type==='automation').status,'failed');
});

test('activity preferences validate options and filter without changing source state',()=>{
  const activities=buildLiveActivities({state:{settings:{timer_status:'paused',countdown_remaining_seconds:30},announcement:{title:'通知'}},now:fixedNow});
  const preferences=normalizeLiveActivityPreferences({enabled:true,types:{timer:false},position:'top',autoHideSeconds:10});
  assert.equal(preferences.position,'top');
  assert.equal(preferences.autoHideSeconds,30);
  assert.deepEqual(filterLiveActivities(activities,preferences,fixedNow).map(item=>item.type),['announcement']);
  assert.equal(activities.length,2);
  assert.deepEqual(filterLiveActivities(activities,{enabled:false},fixedNow),[]);
});

test('invalid clock input and unrelated state do not create fictional activities',()=>{
  assert.deepEqual(buildLiveActivities({state:{settings:{timer_status:'idle'},courses:[{title:'bad',start_time:'soon'}]},now:'invalid'}),[]);
  assert.deepEqual(buildLiveActivities({state:{settings:{timer_status:'idle'},courses:[]},now:fixedNow}),[]);
});
