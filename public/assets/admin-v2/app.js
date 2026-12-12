import { ScreenFrameStore } from '../shared/screen-frame-protocol.js';
import { DISPLAY_OS_APP_IDS, validateDesktopAndDockConfig } from '../shared/display-feature-registry.js';
import { runAdminSystemSwitch, isSystemSwitchInProgress } from './system-switch-motion.js';
import { api, ApiError, getSession, login, logout, setTargetTerminalId } from './api.js';
import { state, updateState, readStored, writeStored } from './state.js';
import { routes, primaryTabs, navigate, parseLocation, back, featureGroups } from './routes.js';
import { renderRoute, rowAction, option, dateToday, statusLabel, weekdays, errorPage, loadingState, emptyState, pageHeading, section, chip, list, stat, field, icon, $, esc, attr, button, iconButton, formatDate, shortText } from './views.js';
import { openModal, closeModal, confirmAction, toast } from './components.js';
import { installControlKit, enhanceControls, openColorPicker } from './control-kit.js';
import { mountTransferWorkspace } from './classroom-suite-views.js';
import { mountV7SuiteViews, installCommandPalette, openCommandPalette } from './v7-suite-views.js';

const displayOSRunStatusLabel = value => ({ pending:'等待终端确认', received:'终端已接收', applied:'终端已执行', failed:'执行失败', skipped:'已跳过', expired:'已超时', cancelled:'已取消' }[String(value||'').toLowerCase()] || '状态未知');
const primaryRouteNames = new Set(['overview','knowledge','display','features']);
let renderEpoch = 0;
let navigationListenerInstalled = false;
let searchTimer = 0;
let whiteboardSessionId = '';
let whiteboardRevision = 0;
let whiteboardDocument = null;
let whiteboardDrawing = null;
let whiteboardRenewTimer = 0;
let whiteboardResizeObserver = null;
let whiteboardPendingInsertion = null;
const whiteboardImageCache = new Map();
let appStarted = false;
let displayPreviewResizeObserver = null;
let displayPreviewPollTimer = 0;
let displayPreviewObjectUrl = '';
let displayPreviewFetchBusy = false;
let clockPreviewTimer = 0;
let clockMotionDemoTimer = 0;
let clockMotionDemoTimeout = 0;
let clockMotionDemoEpoch = 0;
let clockPreviewRefresh = null;
let clockPreviewFontId = '';
const clockPreviewFontAttempts = new Set();
let layoutPointerGesture = null;
let motionPreviewRunning = false;

function readTheme() { return localStorage.getItem('classnote.admin-v2.theme') || 'system'; }
function readReducedMotion() { return localStorage.getItem('classnote.admin-v2.reduce-motion') === 'true'; }
function applyMotionPreference(enabled = readReducedMotion()) {
  document.documentElement.dataset.reduceMotion = enabled ? 'true' : 'false';
}
function updateDisplayOSDesktopPreview(form) {
  const preview=form?.querySelector('[data-display-os-desktop-preview]');
  if(!preview)return;
  const data=new FormData(form),number=(name,fallback,min,max)=>Math.max(min,Math.min(max,Number(data.get(name))||fallback));
  preview.style.setProperty('--preview-columns',String(number('desktop_grid_columns',6,3,10)));
  preview.style.setProperty('--preview-icon-size',`${number('desktop_icon_size',64,40,96)}px`);
  preview.style.setProperty('--preview-gap',`${number('desktop_tile_gap',16,4,32)}px`);
  preview.style.setProperty('--preview-dock-size',`${number('dock_item_size',52,40,76)}px`);
  preview.style.setProperty('--preview-dock-icon',`${number('dock_icon_size',24,18,40)}px`);
  preview.style.setProperty('--preview-dock-gap',`${number('dock_gap',6,0,18)}px`);
  preview.style.setProperty('--preview-dock-strength',`${number('dock_background_strength',90,78,98)}%`);
  const wallpaper=String(data.get('desktop_wallpaper_id')||'');
  preview.style.setProperty('--preview-wallpaper',/^[A-Za-z0-9_-]{20,80}$/.test(wallpaper)?`url("/api/media/image/${wallpaper}")`:'none');
  preview.dataset.theme=data.get('theme')==='dark'?'dark':'light';
  preview.dataset.dockPosition=data.get('dock_position')==='left'?'left':'bottom';
  preview.dataset.dockAlignment=['start','center','end'].includes(data.get('dock_alignment'))?data.get('dock_alignment'):'center';
  preview.dataset.labelsVisible=String(data.has('desktop_labels_visible'));
  preview.dataset.dockVisible=String(data.has('show_dock'));
  const groups=form.querySelectorAll('.display-os-order-group');
  const updateItems=(group,name,items,checkboxSelector)=>{
    if(!group)return;
    const selected=[...group.querySelectorAll(`input[name="${name}"]:checked`)].map(input=>input.value);
    const order=new Map(selected.map((id,index)=>[id,index]));
    items.forEach(item=>{
      const id=item.dataset[checkboxSelector];
      item.hidden=!order.has(id);
      item.style.order=String(order.get(id)??999);
    });
  };
  updateItems(groups[0],'desktop_app_ids',preview.querySelectorAll('[data-preview-app-id]'),'previewAppId');
  updateItems(groups[1],'dock_app_ids',preview.querySelectorAll('[data-preview-dock-id]'),'previewDockId');
}
function applyTheme(mode = readTheme()) {
  const isDark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.dataset.themeMode = mode;
  const themeColor=document.querySelector('meta[name="theme-color"]');if(themeColor)themeColor.content=isDark?'#000000':'#f2f2f7';
  localStorage.setItem('classnote.admin-v2.theme', mode);
  applyMotionPreference();
}

function activeClassLabel() { return state.session?.active_class?.name || '默认班级'; }
function targetLabel() { return state.devices.find(item => item.terminal_id === state.targetId)?.terminal_name || '选择大屏'; }

function navStyle() {
  const stored = localStorage.getItem('classnote.admin-v2.nav');
  if (stored === 'labels') return 'labels';
  return 'icon-only';
}

function selectedPrimaryTab(route) {
  if (route === 'overview') return 'overview';
  if (['knowledge','editor','drafts','scheduled','trash','search'].includes(route)) return 'knowledge';
  if (['display','whiteboard','layouts','layout-editor','clock','queue','timers','plans','scenarios','motion'].includes(route)) return 'display';
  return 'features';
}

function renderNavigation(route) {
  const sidebar = $('#desktop-sidebar');
  sidebar.innerHTML = `<div class="brand">classnote</div><nav class="sidebar-nav">${primaryTabs.filter(item=>item.id!=='create').map(item=>`<button class="sidebar-link" data-go="${attr(item.id==='more'?'features':item.id)}" aria-current="${route===item.id||route==='features'&&item.id==='more'?'page':'false'}">${icon(item.icon)}<span>${esc(item.label)}</span></button>`).join('')}<div class="sidebar-section-label">功能中心</div>${featureGroups.flatMap(group=>group.items.map(([id,label])=>`<button class="sidebar-link" data-go="${attr(id)}" aria-current="${route===id?'page':'false'}">${icon(routes[id]?.icon||'grid')}<span>${esc(label)}</span></button>`)).join('')}</nav><div class="sidebar-footer"><button class="sidebar-link" data-action="choose-class">${icon('users')}<span>${esc(activeClassLabel())}</span></button><button class="sidebar-link" data-action="logout">${icon('more')}<span>退出登录</span></button></div>`;
  const nav = $('#mobile-navigation');
  nav.classList.add('glass');
  const level = routes[route]?.level || 'primary';
  const selected = selectedPrimaryTab(route);
  nav.dataset.style = navStyle();
  nav.innerHTML = primaryTabs.map(item => item.id === 'create'
    ? `<button class="nav-button nav-button--create" data-action="quick-create" aria-label="快速创建" title="快速创建">${icon(item.icon)}<span class="nav-button__label">${esc(item.label)}</span></button>`
    : `<button class="nav-button" data-go="${attr(item.id==='more'?'features':item.id)}" aria-label="${attr(item.label)}" title="${attr(item.label)}" aria-current="${selected===item.id?'page':'false'}">${icon(item.icon)}<span class="nav-button__label">${esc(item.label)}</span></button>`).join('');
  nav.hidden = level === 'immersive';
}

const DYNAMIC_SETTINGS_TITLES = {
  appearance: '外观与排版',
  playback: '播放与翻页',
  controls: '交互与工具栏',
  desktop: '桌面与壁纸编排',
  dock: 'Dock 悬浮栏',
  modules: '展示模块设置',
  motion: '转场动效',
  eyecare: '护眼与节能',
  sync: '终端与连接回传',
  advanced: '高级与历史预设',
  policy: '回传与系统策略',
  information: '综合总览设置',
  overview: '综合总览设置',
  knowledge: '知识展示设置',
  courses: '课程表设置',
  media: '媒体展示设置',
  clock: '桌面时钟设置',
  timer: '课堂计时设置',
  announcements: '班级公告设置',
  whiteboard: '电子白板设置',
  scenes: '教学场景设置',
  diagnostics: '运行诊断设置',
  settings: '本地系统设置'
};
const DYNAMIC_APP_PANEL_TITLES = {
  home: '大屏桌面',
  overview: '综合信息总览',
  knowledge: '知识展示控制',
  courses: '课程表控制',
  media: '媒体中心控制',
  clock: '桌面时钟控制',
  timer: '课堂计时控制',
  announcements: '班级公告控制',
  whiteboard: '电子白板控制'
};
function renderTopbar(route, routeParams = null) {
  const activeParams = routeParams || parseLocation().params || {};
  let title = routes[route]?.title || 'ClassNote';
  if (route === 'display-settings-group' && activeParams.group) {
    title = DYNAMIC_SETTINGS_TITLES[activeParams.group] || title;
  } else if (route === 'display-module-settings' && activeParams.module) {
    title = DYNAMIC_SETTINGS_TITLES[activeParams.module] || title;
  } else if (route === 'display-app-panel' && activeParams.app) {
    title = DYNAMIC_APP_PANEL_TITLES[activeParams.app] || title;
  }
  const primary = primaryRouteNames.has(route) && routes[route]?.level === 'primary';
  const left = primary
    ? `<span class="topbar__brand" aria-label="ClassNote">classnote</span>`
    : `<button class="icon-button topbar__back" data-action="back" aria-label="返回">${icon('back')}</button>`;
  let right = '';
  if (primary) {
    right += `<button class="icon-button topbar__class" data-action="choose-class" aria-label="切换班级，当前${attr(activeClassLabel())}" title="${attr(activeClassLabel())}">${icon('users')}${icon('down','topbar__class-chevron')}</button>`;
    if (route !== 'knowledge' && route !== 'features') right += `<button class="icon-button" data-go="search" aria-label="全局搜索">${icon('search')}</button>`;
    right += `<button class="icon-button" data-go="settings" aria-label="系统设置">${icon('settings')}</button>`;
  }
  const titleNode = primary ? '' : `<div class="topbar__title" title="${attr(title)}">${esc(title)}</div>`;
  const shell = $('#app-shell');
  shell.dataset.route = route;
  shell.dataset.level = routes[route]?.level || 'primary';
  $('#topbar-root').innerHTML = `<div class="topbar glass ${primary?'topbar--primary':'topbar--secondary'}"><div class="topbar__leading">${left}</div>${titleNode}<div class="topbar__trailing"><button type="button" class="v7-topbar-cmd-btn" id="v7-topbar-cmd-trigger" title="快捷命令面板 (Ctrl+K)">${icon('search')}<kbd>⌘K</kbd></button>${right}</div></div>`;
}

function mountDisplayPreviewFrame(route) {
  displayPreviewResizeObserver?.disconnect();
  displayPreviewResizeObserver = null;
  if (route !== 'display') return;
  const frame = $('.display-preview-frame');
  const wrapper = frame?.parentElement;
  if (!frame || !wrapper) return;
  const screenWidth = Math.max(1, Number(frame.dataset.screenWidth) || 1920);
  const screenHeight = Math.max(1, Number(frame.dataset.screenHeight) || 1080);
  const fit = () => {
    const scale = Math.min(wrapper.clientWidth / screenWidth, wrapper.clientHeight / screenHeight);
    const left = Math.max(0, (wrapper.clientWidth - screenWidth * scale) / 2);
    const top = Math.max(0, (wrapper.clientHeight - screenHeight * scale) / 2);
    frame.style.width = `${screenWidth}px`;
    frame.style.height = `${screenHeight}px`;
    frame.style.position = 'absolute';
    frame.style.inset = 'auto';
    frame.style.left = `${left}px`;
    frame.style.top = `${top}px`;
    frame.style.transformOrigin = 'top left';
    frame.style.transform = `scale(${scale})`;
  };
  displayPreviewResizeObserver = new ResizeObserver(fit);
  displayPreviewResizeObserver.observe(wrapper);
  if (frame.contentWindow) frame.addEventListener('load', fit, { once: true });
  requestAnimationFrame(fit);
}

const screenFrameStore = new ScreenFrameStore();
let frameAbortController = null;
let frameZoomScale = 1;

async function fetchDisplayScreenFrame() {
  const image = $('[data-live-frame-image]');
  const statusEl = $('[data-display-frame-status]');
  const sourceMeta = $('[data-frame-source-meta]');
  const freshnessMeta = $('[data-frame-freshness-meta]');
  if (!image || document.hidden || !state.targetId) return;

  const requestTargetId = state.targetId;
  const mode = state.data.get('display-preview-mode') || 'config';
  if (mode === 'config') return;

  if (frameAbortController) frameAbortController.abort();
  frameAbortController = new AbortController();
  displayPreviewFetchBusy = true;

  try {
    const query = mode === 'last' ? '?source=last' : '?source=live';
    const response = await fetch(`/api/admin/display-os/screen-frame${query}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'image/jpeg', 'X-ClassNote-Target-Terminal': requestTargetId },
      signal: frameAbortController.signal
    });
    if (state.targetId !== requestTargetId) return; // Terminal switched while in-flight

    if (!response.ok) {
      const envelope = await response.json().catch(() => null);
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = envelope?.message || `终端画面暂不可用（HTTP ${response.status}）`;
      }
      image.hidden = true;
      image.parentElement?.setAttribute('data-empty', 'true');
      return;
    }

    const blob = await response.blob();
    if (state.targetId !== requestTargetId) return;
    const nextUrl = URL.createObjectURL(blob);
    const terminalId = response.headers.get('X-Frame-Terminal-Id') || requestTargetId;
    const sessionId = response.headers.get('X-Frame-Session-Id') || '';
    const frameId = Number(response.headers.get('X-Frame-Id') || 0);
    const capturedAt = response.headers.get('X-Frame-Captured-At') || '';
    const width = Number(response.headers.get('X-Frame-Width') || 0);
    const height = Number(response.headers.get('X-Frame-Height') || 0);
    const osType = response.headers.get('X-Frame-Os-Type') || '';
    const routeId = response.headers.get('X-Frame-Route-Id') || '';
    const configVersion = Number(response.headers.get('X-Frame-Config-Version') || 0);
    const commandId = response.headers.get('X-Frame-Command-Id') || '';
    const online = response.headers.get('X-Frame-Online') === 'true';

    const accepted = screenFrameStore.acceptFrame({
      selectedTerminalId: state.targetId,
      terminalId, sessionId, frameId, capturedAt, width, height,
      osType, routeId, configVersion, commandId, objectUrl: nextUrl
    });

    if (!accepted.accepted) {
      URL.revokeObjectURL(nextUrl);
      return;
    }

    // Atomic decode before swap to avoid white flash
    const preloader = new Image();
    preloader.src = nextUrl;
    try { await preloader.decode(); } catch {}
    if (state.targetId !== requestTargetId) { URL.revokeObjectURL(nextUrl); return; }

    image.src = nextUrl;
    image.hidden = false;
    image.style.transform = `scale(${frameZoomScale})`;
    if (statusEl) statusEl.hidden = true;
    image.parentElement?.setAttribute('data-empty', 'false');
    if (accepted.previousUrl && accepted.previousUrl !== nextUrl) {
      URL.revokeObjectURL(accepted.previousUrl);
    }

    const fresh = screenFrameStore.evaluateFreshness(requestTargetId, { online });
    if (sourceMeta) {
      sourceMeta.textContent = `来源：${fresh.status === 'live' ? '实际终端实时画面' : '最近成功回传画面'} · ${width || '?'}×${height || '?'} · ${osType || 'Display OS'}${routeId ? ` · ${routeId}` : ''}`;
    }
    if (freshnessMeta) freshnessMeta.textContent = fresh.label;
  } catch (error) {
    if (error?.name === 'AbortError') return;
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = `读取终端画面失败：${error.message}`;
    }
  } finally {
    displayPreviewFetchBusy = false;
  }
}

function mountDisplayScreenPreview(route) {
  window.clearInterval(displayPreviewPollTimer);
  displayPreviewPollTimer = 0;
  frameZoomScale = 1;
  if (frameAbortController) { frameAbortController.abort(); frameAbortController = null; }
  if (route !== 'display') return;
  const mode = state.data.get('display-preview-mode') || 'config';
  if (mode !== 'last') return;
  void fetchDisplayScreenFrame();
}

function hexLuminance(value) {
  const match=/^#([0-9a-f]{6})$/i.exec(String(value||''));if(!match)return 0;
  const channels=[0,2,4].map(offset=>parseInt(match[1].slice(offset,offset+2),16)/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
}

function mountClockPreview(route) {
  window.clearInterval(clockPreviewTimer);clockPreviewTimer=0;window.clearInterval(clockMotionDemoTimer);clockMotionDemoTimer=0;window.clearTimeout(clockMotionDemoTimeout);clockMotionDemoTimeout=0;clockMotionDemoEpoch++;clockPreviewRefresh=null;
  if(route!=='clock')return;
  const clockForm=$('#clock-settings-form');
  if(clockForm){
    const tabs=[...document.querySelectorAll('[data-clock-tab]')];
    const applyTab=tab=>{
      clockForm.dataset.clockActiveTab=tab;
      clockForm.querySelectorAll('[data-clock-tab-panel]').forEach(panel=>{panel.hidden=panel.dataset.clockTabPanel!==tab;});
      tabs.forEach(button=>button.setAttribute('aria-selected',String(button.dataset.clockTab===tab)));
      enhanceControls(clockForm);
    };
    applyTab(clockForm.dataset.clockActiveTab||'style');
  }
  const refresh=async()=>{
    const form=$('#clock-settings-form');if(!form)return;
    const data=new FormData(form),time=$('[data-clock-preview-time]'),preview=$('[data-clock-preview]');if(!time||!preview)return;
    const now=new Date(),timeZone=data.get('time_zone')||'Asia/Shanghai',seconds=data.has('desktop_clock_seconds'),hour12=data.has('desktop_clock_hour12');
    const formattedTime=new Intl.DateTimeFormat('zh-CN',{timeZone,hour:'2-digit',minute:'2-digit',...(seconds?{second:'2-digit'}:{}),hour12}).format(now);
    const colon=data.get('desktop_clock_colon')||'solid';const previewTime=colon==='hidden'?formattedTime.replaceAll(':',' '):formattedTime;
    const transition=data.get('desktop_clock_transition')||'fade',transitionDuration=Math.max(.15,Math.min(.85,Number(data.get('desktop_clock_transition_duration'))||.32));
    preview.dataset.colon=colon;preview.dataset.motion=transition;time.dataset.motion=transition;preview.style.setProperty('--clock-motion-duration',`${transitionDuration}s`);
    if(window.ClassNoteClockMotion?.renderDigits)window.ClassNoteClockMotion.renderDigits(time,previewTime,{effect:transition,duration:transitionDuration,enabled:data.get('desktop_clock_effects')!=='static'&&!readReducedMotion()});
    else time.textContent=previewTime;
    const dateFormat=data.get('desktop_clock_date_format')||'long';
    const dateOptions=dateFormat==='numeric'?{year:'numeric',month:'2-digit',day:'2-digit'}:dateFormat==='month-day'?{month:'long',day:'numeric'}:{year:'numeric',month:'long',day:'numeric'};
    const dateText=dateFormat==='iso'?new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now):new Intl.DateTimeFormat('zh-CN',{timeZone,...dateOptions}).format(now);
    const dateValue=$('[data-clock-preview-date-value]',preview),weekdayValue=$('[data-clock-preview-weekday]',preview);
    if(dateValue){dateValue.hidden=!data.has('desktop_clock_date');dateValue.textContent=dateText;}
    if(weekdayValue){weekdayValue.hidden=!data.has('desktop_clock_weekday');weekdayValue.textContent=new Intl.DateTimeFormat('zh-CN',{timeZone,weekday:'long'}).format(now);}
    const backgroundColor=String(data.get('desktop_clock_background')||'#050608');
    const darkDefaults=!String(data.get('wallpaper_id')||'')&&hexLuminance(backgroundColor)>=.52;
    const values=[['desktop_clock_background','--clock-bg','#050608'],['desktop_clock_color','--clock-color','#F2F2F2'],['desktop_clock_date_color','--clock-date-color','#C4C4C4'],['desktop_clock_weekday_color','--clock-weekday-color','#929292'],['desktop_clock_opacity','--clock-opacity','1'],['desktop_clock_size','--clock-size','190'],['desktop_clock_date_size','--clock-date-size','24'],['desktop_clock_weekday_size','--clock-weekday-size','20'],['desktop_clock_letter_spacing','--clock-letter-spacing','-.075'],['desktop_clock_shadow','--clock-shadow','.15'],['wallpaper_brightness','--clock-brightness','1']];
    for(const [key,property,fallback] of values){
      const input=form.elements.namedItem(key);if(!input)continue;
      let value=String(input.value||fallback);
      if(darkDefaults&&value.toUpperCase()===fallback.toUpperCase())value=fallback==='#F2F2F2'?'#1C1C1E':'#4D4D52';
      preview.style.setProperty(property,`${value}${key.includes('_size')?'px':''}`);
    }
    for(const widget of preview.querySelectorAll('[data-clock-default-color="true"]'))widget.style.color=darkDefaults?'#1C1C1E':'#F2F2F2';
    const style=data.get('desktop_clock_style')||'digital';preview.dataset.style=style;time.dataset.style=style;
    preview.dataset.effects=data.get('desktop_clock_effects')||'subtle';preview.dataset.position=data.get('desktop_clock_position')||'center';
    preview.style.setProperty('--clock-weight',data.get('desktop_clock_weight')||350);preview.style.setProperty('--clock-font',clockPreviewFont(data));
    preview.style.setProperty('--clock-date-weight',form.elements.namedItem('desktop_clock_date_weight')?.value||450);preview.style.setProperty('--clock-weekday-weight',form.elements.namedItem('desktop_clock_weekday_weight')?.value||400);
    const align=data.get('desktop_clock_align')||'center';$('.clock-preview-face',preview)?.style.setProperty('text-align',align);preview.dataset.align=align;
    const wallpaper=data.get('wallpaper_id')||'';preview.style.setProperty('--clock-image',wallpaper.startsWith('custom:')?`url('/api/admin/desktop-clock/wallpapers/${encodeURIComponent(wallpaper.slice(7))}')`:'none');
    preview.style.setProperty('--clock-fit',data.get('wallpaper_fit')==='contain'?'contain':'cover');preview.style.setProperty('--clock-focus',`${form.elements.namedItem('wallpaper_focus_x')?.value||50}% ${form.elements.namedItem('wallpaper_focus_y')?.value||50}%`);
    preview.style.setProperty('--clock-overlay',form.elements.namedItem('wallpaper_overlay')?.value||0);preview.style.setProperty('--clock-overlay-color',form.elements.namedItem('wallpaper_overlay_color')?.value||'#000000');preview.style.setProperty('--clock-blur',`${form.elements.namedItem('wallpaper_blur')?.value||0}px`);
    preview.style.setProperty('--clock-scale',String(Math.max(100,Number(form.elements.namedItem('wallpaper_scale')?.value)||100)/100));preview.style.setProperty('--clock-shadow-blur',`${Math.max(0,Number(form.elements.namedItem('desktop_clock_shadow')?.value)||0)*30}px`);
    const period=$('[data-clock-preview-period]',preview);if(period){period.hidden=!(data.has('desktop_clock_ampm')&&hour12);period.textContent=period.hidden?'':new Intl.DateTimeFormat('zh-CN',{timeZone,hour:'numeric',hour12:true}).formatToParts(now).find(part=>part.type==='dayPeriod')?.value||'';}
    const activeFont=data.get('desktop_clock_font')==='custom'?String(data.get('desktop_clock_custom_font_id')||''):'';
    if(activeFont&&activeFont!==clockPreviewFontId)void loadClockPreviewFont(activeFont).then(()=>{if(clockPreviewFontId===activeFont)preview.style.setProperty('--clock-font',`"ClassNoteAdminClock-${activeFont}",sans-serif`);}).catch(()=>{});
  };
  clockPreviewRefresh=()=>void refresh();
  refresh();clockPreviewTimer=window.setInterval(refresh,1000);
}

function clockPreviewFont(data) {
  const font=data.get('desktop_clock_font')||'oppo-sans';
  if(font==='custom'){const id=String(data.get('desktop_clock_custom_font_id')||'');return id&&id===clockPreviewFontId?`"ClassNoteAdminClock-${id}",sans-serif`:'system-ui,sans-serif';}
  return ({'oppo-sans':'"OPPO Sans 4.0",system-ui,sans-serif','system-mono':'ui-monospace,monospace','system-sans':'system-ui,sans-serif','system-serif':'Georgia,serif','system-rounded':'ui-rounded,system-ui,sans-serif','system-digital':'ui-monospace,monospace'})[font]||'ui-monospace,monospace';
}

function previewClockMotion() {
  const time=$('[data-clock-preview-time]'),preview=$('[data-clock-preview]'),form=$('#clock-settings-form');
  if(!time||!preview||!form||!window.ClassNoteClockMotion?.renderDigits)return;
  window.clearInterval(clockPreviewTimer);window.clearInterval(clockMotionDemoTimer);window.clearTimeout(clockMotionDemoTimeout);
  const epoch=++clockMotionDemoEpoch,values=['08:59:58','08:59:59','09:00:00','09:00:01'];let index=0;
  const step=()=>{
    if(epoch!==clockMotionDemoEpoch)return;
    const transition=form.elements.namedItem('desktop_clock_transition')?.value||'fade';
    const duration=Math.max(.15,Math.min(.85,Number(form.elements.namedItem('desktop_clock_transition_duration')?.value)||.32));
    preview.dataset.motionPreview='running';
    window.ClassNoteClockMotion.renderDigits(time,values[index++],{effect:transition,duration,enabled:form.elements.namedItem('desktop_clock_effects')?.value!=='static'&&!readReducedMotion()});
    if(index>=values.length){window.clearInterval(clockMotionDemoTimer);clockMotionDemoTimer=0;clockMotionDemoTimeout=window.setTimeout(()=>{if(epoch!==clockMotionDemoEpoch)return;delete preview.dataset.motionPreview;clockPreviewRefresh?.();clockPreviewTimer=window.setInterval(()=>clockPreviewRefresh?.(),1000);},duration*1000+80);}
  };
  step();clockMotionDemoTimer=window.setInterval(step,520);
}

async function loadClockPreviewFont(id) {
  if(!id||!('FontFace' in window)||clockPreviewFontAttempts.has(id))return;
  clockPreviewFontAttempts.add(id);
  const response=await fetch(`/api/admin/desktop-clock/fonts/${encodeURIComponent(id)}`,{credentials:'same-origin',cache:'force-cache'});
  if(!response.ok)throw new Error('自定义字体无法读取。');
  const face=new FontFace(`ClassNoteAdminClock-${id}`,await response.arrayBuffer());await face.load();document.fonts.add(face);clockPreviewFontId=id;
}

async function renderCurrent({ preserveScroll = false } = {}) {
  const epoch = ++renderEpoch;
  const activeElement = document.activeElement;
  const activeId = activeElement?.id || '';
  const selectionStart = typeof activeElement?.selectionStart === 'number' ? activeElement.selectionStart : null;
  const selectionEnd = typeof activeElement?.selectionEnd === 'number' ? activeElement.selectionEnd : null;
  const { route, params } = parseLocation();
  updateState({ route, query: params.q || '' });
  $('#app-shell').dataset.route = route;
  $('#app-shell').dataset.level = routes[route]?.level || 'primary';
  renderNavigation(route); renderTopbar(route);
  const root = $('#page-root');
  root.innerHTML = loadingState();
  try {
    const html = await renderRoute(route, params);
    if (epoch !== renderEpoch) return;
    root.innerHTML = html;
    enhanceControls(root);
    renderTopbar(route);
    mountDisplayPreviewFrame(route);
    mountDisplayScreenPreview(route);
    mountClockPreview(route);
    mountTransferWorkspace(route, { toast });
    mountV7SuiteViews(route, { toast, reload: () => render() });
    installCommandPalette({ navigate, routes, featureGroups });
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
    else { releaseWhiteboardCanvas(); if (whiteboardSessionId) void endWhiteboardSession(); }
    if (route === 'settings') {
      const theme = $('#theme-select'); if (theme) theme.value = readTheme();
      const reducedMotion = $('#reduce-motion-select'); if (reducedMotion) reducedMotion.checked = readReducedMotion();
    }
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
  void checkNewReleaseNotice();
}

async function checkNewReleaseNotice() {
  const currentVersion=document.querySelector('meta[name="classnote-version"]')?.content||'';
  if(!currentVersion)return;
  try{
    const response=await fetch('/assets/releases.json',{cache:'no-cache'});if(!response.ok)return;
    const releases=await response.json(),current=releases.find(item=>item.version===currentVersion);if(!current?.releaseId)return;
    const key='classnote.release.seen',previous=localStorage.getItem(key)||'';
    if(!previous||previous===current.releaseId||previous===currentVersion)return;
    const oldRelease=releases.find(item=>item.version===previous||item.releaseId===previous);
    if(oldRelease?.releaseId===current.releaseId)return;
    localStorage.setItem(key,current.releaseId);
    const root=$('#release-notice-root');if(!root)return;
    root.innerHTML=`<aside class="release-notice glass" role="status"><span>${icon('sparkles')}</span><div><strong>ClassNote ${esc(currentVersion)} 已更新</strong><small>${esc(current.summary||'查看本次版本记录。')}</small></div><button type="button" class="button button--quiet" data-action="release-notice-view">查看记录</button><button type="button" class="icon-button" data-action="release-notice-dismiss" aria-label="关闭更新提示">${icon('close')}</button></aside>`;
  }catch{/* A release-notice network error must not interrupt login or page rendering. */}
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
  openForm('绑定教室大屏',[field('配对码','code','',{required:true,placeholder:'输入大屏显示的配对码'}),field('终端名称','terminal_name','教室大屏',{required:true})],async d=>{const result=await api('/api/admin/devices/pair',{method:'POST',body:{code:d.code.trim(),terminal_name:d.terminal_name.trim()}});toast(`“${result.terminal_name||d.terminal_name}”已绑定，等待终端心跳。`);await renderCurrent({preserveScroll:true});});
}
function editClass(id) {
  const row=state.classes.find(x=>x.class_id===id); if(!row){void api('/api/admin/classes').then(items=>{state.classes=items;editClass(id);}).catch(e=>toast(e.message,'error'));return;}
  openForm('编辑班级',[field('班级名称','name',row.name,{required:true}),field('班级编号','class_code',row.class_code||''),field('备注','notes',row.notes||'',{type:'textarea',rows:3})],async d=>{await api(`/api/admin/classes/${encodeURIComponent(id)}`,{method:'PUT',body:d});toast('班级信息已保存。');await renderCurrent({preserveScroll:true});});
}

function newCourse(day = 1, course = null) {
  const id = course?.id || '';
  const weekdayField = id
    ? field('星期', 'weekday', course?.weekday || day, { type: 'select', choices: weekdays.map((d, i) => ({ value: i + 1, label: `星期${d}` })) })
    : field('适用星期（可多选）', 'weekdays', [String(day)], { type: 'select', multiple: true, choices: weekdays.map((d, i) => ({ value: i + 1, label: `星期${d}` })) });
  openForm(course ? '编辑课程' : '添加课程', [
    weekdayField,
    field('课程名称', 'title', course?.title || '', { required: true }),
    field('开始时间', 'start_time', course?.start_time || '08:00', { type: 'time', required: true }),
    field('结束时间', 'end_time', course?.end_time || '08:45', { type: 'time', required: true }),
    field('备注', 'notes', course?.notes || '', { type: 'textarea', rows: 2, full: true }),
    field('id', 'id', id, { type: 'hidden' })
  ], async (d, formEl) => {
    if (d.end_time <= d.start_time) throw new Error('结束时间必须晚于开始时间。');
    if (id) {
      const body = { weekday: Number(d.weekday), title: d.title, start_time: d.start_time, end_time: d.end_time, notes: d.notes || '' };
      await api(`/api/admin/courses/${id}`, { method: 'PUT', body });
      toast('课程已更新。');
    } else {
      const rawDays = Array.isArray(d.weekdays)
        ? d.weekdays
        : (typeof formEl?.getAll === 'function' ? formEl.getAll('weekdays') : [d.weekdays ?? day]);
      const selectedDays = rawDays.map(v => Number(v)).filter(n => n >= 1 && n <= 7);
      const uniqueDays = [...new Set(selectedDays)];
      if (!uniqueDays.length) throw new Error('请至少选择一个上课星期。');
      for (const wd of uniqueDays) {
        await api('/api/admin/courses', {
          method: 'POST',
          body: { weekday: wd, title: d.title, start_time: d.start_time, end_time: d.end_time, notes: d.notes || '' }
        });
      }
      toast(`已成功添加 ${uniqueDays.length} 天课程。`);
    }
    await renderCurrent({ preserveScroll: true });
  });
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
  const publishMode=item?.status==='scheduled'?'scheduled':item?.status==='published'?'immediate':'draft';
  openForm(item?'编辑班级公告':'新建班级公告',[
    field('标题','title',item?.title||'',{required:true}),field('发布方式','publish_mode',publishMode,{type:'select',choices:[{value:'immediate',label:'立即展示'},{value:'scheduled',label:'定时展示'},{value:'draft',label:'保存草稿'}]}),
    field('公告分类','category',item?.category||'daily',{type:'select',choices:[{value:'daily',label:'日常通知'},{value:'important',label:'重要通知'},{value:'exam',label:'考试安排'},{value:'schedule',label:'日程安排'},{value:'event',label:'活动通知'},{value:'urgent',label:'紧急通知'}]}),
    field('优先级','priority',item?.priority||'normal',{type:'select',choices:[{value:'normal',label:'普通'},{value:'important',label:'重要'},{value:'urgent',label:'紧急'}]}),
    field('大屏呈现','display_style',item?.display_style||'banner',{type:'select',choices:[...(item?.display_style==='legacy'?[{value:'legacy',label:'沿用旧版显示方式'}]:[]),{value:'banner',label:'顶部横幅'},{value:'fullscreen',label:'全屏公告'},{value:'ticker',label:'底部滚动字幕'},{value:'widget',label:'信息栏组件'},{value:'admin_only',label:'仅管理端存档'}]}),
    field('定时展示时间','scheduled_at',item?.scheduled_at?new Date(item.scheduled_at).toISOString().slice(0,16):'',{type:'datetime-local'}),
    field('有效期至','expires_at',item?.expires_at?new Date(item.expires_at).toISOString().slice(0,16):'',{type:'datetime-local'}),
    field('公告正文','content',item?.content||'',{type:'textarea',rows:5,full:true}),field('置顶','pinned',Boolean(item?.pinned),{type:'checkbox'}),
    field('大屏展示秒数（0 表示直到撤下/过期）','display_duration_seconds',item?.display_duration_seconds||0,{type:'number',min:0,max:86400}),field('首次展示提醒','reminder_enabled',item?.reminder_enabled!==false,{type:'checkbox'}),
    field('提醒时长（秒）','reminder_duration_seconds',item?.reminder_duration_seconds||3,{type:'number',min:1,max:15}),
  ],async d=>{const mode=d.publish_mode||'draft';if(d.display_style==='admin_only'&&mode!=='draft')throw new Error('仅管理端存档的公告不能立即展示或定时发布。');const body={title:d.title,content:d.content||'',category:d.category||'daily',priority:d.priority||'normal',display_style:d.display_style||'legacy',scheduled_at:mode==='scheduled'?toIso(d.scheduled_at):'',publish_now:mode==='immediate',expires_at:toIso(d.expires_at),pinned:checkedModal(d,'pinned'),display_duration_seconds:Number(d.display_duration_seconds||0),reminder_enabled:checkedModal(d,'reminder_enabled'),reminder_duration_seconds:Number(d.reminder_duration_seconds||3)};await api(id?`/api/admin/announcements/${id}`:'/api/admin/announcements',{method:id?'PUT':'POST',body});toast(mode==='immediate'?'公告已保存并开始展示。':mode==='scheduled'?'公告已加入定时展示。':'公告已保存为草稿。');await renderCurrent({preserveScroll:true});},item?'保存修改':'保存公告',true);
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
  openForm('新建综合信息布局',[field('布局名称','name','',{required:true}),field('布局结构','preset','custom',{type:'select',choices:[{value:'custom',label:'自由布局'},{value:'main-aside',label:'主栏 + 侧栏'},{value:'columns',label:'多栏'},{value:'single',label:'单栏'}]})],async d=>{const layout=await api('/api/admin/information-layouts',{method:'POST',body:{name:d.name,preset:d.preset,widgets:[]}});state.data.delete('layout-editor');toast('已创建布局，请添加并排列模块。');navigate('layout-editor',{id:layout.id});});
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
function loadWhiteboardImage(mediaId){
  if(!mediaId)return null;
  if(whiteboardImageCache.has(mediaId))return whiteboardImageCache.get(mediaId);
  const image=new Image();whiteboardImageCache.set(mediaId,image);
  image.onload=()=>paintBoard();image.onerror=()=>{whiteboardImageCache.delete(mediaId);toast('白板图片暂时无法读取，请确认资源仍在当前班级媒体库。','error',4500);};
  image.src=`/api/media/image/${encodeURIComponent(mediaId)}`;return image;
}
function drawBoardGeometry(ctx,stroke,width,height){
  const points=stroke.points||[];if(points.length<2)return false;
  const a={x:points[0].x*width,y:points[0].y*height},b={x:points[1].x*width,y:points[1].y*height};
  const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y),w=Math.max(1,right-left),h=Math.max(1,bottom-top),cx=(left+right)/2,cy=(top+bottom)/2;
  const line=(x1,y1,x2,y2)=>{ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);};
  ctx.beginPath();
  if(stroke.tool==='line')line(a.x,a.y,b.x,b.y);
  else if(stroke.tool==='arrow'){
    line(a.x,a.y,b.x,b.y);const angle=Math.atan2(b.y-a.y,b.x-a.x),head=Math.max(10,Math.min(24,Number(stroke.width||4)*4));
    line(b.x,b.y,b.x-head*Math.cos(angle-.48),b.y-head*Math.sin(angle-.48));line(b.x,b.y,b.x-head*Math.cos(angle+.48),b.y-head*Math.sin(angle+.48));
  }else if(stroke.tool==='rect')ctx.rect(left,top,w,h);
  else if(stroke.tool==='ellipse')ctx.ellipse(cx,cy,w/2,h/2,0,0,Math.PI*2);
  else if(stroke.tool==='triangle'){line(cx,top,right,bottom);line(right,bottom,left,bottom);line(left,bottom,cx,top);}
  else if(stroke.tool==='compass')ctx.ellipse(cx,cy,Math.min(w,h)/2,Math.min(w,h)/2,0,0,Math.PI*2);
  else if(stroke.tool==='protractor'){
    const radius=Math.min(w,h)/2;ctx.ellipse(cx,cy,radius,radius,Math.PI,Math.PI*2);line(cx-radius,cy,cx+radius,cy);
    for(let degree=0;degree<=180;degree+=10){const angle=Math.PI+degree*Math.PI/180,inner=radius*(degree%30===0?.82:.9);line(cx+Math.cos(angle)*inner,cy+Math.sin(angle)*inner,cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius);}
  }else if(stroke.tool==='ruler'){
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1,nx=-dy/length,ny=dx/length;line(a.x,a.y,b.x,b.y);
    for(let index=0;index<=20;index++){const t=index/20,x=a.x+dx*t,y=a.y+dy*t,mark=index%5===0?12:6;line(x,y,x+nx*mark,y+ny*mark);}
  }else if(stroke.tool==='axes'){
    line(left,cy,right,cy);line(cx,bottom,cx,top);
    line(right,cy,right-10,cy-5);line(right,cy,right-10,cy+5);line(cx,top,cx-5,top+10);line(cx,top,cx+5,top+10);
    for(let x=left+12;x<right;x+=12){line(x,cy-3,x,cy+3);}for(let y=top+12;y<bottom;y+=12){line(cx-3,y,cx+3,y);}
  }else return false;
  ctx.stroke();return true;
}
function drawBoardStroke(ctx, stroke, width, height) {
  const points=stroke.points||[];if(!points.length)return;
  if(stroke.tool==='image'){
    const image=loadWhiteboardImage(stroke.media_id);if(!image?.complete||!image.naturalWidth||points.length<2)return;
    const x1=points[0].x*width,y1=points[0].y*height,x2=points[1].x*width,y2=points[1].y*height;ctx.drawImage(image,Math.min(x1,x2),Math.min(y1,y2),Math.max(1,Math.abs(x2-x1)),Math.max(1,Math.abs(y2-y1)));return;
  }
  ctx.save();ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.globalAlpha=Math.max(.1,Math.min(1,Number(stroke.opacity)||1));ctx.strokeStyle=stroke.color||'#111111';ctx.fillStyle=stroke.color||'#111111';ctx.lineWidth=Math.max(1,Number(stroke.width)||4);ctx.lineCap='round';ctx.lineJoin='round';
  if(stroke.tool==='text'){
    const fontSize=Math.max(10,Math.min(128,Number(stroke.font_size)||32))*Math.max(.35,width/1920);
    ctx.font=`${fontSize}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;ctx.textBaseline='top';
    String(stroke.text||'').split('\n').slice(0,8).forEach((line,index)=>ctx.fillText(line.slice(0,200),points[0].x*width,points[0].y*height+index*fontSize*1.25,Math.max(fontSize,width*.6)));
    ctx.restore();return;
  }
  if(drawBoardGeometry(ctx,stroke,width,height)){ctx.restore();return;}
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
  canvas.addEventListener('pointerdown',event=>{
    if(!whiteboardSessionId||!['REMOTE_ACTIVE'].includes(state.data.get('whiteboard')?.ownership?.state)){const host=canvas.closest('.whiteboard-canvas-wrap');if(host)host.dataset.error=!state.targetId?'选择一台在线大屏后才能远程书写。':state.data.get('whiteboard')?.ownership?.local_active?'大屏正在本地使用白板，远程书写暂不可用。':'终端尚未确认白板连接，暂不能书写。';return;}
    if(canvas.closest('.whiteboard-canvas-wrap')?.hasAttribute('data-error'))delete canvas.closest('.whiteboard-canvas-wrap').dataset.error;
    event.preventDefault();const point=pointerPoint(event),pending=whiteboardPendingInsertion;
    if(pending){
      whiteboardPendingInsertion=null;let stroke;
      if(pending.tool==='image'){
        const rect=canvas.getBoundingClientRect(),widthFraction=Math.min(.32,Math.max(.14,pending.widthFraction||.26)),aspect=Math.max(.2,Math.min(5,Number(pending.aspect)||1.5));
        const heightFraction=Math.min(.72,widthFraction*rect.width/Math.max(1,rect.height)/aspect),x=Math.min(point.x,1-widthFraction),y=Math.min(point.y,1-heightFraction);
        stroke={tool:'image',media_id:pending.media_id,color:'#FFFFFF',width:1,opacity:1,points:[{x,y},{x:x+widthFraction,y:y+heightFraction}]};
      }else stroke={tool:'text',text:pending.text,font_size:pending.font_size,color:pending.color||$('#whiteboard-color')?.value||'#111111',width:1,opacity:1,points:[point]};
      void whiteboardOperation('push',{stroke}).catch(error=>toast(`插入内容失败：${error.message}`,'error',5000));return;
    }
    canvas.setPointerCapture(event.pointerId);const selectedTool=$('#whiteboard-tool')?.value||'ballpoint';
    whiteboardDrawing={tool:selectedTool,color:$('#whiteboard-color')?.value||'#111111',width:Number($('#whiteboard-width')?.value)||4,opacity:selectedTool==='highlighter'?.28:1,points:[point],pointerId:event.pointerId};paintBoard();
  });
  canvas.addEventListener('pointermove',event=>{
    if(!whiteboardDrawing||event.pointerId!==whiteboardDrawing.pointerId)return;
    const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
    event.preventDefault();const point=pointerPoint(event),previous=whiteboardDrawing.points.at(-1);whiteboardDrawing.points.push(point);
    if(whiteboardDrawing.points.length>2000)whiteboardDrawing.points=whiteboardDrawing.points.filter((_,i)=>i%2===0);
    if(['line','arrow','rect','ellipse','ruler','triangle','protractor','compass','axes'].includes(whiteboardDrawing.tool)){
      whiteboardDrawing.points=[whiteboardDrawing.points[0],point];paintBoard();return;
    }
    const ctx=canvas.getContext('2d');ctx.save();ctx.globalCompositeOperation=whiteboardDrawing.tool==='eraser'?'destination-out':'source-over';ctx.globalAlpha=whiteboardDrawing.opacity??1;ctx.strokeStyle=whiteboardDrawing.color;ctx.fillStyle=whiteboardDrawing.color;ctx.lineWidth=whiteboardDrawing.width;ctx.lineCap='round';ctx.lineJoin='round';
    if(previous){ctx.beginPath();ctx.moveTo(previous.x*rect.width,previous.y*rect.height);ctx.lineTo(point.x*rect.width,point.y*rect.height);ctx.stroke();}else{ctx.beginPath();ctx.arc(point.x*rect.width,point.y*rect.height,whiteboardDrawing.width/2,0,Math.PI*2);ctx.fill();}ctx.restore();
  });
  const finish=async event=>{if(!whiteboardDrawing)return;if(event?.pointerId!=null&&whiteboardDrawing.pointerId!=null&&event.pointerId!==whiteboardDrawing.pointerId)return;const stroke=whiteboardDrawing;whiteboardDrawing=null;paintBoard();try{await whiteboardOperation('push',{stroke});}catch(error){toast(`笔迹未能同步：${error.message}`,'error',5000);}};
  canvas.addEventListener('pointerup',event=>void finish(event));canvas.addEventListener('pointercancel',event=>void finish(event));canvas.addEventListener('lostpointercapture',event=>{if(whiteboardDrawing)void finish(event);});
  whiteboardResizeObserver?.disconnect();whiteboardResizeObserver=new ResizeObserver(()=>paintBoard());whiteboardResizeObserver.observe(canvas);
}

function releaseWhiteboardCanvas(){
  whiteboardResizeObserver?.disconnect();whiteboardResizeObserver=null;
  whiteboardDrawing=null;whiteboardPendingInsertion=null;whiteboardDocument=null;
  whiteboardImageCache.clear();
}

async function enterWhiteboard() {
  const canvas=$('#whiteboard-canvas');if(!canvas)return;
  const saved=state.data.get('whiteboard')||{};whiteboardDocument=saved.document||null;whiteboardRevision=Number(saved.revision)||0;paintBoard();attachBoardInput();
  if(!state.targetId){
    canvas.dataset.readonly='true';
    const host=canvas.closest('.whiteboard-canvas-wrap');
    if(host)host.dataset.ownership='未选择大屏';
    return;
  }
  const key=`classnote.admin-v2.whiteboard.${state.classId}.${state.targetId}`;
  try {
    let targetSystem=null;
    try{targetSystem=await api('/api/admin/display-os/system');}catch{}
    const stored=sessionStorage.getItem(key)||'';
    const result=await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'begin',...(stored?{session_id:stored}:{})}});
    whiteboardSessionId=result.session_id;sessionStorage.setItem(key,whiteboardSessionId);
    if(targetSystem?.active_system==='display-os'){
      try{
        const apps=await api('/api/admin/display-os/apps');
        if(apps.current_app!=='whiteboard'){
          const opened=await api('/api/admin/display-os/apps',{method:'POST',body:{app_id:'whiteboard',request_id:crypto.randomUUID().replaceAll('-','')}});
          if(opened.execution_id)void monitorDisplayOSAppExecution(opened.execution_id,state.targetId,state.classId,'电子白板');
        }
      }catch(error){await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'end',session_id:result.session_id}}).catch(()=>{});whiteboardSessionId='';sessionStorage.removeItem(key);throw new Error(`远程会话已建立，但无法打开 Display OS 白板：${error.message}`);}
    }
    if(result.document){whiteboardDocument=result.document;whiteboardRevision=Number(result.revision)||0;const info=state.data.get('whiteboard')||{};state.data.set('whiteboard',{...info,document:whiteboardDocument,revision:whiteboardRevision,ownership:{state:'REMOTE_ACTIVE',remote_active:true}});const host=canvas.closest('.whiteboard-canvas-wrap');if(host)host.dataset.ownership='管理端已连接';delete canvas.dataset.readonly;paintBoard();}
    window.clearInterval(whiteboardRenewTimer);whiteboardRenewTimer=window.setInterval(async()=>{if(!whiteboardSessionId)return;try{await api('/api/admin/whiteboard/session',{method:'POST',body:{action:'renew',session_id:whiteboardSessionId}});}catch(error){toast(`白板连接中断：${error.message}`,'error',5000);whiteboardSessionId='';window.clearInterval(whiteboardRenewTimer);}},10000);
  } catch(error) { canvas.dataset.readonly='true';const host=canvas.closest('.whiteboard-canvas-wrap');if(host)host.dataset.error=error.message;toast(error.message,'error',5000); }
}

async function endWhiteboardSession() {
  window.clearInterval(whiteboardRenewTimer);whiteboardRenewTimer=0;
  const id=whiteboardSessionId;whiteboardSessionId='';
  const key=`classnote.admin-v2.whiteboard.${state.classId}.${state.targetId}`;try{sessionStorage.removeItem(key);}catch{}
  if(!id)return;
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
  document.addEventListener('toggle',event=>{
    const details=event.target;
    if(details instanceof HTMLDetailsElement&&details.dataset.collapsibleKey)writeStored(details.dataset.collapsibleKey,details.open);
  },true);
  document.addEventListener('click',event=>{
    const clockTab=event.target.closest('[data-clock-tab]');
    if(clockTab){
      event.preventDefault();
      const form=$('#clock-settings-form'),tab=clockTab.dataset.clockTab;
      if(form&&['style','background','layout','effects','components'].includes(tab)){
        writeStored('clock-studio-tab',tab);
        form.dataset.clockActiveTab=tab;
        form.querySelectorAll('[data-clock-tab-panel]').forEach(panel=>{panel.hidden=panel.dataset.clockTabPanel!==tab;});
        document.querySelectorAll('[data-clock-tab]').forEach(button=>button.setAttribute('aria-selected',String(button===clockTab)));
        enhanceControls(form);
      }
      return;
    }
    const go=event.target.closest('[data-go]');
    if(go){event.preventDefault();if(go.closest('#layer-root'))closeModal(null);navigate(go.dataset.go);return;}
    const format=event.target.closest('[data-format]');
    if(format){event.preventDefault();applyEditorFormat(format.dataset.format);return;}
    const trigger=event.target.closest('[data-action]');if(!trigger)return;
    event.preventDefault();if(trigger.closest('#layer-root'))closeModal(null);
    void handleAction(trigger.dataset.action,trigger);
  });
  document.addEventListener('submit',async event=>{
    const form=event.target;
    const formId=form.getAttribute('id')||'';
    if(formId==='login-form'){event.preventDefault();const password=new FormData(form).get('password');const submit=form.querySelector('button[type="submit"]');submit.disabled=true;void login(password).then(activateSession).catch(error=>{const target=$('#auth-error');if(target)target.textContent=error.message;submit.disabled=false;});return;}
    if(formId==='knowledge-form'){event.preventDefault();void doKnowledgePublish(form).catch(error=>toast(error.message,'error',5000));return;}
    if(formId==='motion-settings-form'){
      event.preventDefault();
      const data=new FormData(form),slider=form.querySelector('[name="display_transition_duration"]');
      const initial=Number(form.dataset.originalDuration||slider?.value||1.1);
      const duration=slider?.dataset.userChanged==='true'?Number(slider.value):initial;
      if(!window.ClassNoteDisplayMotion?.definitions.some(item=>item.id===data.get('display_transition_effect'))){toast('请选择一个有效的大屏转场效果。','error');return;}
      await saveDisplayPatch({display_transition_effect:data.get('display_transition_effect'),display_motion_profile:data.get('display_motion_profile'),display_transition_duration:duration},'动效配置已保存；在线终端仍需返回应用回执。');return;
    }
    if(formId==='display-settings-form'){
      event.preventDefault();
      if(!form.reportValidity())return;
      const data=new FormData(form),current=state.data.get('display-settings')||{};
      void saveDisplayPatch({theme:data.get('theme'),display_transition_effect:data.get('display_transition_effect'),display_motion_profile:data.get('display_motion_profile'),display_transition_duration:Number(data.get('display_transition_duration')),title_size:Number(data.get('title_size')),body_size:Number(data.get('body_size')),page_interval:data.has('page_interval')?Number(data.get('page_interval')):Number(current.page_interval)||12,show_clock:data.has('show_clock'),auto_page_turn:data.has('auto_page_turn')});
      return;
    }
    if(formId==='fleet-batch-form'){
      event.preventDefault();
      const data = new FormData(form);
      const terminal_ids = data.getAll('terminal_ids').map(String).filter(Boolean);
      const batchAction = String(data.get('action') || '');
      const payload = batchAction === 'switch_system'
        ? { system_id: String(data.get('system_id') || 'display-os') }
        : batchAction === 'urgent_notice'
          ? { title: String(data.get('notice_title') || '紧急通知'), duration_seconds: 180 }
          : {};
      void api('/api/admin/devices/batch-action', { method: 'POST', body: { terminal_ids, action: batchAction, payload } })
        .then(res => { toast(`批量操作完成：${res.ok_count}/${res.total} 台成功。`, 'success', 4500); return renderCurrent({ preserveScroll: true }); })
        .catch(err => toast(err.message, 'error', 5000));
      return;
    }
    if(formId==='classic-partial-form'){
      event.preventDefault();
      if(!form.reportValidity())return;
      const group = form.dataset.classicGroup || '';
      const data = new FormData(form);
      const patch = {};
      if (group === 'appearance') {
        patch.theme = data.get('theme') || 'dark';
        patch.display_style = data.get('display_style') || 'classic';
        patch.title_size = Number(data.get('title_size')) || 58;
        patch.body_size = Number(data.get('body_size')) || 30;
        patch.line_height = Number(data.get('line_height')) || 1.7;
        patch.library_width = Number(data.get('library_width')) || 23;
        patch.show_clock = data.has('show_clock');
        patch.show_brand = data.has('show_brand');
        patch.library_visible = data.has('library_visible');
        patch.hide_header_in_immersive = data.has('hide_header_in_immersive');
      } else if (group === 'playback') {
        patch.mode = data.get('mode') || 'standard';
        patch.empty_strategy = data.get('empty_strategy') || 'latest';
        patch.page_interval = Number(data.get('page_interval')) || 12;
        patch.switch_interval = Number(data.get('switch_interval')) || 30;
        patch.time_zone = String(data.get('time_zone') || 'Asia/Shanghai').trim() || 'Asia/Shanghai';
        patch.auto_page_turn = data.has('auto_page_turn');
        patch.auto_play = data.has('auto_play');
        patch.loop_playback = data.has('loop_playback');
        patch.wake_on_publish = data.has('wake_on_publish');
      } else if (group === 'controls') {
        patch.local_controls_enabled = data.has('local_controls_enabled');
        patch.toolbar_fixed_visible = data.has('toolbar_fixed_visible');
        patch.toolbar_auto_hide_seconds = Number(data.get('toolbar_auto_hide_seconds')) || 4;
        patch.image_default_fit = data.get('image_default_fit') || 'contain';
        patch.image_zoom_enabled = data.has('image_zoom_enabled');
        patch.image_double_tap_zoom = data.has('image_double_tap_zoom');
        patch.image_zoom_max = Number(data.get('image_zoom_max')) || 3;
        patch.whiteboard_smoothing = data.get('whiteboard_smoothing') || 'standard';
        patch.whiteboard_stylus_priority = data.has('whiteboard_stylus_priority');
        patch.whiteboard_finger_writing = data.has('whiteboard_finger_writing');
      } else if (group === 'eyecare') {
        patch.eyecare = {
          enabled: data.has('eyecare_enabled'),
          warm_filter_percent: Number(data.get('eyecare_warm_filter_percent')) || 0,
          dim_percent: Number(data.get('eyecare_dim_percent')) || 0,
          pixel_shift_enabled: data.has('eyecare_pixel_shift_enabled'),
          auto_night_enabled: data.has('eyecare_auto_night_enabled'),
          auto_night_start: String(data.get('eyecare_auto_night_start') || '19:00'),
          auto_night_end: String(data.get('eyecare_auto_night_end') || '07:00'),
          sleep_enabled: data.has('eyecare_sleep_enabled'),
          sleep_start: String(data.get('eyecare_sleep_start') || '22:30'),
          sleep_end: String(data.get('eyecare_sleep_end') || '06:30')
        };
      } else if (group === 'motion') {
        patch.display_transition_effect = data.get('display_transition_effect') || 'spatial-reflow';
        patch.display_motion_profile = data.get('display_motion_profile') || 'adaptive';
        patch.display_transition_duration = Number(data.get('display_transition_duration')) || 1.1;
      } else if (group === 'module:overview') {
        patch.information_layout = data.get('information_layout') || 'main-aside';
        patch.information_dynamic_mode = data.get('information_dynamic_mode') || 'smart';
        patch.information_priority_profile = data.get('information_priority_profile') || 'balanced';
        patch.information_clock = data.has('information_clock');
        patch.information_today = data.has('information_today');
        patch.information_latest = data.has('information_latest');
        patch.information_show_courses = data.has('information_show_courses');
        patch.information_show_tasks = data.has('information_show_tasks');
        patch.information_show_announcements = data.has('information_show_announcements');
        patch.information_show_events = data.has('information_show_events');
      } else if (group === 'module:knowledge') {
        patch.title_size = Number(data.get('title_size')) || 58;
        patch.body_size = Number(data.get('body_size')) || 30;
        patch.line_height = Number(data.get('line_height')) || 1.7;
        patch.empty_strategy = data.get('empty_strategy') || 'latest';
        patch.page_interval = Number(data.get('page_interval')) || 12;
        patch.auto_page_turn = data.has('auto_page_turn');
        patch.library_visible = data.has('library_visible');
        patch.wake_on_publish = data.has('wake_on_publish');
      } else if (group === 'module:courses') {
        patch.information_show_courses = data.has('information_show_courses');
        patch.time_zone = String(data.get('time_zone') || 'Asia/Shanghai').trim() || 'Asia/Shanghai';
      } else if (group === 'module:media') {
        patch.image_default_fit = data.get('image_default_fit') || 'contain';
        patch.image_zoom_max = Number(data.get('image_zoom_max')) || 3;
        patch.switch_interval = Number(data.get('switch_interval')) || 30;
        patch.image_zoom_enabled = data.has('image_zoom_enabled');
        patch.image_double_tap_zoom = data.has('image_double_tap_zoom');
        patch.auto_play = data.has('auto_play');
        patch.loop_playback = data.has('loop_playback');
      }
      void saveDisplayPatch(patch, 'Classic OS 设置已保存；不影响 Display OS。');
      return;
    }
    if(formId==='display-os-partial-form'){
      event.preventDefault();
      if(!form.reportValidity())return;
      const group = form.dataset.partialGroup || '';
      const data = new FormData(form);
      const current = state.data.get('display-os-config') || {};
      const base = structuredClone(current.settings || {});
      if (group === 'appearance') {
        base.theme = data.get('theme') || base.theme || 'light';
        base.topbar_style = data.get('topbar_style') || base.topbar_style || 'minimal';
        base.show_topbar = data.has('show_topbar');
        base.show_clock = data.has('show_clock');
        base.show_class = data.has('show_class');
      } else if (group === 'dock') {
        base.dock_position = data.get('dock_position') || 'bottom';
        base.dock_alignment = data.get('dock_alignment') || 'center';
        base.dock_item_size = Number(data.get('dock_item_size')) || 52;
        base.dock_icon_size = Number(data.get('dock_icon_size')) || 24;
        base.dock_gap = data.has('dock_gap') ? Number(data.get('dock_gap')) : 6;
        base.dock_background_strength = Number(data.get('dock_background_strength')) || 90;
        base.show_dock = data.has('show_dock');
        base.dock_auto_hide = data.has('dock_auto_hide');
      } else if (group === 'eyecare') {
        base.eyecare = {
          enabled: data.has('eyecare_enabled'),
          warm_filter_percent: Number(data.get('eyecare_warm_filter_percent')) || 0,
          dim_percent: Number(data.get('eyecare_dim_percent')) || 0,
          pixel_shift_enabled: data.has('eyecare_pixel_shift_enabled'),
          auto_night_enabled: data.has('eyecare_auto_night_enabled'),
          auto_night_start: String(data.get('eyecare_auto_night_start') || '19:00'),
          auto_night_end: String(data.get('eyecare_auto_night_end') || '07:00'),
          sleep_enabled: data.has('eyecare_sleep_enabled'),
          sleep_start: String(data.get('eyecare_sleep_start') || '22:30'),
          sleep_end: String(data.get('eyecare_sleep_end') || '06:30')
        };
      } else if (group === 'motion') {
        base.motion = {
          ...(base.motion || {}),
          enabled: data.has('motion_enabled'),
          effect: data.get('motion_effect') || 'spatial-focus',
          profile: data.get('motion_profile') || 'balanced',
          duration_ms: Number(data.get('motion_duration_ms')) || 850,
          intensity: Number(data.get('motion_intensity')) || 65,
          respect_reduced_motion: data.has('respect_reduced_motion')
        };
      } else if (group === 'desktop-editor') {
        const nextDesktop = data.getAll('desktop_app_ids');
        const nextDock = data.getAll('dock_app_ids');
        const nextStartup = data.get('startup_app') || 'home';
        const validation = validateDesktopAndDockConfig({
          desktop_app_ids: nextDesktop,
          dock_app_ids: nextDock,
          startup_app: nextStartup,
          show_topbar: base.show_topbar !== false,
          show_dock: base.show_dock !== false
        });
        if (!validation.valid) { toast(validation.errors[0], 'error', 5000); return; }
        base.desktop_app_ids = validation.desktop_app_ids;
        base.dock_app_ids = validation.dock_app_ids;
        base.startup_app = nextStartup;
        base.desktop_wallpaper_id = data.get('desktop_wallpaper_id') || '';
        base.desktop_grid_columns = Number(data.get('desktop_grid_columns')) || 6;
        base.desktop_icon_size = Number(data.get('desktop_icon_size')) || 64;
        if (data.has('desktop_tile_gap')) base.desktop_tile_gap = Number(data.get('desktop_tile_gap')) || 16;
        if (data.has('desktop_wallpaper_cycle_seconds')) base.desktop_wallpaper_cycle_seconds = Number(data.get('desktop_wallpaper_cycle_seconds')) || 0;
        base.desktop_labels_visible = data.has('desktop_labels_visible');
      } else if (group === 'module:overview') {
        base.overview = {
          ...(base.overview || {}),
          preset: data.get('overview_preset') || 'adaptive',
          hide_empty: data.has('overview_hide_empty'),
          show_seconds: data.has('overview_show_seconds'),
          show_date: data.has('overview_show_date'),
          show_weekday: data.has('overview_show_weekday')
        };
      } else if (group === 'module:knowledge') {
        base.title_size = Number(data.get('title_size')) || 64;
        base.body_size = Number(data.get('body_size')) || 38;
        if (data.has('reading_layout')) base.reading_layout = data.get('reading_layout') || 'editorial';
        base.knowledge = {
          ...(base.knowledge || {}),
          default_mode: data.get('knowledge_default_mode') || 'standard',
          font_scale: data.get('knowledge_font_scale') || 'standard',
          show_date: data.has('knowledge_show_date'),
          carousel_enabled: data.has('knowledge_carousel_enabled'),
          carousel_interval_seconds: Number(data.get('knowledge_carousel_interval_seconds')) || 20
        };
      } else if (group === 'module:courses') {
        base.course_default_view = data.get('course_default_view') || 'today';
      } else if (group === 'module:media') {
        base.media = {
          ...(base.media || {}),
          default_view: data.get('media_default_view') || 'single',
          default_fit: data.get('media_default_fit') || 'contain',
          capsule_auto_hide: data.has('media_capsule_auto_hide'),
          slideshow_enabled: data.has('media_slideshow_enabled'),
          slideshow_interval_seconds: Number(data.get('media_slideshow_interval_seconds')) || 12
        };
      }
      void api('/api/admin/display-os/config', { method: 'PUT', body: { settings: base, base_revision: Number(current.revision || 0) } })
        .then(result => {
          state.data.set('display-os-config', result);
          toast(result.scope === 'terminal' ? 'Display OS 设置已保存；不影响 Classic OS。' : 'Display OS 班级默认设置已保存；不影响 Classic OS。');
          return renderCurrent({ preserveScroll: true });
        }).catch(error => toast(error.message, 'error', 5000));
      return;
    }
    if(formId==='display-os-config-form'){
      event.preventDefault();
      if(!form.reportValidity())return;
      const data=new FormData(form),current=state.data.get('display-os-config')||{};
      const settings={theme:data.get('theme'),topbar_style:data.get('topbar_style'),dock_position:data.get('dock_position'),dock_alignment:data.get('dock_alignment'),dock_item_size:Number(data.get('dock_item_size')),dock_icon_size:Number(data.get('dock_icon_size')),dock_gap:Number(data.get('dock_gap')),dock_background_strength:Number(data.get('dock_background_strength')),startup_app:data.get('startup_app'),title_size:Number(data.get('title_size')),body_size:Number(data.get('body_size')),show_clock:data.has('show_clock'),show_class:data.has('show_class'),show_topbar:data.has('show_topbar'),show_dock:data.has('show_dock'),dock_auto_hide:data.has('dock_auto_hide'),desktop_grid_columns:Number(data.get('desktop_grid_columns')),desktop_icon_size:Number(data.get('desktop_icon_size')),desktop_tile_gap:Number(data.get('desktop_tile_gap')),desktop_labels_visible:data.has('desktop_labels_visible'),desktop_wallpaper_id:data.get('desktop_wallpaper_id')||'',desktop_wallpaper_cycle_ids:data.getAll('desktop_wallpaper_cycle_ids'),desktop_wallpaper_cycle_seconds:Number(data.get('desktop_wallpaper_cycle_seconds')),desktop_app_ids:data.getAll('desktop_app_ids'),dock_app_ids:data.getAll('dock_app_ids'),
  course_default_view:data.get('course_default_view')||'today',
  overview:{preset:data.get('overview_preset')||'adaptive',hide_empty:data.has('overview_hide_empty'),show_seconds:data.has('overview_show_seconds'),show_date:true,show_weekday:true},
  knowledge:{default_mode:data.get('knowledge_default_mode')||'standard',font_scale:data.get('knowledge_font_scale')||'standard',show_date:true,carousel_enabled:data.has('knowledge_carousel_enabled'),carousel_interval_seconds:20},
  media:{default_view:data.get('media_default_view')||'single',default_fit:data.get('media_default_fit')||'contain',capsule_auto_hide:data.has('media_capsule_auto_hide'),slideshow_enabled:data.has('media_slideshow_enabled'),slideshow_interval_seconds:12}};
      void api('/api/admin/display-os/config',{method:'PUT',body:{settings,base_revision:Number(current.revision||0)}}).then(result=>{state.data.set('display-os-config',result);state.data.delete('display-os-wallpaper-pending');toast(result.scope==='terminal'?'Display OS 设置已保存；等待该终端应用。':'Display OS 班级默认设置已保存。');return renderCurrent({preserveScroll:true});}).catch(error=>toast(error.message,'error',5000));
      return;
    }
    if(formId==='clock-settings-form'){event.preventDefault();void persistClockEditor().catch(error=>toast(error.message,'error',5000));return;}
    if(formId==='timer-form'){event.preventDefault();const data=new FormData(form),seconds=Math.max(30,Number(data.get('duration_minutes')||45)*60);void api('/api/admin/display/timer',{method:'POST',body:{action:'start',timer_type:data.get('timer_type'),display_mode:data.get('timer_display_mode'),title:data.get('timer_title')||'',duration_seconds:seconds}}).then(result=>{toast(result.command?'计时命令已提交，等待目标终端回执。':'计时配置已保存到班级默认设置。','info');return renderCurrent({preserveScroll:true});}).catch(error=>toast(error.message,'error'));return;}
  });
  document.addEventListener('change',async event=>{
    const target=event.target;
    if(target.matches('[data-settings-search]')){
      const val = target.value;
      const sys = target.dataset.settingsSys || state.data.get('settings-system-scope') || '';
      clearTimeout(window.__cnSettingsSearchTimer);
      window.__cnSettingsSearchTimer = setTimeout(() => {
        const nextParams = {};
        if (sys) nextParams.sys = sys;
        if (val) nextParams.q = val;
        navigate('display-settings', nextParams, { replace: true });
        requestAnimationFrame(() => {
          const next = $('[data-settings-search]');
          if (next) { next.focus(); next.setSelectionRange(val.length, val.length); }
        });
      }, 180);
      return;
    }
    if(target.form?.id==='display-os-config-form'||target.form?.id==='display-os-partial-form')updateDisplayOSDesktopPreview(target.form);
    if(target.id==='editor-media-file'){
      const file=target.files?.[0];target.value='';
      if(file)void uploadEditorMedia(file);
      return;
    }
    if(target.id==='theme-select'){applyTheme(target.value);return;}
    if(target.id==='nav-style-select'){localStorage.setItem('classnote.admin-v2.nav',target.value);$('#mobile-navigation').dataset.style=target.value;return;}
    if(target.id==='reduce-motion-select'){const enabled=target.checked;localStorage.setItem('classnote.admin-v2.reduce-motion',String(enabled));applyMotionPreference(enabled);return;}
    if(target.matches('[data-auto-page-turn]')){const interval=$('[data-page-interval]');if(interval)interval.disabled=!target.checked;return;}
    if(target.id==='clock-layout-select'){
      const editor=state.data.get('clock-editor'),layout=editor?.layouts?.find(item=>item.id===target.value);if(!editor||!layout)return;
      if(editor.dirty&&!await confirmAction('切换时钟布局','当前布局有未保存修改。继续切换会放弃这些修改。','放弃并切换')){target.value=editor.activeId;return;}
      navigate('clock',{layout:layout.id},{replace:true});return;
    }
    if(target.id==='layout-preview-device'){const editor=state.data.get('layout-editor');if(editor){editor.previewRatio=target.value;state.data.set('layout-editor',editor);const canvas=$('[data-layout-editor-canvas]');if(canvas)canvas.style.aspectRatio=target.value.replace(':',' / ');}return;}
    if(target.dataset.layoutField){updateInformationWidgetField(target);const editor=state.data.get('layout-editor');const widget=editor?.layout.widgets?.find(item=>item.id===editor.selectedId);if(widget)syncLayoutWidgetPreview(widget);void renderCurrent({preserveScroll:true});return;}
    if(target.id==='layout-preset'){const editor=state.data.get('layout-editor');if(editor){editor.layout.preset=target.value;editor.dirty=true;state.data.set('layout-editor',editor);}return;}
    if(target.id==='display-os-wallpaper-upload'){
      const file=target.files?.[0];target.value='';if(!file)return;
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024){toast('桌面壁纸仅支持 PNG、JPEG 或 WebP，且不超过 10 MB。','error');return;}
      try{const created=await api('/api/admin/desktop-clock/wallpapers',{method:'POST',headers:{'Content-Type':file.type,'X-Filename':encodeURIComponent(file.name),'X-Asset-Name':encodeURIComponent(file.name.replace(/\.[^.]+$/,''))},body:file,timeoutMs:120000});const form=$('#display-os-config-form'),select=form?.elements.namedItem('desktop_wallpaper_id');if(!form||!select){toast('壁纸已上传到当前班级资源库；重新打开 Display OS 设置后即可选择。','info',4500);return;}if(![...select.options].some(option=>option.value===created.id)){const option=document.createElement('option');option.value=created.id;option.textContent=created.name||file.name.replace(/\.[^.]+$/,'');select.add(option);}select.value=created.id;const list=form.querySelector('.display-os-wallpaper-list');if(list){list.querySelector('small')?.remove();if(![...list.querySelectorAll('input')].some(input=>input.value===created.id)){const label=document.createElement('label'),checkbox=document.createElement('input'),name=document.createElement('span');checkbox.type='checkbox';checkbox.name='desktop_wallpaper_cycle_ids';checkbox.value=created.id;name.textContent=created.name||file.name.replace(/\.[^.]+$/,'');label.append(checkbox,name);list.prepend(label);}}updateDisplayOSDesktopPreview(form);toast('壁纸已上传并选中；其他未保存设置仍保留。保存 Display OS 设置后应用到当前终端。','success',4500);}catch(error){toast(error.message,'error',5000);}return;
    }
    if(target.id==='clock-wallpaper-upload'){
      const file=target.files?.[0];target.value='';if(!file)return;
      if(file.size>10*1024*1024){toast('壁纸文件不能超过 10 MB。','error');return;}
      readClockEditorForm();
      try{const created=await api('/api/admin/desktop-clock/wallpapers',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream','X-Filename':encodeURIComponent(file.name),'X-Asset-Name':encodeURIComponent(file.name.replace(/\.[^.]+$/,''))},body:file,timeoutMs:120000});const editor=state.data.get('clock-editor');editor.wallpapers=[created,...editor.wallpapers];editor.layout.wallpaper={...(editor.layout.wallpaper||{}),id:`custom:${created.id}`};editor.dirty=true;state.data.set('clock-editor',editor);toast('壁纸已上传；点击保存后同步到大屏。','success');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error',5000);}return;
    }
    if(target.id==='clock-font-upload'){
      const file=target.files?.[0];target.value='';if(!file)return;
      if(file.size>3*1024*1024){toast('字体文件不能超过 3 MB。','error');return;}
      readClockEditorForm();
      openForm('上传桌面时钟字体',[field('字体显示名称','name',file.name.replace(/\.[^.]+$/,''),{required:true})],async data=>{const filename=encodeURIComponent(file.name),name=encodeURIComponent(String(data.name||'').trim());await api('/api/admin/desktop-clock/fonts',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream','X-Filename':filename,'X-Font-Name':name},body:file,timeoutMs:120000});const editor=state.data.get('clock-editor');editor.fonts=await api('/api/admin/desktop-clock/fonts');editor.layout.config.desktop_clock_font='custom';editor.layout.config.desktop_clock_custom_font_id=editor.fonts[0]?.id||'';editor.dirty=true;state.data.set('clock-editor',editor);toast('字体已上传；选择保存后同步到大屏。');await renderCurrent({preserveScroll:true});},'上传');return;
    }
    if(target.id==='whiteboard-page'){void whiteboardOperation('page_select',{page_id:target.value}).catch(error=>toast(error.message,'error'));return;}
    if(target.id==='whiteboard-background'){void whiteboardOperation('background',{background:target.value,page_id:whiteboardDocument?.active_page_id}).catch(error=>toast(error.message,'error'));return;}
    if(target.id==='knowledge-subject'||target.id==='knowledge-sort'){const params=parseLocation().params;navigate('knowledge',{...params,subject_id:$('#knowledge-subject')?.value||'',sort:$('#knowledge-sort')?.value||'updated',offset:''},{replace:true});return;}
    if(target.id==='media-tab-select'){navigate('media',{tab:target.value});return;}
    if(target.matches('[data-clock-field]')){markClockEditorDirty();clockPreviewRefresh?.();}
  });
  document.addEventListener('input',event=>{
    const target=event.target;
    if(target.form?.id==='display-os-config-form')updateDisplayOSDesktopPreview(target.form);
    if(target.id==='layout-name'){const editor=state.data.get('layout-editor');if(editor){editor.layout.name=target.value;editor.dirty=true;state.data.set('layout-editor',editor);}return;}
    if(target.dataset.clockField){markClockEditorDirty();clockPreviewRefresh?.();return;}
    if(target.dataset.layoutField){updateInformationWidgetField(target);const editor=state.data.get('layout-editor');const widget=editor?.layout.widgets?.find(item=>item.id===editor.selectedId);if(widget)syncLayoutWidgetPreview(widget);return;}
    if(target.id==='layout-preset'){const editor=state.data.get('layout-editor');if(editor){editor.layout.preset=target.value;editor.dirty=true;state.data.set('layout-editor',editor);}return;}
    if(target.id==='knowledge-query'){
      window.clearTimeout(searchTimer);searchTimer=window.setTimeout(()=>{const params=parseLocation().params;navigate('knowledge',{...params,q:target.value,offset:''},{replace:true});},280);return;
    }
    if(target.id==='global-query'){
      window.clearTimeout(searchTimer);searchTimer=window.setTimeout(()=>navigate('search',{q:target.value},{replace:true}),320);return;
    }
    if(target.id==='release-query'){
      const query=target.value.trim().toLocaleLowerCase();let visible=0;document.querySelectorAll('.release-record').forEach(record=>{record.hidden=Boolean(query&&!record.textContent.toLocaleLowerCase().includes(query));if(!record.hidden)visible++;});const empty=$('[data-release-empty]');if(empty)empty.hidden=visible>0;return;
    }
    if(target.matches('[data-motion-duration]')){target.dataset.userChanged='true';const label=$('#motion-duration-value');if(label)label.textContent=`${Number(target.value).toFixed(2)} 秒`;return;}
    if(target.matches('[data-studio-range]')){const output=$('[data-studio-range-value]');if(output)output.textContent=target.value;return;}
    if(target.id==='feature-query'){
      const query=target.value.trim().toLocaleLowerCase();document.querySelectorAll('.feature-row').forEach(row=>{row.hidden=Boolean(query&&!row.dataset.search.toLocaleLowerCase().includes(query));});document.querySelectorAll('[data-feature-group]').forEach(group=>{group.hidden=Boolean(query&&!group.querySelector('.feature-row:not([hidden])'));});return;
    }
    if(target.id==='device-query'){
      const query=target.value.trim().toLocaleLowerCase();document.querySelectorAll('.list-row[data-row-id]').forEach(row=>{row.hidden=query&&!row.textContent.toLocaleLowerCase().includes(query);});return;
    }
  });
  document.addEventListener('pointerdown',event=>{if(event.target.closest('#whiteboard-canvas'))event.preventDefault();},{passive:false});
  document.addEventListener('pointerdown',event=>{if(event.target.closest('.editor-tools [data-format]'))event.preventDefault();});
  document.addEventListener('pointerdown',event=>{
    if(state.route!=='layout-editor')return;
    if(event.pointerType==='mouse'&&event.button!==0)return;
    const node=event.target.closest('.layout-editor-widget'),canvas=event.target.closest('[data-layout-editor-canvas]');if(!node||!canvas)return;
    const editor=state.data.get('layout-editor'),widget=editor?.layout.widgets?.find(item=>item.id===node.dataset.layoutWidget);if(!editor||!widget)return;
    editor.selectedId=widget.id;state.data.set('layout-editor',editor);document.querySelectorAll('.layout-editor-widget').forEach(item=>item.classList.toggle('is-selected',item===node));
    if(widget.locked){void renderCurrent({preserveScroll:true});return;}
    const rect=canvas.getBoundingClientRect();layoutPointerGesture={editor,widgetId:widget.id,pointerId:event.pointerId,resize:Boolean(event.target.closest('[data-layout-resize]')),startX:event.clientX,startY:event.clientY,rect,start:{x:Number(widget.x)||0,y:Number(widget.y)||0,w:Number(widget.w)||24,h:Number(widget.h)||20}};
    try{canvas.setPointerCapture(event.pointerId);}catch{}event.preventDefault();
  });
  document.addEventListener('pointermove',event=>{
    const gesture=layoutPointerGesture;if(!gesture||gesture.pointerId!==event.pointerId)return;const widget=gesture.editor.layout.widgets.find(item=>item.id===gesture.widgetId);if(!widget)return;
    const dx=(event.clientX-gesture.startX)/gesture.rect.width*100,dy=(event.clientY-gesture.startY)/gesture.rect.height*100;
    if(gesture.resize){widget.w=Math.max(3,Math.min(100-gesture.start.x,gesture.start.w+dx));widget.h=Math.max(3,Math.min(100-gesture.start.y,gesture.start.h+dy));}
    else{widget.x=Math.max(0,Math.min(100-gesture.start.w,gesture.start.x+dx));widget.y=Math.max(0,Math.min(100-gesture.start.h,gesture.start.y+dy));}
    gesture.editor.dirty=true;state.data.set('layout-editor',gesture.editor);syncLayoutWidgetPreview(widget);
  });
  const finishLayoutPointer=event=>{if(!layoutPointerGesture||layoutPointerGesture.pointerId!==event.pointerId)return;layoutPointerGesture=null;void renderCurrent({preserveScroll:true});};
  document.addEventListener('pointerup',finishLayoutPointer);document.addEventListener('pointercancel',finishLayoutPointer);
  document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();navigate('search');setTimeout(()=>$('#global-query')?.focus(),50);}});
  const content=$('#content-scroll');content?.addEventListener('scroll',()=>{if(state.route)state.routeState.set(state.route,{scroll:content.scrollTop,query:state.query});},{passive:true});
}

async function start() {
  applyTheme();installControlKit();bindGlobalEvents();
  try { const session=await getSession(); await activateSession(session); }
  catch(error) { if(error.status===401)renderLogin(''); else {renderLogin(`连接服务失败：${error.message}`);const card=$('#login-form');if(card){const button=card.querySelector('button');button.textContent='重试连接';button.type='button';button.addEventListener('click',()=>void start(),{once:true});}} }
}

window.addEventListener('storage',event=>{if(event.key==='classnote.admin-v2.theme')applyTheme(event.newValue||'system');});
void start();

async function saveDisplayPatch(patch, message='展示设置已保存；在线终端将返回执行状态。') {
  const raw = state.data.get('display-settings') || {};
  const current = raw.settings && typeof raw.settings === 'object' ? raw.settings : raw;
  try {
    const result = await api('/api/admin/display/settings', { method: 'PUT', body: { settings: { ...current, ...patch } } });
    state.data.set('display-settings', result.settings || { ...current, ...patch });
    state.data.set('display-settings-envelope', result);
    toast(result.command ? message : 'Classic OS 默认设置已保存；不影响 Display OS。', result.command ? 'info' : 'success');
    await renderCurrent({ preserveScroll: true });
  } catch (error) { toast(error.message, 'error', 5000); }
}

async function playMotionPreview(effect = $('#motion-effect-value')?.value, direction = $('#motion-direction')?.value || 'toggle') {
  const frame=$('#motion-preview-frame'),status=$('#motion-preview-status'),duration=Math.max(.5,Math.min(1.8,Number($('#motion-settings-form [name="display_transition_duration"]')?.value)||1.1));
  if(!frame){toast('大屏预览尚未打开。','error');return;}
  if(motionPreviewRunning)return;
  const demo=frame.contentWindow?.ClassNoteDisplayMotionDemo;
  if(!demo){if(status)status.textContent='真实大屏预览仍在加载，请稍后重试。';return;}
  const sequence=direction==='toggle'?['classic-to-apple','apple-to-classic']:[direction];
  const playButton=$('[data-action="motion-play"]'),directionSelect=$('#motion-direction');
  const controls=[playButton,directionSelect,...document.querySelectorAll('[data-motion-effect-card]'),directionSelect?.nextElementSibling].filter(Boolean);
  motionPreviewRunning=true;controls.forEach(control=>{control.disabled=true;});
  try{
    const source=sequence[0]==='apple-to-classic'?'apple':'classic';
    const profile=$('#motion-settings-form [name="display_motion_profile"]')?.value||'adaptive';
    const prepared=await demo.prepare(source,profile);
    if(prepared?.style!==source)throw new Error('真实大屏预览未能准备目标风格。');
    let result=null,degraded=false;
    for(const step of sequence){
      if(status){status.dataset.state='playing';status.textContent=`正在预览：${effect} · ${step==='classic-to-apple'?'经典 → Apple':'Apple → 经典'}`;}
      result=await demo.play(effect,duration,step);
      const actual=result?.result?.status;
      if(actual==='degraded')degraded=true;
      if(!['finished','degraded'].includes(actual)){
        const message=actual==='reduced-motion'?'系统启用了减少动态效果，本次按系统设置未播放。':actual==='cancelled'?'预览被中断，请重试。':actual==='disabled'?'当前终端配置已关闭动效。':`大屏渲染器未完成该动效（${actual||'无回执'}）。`;
        if(status){status.dataset.state='unavailable';status.textContent=message;}
        return;
      }
      const stage=$(`[data-motion-thumbnail="${CSS.escape(effect)}"]`);
      if(stage&&window.ClassNoteDisplayMotion){const from=window.ClassNoteDisplayMotion.capture(stage);stage.dataset.layout=stage.dataset.layout==='apple'?'classic':'apple';await window.ClassNoteDisplayMotion.play(stage,effect,.65,{before:from,direction:step==='classic-to-apple'?1:-1,performance:'enhanced'});}
    }
    const completed=sequence.length===2?'双向真实预览完成':`${sequence[0]==='classic-to-apple'?'经典 → Apple':'Apple → 经典'}预览完成`;
    if(status){status.dataset.state=degraded?'degraded':'finished';status.textContent=`${degraded?'性能优先':'真实'}${completed}（${result.effect}）${degraded?'；已缩短时长并降低昂贵效果':'；未发送终端命令，也未保存配置。'}`;}
  }catch(error){if(status){status.dataset.state='error';status.textContent=`预览失败：${error.message||'大屏页面未就绪'}`;}toast(`预览失败：${error.message||'无法执行动效'}`,'error',4500);}
  finally{motionPreviewRunning=false;controls.forEach(control=>{if(control.isConnected)control.disabled=false;});}
}

function chooseMotionEffect(effect){
  const input=$('#motion-effect-value');if(!input)return;
  input.value=effect;
  document.querySelectorAll('[data-motion-effect-card]').forEach(card=>{const selected=card.dataset.motionEffectCard===effect;card.classList.toggle('is-selected',selected);card.setAttribute('aria-pressed',String(selected));const check=card.querySelector('.motion-effect-check');if(check)check.innerHTML=selected?icon('check'):'';});
}

const CLOCK_BOOLEAN_FIELDS=new Set(['desktop_clock_hour12','desktop_clock_seconds','desktop_clock_ampm','desktop_clock_date','desktop_clock_weekday','desktop_clock_flip_animation','desktop_clock_number_particles','desktop_clock_background_particles']);
const CLOCK_IGNORED_FIELDS=new Set(['desktop_clock_layouts','desktop_clock_active_layout_id','desktop_clock_version']);
function markClockEditorDirty(){
  const editor=state.data.get('clock-editor');if(!editor)return;
  editor.dirty=true;state.data.set('clock-editor',editor);
  const saveRow=$('.clock-settings-save-row');if(saveRow)saveRow.hidden=false;
  document.querySelectorAll('[data-clock-save-button]').forEach(button=>{button.hidden=false;});
}
function readClockEditorForm(){
  const editor=state.data.get('clock-editor'),form=$('#clock-settings-form');if(!editor||!form)return editor;
  const data=new FormData(form),config={...editor.layout.config};
  for(const input of form.querySelectorAll('[data-clock-field]')){
    const key=input.dataset.clockField;if(!key.startsWith('desktop_clock_')||CLOCK_IGNORED_FIELDS.has(key))continue;
    if(CLOCK_BOOLEAN_FIELDS.has(key))config[key]=input.type==='checkbox'?input.checked:false;
    else if(input.type==='number'||input.type==='range')config[key]=Number(input.value);
    else config[key]=String(input.value);
  }
  const wallpaper={...(editor.layout.wallpaper||{})};
  wallpaper.id=String(data.get('wallpaper_id')||'');
  wallpaper.fit=data.get('wallpaper_fit')==='contain'?'contain':'cover';
  wallpaper.focus_x=Number(data.get('wallpaper_focus_x')??50);wallpaper.focus_y=Number(data.get('wallpaper_focus_y')??50);
  wallpaper.scale=Number(data.get('wallpaper_scale')||100);wallpaper.brightness=Number(data.get('wallpaper_brightness')??1);
  wallpaper.blur=Number(data.get('wallpaper_blur')||0);wallpaper.overlay_color=String(data.get('wallpaper_overlay_color')||'#000000');
  wallpaper.overlay=Number(data.get('wallpaper_overlay')||0);wallpaper.interval_seconds=Number(data.get('wallpaper_interval_seconds')||60);wallpaper.transition=String(data.get('wallpaper_transition')||'fade');
  editor.layout.name=String($('#layout-name')?.value||editor.layout.name).trim()||editor.layout.name;
  editor.layout.preset=$('#layout-preset')?.value||editor.layout.preset||'custom';
  editor.layout.config=config;editor.layout.wallpaper=wallpaper;editor.layout.updated_at=new Date().toISOString();
  editor.activeId=editor.layout.id||editor.activeId;editor.settings={...editor.settings,...config};
  editor.dirty=true;state.data.set('clock-editor',editor);const saveRow=$('.clock-settings-save-row');if(saveRow)saveRow.hidden=false;document.querySelectorAll('[data-clock-save-button]').forEach(button=>{button.hidden=false;});return editor;
}
async function persistClockEditor({render=true,notify=true}={}){
  const editor=readClockEditorForm();if(!editor)throw new Error('时钟编辑状态已失效，请重新打开。');
  const layouts=editor.layouts.map(item=>item.id===editor.layout.id?editor.layout:item);
  if(!layouts.some(item=>item.id===editor.layout.id))layouts.push(editor.layout);
  const next={...editor.settings,...editor.layout.config,desktop_clock_layouts:layouts,desktop_clock_active_layout_id:editor.activeId||editor.layout.id};
  const result=await api('/api/admin/display/settings',{method:'PUT',body:{settings:next}});
  editor.settings=result.settings||next;editor.layouts=editor.settings.desktop_clock_layouts||layouts;editor.activeId=editor.settings.desktop_clock_active_layout_id||editor.activeId;
  editor.layout=editor.layouts.find(item=>item.id===editor.activeId)||editor.layout;editor.dirty=false;
  state.data.set('clock-editor',editor);state.data.set('display-settings',editor.settings);
  if(notify)toast(result.command?'时钟配置已保存并提交目标大屏，等待终端确认。':'时钟配置已保存到当前班级默认设置。',result.command?'info':'success');
  if(render)await renderCurrent({preserveScroll:true});
  return editor.layout;
}
function editClockWidget(widget=null){
  const editor=readClockEditorForm();if(!editor)return;
  const types=[['date_week','日期与星期'],['week_number','日历周数'],['academic_week','学期教学周'],['class_name','班级名称'],['current_course','当前课程'],['next_course','下一节课程'],['course_countdown','课程进度'],['exam_countdown','考试倒计时'],['date_countdown','重要日期倒数'],['announcement','班级公告'],['course_reminder','课程提醒'],['task','待办事项'],['text','自定义文字'],['image','自定义图片'],['logo','校徽 / 班徽'],['timetable','今日课表'],['quote','每日一句']];
  const item=widget||{id:`clock_${crypto.randomUUID().replaceAll('-','')}`,type:'text',title:'自定义文字',x:5,y:5,w:24,h:12,visible:true,locked:false,settings:{text:'',value:'',target_at:'',start_date:'',color:'#F2F2F2',font_size:24,align:'left',media_id:'',fit:'contain'}};
  const cfg=item.settings||{};
  const imageAssets=(editor.media||[]).filter(asset=>asset.kind==='image');
  openForm(widget?'编辑时钟组件':'添加时钟组件',[
    field('组件类型','type',item.type,{type:'select',choices:types.map(([value,label])=>({value,label}))}),
    field('组件标题','title',item.title||'',{required:true}),field('文字内容','text',cfg.text||'',{type:'textarea',rows:3,full:true}),
    field('到期后显示（日期倒数组件）','value',cfg.value||'',{placeholder:'例如：活动已开始'}),
    field('目标日期（倒数组件）','target_at',cfg.target_at||'',{type:'datetime-local'}),field('学期开始日期','start_date',cfg.start_date||'',{type:'date'}),
    field('横向位置 %','x',item.x??5,{type:'number',min:0,max:95,step:.5}),field('纵向位置 %','y',item.y??5,{type:'number',min:0,max:95,step:.5}),
    field('宽度 %','w',item.w??24,{type:'number',min:5,max:100,step:.5}),field('高度 %','h',item.h??12,{type:'number',min:5,max:100,step:.5}),
    field('文字颜色','color',cfg.color||'#F2F2F2',{type:'color'}),field('字号','font_size',cfg.font_size||24,{type:'number',min:12,max:96}),
    field('对齐','align',cfg.align||'left',{type:'select',choices:[{value:'left',label:'左对齐'},{value:'center',label:'居中'},{value:'right',label:'右对齐'}]}),
    field('图片资源（图片或校徽组件）','media_id',cfg.media_id||'',{type:'select',choices:[{value:'',label:imageAssets.length?'不选择图片':'媒体库中没有图片'},...imageAssets.map(asset=>({value:asset.id,label:asset.filename}))]}),
    field('图片适配','fit',cfg.fit||'contain',{type:'select',choices:[{value:'contain',label:'完整显示'},{value:'cover',label:'填满模块'}]})
  ],async data=>{
    if(editor.layout.widgets.length>=40&&!widget)throw new Error('桌面时钟布局最多包含 40 个组件。');
    const type=String(data.type||'text'),next={...item,type,title:String(data.title||'').trim(),x:Number(data.x),y:Number(data.y),w:Number(data.w),h:Number(data.h),visible:item.visible!==false,locked:item.locked===true,settings:{...cfg,text:String(data.text||''),value:String(data.value||''),target_at:String(data.target_at||''),start_date:String(data.start_date||''),color:String(data.color||'#F2F2F2'),font_size:Number(data.font_size)||24,align:String(data.align||'left'),media_id:String(data.media_id||''),fit:String(data.fit||cfg.fit||'contain')}};
    if(['image','logo'].includes(type)&&next.settings.media_id&&!imageAssets.some(asset=>asset.id===next.settings.media_id))throw new Error('所选图片已不存在，请从媒体库重新选择。');
    if(widget){editor.layout.widgets=editor.layout.widgets.map(value=>value.id===widget.id?next:value);}else editor.layout.widgets.push(next);
    editor.dirty=true;state.data.set('clock-editor',editor);await renderCurrent({preserveScroll:true});
  },widget?'保存组件':'添加组件',true);
}

const INFO_WIDGET_DEFAULTS={clock:{},date:{},course:{view:'today'},countdown:{},tasks:{},announcement:{},today:{},latest:{auto_play:false},text:{text:''},image:{url:''},qr:{value:''},weather:{latitude:'',longitude:''}};
function addInformationWidget(type){
  const editor=state.data.get('layout-editor');if(!editor)return;
  if(editor.layout.widgets.length>=24){toast('综合信息布局最多包含 24 个模块。','error');return;}
  const index=editor.layout.widgets.length,id=`widget_${crypto.randomUUID().replaceAll('-','').slice(0,20)}`;
  const widget={id,type,geometry_unit:'percent',x:(index%3)*32,y:Math.floor(index/3)*28,w:29,h:23,z_index:index,visible:true,locked:false,resize_mode:'fixed',title:({clock:'时间',date:'日期',course:'今日课程',countdown:'课堂计时',tasks:'学习任务',announcement:'班级公告',today:'今日知识点',latest:'历史知识点',text:'自定义文字',image:'图片',qr:'二维码',weather:'天气'})[type]||type,settings:{...(INFO_WIDGET_DEFAULTS[type]||{})},style_config:{background:'#FFFFFF',color:'#202124',font_size:24,align:'left',show_background:true}};
  editor.layout.widgets.push(widget);editor.selectedId=id;editor.dirty=true;state.data.set('layout-editor',editor);void renderCurrent({preserveScroll:true});
}
function updateInformationWidgetField(input){
  const editor=state.data.get('layout-editor'),widget=editor?.layout.widgets?.find(item=>item.id===editor.selectedId);if(!widget)return;
  const key=input.dataset.layoutField,value=input.type==='checkbox'?input.checked:input.value,style=widget.style_config||{},settings=widget.settings||{};
  if(['x','y','w','h','z_index'].includes(key)){const number=Number(value);if(!Number.isFinite(number))return;widget[key]=key==='w'?Math.max(3,Math.min(100-(Number(widget.x)||0),number)):key==='h'?Math.max(3,Math.min(100-(Number(widget.y)||0),number)):key==='x'?Math.max(0,Math.min(97,number)):key==='y'?Math.max(0,Math.min(97,number)):number;}
  else if(key==='title')widget.title=String(value).slice(0,80);
  else if(key==='font_size')widget.style_config={...style,font_size:Math.max(12,Math.min(96,Number(value)||24))};
  else if(['background','color','align','show_background'].includes(key))widget.style_config={...style,[key]:value};
  else if(key==='resize_mode')widget.resize_mode=value;
  else if(key==='text')widget.settings={...settings,text:String(value).slice(0,1000)};
  else if(key==='value')widget.settings={...settings,value:String(value).slice(0,2048)};
  else if(key==='image_url')widget.settings={...settings,url:String(value)};
  else if(key==='course_view')widget.settings={...settings,view:String(value)};
  else if(key==='rotate_interval_seconds'){if(value==='')delete widget.settings.rotate_interval_seconds;else widget.settings={...settings,rotate_interval_seconds:Math.max(5,Math.min(3600,Number(value)||30))};}
  else if(['latitude','longitude'].includes(key))widget.settings={...settings,[key]:value===''?'':Number(value)};
  else if(key==='visible'||key==='locked')widget[key]=Boolean(value);
  editor.dirty=true;state.data.set('layout-editor',editor);
}
function syncLayoutWidgetPreview(widget){
  const node=document.querySelector(`[data-layout-widget="${widget.id}"]`);if(!node)return;
  const style=widget.style_config||{},settings=widget.settings||{};
  node.style.left=`${Number(widget.x)||0}%`;node.style.top=`${Number(widget.y)||0}%`;node.style.width=`${Math.max(3,Number(widget.w)||24)}%`;node.style.height=`${Math.max(3,Number(widget.h)||20)}%`;
  node.style.setProperty('--layout-widget-bg',style.background||'#FFFFFF');node.style.setProperty('--layout-widget-color',style.color||'#202124');node.style.setProperty('--layout-widget-font-size',`${Number(style.font_size)||24}px`);node.style.textAlign=style.align||'left';node.classList.toggle('is-background-hidden',style.show_background===false);
  node.hidden=widget.visible===false;
  const title=node.querySelector('strong');if(title)title.textContent=widget.title||widget.type;
  const hasWeatherCoordinates=String(settings.latitude??'').trim()!==''&&String(settings.longitude??'').trim()!=='';
  const summary=node.querySelector('[data-layout-widget-summary]');if(summary){summary.textContent=widget.type==='text'?settings.text||'输入自定义内容':widget.type==='qr'?settings.value||'输入二维码内容':widget.type==='image'?settings.url?'图片已选择':'选择图片':widget.type==='weather'?hasWeatherCoordinates?'位置已设置，天气由终端读取':'需要设置经纬度':widget.type==='course'?({today:'今日课程',current:'当前课程',next:'下一节课程',timeline:'课程时间线',week:'完整周课表'})[settings.view||'today']:title?.textContent||widget.type;}
  const image=node.querySelector('img');if(image){const url=widget.type==='image'?String(settings.url||''):'';if(url)image.setAttribute('src',url);else image.removeAttribute('src');image.hidden=!url;}
}
async function saveInformationLayout(){
  const editor=state.data.get('layout-editor');if(!editor)throw new Error('布局编辑状态已失效，请重新进入。');
  editor.layout.name=String($('#layout-name')?.value||editor.layout.name).trim();editor.layout.preset=$('#layout-preset')?.value||'custom';
  if(!editor.layout.name)throw new Error('请先填写布局名称。');
  for(const widget of editor.layout.widgets.filter(item=>item.visible!==false)){
    if(widget.x<0||widget.y<0||widget.w<3||widget.h<3||widget.x+widget.w>100.01||widget.y+widget.h>100.01)throw new Error(`“${widget.title||widget.type}”需要位于画布边界内，且宽高至少为 3%。`);
    if(widget.type==='image'&&!/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(String(widget.settings?.url||'')))throw new Error(`请为“${widget.title||'图片'}”选择一个已上传的图片资源。`);
    if(widget.type==='qr'&&!String(widget.settings?.value||'').trim())throw new Error('二维码模块需要内容或网址。');
    if(widget.type==='weather'&&(String(widget.settings?.latitude??'').trim()===''||String(widget.settings?.longitude??'').trim()===''||!Number.isFinite(Number(widget.settings.latitude))||Number(widget.settings.latitude)<-90||Number(widget.settings.latitude)>90||!Number.isFinite(Number(widget.settings.longitude))||Number(widget.settings.longitude)<-180||Number(widget.settings.longitude)>180))throw new Error('天气模块需要有效的纬度和经度。');
  }
  const id=editor.layout.id,body={name:editor.layout.name,preset:editor.layout.preset,widgets:editor.layout.widgets};
  const saved=await api(id?`/api/admin/information-layouts/${encodeURIComponent(id)}`:'/api/admin/information-layouts',{method:id?'PUT':'POST',body});
  editor.layout=saved;editor.rows=[...(editor.rows||[]).filter(item=>String(item.id)!==String(saved.id)),saved];editor.dirty=false;state.data.set('layout-editor',editor);
  toast('综合信息布局已保存到当前班级。');
  if(!id)navigate('layout-editor',{id:saved.id},{replace:true});else await renderCurrent({preserveScroll:true});
  return saved;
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
  const body={date:data.get('date'),title:String(data.get('title')||'').trim(),content:String(data.get('content')||''),tag_ids:data.getAll('tag_ids')};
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
  navigate('knowledge',{view:'published'});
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
  openModal({title:'知识点预览',body:`<div class="surface surface-pad"><div class="inline-meta"><span>${esc(date||'未设置日期')}</span></div><h2 id="editor-preview-title">${esc(title)}</h2><div class="markdown-preview"></div></div>`,actions:`<button type="button" class="button" data-modal-close>返回编辑</button>`,wide:true,label:'知识点内容预览'});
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
  try { await api(`/api/admin/drafts/${encodeURIComponent(date)}`,{method:'PUT',body:{title:String(data.get('title')||''),content:String(data.get('content')||''),tag_ids:data.getAll('tag_ids')}}); toast('草稿已保存。'); }
  catch(error){toast(error.message,'error',5000);}
}

function scheduleEditorEntry() {
  const form=$('#knowledge-form');if(!form)return;
  const content=new FormData(form);
  const scheduledId=content.get('scheduled_id');const existing=state.data.get('editing-entry');
  openForm('设置定时发布',[field('发布时间','publish_at',scheduledId&&existing?.publish_at?new Date(existing.publish_at).toISOString().slice(0,16):'',{type:'datetime-local',required:true}),field('记录日期','date',content.get('date')||dateToday(),{type:'hidden'})],async data=>{
    const publishAt=toIso(data.publish_at);if(!publishAt||Date.parse(publishAt)<=Date.now())throw new Error('请选择未来的发布时间。');
    const body={date:String(content.get('date')||''),title:String(content.get('title')||'').trim(),content:String(content.get('content')||''),tag_ids:content.getAll('tag_ids'),publish_at:publishAt};
    await api(scheduledId?`/api/admin/scheduled/${encodeURIComponent(scheduledId)}`:'/api/admin/scheduled',{method:scheduledId?'PUT':'POST',body});
    toast('已加入定时发布。');navigate('scheduled');
  },'安排发布');
}

async function monitorDisplayOSAppExecution(executionId, terminalId, classId, appName) {
  for(let attempt=0;attempt<6;attempt++){
    await new Promise(resolve=>window.setTimeout(resolve,1500));
    if(state.targetId!==terminalId||state.classId!==classId)return;
    try{
      const result=await api(`/api/admin/display-os/apps?execution_id=${encodeURIComponent(executionId)}`,{headers:{'X-ClassNote-Target-Terminal':terminalId}});
      const execution=result.execution;
      if(!execution)break;
      if(['applied','failed','expired','cancelled'].includes(execution.status)){
        if(execution.status==='applied')toast(`终端已确认${appName}操作。`);
        else toast(`${appName}操作${displayOSRunStatusLabel(execution.status)}${execution.detail?`：${execution.detail}`:''}`,'error',5000);
        if(state.route==='display')await renderCurrent({preserveScroll:true});
        return;
      }
    }catch(error){
      if(attempt===5)toast(`未能读取${appName}的终端回执：${error.message}`,'error',5000);
      return;
    }
  }
  if(state.targetId===terminalId&&state.classId===classId){
    toast(`${appName}命令仍在等待终端执行确认；没有把服务端接收误报为成功。`,'info',5000);
    if(state.route==='display')await renderCurrent({preserveScroll:true});
  }
}

async function handleAction(action, target) {
  const id=target?.dataset.id||'';
  if (routes[action]) { navigate(action); return; }
  switch(action) {
    case 'display-os-order-move': {
      const row=target?.closest('[data-order-row]'),list=row?.parentElement,direction=target.dataset.direction;
      const sibling=direction==='up'?row?.previousElementSibling:row?.nextElementSibling;
      if(row&&sibling?.matches('[data-order-row]')){
        if(direction==='up')list.insertBefore(row,sibling);else list.insertBefore(sibling,row);
        list.querySelectorAll('[data-order-row]').forEach((item,index)=>item.querySelectorAll('[data-direction]').forEach(button=>button.disabled=button.dataset.direction==='up'?index===0:index===list.children.length-1));
        updateDisplayOSDesktopPreview(row.closest('form'));
      }
      break;
    }
    case 'back': back(); break;
    case 'go-knowledge': navigate('knowledge',{view:'published'}); break;
    case 'go-display': navigate('display'); break;
    case 'open-search': navigate('search'); setTimeout(()=>$('#global-query')?.focus(),80); break;
    case 'quick-create': quickCreate(); break;
    case 'choose-class': await openClassChooser(); break;
    case 'choose-target': await chooseTarget(); break;
    case 'logout': if(await confirmAction('退出管理端','确定退出当前管理员会话？')){try{await logout();state.session=null;state.data.clear();renderLogin('已安全退出。');}catch(error){toast(error.message,'error');}} break;
    case 'cycle-theme': {const next=readTheme()==='dark'?'light':readTheme()==='light'?'system':'dark';applyTheme(next);renderTopbar(state.route);break;}
    case 'open-settings': navigate('settings');break;
    case 'motion-effect-select': chooseMotionEffect(target.dataset.value); await playMotionPreview(target.dataset.value); break;
    case 'motion-play': await playMotionPreview(); break;
    case 'motion-fullscreen': {const frame=$('#motion-preview-frame');try{if(!document.fullscreenElement)await frame?.requestFullscreen?.();else await document.exitFullscreen();}catch(error){toast(`全屏预览无法启动：${error.message}`,'error',4500);}break;}
    case 'motion-reset': {chooseMotionEffect('spatial-reflow');const form=$('#motion-settings-form'),slider=form?.querySelector('[name="display_transition_duration"]'),profile=form?.querySelector('[name="display_motion_profile"]');if(slider){slider.value='1.1';slider.dataset.userChanged='true';$('#motion-duration-value').textContent='1.10 秒';}if(profile)profile.value='adaptive';toast('已恢复推荐值；点击保存后才会应用。','info');await playMotionPreview('spatial-reflow');break;}
    case 'release-notice-dismiss': $('#release-notice-root')?.replaceChildren(); break;
    case 'release-notice-view': $('#release-notice-root')?.replaceChildren(); navigate('release-history'); break;
    case 'studio-toast': toast('ToastCapsule：操作状态已由正式通知组件展示。','info'); break;
    case 'studio-dialog': await openModal({title:'正式共享弹窗',body:'<p>此面板由管理端实际 Dialog 实现，并通过 Overlay Root 管理焦点和滚动锁。</p>',actions:'<button type="button" class="button" data-modal-close>关闭</button>',label:'组件实验室弹窗'}); break;
    case 'studio-motion': navigate('motion'); break;
    case 'copy-text': {const value=target.dataset.value||'';try{await navigator.clipboard.writeText(value);toast('已复制到剪贴板。');}catch{toast('复制失败，请手动选择完整提交信息。','error');}break;}
    case 'display-reset-defaults': {
      if(!await confirmAction('恢复展示默认设置','将当前班级或已选择终端的主题、字号、时钟和翻页设置恢复为默认值。','恢复默认'))break;
      await saveDisplayPatch({theme:'dark',display_transition_effect:'spatial-reflow',display_motion_profile:'adaptive',display_transition_duration:1.1,title_size:58,body_size:30,page_interval:12,show_clock:true,auto_page_turn:false},'默认展示设置已保存；在线终端仍需确认应用。');
      break;
    }
    case 'change-admin-password': {
      let access;
      try { access=await api('/api/admin/security'); } catch(error) { toast(error.message,'error',5000); break; }
      const fields=[];
      if(access.has_password)fields.push('<label class="field"><span>当前密码</span><input name="current_password" type="password" autocomplete="current-password" required></label>');
      fields.push('<label class="field"><span>新密码（12 至 512 个字符）</span><input name="new_password" type="password" autocomplete="new-password" minlength="12" maxlength="512" required></label>');
      fields.push('<label class="field"><span>确认新密码</span><input name="confirm_password" type="password" autocomplete="new-password" minlength="12" maxlength="512" required></label>');
      openForm('修改管理员密码',fields,async data=>{
        const result=await api('/api/admin/security',{method:'PUT',body:{login_enabled:true,current_password:data.current_password||'',new_password:data.new_password,confirm_password:data.confirm_password}});
        if(result.session_revoked){state.session=null;state.data.clear();renderLogin('密码已更新，请使用新密码重新登录。');return;}
        toast('管理员密码已更新。');await renderCurrent({preserveScroll:true});
      },'更新密码');
      break;
    }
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
    case 'edit-layout': {
      const editor=state.data.get('layout-editor');
      if(editor&&String(editor.layout?.id)===String(id))state.data.delete('layout-editor');
      navigate('layout-editor',{id});break;
    }
    case 'save-layout': try{await saveInformationLayout();}catch(error){toast(error.message,'error',5000);}break;
    case 'apply-layout-draft': try{const layout=await saveInformationLayout();await handleAction('apply-layout',{dataset:{id:String(layout.id)}});}catch(error){toast(error.message,'error',5000);}break;
    case 'layout-add-widget': addInformationWidget(target.dataset.value);break;
    case 'layout-remove-widget': {
      const editor=state.data.get('layout-editor'),removeId=id||editor?.selectedId;if(!editor||!removeId)break;
      editor.layout.widgets=editor.layout.widgets.filter(widget=>widget.id!==removeId);editor.selectedId=editor.layout.widgets[0]?.id||'';editor.dirty=true;state.data.set('layout-editor',editor);await renderCurrent({preserveScroll:true});break;
    }
    case 'save-clock': try{await persistClockEditor();}catch(error){toast(error.message,'error',5000);}break;
    case 'clock-motion-demo': previewClockMotion();break;
    case 'save-clock-layout': {
      openForm('保存为时钟布局',[field('布局名称','name','新时钟布局',{required:true})],async data=>{
        const editor=readClockEditorForm();if(!editor)throw new Error('时钟编辑状态已失效。');
        const copy=structuredClone(editor.layout);copy.id=`clock_${crypto.randomUUID().replaceAll('-','')}`;copy.name=String(data.name||'').trim();copy.updated_at=new Date().toISOString();
        editor.layouts=[...editor.layouts,copy];editor.layout=copy;editor.activeId=copy.id;editor.dirty=true;state.data.set('clock-editor',editor);
        await persistClockEditor({render:false,notify:false});toast('新时钟布局已保存并设为当前布局。');await renderCurrent({preserveScroll:true});
      },'创建布局');break;
    }
    case 'new-clock-widget': editClockWidget();break;
    case 'edit-clock-widget': {const editor=state.data.get('clock-editor'),widget=editor?.layout.widgets?.find(item=>item.id===id);if(widget)editClockWidget(widget);break;}
    case 'toggle-clock-widget': {const editor=readClockEditorForm(),widget=editor?.layout.widgets?.find(item=>item.id===id);if(widget){widget.visible=widget.visible===false;editor.dirty=true;state.data.set('clock-editor',editor);await renderCurrent({preserveScroll:true});}break;}
    case 'delete-clock-widget': {const editor=readClockEditorForm(),widget=editor?.layout.widgets?.find(item=>item.id===id);if(widget&&await confirmAction('删除时钟组件',`删除“${widget.title||'此组件'}”？保存布局后才会同步到大屏。`,'删除')){editor.layout.widgets=editor.layout.widgets.filter(item=>item.id!==id);editor.dirty=true;state.data.set('clock-editor',editor);await renderCurrent({preserveScroll:true});}break;}
    case 'delete-clock-layout': {
      const editor=readClockEditorForm();if(!editor||editor.layouts.length<2){toast('至少保留一套时钟布局。','error');break;}
      const current=editor.layouts.find(item=>item.id===editor.activeId);if(!await confirmAction('删除时钟布局',`删除“${current?.name||'当前布局'}”？`,'删除'))break;
      editor.layouts=editor.layouts.filter(item=>item.id!==editor.activeId);editor.layout=editor.layouts[0];editor.activeId=editor.layout.id;editor.dirty=true;state.data.set('clock-editor',editor);
      try{await persistClockEditor();}catch(error){toast(error.message,'error',5000);}break;
    }
    case 'delete-clock-font': {
      const editor=readClockEditorForm();if(!editor||!await confirmAction('删除自定义字体','正在使用该字体的时钟布局会回退到 OPPO Sans。','删除'))break;
      try{await api(`/api/admin/desktop-clock/fonts/${encodeURIComponent(id)}`,{method:'DELETE'});editor.fonts=editor.fonts.filter(font=>font.id!==id);if(editor.layout.config.desktop_clock_custom_font_id===id){editor.layout.config.desktop_clock_custom_font_id='';editor.layout.config.desktop_clock_font='oppo-sans';}state.data.set('clock-editor',editor);toast('自定义字体已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error',5000);}break;
    }
    case 'manage-clock-wallpapers': {
      const editor=state.data.get('clock-editor'),items=editor?.wallpapers||[];
      openModal({title:'时钟壁纸资源',body:items.length?`<div class="grouped-list">${items.map(item=>`<div class="setting-row"><div><strong>${esc(item.name||item.filename||'壁纸')}</strong><small>${Math.round(Number(item.bytes||0)/1024)} KB</small></div><button type="button" class="row-action row-action--danger" data-action="delete-clock-wallpaper" data-id="${attr(item.id)}">删除</button></div>`).join('')}</div>`:'<div class="empty-state"><strong>尚无自定义壁纸</strong><span>上传后会加入当前班级的桌面时钟资源。</span></div>',actions:`<button type="button" class="button" data-modal-close>完成</button>`});break;
    }
    case 'delete-clock-wallpaper': {
      const editor=readClockEditorForm();if(!editor||!await confirmAction('删除时钟壁纸','如果该图片仍被其他布局或设备使用，服务器会拒绝删除并保留文件。','删除'))break;
      try{await api(`/api/admin/desktop-clock/wallpapers/${encodeURIComponent(id)}`,{method:'DELETE'});editor.wallpapers=editor.wallpapers.filter(item=>item.id!==id);for(const layout of editor.layouts){if(layout.wallpaper?.id===`custom:${id}`)layout.wallpaper.id='';layout.wallpaper.carousel=(layout.wallpaper?.carousel||[]).filter(value=>value!==`custom:${id}`);}editor.layout=editor.layouts.find(item=>item.id===editor.activeId)||editor.layout;editor.dirty=true;state.data.set('clock-editor',editor);closeModal(true);toast('壁纸已删除。');await renderCurrent({preserveScroll:true});}catch(error){toast(error.message,'error',5000);}break;
    }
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
    case 'snapshot-diff': {
      if(!state.targetId){toast('请先选择要对比的目标终端。','error');break;}
      try{
        const diff=await api(`/api/admin/display-os/snapshots/${encodeURIComponent(id)}/diff?terminal_id=${encodeURIComponent(state.targetId)}`);
        const settingRows=(diff.settings||[]).map(item=>`<div class="setting-row"><div><strong>${esc(item.key)}</strong><small>${esc(String(item.before))} → ${esc(String(item.after))}</small></div>${chip('将变更','orange')}</div>`).join('');
        openModal({title:`差异预览 · ${diff.snapshot.name}`,wide:true,body:`<p class="helper-text">目标终端：${esc(diff.terminal.terminal_name)}。以下差异只表示应用后会写入的内容，不代表终端已经执行。</p><div class="grouped-list">${settingRows||'<div class="setting-row"><div><strong>服务端设置</strong><small>没有差异。</small></div></div>'}<div class="setting-row"><div><strong>教学场景</strong><small>快照包含 ${Number(diff.scenes.after||0)} 个场景。${esc(diff.scenes.note||'')}</small></div></div><div class="setting-row"><div><strong>自动化规则</strong><small>目标当前 ${Number(diff.automation.before||0)} 条；快照 ${Number(diff.automation.after||0)} 条，新增 ${(diff.automation.added||[]).length} 条（暂停），另外 ${(diff.automation.removed||[]).length} 条现有规则不在快照中但会保留。${esc(diff.automation.note||'')}</small></div></div><div class="setting-row"><div><strong>偏好</strong><small>阅读布局 ${esc(diff.preferences?.readingLayout||'full')} · 动效 ${esc(diff.preferences?.motionEffect||'spatial')}</small></div></div></div>`,actions:'<button type="button" class="button" data-modal-close>关闭</button>'});
      }catch(error){toast(error.message,'error',5000);}
      break;
    }
    case 'snapshot-apply': {
      try{
        const devices=state.devices.length?state.devices:await api('/api/admin/devices');
        if(!devices.length){toast('当前班级没有可应用快照的终端。','error');break;}
        openModal({title:'应用配置快照',wide:true,body:`<p class="helper-text">服务端设置会合并写入目标终端；教学场景由终端在下次同步时合并，规则以暂停状态导入。离线终端会保留请求，重连后才执行。</p><div class="class-picker-list">${devices.map(d=>`<label class="class-choice"><span><strong>${esc(d.terminal_name||'教室大屏')}</strong><small>${statusLabel(d.online_state)}</small></span><input type="checkbox" name="terminal_ids" value="${attr(d.terminal_id)}" ${d.terminal_id===state.targetId?'checked':''}></label>`).join('')}</div>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">应用到所选终端</button>`,onSubmit:async(form)=>{
          const ids=form.getAll('terminal_ids');
          if(!ids.length)throw new Error('至少选择一台终端。');
          const result=await api(`/api/admin/display-os/snapshots/${encodeURIComponent(id)}/apply`,{method:'POST',body:{terminal_ids:ids}});
          const ok=(result.results||[]).filter(item=>item.ok).length;
          toast(`已分配给 ${ok} 台终端；终端应用后会回报结果。`,'info',5000);
          closeModal(true);
          await renderCurrent({preserveScroll:true});
        }});
      }catch(error){toast(error.message,'error',5000);}
      break;
    }
    case 'snapshot-delete': {
      if(await confirmAction('删除配置快照','删除后无法从管理端再次应用该快照；已下发但未应用的终端会保留其待应用记录。','删除快照')){
        try{await api(`/api/admin/display-os/snapshots/${encodeURIComponent(id)}`,{method:'DELETE'});toast('配置快照已删除。');await renderCurrent({preserveScroll:true});}
        catch(error){toast(error.message,'error',5000);}
      }
      break;
    }
    case 'automation-history': {
      try{
        const data=await api(`/api/admin/display-automation?terminal_id=${encodeURIComponent(id)}`);
        const names=new Map((data.rules||[]).map(rule=>[rule.id,rule.name]));
        const rows=(data.history||[]).slice(0,30);
        openModal({title:`运行历史 · ${data.terminal?.terminal_name||'教室大屏'}`,wide:true,body:rows.length?`<div class="grouped-list">${rows.map(item=>`<div class="setting-row"><div><strong>${esc(names.get(item.ruleId)||item.ruleId)}</strong><small>${esc(item.triggerType||'触发')}${item.detail?` · ${esc(item.detail)}`:''}${item.actions?.length?` · ${Number(item.actions.length)} 个动作`:''}</small></div>${chip(displayOSRunStatusLabel(item.status),item.status==='applied'?'green':item.status==='failed'||item.status==='expired'?'red':item.status==='skipped'?'orange':'orange')}<time>${item.createdAt?esc(new Date(item.createdAt).toLocaleString('zh-CN')):'时间未知'}</time></div>`).join('')}</div>`:'<div class="empty-state"><strong>暂无执行记录</strong><span>规则触发后会在这里显示服务端下发的执行状态。</span></div>',actions:'<button type="button" class="button" data-modal-close>关闭</button>'});
      }catch(error){toast(error.message,'error',5000);}
      break;
    }
    case 'open-display-os-app': {
      const appId=target?.dataset.appId||'';
      const appButton=target?.closest('button');
      const appNames={home:'桌面',knowledge:'知识展示',information:'综合信息',courses:'课程表',clock:'桌面时钟',whiteboard:'电子白板',media:'媒体播放器',timer:'课堂计时',announcements:'班级公告',scenes:'教学场景',diagnostics:'系统诊断',settings:'系统设置'};
      if(!state.targetId){toast('请先选择目标终端。','error');break;}
      if(!appId){toast('没有选择有效的 Display OS 应用。','error');break;}
      const terminalId=state.targetId,classId=state.classId,appName=appNames[appId]||'应用';
      if(appButton)appButton.disabled=true;
      try{
        const result=await api('/api/admin/display-os/apps',{method:'POST',body:{app_id:appId,request_id:crypto.randomUUID().replaceAll('-','')}});
        if(result.status==='already-active'){toast(`${appName}已在目标终端运行。`);break;}
        toast(`已向${result.terminal_name||'目标终端'}发送${appName}操作，等待实机回执。`,'info',3500);
        if(result.execution_id)void monitorDisplayOSAppExecution(result.execution_id,terminalId,classId,appName);
      }catch(error){toast(error.message,'error',5000);if(appButton)appButton.disabled=false;}
      break;
    }
    case 'display-os-window-control':
    case 'display-os-app-control': {
      if(!state.targetId){toast('请先选择目标终端。','error');break;}
      const category=action==='display-os-window-control'?'window':'app';
      const operation=target.dataset.operation||'';
      const appId=category==='app'?target.dataset.appId||'':operation==='open-secondary'?$('#display-os-secondary-app')?.value||'':'';
      const payload={category,operation,request_id:crypto.randomUUID().replaceAll('-',''),...(appId?{app_id:appId}:{}),...(target.dataset.layout?{layout:target.dataset.layout}:{}),...(target.dataset.value?{value:target.dataset.value}:{})};
      const name=category==='window'?({ 'open-secondary':'打开副窗口','close-secondary':'关闭副窗口','minimize':'最小化副窗口','restore':'恢复副窗口','focus':'副窗口置前','focus-main':'主窗口置前','promote-secondary':'副窗口升为主应用','layout':'调整窗口布局' })[operation]||'窗口控制':({knowledge:'知识展示',courses:'课程表',clock:'桌面时钟',timer:'课堂计时',media:'媒体播放器'})[appId]||'应用';
      const terminalId=state.targetId,classId=state.classId;
      target.disabled=true;
      try{
        const result=await api('/api/admin/display-os/control',{method:'POST',body:payload});
        if(result.execution_id){toast(`已向目标终端发送${name}，等待执行回执。`,'info',3500);void monitorDisplayOSAppExecution(result.execution_id,terminalId,classId,name);}
      }catch(error){toast(error.message,'error',5000);target.disabled=false;}
      break;
    }
    case 'automation-copy': {
      try{
        const data=await api(`/api/admin/display-automation?terminal_id=${encodeURIComponent(id)}`);
        if(!(data.rules||[]).length){toast('该终端还没有自动化规则。','info');break;}
        const devices=(state.devices.length?state.devices:await api('/api/admin/devices')).filter(device=>device.terminal_id!==id);
        if(!devices.length){toast('当前班级没有其它终端。','error');break;}
        openModal({title:`复制自动化规则 · ${data.terminal?.terminal_name||'教室大屏'}`,wide:true,body:`<label class="field"><span>选择规则</span><select name="rule_id">${data.rules.map(rule=>option(rule.id,`${rule.name}${rule.enabled?'（启用）':'（已暂停）'}`)).join('')}</select></label><p class="helper-text">复制件默认暂停，不会自动执行；目标终端已有同标识规则不受影响，规则数量上限 100 条。</p><div class="class-picker-list">${devices.map(d=>`<label class="class-choice"><span><strong>${esc(d.terminal_name||'教室大屏')}</strong><small>${statusLabel(d.online_state)}</small></span><input type="checkbox" name="target_terminal_ids" value="${attr(d.terminal_id)}"></label>`).join('')}</div>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">复制到所选终端</button>`,onSubmit:async(form)=>{
          const ruleId=form.get('rule_id'),targets=form.getAll('target_terminal_ids');
          if(!ruleId)throw new Error('请选择要复制的规则。');
          if(!targets.length)throw new Error('至少选择一台目标终端。');
          const result=await api('/api/admin/display-automation/copy',{method:'POST',body:{terminal_id:id,rule_id:ruleId,target_terminal_ids:targets}});
          const ok=(result.results||[]).filter(item=>item.ok).length;
          toast(`规则已复制到 ${ok} 台终端，复制件处于暂停状态。`,'info',5000);
          closeModal(true);
          await renderCurrent({preserveScroll:true});
        }});
      }catch(error){toast(error.message,'error',5000);}
      break;
    }
    case 'refresh-display': if(state.route==='display'&&state.data.get('display-preview-mode')!=='config')await fetchDisplayScreenFrame();else await renderCurrent({preserveScroll:true}); break;
    case 'display-preview-source':
      state.data.set('display-preview-mode',['config','live','last'].includes(target.dataset.source)?target.dataset.source:'config');
      await renderCurrent({preserveScroll:true});break;
    case 'set-mode': await saveDisplayPatch({mode:target.dataset.value},'展示模式已保存；等待目标终端确认。'); break;
    case 'set-display-style': await saveDisplayPatch({display_style:target.dataset.value},'大屏视觉风格已保存；等待目标终端确认。'); break;
    case 'set-display-system': {
      const nextSystem = target.dataset.value;
      if (!state.targetId) { toast('请先选择目标终端。', 'error'); return; }
      if (isSystemSwitchInProgress()) return;
      const currentSys = state.data.get('display-os-system') || {};
      const selectedDev = (state.devices || []).find(d => d.terminal_id === state.targetId);
      const terminalName = selectedDev?.terminal_name || '目标终端';
      void runAdminSystemSwitch({
        terminalName,
        targetSystem: nextSystem,
        submitSwitch: () => api('/api/admin/display-os/system', {
          method: 'PUT',
          body: { system_id: nextSystem, base_revision: Number(currentSys.system_revision || 0) }
        }),
        pollStatus: () => api('/api/admin/display-os/system'),
        onComplete: async ({ ok, state: latest }) => {
          if (latest) state.data.set('display-os-system', latest);
          if (ok) toast(`已切换至 ${nextSystem === 'display-os' ? 'Display OS' : 'Classic OS'}`);
          await renderCurrent({ preserveScroll: true });
        }
      });
      return;
    }
    case 'go-display-settings': { navigate('display-settings'); return; }
    case 'go-display-modules': { navigate('display-settings-group', { group: 'modules' }); return; }
    case 'frame-zoom-in': {
      frameZoomScale = Math.min(3, Number((frameZoomScale + 0.25).toFixed(2)));
      const img = $('[data-live-frame-image]');
      if (img) img.style.transform = `scale(${frameZoomScale})`;
      return;
    }
    case 'frame-zoom-reset': {
      frameZoomScale = 1;
      const img = $('[data-live-frame-image]');
      if (img) img.style.transform = 'scale(1)';
      return;
    }
    case 'frame-fullscreen': {
      const stage = $('[data-live-frame]') || $('.display-preview-frame-wrap');
      if (stage) {
        if (document.fullscreenElement) void document.exitFullscreen?.();
        else void stage.requestFullscreen?.().catch(() => toast('当前浏览器不允许全屏查看。', 'info'));
      }
      return;
    }
    case 'desktop-editor-reset': {
      const form = $('#display-os-partial-form');
      if (form) {
        form.querySelectorAll('input[name="desktop_app_ids"],input[name="dock_app_ids"]').forEach(cb => { cb.checked = true; });
        toast('已恢复默认勾选，点击“保存编排”生效。', 'info');
      }
      return;
    }
    case 'exam-create': {
      openForm('新建考试 / 自习专注场次', [
        field('场次标题', 'title', '', { required: true, placeholder: '例如：高一数学期中考试' }),
        field('科目名称', 'subject', '', { placeholder: '数学 / 晚自习' }),
        field('开始时间（HH:MM）', 'start_time', '08:00', { placeholder: '08:00' }),
        field('结束时间（HH:MM）', 'end_time', '10:00', { placeholder: '10:00' }),
        field('交卷前温和提示（分钟）', 'reminder_minutes', '15', { type: 'number' }),
        field('考场纪律提示', 'discipline_note', '请保持考场安静，独立作答，禁止交头接耳。')
      ], async d => {
        await api('/api/admin/exams', { method: 'POST', body: { ...d, reminder_minutes: Number(d.reminder_minutes || 15), lock_screen: true } });
        toast('考试/自习场次已创建。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '创建场次');
      return;
    }
    case 'exam-start': {
      if (!id) return;
      try { await api(`/api/admin/exams/${encodeURIComponent(id)}/start`, { method: 'POST', body: {} }); toast('已开启全屏考试专注模式。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'exam-end': {
      if (!id) return;
      try { await api(`/api/admin/exams/${encodeURIComponent(id)}/end`, { method: 'POST', body: {} }); toast('已结束考试模式，大屏恢复正常。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'exam-delete': {
      if (!id) return;
      try { await api(`/api/admin/exams/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('考试场次已删除。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'duty-create': {
      openForm('添加值日小组', [
        field('小组名称', 'group_name', '', { required: true, placeholder: '例如：第一组' }),
        field('成员名单（逗号或空格分隔）', 'members', '', { required: true, placeholder: '张三, 李四, 王五' }),
        field('值日备注', 'note', '', { placeholder: '擦黑板、倒垃圾、关窗' })
      ], async d => {
        await api('/api/admin/duty', { method: 'POST', body: d });
        toast('值日小组已添加。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '添加');
      return;
    }
    case 'duty-rotate': {
      try { const res = await api('/api/admin/duty/rotate', { method: 'POST', body: {} }); toast(`已轮换至 ${res.group_name} 值日。`, 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'duty-delete': {
      if (!id) return;
      try { await api(`/api/admin/duty/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('值日小组已删除。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'countdown-create': {
      openForm('添加重要倒数日', [
        field('倒数日标题', 'title', '', { required: true, placeholder: '例如：期末考试' }),
        field('目标日期', 'target_date', '', { type: 'date', required: true }),
        field('主题色', 'color', '#0a84ff', { placeholder: '#0a84ff' })
      ], async d => {
        await api('/api/admin/countdowns', { method: 'POST', body: { ...d, pinned: true } });
        toast('重要倒数日已添加。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '保存');
      return;
    }
    case 'countdown-delete': {
      if (!id) return;
      try { await api(`/api/admin/countdowns/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('倒数日已删除。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'points-create': {
      openForm('新建积分小组', [
        field('小组名称', 'name', '', { required: true, placeholder: '例如：第一学习小组' }),
        field('初始积分', 'score', '10', { type: 'number' })
      ], async d => {
        await api('/api/admin/points', { method: 'POST', body: { name: d.name, score: Number(d.score || 0) } });
        toast('积分小组已创建。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '创建');
      return;
    }
    case 'points-adjust': {
      if (!id) return;
      const delta = Number(target.dataset.delta || 0);
      try { const res = await api(`/api/admin/points/${encodeURIComponent(id)}/adjust`, { method: 'POST', body: { delta } }); toast(`${res.name} 当前积分：${res.score} 分`, 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'points-delete': {
      if (!id) return;
      try { await api(`/api/admin/points/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('积分小组已删除。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'quick-upload-approve':
    case 'quick-upload-approve-wb': {
      if (!id) return;
      const toWb = action === 'quick-upload-approve-wb';
      try { await api(`/api/admin/quick-upload/${encodeURIComponent(id)}/approve`, { method: 'POST', body: { send_to_whiteboard: toWb } }); toast(toWb ? '已推送至大屏白板。' : '已审核上屏。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'quick-upload-delete': {
      if (!id) return;
      try { await api(`/api/admin/quick-upload/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('传图记录已删除。', 'success'); await renderCurrent({ preserveScroll: true }); }
      catch (err) { toast(err.message, 'error', 5000); }
      return;
    }
    case 'open-temp-interrupt': {
      openForm('临时插播（结束后自动恢复原界面）', [
        field('插播类型', 'type', 'notice', { type: 'select', choices: [{ value: 'notice', label: '临时通知横幅' }, { value: 'timer', label: '小组讨论倒计时' }] }),
        field('插播标题', 'title', '', { required: true, placeholder: '例如：全班 10 分钟后操场集合' }),
        field('补充说明', 'content', '', { placeholder: '可选：携带水杯与校服' }),
        field('持续时长（秒）', 'duration_seconds', '180', { type: 'number', required: true })
      ], async d => {
        await api('/api/admin/display/interrupt', { method: 'POST', body: { ...d, duration_seconds: Number(d.duration_seconds || 180), auto_restore: true } });
        toast('临时插播已下发，结束后自动恢复原界面。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '立即插播');
      return;
    }
    case 'fleet-edit-tags': {
      if (!id) return;
      openForm('编辑终端分组标签', [
        field('分组标签（逗号分隔）', 'tags', target.dataset.tags || '', { placeholder: '例如：高一年级, 3楼, 理科班' })
      ], async d => {
        await api(`/api/admin/devices/${encodeURIComponent(id)}/tags`, { method: 'PUT', body: { tags: d.tags } });
        toast('终端分组标签已更新。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '保存标签');
      return;
    }
    case 'classic-history-undo':
    case 'classic-history-redo': {
      const historyAction = action === 'classic-history-undo' ? 'undo' : 'redo';
      try {
        const result = await api('/api/admin/display-config/history/action', { method: 'POST', body: { action: historyAction } });
        if (result?.settings) state.data.set('display-settings', result.settings);
        toast(historyAction === 'undo' ? '已撤销上一步 Classic OS 配置。' : '已重做 Classic OS 配置。', 'success');
        await renderCurrent({ preserveScroll: true });
      } catch (error) { toast(error.message, 'error', 5000); }
      return;
    }
    case 'classic-preset-create': {
      openForm('保存 Classic OS 展示预设', [field('预设名称', 'name', '', { required: true, placeholder: '例如：早读大字模式' })], async d => {
        const raw = state.data.get('display-settings') || {};
        const current = raw.settings && typeof raw.settings === 'object' ? raw.settings : raw;
        await api('/api/admin/display-config/presets', { method: 'POST', body: { name: String(d.name || '').trim(), settings: current } });
        toast('Classic OS 展示预设已保存。', 'success');
        await renderCurrent({ preserveScroll: true });
      }, '保存预设');
      return;
    }
    case 'classic-preset-apply': {
      if (!id) return;
      try {
        const result = await api(`/api/admin/display-config/presets/${encodeURIComponent(id)}/apply`, { method: 'POST', body: {} });
        if (result?.settings) state.data.set('display-settings', result.settings);
        toast('已应用 Classic OS 展示预设。', 'success');
        await renderCurrent({ preserveScroll: true });
      } catch (error) { toast(error.message, 'error', 5000); }
      return;
    }
    case 'classic-preset-delete': {
      if (!id) return;
      if (!await confirmAction('删除 Classic OS 预设', '删除后无法恢复，确定要删除该展示预设吗？', '删除')) return;
      try {
        await api(`/api/admin/display-config/presets/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('Classic OS 展示预设已删除。', 'success');
        await renderCurrent({ preserveScroll: true });
      } catch (error) { toast(error.message, 'error', 5000); }
      return;
    }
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
    case 'entry-menu': openModal({title:'知识点操作',body:`<div class="class-picker-list"><button class="class-choice" data-action="open-entry" data-id="${attr(id)}">查看内容</button><button class="class-choice" data-action="edit-entry" data-id="${attr(id)}">编辑</button><button class="class-choice" data-action="favorite-entry" data-id="${attr(id)}">加入收藏</button><button class="class-choice" data-action="pin-entry" data-id="${attr(id)}">置顶</button><button class="class-choice" data-action="delete-entry" data-id="${attr(id)}">移入回收站</button><button class="class-choice" data-action="versions-entry" data-id="${attr(id)}">查看历史版本</button></div>`,actions:`<button class="button" data-modal-close>关闭</button>`});break;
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
    case 'whiteboard-tool': {
      const input=$('#whiteboard-tool');if(!input)break;
      input.value=target.dataset.value||'ballpoint';
      localStorage.setItem(`classnote.admin-v2.${state.classId}.whiteboard-tool`,input.value);
      document.querySelectorAll('.whiteboard-tool-button,.whiteboard-shape-menu [data-action="whiteboard-shape-set"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===input.value)));
      break;
    }
    case 'whiteboard-shape-set': {
      const input=$('#whiteboard-tool');if(!input)break;
      input.value=target.dataset.value||'ballpoint';localStorage.setItem(`classnote.admin-v2.${state.classId}.whiteboard-tool`,input.value);
      document.querySelectorAll('.whiteboard-tool-button,.whiteboard-shape-menu [data-action="whiteboard-shape-set"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===input.value)));
      target.closest('details')?.removeAttribute('open');break;
    }
    case 'whiteboard-text':
      openForm('插入白板文字',[field('文字内容','text','',{type:'textarea',rows:4,required:true,maxlength:200}),field('字号（大屏基准像素）','font_size',32,{type:'number',min:10,max:128,required:true})],async data=>{
        whiteboardPendingInsertion={tool:'text',text:String(data.text||'').trim(),font_size:Math.max(10,Math.min(128,Number(data.font_size)||32)),color:$('#whiteboard-color')?.value||'#111111'};
        toast('文字已准备好；点击白板画布选择放置位置。','info',3500);
      },'选择位置');break;
    case 'whiteboard-image':
      openModal({title:'插入白板图片',body:`<label class="field"><span>选择图片</span><input id="whiteboard-image-input" name="file" type="file" accept="image/*" required><small class="helper-text">图片会保存到当前班级媒体库，再插入远程白板。</small></label>`,actions:`<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--primary">上传并放置</button>`,onSubmit:async form=>{
        const file=form.get('file')||$('#whiteboard-image-input')?.files?.[0];if(!(file instanceof File)||!file.type.startsWith('image/'))throw new Error('请选择有效图片。');
        const uploaded=await api('/api/admin/media',{method:'POST',headers:{'Content-Type':file.type,'X-Filename':encodeURIComponent(file.name)},body:file,timeoutMs:120000});
        const mediaId=/\/api\/media\/image\/([A-Za-z0-9_-]{20,80})/.exec(uploaded.url||'')?.[1];if(!mediaId)throw new Error('图片已上传，但服务器没有返回可用资源标识。');
        let aspect=1.5;try{const bitmap=await createImageBitmap(file);aspect=bitmap.width/Math.max(1,bitmap.height);bitmap.close?.();}catch{}
        whiteboardPendingInsertion={tool:'image',media_id:mediaId,aspect};closeModal(true);toast('图片已保存到媒体库；点击画布放置。','info',3500);
      }});break;
    case 'whiteboard-color-set': {
      const input=$('#whiteboard-color');if(!input)break;
      input.value=target.dataset.value||'#111111';
      localStorage.setItem(`classnote.admin-v2.${state.classId}.whiteboard-color`,input.value);
      document.querySelectorAll('.whiteboard-color-swatch').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value.toLowerCase()===input.value.toLowerCase())));
      const custom=document.querySelector('[data-action="whiteboard-color-picker"]');if(custom){custom.querySelector('.whiteboard-color-custom__swatch')?.style.setProperty('--swatch',input.value);custom.setAttribute('aria-pressed','false');}
      break;
    }
    case 'whiteboard-color-picker': {
      const input=$('#whiteboard-color');if(!input)break;
      const value=await openColorPicker(input);if(value==null)break;
      localStorage.setItem(`classnote.admin-v2.${state.classId}.whiteboard-color`,input.value);
      document.querySelectorAll('.whiteboard-color-swatch').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value.toLowerCase()===input.value.toLowerCase())));
      const custom=document.querySelector('[data-action="whiteboard-color-picker"]');if(custom){custom.querySelector('.whiteboard-color-custom__swatch')?.style.setProperty('--swatch',input.value);custom.setAttribute('aria-pressed',String(![...document.querySelectorAll('.whiteboard-color-swatch')].some(button=>button.dataset.value.toLowerCase()===input.value.toLowerCase())));}
      break;
    }
    case 'whiteboard-width-set': {
      const input=$('#whiteboard-width');if(!input)break;
      input.value=String(Math.max(2,Math.min(12,Number(target.dataset.value)||4)));
      localStorage.setItem(`classnote.admin-v2.${state.classId}.whiteboard-width`,input.value);
      document.querySelectorAll('.whiteboard-width-button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===input.value)));
      break;
    }
    case 'whiteboard-page-step': {
      const select=$('#whiteboard-page'),pages=whiteboardDocument?.pages||[];if(!select||!pages.length)break;
      const index=pages.findIndex(page=>page.id===select.value);const next=index+(target.dataset.direction==='next'?1:-1);
      if(next<0||next>=pages.length)break;
      select.value=pages[next].id;select.dispatchEvent(new Event('change',{bubbles:true}));break;
    }
    case 'whiteboard-pages': {
      const pages=whiteboardDocument?.pages||[];
      openModal({title:'白板页面',body:`<div class="class-picker-list">${pages.map((page,index)=>`<button type="button" class="class-choice" data-action="whiteboard-select-page" data-id="${attr(page.id)}" aria-current="${page.id===whiteboardDocument?.active_page_id?'true':'false'}"><span><strong>${index+1}. ${esc(page.name||`页面 ${index+1}`)}</strong><small>${(page.strokes||[]).length} 笔</small></span>${page.id===whiteboardDocument?.active_page_id?icon('check'):icon('chevron')}</button>`).join('')}</div>`,actions:`<button type="button" class="button" data-modal-close>完成</button>`});break;
    }
    case 'whiteboard-select-page': {
      const select=$('#whiteboard-page');if(select){select.value=id;select.dispatchEvent(new Event('change',{bubbles:true}));}break;
    }
    case 'whiteboard-background-set': {
      const select=$('#whiteboard-background');if(select){select.value=target.dataset.value;await whiteboardOperation('background',{background:select.value,page_id:whiteboardDocument?.active_page_id});}break;
    }
    case 'knowledge-filters': {
      const params=parseLocation().params;
      const metadata=state.data.get('knowledge-metadata')||{};
      openForm('筛选知识点',[field('学科','subject_id',params.subject_id||'',{type:'select',choices:[{value:'',label:'全部学科'},...(metadata.subjects||[]).map(item=>({value:item.id,label:item.name}))]}),field('排序方式','sort',params.sort||'updated',{type:'select',choices:[{value:'updated',label:'最近更新'},{value:'date',label:'日期从新到旧'},{value:'oldest',label:'最早创建'},{value:'title',label:'标题'}]}),field('起始日期','from',params.from||'',{type:'date',dateRangePart:'start'}),field('结束日期','to',params.to||'',{type:'date',dateRangePart:'end'}),field('标签 ID','tag_id',params.tag_id||''),field('仅收藏','favorite',params.favorite==='1',{type:'checkbox'}),field('仅置顶','pinned',params.pinned==='1',{type:'checkbox'})],async d=>{navigate('knowledge',{...params,view:'published',subject_id:d.subject_id||'',sort:d.sort||'updated',from:d.from||'',to:d.to||'',tag_id:d.tag_id||'',favorite:checkedModal(d,'favorite')?'1':'',pinned:checkedModal(d,'pinned')?'1':'',offset:''},{replace:true});});break;
    }
    case 'knowledge-more': {const params=parseLocation().params;navigate('knowledge',{...params,view:'published',offset:target.dataset.offset||'40'},{replace:true});break;}
    default: if(action.startsWith('go-')&&routes[action.slice(3)])navigate(action.slice(3));else if(routes[action])navigate(action);else toast('此操作暂未配置。','info');
  }
}
