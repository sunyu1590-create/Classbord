(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const buildAsset = path => {
    const version = document.querySelector('meta[name="classnote-build"]')?.content;
    return version ? `${path}?v=${encodeURIComponent(version)}` : path;
  };
  const markdown = window.createClassNoteMarkdown();

  const titles = { dashboard: '总览', library: '知识库', queue: '展示', more:'功能中心', editor: '编辑器', drafts: '草稿', scheduled: '待发布', trash: '回收站', classes: '班级管理', courses: '课程表', tasks: '学习任务', announcements: '班级公告', timers: '课堂计时', 'special-schedule':'临时调课', whiteboard:'电子白板', layouts:'信息布局', plans:'自动展示计划', scenarios:'教学场景', media:'媒体库', 'media-preview':'媒体预览', search:'搜索', shortcuts:'快捷操作', settings: '系统设置', help:'帮助中心', about:'关于', changelog:'更新日志', privacy:'隐私与数据安全', licenses:'开源许可', runtime:'服务器与运行环境' };
  const pageContexts = Object.freeze({
    dashboard: { level: 'primary', terminal: 'full' }, queue: { level: 'primary', terminal: 'full' }, library: { level: 'primary', terminal: 'hidden' },
    more: { level: 'secondary', terminal: 'hidden', feature: true }, editor: { level: 'immersive', terminal: 'hidden', immersive: true },
    whiteboard: { level: 'immersive', terminal: 'hidden', immersive: true }, layouts: { level: 'immersive', terminal: 'hidden', immersive: true },
    'media-preview': { level: 'immersive', terminal: 'hidden', immersive: true },
    drafts: { level: 'secondary', terminal: 'hidden' }, scheduled: { level: 'secondary', terminal: 'hidden' }, trash: { level: 'secondary', terminal: 'hidden' },
    classes: { level: 'secondary', terminal: 'integrated' }, courses: { level: 'secondary', terminal: 'hidden' }, tasks: { level: 'secondary', terminal: 'hidden' }, announcements: { level: 'secondary', terminal: 'hidden' }, timers: { level: 'secondary', terminal: 'hidden' }, 'special-schedule': { level: 'secondary', terminal: 'hidden' }, media: { level: 'secondary', terminal: 'hidden' }, plans: { level: 'secondary', terminal: 'hidden' }, scenarios: { level: 'secondary', terminal: 'hidden' }, search: { level: 'secondary', terminal: 'hidden' }, shortcuts: { level: 'secondary', terminal: 'hidden' }, settings: { level: 'secondary', terminal: 'hidden' }, help: { level: 'secondary', terminal: 'hidden' }, about: { level: 'secondary', terminal: 'hidden' }, changelog: { level: 'tertiary', terminal: 'hidden' }, privacy: { level: 'tertiary', terminal: 'hidden' }, licenses: { level: 'tertiary', terminal: 'hidden' }, runtime: { level: 'tertiary', terminal: 'hidden' }
  });
  const pageContextFor = view => pageContexts[view] || { level: 'secondary', terminal: 'hidden' };
  const buttonIcons = {
    '新建知识点': 'plus', '创建今日知识点': 'plus', '编辑': 'pencil', '继续编辑': 'pencil', '版本': 'file-clock',
    '比较': 'sliders-horizontal', '恢复': 'rotate-ccw', '永久删除': 'trash-2', '移除': 'x', '取消': 'x',
    '加入队列': 'list-video', '重新展示': 'monitor-play', '复制': 'copy', '预览': 'eye', '下载': 'download',
    '保存': 'save', '发布': 'monitor-play', '重试': 'refresh-cw', '上移': 'chevron-up', '下移': 'chevron-down'
  };
  const pageLimit = 40;
  const defaultDisplaySettings = Object.freeze({
    mode: 'standard', theme: 'dark', title_size: 58, body_size: 30, line_height: 1.7,
    library_visible: true, library_width: 23, show_brand: true, show_clock: true,
    hide_header_in_immersive: false, empty_strategy: 'latest',
    wake_on_publish: true, auto_page_turn: false, page_interval: 12,
    layout: 'standard', black_screen: false, frozen: false, auto_play: false, loop_playback: true, switch_interval: 30, local_controls_enabled: true,
    desktop_clock_style: 'digital', desktop_clock_hour12: false, desktop_clock_seconds: false, desktop_clock_ampm: false,
    desktop_clock_colon: 'solid', desktop_clock_date: true, desktop_clock_weekday: true, desktop_clock_date_format: 'long',
    desktop_clock_date_size: 24, desktop_clock_date_color: '#C4C4C4', desktop_clock_date_weight: 450,
    desktop_clock_weekday_size: 20, desktop_clock_weekday_color: '#929292', desktop_clock_weekday_weight: 400,
    desktop_clock_position: 'center', desktop_clock_align: 'center', desktop_clock_size: 190, desktop_clock_color: '#F2F2F2',
    desktop_clock_font: 'oppo-sans', desktop_clock_custom_font_id: '', desktop_clock_weight: 350, desktop_clock_opacity: 1,
    desktop_clock_letter_spacing: -.075, desktop_clock_shadow: .15, desktop_clock_dot_shape: 'circle', desktop_clock_dot_size: 7,
    desktop_clock_dot_gap: 7, desktop_clock_digit_brightness: 1, desktop_clock_seven_glow: .35, desktop_clock_seven_off_segments: .12,
    desktop_clock_flip_animation: true, desktop_clock_flip_speed: .24, desktop_clock_outline_width: 2, desktop_clock_pixel_size: 6,
    desktop_clock_particle_size: 2, desktop_clock_particle_density: .62, desktop_clock_particle_speed: 1, desktop_clock_effects: 'subtle',
    desktop_clock_number_particles: true, desktop_clock_background_particles: false, desktop_clock_background: '#050608', desktop_clock_brightness: 1,
    desktop_clock_layouts: [], desktop_clock_active_layout_id: 'default', countdown_title: '', countdown_mode: 'duration',
    countdown_duration_seconds: 2700, countdown_target_at: '', countdown_end_at: '',
    countdown_remaining_seconds: 2700, countdown_status: 'idle', countdown_end_behavior: 'hold',
    timer_type: 'countdown', timer_title: '', timer_status: 'idle', timer_started_at: '',
    timer_elapsed_seconds: 0, timer_focus_seconds: 1500, timer_break_seconds: 300,
    timer_focus_cycles: 4, timer_cycle_index: 1, timer_phase: 'focus',
    information_layout: 'main-aside', information_dynamic_mode:'smart', information_priority_profile:'balanced',
    information_clock: true, information_today: true, information_latest: true, information_show_courses:true,
    information_show_tasks:true, information_show_announcements:true, information_show_events:true,
    time_zone: 'Asia/Shanghai', image_zoom_enabled: true, image_double_tap_zoom: true,
    image_zoom_max: 3, image_default_fit: 'contain', whiteboard_smoothing: 'standard', whiteboard_stylus_priority: false,
    whiteboard_finger_writing: true, toolbar_auto_hide_seconds: 4, toolbar_fixed_visible: false
  });
  let csrfToken = '';
  let libraryMode = 'published';
  let libraryPage = 'home';
  let knowledgeBulkMode = false;
  let knowledgeBulkPortalMarker = null;
  let calendarMonth = new Date().toISOString().slice(0, 7);
  let libraryOffset = 0;
  let libraryHasMore = false;
  let recentOffset = 0;
  let recentHasMore = false;
  let libraryRequest = 0;
  let knowledgeMetadata = { subjects: [], tags: [] };
  let knowledgeMetadataClassId = '';
  let knowledgeMetadataLoaded = false;
  let knowledgeMetadataRequest = null;
  let searchTimer = 0;
  let autosaveTimer = 0;
  let pendingAutosave = Promise.resolve();
  let editorPublished = false;
  let scheduledId = null;
  let editorSnapshot = '';
  let currentView = 'dashboard';
  let returnView = 'dashboard';
  let featureCenterOriginView = 'dashboard';
  let featureSubpageFromCenter = false;
  let navigationReady = false;
  let internalHistoryDepth = 0;
  let allowBrowserPop = false;
  let workspaceInitialized = false;
  let savedTheme = 'system';
  let adminSecuritySettings = { login_enabled: true, has_password: false, updated_at: '' };
  let displaySettings = { ...defaultDisplaySettings };
  let displayState = { control: { source: 'history', entry_id: null, page: 1, revision: 0 } };
  let dashboardPreviousMode = 'standard';
  let displayStatus = null;
  let displayEntries = { history: [], queue: [] };
  let displaySettingsTimer = 0;
  let displaySettingsCenterBuilt = false;
  let displaySettingsCurrentSubpage = '';
  let displaySettingsOpen = false;
  let displaySettingsPreviousScroll = 0;
  let displaySettingsHomeScroll = 0;
  let displaySettingsClockTimer = 0;
  let pendingDisplayMode = '';
  let displayConfigPresets = [];
  const displayQuickPreviousModes = new Map();
  let displayStatusTimer = 0;
  let displayStatusBusy = false;
  let displayControlRequest = Promise.resolve();
  let timerCenterInterval = 0;
  let publishInFlight = false;
  let publishIntent = { fingerprint: '', requestId: '' };
  let workspacePreferences = { quick_tools:[],search_history:[] };
  let layoutWidgets = [];
  let layoutEditingId = '';
  let layoutSelectedIds = new Set();
  let layoutUndoStack = [];
  let layoutRedoStack = [];
  let layoutDraftTouched = false;
  let layoutTargetTerminalId = '';
  let layoutSelectedType = 'clock';
  let layoutDeviceRows = [];
  let layoutPreviewFrameReady = false;
  let mediaAssets = [];
  let mediaQueue = [];
  let mediaCollections = [];
  let mediaPlaylists = [];
  let mediaTrash = [];
  let mediaCollectionId = '';
  let mediaPlaylistId = '';
  let mediaPreviewItem = null;
  let mediaPreviewReturnView = 'media';
  let mediaPreviewItems = [];
  let mediaPreviewIndex = 0;
  let mediaPreviewPage = 1;
  let mediaPreviewZoom = 1;
  let mediaPreviewRotation = 0;
  let preserveMediaPanelOnReturn = false;
  let mediaUploadXhr = null;
  let taskRowsCache = [];
  let taskBatchMode = false;
  let taskSelectedIds = new Set();
  let whiteboardDocument = { strokes:[],redo:[] };
  let whiteboardRevision = 0;
  let whiteboardDrawing = null;
  let whiteboardOwnership = { state:'DISCONNECTED', local_active:false, remote_active:false };
  let whiteboardRemoteSessionId = '';
  let whiteboardRenewTicks = 0;
  const whiteboardBrushProfileKey = 'classnote.remote-whiteboard.brushes.v1';
  const whiteboardBrushDefaults = {
    pen:{color:'#24262B',width:4}, ballpoint:{color:'#D76A68',width:3},
    pencil:{color:'#24262B',width:3}, marker:{color:'#E6C354',width:12},
    brush:{color:'#5E8BC5',width:7}, eraser:{color:'#FFFFFF',width:18}, line:{color:'#24262B',width:4},
    arrow:{color:'#24262B',width:4}, rect:{color:'#24262B',width:4},
    ellipse:{color:'#24262B',width:4}, text:{color:'#24262B',width:4}
  };
  let whiteboardBrushProfiles = (() => {
    try {
      const stored=JSON.parse(localStorage.getItem(whiteboardBrushProfileKey)||'{}');
      return Object.fromEntries(Object.entries(whiteboardBrushDefaults).map(([tool,defaults])=>{
        const value=stored[tool]&&typeof stored[tool]==='object'?stored[tool]:{};
        return [tool,{color:/^#[0-9a-f]{6}$/i.test(value.color||'')?value.color.toUpperCase():defaults.color,width:Math.max(1,Math.min(24,Number(value.width)||defaults.width))}];
      }));
    } catch { return Object.fromEntries(Object.entries(whiteboardBrushDefaults).map(([tool,value])=>[tool,{...value}])); }
  })();
  let globalSearchTimer = 0;
  let onboardingStep = 0;
  let onboardingStatusTimer = 0;
  let classRows = [];
  let classDevices = [];
  let classDevicesClassId = 'default';
  let classDevicesLoading = false;
  let classDevicesReloadRequested = false;
  let classDevicesLoadPromise = null;
  let classDevicesLoadError = '';
  let classDevicesLoadAttempted = false;
  let classDevicesRefreshedAt = 0;
  let activeClassId = 'default';
  let activeDisplayTerminalId = '';
  let globalCommandTasks = [];
  let selectedBatchTerminalIds = new Set();
  let globalCommandPollTimer = 0;
  let globalCommandPollBusy = false;
  let globalDevicePanelOpen = false;
  let classCopyEntries = [];
  const selectedClassCopyEntries = new Map();
  const selectedKnowledgeEntries = new Map();
  let desktopClockFonts = [];
  let desktopClockMedia = [];
  let toastQueue = [];
  let activeToast = null;
  let toastTimer = 0;
  let toastRemaining = 0;
  let toastStartedAt = 0;
  const loadedViews = new Set();
  const scrollPositions = new Map();

  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const localDateAfter = days => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const modeName = mode => ({ standard:'标准展示', immersive:'沉浸教学', desktop_clock:'桌面时钟', countdown:'课堂计时', information:'综合信息', custom_information:'综合信息', information_custom:'综合信息', media:'媒体展示', whiteboard:'电子白板' }[mode] || '标准展示');
  const formatDate = value => String(value || '').slice(0, 10);
  const formatTime = value => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  };
  const formatClock = value => new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(value);
  const formatRuntime = seconds => {
    let rest = Math.max(0, Math.floor(Number(seconds) || 0));
    const days = Math.floor(rest / 86400); rest %= 86400;
    const hours = Math.floor(rest / 3600); rest %= 3600;
    const minutes = Math.floor(rest / 60);
    return [days ? `${days}天` : '', hours ? `${hours}小时` : '', minutes ? `${minutes}分` : ''].filter(Boolean).join(' ') || '<1分';
  };
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function icon(name, className = 'ui-icon') {
    const img = document.createElement('img');
    img.className = className;
    img.src = `/assets/icons/${name}.svg`;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    return img;
  }
  function hydrateIcons(root = document) {
    for (const placeholder of root.querySelectorAll('[data-lucide]')) {
      placeholder.replaceWith(icon(placeholder.dataset.lucide));
    }
  }
  function previewText(content) {
    const temp = document.createElement('div');
    temp.innerHTML = markdown.render(String(content || ''));
    return (temp.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function renderMedia(container) {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video');
      video.controls = true; video.preload = 'metadata'; video.src = href; video.className = 'display-markdown-video';
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for(const link of container.querySelectorAll('a[href]')){const href=link.getAttribute('href')||'';if(!/^\/api\/media\/pdf\/[A-Za-z0-9_-]{20,80}$/.test(href))continue;const frame=document.createElement('iframe');frame.src=href;frame.title=link.textContent||'PDF 课件';frame.loading='lazy';frame.className='display-markdown-pdf';link.replaceWith(frame);}
    for (const image of container.querySelectorAll('img')) {
      image.loading = 'lazy'; image.classList.add('display-markdown-image');
    }
  }
  function toast(message, type = 'success', action = null) {
    const region = $('#toast-region');
    if (!region || !String(message || '').trim()) return;
    const text = String(message).trim();
    if (type !== 'error' && /等待(?:教室)?大屏确认|等待终端确认|终端已接收.*正在应用/u.test(text) && globalCommandTasks.some(task => ['pending','received'].includes(task.status))) return;
    const key = `${type}:${text}`;
    if (activeToast?.key === key || toastQueue.some(item => item.key === key)) return;
    const notice = { key, message: text, type, action, duration: type === 'error' ? 3000 : 1700 };
    if (type === 'error') toastQueue.unshift(notice); else toastQueue.push(notice);
    if (toastQueue.length > 8) toastQueue = toastQueue.filter((item, index, list) => list.findIndex(other => other.key === item.key) === index).slice(-8);
    showNextToast();
  }
  function syncToastPosition() {
    const region = $('#toast-region');
    if (!region) return;
    // Keep the floating notice below the active page heading instead of covering
    // the title/back control. The course editor has its own heading while open.
    const courseForm = $('#course-form');
    const anchor = courseForm && !courseForm.hidden ? courseForm.querySelector(':scope > header') : $('.app-topbar');
    const rect = anchor?.getBoundingClientRect();
    const viewTop = window.visualViewport?.offsetTop || 0;
    const viewBottom = viewTop + (window.visualViewport?.height || window.innerHeight);
    const activePanel = $('.view-panel:not([hidden])');
    const panelRect = activePanel?.getBoundingClientRect();
    const toastHeight = 42;
    const top = rect ? Math.ceil(rect.bottom + 8) : Math.ceil(viewTop + 12);
    const topLaneAvailable = rect && rect.bottom > viewTop - 4 && rect.bottom < viewBottom - 40 && (!panelRect || panelRect.top - top >= toastHeight + 8);
    if (topLaneAvailable) {
      region.style.top = `${top}px`;
      region.style.bottom = 'auto';
      return;
    }
    const dock = $('.mobile-dock');
    const dockRect = dock?.getBoundingClientRect();
    const dockVisible = dockRect && getComputedStyle(dock).display !== 'none' && dockRect.height > 0 && dockRect.top < viewBottom;
    const bottomClearance = dockVisible ? window.innerHeight - dockRect.top + 8 : window.innerHeight - viewBottom + 12;
    region.style.top = 'auto';
    region.style.bottom = `${Math.max(12, Math.ceil(bottomClearance))}px`;
  }
  function showNextToast() {
    if (activeToast || !toastQueue.length) return;
    const notice = toastQueue.shift();
    const region = $('#toast-region');
    syncToastPosition();
    const item = element('div', `toast${notice.type === 'error' ? ' is-error' : notice.type === 'success' ? ' is-success' : ''}`);
    item.setAttribute('role', notice.type === 'error' ? 'alert' : 'status');
    item.append(icon(notice.type === 'error' ? 'circle-alert' : notice.type === 'success' ? 'circle-check' : 'info', 'ui-icon toast-icon'));
    item.append(element('span', 'toast-message', notice.message));
    if (notice.action) {
      const button = element('button', 'text-link toast-action', notice.action.label);
      button.type = 'button';
      button.addEventListener('click', () => { const run = notice.action.run; finishToast(); Promise.resolve().then(run).catch(error => toast(error.message || '操作失败。', 'error')); });
      item.append(button);
    }
    region.replaceChildren(item);
    activeToast = { ...notice, node: item };
    toastRemaining = notice.duration;
    toastStartedAt = performance.now();
    toastTimer = window.setTimeout(finishToast, toastRemaining);
  }
  function finishToast() {
    window.clearTimeout(toastTimer); toastTimer = 0;
    const item = activeToast?.node;
    activeToast = null;
    if (item) { item.classList.add('is-leaving'); window.setTimeout(() => item.remove(), 170); }
    window.setTimeout(showNextToast, item ? 180 : 0);
  }
  function pauseToast() {
    if (!activeToast || !toastTimer) return;
    window.clearTimeout(toastTimer); toastTimer = 0;
    toastRemaining = Math.max(0, toastRemaining - (performance.now() - toastStartedAt));
  }
  function resumeToast() {
    if (!activeToast || toastTimer) return;
    toastStartedAt = performance.now();
    toastTimer = window.setTimeout(finishToast, toastRemaining);
  }
  class ApiError extends Error {
    constructor(message, status, data) { super(message); this.status = status; this.data = data; }
  }
  async function api(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    const apiPath = new URL(url, location.origin).pathname;
    if (activeDisplayTerminalId && /^\/api\/admin\/(?:display(?:\/|$)|whiteboard(?:\/|$)|display-config\/|desktop-clock\/fonts(?:\/|$)|display-scenarios(?:\/|$)|information-layouts\/[^/]+\/activate$|media\/(?:queue(?:\/|$)|play$|playlists\/[^/]+\/apply$))/.test(apiPath) && !headers.has('X-ClassNote-Target-Terminal')) {
      headers.set('X-ClassNote-Target-Terminal', activeDisplayTerminalId);
    }
    let body = options.body;
    if (body !== undefined && !(body instanceof FormData) && !(body instanceof Blob) && typeof body !== 'string') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) headers.set('X-CSRF-Token', csrfToken);
    const { timeoutMs = 30000, signal: externalSignal, ...fetchOptions } = options;
    const controller = new AbortController();
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const abortExternal = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    else externalSignal?.addEventListener('abort', abortExternal, { once: true });
    let response;
    try {
      response = await fetch(url, { ...fetchOptions, method, headers, body, credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
    } catch (cause) {
      const message = timedOut ? '请求超时，内容仍保留；可以安全重试。' : externalSignal?.aborted ? '请求已取消，内容仍保留。' : '网络连接失败，内容仍保留；请检查网络后重试。';
      throw new ApiError(message, 0, null);
    } finally {
      window.clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', abortExternal);
    }
    const result = await response.json().catch(() => ({ success: false, message: '服务器响应无法解析。' }));
    if (!response.ok || result.success === false) {
      const requestId = response.headers.get('X-Request-Id');
      if (response.status === 401 && String(url).startsWith('/api/admin/') && !String(url).startsWith('/api/admin/login')) {
        showAuthGate('管理会话已失效，请重新登录。', true);
      }
      throw new ApiError(result.message || `请求失败 (${response.status})`, response.status, { ...(result.data || {}), request_id: requestId });
    }
    if (['POST','PUT','PATCH','DELETE'].includes(method)) rememberDisplayCommands(result.data);
    return result.data;
  }
  function globalCommandStorageKey(){return `classnote.display-command-tasks.${activeClassId}`;}
  function saveGlobalCommandTasks(){try{localStorage.setItem(globalCommandStorageKey(),JSON.stringify(globalCommandTasks.slice(-50)));}catch{}}
  function loadGlobalCommandTasks(){try{const parsed=JSON.parse(localStorage.getItem(globalCommandStorageKey())||'[]');globalCommandTasks=Array.isArray(parsed)?parsed.filter(item=>item&&typeof item.command_id==='string'):[];}catch{globalCommandTasks=[];}renderGlobalCommandTasks();}
  function rememberDisplayCommands(data){
    const found=[];const visit=(value,depth=0)=>{if(!value||typeof value!=='object'||depth>5)return;if(typeof value.command_id==='string'&&typeof value.command_type==='string'&&value.target_terminal_id){found.push(value);return;}for(const [key,child]of Object.entries(value)){if(['command','devices','results','items'].includes(key))Array.isArray(child)?child.forEach(item=>visit(item,depth+1)):visit(child,depth+1);}};visit(data);
    if(!found.length)return;const byId=new Map(globalCommandTasks.map(item=>[item.command_id,item]));
    for(const command of found){const previous=byId.get(command.command_id)||{};byId.set(command.command_id,{...previous,command_id:command.command_id,command_type:command.command_type,target_terminal_id:command.target_terminal_id,status:command.status||'pending',created_at:command.created_at||previous.created_at||new Date().toISOString(),terminal_name:command.terminal_name||classDevices.find(device=>device.terminal_id===command.target_terminal_id)?.terminal_name||'教室大屏',error:command.error||''});}
    globalCommandTasks=[...byId.values()].slice(-50);saveGlobalCommandTasks();renderGlobalCommandTasks();
  }
  const commandStatusLabel=status=>({pending:'等待终端确认',received:'终端已接收 · 正在应用',applied:'指令执行成功',failed:'终端执行失败',expired:'超时或被较新指令替代'})[status]||'状态未知';
  function renderGlobalCommandTasks(){
    const host=$('#global-command-task'),summary=$('#global-command-summary'),count=$('#global-command-count'),list=$('#global-command-list'),dismiss=$('#global-command-dismiss');if(!host||!summary||!count||!list)return;
    const now=Date.now();globalCommandTasks=globalCommandTasks.filter(item=>!(item.status==='applied'&&now-(Date.parse(item.applied_at||item.finished_at||item.created_at)||now)>7000));
    const active=globalCommandTasks.filter(item=>['pending','received'].includes(item.status)),failed=globalCommandTasks.filter(item=>['failed','expired'].includes(item.status)),recent=globalCommandTasks.filter(item=>item.status==='applied'),visible=[...active,...failed,...recent].slice(-20);
    host.hidden=visible.length===0;if(host.hidden){updateGlobalFloatVisibility();return;}
    const finished=visible.filter(item=>['applied','failed','expired'].includes(item.status));
    const terminalCount=new Set(visible.map(item=>item.target_terminal_id)).size;
    summary.textContent=active.length?(active.some(item=>item.status==='received')?`终端已接收 · 正在应用${terminalCount>1?` · ${active.length}/${terminalCount}`:''}`:terminalCount>1?`等待确认 · ${active.length}/${terminalCount}`:'等待终端确认…'):failed.length?(failed.length>1?`部分失败 · ${failed.length}/${terminalCount}`:'终端命令未完成'):'指令执行成功';
    count.textContent=terminalCount>1?`${terminalCount} 台终端`:'';
    dismiss.hidden=failed.length===0;host.dataset.state=active.length?'pending':failed.length?'failed':'success';
    list.replaceChildren();
    for(const task of visible){const row=element('div','global-command-row');const label=element('div','global-command-row-copy');label.append(element('strong','',task.terminal_name||'教室大屏'),element('small','',`${commandStatusLabel(task.status)}${task.error?` · ${task.error}`:''}`));row.append(label);if(['failed','expired'].includes(task.status)){const retry=element('button','global-command-retry','重发当前状态');retry.type='button';retry.dataset.retryCommand=task.command_id;row.append(retry);}list.append(row);}
    saveGlobalCommandTasks();
    updateGlobalFloatVisibility();
  }
  async function pollGlobalCommandTasks(){
    if(globalCommandPollBusy||document.visibilityState==='hidden'||$('#admin-shell')?.hidden)return;globalCommandPollBusy=true;
    try{
      const ids=globalCommandTasks.map(item=>item.command_id).slice(-50),query=ids.length?`?ids=${encodeURIComponent(ids.join(','))}`:'?active=1';
      const rows=await api(`/api/admin/display/commands${query}`,{timeoutMs:6000});
      if(Array.isArray(rows)){
        const byId=new Map(globalCommandTasks.map(item=>[item.command_id,item]));
        for(const row of rows){const previous=byId.get(row.command_id)||{};byId.set(row.command_id,{...previous,...row,status:row.status||previous.status,finished_at:['applied','failed','expired'].includes(row.status)?(previous.finished_at||row.applied_at||new Date().toISOString()):''});}
        globalCommandTasks=[...byId.values()].slice(-50);saveGlobalCommandTasks();renderGlobalCommandTasks();
      }
    }catch{}finally{globalCommandPollBusy=false;}
  }
  function startGlobalCommandPolling(){window.clearInterval(globalCommandPollTimer);void pollGlobalCommandTasks();globalCommandPollTimer=window.setInterval(pollGlobalCommandTasks,2500);}
  function updateGlobalFloatVisibility(){
    const floats=$('#admin-global-floats'),device=$('#global-device-control'),command=$('#global-command-task');if(!floats||!device||!command)return;
    const viewport=window.visualViewport;
    const keyboardOpen=Boolean(viewport&&window.innerHeight-viewport.height>150);
    document.body.classList.toggle('global-keyboard-open',keyboardOpen);
    const blockingDialog=[...document.querySelectorAll('dialog[open]')].some(dialog=>dialog.id!=='class-switch-sheet');
    const onboardingOpen=$('#onboarding-panel')&&!$('#onboarding-panel').hidden;
    const context=pageContextFor(currentView);
    const locked=document.body.classList.contains('is-editing')||Boolean(context.immersive)||displaySettingsOpen||blockingDialog||onboardingOpen||!$('#admin-shell')||$('#admin-shell').hidden;
    const showDevice=!locked&&!keyboardOpen&&context.terminal==='full';
    const showCommand=!locked&&!keyboardOpen&&!context.feature&&!command.hidden;
    device.hidden=!showDevice;
    floats.dataset.commandSuppressed=String(!showCommand);
    floats.hidden=!showDevice&&!showCommand;
    if(!showDevice)setGlobalDevicePanel(false);
    if(viewport){const inset=Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop);document.documentElement.style.setProperty('--global-viewport-inset',`${inset}px`);}
  }
  function setGlobalDevicePanel(open){
    globalDevicePanelOpen=Boolean(open);
    const panel=$('#global-device-panel'),button=$('#global-device-capsule');
    if(panel)panel.hidden=!globalDevicePanelOpen;
    if(button)button.setAttribute('aria-expanded',String(globalDevicePanelOpen));
  }
  function renderGlobalDeviceSummary(current,bound){
    const name=$('#global-device-name'),state=$('#global-device-state'),button=$('#global-device-capsule');
    if(name)name.textContent=current?.terminal_name|| (classDevicesLoading?'读取终端…':classDevicesLoadError?'终端状态读取失败':bound.length?'选择教室大屏':'未绑定大屏');
    if(state){const online=bound.filter(item=>item.online_state==='online').length;const connection=current?(current.online_state==='online'?'在线':current.online_state==='unstable'?'连接不稳定':'离线 · 显示最后状态'):classDevicesLoading?'正在刷新':classDevicesLoadError?'读取失败 · 可重试':classDevicesLoadAttempted?`${online}/${bound.length} 台在线`:'连接状态读取中';const mode=current?.terminal?.mode||current?.device_display?.mode;state.textContent=mode?`${connection} · ${modeName(mode)}`:connection;}
    if(button){button.dataset.state=current?.online_state|| (classDevicesLoadError?'error':'unknown');button.setAttribute('aria-label',`${name?.textContent||'教室大屏'}，${state?.textContent||''}；打开班级和终端管理`);}
  }
  function retryGlobalCommand(commandId){
    const task=globalCommandTasks.find(item=>item.command_id===commandId);if(!task)return;
    const button=$(`[data-retry-command="${CSS.escape(commandId)}"]`);if(button){button.disabled=true;button.textContent='正在重发…';}
    api(`/api/admin/display/commands/${encodeURIComponent(commandId)}/retry`,{method:'POST',body:{}}).then(()=>toast('已重新发送当前展示状态，等待终端真实回执。','info')).catch(error=>{toast(error.message,'error');if(button){button.disabled=false;button.textContent='重发当前状态';}});
  }
  const quickToolCatalog = {
    courses:['课程表','calendar-days'],tasks:['学习任务','list-checks'],announcements:['班级公告','megaphone'],timers:['课堂计时','timer'],
    library:['知识库','library-big'],settings:['系统设置','settings'],
    whiteboard:['电子白板','square-pen'],layouts:['信息布局','layout-grid'],plans:['展示计划','calendar-clock'],scenarios:['教学场景','panels-top-left'],
    media:['媒体库','images'],search:['搜索','search'],'special-schedule':['临时调课','calendar-plus'],dashboard:['控制中心','layout-dashboard'],
    'display-control':['展示控制','monitor-play'],'display-settings':['大屏设置','sliders-horizontal'],drafts:['草稿','file-pen'],
    scheduled:['待发布','clock'],trash:['回收站','trash-2']
  };
  const canonicalQuickToolId = id => id === 'queue' ? 'display-control' : id;
  const normalizeQuickTools = ids => [...new Set((Array.isArray(ids) ? ids : []).map(canonicalQuickToolId).filter(id => quickToolCatalog[id]))];
  const quickView=id=>id==='display-control'?'queue':id;
  async function loadWorkspacePreferences(){try{workspacePreferences=await api('/api/admin/workspace/preferences');workspacePreferences.quick_tools=normalizeQuickTools(workspacePreferences.quick_tools);renderQuickTools();renderSearchHistory();}catch(error){toast(error.message,'error');}}
  function renderQuickTools(){
    const host=$('.teaching-tools-grid');if(!host)return;
    const ids=normalizeQuickTools(workspacePreferences.quick_tools?.length?workspacePreferences.quick_tools:['courses','timers','announcements','whiteboard','media','tasks','layouts','plans']);
    host.replaceChildren();for(const id of ids){const [label,iconName]=quickToolCatalog[id];const button=element('button','teaching-tool');button.type='button';button.dataset.view=quickView(id);button.append(icon(iconName),element('span','',label));host.append(button);}
  }
  async function saveWorkspacePreferences(patch){
    if (Object.hasOwn(patch, 'quick_tools')) patch = { ...patch, quick_tools: normalizeQuickTools(patch.quick_tools) };
    workspacePreferences={...workspacePreferences,...patch};
    workspacePreferences=await api('/api/admin/workspace/preferences',{method:'PUT',body:workspacePreferences});
    renderQuickTools();renderSearchHistory();return workspacePreferences;
  }
  let shortcutDraft=[];
  function renderShortcutEditor(){
    const host=$('#shortcut-list');if(!host)return;
    if(!shortcutDraft.length)shortcutDraft=normalizeQuickTools(workspacePreferences.quick_tools?.length?workspacePreferences.quick_tools:['courses','timers','announcements','whiteboard','media','tasks','layouts','plans']);
    host.replaceChildren();
    for(const [id,[label,iconName]]of Object.entries(quickToolCatalog)){
      const row=element('div','workspace-card');const main=element('div');main.append(element('strong','',label));
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='setting-switch';checkbox.checked=shortcutDraft.includes(id);checkbox.setAttribute('aria-label',`将${label}加入首页`);
      checkbox.addEventListener('change',()=>{if(checkbox.checked){if(shortcutDraft.length>=12){checkbox.checked=false;toast('首页最多显示 12 个快捷工具。','error');return;}shortcutDraft.push(id);}else shortcutDraft=shortcutDraft.filter(item=>item!==id);renderShortcutEditor();});
      main.prepend(icon(iconName));
      const actions=element('div','workspace-actions');
      if(shortcutDraft.includes(id)){const index=shortcutDraft.indexOf(id);for(const [label,iconName,delta]of [['上移','chevron-up',-1],['下移','chevron-down',1]]){const button=element('button','icon-button');button.type='button';button.setAttribute('aria-label',label);button.append(icon(iconName));button.disabled=index+delta<0||index+delta>=shortcutDraft.length;button.addEventListener('click',()=>{[shortcutDraft[index],shortcutDraft[index+delta]]=[shortcutDraft[index+delta],shortcutDraft[index]];renderShortcutEditor();});actions.append(button);}}
      actions.append(checkbox);row.append(main,actions);host.append(row);
    }
  }
  function renderSearchHistory(){
    const host=$('#search-history');if(!host)return;host.replaceChildren();
    for(const query of workspacePreferences.search_history||[]){const button=element('button','',query);button.type='button';button.addEventListener('click',()=>{const input=$('#global-search-input');input.value=query;void runGlobalSearch(query);});host.append(button);}
    if((workspacePreferences.search_history||[]).length){const clear=element('button','','清除');clear.type='button';clear.addEventListener('click',async()=>{try{await saveWorkspacePreferences({search_history:[]});}catch(error){toast(error.message,'error');}});host.append(clear);}
  }
  async function runGlobalSearch(query){
    const host=$('#global-search-results');if(!host)return;host.replaceChildren();if(!query.trim())return;
    try{const response=await api(`/api/admin/search/global?q=${encodeURIComponent(query.trim())}`);
      for(const group of response.groups||[]){const section=element('section','search-group');section.append(element('h3','',group.type));for(const result of group.items){const button=element('button','search-result');button.type='button';button.dataset.searchView=result.view;button.dataset.searchId=String(result.id??'');button.dataset.searchType=result.type;button.dataset.searchDate=result.date||'';button.append(element('span','',result.title||'未命名'),element('small','',result.type));section.append(button);}host.append(section);}
      const aliases = [
        { match: /桌面时钟|息屏|屏保|点阵|动画/, title: '桌面时钟与动态效果设置', view: 'display-settings', category: 'clock' },
        { match: /考试|倒计时|计时器|专注/, title: '课堂计时工具', view: 'timers' },
        { match: /心跳|在线|离线|终端|连接/, title: '教室大屏状态与诊断', view: 'queue' },
        { match: /备份|恢复|数据安全/, title: '数据备份与恢复', view: 'settings' },
        { match: /主题|外观|动效/, title: '管理端主题与动效', view: 'settings' },
        { match: /帮助|使用说明|指南/, title: '帮助中心', view: 'help' },
        { match: /版本|更新日志/, title: '版本更新日志', view: 'changelog' }
      ].find(item => item.match.test(query));
      if (aliases) {
        const section=element('section','search-group');section.append(element('h3','','功能与设置'));
        const button=element('button','search-result');button.type='button';button.dataset.searchView=aliases.view;button.dataset.searchCategory=aliases.category||'';button.dataset.searchType='功能';button.append(element('span','',aliases.title),element('small','','打开页面'));section.append(button);host.append(section);
      }
      if(!host.childElementCount)host.append(element('p','empty-inline','没有找到匹配内容。'));
    }catch(error){host.append(errorRow(error.message,()=>runGlobalSearch(query)));}
  }
  const editorValues = () => {
    const form = $('#editor-form');
    return {
      date: form.elements.date.value,
      title: form.elements.title.value,
      content: form.elements.content.value,
      subject_id: form.elements.subject_id?.value || '',
      tag_ids: form.elements.tag_ids ? [...form.elements.tag_ids.selectedOptions].map(option => option.value) : []
    };
  };
  const editorKey = values => JSON.stringify(values);
  function editorStateKey() { return editorKey({ ...editorValues(), publish_at: scheduledId ? $('#publish-at').value : '' }); }
  function setEditorSnapshot() { editorSnapshot = editorStateKey(); }
  function publishRequestId(values) {
    const fingerprint = JSON.stringify(values);
    if (publishIntent.fingerprint !== fingerprint || !publishIntent.requestId) {
      publishIntent = { fingerprint, requestId: crypto.randomUUID?.() || `publish_${Date.now()}_${Math.random().toString(36).slice(2, 18)}` };
    }
    return publishIntent.requestId;
  }
  async function canLeaveEditor() {
    if (currentView !== 'editor') return true;
    if (editorSnapshot === editorStateKey() && !autosaveTimer) return true;
    const leave = await window.ClassNoteUI.confirm('还有尚未保存的修改。确定退出编辑器吗？');
    if (leave) { window.clearTimeout(autosaveTimer); autosaveTimer = 0; }
    return leave;
  }
  function panelScrollSave() {
    if (currentView !== 'editor') {
      const mainScroll = document.body.classList.contains('is-feature-center') || document.body.classList.contains('is-feature-subpage');
      scrollPositions.set(currentView, mainScroll ? ($('.admin-main')?.scrollTop || 0) : window.scrollY);
    }
  }
  function setNavState(view) {
    const mainView = view === 'editor' ? null : ['dashboard', 'library', 'queue'].includes(view) ? view : 'more';
    $$('.nav-item[data-view]').forEach(button => button.classList.toggle('is-active', button.dataset.view === mainView));
    $$('.dock-item[data-view]').forEach(button => button.classList.toggle('is-active', button.dataset.view === mainView));
    $('.dock-create')?.classList.remove('is-active');
    $('.dock-create')?.setAttribute('aria-current', 'false');
    $$('[data-open-more]').forEach(button => button.classList.toggle('is-active', mainView === 'more'));
  }
  function classPreviewUrl(terminalId = activeDisplayTerminalId) {
    const params = new URLSearchParams({ preview: '1', class_id: activeClassId });
    if (terminalId) params.set('terminal_id', terminalId);
    return `/display.html?${params}`;
  }
  function previewTerminalFor(frameId) {
    return frameId === 'layout-live-preview-frame'
      ? ($('#layout-target-terminal')?.value || activeDisplayTerminalId)
      : activeDisplayTerminalId;
  }
  function previewDimensions(terminalId, frameId='') {
    const device = classDevices.find(item => item.terminal_id === terminalId);
    const match = String(device?.terminal?.resolution || '').match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/i);
    if (!match) {
      const ratio=frameId==='layout-live-preview-frame'?String($('#layout-aspect')?.value||'16:9').match(/^(\d{1,2}):(\d{1,2})$/):null;
      return { width: 1600, height: ratio?Math.round(1600*Number(ratio[2])/Number(ratio[1])):900, reported: false };
    }
    const width = Number(match[1]), height = Number(match[2]);
    if (width < 320 || height < 320 || width > 7680 || height > 7680) return { width: 1600, height: 900, reported: false };
    return { width, height, reported: true };
  }
  function fitPreviewFrame(frameId, terminalId = previewTerminalFor(frameId)) {
    const frame = document.getElementById(frameId), wrap = frame?.parentElement;
    if (!frame || !wrap) return;
    const { width, height } = previewDimensions(terminalId,frameId);
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    wrap.style.aspectRatio = `${width} / ${height}`;
    const scale = Math.min(wrap.clientWidth / width, wrap.clientHeight / height);
    if (Number.isFinite(scale) && scale > 0) wrap.style.setProperty('--preview-scale', String(scale));
  }
  function updateClassPreviewLinks() {
    $$('[data-class-preview]').forEach(link => { link.href = classPreviewUrl(); });
    for (const frameId of ['dashboard-preview', 'control-preview', 'layout-live-preview-frame']) {
      const frame = document.getElementById(frameId);
      if (!frame) continue;
      const terminalId = previewTerminalFor(frameId);
      const targetKey = `${activeClassId}:${terminalId || 'class'}`;
      fitPreviewFrame(frameId, terminalId);
      if (frame.dataset.previewKey !== targetKey) {
        frame.dataset.loaded = '';
        frame.dataset.ready = '';
        frame.dataset.classId = activeClassId;
        frame.dataset.previewKey = targetKey;
        if(frameId==='layout-live-preview-frame')layoutPreviewFrameReady=false;
        frame.src = classPreviewUrl(terminalId);
      }
    }
  }
  function renderClassSwitcher() {
    const current = classRows.find(item => item.class_id === activeClassId);
    $('#active-class-name').textContent = current?.name || '默认班级';
    $('#feature-center-class-name').textContent = $('#active-class-name').textContent;
    const host = $('#class-switch-list');
    if (!host) return;
    host.replaceChildren();
    for (const row of classRows.filter(item => item.status === 'active')) {
      const button = element('button', `class-switch-option${row.class_id === activeClassId ? ' is-current' : ''}`);
      button.type = 'button'; button.dataset.classSwitch = row.class_id;
      const details = element('span', 'class-switch-option-details');
      details.append(element('strong', '', row.name), element('small', '', `${row.class_code || '未设置编号'} · ${row.online_count || 0}/${row.terminal_count || 0} 台在线`));
      button.append(icon(row.class_id === activeClassId ? 'circle-check' : 'school', 'ui-icon'), details);
      if (row.class_id === activeClassId) button.append(element('span', 'class-switch-current', '当前'));
      host.append(button);
    }
  }
  function renderClassManager() {
    const list = $('#class-manager-list');
    if (!list) return;
    $('#class-list-count').textContent = `${classRows.length} 个班级`;
    list.replaceChildren();
    if (!classRows.length) { list.append(element('p', 'empty-inline', '还没有班级。')); return; }
    for (const row of classRows) {
      const card = element('article', `class-manager-row${row.class_id === activeClassId ? ' is-current' : ''}${row.status === 'archived' ? ' is-archived' : ''}`);
      const main = element('div', 'class-manager-main');
      const heading = element('div', 'class-manager-row-heading');
      heading.append(element('h3', '', row.name), element('span', `class-state ${row.status === 'active' ? 'is-active' : ''}`, row.status === 'active' ? '使用中' : '已归档'));
      if (row.class_id === activeClassId) heading.append(element('span', 'class-current-tag', '当前班级'));
      main.append(heading, element('p', 'class-manager-code', `${row.class_code || '未设置编号'}${row.notes ? ` · ${row.notes}` : ''}`));
      const stats = element('div', 'class-manager-stats');
      for (const [label, value] of [['正式知识点', row.entry_count],['草稿',row.draft_count],['终端',`${row.online_count}/${row.terminal_count}`]]) {
        const item = element('div', 'class-manager-stat'); item.append(element('strong', '', String(value ?? 0)), element('span', '', label)); stats.append(item);
      }
      const actions = element('div', 'class-manager-actions');
      if (row.status === 'active' && row.class_id !== activeClassId) {
        const use = element('button', 'button button-primary', '进入班级'); use.type = 'button'; use.addEventListener('click', () => switchActiveClass(row.class_id)); actions.append(use);
      }
      const edit = element('button', 'icon-button', ''); edit.type = 'button'; edit.setAttribute('aria-label','编辑班级'); edit.append(icon('pencil')); edit.addEventListener('click', () => editClass(row)); actions.append(edit);
      if (row.status === 'active') {
        const archive = element('button', 'text-button', '归档'); archive.type = 'button'; archive.addEventListener('click', () => changeClassStatus(row, 'archive')); actions.append(archive);
      } else {
        const restore = element('button', 'text-button', '恢复'); restore.type = 'button'; restore.addEventListener('click', () => changeClassStatus(row, 'restore')); actions.append(restore);
        if (row.class_id !== 'default') { const remove = element('button', 'text-button class-danger-action', '删除'); remove.type='button'; remove.addEventListener('click', () => deleteClass(row)); actions.append(remove); }
      }
      card.append(main, stats, actions); list.append(card);
    }
  }
  function renderClassDevices() {
    const host = $('#class-device-list');
    if (!host) return;
    const count = $('#class-device-count');
    if (count) count.textContent = `${classDevices.filter(item => item.status === 'bound').length} 台已绑定`;
    updateClassDeviceDiscoveryStatus();
    host.replaceChildren();
    if (!classDevices.length) {
      if (classDevicesLoadError) host.append(errorRow(`暂时无法读取终端：${classDevicesLoadError}`, loadClassDevices));
      else host.append(element('p', 'empty-inline', classDevicesLoadAttempted ? '当前班级尚未绑定大屏。请在大屏打开配对页面，再输入屏幕上显示的配对码。' : '正在读取已绑定的大屏…'));
      renderDisplayTargets(); return;
    }
    for (const device of classDevices) {
      const row = element('article', `class-device-row${device.status === 'unbound' ? ' is-unbound' : ''}`);
      const info = element('div', 'class-device-info');
      const heading = element('div', 'class-device-heading');
      heading.append(element('strong', '', device.terminal_name || '教室大屏'));
      const stateLabel = device.status !== 'bound' ? '已解除绑定' : device.online_state === 'online' ? '在线' : device.online_state === 'unstable' ? '连接不稳定' : '离线';
      heading.append(element('span', `class-device-state is-${device.status !== 'bound' ? 'unbound' : device.online_state}`, stateLabel));
      info.append(heading, element('code', '', device.terminal_id));
      const detailParts = [];
      if (device.terminal?.mode) detailParts.push(`模式 ${modeName(device.terminal.mode)}`);
      if (device.terminal?.resolution) detailParts.push(`${device.terminal.resolution}${device.terminal.orientation?` · ${device.terminal.orientation}`:''}`);
      if (device.device_display?.layout_name) detailParts.push(`布局 ${device.device_display.layout_name}`);
      if (device.device_display) detailParts.push(device.device_display.sync_state==='synced'?'配置已同步':device.device_display.sync_state==='pending'?'配置待终端确认':'同步状态未知');
      detailParts.push(device.last_seen ? `${device.online_state === 'online' ? '最近心跳' : '最后上报'} ${formatTime(device.last_seen)}` : '尚未上报');
      info.append(element('small', '', detailParts.join(' · ')));
      const actions = element('div', 'class-device-actions');
      const wallpaperSelect = document.createElement('select'); wallpaperSelect.className = 'class-device-wallpaper'; wallpaperSelect.setAttribute('aria-label', `${device.terminal_name || '终端'}桌面壁纸`);
      const inheritOption = new Option('继承班级壁纸','inherit'); wallpaperSelect.add(inheritOption);
      for (const item of desktopClockMedia) wallpaperSelect.add(new Option(item.name||item.filename||'时钟壁纸',item.id));
      if (device.inherited_wallpaper_id?.startsWith('custom:') || device.wallpaper_id?.startsWith('custom:')) {
        const customId = device.wallpaper_id?.startsWith('custom:') ? device.wallpaper_id : device.inherited_wallpaper_id;
        wallpaperSelect.add(new Option('自定义壁纸',customId));
      }
      wallpaperSelect.value = device.wallpaper_override ? device.wallpaper_id : 'inherit';
      wallpaperSelect.addEventListener('change', async () => {
        wallpaperSelect.disabled = true;
        try {
          if (wallpaperSelect.value === 'inherit') await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}/wallpaper`,{method:'DELETE'});
          else await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}/wallpaper`,{method:'PUT',body:{wallpaper_id:wallpaperSelect.value,settings:{}}});
          toast('终端壁纸配置已更新。'); await loadClassDevices();
        } catch(error) { toast(error.message,'error'); wallpaperSelect.disabled=false; }
      });
      actions.append(wallpaperSelect);
      const preview=element('a','text-button','查看预览');preview.href=classPreviewUrl(device.terminal_id);preview.target='_blank';preview.rel='noopener';preview.setAttribute('aria-label',`预览${device.terminal_name||'教室大屏'}`);actions.append(preview);
      const rename = element('button', 'icon-button', ''); rename.type = 'button'; rename.setAttribute('aria-label', '修改终端名称'); rename.append(icon('pencil')); rename.addEventListener('click', () => renameClassDevice(device)); actions.append(rename);
      const move=element('button','text-button','转移班级');move.type='button';move.addEventListener('click',()=>moveClassDevice(device));actions.append(move);
      if (device.status === 'bound') {
        const unbind = element('button', 'text-button class-danger-action', '解除绑定'); unbind.type = 'button'; unbind.addEventListener('click', () => unbindClassDevice(device)); actions.append(unbind);
      } else {
        const remove=element('button','text-button class-danger-action','删除记录');remove.type='button';remove.addEventListener('click',()=>deleteClassDevice(device));actions.append(remove);
      }
      row.append(info, actions); host.append(row);
    }
    renderDisplayTargets();
  }
  function setDisplayTargetPicker(open) {
    const picker=$('#display-target-picker');
    const button=$('#display-target-picker-button');
    const panel=$('#display-target-popover');
    if(!picker||!button||!panel)return;
    panel.hidden=!open;
    button.setAttribute('aria-expanded',String(open));
    if(open)$('#display-target-select')?.focus({preventScroll:true});
  }
  function updateClassDeviceDiscoveryStatus() {
    const status=$('#class-device-discovery-status');
    const refresh=$('#class-device-refresh');
    const bound=classDevices.filter(item=>item.status==='bound');
    const online=bound.filter(item=>item.online_state==='online').length;
    if(status){
      status.classList.toggle('is-error',Boolean(classDevicesLoadError));
      if(classDevicesLoading)status.textContent='正在刷新…';
      else if(classDevicesLoadError)status.textContent=classDevicesLoadAttempted?`读取失败 · ${bound.length} 台为上次结果`:'读取失败';
      else if(!classDevicesLoadAttempted)status.textContent='等待读取终端';
      else if(!bound.length)status.textContent='尚未绑定大屏';
      else status.textContent=`${online}/${bound.length} 台在线`;
    }
    if(refresh){
      refresh.disabled=classDevicesLoading;
      refresh.setAttribute('aria-busy',String(classDevicesLoading));
      refresh.title=classDevicesLoading?'正在刷新终端状态':'刷新终端状态';
      refresh.setAttribute('aria-label',refresh.title);
      refresh.classList.toggle('is-loading',classDevicesLoading);
    }
  }
  function renderDisplayTargets() {
    const select=$('#display-target-select');
    const bound=classDevices.filter(item=>item.status==='bound');
    const boundIds=new Set(bound.map(item=>item.terminal_id));
    selectedBatchTerminalIds=new Set([...selectedBatchTerminalIds].filter(id=>boundIds.has(id)));
    const previousActive=activeDisplayTerminalId;
    const savedKey=`classnote.display-target.${activeClassId}`;
    const saved=(()=>{try{return localStorage.getItem(savedKey)||'';}catch{return '';}})();
    if(!bound.some(item=>item.terminal_id===activeDisplayTerminalId)){
      activeDisplayTerminalId=bound.some(item=>item.terminal_id===saved)?saved:bound.find(item=>item.online_state==='online')?.terminal_id||bound[0]?.terminal_id||'';
    }
    if(select){
      const previous=select.value;
      select.replaceChildren();
      if(!bound.length){
        const label=classDevicesLoading?'正在读取已绑定大屏…':classDevicesLoadError?'读取失败 · 请重试':classDevicesLoadAttempted?'没有已绑定的大屏':'正在读取已绑定大屏…';
        select.add(new Option(label,''));
      }
      for(const device of bound){
        const state=device.online_state==='online'?'在线':device.online_state==='unstable'?'连接不稳定':'离线';
        const mode=device.terminal?.mode||device.device_display?.mode;
        select.add(new Option(`${device.terminal_name||'教室大屏'} · ${state}${mode?` · ${modeName(mode)}`:''}`,device.terminal_id));
      }
      select.value=bound.some(item=>item.terminal_id===activeDisplayTerminalId)?activeDisplayTerminalId:'';
      if(previous&&select.value!==previous&&bound.some(item=>item.terminal_id===previous)&&!activeDisplayTerminalId)select.value=previous;
      select.disabled=!bound.length;
    }
    if(activeDisplayTerminalId){try{localStorage.setItem(savedKey,activeDisplayTerminalId);}catch{}}
    if(previousActive!==activeDisplayTerminalId)updateClassPreviewLinks();
    const current=bound.find(item=>item.terminal_id===activeDisplayTerminalId);
    renderGlobalDeviceSummary(current,bound);
    const summary=$('#display-target-summary');
    if(summary){
      if(current){
        const state=current.online_state==='online'?'在线':current.online_state==='unstable'?'连接不稳定':'已绑定 · 暂未在线';
        summary.textContent=`${state} · ${current.terminal?.mode?modeName(current.terminal.mode):current.device_display?modeName(current.device_display.mode):'等待终端首次上报'} · ${current.last_seen?`${current.online_state==='online'?'最近心跳':'最后上报'} ${formatTime(current.last_seen)}`:'尚未收到心跳'}`;
      } else if(classDevicesLoading) summary.textContent='正在读取已绑定终端（最多 8 秒）';
      else if(classDevicesLoadError) summary.textContent=`读取终端失败：${classDevicesLoadError}。可以重试，或前往班级管理检查绑定。`;
      else if(!classDevicesLoadAttempted) summary.textContent='正在读取已绑定终端…';
      else summary.textContent=bound.length?'没有选择大屏；请从上方选择控制目标。':'当前班级没有已绑定大屏；请前往班级管理完成配对。';
    }
    const pickerName=$('#display-target-picker-name');
    const pickerStatus=$('#display-target-picker-status');
    const pickerButton=$('#display-target-picker-button');
    if(pickerName)pickerName.textContent=current?(current.terminal_name||'教室大屏'):classDevicesLoading?'正在读取大屏':classDevicesLoadError?'读取失败 · 点击重试':bound.length?'选择一台大屏':'未绑定大屏';
    if(pickerStatus){
      const onlineCount=bound.filter(item=>item.online_state==='online').length;
      pickerStatus.textContent=current?(current.online_state==='online'?'在线':current.online_state==='unstable'?'连接不稳定':'离线 · 显示最后上报状态'):classDevicesLoading?'请稍候，最长 8 秒':classDevicesLoadError?`${bound.length} 台绑定记录 · 刷新失败`:classDevicesLoadAttempted?`${onlineCount} / ${bound.length} 台在线`:'连接状态读取中';
    }
    if(pickerButton){
      pickerButton.disabled=false;
      pickerButton.setAttribute('aria-label',current?`控制目标：${current.terminal_name||'教室大屏'}，${current.online_state==='online'?'在线':current.online_state==='unstable'?'连接不稳定':'离线'}；更换大屏或批量选择`:classDevicesLoadError?'读取大屏失败，打开后可重试':'选择控制大屏或批量切换');
      pickerButton.classList.toggle('has-error',Boolean(classDevicesLoadError)&&!bound.length);
    }
    const list=$('#display-batch-devices');
    if(list){
      list.replaceChildren();
      if(!bound.length)list.append(element('p','empty-inline',classDevicesLoadError?'暂时无法读取终端。请刷新重试。':classDevicesLoading?'正在读取已绑定的大屏…':classDevicesLoadAttempted?'尚无已绑定的大屏。请先完成终端配对。':'正在读取已绑定的大屏…'));
      for(const device of bound){
        const label=element('label','display-batch-device');label.dataset.state=device.online_state||'offline';
        const input=document.createElement('input');input.type='checkbox';input.dataset.batchTerminalId=device.terminal_id;input.checked=selectedBatchTerminalIds.has(device.terminal_id);input.setAttribute('aria-label',`选择${device.terminal_name||'教室大屏'}`);
        const name=element('span','',device.terminal_name||'教室大屏');const status=element('small','',device.online_state==='online'?'在线':device.online_state==='unstable'?'不稳定':'离线');
        label.append(input,name,status);list.append(label);
      }
    }
    const batchCount=$('#display-batch-count');if(batchCount)batchCount.textContent=`${bound.length} 台已绑定`;
    updateBatchSelectionCount();
    renderDisplayModePicker();
  }
  function updateBatchSelectionCount(){const count=$('#display-batch-selected-count');if(count)count.textContent=`已选 ${selectedBatchTerminalIds.size} 台`;}
  async function reloadSelectedDisplay() {
    const selectedId=activeDisplayTerminalId;
    if(!selectedId){displayStatus=null;renderDisplayStatusError();return;}
    try{
      const [state,status]=await Promise.all([api('/api/admin/display/settings'),api('/api/admin/display/status')]);
      if(selectedId!==activeDisplayTerminalId)return;
      displayState=state;displaySettings={...defaultDisplaySettings,...(state.settings||{})};displayStatus=status;
      syncDisplaySettingsForm();syncTimerForm();renderTimerCenter();renderDisplayStatus(status);updateDisplayEntryOptions();
    }catch(error){toast(error.message,'error');}
  }
  async function applyDisplayModeToBatch({ targets: targetOverride = null, operation: operationOverride = null, mode: modeOverride = null } = {}) {
    const button=$('#display-batch-apply');if(!button||button.disabled)return;
    const selected=targetOverride||[...document.querySelectorAll('[data-batch-terminal-id]:checked')].map(input=>input.dataset.batchTerminalId);
    if(!selected.length){toast('请先选择至少一台大屏。','error');return;}
    const operation=operationOverride||$('#display-batch-operation').value;
    const mode=modeOverride||$('#display-batch-mode').value;
    if(selected.length>1&&['black_screen_on','freeze_on'].includes(operation)&&!await window.ClassNoteUI.confirm(`此操作会影响 ${selected.length} 台大屏，可能中断正在进行的课堂展示。继续？`,{title:'确认批量控制',confirmText:'继续',danger:true}))return;
    const results=$('#display-batch-results');
    button.disabled=true;button.setAttribute('aria-busy','true');results.replaceChildren();
    const requestId=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');
    results.append(element('p','display-batch-result-summary',`正在提交至 ${selected.length} 台目标大屏…`));
    try{
      const response=await api('/api/admin/display/commands/batch',{method:'POST',body:{target_terminal_ids:selected,operation,mode,idempotency_key:requestId}});
      let retryable=[];
      results.replaceChildren();
      for(const item of response.devices||[]){const row=element('div','display-batch-result');row.dataset.terminalId=item.terminal_id;row.append(element('strong','',item.terminal_name||classDevices.find(device=>device.terminal_id===item.terminal_id)?.terminal_name||'教室大屏'));
        const state=String(item.status||'').toLowerCase();
        const label=item.deduplicated?`已复用原任务 · ${commandStatusLabel(state)}`:state==='pending'?'已发送 · 等待终端确认':state==='received'?'终端已接收 · 正在应用':state==='applied'?'终端已确认应用':state==='offline'?'未发送 · 终端离线':state==='failed'||state==='expired'?`发送失败 · ${item.error||commandStatusLabel(state)}`:`状态未知${item.error?` · ${item.error}`:''}`;
        row.append(element('span','',label));results.append(row);}
      retryable=(response.devices||[]).filter(item=>['offline','failed','expired'].includes(String(item.status||'').toLowerCase()));
      if(retryable.length){const retry=element('button','text-button display-batch-retry',`仅重试 ${retryable.length} 台未完成终端`);retry.type='button';retry.dataset.batchRetry='true';retry.dataset.targets=JSON.stringify(retryable.map(item=>item.terminal_id));retry.dataset.operation=operation;retry.dataset.mode=mode;results.append(retry);}
      if(!response.devices?.length)results.append(element('p','empty-inline','本次没有可处理的终端。'));
    }catch(error){results.replaceChildren(element('p','display-batch-result-summary is-error',`批量任务提交失败：${error.message}`));}
    button.disabled=false;button.removeAttribute('aria-busy');
    await loadClassDevices();
    if(selected.includes(activeDisplayTerminalId))await reloadSelectedDisplay();
  }
  async function loadClassDevices() {
    if(classDevicesLoading){
      classDevicesReloadRequested=true;
      return classDevicesLoadPromise;
    }
    classDevicesLoading=true;
    if(classDevicesClassId!==activeClassId){
      classDevices=[];
      classDevicesClassId=activeClassId;
      classDevicesLoadAttempted=false;
      classDevicesRefreshedAt=0;
      activeDisplayTerminalId='';
    }
    classDevicesLoadError='';
    updateClassDeviceDiscoveryStatus();
    renderDisplayTargets();
    classDevicesLoadPromise=(async()=>{
      do {
        classDevicesReloadRequested=false;
        try {
          const devices=await api('/api/admin/devices',{timeoutMs:8000});
          if(!Array.isArray(devices))throw new Error('服务器返回了无法识别的终端列表');
          classDevices=devices;
          classDevicesLoadError='';
          classDevicesLoadAttempted=true;
        } catch (error) {
          classDevicesLoadError=error.message||'请求失败';
          classDevicesLoadAttempted=true;
        } finally {
          classDevicesRefreshedAt=Date.now();
          renderClassDevices();
        }
      } while(classDevicesReloadRequested);
    })().finally(()=>{
      classDevicesLoading=false;
      classDevicesLoadPromise=null;
      updateClassDeviceDiscoveryStatus();
      renderDisplayTargets();
    });
    return classDevicesLoadPromise;
  }
  const desktopClockConfigKeys = Object.keys(defaultDisplaySettings).filter(key => key.startsWith('desktop_clock_') && !['desktop_clock_layouts','desktop_clock_active_layout_id'].includes(key));
  let clockEditorSavedSnapshot = '';
  const clockEditorUndo = [];
  const clockEditorRedo = [];
  let clockWallpaperDirty = false;
  function makeClockId() { return `clock_${crypto.randomUUID?.().replaceAll('-','') || Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`; }
  function ensureClockLayouts() {
    if (!Array.isArray(displaySettings.desktop_clock_layouts) || !displaySettings.desktop_clock_layouts.length) {
      displaySettings.desktop_clock_layouts=[{id:'default',name:'日常布局',config:Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]])),wallpaper:{id:'',carousel:[],fit:'cover',focus_x:50,focus_y:50,scale:100,brightness:1,blur:0,overlay_color:'#000000',overlay:0,interval_seconds:60,transition:'fade'},widgets:[],updated_at:new Date().toISOString()}];
      displaySettings.desktop_clock_active_layout_id='default';
    }
    if(!displaySettings.desktop_clock_layouts.some(layout=>layout.id===displaySettings.desktop_clock_active_layout_id))displaySettings.desktop_clock_active_layout_id=displaySettings.desktop_clock_layouts[0].id;
    return displaySettings.desktop_clock_layouts;
  }
  function activeClockLayout(){return ensureClockLayouts().find(layout=>layout.id===displaySettings.desktop_clock_active_layout_id);}
  function captureClockEditorSnapshot(){clockEditorUndo.push(JSON.stringify({layouts:ensureClockLayouts(),active:displaySettings.desktop_clock_active_layout_id,config:Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]]))}));if(clockEditorUndo.length>40)clockEditorUndo.shift();clockEditorRedo.length=0;}
  function syncClockLayoutConfig(){const layout=activeClockLayout();layout.config=Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]]));layout.updated_at=new Date().toISOString();}
  function wallpaperSource(id) {
    return typeof id==='string'&&id.startsWith('custom:')?`/api/admin/desktop-clock/wallpapers/${encodeURIComponent(id.slice(7))}`:'';
  }
  function renderWallpaperLibrary() {
    const host = $('#clock-wallpaper-grid');
    if (!host) return;
    const layout=activeClockLayout();if(!layout)return;
    const values=[{id:'',name:'纯色背景',url:''},...(desktopClockMedia||[]).filter(item=>item.kind==='image').map(item=>({id:`custom:${item.id}`,name:item.name||item.filename||'我的壁纸',url:item.url}))];
    host.replaceChildren(...values.map(item=>{const wrapper=element('div',`wallpaper-option-wrap${layout.wallpaper?.id===item.id?' is-selected':''}`);const button=element('button','wallpaper-option');button.type='button';button.dataset.wallpaperId=item.id;button.setAttribute('aria-pressed',String(layout.wallpaper?.id===item.id));const image=document.createElement('img');image.alt='';image.loading='lazy';if(item.url)image.src=item.url;else image.className='wallpaper-solid-preview';button.append(image,element('span','',item.name));wrapper.append(button);if(item.id){const actions=element('div','wallpaper-option-actions');for(const [label,action]of [['重命名','rename'],[layout.wallpaper?.carousel?.includes(item.id)?'移出轮播':'加入轮播','carousel'],['删除','delete']]){const control=element('button','text-button',label);control.type='button';control.dataset.wallpaperAction=action;control.dataset.mediaId=item.id.slice(7);actions.append(control);}wrapper.append(actions);}return wrapper;}));
    const wallpaper=layout.wallpaper||{};const preview=$('#clock-wallpaper-preview-image');if(preview){const source=wallpaperSource(wallpaper.id);preview.hidden=!source;if(source&&preview.getAttribute('src')!==source)preview.src=source;if(!source)preview.removeAttribute('src');}
    const label=$('#clock-wallpaper-preview-name');if(label)label.textContent=desktopClockMedia.find(item=>`custom:${item.id}`===wallpaper.id)?.name||(wallpaper.id?'我的壁纸':'纯色背景');
    const previewHost=$('#clock-wallpaper-preview');if(previewHost){previewHost.style.setProperty('--wallpaper-overlay',String(wallpaper.overlay??0));previewHost.style.setProperty('--wallpaper-overlay-color',wallpaper.overlay_color||'#000000');previewHost.style.setProperty('--wallpaper-brightness',String(wallpaper.brightness??1));previewHost.style.setProperty('--wallpaper-blur',`${wallpaper.blur??0}px`);previewHost.style.backgroundColor=displaySettings.desktop_clock_background||'#050608';previewHost.dataset.fit=wallpaper.fit||'cover';if(preview){preview.style.objectFit=wallpaper.fit==='contain'?'contain':'cover';preview.style.objectPosition=`${wallpaper.focus_x??50}% ${wallpaper.focus_y??50}%`;preview.style.filter=`brightness(${wallpaper.brightness??1}) blur(${wallpaper.blur??0}px)`;preview.style.transform=`scale(${Math.max(100,Number(wallpaper.scale)||100)/100})`;}}
    for(const [id,key]of [['clock-wallpaper-fit','fit'],['clock-wallpaper-focus-x','focus_x'],['clock-wallpaper-focus-y','focus_y'],['clock-wallpaper-scale','scale'],['clock-wallpaper-brightness','brightness'],['clock-wallpaper-blur','blur'],['clock-wallpaper-overlay-color','overlay_color'],['clock-wallpaper-overlay','overlay'],['clock-wallpaper-interval','interval_seconds'],['clock-wallpaper-transition','transition']]){const input=$(`#${id}`);if(input)input.value=String(wallpaper[key]??({fit:'cover',focus_x:50,focus_y:50,scale:100,brightness:1,blur:0,overlay_color:'#000000',overlay:0,interval_seconds:60,transition:'fade'}[key]));}
    const carousel=$('#clock-wallpaper-carousel-toggle');if(carousel){const enabled=(wallpaper.carousel||[]).length>1;carousel.setAttribute('aria-pressed',String(enabled));carousel.textContent=enabled?'关闭壁纸轮播':'加入壁纸轮播';}
  }
  async function saveWallpaper(id) {
    const layout=activeClockLayout();if(!layout)return;captureClockEditorSnapshot();layout.wallpaper={...(layout.wallpaper||{}),id};clockWallpaperDirty=true;renderWallpaperLibrary();updateClockAdminPreview();$('#display-settings-save-state').textContent='壁纸修改尚未保存';
  }
  function renderClockLayouts(){const select=$('#desktop-clock-layout-select');if(!select)return;const layouts=ensureClockLayouts();select.replaceChildren(...layouts.map(layout=>new Option(layout.name,layout.id)));select.value=displaySettings.desktop_clock_active_layout_id;}
  function clockWidgetName(type){return({date_week:'日期与星期',week_number:'日历周数',academic_week:'学期教学周',class_name:'班级名称',current_course:'当前课程',next_course:'下一节课',course_countdown:'课堂倒计时',exam_countdown:'考试剩余时间',date_countdown:'重要日期倒数',announcement:'班级公告',course_reminder:'课程提醒',task:'待办事项',text:'自定义文字',image:'自定义图片',logo:'校徽 / 班徽',timetable:'课表',quote:'每日一句'})[type]||'桌面组件';}
  function renderClockWidgets(){const list=$('#desktop-clock-widget-list'),preview=$('#desktop-clock-widget-preview');if(!list||!preview)return;const widgets=activeClockLayout()?.widgets||[];list.replaceChildren();preview.replaceChildren();for(const widget of widgets){const row=element('div','teaching-row clock-widget-row');row.dataset.widgetId=widget.id;row.append(icon('grip-vertical'),element('span','teaching-row-copy'));row.lastElementChild.append(element('strong','',widget.title||clockWidgetName(widget.type)),element('small','',`${clockWidgetName(widget.type)} · ${Math.round(widget.x)}%, ${Math.round(widget.y)}% · ${Math.round(widget.w)}×${Math.round(widget.h)}`));const actions=element('span','teaching-row-actions');for(const [label,action]of [[widget.visible===false?'显示':'隐藏','visibility'],[widget.locked?'解锁':'锁定','lock'],['调整','edit'],['复制','copy'],['删除','delete']]){const button=element('button','text-button',label);button.type='button';button.dataset.widgetAction=action;actions.append(button);}row.append(actions);list.append(row);
      if(widget.visible===false)continue;const tile=element('div','clock-editor-widget');tile.dataset.clockWidget=widget.id;tile.style.left=`${widget.x}%`;tile.style.top=`${widget.y}%`;tile.style.width=`${widget.w}%`;tile.style.height=`${widget.h}%`;tile.textContent=widget.title||clockWidgetName(widget.type);if(widget.locked)tile.dataset.locked='true';const resize=element('span','clock-editor-resize-handle');resize.dataset.resizeWidget=widget.id;tile.append(resize);preview.append(tile);}
    const previewCanvas=$('#desktop-clock-editor-canvas');if(previewCanvas){previewCanvas.dataset.clockStyle=displaySettings.desktop_clock_style||'digital';previewCanvas.dataset.effect=displaySettings.desktop_clock_effects||'subtle';}}
  const previewDotGlyphs={
    '0':['01110','10001','10011','10101','11001','10001','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],
    '4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],
    '6':['01111','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],
    '8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','11110'],
    ':':['00000','00100','00100','00000','00100','00100','00000']
  };
  const previewSegmentGlyphs={'0':'abcdef','1':'bc','2':'abged','3':'abgcd','4':'fgbc','5':'afgcd','6':'afgecd','7':'abc','8':'abcdefg','9':'abfgcd'};
  function drawClockAdminFace(canvas,timeValue,now){
    const style=displaySettings.desktop_clock_style||'digital';
    const face=canvas.parentElement;const text=$('#desktop-clock-preview-time');
    const customId=displaySettings.desktop_clock_font==='custom'?displaySettings.desktop_clock_custom_font_id:'';
    const family=customId?`"ClassNoteClock-${customId}",ui-monospace,monospace`:({'oppo-sans':'"OPPO Sans 4.0",sans-serif','system-sans':'system-ui,sans-serif','system-serif':'Georgia,serif','system-rounded':'ui-rounded,system-ui,sans-serif'}[displaySettings.desktop_clock_font]||'ui-monospace,SFMono-Regular,monospace');
    const useCanvas=['dot','seven_segment','outline','pixel','particles','analog'].includes(style);
    text.hidden=useCanvas;canvas.hidden=!useCanvas;
    if(!useCanvas)return;
    const rect=face.getBoundingClientRect();
    if(rect.width<1||rect.height<1){canvas.hidden=true;text.hidden=false;return;}
    const fontSize=Math.max(32,Math.min(110,Number(displaySettings.desktop_clock_size)||190)),dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));
    const sample=document.createElement('canvas').getContext('2d');sample.font=`${Number(displaySettings.desktop_clock_weight)||350} ${fontSize}px ${family}`;
    const measured=sample.measureText(timeValue).width;let width=style==='analog'?Math.min(rect.width*.34,190):Math.min(rect.width*.9,measured+fontSize*.24),height=style==='analog'?width:fontSize*1.18;
    canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;canvas.width=Math.max(1,Math.ceil(width*dpr));canvas.height=Math.max(1,Math.ceil(height*dpr));
    const ctx=canvas.getContext('2d');if(!ctx){canvas.hidden=true;text.hidden=false;return;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    const color=displaySettings.desktop_clock_color||'#F2F2F2';ctx.strokeStyle=color;ctx.fillStyle=color;ctx.globalAlpha=Math.max(.2,Math.min(1,Number(displaySettings.desktop_clock_digit_brightness??1)));ctx.shadowColor=color;ctx.shadowBlur=style==='seven_segment'?fontSize*.14*Math.max(0,Math.min(1,Number(displaySettings.desktop_clock_seven_glow)||0)):0;ctx.font=`${Number(displaySettings.desktop_clock_weight)||350} ${fontSize}px ${family}`;ctx.textAlign='center';ctx.textBaseline='middle';
    const x=width/2,y=height/2;
    if(style==='analog'){
      const radius=Math.min(width,height)*.45;ctx.lineWidth=Math.max(1,Number(displaySettings.desktop_clock_outline_width)||2);ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.stroke();
      for(let mark=0;mark<60;mark++){const angle=mark*Math.PI/30;const outer=radius*.92,inner=radius*(mark%5===0?.80:.87);ctx.lineWidth=mark%5===0?2:1;ctx.beginPath();ctx.moveTo(x+Math.sin(angle)*inner,y-Math.cos(angle)*inner);ctx.lineTo(x+Math.sin(angle)*outer,y-Math.cos(angle)*outer);ctx.stroke();}
      const hours=Number(new Intl.DateTimeFormat('en-US',{hour:'numeric',hour12:false}).format(now))%12,minutes=now.getMinutes(),seconds=now.getSeconds();
      for(const [angle,length,weight] of [[(hours+minutes/60)*Math.PI/6,radius*.48,4],[(minutes+seconds/60)*Math.PI/30,radius*.68,2],[seconds*Math.PI/30,radius*.76,1]]){ctx.lineWidth=weight;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.sin(angle)*length,y-Math.cos(angle)*length);ctx.stroke();}
      ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;return;
    }
    if(style==='outline'){ctx.lineWidth=Math.max(1,Number(displaySettings.desktop_clock_outline_width)||2);ctx.strokeText(timeValue,x,y,width);ctx.globalAlpha=1;return;}
    if(style==='dot'){
      const chars=[...timeValue.replace(/[^0-9:]/g,'')],dot=Math.max(1,Math.min(18,Number(displaySettings.desktop_clock_dot_size)||7)),gap=Math.max(dot+1,Number(displaySettings.desktop_clock_dot_gap)+dot||dot+7),advance=6*gap,natural=chars.length*advance,scale=Math.min(1,(width-fontSize*.12)/Math.max(1,natural));let cursor=x-natural*scale/2;
      for(const char of chars){ctx.globalAlpha=char===':'&&displaySettings.desktop_clock_colon==='blink'&&Math.floor(Date.now()/1000)%2?.12:1;const rows=previewDotGlyphs[char];if(rows)for(let row=0;row<7;row++)for(let col=0;col<5;col++)if(rows[row][col]==='1'){const px=cursor+col*gap*scale,py=y-3*gap*scale+row*gap*scale;ctx.beginPath();if(displaySettings.desktop_clock_dot_shape==='square')ctx.rect(px-dot*scale/2,py-dot*scale/2,dot*scale,dot*scale);else ctx.arc(px,py,dot*scale/2,0,Math.PI*2);ctx.fill();}cursor+=advance*scale;}ctx.globalAlpha=1;return;
    }
    if(style==='seven_segment'){
      const chars=[...timeValue.replace(/[^0-9:]/g,'')],digitW=fontSize*.54,digitH=fontSize*.9,thickness=Math.max(3,fontSize*.075),gap=fontSize*.16,total=chars.reduce((sum,char)=>sum+(char===':'?gap:digitW+gap),0)-gap;let cursor=x-total/2;
      const paths={a:[.18,.08,.82,.08],b:[.9,.14,.9,.46],c:[.9,.54,.9,.86],d:[.18,.92,.82,.92],e:[.1,.54,.1,.86],f:[.1,.14,.1,.46],g:[.18,.5,.82,.5]};ctx.lineCap='round';
      for(const char of chars){if(char===':'){ctx.globalAlpha=displaySettings.desktop_clock_colon==='blink'&&Math.floor(Date.now()/1000)%2?.12:.85;ctx.fillRect(cursor+gap*.2,y-fontSize*.2,thickness,thickness);ctx.fillRect(cursor+gap*.2,y+fontSize*.13,thickness,thickness);cursor+=gap;continue;}const lit=previewSegmentGlyphs[char]||'';for(const [name,[x1,y1,x2,y2]]of Object.entries(paths)){ctx.beginPath();ctx.moveTo(cursor+x1*digitW,y-fontSize*.45+y1*digitH);ctx.lineTo(cursor+x2*digitW,y-fontSize*.45+y2*digitH);ctx.globalAlpha=lit.includes(name)?1:Number(displaySettings.desktop_clock_seven_off_segments||.12);ctx.lineWidth=thickness;ctx.stroke();}cursor+=digitW+gap;}ctx.globalAlpha=1;return;
    }
    const off=document.createElement('canvas');off.width=canvas.width;off.height=canvas.height;const offCtx=off.getContext('2d');offCtx.setTransform(dpr,0,0,dpr,0,0);offCtx.font=ctx.font;offCtx.textAlign='center';offCtx.textBaseline='middle';offCtx.fillStyle='#fff';offCtx.fillText(timeValue,x,y,width);const image=offCtx.getImageData(0,0,off.width,off.height),pixel=style==='pixel',size=Math.max(2,Number(pixel?displaySettings.desktop_clock_pixel_size:displaySettings.desktop_clock_particle_size)||6),step=pixel?size:Math.max(3,size,Math.sqrt(width*height/1100)),density=Math.max(.1,Math.min(1,Number(displaySettings.desktop_clock_particle_density)||.62));let seed=0;for(const ch of timeValue)seed=(seed*31+ch.charCodeAt(0))>>>0;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    for(let py=0;py<off.height;py+=step*dpr)for(let px=0;px<off.width;px+=step*dpr){if(image.data[(py*off.width+px)*4+3]<100||(!pixel&&rand()>density))continue;if(pixel)ctx.fillRect(px/dpr,py/dpr,step,step);else{ctx.beginPath();ctx.arc(px/dpr,py/dpr,size/2,0,Math.PI*2);ctx.fill();}}ctx.globalAlpha=1;
  }
  function updateClockAdminPreview(){
    const time=$('#desktop-clock-preview-time'),date=$('#desktop-clock-preview-date'),weekday=$('#desktop-clock-preview-weekday'),face=$('#desktop-clock-editor-canvas');if(!time||!date||!weekday||!face)return;
    let canvas=face.querySelector('canvas[data-clock-preview-renderer]');if(!canvas){canvas=document.createElement('canvas');canvas.dataset.clockPreviewRenderer='';canvas.setAttribute('aria-hidden','true');face.append(canvas);}
    const now=new Date(),style=displaySettings.desktop_clock_style||'digital';let value=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',...(displaySettings.desktop_clock_seconds?{second:'2-digit'}:{}),hour12:Boolean(displaySettings.desktop_clock_hour12)}).format(now);
    if(displaySettings.desktop_clock_colon==='hidden')value=value.replace(/:/g,' ');
    date.textContent=displaySettings.desktop_clock_date?(displaySettings.desktop_clock_date_format==='iso'?localDate():new Intl.DateTimeFormat('zh-CN',displaySettings.desktop_clock_date_format==='month-day'?{month:'long',day:'numeric'}:displaySettings.desktop_clock_date_format==='numeric'?{year:'numeric',month:'2-digit',day:'2-digit'}:{year:'numeric',month:'long',day:'numeric'}).format(now)):'';
    weekday.textContent=displaySettings.desktop_clock_weekday?new Intl.DateTimeFormat('zh-CN',{weekday:'long'}).format(now):'';date.hidden=!date.textContent;weekday.hidden=!weekday.textContent;
    date.style.color=displaySettings.desktop_clock_date_color||'#C4C4C4';date.style.fontSize=`${displaySettings.desktop_clock_date_size||24}px`;date.style.fontWeight=String(displaySettings.desktop_clock_date_weight||450);
    weekday.style.color=displaySettings.desktop_clock_weekday_color||'#929292';weekday.style.fontSize=`${displaySettings.desktop_clock_weekday_size||20}px`;weekday.style.fontWeight=String(displaySettings.desktop_clock_weekday_weight||400);
    face.dataset.clockStyle=style;face.dataset.effect=displaySettings.desktop_clock_effects||'subtle';face.dataset.clockAlign=displaySettings.desktop_clock_align||'center';face.dataset.colon=displaySettings.desktop_clock_colon||'solid';
    face.style.setProperty('--clock-color',displaySettings.desktop_clock_color||'#F2F2F2');face.style.setProperty('--clock-size',`${Math.max(42,Math.min(120,Number(displaySettings.desktop_clock_size)||190))}px`);face.style.setProperty('--clock-weight',String(displaySettings.desktop_clock_weight||350));
    const customId=displaySettings.desktop_clock_font==='custom'?displaySettings.desktop_clock_custom_font_id:'';face.style.setProperty('--clock-font',customId?`"ClassNoteClock-${customId}",ui-monospace,monospace`:({'oppo-sans':'"OPPO Sans 4.0",sans-serif','system-sans':'system-ui,sans-serif','system-serif':'Georgia,serif','system-rounded':'ui-rounded,system-ui,sans-serif'}[displaySettings.desktop_clock_font]||'ui-monospace,SFMono-Regular,monospace'));
    if(!['dot','seven_segment','outline','pixel','particles','analog'].includes(style)&&displaySettings.desktop_clock_colon==='blink'&&value.includes(':'))time.replaceChildren(...[...value].map(character=>{if(character!==':')return document.createTextNode(character);const colon=document.createElement('span');colon.className='desktop-clock-colon';colon.textContent=':';return colon;}));else time.textContent=value;
    time.style.color=displaySettings.desktop_clock_color||'#F2F2F2';time.style.opacity=String(displaySettings.desktop_clock_opacity??1);time.style.textShadow=`0 0 ${Math.round(Number(displaySettings.desktop_clock_shadow||0)*24)}px color-mix(in srgb,${displaySettings.desktop_clock_color||'#F2F2F2'} 28%,transparent)`;
    drawClockAdminFace(canvas,value,now);
  }
  function renderClockFonts(){const list=$('#clock-font-list'),select=$('[data-display-setting="desktop_clock_custom_font_id"]');if(select){const current=displaySettings.desktop_clock_custom_font_id||'';select.replaceChildren(new Option('选择已上传字体',''),...desktopClockFonts.map(font=>new Option(font.name,font.id)));select.value=current;}if(!list)return;list.replaceChildren();for(const font of desktopClockFonts){const row=teachingRow({title:font.name,detail:`${font.filename} · ${(Number(font.bytes)/1024).toFixed(0)} KB`,actions:[teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除字体“${font.name}”？正在使用它的布局将回退至 OPPO Sans。`))return;try{await api(`/api/admin/desktop-clock/fonts/${font.id}`,{method:'DELETE'});desktopClockFonts=desktopClockFonts.filter(item=>item.id!==font.id);if(displaySettings.desktop_clock_custom_font_id===font.id){displaySettings={...displaySettings,desktop_clock_font:'oppo-sans',desktop_clock_custom_font_id:''};await persistDisplaySettings();}renderClockFonts();updateClockAdminPreview();toast('字体已删除。','success');}catch(error){toast(error.message,'error');}},'trash-2')]});const sample=element('span','clock-font-sample','0123');sample.style.fontFamily=`ClassNoteClock-${font.id},ui-monospace,monospace`;row.append(sample);list.append(row);void installAdminClockFont(font);}}
  async function installAdminClockFont(font){if(!('FontFace'in window))return;try{const response=await fetch(`/api/admin/desktop-clock/fonts/${encodeURIComponent(font.id)}`,{credentials:'same-origin',cache:'force-cache'});if(!response.ok)return;const face=new FontFace(`ClassNoteClock-${font.id}`,await response.arrayBuffer());await face.load();document.fonts.add(face);}catch{}}
  async function loadClockEditor(){try{const [assets,fonts,legacy]=await Promise.all([api('/api/admin/desktop-clock/wallpapers'),api('/api/admin/desktop-clock/fonts'),api('/api/admin/wallpaper')]);desktopClockMedia=assets;desktopClockFonts=fonts;const layouts=ensureClockLayouts();if(legacy?.wallpaper_id?.startsWith('custom:')&&layouts.some(layout=>!layout.wallpaper?.id)){displaySettings.desktop_clock_layouts=layouts.map(layout=>!layout.wallpaper?.id?{...layout,wallpaper:{...(legacy.settings||{}),...(layout.wallpaper||{}),id:legacy.wallpaper_id}}:layout);syncClockLayoutConfig();await persistDisplaySettings();try{await api('/api/admin/wallpaper',{method:'PUT',body:{wallpaper_id:'',settings:{}}});}catch{}}renderClockEditor();}catch(error){toast(`桌面时钟资源读取失败：${error.message}`,'error');renderClockEditor();}}
  function renderClockEditor(){renderClockLayouts();renderWallpaperLibrary();renderClockFonts();renderClockWidgets();updateClockAdminPreview();if(!clockEditorSavedSnapshot)clockEditorSavedSnapshot=JSON.stringify(displaySettings);}
  async function loadClasses() {
    try {
      classRows = await api('/api/admin/classes');
      renderClassSwitcher(); renderClassManager();
      syncClassCopySelectionUi();
      await loadClassDevices();
    } catch (error) {
      const host = $('#class-manager-list'); if (host) host.replaceChildren(errorRow(error.message, loadClasses));
      toast(error.message, 'error');
    }
  }
  async function renameClassDevice(device) {
    const terminal_name = await window.ClassNoteUI.prompt('终端名称：', device.terminal_name || '教室大屏');
    if (terminal_name === null) return;
    try { await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}`, { method: 'PUT', body: { terminal_name } }); await loadClassDevices(); toast('终端名称已更新。'); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function unbindClassDevice(device) {
    if (!await window.ClassNoteUI.confirm(`解除“${device.terminal_name || '教室大屏'}”与当前班级的绑定？历史展示记录会保留，大屏需要重新配对后才能访问班级内容。`)) return;
    try { await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}/unbind`, { method: 'POST', body: {} }); await loadClassDevices(); await loadClasses(); toast('终端已解除绑定。'); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function deleteClassDevice(device) {
    if(device.status==='bound'){toast('请先解除终端绑定，再删除设备记录。','error');return;}
    if(!await window.ClassNoteUI.confirm(`删除“${device.terminal_name||'教室大屏'}”在当前班级的设备记录？知识点、课程表和其他设备配置不会被删除；终端历史记录会保留。`,{title:'删除设备记录',confirmText:'删除',danger:true}))return;
    try{await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}`,{method:'DELETE'});if(activeDisplayTerminalId===device.terminal_id)activeDisplayTerminalId='';await loadClassDevices();await loadClasses();toast('设备记录已删除，历史数据已保留。');}
    catch(error){toast(error.message,'error');}
  }
  async function moveClassDevice(device){
    const options=classRows.filter(row=>row.status==='active'&&row.class_id!==activeClassId).map(row=>({value:row.class_id,label:row.name}));
    if(!options.length){toast('没有可转入的其他启用班级。','info');return;}
    const targetId=await window.ClassNoteUI.choose('选择目标班级',options,{description:'设备将从当前班级移出；原班级课程表、知识点及其他终端配置不受影响。'});
    if(!targetId)return;
    const target=classRows.find(row=>row.class_id===targetId);
    if(!await window.ClassNoteUI.confirm(`将“${device.terminal_name||'教室大屏'}”转移至“${target?.name||'目标班级'}”？终端凭证保留，设备会读取目标班级的展示配置。`,{title:'转移终端',confirmText:'转移'}))return;
    try{await api(`/api/admin/devices/${encodeURIComponent(device.terminal_id)}/move`,{method:'POST',body:{target_class_id:targetId}});if(activeDisplayTerminalId===device.terminal_id)activeDisplayTerminalId='';await loadClassDevices();await loadClasses();toast(`终端已转移至“${target?.name||'目标班级'}”。`);}
    catch(error){toast(error.message,'error');}
  }
  async function editClass(row) {
    const name = await window.ClassNoteUI.prompt('班级名称：', row.name);
    if (name === null) return;
    const class_code = await window.ClassNoteUI.prompt('班级编号（可留空）：', row.class_code || '');
    if (class_code === null) return;
    const notes = await window.ClassNoteUI.prompt('班级备注（可留空）：', row.notes || '');
    if (notes === null) return;
    try { await api(`/api/admin/classes/${encodeURIComponent(row.class_id)}`, { method: 'PUT', body: { name, class_code, notes } }); await loadClasses(); toast('班级信息已保存。'); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function changeClassStatus(row, action) {
    const verb = action === 'archive' ? '归档' : '恢复';
    if (!await window.ClassNoteUI.confirm(`${verb}“${row.name}”？${action === 'archive' ? '归档后该班级暂停新增内容及终端绑定。' : ''}`)) return;
    try { await api(`/api/admin/classes/${encodeURIComponent(row.class_id)}/${action}`, { method: 'POST', body: {} }); await loadClasses(); toast(`班级已${verb}。`); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function deleteClass(row) {
    if (!await window.ClassNoteUI.confirm(`永久删除空班级“${row.name}”？只有无知识点、课程、任务、媒体、白板及终端的班级可以删除。`)) return;
    try { await api(`/api/admin/classes/${encodeURIComponent(row.class_id)}`, { method: 'DELETE', body: { confirm_delete: true } }); await loadClasses(); toast('空班级已删除。'); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function switchActiveClass(classId) {
    if (classId === activeClassId) { closeDialog($('#class-switch-sheet')); return; }
    if (currentView === 'editor' && !await canLeaveEditor()) return;
    const trigger = $('#class-switch-trigger');
    const overlay = $('#class-switch-loading');
    if (trigger) trigger.disabled = true;
    if (overlay) overlay.hidden = false;
    document.body.classList.add('is-switching-class');
    try {
      const selected = await api('/api/admin/classes/active', { method: 'PUT', body: { class_id: classId } });
      activeClassId = selected.class_id;
      activeDisplayTerminalId = '';
      selectedClassCopyEntries.clear();
      syncClassCopySelectionUi();
      updateClassPreviewLinks();
      closeDialog($('#class-switch-sheet'));
      displayStatus = null; displayState = { control: { source: 'history', entry_id: null, page: 1, revision: 0 } };
      displaySettings = { ...defaultDisplaySettings };
      loadedViews.clear();
      if (currentView === 'editor') setView('dashboard', { force: true });
      else setView(currentView, { force: true });
      await loadClassDevices();
      await Promise.allSettled([
        loadClasses(), loadWorkspacePreferences(),
        api('/api/admin/display/settings').then(value => { displayState = value; displaySettings = { ...defaultDisplaySettings, ...(value.settings || {}) }; renderDashboardDisplayActions(); })
      ]);
      toast(`已切换到${selected.name}。`);
    } catch (error) { toast(error.message, 'error'); }
    finally {
      if (trigger) trigger.disabled = false;
      window.setTimeout(() => { if (overlay) overlay.hidden = true; document.body.classList.remove('is-switching-class'); }, 220);
      loadGlobalCommandTasks();void pollGlobalCommandTasks();
    }
  }
  let editorNavigationPending=false,editorPendingView=null;
  function navigationState(view, depth = internalHistoryDepth) {
    return { classnoteView: view, depth, featureSubpage: Boolean(featureSubpageFromCenter), featureOrigin: featureCenterOriginView };
  }
  function setView(view, { force = false, recordHistory = true } = {}) {
    if (!titles[view]) return false;
    if (currentView === 'editor' && view !== 'editor' && !force && (editorSnapshot !== editorStateKey() || autosaveTimer)) {
      editorPendingView=view;
      if(!editorNavigationPending){editorNavigationPending=true;void canLeaveEditor().then(allowed=>{editorNavigationPending=false;const pending=editorPendingView;editorPendingView=null;if(allowed&&pending)setView(pending,{force:true});});}
      return false;
    }
    if (currentView === 'courses' && view !== 'courses' && !$('#course-form')?.hidden) closeCourseForm();
    if (currentView === 'whiteboard' && view !== 'whiteboard') void endRemoteWhiteboardSession();
    if (currentView === 'library' && view !== 'library') setKnowledgeBulkMode(false, { clear: true });
    if (view === 'more') featureSubpageFromCenter = false;
    if (navigationReady && recordHistory && view !== currentView) {
      internalHistoryDepth++;
      window.history.pushState(navigationState(view), '', window.location.href);
    }
    panelScrollSave();
    currentView = view;
    document.body.dataset.currentView = view;
    const context = pageContextFor(view);
    document.body.dataset.pageLevel = context.level;
    document.body.classList.toggle('is-immersive-page', Boolean(context.immersive));
    document.body.classList.toggle('is-course-form-open',view==='courses'&&!$('#course-form')?.hidden);
    document.body.classList.toggle('is-feature-center', view === 'more');
    document.body.classList.toggle('is-feature-subpage', view !== 'more' && featureSubpageFromCenter);
    $('#feature-page-back').hidden = context.level === 'primary' || context.immersive;
    $('#feature-page-back').setAttribute('aria-label', `返回${titles[view] || '上一页'}`);
    $$('[data-panel]').forEach(panel => {
      const active = panel.dataset.panel === view;
      panel.hidden = !active;
      panel.classList.toggle('is-visible', active);
    });
    document.body.classList.toggle('is-editing', view === 'editor');
    updateGlobalFloatVisibility();
    $('#view-title').textContent = view === 'editor' ? ($('#editor-heading').textContent || '新建知识点') : titles[view];
    collapseDuplicatePanelHeading(view);
    setNavState(view);
    if (view === 'help') { const input = $('#help-search'); if (input) input.value = ''; filterHelp(''); }
    if (view === 'about' || view === 'changelog') fillProductMetadata();
    if (view === 'runtime') void loadRuntimeDiagnostics();
    if (view === 'dashboard') loadDashboard();
    if (view === 'more') loadFeatureCenterCounts();
    if (view === 'library') {
      openLibraryHome();
      loadLibraryHome();
    }
    if (view === 'queue' && !loadedViews.has('queue')) loadQueue();
    if (view === 'classes') loadClasses();
    if (view === 'drafts' && !loadedViews.has('drafts')) loadDrafts();
    if (view === 'scheduled' && !loadedViews.has('scheduled')) loadScheduled();
    if (view === 'trash' && !loadedViews.has('trash')) loadTrash();
    if (view === 'courses') {
      loadCourses();
      window.clearInterval(courseClockInterval);
      updateCourseNowLine();
      courseClockInterval=window.setInterval(updateCourseNowLine,30000);
    } else window.clearInterval(courseClockInterval);
    if (view === 'tasks') loadTasks();
    if (view === 'announcements') loadAnnouncements();
    if (view === 'settings') {
      openSettingsCategory('home');
      if (!loadedViews.has('settings')) loadSettings();
    }
    if (view === 'queue') {
      ensurePreviewFrame('control-preview');
      loadDisplayControl();
    }
    if (view === 'timers') {
      void loadDisplayControl();
      renderTimerCenter();
      window.clearInterval(timerCenterInterval);
      timerCenterInterval = window.setInterval(renderTimerCenter, 250);
    } else window.clearInterval(timerCenterInterval);
    if(view==='special-schedule')loadScheduleSpecials();
    if(view==='whiteboard')loadWhiteboard();
    if(view==='layouts')loadInformationLayouts();
    if(view==='plans')loadDisplayPlans();
    if(view==='scenarios')loadDisplayScenarios();
    if(view==='media'&&!preserveMediaPanelOnReturn)loadMediaLibrary();
    preserveMediaPanelOnReturn=false;
    if(view==='search')renderSearchHistory();
    if(view==='shortcuts')renderShortcutEditor();
    if(view!=='whiteboard')window.clearInterval(whiteboardPollTimer);
    if (view === 'queue' || view === 'dashboard' || view === 'timers') {
      startDisplayStatusPolling();
    } else {
      window.clearInterval(displayStatusTimer);
    }
    if (view !== 'editor') requestAnimationFrame(() => {
      const top = scrollPositions.get(view) || 0;
      if (document.body.classList.contains('is-feature-center') || document.body.classList.contains('is-feature-subpage')) $('.admin-main')?.scrollTo({ top, behavior: 'instant' });
      else window.scrollTo({ top, behavior: 'instant' });
    });
    return true;
  }
  function collapseDuplicatePanelHeading(view) {
    const panel = document.querySelector(`[data-panel="${view}"]`);
    const heading = panel?.querySelector('.subpage-heading, .product-header');
    const title = $('#view-title')?.textContent || '';
    const h2 = heading?.querySelector('h2');
    const clean = value => String(value || '').trim().replace(/[.!。！？?]+$/u, '');
    if (!heading || !h2 || clean(h2.textContent) !== clean(title)) return;
    heading.querySelectorAll(':scope > div > p, .course-editor-header p').forEach(copy => { copy.hidden = true; });
    h2.classList.add('sr-only');
    heading.querySelector(':scope > .ui-icon, :scope > [data-lucide]')?.classList.add('sr-only');
    heading.querySelector('.section-kicker')?.classList.add('sr-only');
    const wrapper = heading.querySelector(':scope > div');
    if (wrapper && [...wrapper.children].every(child => child.hidden || child.classList.contains('sr-only'))) wrapper.hidden = true;
    if (![...heading.children].some(child => !child.hidden && !child.classList.contains('sr-only'))) heading.hidden = true;
  }
  function openMoreSheet() {
    if (currentView !== 'more') featureCenterOriginView = currentView;
    setView('more');
  }
  function returnFromFeatureCenter() {
    navigateBack();
  }
  function navigateBack() {
    if (currentView === 'settings' && !$('#settings-detail').hidden) { openSettingsCategory('home'); return; }
    if (currentView === 'library' && libraryPage !== 'home') {
      openLibraryHome();
      void loadLibraryHome();
      return;
    }
    if (navigationReady && internalHistoryDepth > 0) { window.history.back(); return; }
    const fallback = currentView === 'more' ? featureCenterOriginView : ({ about:'dashboard', help:'about', changelog:'about', privacy:'about', licenses:'about', runtime:'about', editor:returnView })[currentView] || 'dashboard';
    featureSubpageFromCenter = false;
    setView(fallback, { force: true, recordHistory: false });
  }
  window.addEventListener('popstate', event => {
    if (!navigationReady || !event.state?.classnoteView) return;
    if (allowBrowserPop) allowBrowserPop = false;
    else if (currentView === 'editor' && (editorSnapshot !== editorStateKey() || autosaveTimer)) {
      window.history.pushState(navigationState(currentView, internalHistoryDepth), '', window.location.href);
      void canLeaveEditor().then(allowed => {
        if (!allowed) return;
        allowBrowserPop = true;
        window.history.back();
      });
      return;
    }
    internalHistoryDepth = Math.max(0, Number(event.state.depth) || 0);
    featureSubpageFromCenter = Boolean(event.state.featureSubpage);
    featureCenterOriginView = event.state.featureOrigin || featureCenterOriginView;
    setView(event.state.classnoteView, { force: true, recordHistory: false });
  });
  function filterFeatureModules(query) {
    const normalized = String(query || '').trim().toLocaleLowerCase('zh-CN');
    let visibleCount = 0;
    $$('#feature-center-content .feature-group').forEach(group => {
      let groupCount = 0;
      group.querySelectorAll('.feature-module').forEach(module => {
        const searchable = `${module.querySelector('.feature-module-name')?.textContent || ''} ${module.dataset.featureSearch || ''}`.toLocaleLowerCase('zh-CN');
        const match = !normalized || searchable.includes(normalized);
        module.hidden = !match;
        if (match) groupCount += 1;
      });
      group.hidden = groupCount === 0;
      visibleCount += groupCount;
    });
    $('#feature-search-empty').hidden = !normalized || visibleCount > 0;
  }
  async function loadFeatureCenterCounts() {
    const badges = ['#more-draft-count', '#more-scheduled-count', '#more-trash-count'];
    const results = await Promise.allSettled([
      api('/api/admin/dashboard'), api('/api/admin/scheduled'), api('/api/admin/status')
    ]);
    const values = [
      results[0].status === 'fulfilled' ? results[0].value.drafts : null,
      results[1].status === 'fulfilled' ? results[1].value.length : null,
      results[2].status === 'fulfilled' ? results[2].value.trash_count : null
    ];
    badges.forEach((selector, index) => {
      const badge = $(selector);
      const count=Number(values[index]);
      if (values[index] === null || !Number.isFinite(count) || count <= 0) {
        badge.hidden = true;
        badge.removeAttribute('title');
        return;
      }
      badge.hidden = false;
      badge.textContent = String(count);
      badge.removeAttribute('title');
    });
  }
  function updatePreviewFrameScale(frameId) {
    fitPreviewFrame(frameId);
  }
  function ensurePreviewFrame(frameId) {
    const frame = document.getElementById(frameId);
    if (!frame) return;
    const terminalId=previewTerminalFor(frameId),targetKey=`${activeClassId}:${terminalId||'class'}`;
    fitPreviewFrame(frameId,terminalId);
    if (frame.dataset.loaded === 'true' && frame.dataset.previewKey === targetKey) return;
    frame.dataset.loaded = 'true';
    frame.dataset.classId = activeClassId;
    frame.dataset.previewKey=targetKey;
    frame.src = classPreviewUrl(terminalId);
    updatePreviewFrameScale(frameId);
  }
  function renderTerminalDiagnostics(status) {
    const list = $('#terminal-system-stats');
    const badge = $('#terminal-diagnostic-status');
    if (!list || !badge) return;
    const state = status?.online_state || (status?.online ? 'online' : 'offline');
    const online = state === 'online';
    const unstable = state === 'unstable';
    const stateLabel = online ? '终端在线' : unstable ? '连接不稳定' : status?.last_seen ? '终端离线' : '未连接';
    badge.dataset.state = state;
    badge.classList.toggle('is-connected', online);
    badge.classList.toggle('is-warning', unstable);
    badge.classList.toggle('is-error', state === 'offline' && Boolean(status?.last_seen));
    badge.replaceChildren(icon(online ? 'wifi' : unstable ? 'activity' : 'wifi-off'), element('span', '', stateLabel));
    const terminal = status?.terminal;
    const command = status?.pending_command || status?.latest_command;
    const commandLabels = { pending: '等待发送', received: '终端已接收', applied: '已应用', failed: '执行失败', expired: '已过期' };
    const syncLabels = { applied: '配置已应用', waiting: '等待终端确认', offline: '终端离线' };
    const lastHeartbeat = status?.last_seen ? formatTime(status.last_seen) : '未收到心跳';
    const heartbeatAge = status?.age_seconds !== null && status?.age_seconds !== undefined && Number.isFinite(Number(status.age_seconds))
      ? `${online ? '当前间隔' : '最后记录'} · ${Number(status.age_seconds).toFixed(1)} 秒前`
      : '未获取';
    const recorded = value => online ? value : `最后上报 · ${value}`;
    const interaction = terminal?.interaction_state && typeof terminal.interaction_state === 'object' ? terminal.interaction_state : null;
    const interactionKnown = interaction && Object.keys(interaction).length > 0;
    const toolNames = { display: '正常展示', whiteboard: '电子白板', annotation: '屏幕批注', spotlight: '聚光灯', magnifier: '局部放大镜', tools: '课堂工具中心', timer: '计时面板', controls: '终端控制', library: '知识库', media: '媒体展示', pdf: 'PDF 展示' };
    const timerStates = { idle: '未开始', running: '运行中', paused: '已暂停', finished: '已结束' };
    const timerSeconds = Number(interaction?.timer_remaining_seconds);
    const timerTime = Number.isFinite(timerSeconds) ? `${interaction?.timer_type === 'countup' ? '已计时' : '剩余'} ${String(Math.floor(timerSeconds / 3600)).padStart(2, '0')}:${String(Math.floor(timerSeconds % 3600 / 60)).padStart(2, '0')}:${String(timerSeconds % 60).padStart(2, '0')}` : '—';
    const notReported = '终端尚未上报';
    const items = [
      ['终端 ID', terminal?.id || '未获取'],
      ['终端名称', terminal?.name || '未获取'],
      ['当前模式', status?.mode ? modeName(status.mode) : '未获取'],
      ['最后心跳', lastHeartbeat],
      ['心跳间隔', heartbeatAge],
      ['屏幕分辨率', terminal?.resolution || '未获取'],
      ['连续运行时间', terminal ? recorded(formatRuntime(terminal.uptime_seconds)) : '未获取'],
      ['通信延迟', terminal?.latency_ms == null ? '未获取' : recorded(`${terminal.latency_ms} ms`)],
      ['当前操作', interactionKnown ? recorded(toolNames[interaction.active_tool] || '正常展示') : notReported],
      ['白板状态', interactionKnown ? recorded(interaction.whiteboard_active ? `使用中 · 第 ${interaction.whiteboard_page || 1}/${interaction.whiteboard_pages || 1} 页 · ${interaction.whiteboard_sync || '同步状态未知'}` : '未使用') : notReported],
      ['屏幕批注', interactionKnown ? recorded(interaction.annotation_active ? '已开启' : '未开启') : notReported],
      ['课堂计时', interactionKnown ? recorded(`${timerStates[interaction.timer_status] || '状态未知'} · ${interaction.timer_type === 'countup' ? '正向计时' : interaction.timer_type === 'exam' ? '考试计时' : '倒计时'} · ${timerTime}`) : notReported],
      ['图片缩放', interactionKnown ? recorded(interaction.image_zoom_active ? `${Number(interaction.image_zoom_scale || 1).toFixed(2)}×` : '未放大') : notReported],
      ['浏览器全屏', interactionKnown ? recorded(interaction.fullscreen ? '已进入' : '未进入') : notReported],
      ['主工具栏', interactionKnown ? recorded(interaction.toolbar_visible ? '显示中' : '已隐藏') : notReported],
      ['大屏本地操作', interactionKnown ? recorded(interaction.local_controls_enabled ? '已允许' : '已锁定') : notReported],
      ['配置版本', terminal ? `目标 ${status?.display?.config_revision ?? '—'} · 已应用 ${terminal.applied_config_revision ?? '—'}` : '未获取'],
      ['控制版本', terminal ? `目标 ${status?.display?.control?.revision ?? '—'} · 已应用 ${terminal.applied_control_revision ?? '—'}` : '未获取'],
      ['配置同步', syncLabels[status?.sync_status] || '状态未知'],
      ['最近指令', command ? `${commandLabels[command.status] || '状态未知'} · ${formatTime(command.created_at) || '时间未知'}` : '无待处理指令']
    ];
    list.replaceChildren();
    for (const [label, value] of items) {
      const row = element('div');
      row.append(element('dt', '', label), element('dd', '', String(value)));
      list.append(row);
    }
  }
  function renderDisplayStatus(status) {
    displayStatus = status;
    const state = status?.online_state || (status?.online ? 'online' : status?.last_seen ? 'offline' : 'offline');
    const online = state === 'online';
    const unstable = state === 'unstable';
    const label = online ? '终端在线' : unstable ? '连接不稳定' : status?.last_seen ? '终端离线' : '未连接';
    const statusIcon = online ? 'wifi' : unstable ? 'activity' : 'wifi-off';
    for (const id of ['service-status', 'control-service-status', 'display-terminal-status', 'timer-terminal-status']) {
      const pill = document.getElementById(id);
      if (!pill) continue;
      pill.classList.toggle('is-connected', online);
      pill.classList.toggle('is-warning', unstable);
      pill.classList.toggle('is-error', state === 'offline' && Boolean(status?.last_seen));
      pill.replaceChildren(icon(statusIcon), element('span', '', label));
    }
    const value = status?.last_seen
      ? `${online ? '最近心跳' : unstable ? '心跳延迟' : '最后在线'} ${formatTime(status.last_seen)}`
      : '等待教室大屏连接';
    $('#display-terminal-sync').textContent = value;
    $('#display-last-sync').textContent = value;
    $('#control-last-sync').textContent = value;
    if (status?.entry_id) {
      const current = [...displayEntries.history, ...displayEntries.queue].find(item => Number(item.id) === Number(status.entry_id));
      if (current) showControlEntry(current);
    }
    renderDashboardDisplayActions();
    renderDisplaySettingsSummary();
  }
  function renderDisplayStatusError() {
    for (const id of ['service-status', 'control-service-status', 'display-terminal-status']) {
      const pill = document.getElementById(id);
      if (!pill) continue;
      pill.classList.remove('is-connected', 'is-error'); pill.classList.add('is-warning');
      pill.replaceChildren(icon('circle-alert'), element('span', '', '状态暂不可用'));
    }
    $('#display-terminal-sync').textContent = '连接状态暂不可用';
    $('#display-last-sync').textContent = '稍后重试';
    $('#control-last-sync').textContent = '稍后重试';
    displayStatus = { ...(displayStatus || {}), online: false, online_state: 'unknown', sync_status: 'unknown' };
    renderDashboardDisplayActions();
  }
  function showControlEntry(entry) {
    const title = entry?.title || (entry ? '无标题知识点' : '暂无已发布内容');
    $('#display-current-title').textContent = title;
    $('#control-current-title').textContent = title;
    $('#control-current-date').textContent = entry ? formatDate(entry.date) : '—';
  }
  function syncDisplaySettingsForm() {
    for (const input of $$('[data-display-setting]')) {
      const key = input.dataset.displaySetting;
      const value = displaySettings[key];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else if (key === 'countdown_target_at') input.value = value ? toLocalDateTime(value) : '';
      else input.value = String(value ?? '');
      if (key === 'library_width') input.disabled = !displaySettings.library_visible;
      updateDisplaySettingOutput(key, value);
    }
    $$('[data-display-quick]').forEach(button => {
      const active = Boolean(displaySettings[button.dataset.displayQuick]);
      button.setAttribute('aria-pressed', String(active));
    });
    $('#display-settings-save-state').textContent = '设置已同步';
    renderDashboardDisplayActions();
    renderDisplaySettingsSummary();
  }
  function renderDashboardDisplayActions() {
    const liveMode = displayStatus && displayStatus.online_state !== 'offline' ? displayStatus.mode : null;
    const currentMode = liveMode || displaySettings.mode || 'standard';
    if (currentMode !== 'desktop_clock') dashboardPreviousMode = currentMode;
    const onlineState = displayStatus?.online_state;
    const terminalReachable = onlineState === 'online' || onlineState === 'unstable';
    const applicationState = onlineState === 'unknown' || !displayStatus ? '状态未知'
      : !terminalReachable ? '终端离线'
        : displayStatus.sync_status === 'applied' ? '已应用' : '等待确认';
    const stateForSetting = active => {
      if (applicationState === '已应用') return active ? '已开启' : '已关闭';
      if (applicationState === '终端离线') return active ? '已保存 · 离线' : '已关闭 · 离线';
      return applicationState;
    };
    const controlsConfirmed = terminalReachable && displayStatus?.sync_status === 'applied';
    $$('[data-display-quick]').forEach(control => {
      const key = control.dataset.displayQuick;
      control.setAttribute('aria-pressed', String(Boolean(controlsConfirmed && displaySettings[key])));
      control.dataset.syncState = controlsConfirmed ? 'applied' : applicationState === '终端离线' ? 'offline' : 'waiting';
    });
    const button = $('#dashboard-clock-toggle');
    const label = $('#dashboard-clock-label');
    if (button && label) {
      const showingClock = terminalReachable ? liveMode === 'desktop_clock' : displaySettings.mode === 'desktop_clock';
      label.textContent = showingClock ? '恢复展示' : '桌面时钟';
      button.setAttribute('aria-pressed', String(Boolean(terminalReachable && showingClock)));
      button.setAttribute('aria-label', showingClock ? '恢复知识展示' : '切换至桌面时钟');
      const image = button.querySelector('.ui-icon');
      if (image) image.src = `/assets/icons/${showingClock ? 'monitor-play' : 'clock-3'}.svg`;
      const statusLabel = $('#dashboard-clock-state');
      if (statusLabel) statusLabel.textContent = terminalReachable
        ? (showingClock ? '正在显示时钟' : applicationState)
        : applicationState;
    }
    const auto = Boolean(displaySettings.auto_play);
    const pageTurn = Boolean(displaySettings.auto_page_turn);
    const autoLabel = $('#dashboard-auto-label');
    const autoInterval = $('#dashboard-auto-interval');
    if (autoLabel) autoLabel.textContent = auto
      ? stateForSetting(true)
      : pageTurn ? `轮播关闭 · 翻页${stateForSetting(true)}` : stateForSetting(false);
    if (autoInterval) autoInterval.textContent = auto
      ? `${Math.max(5, Number(displaySettings.switch_interval) || 30)} 秒`
      : pageTurn ? `手动轮播 · 自动翻页 ${Math.max(5, Number(displaySettings.page_interval) || 12)} 秒` : '手动切换';
    const blackScreenState = $('#console-black-screen-state');
    if (blackScreenState) blackScreenState.textContent = stateForSetting(Boolean(displaySettings.black_screen));
    const freezeState = $('#console-freeze-state');
    if (freezeState) freezeState.textContent = stateForSetting(Boolean(displaySettings.frozen));
    const modeState = $('#control-mode-state');
    if (modeState) modeState.textContent = terminalReachable ? modeName(liveMode || currentMode) : applicationState;
    const remoteState = $('#control-remote-state');
    if (remoteState) remoteState.textContent = onlineState === 'online' ? '可远程控制'
      : onlineState === 'unstable' ? '连接不稳定' : onlineState === 'unknown' ? '状态未知' : '终端离线';
    const remoteButton = $('#control-remote-open');
    if (remoteButton) remoteButton.setAttribute('aria-label', `大屏遥控，${remoteState?.textContent || '状态未知'}`);
  }
  function updateDisplaySettingOutput(key, value) {
    const output = document.getElementById(`display-${key.replaceAll('_', '-')}-value`);
    if (!output) return;
    const numeric = Number(value);
    if (key === 'line_height') output.textContent = numeric.toFixed(2);
    else if (key === 'library_width') output.textContent = `${numeric}%`;
    else if (key === 'image_zoom_max') output.textContent = `${numeric.toFixed(2).replace(/0+$/,'').replace(/\.$/,'')}×`;
    else if (key === 'toolbar_auto_hide_seconds') output.textContent = `${numeric} 秒`;
    else output.textContent = `${numeric} px`;
  }
  function updateDisplayEntryOptions() {
    const source = $('#display-source').value === 'queue' ? 'queue' : 'history';
    const list = displayEntries[source] || [];
    const select = $('#display-entry-select');
    const selectedId = displayState.control?.entry_id;
    select.replaceChildren(new Option(source === 'queue' ? '队列首条' : '最新内容', ''));
    for (const entry of list) {
      const label = `${formatDate(entry.date)} · ${entry.title || '无标题知识点'}`;
      select.append(new Option(label, String(entry.id)));
    }
    select.value = selectedId == null ? '' : String(selectedId);
    if (!select.value && selectedId != null) select.value = '';
    $('#remote-page-label').textContent = `第 ${Math.max(1, Number(displayStatus?.page || displayState.control?.page || 1))} 页`;
  }
  async function loadDisplayControl() {
    try {
      const [state, status, history, queue] = await Promise.all([
        api('/api/admin/display/settings'), api('/api/admin/display/status'), api('/api/knowledge'), api('/api/queue')
      ]);
      displayState = state;
      displaySettings = { ...defaultDisplaySettings, ...(state.settings || {}) };
      displayEntries = { history, queue };
      syncDisplaySettingsForm();
      $('#display-source').value = state.control?.source === 'queue' ? 'queue' : 'history';
      updateDisplayEntryOptions();
      renderDisplayStatus(status);
      syncTimerForm();
      renderTimerCenter();
      void loadClockEditor();
    } catch (error) {
      $('#display-settings-save-state').textContent = '设置读取失败';
      toast(error.message, 'error');
    }
  }
  function syncTimerForm() {
    const form = $('#timer-center-form');
    if (!form) return;
    form.elements.timer_type.value = displaySettings.timer_type || 'countdown';
    form.elements.title.value = displaySettings.timer_title || displaySettings.countdown_title || '';
    form.elements.duration_minutes.value = String((Number(displaySettings.countdown_duration_seconds) || 2700) / 60);
    form.elements.focus_minutes.value = String((Number(displaySettings.timer_focus_seconds) || 1500) / 60);
    form.elements.break_minutes.value = String((Number(displaySettings.timer_break_seconds) || 300) / 60);
    form.elements.cycles.value = String(Number(displaySettings.timer_focus_cycles) || 4);
    form.elements.target_at.value = displaySettings.countdown_target_at ? toLocalDateTime(displaySettings.countdown_target_at) : '';
    updateTimerFields();
  }
  function updateTimerFields() {
    const type = $('#timer-center-form').elements.timer_type.value;
    $('#timer-duration-fields').hidden = !['countdown'].includes(type);
    $('#timer-focus-fields').hidden = type !== 'focus';
    $('#timer-target-field').hidden = type !== 'date';
  }
  function timerPayload() {
    const form = $('#timer-center-form');
    const type = form.elements.timer_type.value;
    const minutes = Number(form.elements.duration_minutes.value);
    const focusMinutes = Number(form.elements.focus_minutes.value);
    const breakMinutes = Number(form.elements.break_minutes.value);
    const cycles = Number(form.elements.cycles.value);
    const localTarget = form.elements.target_at.value;
    return {
      timer_type: type,
      title: form.elements.title.value.trim(),
      duration_seconds: Number.isFinite(minutes) ? Math.round(minutes * 60) : 0,
      focus_seconds: Number.isFinite(focusMinutes) ? Math.round(focusMinutes * 60) : 0,
      break_seconds: Number.isFinite(breakMinutes) ? Math.round(breakMinutes * 60) : 0,
      cycles,
      target_at: localTarget ? new Date(localTarget).toISOString() : ''
    };
  }
  function renderTimerCenter() {
    const face = $('#timer-center-value');
    if (!face) return;
    const formType = $('#timer-center-form').elements.timer_type.value;
    const type = displaySettings.timer_type || 'countdown';
    const active = displaySettings.timer_status || displaySettings.countdown_status || 'idle';
    const now = Date.now();
    let seconds = 0;
    if (type === 'countup') {
      seconds = Math.max(0, Number(displaySettings.timer_elapsed_seconds) || 0);
      const started = Date.parse(displaySettings.timer_started_at || '');
      if (active === 'running' && Number.isFinite(started)) seconds += Math.floor((now - started) / 1000);
    } else if (type === 'date' || displaySettings.countdown_mode === 'date') {
      const target = Date.parse(displaySettings.countdown_target_at || '');
      seconds = Number.isFinite(target) ? Math.max(0, Math.ceil((target - now) / 1000)) : 0;
    } else if (active === 'running') {
      const end = Date.parse(displaySettings.countdown_end_at || '');
      seconds = Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
    } else if (active === 'paused') seconds = Math.max(0, Number(displaySettings.countdown_remaining_seconds) || 0);
    else seconds = type === 'focus'
      ? Number(displaySettings.timer_focus_seconds) || 1500
      : Number(displaySettings.countdown_duration_seconds) || 2700;
    const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
    const mm = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    face.textContent = `${hh}:${mm}:${ss}`;
    const labels = { countdown: '时长倒计时', countup: '正向计时', focus: '专注循环', date: '重要日期' };
    const configuredTitle = displaySettings.timer_title || displaySettings.countdown_title || '';
    $('#timer-center-label').textContent = configuredTitle || (labels[type] || labels.countdown);
    const focusState = type === 'focus' ? ` · 第 ${displaySettings.timer_cycle_index || 1}/${displaySettings.timer_focus_cycles || 4} 轮 · ${displaySettings.timer_phase === 'break' ? '休息' : '专注'}` : '';
    const stateLabels = { idle: '未开始', running: '运行中', paused: '已暂停', finished: '已结束' };
    $('#timer-center-state').textContent = `${stateLabels[active] || stateLabels.idle}${focusState}${type !== formType ? ' · 当前选择尚未保存' : ''}`;
  }
  async function runTimerToolAction(action, button) {
    if (button?.disabled) return;
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    try {
      const result = await api('/api/admin/display/timer', { method: 'POST', body: { action, ...timerPayload() } });
      displayState = result;
      displaySettings = { ...defaultDisplaySettings, ...(result.settings || {}) };
      syncDisplaySettingsForm(); syncTimerForm(); renderTimerCenter();
      toast(action === 'configure' ? '计时设置已保存。' : controlOutcome('计时操作'), displayStatus?.online ? 'success' : 'info');
      void pollDisplayStatus();
    } catch (error) { toast(error.message || '计时操作失败，请重试。', 'error'); }
    finally { if (button) { button.disabled = false; button.removeAttribute('aria-busy'); } }
  }
  async function pollDisplayStatus() {
    if (displayStatusBusy || document.visibilityState === 'hidden') return;
    displayStatusBusy = true;
    try { renderDisplayStatus(await api('/api/admin/display/status')); }
    catch { renderDisplayStatusError(); }
    finally { displayStatusBusy = false; }
    if(Date.now()-classDevicesRefreshedAt>5000)void loadClassDevices();
  }
  function startDisplayStatusPolling() {
    window.clearInterval(displayStatusTimer);
    void pollDisplayStatus();
    displayStatusTimer = window.setInterval(pollDisplayStatus, 1000);
  }
  async function persistDisplaySettings() {
    $('#display-settings-save-state').textContent = '正在保存…';
    try {
      syncClockLayoutConfig();
      displayState = await api('/api/admin/display/settings', { method: 'PUT', body: { settings: displaySettings } });
      displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
      syncDisplaySettingsForm();
      $('#display-settings-save-state').textContent = displayStatus?.online ? '已保存至服务器' : '已保存；教室大屏离线，连接后同步';
      return true;
    } catch (error) {
      $('#display-settings-save-state').textContent = '保存失败 · 点击重试';
      toast(error.message, 'error');
      return false;
    }
  }
  function queueDisplaySettingsSave(delay = 250) {
    window.clearTimeout(displaySettingsTimer);
    displaySettingsTimer = window.setTimeout(persistDisplaySettings, delay);
  }
  async function saveDisplayControl(next) {
    displayControlRequest = displayControlRequest.then(async () => {
      const result = await api('/api/admin/display/control', { method: 'PUT', body: next });
      displayState = result;
      displayStatus = { ...(displayStatus || {}), display: result, page: result.control.page };
      updateDisplayEntryOptions();
      return result;
    });
    return displayControlRequest;
  }
  async function moveRemoteEntry(delta) {
    const currentSource = $('#display-source').value === 'queue' ? 'queue' : 'history';
    const list = displayEntries[currentSource] || [];
    const currentId = displayState.control?.entry_id;
    const index = currentId == null ? 0 : list.findIndex(item => Number(item.id) === Number(currentId));
    const nextIndex = (index < 0 ? 0 : index) + delta;
    if (nextIndex < 0 || nextIndex >= list.length) return;
    try {
      await saveDisplayControl({ source: currentSource, entry_id: list[nextIndex].id, page: 1 });
      toast(controlOutcome('内容切换指令'), displayStatus?.online ? 'success' : 'info');
    } catch (error) { toast(error.message, 'error'); }
  }
  async function moveRemotePage(delta) {
    const current = Math.max(1, Number(displayStatus?.page || displayState.control?.page || 1));
    const next = Math.max(1, current + delta);
    try {
      await saveDisplayControl({ source: displayState.control?.source || 'history', entry_id: displayState.control?.entry_id ?? null, page: next });
      toast(controlOutcome('分页指令'), displayStatus?.online ? 'success' : 'info');
    }
    catch (error) { toast(error.message, 'error'); }
  }
  function makeDisplaySettingsSection(details, title) {
    if (!details) return null;
    const section = element('section', 'display-settings-group display-settings-section');
    const heading = element('h3', 'display-settings-section-heading', title);
    section.append(heading);
    for (const child of [...details.children]) {
      if (child.tagName !== 'SUMMARY') section.append(child);
    }
    details.replaceWith(section);
    return section;
  }
  function buildDisplaySettingsCenter() {
    if (displaySettingsCenterBuilt) return;
    const page = $('#display-settings-page');
    if (!page) return;
    const header = page.querySelector(':scope > .subpage-heading');
    $('#display-terminal-status')?.remove();
    const groups = [...page.querySelectorAll(':scope > details.display-settings-group')];
    const byTitle = title => groups.find(group => group.querySelector(':scope > summary')?.textContent.includes(title));
    const modeGroup = makeDisplaySettingsSection(byTitle('展示模式'), '展示内容与来源');
    const typographyGroup = makeDisplaySettingsSection(byTitle('排版与知识库'), '排版与知识库');
    const pagingGroup = makeDisplaySettingsSection(byTitle('自动翻页'), '自动翻页');
    const clockGroup = makeDisplaySettingsSection(byTitle('桌面时钟'), '桌面时钟');
    const countdownGroup = makeDisplaySettingsSection(byTitle('倒计时'), '倒计时');
    const informationGroup = makeDisplaySettingsSection(byTitle('综合信息'), '综合信息');
    const presetGroup = makeDisplaySettingsSection(byTitle('配置预设与撤销'), '配置预设与撤销');
    const footer = page.querySelector(':scope > .display-settings-footer');

    const modeSelect=$('[data-display-setting="mode"]');
    const modeLabel=modeSelect?.closest('label');
    const modePicker=element('section','display-mode-picker');
    modePicker.setAttribute('aria-label','选择展示模式');
    const modePickerHeading=element('div','display-mode-picker-heading');
    modePickerHeading.append(element('span','','当前运行模式'),element('strong','',modeName(currentDisplaySettingsMode())));
    modePickerHeading.lastElementChild.id='display-mode-current';
    const modeGrid=element('div','display-mode-grid');modeGrid.id='display-mode-grid';
    const modeDefinitions=[['standard','标准知识展示','monitor-play'],['immersive','沉浸式教学','book-open-text'],['desktop_clock','桌面时钟','clock-3'],['countdown','考试与学习倒计时','timer'],['information','教室综合信息','layout-dashboard'],['media','媒体展示','images'],['whiteboard','电子白板','square-pen']];
    for(const [value,label,iconName] of modeDefinitions){
      const card=element('button','display-mode-tile');card.type='button';card.dataset.pendingMode=value;card.setAttribute('aria-pressed','false');
      const thumb=element('span','display-mode-thumb');thumb.dataset.mode=value;
      for(let index=0;index<3;index++)thumb.append(element('i',`thumb-part thumb-part-${index+1}`));
      card.append(thumb,icon(iconName),element('strong','',label));modeGrid.append(card);
    }
    const modePickerFooter=element('div','display-mode-picker-footer');
    const modeTarget=element('span','display-mode-target','应用到当前选中的大屏');modeTarget.id='display-mode-target';
    const modeApply=element('button','button button-primary','应用所选模式');modeApply.type='button';modeApply.id='display-mode-apply';modeApply.disabled=true;
    modePickerFooter.append(modeTarget,modeApply);modePicker.append(modePickerHeading,modeGrid,modePickerFooter);
    if(modeLabel)modeLabel.remove();
    modeGroup?.prepend(modePicker);

    const home = element('div', 'display-settings-home');
    home.id = 'display-settings-home';
    const statusCard = element('section', 'display-config-state-card');
    statusCard.setAttribute('aria-label', '当前大屏展示状态');
    const stateInfo = element('div', 'display-config-state-info');
    const stateKicker = element('p', 'display-config-eyebrow', '当前展示');
    const stateTitle = element('strong', 'display-config-current-mode', '正在读取');
    stateTitle.id = 'display-config-current-mode';
    const statePreset = element('span', 'display-config-current-preset', '当前配置');
    statePreset.id = 'display-config-current-preset';
    const stateMeta = element('div', 'display-config-state-meta');
    stateMeta.append(element('span', 'display-config-sync', '检查同步状态'));
    stateMeta.lastElementChild.id = 'display-config-sync';
    stateInfo.append(stateKicker, stateTitle, statePreset, stateMeta);
    const clock = element('div', 'display-config-live-clock');
    const time = element('time', '', '—:—');
    time.id = 'display-config-time';
    const date = element('span', '', '');
    date.id = 'display-config-date';
    clock.append(time, date);
    statusCard.append(stateInfo, clock);

    const presetsBlock = element('section', 'display-config-block');
    const presetsHeading = element('div', 'display-config-block-heading');
    presetsHeading.append(element('h3', '', '展示预设'));
    const managePresets = element('button', 'display-config-inline-action', '预设管理');
    managePresets.type = 'button';
    managePresets.addEventListener('click', () => setDisplaySettingsSubpage('presets'));
    presetsHeading.append(managePresets);
    const presetStrip = element('div', 'display-config-preset-strip');
    presetStrip.id = 'display-config-preset-strip';
    presetsBlock.append(presetsHeading, presetStrip);

    const quickBlock = element('section', 'display-config-block');
    quickBlock.append(element('div', 'display-config-block-heading', '快捷设置'));
    const quickGrid = element('div', 'display-config-quick-grid');
    quickGrid.setAttribute('aria-label', '快捷展示设置');
    const modeCard = element('button', 'display-config-quick-card display-config-mode-card');
    modeCard.type = 'button';
    modeCard.dataset.openConfig = 'mode';
    modeCard.append(icon('monitor-play'), element('span', 'display-config-quick-copy'));
    modeCard.lastElementChild.append(element('strong', '', '展示模式'));
    const modeValue = element('span', '', '正在读取');
    modeValue.id = 'display-config-quick-mode';
    modeCard.lastElementChild.append(modeValue);
    modeCard.append(icon('chevron-right', 'display-config-chevron'));
    quickGrid.append(modeCard);
    const quickDefinitions = [
      { key:'auto_play', title:'自动轮播', icon:'repeat-2', kind:'setting', detail:'按展示队列循环播放' },
      { key:'desktop_clock', title:'桌面时钟', icon:'clock-3', kind:'mode', mode:'desktop_clock', detail:'课间与自习时显示时钟' },
      { key:'countdown', title:'倒计时', icon:'timer', kind:'mode', mode:'countdown', detail:'显示当前计时任务' },
    ];
    for (const item of quickDefinitions) {
      const card = element('div', 'display-config-quick-card');
      card.dataset.quickCard = item.key;
      card.append(icon(item.icon), element('span', 'display-config-quick-copy'));
      const copy = card.lastElementChild;
      copy.append(element('strong', '', item.title));
      const value = element('span', 'display-config-quick-value', item.detail);
      value.dataset.quickValue = item.key;
      copy.append(value);
      const label = element('label', 'display-config-switch');
      label.setAttribute('aria-label', `${item.title}开关`);
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('aria-label', `${item.title}开关`);
      input.dataset.quickToggle = item.key;
      if (item.kind === 'setting') input.dataset.quickSetting = item.key;
      else input.dataset.quickMode = item.mode;
      label.append(input, element('span', 'display-config-switch-track'));
      card.append(label);
      quickGrid.append(card);
    }
    quickBlock.append(quickGrid);

    const detailBlock = element('section', 'display-config-block');
    detailBlock.append(element('div', 'display-config-block-heading', '详细设置'));
    const detailGrid = element('div', 'display-config-detail-grid');
    const categories = [
      ['mode','展示模式','monitor-play','选择展示内容、来源与优先级'],
      ['typography','排版与知识库','sliders-horizontal','字号、布局及知识库规则'],
      ['paging','自动翻页','repeat-2','自动翻页与知识点轮播'],
      ['clock','桌面时钟设置','clock-3','时钟样式、位置与壁纸'],
      ['countdown','倒计时设置','timer','目标、时长与结束行为'],
      ['information','综合信息','layout-dashboard','布局与实际展示的信息组件'],
      ['interaction','交互与触控','hand','图片缩放、书写输入与工具栏行为'],
      ['presets','配置预设与撤销','history','预设、配置历史与恢复']
    ];
    for (const [key, title, iconName, description] of categories) {
      const button = element('button', 'display-config-category');
      button.type = 'button';
      button.dataset.openConfig = key;
      button.append(icon(iconName), element('span', 'display-config-category-copy'));
      button.lastElementChild.append(element('strong', '', title), element('span', '', description));
      button.append(icon('chevron-right', 'display-config-chevron'));
      detailGrid.append(button);
    }
    detailBlock.append(detailGrid);
    // This page is an action hub. Live status and saved presets remain available
    // in their dedicated views instead of pushing classroom controls below the fold.
    home.append(quickBlock, detailBlock);
    if (footer) home.append(footer);

    const pageHost = element('div', 'display-settings-subpages');
    pageHost.id = 'display-settings-subpages';
    const interactionGroup = element('section', 'display-settings-group display-settings-section');
    interactionGroup.append(element('h3', 'display-settings-section-heading', '图片手势'));
    const imageToggles = element('div', 'display-toggle-grid');
    for (const [key, label] of [['image_zoom_enabled','允许图片双指缩放'],['image_double_tap_zoom','允许图片双击放大']]) {
      const row=element('label');const input=document.createElement('input');input.type='checkbox';input.dataset.displaySetting=key;row.append(input,element('span','',label));imageToggles.append(row);
    }
    interactionGroup.append(imageToggles);
    const imageFields=element('div','display-settings-fields');
    const zoomMaxLabel=element('label');zoomMaxLabel.append(element('span','','最大缩放倍率'),element('output','','3×'));zoomMaxLabel.lastElementChild.id='display-image-zoom-max-value';
    const zoomMax=document.createElement('input');zoomMax.type='range';zoomMax.min='2';zoomMax.max='4';zoomMax.step='.25';zoomMax.dataset.displaySetting='image_zoom_max';zoomMaxLabel.append(zoomMax);
    const imageFitLabel=element('label');imageFitLabel.append(element('span','','图片默认适应方式'));const imageFit=document.createElement('select');imageFit.dataset.displaySetting='image_default_fit';imageFit.add(new Option('完整显示','contain'));imageFit.add(new Option('填充画面','cover'));imageFitLabel.append(imageFit);
    imageFields.append(zoomMaxLabel,imageFitLabel);interactionGroup.append(imageFields);
    const boardHeading=element('h3','display-settings-section-heading','书写与防误触');interactionGroup.append(boardHeading);
    const boardFields=element('div','display-settings-fields');
    const smoothingLabel=element('label');smoothingLabel.append(element('span','','笔迹平滑'));const smoothing=document.createElement('select');smoothing.dataset.displaySetting='whiteboard_smoothing';for(const [label,value]of [['低延迟','low-latency'],['标准','standard'],['平滑','smooth']])smoothing.add(new Option(label,value));smoothingLabel.append(smoothing);boardFields.append(smoothingLabel);interactionGroup.append(boardFields);
    const boardToggles=element('div','display-toggle-grid');
    for (const [key,label] of [['whiteboard_stylus_priority','触控笔优先（忽略手指落笔）'],['whiteboard_finger_writing','允许手指书写'],['local_controls_enabled','允许大屏本地课堂操作']]) {const row=element('label');const input=document.createElement('input');input.type='checkbox';input.dataset.displaySetting=key;row.append(input,element('span','',label));boardToggles.append(row);}
    interactionGroup.append(boardToggles);
    const toolbarHeading=element('h3','display-settings-section-heading','悬浮工具栏');interactionGroup.append(toolbarHeading);
    const toolbarFields=element('div','display-settings-fields');
    const hideLabel=element('label');hideLabel.append(element('span','','自动隐藏时间'),element('output','','4 秒'));hideLabel.lastElementChild.id='display-toolbar-auto-hide-seconds-value';
    const hideRange=document.createElement('input');hideRange.type='range';hideRange.min='1';hideRange.max='30';hideRange.step='1';hideRange.dataset.displaySetting='toolbar_auto_hide_seconds';hideLabel.append(hideRange);toolbarFields.append(hideLabel);interactionGroup.append(toolbarFields);
    const toolbarToggles=element('div','display-toggle-grid');const pinnedRow=element('label');const pinnedInput=document.createElement('input');pinnedInput.type='checkbox';pinnedInput.dataset.displaySetting='toolbar_fixed_visible';pinnedRow.append(pinnedInput,element('span','','固定显示工具栏'));toolbarToggles.append(pinnedRow);interactionGroup.append(toolbarToggles);
    const pageDefinitions = {
      mode: { title:'展示模式', icon:'monitor-play', nodes:[modeGroup] },
      typography: { title:'排版与知识库', icon:'sliders-horizontal', nodes:[typographyGroup] },
      paging: { title:'自动翻页', icon:'repeat-2', nodes:[pagingGroup] },
      clock: { title:'桌面时钟设置', icon:'clock-3', nodes:[clockGroup] },
      countdown: { title:'倒计时设置', icon:'timer', nodes:[countdownGroup] },
      information: { title:'综合信息', icon:'layout-dashboard', nodes:[informationGroup] },
      interaction: { title:'交互与触控', icon:'hand', nodes:[interactionGroup] },
      presets: { title:'配置预设与撤销', icon:'history', nodes:[presetGroup] }
    };
    for (const [key, definition] of Object.entries(pageDefinitions)) {
      const subpage = element('section', 'display-config-subpage');
      subpage.id = `display-config-subpage-${key}`;
      subpage.dataset.configPage = key;
      subpage.hidden = true;
      for (const node of definition.nodes.filter(Boolean)) subpage.append(node);
      pageHost.append(subpage);
    }

    const pageTitle = header?.querySelector('h2');
    if (header) {
      header.id = 'display-settings-header';
      header.classList.add('display-config-header');
      if (pageTitle) pageTitle.textContent = '大屏外观与展示';
      const reset = $('#display-settings-reset');
      if (reset) reset.setAttribute('aria-label', '恢复展示默认设置');
    }
    page.append(home, pageHost);
    displaySettingsCenterBuilt = true;
    hydrateIcons(page);
    syncDisplaySettingsForm();
    renderDisplaySettingsSummary();
    renderDisplayConfigPresetStrip();

    $$('#display-settings-page [data-open-config]').forEach(button => button.addEventListener('click', () => setDisplaySettingsSubpage(button.dataset.openConfig)));
    $$('#display-settings-page [data-quick-toggle]').forEach(input => input.addEventListener('change', () => handleDisplayQuickToggle(input)));
    $$('#display-mode-grid [data-pending-mode]').forEach(button=>button.addEventListener('click',()=>{pendingDisplayMode=button.dataset.pendingMode;renderDisplayModePicker();}));
    $('#display-mode-apply').addEventListener('click',()=>void applyPendingDisplayMode());
    renderDisplayModePicker();
  }
  function updateDisplaySettingsClock() {
    const now = new Date();
    const time = $('#display-config-time');
    const date = $('#display-config-date');
    if (!time || !date) return;
    time.textContent = new Intl.DateTimeFormat('zh-CN', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false }).format(now);
    date.textContent = new Intl.DateTimeFormat('zh-CN', { month:'long', day:'numeric', weekday:'long' }).format(now);
    if (displaySettingsCurrentSubpage === 'clock') updateClockAdminPreview();
  }
  function currentDisplaySettingsMode() {
    const status = displayStatus;
    return status && status.online_state !== 'offline' && status.mode ? status.mode : displaySettings.mode || 'standard';
  }
  function renderDisplayModePicker(){
    const grid=$('#display-mode-grid');if(!grid)return;
    const actual=currentDisplaySettingsMode(),selected=pendingDisplayMode||actual;
    $('#display-mode-current').textContent=modeName(actual);
    $('#display-mode-target').textContent=activeDisplayTerminalId?`应用到${classDevices.find(item=>item.terminal_id===activeDisplayTerminalId)?.terminal_name||'当前大屏'}`:'尚未选择终端';
    for(const button of grid.querySelectorAll('[data-pending-mode]')){const active=button.dataset.pendingMode===selected;button.classList.toggle('is-selected',active);button.setAttribute('aria-pressed',String(active));}
    const apply=$('#display-mode-apply');if(apply)apply.disabled=!activeDisplayTerminalId||selected===actual||!selected;
  }
  async function applyPendingDisplayMode(){
    const selected=pendingDisplayMode,actual=currentDisplaySettingsMode(),button=$('#display-mode-apply');
    if(!selected||!activeDisplayTerminalId||selected===actual||!button||button.disabled)return;
    const previous=displaySettings;button.disabled=true;button.setAttribute('aria-busy','true');
    displaySettings={...displaySettings,mode:selected};syncDisplaySettingsForm();
    const saved=await persistDisplaySettings();
    if(saved){pendingDisplayMode='';renderDisplayModePicker();toast(displayStatus?.online?`${modeName(selected)}已提交，等待当前大屏确认。`:`${modeName(selected)}已保存；大屏连接后同步。`,displayStatus?.online?'info':'success');void pollDisplayStatus();}
    else{displaySettings=previous;pendingDisplayMode=selected;syncDisplaySettingsForm();renderDisplayModePicker();}
    button.disabled=false;button.removeAttribute('aria-busy');
  }
  function renderDisplaySettingsSummary() {
    if (!displaySettingsCenterBuilt) return;
    const mode = currentDisplaySettingsMode();
    const currentMode = $('#display-config-current-mode');
    if (currentMode) currentMode.textContent = modeName(mode);
    const quickMode = $('#display-config-quick-mode');
    if (quickMode) quickMode.textContent = modeName(mode);
    const normalized = settings => JSON.stringify({ ...defaultDisplaySettings, ...(settings || {}) });
    const activePreset = displayConfigPresets.find(preset => normalized(preset.settings) === normalized(displaySettings));
    const currentPreset = $('#display-config-current-preset');
    if (currentPreset) currentPreset.textContent = activePreset ? `预设 · ${activePreset.name}` : '自定义配置';
    renderDisplayModePicker();
    $$('#display-config-preset-strip [data-preset-id]').forEach(button => {
      const selected = activePreset && Number(button.dataset.presetId) === Number(activePreset.id);
      button.classList.toggle('is-selected', Boolean(selected));
      button.setAttribute('aria-pressed', String(Boolean(selected)));
    });
    const status = displayStatus;
    const syncLabels = { applied:'配置已同步', waiting:'等待大屏确认', offline:'终端离线' };
    const syncState = status?.sync_status || (status?.online ? 'waiting' : 'offline');
    const state = syncState === 'offline' ? '配置待同步' : syncLabels[syncState] || '同步状态未知';
    const syncLabel = $('#display-config-sync');
    if (syncLabel) syncLabel.textContent = state;
    const toggles = $$('#display-settings-page [data-quick-toggle]');
    for (const input of toggles) {
      const key = input.dataset.quickToggle;
      const active = key === 'auto_play' ? Boolean(displaySettings.auto_play)
        : key === 'desktop_clock' ? mode === 'desktop_clock'
          : key === 'countdown' ? mode === 'countdown'
            : key === 'information' ? mode === 'information'
              : false;
      input.checked = active;
      input.closest('.display-config-quick-card')?.classList.toggle('is-active', active);
      const label = input.closest('.display-config-quick-card')?.querySelector(`[data-quick-value="${key}"]`);
      if (label) label.textContent = key === 'countdown'
        ? (displaySettings.countdown_status === 'running' ? '计时中' : displaySettings.countdown_status === 'paused' ? '已暂停' : '未开始')
        : key === 'auto_play' ? (active ? '运行中' : '已停止')
          : active ? '正在显示' : '当前未显示';
    }
  }
  function renderDisplayConfigPresetStrip() {
    const host = $('#display-config-preset-strip');
    if (!host) return;
    host.replaceChildren();
    if (!displayConfigPresets.length) {
      const empty = element('div', 'display-config-preset-empty');
      empty.append(element('span', '', '还没有保存的展示预设。'));
      const save = element('button', 'display-config-inline-action', '保存当前配置');
      save.type = 'button'; save.addEventListener('click', () => $('#display-config-save-preset')?.click());
      empty.append(save); host.append(empty); return;
    }
    for (const preset of displayConfigPresets) {
      const button = element('button', 'display-config-preset');
      button.type = 'button';
      button.dataset.presetId = String(preset.id);
      const active = JSON.stringify({ ...defaultDisplaySettings, ...(preset.settings || {}) }) === JSON.stringify({ ...defaultDisplaySettings, ...displaySettings });
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
      button.append(icon(modeIcon(preset.settings?.mode)), element('span', '', preset.name), element('small', '', modeName(preset.settings?.mode)));
      button.addEventListener('click', () => applyDisplayConfigPreset(preset));
      host.append(button);
    }
  }
  function modeIcon(mode) {
    return ({ standard:'monitor-play', immersive:'book-open', desktop_clock:'clock-3', countdown:'timer', information:'layout-dashboard', media:'image', whiteboard:'square-pen' })[mode] || 'monitor-play';
  }
  async function applyDisplayConfigPreset(preset) {
    try {
      displayState = await api(`/api/admin/display-config/presets/${preset.id}/apply`, { method:'POST', body:{} });
      displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
      syncDisplaySettingsForm();
      await loadDisplayConfigTools();
      toast(displayStatus?.online ? `已应用“${preset.name}”，等待大屏确认。` : `已应用“${preset.name}”；终端连接后同步。`, displayStatus?.online ? 'success' : 'info');
      void pollDisplayStatus();
    } catch (error) { toast(error.message || '展示预设应用失败。', 'error'); }
  }
  async function applyDisplaySettingsPatch(patch, message) {
    const previous = { ...displaySettings };
    displaySettings = { ...displaySettings, ...patch };
    syncDisplaySettingsForm();
    if (!await persistDisplaySettings()) {
      displaySettings = previous;
      syncDisplaySettingsForm();
      return false;
    }
    renderDisplaySettingsSummary();
    await loadDisplayConfigTools();
    toast(displayStatus?.online ? `${message}，等待大屏确认。` : `${message}已保存；终端连接后同步。`, displayStatus?.online ? 'success' : 'info');
    void pollDisplayStatus();
    return true;
  }
  async function handleDisplayQuickToggle(input) {
    input.disabled = true;
    const key = input.dataset.quickToggle;
    const enabled = input.checked;
    const current = currentDisplaySettingsMode();
    try {
      if (key === 'auto_play') {
        await applyDisplaySettingsPatch({ auto_play:enabled }, `自动轮播已${enabled ? '开启' : '关闭'}`);
        return;
      }
      const targetMode = ({ desktop_clock:'desktop_clock', countdown:'countdown', information:'information' })[key];
      if (enabled) {
        if (current !== targetMode) displayQuickPreviousModes.set(key, current);
        if (key === 'countdown') {
          const state = displaySettings.countdown_status;
          const action = state === 'running' ? null : state === 'paused' && displaySettings.countdown_mode !== 'date' ? 'resume' : 'start';
          if (action) {
            displayState = await api('/api/admin/display/countdown', { method:'POST', body:{ action } });
            displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
            syncDisplaySettingsForm();
            await loadDisplayConfigTools();
            toast(displayStatus?.online ? '倒计时已提交，等待大屏确认。' : '倒计时已保存；终端连接后同步。', 'info');
            void pollDisplayStatus();
            return;
          }
        }
        await applyDisplaySettingsPatch({ mode:targetMode }, `${modeName(targetMode)}已开启`);
      } else {
        if (key === 'countdown' && ['running','paused'].includes(displaySettings.countdown_status)) {
          displayState = await api('/api/admin/display/timer', { method:'POST', body:{ action:'end' } });
          displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
        }
        const fallback = displayQuickPreviousModes.get(key);
        await applyDisplaySettingsPatch({ mode:fallback && fallback !== targetMode ? fallback : 'standard' }, `${modeName(targetMode)}已关闭`);
      }
    } catch (error) {
      toast(error.message || '设置未能保存，请重试。', 'error');
      input.checked = !enabled;
      renderDisplaySettingsSummary();
    } finally { input.disabled = false; }
  }
  function setDisplaySettingsSubpage(key) {
    if (!displaySettingsCenterBuilt || !$('#display-settings-page') || $('#display-settings-page').hidden) return;
    if (!document.getElementById(`display-config-subpage-${key}`)) return;
    displaySettingsHomeScroll = document.querySelector('.admin-main')?.scrollTop || 0;
    displaySettingsCurrentSubpage = key;
    $('#display-settings-home').hidden = true;
    $$('#display-settings-subpages [data-config-page]').forEach(page => { page.hidden = page.dataset.configPage !== key; });
    $('#display-settings-heading').textContent = ({ mode:'展示模式', typography:'排版与知识库', paging:'自动翻页', clock:'桌面时钟设置', countdown:'倒计时设置', information:'综合信息', interaction:'交互与触控', presets:'配置预设与撤销' })[key] || '大屏外观与展示';
    $('#display-settings-back').setAttribute('aria-label', '返回大屏配置中心');
    document.querySelector('.admin-main')?.scrollTo({ top:0, behavior:'instant' });
    if (key === 'clock') updateClockAdminPreview();
    if (key === 'presets') void loadDisplayConfigTools();
  }
  function setDisplaySettingsPage(open) {
    const control = $('#control-center');
    const page = $('#display-settings-page');
    if (open) {
      buildDisplaySettingsCenter();
      displaySettingsPreviousScroll = document.querySelector('.admin-main')?.scrollTop || window.scrollY || 0;
    }
    displaySettingsOpen = open;
    control.classList.toggle('is-settings-page', open);
    page.hidden = !open;
    $('#display-settings-open').hidden = open;
    document.body.classList.toggle('is-display-config', open);
    updateGlobalFloatVisibility();
    if (open) {
      displaySettingsCurrentSubpage = '';
      $('#display-settings-home').hidden = false;
      $$('#display-settings-subpages [data-config-page]').forEach(subpage => { subpage.hidden = true; });
      $('#display-settings-heading').textContent = '大屏外观与展示';
      $('#display-settings-back').setAttribute('aria-label', '返回展示控制');
      if (!displaySettingsClockTimer) displaySettingsClockTimer = window.setInterval(updateDisplaySettingsClock, 1000);
      document.querySelector('.admin-main')?.scrollTo({ top:0, behavior:'instant' });
      renderDisplaySettingsSummary();
      void loadDisplaySettingsForCenter();
      void loadDisplayConfigTools();
    } else {
      window.clearInterval(displaySettingsClockTimer); displaySettingsClockTimer = 0;
      document.querySelector('.admin-main')?.scrollTo({ top:displaySettingsPreviousScroll, behavior:'instant' });
    }
  }
  async function loadDisplaySettingsForCenter() {
    try {
      const state = await api('/api/admin/display/settings');
      displayState = state;
      displaySettings = { ...defaultDisplaySettings, ...(state.settings || {}) };
      syncDisplaySettingsForm();
      renderDisplaySettingsSummary();
      renderClockEditor();
    } catch (error) { toast(error.message || '大屏配置读取失败。', 'error'); }
  }
  async function loadDisplayConfigTools(){
    try{
      const [presets,history]=await Promise.all([api('/api/admin/display-config/presets'),api('/api/admin/display-config/history')]);
      displayConfigPresets = Array.isArray(presets) ? presets : [];
      renderDisplayConfigPresetStrip();
      renderDisplaySettingsSummary();
      const presetHost=$('#display-config-presets');presetHost.replaceChildren();
      if(!presets.length)presetHost.append(element('p','empty-inline','还没有保存的预设。'));
      for(const preset of presets){presetHost.append(teachingRow({title:preset.name,detail:`${preset.settings.mode||'standard'} · ${preset.settings.theme||'dark'}`,actions:[
        teachingAction('应用',async()=>applyDisplayConfigPreset(preset),'monitor-play'),
        teachingAction('更新为当前设置',async()=>{try{await api(`/api/admin/display-config/presets/${preset.id}`,{method:'PUT',body:{settings:displaySettings}});await loadDisplayConfigTools();toast(`“${preset.name}”已更新为当前设置。`);}catch(error){toast(error.message,'error');}},'save'),
        teachingAction('重命名',async()=>{const name=await window.ClassNoteUI.prompt('修改展示预设名称：',preset.name);if(!name?.trim()||name.trim()===preset.name)return;try{await api(`/api/admin/display-config/presets/${preset.id}`,{method:'PUT',body:{name:name.trim()}});await loadDisplayConfigTools();toast('展示预设名称已更新。');}catch(error){toast(error.message,'error');}},'pencil'),
        teachingAction('复制',async()=>{const name=await window.ClassNoteUI.prompt('为副本命名：',`${preset.name} 副本`);if(!name?.trim())return;try{await api('/api/admin/display-config/presets',{method:'POST',body:{name:name.trim(),settings:preset.settings}});await loadDisplayConfigTools();toast('展示预设已复制。');}catch(error){toast(error.message,'error');}},'copy'),
        teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除展示预设“${preset.name}”？`))return;try{await api(`/api/admin/display-config/presets/${preset.id}`,{method:'DELETE'});await loadDisplayConfigTools();toast('展示预设已删除。');}catch(error){toast(error.message,'error');}},'trash-2')
      ]}));}
      const historyHost=$('#display-config-history');historyHost.replaceChildren();if(!history.length)historyHost.append(element('p','empty-inline','最近更改会显示在这里。'));
      for(const item of history){const action=item.action==='preset'?'应用预设':'调整设置';historyHost.append(teachingRow({title:action,detail:`${item.from.mode||'standard'} → ${item.to.mode||'standard'} · ${formatTime(item.created_at)}${item.is_undone?' · 已撤销':''}`,status:item.is_undone?{text:'已撤销'}:null}));}
      $('#display-config-undo').disabled=!history.some(item=>!item.is_undone);$('#display-config-redo').disabled=!history.some(item=>item.is_undone);
    }catch(error){$('#display-config-presets').replaceChildren(errorRow(error.message,loadDisplayConfigTools));}
  }
  async function applyDisplayConfigHistoryAction(action,button){button.disabled=true;try{displayState=await api('/api/admin/display-config/history/action',{method:'POST',body:{action}});displaySettings={...defaultDisplaySettings,...(displayState.settings||{})};syncDisplaySettingsForm();$('#display-settings-save-state').textContent=displayStatus?.online?'已保存，等待大屏确认':'已保存；终端连接后同步';await loadDisplayConfigTools();toast(action==='undo'?'已撤销上一项展示设置。':'已重做展示设置。',displayStatus?.online?'success':'info');void pollDisplayStatus();}catch(error){toast(error.message,'error');}finally{button.disabled=false;}}
  async function runCountdownAction(action, button) {
    if (button.disabled) return;
    button.disabled = true;
    const previous = button.innerHTML;
    button.setAttribute('aria-busy', 'true');
    try {
      displayState = await api('/api/admin/display/countdown', { method: 'POST', body: { action } });
      displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
      syncDisplaySettingsForm();
      toast(controlOutcome('倒计时操作'), displayStatus?.online ? 'success' : 'info');
    } catch (error) {
      toast(error.message || '倒计时操作失败，请重试。', 'error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (!button.isConnected) return;
      button.innerHTML = previous;
    }
  }
  function controlOutcome(action) {
    return displayStatus?.online
      ? `${action}已提交，等待教室大屏确认。`
      : `${action}已保存；教室大屏离线，连接后同步。`;
  }
  async function toggleDisplayQuick(key, button) {
    if (button.disabled) return;
    const previousSettings = displaySettings;
    const previousStatus = displayStatus;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    displaySettings = { ...displaySettings, [key]: !displaySettings[key] };
    if (displayStatus) displayStatus = { ...displayStatus, sync_status: 'waiting' };
    syncDisplaySettingsForm();
    try {
      const saved = await persistDisplaySettings();
      if (saved) {
        const names = { black_screen: '临时黑屏', frozen: '冻结画面', auto_play: '自动轮播' };
        const state = displaySettings[key] ? '已开启' : '已关闭';
        toast(displayStatus?.online ? `${names[key]}${state}，等待终端确认。` : `${names[key]}${state}设置已保存；教室大屏离线，连接后同步。`, displayStatus?.online ? 'success' : 'info');
      } else {
        displaySettings = previousSettings;
        displayStatus = previousStatus;
        syncDisplaySettingsForm();
      }
    } catch (error) {
      displaySettings = previousSettings;
      displayStatus = previousStatus;
      syncDisplaySettingsForm();
      toast(error.message || '大屏设置失败，请重试。', 'error');
    } finally { button.disabled = false; button.removeAttribute('aria-busy'); }
  }
  async function loadDashboard() {
    const skeleton = $('#dashboard-skeleton');
    const errorBox = $('#dashboard-error');
    skeleton.hidden = loadedViews.has('dashboard');
    errorBox.hidden = true;
    try {
      const results = await Promise.allSettled([
        api('/api/admin/dashboard'),
        api('/api/admin/scheduled'),
        api(`/api/admin/drafts/${localDate()}`),
        api('/api/admin/display/status'),
        api('/api/admin/status')
      ]);
      for (const result of results.slice(0, 4)) if (result.status === 'rejected') throw result.reason;
      const [data, scheduled, draftsToday, terminalStatus] = results.slice(0, 4).map(result => result.value);
      const systemStatus = results[4].status === 'fulfilled' ? results[4].value : null;
      loadedViews.add('dashboard');
      skeleton.hidden = true;
      renderDisplayStatus(terminalStatus);
      $('#metric-total').textContent = String(data.total ?? 0);
      $('#metric-drafts').textContent = String(data.drafts ?? 0);
      $('#metric-scheduled').textContent = String(scheduled.length);
      $('#collection-published-count').textContent = String(data.total ?? 0);
      $('#collection-drafts-count').textContent = String(data.drafts ?? 0);
      $('#collection-scheduled-count').textContent = String(scheduled.length);
      $('#collection-trash-count').textContent = systemStatus ? String(systemStatus.trash_count ?? 0) : '—';
      $('#more-draft-count').textContent = String(data.drafts ?? 0);
      $('#more-scheduled-count').textContent = String(scheduled.length);
      $('#more-trash-count').textContent = systemStatus ? String(systemStatus.trash_count ?? 0) : '—';
      const today = data.today_entry;
      const empty = $('#today-empty');
      const details = $('#today-details');
      empty.hidden = Boolean(today);
      details.hidden = !today;
      $('#today-empty-copy').textContent = draftsToday ? '今天还没有发布内容，已有草稿' : '今天还没有发布内容';
      $('#today-empty-state').textContent = draftsToday ? `草稿已保存于 ${formatTime(draftsToday.updated_at)}` : '';
      $('#today-create-label').textContent = draftsToday ? '继续编辑' : '创建今日知识点';
      $('#today-create').dataset.hasDraft = String(Boolean(draftsToday));
      $('#today-create').querySelector('.ui-icon')?.setAttribute('src', `/assets/icons/${draftsToday ? 'pencil' : 'plus'}.svg`);
      const pill = $('#today-state');
      pill.replaceChildren(icon(today ? 'circle-check' : draftsToday ? 'file-pen' : 'clock'), element('span', '', today ? '已发布' : draftsToday ? '有草稿' : '待录入'));
      if (today) {
        $('#today-title').textContent = today.title || '无标题知识点';
        $('#today-summary').textContent = previewText(today.content);
        $('#today-updated').textContent = `更新于 ${formatTime(today.updated_at)}`;
        const actions = $('#today-actions'); actions.replaceChildren();
        actions.append(actionButton('编辑', () => openEditor(today.id), 'button button-secondary', 'pencil'));
        actions.append(actionButton('预览', () => { ensurePreviewFrame('dashboard-preview'); window.open(classPreviewUrl(), '_blank', 'noopener'); }, 'button button-quiet', 'eye'));
      }
      const latest = [...data.recent].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0] || null;
      showControlEntry(latest);
      void loadDashboardTeachingBrief();
      ensurePreviewFrame('dashboard-preview');
      maybeShowFirstRun(data, scheduled, draftsToday, terminalStatus);
    } catch (error) {
      skeleton.hidden = true;
      errorBox.hidden = false;
      toast(error.message, 'error');
    }
  }
  async function loadDashboardTeachingBrief() {
    const courseHost = $('#dashboard-course-brief');
    const taskHost = $('#dashboard-task-brief');
    if (!courseHost || !taskHost) return;
    const today = localDate();
    const day = new Date(`${today}T12:00:00`).getDay() || 7;
    const clock = new Intl.DateTimeFormat('en-GB', { hour:'2-digit', minute:'2-digit', hour12:false }).format(new Date());
    const [courseResult, specialResult, taskResult] = await Promise.allSettled([
      api('/api/admin/courses'),
      api(`/api/admin/schedule-specials?date=${encodeURIComponent(today)}`),
      api('/api/admin/tasks')
    ]);

    courseHost.replaceChildren();
    if (courseResult.status !== 'fulfilled' || specialResult.status !== 'fulfilled') {
      const message = element('span', 'day-brief-empty', '课程安排暂时无法读取');
      const retry = element('button', 'text-button', '重试');
      retry.type = 'button'; retry.addEventListener('click', () => void loadDashboardTeachingBrief());
      courseHost.append(message, retry);
    } else {
      const weekly = courseResult.value.filter(course => Number(course.weekday) === day);
      const changes = specialResult.value || [];
      const cancelled = new Set(changes.filter(item => item.action === 'cancel').map(item => Number(item.course_id)));
      const added = changes.filter(item => item.action === 'add').map(item => ({ ...item, special:true }));
      const courses = [...weekly.filter(course => !cancelled.has(Number(course.id))), ...added].sort((a,b) => String(a.start_time).localeCompare(String(b.start_time)));
      if (!courses.length) courseHost.append(element('span', 'day-brief-empty', '今天没有课程安排'));
      else {
        const current = courses.find(course => String(course.start_time) <= clock && clock < String(course.end_time));
        const next = courses.find(course => String(course.start_time) > clock);
        const featured = current || next;
        if (featured) {
          const row = element('div', `day-brief-feature${current ? ' is-live' : ''}`);
          const timeLabel = current ? '正在上课' : '下一节';
          row.append(element('span', 'day-brief-time', `${featured.start_time}–${featured.end_time}`));
          const copy = element('span', 'day-brief-course-copy');
          copy.append(element('small', '', timeLabel), element('strong', '', featured.title));
          row.append(copy);
          if (featured.special) row.append(element('span', 'day-brief-tag', '临时调整'));
          courseHost.append(row);
        } else courseHost.append(element('span', 'day-brief-empty', '今日课程已结束'));
        const remaining = courses.filter(course => !current || Number(course.id) !== Number(current.id)).slice(0, 2);
        if (remaining.length) {
          const list = element('div', 'day-brief-mini-list');
          for (const course of remaining) {
            const row = element('div', 'day-brief-mini-row');
            row.append(element('time', '', course.start_time), element('span', '', course.title));
            list.append(row);
          }
          courseHost.append(list);
        }
      }
    }

    taskHost.replaceChildren();
    if (taskResult.status !== 'fulfilled') {
      const message = element('span', 'day-brief-empty', '学习任务暂时无法读取');
      const retry = element('button', 'text-button', '重试');
      retry.type = 'button'; retry.addEventListener('click', () => void loadDashboardTeachingBrief());
      taskHost.append(message, retry);
    } else {
      const tasks = taskResult.value.filter(task => task.status === 'open').slice(0, 3);
      if (!tasks.length) taskHost.append(element('span', 'day-brief-empty', '暂无未完成任务'));
      else {
        const list = element('div', 'day-brief-task-list');
        for (const task of tasks) {
          const row = element('button', 'day-brief-task-row');
          row.type = 'button'; row.dataset.view = 'tasks';
          row.append(icon('circle'), element('span', '', task.title || '未命名任务'));
          if (task.due_date) row.append(element('time', '', `截止 ${task.due_date}`));
          list.append(row);
        }
        taskHost.append(list);
      }
    }
  }
  function renderRecent(entries, containerId = 'recent-list', limit = 6, { append = false } = {}) {
    const container = document.getElementById(containerId); if (!container) return;
    if (!append) container.replaceChildren();
    const recent = entries.slice(0, limit);
    if (!recent.length && !append) { container.append(element('p', 'empty-inline', '还没有编辑记录。')); return; }
    for (const entry of recent) {
      const row = element('button', 'compact-row');
      row.type = 'button';
      row.append(element('span', 'compact-date', formatDate(entry.updated_at || entry.created_at || entry.date)));
      row.append(element('span', 'compact-title', entry.title || previewText(entry.content).slice(0, 42) || (entry.kind === 'draft' ? '未命名草稿' : '无标题知识点')));
      row.append(element('span', 'compact-meta', entry.kind === 'draft' ? '草稿' : '已发布'));
      row.addEventListener('click', () => entry.kind === 'draft' ? openDraft(entry.date) : openEditor(entry.id));
      container.append(row);
    }
  }

  async function loadRecentEntries({ append = false } = {}) {
    const host = $('#library-recent-results');
    if (!append) {
      recentOffset = 0;
      host.replaceChildren(element('p', 'empty-inline', '正在读取编辑记录…'));
      $('#recent-load-more').hidden = true;
    }
    try {
      const response = await api(`/api/admin/knowledge/recent?limit=40&offset=${recentOffset}`);
      const items = Array.isArray(response.items) ? response.items : [];
      if (!append) host.replaceChildren();
      renderRecent(items, 'library-recent-results', 40, { append: true });
      recentOffset += items.length;
      recentHasMore = Boolean(response.has_more);
      $('#recent-load-more').hidden = !recentHasMore;
      if (!host.childElementCount) host.append(element('p', 'empty-inline', '还没有编辑记录。'));
    } catch (error) {
      if (!append) host.replaceChildren();
      host.append(errorRow(error.message, () => loadRecentEntries()));
      $('#recent-load-more').hidden = true;
    }
  }

  function selectedValues(select) { return select ? [...select.selectedOptions].map(option => option.value) : []; }
  function fillKnowledgeSelect(select, items, { emptyLabel = '', multiple = false } = {}) {
    if (!select) return;
    const prior = multiple ? selectedValues(select) : [select.value];
    const options = [];
    if (!multiple) {
      const empty = document.createElement('option'); empty.value = ''; empty.textContent = emptyLabel; options.push(empty);
    }
    for (const item of items) {
      const option = document.createElement('option'); option.value = item.id; option.textContent = item.name; options.push(option);
    }
    select.replaceChildren(...options);
    for (const option of select.options) option.selected = prior.includes(option.value);
  }
  function renderKnowledgeMetadataControls() {
    fillKnowledgeSelect($('#filter-subject'), knowledgeMetadata.subjects, { emptyLabel: '全部学科' });
    fillKnowledgeSelect($('#filter-tag'), knowledgeMetadata.tags, { emptyLabel: '全部标签' });
    fillKnowledgeSelect($('#editor-subject'), knowledgeMetadata.subjects, { emptyLabel: '未分类' });
    fillKnowledgeSelect($('#editor-tags'), knowledgeMetadata.tags, { multiple: true });
    renderTaskSubjectOptions($('#task-form [name="subject_id"]')?.value || '');
  }
  async function loadKnowledgeMetadata({ force = false } = {}) {
    const classId = activeClassId;
    if (knowledgeMetadataClassId !== classId) {
      knowledgeMetadataClassId = classId;
      knowledgeMetadataLoaded = false;
      knowledgeMetadata = { subjects: [], tags: [] };
      renderKnowledgeMetadataControls();
    }
    if (!force && knowledgeMetadataLoaded) return knowledgeMetadata;
    if (knowledgeMetadataRequest?.classId === classId) return knowledgeMetadataRequest.promise;
    const request = { classId, promise: null };
    request.promise = api('/api/admin/knowledge/metadata').then(data => {
      if (activeClassId !== classId || knowledgeMetadataClassId !== classId) return knowledgeMetadata;
      knowledgeMetadata = { subjects: Array.isArray(data.subjects) ? data.subjects : [], tags: Array.isArray(data.tags) ? data.tags : [] };
      knowledgeMetadataLoaded = true;
      renderKnowledgeMetadataControls();
      return knowledgeMetadata;
    }).catch(error => {
      // Metadata must not turn the existing knowledge library into an empty
      // state when a low-bandwidth request fails. The next page entry retries.
      console.warn('ClassNote knowledge metadata unavailable', error);
      return knowledgeMetadata;
    }).finally(() => { if (knowledgeMetadataRequest === request) knowledgeMetadataRequest = null; });
    knowledgeMetadataRequest = request;
    return request.promise;
  }

  function renderKnowledgeMetadataManager() {
    const renderRows = (items, host, kind) => {
      host.replaceChildren();
      if (!items.length) { host.append(element('p', 'empty-inline', kind === 'subject' ? '还没有学科。' : '还没有标签。')); return; }
      items.forEach((item, index) => {
        const row = element('div', 'metadata-manager-row');
        if (kind === 'tag') {
          const swatch = element('span', 'metadata-manager-swatch');
          swatch.style.setProperty('--tag-color', item.color || 'var(--line-strong)');
          row.append(swatch);
        }
        row.append(element('strong', '', item.name));
        const actions = element('div', 'metadata-manager-actions');
        if (kind === 'subject') {
          if (index > 0) actions.append(actionButton('上移', () => moveKnowledgeSubject(item, index - 1), 'icon-button', 'arrow-up'));
          if (index < items.length - 1) actions.append(actionButton('下移', () => moveKnowledgeSubject(item, index + 1), 'icon-button', 'arrow-down'));
        }
        actions.append(actionButton('重命名', () => renameKnowledgeMetadata(item, kind), 'icon-button', 'pencil'));
        actions.append(actionButton('删除', () => deleteKnowledgeMetadata(item, kind), 'icon-button button-danger', 'trash-2'));
        row.append(actions);
        host.append(row);
      });
    };
    renderRows(knowledgeMetadata.subjects, $('#metadata-subject-list'), 'subject');
    renderRows(knowledgeMetadata.tags, $('#metadata-tag-list'), 'tag');
  }

  async function refreshKnowledgeMetadataViews() {
    await loadKnowledgeMetadata({ force: true });
    renderKnowledgeMetadataManager();
    if (libraryPage === 'search') await loadLibrarySearch();
    else if (libraryPage === 'collection') await loadLibrary();
    loadedViews.delete('library');
  }

  async function renameKnowledgeMetadata(item, kind) {
    const name = await window.ClassNoteUI.prompt(`修改${kind === 'subject' ? '学科' : '标签'}名称`, item.name, { title: `重命名${kind === 'subject' ? '学科' : '标签'}`, placeholder: '名称', required: true });
    if (name === null || name.trim() === item.name) return;
    try {
      await api(`/api/admin/knowledge/${kind === 'subject' ? 'subjects' : 'tags'}/${encodeURIComponent(item.id)}`, { method: 'PUT', body: { name: name.trim() } });
      await refreshKnowledgeMetadataViews();
      toast('名称已更新。');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function moveKnowledgeSubject(item, targetIndex) {
    const subjects = [...knowledgeMetadata.subjects];
    const currentIndex = subjects.findIndex(subject => subject.id === item.id);
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= subjects.length) return;
    [subjects[currentIndex], subjects[targetIndex]] = [subjects[targetIndex], subjects[currentIndex]];
    try {
      await Promise.all(subjects.map((subject, index) => api(`/api/admin/knowledge/subjects/${encodeURIComponent(subject.id)}`, { method: 'PUT', body: { sort_order: index + 1 } })));
      await refreshKnowledgeMetadataViews();
    } catch (error) { toast(error.message, 'error'); }
  }

  async function deleteKnowledgeMetadata(item, kind) {
    const isSubject = kind === 'subject';
    const confirmed = await window.ClassNoteUI.confirm(isSubject
      ? `删除“${item.name}”后，关联记录会转为未分类。`
      : `删除“${item.name}”后，关联记录会解除该标签。`, { title: `删除${isSubject ? '学科' : '标签'}`, confirmText: '删除', danger: true });
    if (!confirmed) return;
    try {
      await api(`/api/admin/knowledge/${isSubject ? 'subjects' : 'tags'}/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      await refreshKnowledgeMetadataViews();
      toast(`${isSubject ? '学科' : '标签'}已删除。`);
    } catch (error) { toast(error.message, 'error'); }
  }

  function resetLibraryFilters() {
    $('#filter-from').value = ''; $('#filter-to').value = '';
    $('#filter-subject').value = ''; $('#filter-tag').value = ''; $('#filter-sort').value = 'updated';
    $('#filter-favorite').checked = false; $('#filter-pinned').checked = false;
  }

  function queueLibraryReload(delay = 100) {
    if (libraryPage === 'home') openLibrarySearch();
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => libraryPage === 'search' ? loadLibrarySearch() : loadLibrary(), delay);
  }

  async function loadLibraryHome() {
    try {
      const [dashboard, scheduled, trash, entries, drafts] = await Promise.all([
        api('/api/admin/dashboard'), api('/api/admin/scheduled'), api('/api/admin/trash'),
        api('/api/admin/entries?limit=6&offset=0'), api('/api/admin/drafts?limit=6&offset=0')
      ]);
      $('#collection-published-count').textContent = String(dashboard.total ?? entries.length);
      $('#collection-drafts-count').textContent = String(dashboard.drafts ?? drafts.length);
      $('#collection-scheduled-count').textContent = String(scheduled.length);
      $('#collection-trash-count').textContent = String(trash.length);
      ['#collection-published-count','#collection-drafts-count','#collection-scheduled-count','#collection-trash-count'].forEach(selector=>{ $(selector).hidden=false; });
    } catch (error) {
      ['#collection-published-count','#collection-drafts-count','#collection-scheduled-count','#collection-trash-count'].forEach(selector=>{ $(selector).hidden=true; });
      toast(error.message || '知识库数据读取失败', 'error');
    }
  }

  function openLibraryHome() {
    setKnowledgeBulkMode(false, { clear: true });
    libraryPage = 'home';
    $('#library-home').hidden = false;
    $('#library-results').hidden = true;
    $('#library-search').value = '';
    resetLibraryFilters();
    $('#search-count').textContent = '';
    $('#search-results').hidden = true;
    $('#library-recent-results').hidden = true;
    $('#recent-load-more').hidden = true;
    $('#entry-list').hidden = false;
    $('#library-type-tabs').hidden = false;
    $('#calendar-toggle').disabled = false;
    syncLibraryNavigationContext();
    syncKnowledgeBulkUi(); syncClassCopySelectionUi();
  }
  function syncLibraryNavigationContext() {
    const title = libraryPage === 'recent' ? '最近编辑' : '知识库';
    const showBack = libraryPage !== 'home' || featureSubpageFromCenter;
    $('#view-title').textContent = title;
    $('#library-list-title').textContent = libraryPage === 'recent' ? '最近编辑记录' : '知识点记录';
    document.body.dataset.pageLevel = showBack ? 'secondary' : 'primary';
    document.body.classList.toggle('is-library-subpage', libraryPage !== 'home');
    $('#feature-page-back').hidden = !showBack;
    $('#feature-page-back').setAttribute('aria-label', '返回知识库');
  }
  async function openLibraryCollection(collection) {
    if (collection === 'scheduled') { setView('scheduled'); return; }
    if (collection === 'trash') { setView('trash'); return; }
    if(collection==='recent'){
      setKnowledgeBulkMode(false, { clear: true });
      libraryPage='recent';$('#library-home').hidden=true;$('#library-results').hidden=false;$('#library-search').value='';resetLibraryFilters();$('#library-list-title').textContent='最近编辑';$('#library-type-tabs').hidden=true;$('#calendar-toggle').disabled=true;$('#entry-list').hidden=true;$('#search-results').hidden=true;$('#calendar-view').hidden=true;$('#library-empty').hidden=true;$('#load-more').hidden=true;$('#library-recent-results').hidden=false;
      syncLibraryNavigationContext();
      syncKnowledgeBulkUi(); syncClassCopySelectionUi();
      $('#recent-load-more').hidden = true;
      await loadRecentEntries();
      return;
    }
    libraryPage = 'collection';
    libraryMode = collection === 'drafts' ? 'drafts' : 'published';
    if (libraryMode !== 'published') setKnowledgeBulkMode(false, { clear: true });
    $('#library-home').hidden = true;
    $('#library-results').hidden = false;
    $('#library-search').value = '';
    resetLibraryFilters();
    $('#search-results').hidden = true;
    $('#library-recent-results').hidden = true;
    $('#recent-load-more').hidden = true;
    $('#entry-list').hidden = false;
    $('#calendar-view').hidden = true;
    $('#library-type-tabs').hidden = false;
    $('#library-list-title').textContent = libraryMode === 'drafts' ? '草稿' : '正式记录';
    $('#calendar-toggle').disabled = libraryMode === 'drafts';
    $$('.segment[data-library-mode]').forEach(button => {
      const active = button.dataset.libraryMode === libraryMode;
      button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active));
    });
    syncLibraryNavigationContext();
    await loadLibrary();
  }
  function openLibrarySearch() {
    libraryPage = 'search';
    libraryMode = 'published';
    $('#library-home').hidden = true;
    $('#library-results').hidden = false;
    $('#library-list-title').textContent = '搜索结果';
    $('#library-type-tabs').hidden = true;
    $('#library-recent-results').hidden = true;
    $('#recent-load-more').hidden = true;
    $('#entry-list').hidden = true;
    $('#calendar-view').hidden = true;
    $('#calendar-toggle').disabled = true;
    $('#search-results').hidden = false;
    syncLibraryNavigationContext();
    syncKnowledgeBulkUi();
  }
  function queryParams() {
    const params = new URLSearchParams();
    const q = $('#library-search').value.trim();
    const from = $('#filter-from').value;
    const to = $('#filter-to').value;
    const subjectId = $('#filter-subject').value;
    const tagId = $('#filter-tag').value;
    if (q) params.set('q', q);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (subjectId) params.set('subject_id', subjectId);
    if (tagId) params.set('tag_id', tagId);
    if ($('#filter-favorite').checked) params.set('favorite', '1');
    if ($('#filter-pinned').checked) params.set('pinned', '1');
    params.set('sort', $('#filter-sort').value || 'updated');
    params.set('limit', String(pageLimit));
    params.set('offset', String(libraryOffset));
    return params.toString();
  }
  async function loadLibrary({ append = false } = {}) {
    const list = $('#entry-list');
    const requestId = ++libraryRequest;
      if (!append) {
        selectedKnowledgeEntries.clear();
      selectedClassCopyEntries.clear();
      syncClassCopySelectionUi();
      libraryOffset = 0;
      $('#library-skeleton').hidden = false;
      $('#library-empty').hidden = true;
      list.replaceChildren();
      $('#search-results').hidden = true;
    }
    try {
      const params = queryParams();
      const response = await api(libraryMode === 'drafts' ? `/api/admin/drafts?${params}` : `/api/admin/knowledge/entries?${params}`);
      const data = Array.isArray(response) ? response : (response.items || []);
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      if (!append) list.replaceChildren();
      renderEntryRows(data, libraryMode === 'drafts', 'entry-list', { append });
      libraryHasMore = Array.isArray(response) ? data.length === pageLimit : Boolean(response.has_more);
      libraryOffset = append ? libraryOffset + data.length : data.length;
      $('#load-more').hidden = !libraryHasMore;
      const total = Array.isArray(response) ? libraryOffset : Number(response.total ?? libraryOffset);
      $('#search-count').textContent = `${libraryMode === 'drafts' ? '草稿' : '记录'} ${total}${libraryHasMore ? '+' : ''}`;
      const noRows = list.children.length === 0;
      $('#library-empty').hidden = !noRows;
      loadedViews.add('library');
      list.hidden = !$('#calendar-view').hidden;
      if (libraryMode === 'drafts') $('#calendar-toggle').disabled = true;
    } catch (error) {
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      list.replaceChildren();
      $('#library-empty').hidden = true;
      list.append(errorRow(error.message, () => loadLibrary()));
      toast(error.message, 'error');
    }
  }
  async function loadLibrarySearch({ append = false } = {}) {
    const target = $('#search-results');
    const requestId = ++libraryRequest;
    if (!append) {
      selectedKnowledgeEntries.clear();
      selectedClassCopyEntries.clear();
      syncKnowledgeBulkUi();
      syncClassCopySelectionUi();
      libraryOffset = 0; target.replaceChildren(); $('#entry-list').hidden = true;
      $('#calendar-view').hidden = true; $('#library-skeleton').hidden = false; $('#library-empty').hidden = true;
    }
    try {
      // The primary search view intentionally searches the published knowledge
      // corpus through the indexed endpoint, so title/body/subject/tag results
      // obey the same filters and paging rules. Drafts and pending releases
      // remain reachable through their own explicit collections.
      const response = await api(`/api/admin/knowledge/entries?${queryParams()}`);
      const data = response.items || [];
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      renderEntryRows(data, false, 'search-results', { append });
      libraryOffset = append ? libraryOffset + data.length : data.length;
      libraryHasMore = Boolean(response.has_more);
      $('#load-more').hidden = !libraryHasMore;
      $('#library-empty').hidden = target.children.length > 0;
      $('#search-count').textContent = `${Number(response.total ?? libraryOffset)}${libraryHasMore ? '+' : ''}`;
      if (!libraryHasMore && target.children.length === 0) $('#search-count').textContent = '0';
    } catch (error) {
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      target.replaceChildren(errorRow(error.message, loadLibrarySearch));
      $('#library-empty').hidden = true;
    }
  }
  function errorRow(message, retry) {
    const row = element('div', 'error-inline');
    row.append(element('span', '', message), actionButton('重试', retry, 'text-button', 'refresh-cw'));
    return row;
  }
  function renderEntryRows(entries, isDraft, listId = 'entry-list', { append = false } = {}) {
    const list = document.getElementById(listId);
    const fragment = document.createDocumentFragment();
    const term = $('#library-search')?.value.trim() || '';
    for (const entry of entries) {
      const row = element('article', 'entry-row');
      if (!isDraft) {
        row.classList.add('entry-row-selectable');
        const selectLabel = element('label', 'entry-select');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'entry-select-checkbox';
        checkbox.__knowledgeEntry = entry;
        checkbox.checked = selectedKnowledgeEntries.has(String(entry.id));
        checkbox.setAttribute('aria-label', `选择“${entry.title || '无标题知识点'}”进行批量管理`);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            selectedKnowledgeEntries.set(String(entry.id), entry);
            selectedClassCopyEntries.set(String(entry.id), entry);
          } else {
            selectedKnowledgeEntries.delete(String(entry.id));
            selectedClassCopyEntries.delete(String(entry.id));
          }
          syncKnowledgeBulkUi();
          syncClassCopySelectionUi();
        });
        selectLabel.append(checkbox);
        row.append(selectLabel);
      }
      const meta = element('div','entry-row-meta');
      meta.append(element('time', 'entry-date', formatDate(entry.updated_at || entry.date)));
      if (isDraft) meta.append(element('span','entry-status is-draft','草稿'));
      const summary = element('div', 'entry-summary'); summary.tabIndex = 0; summary.setAttribute('role', 'button');
      const title = element('h3', '', entry.title || (isDraft ? '未命名草稿' : '无标题知识点'));
      const text = previewText(entry.content);
      const matchIndex = term ? text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) : -1;
      const excerptValue = matchIndex > 70 ? `…${text.slice(Math.max(0, matchIndex - 28))}` : text;
      const excerpt = excerptValue ? element('p', '', excerptValue) : null;
      if (term) { highlight(title, term); if(excerpt)highlight(excerpt, term); }
      summary.append(title);
      if (!isDraft && (entry.subject_name || entry.tags?.length || entry.favorite || entry.pinned)) {
        const facts = element('div', 'entry-facts');
        if (entry.pinned) facts.append(element('span', 'entry-flag', '置顶'));
        if (entry.favorite) facts.append(element('span', 'entry-flag', '收藏'));
        if (entry.subject_name) facts.append(element('span', 'entry-subject', entry.subject_name));
        for (const tag of (entry.tags || []).slice(0, 3)) {
          const chip = element('span', 'entry-tag', tag.name);
          if (tag.color) chip.style.setProperty('--tag-color', tag.color);
          facts.append(chip);
        }
        summary.append(facts);
      }
      if(excerpt)summary.append(excerpt);
      summary.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); isDraft ? openDraft(entry.date) : openEntry(entry.id); }
      });
      meta.append(renderEntryMenu(entry, isDraft));
      row.append(meta,summary);
      row.addEventListener('click',event=>{
        if(event.target.closest('.entry-more-menu,.entry-actions-menu,.entry-select,input,button,a'))return;
        isDraft?openDraft(entry.date):openEntry(entry.id);
      });
      fragment.append(row);
    }
    if (!append) list.replaceChildren();
    list.append(fragment);
    syncKnowledgeBulkUi();
    syncClassCopySelectionUi();
  }

  function syncKnowledgeBulkPortal() {
    const host = $('#knowledge-bulk-actions');
    if (!host) return;
    const shouldPortal = knowledgeBulkMode && window.matchMedia('(max-width: 760px)').matches;
    if (shouldPortal && host.parentElement !== document.body) {
      knowledgeBulkPortalMarker = document.createComment('knowledge-bulk-actions-position');
      host.before(knowledgeBulkPortalMarker);
      document.body.append(host);
    } else if (!shouldPortal && knowledgeBulkPortalMarker?.isConnected) {
      knowledgeBulkPortalMarker.before(host);
      knowledgeBulkPortalMarker.remove();
      knowledgeBulkPortalMarker = null;
    }
  }
  function syncKnowledgeBulkUi() {
    const host = $('#knowledge-bulk-actions');
    if (!host) return;
    syncKnowledgeBulkPortal();
    const available = libraryPage === 'collection' || libraryPage === 'search';
    const canSelect = available && libraryMode === 'published';
    const createEntry = $('#library-new-entry');
    if (createEntry) createEntry.hidden = !(libraryPage === 'collection' || libraryPage === 'search');
    const toggle = $('#knowledge-multiselect-toggle');
    if (toggle) {
      toggle.hidden = !canSelect;
      toggle.setAttribute('aria-pressed', String(knowledgeBulkMode));
      toggle.setAttribute('aria-label', knowledgeBulkMode ? '退出多选模式' : '进入多选模式');
      toggle.title = knowledgeBulkMode ? '退出多选模式' : '多选知识点';
    }
    host.hidden = !canSelect || !knowledgeBulkMode;
    $('#knowledge-bulk-count').textContent = `已选 ${selectedKnowledgeEntries.size} 条`;
    $('#knowledge-bulk-edit').disabled = selectedKnowledgeEntries.size < 1 || selectedKnowledgeEntries.size > 50;
    $('#knowledge-bulk-edit').title = selectedKnowledgeEntries.size > 50 ? '一次最多管理 50 条' : '';
    const hostList = libraryPage === 'search' ? $('#search-results') : $('#entry-list');
    const inputs = [...(hostList?.querySelectorAll('.entry-select-checkbox') || [])];
    $('#knowledge-bulk-select-page').textContent = inputs.length && inputs.every(input => input.checked) ? '取消选择本页' : '选择当前页';
  }
  function setKnowledgeBulkMode(enabled, { clear = false } = {}) {
    knowledgeBulkMode = Boolean(enabled);
    if (clear || !knowledgeBulkMode) {
      selectedKnowledgeEntries.clear();
      selectedClassCopyEntries.clear();
      $$('.entry-select-checkbox').forEach(input => { input.checked = false; });
    }
    document.body.classList.toggle('is-knowledge-bulk-mode', knowledgeBulkMode);
    syncKnowledgeBulkUi();
    syncClassCopySelectionUi();
  }

  function openKnowledgeBulkDialog() {
    if (!selectedKnowledgeEntries.size || selectedKnowledgeEntries.size > 50) return;
    fillKnowledgeSelect($('#knowledge-bulk-subject'), knowledgeMetadata.subjects, { emptyLabel: '未分类' });
    fillKnowledgeSelect($('#knowledge-bulk-tags'), knowledgeMetadata.tags, { multiple: true });
    $('#knowledge-bulk-subject').value = '';
    for (const option of $('#knowledge-bulk-tags').options) option.selected = false;
    $('#knowledge-bulk-dialog-count').textContent = `已选择 ${selectedKnowledgeEntries.size} 条正式知识点`;
    $('#knowledge-bulk-action').value = 'subject';
    syncKnowledgeBulkFields();
    $('#knowledge-bulk-dialog').showModal();
  }

  function syncKnowledgeBulkFields() {
    const action = $('#knowledge-bulk-action').value;
    $('#knowledge-bulk-subject-field').hidden = action !== 'subject';
    $('#knowledge-bulk-tags-field').hidden = action !== 'tags';
    $('#knowledge-bulk-value-field').hidden = !['favorite', 'pinned'].includes(action);
    $('#knowledge-bulk-warning').hidden = action !== 'trash';
  }

  async function applyKnowledgeBulkAction() {
    const ids = [...selectedKnowledgeEntries.keys()].map(Number);
    if (!ids.length || ids.length > 50) { toast('一次请选择 1 至 50 条记录。', 'error'); return; }
    const action = $('#knowledge-bulk-action').value;
    if (action === 'trash' && !await window.ClassNoteUI.confirm(`将 ${ids.length} 条知识点移入最近删除？可在回收站中恢复。`, { title: '批量移入回收站', confirmText: '移入回收站', danger: true })) return;
    const button = $('#knowledge-bulk-confirm');
    button.disabled = true;
    try {
      const body = { ids, action };
      if (action === 'subject') body.subject_id = $('#knowledge-bulk-subject').value;
      if (action === 'tags') body.tag_ids = selectedValues($('#knowledge-bulk-tags'));
      if (action === 'favorite' || action === 'pinned') body.value = $('#knowledge-bulk-value').value === 'true';
      const result = await api('/api/admin/knowledge/batch', { method: 'POST', body });
      closeDialog($('#knowledge-bulk-dialog'));
      selectedKnowledgeEntries.clear(); selectedClassCopyEntries.clear();
      syncKnowledgeBulkUi(); syncClassCopySelectionUi();
      $$('.entry-select-checkbox').forEach(input => { input.checked = false; });
      loadedViews.delete('library'); loadedViews.delete('dashboard');
      if (action === 'trash') {
        if (currentView !== 'library') setView('library', { force: true });
        openLibraryHome(); await loadLibraryHome();
      }
      else if (libraryPage === 'search') await loadLibrarySearch();
      else if (libraryPage === 'collection') await loadLibrary();
      toast(result.message || `已更新 ${result.count} 条知识点。`, 'success');
    } catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; }
  }

  function syncClassCopySelectionUi() {
    const host = $('#class-bulk-copy-actions');
    if (!host) return;
    const available = classRows.some(item => item.status === 'active' && item.class_id !== activeClassId);
    host.hidden = !available || libraryMode !== 'published' || !['collection', 'search'].includes(libraryPage) || selectedClassCopyEntries.size === 0;
    $('#class-bulk-copy-count').textContent = `已选 ${selectedClassCopyEntries.size} 条`;
    $('#class-bulk-copy-submit').disabled = selectedClassCopyEntries.size < 1 || selectedClassCopyEntries.size > 50;
    $('#class-bulk-copy-submit').title = selectedClassCopyEntries.size > 50 ? '一次最多复制 50 条' : '';
  }
  function highlight(node, term) {
    const source = node.textContent;
    const position = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (position < 0) return;
    node.replaceChildren(document.createTextNode(source.slice(0, position)), element('mark', '', source.slice(position, position + term.length)), document.createTextNode(source.slice(position + term.length)));
  }
  function actionButton(label, callback, className = 'button button-secondary', iconName = buttonIcons[label]) {
    const button = element('button', className);
    button.type = 'button';
    if (iconName) button.append(icon(iconName));
    if (className.split(/\s+/).includes('icon-button')) {
      button.setAttribute('aria-label', label);
      button.title = label;
    } else button.append(element('span', 'button-label', label));
    button.addEventListener('click', callback);
    return button;
  }
  function renderEntryMenu(entry, isDraft) {
    const details = element('details', 'entry-more-menu');
    const summary = element('summary', 'icon-button'); summary.setAttribute('aria-label', '更多操作'); summary.append(icon('ellipsis'));
    details.append(summary);
    const menu = element('div', 'entry-actions-menu');
    if (isDraft) {
      menu.append(actionButton('继续编辑', () => openDraft(entry.date), 'menu-action', 'pencil'));
      menu.append(actionButton('预览', async () => { await openDraft(entry.date); openPreviewDialog(); }, 'menu-action', 'eye'));
      menu.append(actionButton('复制', () => copyEntry(entry), 'menu-action', 'copy'));
      menu.append(actionButton('移除', () => deleteDraft(entry.date), 'menu-action danger-action', 'trash-2'));
    } else {
      menu.append(actionButton('编辑', () => openEntry(entry.id), 'menu-action', 'pencil'));
      menu.append(actionButton(entry.favorite ? '取消收藏' : '收藏', () => toggleEntryState(entry, 'favorite'), 'menu-action', entry.favorite ? 'star-off' : 'star'));
      menu.append(actionButton(entry.pinned ? '取消置顶' : '置顶', () => toggleEntryState(entry, 'pinned'), 'menu-action', entry.pinned ? 'pin-off' : 'pin'));
      menu.append(actionButton('复制', () => copyEntry(entry), 'menu-action', 'copy'));
      menu.append(actionButton('复制到班级', () => openClassCopyDialog(entry), 'menu-action', 'school'));
      menu.append(actionButton('重新展示', () => requeueEntry(entry.id), 'menu-action', 'monitor-play'));
      menu.append(actionButton('版本', () => openEditor(entry.id, true), 'menu-action', 'file-clock'));
      menu.append(actionButton('移除', () => deleteEntry(entry), 'menu-action danger-action', 'trash-2'));
    }
    details.append(menu);
    return details;
  }
  async function toggleEntryState(entry, field) {
    try {
      await api(`/api/admin/knowledge/entries/${entry.id}/state`, { method: 'PUT', body: { [field]: !Boolean(entry[field]) } });
      toast(field === 'favorite' ? (entry.favorite ? '已取消收藏。' : '已收藏。') : (entry.pinned ? '已取消置顶。' : '已置顶。'));
      if (libraryPage === 'collection') await loadLibrary();
    } catch (error) { toast(error.message, 'error'); }
  }
  async function openEntry(id, showVersions = false) {
    void api(`/api/admin/knowledge/entries/${id}/visit`, { method: 'POST', body: {} }).catch(() => {});
    return openEditor(id, showVersions);
  }
  async function copyEntry(entry) {
    const value = `${entry.title ? `# ${entry.title}\n\n` : ''}${entry.content || ''}`;
    try { await navigator.clipboard.writeText(value); toast('已复制内容。'); }
    catch { toast('无法访问剪贴板，请长按正文复制。', 'error'); }
  }
  function openClassCopyDialog(entries) {
    const dialog = $('#class-copy-dialog');
    const select = $('#class-copy-target');
    const dateInput = $('#class-copy-date');
    if (!dialog || !select || !dateInput) return;
    const selectedEntries = Array.isArray(entries) ? entries : [entries];
    const choices = classRows.filter(item => item.status === 'active' && item.class_id !== activeClassId);
    if (!choices.length) { toast('请先创建另一个班级。', 'info'); return; }
    classCopyEntries = selectedEntries.filter(Boolean);
    select.replaceChildren(...choices.map(item => {
      const option = document.createElement('option'); option.value = item.class_id; option.textContent = item.name; return option;
    }));
    $('#class-copy-date-row').hidden = classCopyEntries.length !== 1;
    dateInput.value = classCopyEntries[0]?.date || localDate();
    $('#class-copy-title').textContent = classCopyEntries.length === 1
      ? (classCopyEntries[0].title || '无标题知识点')
      : `${classCopyEntries.length} 条知识点`;
    $('#class-copy-note').textContent = classCopyEntries.length === 1
      ? '正文中的图片、视频和 PDF 会复制为目标班级的独立资源。'
      : '批量复制会保留原日期；正文中的图片、视频和 PDF 会复制为目标班级的独立资源。';
    dialog.showModal();
  }
  async function submitClassCopy() {
    if (!classCopyEntries.length) return;
    const button = $('#class-copy-confirm');
    const dialog = $('#class-copy-dialog');
    const targetId = $('#class-copy-target').value;
    const target = classRows.find(item => item.class_id === targetId);
    if (!target || target.status !== 'active' || targetId === activeClassId) { toast('请选择有效的目标班级。', 'error'); return; }
    button.disabled = true;
    try {
      const entries = [...classCopyEntries];
      const dates = entries.length === 1 ? { [entries[0].id]: $('#class-copy-date').value } : undefined;
      await api(`/api/admin/classes/${encodeURIComponent(targetId)}/copy-entries`, {
        method: 'POST', body: { entry_ids: entries.map(entry => entry.id), ...(dates ? { dates } : {}) }
      });
      dialog.close(); classCopyEntries = []; selectedClassCopyEntries.clear();
      await loadClasses();
      toast(`${entries.length} 条知识点已复制到${target.name}。`);
    } catch (error) { toast(error.message || '复制失败，原班级内容未更改。', 'error'); }
    finally { button.disabled = false; }
  }
  async function addToQueue(id, { first = false } = {}) {
    const queue = await api('/api/admin/queue');
    const ids = queue.map(item => item.id).filter(entryId => entryId !== id);
    if (first) ids.unshift(id); else ids.push(id);
    await api('/api/admin/queue', { method: 'PUT', body: { ids } });
    loadedViews.delete('queue');
    toast(first ? '已置于队首。' : '已加入展示队列。');
    if (currentView === 'queue') loadQueue();
  }
  async function requeueEntry(id) {
    try { await addToQueue(id, { first: true }); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function deleteEntry(entry) {
    if (!await window.ClassNoteUI.confirm(`将“${entry.title || '无标题知识点'}”移入回收站？`)) return;
    try {
      await api(`/api/admin/entries/${entry.id}`, { method: 'DELETE' });
      loadedViews.delete('library'); loadedViews.delete('trash'); loadedViews.delete('dashboard');
      toast('已移入回收站。', 'success', { label: '撤销', run: async () => {
        try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('已恢复。'); loadedViews.delete('library'); loadedViews.delete('dashboard'); loadLibrary(); loadDashboard(); }
        catch (error) { toast(error.message, 'error'); }
      } });
      loadLibrary(); loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
  }
  async function deleteDraft(date) {
    if (!await window.ClassNoteUI.confirm('删除这条草稿？')) return;
    try {
      await api(`/api/admin/drafts/${date}`, { method: 'DELETE' });
      loadedViews.delete('drafts'); loadedViews.delete('library'); loadedViews.delete('dashboard');
      toast('草稿已删除。');
      if (currentView === 'drafts') loadDrafts();
      if (currentView === 'library') loadLibrary();
      loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
  }

  async function saveQueue(ids) {
    await api('/api/admin/queue', { method: 'PUT', body: { ids } });
    loadedViews.delete('queue');
    await loadQueue();
  }
  async function loadQueue() {
    const list = $('#queue-list'); list.replaceChildren(element('div', 'list-skeleton'));
    try {
      const queue = await api('/api/admin/queue');
      list.replaceChildren();
      $('#queue-count').textContent = `${queue.length} 项内容`;
      $('#queue-clear').hidden = queue.length === 0;
      if (!queue.length) {
        const empty = element('div', 'queue-empty'); empty.append(icon('list-video'), element('div', '', '队列为空'));
        list.append(empty); loadedViews.add('queue'); return;
      }
      queue.forEach((entry, index) => {
        const current = Number(displayStatus?.entry_id) === Number(entry.id);
        const row = element('article', `entry-row queue-entry${current ? ' is-current' : ''}`); row.draggable = true; row.dataset.id = String(entry.id);
        row.append(element('span', 'queue-index', String(index + 1)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', previewText(entry.content)));
        if (current) summary.append(element('span', 'queue-current-state', displayStatus?.online ? '正在大屏展示' : '上次展示内容'));
        const controls = element('div', 'queue-controls');
        const move = async delta => {
          const ids = queue.map(item => item.id); const target = index + delta;
          if (target < 0 || target >= ids.length) return;
          [ids[index], ids[target]] = [ids[target], ids[index]];
          try { await saveQueue(ids); } catch (error) { toast(error.message, 'error'); }
        };
        const up = actionButton('上移', () => move(-1), 'icon-button', 'chevron-up'); up.setAttribute('aria-label', '上移'); up.disabled = index === 0;
        const down = actionButton('下移', () => move(1), 'icon-button', 'chevron-down'); down.setAttribute('aria-label', '下移'); down.disabled = index === queue.length - 1;
        const remove = actionButton('移除', async () => {
          const ids = queue.map(item => item.id); ids.splice(index, 1);
          try { await saveQueue(ids); toast('已从队列移除。'); } catch (error) { toast(error.message, 'error'); }
        }, 'icon-button', 'x'); remove.setAttribute('aria-label', '移出队列');
        controls.append(up, down, remove);
        row.append(summary, controls);
        row.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', String(entry.id)); event.dataTransfer.effectAllowed = 'move'; });
        row.addEventListener('dragover', event => { event.preventDefault(); row.classList.add('is-drag-over'); });
        row.addEventListener('dragleave', () => row.classList.remove('is-drag-over'));
        row.addEventListener('drop', async event => {
          event.preventDefault(); row.classList.remove('is-drag-over');
          const sourceId = Number(event.dataTransfer.getData('text/plain')); const ids = queue.map(item => item.id); const from = ids.indexOf(sourceId);
          if (from < 0 || from === index) return;
          ids.splice(from, 1); ids.splice(index, 0, sourceId);
          try { await saveQueue(ids); } catch (error) { toast(error.message, 'error'); }
        });
        list.append(row);
      });
      loadedViews.add('queue');
    } catch (error) { $('#queue-count').textContent = '暂不可用'; $('#queue-clear').hidden = true; list.replaceChildren(errorRow(error.message, loadQueue)); toast(error.message, 'error'); }
  }

  async function loadDrafts() {
    const list = $('#draft-list'); list.replaceChildren();
    try {
      const drafts = await api('/api/admin/drafts?limit=100&offset=0');
      $('#draft-empty').hidden = drafts.length > 0;
      renderEntryRows(drafts, true, 'draft-list');
      loadedViews.add('drafts');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadDrafts)); toast(error.message, 'error'); }
  }
  async function loadScheduled() {
    const list = $('#scheduled-list'); list.replaceChildren();
    try {
      const entries = await api('/api/admin/scheduled');
      $('#scheduled-empty').hidden = entries.length > 0;
      for (const entry of entries) {
        const row = element('article', 'entry-row'); row.append(element('time', 'entry-date', formatTime(entry.publish_at)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', `${entry.date} · ${entry.status === 'conflict' ? '日期冲突，需要调整' : previewText(entry.content)}`));
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('编辑', () => openScheduled(entry.id), 'icon-button', 'pencil'));
        actions.append(actionButton('取消', async () => {
          if (!await window.ClassNoteUI.confirm('取消这条定时发布？')) return;
          try { await api(`/api/admin/scheduled/${entry.id}`, { method: 'DELETE' }); loadedViews.delete('scheduled'); loadedViews.delete('dashboard'); loadScheduled(); loadDashboard(); toast('已取消。'); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button button-danger', 'x'));
        row.append(summary, actions); list.append(row);
      }
      loadedViews.add('scheduled');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadScheduled)); toast(error.message, 'error'); }
  }
  async function openScheduled(id) {
    try {
      const entry = await api(`/api/admin/scheduled/${id}`);
      await openEditor();
      scheduledId = id; editorPublished = true;
      const form = $('#editor-form'); form.elements.date.value = entry.date; form.elements.title.value = entry.title; form.elements.content.value = entry.content;
      form.elements.subject_id.value = entry.subject_id || '';
      const scheduledTagIds = Array.isArray(entry.tag_ids) ? entry.tag_ids : [];
      for (const option of form.elements.tag_ids.options) option.selected = scheduledTagIds.includes(option.value);
      $('#publish-at').value = toLocalDateTime(entry.publish_at);
      $('#schedule-details .schedule-label').textContent = $('#publish-at').value ? new Date($('#publish-at').value).toLocaleString('zh-CN', { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' }) : '定时发布';
      $('#editor-heading').textContent = entry.title || '定时知识点';
      $('#autosave-state').textContent = '待发布';
      $('#save-draft').hidden = true;
      $('#schedule-details').open = true;
      updatePreview(); updateFormatStates(); setEditorSnapshot();
    } catch (error) { toast(error.message, 'error'); }
  }
  const toLocalDateTime = value => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const shift = date.getTimezoneOffset();
    return new Date(date.getTime() - shift * 60000).toISOString().slice(0, 16);
  };
  async function loadLibraryPanelDrafts() {
    libraryMode = 'drafts';
    $$('.segment[data-library-mode]').forEach(button => {
      const active = button.dataset.libraryMode === 'drafts';
      button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active));
    });
    $('#calendar-view').hidden = true; $('#entry-list').hidden = false; $('#calendar-toggle').disabled = true;
    await loadLibrary();
  }

  function showConflict(error) {
    const existing = error.data?.existing_entry;
    toast(error.message, 'error', existing ? { label: '编辑原条目', run: () => openEditor(existing.id) } : null);
  }
  async function fillDraft(date) {
    const draft = await api(`/api/admin/drafts/${date}`);
    if (draft) {
      const form = $('#editor-form'); form.elements.title.value = draft.title || ''; form.elements.content.value = draft.content || '';
      form.elements.subject_id.value = draft.subject_id || '';
      const draftTagIds = Array.isArray(draft.tag_ids) ? draft.tag_ids : [];
      for (const option of form.elements.tag_ids.options) option.selected = draftTagIds.includes(option.value);
      $('#autosave-state').textContent = '草稿已保存';
    }
    return draft;
  }
  async function openEditor(id = null, showVersions = false) {
    if (currentView === 'editor' && !await canLeaveEditor()) return;
    if (currentView !== 'editor') returnView = currentView;
    await loadKnowledgeMetadata();
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    form.elements.date.value = localDate(); form.elements.title.value = ''; form.elements.content.value = '';
    editorPublished = false; scheduledId = null;
    $('#publish-at').value = ''; $('#schedule-details .schedule-label').textContent = '定时发布'; $('#schedule-details').open = false;
    $('#save-draft').hidden = false; $('#version-card').hidden = true; $('#version-list').replaceChildren(); $('#version-compare').hidden = true;
    $('#editor-heading').textContent = id ? '编辑知识点' : '新建知识点';
    $('#autosave-state').textContent = '草稿自动保存';
    if (id) {
      try {
        const entry = await api(`/api/admin/entries/${id}`);
        form.elements.id.value = String(entry.id); form.elements.date.value = entry.date;
        form.elements.title.value = entry.title || ''; form.elements.content.value = entry.content || '';
        form.elements.subject_id.value = entry.subject?.id || entry.subject_id || '';
        for (const option of form.elements.tag_ids.options) option.selected = (entry.tags || []).some(tag => tag.id === option.value);
        editorPublished = true;
        $('#editor-heading').textContent = entry.title || '编辑知识点';
        $('#autosave-state').textContent = '正式记录 · 保存时生成新版本';
        $('#save-draft').hidden = true;
        if (showVersions) await loadVersions(entry.id);
      } catch (error) { toast(error.message, 'error'); return; }
    } else {
      const requestedDate = new URLSearchParams(location.search).get('date');
      if (requestedDate) form.elements.date.value = requestedDate;
      try { await fillDraft(form.elements.date.value); } catch (error) { toast(error.message, 'error'); }
    }
    updatePreview(); updateFormatStates(); setEditorSnapshot();
    $('#word-count').textContent = `${form.elements.content.value.length} / 100000`;
    setView('editor', { force: true });
    form.elements.title.focus({ preventScroll: true });
  }
  async function openDraft(date) {
    if (currentView === 'editor' && !await canLeaveEditor()) return;
    if (currentView !== 'editor') returnView = currentView;
    await loadKnowledgeMetadata();
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    form.elements.date.value = date; form.elements.title.value = ''; form.elements.content.value = '';
    editorPublished = false; scheduledId = null; $('#publish-at').value = ''; $('#schedule-details .schedule-label').textContent = '定时发布'; $('#schedule-details').open = false;
    $('#save-draft').hidden = false; $('#version-card').hidden = true; $('#version-list').replaceChildren();
    $('#editor-heading').textContent = '编辑草稿'; $('#autosave-state').textContent = '草稿已保存';
    try { await fillDraft(date); } catch (error) { toast(error.message, 'error'); }
    updatePreview(); updateFormatStates(); setEditorSnapshot(); setView('editor', { force: true });
  }
  async function leaveEditor() {
    if (!await canLeaveEditor()) return;
    const next = returnView || 'dashboard';
    if (navigationReady && internalHistoryDepth > 0) { allowBrowserPop = true; window.history.back(); return; }
    setView(next, { force: true, recordHistory: false });
  }
  function updatePreview() {
    const values = editorValues();
    $('#word-count').textContent = `${values.content.length} / 100000`;
    $('#preview-title').textContent = values.title || '知识点';
    $('#preview-date').textContent = formatDate(values.date);
    const body = $('#preview-markdown');
    body.innerHTML = markdown.render(values.content || '');
    renderMedia(body);
  }
  function openPreviewDialog() {
    updatePreview();
    $('#preview-save').hidden = editorPublished;
    $('#publish-feedback').hidden = true;
    $('#publish-feedback').textContent = '';
    $('#publish-feedback').dataset.state = '';
    const dialog = $('#preview-dialog');
    if (!dialog.open) dialog.showModal();
  }
  async function saveDraft(values, quiet = false, stateKey = editorStateKey()) {
    if (!values?.date) return false;
    try {
      const saved = await api(`/api/admin/drafts/${values.date}`, { method: 'PUT', body: { title: values.title, content: values.content, subject_id: values.subject_id || '', tag_ids: values.tag_ids || [] } });
      $('#autosave-state').textContent = `草稿已保存 ${formatTime(saved.updated_at)}`;
      if (stateKey === editorStateKey()) setEditorSnapshot();
      loadedViews.delete('drafts'); loadedViews.delete('library'); loadedViews.delete('dashboard');
      if (!quiet) toast('草稿已保存。');
      return true;
    } catch (error) {
      $('#autosave-state').textContent = '保存失败 · 请重试';
      if (!quiet) toast(error.message, 'error');
      return false;
    }
  }
  function scheduleAutosave(delay = 650) {
    if (editorPublished) {
      $('#autosave-state').textContent = '有未保存修改';
      return;
    }
    $('#autosave-state').textContent = '正在保存草稿…';
    window.clearTimeout(autosaveTimer);
    const values = editorValues();
    const stateKey = editorStateKey();
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = 0;
      pendingAutosave = saveDraft(values, true, stateKey);
    }, delay);
  }
  async function saveDraftNow() {
    if (editorPublished) { toast('正式记录请先保存为新版本。', 'info'); return; }
    window.clearTimeout(autosaveTimer); autosaveTimer = 0;
    const values = editorValues();
    await saveDraft(values, false, editorStateKey());
  }
  async function publishCurrent() {
    if (publishInFlight) return;
    publishInFlight = true;
    const publishButton = $('#preview-publish');
    const publishLabel = $('#preview-publish-label');
    const feedback = $('#publish-feedback');
    const originalLabel = publishLabel.textContent;
    publishButton.disabled = true;
    publishButton.setAttribute('aria-busy', 'true');
    publishButton.classList.add('is-loading');
    publishLabel.textContent = '正在发布…';
    feedback.hidden = false;
    feedback.textContent = '正在保存并发布';
    feedback.dataset.state = 'pending';
    window.clearTimeout(autosaveTimer); autosaveTimer = 0;
    try {
      await pendingAutosave;
      const values = editorValues();
      const id = $('#editor-form').elements.id.value;
      const previous = id ? await api(`/api/admin/entries/${id}`) : null;
      const result = id
        ? await api(`/api/admin/entries/${id}`, { method: 'PUT', body: values })
        : await api('/api/admin/entries', { method: 'POST', body: { ...values, request_id: publishRequestId(values) } });
      if (scheduledId) {
        try { await api(`/api/admin/scheduled/${scheduledId}`, { method: 'DELETE' }); }
        catch { toast('内容已发布；原定时任务暂未清理，请到待发布列表检查。', 'info'); }
      }
      feedback.dataset.state = 'success';
      feedback.textContent = '发布成功';
      $('#preview-dialog').close();
      if (id && result.changed) {
        toast(`已保存新版本 v${result.version}。`, 'success', { label: '撤销', run: async () => {
          try {
            const current = await api(`/api/admin/entries/${id}`);
            if (current.updated_at !== result.entry.updated_at) throw new Error('内容已再次修改，请从历史版本恢复。');
            await api(`/api/admin/entries/${id}`, { method: 'PUT', body: { date: previous.date, title: previous.title, content: previous.content, subject_id: previous.subject?.id || previous.subject_id || '', tag_ids: (previous.tags || []).map(tag => tag.id) } });
            toast('已撤销修改，并保留版本记录。'); loadedViews.delete('dashboard'); loadDashboard();
          } catch (error) { toast(error.message, 'error'); }
        } });
      } else if (id && result.metadata_changed) toast('知识点内容未变，分类信息已保存。', 'success');
      else toast(id ? '内容没有变化。' : result.replayed ? '知识点已发布。' : '知识点已发布。');
      loadedViews.delete('dashboard'); loadedViews.delete('library'); loadedViews.delete('scheduled');
      setView('dashboard', { force: true });
    } catch (error) {
      feedback.dataset.state = 'error';
      feedback.textContent = error.status >= 500 && error.data?.request_id
        ? `${error.message}（请求编号 ${error.data.request_id}）`
        : error.message || '发布失败，内容仍保留。';
      if (error.status === 409) showConflict(error); else toast(feedback.textContent, 'error');
    } finally {
      publishInFlight = false;
      publishButton.disabled = false;
      publishButton.removeAttribute('aria-busy');
      publishButton.classList.remove('is-loading');
      publishLabel.textContent = originalLabel;
    }
  }
  async function scheduleCurrent() {
    if (editorPublished && !scheduledId) { toast('已发布内容不能再次定时发布。', 'info'); return; }
    const input = $('#publish-at').value;
    if (!input || !Number.isFinite(new Date(input).getTime())) { toast('请选择发布时间。', 'error'); return; }
    window.clearTimeout(autosaveTimer); autosaveTimer = 0; await pendingAutosave;
    const values = { ...editorValues(), publish_at: new Date(input).toISOString() };
    try {
      await api(scheduledId ? `/api/admin/scheduled/${scheduledId}` : '/api/admin/scheduled', { method: scheduledId ? 'PUT' : 'POST', body: values });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      $('#preview-dialog').close(); loadedViews.delete('scheduled'); loadedViews.delete('dashboard');
      toast('已设置定时发布。');
      setView('scheduled', { force: true });
    } catch (error) { if (error.status === 409) showConflict(error); else toast(error.message, 'error'); }
  }
  function setMediaUploadProgress({ label, file, percent = 0, indeterminate = false }) {
    const panel = $('#media-upload-progress');
    if (!panel) return;
    panel.hidden = false;
    $('#media-upload-label').textContent = label;
    $('#media-upload-name').textContent = file?.name || '';
    $('#media-upload-meter').value = indeterminate ? 35 : Math.max(0, Math.min(100, percent));
    $('#media-upload-meter').removeAttribute('aria-valuetext');
    $('#media-upload-meter').dataset.indeterminate = String(indeterminate);
    $('#media-upload-percent').textContent = indeterminate ? '处理中' : `${Math.round(percent)}%`;
    $('#media-upload-cancel').hidden = !mediaUploadXhr;
  }
  function uploadMediaRequest(file, contentType) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/media');
      xhr.withCredentials = true;
      xhr.timeout = 5 * 60 * 1000;
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('Content-Type', contentType);
      xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-CSRF-Token', csrfToken);
      mediaUploadXhr = xhr;
      xhr.upload.addEventListener('progress', event => {
        if (mediaUploadXhr !== xhr) return;
        if (event.lengthComputable && event.total > 0) {
          const percent = event.loaded / event.total * 100;
          setMediaUploadProgress({ label: percent >= 100 ? '正在校验并保存媒体' : '正在上传媒体', file, percent, indeterminate: percent >= 100 });
        } else setMediaUploadProgress({ label: '正在上传媒体', file, percent: 0, indeterminate: true });
      });
      xhr.addEventListener('load', () => {
        const payload = (() => { try { return JSON.parse(xhr.responseText); } catch { return { success: false, message: '服务器响应无法解析。' }; } })();
        if (xhr.status < 200 || xhr.status >= 300 || payload.success === false) {
          if (xhr.status === 401) showAuthGate('管理会话已失效，请重新登录。', true);
          reject(new ApiError(payload.message || `上传失败 (${xhr.status})`, xhr.status, { ...(payload.data || {}), request_id: xhr.getResponseHeader('X-Request-Id') }));
          return;
        }
        resolve(payload.data);
      });
      xhr.addEventListener('error', () => reject(new ApiError('网络连接失败，上传未完成；请检查网络后重试。', 0, null)));
      xhr.addEventListener('timeout', () => reject(new ApiError('上传超时；可重新选择文件重试。', 0, null)));
      xhr.addEventListener('abort', () => reject(new ApiError('上传已取消。', 0, { cancelled: true })));
      xhr.addEventListener('loadend', () => { if (mediaUploadXhr === xhr) mediaUploadXhr = null; });
      setMediaUploadProgress({ label: '正在上传媒体', file, percent: 0 });
      try { xhr.send(file); }
      catch (error) { if (mediaUploadXhr === xhr) mediaUploadXhr = null; reject(new ApiError(error.message || '无法开始上传。', 0, null)); }
    });
  }
  async function uploadMedia(file, { insertIntoEditor = true } = {}) {
    if (!file) return;
    if (mediaUploadXhr) { toast('已有媒体正在上传，请等待完成或先取消。', 'info'); return; }
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const extensionTypes = { png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf' };
    const contentType = file.type || extensionTypes[extension] || '';
    const kind = contentType.startsWith('image/') ? 'image' : contentType === 'application/pdf' ? 'pdf' : contentType.startsWith('video/') ? 'video' : '';
    const allowed = { image:['image/png','image/jpeg','image/gif','image/webp'], video:['video/mp4','video/webm'], pdf:['application/pdf'] };
    if (!kind || !allowed[kind].includes(contentType)) { toast('仅支持 PNG、JPEG、GIF、WebP、MP4、WebM 和 PDF 文件。', 'error'); return; }
    const maxBytes = kind === 'image' ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (file.size > maxBytes) { toast(`${kind === 'image' ? '图片' : '视频或 PDF'}不得超过 ${kind === 'image' ? '10' : '50'} MB。`, 'error'); return; }
    const button = document.getElementById(kind === 'image' ? 'add-image' : kind==='pdf'?'add-pdf':'add-video');
    if (button) button.disabled = true;
    try {
      const result = await uploadMediaRequest(file, contentType);
      if (insertIntoEditor) {
        const textarea = $('#editor-form').elements.content;
        const label = file.name.replace(/[\[\]\\]/g, '').slice(0, 80) || (kind === 'image' ? '图片' : kind === 'pdf' ? 'PDF 文档' : '视频');
        const syntax = kind === 'image' ? `![${label}](${result.url})` : `[${label}](${result.url})`;
        const prefix = textarea.value && !textarea.value.endsWith('\n') ? '\n' : '';
        textarea.setRangeText(`${prefix}${syntax}\n`, textarea.selectionStart, textarea.selectionEnd, 'end');
        textarea.dispatchEvent(new Event('input', { bubbles: true })); textarea.focus();
        toast('媒体已上传并插入正文。');
      } else {
        await loadMediaLibrary();
        toast('媒体已上传至资源库。');
      }
    } catch (error) {
      if (error.data?.cancelled) toast('上传已取消。', 'info');
      else toast(error.message, 'error');
    } finally {
      if (button) button.disabled = false;
      mediaUploadXhr = null;
      $('#media-upload-progress').hidden = true;
      $('#media-upload-cancel').hidden = true;
    }
  }
  function applyFormat(type) {
    const textarea = $('#editor-form').elements.content;
    const start = textarea.selectionStart; const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const config = {
      bold: ['**', '**', '粗体'], italic: ['*', '*', '斜体'], code: ['`', '`', '代码'], link: ['[', '](https://)', '链接文字']
    };
    if (config[type]) {
      const [before, after, fallback] = config[type];
      textarea.setRangeText(`${before}${selected || fallback}${after}`, start, end, 'select');
      if (type === 'link') textarea.setSelectionRange(start + 1, start + 1 + (selected || fallback).length);
    } else if (type === 'heading') textarea.setRangeText(`## ${selected || '标题'}`, start, end, 'select');
    else if (type === 'quote') textarea.setRangeText(selected.split('\n').map(line => `> ${line}`).join('\n'), start, end, 'select');
    else if (type === 'ul' || type === 'ol') {
      const lines = selected || '列表项';
      textarea.setRangeText(lines.split('\n').map((line, index) => `${type === 'ol' ? `${index + 1}.` : '-'} ${line}`).join('\n'), start, end, 'select');
    }
    textarea.focus(); textarea.dispatchEvent(new Event('input', { bubbles: true })); updateFormatStates();
  }
  function updateFormatStates() {
    const textarea = $('#editor-form').elements.content;
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const selected = value.slice(start, end);
    const line = before.slice(before.lastIndexOf('\n') + 1);
    const states = {
      bold: before.endsWith('**') && after.startsWith('**') || selected.startsWith('**') && selected.endsWith('**'),
      italic: before.endsWith('*') && !before.endsWith('**') && after.startsWith('*') && !after.startsWith('**') || selected.startsWith('*') && selected.endsWith('*') && !selected.startsWith('**'),
      code: before.endsWith('`') && after.startsWith('`') || selected.startsWith('`') && selected.endsWith('`'),
      heading: /^#{1,6}\s/.test(line),
      ul: /^\s*[-*+]\s/.test(line),
      ol: /^\s*\d+\.\s/.test(line),
      quote: /^\s*>\s/.test(line)
    };
    for (const button of $$('.editor-tools [data-format]')) button.setAttribute('aria-pressed', String(Boolean(states[button.dataset.format])));
  }

  async function loadVersions(id) {
    try {
      const versions = await api(`/api/admin/entries/${id}/versions`);
      const section = $('#version-card'); const list = $('#version-list');
      section.hidden = false; list.replaceChildren(); $('#version-compare').hidden = true;
      if (!versions.length) { list.append(element('p', 'empty-inline', '暂无历史版本。')); return; }
      const latest = versions[0].version_number;
      for (const version of versions) {
        const row = element('div', 'version-row');
        row.append(element('span', 'version-number', `v${version.version_number}`));
        row.append(element('span', 'version-time', formatTime(version.created_at)));
        row.append(element('span', 'version-title', `${version.change_type} · ${version.title || previewText(version.content).slice(0, 42) || '无标题'}`));
        const actions = element('div', 'version-actions');
        actions.append(actionButton('比较', () => compareVersions(id, version.version_number, latest), 'button button-secondary', 'sliders-horizontal'));
        if (version.version_number !== latest) actions.append(actionButton('恢复', () => restoreVersion(id, version.id, version.version_number), 'button button-quiet', 'rotate-ccw'));
        row.append(actions); list.append(row);
      }
    } catch (error) { toast(error.message, 'error'); }
  }
  async function compareVersions(id, from, to) {
    try {
      const result = await api(`/api/admin/entries/${id}/versions/diff?from=${from}&to=${to}`);
      const container = $('#version-compare'); container.replaceChildren(); container.hidden = false;
      for (const [label, version] of [[`v${from}`, result.from], [`v${to}`, result.to]]) {
        const pane = element('section', 'compare-pane'); pane.append(element('h3', '', `${label} · ${formatTime(version.created_at)}`));
        pane.append(element('pre', '', `${version.title ? `${version.title}\n\n` : ''}${version.content}`)); container.append(pane);
      }
      if (!result.changed) toast('这两个版本内容相同。', 'info');
    } catch (error) { toast(error.message, 'error'); }
  }
  async function restoreVersion(id, versionId, versionNumber) {
    if (!await window.ClassNoteUI.confirm(`将知识点恢复为 v${versionNumber}？这会创建一个新版本。`)) return;
    try { await api(`/api/admin/entries/${id}/versions/${versionId}/restore`, { method: 'POST', body: {} }); toast('已恢复为新版本。'); await openEditor(id, true); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function loadTrash() {
    const list = $('#trash-list');
    try {
      const entries = await api('/api/admin/trash');
      list.replaceChildren(); $('#trash-empty').hidden = entries.length > 0;
      for (const entry of entries) {
        const row = element('article', 'entry-row'); row.append(element('time', 'entry-date', formatDate(entry.deleted_at || entry.date)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', previewText(entry.content)));
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('恢复', async () => {
          try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('知识点已恢复。'); loadedViews.delete('trash'); loadedViews.delete('dashboard'); loadTrash(); loadDashboard(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button', 'rotate-ccw'));
        actions.append(actionButton('永久删除', async () => {
          if (!await window.ClassNoteUI.confirm('此操作会永久删除知识点和所有版本，无法恢复。继续吗？')) return;
          if (!await window.ClassNoteUI.confirm('再次确认永久删除？')) return;
          try { await api(`/api/admin/trash/${entry.id}`, { method: 'DELETE', body: { confirm_permanent: true } }); toast('知识点已永久删除。'); loadedViews.delete('trash'); loadTrash(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button button-danger', 'trash-2'));
        row.append(summary, actions); list.append(row);
      }
      loadedViews.add('trash');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadTrash)); toast(error.message, 'error'); }
  }
  const weekdayNames = ['', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
  function teachingAction(text, handler, iconName, label = text) {
    const button = actionButton(text, handler, 'icon-button', iconName);
    button.setAttribute('aria-label', label);
    return button;
  }
  function teachingRow({ title, detail, status, actions = [] }) {
    const row = element('article', 'teaching-row');
    const main = element('div', 'teaching-row-main');
    main.append(element('strong', '', title), element('small', '', detail));
    if (status) main.append(element('span', `teaching-status${status.live ? ' is-live' : ''}`, status.text));
    const actionArea = element('div', 'teaching-row-actions');
    for (const action of actions) actionArea.append(action);
    row.append(main, actionArea);
    return row;
  }
  let courseRows = [];
  let courseTemplates = [];
  let coursePixelsPerMinute = 1.15;
  let courseClockInterval = 0;
  let courseFormPortalMarker = null;
  function syncCourseFormPortal(form=$('#course-form')) {
    if(!form)return false;
    const shouldPortal=window.matchMedia('(max-width: 760px)').matches;
    if(shouldPortal&&form.parentElement!==document.body){
      courseFormPortalMarker=document.createComment('course-form-position');
      form.before(courseFormPortalMarker);
      document.body.append(form);
    }else if(!shouldPortal&&courseFormPortalMarker){
      courseFormPortalMarker.before(form);
      courseFormPortalMarker.remove();
      courseFormPortalMarker=null;
    }
    return form.parentElement===document.body;
  }
  function restoreCourseFormPosition(form=$('#course-form')) {
    if(courseFormPortalMarker?.isConnected){
      courseFormPortalMarker.before(form);
      courseFormPortalMarker.remove();
    }
    courseFormPortalMarker=null;
  }
  function closeCourseForm({reset=false}={}) {
    const form=$('#course-form');
    if(!form)return;
    form.hidden=true;
    if(reset)form.reset();
    restoreCourseFormPosition(form);
    document.body.classList.remove('is-course-form-open');
  }
  window.addEventListener('resize',()=>{const form=$('#course-form');if(form&&!form.hidden)syncCourseFormPortal(form);},{passive:true});
  const courseMinute = value => { const [h,m]=String(value||'').split(':').map(Number); return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:null; };
  const courseClock = value => `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
  function editCourse(course={}) {
    const form=$('#course-form'); form.hidden=false;
    const portaled=syncCourseFormPortal(form);
    document.body.classList.add('is-course-form-open');
    for(const key of ['id','weekday','title','start_time','end_time','notes']) form.elements[key].value=String(course[key]??(key==='weekday'?'1':''));
    $('#course-form-title').textContent=course.id?'编辑课程安排':'添加课程';
    if(!portaled)form.scrollIntoView({behavior:'smooth',block:'nearest'}); form.elements.title.focus({preventScroll:true});
  }
  function openCourseDetails(course) {
    const dialog=$('#course-detail-dialog');if(!dialog)return;
    dialog.dataset.courseId=String(course.id);
    $('#course-detail-title').textContent=course.title||'未命名课程';
    $('#course-detail-day').textContent=`${weekdayNames[Number(course.weekday)]||'课程安排'}`;
    $('#course-detail-time').textContent=`${course.start_time}–${course.end_time}`;
    $('#course-detail-notes').textContent=course.notes||'';
    $('#course-detail-notes-row').hidden=!course.notes;
    if(!dialog.open)dialog.showModal();
  }
  function selectedCourseDetails(){const id=$('#course-detail-dialog')?.dataset.courseId;return courseRows.find(item=>String(item.id)===String(id))||null;}
  function renderCourseGrid() {
    const host=$('#course-week-grid'); if(!host)return; host.replaceChildren();
    const starts=courseRows.map(row=>courseMinute(row.start_time)).filter(Number.isFinite),ends=courseRows.map(row=>courseMinute(row.end_time)).filter(Number.isFinite);
    const min=Math.max(0,Math.min(7*60,...starts.map(value=>Math.floor(value/60)*60)));
    const max=Math.min(24*60,Math.max(18*60,...ends.map(value=>Math.ceil(value/60)*60)));
    const hours=Math.max(1,Math.ceil((max-min)/60)), pxPerMinute=coursePixelsPerMinute, laneHeight=(max-min)*pxPerMinute;
    host.style.setProperty('--course-lane-height',`${laneHeight}px`);
    host.style.setProperty('--course-hour-height',`${60*pxPerMinute}px`);
    host.style.setProperty('--course-px-minute',String(pxPerMinute));
    host.dataset.startMinute=String(min);host.dataset.endMinute=String(max);
    const today=new Date().getDay()||7;
    const corner=document.createElement('div');corner.className='course-grid-corner';corner.textContent='时间';host.append(corner);
    for(let day=1;day<=7;day++){const header=document.createElement('div');header.className='course-day-heading';header.textContent=weekdayNames[day];if(day===today){header.classList.add('is-today');header.setAttribute('aria-current','date');}host.append(header);}
    const ruler=document.createElement('div');ruler.className='course-time-ruler';ruler.style.height=`${laneHeight}px`;
    for(let hour=0;hour<=hours;hour++){const label=document.createElement('time');label.textContent=courseClock(Math.min(max,min+hour*60));label.style.top=`${hour*60*pxPerMinute}px`;ruler.append(label);}host.append(ruler);
    const byDay=Array.from({length:7},(_,index)=>courseRows.filter(course=>Number(course.weekday)===index+1));
    for(let index=0;index<7;index++){
      const lane=document.createElement('div');lane.className='course-day-lane';lane.dataset.weekday=String(index+1);lane.style.height=`${laneHeight}px`;
      for(let minute=min;minute<=max;minute+=60){const line=document.createElement('i');line.className='course-hour-line';line.style.top=`${(minute-min)*pxPerMinute}px`;lane.append(line);}
      const dayCourses=byDay[index].map(course=>({course,start:courseMinute(course.start_time),end:courseMinute(course.end_time)})).filter(item=>item.start!==null&&item.end!==null&&item.end>item.start).sort((a,b)=>a.start-b.start||a.end-b.end);
      // Partition overlapping intervals into visual columns so simultaneous courses stay readable.
      const clusters=[];let cluster=[],clusterEnd=-1;
      for(const item of dayCourses){if(cluster.length&&item.start>=clusterEnd){clusters.push(cluster);cluster=[];clusterEnd=-1;}cluster.push(item);clusterEnd=Math.max(clusterEnd,item.end);}
      if(cluster.length)clusters.push(cluster);
      for(const group of clusters){
        const columns=[];
        for(const item of group){let column=columns.findIndex(end=>end<=item.start);if(column<0){column=columns.length;columns.push(item.end);}else columns[column]=item.end;item.column=column;}
        const count=Math.max(1,columns.length);
        for(const {course,start,end,column} of group){
          const duration=end-start;
          const block=document.createElement('button');block.type='button';block.className='course-grid-item';block.style.top=`${Math.max(0,(start-min)*pxPerMinute+1)}px`;block.style.height=`${Math.max(3,duration*pxPerMinute-2)}px`;block.style.left=`calc(${column*100/count}% + 3px)`;block.style.width=`calc(${100/count}% - 6px)`;block.dataset.courseId=String(course.id);block.dataset.compact=duration<35?'true':'false';
          block.setAttribute('aria-label',`${course.title}，${weekdayNames[index+1]} ${course.start_time} 至 ${course.end_time}；打开课程操作`);
          block.title=`${course.title} · ${course.start_time}–${course.end_time}`;
          const title=document.createElement('strong');title.textContent=course.title;const time=document.createElement('time');time.textContent=`${course.start_time}–${course.end_time}`;block.append(title,time);lane.append(block);
        }
      }
      host.append(lane);
    }
    $('#course-empty').hidden=courseRows.length>0;
    $('#course-schedule-summary').textContent=`${courseRows.length} 个安排 · 每天可独立设置任意数量课程`;
    const zoomLabel=$('#course-zoom-label');if(zoomLabel)zoomLabel.textContent=`时间轴 ${Math.round(pxPerMinute*100)}%`;
    updateCourseNowLine();
  }
  function updateCourseNowLine(){
    const host=$('#course-week-grid');if(!host)return;
    host.querySelectorAll('.course-now-indicator').forEach(node=>node.remove());
    const now=new Date(),day=now.getDay()||7,minute=now.getHours()*60+now.getMinutes();
    const header=host.querySelectorAll('.course-day-heading');header.forEach((node,index)=>{node.classList.toggle('is-today',index+1===day);if(index+1===day)node.setAttribute('aria-current','date');else node.removeAttribute('aria-current');});
    const start=Number(host.dataset.startMinute),end=Number(host.dataset.endMinute),scale=Number(host.style.getPropertyValue('--course-px-minute'))||coursePixelsPerMinute;
    if(!Number.isFinite(start)||!Number.isFinite(end)||minute<start||minute>end)return;
    const lane=host.querySelector(`.course-day-lane[data-weekday="${day}"]`);if(!lane)return;
    const marker=element('span','course-now-indicator');marker.setAttribute('aria-label',`当前时间 ${courseClock(minute)}`);marker.style.top=`${(minute-start)*scale}px`;lane.append(marker);
  }
  async function loadCourses() {
    try {
      courseRows = await api('/api/admin/courses');
      renderCourseGrid();
      await loadCourseTemplates();
      loadedViews.add('courses');
    } catch (error) { $('#course-week-grid').replaceChildren(errorRow(error.message, loadCourses)); toast(error.message, 'error'); }
  }
  async function loadCourseTemplates(){
    try{courseTemplates=await api('/api/admin/course-templates');const select=$('#course-template-select');if(!select)return;select.replaceChildren(new Option('选择模板',''),...courseTemplates.map(item=>new Option(`${item.name} · ${item.courses.length} 节`,item.id)));}
    catch(error){toast(error.message,'error');}
  }
  function renderTaskSubjectOptions(selectedId = '') {
    const select = $('#task-form [name="subject_id"]');
    if (!select) return;
    select.replaceChildren(new Option('未分类',''), ...knowledgeMetadata.subjects.map(subject => new Option(subject.name, subject.id)));
    select.value = knowledgeMetadata.subjects.some(subject => subject.id === selectedId) ? selectedId : '';
  }
  async function openTaskEditor(task = null) {
    await loadKnowledgeMetadata();
    const form = $('#task-form');
    form.reset();
    form.elements.id.value = task ? String(task.id) : '';
    form.elements.status.value = task?.status || 'open';
    form.elements.title.value = task?.title || '';
    form.elements.content.value = task?.content || '';
    renderTaskSubjectOptions(task?.subject_id || '');
    form.elements.due_date.value = task?.due_date ? String(task.due_date).slice(0, 10) : '';
    form.elements.repeat_rule.value = ['daily','weekdays','weekly'].includes(task?.repeat_rule) ? task.repeat_rule : 'none';
    form.elements.priority.value = ['normal','high','urgent'].includes(task?.priority) ? task.priority : 'normal';
    form.elements.pinned.checked = Boolean(task?.pinned);
    form.elements.show_on_display.checked = Boolean(task?.show_on_display);
    $('#task-save-label').textContent = task ? '保存修改' : '保存任务';
    syncTaskRepeatRule(form);
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.elements.title.focus({ preventScroll: true });
  }
  function syncTaskRepeatRule(form) {
    if (!form?.elements.repeat_rule) return;
    const rule = form.elements.repeat_rule.value || 'none';
    const completed = form.elements.status.value === 'done';
    form.elements.repeat_rule.disabled = completed;
    form.elements.due_date.required = rule !== 'none' && !completed;
    const help = $('#task-repeat-help');
    if (help) help.textContent = completed
      ? '本期已完成，下一周期是独立任务；请编辑当前未完成的周期来调整或停止重复。'
      : rule === 'none'
        ? '此任务完成后不会自动生成下一期。'
        : '完成本期后自动生成下一期，日期按此周期顺延；编辑下一期可继续调整或停止重复。';
  }
  function syncTaskBatchToolbar() {
    const scope = $('#task-scope')?.value || 'active';
    const toolbar = $('#task-batch-toolbar');
    const action = $('#task-batch-action');
    const options = scope === 'trash'
      ? [['restore','恢复所选'],['permanent','永久删除所选']]
      : scope === 'archived'
        ? [['unarchive','移回当前任务'],['trash','移入回收站']]
        : [['complete','标为完成'],['archive','归档'],['trash','移入回收站']];
    if (action) {
      const selected = action.value;
      action.replaceChildren(...options.map(([value,label]) => new Option(label,value)));
      if (options.some(([value]) => value === selected)) action.value = selected;
    }
    if (toolbar) toolbar.hidden = !taskBatchMode;
    const toggle = $('#task-batch-toggle');
    if (toggle) toggle.textContent = taskBatchMode ? '退出多选' : '批量操作';
    const count = $('#task-selected-count');
    if (count) count.textContent = taskSelectedIds.size ? `已选 ${taskSelectedIds.size} 项` : '未选择任务';
    const apply = $('#task-batch-apply');
    if (apply) apply.disabled = !taskSelectedIds.size;
    const selectAll = $('#task-select-all');
    const visible = [...($('#task-list')?.querySelectorAll('[data-task-select]') || [])];
    if (selectAll) selectAll.checked = visible.length > 0 && visible.every(input => taskSelectedIds.has(Number(input.value)));
    const filter = $('#task-filter');
    if (filter) filter.disabled = scope !== 'active';
  }
  async function performTaskTransition(task, action) {
    const routes = {
      archive: { path: `/api/admin/tasks/${task.id}/archive`, method: 'POST', label: '归档' },
      unarchive: { path: `/api/admin/tasks/${task.id}/unarchive`, method: 'POST', label: '移回当前任务' },
      trash: { path: `/api/admin/tasks/${task.id}`, method: 'DELETE', label: '移入回收站' },
      restore: { path: `/api/admin/tasks/${task.id}/restore`, method: 'POST', label: '恢复' },
      permanent: { path: `/api/admin/tasks/${task.id}/permanent`, method: 'DELETE', label: '永久删除' }
    };
    const route = routes[action];
    if (!route) return;
    if (['trash','permanent'].includes(action) && !await window.ClassNoteUI.confirm(action === 'permanent' ? `永久删除“${task.title}”？此操作无法撤销。` : `将“${task.title}”移入回收站？`, { confirmText: action === 'permanent' ? '永久删除' : '移入回收站', danger: true })) return;
    try {
      await api(route.path, { method: route.method });
      loadedViews.delete('tasks');
      await loadTasks();
      toast(`任务已${route.label}。`, 'success');
    } catch (error) { toast(error.message, 'error'); }
  }
  function renderTasks() {
    const list = $('#task-list');
    if (!list) return;
    list.replaceChildren();
    const scope = $('#task-scope')?.value || 'active';
    const today = localDate();
    const nextWeek = localDateAfter(7);
    const rows = taskRowsCache.map(task => ({ task, overdue: task.status !== 'done' && Boolean(task.due_date) && String(task.due_date).slice(0, 10) < today }));
    const openCount = rows.filter(item => item.task.status !== 'done').length;
    const overdueCount = rows.filter(item => item.overdue).length;
    const filter = scope === 'active' ? ($('#task-filter')?.value || 'all') : 'all';
    const visible = rows.filter(({ task, overdue }) => {
      const due = String(task.due_date || '').slice(0, 10);
      return filter === 'all' || filter === 'done' && task.status === 'done' || filter === 'open' && task.status !== 'done' ||
        filter === 'overdue' && overdue || filter === 'today' && task.status !== 'done' && due === today ||
        filter === 'upcoming' && task.status !== 'done' && due > today && due <= nextWeek;
    });
    const priorityRank = { urgent: 0, high: 1, normal: 2 };
    const sort = $('#task-sort')?.value || 'priority';
    visible.sort((a, b) => {
      const left = a.task, right = b.task;
      const statusOrder = Number(left.status === 'done') - Number(right.status === 'done');
      if (statusOrder) return statusOrder;
      if (sort === 'title') return String(left.title || '').localeCompare(String(right.title || ''), 'zh-CN');
      if (sort === 'updated') return String(right.updated_at || '').localeCompare(String(left.updated_at || '')) || Number(right.id) - Number(left.id);
      if (sort === 'due') return (left.due_date ? String(left.due_date).slice(0, 10) : '9999-12-31').localeCompare(right.due_date ? String(right.due_date).slice(0, 10) : '9999-12-31') || (priorityRank[left.priority] ?? 2) - (priorityRank[right.priority] ?? 2);
      return Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)) || (priorityRank[left.priority] ?? 2) - (priorityRank[right.priority] ?? 2) ||
        (left.due_date ? String(left.due_date).slice(0, 10) : '9999-12-31').localeCompare(right.due_date ? String(right.due_date).slice(0, 10) : '9999-12-31') ||
        String(right.updated_at || '').localeCompare(String(left.updated_at || ''));
    });
    const summary = $('#task-summary');
    if (summary) summary.textContent = scope === 'active' ? `${taskRowsCache.length} 项 · ${openCount} 项未完成${overdueCount ? ` · ${overdueCount} 项逾期` : ''}` : `${taskRowsCache.length} 项${scope === 'archived' ? '已归档' : '在回收站'}`;
    const empty = $('#task-empty');
    if (empty) {
      empty.hidden = visible.length > 0;
      empty.textContent = taskRowsCache.length ? '当前筛选条件下没有任务。' : scope === 'trash' ? '回收站是空的。' : scope === 'archived' ? '还没有归档任务。' : '还没有学习任务。';
    }
    for (const { task, overdue } of visible) {
      const priorityText = ({ urgent: '紧急', high: '重要' })[task.priority] || '';
      const repeatText = ({ daily: '每天重复', weekdays: '工作日重复', weekly: '每周重复' })[task.repeat_rule] || '';
      const subjectName = knowledgeMetadata.subjects.find(subject => subject.id === task.subject_id)?.name || '';
      const detail = [subjectName, task.pinned ? '置顶' : '', priorityText, repeatText, task.due_date ? `截止 ${String(task.due_date).slice(0, 10)}` : '', overdue ? '已逾期' : '', task.show_on_display && scope === 'active' ? '显示在大屏' : '', scope === 'archived' && task.archived_at ? `归档于 ${formatTime(task.archived_at)}` : '', scope === 'trash' && task.deleted_at ? `删除于 ${formatTime(task.deleted_at)}` : '', task.content].filter(Boolean).join(' · ') || '无补充内容';
      let actions = [];
      if (scope === 'active') actions = [
        teachingAction('编辑', () => openTaskEditor(task), 'pencil'),
        teachingAction(task.pinned ? '取消置顶' : '置顶', async () => {
          try { await api(`/api/admin/tasks/${task.id}`, { method: 'PUT', body: { ...task, show_on_display: Boolean(task.show_on_display), pinned: !Boolean(task.pinned), priority: task.priority || 'normal' } }); loadedViews.delete('tasks'); await loadTasks(); toast(task.pinned ? '已取消置顶。' : '任务已置顶。'); }
          catch (error) { toast(error.message, 'error'); }
        }, task.pinned ? 'pin-off' : 'pin'),
        teachingAction(task.status === 'done' ? '标为进行中' : '完成', async () => {
          try { await api(`/api/admin/tasks/${task.id}`, { method: 'PUT', body: { ...task, show_on_display: Boolean(task.show_on_display), pinned: Boolean(task.pinned), priority: task.priority || 'normal', status: task.status === 'done' ? 'open' : 'done' } }); loadedViews.delete('tasks'); await loadTasks(); toast('任务状态已更新。'); }
          catch (error) { toast(error.message, 'error'); }
        }, task.status === 'done' ? 'rotate-ccw' : 'check'),
        teachingAction('归档', () => performTaskTransition(task, 'archive'), 'archive'),
        teachingAction('移入回收站', () => performTaskTransition(task, 'trash'), 'trash-2')
      ];
      else if (scope === 'archived') actions = [
        teachingAction('移回当前任务', () => performTaskTransition(task, 'unarchive'), 'archive-restore'),
        teachingAction('移入回收站', () => performTaskTransition(task, 'trash'), 'trash-2')
      ];
      else actions = [
        teachingAction('恢复', () => performTaskTransition(task, 'restore'), 'rotate-ccw'),
        teachingAction('永久删除', () => performTaskTransition(task, 'permanent'), 'trash-2')
      ];
      const statusText = scope === 'trash' ? '回收站' : scope === 'archived' ? '已归档' : task.status === 'done' ? '已完成' : overdue ? '已逾期' : '进行中';
      const row = teachingRow({ title: task.title, detail, status: { text: statusText, live: task.status === 'done' } , actions });
      row.dataset.overdue = String(overdue);
      row.dataset.priority = ['normal','high','urgent'].includes(task.priority) ? task.priority : 'normal';
      row.dataset.pinned = String(Boolean(task.pinned));
      row.classList.toggle('is-batch-mode', taskBatchMode);
      const selection = element('label','task-selection');
      selection.hidden = !taskBatchMode;
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox'; checkbox.value = String(task.id); checkbox.dataset.taskSelect = String(task.id); checkbox.checked = taskSelectedIds.has(Number(task.id));
      checkbox.setAttribute('aria-label',`选择任务：${task.title}`);
      selection.append(checkbox); row.prepend(selection);
      row.classList.toggle('is-selected',checkbox.checked);
      row.querySelector('.teaching-row-actions').hidden = taskBatchMode;
      list.append(row);
    }
    syncTaskBatchToolbar();
  }
  async function loadTasks() {
    const list = $('#task-list'); list.replaceChildren();
    try {
      const scope = $('#task-scope')?.value || 'active';
      const [tasks] = await Promise.all([api(`/api/admin/tasks?view=${encodeURIComponent(scope)}`), loadKnowledgeMetadata()]);
      taskRowsCache = tasks;
      renderTaskSubjectOptions($('#task-form [name="subject_id"]')?.value || '');
      renderTasks();
      loadedViews.add('tasks');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadTasks)); toast(error.message, 'error'); }
  }
  function fromLocalDateTime(value) { return value ? new Date(value).toISOString() : ''; }
  function announcementValues(form, mode = form.elements.publish_mode?.value || 'immediate') {
    const scheduledMode = mode === 'scheduled' || (mode === 'keep' && form.dataset.keepStoredStatus === 'scheduled');
    return {
      title: form.elements.title.value,
      content: form.elements.content.value,
      scheduled_at: scheduledMode ? fromLocalDateTime(form.elements.scheduled_at.value) : '',
      expires_at: fromLocalDateTime(form.elements.expires_at.value),
      pinned: Boolean(form.elements.pinned?.checked),
      display_duration_seconds: Math.max(0,Math.min(86400,Number(form.elements.display_duration_seconds?.value)||0)),
      reminder_enabled: form.elements.reminder_enabled ? Boolean(form.elements.reminder_enabled.checked) : true,
      reminder_duration_seconds: Math.max(1,Math.min(15,Number(form.elements.reminder_duration_seconds?.value)||3))
    };
  }
  function syncAnnouncementMode(form) {
    const mode = form.elements.publish_mode?.value || 'immediate';
    const scheduledField = $('#announcement-scheduled-field');
    const scheduledInput = form.elements.scheduled_at;
    if (scheduledField) scheduledField.hidden = mode !== 'scheduled';
    if (scheduledInput) scheduledInput.required = mode === 'scheduled';
    const keepOption = form.elements.publish_mode?.querySelector('option[value="keep"]');
    if (keepOption) keepOption.hidden = !form.elements.id.value;
    const label = $('#announcement-save-label');
    if (label) label.textContent = ({ immediate: '立即展示', scheduled: '保存定时公告', draft: '保存草稿', keep: '保存修改' })[mode] || '保存公告';
  }
  function setAnnouncementMode(form, mode) {
    form.elements.publish_mode.value = mode;
    form.elements.publish_mode.dispatchEvent(new Event('change', { bubbles: true }));
  }
  let announcementLoadEpoch = 0;
  async function loadAnnouncements() {
    const loadEpoch = ++announcementLoadEpoch;
    const list = $('#announcement-list'); list.replaceChildren();
    const trashView = $('#announcement-list-view')?.value === 'trash';
    try {
      const items = await api(`/api/admin/announcements${trashView ? '?view=trash' : ''}`);
      if (loadEpoch !== announcementLoadEpoch || currentView !== 'announcements') return;
      $('#announcement-empty').hidden = items.length > 0;
      $('#announcement-empty').textContent = trashView ? '回收站中没有公告。' : '还没有公告。';
      const labels = { draft: '草稿', scheduled: '待展示', published: '展示中', paused: '已暂停', expired: '已结束' };
      for (const item of items) {
        const time = item.status === 'paused'
          ? `已暂停 · ${item.stored_status === 'scheduled' ? `原计划 ${formatTime(item.scheduled_at)}` : `开始于 ${formatTime(item.published_at)}`}`
          : item.status === 'scheduled' ? formatTime(item.scheduled_at)
            : item.status === 'published' ? `开始于 ${formatTime(item.published_at)}`
              : item.status === 'expired' ? '已结束' : '未发布';
        const actions = [];
        if (trashView) {
          actions.push(teachingAction('恢复', async () => {
            try { await api(`/api/admin/announcements/${item.id}/restore`, { method: 'POST', body: {} }); await loadAnnouncements(); toast('公告已恢复。', 'success'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'rotate-ccw'));
          actions.push(teachingAction('永久删除', async () => {
            if (!await window.ClassNoteUI.confirm(`永久删除“${item.title || '班级公告'}”？此操作不可恢复。`, { confirmText: '永久删除', danger: true })) return;
            try { await api(`/api/admin/announcements/${item.id}/permanent`, { method: 'DELETE' }); await loadAnnouncements(); toast('公告已永久删除。', 'success'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'trash-2'));
        } else {
          actions.push(teachingAction(item.pinned ? '取消置顶' : '置顶', async () => {
            try { await api(`/api/admin/announcements/${item.id}`, { method:'PUT', body:{ title:item.title||'',content:item.content||'',scheduled_at:item.scheduled_at||'',expires_at:item.expires_at||'',pinned:!Boolean(Number(item.pinned)),display_duration_seconds:Number(item.display_duration_seconds)||0,reminder_enabled:item.reminder_enabled===undefined?true:Boolean(Number(item.reminder_enabled)),reminder_duration_seconds:Number(item.reminder_duration_seconds)||3 } }); await loadAnnouncements(); toast(item.pinned?'公告已取消置顶。':'公告已置顶。','success'); }
            catch(error){toast(error.message,'error');}
          }, item.pinned ? 'pin-off' : 'pin'));
          actions.push(teachingAction('编辑', () => {
            const form = $('#announcement-form');
            form.elements.id.value = String(item.id); form.elements.title.value = item.title || '';
            form.elements.content.value = item.content || ''; form.elements.scheduled_at.value = toLocalDateTime(item.scheduled_at);
            form.elements.expires_at.value = toLocalDateTime(item.expires_at);
            form.elements.pinned.checked = Boolean(Number(item.pinned));
            form.elements.display_duration_seconds.value = String(Number(item.display_duration_seconds)||0);
            form.elements.reminder_enabled.checked = item.reminder_enabled === undefined ? true : Boolean(Number(item.reminder_enabled));
            form.elements.reminder_duration_seconds.value = String(Number(item.reminder_duration_seconds)||3);
            form.dataset.keepStoredStatus = item.stored_status || item.status;
            const mode = item.status === 'scheduled' && item.stored_status === 'scheduled' ? 'scheduled' : item.status === 'draft' ? 'draft' : 'keep';
            setAnnouncementMode(form, mode);
            form.hidden = false;
            form.scrollIntoView({ behavior: 'smooth', block: 'start' }); form.elements.content.focus({ preventScroll: true });
          }, 'pencil'));
          if (item.status === 'paused') actions.push(teachingAction('恢复展示', async () => {
            try { await api(`/api/admin/announcements/${item.id}/resume`, { method: 'POST', body: {} }); await loadAnnouncements(); toast('公告已恢复。', 'success'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'play'));
          else if (item.status === 'published' || item.status === 'scheduled') actions.push(teachingAction('暂停', async () => {
            try { await api(`/api/admin/announcements/${item.id}/pause`, { method: 'POST', body: {} }); await loadAnnouncements(); toast('公告已暂停，展示时长已冻结。', 'success'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'pause'));
          if (item.status !== 'published' && item.status !== 'paused') actions.push(teachingAction('立即展示', async () => {
            try { await api(`/api/admin/announcements/${item.id}/publish`, { method: 'POST', body: {} }); await loadAnnouncements(); toast('公告已发往大屏。'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'monitor-play'));
          if (item.status === 'published') actions.push(teachingAction('结束展示', async () => {
            try { await api(`/api/admin/announcements/${item.id}/stop`, { method: 'POST', body: {} }); await loadAnnouncements(); toast('公告展示已结束。'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'circle-stop'));
          actions.push(teachingAction('移入回收站', async () => {
            if (!await window.ClassNoteUI.confirm('将这条公告移入回收站？恢复后仍可继续管理。')) return;
            try { await api(`/api/admin/announcements/${item.id}`, { method: 'DELETE' }); await loadAnnouncements(); toast('公告已移入回收站。', 'success'); }
            catch (error) { toast(error.message, 'error'); }
          }, 'trash-2'));
        }
        const durationLabel=Number(item.display_duration_seconds)>0?` · 展示 ${item.display_duration_seconds} 秒`:'';
        const deletionLabel = trashView && item.deleted_at ? ` · 删除于 ${formatTime(item.deleted_at)}` : '';
        list.append(teachingRow({ title: `${Number(item.pinned)?'置顶 · ':''}${item.title || '班级公告'}`, detail: `${time}${item.expires_at ? ` · 有效至 ${formatTime(item.expires_at)}` : ''}${durationLabel}${deletionLabel} · ${previewText(item.content).slice(0, 110)}`, status: { text: labels[item.status] || item.status, live: item.status === 'published' }, actions }));
      }
      loadedViews.add('announcements');
    } catch (error) {
      if (loadEpoch !== announcementLoadEpoch || currentView !== 'announcements') return;
      list.replaceChildren(errorRow(error.message, loadAnnouncements)); toast(error.message, 'error');
    }
  }
  async function loadScheduleSpecials(){
    const list=$('#special-list');if(!list)return;list.replaceChildren();
    try{const [specials,courses]=await Promise.all([api('/api/admin/schedule-specials'),api('/api/admin/courses')]);const select=$('#special-form').elements.course_id;select.replaceChildren(...courses.map(course=>new Option(`${weekdayNames[course.weekday]} · ${course.title} (${course.start_time}–${course.end_time})`,String(course.id))));
      $('#special-empty').hidden=specials.length>0;for(const item of specials){const detail=item.action==='cancel'?`${item.schedule_date} · 取消 ${item.title||'固定课程'}`:`${item.schedule_date} · ${item.start_time}–${item.end_time}${item.notes?` · ${item.notes}`:''}`;list.append(teachingRow({title:item.action==='cancel'?'取消固定课程':item.title,detail,actions:[teachingAction('删除',async()=>{try{await api(`/api/admin/schedule-specials/${item.id}`,{method:'DELETE'});await loadScheduleSpecials();toast('临时安排已删除。');}catch(error){toast(error.message,'error');}},'trash-2')]}));}
    }catch(error){list.replaceChildren(errorRow(error.message,loadScheduleSpecials));}
  }
  function normalizeAdminWhiteboard(value){const source=value&&typeof value==='object'?value:{};const pages=Array.isArray(source.pages)&&source.pages.length?source.pages:[{id:'page_1',name:'第 1 页',background:'white',strokes:source.strokes||[],redo:source.redo||[]}];const active=pages.find(page=>page.id===source.active_page_id)||pages[0];return{...source,pages,active_page_id:active.id,strokes:active.strokes||[],redo:active.redo||[],annotations:Array.isArray(source.annotations)?source.annotations:[]};}
  function adminWhiteboardPage(){whiteboardDocument=normalizeAdminWhiteboard(whiteboardDocument);return whiteboardDocument.pages.find(page=>page.id===whiteboardDocument.active_page_id)||whiteboardDocument.pages[0];}
  function adminWhiteboardBrushStyle(tool,pressure=0.5){const p=Number(pressure)>0?Math.max(.15,Math.min(1,Number(pressure))):.5;if(tool==='marker')return{width:2.15,alpha:.34,composite:'multiply'};if(tool==='pencil')return{width:.78,alpha:.64,composite:'source-over'};if(tool==='ballpoint')return{width:.72,alpha:.92,composite:'source-over'};if(tool==='brush')return{width:.45+p*1.25,alpha:.9,composite:'source-over'};if(tool==='pen')return{width:.68+p*.64,alpha:.98,composite:'source-over'};return{width:1,alpha:1,composite:tool==='eraser'?'destination-out':'source-over'};}
  function drawAdminWhiteboardStroke(ctx,stroke,width,height,ratio=1){const pts=stroke.points||[];if(!pts.length)return;const baseWidth=Number(stroke.width)||4,a=pts[0],b=pts.at(-1);ctx.save();ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle=stroke.color||'#fff';ctx.fillStyle=stroke.color||'#fff';ctx.lineCap='round';ctx.lineJoin='round';if(stroke.tool==='text'){ctx.font=`${Math.max(16,Number(stroke.width||4)*8)*ratio}px system-ui,sans-serif`;ctx.textBaseline='top';ctx.fillText(stroke.text||'',a.x*width,a.y*height,width*.8);ctx.restore();return;}if(window.ClassNoteWhiteboardGeometry?.SHAPE_TOOLS.has(stroke.tool)){ctx.globalAlpha=1;ctx.lineWidth=baseWidth*ratio;window.ClassNoteWhiteboardGeometry.drawGeometry(ctx,stroke,width,height,ratio);ctx.restore();return;}if(pts.length===1){const style=adminWhiteboardBrushStyle(stroke.tool,pts[0].p);ctx.globalCompositeOperation=style.composite;ctx.globalAlpha=style.alpha;ctx.lineWidth=baseWidth*style.width*ratio;ctx.beginPath();ctx.arc(a.x*width,a.y*height,Math.max(1,ctx.lineWidth/2),0,Math.PI*2);ctx.fill();ctx.restore();return;}if(['line','arrow','rect','ellipse'].includes(stroke.tool)){ctx.globalAlpha=1;ctx.lineWidth=baseWidth*ratio;ctx.beginPath();ctx.moveTo(a.x*width,a.y*height);if(stroke.tool==='line'||stroke.tool==='arrow'){ctx.lineTo(b.x*width,b.y*height);if(stroke.tool==='arrow'){const angle=Math.atan2((b.y-a.y)*height,(b.x-a.x)*width),size=Math.max(10,baseWidth*3)*ratio;ctx.lineTo(b.x*width-size*Math.cos(angle-.5),b.y*height-size*Math.sin(angle-.5));ctx.moveTo(b.x*width,b.y*height);ctx.lineTo(b.x*width-size*Math.cos(angle+.5),b.y*height-size*Math.sin(angle+.5));}}else if(stroke.tool==='rect')ctx.rect(a.x*width,a.y*height,(b.x-a.x)*width,(b.y-a.y)*height);else ctx.ellipse((a.x+b.x)*width/2,(a.y+b.y)*height/2,Math.abs(b.x-a.x)*width/2,Math.abs(b.y-a.y)*height/2,0,0,Math.PI*2);ctx.stroke();ctx.restore();return;}for(let index=1;index<pts.length;index++){const first=pts[index-1],last=pts[index],style=adminWhiteboardBrushStyle(stroke.tool,(Number(first.p)||Number(last.p)||.5));ctx.globalCompositeOperation=style.composite;ctx.globalAlpha=style.alpha;ctx.lineWidth=baseWidth*style.width*ratio;ctx.beginPath();ctx.moveTo(first.x*width,first.y*height);ctx.lineTo(last.x*width,last.y*height);ctx.stroke();}ctx.restore();}
  function drawAdminWhiteboard(){
    const canvas=$('#admin-whiteboard-canvas');if(!canvas)return;const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;const ratio=Math.min(1.5,window.devicePixelRatio||1),width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const page=adminWhiteboardPage(),wrap=canvas.closest('.whiteboard-canvas-wrap');if(wrap)wrap.dataset.background=page.background||'white';$('#whiteboard-background').value=page.background||'white';$('#whiteboard-page-count').textContent=`${whiteboardDocument.pages.findIndex(item=>item.id===page.id)+1} / ${whiteboardDocument.pages.length}`;
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,width,height);for(const stroke of page.strokes||[])drawAdminWhiteboardStroke(ctx,stroke,width,height,ratio);
    if(whiteboardDrawing)drawAdminWhiteboardStroke(ctx,whiteboardDrawing,width,height,ratio);
    for(const button of document.querySelectorAll('[data-admin-whiteboard-tool]'))button.setAttribute('aria-pressed',String(button.dataset.adminWhiteboardTool===$('#whiteboard-tool').value));
    for(const button of document.querySelectorAll('[data-admin-whiteboard-color]'))button.setAttribute('aria-pressed',String(button.dataset.adminWhiteboardColor.toUpperCase()===$('#whiteboard-color').value.toUpperCase()));
    for(const button of document.querySelectorAll('[data-admin-whiteboard-width]'))button.setAttribute('aria-pressed',String(Number(button.dataset.adminWhiteboardWidth)===Number($('#whiteboard-width').value)));
    for(const button of document.querySelectorAll('[data-admin-whiteboard-background]'))button.setAttribute('aria-pressed',String(button.dataset.adminWhiteboardBackground===page.background));
  }
  function setWhiteboardSyncState(state, message) {
    const pill=$('#whiteboard-sync-pill');if(!pill)return;
    pill.dataset.state=state;pill.textContent=message;
  }
  function updateWhiteboardOwnership(value){whiteboardOwnership=value&&typeof value==='object'?value:{state:'DISCONNECTED'};const busy=whiteboardOwnership.state==='LOCAL_ACTIVE',offline=whiteboardOwnership.state==='DISCONNECTED',blocked=busy||offline||(!whiteboardRemoteSessionId&&whiteboardOwnership.state==='REMOTE_ACTIVE');const canvas=$('#admin-whiteboard-canvas'),notice=$('#whiteboard-presence');canvas?.classList.toggle('is-readonly',blocked);canvas?.setAttribute('aria-disabled',String(blocked));if(notice){notice.hidden=!blocked;notice.dataset.state=busy?'busy':offline?'offline':'busy';notice.textContent=busy?'正在使用白板':offline?'教室大屏离线 · 远程笔迹未发送':'另一台管理设备正在使用远程白板';}const text=busy?'正在使用白板':offline?'大屏离线':whiteboardOwnership.state==='REMOTE_ACTIVE'?'远程绘画中':whiteboardRemoteSessionId?'远程会话已就绪':'可远程绘画';$('#whiteboard-status').textContent=text;setWhiteboardSyncState(offline?'disconnected':busy||blocked?'paused':whiteboardRemoteSessionId?'synced':'connecting',offline?'连接中断':busy||blocked?'同步暂停':whiteboardRemoteSessionId?'已同步':'正在连接');for(const selector of ['#whiteboard-tool','#whiteboard-color','#whiteboard-width','#whiteboard-undo','#whiteboard-redo','#whiteboard-clear']){const control=$(selector);if(control)control.disabled=blocked;}}
  async function refreshWhiteboard(){try{const value=await api('/api/admin/whiteboard');if(value.revision!==whiteboardRevision){whiteboardDocument=normalizeAdminWhiteboard(value.document);whiteboardRevision=value.revision;drawAdminWhiteboard();}updateWhiteboardOwnership(value.ownership);}catch(error){$('#whiteboard-status').textContent='连接异常';setWhiteboardSyncState('failed','同步失败');updateWhiteboardOwnership({state:'DISCONNECTED'});}}
  async function refreshWhiteboardStatus(){
    try{
      const status=await api('/api/admin/whiteboard/status');
      updateWhiteboardOwnership(status.ownership);
      if(Number(status.revision)!==Number(whiteboardRevision)){
        const documentState=await api('/api/admin/whiteboard');
        if(Number(documentState.revision)!==Number(whiteboardRevision)){
          whiteboardDocument=normalizeAdminWhiteboard(documentState.document);
          whiteboardRevision=Number(documentState.revision)||0;
          drawAdminWhiteboard();
        }
        updateWhiteboardOwnership(documentState.ownership);
      }
    }catch(error){$('#whiteboard-status').textContent='连接异常';setWhiteboardSyncState('failed','同步失败');updateWhiteboardOwnership({state:'DISCONNECTED'});}
  }
  let whiteboardPollTimer=0;
  function whiteboardSessionStorageKey(){return `classnote.remote-whiteboard.session.v1.${activeClassId}`;}
  async function beginRemoteWhiteboardSession(){
    let stored='';try{stored=sessionStorage.getItem(whiteboardSessionStorageKey())||'';}catch{}
    try{
      setWhiteboardSyncState('connecting','正在连接');
      const result=await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin',...(stored?{session_id:stored}:{})}});
      whiteboardRemoteSessionId=result.session_id;try{sessionStorage.setItem(whiteboardSessionStorageKey(),whiteboardRemoteSessionId);}catch{}
      if(result.document){whiteboardDocument=normalizeAdminWhiteboard(result.document);whiteboardRevision=Number(result.revision)||0;drawAdminWhiteboard();}
      updateWhiteboardOwnership({state:'REMOTE_ACTIVE',remote_active:true,expires_at:result.expires_at});
      return true;
    }catch(error){whiteboardRemoteSessionId='';setWhiteboardSyncState(error.status===409?'paused':'failed',error.status===409?'同步暂停':'连接失败');await refreshWhiteboard();return false;}
  }
  async function endRemoteWhiteboardSession(){
    if(whiteboardDrawing)finishWhiteboard({pointerId:whiteboardDrawing.pointerId});
    const sessionId=whiteboardRemoteSessionId;whiteboardRemoteSessionId='';window.clearInterval(whiteboardPollTimer);whiteboardPollTimer=0;
    try{sessionStorage.removeItem(whiteboardSessionStorageKey());}catch{}
    if(sessionId)try{await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:sessionId}});}catch{}
  }
  async function loadWhiteboard(){await refreshWhiteboard();drawAdminWhiteboard();const ready=await beginRemoteWhiteboardSession();await loadWhiteboardSnapshots();window.clearInterval(whiteboardPollTimer);whiteboardRenewTicks=0;whiteboardPollTimer=window.setInterval(()=>{if(currentView!=='whiteboard')return;void refreshWhiteboardStatus();if(whiteboardRemoteSessionId&&++whiteboardRenewTicks%2===0){api('/api/admin/whiteboard/session',{method:'POST',body:{action:'renew',session_id:whiteboardRemoteSessionId}}).then(()=>setWhiteboardSyncState('synced','已同步')).catch(()=>setWhiteboardSyncState('failed','连接中断'));}},5000);if(!ready)setWhiteboardSyncState('paused','等待连接');}
  async function postWhiteboard(action,extra={}){try{if(!whiteboardRemoteSessionId)throw new Error('远程白板会话尚未建立。');setWhiteboardSyncState('syncing','正在同步');const value=await api('/api/admin/whiteboard',{method:'POST',body:{action,operation_id:`op_${crypto.randomUUID().replaceAll('-','')}`,base_revision:whiteboardRevision,session_id:whiteboardRemoteSessionId,...extra}});whiteboardDocument=normalizeAdminWhiteboard(value.document);whiteboardRevision=value.revision;drawAdminWhiteboard();$('#whiteboard-status').textContent='远程绘画中';setWhiteboardSyncState('synced','已同步');return value;}catch(error){setWhiteboardSyncState(error.status===409?'paused':'failed',error.status===409?'同步暂停':'同步失败');if(error.status===409)await refreshWhiteboard();if(action!=='push')toast(error.message,'error');return null;}}
  async function loadWhiteboardSnapshots(){const host=$('#whiteboard-snapshot-list');if(!host)return;try{const rows=await api('/api/admin/whiteboard/snapshots');host.replaceChildren();for(const row of rows){host.append(teachingRow({title:row.title,detail:`${row.strokes} 笔 · ${formatTime(row.created_at)}`,actions:[teachingAction('恢复',async()=>{if(!await window.ClassNoteUI.confirm(`用“${row.title}”替换当前画布？`))return;try{const result=await api(`/api/admin/whiteboard/snapshots/${row.id}/restore`,{method:'POST',body:{confirm:true,base_revision:whiteboardRevision}});whiteboardDocument=result.document;whiteboardRevision=result.revision;drawAdminWhiteboard();toast('白板记录已恢复。');}catch(error){if(error.status===409)await refreshWhiteboard();toast(error.message,'error');}},'rotate-ccw'),teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除白板记录“${row.title}”？`))return;try{await api(`/api/admin/whiteboard/snapshots/${row.id}`,{method:'DELETE'});await loadWhiteboardSnapshots();toast('白板记录已删除。');}catch(error){toast(error.message,'error');}},'trash-2')]}));}}catch(error){host.replaceChildren(errorRow(error.message,loadWhiteboardSnapshots));}}
  const layoutWidgetMeta={clock:['时钟','clock-3'],date:['日期与星期','calendar-days'],course:['课程信息','calendar-range'],countdown:['倒计时','timer'],tasks:['学习任务','list-checks'],announcement:['班级公告','megaphone'],today:['今日知识点','book-open'],latest:['最近知识点','history'],text:['自定义文字','type'],image:['图片','image'],qr:['二维码','qr-code'],weather:['天气','cloud-sun']};
  let layoutImageAssets=[];
  let layoutPreviewUpdateFrame=0;
  function cloneLayoutWidgets(){return structuredClone(layoutWidgets);}
  function rememberLayout(){layoutUndoStack.push(cloneLayoutWidgets());if(layoutUndoStack.length>40)layoutUndoStack.shift();layoutRedoStack=[];layoutDraftTouched=true;updateLayoutHistoryButtons();updateLayoutCollisionStatus();}
  function updateLayoutHistoryButtons(){$('#layout-undo').disabled=!layoutUndoStack.length;$('#layout-redo').disabled=!layoutRedoStack.length;}
  function setLayoutWorkspace(mode){
    const preview=mode==='preview',editor=$('#layout-editor-surface'),live=$('#layout-live-preview-surface'),frame=$('#layout-live-preview-frame');
    if(!editor||!live||!frame)return;
    editor.hidden=false;live.hidden=true;
    $('#layout-preview').hidden=preview;
    updateClassPreviewLinks();
    for(const button of $$('[data-layout-workspace]')){const selected=button.dataset.layoutWorkspace===(preview?'preview':'edit');button.classList.toggle('is-active',selected);button.setAttribute('aria-selected',String(selected));}
    const status=$('#layout-preview-state');
    const targetId=previewTerminalFor('layout-live-preview-frame'),targetKey=`${activeClassId}:${targetId||'class'}`;
    fitPreviewFrame('layout-live-preview-frame',targetId);
    if(frame.dataset.previewKey!==targetKey||!frame.src||frame.src==='about:blank'){
      frame.dataset.classId=activeClassId;frame.dataset.previewKey=targetKey;frame.dataset.ready='';layoutPreviewFrameReady=false;frame.src=classPreviewUrl(targetId);
      if(status)status.textContent='正在加载目标大屏的真实运行时…';
    }else if(!layoutPreviewFrameReady&&status)status.textContent='正在连接大屏运行时…';
    queueLayoutPreviewUpdate();
  }
  function queueLayoutPreviewUpdate(){
    if($('#layout-editor-surface')?.hidden)return;
    if(layoutPreviewUpdateFrame)cancelAnimationFrame(layoutPreviewUpdateFrame);
    layoutPreviewUpdateFrame=requestAnimationFrame(()=>{
      layoutPreviewUpdateFrame=0;const frame=$('#layout-live-preview-frame');
      if(!frame?.contentWindow||!layoutPreviewFrameReady)return;
      const layout={id:layoutEditingId||'layout-preview',name:$('#layout-name')?.value.trim()||'未保存的布局预览',widgets:layoutWidgets.map(layoutGeometry)};
      frame.contentWindow.postMessage({type:'classnote-layout-preview',layout},location.origin);
    });
  }
  function findLayoutOverlaps(){
    const visible=layoutWidgets.filter(item=>item.visible!==false).map(layoutGeometry);let count=0;
    for(let i=0;i<visible.length;i++)for(let j=i+1;j<visible.length;j++){
      const a=visible[i],b=visible[j],width=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),height=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
      if(width>.5&&height>.5)count++;
    }
    return count;
  }
  function layoutGeometryIssues(widget){
    const item=layoutGeometry(widget),x=Number(item.x),y=Number(item.y),w=Number(item.w),h=Number(item.h),issues=[];
    if(![x,y,w,h].every(Number.isFinite))return ['位置或尺寸不是有效数字'];
    if(x<0||y<0||x+w>100.001||y+h>100.001)issues.push('模块超出画布边界');
    if(w<3||h<3)issues.push('模块尺寸小于最小可用范围');
    return issues;
  }
  function findLayoutGeometryProblems(){return layoutWidgets.filter(item=>item.visible!==false&&layoutGeometryIssues(item).length>0);}
  function updateLayoutCollisionStatus(){
    const status=$('#layout-preview-state');if(!status||$('#layout-preview')?.hidden)return;
    const problems=findLayoutGeometryProblems().length,overlaps=findLayoutOverlaps(),warnings=[problems?`${problems} 个模块位置或尺寸无效`:'',overlaps?`${overlaps} 处模块重叠`:'' ].filter(Boolean);
    status.textContent=`编辑画布 · ${warnings.length?warnings.join(' · '):'拖动定位，边界内自动吸附'}${layoutDraftTouched?' · 有未保存修改':''}`;status.dataset.state=problems||overlaps?'warning':layoutDraftTouched?'dirty':'ready';
  }
  window.addEventListener('message',event=>{
    const frame=$('#layout-live-preview-frame');if(!frame||event.origin!==location.origin||event.source!==frame.contentWindow)return;
    if(event.data?.type==='classnote-layout-preview-ready'){
      layoutPreviewFrameReady=true;frame.dataset.ready='true';queueLayoutPreviewUpdate();return;
    }
    if(event.data?.type==='classnote-layout-preview-applied'){
      const status=$('#layout-preview-state');if(status)status.textContent=`真实渲染已更新 · ${Number(event.data.count)||0} 个模块`;
    }
  });
  $('#layout-live-preview-frame')?.addEventListener('load',()=>{layoutPreviewFrameReady=true;const frame=$('#layout-live-preview-frame');if(frame)frame.dataset.ready='true';queueLayoutPreviewUpdate();});
  $$('[data-layout-workspace]').forEach(button=>button.addEventListener('click',()=>setLayoutWorkspace(button.dataset.layoutWorkspace)));
  function layoutGeometry(widget){if(widget.geometry_unit==='percent')return widget;return{...widget,geometry_unit:'percent',x:Number(widget.x||0)/12*100,y:Number(widget.y||0)/24*100,w:Number(widget.w||4)/12*100,h:Number(widget.h||2)/24*100,z_index:Number(widget.z_index)||0,visible:widget.visible!==false,locked:widget.locked===true,resize_mode:widget.resize_mode||'fixed',style_config:widget.style_config||{}};}
  function addLayoutWidget(type=layoutSelectedType){if(layoutWidgets.length>=24){toast('单个布局最多添加 24 个模块。','error');return;}if(!layoutWidgetMeta[type])return;rememberLayout();const index=layoutWidgets.length;const defaults={clock:{},date:{},course:{},countdown:{},tasks:{},announcement:{},today:{},latest:{},text:{text:'输入要展示的文字'},image:{url:''},qr:{value:''},weather:{latitude:'',longitude:''}};const x=4+(index%3)*28,y=5+(Math.floor(index/3)%3)*28;const item={id:`w_${crypto.randomUUID().replaceAll('-','')}`,type,geometry_unit:'percent',x,y,w:24,h:22,z_index:index,visible:true,locked:false,resize_mode:'fixed',title:layoutWidgetMeta[type][0],settings:defaults[type]||{},style_config:{show_background:true}};layoutWidgets.push(item);layoutSelectedIds=new Set([item.id]);renderLayoutWidgetList();}
  function updateLayoutInspector(){
    const host=$('#layout-inspector-body');host.replaceChildren();const widget=layoutWidgets.find(item=>layoutSelectedIds.has(item.id));
    if(!widget){host.append(element('p','muted-inline',layoutSelectedIds.size?`${layoutSelectedIds.size} 个模块已选中`:'选择一个模块编辑属性'));return;}
    const field=(label,key,value,type='text',options=null)=>{const wrap=element('label','',label);let input;if(options){input=document.createElement('select');for(const [v,t] of options)input.append(new Option(t,v));}else{input=document.createElement('input');input.type=type;if(type==='number')input.step='any';}input.value=String(value??'');input.dataset.layoutKey=key;wrap.append(input);host.append(wrap);};
    field('模块名称','title',widget.title||layoutWidgetMeta[widget.type][0]);
    field('X 位置 (%)','x',widget.x,'number');field('Y 位置 (%)','y',widget.y,'number');field('宽度 (%)','w',widget.w,'number');field('高度 (%)','h',widget.h,'number');
    const geometryIssues=layoutGeometryIssues(widget);if(geometryIssues.length){const warning=element('p','layout-widget-warning');warning.append(icon('triangle-alert'),element('span','',`${geometryIssues.join('；')}。请调整位置或尺寸后再保存。`));host.append(warning);}
    if(widget.type==='course'){const wrap=element('label','','课程展示方式'),view=document.createElement('select');for(const [v,t] of [['today','今日课程'],['current','当前课程'],['next','下一节课程'],['timeline','今日时间轴'],['week','本周课程表']])view.append(new Option(t,v));view.value=widget.settings?.view||'today';view.dataset.layoutKey='course_view';wrap.append(view);host.append(wrap);}
    if(widget.type==='latest'){const auto=element('label','layout-check-label'),autoInput=document.createElement('input');autoInput.type='checkbox';autoInput.checked=widget.settings?.auto_play===true;autoInput.dataset.layoutKey='history_auto_play';auto.append(autoInput,element('span','','自动轮播历史知识点'));host.append(auto);field('轮播间隔（秒）','history_rotate_interval',Math.max(5,Math.min(3600,Number(widget.settings?.rotate_interval_seconds)||30)),'number');}
    const mode=element('label','','尺寸策略'),select=document.createElement('select');for(const [v,t] of [['fixed','固定尺寸'],['adaptive','自适应内容'],['smart','智能伸缩']])select.append(new Option(t,v));select.value=widget.resize_mode||'fixed';select.dataset.layoutKey='resize_mode';mode.append(select);host.append(mode);
    const visible=element('label','layout-check-label');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=widget.visible!==false;checkbox.dataset.layoutKey='visible';visible.append(checkbox,element('span','','显示此模块'));host.append(visible);
    if(widget.type==='text'||widget.type==='qr'){
      const key=widget.type==='text'?'text':'value',wrap=element('label','layout-content-field',widget.type==='text'?'显示文字':'二维码内容'),input=document.createElement('textarea');
      input.rows=widget.type==='text'?3:2;input.maxLength=widget.type==='text'?1000:2048;input.value=widget.settings?.[key]||'';input.dataset.layoutKey='content';input.placeholder=widget.type==='text'?'输入要显示的内容':'输入网址或可扫描文本';wrap.append(input);host.append(wrap);
    }
    if(widget.type==='image'){
      const wrap=element('label','layout-image-field','图片资源'),select=document.createElement('select');select.dataset.layoutKey='content';select.append(new Option(layoutImageAssets.length?'选择已上传图片':'暂无可用图片', ''));
      for(const asset of layoutImageAssets)select.append(new Option(`${asset.filename} · ${(Number(asset.bytes||0)/1048576).toFixed(1)} MB`,asset.url));
      select.value=widget.settings?.url||'';wrap.append(select);
      const asset=layoutImageAssets.find(item=>item.url===select.value);if(asset){const preview=document.createElement('img');preview.className='layout-image-choice-preview';preview.src=asset.url;preview.alt=asset.filename;preview.loading='lazy';wrap.append(preview);}
      if(!layoutImageAssets.length){const link=element('button','text-button','打开媒体库上传图片');link.type='button';link.addEventListener('click',()=>setView('media'));wrap.append(link);}
      host.append(wrap);
    }
    if(widget.type==='weather'){field('纬度','latitude',widget.settings?.latitude??'','number');field('经度','longitude',widget.settings?.longitude??'','number');host.append(element('p','muted-inline','使用学校所在地坐标获取真实天气；坐标未设置前，此组件不会显示。'));}
    const style=widget.style_config||{};field('背景颜色','background',style.background||'#242424','color');field('文字颜色','color',style.color||'#F2F2F2','color');field('字号 (px)','font_size',style.font_size||24,'number');field('对齐','align',style.align||'left','text');
    const backdrop=element('label','layout-check-label'),backdropInput=document.createElement('input');backdropInput.type='checkbox';backdropInput.checked=style.show_background!==false;backdropInput.dataset.layoutKey='show_background';backdrop.append(backdropInput,element('span','','显示模块底色'));host.append(backdrop);
    const actions=element('div','layout-inspector-actions');const lock=teachingAction(widget.locked?'解锁':'锁定',()=>{rememberLayout();widget.locked=!widget.locked;renderLayoutWidgetList();},widget.locked?'unlock':'lock');const front=teachingAction('置顶',()=>{rememberLayout();widget.z_index=Math.max(0,...layoutWidgets.map(item=>Number(item.z_index)||0))+1;renderLayoutWidgetList();},'bring-to-front');const back=teachingAction('置底',()=>{rememberLayout();widget.z_index=Math.min(0,...layoutWidgets.map(item=>Number(item.z_index)||0))-1;renderLayoutWidgetList();},'send-to-back');const copy=teachingAction('复制',()=>{rememberLayout();const next=structuredClone(widget);next.id=`w_${crypto.randomUUID().replaceAll('-','')}`;next.x=Math.min(100-next.w,Number(next.x)+3);next.y=Math.min(100-next.h,Number(next.y)+3);next.z_index=Math.max(0,...layoutWidgets.map(item=>Number(item.z_index)||0))+1;layoutWidgets.push(next);layoutSelectedIds=new Set([next.id]);renderLayoutWidgetList();},'copy');const remove=teachingAction('删除',()=>{rememberLayout();layoutWidgets=layoutWidgets.filter(item=>!layoutSelectedIds.has(item.id));layoutSelectedIds.clear();renderLayoutWidgetList();},'trash-2');actions.append(lock,front,back,copy,remove);host.append(actions);
    host.onchange=event=>{const input=event.target.closest('[data-layout-key]');if(!input)return;rememberLayout();const key=input.dataset.layoutKey;if(key==='visible')widget.visible=input.checked;else if(key==='show_background')widget.style_config={...widget.style_config,show_background:input.checked};else if(key==='history_auto_play')widget.settings={...widget.settings,auto_play:input.checked,rotate_interval_seconds:Math.max(5,Math.min(3600,Number(widget.settings?.rotate_interval_seconds)||30))};else if(key==='history_rotate_interval'){const value=Number(input.value);if(!Number.isFinite(value)||value<5||value>3600){toast('轮播间隔需为 5 至 3600 秒。','error');return;}widget.settings={...widget.settings,rotate_interval_seconds:Math.round(value)};}else if(['x','y','w','h','font_size','latitude','longitude'].includes(key)){if(['latitude','longitude'].includes(key)&&input.value.trim()===''){widget.settings={...widget.settings,[key]:''};renderLayoutWidgetList();return;}const value=Number(input.value);if(!Number.isFinite(value)){toast('请输入有效数字。','error');return;}if(['x','y'].includes(key))widget[key]=Math.max(0,Math.min(97,value));else if(key==='w')widget.w=Math.max(3,Math.min(100-widget.x,value));else if(key==='h')widget.h=Math.max(3,Math.min(100-widget.y,value));else if(key==='font_size'){widget.style_config={...style,font_size:Math.max(12,Math.min(96,value))};}else widget.settings={...widget.settings,[key]:value};}
      else if(key==='title')widget.title=input.value.slice(0,80);else if(key==='resize_mode')widget.resize_mode=input.value;else if(key==='course_view')widget.settings={...widget.settings,view:input.value};else if(['background','color','align'].includes(key))widget.style_config={...widget.style_config,[key]:input.value};else if(key==='content'){const field=widget.type==='text'?'text':widget.type==='qr'?'value':'url';widget.settings={...widget.settings,[field]:input.value};}
      renderLayoutWidgetList();};
    host.oninput=event=>{const input=event.target.closest('textarea[data-layout-key="content"]');if(!input)return;const key=widget.type==='text'?'text':'value';widget.settings={...widget.settings,[key]:input.value.slice(0,widget.type==='text'?1000:2048)};layoutDraftTouched=true;updateLayoutCollisionStatus();queueLayoutPreviewUpdate();};
  }
  function renderLayoutWidgetList(){
    const host=$('#layout-widget-list'),preview=$('#layout-preview');host.replaceChildren();preview.replaceChildren();
    preview.style.aspectRatio=String($('#layout-aspect').value||'16:9').replace(':',' / ');preview.classList.toggle('is-grid',true);
    for(const widget of [...layoutWidgets].sort((a,b)=>(Number(a.z_index)||0)-(Number(b.z_index)||0))){
      const item=layoutGeometry(widget),cell=element('div',`layout-canvas-widget${layoutSelectedIds.has(item.id)?' is-selected':''}${item.locked?' is-locked':''}`);cell.dataset.widgetId=item.id;cell.style.left=`${item.x}%`;cell.style.top=`${item.y}%`;cell.style.width=`${item.w}%`;cell.style.height=`${item.h}%`;cell.style.zIndex=String(item.z_index||0);cell.style.background=item.style_config?.show_background===false?'transparent':(item.style_config?.background||'#242424e8');cell.style.color=item.style_config?.color||'#F2F2F2';cell.style.textAlign=item.style_config?.align||'left';cell.style.fontSize=`clamp(9px,${Math.max(10,Number(item.style_config?.font_size)||24)/900*100}cqw,28px)`;
      const title=element('strong','layout-widget-title',item.title||layoutWidgetMeta[item.type]?.[0]||item.type);cell.append(title);let subtitle=item.type==='text'?item.settings?.text:item.type==='qr'?item.settings?.value:item.type==='image'?'图片资源':layoutWidgetMeta[item.type]?.[0];if(subtitle)cell.append(element('small','layout-widget-subtitle',String(subtitle).slice(0,70)));
      const handle=document.createElement('button');handle.type='button';handle.className='layout-widget-resize';handle.setAttribute('aria-label','调整模块尺寸');cell.append(handle);preview.append(cell);
      const row=element('div',`layout-layer-row${layoutSelectedIds.has(item.id)?' is-selected':''}${item.visible===false?' is-hidden':''}`);const select=element('button','layout-layer-select');select.type='button';select.title='选中模块';select.append(icon(layoutWidgetMeta[item.type]?.[1]||'layout-grid'),element('span','',item.title||layoutWidgetMeta[item.type]?.[0]||item.type));select.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey){layoutSelectedIds.has(item.id)?layoutSelectedIds.delete(item.id):layoutSelectedIds.add(item.id);}else layoutSelectedIds=new Set([item.id]);renderLayoutWidgetList();});const visibility=teachingAction(item.visible===false?'显示':'隐藏',()=>{rememberLayout();item.visible=item.visible===false;renderLayoutWidgetList();},item.visible===false?'eye':'eye-off');const remove=teachingAction('删除',()=>{rememberLayout();layoutWidgets=layoutWidgets.filter(w=>w.id!==item.id);layoutSelectedIds.delete(item.id);renderLayoutWidgetList();},'trash-2');row.append(select,visibility,remove);host.append(row);
    }
    updateLayoutInspector();updateLayoutHistoryButtons();updateLayoutCollisionStatus();queueLayoutPreviewUpdate();
    preview.onpointerdown=event=>{
      const cell=event.target.closest('.layout-canvas-widget');if(!cell)return;const widget=layoutWidgets.find(item=>item.id===cell.dataset.widgetId);if(!widget)return;
      if(event.ctrlKey||event.metaKey){layoutSelectedIds.has(widget.id)?layoutSelectedIds.delete(widget.id):layoutSelectedIds.add(widget.id);renderLayoutWidgetList();return;}
      if(!layoutSelectedIds.has(widget.id))layoutSelectedIds=new Set([widget.id]);renderLayoutWidgetList();
      if(widget.locked)return;const resize=Boolean(event.target.closest('.layout-widget-resize'));if(resize&&layoutSelectedIds.size>1)return;
      event.preventDefault();const rect=preview.getBoundingClientRect(),startX=event.clientX,startY=event.clientY,before=cloneLayoutWidgets();
      const selected=[...layoutSelectedIds].map(id=>layoutWidgets.find(item=>item.id===id)).filter(item=>item&&!item.locked);const positions=selected.map(item=>({id:item.id,x:Number(item.x),y:Number(item.y),w:Number(item.w),h:Number(item.h)}));
      const onMove=move=>{if(move.pointerId!==event.pointerId)return;const dx=(move.clientX-startX)/rect.width*100,dy=(move.clientY-startY)/rect.height*100;
        if(resize){const base=positions[0];const w=Math.max(3,Math.min(100-base.x,base.w+dx)),h=Math.max(3,Math.min(100-base.y,base.h+dy));cell.style.width=`${w}%`;cell.style.height=`${h}%`;cell.dataset.nextW=String(w);cell.dataset.nextH=String(h);}
        else{const minDx=Math.max(...positions.map(p=>-p.x)),maxDx=Math.min(...positions.map(p=>100-p.x-p.w)),minDy=Math.max(...positions.map(p=>-p.y)),maxDy=Math.min(...positions.map(p=>100-p.y-p.h)),moveX=Math.max(minDx,Math.min(maxDx,dx)),moveY=Math.max(minDy,Math.min(maxDy,dy));for(const p of positions){const block=preview.querySelector(`[data-widget-id="${CSS.escape(p.id)}"]`);if(block){block.style.left=`${p.x+moveX}%`;block.style.top=`${p.y+moveY}%`;block.dataset.nextX=String(p.x+moveX);block.dataset.nextY=String(p.y+moveY);}}}
      };
      const onUp=up=>{if(up.pointerId!==event.pointerId)return;document.removeEventListener('pointermove',onMove);document.removeEventListener('pointerup',onUp);document.removeEventListener('pointercancel',onUp);for(const p of positions){const block=preview.querySelector(`[data-widget-id="${CSS.escape(p.id)}"]`),target=layoutWidgets.find(item=>item.id===p.id);if(!block||!target)continue;if(resize){target.w=Number(block.dataset.nextW||p.w);target.h=Number(block.dataset.nextH||p.h);}else{target.x=Number(block.dataset.nextX??p.x);target.y=Number(block.dataset.nextY??p.y);}}if(JSON.stringify(before)!==JSON.stringify(layoutWidgets)){layoutUndoStack.push(before);if(layoutUndoStack.length>40)layoutUndoStack.shift();layoutRedoStack=[];layoutDraftTouched=true;}renderLayoutWidgetList();};
      document.addEventListener('pointermove',onMove);document.addEventListener('pointerup',onUp);document.addEventListener('pointercancel',onUp);
    };
  }
  async function loadInformationLayouts(){
    const list=$('#layout-list');if(!list)return;list.replaceChildren();
    try{
      const [layouts,devices,assets,currentState]=await Promise.all([
        api('/api/admin/information-layouts'),api('/api/admin/devices'),
        api('/api/admin/media').catch(()=>[]),api('/api/admin/display/settings').catch(()=>null)
      ]);layoutDeviceRows=devices||[];layoutImageAssets=(assets||[]).filter(item=>item.kind==='image'&&/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(String(item.url||'')));
      const target=$('#layout-target-terminal'),multiple=$('#layout-target-devices');target.replaceChildren(new Option('布局模板（不绑定设备）',''));multiple.replaceChildren();
      for(const device of layoutDeviceRows){const state=device.online_state==='online'?'在线':device.online_state==='unstable'?'连接不稳定':'离线';const label=`${device.terminal_name||'教室大屏'} · ${state}`;target.append(new Option(label,device.terminal_id));multiple.append(new Option(label,device.terminal_id));}
      $('#layout-module-library').replaceChildren();const library=element('div','layout-library-grid');for(const [type,[name,iconName]] of Object.entries(layoutWidgetMeta)){const button=element('button');button.type='button';button.dataset.widgetType=type;button.setAttribute('aria-pressed',String(type===layoutSelectedType));button.append(icon(iconName),element('span','',name));button.addEventListener('click',()=>{layoutSelectedType=type;library.querySelectorAll('button').forEach(item=>{const selected=item===button;item.classList.toggle('is-selected',selected);item.setAttribute('aria-pressed',String(selected));});});library.append(button);}$('#layout-module-library').append(library);
      for(const layout of layouts){list.append(teachingRow({title:layout.name,detail:`${layout.widgets.length} 个模块 · ${layout.active?'默认布局':'布局模板'}`,status:layout.active?{text:'默认',live:true}:null,actions:[teachingAction('编辑',()=>{layoutEditingId=String(layout.id);$('#layout-name').value=layout.name;layoutWidgets=layout.widgets.map(layoutGeometry);layoutSelectedIds.clear();layoutUndoStack=[];layoutRedoStack=[];layoutDraftTouched=false;renderLayoutWidgetList();$('#layout-preview').scrollIntoView({behavior:'smooth',block:'center'});},'pencil'),teachingAction('应用',async()=>{try{await applyInformationLayout(layout);toast('已提交布局应用，正在等待大屏确认。','info');}catch(error){toast(error.message,'error');}},'monitor-play'),teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除布局模板“${layout.name}”？`,{confirmText:'删除',danger:true}))return;try{await api(`/api/admin/information-layouts/${layout.id}`,{method:'DELETE'});await loadInformationLayouts();toast('布局模板已删除。');}catch(error){toast(error.message,'error');}},'trash-2')]}));}
      if(!layoutWidgets.length){
        const config=currentState?.settings?.information_layout_config;
        const active=layouts.find(item=>item.active);
        const source=config?.widgets?.length?config.widgets:active?.widgets;
        if(source?.length){layoutWidgets=source.map(layoutGeometry);$('#layout-name').value=config?.name||active?.name||'当前布局';layoutEditingId='';layoutSelectedIds.clear();layoutDraftTouched=false;}
      }
      renderLayoutWidgetList();
      setLayoutWorkspace($('[data-layout-workspace].is-active')?.dataset.layoutWorkspace||'edit');
    }catch(error){list.replaceChildren(errorRow(error.message,loadInformationLayouts));}
  }
  async function saveInformationLayout(){
    const name=$('#layout-name').value.trim();if(!name)throw new Error('请先填写布局名称。');
    for(const widget of layoutWidgets.filter(item=>item.visible!==false)){
      const geometryIssues=layoutGeometryIssues(widget);if(geometryIssues.length)throw new Error(`“${widget.title||layoutWidgetMeta[widget.type]?.[0]||'模块'}”${geometryIssues.join('；')}。请在画布边界内调整，且宽高至少为 3%。`);
      if(widget.type==='image'&&!/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(String(widget.settings?.url||'')))throw new Error(`“${widget.title||'图片'}”尚未选择已上传的图片。`);
      if(widget.type==='qr'&&!String(widget.settings?.value||'').trim())throw new Error(`“${widget.title||'二维码'}”需要输入网址或文本。`);
      if(widget.type==='weather'){
        const lat=String(widget.settings?.latitude??'').trim(),lon=String(widget.settings?.longitude??'').trim();
        if(!lat||!lon)throw new Error(`“${widget.title||'天气'}”需要填写学校所在地的纬度和经度。`);
        if(!Number.isFinite(Number(lat))||Number(lat)<-90||Number(lat)>90||!Number.isFinite(Number(lon))||Number(lon)<-180||Number(lon)>180)throw new Error(`“${widget.title||'天气'}”的坐标超出有效范围。`);
      }
    }
    const body={name,preset:'custom',widgets:layoutWidgets.map(layoutGeometry)};
    const id=layoutEditingId,layout=await api(id?`/api/admin/information-layouts/${id}`:'/api/admin/information-layouts',{method:id?'PUT':'POST',body});layoutEditingId=String(layout.id);layoutDraftTouched=false;await loadInformationLayouts();toast('布局模板已保存到服务端。');return layout;
  }
  async function applyInformationLayout(layout=null){
    if(!layout)layout=await saveInformationLayout();
    const multi=[...$('#layout-target-devices').selectedOptions].map(option=>option.value),single=$('#layout-target-terminal').value;
    if(multi.length){const names=layoutDeviceRows.filter(device=>multi.includes(device.terminal_id)).map(device=>device.terminal_name||'教室大屏');if(!await window.ClassNoteUI.confirm(`将“${layout.name}”布局分别复制到 ${multi.length} 台大屏：${names.join('、')}。设备会获得独立副本。`,{title:'批量应用布局',confirmText:'应用'}))return;
      const result=await api('/api/admin/information-layouts/apply',{method:'POST',body:{layout_id:Number(layout.id),terminal_ids:multi}});const offline=result.devices.filter(item=>item.status==='OFFLINE').length;toast(`配置已保存至 ${result.devices.length} 台设备；${offline?`${offline} 台离线，待上线后应用。`:'在线设备等待终端确认。'}`,'info');return result;}
    if(single){const result=await api(`/api/admin/information-layouts/${layout.id}/activate`,{method:'PUT',headers:{'X-ClassNote-Target-Terminal':single},body:{}});toast('布局配置已提交所选大屏，等待终端确认。','info');return result;}
    const result=await api(`/api/admin/information-layouts/${layout.id}/activate`,{method:'PUT',body:{}});toast('默认布局已提交，等待终端确认。','info');return result;
  }
  function setLayoutHistory(action){if(action==='undo'&&layoutUndoStack.length){layoutRedoStack.push(cloneLayoutWidgets());layoutWidgets=layoutUndoStack.pop();layoutDraftTouched=true;renderLayoutWidgetList();}else if(action==='redo'&&layoutRedoStack.length){layoutUndoStack.push(cloneLayoutWidgets());layoutWidgets=layoutRedoStack.pop();layoutDraftTouched=true;renderLayoutWidgetList();}updateLayoutHistoryButtons();}
  async function loadDisplayPlans(){
    const host=$('#plan-list');if(!host)return;host.replaceChildren();
    try{const plans=await api('/api/admin/display-plans');for(const plan of plans){const days=plan.plan_date||plan.weekdays.map(day=>weekdayNames[day]).join('、');
      const actions=[teachingAction('编辑',()=>{const form=$('#plan-form');form.elements.id.value=plan.id;form.elements.name.value=plan.name;form.elements.plan_date.value=plan.plan_date||'';form.elements.start_time.value=plan.start_time;form.elements.end_time.value=plan.end_time;form.elements.priority.value=String(plan.priority);form.elements.mode.value=plan.settings.mode||'standard';form.elements.enabled.checked=plan.enabled;form.querySelectorAll('.weekday-options input').forEach(input=>input.checked=plan.weekdays.includes(Number(input.value)));form.scrollIntoView({behavior:'smooth',block:'start'});},'pencil')];
      actions.push(teachingAction(plan.enabled?'暂停':'启用',async()=>{try{await api(`/api/admin/display-plans/${plan.id}`,{method:'PUT',body:{...plan,enabled:!plan.enabled}});await loadDisplayPlans();toast('展示计划已更新。');}catch(error){toast(error.message,'error');}},plan.enabled?'pause':'play'));
      actions.push(teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除“${plan.name}”计划？`))return;try{await api(`/api/admin/display-plans/${plan.id}`,{method:'DELETE'});await loadDisplayPlans();toast('计划已删除。');}catch(error){toast(error.message,'error');}},'trash-2'));
      host.append(teachingRow({title:plan.name,detail:`${days} · ${plan.start_time}–${plan.end_time} · ${plan.settings.mode}`,status:{text:plan.enabled?'启用':'暂停',live:plan.enabled},actions}));
    }}catch(error){host.replaceChildren(errorRow(error.message,loadDisplayPlans));}
  }
  async function loadDisplayScenarios(){const host=$('#scenario-list');if(!host)return;host.replaceChildren();try{const rows=await api('/api/admin/display-scenarios');for(const item of rows){host.append(teachingRow({title:item.name,detail:`${item.settings.mode} · ${item.settings.theme||'暗色'}`,actions:[teachingAction('应用',async()=>{try{await api(`/api/admin/display-scenarios/${item.id}/apply`,{method:'PUT',body:{}});toast('场景已提交，等待大屏确认。','info');}catch(error){toast(error.message,'error');}},'play'),teachingAction('编辑',()=>{const form=$('#scenario-form');form.elements.id.value=item.id;form.elements.name.value=item.name;form.elements.mode.value=item.settings.mode||'standard';form.elements.theme.value=item.settings.theme||'dark';},'pencil'),teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除场景“${item.name}”？`))return;try{await api(`/api/admin/display-scenarios/${item.id}`,{method:'DELETE'});await loadDisplayScenarios();toast('场景已删除。');}catch(error){toast(error.message,'error');}},'trash-2')]}));}}catch(error){host.replaceChildren(errorRow(error.message,loadDisplayScenarios));}}
  async function loadMediaLibrary(){
    const host=$('#media-list'),queueHost=$('#media-queue-list');if(!host||!queueHost)return;
    host.replaceChildren(element('p','media-empty','正在读取媒体资源…'));
    queueHost.replaceChildren(element('p','media-empty','正在读取展示队列…'));
    try{
      const [assets,queue,collections,playlists,trash]=await Promise.all([
        api('/api/admin/media'),api('/api/admin/media/queue'),api('/api/admin/media/collections'),api('/api/admin/media/playlists'),api('/api/admin/media/trash')
      ]);
      mediaAssets=Array.isArray(assets)?assets:[];mediaQueue=Array.isArray(queue)?queue:[];
      mediaCollections=Array.isArray(collections)?collections:[];mediaPlaylists=Array.isArray(playlists)?playlists:[];mediaTrash=Array.isArray(trash)?trash:[];
      const target=$('#media-target-label'),controllerTarget=$('#media-controller-target');
      if(target||controllerTarget){const device=classDevices.find(row=>row.terminal_id===activeDisplayTerminalId);const online=device?.online_state==='online';const label=device?`投放目标：${device.terminal_name||'教室大屏'} · ${online?'在线':device.online_state==='unstable'?'连接不稳定':'离线'}`:'投放目标：未选择';if(target)target.textContent=label;if(controllerTarget)controllerTarget.textContent=label;}
      const mode=$('#media-playback-mode');if(mode&&mediaQueue[0]?.playback_mode)mode.value=mediaQueue[0].playback_mode;
      renderMediaResources();renderMediaAdminQueue();renderMediaCollections();renderMediaPlaylists();renderMediaTrash();
    }catch(error){
      host.replaceChildren(errorRow(error.message,loadMediaLibrary));
      queueHost.replaceChildren(errorRow(error.message,loadMediaLibrary));
    }
  }
  function mediaBytes(value){const bytes=Math.max(0,Number(value)||0);return bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:bytes>=1024?`${(bytes/1024).toFixed(0)} KB`:`${bytes} B`;}
  function mediaUrl(item){return item?.url||`/api/media/${item?.kind||'image'}/${item?.media_id||item?.id||''}`;}
  function visibleMediaAssets(){
    const query=$('#media-resource-search')?.value.trim().toLocaleLowerCase()||'';
    const kind=$('#media-resource-kind')?.value||'all',sort=$('#media-resource-sort')?.value||'recent';
    const rows=mediaAssets.filter(item=>(kind==='all'||item.kind===kind)&&(!query||item.filename.toLocaleLowerCase().includes(query)));
    rows.sort((a,b)=>sort==='name'?a.filename.localeCompare(b.filename,'zh-CN'):sort==='size'?Number(b.bytes)-Number(a.bytes):sort==='oldest'?String(a.created_at).localeCompare(String(b.created_at)):sort==='used'?String(b.last_used_at||'').localeCompare(String(a.last_used_at||''))||String(b.created_at).localeCompare(String(a.created_at)):String(b.created_at).localeCompare(String(a.created_at)));
    return rows;
  }
  async function renameMediaAsset(item){
    const filename=await window.ClassNoteUI.prompt('资源名称：',item.filename,{title:'重命名媒体资源',placeholder:'文件名称',required:true});
    if(filename===null||!filename.trim()||filename.trim()===item.filename)return;
    try{await api(`/api/admin/media/${item.id}`,{method:'PUT',body:{filename:filename.trim()}});await loadMediaLibrary();toast('资源名称已保存。','success');}
    catch(error){toast(error.message,'error');}
  }
  async function moveMediaToTrash(item){
    if(!await window.ClassNoteUI.confirm(`将“${item.filename}”移入媒体回收站？文件会暂时保留，可恢复。`,{title:'移入回收站',confirmText:'移入回收站'}))return;
    try{await api(`/api/admin/media/${item.id}`,{method:'DELETE'});await loadMediaLibrary();toast('资源已移入回收站；私有文件仍保留，可恢复。','success');}
    catch(error){toast(error.message,'error');}
  }
  function renderMediaResources(){
    const host=$('#media-list');if(!host)return;host.replaceChildren();const rows=visibleMediaAssets();
    const count=$('#media-resource-count');if(count)count.textContent=`${rows.length} / ${mediaAssets.length} 项`;
    for(const item of rows){
      const card=element('article','media-resource-card');const preview=element('button','media-resource-preview');preview.type='button';preview.setAttribute('aria-label',`预览${item.filename}`);preview.addEventListener('click',()=>openMediaPreview(item,rows));
      if(item.kind==='image'){const image=document.createElement('img');image.src=mediaUrl(item);image.alt='';image.loading='lazy';image.decoding='async';preview.append(image);}
      else{preview.append(icon(item.kind==='video'?'circle-play':'file-text'));}
      const kind=element('span','media-resource-kind',item.kind.toUpperCase());preview.append(kind);
      const copy=element('div','media-resource-copy');copy.append(element('strong','',item.filename),element('small','',`${mediaBytes(item.bytes)} · ${new Date(item.created_at).toLocaleDateString('zh-CN')}`));
      const actions=element('div','media-resource-actions');
      actions.append(teachingAction('预览',()=>openMediaPreview(item,rows),'eye'));
      const isQueued=mediaQueue.some(row=>row.media_id===item.id);
      actions.append(teachingAction(isQueued?'已在队列':'加入队列',()=>{if(!isQueued){mediaQueue.push({media_id:item.id,kind:item.kind,filename:item.filename,duration_seconds:item.kind==='image'?12:30,fit:'contain',playback_mode:$('#media-playback-mode')?.value||'loop',video_end_behavior:'next'});renderMediaAdminQueue();}else toast('该资源已经在默认队列中。','info');},isQueued?'check':'list-plus'));
      actions.append(teachingAction('重命名',()=>void renameMediaAsset(item),'pencil'));
      actions.append(teachingAction('移入回收站',()=>void moveMediaToTrash(item),'trash-2'));
      card.append(preview,copy,actions);host.append(card);
    }
    if(!rows.length)host.append(element('p','media-empty',mediaAssets.length?'没有符合筛选条件的资源。':'还没有媒体资源。'));
  }
  function mediaAssetSelect(){
    const select=document.createElement('select');select.multiple=true;select.size=Math.min(6,Math.max(3,mediaAssets.length));select.className='media-asset-multi-select';select.setAttribute('aria-label','选择要添加的媒体资源，可多选');
    for(const asset of mediaAssets)select.add(new Option(`${asset.filename} · ${asset.kind.toUpperCase()}`,asset.id));
    return select;
  }
  function renderMediaAdminQueue(){
    const host=$('#media-queue-list');if(!host)return;host.replaceChildren();let visible=0;
    for(const [index,item]of mediaQueue.entries()){
      const asset=mediaAssets.find(row=>row.id===item.media_id);if(!asset)continue;visible++;
      const row=element('article','media-detail-resource media-queue-row');row.append(icon(asset.kind==='image'?'image':'file'),element('strong','',asset.filename));
      const duration=document.createElement('input');duration.type='number';duration.min='3';duration.max='3600';duration.value=String(Number(item.duration_seconds)|| (asset.kind==='image'?12:30));duration.title='图片停留时间（秒）';duration.setAttribute('aria-label',`${asset.filename}停留时间`);duration.addEventListener('change',()=>{item.duration_seconds=Math.max(3,Math.min(3600,Math.trunc(Number(duration.value)||12)));});row.append(duration);
      const fit=document.createElement('select');fit.setAttribute('aria-label',`${asset.filename}适配方式`);fit.add(new Option('完整显示','contain'));fit.add(new Option('填充画面','cover'));fit.value=item.fit==='cover'?'cover':'contain';fit.addEventListener('change',()=>item.fit=fit.value);row.append(fit);
      const actions=element('span','teaching-row-actions');actions.append(teachingAction('上移',()=>{if(index>0){[mediaQueue[index-1],mediaQueue[index]]=[mediaQueue[index],mediaQueue[index-1]];renderMediaAdminQueue();}},'chevron-up'),teachingAction('下移',()=>{if(index<mediaQueue.length-1){[mediaQueue[index+1],mediaQueue[index]]=[mediaQueue[index],mediaQueue[index+1]];renderMediaAdminQueue();}},'chevron-down'),teachingAction('移除',()=>{mediaQueue.splice(index,1);renderMediaAdminQueue();},'x'));row.append(actions);host.append(row);
    }
    if(!visible)host.append(element('p','media-empty',mediaQueue.length?'队列中的部分资源已不可用。':'展示队列为空。'));
  }
  function renderMediaCollections(){
    const host=$('#media-collection-list');if(!host)return;host.replaceChildren();
    for(const collection of mediaCollections){
      const card=element('button','media-collection-card');card.type='button';card.classList.toggle('is-selected',collection.id===mediaCollectionId);card.append(icon('images'),element('span','media-collection-card-copy'));
      card.lastElementChild.append(element('strong','',collection.name),element('small','',`${collection.item_count||0} 项资源`));card.append(icon('chevron-right'));card.addEventListener('click',()=>{mediaCollectionId=collection.id;renderMediaCollections();renderMediaCollectionDetail();});host.append(card);
    }
    if(!mediaCollections.length)host.append(element('p','media-empty','还没有媒体合集。创建合集后可将图片、视频和 PDF 统一整理。'));
    renderMediaCollectionDetail();
  }
  function renderMediaCollectionDetail(){
    const host=$('#media-collection-detail');if(!host)return;const collection=mediaCollections.find(item=>item.id===mediaCollectionId);host.replaceChildren();host.hidden=!collection;if(!collection)return;
    const top=element('div','media-detail-toolbar');top.append(element('h4','',collection.name),teachingAction('重命名',async()=>{const name=await window.ClassNoteUI.prompt('合集名称：',collection.name,{title:'编辑合集名称',required:true});if(name===null||!name.trim())return;try{await api(`/api/admin/media/collections/${collection.id}`,{method:'PUT',body:{name:name.trim()}});await loadMediaLibrary();toast('合集已更新。','success');}catch(error){toast(error.message,'error');}},'pencil'),teachingAction('转为播放列表',async()=>{const name=await window.ClassNoteUI.prompt('播放列表名称：',`${collection.name} 播放列表`,{title:'从合集创建播放列表',required:true});if(name===null)return;try{await api(`/api/admin/media/collections/${collection.id}/to-playlist`,{method:'POST',body:{name:name.trim()}});await loadMediaLibrary();toast('已从合集建立播放列表，原资源没有复制。','success');}catch(error){toast(error.message,'error');}},'list-plus'),teachingAction('删除合集',async()=>{if(!await window.ClassNoteUI.confirm(`删除合集“${collection.name}”？其中媒体资源会保留。`,{title:'删除合集',confirmText:'删除合集'}))return;try{await api(`/api/admin/media/collections/${collection.id}`,{method:'DELETE'});mediaCollectionId='';await loadMediaLibrary();toast('合集已删除，原始媒体保留。','success');}catch(error){toast(error.message,'error');}},'trash-2'));
    host.append(top);
    const addRow=element('div','media-detail-toolbar');const select=mediaAssetSelect();const add=element('button','button button-secondary','批量添加资源');add.type='button';add.append(icon('plus'));add.addEventListener('click',async()=>{const ids=new Set((collection.items||[]).map(item=>item.media_id));const selected=[...select.selectedOptions].map(option=>option.value).filter(Boolean);if(!selected.length){toast('先选择要加入合集的资源。','info');return;}selected.forEach(id=>ids.add(id));try{await api(`/api/admin/media/collections/${collection.id}`,{method:'PUT',body:{items:[...ids]}});await loadMediaLibrary();toast(`已将 ${selected.length} 项资源加入合集。`,'success');}catch(error){toast(error.message,'error');}});addRow.append(select,add);host.append(addRow);
    for(const [index,item]of (collection.items||[]).entries()){
      const asset=mediaAssets.find(row=>row.id===item.media_id);if(!asset)continue;const row=element('div','media-detail-resource');row.append(icon(asset.kind==='image'?'image':asset.kind==='video'?'circle-play':'file-text'),element('strong','',asset.filename));
      const actions=element('span','teaching-row-actions');actions.append(teachingAction('预览',()=>openMediaPreview(asset,collection.items.map(entry=>mediaAssets.find(row=>row.id===entry.media_id)).filter(Boolean)),'eye'),teachingAction('上移',async()=>{if(!index)return;const items=collection.items.map(entry=>entry.media_id);[items[index-1],items[index]]=[items[index],items[index-1]];try{await api(`/api/admin/media/collections/${collection.id}`,{method:'PUT',body:{items}});await loadMediaLibrary();}catch(error){toast(error.message,'error');}},'chevron-up'),teachingAction('下移',async()=>{if(index>=collection.items.length-1)return;const items=collection.items.map(entry=>entry.media_id);[items[index+1],items[index]]=[items[index],items[index+1]];try{await api(`/api/admin/media/collections/${collection.id}`,{method:'PUT',body:{items}});await loadMediaLibrary();}catch(error){toast(error.message,'error');}},'chevron-down'),teachingAction('移除',async()=>{const items=collection.items.map(entry=>entry.media_id).filter(id=>id!==asset.id);try{await api(`/api/admin/media/collections/${collection.id}`,{method:'PUT',body:{items}});await loadMediaLibrary();}catch(error){toast(error.message,'error');}},'x'));row.append(actions);host.append(row);
    }
  }
  function renderMediaPlaylists(){
    const host=$('#media-playlist-list');if(!host)return;host.replaceChildren();
    for(const playlist of mediaPlaylists){const card=element('button','media-playlist-card');card.type='button';card.classList.toggle('is-selected',playlist.id===mediaPlaylistId);card.append(icon('list-video'),element('span','media-playlist-card-copy'));card.lastElementChild.append(element('strong','',playlist.name),element('small','',`${playlist.item_count||0} 项 · ${playlist.playback_mode||'手动'}`));card.append(icon('chevron-right'));card.addEventListener('click',()=>{mediaPlaylistId=playlist.id;renderMediaPlaylists();renderMediaPlaylistDetail();});host.append(card);}
    if(!mediaPlaylists.length)host.append(element('p','media-empty','还没有播放列表。播放列表保存媒体顺序和播放规则，可独立投放到指定大屏。'));
    renderMediaPlaylistDetail();
  }
  function renderMediaPlaylistDetail(){
    const host=$('#media-playlist-detail');if(!host)return;const playlist=mediaPlaylists.find(item=>item.id===mediaPlaylistId);host.replaceChildren();host.hidden=!playlist;if(!playlist)return;
    const top=element('div','media-detail-toolbar');top.append(element('h4','',playlist.name),teachingAction('重命名',async()=>{const name=await window.ClassNoteUI.prompt('播放列表名称：',playlist.name,{title:'编辑播放列表',required:true});if(name===null||!name.trim())return;playlist.name=name.trim();await saveMediaPlaylist(playlist);},'pencil'),teachingAction('复制',async()=>{const name=await window.ClassNoteUI.prompt('副本名称：',`${playlist.name} 副本`,{title:'复制播放列表',required:true});if(name===null||!name.trim())return;try{const copy=await api('/api/admin/media/playlists',{method:'POST',body:{name:name.trim(),playback_mode:playlist.playback_mode}});await api(`/api/admin/media/playlists/${copy.id}`,{method:'PUT',body:{name:name.trim(),playback_mode:playlist.playback_mode,items:playlist.items.map(item=>({media_id:item.media_id,duration_seconds:item.duration_seconds,fit:item.fit,pdf_auto_page_seconds:item.pdf_auto_page_seconds,video_end_behavior:item.video_end_behavior}))}});await loadMediaLibrary();mediaPlaylistId=copy.id;renderMediaPlaylists();toast('播放列表已复制。','success');}catch(error){toast(error.message,'error');}},'copy'),teachingAction('删除',async()=>{if(!await window.ClassNoteUI.confirm(`删除播放列表“${playlist.name}”？原始资源不会删除。`,{confirmText:'删除播放列表'}))return;try{await api(`/api/admin/media/playlists/${playlist.id}`,{method:'DELETE'});mediaPlaylistId='';await loadMediaLibrary();toast('播放列表已删除，资源保留。','success');}catch(error){toast(error.message,'error');}},'trash-2'));
    host.append(top);
    const rules=element('div','media-detail-toolbar');const mode=document.createElement('select');mode.setAttribute('aria-label','播放列表规则');for(const [label,value]of [['手动切换','manual'],['顺序播放','sequence'],['循环播放','loop'],['单项循环','single-loop'],['随机播放','shuffle'],['播放完成后停止','stop'],['结束后返回原模式','restore']])mode.add(new Option(label,value));mode.value=playlist.playback_mode||'manual';mode.addEventListener('change',()=>playlist.playback_mode=mode.value);rules.append(element('span','product-meta','默认播放规则'),mode);const select=mediaAssetSelect();const add=element('button','button button-secondary','批量添加资源');add.type='button';add.append(icon('plus'));add.addEventListener('click',()=>{const selected=[...select.selectedOptions].map(option=>option.value).filter(Boolean),existing=new Set((playlist.items||[]).map(item=>item.media_id)),added=[];for(const id of selected){if(existing.has(id))continue;const asset=mediaAssets.find(item=>item.id===id);if(!asset)continue;playlist.items.push({media_id:asset.id,kind:asset.kind,filename:asset.filename,duration_seconds:asset.kind==='image'?12:30,fit:'contain',video_end_behavior:'next'});existing.add(id);added.push(id);}if(!added.length){toast(selected.length?'所选资源已全部在列表中。':'先选择要加入播放列表的资源。','info');return;}renderMediaPlaylistDetail();toast(`已添加 ${added.length} 项资源，请保存播放列表。`,'success');});rules.append(select,add);host.append(rules);
    for(const [index,item]of (playlist.items||[]).entries()){
      const asset=mediaAssets.find(row=>row.id===item.media_id);if(!asset)continue;const row=element('div','media-detail-resource');row.append(icon(asset.kind==='image'?'image':asset.kind==='video'?'circle-play':'file-text'),element('strong','',asset.filename));
      const duration=document.createElement('input');duration.type='number';duration.min='3';duration.max='3600';duration.value=String(Number(item.duration_seconds)||12);duration.setAttribute('aria-label',`${asset.filename}显示秒数`);duration.addEventListener('change',()=>item.duration_seconds=Math.max(3,Math.min(3600,Math.trunc(Number(duration.value)||12))));row.append(duration);
      const fit=document.createElement('select');fit.setAttribute('aria-label',`${asset.filename}适配方式`);fit.add(new Option('完整显示','contain'));fit.add(new Option('填充画面','cover'));fit.value=item.fit==='cover'?'cover':'contain';fit.addEventListener('change',()=>item.fit=fit.value);row.append(fit);
      const actions=element('span','teaching-row-actions');actions.append(teachingAction('预览',()=>openMediaPreview(asset,playlist.items.map(entry=>mediaAssets.find(row=>row.id===entry.media_id)).filter(Boolean)),'eye'),teachingAction('上移',()=>{if(index>0){[playlist.items[index-1],playlist.items[index]]=[playlist.items[index],playlist.items[index-1]];renderMediaPlaylistDetail();}},'chevron-up'),teachingAction('下移',()=>{if(index<playlist.items.length-1){[playlist.items[index+1],playlist.items[index]]=[playlist.items[index],playlist.items[index+1]];renderMediaPlaylistDetail();}},'chevron-down'),teachingAction('移除',()=>{playlist.items.splice(index,1);renderMediaPlaylistDetail();},'x'));row.append(actions);host.append(row);
    }
    const save=element('button','button button-secondary','保存播放列表');save.type='button';save.append(icon('save'));save.addEventListener('click',()=>void saveMediaPlaylist(playlist));
    const preview=element('button','button button-secondary','本地预览');preview.type='button';preview.append(icon('eye'));preview.addEventListener('click',()=>{const firstItem=playlist.items?.[0],asset=mediaAssets.find(row=>row.id===firstItem?.media_id);if(asset)openMediaPreview(asset,playlist.items.map(entry=>mediaAssets.find(row=>row.id===entry.media_id)).filter(Boolean));else toast('请先向播放列表添加媒体资源。','info');});
    const apply=element('button','button button-secondary','仅应用播放配置');apply.type='button';apply.append(icon('settings-2'));apply.addEventListener('click',()=>void applyMediaPlaylist(playlist,false));
    const play=element('button','button button-primary','应用并在大屏播放');play.type='button';play.append(icon('monitor-play'));play.addEventListener('click',()=>void applyMediaPlaylist(playlist,true));
    const actions=element('div','media-queue-actions');actions.append(save,preview,apply,play);host.append(actions);
  }
  async function saveMediaPlaylist(playlist){try{await api(`/api/admin/media/playlists/${playlist.id}`,{method:'PUT',body:{name:playlist.name,playback_mode:playlist.playback_mode,items:(playlist.items||[]).map(item=>({media_id:item.media_id,duration_seconds:Number(item.duration_seconds)||12,fit:item.fit||'contain',pdf_auto_page_seconds:item.pdf_auto_page_seconds??null,video_end_behavior:item.video_end_behavior||'next'}))}});await loadMediaLibrary();toast('播放列表已保存；没有切换大屏。','success');}catch(error){toast(error.message,'error');}}
  async function applyMediaPlaylist(playlist,switchMode){
    if(!activeDisplayTerminalId){toast('先从终端选择器中选择目标大屏。','error');return;}
    if(!playlist.items?.length){toast('播放列表没有可应用的媒体。','error');return;}
    try{const result=await api(`/api/admin/media/playlists/${playlist.id}/apply`,{method:'POST',body:{switch_mode:switchMode}});toast(switchMode?'播放列表已发送，等待终端执行回执。':'播放配置已保存到所选大屏；当前模式未改变。',switchMode?'info':'success');if(result.command){void loadGlobalCommandTasks();void pollGlobalCommandTasks();}}
    catch(error){toast(error.message,'error');}
  }
  async function renderMediaTrash(){
    const host=$('#media-trash-list');if(!host)return;host.replaceChildren();
    for(const item of mediaTrash){host.append(teachingRow({title:item.filename,detail:`${item.kind.toUpperCase()} · ${mediaBytes(item.bytes)} · 删除于 ${new Date(item.deleted_at).toLocaleString('zh-CN')}`,actions:[
      teachingAction('恢复',async()=>{try{await api(`/api/admin/media/${item.id}/restore`,{method:'POST',body:{}});await loadMediaLibrary();toast('资源已恢复。','success');}catch(error){toast(error.message,'error');}},'rotate-ccw'),
      teachingAction('永久删除',async()=>{if(!await window.ClassNoteUI.confirm(`永久删除“${item.filename}”及其私有文件？此操作不可撤销。`,{title:'永久删除',confirmText:'永久删除'}))return;try{await api(`/api/admin/media/${item.id}/permanent`,{method:'DELETE'});await loadMediaLibrary();toast('媒体文件及记录已永久删除。','success');}catch(error){toast(error.message,'error');}},'trash-2')
    ]}));}
    if(!mediaTrash.length)host.append(element('p','media-empty','回收站为空。'));
  }
  function mediaPreviewBack(){preserveMediaPanelOnReturn=true;if(navigationReady&&internalHistoryDepth>0){window.history.back();return;}setView(mediaPreviewReturnView||'media',{force:true,recordHistory:false});}
  function openMediaPreview(item,items=[item]){
    const usable=items.filter(Boolean);mediaPreviewItems=usable.length?usable:[item];mediaPreviewIndex=Math.max(0,mediaPreviewItems.findIndex(row=>row.id===item.id));
    mediaPreviewItem=mediaPreviewItems[mediaPreviewIndex]||item;mediaPreviewPage=Math.max(1,Number(mediaPreviewItem.start_page)||1);mediaPreviewZoom=1;mediaPreviewRotation=0;
    void api(`/api/admin/media/${encodeURIComponent(mediaPreviewItem.id)}/use`,{method:'POST',body:{}}).then(result=>{mediaPreviewItem.last_used_at=result.last_used_at;mediaAssets=mediaAssets.map(asset=>asset.id===result.id?{...asset,last_used_at:result.last_used_at}:asset);if(currentView==='media'&&$('#media-resource-sort')?.value==='used')renderMediaResources();}).catch(error=>console.warn('Media preview usage time was not recorded.',error));
    mediaPreviewReturnView=currentView==='media-preview'?mediaPreviewReturnView:currentView;setView('media-preview',{force:true});renderMediaPreview();
  }
  function renderMediaPreview(){
    const item=mediaPreviewItems[mediaPreviewIndex]||mediaPreviewItem,content=$('#media-preview-content'),tools=$('#media-preview-toolbar');if(!item||!content||!tools)return;
    mediaPreviewItem=item;$('#media-preview-title').textContent=item.filename;$('#media-preview-meta').textContent=`${item.kind.toUpperCase()} · ${mediaBytes(item.bytes)} · ${mediaPreviewIndex+1} / ${mediaPreviewItems.length}`;
    const play=$('#media-preview-play');if(play)play.disabled=!activeDisplayTerminalId;
    content.replaceChildren();tools.replaceChildren();
    const tool=(name,label,onClick)=>{const button=element('button','button button-secondary',label);button.type='button';button.add(icon(name));button.addEventListener('click',onClick);return button;};
    if(item.kind==='image'){
      const image=document.createElement('img');image.src=mediaUrl(item);image.alt=item.filename;image.decoding='async';image.draggable=false;image.style.transform=`scale(${mediaPreviewZoom}) rotate(${mediaPreviewRotation}deg)`;content.append(image);
      const zoomValue=element('span','media-preview-zoom-value',`${Math.round(mediaPreviewZoom*100)}%`);zoomValue.id='media-preview-zoom-value';
      tools.append(tool('zoom-out','缩小',()=>{mediaPreviewZoom=Math.max(1,+(mediaPreviewZoom-.25).toFixed(2));renderMediaPreviewImageTransform();}),zoomValue,tool('zoom-in','放大',()=>{mediaPreviewZoom=Math.min(4,+(mediaPreviewZoom+.25).toFixed(2));renderMediaPreviewImageTransform();}),tool('maximize','适应窗口',()=>{mediaPreviewZoom=1;mediaPreviewRotation=0;renderMediaPreviewImageTransform();}),tool('rotate-cw','旋转',()=>{mediaPreviewRotation=(mediaPreviewRotation+90)%360;renderMediaPreviewImageTransform();}));
    }else if(item.kind==='video'){
      const video=document.createElement('video');video.src=mediaUrl(item);video.controls=true;video.playsInline=true;video.preload='metadata';content.append(video);tools.append(element('span','product-meta','本机预览 · 播放状态与大屏互相独立'));
    }else{
      const iframe=document.createElement('iframe');iframe.title=item.filename;iframe.src=`${mediaUrl(item)}#page=${mediaPreviewPage}`;content.append(iframe);
      const pageInput=document.createElement('input');pageInput.type='number';pageInput.min='1';pageInput.value=String(mediaPreviewPage);pageInput.setAttribute('aria-label','PDF页码');const jump=tool('arrow-right','跳转到页',()=>{mediaPreviewPage=Math.max(1,Math.trunc(Number(pageInput.value)||1));renderMediaPreview();});tools.append(element('span','product-meta','本地 PDF 预览 · 输入页码可跳转'),pageInput,jump);
    }
    if(mediaPreviewItems.length>1){tools.prepend(tool('chevron-left','上一项',()=>{mediaPreviewIndex=(mediaPreviewIndex+mediaPreviewItems.length-1)%mediaPreviewItems.length;mediaPreviewZoom=1;mediaPreviewRotation=0;renderMediaPreview();}));tools.append(tool('chevron-right','下一项',()=>{mediaPreviewIndex=(mediaPreviewIndex+1)%mediaPreviewItems.length;mediaPreviewZoom=1;mediaPreviewRotation=0;renderMediaPreview();}));}
    const fullscreenButton=tool(document.fullscreenElement?'minimize':'maximize',document.fullscreenElement?'退出全屏':'全屏查看',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#media-preview-content').requestFullscreen();}catch{toast('浏览器未允许全屏，请在本机再次操作。','error');}});fullscreenButton.id='media-preview-fullscreen';tools.append(fullscreenButton);
    const device=classDevices.find(row=>row.terminal_id===activeDisplayTerminalId);$('#media-preview-local-label').textContent=device?`本机预览；投放目标：${device.terminal_name||'教室大屏'}`:'仅在本机预览；请先选择投放目标';
    hydrateIcons(tools);hydrateIcons(play);
  }
  function renderMediaPreviewImageTransform(){const image=$('#media-preview-content img');if(image)image.style.transform=`scale(${mediaPreviewZoom}) rotate(${mediaPreviewRotation}deg)`;const value=$('#media-preview-zoom-value');if(value)value.textContent=`${Math.round(mediaPreviewZoom*100)}%`;}
  async function saveMediaQueue(){
    const button=$('#media-queue-save');if(button)button.disabled=true;
    try{const result=await api('/api/admin/media/queue',{method:'PUT',body:{playback_mode:$('#media-playback-mode')?.value||'loop',items:mediaQueue.map(item=>({media_id:item.media_id,duration_seconds:Number(item.duration_seconds)||12,fit:item.fit||'contain',pdf_auto_page_seconds:item.pdf_auto_page_seconds??null,video_end_behavior:item.video_end_behavior||'next'}))}});mediaQueue=result.items||mediaQueue;toast('默认播放队列已保存；大屏当前展示没有改变。','success');await loadMediaLibrary();}
    catch(error){toast(error.message,'error');}finally{if(button)button.disabled=false;}
  }
  async function applyMediaQueue(switchMode){
    if(!activeDisplayTerminalId){toast('先选择要控制的教室大屏。','error');return;}
    const button=$(switchMode?'#media-queue-show':'#media-queue-apply');if(button)button.disabled=true;
    try{const result=await api('/api/admin/media/queue/apply',{method:'POST',body:{playback_mode:$('#media-playback-mode')?.value||'loop',switch_mode:switchMode}});toast(switchMode?'默认播放队列已发送，等待终端执行回执。':'播放配置已应用到所选大屏；当前展示模式未改变。',switchMode?'info':'success');if(result.command){void loadGlobalCommandTasks();void pollGlobalCommandTasks();}}
    catch(error){toast(error.message,'error');}finally{if(button)button.disabled=false;}
  }
  function setMediaTab(tab){
    const valid=['assets','collections','playlists','controller','trash'].includes(tab)?tab:'assets';
    document.querySelectorAll('[data-media-tab]').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.mediaTab===valid)));
    document.querySelectorAll('[data-media-pane]').forEach(pane=>pane.hidden=pane.dataset.mediaPane!==valid);
    if(valid==='trash'&&currentView==='media')void api('/api/admin/media/trash').then(rows=>{mediaTrash=rows;renderMediaTrash();}).catch(error=>toast(error.message,'error'));
  }
  document.addEventListener('fullscreenchange',()=>{const button=$('#media-preview-fullscreen');if(!button)return;const active=Boolean(document.fullscreenElement);button.replaceChildren(icon(active?'minimize':'maximize'),document.createTextNode(active?'退出全屏':'全屏查看'));});
  async function loadCalendar() {
    $('#calendar-month').textContent = calendarMonth;
    try { const data = await api(`/api/admin/calendar?month=${calendarMonth}`); renderCalendar(data.entries.concat(data.drafts)); }
    catch (error) { toast(error.message, 'error'); }
  }
  function renderCalendar(entries) {
    const grid = $('#calendar-grid'); grid.replaceChildren();
    for (const name of ['日', '一', '二', '三', '四', '五', '六']) grid.append(element('div', 'calendar-cell calendar-weekday', name));
    const [year, month] = calendarMonth.split('-').map(Number);
    const first = new Date(year, month - 1, 1).getDay(); const days = new Date(year, month, 0).getDate();
    const cellCount = Math.ceil((first + days) / 7) * 7; const byDate = new Map(entries.map(entry => [entry.date, entry]));
    for (let index = 0; index < cellCount; index++) {
      const dateObject = new Date(year, month - 1, index - first + 1);
      const date = `${dateObject.getFullYear()}-${String(dateObject.getMonth() + 1).padStart(2, '0')}-${String(dateObject.getDate()).padStart(2, '0')}`;
      const cell = element('div', 'calendar-cell'); if (dateObject.getMonth() !== month - 1) cell.classList.add('is-other');
      cell.append(element('span', 'calendar-date', String(dateObject.getDate())));
      const entry = byDate.get(date);
      if (entry) {
        const item = element('button', 'calendar-entry', entry.title || (entry.status === 'draft' ? '草稿' : '知识点'));
        item.type = 'button'; item.addEventListener('click', () => entry.status === 'draft' ? openDraft(date) : openEditor(entry.id)); cell.append(item);
      }
      grid.append(cell);
    }
  }

  async function loadSettings() {
    await loadAdminSecuritySettings();
    loadedViews.add('settings');
  }
  async function loadBackups() {
    const list=$('#backup-list'); if(!list)return;
    list.replaceChildren(element('p','empty-inline','正在读取备份…'));
    try {
      const [backupsResult,statusResult]=await Promise.allSettled([api('/api/admin/backups'),api('/api/admin/status')]);
      if (backupsResult.status === 'rejected') throw backupsResult.reason;
      const backups = backupsResult.value;
      const status = statusResult.status === 'fulfilled' ? statusResult.value : null;
      const retention=$('#backup-retention'); if(retention)retention.textContent=status ? `保留最近 ${status.backup_retention} 份` : '保留策略暂不可用';
      const summary=$('#backup-summary');if(summary){const total=backups.reduce((sum,item)=>sum+Math.max(0,Number(item.size)||0),0);const size=total<1024**2?`${(total/1024).toFixed(1)} KB`:total<1024**3?`${(total/1024**2).toFixed(1)} MB`:`${(total/1024**3).toFixed(2)} GB`;summary.textContent=`当前 ${backups.length} 份 · ${size}`;}
      renderBackups(backups); loadedViews.add('backup');
    } catch(error) { list.replaceChildren(errorRow(error.message,loadBackups)); }
  }
  async function loadAdminSecuritySettings() {
    try {
      adminSecuritySettings = await api('/api/admin/security');
      const enabled = Boolean(adminSecuritySettings.login_enabled);
      $('#admin-login-enabled').checked = enabled;
      $('#admin-security-state').textContent = enabled ? '已开启' : '已关闭';
      $('#admin-security-summary').textContent = enabled ? '已开启' : '已关闭';
      $('#admin-security-password-state').textContent = adminSecuritySettings.has_password ? '管理员密码已设置' : '尚未设置管理员密码';
      $('#admin-password-edit-open').textContent = adminSecuritySettings.has_password ? '修改管理员密码' : '设置管理员密码';
      $('#admin-password-edit').hidden = true;
      $('#admin-security-warning').hidden = false;
      $('#admin-current-password-field').hidden = true;
      $('#admin-current-password').value = '';
      $('#admin-new-password').value = '';
      $('#admin-confirm-password').value = '';
      $('#admin-security-feedback').textContent = '';
      delete $('#admin-security-feedback').dataset.error;
    } catch (error) {
      $('#admin-security-state').textContent = '读取失败';
      $('#admin-security-feedback').textContent = error.message || '访问设置读取失败。';
      $('#admin-security-feedback').dataset.error = 'true';
    }
  }
  function renderBackups(backups) {
    const list = $('#backup-list'); if(!list)return; list.replaceChildren();
    if (!backups.length) { list.append(element('p', 'empty-inline', '还没有备份。')); return; }
    for (const backup of backups) {
      const row = element('div', 'backup-row'); const meta = element('div');
      const backupName=element('div','backup-name',backup.filename);backupName.title=backup.filename;
      const type=({manual:'手动备份',scheduled:'自动备份','pre-restore':'恢复前快照'})[backup.kind]||'备份';
      const size=Number(backup.size)||0;const sizeLabel=size<1024**2?`${(size/1024).toFixed(1)} KB`:size<1024**3?`${(size/1024**2).toFixed(1)} MB`:`${(size/1024**3).toFixed(2)} GB`;
      meta.append(backupName, element('div', 'backup-sub', `${formatTime(backup.created_at)} · ${type} · ${sizeLabel}${backup.error?` · ${backup.error}`:''}`));
      const actions = element('div', 'backup-actions');
      const download = element('a', 'button button-secondary'); download.href = `/api/admin/backups/${encodeURIComponent(backup.filename)}/download`; download.append(icon('download'), element('span', 'button-label', '下载'));
      actions.append(download, actionButton('恢复', async () => {
        if (!await window.ClassNoteUI.confirm(`恢复到 ${formatTime(backup.created_at)} 的备份？恢复前会创建快照。`)) return;
        try { await api(`/api/admin/backups/${encodeURIComponent(backup.filename)}/restore`, { method: 'POST', body: { confirm: true } }); toast('备份已恢复。'); loadedViews.clear(); await loadSettings(); await loadBackups(); await loadDashboard(); }
        catch (error) { toast(error.message, 'error'); }
      }, 'button button-secondary', 'rotate-ccw'));
      actions.append(actionButton('删除',async event=>{
        const button=event.currentTarget;
        if(!await window.ClassNoteUI.confirm(`永久删除“${backup.filename}”及其关联媒体文件？此操作不会改变当前课堂数据。`))return;
        button.disabled=true;button.setAttribute('aria-busy','true');
        try{await api(`/api/admin/backups/${encodeURIComponent(backup.filename)}`,{method:'DELETE',body:{}});await loadBackups();toast('备份文件及关联媒体已删除。','success');}
        catch(error){toast(error.message||'备份删除失败，记录已保留。','error');await loadBackups();}
        finally{button.disabled=false;button.removeAttribute('aria-busy');}
      },'button button-secondary','trash-2'));
      row.append(meta, actions); list.append(row);
    }
  }
  function renderStatus(status, terminalStatus = displayStatus) {
    const list = $('#system-stats'); list.replaceChildren();
    const bytes = Number(status.database_size_bytes);
    const size = Number.isFinite(bytes) ? bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB` : '暂不可用';
    const databaseLabel = status.database?.dialect ? `${status.database.dialect} · ${size}` : size;
    const backupStorage = status.backup_storage?.status === 'available'
      ? `${status.backup_storage.count} 份 · ${formatBytes(status.backup_storage.size_bytes)}`
      : '暂不可用';
    const seconds = Number(status.uptime_seconds);
    const uptime = Number.isFinite(seconds) ? (() => {
      let value = Math.max(0, Math.floor(seconds));
      const days = Math.floor(value / 86400); value %= 86400;
      const hours = Math.floor(value / 3600); value %= 3600;
      const minutes = Math.floor(value / 60); value %= 60;
      return [days ? `${days}天` : '', hours ? `${hours}小时` : '', minutes ? `${minutes}分钟` : '', !days && !hours ? `${value}秒` : ''].filter(Boolean).join(' ') || '0秒';
    })() : '由平台管理';
    const items = [
      ['运行环境', status.node], ['运行时间', uptime],
      ['数据库', databaseLabel], ['对象存储用量', status.object_storage?.status === 'available' ? formatBytes(status.object_storage.size_bytes) : '暂不可用'],
      ['正式记录', String(status.published_count)], ['草稿', String(status.draft_count)], ['回收站', String(status.trash_count)],
      ['备份占用', backupStorage], ['教室大屏', terminalStatus?.online ? '终端在线' : '终端离线']
    ];
    for (const [label, value] of items) { const row = element('div'); row.append(element('dt', '', label), element('dd', '', value)); list.append(row); }
    renderTerminalDiagnostics(terminalStatus);
  }
  function renderLogs(logs) {
    const list = $('#log-list'); if(!list)return; list.replaceChildren();
    if (!logs.length) { list.append(element('p', 'empty-inline', '还没有操作记录。')); return; }
    const names = { 'entry.publish': '发布知识点', 'entry.update': '编辑知识点', 'entry.trash': '移入回收站', 'entry.restore': '恢复知识点', 'entry.permanent_delete': '永久删除', 'draft.save': '保存草稿', 'draft.delete': '删除草稿', 'backup.create': '创建备份', 'backup.restore': '恢复备份', 'data.import': '导入数据', 'database.integrity_check': '完整性检查', 'version.restore': '恢复历史版本', 'migration.import': '旧版数据迁移', 'queue.update': '更新展示队列', 'schedule.create': '设置定时发布', 'schedule.update': '调整定时发布', 'schedule.cancel': '取消定时发布', 'media.upload': '上传媒体' };
    for (const log of logs) {
      const row = element('div', 'log-row'); const detail = element('div');
      detail.append(element('span', 'log-action', names[log.action] || log.action));
      if (log.target) detail.append(element('span', 'log-target', log.target));
      row.append(detail, element('time', 'log-time', formatTime(log.created_at))); list.append(row);
    }
  }
  async function importFile(file) {
    if (!file) return;
    if (!await window.ClassNoteUI.confirm(`导入 ${file.name}？有效且日期不冲突的记录会加入知识库。`)) { $('#import-file').value = ''; return; }
    try {
      const text = await file.text(); const format = file.name.toLowerCase().endsWith('.txt') ? 'txt' : 'json';
      const report = await api('/api/admin/import', { method: 'POST', body: { format, text } });
      toast(`导入完成：${report.imported} 条新增，${report.skipped} 条跳过。`);
      loadedViews.clear(); await loadSettings(); await loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
    finally { $('#import-file').value = ''; }
  }
  async function integrityCheck() {
    try {
      const result = await api('/api/admin/integrity'); const target = $('#integrity-result');
      const media=result.media_integrity;
      const okay = result.integrity === 'ok' && result.foreign_key_violations === 0 && media?.status !== 'unavailable';
      const mediaSummary=media?.status==='unavailable'?'媒体对象检查暂不可用':media?.missing_count?`缺失媒体文件 ${media.missing_count} 个`:`媒体文件 ${media?.checked||0} 个，均可访问`;
      target.textContent = `${okay?'数据库记录正常':`发现数据库问题：${result.integrity} · 外键冲突 ${result.foreign_key_violations}`} · ${mediaSummary}`;
      target.classList.toggle('is-ok', okay); target.classList.toggle('is-error', !okay);
    } catch (error) { toast(error.message, 'error'); }
  }
  async function syncDisplay() {
    const buttons = [$('#sync-display'), $('#control-sync')].filter(Boolean);
    buttons.forEach(button => { button.disabled = true; button.classList.add('is-loading'); });
    try {
      await loadDisplayControl();
      await saveDisplayControl({
        source: displayState.control?.source || 'history',
        entry_id: displayState.control?.entry_id ?? null,
        page: displayState.control?.page || 1
      });
      await pollDisplayStatus();
      toast(controlOutcome('同步指令'), displayStatus?.online ? 'success' : 'info');
    } catch (error) { toast(error.message, 'error'); }
    finally { buttons.forEach(button => { button.disabled = false; button.classList.remove('is-loading'); }); }
  }
  function openSettingsCategory(name) {
    const home = name === 'home' || !name;
    $('#settings-home').hidden = !home;
    $('#settings-detail').hidden = home;
    $$('[data-settings-panel]').forEach(panel => { panel.hidden = home || panel.dataset.settingsPanel !== name; });
    if (!home) {
      const labels = { appearance: '外观', security: '管理员访问', backup: '备份与恢复', data: '数据管理', system: '系统状态', activity: '操作记录' };
      $('#view-title').textContent = labels[name] || '设置';
      $('#feature-page-back').setAttribute('aria-label', '返回系统设置');
      if (name === 'security') void loadAdminSecuritySettings();
      if (name === 'backup' && !loadedViews.has('backup')) void loadBackups();
      if (name === 'activity') api('/api/admin/logs').then(logs=>{renderLogs(logs);loadedViews.add('activity');}).catch(error => toast(error.message, 'error'));
      if (name === 'system') api('/api/admin/status').then(async status => renderStatus(status, await api('/api/admin/display/status'))).catch(error => toast(error.message, 'error'));
    } else {
      $('#view-title').textContent = '系统设置';
      $('#feature-page-back').setAttribute('aria-label', '返回功能中心');
    }
  }
  function applyTheme(theme, persist = true) {
    savedTheme = theme;
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const actual = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
    document.body.dataset.theme = actual;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = actual === 'light' ? '#f2f2f2' : '#101010';
    $$('[data-theme-option]').forEach(button => button.classList.toggle('is-selected', button.dataset.themeOption === theme));
    $$('[data-onboarding-theme]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.onboardingTheme === theme)));
    if (persist) { try { localStorage.setItem('classnote.admin.theme', theme); } catch {} }
  }

  function fillProductMetadata() {
    const version = document.querySelector('meta[name="classnote-version"]')?.content || '—';
    const build = document.querySelector('meta[name="classnote-build"]')?.content || '';
    $$('[data-product-version]').forEach(node => { node.textContent = version; });
    $$('[data-product-build]').forEach(node => {
      if (!build) { node.textContent = '未提供构建时间'; return; }
      const date = new Date(build);
      node.textContent = Number.isNaN(date.getTime()) ? build : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' }).format(date);
    });
  }
  let runtimeDiagnosticReport = null;
  function runtimeRow(host, label, value, status = '') {
    const wrapper = document.createElement('div');
    const term = element('dt', '', label);
    const description = element('dd', '', value);
    if (status) { description.dataset.state = status; description.classList.add('runtime-value-state'); }
    wrapper.append(term, description);
    host.append(wrapper);
  }
  function formatBytes(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes < 0) return '暂不可用';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let amount = bytes, unit = 0;
    while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
    return `${amount.toFixed(unit ? 1 : 0)} ${units[unit]}`;
  }
  async function loadRuntimeDiagnostics() {
    const state = $('#runtime-diagnostics-state');
    const host = $('#runtime-diagnostics-results');
    if (!state || !host) return;
    state.textContent = '正在检查应用、数据库、媒体存储与终端…';
    state.dataset.state = 'loading';
    host.replaceChildren();
    const started = performance.now();
    try {
      const [report, terminal] = await Promise.all([
        api('/api/admin/runtime/diagnostics', { timeoutMs: 12000 }),
        api('/api/admin/display/status', { timeoutMs: 12000 }).catch(() => null)
      ]);
      const latency = Math.round(performance.now() - started);
      runtimeDiagnosticReport = { ...report, measured_api_latency_ms: latency };
      const app = report.application || {};
      $('#runtime-diagnostics-state').textContent = `检测完成 · ${new Date(report.checked_at || Date.now()).toLocaleString('zh-CN')}`;
      state.dataset.state = 'normal';
      runtimeRow(host, '服务器连接', '当前诊断请求已收到服务器响应。', 'normal');
      runtimeRow(host, '访问地址', app.public_base_url || '暂不可用');
      runtimeRow(host, '传输安全', app.secure_transport === true ? 'HTTPS' : app.secure_transport === false ? 'HTTP · 当前连接未加密' : '暂不可用', app.secure_transport ? 'normal' : 'unknown');
      runtimeRow(host, '运行环境', app.platform || '部署适配器未提供');
      runtimeRow(host, '应用请求耗时', `${latency} ms`, 'normal');
      runtimeRow(host, '数据库探测', report.database?.detail || '暂不可用', report.database?.status || 'unknown');
      runtimeRow(host, '媒体存储探测', report.media?.detail || '暂不可用', report.media?.status || 'unknown');
      runtimeRow(host, '独立实时通道', report.realtime?.detail || '暂不可用', report.realtime?.status || 'unknown');
      if (Number.isFinite(Number(app.uptime_seconds))) runtimeRow(host, '应用运行时间', `${Math.floor(Number(app.uptime_seconds) / 3600)} 小时 ${Math.floor(Number(app.uptime_seconds) % 3600 / 60)} 分钟`);
      const runtime = report.runtime || {};
      if (runtime.platform) runtimeRow(host, '主机环境', runtime.platform);
      if (Number.isFinite(Number(runtime.uptime_seconds))) runtimeRow(host, '进程运行时间', `${Math.floor(Number(runtime.uptime_seconds) / 3600)} 小时 ${Math.floor(Number(runtime.uptime_seconds) % 3600 / 60)} 分钟`);
      if (runtime.cpu?.logical_cores) runtimeRow(host, '逻辑 CPU', `${runtime.cpu.logical_cores} 核 · 负载 ${Array.isArray(runtime.cpu.load_average) ? runtime.cpu.load_average.join(' / ') : '暂不可用'}`);
      if (runtime.memory) runtimeRow(host, '进程内存', `常驻 ${formatBytes(runtime.memory.process_rss_bytes)} · 堆 ${formatBytes(runtime.memory.process_heap_used_bytes)}`);
      if (runtime.memory?.system_total_bytes) runtimeRow(host, '系统内存', `总量 ${formatBytes(runtime.memory.system_total_bytes)} · 可用 ${formatBytes(runtime.memory.system_free_bytes)}`);
      if (runtime.storage?.status === 'normal') runtimeRow(host, '数据盘', `总量 ${formatBytes(runtime.storage.total_bytes)} · 可用 ${formatBytes(runtime.storage.available_bytes)}`);
      const terminalState = terminal?.online_state || (terminal?.online ? 'online' : 'offline');
      const terminalLabel = terminalState === 'online' ? '终端在线' : terminalState === 'unstable' ? '连接不稳定' : terminal?.last_seen ? `终端离线 · 最后在线 ${formatTime(terminal.last_seen)}` : '尚未绑定或没有终端心跳';
      runtimeRow(host, '教室大屏', terminalLabel, terminalState === 'online' ? 'normal' : terminalState === 'unstable' ? 'warning' : 'unknown');
      $$('[data-runtime-platform]').forEach(node => { node.textContent = app.platform || '部署适配器未提供'; });
    } catch (error) {
      runtimeDiagnosticReport = null;
      state.textContent = `检测失败 · ${error.message || '连接异常'}`;
      state.dataset.state = 'error';
      host.replaceChildren();
      runtimeRow(host, '诊断状态', error.message || '服务暂不可用', 'error');
    }
  }
  async function copyRuntimeDiagnosticReport() {
    if (!runtimeDiagnosticReport) { toast('请先成功运行一次诊断。', 'info'); return; }
    const text = JSON.stringify(runtimeDiagnosticReport, null, 2);
    try { await navigator.clipboard.writeText(text); toast('已复制脱敏诊断报告。', 'success'); }
    catch { toast('无法访问剪贴板，请在浏览器允许复制后重试。', 'error'); }
  }
  function filterHelp(query) {
    const needle = String(query || '').trim().toLocaleLowerCase();
    let visible = 0;
    $$('#help-content .help-group').forEach(group => {
      let groupVisible = 0;
      group.querySelectorAll('.help-item').forEach(item => {
        const match = !needle || item.textContent.toLocaleLowerCase().includes(needle);
        item.hidden = !match;
        if (match) groupVisible++;
      });
      group.hidden = groupVisible === 0;
      visible += groupVisible;
    });
    $('#help-empty').hidden = visible > 0;
  }
  function setOnboardingStep(step) {
    onboardingStep = Math.max(0, Math.min(3, Number(step) || 0));
    $$('[data-onboarding-step]').forEach(node => node.classList.toggle('is-current', Number(node.dataset.onboardingStep) === onboardingStep));
    $$('.onboarding-dots i').forEach((node, index) => node.classList.toggle('is-current', index === onboardingStep));
    $('#onboarding-prev').hidden = onboardingStep === 0;
    $('#onboarding-next').hidden = onboardingStep === 3;
    $('#onboarding-finish').hidden = onboardingStep !== 3;
    if (onboardingStep === 1) pollOnboardingTerminal();
  }
  function finishOnboarding() {
    try { localStorage.setItem('classnote.onboarding.completed', 'true'); } catch {}
    $('#onboarding-panel').hidden = true;
    window.clearInterval(onboardingStatusTimer);
    onboardingStatusTimer = 0;
  }
  function openOnboarding() {
    fillProductMetadata();
    const displayUrl = `${location.origin}/display.html`;
    $('#onboarding-display-url').textContent = displayUrl;
    $('#onboarding-panel').hidden = false;
    setOnboardingStep(0);
    void renderOnboardingQr(displayUrl);
    try { localStorage.setItem('classnote.release.seen', document.querySelector('meta[name="classnote-version"]')?.content || ''); } catch {}
  }
  async function renderOnboardingQr(value) {
    const host = $('#onboarding-qr');
    host.hidden = true;
    host.replaceChildren();
    try {
      const module = await import('/vendor/qrcode-generator.mjs');
      const createQr = module.default;
      const code = createQr(0, 'M');
      code.addData(value);
      code.make();
      host.innerHTML = code.createSvgTag(4, 8);
      host.hidden = false;
    } catch {
      host.hidden = true;
    }
  }
  async function pollOnboardingTerminal() {
    const status = $('#onboarding-terminal-status');
    if (!status) return;
    const update = async () => {
      try {
        const result = await api('/api/admin/display/status', { timeoutMs: 5000 });
        displayStatus = result;
        status.textContent = result.online ? `已连接 · ${result.terminal?.name || '教室大屏'}` : '等待大屏心跳';
        status.dataset.state = result.online ? 'online' : 'offline';
      } catch { status.textContent = '状态暂不可用'; status.dataset.state = 'unknown'; }
    };
    await update();
    window.clearInterval(onboardingStatusTimer);
    onboardingStatusTimer = window.setInterval(update, 5000);
  }
  function maybeShowFirstRun(data, scheduled, draftsToday, terminalStatus) {
    let completed = false;
    try { completed = localStorage.getItem('classnote.onboarding.completed') === 'true'; } catch { completed = true; }
    const customizedDisplay = Object.entries(defaultDisplaySettings).some(([key, value]) => JSON.stringify(displaySettings[key]) !== JSON.stringify(value));
    const savedTheme = (() => { try { return localStorage.getItem('classnote.admin.theme'); } catch { return null; } })();
    const hasWorkspaceUse = Boolean((workspacePreferences.search_history || []).length || (workspacePreferences.quick_tools || []).length);
    const hasPriorUse = Number(data.total || 0) > 0 || Number(data.drafts || 0) > 0 || scheduled.length > 0 || Boolean(draftsToday) || Boolean(terminalStatus.online) || customizedDisplay || hasWorkspaceUse || (savedTheme && savedTheme !== 'system');
    if (hasPriorUse && !completed) {
      try { localStorage.setItem('classnote.onboarding.completed', 'true'); } catch {}
      completed = true;
    }
    if (!completed && !hasPriorUse) openOnboarding();
    const version = document.querySelector('meta[name="classnote-version"]')?.content || '';
    try {
      const seen = localStorage.getItem('classnote.release.seen');
      if (version && seen !== version) {
        localStorage.setItem('classnote.release.seen', version);
        if (completed) window.setTimeout(() => toast(`ClassNote ${version} 已更新。`, 'info', { label: '查看更新', run: () => setView('changelog') }), 900);
      }
    } catch {}
  }

  function closeDialog(dialog) { if (dialog?.open) dialog.close(); }
  $$('.nav-item[data-view], .dock-item[data-view], [data-view]:not([data-panel])').forEach(button => {
    button.addEventListener('click', () => {
      if (button.closest('#feature-center-view')) {
        featureSubpageFromCenter = true;
      } else if (button.matches('.nav-item[data-view], .dock-item[data-view]')) {
        featureSubpageFromCenter = false;
      }
      setView(button.dataset.view);
    });
  });
  document.addEventListener('click',event=>{
    const quick=event.target.closest('.teaching-tools-grid [data-view]');if(quick){setView(quick.dataset.view);return;}
    const result=event.target.closest('[data-search-view]');if(!result)return;
    if(result.dataset.searchType==='正式知识点'&&result.dataset.searchId){openEditor(result.dataset.searchId);return;}
    if(result.dataset.searchType==='草稿'&&result.dataset.searchDate){openDraft(result.dataset.searchDate);return;}
    if(result.dataset.searchType==='待发布'){setView('scheduled');return;}
    if(result.dataset.searchView==='display-settings'){
      setView('queue');setDisplaySettingsPage(true);setDisplaySettingsSubpage(result.dataset.searchCategory||'clock');return;
    }
    setView(result.dataset.searchView);
  });
  const quickCreateTrigger = $('#dock-quick-create');
  const quickCreatePanel = $('#quick-create-panel');
  function setQuickCreateOpen(open) {
    if (!quickCreatePanel || !quickCreateTrigger) return;
    quickCreatePanel.hidden = !open;
    quickCreateTrigger.setAttribute('aria-expanded', String(open));
    if (open) quickCreatePanel.querySelector('[data-quick-create]')?.focus({ preventScroll: true });
  }
  quickCreateTrigger?.addEventListener('click', () => setQuickCreateOpen(quickCreatePanel.hidden));
  quickCreatePanel?.addEventListener('click', event => {
    if (event.target.closest('[data-close-quick-create]')) { setQuickCreateOpen(false); quickCreateTrigger?.focus({ preventScroll: true }); return; }
    const action = event.target.closest('[data-quick-create]')?.dataset.quickCreate;
    if (!action) return;
    setQuickCreateOpen(false);
    if (action === 'entry') { openEditor(); return; }
    const targets = { task: 'tasks', announcement: 'announcements', course: 'courses', media: 'media', plan: 'plans', timer: 'timers' };
    const view = targets[action];
    if (!view) return;
    setView(view);
    requestAnimationFrame(() => {
      if (action === 'task') { $('#task-create')?.click(); $('#task-form input[name="title"]')?.focus({ preventScroll: true }); }
      else if (action === 'announcement') $('#announcement-create')?.click();
      else if (action === 'course') $('#course-add')?.click();
      else if (action === 'media') $('#media-upload')?.click();
      else if (action === 'plan') $('#plan-form input[name="name"]')?.focus({ preventScroll: true });
      else if (action === 'timer') $('#timer-center-form input[name="title"]')?.focus({ preventScroll: true });
    });
  });
  document.addEventListener('pointerdown', event => {
    if (!quickCreatePanel?.hidden && !quickCreatePanel.contains(event.target) && !quickCreateTrigger?.contains(event.target)) setQuickCreateOpen(false);
  }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && quickCreatePanel && !quickCreatePanel.hidden) setQuickCreateOpen(false); });
  $$('[data-action="new-entry"]').forEach(button => button.addEventListener('click', () => openEditor()));
  $$('[data-action="refresh-dashboard"]').forEach(button => button.addEventListener('click', loadDashboard));
  $$('[data-open-more]').forEach(button => button.addEventListener('click', openMoreSheet));
  $$('[data-close-dialog]').forEach(button => button.addEventListener('click', () => closeDialog(button.closest('dialog'))));
  $('#feature-page-back').addEventListener('click', () => {
    if (currentView === 'settings' && !$('#settings-detail').hidden) {
      openSettingsCategory('home');
      return;
    }
    navigateBack();
  });
  $('#feature-center-search').addEventListener('input', event => filterFeatureModules(event.currentTarget.value));
  $('#class-switch-trigger').addEventListener('click', async () => { await loadClasses(); $('#class-switch-sheet').showModal(); });
  $('[data-action="class-switch-open"]').addEventListener('click', async () => { await loadClasses(); $('#class-switch-sheet').showModal(); });
  $('#class-switch-sheet').addEventListener('click', event => { if (event.target === $('#class-switch-sheet')) closeDialog($('#class-switch-sheet')); });
  $('#class-copy-dialog').addEventListener('click', event => { if (event.target === $('#class-copy-dialog')) closeDialog($('#class-copy-dialog')); });
  $('#knowledge-metadata-dialog').addEventListener('click', event => { if (event.target === $('#knowledge-metadata-dialog')) closeDialog($('#knowledge-metadata-dialog')); });
  $('#knowledge-bulk-dialog').addEventListener('click', event => { if (event.target === $('#knowledge-bulk-dialog')) closeDialog($('#knowledge-bulk-dialog')); });
  $('#class-copy-confirm').addEventListener('click', submitClassCopy);
  $('#class-bulk-copy-submit').addEventListener('click', () => openClassCopyDialog([...selectedClassCopyEntries.values()]));
  $('#class-bulk-copy-clear').addEventListener('click', () => {
    selectedKnowledgeEntries.clear();
    selectedClassCopyEntries.clear();
    $$('.entry-select-checkbox').forEach(input => { input.checked = false; });
    syncKnowledgeBulkUi();
    syncClassCopySelectionUi();
  });
  $('#knowledge-bulk-select-page').addEventListener('click', event => {
    const host = libraryPage === 'search' ? $('#search-results') : $('#entry-list');
    const inputs = $$('.entry-select-checkbox', host);
    const shouldSelect = inputs.some(input => !input.checked);
    for (const input of inputs) {
      input.checked = shouldSelect;
      const entry = input.__knowledgeEntry;
      if (!entry) continue;
      const id = String(entry.id);
      if (shouldSelect) { selectedKnowledgeEntries.set(id, entry); selectedClassCopyEntries.set(id, entry); }
      else { selectedKnowledgeEntries.delete(id); selectedClassCopyEntries.delete(id); }
    }
    event.currentTarget.textContent = shouldSelect ? '取消选择本页' : '选择当前页';
    syncKnowledgeBulkUi(); syncClassCopySelectionUi();
  });
  $('#knowledge-bulk-clear').addEventListener('click', () => {
    selectedKnowledgeEntries.clear(); selectedClassCopyEntries.clear();
    $$('.entry-select-checkbox').forEach(input => { input.checked = false; });
    syncKnowledgeBulkUi(); syncClassCopySelectionUi();
  });
  $('#knowledge-bulk-edit').addEventListener('click', openKnowledgeBulkDialog);
  $('#library-new-entry').addEventListener('click', () => openEditor());
  $('#knowledge-multiselect-toggle').addEventListener('click', () => setKnowledgeBulkMode(!knowledgeBulkMode, { clear: knowledgeBulkMode }));
  window.addEventListener('resize', syncKnowledgeBulkPortal, { passive: true });
  $('#knowledge-bulk-action').addEventListener('change', syncKnowledgeBulkFields);
  $('#knowledge-bulk-confirm').addEventListener('click', () => void applyKnowledgeBulkAction());
  $('#recent-load-more').addEventListener('click', () => void loadRecentEntries({ append: true }));
  $('#knowledge-metadata-open').addEventListener('click', async () => {
    await loadKnowledgeMetadata({ force: true }); renderKnowledgeMetadataManager();
    $('#knowledge-metadata-dialog').showModal();
  });
  $('#metadata-subject-add').addEventListener('click', async () => {
    const name = await window.ClassNoteUI.prompt('输入学科名称', '', { title: '新增学科', placeholder: '例如：数学', required: true });
    if (name === null) return;
    try { await api('/api/admin/knowledge/subjects', { method: 'POST', body: { name, sort_order: knowledgeMetadata.subjects.length + 1 } }); await refreshKnowledgeMetadataViews(); toast('学科已创建。'); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#metadata-tag-add').addEventListener('click', async () => {
    const name = await window.ClassNoteUI.prompt('输入标签名称', '', { title: '新增标签', placeholder: '例如：易错题', required: true });
    if (name === null) return;
    try { await api('/api/admin/knowledge/tags', { method: 'POST', body: { name } }); await refreshKnowledgeMetadataViews(); toast('标签已创建。'); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#class-switch-list').addEventListener('click', event => { const option = event.target.closest('[data-class-switch]'); if (option) void switchActiveClass(option.dataset.classSwitch); });
  $('#class-create-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const submit = form.querySelector('[type="submit"]');
    const body = { name: form.elements.name.value, class_code: form.elements.class_code.value, notes: form.elements.notes.value };
    submit.disabled = true;
    try { await api('/api/admin/classes', { method: 'POST', body }); form.reset(); await loadClasses(); toast('班级已创建。'); }
    catch (error) { toast(error.message, 'error'); }
    finally { submit.disabled = false; }
  });
  $('#terminal-pair-form').elements.code.addEventListener('input',event=>{const input=event.currentTarget;const start=input.selectionStart;const before=input.value.slice(0,start);input.value=input.value.replace(/\D/g,'').slice(0,6);const next=Math.min(input.value.length,before.replace(/\D/g,'').length);input.setSelectionRange(next,next);});
  $('#terminal-pair-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const submit = form.querySelector('[type="submit"]');
    const body = { code: form.elements.code.value.trim().toUpperCase(), terminal_name: form.elements.terminal_name.value.trim() };
    submit.disabled = true;
    try { const paired = await api('/api/admin/devices/pair', { method: 'POST', body }); form.reset(); await Promise.all([loadClassDevices(), loadClasses()]); toast(`“${paired.terminal_name}”已绑定；等待大屏连接。`, 'success'); }
    catch (error) { toast(error.message, 'error'); }
    finally { submit.disabled = false; }
  });
  $('#clock-wallpaper-grid').addEventListener('click', async event => {
    const action=event.target.closest('[data-wallpaper-action]');
    if(action){const id=action.dataset.mediaId,asset=desktopClockMedia.find(item=>item.id===id);if(action.dataset.wallpaperAction==='rename'){const name=await window.ClassNoteUI.prompt('壁纸名称：',asset?.name||asset?.filename||'');if(name?.trim())void api(`/api/admin/desktop-clock/wallpapers/${id}`,{method:'PUT',body:{name:name.trim()}}).then(()=>api('/api/admin/desktop-clock/wallpapers')).then(items=>{desktopClockMedia=items;renderWallpaperLibrary();toast('壁纸名称已保存。','success');}).catch(error=>toast(error.message,'error'));}else if(action.dataset.wallpaperAction==='carousel'){const layout=activeClockLayout();captureClockEditorSnapshot();const itemId=`custom:${id}`,items=layout.wallpaper.carousel||[];layout.wallpaper.carousel=items.includes(itemId)?items.filter(value=>value!==itemId):[...items,itemId].slice(0,20);clockWallpaperDirty=true;renderWallpaperLibrary();$('#display-settings-save-state').textContent='轮播顺序修改尚未保存';}else if(action.dataset.wallpaperAction==='delete'){const affected=ensureClockLayouts().filter(layout=>layout.wallpaper?.id===`custom:${id}`||(layout.wallpaper?.carousel||[]).includes(`custom:${id}`));if(!await window.ClassNoteUI.confirm(affected.length?`这张壁纸用于 ${affected.length} 套时钟布局。删除后这些布局会移除该图并改用其他轮播图或纯色背景。继续？`:'删除这张壁纸？'))return;captureClockEditorSnapshot();displaySettings.desktop_clock_layouts=ensureClockLayouts().map(layout=>{const carousel=(layout.wallpaper?.carousel||[]).filter(value=>value!==`custom:${id}`);return{...layout,wallpaper:{...layout.wallpaper,id:layout.wallpaper?.id===`custom:${id}`?carousel[0]||'':layout.wallpaper?.id||'',carousel}};});syncClockLayoutConfig();void persistDisplaySettings().then(async ok=>{if(!ok)return;await api(`/api/admin/desktop-clock/wallpapers/${id}`,{method:'DELETE'});desktopClockMedia=desktopClockMedia.filter(item=>item.id!==id);renderClockEditor();toast('壁纸及专用资源已删除。','success');}).catch(error=>toast(error.message,'error'));}return;}
    const button = event.target.closest('.wallpaper-option[data-wallpaper-id]');
    if (button) void saveWallpaper(button.dataset.wallpaperId);
  });
  $('#clock-wallpaper-upload').addEventListener('change', async event => {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
    if (!file) return;
    try {
      const uploaded = await api('/api/admin/desktop-clock/wallpapers', { method:'POST', headers:{ 'Content-Type':file.type, 'X-Filename':encodeURIComponent(file.name), 'X-Asset-Name':encodeURIComponent(file.name.replace(/\.[^.]+$/,'')) }, body:file });
      desktopClockMedia=await api('/api/admin/desktop-clock/wallpapers');
      await saveWallpaper(`custom:${uploaded.id}`);
      toast('壁纸已上传到专用资源库；保存布局后同步到大屏。','success');
    } catch(error) { toast(error.message,'error'); }
  });
  $('#desktop-clock-layout-select').addEventListener('change',async event=>{const target=activeClockLayout();const targetId=event.currentTarget.value;if(JSON.stringify(displaySettings)!==clockEditorSavedSnapshot&&!await window.ClassNoteUI.confirm('当前时钟修改尚未保存。放弃修改并切换布局？')){event.currentTarget.value=displaySettings.desktop_clock_active_layout_id;return;}try{if(clockEditorSavedSnapshot&&JSON.stringify(displaySettings)!==clockEditorSavedSnapshot)displaySettings=JSON.parse(clockEditorSavedSnapshot);const selected=ensureClockLayouts().find(layout=>layout.id===targetId);if(!selected)return;displaySettings={...displaySettings,...selected.config,desktop_clock_active_layout_id:targetId};syncDisplaySettingsForm();if(!await persistDisplaySettings())return;clockWallpaperDirty=false;clockEditorSavedSnapshot=JSON.stringify(displaySettings);renderClockEditor();toast('桌面时钟布局已切换并同步。','success');}catch(error){toast(error.message,'error');}});
  $('#desktop-clock-layout-add').addEventListener('click',async()=>{const name=await window.ClassNoteUI.prompt('新布局名称：','新布局');if(!name?.trim())return;captureClockEditorSnapshot();const layout={id:makeClockId(),name:name.trim(),config:Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]])),wallpaper:{...(activeClockLayout()?.wallpaper||{}),id:activeClockLayout()?.wallpaper?.id||''},widgets:[],updated_at:new Date().toISOString()};displaySettings.desktop_clock_layouts=[...ensureClockLayouts(),layout];displaySettings.desktop_clock_active_layout_id=layout.id;void persistDisplaySettings().then(ok=>{if(ok){clockEditorSavedSnapshot=JSON.stringify(displaySettings);renderClockEditor();toast('新布局已创建并保存。','success');}});});
  $('#desktop-clock-layout-duplicate').addEventListener('click',async()=>{const source=activeClockLayout(),name=await window.ClassNoteUI.prompt('副本名称：',`${source.name} 副本`);if(!name?.trim())return;captureClockEditorSnapshot();const copy=structuredClone(source);copy.id=makeClockId();copy.name=name.trim();copy.widgets=(copy.widgets||[]).map(item=>({...item,id:makeClockId(),settings:{...(item.settings||{})}}));copy.updated_at=new Date().toISOString();displaySettings.desktop_clock_layouts=[...ensureClockLayouts(),copy];displaySettings.desktop_clock_active_layout_id=copy.id;void persistDisplaySettings().then(ok=>{if(ok){clockEditorSavedSnapshot=JSON.stringify(displaySettings);renderClockEditor();toast('布局副本已独立保存。','success');}});});
  $('#desktop-clock-layout-rename').addEventListener('click',async()=>{const layout=activeClockLayout(),name=await window.ClassNoteUI.prompt('布局名称：',layout.name);if(!name?.trim())return;captureClockEditorSnapshot();layout.name=name.trim().slice(0,80);void persistDisplaySettings().then(ok=>{if(ok){clockEditorSavedSnapshot=JSON.stringify(displaySettings);renderClockEditor();toast('布局名称已保存。','success');}});});
  $('#desktop-clock-layout-delete').addEventListener('click',async()=>{const layouts=ensureClockLayouts(),current=activeClockLayout();if(layouts.length<2){toast('至少保留一套桌面时钟布局。','error');return;}if(!await window.ClassNoteUI.confirm(`删除“${current.name}”布局？该布局中的组件位置和外观设置会移除。`))return;const next=layouts.find(item=>item.id!==current.id);displaySettings.desktop_clock_layouts=layouts.filter(item=>item.id!==current.id);displaySettings.desktop_clock_active_layout_id=next.id;Object.assign(displaySettings,next.config||{});void persistDisplaySettings().then(ok=>{if(ok){clockEditorSavedSnapshot=JSON.stringify(displaySettings);renderClockEditor();toast('布局已删除。','success');}});});
  $('#desktop-clock-widget-add').addEventListener('click',async()=>{captureClockEditorSnapshot();const type=$('#desktop-clock-widget-type').value;const names={text:'自定义文字',class_name:'班级名称',exam_countdown:'考试倒计时',date_countdown:'重要日期',quote:'每日一句'};const title=await window.ClassNoteUI.prompt('组件标题：',names[type]||clockWidgetName(type));if(title===null)return;const settings={text:'',value:'',target_at:'',start_date:'',week_offset:0,color:'#F2F2F2',font_size:24,align:'left',media_id:'',fit:'contain'};if(['text','class_name','quote','exam_countdown','date_countdown','academic_week'].includes(type))settings.text=await window.ClassNoteUI.prompt(type==='quote'?'每日一句（每行一条）：':'组件内容或说明：',type==='quote'?'':'')||'';if(['exam_countdown','date_countdown'].includes(type))settings.target_at=await window.ClassNoteUI.prompt('目标时间（例如 2027-06-07T09:00）：','')||'';if(type==='academic_week')settings.start_date=await window.ClassNoteUI.prompt('学期开始日期（YYYY-MM-DD）：',localDate())||localDate();if(type==='image'||type==='logo'){const images=desktopClockMedia;if(!images.length){toast('请先上传图片到媒体库。','error');return;}const choice=await window.ClassNoteUI.prompt(`输入图片序号：\n${images.map((asset,index)=>`${index+1}. ${asset.filename}`).join('\n')}`,'1');const asset=images[Number(choice)-1];if(!asset)return;settings.media_id=asset.id;}const layout=activeClockLayout();layout.widgets.push({id:makeClockId(),type,title:title.trim()||clockWidgetName(type),x:5+(layout.widgets.length%4)*23,y:5+Math.floor(layout.widgets.length/4)*18,w:22,h:15,visible:true,locked:false,settings});clockWallpaperDirty=true;renderClockEditor();$('#display-settings-save-state').textContent='组件布局修改尚未保存';});
  $('#desktop-clock-widget-list').addEventListener('click',async event=>{const button=event.target.closest('[data-widget-action]');if(!button)return;const layout=activeClockLayout(),widget=layout.widgets.find(item=>item.id===button.closest('[data-widget-id]')?.dataset.widgetId);if(!widget)return;captureClockEditorSnapshot();const action=button.dataset.widgetAction;if(action==='visibility')widget.visible=widget.visible===false;else if(action==='lock')widget.locked=!widget.locked;else if(action==='delete'){if(!await window.ClassNoteUI.confirm(`删除“${widget.title||clockWidgetName(widget.type)}”组件？`))return;layout.widgets=layout.widgets.filter(item=>item.id!==widget.id);}else if(action==='copy'){layout.widgets.push({...structuredClone(widget),id:makeClockId(),x:Math.min(90,Number(widget.x)+4),y:Math.min(90,Number(widget.y)+4),settings:{...widget.settings}});}else if(action==='edit'){widget.title=await window.ClassNoteUI.prompt('组件名称：',widget.title||clockWidgetName(widget.type))??widget.title;if(['text','class_name','quote','exam_countdown','date_countdown','academic_week'].includes(widget.type))widget.settings.text=await window.ClassNoteUI.prompt('组件内容：',widget.settings.text||'')??widget.settings.text;if(['exam_countdown','date_countdown'].includes(widget.type))widget.settings.target_at=await window.ClassNoteUI.prompt('目标时间：',widget.settings.target_at||'')??widget.settings.target_at;if(widget.type==='academic_week')widget.settings.start_date=await window.ClassNoteUI.prompt('学期开始日期（YYYY-MM-DD）：',widget.settings.start_date||localDate())??widget.settings.start_date;}clockWallpaperDirty=true;renderClockEditor();$('#display-settings-save-state').textContent='组件布局修改尚未保存';});
  const clockPreview=$('#desktop-clock-editor-canvas');let clockWidgetGesture=null;clockPreview.addEventListener('pointerdown',event=>{const tile=event.target.closest('[data-clock-widget]');if(!tile||tile.dataset.locked==='true')return;const rect=clockPreview.getBoundingClientRect(),widget=activeClockLayout().widgets.find(item=>item.id===tile.dataset.clockWidget);if(!widget)return;captureClockEditorSnapshot();clockWidgetGesture={id:widget.id,resize:Boolean(event.target.closest('[data-resize-widget]')),pointerId:event.pointerId,x:event.clientX,y:event.clientY,rect,startX:Number(widget.x),startY:Number(widget.y),startW:Number(widget.w),startH:Number(widget.h)};clockPreview.setPointerCapture?.(event.pointerId);event.preventDefault();});clockPreview.addEventListener('pointermove',event=>{if(!clockWidgetGesture||clockWidgetGesture.pointerId!==event.pointerId)return;const widget=activeClockLayout().widgets.find(item=>item.id===clockWidgetGesture.id);if(!widget)return;const dx=(event.clientX-clockWidgetGesture.x)/clockWidgetGesture.rect.width*100,dy=(event.clientY-clockWidgetGesture.y)/clockWidgetGesture.rect.height*100;if(clockWidgetGesture.resize){widget.w=Math.max(10,Math.min(100-clockWidgetGesture.startX,clockWidgetGesture.startW+dx));widget.h=Math.max(10,Math.min(100-clockWidgetGesture.startY,clockWidgetGesture.startH+dy));}else{widget.x=Math.max(0,Math.min(100-clockWidgetGesture.startW,clockWidgetGesture.startX+dx));widget.y=Math.max(0,Math.min(100-clockWidgetGesture.startH,clockWidgetGesture.startY+dy));}const tile=clockPreview.querySelector(`[data-clock-widget="${CSS.escape(widget.id)}"]`);if(tile){tile.style.left=`${widget.x}%`;tile.style.top=`${widget.y}%`;tile.style.width=`${widget.w}%`;tile.style.height=`${widget.h}%`;}});const finishClockWidgetGesture=event=>{if(!clockWidgetGesture||event.pointerId!==clockWidgetGesture.pointerId)return;clockWidgetGesture=null;renderClockWidgets();clockWallpaperDirty=true;$('#display-settings-save-state').textContent='组件布局修改尚未保存';};clockPreview.addEventListener('pointerup',finishClockWidgetGesture);clockPreview.addEventListener('pointercancel',finishClockWidgetGesture);clockPreview.addEventListener('lostpointercapture',finishClockWidgetGesture);
  $('#desktop-clock-save').addEventListener('click',async()=>{syncClockLayoutConfig();if(!await persistDisplaySettings())return;clockWallpaperDirty=false;clockEditorSavedSnapshot=JSON.stringify(displaySettings);toast(displayStatus?.online?'桌面时钟布局已保存，等待大屏确认。':'布局已保存；大屏离线，连接后同步。',displayStatus?.online?'success':'info');});
  $('#desktop-clock-undo').addEventListener('click',()=>{if(!clockEditorUndo.length)return;clockEditorRedo.push(JSON.stringify({layouts:displaySettings.desktop_clock_layouts,active:displaySettings.desktop_clock_active_layout_id,config:Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]]))}));const snapshot=clockEditorUndo.pop();const value=JSON.parse(snapshot);displaySettings.desktop_clock_layouts=value.layouts;displaySettings.desktop_clock_active_layout_id=value.active;Object.assign(displaySettings,value.config);clockWallpaperDirty=true;syncDisplaySettingsForm();renderClockEditor();});
  $('#desktop-clock-redo').addEventListener('click',()=>{if(!clockEditorRedo.length)return;clockEditorUndo.push(JSON.stringify({layouts:displaySettings.desktop_clock_layouts,active:displaySettings.desktop_clock_active_layout_id,config:Object.fromEntries(desktopClockConfigKeys.map(key=>[key,displaySettings[key]]))}));const value=JSON.parse(clockEditorRedo.pop());displaySettings.desktop_clock_layouts=value.layouts;displaySettings.desktop_clock_active_layout_id=value.active;Object.assign(displaySettings,value.config);clockWallpaperDirty=true;syncDisplaySettingsForm();renderClockEditor();});
  $('#desktop-clock-cancel').addEventListener('click',()=>{if(!clockEditorSavedSnapshot)return;displaySettings=JSON.parse(clockEditorSavedSnapshot);clockWallpaperDirty=false;syncDisplaySettingsForm();renderClockEditor();});
  for(const id of ['clock-wallpaper-fit','clock-wallpaper-focus-x','clock-wallpaper-focus-y','clock-wallpaper-scale','clock-wallpaper-brightness','clock-wallpaper-blur','clock-wallpaper-overlay-color','clock-wallpaper-overlay','clock-wallpaper-interval','clock-wallpaper-transition']){$(`#${id}`).addEventListener('pointerdown',captureClockEditorSnapshot);$(`#${id}`).addEventListener('input',event=>{const map={'clock-wallpaper-fit':'fit','clock-wallpaper-focus-x':'focus_x','clock-wallpaper-focus-y':'focus_y','clock-wallpaper-scale':'scale','clock-wallpaper-brightness':'brightness','clock-wallpaper-blur':'blur','clock-wallpaper-overlay-color':'overlay_color','clock-wallpaper-overlay':'overlay','clock-wallpaper-interval':'interval_seconds','clock-wallpaper-transition':'transition'},key=map[id],layout=activeClockLayout();layout.wallpaper={...(layout.wallpaper||{}),[key]:event.currentTarget.type==='range'||event.currentTarget.type==='number'?Number(event.currentTarget.value):event.currentTarget.value};clockWallpaperDirty=true;renderWallpaperLibrary();updateClockAdminPreview();$('#display-settings-save-state').textContent='壁纸修改尚未保存';});}
  $('#clock-wallpaper-carousel-toggle').addEventListener('click',()=>{const layout=activeClockLayout();captureClockEditorSnapshot();const images=desktopClockMedia.map(item=>`custom:${item.id}`);if((layout.wallpaper.carousel||[]).length>1)layout.wallpaper.carousel=[];else{const current=layout.wallpaper.id;layout.wallpaper.carousel=[...(current? [current]:[]),...images.filter(id=>id!==current)].slice(0,20);}clockWallpaperDirty=true;renderWallpaperLibrary();$('#display-settings-save-state').textContent='轮播设置尚未保存';});
  $('#clock-font-upload').addEventListener('change',async event=>{const input=event.currentTarget,file=input.files?.[0];input.value='';if(!file)return;try{if(file.size>3*1024*1024)throw new Error('字体文件不能超过 3 MB。');const name=await window.ClassNoteUI.prompt('字体显示名称：',file.name.replace(/\.[^.]+$/,''));if(name===null)return;await api('/api/admin/desktop-clock/fonts',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream','X-Filename':encodeURIComponent(file.name),'X-Font-Name':encodeURIComponent(name.trim())},body:file});desktopClockFonts=await api('/api/admin/desktop-clock/fonts');renderClockFonts();toast('字体已上传到私有资源并同步至大屏。','success');}catch(error){toast(error.message,'error');}});
  const toastRegion = $('#toast-region');
  toastRegion.addEventListener('mouseenter', pauseToast); toastRegion.addEventListener('focusin', pauseToast);
  toastRegion.addEventListener('mouseleave', resumeToast); toastRegion.addEventListener('focusout', resumeToast);
  toastRegion.addEventListener('touchstart', pauseToast, { passive: true }); toastRegion.addEventListener('touchend', resumeToast, { passive: true });
  document.addEventListener('scroll', syncToastPosition, { capture: true, passive: true });
  window.addEventListener('resize', syncToastPosition, { passive: true });
  if ('ResizeObserver' in window && $('.app-topbar')) new ResizeObserver(syncToastPosition).observe($('.app-topbar'));
  syncToastPosition();
  $('#preview-dialog').addEventListener('click', event => { if (event.target === $('#preview-dialog')) closeDialog($('#preview-dialog')); });
  $('#quick-create').addEventListener('click', () => openEditor());
  $('#today-create').addEventListener('click', () => $('#today-create').dataset.hasDraft === 'true' ? openDraft(localDate()) : openEditor());
  $('#editor-back').addEventListener('click', leaveEditor);
  $('#editor-more').addEventListener('click', openMoreSheet);
  $('#save-draft').addEventListener('click', saveDraftNow);
  $('#publish-entry').addEventListener('click', openPreviewDialog);
  $('#preview-publish').addEventListener('click', publishCurrent);
  $('#preview-save').addEventListener('click', async () => { closeDialog($('#preview-dialog')); await saveDraftNow(); });
  $('#schedule-entry').addEventListener('click', scheduleCurrent);
  $('[data-new-schedule]').addEventListener('click', () => { openEditor(); $('#schedule-details').open = true; });
  $('#add-image').addEventListener('click', () => $('#image-file').click());
  $('#add-video').addEventListener('click', () => $('#video-file').click());
  $('#image-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $('#video-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $('#add-pdf').addEventListener('click',()=>$('#pdf-file').click());
  $('#pdf-file').addEventListener('change',event=>{uploadMedia(event.target.files?.[0]);event.target.value='';});
  $$('.editor-tools button').forEach(button => button.addEventListener('pointerdown', event => event.preventDefault()));
  $$('.editor-tools [data-format]').forEach(button => button.addEventListener('click', () => applyFormat(button.dataset.format)));
  $('#editor-form').elements.content.addEventListener('input', () => { updatePreview(); scheduleAutosave(); updateFormatStates(); });
  $('#editor-form').elements.content.addEventListener('select', updateFormatStates);
  $('#editor-form').elements.content.addEventListener('keyup', updateFormatStates);
  $('#editor-form').elements.content.addEventListener('click', updateFormatStates);
  $('#editor-form').elements.title.addEventListener('input', () => {
    $('#editor-heading').textContent = $('#editor-form').elements.title.value || (editorPublished ? '编辑知识点' : '新建知识点');
    $('#view-title').textContent = $('#editor-heading').textContent;
    updatePreview(); scheduleAutosave();
  });
  $('#editor-form').elements.date.addEventListener('change', () => { updatePreview(); scheduleAutosave(180); });
  $('#editor-form').elements.subject_id.addEventListener('change', () => { scheduleAutosave(180); });
  $('#editor-form').elements.tag_ids.addEventListener('change', () => { scheduleAutosave(180); });
  $('#editor-add-subject').addEventListener('click', async () => {
    const name = await window.ClassNoteUI.prompt('输入学科名称', '', { title: '新增学科', placeholder: '例如：数学', required: true });
    if (name === null) return;
    try {
      const subject = await api('/api/admin/knowledge/subjects', { method: 'POST', body: { name } });
      await loadKnowledgeMetadata({ force: true });
      $('#editor-subject').value = subject.id;
      scheduleAutosave(180);
      toast('学科已创建并选中。');
    } catch (error) { toast(error.message, 'error'); }
  });
  $('#editor-add-tag').addEventListener('click', async () => {
    const name = await window.ClassNoteUI.prompt('输入标签名称', '', { title: '新增标签', placeholder: '例如：易错题', required: true });
    if (name === null) return;
    try {
      const tag = await api('/api/admin/knowledge/tags', { method: 'POST', body: { name } });
      await loadKnowledgeMetadata({ force: true });
      const option = [...$('#editor-tags').options].find(item => item.value === tag.id);
      if (option) option.selected = true;
      scheduleAutosave(180);
      toast('标签已创建并选中。');
    } catch (error) { toast(error.message, 'error'); }
  });
  $('#publish-at').addEventListener('input', () => { const label = $('#schedule-details .schedule-label'); if (label) label.textContent = $('#publish-at').value ? new Date($('#publish-at').value).toLocaleString('zh-CN', { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit' }) : '定时发布'; });
  $('#library-search').addEventListener('input', () => {
    const value = $('#library-search').value.trim();
    if (libraryPage === 'home' && value) openLibrarySearch();
    if (libraryPage === 'search' && !value && !$('#filter-from').value && !$('#filter-to').value && !$('#filter-subject').value && !$('#filter-tag').value && !$('#filter-favorite').checked && !$('#filter-pinned').checked) { openLibraryHome(); loadLibraryHome(); return; }
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => libraryPage === 'search' ? loadLibrarySearch() : loadLibrary(), 240);
  });
  $('#filter-from').addEventListener('change', () => queueLibraryReload());
  $('#filter-to').addEventListener('change', () => queueLibraryReload());
  $('#filter-subject').addEventListener('change', () => queueLibraryReload());
  $('#filter-tag').addEventListener('change', () => queueLibraryReload());
  $('#filter-sort').addEventListener('change', () => queueLibraryReload());
  $('#filter-favorite').addEventListener('change', () => queueLibraryReload());
  $('#filter-pinned').addEventListener('change', () => queueLibraryReload());
  $('#clear-filters').addEventListener('click', () => {
    resetLibraryFilters();
    if (libraryPage === 'search' && !$('#library-search').value.trim()) { openLibraryHome(); loadLibraryHome(); }
    else if (libraryPage === 'search') loadLibrarySearch(); else loadLibrary();
  });
  $$('[data-collection]').forEach(button => button.addEventListener('click', () => openLibraryCollection(button.dataset.collection)));
  $$('.segment[data-library-mode]').forEach(button => button.addEventListener('click', async () => {
    libraryMode = button.dataset.libraryMode;
    libraryPage = 'collection';
    if (libraryMode !== 'published') setKnowledgeBulkMode(false, { clear: true });
    $('#library-list-title').textContent = libraryMode === 'drafts' ? '草稿' : '正式记录';
    $$('.segment[data-library-mode]').forEach(item => { const selected = item === button; item.classList.toggle('is-active', selected); item.setAttribute('aria-selected', String(selected)); });
    $('#calendar-toggle').disabled = libraryMode === 'drafts';
    if (libraryMode === 'drafts') { selectedClassCopyEntries.clear(); $('#calendar-view').hidden = true; $('#entry-list').hidden = false; }
    syncClassCopySelectionUi();
    await loadLibrary();
  }));
  $('#load-more').addEventListener('click', () => libraryPage === 'search' ? loadLibrarySearch({ append: true }) : loadLibrary({ append: true }));
  $('#calendar-toggle').addEventListener('click', () => {
    const calendar = $('#calendar-view'); calendar.hidden = !calendar.hidden;
    $('#entry-list').hidden = !calendar.hidden; $('#library-empty').hidden = true;
    if (!calendar.hidden) loadCalendar(); else loadLibrary();
  });
  $('#calendar-prev').addEventListener('click', () => {
    const [year, month] = calendarMonth.split('-').map(Number); const date = new Date(year, month - 2, 1);
    calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar();
  });
  $('#calendar-next').addEventListener('click', () => {
    const [year, month] = calendarMonth.split('-').map(Number); const date = new Date(year, month, 1);
    calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar();
  });
  $('#queue-clear').addEventListener('click', async () => {
    if (!await window.ClassNoteUI.confirm('清空展示队列？知识点本身会保留。')) return;
    try { await saveQueue([]); toast('展示队列已清空。'); } catch (error) { toast(error.message, 'error'); }
  });
  $('#queue-add-entry').addEventListener('click', () => { setView('library'); openLibraryCollection('published'); });
  $('#sync-display').addEventListener('click', syncDisplay);
  $('#control-sync').addEventListener('click', syncDisplay);
  $('#display-settings-open').addEventListener('click', () => setDisplaySettingsPage(true));
  $('#display-target-picker-button').addEventListener('click',event=>{
    const open=event.currentTarget.getAttribute('aria-expanded')!=='true';
    setDisplayTargetPicker(open);
    if(open&&classDevicesLoadError)void loadClassDevices();
  });
  $('#display-target-refresh').addEventListener('click',()=>void loadClassDevices());
  $('#class-device-refresh').addEventListener('click',()=>void loadClassDevices());
  $('#display-target-select').addEventListener('change', async event => {
    activeDisplayTerminalId=event.currentTarget.value||'';
    try{if(activeDisplayTerminalId)localStorage.setItem(`classnote.display-target.${activeClassId}`,activeDisplayTerminalId);}catch{}
    renderDisplayTargets();
    updateClassPreviewLinks();
    await reloadSelectedDisplay();
    setDisplayTargetPicker(false);
  });
  $('#global-device-capsule').addEventListener('click',()=>setGlobalDevicePanel(!globalDevicePanelOpen));
  $('#global-command-toggle').addEventListener('click',event=>{
    const button=event.currentTarget,list=$('#global-command-list'),open=button.getAttribute('aria-expanded')!=='true';
    button.setAttribute('aria-expanded',String(open));if(list)list.hidden=!open;
  });
  $('#global-command-dismiss').addEventListener('click',()=>{
    globalCommandTasks=globalCommandTasks.filter(item=>!['failed','expired'].includes(item.status));saveGlobalCommandTasks();renderGlobalCommandTasks();
  });
  $('#global-command-list').addEventListener('click',event=>{const button=event.target.closest('[data-retry-command]');if(button)retryGlobalCommand(button.dataset.retryCommand);});
  document.addEventListener('click',event=>{if(!$('#global-device-control')?.contains(event.target))setGlobalDevicePanel(false);});
  document.addEventListener('pointerdown',event=>{const picker=$('#display-target-picker');if(picker&&!picker.contains(event.target))setDisplayTargetPicker(false);});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&$('#display-target-picker-button')?.getAttribute('aria-expanded')==='true'){
      event.preventDefault();event.stopPropagation();setDisplayTargetPicker(false);$('#display-target-picker-button').focus({preventScroll:true});return;
    }
    if(event.key==='Escape'&&globalDevicePanelOpen){setGlobalDevicePanel(false);$('#global-device-capsule').focus({preventScroll:true});}
  });
  window.visualViewport?.addEventListener('resize',updateGlobalFloatVisibility);
  window.visualViewport?.addEventListener('scroll',updateGlobalFloatVisibility);
  window.addEventListener('resize',updateGlobalFloatVisibility);
  document.addEventListener('toggle',event=>{if(event.target instanceof HTMLDialogElement)updateGlobalFloatVisibility();},true);
  $('#display-batch-select-online').addEventListener('click',()=>{
    const onlineIds=new Set(classDevices.filter(device=>device.status==='bound'&&device.online_state==='online').map(device=>device.terminal_id));
    selectedBatchTerminalIds=onlineIds;
    document.querySelectorAll('[data-batch-terminal-id]').forEach(input=>{input.checked=onlineIds.has(input.dataset.batchTerminalId);});
    updateBatchSelectionCount();
    if(!onlineIds.size)toast('当前没有在线大屏。','info');
  });
  $('#display-batch-clear').addEventListener('click',()=>{selectedBatchTerminalIds.clear();document.querySelectorAll('[data-batch-terminal-id]').forEach(input=>{input.checked=false;});updateBatchSelectionCount();});
  $('#display-batch-devices').addEventListener('change',event=>{const input=event.target.closest?.('[data-batch-terminal-id]');if(!input)return;if(input.checked)selectedBatchTerminalIds.add(input.dataset.batchTerminalId);else selectedBatchTerminalIds.delete(input.dataset.batchTerminalId);updateBatchSelectionCount();});
  $('#display-batch-operation').addEventListener('change',event=>{
    const modeField=$('#display-batch-mode-field');const isMode=event.currentTarget.value==='mode';
    modeField.hidden=!isMode;
    $('#display-batch-apply').lastChild.textContent=isMode?'应用至所选大屏':'执行于所选大屏';
  });
  $('#display-batch-results').addEventListener('click',event=>{
    const button=event.target.closest?.('[data-batch-retry]');if(!button)return;
    let targets=[];try{targets=JSON.parse(button.dataset.targets||'[]');}catch{}
    if(!Array.isArray(targets)||!targets.length)return;
    button.disabled=true;button.textContent='正在重新提交…';
    void applyDisplayModeToBatch({targets,operation:button.dataset.operation,mode:button.dataset.mode}).finally(()=>{if(button.isConnected){button.disabled=false;button.textContent=`仅重试 ${targets.length} 台未完成终端`;}});
  });
  $('#display-batch-apply').addEventListener('click',()=>void applyDisplayModeToBatch());
  $('#dashboard-clock-toggle').addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    const previousSettings = displaySettings;
    const previousStatus = displayStatus;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const currentMode = currentDisplaySettingsMode();
    const nextMode = currentMode === 'desktop_clock' ? (dashboardPreviousMode || 'standard') : 'desktop_clock';
    displaySettings = { ...displaySettings, mode: nextMode };
    if (displayStatus) displayStatus = { ...displayStatus, sync_status: 'waiting' };
    syncDisplaySettingsForm();
    try {
      if (await persistDisplaySettings()) {
        toast(displayStatus?.online ? `${nextMode === 'desktop_clock' ? '已切换至桌面时钟' : '已恢复知识展示'}，等待大屏确认。` : `设置已保存；大屏离线，连接后同步。`, 'info');
        void pollDisplayStatus();
      } else {
        displaySettings = previousSettings;
        displayStatus = previousStatus;
        syncDisplaySettingsForm();
      }
    } catch (error) {
      displaySettings = previousSettings;
      displayStatus = previousStatus;
      syncDisplaySettingsForm();
      toast(error.message || '桌面展示切换失败，请重试。', 'error');
    } finally { button.disabled = false; button.removeAttribute('aria-busy'); }
  });
  $$('[data-open-display-settings]').forEach(button => button.addEventListener('click', () => {
    setView('queue'); setDisplaySettingsPage(true);
    const category = button.dataset.openDisplaySettings;
    if (category) setDisplaySettingsSubpage(category);
  }));
  $$('[data-open-auto-display]').forEach(button => button.addEventListener('click', () => {
    setView('queue'); setDisplaySettingsPage(true);
    window.setTimeout(() => setDisplaySettingsSubpage('paging'), 120);
  }));
  $('#display-settings-back').addEventListener('click', () => {
    if (displaySettingsCurrentSubpage) {
      displaySettingsCurrentSubpage = '';
      $('#display-settings-home').hidden = false;
      $$('#display-settings-subpages [data-config-page]').forEach(subpage => { subpage.hidden = true; });
      $('#display-settings-heading').textContent = '大屏外观与展示';
      $('#display-settings-back').setAttribute('aria-label', '返回展示控制');
      document.querySelector('.admin-main')?.scrollTo({ top:displaySettingsHomeScroll, behavior:'instant' });
      return;
    }
    setDisplaySettingsPage(false);
  });
  $('#display-config-undo').addEventListener('click',event=>applyDisplayConfigHistoryAction('undo',event.currentTarget));
  $('#display-config-redo').addEventListener('click',event=>applyDisplayConfigHistoryAction('redo',event.currentTarget));
  $('#display-config-save-preset').addEventListener('click',async event=>{const name=await window.ClassNoteUI.prompt('为当前大屏设置预设命名：');if(!name?.trim())return;const button=event.currentTarget;button.disabled=true;try{await api('/api/admin/display-config/presets',{method:'POST',body:{name:name.trim(),settings:displaySettings}});await loadDisplayConfigTools();toast('展示预设已保存。');}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  for (const action of ['start', 'pause', 'resume', 'reset']) {
    const button = document.getElementById(`countdown-${action}`);
    button?.addEventListener('click', () => runCountdownAction(action, button));
  }
  const timerForm = $('#timer-center-form');
  timerForm.elements.timer_type.addEventListener('change', () => { updateTimerFields(); renderTimerCenter(); });
  $('#timer-configure').addEventListener('click', event => runTimerToolAction('configure', event.currentTarget));
  for (const action of ['start', 'pause', 'resume', 'reset', 'end']) {
    $(`#timer-${action}`).addEventListener('click', event => runTimerToolAction(action, event.currentTarget));
  }
  $$('[data-timer-preset]').forEach(button => button.addEventListener('click', () => {
    timerForm.elements.timer_type.value = 'countdown';
    timerForm.elements.duration_minutes.value = String(Number(button.dataset.timerPreset) / 60);
    updateTimerFields();
  }));
  $$('[data-display-quick]').forEach(button => button.addEventListener('click', () => toggleDisplayQuick(button.dataset.displayQuick, button)));
  const displaySettingsPage = $('#display-settings-page');
  function bindDisplaySettingInput(input, delay) {
    const update = delay => {
      const key = input.dataset.displaySetting;
      const value = input.type === 'checkbox' ? input.checked
        : input.type === 'range' || input.type === 'number' ? Number(input.value)
          : key === 'countdown_target_at' && input.value ? new Date(input.value).toISOString() : input.value;
      displaySettings = { ...displaySettings, [key]: value };
      updateDisplaySettingOutput(key, value);
      if (key.startsWith('desktop_clock_')) {
        syncClockLayoutConfig();
        clockWallpaperDirty = true;
        updateClockAdminPreview();
        $('#display-settings-save-state').textContent = '桌面时钟修改尚未保存';
      } else queueDisplaySettingsSave(delay);
    };
    update(delay);
  }
  displaySettingsPage?.addEventListener('input', event => {
    const input = event.target.closest?.('[data-display-setting]');
    if (input) bindDisplaySettingInput(input, input.type === 'range' ? 350 : 180);
  });
  displaySettingsPage?.addEventListener('change', event => {
    const input = event.target.closest?.('[data-display-setting]');
    if (input) bindDisplaySettingInput(input, 0);
  });
  $('#display-source').addEventListener('change', async () => {
    try {
      await saveDisplayControl({ source: $('#display-source').value, entry_id: null, page: 1 });
      updateDisplayEntryOptions();
      toast(controlOutcome('内容来源'), displayStatus?.online ? 'success' : 'info');
    } catch (error) { toast(error.message, 'error'); }
  });
  $('#display-entry-select').addEventListener('change', async () => {
    const entryId = $('#display-entry-select').value ? Number($('#display-entry-select').value) : null;
    try { await saveDisplayControl({ source: $('#display-source').value, entry_id: entryId, page: 1 }); toast(controlOutcome('内容切换指令'), displayStatus?.online ? 'success' : 'info'); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#remote-entry-previous').addEventListener('click', () => moveRemoteEntry(-1));
  $('#remote-entry-next').addEventListener('click', () => moveRemoteEntry(1));
  $('#remote-page-previous').addEventListener('click', () => moveRemotePage(-1));
  $('#remote-page-next').addEventListener('click', () => moveRemotePage(1));
  $('#display-settings-back').addEventListener('keydown', event => { if (event.key === 'Escape') setDisplaySettingsPage(false); });
  $('#display-settings-reset').addEventListener('click', async event => {
    const confirmed = await window.ClassNoteUI.confirm('恢复默认会重置大屏展示模式、排版、时钟、倒计时和待机设置。当前配置会保留在配置历史中，可随后撤销。');
    if (!confirmed) return;
    const button = event.currentTarget;
    if (button.disabled) return;
    const snapshot = { ...displaySettings };
    button.disabled = true;
    displaySettings = { ...defaultDisplaySettings };
    syncDisplaySettingsForm();
    try {
      if (await persistDisplaySettings()) {
        await loadDisplayConfigTools();
        toast('大屏设置已恢复默认，可在“配置预设与撤销”中撤销。', 'success');
        void pollDisplayStatus();
      } else {
        displaySettings = snapshot;
        syncDisplaySettingsForm();
      }
    } finally { button.disabled = false; }
  });
  $('#refresh-logs').addEventListener('click', async () => {
    try { renderLogs(await api('/api/admin/logs')); } catch (error) { toast(error.message, 'error'); }
  });
  $('#backup-refresh').addEventListener('click', () => { void loadBackups(); });
  $('#backup-create').addEventListener('click', async event => {
    const button=event.currentTarget; if(button.disabled)return; button.disabled=true; button.setAttribute('aria-busy','true');
    try { const result=await api('/api/admin/backups',{method:'POST',body:{}}); await loadBackups(); toast(result.message||'备份已创建并保存到私有存储。','success'); }
    catch(error) { toast(error.message||'备份创建失败。','error'); }
    finally { button.disabled=false; button.removeAttribute('aria-busy'); }
  });
  $('#import-file').addEventListener('change', event => importFile(event.target.files?.[0]));
  $('#check-integrity').addEventListener('click', integrityCheck);
  $('#course-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const id = form.elements.id.value;
    const body = { weekday: Number(form.elements.weekday.value), title: form.elements.title.value, start_time: form.elements.start_time.value, end_time: form.elements.end_time.value, notes: form.elements.notes.value };
    const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
    try { await api(id ? `/api/admin/courses/${id}` : '/api/admin/courses', { method: id ? 'PUT' : 'POST', body }); form.reset(); closeCourseForm(); loadedViews.delete('courses'); await loadCourses(); toast('课程安排已保存。'); }
    catch (error) { toast(error.message, 'error'); }
    finally { submit.disabled = false; }
  });
  $('#course-add').addEventListener('click',()=>editCourse());
  $('#course-today').addEventListener('click',()=>{
    const scroll=$('.course-grid-scroll'),host=$('#course-week-grid');if(!scroll||!host)return;
    const day=new Date().getDay()||7,lane=host.querySelector(`.course-day-lane[data-weekday="${day}"]`);if(!lane)return;
    const minute=new Date().getHours()*60+new Date().getMinutes(),start=Number(host.dataset.startMinute||420),scale=Number(host.style.getPropertyValue('--course-px-minute'))||coursePixelsPerMinute;
    scroll.scrollTo({left:Math.max(0,lane.offsetLeft-(scroll.clientWidth-lane.clientWidth)/2),top:Math.max(0,(minute-start)*scale-scroll.clientHeight/3),behavior:'smooth'});
  });
  const changeCourseTimelineZoom=delta=>{const scroll=$('.course-grid-scroll'),left=scroll?.scrollLeft||0,top=scroll?.scrollTop||0;coursePixelsPerMinute=Math.max(.75,Math.min(2,Math.round((coursePixelsPerMinute+delta)*100)/100));renderCourseGrid();if(scroll)requestAnimationFrame(()=>scroll.scrollTo({left,top,behavior:'instant'}));};
  $('#course-zoom-in').addEventListener('click',()=>changeCourseTimelineZoom(.15));
  $('#course-zoom-out').addEventListener('click',()=>changeCourseTimelineZoom(-.15));
  $('#course-detail-close').addEventListener('click',()=>closeDialog($('#course-detail-dialog')));
  $('#course-detail-dialog').addEventListener('click',event=>{if(event.target===event.currentTarget)closeDialog(event.currentTarget);});
  $('#course-detail-edit').addEventListener('click',()=>{const course=selectedCourseDetails();if(!course)return;closeDialog($('#course-detail-dialog'));editCourse(course);});
  $('#course-detail-copy').addEventListener('click',async event=>{const course=selectedCourseDetails(),button=event.currentTarget;if(!course||button.disabled)return;button.disabled=true;try{const copied=await api('/api/admin/courses',{method:'POST',body:{weekday:course.weekday,title:course.title,start_time:course.start_time,end_time:course.end_time,notes:course.notes||''}});courseRows.push(copied);renderCourseGrid();closeDialog($('#course-detail-dialog'));toast('课程已复制到当天。');}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $('#course-detail-delete').addEventListener('click',async event=>{const course=selectedCourseDetails(),button=event.currentTarget;if(!course||button.disabled)return;if(!await window.ClassNoteUI.confirm(`删除“${course.title}”课程安排？`,{confirmText:'删除',danger:true}))return;button.disabled=true;try{await api(`/api/admin/courses/${course.id}`,{method:'DELETE'});courseRows=courseRows.filter(item=>Number(item.id)!==Number(course.id));renderCourseGrid();closeDialog($('#course-detail-dialog'));toast('课程安排已删除。');}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $('#course-form-close').addEventListener('click',()=>closeCourseForm({reset:true}));
  $('#course-week-grid').addEventListener('click',event=>{
    const lane=event.target.closest('.course-day-lane');if(!lane||event.target.closest('.course-grid-item'))return;
    const rect=lane.getBoundingClientRect(),start=Number($('#course-week-grid').dataset.startMinute||420),raw=start+(event.clientY-rect.top)/1.15,minute=Math.max(0,Math.min(1435,Math.round(raw/5)*5));
    editCourse({weekday:Number(lane.dataset.weekday),start_time:courseClock(minute),end_time:courseClock(Math.min(1439,minute+45))});
  });
  let activeCourseDrag=null,courseDraggedAt=0;
  $('#course-week-grid').addEventListener('click',event=>{const block=event.target.closest('.course-grid-item');if(!block)return;if(Date.now()-courseDraggedAt<350){event.preventDefault();return;}const course=courseRows.find(item=>String(item.id)===block.dataset.courseId);if(course)openCourseDetails(course);});
  $('#course-week-grid').addEventListener('pointerdown',event=>{
    const block=event.target.closest('.course-grid-item');if(!block||event.target.closest('.course-grid-actions')||event.button!==0)return;
    const course=courseRows.find(item=>String(item.id)===block.dataset.courseId);if(!course)return;
    const rect=block.getBoundingClientRect();activeCourseDrag={course,block,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,sourceWeekday:Number(course.weekday),targetWeekday:Number(course.weekday),targetStart:courseMinute(course.start_time),duration:courseMinute(course.end_time)-courseMinute(course.start_time),ghost:null,dragging:false};
    const move=moveEvent=>{if(!activeCourseDrag||moveEvent.pointerId!==activeCourseDrag.pointerId)return;const state=activeCourseDrag;if(!state.dragging&&Math.hypot(moveEvent.clientX-state.startX,moveEvent.clientY-state.startY)<7)return;if(!state.dragging){state.dragging=true;const host=$('#course-week-grid'),hostRect=host.getBoundingClientRect();state.ghost=state.block.cloneNode(true);state.ghost.classList.add('is-course-drag-ghost');state.ghost.querySelector('.course-grid-actions')?.remove();state.ghost.style.position='absolute';state.ghost.style.margin='0';state.ghost.style.right='auto';state.ghost.style.left='0';state.ghost.style.top='0';state.ghost.style.width=`${state.block.getBoundingClientRect().width}px`;state.ghost.style.height=state.block.style.height;state.ghost.style.pointerEvents='none';state.block.style.pointerEvents='none';state.ghost.style.transform='translate3d(0,0,0)';host.append(state.ghost);state.block.classList.add('is-course-drag-source');}
      const host=$('#course-week-grid'),hostRect=host.getBoundingClientRect(),lane=document.elementFromPoint(moveEvent.clientX,moveEvent.clientY)?.closest('.course-day-lane');if(lane){const laneRect=lane.getBoundingClientRect(),minimum=Number(host.dataset.startMinute||420);state.targetWeekday=Number(lane.dataset.weekday);state.targetStart=Math.max(0,Math.min(1439-state.duration,Math.round((minimum+(moveEvent.clientY-laneRect.top-state.offsetY)/1.15)/5)*5));const left=laneRect.left-hostRect.left+Math.max(0,Math.min(laneRect.width-state.block.getBoundingClientRect().width,moveEvent.clientX-laneRect.left-state.offsetX));const top=44+(state.targetStart-minimum)*1.15;state.ghost.style.transform=`translate3d(${left}px,${top}px,0)`;state.ghost.dataset.weekday=String(state.targetWeekday);}};
    const finish=async upEvent=>{if(!activeCourseDrag||upEvent.pointerId!==activeCourseDrag.pointerId)return;const state=activeCourseDrag;activeCourseDrag=null;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);state.block.classList.remove('is-course-drag-source');state.block.style.pointerEvents='';state.ghost?.remove();if(!state.dragging)return;courseDraggedAt=Date.now();if(state.targetWeekday===state.sourceWeekday&&state.targetStart===courseMinute(state.course.start_time))return;const start=courseClock(state.targetStart),end=courseClock(state.targetStart+state.duration);try{await api(`/api/admin/courses/${state.course.id}`,{method:'PUT',body:{weekday:state.targetWeekday,title:state.course.title,start_time:start,end_time:end,notes:state.course.notes||''}});await loadCourses();toast(`已调整至${weekdayNames[state.targetWeekday]} ${start}–${end}。`);}catch(error){await loadCourses();toast(error.message,'error');}};
    const cancel=cancelEvent=>{if(!activeCourseDrag||cancelEvent.pointerId!==activeCourseDrag.pointerId)return;const state=activeCourseDrag;activeCourseDrag=null;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);state.block.classList.remove('is-course-drag-source');state.block.style.pointerEvents='';state.ghost?.remove();};
    window.addEventListener('pointermove',move,{passive:true});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);
  });
  $('#course-copy-day').addEventListener('click',async()=>{
    try{const days=weekdayNames.slice(1).map((label,index)=>({value:index+1,label}));const source=await window.ClassNoteUI.choose('选择要复制的星期',days);if(source===null)return;const targets=days.filter(item=>item.value!==Number(source));const target=await window.ClassNoteUI.choose('复制到哪个星期',targets);if(target===null)return;await api('/api/admin/courses/copy-day',{method:'POST',body:{source_weekday:Number(source),target_weekday:Number(target)}});await loadCourses();toast('整天课程已复制。');}
    catch(error){toast(error.message,'error');}
  });
  $('#course-template-save').addEventListener('click',async()=>{
    const name=await window.ClassNoteUI.prompt('为当前整周课程安排命名','',{title:'保存课程表模板',placeholder:'例如：春季学期',required:true});if(name===null)return;
    try{await api('/api/admin/course-templates',{method:'POST',body:{name,courses:courseRows.map(({weekday,title,start_time,end_time,notes})=>({weekday,title,start_time,end_time,notes}))}});await loadCourseTemplates();toast('课程表模板已保存。');}
    catch(error){toast(error.message,'error');}
  });
  $('#course-template-apply').addEventListener('click',async()=>{
    const id=$('#course-template-select').value,template=courseTemplates.find(item=>item.id===id);if(!template){toast('请先选择课程表模板。','info');return;}
    if(!await window.ClassNoteUI.confirm(`应用“${template.name}”将替换当前整周 ${courseRows.length} 条课程安排，模板包含 ${template.courses.length} 条。`,{title:'覆盖整周课程表',confirmText:'应用模板',danger:true}))return;
    try{await api(`/api/admin/course-templates/${encodeURIComponent(id)}/apply`,{method:'POST',body:{confirm_replace:true}});await loadCourses();toast('课程表模板已应用。');}
    catch(error){toast(error.message,'error');}
  });
  $('#course-template-delete').addEventListener('click',async()=>{const id=$('#course-template-select').value,template=courseTemplates.find(item=>item.id===id);if(!template){toast('请先选择课程表模板。','info');return;}if(!await window.ClassNoteUI.confirm(`删除课程表模板“${template.name}”？`,{confirmText:'删除',danger:true}))return;try{await api(`/api/admin/course-templates/${encodeURIComponent(id)}`,{method:'DELETE'});await loadCourseTemplates();toast('课程表模板已删除。');}catch(error){toast(error.message,'error');}});
  $('#task-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const id = form.elements.id.value;
    const body = { title: form.elements.title.value, content: form.elements.content.value, subject_id: form.elements.subject_id.value || '', due_date: form.elements.due_date.value, status: form.elements.status.value || 'open', repeat_rule: form.elements.repeat_rule.value || 'none', priority: form.elements.priority.value || 'normal', pinned: form.elements.pinned.checked, show_on_display: form.elements.show_on_display.checked };
    const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
    try { await api(id ? `/api/admin/tasks/${id}` : '/api/admin/tasks', { method: id ? 'PUT' : 'POST', body }); form.reset(); form.hidden = true; loadedViews.delete('tasks'); await loadTasks(); toast(id ? '学习任务已更新。' : '学习任务已保存。', 'success'); }
    catch (error) { toast(error.message, 'error'); }
    finally { submit.disabled = false; }
  });
  $('#task-create')?.addEventListener('click', () => openTaskEditor());
  $('#task-form [name="repeat_rule"]')?.addEventListener('change', () => syncTaskRepeatRule($('#task-form')));
  $('#task-form')?.addEventListener('reset', () => requestAnimationFrame(() => syncTaskRepeatRule($('#task-form'))));
  $('#task-editor-cancel')?.addEventListener('click', async () => {
    const form = $('#task-form');
    const changed = Boolean(form.elements.id.value || form.elements.title.value.trim() || form.elements.content.value.trim() || form.elements.subject_id.value || form.elements.due_date.value || form.elements.repeat_rule.value !== 'none' || form.elements.priority.value !== 'normal' || form.elements.pinned.checked || form.elements.show_on_display.checked);
    if (changed && !await window.ClassNoteUI.confirm('放弃当前任务编辑内容？')) return;
    form.reset(); form.hidden = true;
  });
  $('#task-filter')?.addEventListener('change', () => { taskSelectedIds.clear(); renderTasks(); });
  $('#task-sort')?.addEventListener('change', renderTasks);
  $('#task-scope')?.addEventListener('change', () => {
    taskSelectedIds.clear();
    $('#task-batch-result').hidden = true;
    loadedViews.delete('tasks');
    void loadTasks();
  });
  $('#task-batch-toggle')?.addEventListener('click', () => {
    taskBatchMode = !taskBatchMode;
    taskSelectedIds.clear();
    renderTasks();
  });
  $('#task-batch-cancel')?.addEventListener('click', () => {
    taskBatchMode = false;
    taskSelectedIds.clear();
    renderTasks();
  });
  $('#task-list')?.addEventListener('change', event => {
    const input = event.target.closest('[data-task-select]');
    if (!input) return;
    const id = Number(input.dataset.taskSelect);
    if (input.checked) taskSelectedIds.add(id); else taskSelectedIds.delete(id);
    input.closest('.teaching-row')?.classList.toggle('is-selected',input.checked);
    syncTaskBatchToolbar();
  });
  $('#task-select-all')?.addEventListener('change', event => {
    for (const input of $('#task-list').querySelectorAll('[data-task-select]')) {
      const id = Number(input.dataset.taskSelect);
      if (event.currentTarget.checked) taskSelectedIds.add(id); else taskSelectedIds.delete(id);
    }
    renderTasks();
  });
  $('#task-batch-apply')?.addEventListener('click', async () => {
    const ids = [...taskSelectedIds];
    const action = $('#task-batch-action').value;
    if (!ids.length) return;
    if (['trash','permanent','archive'].includes(action) && !await window.ClassNoteUI.confirm(
      `${action === 'permanent' ? '永久删除' : action === 'trash' ? '移入回收站' : '归档'}所选 ${ids.length} 项任务？${action === 'permanent' ? '此操作无法撤销。' : ''}`,
      { confirmText: action === 'permanent' ? '永久删除' : action === 'trash' ? '移入回收站' : '归档', danger: action !== 'archive' }
    )) return;
    const button = $('#task-batch-apply');
    button.disabled = true;
    try {
      const response = await api('/api/admin/tasks/batch',{method:'POST',body:{action,ids}});
      const failed = response.results.filter(item => !item.success);
      taskSelectedIds = new Set(failed.map(item => Number(item.id)));
      if (!failed.length) taskBatchMode = false;
      const box = $('#task-batch-result');
      $('#task-batch-result-summary').textContent = failed.length ? `成功 ${response.succeeded} 项，失败 ${failed.length} 项。失败项已保留勾选，可修正后重试。` : `已完成 ${response.succeeded} 项任务。`;
      const details = $('#task-batch-result-details');
      details.replaceChildren();
      for (const item of failed.slice(0,12)) {
        const line = element('li','',`${item.title || `任务 ${item.id}`}：${item.error || '操作失败'}`);
        line.dataset.success = 'false';
        details.append(line);
      }
      if (failed.length > 12) details.append(element('li','',`另有 ${failed.length - 12} 项失败，已保留在所选任务中。`));
      details.hidden = failed.length === 0;
      box.hidden = false;
      loadedViews.delete('tasks');
      await loadTasks();
      toast(failed.length ? `批量处理 ${response.succeeded}/${response.requested} 项，${failed.length} 项未完成。` : `已处理 ${response.succeeded} 项任务。`,failed.length?'error':'success');
    } catch (error) { toast(error.message,'error'); }
    finally { button.disabled = taskSelectedIds.size === 0; }
  });
  $('#announcement-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const id = form.elements.id.value; const mode = form.elements.publish_mode.value || 'immediate';
    const scheduledValue = form.elements.scheduled_at.value;
    form.elements.scheduled_at.setCustomValidity(mode === 'scheduled' && (!scheduledValue || new Date(scheduledValue).getTime() <= Date.now()) ? '请选择一个晚于当前时间的计划展示时间。' : '');
    if (!form.reportValidity()) return;
    const body = { ...announcementValues(form, mode), publish_now: mode === 'immediate', preserve_status: mode === 'keep' };
    const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
    try {
      await api(id ? `/api/admin/announcements/${id}` : '/api/admin/announcements', { method: id ? 'PUT' : 'POST', body });
      form.reset(); form.hidden = true; delete form.dataset.keepStoredStatus; setAnnouncementMode(form, 'immediate');
      loadedViews.delete('announcements'); await loadAnnouncements();
      toast(mode === 'immediate' ? '公告已发布，大屏会在下一次同步时显示。' : mode === 'scheduled' ? '公告已保存，按计划展示。' : mode === 'keep' ? '公告已更新并保持原状态。' : '公告已保存为草稿。', 'success');
    }
    catch (error) { toast(error.message, 'error'); }
    finally { submit.disabled = false; }
  });
  $('#announcement-form').elements.publish_mode.addEventListener('change', () => syncAnnouncementMode($('#announcement-form')));
  $('#announcement-form').addEventListener('reset', () => queueMicrotask(() => {
    const form = $('#announcement-form'); delete form.dataset.keepStoredStatus; setAnnouncementMode(form, 'immediate');
  }));
  $('#announcement-create')?.addEventListener('click', () => {
    const form = $('#announcement-form');
    if ($('#announcement-list-view')) $('#announcement-list-view').value = 'active';
    form.reset(); form.elements.id.value = ''; delete form.dataset.keepStoredStatus; setAnnouncementMode(form, 'immediate');
    form.querySelector('.announcement-advanced').open = false;
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.elements.content.focus({ preventScroll: true });
  });
  $('#announcement-editor-cancel')?.addEventListener('click', async () => {
    const form = $('#announcement-form');
    const hasDraft = Boolean(form.elements.id.value || form.elements.title.value.trim() || form.elements.content.value.trim() || form.elements.scheduled_at.value || form.elements.expires_at.value);
    if (hasDraft && !await window.ClassNoteUI.confirm('放弃当前公告编辑内容？')) return;
    form.reset(); form.hidden = true;
  });
  $('#announcement-list-view')?.addEventListener('change', () => void loadAnnouncements());
  const specialForm=$('#special-form');
  specialForm.elements.action.addEventListener('change',()=>{const cancel=specialForm.elements.action.value==='cancel';$('#special-add-fields').hidden=cancel;$('#special-cancel-field').hidden=!cancel;});
  specialForm.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const cancel=form.elements.action.value==='cancel';const body={schedule_date:form.elements.schedule_date.value,action:form.elements.action.value,...(cancel?{course_id:Number(form.elements.course_id.value)}:{title:form.elements.title.value,start_time:form.elements.start_time.value,end_time:form.elements.end_time.value,notes:form.elements.notes.value})};try{await api('/api/admin/schedule-specials',{method:'POST',body});await loadScheduleSpecials();form.reset();form.elements.schedule_date.value=localDate();toast('临时课程安排已保存。');}catch(error){if(error.status===409&&error.data?.confirmation_required&&await window.ClassNoteUI.confirm(`${error.message}\n仍要添加这条临时课程吗？`)){try{await api('/api/admin/schedule-specials',{method:'POST',body:{...body,allow_conflict:true}});await loadScheduleSpecials();toast('临时课程安排已保存。');}catch(retryError){toast(retryError.message,'error');}}else toast(error.message,'error');}});
  const whiteboardCanvas=$('#admin-whiteboard-canvas');
  whiteboardCanvas.addEventListener('pointerdown',event=>{if(!whiteboardRemoteSessionId||!['IDLE','REMOTE_ACTIVE'].includes(whiteboardOwnership.state)||!event.isPrimary||(event.pointerType==='mouse'&&event.button!==0)||$('#whiteboard-tool').value==='select')return;const rect=whiteboardCanvas.getBoundingClientRect();if(!rect.width||!rect.height)return;event.preventDefault();whiteboardCanvas.setPointerCapture(event.pointerId);const tool=$('#whiteboard-tool').value;whiteboardDrawing={pointerId:event.pointerId,tool,color:$('#whiteboard-color').value,width:Number($('#whiteboard-width').value),points:[{x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}]};const ctx=whiteboardCanvas.getContext('2d'),ratio=whiteboardCanvas.width/rect.width;drawAdminWhiteboardStroke(ctx,whiteboardDrawing,whiteboardCanvas.width,whiteboardCanvas.height,ratio);});
  whiteboardCanvas.addEventListener('pointermove',event=>{if(!whiteboardDrawing||whiteboardDrawing.pointerId!==event.pointerId)return;event.preventDefault();const rect=whiteboardCanvas.getBoundingClientRect(),ratio=whiteboardCanvas.width/rect.width;const samples=event.getCoalescedEvents?.()||[event];for(const sample of samples){const point={x:Math.max(0,Math.min(1,(sample.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(sample.clientY-rect.top)/rect.height)),...(sample.pointerType==='pen'&&Number(sample.pressure)>0?{p:Math.max(.05,Math.min(1,Number(sample.pressure)))}:{})};if(window.ClassNoteWhiteboardGeometry?.SHAPE_TOOLS.has(whiteboardDrawing.tool)||['line','arrow','rect','ellipse'].includes(whiteboardDrawing.tool)){whiteboardDrawing.points=[whiteboardDrawing.points[0],point];drawAdminWhiteboard();continue;}const previous=whiteboardDrawing.points.at(-1);whiteboardDrawing.points.push(point);if(!previous)continue;drawAdminWhiteboardStroke(whiteboardCanvas.getContext('2d'),{...whiteboardDrawing,points:[previous,point]},whiteboardCanvas.width,whiteboardCanvas.height,ratio);}});
  const finishWhiteboard=async event=>{if(!whiteboardDrawing||whiteboardDrawing.pointerId!==event.pointerId)return;const drawing=whiteboardDrawing;whiteboardDrawing=null;const text=drawing.tool==='text'?await window.ClassNoteUI.prompt('输入要写入白板的文字：')||'':'';if(drawing.tool==='text'&&!text.trim()){drawAdminWhiteboard();return;}let points=drawing.points;if(points.length>1500){const stride=Math.ceil(points.length/1500);points=points.filter((_,index)=>index===0||index===points.length-1||index%stride===0);}void postWhiteboard('push',{stroke:{tool:drawing.tool,color:drawing.color,width:drawing.width,points,text}}).then(result=>{if(!result)drawAdminWhiteboard();});};
  const cancelWhiteboard=event=>{if(!whiteboardDrawing||whiteboardDrawing.pointerId!==event.pointerId)return;whiteboardDrawing=null;drawAdminWhiteboard();};
  whiteboardCanvas.addEventListener('pointerup',event=>void finishWhiteboard(event));whiteboardCanvas.addEventListener('pointercancel',cancelWhiteboard);whiteboardCanvas.addEventListener('lostpointercapture',cancelWhiteboard);
  $('#whiteboard-page-prev').addEventListener('click',()=>{const page=adminWhiteboardPage(),index=whiteboardDocument.pages.findIndex(item=>item.id===page.id);if(index>0)postWhiteboard('page_select',{page_id:whiteboardDocument.pages[index-1].id});});
  $('#whiteboard-page-next').addEventListener('click',()=>{const page=adminWhiteboardPage(),index=whiteboardDocument.pages.findIndex(item=>item.id===page.id);if(index<whiteboardDocument.pages.length-1)postWhiteboard('page_select',{page_id:whiteboardDocument.pages[index+1].id});});
  $('#whiteboard-page-count').addEventListener('click',async()=>{const page=adminWhiteboardPage(),value=await window.ClassNoteUI.prompt(`输入页码（1–${whiteboardDocument.pages.length}）`,String(whiteboardDocument.pages.findIndex(item=>item.id===page.id)+1)),target=whiteboardDocument.pages[Number(value)-1];if(target)postWhiteboard('page_select',{page_id:target.id});});
  $('#whiteboard-page-count').addEventListener('contextmenu',async event=>{event.preventDefault();const page=adminWhiteboardPage(),name=await window.ClassNoteUI.prompt('页面名称',page.name);if(name?.trim())postWhiteboard('page_rename',{page_id:page.id,name:name.trim()});});
  $('#whiteboard-page-add').addEventListener('click',()=>postWhiteboard('page_create'));
  $('#whiteboard-page-duplicate').addEventListener('click',()=>postWhiteboard('page_duplicate'));
  const reorderAdminWhiteboardPage=delta=>{const doc=normalizeAdminWhiteboard(whiteboardDocument),index=doc.pages.findIndex(page=>page.id===doc.active_page_id),target=index+delta;if(index<0||target<0||target>=doc.pages.length)return;const pageIds=doc.pages.map(page=>page.id);[pageIds[index],pageIds[target]]=[pageIds[target],pageIds[index]];postWhiteboard('page_reorder',{page_ids:pageIds});};
  $('#whiteboard-page-up').addEventListener('click',()=>reorderAdminWhiteboardPage(-1));$('#whiteboard-page-down').addEventListener('click',()=>reorderAdminWhiteboardPage(1));
  $('#whiteboard-page-delete').addEventListener('click',async()=>{const page=adminWhiteboardPage();if(whiteboardDocument.pages.length<2){toast('白板至少保留一页。','info');return;}if(await window.ClassNoteUI.confirm(`删除“${page.name}”？${page.strokes.length?'该页包含笔迹。':''}`))postWhiteboard('page_delete',{page_id:page.id,confirm:true});});
  $('#whiteboard-background').addEventListener('change',event=>postWhiteboard('background',{background:event.currentTarget.value}));
  $('#whiteboard-undo').addEventListener('click',()=>postWhiteboard('undo'));$('#whiteboard-redo').addEventListener('click',()=>postWhiteboard('redo'));
  $('#whiteboard-clear').addEventListener('click',async()=>{if(await window.ClassNoteUI.confirm('清空教室白板？此操作无法撤销。'))postWhiteboard('clear',{confirm:true});});
  function selectAdminWhiteboardTool(tool){
    $('#whiteboard-tool').value=tool;
    if(whiteboardBrushProfiles[tool]){const profile=whiteboardBrushProfiles[tool];$('#whiteboard-color').value=profile.color;$('#whiteboard-width').value=String(profile.width);}
    if(tool==='select')$('#whiteboard-more-tools').hidden=true;
    drawAdminWhiteboard();
  }
  $('.whiteboard-core-toolbar').addEventListener('click',event=>{
    const button=event.target.closest('[data-admin-whiteboard-tool]');
    if(button)selectAdminWhiteboardTool(button.dataset.adminWhiteboardTool);
  });
  $('#whiteboard-more-toggle').addEventListener('click',event=>{const panel=$('#whiteboard-more-tools'),open=panel.hidden;panel.hidden=!open;event.currentTarget.setAttribute('aria-expanded',String(open));});
  $('#whiteboard-more-tools').addEventListener('click',event=>{
    const toolButton=event.target.closest('[data-admin-whiteboard-tool]');
    if(toolButton){selectAdminWhiteboardTool(toolButton.dataset.adminWhiteboardTool);return;}
    const colorButton=event.target.closest('[data-admin-whiteboard-color]');
    if(colorButton){$('#whiteboard-color').value=colorButton.dataset.adminWhiteboardColor;rememberAdminWhiteboardBrush();drawAdminWhiteboard();return;}
    const widthButton=event.target.closest('[data-admin-whiteboard-width]');
    if(widthButton){$('#whiteboard-width').value=widthButton.dataset.adminWhiteboardWidth;rememberAdminWhiteboardBrush();drawAdminWhiteboard();return;}
    const backgroundButton=event.target.closest('[data-admin-whiteboard-background]');
    if(backgroundButton){$('#whiteboard-background').value=backgroundButton.dataset.adminWhiteboardBackground;postWhiteboard('background',{background:backgroundButton.dataset.adminWhiteboardBackground});}
  });
  function rememberAdminWhiteboardBrush(){const tool=$('#whiteboard-tool').value;if(!whiteboardBrushProfiles[tool])return;whiteboardBrushProfiles[tool]={color:$('#whiteboard-color').value.toUpperCase(),width:Number($('#whiteboard-width').value)||4};try{localStorage.setItem(whiteboardBrushProfileKey,JSON.stringify(whiteboardBrushProfiles));}catch{}}
  $('#whiteboard-color').addEventListener('input',()=>{rememberAdminWhiteboardBrush();drawAdminWhiteboard();});
  $('#whiteboard-width').addEventListener('input',()=>{rememberAdminWhiteboardBrush();drawAdminWhiteboard();});
  document.addEventListener('click',event=>{const panel=$('#whiteboard-more-tools');if(panel&&!panel.hidden&&!event.target.closest('.whiteboard-toolbar')){panel.hidden=true;$('#whiteboard-more-toggle').setAttribute('aria-expanded','false');}});
  document.addEventListener('keydown',event=>{const panel=$('#whiteboard-more-tools');if(event.key==='Escape'&&panel&&!panel.hidden){panel.hidden=true;$('#whiteboard-more-toggle').setAttribute('aria-expanded','false');}});
  $('#whiteboard-snapshot-save').addEventListener('click',async event=>{const title=await window.ClassNoteUI.prompt('为当前白板记录命名：');if(!title?.trim())return;const button=event.currentTarget;button.disabled=true;try{await api('/api/admin/whiteboard/snapshots',{method:'POST',body:{title:title.trim()}});await loadWhiteboardSnapshots();toast('白板记录已保存。');}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $('#layout-widget-add').addEventListener('click',()=>addLayoutWidget());
  $('#layout-name').addEventListener('input',()=>{layoutDraftTouched=true;updateLayoutCollisionStatus();queueLayoutPreviewUpdate();});
  $('#layout-undo').addEventListener('click',()=>setLayoutHistory('undo'));
  $('#layout-redo').addEventListener('click',()=>setLayoutHistory('redo'));
  $('#layout-save').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await saveInformationLayout();}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $('#layout-apply').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await applyInformationLayout();}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $('#layout-use-template').addEventListener('click',()=>{
    const type=$('#layout-official-template').value,make=(id,widgetType,title,x,y,w,h,settings={})=>({id:`${id}_${crypto.randomUUID().replaceAll('-','').slice(0,10)}`,type:widgetType,title,x,y,w,h,z_index:layoutWidgets.length,geometry_unit:'percent',visible:true,locked:false,resize_mode:'fixed',settings,style_config:{show_background:true}});
    const templates={
      balanced:[make('clock','clock','时间',4,5,25,20),make('course','course','今日课程',4,29,42,37),make('notice','announcement','班级公告',50,5,45,24),make('tasks','tasks','学习任务',50,34,45,28),make('today','today','今日知识点',4,73,91,21)],
      teaching:[make('course','course','课程时间轴',4,5,34,30),make('next','course','下一节课程',4,40,34,22),make('today','today','今日知识点',42,5,54,57),make('clock','clock','时间',73,72,23,20)],
      information:[make('announcement','announcement','班级公告',4,5,58,40),make('tasks','tasks','学习任务',67,5,27,40),make('countdown','countdown','重要日期',4,52,27,39),make('course','course','今日课程',36,52,58,39)],
      minimal:[make('clock','clock','时间',7,13,42,40),make('date','date','日期与星期',54,18,37,24),make('course','course','当前课程',54,54,37,24)]
    };
    rememberLayout();layoutEditingId='';layoutWidgets=templates[type]||[];layoutSelectedIds.clear();$('#layout-name').value=({balanced:'均衡型',teaching:'教学型',information:'信息型',minimal:'极简型'})[type];layoutDraftTouched=true;renderLayoutWidgetList();toast('模板已载入画布，可继续自由调整。','info');
  });
  $('#layout-target-terminal').addEventListener('change',async event=>{const terminalId=event.currentTarget.value;if(!terminalId)return;if(layoutDraftTouched&&!await window.ClassNoteUI.confirm('切换目标大屏将放弃当前未保存的布局调整。继续切换吗？',{title:'未保存的布局',confirmText:'切换',danger:true})){event.currentTarget.value=layoutTargetTerminalId;return;}layoutTargetTerminalId=terminalId;updateClassPreviewLinks();try{const state=await api('/api/admin/display/settings',{headers:{'X-ClassNote-Target-Terminal':terminalId}});const config=state.settings?.information_layout_config;layoutEditingId='';if(config){$('#layout-name').value=config.name||'大屏布局副本';layoutWidgets=(config.widgets||[]).map(layoutGeometry);toast('已载入所选大屏的独立布局副本。','info');}else{$('#layout-name').value='';layoutWidgets=[];toast('所选大屏尚无独立布局，已清空画布以避免误用其他设备配置。','info');}layoutSelectedIds.clear();layoutUndoStack=[];layoutRedoStack=[];layoutDraftTouched=false;renderLayoutWidgetList();setLayoutWorkspace('edit');}catch(error){toast(error.message,'error');}});
  $('#layout-aspect').addEventListener('change',()=>{renderLayoutWidgetList();fitPreviewFrame('layout-live-preview-frame');queueLayoutPreviewUpdate();});
  document.addEventListener('keydown',event=>{if(currentView!=='layouts'||event.target.closest('input,textarea,select,[contenteditable="true"]'))return;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();setLayoutHistory(event.shiftKey?'redo':'undo');}else if(event.key==='Delete'&&layoutSelectedIds.size){rememberLayout();layoutWidgets=layoutWidgets.filter(widget=>!layoutSelectedIds.has(widget.id));layoutSelectedIds.clear();renderLayoutWidgetList();}});
  $('#plan-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,id=form.elements.id.value;const body={name:form.elements.name.value,plan_date:form.elements.plan_date.value,weekdays:[...form.querySelectorAll('.weekday-options input:checked')].map(input=>Number(input.value)),start_time:form.elements.start_time.value,end_time:form.elements.end_time.value,priority:Number(form.elements.priority.value),enabled:form.elements.enabled.checked,settings:{mode:form.elements.mode.value}};try{const result=await api(id?`/api/admin/display-plans/${id}`:'/api/admin/display-plans',{method:id?'PUT':'POST',body});form.reset();form.elements.id.value='';await loadDisplayPlans();toast(result.conflicts?.length?'计划已保存；同时间存在同优先级规则，将按优先级和计划编号执行。':'展示计划已保存。',result.conflicts?.length?'info':'success');}catch(error){toast(error.message,'error');}});
  $('#scenario-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,id=form.elements.id.value;const body={name:form.elements.name.value,icon:'monitor-play',settings:{mode:form.elements.mode.value,theme:form.elements.theme.value}};try{await api(id?`/api/admin/display-scenarios/${id}`:'/api/admin/display-scenarios',{method:id?'PUT':'POST',body});form.reset();form.elements.id.value='';await loadDisplayScenarios();toast('教学场景已保存。');}catch(error){toast(error.message,'error');}});
  $('#media-upload').addEventListener('change',async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;const button=event.target.closest('label');button?.classList.add('is-loading');try{await uploadMedia(file,{insertIntoEditor:false});}finally{button?.classList.remove('is-loading');}});
  $('#media-upload-cancel').addEventListener('click',()=>{if(mediaUploadXhr)mediaUploadXhr.abort();});
  $('#media-queue-save').addEventListener('click',()=>void saveMediaQueue());
  $('#media-queue-preview').addEventListener('click',()=>{const firstItem=mediaQueue[0],asset=mediaAssets.find(row=>row.id===firstItem?.media_id);if(asset)openMediaPreview(asset,mediaQueue.map(entry=>mediaAssets.find(row=>row.id===entry.media_id)).filter(Boolean));else toast('展示队列为空，先把资源加入队列。','info');});
  $('#media-queue-apply').addEventListener('click',()=>void applyMediaQueue(false));
  $('#media-queue-show').addEventListener('click',()=>void applyMediaQueue(true));
  $('#media-resource-search').addEventListener('input',renderMediaResources);
  $('#media-resource-kind').addEventListener('change',renderMediaResources);
  $('#media-resource-sort').addEventListener('change',renderMediaResources);
  $$('[data-media-tab]').forEach(button=>button.addEventListener('click',()=>setMediaTab(button.dataset.mediaTab)));
  $('#media-collection-create').addEventListener('click',async()=>{const name=await window.ClassNoteUI.prompt('合集名称：','',{title:'新建媒体合集',placeholder:'例如：数学复习资料',required:true});if(name===null||!name.trim())return;try{const row=await api('/api/admin/media/collections',{method:'POST',body:{name:name.trim()}});mediaCollectionId=row.id;await loadMediaLibrary();setMediaTab('collections');toast('媒体合集已创建。','success');}catch(error){toast(error.message,'error');}});
  $('#media-playlist-create').addEventListener('click',async()=>{const name=await window.ClassNoteUI.prompt('播放列表名称：','',{title:'新建播放列表',placeholder:'例如：晨间图片轮播',required:true});if(name===null||!name.trim())return;try{const row=await api('/api/admin/media/playlists',{method:'POST',body:{name:name.trim(),playback_mode:'manual'}});mediaPlaylistId=row.id;await loadMediaLibrary();setMediaTab('playlists');toast('播放列表已创建。','success');}catch(error){toast(error.message,'error');}});
  $('#media-preview-back').addEventListener('click',mediaPreviewBack);
  $('#media-preview-retry').addEventListener('click',renderMediaPreview);
  $('#media-preview-play').addEventListener('click',async event=>{const item=mediaPreviewItem;if(!item)return;if(!activeDisplayTerminalId){toast('先选择目标教室大屏。','error');return;}const button=event.currentTarget;button.disabled=true;const video=$('#media-preview-content video');try{const result=await api('/api/admin/media/play',{method:'POST',body:{media_id:item.id,page:mediaPreviewPage,position_seconds:video?Math.floor(video.currentTime||0):0}});toast('媒体投放指令已提交，等待大屏接收并执行。','info');if(result.command){void loadGlobalCommandTasks();void pollGlobalCommandTasks();}}
    catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  document.addEventListener('keydown',event=>{if(currentView!=='media-preview'||event.target.closest('input,textarea,select,[contenteditable="true"]'))return;if(event.key==='Escape'){event.preventDefault();mediaPreviewBack();}else if(event.key==='ArrowLeft'&&mediaPreviewItems.length>1){mediaPreviewIndex=(mediaPreviewIndex+mediaPreviewItems.length-1)%mediaPreviewItems.length;renderMediaPreview();}else if(event.key==='ArrowRight'&&mediaPreviewItems.length>1){mediaPreviewIndex=(mediaPreviewIndex+1)%mediaPreviewItems.length;renderMediaPreview();}});
  $('#global-search-input').addEventListener('input',event=>{window.clearTimeout(globalSearchTimer);const query=event.target.value;globalSearchTimer=window.setTimeout(()=>runGlobalSearch(query),220);});
  $('#help-search').addEventListener('input', event => filterHelp(event.currentTarget.value));
  $('#runtime-diagnostics-refresh').addEventListener('click', () => void loadRuntimeDiagnostics());
  $('#runtime-diagnostics-copy').addEventListener('click', () => void copyRuntimeDiagnosticReport());
  $$('[data-action="show-onboarding"]').forEach(button => button.addEventListener('click', () => openOnboarding()));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#onboarding-panel').hidden) finishOnboarding(); });
  $('#onboarding-next').addEventListener('click', () => setOnboardingStep(onboardingStep + 1));
  $('#onboarding-prev').addEventListener('click', () => setOnboardingStep(onboardingStep - 1));
  $('#onboarding-skip').addEventListener('click', finishOnboarding);
  $('#onboarding-finish').addEventListener('click', finishOnboarding);
  $('#onboarding-create').addEventListener('click', async () => { finishOnboarding(); await openEditor(); });
  $('#onboarding-copy').addEventListener('click', async () => {
    const url = `${location.origin}/display.html`;
    try { await navigator.clipboard.writeText(url); toast('大屏地址已复制。'); }
    catch { toast(url, 'info'); }
  });
  $$('[data-onboarding-theme]').forEach(button => button.addEventListener('click', () => applyTheme(button.dataset.onboardingTheme)));
  $('[data-action="help-create"]').addEventListener('click', () => openEditor());
  $$('[data-action="help-backups"]').forEach(button => button.addEventListener('click', () => { setView('settings'); openSettingsCategory('backup'); }));
  $$('[data-action="about-system"]').forEach(button => button.addEventListener('click', () => { setView('settings'); openSettingsCategory('system'); }));
  $('#global-search-input').addEventListener('keydown',async event=>{if(event.key==='Enter'){event.preventDefault();const query=event.currentTarget.value.trim();if(!query)return;try{await saveWorkspacePreferences({search_history:[query,...(workspacePreferences.search_history||[]).filter(item=>item!==query)].slice(0,12)});}catch(error){toast(error.message,'error');}}});
  $('#shortcuts-reset').addEventListener('click',()=>{shortcutDraft=['courses','tasks','announcements','timers','library','display-control','whiteboard','media'];renderShortcutEditor();});
  $('#shortcuts-save').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await saveWorkspacePreferences({quick_tools:shortcutDraft});toast('首页快捷操作已保存。');setView('dashboard');}catch(error){toast(error.message,'error');}finally{button.disabled=false;}});
  $$('[data-settings-category]').forEach(button => button.addEventListener('click', () => openSettingsCategory(button.dataset.settingsCategory)));
  function openAdminPasswordEditor() {
    const editor = $('#admin-password-edit');
    editor.hidden = false;
    $('#admin-current-password-field').hidden = !adminSecuritySettings.has_password;
    $('#admin-new-password').value = '';
    $('#admin-confirm-password').value = '';
    $('#admin-security-feedback').textContent = '';
    delete $('#admin-security-feedback').dataset.error;
    $('#admin-new-password').focus({ preventScroll: true });
  }
  function closeAdminPasswordEditor() {
    $('#admin-password-edit').hidden = true;
    $('#admin-current-password-field').hidden = true;
    $('#admin-current-password').value = '';
    $('#admin-new-password').value = '';
    $('#admin-confirm-password').value = '';
  }
  async function saveAdminSecuritySettings(event, includePassword = false) {
    const button = event.currentTarget;
    const enabled = true;
    const newPassword = includePassword ? $('#admin-new-password').value : '';
    const confirmPassword = includePassword ? $('#admin-confirm-password').value : '';
    if (newPassword && newPassword !== confirmPassword) {
      $('#admin-security-feedback').textContent = '两次输入的管理员密码不一致。';
      $('#admin-security-feedback').dataset.error = 'true';
      return;
    }
    if (newPassword && newPassword.length < 12) {
      $('#admin-security-feedback').textContent = '管理员密码至少需要 12 个字符。';
      $('#admin-security-feedback').dataset.error = 'true';
      return;
    }
    button.disabled = true;
    button.classList.add('is-loading');
    $('#admin-security-feedback').textContent = '正在保存…';
    delete $('#admin-security-feedback').dataset.error;
    try {
      const result = await api('/api/admin/security', { method: 'PUT', body: {
        current_password: $('#admin-current-password').value,
        new_password: newPassword,
        confirm_password: confirmPassword
      } });
      adminSecuritySettings = result;
      if (result.session_revoked) {
        showAuthGate('管理员密码已更新，请使用新密码重新登录。');
        return;
      }
      await loadAdminSecuritySettings();
      toast(newPassword ? '管理员密码已更新。' : '管理员密码登录由服务端持续强制启用。', 'success');
    } catch (error) {
      $('#admin-security-feedback').textContent = error.message || '保存失败，请重试。';
      $('#admin-security-feedback').dataset.error = 'true';
    } finally {
      button.disabled = false;
      button.classList.remove('is-loading');
    }
  }
  $('#admin-password-edit-open').addEventListener('click', openAdminPasswordEditor);
  $('#admin-password-edit-cancel').addEventListener('click', closeAdminPasswordEditor);
  $('#admin-password-edit-save').addEventListener('click', event => void saveAdminSecuritySettings(event, true));
  $('#reduce-motion').addEventListener('change', event => {
    document.body.classList.toggle('reduce-motion', event.target.checked);
    try { localStorage.setItem('classnote.admin.reduce-motion', event.target.checked ? 'true' : 'false'); } catch {}
  });
  $$('[data-theme-option]').forEach(button => button.addEventListener('click', () => applyTheme(button.dataset.themeOption)));
  window.addEventListener('resize', () => { updatePreviewFrameScale('dashboard-preview'); updatePreviewFrameScale('control-preview'); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ['dashboard', 'queue', 'timers'].includes(currentView)) void pollDisplayStatus();
  });
  if (window.visualViewport) {
    const updateKeyboardInset = () => {
      const inset = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
      document.documentElement.style.setProperty('--keyboard-inset', `${inset}px`);
      document.body.classList.toggle('keyboard-open', document.body.classList.contains('is-editing') && inset > 90);
    };
    window.visualViewport.addEventListener('resize', updateKeyboardInset);
    window.visualViewport.addEventListener('scroll', updateKeyboardInset);
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (savedTheme === 'system') applyTheme('system', false); });

  function showAuthGate(message = '', isError = false) {
    csrfToken = '';
    $('#admin-shell').hidden = true;
    $('#admin-bootstrap').hidden = true;
    $('#admin-login-panel').hidden = false;
    const status = $('#admin-login-status');
    status.textContent = message;
    status.dataset.error = String(Boolean(message && isError));
    queueMicrotask(() => $('#admin-password')?.focus());
  }

  function hideAuthGate() {
    $('#admin-login-panel').hidden = true;
    $('#admin-bootstrap').hidden = true;
    $('#admin-shell').hidden = false;
    const status = $('#admin-login-status');
    status.textContent = '';
    delete status.dataset.error;
    $('#admin-password').value = '';
  }

  async function connectAdminWorkspace() {
    const bootstrap = $('#admin-bootstrap');
    const title = $('#admin-bootstrap-title');
    const message = $('#admin-bootstrap-message');
    const spinner = $('#admin-bootstrap-spinner');
    const retry = $('#admin-bootstrap-retry');
    $('#admin-shell').hidden = true;
    $('#admin-login-panel').hidden = true;
    bootstrap.hidden = false;
    title.textContent = '正在连接工作台';
    message.textContent = '正在检查管理端状态';
    spinner.hidden = false;
    retry.hidden = true;
    let session;
    try {
      session = await api('/api/admin/session');
    } catch (error) {
      if (error.status === 401) {
        showAuthGate('请使用管理密码登录。');
        return;
      }
      title.textContent = '无法连接工作台';
      message.textContent = '请检查网络连接后重试。';
      spinner.hidden = true;
      retry.hidden = false;
      return;
    }
    hideAuthGate();
    try {
      await initializeWorkspace(session);
    } catch {
      $('#admin-shell').hidden = true;
      bootstrap.hidden = false;
      title.textContent = '工作台暂不可用';
      message.textContent = '连接已建立，但数据暂时无法读取。请重试。';
      spinner.hidden = true;
      retry.hidden = false;
    }
  }

  async function initializeWorkspace(session) {
    const previousClassId = activeClassId;
    csrfToken = session.csrf_token;
    activeClassId = session.active_class_id || 'default';
    if (workspaceInitialized && previousClassId !== 'default' && activeClassId === 'default') {
      try {
        await api('/api/admin/classes/active', { method: 'PUT', body: { class_id: previousClassId } });
        activeClassId = previousClassId;
      } catch { activeClassId = session.active_class_id || 'default'; }
    }
    $('#active-class-name').textContent = session.active_class?.name || (activeClassId === previousClassId ? $('#active-class-name').textContent : '默认班级');
    $('#feature-center-class-name').textContent = $('#active-class-name').textContent;
    if(previousClassId!==activeClassId)loadGlobalCommandTasks();
    updateClassPreviewLinks();
    if (workspaceInitialized) {
      await Promise.all([loadClasses(), loadDashboard(), loadKnowledgeMetadata({ force: true })]);
      void pollDisplayStatus();
      return;
    }
    internalHistoryDepth = 0;
    navigationReady = true;
    window.history.replaceState(navigationState(currentView, 0), '', window.location.href);
    workspaceInitialized = true;
    await loadClasses();
    await loadKnowledgeMetadata();
    await loadWorkspacePreferences();
    await loadClassDevices();
    try {
      displayState = await api('/api/admin/display/settings');
      displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
      renderDashboardDisplayActions();
    } catch {}
    $$('[data-display-quick]').forEach(button => button.setAttribute('aria-pressed', String(Boolean(displaySettings[button.dataset.displayQuick]))));
    await loadDashboard();
    loadGlobalCommandTasks();startGlobalCommandPolling();updateGlobalFloatVisibility();
    const params = new URLSearchParams(location.search); const edit = params.get('edit'); const date = params.get('date');
    if (edit) openEditor(edit, true); else if (date) openEditor();
  }

  $('#admin-login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const status = $('#admin-login-status');
    button.disabled = true;
    status.textContent = '正在验证';
    delete status.dataset.error;
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('#admin-password').value })
      });
      const result = await response.json().catch(() => ({ success: false, message: '服务器响应无法解析。' }));
      if (!response.ok || result.success === false) throw new ApiError(result.message || '登录失败。', response.status, result.data);
      hideAuthGate();
      try { await initializeWorkspace(result.data); }
      catch (error) { toast(error.message || '已登录，但工作台数据暂时无法加载。', 'error'); }
    } catch (error) {
      status.textContent = error.message || '登录失败，请检查网络后重试。';
      status.dataset.error = 'true';
      $('#admin-password').select();
    } finally {
      button.disabled = false;
    }
  });

  $('#admin-logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/api/admin/logout', { method: 'POST', body: {} });
      showAuthGate('已退出管理端。');
    } catch (error) {
      toast(error.message || '退出失败，请重试。', 'error');
    } finally {
      button.disabled = false;
    }
  });

  async function init() {
    hydrateIcons();
    document.body.dataset.pageLevel = pageContextFor(currentView).level;
    const dialogObserver=new MutationObserver(updateGlobalFloatVisibility);
    document.querySelectorAll('dialog').forEach(dialog=>dialogObserver.observe(dialog,{attributes:true,attributeFilter:['open']}));
    const onboardingObserver=new MutationObserver(updateGlobalFloatVisibility);
    onboardingObserver.observe($('#onboarding-panel'),{attributes:true,attributeFilter:['hidden']});
    try { savedTheme = localStorage.getItem('classnote.admin.theme') || 'system'; } catch { savedTheme = 'system'; }
    applyTheme(savedTheme, false);
    try {
      const reduceMotion = localStorage.getItem('classnote.admin.reduce-motion') === 'true';
      $('#reduce-motion').checked = reduceMotion;
      document.body.classList.toggle('reduce-motion', reduceMotion);
    } catch {}
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(() => { updatePreviewFrameScale('dashboard-preview'); updatePreviewFrameScale('control-preview'); });
      observer.observe($('.display-preview-frame')); observer.observe($('.control-preview-frame'));
    }
    $('#admin-bootstrap-retry').addEventListener('click', connectAdminWorkspace);
    await connectAdminWorkspace();
  }
  init();
})();
