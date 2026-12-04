const TRIGGERS = new Set(['time','date-time','course-start','course-end','announcement-published','knowledge-updated','network-online','timer-ended','idle']);
const MAX_RULES = 100;
const MAX_HISTORY = 100;
const MAX_DEDUPE_KEYS = 2000;
const MINUTE_MS = 60_000;

function clean(value,max=100){return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);}
function safeId(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(value);}
function validTime(value){return typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);}
function normalizeWeekdays(value){return [...new Set((Array.isArray(value)?value:[]).map(Number).filter(day=>Number.isInteger(day)&&day>=1&&day<=7))].sort((a,b)=>a-b);}
function normalizeRule(input,sceneIds){
  if(!input||typeof input!=='object'||!safeId(input.id)||!sceneIds.has(input.sceneId)||!TRIGGERS.has(input.trigger?.type))return null;
  const type=input.trigger.type;
  if(type==='date-time'&&!/^\d{4}-\d{2}-\d{2}$/.test(String(input.trigger.date||'')))return null;
  const time=validTime(input.trigger.time)?input.trigger.time:'08:00';
  const weekdays=normalizeWeekdays(input.trigger.weekdays);
  const idleMinutes=Math.min(240,Math.max(5,Math.round(Number(input.trigger.idleMinutes)||15)));
  return {id:input.id,name:clean(input.name,48)||'未命名规则',enabled:input.enabled===true,sceneId:input.sceneId,trigger:{type,time,date:type==='date-time'?String(input.trigger.date):'',idleMinutes,weekdays:weekdays.length?weekdays:[1,2,3,4,5]},skipWhileWhiteboard:input.skipWhileWhiteboard!==false,skipWhileLocked:input.skipWhileLocked!==false,updatedAt:Number.isFinite(Number(input.updatedAt))?Number(input.updatedAt):0};
}
function localDateTime(now,timeZone){
  let parts;try{parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now);}catch{parts=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now);}
  const values=Object.fromEntries(parts.filter(item=>item.type!=='literal').map(item=>[item.type,item.value]));
  const weekdays={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7};
  return {date:`${values.year}-${values.month}-${values.day}`,hour:values.hour,minute:values.minute,weekday:weekdays[values.weekday]||1};
}
function timeOfDay(value){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value||'')))return -1;return Number(value.slice(0,2))*60+Number(value.slice(3,5));}

/** Local, terminal-scoped automation. It never executes scripts or writes Classic OS state. */
export class DisplayAutomationEngine{
  constructor({storage=globalThis.localStorage,key='classnote.display-os.automation.v1',sceneIds=()=>[],now=()=>Date.now()}={}){
    this.storage=storage;this.key=key;this.sceneIds=sceneIds;this.now=now;this.listeners=new Set();this.running=false;this.state=this.#restore();
  }
  #restore(){
    try{const raw=JSON.parse(this.storage?.getItem(this.key)||'null');if(raw?.version!==1)return this.#empty();const sceneIds=new Set(this.sceneIds());return{version:1,rules:Array.isArray(raw.rules)?raw.rules.map(rule=>normalizeRule(rule,sceneIds)).filter(Boolean).slice(0,MAX_RULES):[],paused:raw.paused===true,holdUntil:Number.isFinite(Number(raw.holdUntil))?Number(raw.holdUntil):0,history:Array.isArray(raw.history)?raw.history.filter(item=>item&&safeId(item.executionId)).slice(0,MAX_HISTORY):[],dedupeKeys:Array.isArray(raw.dedupeKeys)?[...new Set(raw.dedupeKeys.filter(value=>typeof value==='string'))].slice(-MAX_DEDUPE_KEYS):[]};}catch{return this.#empty();}
  }
  #empty(){return{version:1,rules:[],paused:false,holdUntil:0,history:[],dedupeKeys:[]};}
  get snapshot(){return structuredClone(this.state);}
  list(){return this.state.rules.map(rule=>structuredClone(rule));}
  history(){return this.state.history.map(item=>structuredClone(item));}
  get(id){const rule=this.state.rules.find(item=>item.id===id);return rule?structuredClone(rule):null;}
  subscribe(listener){if(typeof listener!=='function')return()=>{};this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  #commit(){const sceneIds=new Set(this.sceneIds());this.state.rules=this.state.rules.map(rule=>normalizeRule(rule,sceneIds)).filter(Boolean).slice(0,MAX_RULES);this.state.history=this.state.history.slice(0,MAX_HISTORY);this.state.dedupeKeys=[...new Set(this.state.dedupeKeys)].slice(-MAX_DEDUPE_KEYS);try{this.storage?.setItem(this.key,JSON.stringify(this.state));}catch{/* Local scheduling remains usable in this session if storage is full. */}const snapshot=this.snapshot;for(const listener of this.listeners){try{listener(snapshot);}catch{/* A view cannot block scheduler state. */}}return snapshot;}
  replaceFromServer(snapshot={}){
    const sceneIds=new Set(this.sceneIds());
    const rules=(Array.isArray(snapshot.rules)?snapshot.rules:[]).map(rule=>normalizeRule(rule,sceneIds)).filter(Boolean).slice(0,MAX_RULES);
    const names=new Map(rules.map(rule=>[rule.id,rule.name]));
    const statusMap={applied:'success',failed:'failed',skipped:'skipped',expired:'failed',pending:'pending',received:'pending'};
    const history=(Array.isArray(snapshot.history)?snapshot.history:[]).filter(item=>item&&safeId(item.executionId)).map(item=>({
      executionId:item.executionId,ruleId:safeId(item.ruleId)?item.ruleId:'unknown',ruleName:clean(item.ruleName||names.get(item.ruleId)||item.ruleId||'自动化规则',48),
      sceneId:safeId(item.sceneId)?item.sceneId:'unknown',trigger:clean(item.trigger||'',40),status:statusMap[item.status]||'failed',detail:clean(item.detail,400),
      createdAt:Number(item.createdAt)||0,finishedAt:item.finishedAt?Date.parse(item.finishedAt)||0:0
    })).slice(0,MAX_HISTORY);
    const holdUntil=Date.parse(snapshot.holdUntil||'');
    this.state={version:1,rules,paused:snapshot.paused===true,holdUntil:Number.isFinite(holdUntil)?holdUntil:0,history,dedupeKeys:[]};
    return this.#commit();
  }
  create(input={}){if(this.state.rules.length>=MAX_RULES)throw new Error('自动化规则数量已达到上限。');const id=safeId(input.id)?input.id:`rule_${globalThis.crypto?.randomUUID?.().replaceAll('-','')||Math.random().toString(36).slice(2)}`;if(this.state.rules.some(rule=>rule.id===id))throw new Error('规则标识已存在。');const rule=normalizeRule({...input,id,updatedAt:this.now()},new Set(this.sceneIds()));if(!rule)throw new Error('规则触发条件或目标场景无效。');this.state.rules.push(rule);this.#commit();return structuredClone(rule);}
  update(id,patch={}){const index=this.state.rules.findIndex(rule=>rule.id===id);if(index<0)throw new RangeError('找不到自动化规则。');const next=normalizeRule({...this.state.rules[index],...patch,trigger:{...this.state.rules[index].trigger,...(patch.trigger||{})},id,updatedAt:this.now()},new Set(this.sceneIds()));if(!next)throw new Error('自动化规则无效。');this.state.rules[index]=next;this.#commit();return structuredClone(next);}
  duplicate(id){const source=this.get(id);if(!source)throw new RangeError('找不到自动化规则。');return this.create({...source,id:undefined,name:`${source.name} 副本`,enabled:false});}
  remove(id){const length=this.state.rules.length;this.state.rules=this.state.rules.filter(rule=>rule.id!==id);if(length===this.state.rules.length)return false;this.#commit();return true;}
  setPaused(paused){this.state.paused=Boolean(paused);this.#commit();return this.state.paused;}
  setHoldUntil(value){const timestamp=value?Date.parse(value):0;this.state.holdUntil=Number.isFinite(timestamp)?timestamp:0;this.#commit();return this.state.holdUntil;}
  record(executionId,status,detail=''){
    const item=this.state.history.find(entry=>entry.executionId===executionId);if(!item)return false;item.status=['success','failed','skipped'].includes(status)?status:'failed';item.detail=clean(detail,400);item.finishedAt=this.now();this.#commit();return true;
  }
  #enqueue(rule,triggerKey,context,now){
    if(this.state.dedupeKeys.includes(triggerKey))return {item:null,changed:false};
    this.state.dedupeKeys.push(triggerKey);this.state.dedupeKeys=this.state.dedupeKeys.slice(-MAX_DEDUPE_KEYS);
    const executionId=`exec_${globalThis.crypto?.randomUUID?.().replaceAll('-','')||Math.random().toString(36).slice(2)}`;
    const item={executionId,ruleId:rule.id,ruleName:rule.name,sceneId:rule.sceneId,trigger:rule.trigger.type,status:'pending',detail:'等待本机执行',createdAt:now};
    this.state.history.unshift(item);this.state.history=this.state.history.slice(0,MAX_HISTORY);
    if((rule.skipWhileWhiteboard&&context.whiteboardActive)||(rule.skipWhileLocked&&context.teachingLocked)){
      item.status='skipped';item.detail=rule.skipWhileWhiteboard&&context.whiteboardActive?'白板正在使用，已跳过，避免打断书写。':'教学锁定中，已跳过自动切换。';item.finishedAt=now;return {item:null,changed:true};
    }
    return {item:structuredClone(item),changed:true};
  }
  collectDue({now=new Date(this.now()),timeZone='Asia/Shanghai',courses=[],events=[],whiteboardActive=false,teachingLocked=false,lastInteractionAt=Date.parse(now)}={}){
    if(this.running||this.state.paused)return[];const timestamp=now instanceof Date?now.getTime():Date.parse(now);if(!Number.isFinite(timestamp))return[];if(this.state.holdUntil>timestamp)return[];
    this.running=true;const local=localDateTime(new Date(timestamp),timeZone),minute=Number(local.hour)*60+Number(local.minute),dateKey=local.date,context={whiteboardActive:Boolean(whiteboardActive),teachingLocked:Boolean(teachingLocked)},dispatches=[];let changed=false;
    const normalizedEvents=(Array.isArray(events)?events:[]).filter(event=>event&&TRIGGERS.has(event.type)&&typeof event.id==='string'&&Number.isFinite(Number(event.occurredAt))&&timestamp-Number(event.occurredAt)>=-1000&&timestamp-Number(event.occurredAt)<=60_000);
    for(const rule of this.state.rules){if(!rule.enabled)continue;let triggerKey='';const type=rule.trigger.type;
      if(type==='time'&&rule.trigger.weekdays.includes(local.weekday)&&rule.trigger.time===`${local.hour}:${local.minute}`)triggerKey=`${rule.id}:time:${dateKey}:${rule.trigger.time}`;
      else if(type==='date-time'&&rule.trigger.date===dateKey&&rule.trigger.time===`${local.hour}:${local.minute}`)triggerKey=`${rule.id}:date-time:${dateKey}:${rule.trigger.time}`;
      else if((type==='course-start'||type==='course-end')&&Array.isArray(courses)){const field=type==='course-start'?'start_time':'end_time';const course=courses.find(item=>timeOfDay(item?.[field])===minute);if(course)triggerKey=`${rule.id}:${type}:${dateKey}:${clean(course.id||course.title||course[field],80)}:${course[field]}`;}
      else if(type==='idle'&&Number.isFinite(Number(lastInteractionAt))&&timestamp-Number(lastInteractionAt)>=rule.trigger.idleMinutes*60_000)triggerKey=`${rule.id}:idle:${Number(lastInteractionAt)}:${rule.trigger.idleMinutes}`;
      else if(normalizedEvents.some(event=>event.type===type)){const event=normalizedEvents.find(item=>item.type===type);triggerKey=`${rule.id}:${type}:${event.id}`;}
      if(!triggerKey)continue;const result=this.#enqueue(rule,triggerKey,context,timestamp);changed=changed||result.changed;if(result.item)dispatches.push(result.item);
    }
    this.running=false;if(changed)this.#commit();return dispatches;
  }
}

export const DISPLAY_AUTOMATION_TRIGGERS=Object.freeze([
  Object.freeze({id:'time',label:'指定时间'}),
  Object.freeze({id:'date-time',label:'指定日期和时间'}),
  Object.freeze({id:'course-start',label:'课程开始'}),
  Object.freeze({id:'course-end',label:'课程结束'}),
  Object.freeze({id:'announcement-published',label:'公告更新'}),
  Object.freeze({id:'knowledge-updated',label:'知识内容更新'}),
  Object.freeze({id:'timer-ended',label:'课堂计时结束'}),
  Object.freeze({id:'network-online',label:'网络恢复'}),
  Object.freeze({id:'idle',label:'长时间无操作'})
]);
