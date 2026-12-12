const TRIGGERS = new Set(['time','date-time','course-start','course-end','announcement-published','knowledge-updated','network-online','timer-ended','idle']);
const ACTION_TYPES = new Set(['scene','app','notification','focus','timer']);
const DISPLAY_APP_IDS = new Set(['home','knowledge','information','courses','clock','whiteboard','media','timer','announcements']);
const MAX_RULES = 100;
const MAX_ACTIONS = 8;
const MAX_HISTORY = 100;
const MAX_DEDUPE_KEYS = 2000;
const MINUTE_MS = 60_000;

function clean(value,max=100){return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);}
function safeId(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(value);}
function validTime(value){return typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);}
function normalizeWeekdays(value){return [...new Set((Array.isArray(value)?value:[]).map(Number).filter(day=>Number.isInteger(day)&&day>=1&&day<=7))].sort((a,b)=>a-b);}

function normalizeActions(input,sceneId,sceneIds){
  const source=Array.isArray(input)?input:sceneId?[{type:'scene',sceneId}]:[];
  if(!source.length)throw new Error('自动化规则至少需要一个动作。');
  if(source.length>MAX_ACTIONS)throw new Error(`自动化规则最多包含 ${MAX_ACTIONS} 个动作。`);
  return source.map(action=>{
    if(!action||typeof action!=='object'||!ACTION_TYPES.has(action.type))throw new Error('自动化动作无效。');
    if(action.type==='scene'){
      const target=String(action.sceneId||'');
      if(!sceneIds.has(target))throw new Error('自动化目标场景无效。');
      return{type:'scene',sceneId:target};
    }
    if(action.type==='app'){
      const appId=String(action.appId||'');
      if(!DISPLAY_APP_IDS.has(appId))throw new Error('自动化目标应用无效。');
      return{type:'app',appId};
    }
    if(action.type==='notification'){
      const message=clean(action.message,180);if(!message)throw new Error('通知动作需要提醒内容。');
      return{type:'notification',title:clean(action.title,48)||'课堂提醒',message,level:action.level==='important'?'important':'info'};
    }
    if(action.type==='focus'){
      const next={type:'focus'};let changed=false;
      for(const key of ['doNotDisturb','teachingLocked','hideDock'])if(action[key]!==undefined){next[key]=action[key]===true;changed=true;}
      if(!changed)throw new Error('专注动作至少需要设置一个开关。');
      return next;
    }
    const seconds=Math.round(Number(action.seconds));
    if(!Number.isInteger(seconds)||seconds<10||seconds>86400)throw new Error('计时动作时长无效。');
    return{type:'timer',seconds,label:clean(action.label,32)||'自动化计时'};
  });
}

function normalizeConditions(input){
  const source=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  const appIds=[...new Set((Array.isArray(source.appIds)?source.appIds:[]).map(String).filter(id=>DISPLAY_APP_IDS.has(id)))];
  const mode=value=>value==='on'||value==='off'?value:'any';
  return{appIds,dnd:mode(source.dnd),teachingLocked:mode(source.teachingLocked),weekdays:normalizeWeekdays(source.weekdays)};
}

function normalizeRule(input,sceneIds){
  if(!input||typeof input!=='object'||!safeId(input.id)||!TRIGGERS.has(input.trigger?.type))return null;
  const type=input.trigger.type;
  if(type==='date-time'&&!/^\d{4}-\d{2}-\d{2}$/.test(String(input.trigger.date||'')))return null;
  let actions;try{actions=normalizeActions(input.actions,input.sceneId?String(input.sceneId):'',sceneIds);}catch{return null;}
  const sceneId=actions.find(action=>action.type==='scene')?.sceneId||'';
  const time=validTime(input.trigger.time)?input.trigger.time:'08:00';
  const weekdays=normalizeWeekdays(input.trigger.weekdays);
  const idleMinutes=Math.min(240,Math.max(5,Math.round(Number(input.trigger.idleMinutes)||15)));
  const priority=Math.min(9,Math.max(1,Math.round(Number(input.priority)||5)));
  return{id:input.id,name:clean(input.name,48)||'未命名规则',enabled:input.enabled===true,priority,sceneId,actions,conditions:normalizeConditions(input.conditions),trigger:{type,time,date:type==='date-time'?String(input.trigger.date):'',idleMinutes,weekdays:weekdays.length?weekdays:[1,2,3,4,5]},skipWhileWhiteboard:input.skipWhileWhiteboard!==false,skipWhileLocked:input.skipWhileLocked!==false,updatedAt:Number.isFinite(Number(input.updatedAt))?Number(input.updatedAt):0};
}
function localDateTime(now,timeZone){
  let parts;try{parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now);}catch{parts=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now);}
  const values=Object.fromEntries(parts.filter(item=>item.type!=='literal').map(item=>[item.type,item.value]));
  const weekdays={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7};
  return{date:`${values.year}-${values.month}-${values.day}`,hour:values.hour,minute:values.minute,weekday:weekdays[values.weekday]||1};
}
function timeOfDay(value){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value||'')))return -1;return Number(value.slice(0,2))*60+Number(value.slice(3,5));}
function conditionFailure(rule,context){
  const conditions=rule.conditions||{};
  if(conditions.weekdays?.length&&!conditions.weekdays.includes(context.weekday))return '今天不在规则的适用星期内。';
  if(conditions.appIds?.length&&!conditions.appIds.includes(context.activeApp))return `当前应用不在适用范围内（当前：${context.activeApp||'未知'}）。`;
  if(conditions.dnd==='on'&&!context.doNotDisturb)return '规则要求免打扰已开启。';
  if(conditions.dnd==='off'&&context.doNotDisturb)return '规则要求免打扰未开启。';
  if(conditions.teachingLocked==='on'&&!context.teachingLocked)return '规则要求教学锁定已开启。';
  if(conditions.teachingLocked==='off'&&context.teachingLocked)return '规则要求教学锁定未开启。';
  return '';
}
function primaryActions(rule){return(rule.actions||[]).filter(action=>action.type==='scene'||action.type==='app');}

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
    const statusMap={applied:'success',failed:'failed',skipped:'skipped',expired:'expired',cancelled:'cancelled',pending:'pending',received:'pending'};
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
  #enqueue(rule,triggerKey,context,now,reason=''){
    if(this.state.dedupeKeys.includes(triggerKey))return{item:null,changed:false};
    this.state.dedupeKeys.push(triggerKey);this.state.dedupeKeys=this.state.dedupeKeys.slice(-MAX_DEDUPE_KEYS);
    const executionId=`exec_${globalThis.crypto?.randomUUID?.().replaceAll('-','')||Math.random().toString(36).slice(2)}`;
    const item={executionId,ruleId:rule.id,ruleName:rule.name,sceneId:rule.sceneId,actions:structuredClone(rule.actions||[]),priority:rule.priority,trigger:rule.trigger.type,status:reason?'skipped':'pending',detail:reason||'等待本机执行',createdAt:now};
    this.state.history.unshift(item);this.state.history=this.state.history.slice(0,MAX_HISTORY);
    if(reason){item.finishedAt=now;return{item:null,changed:true};}
    return{item:structuredClone(item),changed:true};
  }
  preview(ruleId,{activeApp='home',doNotDisturb=false,teachingLocked=false,whiteboardActive=false,weekday=1}={}){
    const rule=this.get(ruleId);if(!rule)return null;
    const reason=conditionFailure(rule,{activeApp,doNotDisturb,teachingLocked,weekday})
      ||(rule.skipWhileWhiteboard&&whiteboardActive&&primaryActions(rule).length?'白板正在使用，执行时会被跳过。':'')
      ||(rule.skipWhileLocked&&teachingLocked&&primaryActions(rule).length?'教学锁定中，执行时会被跳过。':'');
    return{rule,conditionFailure:reason,actions:rule.actions,priority:rule.priority,wouldRun:!reason};
  }
  collectDue({now=new Date(this.now()),timeZone='Asia/Shanghai',courses=[],events=[],whiteboardActive=false,teachingLocked=false,doNotDisturb=false,activeApp='home',lastInteractionAt=Date.parse(now)}={}){
    if(this.running||this.state.paused)return[];const timestamp=now instanceof Date?now.getTime():Date.parse(now);if(!Number.isFinite(timestamp))return[];if(this.state.holdUntil>timestamp)return[];
    this.running=true;const local=localDateTime(new Date(timestamp),timeZone),minute=Number(local.hour)*60+Number(local.minute),dateKey=local.date,context={whiteboardActive:Boolean(whiteboardActive),teachingLocked:Boolean(teachingLocked),doNotDisturb:Boolean(doNotDisturb),activeApp,weekday:local.weekday},candidates=[];let changed=false;
    const normalizedEvents=(Array.isArray(events)?events:[]).filter(event=>event&&TRIGGERS.has(event.type)&&typeof event.id==='string'&&Number.isFinite(Number(event.occurredAt))&&timestamp-Number(event.occurredAt)>=-1000&&timestamp-Number(event.occurredAt)<=60_000);
    for(const rule of this.state.rules){if(!rule.enabled)continue;let triggerKey='';const type=rule.trigger.type;
      if(type==='time'&&rule.trigger.weekdays.includes(local.weekday)&&rule.trigger.time===`${local.hour}:${local.minute}`)triggerKey=`${rule.id}:time:${dateKey}:${rule.trigger.time}`;
      else if(type==='date-time'&&rule.trigger.date===dateKey&&rule.trigger.time===`${local.hour}:${local.minute}`)triggerKey=`${rule.id}:date-time:${dateKey}:${rule.trigger.time}`;
      else if((type==='course-start'||type==='course-end')&&Array.isArray(courses)){const field=type==='course-start'?'start_time':'end_time';const course=courses.find(item=>timeOfDay(item?.[field])===minute);if(course)triggerKey=`${rule.id}:${type}:${dateKey}:${clean(course.id||course.title||course[field],80)}:${course[field]}`;}
      else if(type==='idle'&&Number.isFinite(Number(lastInteractionAt))&&timestamp-Number(lastInteractionAt)>=rule.trigger.idleMinutes*60_000)triggerKey=`${rule.id}:idle:${Number(lastInteractionAt)}:${rule.trigger.idleMinutes}`;
      else if(normalizedEvents.some(event=>event.type===type)){const event=normalizedEvents.find(item=>item.type===type);triggerKey=`${rule.id}:${type}:${event.id}`;}
      if(!triggerKey)continue;
      const reason=conditionFailure(rule,context)
        ||(rule.skipWhileWhiteboard&&context.whiteboardActive&&primaryActions(rule).length?'白板正在使用，已跳过画面切换，避免打断书写。':'')
        ||(rule.skipWhileLocked&&context.teachingLocked&&primaryActions(rule).length?'教学锁定中，已跳过自动画面切换。':'');
      candidates.push({rule,triggerKey,reason});
    }
    candidates.sort((a,b)=>Number(b.rule.priority||5)-Number(a.rule.priority||5)||Number(a.rule.updatedAt||0)-Number(b.rule.updatedAt||0)||a.rule.id.localeCompare(b.rule.id));
    const claimed=new Set(),dispatches=[];
    for(const candidate of candidates){
      let reason=candidate.reason;
      const types=new Set((candidate.rule.actions||[]).map(action=>action.type));
      if(!reason&&(types.has('scene')||types.has('app'))){if(claimed.has('primary'))reason='同一时间已有更高优先级的自动化接管画面，本条被跳过。';else claimed.add('primary');}
      if(!reason&&types.has('timer')){if(claimed.has('timer'))reason='同一时间已有更高优先级的计时动作。';else claimed.add('timer');}
      if(!reason&&types.has('focus')){if(claimed.has('focus'))reason='同一时间已有更高优先级的专注设置。';else claimed.add('focus');}
      const result=this.#enqueue(candidate.rule,candidate.triggerKey,context,timestamp,reason);changed=changed||result.changed;if(result.item)dispatches.push(result.item);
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
