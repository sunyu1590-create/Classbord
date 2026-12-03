import { api, ApiError, getSession, login, logout, setTargetTerminalId } from './api.js';
import { state, updateState, readStored, writeStored } from './state.js';
import { routes, primaryTabs, navigate, parseLocation, back, featureGroups } from './routes.js';
import { renderRoute, rowAction, option, dateToday, statusLabel, weekdays, errorPage, loadingState, emptyState, pageHeading, section, chip, list, stat, field, icon, $, esc, attr, button, iconButton, formatDate, shortText } from './views.js';
import { openModal, closeModal, confirmAction, toast } from './components.js';

const primaryRouteNames = new Set(['overview','knowledge','display','features']);
let renderEpoch = 0;
let navigationListenerInstalled = false;
let searchTimer = 0;
let whiteboardSessionId = '';
let whiteboardRevision = 0;
let whiteboardDocument = null;
let whiteboardDrawing = null;
let whiteboardRenewTimer = 0;
let appStarted = false;

function readTheme() { return localStorage.getItem('classnote.admin-v2.theme') || 'system'; }
function applyTheme(mode = readTheme()) {
  const isDark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.dataset.themeMode = mode;
  localStorage.setItem('classnote.admin-v2.theme', mode);
}

function activeClassLabel() { return state.session?.active_class?.name || '默认班级'; }
function targetLabel() { return state.devices.find(item => item.terminal_id === state.targetId)?.terminal_name || '选择大屏'; }

function renderNavigation(route) {
  const sidebar = $('#desktop-sidebar');
  sidebar.innerHTML = `<div class="brand">classnote</div><nav class="sidebar-nav">${primaryTabs.filter(item=>item.id!=='create').map(item=>`<button class="sidebar-link" data-go="${attr(item.id==='more'?'features':item.id)}" aria-current="${route===item.id||route==='features'&&item.id==='more'?'page':'false'}">${icon(item.icon)}<span>${esc(item.label)}</span></button>`).join('')}<div class="sidebar-section-label">功能中心</div>${featureGroups.flatMap(group=>group.items.map(([id,label])=>`<button class="sidebar-link" data-go="${attr(id)}" aria-current="${route===id?'page':'false'}">${icon(routes[id]?.icon||'grid')}<span>${esc(label)}</span></button>`)).join('')}</nav><div class="sidebar-footer"><button class="sidebar-link" data-action="choose-class">${icon('users')}<span>${esc(activeClassLabel())}</span></button><button class="sidebar-link" data-action="logout">${icon('more')}<span>退出登录</span></button></div>`;
  const nav = $('#mobile-navigation');
  const level = routes[route]?.level || 'primary';
  nav.hidden = !primaryRouteNames.has(route);
  nav.dataset.style = localStorage.getItem('classnote.admin-v2.nav') || 'comfortable';
  nav.innerHTML = primaryTabs.map(item => item.id === 'create'
    ? `<button class="nav-button nav-button--create" data-action="quick-create" aria-label="快速创建">${icon(item.icon)}</button>`
    : `<button class="nav-button" data-go="${attr(item.id==='more'?'features':item.id)}" aria-label="${attr(item.label)}" title="${attr(item.label)}" aria-current="${route===item.id||route==='features'&&item.id==='more'?'page':'false'}">${icon(item.icon)}</button>`).join('');
  nav.hidden = !primaryRouteNames.has(route) || level !== 'primary';
}

function renderTopbar(route) {
  const title = routes[route]?.title || 'ClassNote';
  const secondary = !primaryRouteNames.has(route);
  const left = secondary ? `<button class="icon-button" data-action="back" aria-label="返回">${icon('back')}</button>` : `<button class="select-button topbar__class" data-action="choose-class" aria-label="切换班级">${icon('users')}<span class="select-button__text">${esc(activeClassLabel())}</span>${icon('down')}</button>`;
  let right = '';
  if (route === 'overview' || route === 'display') right = `<button class="select-button" data-action="choose-target" aria-label="选择目标终端">${icon('device')}<span class="select-button__text">${esc(targetLabel())}</span></button>`;
  else if (route === 'knowledge') right = `<button class="icon-button" data-action="open-search" aria-label="搜索知识库">${icon('search')}</button><button class="icon-button" data-action="new-entry" aria-label="新建知识点">${icon('plus')}</button>`;
  else if (route === 'devices') right = `<button class="icon-button" data-action="reload" aria-label="刷新">${icon('refresh')}</button><button class="icon-button" data-action="pair-device" aria-label="绑定终端">${icon('plus')}</button>`;
  else if (route === 'media') right = `<button class="icon-button" data-action="open-search" aria-label="搜索媒体">${icon('search')}</button><button class="icon-button" data-action="upload-media" aria-label="上传媒体">${icon('upload')}</button>`;
  else if (route === 'features' || route === 'settings') right = `<button class="icon-button" data-action="open-search" aria-label="搜索">${icon('search')}</button>`;
  else if (route === 'courses') right = `<button class="icon-button" data-action="new-course" aria-label="添加课程">${icon('plus')}</button>`;
  else if (route === 'tasks' || route === 'announcements') right = `<button class="icon-button" data-action="${route==='tasks'?'new-task':'new-announcement'}" aria-label="新建">${icon('plus')}</button>`;
  const themeIcon = document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon';
  right += `<button class="icon-button topbar-theme" data-action="cycle-theme" aria-label="切换主题">${icon(themeIcon)}</button>`;
  $('#topbar-root').innerHTML = `<div class="topbar glass"><div class="topbar__leading">${left}</div><div class="topbar__title" title="${attr(title)}">${esc(title)}</div><div class="topbar__trailing">${right}</div></div>`;
}

async function renderCurrent({ preserveScroll = false } = {}) {
  const epoch = ++renderEpoch;
  const activeElement = document.activeElement;
  const activeId = activeElement?.id || '';
  const selectionStart = typeof activeElement?.selectionStart === 'number' ? activeElement.selectionStart : null;
  const selectionEnd = typeof activeElement?.selectionEnd === 'number' ? activeElement.selectionEnd : null;
  const { route, params } = parseLocation();
  updateState({ route, query: params.q || '' });
  renderNavigation(route); renderTopbar(route);
  const root = $('#page-root');
  root.innerHTML = loadingState();
  try {
    const html = await renderRoute(route, params);
    if (epoch !== renderEpoch) return;
    root.innerHTML = html;
    renderTopbar(route);
    if (activeId) {
      const replacement = document.getElementById(activeId);
      if (replacement) {
        replacement.focus({preventScroll:true});
        if (selectionStart !== null && replacement.setSelectionRange) replacement.setSelectionRange(selectionStart,selectionEnd ?? selectionStart);
      }
    }
    if (!preserveScroll) {
      const saved = state.routeState.get(route)?.scroll;
      $('#content-scroll').scrollTop = Number.isFinite(saved) ? saved : 0;
    }
    if (route === 'whiteboard') { await enterWhiteboard(); }
    else if (whiteboardSessionId) void endWhiteboardSession();
    if (route === 'settings') { const theme = $('#theme-select'); if (theme) theme.value = readTheme(); }
  } catch (error) {
    if (epoch !== renderEpoch) return;
    root.innerHTML = errorPage(error);
  }
}

function renderLogin(message = '') {
  $('#app-shell').hidden = true;
  $('#auth-root').hidden = false;
  $('#auth-root').innerHTML = `<form id="login-form" class="auth-card"><div class="auth-brand">classnote</div><h1>登录管理端</h1><p>使用管理员密码继续管理班级与教室终端。</p><label class="field"><span>管理员密码</span><input type="password" name="password" autocomplete="current-password" required></label><div class="auth-error" id="auth-error">${esc(message)}</div><button class="button button--primary" type="submit">登录</button></form>`;
  $('#login-form input').focus({preventScroll:true});
}

async function activateSession(session) {
  state.session = session;
  state.classId = session.active_class_id || 'default';
  const remembered = readStored('target-terminal', '');
  state.targetId = typeof remembered === 'string' ? remembered : '';
  setTargetTerminalId(state.targetId);
  try {
    state.devices = await api('/api/admin/devices');
    if (state.targetId && !state.devices.some(device => device.terminal_id === state.targetId)) {
      state.targetId = '';
      setTargetTerminalId('');
      writeStored('target-terminal','');
    }
  } catch { state.devices = []; }
  $('#auth-root').hidden = true; $('#app-shell').hidden = false;
  if (!location.hash) history.replaceState({route:'overview'},'',`${location.pathname}${location.search}#/overview`);
  if (!navigationListenerInstalled) {
    navigationListenerInstalled = true;
    window.addEventListener('cn-navigate', () => void renderCurrent());
    window.addEventListener('popstate', () => void renderCurrent());
    window.addEventListener('hashchange', () => { if (!state.route) void renderCurrent(); });
    window.addEventListener('cn-auth-expired', () => { state.session = null; renderLogin('登录已过期，请重新登录。'); });
    window.addEventListener('cn-state-change', () => { if (state.session) { renderNavigation(state.route); renderTopbar(state.route); } });
  }
  await renderCurrent();
}

function formBody(fields) { return `<div class="form-grid">${fields.join('')}</div>`; }
function modalActions(primary='保存') { return `<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">${esc(primary)}</button>`; }
function openForm(title, fields, submit, primary='保存', wide=false) {
  void openModal({title,body:formBody(fields),actions:modalActions(primary),wide,label:title,onSubmit:async(form)=>{
    const data=Object.fromEntries(form.entries());
    for(const [key,value] of Object.entries(data)) if(form.getAll(key).length>1)data[key]=form.getAll(key);
    try { await submit(data,form); closeModal(true); } catch(error) { toast(error.message||'保存失败。','error',5000); }
  }});
}
function checked(form, name) { return Boolean(form.elements[name]?.checked); }
function selectedValues(form, name) { return [...form.querySelectorAll(`[name="${CSS.escape(name)}"]:checked`)].map(el=>el.value); }
function toIso(value) { if(!value)return ''; const date=new Date(value); return Number.isNaN(date.getTime())?'':date.toISOString(); }

async function openClassChooser() {
  let rows; try { rows=await api('/api/admin/classes'); state.classes=rows; } catch(error) { toast(error.message,'error'); return; }
  const body=`<div class="class-picker-list">${rows.filter(c=>c.status==='active').map(c=>`<button type="button" class="class-choice" data-class-choice="${attr(c.class_id)}" aria-current="${c.class_id===state.classId}"><span><strong>${esc(c.name)}</strong><small>${esc(c.class_code||'未设置编号')} · ${c.entry_count||0} 条知识 · ${c.online_count||0}/${c.terminal_count||0} 台在线</small></span>${c.class_id===state.classId?chip('当前','blue'):icon('chevron')}</button>`).join('')||'<p>没有可用班级。</p>'}</div>`;
  const modalRoot=$('#layer-root');
  void openModal({title:'切换班级',body,actions:`<button type="button" class="button" data-modal-close>完成</button>`,label:'选择班级'});
  const handler=async event=>{
    const choice=event.target.closest('[data-class-choice]'); if(!choice)return;
    modalRoot.removeEventListener('click',handler);
    const classId=choice.dataset.classChoice;
    try { await api('/api/admin/classes/active',{method:'PUT',body:{class_id:classId}}); const session=await getSession(); state.data.clear();state.classes=[];state.devices=[];state.targetId='';setTargetTerminalId('');closeModal(true); await activateSession(session); toast('已切换班级。'); }
    catch(error){toast(error.message,'error');}
  };
  modalRoot.addEventListener('click',handler);
}

async function chooseTarget() {
  let devices; try { devices=await api('/api/admin/devices'); state.devices=devices; } catch(error) { toast(error.message,'error'); return; }
  const body=`<div class="class-picker-list">${devices.map(d=>`<button type="button" class="class-choice" data-target-choice="${attr(d.terminal_id)}" aria-current="${d.terminal_id===state.targetId}"><span><strong>${esc(d.terminal_name||'教室大屏')}</strong><small>${statusLabel(d.online_state)} · ${esc(d.device_display?.mode||d.terminal?.mode||'展示状态未知')}${d.terminal?.resolution?` · ${esc(d.terminal.resolution)}`:''}</small></span>${d.terminal_id===state.targetId?chip('当前目标','blue'):icon('chevron')}</button>`).join('')||'<p>当前班级没有绑定终端。</p>'}</div>`;
  const root=$('#layer-root');
  void openModal({title:'选择目标终端',body,actions:`<button type="button" class="button" data-modal-close>完成</button>`,label:'选择目标终端'});
  const handler=async event=>{const item=event.target.closest('[data-target-choice]');if(!item)return;state.targetId=item.dataset.targetChoice;setTargetTerminalId(state.targetId);writeStored('target-terminal',state.targetId);root.removeEventListener('click',handler);closeModal(true);toast(`已选择 ${targetLabel()}。`,'success');await renderCurrent({preserveScroll:true});};
  root.addEventListener('click',handler);
}

function quickCreate() {
  const body=`<div class="quick-create-grid"><button class="quick-create-item" data-action="new-entry">${icon('fileEdit')}<span>知识点</span></button><button class="quick-create-item" data-action="new-task">${icon('task')}<span>学习任务</span></button><button class="quick-create-item" data-action="new-announcement">${icon('bell')}<span>班级公告</span></button><button class="quick-create-item" data-action="new-course">${icon('calendar')}<span>课程</span></button><button class="quick-create-item" data-action="upload-media">${icon('upload')}<span>媒体资源</span></button><button class="quick-create-item" data-action="new-plan">${icon('plan')}<span>展示计划</span></button></div>`;
  const root=$('#layer-root');
  void openModal({title:'快捷创建',body,actions:`<button type="button" class="button" data-modal-close>关闭</button>`,label:'快捷创建'});
  const handler=event=>{const trigger=event.target.closest('[data-action]');const action=trigger?.dataset.action;if(action&&['new-entry','new-task','new-announcement','new-course','upload-media','new-plan'].includes(action)){root.removeEventListener('click',handler);closeModal(null);queueMicrotask(()=>void handleAction(action,trigger));}};
  root.addEventListener('click',handler);
}

function newClass() {
  openForm('新建班级',[field('班级名称','name','',{required:true}),field('班级编号','class_code','',{placeholder:'可留空'}),field('备注','notes','',{type:'textarea',rows:3})],async d=>{await api('/api/admin/classes',{method:'POST',body:{name:d.name,class_code:d.class_code||'',notes:d.notes||''}});toast('班级已创建。');await renderCurrent({preserveScroll:true});});
}
function pairDevice() {
  openForm('绑定教室大屏',[field('配对码','pairing_code','',{required:true,placeholder:'输入大屏显示的配对码'}),field('终端名称','terminal_name','教室大屏',{required:true})],async d=>{const result=await api('/api/admin/devices/pair',{method:'POST',body:{pairing_code:d.pairing_code.trim(),terminal_name:d.terminal_name.trim()}});toast(`“${result.terminal_name||d.terminal_name}”已绑定，等待终端心跳。`);await renderCurrent({preserveScroll:true});});
}
function editClass(id) {
  const row=state.classes.find(x=>x.class_id===id); if(!row){void api('/api/admin/classes').then(items=>{state.classes=items;editClass(id);}).catch(e=>toast(e.message,'error'));return;}
  openForm('编辑班级',[field('班级名称','name',row.name,{required:true}),field('班级编号','class_code',row.class_code||''),field('备注','notes',row.notes||'',{type:'textarea',rows:3})],async d=>{await api(`/api/admin/classes/${encodeURIComponent(id)}`,{method:'PUT',body:d});toast('班级信息已保存。');await renderCurrent({preserveScroll:true});});
}

function newCourse(day = 1, course = null) {
  const id=course?.id||'';
  openForm(course?'编辑课程':'添加课程',[
    field('星期','weekday',course?.weekday||day,{type:'select',choices:weekdays.map((d,i)=>({value:i+1,label:`星期${d}`}))}),
    field('课程名称','title',course?.title||'',{required:true}),field('开始时间','start_time',course?.start_time||'08:00',{type:'time',required:true}),field('结束时间','end_time',course?.end_time||'08:45',{type:'time',required:true}),field('备注','notes',course?.notes||'',{type:'textarea',rows:2,full:true}),field('id','id',id,{type:'hidden'})
  ],async d=>{if(d.end_time<=d.start_time)throw new Error('结束时间必须晚于开始时间。');const body={weekday:Number(d.weekday),title:d.title,start_time:d.start_time,end_time:d.end_time,notes:d.notes||''};await api(id?`/api/admin/courses/${id}`:'/api/admin/courses',{method:id?'PUT':'POST',body});toast('课程已保存。');await renderCurrent({preserveScroll:true});});
}

function newTask(task=null) {
  const id=task?.id||'';
  openForm(task?'编辑学习任务':'新建学习任务',[
    field('标题','title',task?.title||'',{required:true}),field('截止日期','due_date',task?.due_date||'',{type:'date'}),
    field('内容','content',task?.content||'',{type:'textarea',rows:4,full:true}),
    field('优先级','priority',task?.priority||'normal',{type:'select',choices:[{value:'normal',label:'普通'},{value:'high',label:'较高'},{value:'urgent',label:'紧急'}]}),
    field('重复规则','repeat_rule',task?.repeat_rule||'none',{type:'select',choices:[{value:'none',label:'不重复'},{value:'daily',label:'每天'},{value:'weekdays',label:'工作日'},{value:'weekly',label:'每周'}]}),
    field('显示在综合信息','show_on_display',Boolean(task?.show_on_display),{type:'checkbox'}),field('置顶','pinned',Boolean(task?.pinned),{type:'checkbox'}),
    field('id','id',id,{type:'hidden'}),field('status','status',task?.status||'open',{type:'hidden'}),
  ],async d=>{const body={title:d.title,content:d.content||'',due_date:d.due_date||'',status:d.status||'open',show_on_display:checkedModal(d,'show_on_display'),priority:d.priority||'normal',pinned:checkedModal(d,'pinned'),repeat_rule:d.repeat_rule||'none'};await api(id?`/api/admin/tasks/${id}`:'/api/admin/tasks',{method:id?'PUT':'POST',body});toast(id?'任务已更新。':'任务已创建。');await renderCurrent({preserveScroll:true});});
}
function checkedModal(data,name){ return data[name] === 'on' || data[name] === true; }

function newAnnouncement(item=null) {
  const id=item?.id||'';
  openForm(item?'编辑班级公告':'新建班级公告',[
    field('标题','title',item?.title||'',{required:true}),field('发布方式','publish_mode',item?.status==='scheduled'?'scheduled':'immediate',{type:'select',choices:[{value:'immediate',label:'立即展示'},{value:'scheduled',label:'定时展示'},{value:'draft',label:'保存草稿'}]}),
    field('定时展示时间','scheduled_at',item?.scheduled_at?new Date(item.scheduled_at).toISOString().slice(0,16):'',{type:'datetime-local'}),
    field('有效期至','expires_at',item?.expires_at?new Date(item.expires_at).toISOString().slice(0,16):'',{type:'datetime-local'}),
    field('公告正文','content',item?.content||'',{type:'textarea',rows:5,full:true}),field('置顶','pinned',Boolean(item?.pinned),{type:'checkbox'}),
    field('大屏展示秒数（0 表示直到撤下/过期）','display_duration_seconds',item?.display_duration_seconds||0,{type:'number',min:0,max:86400}),field('首次展示提醒','reminder_enabled',item?.reminder_enabled!==false,{type:'checkbox'}),
    field('提醒时长（秒）','reminder_duration_seconds',item?.reminder_duration_seconds||3,{type:'number',min:1,max:15}),
  ],async d=>{const body={title:d.title,content:d.content||'',scheduled_at:d.publish_mode==='scheduled'?toIso(d.scheduled_at):'',expires_at:toIso(d.expires_at),pinned:checkedModal(d,'pinned'),display_duration_seconds:Number(d.display_duration_seconds||0),reminder_enabled:checkedModal(d,'reminder_enabled'),reminder_duration_seconds:Number(d.reminder_duration_seconds||3)};await api(id?`/api/admin/announcements/${id}`:'/api/admin/announcements',{method:id?'PUT':'POST',body});toast('公告已保存。');await renderCurrent({preserveScroll:true});},item?'保存修改':'保存公告',true);
}

function newPlan(plan=null) {
  const id=plan?.id||'';
  openForm(plan?'编辑展示计划':'新建展示计划',[
    field('计划名称','name',plan?.name||'',{required:true}),field('指定日期','plan_date',plan?.plan_date||'',{type:'date'}),
    field('开始时间','start_time',plan?.start_time||'08:00',{type:'time'}),field('结束时间','end_time',plan?.end_time||'18:00',{type:'time'}),
    field('星期（指定日期留空时选择）','weekdays','',{type:'select',choices:[{value:'',label:'选择星期'},...weekdays.map((d,i)=>({value:String(i+1),label:`星期${d}`}))]}),
    field('优先级','priority',plan?.priority||0,{type:'number',min:-100,max:100}),field('展示模式','mode',plan?.settings?.mode||'standard',{type:'select',choices:[['standard','知识展示'],['immersive','沉浸式'],['information','综合信息'],['desktop_clock','桌面时钟'],['media','媒体展示']].map(([value,label])=>({value,label}))}),
    field('启用','enabled',plan?.enabled!==false,{type:'checkbox'}),field('id','id',id,{type:'hidden'})
  ],async d=>{const weekdaysValue=d.plan_date?[]:[Number(d.weekdays)].filter(Boolean);if(!d.plan_date&&!weekdaysValue.length)throw new Error('请选择星期或指定日期。');const body={name:d.name,plan_date:d.plan_date||'',weekdays:weekdaysValue,start_time:d.start_time,end_time:d.end_time,priority:Number(d.priority||0),enabled:checkedModal(d,'enabled'),settings:{mode:d.mode}};await api(id?`/api/admin/display-plans/${id}`:'/api/admin/display-plans',{method:id?'PUT':'POST',body});toast('展示计划已保存。');await renderCurrent({preserveScroll:true});});
}

function newScenario(scenario=null) {
  const id=scenario?.id||'';const settings=scenario?.settings||{};
  openForm(scenario?'编辑教学场景':'新建教学场景',[field('场景名称','name',scenario?.name||'',{required:true}),field('展示模式','mode',settings.mode||'standard',{type:'select',choices:[['standard','知识展示'],['immersive','沉浸式教学'],['information','综合信息'],['desktop_clock','桌面时钟'],['media','媒体展示']].map(([value,label])=>({value,label}))}),field('大屏主题','theme',settings.theme||'dark',{type:'select',choices:[{value:'dark',label:'深色'},{value:'light',label:'浅色'},{value:'system',label:'跟随系统'}]}),field('大屏风格','display_style',settings.display_style||'classic',{type:'select',choices:[{value:'classic',label:'经典'},{value:'apple',label:'Apple 风格'}]})],async d=>{await api(id?`/api/admin/display-scenarios/${id}`:'/api/admin/display-scenarios',{method:id?'PUT':'POST',body:{name:d.name,settings:{...settings,mode:d.mode,theme:d.theme,display_style:d.display_style}}});toast('教学场景已保存。');await renderCurrent({preserveScroll:true});});
}

function createLayout() {
  openForm('新建综合信息布局',[field('布局名称','name','',{required:true}),field('布局结构','preset','main-aside',{type:'select',choices:[{value:'main-aside',label:'主栏 + 侧栏'},{value:'columns',label:'多栏'},{value:'single',label:'单栏'}]})],async d=>{await api('/api/admin/information-layouts',{method:'POST',body:{name:d.name,preset:d.preset,widgets:[]}});toast('布局已保存。');await renderCurrent({preserveScroll:true});});
}

function mediaChoiceRows(assets, selectedIds, orderMap = new Map()) {
  const selected = new Set(selectedIds.map(String));
  const nextOrder = Math.max(0,...orderMap.values()) + 1;
  return assets.length ? `<div class="media-edit-list">${assets.map((asset,index)=>{
    const checkedValue=selected.has(String(asset.id));
    const order=orderMap.get(String(asset.id)) ?? (nextOrder + index);
    return `<label class="media-edit-row"><input type="checkbox" name="media_ids" value="${attr(asset.id)}" ${checkedValue?'checked':''}><span class="media-edit-row__name"><strong>${esc(asset.filename)}</strong><small>${esc(asset.kind)} · ${Number(asset.bytes||0).toLocaleString('zh-CN')} B</small></span><span class="media-edit-row__order"><small>顺序</small><input type="number" min="1" max="500" name="position_${attr(asset.id)}" value="${Number(order)||1}" aria-label="${attr(asset.filename)}排序"></span></label>`;
  }).join('')}</div>` : `<p class="helper-text">当前班级还没有可加入的媒体资源。</p>`;
}

function editMediaCollection(id) {
  const data=state.data.get('media'); if(!data) return;
  const collection=data.collections.find(item=>String(item.id)===String(id)); if(!collection) return;
  const assets=data.assets||[];
  const current=(collection.items||[]).map(item=>String(item.media_id));
  const order=new Map((collection.items||[]).map((item,index)=>[String(item.media_id),index+1]));
  openModal({title:'编辑媒体合集',body:`<label class="field"><span>合集名称</span><input name="name" required maxlength="100" value="${attr(collection.name)}"></label><label class="field"><span>说明</span><textarea name="description" rows="2" maxlength="1000">${esc(collection.description||'')}</textarea></label><div class="field"><span>合集资源 · ${assets.length} 项可选</span>${mediaChoiceRows(assets,current,order)}</div>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">保存合集</button>`,wide:true,onSubmit:async(form)=>{
    const ids=form.getAll('media_ids');
    if(ids.length>500)throw new Error('一个媒体合集最多包含 500 项。');
    ids.sort((a,b)=>(Number(form.get(`position_${a}`))||9999)-(Number(form.get(`position_${b}`))||9999));
    await api(`/api/admin/media/collections/${encodeURIComponent(id)}`,{method:'PUT',body:{name:String(form.get('name')||'').trim(),description:String(form.get('description')||'').trim(),items:ids}});
    closeModal(true);toast(`合集已保存，包含 ${ids.length} 项资源。`);await renderCurrent({preserveScroll:true});
  }});
}

function editMediaPlaylist(id) {
  const data=state.data.get('media'); if(!data) return;
  const playlist=data.playlists.find(item=>String(item.id)===String(id)); if(!playlist) return;
  const assets=data.assets||[];
  const items=playlist.items||[];
  const selected=items.map(item=>String(item.media_id));
  const order=new Map(items.map((item,index)=>[String(item.media_id),Number(item.position)+1||index+1]));
  const modes=[['manual','手动'],['sequence','顺序播放'],['loop','循环'],['single-loop','单项循环'],['shuffle','随机播放'],['stop','播放结束后停止'],['restore','结束后恢复原模式']];
  openModal({title:'编辑播放列表',body:`<label class="field"><span>列表名称</span><input name="name" required maxlength="100" value="${attr(playlist.name)}"></label><label class="field"><span>播放规则</span><select name="playback_mode">${modes.map(([value,label])=>option(value,label,playlist.playback_mode)).join('')}</select></label><div class="field"><span>资源与顺序 · ${assets.length} 项可选</span>${mediaChoiceRows(assets,selected,order)}</div><p class="helper-text">勾选资源后设置顺序编号；播放队列独立保存，不会因为编辑而投放。</p>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">保存播放列表</button>`,wide:true,onSubmit:async(form)=>{
    const ids=form.getAll('media_ids');
    if(ids.length>500)throw new Error('一个播放列表最多包含 500 项。');
    ids.sort((a,b)=>(Number(form.get(`position_${a}`))||9999)-(Number(form.get(`position_${b}`))||9999));
    const previous=new Map(items.map(item=>[String(item.media_id),item]));
    const nextItems=ids.map(mediaId=>{const old=previous.get(String(mediaId));return{media_id:mediaId,duration_seconds:Number(old?.duration_seconds)||12,fit:old?.fit==='cover'?'cover':'contain',pdf_auto_page_seconds:old?.pdf_auto_page_seconds??null,video_end_behavior:old?.video_end_behavior||'next'};});
    await api(`/api/admin/media/playlists/${encodeURIComponent(id)}`,{method:'PUT',body:{name:String(form.get('name')||'').trim(),playback_mode:String(form.get('playback_mode')||'manual'),items:nextItems}});
    closeModal(true);toast(`播放列表已保存，包含 ${ids.length} 项资源。`);await renderCurrent({preserveScroll:true});
  }});
}

async function manageKnowledgeTaxonomy() {
  const metadata=await api('/api/admin/knowledge/metadata');
  state.data.set('knowledge-metadata',metadata);
  const subjects=(metadata.subjects||[]).map(item=>`<div class="setting-row"><div><strong>${esc(item.name)}</strong><small>学科 · 排序 ${Number(item.sort_order)||0}</small></div><span>${rowAction('编辑','edit-subject',item.id)}${rowAction('删除','delete-subject',item.id,'danger')}</span></div>`).join('')||'<p class="helper-text">暂无自定义学科。</p>';
  const tags=(metadata.tags||[]).map(item=>`<div class="setting-row"><div><strong>${esc(item.name)}</strong><small>标签 · ${esc(item.color||'默认颜色')}</small></div><span>${rowAction('编辑','edit-tag',item.id)}${rowAction('删除','delete-tag',item.id,'danger')}</span></div>`).join('')||'<p class="helper-text">暂无标签。</p>';
  openModal({title:'学科与标签',body:`<section class="section"><div class="section-heading"><h2>学科</h2>${button('新增学科','new-subject','quiet','plus')}</div><div class="settings-list">${subjects}</div></section><section class="section"><div class="section-heading"><h2>标签</h2>${button('新增标签','new-tag','quiet','plus')}</div><div class="settings-list">${tags}</div></section>`,actions:`<button type="button" class="button" data-modal-close>完成</button>`,wide:true});
}

function currentBoardPage() { return whiteboardDocument?.pages?.find(p=>p.id===whiteboardDocument.active_page_id)||whiteboardDocument?.pages?.[0]||null; }
function drawBoardStroke(ctx, stroke, width, height) {
  const points=stroke.points||[];if(!points.length)return;
  ctx.save();ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle=stroke.color||'#111111';ctx.fillStyle=stroke.color||'#111111';ctx.lineWidth=Math.max(1,Number(stroke.width)||4);ctx.lineCap='round';ctx.lineJoin='round';
  if(points.length===1){ctx.beginPath();ctx.arc(points[0].x*width,points[0].y*height,Math.max(1,ctx.lineWidth/2),0,Math.PI*2);ctx.fill();}
  else {ctx.beginPath();ctx.moveTo(points[0].x*width,points[0].y*height);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x*width,points[i].y*height);ctx.stroke();}
  ctx.restore();
}
function paintBoard() {
  const canvas=$('#whiteboard-canvas');if(!canvas||!whiteboardDocument)return;
  const rect=canvas.getBoundingClientRect();if(rect.width<2||rect.height<2)return;
  const ratio=Math.min(2,window.devicePixelRatio||1),w=Math.round(rect.width*ratio),h=Math.round(rect.height*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);
  const page=currentBoardPage();const backgrounds={white:'#FFFFFF',warm:'#F6F0E5',gray:'#ECEDEF',green:'#E5EFE3',graphite:'#242426',blue:'#E7EFF8',custom:page?.background_color||'#FFFFFF',grid:'#FFFFFF',lined:'#FFFFFF',dot:'#FFFFFF'};const background=backgrounds[page?.background]||'#FFFFFF';ctx.fillStyle=background;ctx.fillRect(0,0,rect.width,rect.height);
  if(page?.background==='grid'||page?.background==='lined'||page?.background==='dot'){
    ctx.save();ctx.strokeStyle='rgba(80,100,130,.14)';ctx.fillStyle='rgba(80,100,130,.22)';ctx.lineWidth=1;
    if(page.background==='lined'){for(let y=32;y<rect.height;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(rect.width,y);ctx.stroke();}}
    else if(page.background==='dot'){for(let y=16;y<rect.height;y+=24)for(let x=16;x<rect.width;x+=24){ctx.beginPath();ctx.arc(x,y,1,0,Math.PI*2);ctx.fill();}}
    else {for(let y=20;y<rect.height;y+=24){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(rect.width,y);ctx.stroke();}for(let x=20;x<rect.width;x+=24){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,rect.height);ctx.stroke();}}
    ctx.restore();
  }
  for(const stroke of page?.strokes||[])drawBoardStroke(ctx,stroke,rect.width,rect.height);
  if(whiteboardDrawing)drawBoardStroke(ctx,whiteboardDrawing,rect.width,rect.height);
}
function attachBoardInput() {
  const canvas=$('#whiteboard-canvas');if(!canvas)return;
  const pointerPoint=event=>{const rect=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height)),...(event.pressure>0?{p:Math.max(0,Math.min(1,event.pressure))}:{})};};
  canvas.addEventListener('pointerdown',event=>{if(!whiteboardSessionId||!['REMOTE_ACTIVE'].includes(state.data.get('whiteboard')?.ownership?.state)){toast('当前终端不能接收远程书写。','error');return;}event.preventDefault();canvas.setPointerCapture(event.pointerId);const point=pointerPoint(event);whiteboardDrawing={tool:$('#whiteboard-tool')?.value||'ballpoint',color:$('#whiteboard-color')?.value||'#111111',width:Number($('#whiteboard-width')?.value)||4,points:[point],pointerId:event.pointerId};paintBoard();});
  canvas.addEventListener('pointermove',event=>{if(!whiteboardDrawing||event.pointerId!==whiteboardDrawing.pointerId)return;const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;event.preventDefault();const point=pointerPoint(event),previous=whiteboardDrawing.points.at(-1);whiteboardDrawing.points.push(point);if(whiteboardDrawing.points.length>2000)whiteboardDrawing.points=whiteboardDrawing.points.filter((_,i)=>i%2===0);const ctx=canvas.getContext('2d');ctx.save();ctx.globalCompositeOperation=whiteboardDrawing.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle=whiteboardDrawing.color;ctx.fillStyle=whiteboardDrawing.color;ctx.lineWidth=whiteboardDrawing.width;ctx.lineCap='round';ctx.lineJoin='round';if(previous){ctx.beginPath();ctx.moveTo(previous.x*rect.width,previous.y*rect.height);ctx.lineTo(point.x*rect.width,point.y*rect.height);ctx.stroke();}else{ctx.beginPath();ctx.arc(point.x*rect.width,point.y*rect.height,whiteboardDrawing.width/2,0,Math.PI*2);ctx.fill();}ctx.restore();});
  const finish=async event=>{if(!whiteboardDrawing)return;if(event?.pointerId!=null&&whiteboardDrawing.pointerId!=null&&event.pointerId!==whiteboardDrawing.pointerId)return;const stroke=whiteboardDrawing;whiteboardDrawing=null;paintBoard();try{await whiteboardOperation('push',{stroke});}catch(error){toast(`笔迹未能同步：${error.message}`,'error',5000);}};
  canvas.addEventListener('pointerup',event=>void finish(event));canvas.addEventListener('pointercancel',event=>void finish(event));canvas.addEventListener('lostpointercapture',event=>{if(whiteboardDrawing)void finish(event);});
  const resize=new ResizeObserver(()=>paintBoard());resize.observe(canvas);
}

async function enterWhiteboard() {
  const canvas=$('#whiteboard-canvas');if(!canvas)return;
  const saved=state.data.get('whiteboard')||{};whiteboardDocument=saved.document||null;whiteboardRevision=Number(saved.revision)||0;paintBoard();attachBoardInput();
  if(!state.targetId){canvas.dataset.readonly='true';toast('先选择一台在线大屏，才能开始远程白板。','info');return;}
  const key=`classnote.admin-v2.whiteboard.${state.classId}.${state.targetId}`;
  try {
    const stored=sessionStorage.getItem(key)||'';
    const result=await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin',...(stored?{session_id:stored}:{})}});
    whiteboardSessionId=result.session_id;sessionStorage.setItem(key,whiteboardSessionId);
    if(result.document){whiteboardDocument=result.document;whiteboardRevision=Number(result.revision)||0;const info=state.data.get('whiteboard')||{};state.data.set('whiteboard',{...info,document:whiteboardDocument,revision:whiteboardRevision,ownership:{state:'REMOTE_ACTIVE',remote_active:true}});paintBoard();}
    window.clearInterval(whiteboardRenewTimer);whiteboardRenewTimer=window.setInterval(async()=>{if(!whiteboardSessionId)return;try{await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'renew',session_id:whiteboardSessionId}});}catch(error){toast(`白板连接中断：${error.message}`,'error',5000);whiteboardSessionId='';window.clearInterval(whiteboardRenewTimer);}},10000);
  } catch(error) { canvas.dataset.readonly='true';const host=canvas.closest('.whiteboard-canvas-wrap');if(host)host.dataset.error=error.message;toast(error.message,'error',5000); }
}

async function endWhiteboardSession() {
  window.clearInterval(whiteboardRenewTimer);whiteboardRenewTimer=0;
  const id=whiteboardSessionId;whiteboardSessionId='';
  if(!id)return;
  const key=`classnote.admin-v2.whiteboard.${state.classId}.${state.targetId}`;try{sessionStorage.removeItem(key);}catch{}
  try{await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:id}});}catch{}
}

async function whiteboardOperation(action,extra={}) {
  if(!whiteboardSessionId)throw new Error('远程白板会话尚未建立。');
  const result=await api('/api/admin/whiteboard',{method:'POST',body:{action,operation_id:`op_${crypto.randomUUID().replaceAll('-','')}`,base_revision:whiteboardRevision,session_id:whiteboardSessionId,...extra}});
  whiteboardDocument=result.document;whiteboardRevision=Number(result.revision)||whiteboardRevision;
  const current=state.data.get('whiteboard')||{};state.data.set('whiteboard',{...current,document:whiteboardDocument,revision:whiteboardRevision});
  const pageSelect=$('#whiteboard-page');if(pageSelect)pageSelect.innerHTML=(whiteboardDocument.pages||[]).map((p,i)=>option(p.id,`${i+1}. ${p.name}`,whiteboardDocument.active_page_id)).join('');
  paintBoard();return result;
}

function bindGlobalEvents() {
  if(appStarted)return;appStarted=true;
  document.addEventListener('click',event=>{
    const go=event.target.closest('[data-go]');
    if(go){event.preventDefault();if(go.closest('#layer-root'))closeModal(null);navigate(go.dataset.go);return;}
    const format=event.target.closest('[data-format]');
    if(format){event.preventDefault();applyEditorFormat(format.dataset.format);return;}
    const trigger=event.target.closest('[data-action]');if(!trigger)return;
    event.preventDefault();if(trigger.closest('#layer-root'))closeModal(null);
    void handleAction(trigger.dataset.action,trigger);
  });
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(form.id==='login-form'){event.preventDefault();const password=new FormData(form).get('password');const submit=form.querySelector('button[type="submit"]');submit.disabled=true;void login(password).then(activateSession).catch(error=>{const target=$('#auth-error');if(target)target.textContent=error.message;submit.disabled=false;});return;}
    if(form.id==='knowledge-form'){event.preventDefault();void doKnowledgePublish(form).catch(error=>toast(error.message,'error',5000));return;}
    if(form.id==='display-settings-form'){event.preventDefault();const data=new FormData(form),current=state.data.get('display-settings')||{};void saveDisplayPatch({theme:data.get('theme'),title_size:Number(data.get('title_size')),body_size:Number(data.get('body_size')),page_interval:Number(data.get('page_interval')),show_clock:data.has('show_clock'),auto_page_turn:data.has('auto_page_turn')});return;}
    if(form.id==='timer-form'){event.preventDefault();const data=new FormData(form),seconds=Math.max(30,Number(data.get('duration_minutes')||45)*60);void api('/api/admin/display/timer',{method:'POST',body:{action:'start',timer_type:data.get('timer_type'),display_mode:data.get('timer_display_mode'),title:data.get('timer_title')||'',duration_seconds:seconds}}).then(result=>{toast(result.command?'计时命令已提交，等待目标终端回执。':'计时配置已保存到班级默认设置。','info');return renderCurrent({preserveScroll:true});}).catch(error=>toast(error.message,'error'));return;}
  });
  document.addEventListener('change',event=>{
    const target=event.target;
    if(target.id==='editor-media-file'){
      const file=target.files?.[0];target.value='';
      if(file)void uploadEditorMedia(file);
      return;
    }
    if(target.id==='theme-select'){applyTheme(target.value);return;}
    if(target.id==='nav-style-select'){localStorage.setItem('classnote.admin-v2.nav',target.value);$('#mobile-navigation').dataset.style=target.value;return;}
    if(target.id==='whiteboard-page'){void whiteboardOperation('page_select',{page_id:target.value}).catch(error=>toast(error.message,'error'));return;}
    if(target.id==='whiteboard-background'){void whiteboardOperation('background',{background:target.value,page_id:whiteboardDocument?.active_page_id}).catch(error=>toast(error.message,'error'));return;}
    if(target.id==='knowledge-subject'||target.id==='knowledge-sort'){const params=parseLocation().params;navigate('knowledge',{...params,subject_id:$('#knowledge-subject')?.value||'',sort:$('#knowledge-sort')?.value||'updated',offset:''},{replace:true});return;}
    if(target.id==='media-tab-select'){navigate('media',{tab:target.value});return;}
  });
  document.addEventListener('input',event=>{
    const target=event.target;
    if(target.id==='knowledge-query'){
      window.clearTimeout(searchTimer);searchTimer=window.setTimeout(()=>{const params=parseLocation().params;navigate('knowledge',{...params,q:target.value,offset:''},{replace:true});},280);return;
    }
    if(target.id==='global-query'){
      window.clearTimeout(searchTimer);searchTimer=window.setTimeout(()=>navigate('search',{q:target.value},{replace:true}),320);return;
    }
    if(target.id==='feature-query'){
      const query=target.value.trim().toLocaleLowerCase();document.querySelectorAll('.feature-tile').forEach(tile=>{tile.hidden=query&&!tile.dataset.search.toLocaleLowerCase().includes(query);});return;
    }
    if(target.id==='device-query'){
      const query=target.value.trim().toLocaleLowerCase();document.querySelectorAll('.list-row[data-row-id]').forEach(row=>{row.hidden=query&&!row.textContent.toLocaleLowerCase().includes(query);});return;
    }
  });
  document.addEventListener('pointerdown',event=>{if(event.target.closest('#whiteboard-canvas'))event.preventDefault();},{passive:false});
  document.addEventListener('pointerdown',event=>{if(event.target.closest('.editor-tools [data-format]'))event.preventDefault();});
  document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();navigate('search');setTimeout(()=>$('#global-query')?.focus(),50);}});
  const content=$('#content-scroll');content?.addEventListener('scroll',()=>{if(state.route)state.routeState.set(state.route,{scroll:content.scrollTop,query:state.query});},{passive:true});
}

async function start() {
  applyTheme();bindGlobalEvents();
  try { const session=await getSession(); await activateSession(session); }
  catch(error) { if(error.status===401)renderLogin(''); else {renderLogin(`连接服务失败：${error.message}`);const card=$('#login-form');if(card){const button=card.querySelector('button');button.textContent='重试连接';button.type='button';button.addEventListener('click',()=>void start(),{once:true});}} }
}

window.addEventListener('storage',event=>{if(event.key==='classnote.admin-v2.theme')applyTheme(event.newValue||'system');});
void start();

async function saveDisplayPatch(patch, message='展示设置已保存；在线终端将返回执行状态。') {
  const current=state.data.get('display-settings')||{};
  try {
    const result=await api('/api/admin/display/settings',{method:'PUT',body:{settings:{...current,...patch}}});
    state.data.set('display-settings',result.settings||{...current,...patch});
    toast(result.command?message:'默认设置已保存；未选择终端，本次没有下发命令。','success');
    await renderCurrent({preserveScroll:true});
  } catch(error) { toast(error.message,'error',5000); }
}

function batchDisplayStyle(style) {
  if(!['classic','apple'].includes(style)){toast('大屏风格选项无效。','error');return;}
  const loadDevices=state.devices.length?Promise.resolve(state.devices):api('/api/admin/devices');
  void loadDevices.then(devices=>{
    state.devices=devices;
    if(!devices.length){toast('当前班级没有可应用风格的终端。','error');return;}
    const body=`<p class="helper-text">逐台保存 ${style==='apple'?'Apple':'经典'} 风格配置。在线终端收到真实控制命令；离线终端仅保存配置，重新连接后才会应用。</p><div class="class-picker-list">${devices.map(device=>`<label class="class-choice"><span><strong>${esc(device.terminal_name||'教室大屏')}</strong><small>${statusLabel(device.online_state)}${device.terminal?.resolution?` · ${esc(device.terminal.resolution)}`:''}</small></span><input type="checkbox" name="terminal_ids" value="${attr(device.terminal_id)}" ${device.online_state==='online'?'checked':''}></label>`).join('')}</div>`;
    openModal({title:`批量应用${style==='apple'?' Apple':'经典'}风格`,body,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">保存到所选终端</button>`,wide:true,onSubmit:async(form)=>{
      const ids=form.getAll('terminal_ids');
      if(!ids.length)throw new Error('至少选择一台终端。');
      const byId=new Map(devices.map(device=>[device.terminal_id,device]));
      const succeeded=[],failed=[];
      for(const terminalId of ids){
        const device=byId.get(terminalId); if(!device){failed.push({name:terminalId,message:'目标不属于当前班级'});continue;}
        const headers={'X-ClassNote-Target-Terminal':terminalId};
        try {
          const previous=await api('/api/admin/display/settings',{headers});
          await api('/api/admin/display/settings',{method:'PUT',headers,body:{settings:{...(previous.settings||{}),display_style:style}}});
          succeeded.push({name:device.terminal_name||'教室大屏',online:device.online_state==='online'});
        } catch(error) { failed.push({name:device.terminal_name||'教室大屏',message:error.message}); }
      }
      closeModal(true);
      await renderCurrent({preserveScroll:true});
      const results=[...succeeded.map(item=>`<div class="setting-row"><div><strong>${esc(item.name)}</strong><small>${item.online?'已保存并提交在线终端，执行仍需终端回执。':'已保存离线终端配置；需重新连接后应用。'}</small></div>${chip(item.online?'已提交':'已暂存',item.online?'blue':'orange')}</div>`),...failed.map(item=>`<div class="setting-row"><div><strong>${esc(item.name)}</strong><small>${esc(item.message)}</small></div>${chip('失败','red')}</div>`)].join('');
      void openModal({title:`批量结果 · ${succeeded.length}/${ids.length}`,body:results||'<p>没有成功保存的终端配置。</p>',actions:`<button type="button" class="button" data-modal-close>完成</button>`,wide:true,label:'批量应用结果'});
    }});
  }).catch(error=>toast(error.message,'error',5000));
}

async function doKnowledgePublish(form) {
  const data=new FormData(form);
  const body={date:data.get('date'),title:String(data.get('title')||'').trim(),content:String(data.get('content')||''),subject_id:data.get('subject_id')||'',tag_ids:data.getAll('tag_ids')};
  const id=data.get('id');
  if(!body.title)throw new Error('请输入知识点标题。');
  const scheduledId=data.get('scheduled_id');
  if(scheduledId){const existing=state.data.get('editing-entry');if(!existing?.publish_at)throw new Error('原定时发布时间不可用，请返回列表重新打开。');body.publish_at=existing.publish_at;await api(`/api/admin/scheduled/${encodeURIComponent(scheduledId)}`,{method:'PUT',body});toast('定时知识点已更新。');navigate('scheduled');return;}
  const result=await api(id?`/api/admin/entries/${encodeURIComponent(id)}`:'/api/admin/entries',{method:id?'PUT':'POST',body});
  const draftDate=data.get('draft_date');
  if(draftDate){
    try{await api(`/api/admin/drafts/${encodeURIComponent(draftDate)}`,{method:'DELETE'});}
    catch(error){toast(`知识点已发布，但草稿清理失败：${error.message}`,'error',6000);}
  }
  toast(id?'知识点已保存。':'知识点已发布。');
  navigate('knowledge');
  return result;
}

function applyEditorFormat(type) {
  const textarea=$('#knowledge-content');if(!textarea)return;
  const start=textarea.selectionStart,end=textarea.selectionEnd,value=textarea.value,selected=value.slice(start,end);
  const wrappers={bold:['**','**','粗体'],italic:['*','*','斜体'],code:['`','`','代码'],link:['[','](https://)','链接文字']};
  if(wrappers[type]){
    const [before,after,fallback]=wrappers[type];
    textarea.setRangeText(`${before}${selected||fallback}${after}`,start,end,'select');
    if(type==='link')textarea.setSelectionRange(start+1,start+1+(selected||fallback).length);
  }else if(type==='heading')textarea.setRangeText(`## ${selected||'标题'}`,start,end,'select');
  else if(type==='quote')textarea.setRangeText(selected.split('\n').map(line=>`> ${line}`).join('\n'),start,end,'select');
  else if(type==='ul'||type==='ol')textarea.setRangeText((selected||'列表项').split('\n').map((line,index)=>`${type==='ol'?`${index+1}.`:'-'} ${line}`).join('\n'),start,end,'select');
  textarea.focus();textarea.dispatchEvent(new Event('input',{bubbles:true}));
}

function renderMarkdownPreview() {
  const form=$('#knowledge-form'), host=$('#layer-root .markdown-preview');if(!form||!host)return;
  const source=String(new FormData(form).get('content')||'');
  if(typeof window.createClassNoteMarkdown!=='function'){
    host.textContent='Markdown 预览资源暂不可用。请检查本地 Markdown 与公式资源。';return;
  }
  const template=document.createElement('template');
  template.innerHTML=window.createClassNoteMarkdown().render(source);
  for(const link of template.content.querySelectorAll('a[href]')){
    let url;
    try{url=new URL(link.getAttribute('href'),location.origin);}catch{continue;}
    if(url.origin!==location.origin)continue;
    const match=url.pathname.match(/^\/api\/media\/(video|pdf)\/([A-Za-z0-9_-]{20,80})$/);
    if(!match)continue;
    const [,kind]=match;
    const media=document.createElement(kind==='video'?'video':'iframe');
    media.src=url.pathname;media.setAttribute('title',link.textContent||`${kind} 附件`);
    if(kind==='video'){media.controls=true;media.preload='metadata';}
    else {media.loading='lazy';media.referrerPolicy='same-origin';media.setAttribute('allow','fullscreen');}
    const wrapper=document.createElement('figure');wrapper.append(media);
    const caption=document.createElement('figcaption');caption.textContent=link.textContent||`${kind} 附件`;wrapper.append(caption);
    link.replaceWith(wrapper);
  }
  host.replaceChildren(template.content.cloneNode(true));
  host.querySelectorAll('img').forEach(image=>{image.loading='lazy';image.referrerPolicy='same-origin';});
}

function previewEditorEntry() {
  const form=$('#knowledge-form');if(!form)return;
  const data=new FormData(form),title=String(data.get('title')||'').trim()||'未命名知识点',date=String(data.get('date')||'');
  openModal({title:'知识点预览',body:`<div class="surface surface-pad"><div class="inline-meta"><span>${esc(date||'未设置日期')}</span><span>${esc(form.elements.subject_id?.selectedOptions?.[0]?.textContent||'未分类')}</span></div><h2 id="editor-preview-title">${esc(title)}</h2><div class="markdown-preview"></div></div>`,actions:`<button type="button" class="button" data-modal-close>返回编辑</button>`,wide:true,label:'知识点内容预览'});
  renderMarkdownPreview();
}

async function uploadEditorMedia(file) {
  const status=$('#editor-media-status'),extension=file.name.split('.').pop()?.toLowerCase()||'';
  const contentType=file.type||({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf'}[extension]||'');
  const kind=contentType.startsWith('image/')?'image':contentType.startsWith('video/')?'video':contentType==='application/pdf'?'pdf':'';
  const allowed={image:['image/png','image/jpeg','image/gif','image/webp'],video:['video/mp4','video/webm'],pdf:['application/pdf']};
  if(!kind||!allowed[kind].includes(contentType)){toast('仅支持 PNG、JPEG、GIF、WebP、MP4、WebM 和 PDF。','error');return;}
  const maxBytes=kind==='image'?10*1024*1024:50*1024*1024;
  if(file.size>maxBytes){toast(`${kind==='image'?'图片':'视频或 PDF'}不得超过 ${kind==='image'?'10':'50'} MB。`,'error');return;}
  const textarea=$('#knowledge-content');if(!textarea)return;
  if(status)status.textContent=`正在上传 ${file.name}…`;
  try{
    const media=await api('/api/admin/media',{method:'POST',headers:{'Content-Type':contentType,'X-Filename':encodeURIComponent(file.name)},body:file,timeoutMs:5*60*1000});
    const label=file.name.replace(/[\[\]\\]/g,'').slice(0,80)||(kind==='image'?'图片':kind==='pdf'?'PDF 文档':'视频');
    const syntax=kind==='image'?`![${label}](${media.url})`:`[${label}](${media.url})`;
    const prefix=textarea.value&&!textarea.value.endsWith('\n')?'\n':'';
    textarea.setRangeText(`${prefix}${syntax}\n`,textarea.selectionStart,textarea.selectionEnd,'end');
    textarea.focus();textarea.dispatchEvent(new Event('input',{bubbles:true}));
    if(status)status.textContent='附件已保存并插入正文；不会自动投放到大屏。';
    toast('附件已上传并插入正文。');
  }catch(error){if(status)status.textContent=`上传失败：${error.message}`;toast(error.message,'error',5000);}
}

async function saveDraftFromEditor() {
  const form=$('#knowledge-form'); if(!form)return;
  const data=new FormData(form); const date=String(data.get('date')||'');
  if(!date){toast('请先选择记录日期。','error');return;}
  try { await api(`/api/admin/drafts/${encodeURIComponent(date)}`,{method:'PUT',body:{title:String(data.get('title')||''),content:String(data.get('content')||''),subject_id:data.get('subject_id')||'',tag_ids:data.getAll('tag_ids')}}); toast('草稿已保存。'); }
  catch(error){toast(error.message,'error',5000);}
}

function scheduleEditorEntry() {
  const form=$('#knowledge-form');if(!form)return;
  const content=new FormData(form);
  const scheduledId=content.get('scheduled_id');const existing=state.data.get('editing-entry');
  openForm('设置定时发布',[field('发布时间','publish_at',scheduledId&&existing?.publish_at?new Date(existing.publish_at).toISOString().slice(0,16):'',{type:'datetime-local',required:true}),field('记录日期','date',content.get('date')||dateToday(),{type:'hidden'})],async data=>{
    const publishAt=toIso(data.publish_at);if(!publishAt||Date.parse(publishAt)<=Date.now())throw new Error('请选择未来的发布时间。');
    const body={date:String(content.get('date')||''),title:String(content.get('title')||'').trim(),content:String(content.get('content')||''),subject_id:content.get('subject_id')||'',tag_ids:content.getAll('tag_ids'),publish_at:publishAt};
    await api(scheduledId?`/api/admin/scheduled/${encodeURIComponent(scheduledId)}`:'/api/admin/scheduled',{method:scheduledId?'PUT':'POST',body});
    toast('已加入定时发布。');navigate('scheduled');
  },'安排发布');
}

async function handleAction(action, target) {
  const id=target?.dataset.id||'';
  if (routes[action]) { navigate(action); return; }
  switch(action) {
    case 'back': back(); break;
    case 'go-knowledge': navigate('knowledge'); break;
    case 'go-display': navigate('display'); break;
    case 'open-search': navigate('search'); setTimeout(()=>$('#global-query')?.focus(),80); break;
    case 'quick-create': quickCreate(); break;
    case 'choose-class': await openClassChooser(); break;
    case 'choose-target': await chooseTarget(); break;
    case 'logout': if(await confirmAction('退出管理端','确定退出当前管理员会话？')){try{await logout();state.session=null;state.data.clear();renderLogin('已安全退出。');}catch(error){toast(error.message,'error');}} break;
    case 'cycle-theme': {const next=readTheme()==='dark'?'light':readTheme()==='light'?'system':'dark';applyTheme(next);renderTopbar(state.route);break;}
    case 'reload': state.data.clear(); await renderCurrent({preserveScroll:true}); break;
    case 'new-entry': navigate('editor'); break;
    case 'preview-entry': previewEditorEntry(); break;
    case 'attach-editor-media': {const input=$('#editor-media-file');if(input){input.accept=target.dataset.kind==='image'?'image/png,image/jpeg,image/gif,image/webp':target.dataset.kind==='video'?'video/mp4,video/webm':'application/pdf';input.click();}break;}
    case 'save-draft': await saveDraftFromEditor(); break;
    case 'schedule-entry': scheduleEditorEntry(); break;
    case 'new-class': newClass(); break;
    case 'pair-device': pairDevice(); break;
    case 'new-course': newCourse(1); break;
    case 'new-course-day': newCourse(Number(target.dataset.day)||1); break;
    case 'new-task': newTask(); break;
    case 'new-announcement': newAnnouncement(); break;
    case 'new-plan': newPlan(); break;
    case 'new-scenario': newScenario(); break;
    case 'new-layout': createLayout(); break;
    case 'upload-media': openModal({title:'上传媒体资源',body:`<label class="field"><span>选择图片、视频或 PDF</span><input id="media-upload-input" type="file" accept="image/*,video/*,application/pdf" required><small class="helper-text">文件保存到当前班级媒体库；上传不会立即展示到大屏。</small></label>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">上传并保存</button>`,onSubmit:async(data)=>{const file=data.get('file')||$('#media-upload-input')?.files?.[0];if(!(file instanceof File))throw new Error('请选择一个文件。');const filename=encodeURIComponent(file.name);await api('/api/admin/media',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream','X-Filename':filename},body:file,timeoutMs:120000});closeModal(true);toast('媒体资源已保存；未投放到大屏。');await renderCurrent({preserveScroll:true});}}); break;
    case 'knowledge-tools': openModal({title:'知识库工具',body:`<div class="quick-create-grid"><button class="quick-create-item" data-go="drafts">${icon('fileEdit')}<span>草稿箱</span></button><button class="quick-create-item" data-go="scheduled">${icon('clock')}<span>待发布</span></button><button class="quick-create-item" data-go="trash">${icon('trash')}<span>回收站</span></button><button class="quick-create-item" data-action="manage-subjects">${icon('book')}<span>学科标签</span></button><button class="quick-create-item" data-go="search">${icon('search')}<span>全局搜索</span></button></div>`,actions:`<button type="button" class="button" data-modal-close>完成</button>`});break;
    case 'manage-subjects': try{await manageKnowledgeTaxonomy();}catch(error){toast(error.message,'error');}break;
    case 'new-subject': openForm('新增学科',[field('学科名称','name','',{required:true}),field('排序','sort_order',0,{type:'number',min:0,max:100000})],async d=>{await api('/api/admin/knowledge/subjects',{method:'POST',body:{name:d.name,sort_order:Number(d.sort_order)||0}});toast('学科已创建。');await renderCurrent({preserveScroll:true});});break;
    case 'edit-subject': {const item=state.data.get('knowledge-metadata')?.subjects?.find(value=>String(value.id)===String(id));if(!item)break;openForm('编辑学科',[field('学科名称','name',item.name,{required:true}),field('排序','sort_order',item.sort_order||0,{type:'number',min:0,max:100000})],async d=>{await api(`/api/admin/knowledge/subjects/${encodeURIComponent(id)}`,{method:'PUT',body:{name:d.name,sort_order:Number(d.sort_order)||0}});toast('学科已更新。');await renderCurrent({preserveScroll:true});});break;}
    case 'delete-subject': {const item=state.data.get('knowledge-metadata')?.subjects?.find(value=>String(value.id)===String(id));if(item&&await confirmAction('删除学科',`删除“${item.name}”后，关联知识点和任务将转为未分类。`,'删除学科')){try{await api(`/api/admin/knowledge/subjects/${encodeURIComponent(id)}`,{method:'DELETE'});toast('学科已删除，关联内容已转为未分类。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;}
    case 'new-tag': openForm('新增标签',[field('标签名称','name','',{required:true}),field('标签颜色','color','#007AFF',{type:'color'})],async d=>{await api('/api/admin/knowledge/tags',{method:'POST',body:{name:d.name,color:d.color}});toast('标签已创建。');await renderCurrent({preserveScroll:true});});break;
    case 'edit-tag': {const item=state.data.get('knowledge-metadata')?.tags?.find(value=>String(value.id)===String(id));if(!item)break;openForm('编辑标签',[field('标签名称','name',item.name,{required:true}),field('标签颜色','color',item.color||'#007AFF',{type:'color'})],async d=>{await api(`/api/admin/knowledge/tags/${encodeURIComponent(id)}`,{method:'PUT',body:{name:d.name,color:d.color}});toast('标签已更新。');await renderCurrent({preserveScroll:true});});break;}
    case 'delete-tag': {const item=state.data.get('knowledge-metadata')?.tags?.find(value=>String(value.id)===String(id));if(item&&await confirmAction('删除标签',`删除“${item.name}”会解除关联记录中的该标签。`,'删除标签')){try{await api(`/api/admin/knowledge/tags/${encodeURIComponent(id)}`,{method:'DELETE'});toast('标签已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;}
    case 'new-collection': openForm('新建媒体合集',[field('合集名称','name','',{required:true})],async d=>{await api('/api/admin/media/collections',{method:'POST',body:{name:d.name}});toast('媒体合集已创建。');await renderCurrent({preserveScroll:true});});break;
    case 'new-playlist': openForm('新建播放列表',[field('播放列表名称','name','',{required:true}),field('播放方式','playback_mode','manual',{type:'select',choices:[{value:'manual',label:'手动'},{value:'loop',label:'循环'}]})],async d=>{await api('/api/admin/media/playlists',{method:'POST',body:{name:d.name,playback_mode:d.playback_mode}});toast('播放列表已创建。');await renderCurrent({preserveScroll:true});});break;
    case 'edit-collection': editMediaCollection(id); break;
    case 'edit-playlist': editMediaPlaylist(id); break;
    case 'new-special': {
      const courses=await api('/api/admin/courses');
      openForm('新增临时调课',[field('日期','schedule_date',dateToday(),{type:'date',required:true}),field('类型','action','add',{type:'select',choices:[{value:'add',label:'新增临时课程'},{value:'cancel',label:'取消固定课程'}]}),field('取消的固定课程','course_id','',{type:'select',choices:courses.map(c=>({value:c.id,label:`星期${weekdays[c.weekday-1]} · ${c.title} ${c.start_time}–${c.end_time}`}))}),field('临时课程名称','title',''),field('开始时间','start_time','08:00',{type:'time'}),field('结束时间','end_time','08:45',{type:'time'}),field('备注','notes','',{type:'textarea',rows:2})],async d=>{const body=d.action==='cancel'?{schedule_date:d.schedule_date,action:'cancel',course_id:Number(d.course_id)}:{schedule_date:d.schedule_date,action:'add',title:d.title,start_time:d.start_time,end_time:d.end_time,notes:d.notes||''};try{await api('/api/admin/schedule-specials',{method:'POST',body});}catch(error){if(error.status!==409||!error.data?.confirmation_required||!await confirmAction('课程时间冲突',`${error.message}\n仍要保存这条临时课程吗？`,'仍然保存'))throw error;await api('/api/admin/schedule-specials',{method:'POST',body:{...body,allow_conflict:true}});}toast('临时调课已保存。');await renderCurrent({preserveScroll:true});});break;
    }
    case 'refresh-display': await renderCurrent({preserveScroll:true}); break;
    case 'set-mode': await saveDisplayPatch({mode:target.dataset.value},'展示模式已保存；等待目标终端确认。'); break;
    case 'set-display-style': await saveDisplayPatch({display_style:target.dataset.value},'大屏视觉风格已保存；等待目标终端确认。'); break;
    case 'batch-display-style': batchDisplayStyle(target.dataset.value); break;
    case 'switch-class': {
      const row=state.classes.find(x=>x.class_id===id);if(!row)return;
      try{await api('/api/admin/classes/active',{method:'PUT',body:{class_id:id}});const session=await getSession();state.data.clear();state.devices=[];state.targetId='';setTargetTerminalId('');await activateSession(session);toast(`已切换到${row.name}。`);}catch(error){toast(error.message,'error');}break;
    }
    case 'edit-class': editClass(id);break;
    case 'archive-class': case 'restore-class': {
      const row=state.classes.find(x=>x.class_id===id);if(!row)return;
      const archive=action==='archive-class';if(!await confirmAction(archive?'归档班级':'恢复班级',`${archive?'归档':'恢复'}“${row.name}”？${archive?'归档会暂停新增内容及终端绑定。':''}`,archive?'归档':'恢复'))return;
      try{await api(`/api/admin/classes/${encodeURIComponent(id)}/${archive?'archive':'restore'}`,{method:'POST',body:{}});toast(archive?'班级已归档。':'班级已恢复。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    }
    case 'select-target': state.targetId=id;setTargetTerminalId(id);writeStored('target-terminal',id);renderTopbar(state.route);toast('已选择控制终端。');break;
    case 'rename-device': {const device=state.devices.find(d=>d.terminal_id===id);openForm('重命名终端',[field('终端名称','terminal_name',device?.terminal_name||'教室大屏',{required:true})],async d=>{await api(`/api/admin/devices/${encodeURIComponent(id)}`,{method:'PUT',body:{terminal_name:d.terminal_name}});toast('终端名称已更新。');await renderCurrent({preserveScroll:true});});break;}
    case 'device-menu': {const device=state.devices.find(d=>d.terminal_id===id);if(!device)return;openModal({title:device.terminal_name||'终端操作',body:`<div class="class-picker-list"><button class="class-choice" data-action="rename-device" data-id="${attr(id)}">重命名</button><button class="class-choice" data-action="unbind-device" data-id="${attr(id)}">解除绑定</button><button class="class-choice" data-action="move-device" data-id="${attr(id)}">转移班级</button><button class="class-choice" data-action="device-details" data-id="${attr(id)}">查看设备详情</button></div>`,actions:`<button class="button" data-modal-close>关闭</button>`});break;}
    case 'unbind-device': {const d=state.devices.find(x=>x.terminal_id===id);if(!d||!await confirmAction('解除终端绑定',`解除“${d.terminal_name||'教室大屏'}”与当前班级的绑定？`,'解除绑定'))return;try{await api(`/api/admin/devices/${encodeURIComponent(id)}/unbind`,{method:'POST',body:{}});if(state.targetId===id){state.targetId='';setTargetTerminalId('');writeStored('target-terminal','');}toast('终端已解除绑定。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'move-device': {const d=state.devices.find(x=>x.terminal_id===id);let classes=state.classes.length?state.classes:await api('/api/admin/classes');const choices=classes.filter(c=>c.status==='active'&&c.class_id!==state.classId);openForm('转移终端',[field('目标班级','target_class_id','',{type:'select',required:true,choices:choices.map(c=>({value:c.class_id,label:c.name}))})],async form=>{const targetClass=classes.find(c=>c.class_id===form.target_class_id);if(!await confirmAction('确认转移',`将“${d?.terminal_name||'教室大屏'}”转移到“${targetClass?.name||'目标班级'}”？`,'转移'))throw new Error('已取消转移。');await api(`/api/admin/devices/${encodeURIComponent(id)}/move`,{method:'POST',body:{target_class_id:form.target_class_id}});toast('终端已转移。');await renderCurrent({preserveScroll:true});});break;}
    case 'device-details': {const d=state.devices.find(x=>x.terminal_id===id);openModal({title:d?.terminal_name||'设备详情',body:`<div class="surface surface-pad"><p>终端 ID</p><code class="code-text">${esc(id)}</code><p>状态：${esc(statusLabel(d?.online_state))}</p><p>分辨率：${esc(d?.terminal?.resolution||'未上报')}</p><p>展示模式：${esc(d?.device_display?.mode||d?.terminal?.mode||'未知')}</p><p>最后连接：${esc(d?.last_seen||'无记录')}</p></div>`,actions:`<button class="button" data-modal-close>完成</button>`});break;}
    case 'favorite-entry': {try{await api(`/api/admin/knowledge/entries/${encodeURIComponent(id)}/state`,{method:'PUT',body:{favorite:true}});toast('已加入收藏。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'unfavorite-entry': {try{await api(`/api/admin/knowledge/entries/${encodeURIComponent(id)}/state`,{method:'PUT',body:{favorite:false}});toast('已取消收藏。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'open-entry': {try{const entry=await api(`/api/admin/entries/${encodeURIComponent(id)}`);openModal({title:entry.title||'知识点',body:`<div class="inline-meta">${chip(entry.subject_name||'未分类','blue')}<span>${formatDate(entry.date)}</span></div><pre class="prewrap entry-preview">${esc(entry.content||'')}</pre>`,actions:`<button class="button" data-modal-close>关闭</button><button class="button button--primary" data-action="edit-entry" data-id="${attr(id)}">编辑</button>`,wide:true});}catch(error){toast(error.message,'error');}break;}
    case 'edit-entry': navigate('editor',{id});break;
    case 'edit-draft': navigate('editor',{draft:id});break;
    case 'edit-scheduled': navigate('editor',{scheduled:id});break;
    case 'entry-menu': openModal({title:'知识点操作',body:`<div class="class-picker-list"><button class="class-choice" data-action="favorite-entry" data-id="${attr(id)}">加入收藏</button><button class="class-choice" data-action="pin-entry" data-id="${attr(id)}">置顶</button><button class="class-choice" data-action="delete-entry" data-id="${attr(id)}">移入回收站</button><button class="class-choice" data-action="versions-entry" data-id="${attr(id)}">查看历史版本</button></div>`,actions:`<button class="button" data-modal-close>关闭</button>`});break;
    case 'pin-entry': {try{const entry=await api(`/api/admin/entries/${encodeURIComponent(id)}`);await api(`/api/admin/knowledge/entries/${encodeURIComponent(id)}/state`,{method:'PUT',body:{pinned:!Boolean(entry.pinned)}});toast(entry.pinned?'已取消置顶。':'知识点已置顶。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'delete-entry': if(await confirmAction('移入回收站','知识点会保留在回收站，可稍后恢复。','移入回收站')){try{await api(`/api/admin/entries/${encodeURIComponent(id)}`,{method:'DELETE'});toast('已移入回收站。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'restore-entry': try{await api(`/api/admin/trash/${encodeURIComponent(id)}/restore`,{method:'POST',body:{}});toast('知识点已恢复。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'purge-entry': if(await confirmAction('永久删除知识点','此操作不可撤销，关联历史版本也会删除。','永久删除')){try{await api(`/api/admin/trash/${encodeURIComponent(id)}`,{method:'DELETE',body:{confirm_permanent:true}});toast('知识点已永久删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'delete-draft': if(await confirmAction('删除草稿','该草稿将从草稿箱删除。','删除')){try{await api(`/api/admin/drafts/${encodeURIComponent(id)}`,{method:'DELETE'});toast('草稿已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'cancel-scheduled': if(await confirmAction('取消定时发布','该条目将从待发布列表移除。','取消定时')){try{await api(`/api/admin/scheduled/${encodeURIComponent(id)}`,{method:'DELETE'});toast('定时发布已取消。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'versions-entry': {try{const versions=await api(`/api/admin/entries/${encodeURIComponent(id)}/versions`);openModal({title:'历史版本',body:versions.length?list(versions.map(v=>`<article class="list-row"><div class="list-row__body"><h3 class="list-row__title">版本 ${v.version_number} · ${esc(v.change_type)}</h3><div class="list-row__meta">${esc(v.created_at)}</div><div class="list-row__detail">${esc(shortText(v.content,120))}</div></div><div>${rowAction('恢复','restore-version',v.id)}<span data-entry-id="${attr(id)}" hidden></span></div></article>`)):'<p>没有版本记录。</p>',actions:`<button class="button" data-modal-close>关闭</button>`,wide:true});}catch(error){toast(error.message,'error');}break;}
    case 'restore-version': {const entryId=target?.parentElement?.querySelector('[data-entry-id]')?.dataset.entryId||state.data.get('editing-entry')?.id;if(!entryId)return;try{await api(`/api/admin/entries/${encodeURIComponent(entryId)}/versions/${encodeURIComponent(id)}/restore`,{method:'POST',body:{}});toast('历史版本已恢复为新版本。');closeModal(true);navigate('editor',{id:entryId});}catch(error){toast(error.message,'error');}break;}
    case 'new-task': case 'edit-task': {if(action==='new-task'){newTask();break;}try{const rows=await api('/api/admin/tasks?view=active');const task=rows.find(x=>String(x.id)===String(id));if(task)newTask(task);else toast('找不到这项任务。','error');}catch(error){toast(error.message,'error');}break;}
    case 'task-view': navigate('tasks',{view:target.dataset.value});break;
    case 'toggle-task': {try{const rows=await api('/api/admin/tasks?view=active');const task=rows.find(x=>String(x.id)===String(id));if(!task)throw new Error('任务不存在。');await api(`/api/admin/tasks/${id}`,{method:'PUT',body:{...task,status:task.status==='done'?'open':'done'}});toast(task.status==='done'?'任务已重新打开。':'任务已完成。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'archive-task': try{await api('/api/admin/tasks/batch',{method:'POST',body:{action:'archive',ids:[Number(id)]}});toast('任务已归档。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'unarchive-task': try{await api('/api/admin/tasks/batch',{method:'POST',body:{action:'unarchive',ids:[Number(id)]}});toast('任务已恢复到当前列表。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'restore-task': try{await api('/api/admin/tasks/batch',{method:'POST',body:{action:'restore',ids:[Number(id)]}});toast('任务已恢复。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'delete-task': if(await confirmAction('移入任务回收站','任务将移入回收站，可稍后恢复。','移入回收站')){try{await api('/api/admin/tasks/batch',{method:'POST',body:{action:'trash',ids:[Number(id)]}});toast('任务已移入回收站。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'purge-task': if(await confirmAction('永久删除任务','此操作不可撤销。','永久删除')){try{await api('/api/admin/tasks/batch',{method:'POST',body:{action:'permanent',ids:[Number(id)]}});toast('任务已永久删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'edit-announcement': {try{const rows=await api('/api/admin/announcements');const item=rows.find(x=>String(x.id)===String(id));if(item)newAnnouncement(item);else toast('找不到公告。','error');}catch(error){toast(error.message,'error');}break;}
    case 'publish-announcement': case 'stop-announcement': {const path=action==='publish-announcement'?'publish':'stop';if(action==='stop-announcement'&&!await confirmAction('撤下公告','确定结束该公告的当前展示？','撤下'))break;try{await api(`/api/admin/announcements/${id}/${path}`,{method:'POST',body:{}});toast(action==='publish-announcement'?'公告已提交发布。':'公告已撤下。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'delete-announcement': if(await confirmAction('删除公告','公告将移入回收站，可稍后恢复。','删除')){try{await api(`/api/admin/announcements/${id}`,{method:'DELETE'});toast('公告已移入回收站。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'restore-announcement': try{await api(`/api/admin/announcements/${id}/restore`,{method:'POST',body:{}});toast('公告已恢复。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'purge-announcement': if(await confirmAction('永久删除公告','此操作不可撤销。','永久删除')){try{await api(`/api/admin/announcements/${id}/permanent`,{method:'DELETE'});toast('公告已永久删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'delete-special': if(await confirmAction('删除临时调课','确认删除这项临时安排？','删除')){try{await api(`/api/admin/schedule-specials/${id}`,{method:'DELETE'});toast('临时调课已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'edit-course': {const rows=await api('/api/admin/courses');const course=rows.find(x=>String(x.id)===String(id));if(course)newCourse(course.weekday,course);else toast('找不到课程安排。','error');break;}
    case 'delete-course': if(await confirmAction('删除课程','确认删除该课程？','删除')){try{await api(`/api/admin/courses/${id}`,{method:'DELETE'});toast('课程已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'toggle-plan': {const rows=await api('/api/admin/display-plans');const p=rows.find(x=>String(x.id)===String(id));if(!p)break;try{await api(`/api/admin/display-plans/${id}`,{method:'PUT',body:{...p,enabled:!p.enabled}});toast('展示计划已更新。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'edit-plan': {const p=(await api('/api/admin/display-plans')).find(x=>String(x.id)===String(id));if(p)newPlan(p);break;}
    case 'delete-plan': if(await confirmAction('删除展示计划','确认删除该计划？','删除')){try{await api(`/api/admin/display-plans/${id}`,{method:'DELETE'});toast('展示计划已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'apply-scenario': try{if(!state.targetId){await chooseTarget();break;}await api(`/api/admin/display-scenarios/${id}/apply`,{method:'PUT',body:{}});toast('场景已提交，等待目标终端确认。','info');break;}catch(error){toast(error.message,'error');break;}
    case 'edit-scenario': {const s=(await api('/api/admin/display-scenarios')).find(x=>String(x.id)===String(id));if(s)newScenario(s);break;}
    case 'delete-scenario': if(await confirmAction('删除场景','确认删除该场景预设？','删除')){try{await api(`/api/admin/display-scenarios/${id}`,{method:'DELETE'});toast('场景已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'preview-layout': {const l=(await api('/api/admin/information-layouts')).find(x=>String(x.id)===String(id));if(!l)break;openModal({title:l.name,body:`<div class="layout-canvas">${(l.widgets||[]).map(w=>`<div class="layout-widget" style="left:${Number(w.x)||0}%;top:${Number(w.y)||0}%;width:${Number(w.w)||20}%;height:${Number(w.h)||18}%">${esc(w.title||w.type||'模块')}</div>`).join('')}</div><p class="helper-text">此预览根据已保存模块坐标绘制；真实大屏内容由终端数据与布局计算渲染。</p>`,actions:`<button class="button" data-modal-close>关闭</button>`,wide:true});break;}
    case 'apply-layout': {const devices=state.devices.length?state.devices:await api('/api/admin/devices');if(!devices.length){toast('当前班级没有终端。','error');break;}const body=`<div class="class-picker-list">${devices.map(d=>`<label class="class-choice"><span><strong>${esc(d.terminal_name||'教室大屏')}</strong><small>${statusLabel(d.online_state)}</small></span><input type="checkbox" name="terminal_ids" value="${attr(d.terminal_id)}" ${d.terminal_id===state.targetId?'checked':''}></label>`).join('')}</div>`;openModal({title:'应用布局到终端',body,actions:modalActions('应用'),onSubmit:async(form)=>{const ids=form.getAll('terminal_ids');if(!ids.length)throw new Error('至少选择一台终端。');await api('/api/admin/information-layouts/apply',{method:'POST',body:{layout_id:Number(id),terminal_ids:ids}});toast(`已向 ${ids.length} 台终端保存布局，等待在线终端应用。`,'info');await renderCurrent({preserveScroll:true});}});break;}
    case 'delete-layout': if(await confirmAction('删除布局','确认删除此已保存布局？','删除')){try{await api(`/api/admin/information-layouts/${id}`,{method:'DELETE'});toast('布局已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'preview-media': {const item=state.data.get('media')?.assets?.find(x=>x.id===id);if(!item)break;const mediaBody=item.kind==='image'?`<img class="media-preview" src="${attr(item.url)}" alt="${attr(item.filename)}">`:item.kind==='video'?`<video class="media-preview" src="${attr(item.url)}" controls playsinline></video>`:`<iframe class="media-preview" src="${attr(item.url)}#page=1&toolbar=0" title="${attr(item.filename)}"></iframe>`;openModal({title:item.filename,body:`${mediaBody}<p class="helper-text">${esc(item.kind)} · ${moneyless(item.bytes)} B · 预览不会投放到大屏。</p>`,actions:`<button class="button" data-modal-close>关闭</button><button class="button button--primary" data-action="play-media" data-id="${attr(id)}">投放到大屏</button>`,wide:true});break;}
    case 'play-media': if(!state.targetId){toast('请先明确选择目标终端。','error');await chooseTarget();break;}try{await api('/api/admin/media/play',{method:'POST',body:{media_id:id,page:1,position_seconds:0}});toast('媒体投放指令已发送，等待终端确认。','info');}catch(error){toast(error.message,'error');}break;
    case 'queue-media': {const data=state.data.get('media');if(!data)break;const items=[...data.queue];if(!items.some(x=>x.media_id===id))items.push({media_id:id,duration_seconds:12,fit:'contain',pdf_auto_page_seconds:null,video_end_behavior:'next'});try{await api('/api/admin/media/queue',{method:'PUT',body:{playback_mode:'loop',items}});toast('资源已加入播放队列；当前展示没有改变。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'remove-queue': {const data=state.data.get('media');if(!data)break;try{await api('/api/admin/media/queue',{method:'PUT',body:{playback_mode:'loop',items:data.queue.filter(x=>x.media_id!==id)}});toast('已从播放队列移除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'media-menu': {const item=state.data.get('media')?.assets?.find(x=>x.id===id);if(!item)break;openModal({title:item.filename,body:`<div class="class-picker-list"><button class="class-choice" data-action="rename-media" data-id="${attr(id)}">重命名</button><button class="class-choice" data-action="delete-media" data-id="${attr(id)}">移入回收站</button><button class="class-choice" data-action="play-media" data-id="${attr(id)}">展示到大屏</button></div>`,actions:`<button class="button" data-modal-close>关闭</button>`});break;}
    case 'rename-media': {const item=state.data.get('media')?.assets?.find(x=>x.id===id);openForm('重命名媒体资源',[field('文件名','filename',item?.filename||'',{required:true})],async d=>{await api(`/api/admin/media/${id}`,{method:'PUT',body:{filename:d.filename}});toast('媒体名称已更新。');await renderCurrent({preserveScroll:true});});break;}
    case 'delete-media': if(await confirmAction('移入媒体回收站','资源会保留，可恢复；不会立即删除对象文件。','移入回收站')){try{await api(`/api/admin/media/${id}`,{method:'DELETE'});toast('媒体资源已移入回收站。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'restore-media': try{await api(`/api/admin/media/${id}/restore`,{method:'POST',body:{}});toast('媒体资源已恢复。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'purge-media': if(await confirmAction('永久删除媒体','此操作将删除媒体资源记录及其文件，不可恢复。','永久删除')){try{await api(`/api/admin/media/${id}/permanent`,{method:'DELETE'});toast('媒体资源已永久删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'delete-collection': if(await confirmAction('删除合集','确认删除该合集？原媒体文件不会删除。','删除')){try{await api(`/api/admin/media/collections/${id}`,{method:'DELETE'});toast('媒体合集已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'delete-playlist': if(await confirmAction('删除播放列表','确认删除该播放列表？媒体文件不会删除。','删除')){try{await api(`/api/admin/media/playlists/${id}`,{method:'DELETE'});toast('播放列表已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}}break;
    case 'apply-playlist': if(!state.targetId){toast('请先明确选择目标终端。','error');await chooseTarget();break;}try{const result=await api(`/api/admin/media/playlists/${id}/apply`,{method:'POST',body:{switch_mode:true}});toast(result.command?'播放列表命令已提交，等待目标终端执行回执。':'播放列表已保存到目标终端。','info');}catch(error){toast(error.message,'error');}break;
    case 'apply-media-queue': if(!state.targetId){toast('请先明确选择目标终端。','error');await chooseTarget();break;}try{const result=await api('/api/admin/media/queue/apply',{method:'POST',body:{playback_mode:'loop',switch_mode:true}});toast(result.command?'播放队列命令已提交，等待目标终端执行回执。':'播放队列已保存到目标终端。','info');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;
    case 'media-tab': navigate('media',{tab:target.dataset.value});break;
    case 'queue-add': case 'queue-remove': case 'queue-up': {const data=state.data.get('knowledge-queue');if(!data)break;let ids=[...data.ids];if(action==='queue-add'&&!ids.includes(Number(id)))ids.push(Number(id));if(action==='queue-remove')ids=ids.filter(x=>x!==Number(id));if(action==='queue-up'){const i=ids.indexOf(Number(id));if(i>0)[ids[i-1],ids[i]]=[ids[i],ids[i-1]];}state.data.set('knowledge-queue',{...data,ids});await renderCurrent({preserveScroll:true});break;}
    case 'save-queue': {const data=state.data.get('knowledge-queue');try{await api('/api/admin/queue',{method:'PUT',body:{ids:data?.ids||[]}});toast('展示队列已保存。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'timer-pause': case 'timer-reset': {const settings=state.data.get('display-settings')||{};const timerAction=action==='timer-reset'?'reset':settings.timer_status==='paused'?'resume':'pause';try{await api('/api/admin/display/timer',{method:'POST',body:{action:timerAction,timer_type:settings.timer_type||'countdown',title:settings.timer_title||'',duration_seconds:Number(settings.countdown_duration_seconds)||2700}});toast(timerAction==='pause'?'计时已暂停，等待终端确认。':timerAction==='resume'?'计时已继续，等待终端确认。':'计时已重置，等待终端确认。','info');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error');}break;}
    case 'whiteboard-undo': await whiteboardOperation('undo');break;
    case 'whiteboard-clear': if(await confirmAction('清空当前白板页','此操作会清除当前页笔迹。','清空'))await whiteboardOperation('clear',{confirm:true});break;
    case 'whiteboard-new-page': await whiteboardOperation('page_create');break;
    case 'knowledge-filters': {
      const params=parseLocation().params;
      openForm('知识库筛选',[field('起始日期','from',params.from||'',{type:'date'}),field('结束日期','to',params.to||'',{type:'date'}),field('标签 ID','tag_id',params.tag_id||''),field('仅收藏','favorite',params.favorite==='1',{type:'checkbox'}),field('仅置顶','pinned',params.pinned==='1',{type:'checkbox'})],async d=>{navigate('knowledge',{...params,from:d.from||'',to:d.to||'',tag_id:d.tag_id||'',favorite:checkedModal(d,'favorite')?'1':'',pinned:checkedModal(d,'pinned')?'1':''},{replace:true});});break;
    }
    case 'knowledge-more': {const params=parseLocation().params;navigate('knowledge',{...params,offset:target.dataset.offset||'40'},{replace:true});break;}
    default: if(action.startsWith('go-')&&routes[action.slice(3)])navigate(action.slice(3));else if(routes[action])navigate(action);else toast('此操作暂未配置。','info');
  }
}
