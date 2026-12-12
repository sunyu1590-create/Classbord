import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultInformationWidgets, informationWidgetGeometry, informationWidgetModel } from '../public/assets/display-os/information-widgets.js';

const now = new Date('2026-12-04T01:00:00.000Z'); // 09:00 in the configured Asia/Shanghai classroom time zone.

test('default information canvas uses actual registered widget types and safe relative geometry', () => {
  const widgets=defaultInformationWidgets();
  assert.deepEqual(widgets.map(item=>item.type),['clock','date','course','today','tasks','announcement']);
  assert(widgets.every(item=>item.x>=0&&item.y>=0&&item.x+item.w<=100&&item.y+item.h<=100));
  const geometry=informationWidgetGeometry({x:80,y:90,w:30,h:40,z_index:7});
  assert.equal(geometry.zIndex,'7');
  assert(Number.parseFloat(geometry.left)+Number.parseFloat(geometry.width)<=100);
  assert(Number.parseFloat(geometry.top)+Number.parseFloat(geometry.height)<=100);
});

test('clock, local date, and timezone-aware course widgets reflect the configured classroom time zone', () => {
  const state={settings:{time_zone:'Asia/Shanghai'},local_date:'2026-12-04',courses:[
    {id:1,title:'语文',start_time:'08:00',end_time:'09:40'},
    {id:2,title:'数学',start_time:'10:00',end_time:'10:45'}
  ],week_courses:[{weekday:5,title:'语文',start_time:'08:00',end_time:'09:40'}]};
  assert.equal(informationWidgetModel({type:'clock'},{state,now}).value,'09:00');
  assert.match(informationWidgetModel({type:'date'},{state,now}).value,/2026年12月4日/);
  const timeline=informationWidgetModel({type:'course',settings:{view:'timeline'}},{state,now});
  assert.equal(timeline.currentId,1);
  assert.equal(timeline.nextId,2);
  assert.equal(informationWidgetModel({type:'course',settings:{view:'next'}},{state,now}).course.id,2);
  assert.equal(informationWidgetModel({type:'course',settings:{view:'week'}},{state,now}).days[4].courses.length,1);
});

test('knowledge, tasks and announcements render real data or explicit empty states', () => {
  const entries=[{id:2,date:'2026-12-04',title:'函数',content:'正文'},{id:1,date:'2026-12-03',title:'方程',content:'历史'}];
  const state={local_date:'2026-12-04',tasks:[{id:1,title:'完成练习',due_date:'2026-12-05',subject:'数学'}],announcement:{title:'调课通知',content:'第三节改为实验课'}};
  assert.equal(informationWidgetModel({type:'today'},{state,entries}).item.title,'函数');
  assert.equal(informationWidgetModel({type:'latest'},{state,entries}).item.title,'函数');
  assert.equal(informationWidgetModel({type:'tasks'},{state}).items[0].title,'完成练习');
  assert.equal(informationWidgetModel({type:'announcement'},{state}).item.title,'调课通知');
  assert.equal(informationWidgetModel({type:'today'},{state,entries:[]}).empty,'今天还没有正式知识记录。');
  assert.equal(informationWidgetModel({type:'latest'},{state,entries:[],knowledgeStatus:'error'}).empty,'知识内容暂时无法读取。');
});

test('countdown values use server-persisted timestamps and media widget URLs remain same-origin', () => {
  const running={settings:{timer_type:'countdown',countdown_status:'running',countdown_end_at:'2026-12-04T01:01:05.000Z'}};
  assert.equal(informationWidgetModel({type:'countdown'},{state:running,now}).value,'00:01:05');
  const paused={settings:{timer_type:'countdown',countdown_status:'paused',countdown_remaining_seconds:61}};
  assert.equal(informationWidgetModel({type:'countdown'},{state:paused,now}).value,'00:01:01');
  assert.equal(informationWidgetModel({type:'image',settings:{url:'/api/media/image/abcdefghijklmnopqrst'}},{now}).url,'/api/media/image/abcdefghijklmnopqrst');
  assert.equal(informationWidgetModel({type:'image',settings:{url:'https://attacker.invalid/picture.png'}},{now}).url,'');
});
