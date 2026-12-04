const $ = (selector, root = document) => root.querySelector(selector);
const workspace = $('#dos-workspace');
const dock = $('#dos-dock');
const statusNode = $('#dos-status');
const overlayRoot = $('#dos-overlay-root');
const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const previewClassId = params.get('class_id') || '';
const previewTerminalId = params.get('terminal_id') || '';
const startedAt = Date.now();
const terminalId = getOrCreate('classnote.display.terminal', () => crypto.randomUUID().replaceAll('-', '_'));
const terminalToken = getOrCreate('classnote.display.credential', () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/g,'');
});
const apps = Object.freeze([
  { id:'knowledge', name:'知识展示', icon:'book-open' },
  { id:'information', name:'综合信息', icon:'layout-dashboard' },
  { id:'courses', name:'课程表', icon:'calendar-days' },
  { id:'clock', name:'桌面时钟', icon:'clock' },
  { id:'whiteboard', name:'电子白板', icon:'pen-tool' },
  { id:'media', name:'媒体', icon:'images' },
  { id:'timer', name:'课堂计时', icon:'timer' },
  { id:'announcements', name:'班级公告', icon:'megaphone' },
  { id:'settings', name:'系统设置', icon:'settings' }
]);
let currentState = null;
let entries = [];
let activeApp = 'home';
let selectedEntryId = null;
let selectedMediaIndex = 0;
let intervalId = 0;
let heartbeatBusy = false;
let lastServerAt = 0;
let appliedConfigRevision = 0;
let boardContext = null;
let pairCode = '';
let dockHideTimer = 0;
let dockTemporarilyVisible = false;

function getOrCreate(key, create) {
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
    const value = create(); localStorage.setItem(key, value); return value;
  } catch { return create(); }
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function icon(name) { return `<img src="/assets/icons/${encodeURIComponent(name)}.svg" alt="" aria-hidden="true">`; }
function requestHeaders(extra = {}) {
  const headers = { Accept:'application/json', ...extra };
  if (preview) {
    if (previewClassId) headers['X-ClassNote-Preview-Class'] = previewClassId;
    if (previewTerminalId) headers['X-ClassNote-Preview-Terminal'] = previewTerminalId;
  } else {
    headers['X-ClassNote-Terminal'] = terminalId;
    headers['X-ClassNote-Terminal-Token'] = terminalToken;
  }
  return headers;
}
async function api(path, options = {}) {
  const headers = requestHeaders(options.headers || {});
  if (options.body && typeof options.body !== 'string') headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { ...options, headers, body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body, credentials:'same-origin', cache:'no-store', signal:AbortSignal.timeout(10000) });
  const envelope = await response.json().catch(() => null);
  if (!response.ok || envelope?.success === false) {
    const error = new Error(envelope?.message || `请求失败 (${response.status})`);
    error.status = response.status; error.data = envelope?.data || null; throw error;
  }
  return Object.hasOwn(envelope || {}, 'data') ? envelope.data : envelope;
}
function setStatus(message, kind = 'info', hideAfter = 0) {
  statusNode.textContent = message;
  statusNode.dataset.kind = kind;
  statusNode.hidden = !message;
  if (hideAfter) window.setTimeout(() => { if (statusNode.textContent === message) statusNode.hidden = true; }, hideAfter);
}
function appMode(id) {
  return ({knowledge:'standard',information:'information',courses:'information',clock:'desktop_clock',whiteboard:'whiteboard',media:'media',timer:'countdown',announcements:'information'})[id] || 'standard';
}
function currentSystem() { return currentState?.display_system || {active_system:'classic',desired_system:'classic',system_revision:0}; }
function config() { return currentState?.display_os?.settings || {theme:'light',topbar_style:'minimal',dock_position:'bottom',show_clock:true,show_class:true,reading_layout:'full',title_size:64,body_size:38}; }
function applyConfig() {
  const settings = config();
  document.body.dataset.theme = settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.style.setProperty('--content-title', `${Number(settings.title_size) || 64}px`);
  document.documentElement.style.setProperty('--content-body', `${Number(settings.body_size) || 38}px`);
  dock.dataset.position = settings.dock_position === 'left' ? 'left' : 'bottom';
  $('#dos-class-name').textContent = settings.show_class === false ? '' : (currentState?.class_info?.name || '');
  $('#dos-class-name').hidden = settings.show_class === false || !currentState?.class_info?.name;
  $('#dos-topbar-time').hidden = settings.show_clock === false;
  document.body.dataset.topbar = settings.topbar_style || 'minimal';
  appliedConfigRevision = Number(currentState?.display_os?.revision || 0);
}
function dateString(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? String(value) : new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric'}).format(date);
}
function appTitle(id) { return apps.find(item => item.id === id)?.name || (id === 'home' ? '桌面' : '应用'); }
function tile(item) { return `<button class="dos-app-tile" data-open-app="${item.id}"><span class="dos-app-icon">${icon(item.icon)}</span><span>${escapeHtml(item.name)}</span></button>`; }
function makeHeader(title, subtitle = '') { return `<header class="dos-app-heading"><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${preview ? '<span class="dos-readonly-tag">只读预览</span>' : ''}</header>`; }
function renderHome() {
  workspace.innerHTML = `<section class="dos-home"><div class="dos-home-heading"><h1>ClassNote</h1><p>${escapeHtml(currentState?.class_info?.name || '教室教学工作区')} · ${escapeHtml(new Intl.DateTimeFormat('zh-CN',{dateStyle:'full'}).format(new Date()))}</p></div><div class="dos-app-grid">${apps.filter(item => item.id !== 'settings').map(tile).join('')}</div></section>`;
}
function renderKnowledge() {
  const selected = entries.find(entry => String(entry.id) === String(selectedEntryId));
  if (selected) {
    workspace.innerHTML = `<article class="dos-app-view dos-article"><button class="dos-action" data-action="knowledge-list">${icon('arrow-left')} 返回知识点</button><div class="dos-article-meta">${escapeHtml(selected.subject || '知识点')} · ${escapeHtml(dateString(selected.date))}</div><h1>${escapeHtml(selected.title || '未命名知识点')}</h1><div class="dos-article-content">${escapeHtml(selected.content || '')}</div><div class="dos-article-nav"><button class="dos-action" data-action="entry-prev">上一条</button><button class="dos-action" data-action="entry-next">下一条</button></div></article>`;
    return;
  }
  const content = entries.length ? `<div class="dos-entry-list">${entries.map(entry => `<button class="dos-entry" data-entry-id="${escapeHtml(entry.id)}"><h2>${escapeHtml(entry.title || '未命名知识点')}</h2><p>${escapeHtml(String(entry.content || '').replace(/[#*_`>$]/g,' ').replace(/\s+/g,' ').trim())}</p><time>${escapeHtml(dateString(entry.date))}</time></button>`).join('')}</div>` : '<div class="dos-surface dos-empty">今天还没有可展示的知识点。</div>';
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('知识展示','来自当前班级的正式知识记录')}${content}</section>`;
}
function renderInformation() {
  const state = currentState || {};
  const courses = state.courses || [];
  const tasks = state.tasks || [];
  const announcement = state.announcement;
  const latest = entries[0];
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('综合信息',state.class_info?.name || '当前班级')}<div class="dos-information-grid"><section class="dos-surface"><h2>今日课程</h2>${courses.length ? `<div class="dos-row-list">${courses.map(item => `<div class="dos-row"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.start_time)}–${escapeHtml(item.end_time)}</span></div>`).join('')}</div>` : '<div class="dos-empty">今日没有课程安排。</div>'}</section><section class="dos-surface"><h2>学习任务</h2>${tasks.length ? `<div class="dos-row-list">${tasks.slice(0,8).map(item => `<div class="dos-row"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.due_date || '无截止日期')}</span></div>`).join('')}</div>` : '<div class="dos-empty">当前没有待展示任务。</div>'}</section><section class="dos-surface"><h2>班级公告</h2>${announcement ? `<h3>${escapeHtml(announcement.title)}</h3><p>${escapeHtml(announcement.content)}</p>` : '<div class="dos-empty">当前没有正在展示的公告。</div>'}</section><section class="dos-surface"><h2>最近知识点</h2>${latest ? `<h3>${escapeHtml(latest.title || '未命名知识点')}</h3><p>${escapeHtml(String(latest.content || '').slice(0,600))}</p>` : '<div class="dos-empty">当前没有正式知识记录。</div>'}</section></div></section>`;
}
function renderCourses() {
  const week = currentState?.week_courses || [];
  const weekday = new Date().getDay() || 7;
  const rows = week.filter(item => Number(item.weekday) === weekday).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('课程表',`星期${['一','二','三','四','五','六','日'][weekday-1]} · ${dateString(currentState?.local_date)}`)}<div class="dos-course-list">${rows.length ? rows.map((item,index) => `<article class="dos-course-row" data-current="${currentState?.courses?.some(course=>String(course.id)===String(item.id))?'true':'false'}"><div class="dos-course-index">${String(index+1).padStart(2,'0')}</div><div class="dos-course-main"><h2>${escapeHtml(item.title)}</h2>${item.notes?`<p>${escapeHtml(item.notes)}</p>`:''}</div><time>${escapeHtml(item.start_time)}–${escapeHtml(item.end_time)}</time></article>`).join('') : '<div class="dos-surface dos-empty">今天没有课程安排。</div>'}</div><details class="dos-week-details"><summary>查看完整周课程</summary><div class="dos-week-grid">${[1,2,3,4,5,6,7].map(day=>`<section><h3>星期${['一','二','三','四','五','六','日'][day-1]}</h3>${week.filter(item=>Number(item.weekday)===day).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time))).map(item=>`<p><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.start_time)}–${escapeHtml(item.end_time)}</span></p>`).join('') || '<small>无课程</small>'}</section>`).join('')}</div></details></section>`;
}
function renderClock() {
  workspace.innerHTML = `<section class="dos-app-view dos-clock-app">${makeHeader('桌面时钟')}<time id="dos-clock-value"></time><p id="dos-clock-date"></p></section>`;
  updateClock();
}
function updateClock() {
  const time = $('#dos-topbar-time');
  if (time && !time.hidden) time.textContent = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(new Date());
  const value = $('#dos-clock-value'), date = $('#dos-clock-date');
  if (value) value.textContent = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());
  if (date) date.textContent = new Intl.DateTimeFormat('zh-CN',{weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(new Date());
}
function renderMedia() {
  const queue = currentState?.media_queue || [];
  if (!queue.length) { workspace.innerHTML = `<section class="dos-app-view">${makeHeader('媒体展示')}<div class="dos-surface dos-empty">当前终端的媒体播放队列为空。</div></section>`; return; }
  selectedMediaIndex = Math.max(0, Math.min(selectedMediaIndex, queue.length - 1));
  const item = queue[selectedMediaIndex];
  const media = item.kind === 'image' ? `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.filename || '媒体图片')}">` : item.kind === 'video' ? `<video src="${escapeHtml(item.url)}" controls playsinline preload="metadata"></video>` : item.kind === 'pdf' ? `<iframe src="${escapeHtml(item.url)}#page=${Number(item.start_page)||1}" title="${escapeHtml(item.filename || 'PDF 课件')}" loading="lazy" sandbox="allow-scripts allow-same-origin"></iframe>` : `<div class="dos-empty">当前资源格式不支持直接预览。</div>`;
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('媒体展示',item.filename || '')}<div class="dos-surface dos-media-player">${media}<div class="dos-media-controls"><button class="dos-action" data-action="media-prev">上一项</button><span>${selectedMediaIndex+1} / ${queue.length}</span><button class="dos-action" data-action="media-next">下一项</button></div></div></section>`;
}
function renderTimer() {
  const settings = currentState?.settings || {};
  const remaining = Math.max(0, Number(settings.countdown_remaining_seconds || 0));
  const total = Math.floor(remaining / 60).toString().padStart(2,'0') + ':' + (remaining % 60).toString().padStart(2,'0');
  const status = settings.timer_status || settings.countdown_status || 'idle';
  const title = settings.timer_title || settings.countdown_title || '课堂计时';
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('课堂计时','计时指令由终端服务确认')}<div class="dos-surface dos-timer-view"><p>${escapeHtml(title)}</p><time>${escapeHtml(total)}</time><span>${status==='running'?'计时中':status==='paused'?'已暂停':status==='finished'?'已结束':'未开始'}</span><div class="dos-timer-actions"><button class="dos-action dos-action--primary" data-action="timer-${status==='running'?'pause':status==='paused'?'resume':'start'}">${status==='running'?'暂停':status==='paused'?'继续':'开始'}</button><button class="dos-action" data-action="timer-reset">重置</button></div></div></section>`;
}
function renderAnnouncements() {
  const item = currentState?.announcement;
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('班级公告')}${item ? `<article class="dos-surface dos-announcement"><p class="dos-announcement-kind">${escapeHtml(item.category || '班级通知')}</p><h2>${escapeHtml(item.title || '')}</h2><div>${escapeHtml(item.content || '')}</div>${item.published_at?`<time>${escapeHtml(dateString(item.published_at))}</time>`:''}</article>` : '<div class="dos-surface dos-empty">当前没有正在展示的公告。</div>'}</section>`;
}
function renderSettings() {
  const settings = config();
  workspace.innerHTML = `<section class="dos-app-view">${makeHeader('Display OS 设置','仅本终端本系统的运行偏好')}<div class="dos-surface"><p class="dos-setting-note">系统偏好由管理端的“展示控制 → Display OS 设置”管理。本页展示当前实际配置。</p><div class="dos-row-list"><div class="dos-row"><strong>外观</strong><span>${settings.theme==='dark'?'深色':'浅色'}</span></div><div class="dos-row"><strong>顶部样式</strong><span>${settings.topbar_style==='pill'?'胶囊':settings.topbar_style==='separated'?'分离信息':'极简'}</span></div><div class="dos-row"><strong>Dock 位置</strong><span>${settings.dock_position==='left'?'左侧':'底部'}</span></div><div class="dos-row"><strong>启动应用</strong><span>${escapeHtml(appTitle(settings.startup_app||'home'))}</span></div><div class="dos-row"><strong>系统配置版本</strong><span>${Number(currentState?.display_os?.revision||0)}</span></div><div class="dos-row"><strong>运行系统</strong><span>${currentSystem().active_system==='display-os'?'Display OS':'Classic OS'}</span></div></div></div></section>`;
}
function renderWhiteboard() {
  const previous = boardContext;
  const tool = previous?.tool || 'pen';
  const color = previous?.color || '#202124';
  const width = previous?.width || 4;
  workspace.innerHTML = `<section class="dos-app-view dos-board-app">${makeHeader('电子白板','本地绘制 · 退出时清空本次笔迹')}<div class="dos-board" id="dos-board"><canvas id="dos-board-canvas" aria-label="白板绘图区域"></canvas><div id="dos-board-toolbar" class="dos-board-toolbar"><button data-action="board-pen" aria-label="画笔" aria-pressed="${tool==='pen'}">${icon('pen-tool')}</button><button data-action="board-eraser" aria-label="橡皮擦" aria-pressed="${tool==='eraser'}">${icon('eraser')}</button><input type="color" value="${color}" aria-label="画笔颜色" data-board-color><button data-action="board-undo" aria-label="撤销" ${previous?.history?.length?'':'disabled'}>${icon('undo-2')}</button><button data-action="board-redo" aria-label="重做" ${previous?.redo?.length?'':'disabled'}>${icon('redo-2')}</button><button data-action="board-clear" aria-label="清空画布">${icon('trash-2')}</button></div></div></section>`;
  const canvas = $('#dos-board-canvas'), bounds = canvas.getBoundingClientRect(), dpr = Math.min(2,window.devicePixelRatio||1);
  canvas.width = Math.max(1,Math.floor(bounds.width*dpr)); canvas.height = Math.max(1,Math.floor(bounds.height*dpr));
  const ctx = canvas.getContext('2d'); ctx.scale(dpr,dpr); ctx.lineCap='round'; ctx.lineJoin='round';
  boardContext = { canvas,ctx,dpr,tool,color,width,drawing:false,currentStroke:null,history:previous?.history||[],redo:previous?.redo||[] };
  redrawBoard();
  canvas.addEventListener('pointerdown',event=>{event.preventDefault();canvas.setPointerCapture(event.pointerId);const point=boardPoint(event,canvas);const stroke={tool:boardContext.tool,color:boardContext.color,width:boardContext.tool==='eraser'?22:boardContext.width,points:[point]};boardContext.drawing=true;boardContext.currentStroke=stroke;drawBoardDot(stroke,point);ctx.beginPath();ctx.moveTo(point.x,point.y);});
  canvas.addEventListener('pointermove',event=>{if(!boardContext?.drawing||!boardContext.currentStroke)return;event.preventDefault();const point=boardPoint(event,canvas),stroke=boardContext.currentStroke;stroke.points.push(point);ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.lineTo(point.x,point.y);ctx.stroke();});
  const finish=event=>{if(!boardContext?.drawing)return;if(event.pointerId!=null&&canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);boardContext.drawing=false;if(boardContext.currentStroke)boardContext.history.push(boardContext.currentStroke);boardContext.currentStroke=null;boardContext.redo=[];ctx.globalCompositeOperation='source-over';updateBoardHistoryButtons();};
  canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);canvas.addEventListener('lostpointercapture',finish);
  window.addEventListener('resize',resizeBoard,{once:true});
}
function boardPoint(event,canvas){const rect=canvas.getBoundingClientRect();return{x:event.clientX-rect.left,y:event.clientY-rect.top};}
function drawBoardDot(stroke,point){const {ctx}=boardContext;ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.beginPath();ctx.arc(point.x,point.y,stroke.width/2,0,Math.PI*2);ctx.fillStyle=stroke.color;ctx.fill();}
function drawBoardStroke(stroke){if(!stroke?.points?.length)return;drawBoardDot(stroke,stroke.points[0]);if(stroke.points.length<2)return;const {ctx}=boardContext;ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.beginPath();ctx.moveTo(stroke.points[0].x,stroke.points[0].y);for(const point of stroke.points.slice(1))ctx.lineTo(point.x,point.y);ctx.stroke();}
function redrawBoard(){if(!boardContext)return;const {canvas,ctx,dpr}=boardContext;ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);for(const stroke of boardContext.history)drawBoardStroke(stroke);ctx.globalCompositeOperation='source-over';}
function resizeBoard(){if(activeApp==='whiteboard')renderWhiteboard();}
function updateBoardHistoryButtons(){const undo=$('#dos-board-toolbar [data-action="board-undo"]'),redo=$('#dos-board-toolbar [data-action="board-redo"]');if(undo)undo.disabled=!boardContext?.history.length;if(redo)redo.disabled=!boardContext?.redo.length;}
function clearBoard(){if(!boardContext)return;boardContext.history=[];boardContext.redo=[];redrawBoard();updateBoardHistoryButtons();}
function undoBoard(){if(!boardContext||!boardContext.history.length)return;boardContext.redo.push(boardContext.history.pop());redrawBoard();updateBoardHistoryButtons();}
function redoBoard(){if(!boardContext||!boardContext.redo.length)return;boardContext.history.push(boardContext.redo.pop());redrawBoard();updateBoardHistoryButtons();}
function openClearBoardDialog(){overlayRoot.innerHTML='<div class="dos-dialog-backdrop" data-board-dialog-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-clear-board-title"><h2 id="dos-clear-board-title">清空本页白板？</h2><p>当前本地笔迹将被清除。退出白板时也会按规则清空本次会话内容。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="cancel-board-clear">取消</button><button class="dos-action dos-action--primary" data-action="confirm-board-clear">清空画布</button></div></section></div>';overlayRoot.querySelector('[data-action="cancel-board-clear"]')?.focus();}
function closeBoardDialog(){overlayRoot.replaceChildren();}
async function setBoardOwnership(active){if(preview)return;try{await api('/api/display/whiteboard/ownership',{method:'POST',body:{active}});}catch(error){if(active)throw error;}}
function renderApp(id) {
  if (id==='home') renderHome();
  else if (id==='knowledge') renderKnowledge();
  else if (id==='information') renderInformation();
  else if (id==='courses') renderCourses();
  else if (id==='clock') renderClock();
  else if (id==='whiteboard') renderWhiteboard();
  else if (id==='media') renderMedia();
  else if (id==='timer') renderTimer();
  else if (id==='announcements') renderAnnouncements();
  else renderSettings();
}
function renderDock() {
  const active = activeApp;
  const configured = config();
  dock.innerHTML = apps.filter(item => item.id !== 'settings').map(item => `<button class="dos-dock-button" data-open-app="${item.id}" aria-label="${escapeHtml(item.name)}" aria-current="${active===item.id?'page':'false'}" title="${escapeHtml(item.name)}">${icon(item.icon)}</button>`).join('');
  dock.dataset.position = configured.dock_position === 'left' ? 'left' : 'bottom';
  const hideForWorkspace = activeApp === 'whiteboard';
  const hideForPreference = configured.dock_auto_hide === true && activeApp !== 'home' && !dockTemporarilyVisible;
  setDockHidden(hideForWorkspace || hideForPreference);
}
function setDockHidden(hidden) {
  dock.dataset.hidden = String(hidden);
  dock.inert = hidden;
  dock.setAttribute('aria-hidden', String(hidden));
}
function revealDockAtEdge(event) {
  const configured = config();
  if (!configured.dock_auto_hide || activeApp === 'home' || activeApp === 'whiteboard') return;
  const atEdge = configured.dock_position === 'left'
    ? event.clientX <= 14
    : event.clientY >= window.innerHeight - 16;
  if (!atEdge && !dock.contains(event.target)) {
    if (dockTemporarilyVisible) {
      window.clearTimeout(dockHideTimer);
      dockHideTimer = window.setTimeout(() => {
        dockTemporarilyVisible = false;
        renderDock();
      }, 1800);
    }
    return;
  }
  dockTemporarilyVisible = true;
  setDockHidden(false);
  window.clearTimeout(dockHideTimer);
  dockHideTimer = window.setTimeout(() => {
    dockTemporarilyVisible = false;
    renderDock();
  }, 1800);
}
function setActiveApp(id) {
  if (!['home',...apps.map(item=>item.id)].includes(id)) id='home';
  activeApp=id;
  if (id==='whiteboard') { /* ownership is acquired before changing the view */ }
  if (!preview && id!=='whiteboard') { try { localStorage.setItem(`classnote.display-os.app.${terminalId}`,id); } catch {} }
  renderApp(id); renderDock(); sendHeartbeat();
}
async function openApp(id) {
  if(id==='whiteboard'&&activeApp!=='whiteboard'){
    try{await setBoardOwnership(true);}catch(error){setStatus(`白板暂不可用：${error.message}`,'error',6000);return;}
  }
  if(activeApp==='whiteboard'&&id!=='whiteboard'){await setBoardOwnership(false).catch(()=>{});clearBoard();boardContext=null;}
  selectedEntryId=null;
  if(id==='knowledge') await loadKnowledge();
  if(['information','courses','announcements','timer','media'].includes(id)) await refreshState({quiet:true});
  setActiveApp(id);
}
async function closeToHome() { if(activeApp==='whiteboard'){await setBoardOwnership(false).catch(()=>{});clearBoard();boardContext=null;}selectedEntryId=null;setActiveApp('home'); }
async function loadKnowledge(){try{const result=await api('/api/knowledge');entries=Array.isArray(result)?result:[];}catch(error){setStatus(`知识内容暂时无法读取：${error.message}`,'error',5000);}}
async function refreshState({quiet=false}={}) {
  try {
    const remote=await api(`/api/display/state`);
    currentState=remote;lastServerAt=Date.now();applyConfig();
    if (!preview) {
      const system=currentSystem();
      if(system.desired_system!=='display-os') { location.replace('/display.html'); return remote; }
    }
    if(activeApp==='knowledge'&&!selectedEntryId) await loadKnowledge();
    else if(activeApp==='information'||activeApp==='courses'||activeApp==='timer'||activeApp==='announcements') {
      const oldScroll=workspace.scrollTop;renderApp(activeApp);workspace.scrollTop=oldScroll;
    } else if(activeApp==='media') renderMedia();
    if(!quiet) setStatus('', 'info');
    renderDock();
    return remote;
  } catch(error) {
    if (!quiet) setStatus(`连接异常：${error.message}`,'error');
    if(error.status===409&&error.data?.pairing_required&&!preview) void beginPairing();
    throw error;
  }
}
async function beginPairing(){
  try{const result=await api('/api/display/pairing-code',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'ClassNote Display OS'}});if(result.paired){location.reload();return;}pairCode=result.code||'';workspace.innerHTML=`<section class="dos-pairing"><h1>绑定教室终端</h1><p>在管理端进入终端管理，输入此配对码。</p><strong>${escapeHtml(pairCode||'正在生成…')}</strong><small>${escapeHtml(dateString(result.expires_at))} 失效</small></section>`;const watch=setInterval(async()=>{try{const status=await api('/api/display/pairing-status',{method:'POST',body:{terminal_id:terminalId,code:pairCode}});if(status.paired){clearInterval(watch);location.reload();}}catch{}},3000);}catch(error){setStatus(`无法生成配对码：${error.message}`,'error');}
}
async function sendHeartbeat() {
  if(preview||heartbeatBusy||!currentState)return;
  heartbeatBusy=true;
  try{
    const state=currentSystem();
    await api('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,kind:'screen',terminal_name:'ClassNote 教室大屏 · Display OS',system_id:'display-os',system_revision:Number(state.system_revision||0),display_os_config_revision:appliedConfigRevision,mode:appMode(activeApp),entry_id:selectedEntryId,page:1,resolution:`${screen.width}x${screen.height}`,user_agent:navigator.userAgent.slice(0,512),uptime_seconds:Math.floor((Date.now()-startedAt)/1000),received_config_revision:Number(currentState.config_revision||0),applied_config_revision:Number(currentState.config_revision||0),received_control_revision:Number(currentState.control?.revision||0),applied_control_revision:Number(currentState.control?.revision||0),interaction_state:{active_tool:activeApp==='whiteboard'?'whiteboard':'display',whiteboard_active:activeApp==='whiteboard',whiteboard_local_active:activeApp==='whiteboard',fullscreen:Boolean(document.fullscreenElement),local_controls_enabled:true}}});
  }catch(error){if(navigator.onLine)setStatus(`终端同步中断：${error.message}`,'error');}
  finally{heartbeatBusy=false;}
}
async function timerAction(action){
  if(preview){setStatus('预览模式不发送计时指令。','info',2500);return;}
  const settings=currentState?.settings||{};
  try{await api('/api/display/local-control',{method:'POST',body:{action:'timer',timer_action:action,timer_type:settings.timer_type||'countdown',display_mode:settings.timer_display_mode||'fullscreen',duration_seconds:Number(settings.countdown_duration_seconds)||2700,title:settings.timer_title||'课堂计时'}});await refreshState({quiet:true});setStatus('计时指令已发送；状态以终端确认和同步数据为准。','info',3500);}catch(error){setStatus(`计时指令失败：${error.message}`,'error',5000);}
}
const clockTick = updateClock;
workspace.addEventListener('click',event=>{
  const open=event.target.closest('[data-open-app]');if(open){void openApp(open.dataset.openApp);return;}
  const entry=event.target.closest('[data-entry-id]');if(entry){selectedEntryId=entry.dataset.entryId;renderKnowledge();return;}
  const action=event.target.closest('[data-action]')?.dataset.action;if(!action)return;
  if(action==='home'){void closeToHome();return;}if(action==='launcher'){void closeToHome();return;}
  if(action==='knowledge-list'){selectedEntryId=null;renderKnowledge();return;}
  if(action==='entry-prev'||action==='entry-next'){const index=entries.findIndex(item=>String(item.id)===String(selectedEntryId));const direction=action==='entry-next'?1:-1;selectedEntryId=entries[(index+direction+entries.length)%entries.length]?.id||selectedEntryId;renderKnowledge();return;}
  if(action==='media-prev'||action==='media-next'){const items=currentState?.media_queue||[];selectedMediaIndex=(selectedMediaIndex+(action==='media-next'?1:-1)+items.length)%items.length;renderMedia();return;}
  if(action==='fullscreen'){if(document.fullscreenElement)void document.exitFullscreen?.();else void document.documentElement.requestFullscreen?.().catch(()=>setStatus('浏览器未允许全屏；请在终端本地确认。','error',4000));return;}
  if((action==='board-pen'||action==='board-eraser')&&boardContext){boardContext.tool=action==='board-pen'?'pen':'eraser';$('#dos-board-toolbar').querySelectorAll('[data-action="board-pen"],[data-action="board-eraser"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.action===action)));return;}
  if(action==='board-clear'){openClearBoardDialog();return;}if(action==='board-undo'){undoBoard();return;}if(action==='board-redo'){redoBoard();return;}
  if(action.startsWith('timer-')){void timerAction(action.slice(6));return;}
});
overlayRoot.addEventListener('click',event=>{
  if(event.target.closest('[data-action="cancel-board-clear"]')||event.target.matches('[data-board-dialog-backdrop]')){closeBoardDialog();return;}
  if(event.target.closest('[data-action="confirm-board-clear"]')){clearBoard();closeBoardDialog();setStatus('本页白板已清空。','info',1800);}
});
workspace.addEventListener('input',event=>{if(event.target.matches('[data-board-color]')&&boardContext)boardContext.color=event.target.value;});
$('#dos-dock').addEventListener('click',event=>{const button=event.target.closest('[data-open-app]');if(button)void openApp(button.dataset.openApp);});
window.addEventListener('pointermove',revealDockAtEdge,{passive:true});
window.addEventListener('pointerdown',revealDockAtEdge,{passive:true});
$('#dos-dock').addEventListener('focusin',event=>{if(event.target.closest('[data-open-app]')){dockTemporarilyVisible=true;setDockHidden(false);window.clearTimeout(dockHideTimer);}});
$('#dos-dock').addEventListener('focusout',()=>{window.clearTimeout(dockHideTimer);dockHideTimer=window.setTimeout(()=>{dockTemporarilyVisible=false;renderDock();},1800);});
$('.dos-topbar').addEventListener('click',event=>{const open=event.target.closest('[data-open-app]');if(open){void openApp(open.dataset.openApp);return;}if(event.target.closest('[data-action="home"]'))void closeToHome();else if(event.target.closest('[data-action="launcher"]'))void closeToHome();else if(event.target.closest('[data-action="fullscreen"]')){if(document.fullscreenElement)void document.exitFullscreen?.();else void document.documentElement.requestFullscreen?.().catch(()=>setStatus('浏览器未允许全屏；请在终端本地确认。','error',4000));}});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(overlayRoot.firstElementChild){closeBoardDialog();return;}if(activeApp!=='home')void closeToHome();}else if(event.key==='Home'&&event.altKey){event.preventDefault();void closeToHome();}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){void refreshState({quiet:true}).then(sendHeartbeat).catch(()=>{});}});
window.addEventListener('online',()=>{void refreshState({quiet:true}).then(sendHeartbeat).catch(()=>{});});

async function boot(){
  try{
    await refreshState({quiet:true});
    if(!preview&&currentSystem().desired_system!=='display-os'){location.replace('/display.html');return;}
    const initial=config().startup_app||'home';
    const remembered=!preview?localStorage.getItem(`classnote.display-os.app.${terminalId}`):'';
    const requested=apps.some(item=>item.id===params.get('app'))?params.get('app'):apps.some(item=>item.id===remembered)?remembered:initial;
    await openApp(requested);
    window.dispatchEvent(new Event('classnote-display-os-ready'));
    updateClock();
    if(!preview){await sendHeartbeat();intervalId=window.setInterval(async()=>{try{await refreshState({quiet:true});await sendHeartbeat();}catch{}},5000);}
  }catch(error){
    if(error.status===409&&error.data?.pairing_required&&!preview){await beginPairing();return;}
    setStatus(`Display OS 启动失败：${error.message}`,'error');
    if(!preview){
      try{await api('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,kind:'screen',system_id:'classic',system_revision:Number(currentSystem().system_revision||0),system_error:`Display OS 初始化失败：${error.message}`}});}catch{}
      // Keep the recovery marker even when the first rollback heartbeat failed.
      // Classic OS then remains the safe fallback and retries the rollback when
      // connectivity returns instead of redirecting straight back to Display OS.
      window.setTimeout(()=>location.replace('/display.html?recover=classic'),800);
    }
  }
}
let clockIntervalId = 0;
function syncClockTicker(){
  if(document.visibilityState==='visible'&&!clockIntervalId)clockIntervalId=window.setInterval(clockTick,1000);
  else if(document.visibilityState!=='visible'&&clockIntervalId){window.clearInterval(clockIntervalId);clockIntervalId=0;}
}
document.addEventListener('visibilitychange',syncClockTicker);
syncClockTicker();
window.addEventListener('pagehide',()=>{
  window.clearInterval(intervalId);
  window.clearInterval(clockIntervalId);
  if(activeApp==='whiteboard'){
    // A normal fetch is cancelled as the page is torn down, which can leave a
    // short-lived remote whiteboard ownership lease behind. Use a bounded
    // keepalive request so the server receives the release during navigation.
    if(!preview){
      void fetch('/api/display/whiteboard/ownership',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,
        headers:requestHeaders({'Content-Type':'application/json'}),body:JSON.stringify({active:false})}).catch(()=>{});
    }
    clearBoard();
  }
});
void boot();
