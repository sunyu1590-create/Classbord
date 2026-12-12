import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY_CATEGORIES, ActivityCenter } from '../public/assets/display-os/activity-center.js';

function storage(){const map=new Map();return{map,getItem(key){return map.get(key)??null;},setItem(key,value){map.set(key,String(value));}};}

test('activity center only accepts known event categories and safely persists local history',()=>{
  assert.deepEqual(ACTIVITY_CATEGORIES.map(item=>item.id),['announcement','system','network','control','resource','automation']);
  const store=storage(),center=new ActivityCenter({storage:store,key:'terminal-a',now:()=>Date.parse('2026-12-04T10:00:00Z')});
  assert.equal(center.push({category:'not-a-category',title:'bad'}),null);
  center.push({category:'network',title:'网络已恢复',detail:'ready'});
  const restored=new ActivityCenter({storage:store,key:'terminal-a'});
  assert.equal(restored.list()[0].title,'网络已恢复');
  assert.equal(restored.list({category:'system'}).length,0);
  assert.equal(restored.unreadCount(),1);
});

test('activity center merges repeat failures, bounds history and redacts sensitive values',()=>{
  const store=storage();let now=Date.parse('2026-12-04T10:00:00Z');
  const center=new ActivityCenter({storage:store,key:'terminal-a',now:()=>now});
  const first=center.push({category:'system',title:'运行异常',detail:'token=abc123',priority:'important',dedupeKey:'request-failure'});
  now+=1200;
  const second=center.push({category:'system',title:'运行异常',detail:'token=def456',priority:'important',dedupeKey:'request-failure'});
  assert.equal(first.id,second.id);
  assert.equal(second.repeats,2);
  assert.equal(second.detail,'token=[已隐藏]');
  for(let index=0;index<90;index++){now+=31000;center.push({category:'system',title:`事件 ${index}`});}
  assert.equal(center.list().length,80);
});

test('viewing details marks one record read; dismissal and clear affect only this terminal log',()=>{
  const store=storage(),center=new ActivityCenter({storage:store,key:'terminal-a'}),other=new ActivityCenter({storage:store,key:'terminal-b'});
  const a=center.push({category:'control',title:'命令确认'}),b=center.push({category:'resource',title:'资源同步'});
  center.markRead(a.id);
  assert.equal(center.unreadCount(),1);
  assert.equal(center.dismiss(b.id),true);
  assert.equal(center.list().length,1);
  other.push({category:'network',title:'另一个终端'});
  center.clear();
  assert.equal(center.list().length,0);
  assert.equal(other.list().length,1);
});

test('storage quota failures do not break in-memory event access',()=>{
  const center=new ActivityCenter({storage:{getItem(){throw new Error('blocked');},setItem(){throw new Error('quota');}},now:()=>Date.now()});
  center.push({category:'system',title:'本地错误'});
  assert.equal(center.list().length,1);
});
