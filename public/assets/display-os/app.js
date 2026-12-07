import { DisplayWindowManager, orderedWorkspaceApps } from './window-manager.js';
import { DISPLAY_MOTION_EFFECTS, DISPLAY_MOTION_PROFILES, DisplayMotionController } from './motion-engine.js';
import { ACTIVITY_CATEGORIES, ActivityCenter } from './activity-center.js';
import { DisplaySceneManager } from './scene-manager.js';
import { DISPLAY_AUTOMATION_TRIGGERS, DisplayAutomationEngine } from './automation-engine.js';
import { DisplayAnnouncementCenter, DISPLAY_ANNOUNCEMENT_STYLES } from './announcement-center.js';
import { buildLiveActivities, filterLiveActivities, normalizeLiveActivityPreferences } from './live-activities.js';
import { normalizeRemoteWhiteboardPage } from './whiteboard-protocol.js';
import { CourseLifecycleService, courseKey, deriveCourseLifecycle, formatCourseDuration, normalizeCourseAlertPreferences } from './course-lifecycle.js';
import { DisplayLayoutCoordinator } from './layout-coordinator.js';
import { OVERVIEW_LAYOUT_PRESETS, buildOverviewModel, normalizeOverviewConfig } from './overview-engine.js';
import { KNOWLEDGE_MODES, normalizeKnowledgeFontScale, normalizeKnowledgeMode, paginateBlocks, resolvePageForBlock } from './knowledge-paginator.js';
import { DisplayMediaController } from './media-viewer-ui.js';
import { compileMathExpression, sampleFunctionSegments, TEACHING_TOOLS, createTeachingToolState, snapPointToRulerEdge, renderTeachingToolSvg, buildMultiPagePrintHtml } from './whiteboard-pro.js';

const $ = (selector, root = document) => root.querySelector(selector);
const workspace = $('#dos-workspace');
const primarySurface = $('#dos-primary-surface');
const dock = $('#dos-dock');
const statusNode = $('#dos-status');
const overlayRoot = $('#dos-overlay-root');
const liveActivityRoot = $('#dos-live-activity-root');
const courseNoticeRoot = $('#dos-course-notice-root');
const topbarActivityButton = $('#dos-topbar-activity');
const params = new URLSearchParams(location.search);
const preview = params.get('preview') === '1';
const safeMode = params.get('safe') === '1';
const embeddedApp = params.get('window_app') || '';
const inPersistentShell = params.get('shell') === '1' && window.parent && window.parent !== window;
let quickControlOpen = false;
let settingsCategory = 'display';
let boardPanelPinned = false;
let boardImmersiveCollapsed = false;
let boardActiveTeachingTool = null;
let boardFunctionExpr = 'sin(x)';
let boardStickyColor = '#fef08a';
let boardSwitchUploadTimer = 0;
function readFrameUploadPreferences() {
  const saved = readLocalPref(`classnote.display-os.screen-frame.${terminalId}`, {});
  const intervalSec = [0, 10, 30, 60, 300].includes(Number(saved.intervalSec)) ? Number(saved.intervalSec) : 30;
  return {
    intervalSec,
    uploadOnSwitch: saved.uploadOnSwitch !== false,
    quality: saved.quality === 'compact' ? 'compact' : 'standard',
    lastSuccessAt: Number(saved.lastSuccessAt) || 0,
    lastError: String(saved.lastError || '')
  };
}
function saveFrameUploadPreferences(patch) {
  const next = { ...readFrameUploadPreferences(), ...patch };
  writeLocalPref(`classnote.display-os.screen-frame.${terminalId}`, next);
  return next;
}
function requestShellFullscreenToggle() {
  if (inPersistentShell) {
    window.parent.postMessage({ type: 'classnote:toggle-fullscreen' }, location.origin);
    return;
  }
  if (document.fullscreenElement) void document.exitFullscreen?.();
  else void document.documentElement.requestFullscreen?.().catch(() => setStatus('浏览器未允许全屏；请在终端本地确认。', 'error', 4000));
}
if (embeddedApp) {
  document.body.dataset.embedded = 'true';
  document.body.dataset.embeddedApp = embeddedApp;
  document.documentElement.dataset.windowVisible = 'true';
}
const previewClassId = params.get('class_id') || '';
const previewTerminalId = params.get('terminal_id') || '';
const startedAt = Date.now();
const safeRandomId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().replaceAll('-', '_');
  const bytes = globalThis.crypto?.getRandomValues ? globalThis.crypto.getRandomValues(new Uint8Array(16)) : Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};
const terminalId = getOrCreate('classnote.display.terminal', safeRandomId);
const terminalToken = getOrCreate('classnote.display.credential', () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/g,'');
});
const courseLifecycle = new CourseLifecycleService({storage: localStorage, key: `classnote.display-os.course-events.v1.${terminalId}`});
const motionController = new DisplayMotionController({ host: $('#dos-primary-surface'), key:`classnote.display-os.motion.${terminalId}`, safeMode });
const activityCenter = new ActivityCenter({ key:`classnote.display-os.activity.${terminalId}` });
let notificationQuery = '';
let notificationCategory = '';
const apps = Object.freeze([
  { id:'home', name:'桌面', icon:'layout-grid', windowable:false },
  { id:'knowledge', name:'知识展示', icon:'book-open', minWidth:300, minHeight:220 },
  { id:'information', name:'综合信息', icon:'layout-dashboard', minWidth:380, minHeight:250 },
  { id:'courses', name:'课程表', icon:'calendar-days', minWidth:320, minHeight:230 },
  { id:'clock', name:'桌面时钟', icon:'clock', minWidth:220, minHeight:160 },
  { id:'whiteboard', name:'电子白板', icon:'pen-tool', windowable:false, exclusiveSurface:true },
  { id:'media', name:'媒体', icon:'images', minWidth:320, minHeight:230, mediaExclusive:true },
  { id:'timer', name:'课堂计时', icon:'timer', minWidth:260, minHeight:210 },
  { id:'announcements', name:'班级公告', icon:'megaphone', minWidth:320, minHeight:220 },
  { id:'scenes', name:'教学场景', icon:'panels-top-left', minWidth:360, minHeight:260 },
  { id:'diagnostics', name:'系统诊断', icon:'activity', minWidth:360, minHeight:260 },
  { id:'settings', name:'系统设置', icon:'settings', windowable:false }
]);
const windowManager = new DisplayWindowManager({
  terminalId,
  apps,
  // A secondary iframe is an app surface inside the terminal's main window.
  // It must not restore the terminal's window-manager state from the same
  // localStorage key, or it will recursively create another copy of itself.
  storage: embeddedApp ? { getItem: () => null, setItem: () => {} } : localStorage,
  viewport: () => ({ width: workspace.clientWidth || innerWidth, height: workspace.clientHeight || innerHeight })
});
let currentState = null;
let displayOsBootReady = false;
let entries = [];
let entriesLoadedAt = 0;
let knowledgeStatus = 'idle';
let lastInformationCourseMinute = -1;
let entriesRevision = '';
let renderedInformationSignature = '';
let activeApp = 'home';
let desktopWallpaperTimer = 0;
let desktopWallpaperIndex = 0;
let desktopWallpaperActiveId = '';
let selectedEntryId = null;
let knowledgeQuery = '';
let knowledgeToolsOpen = false;
let knowledgeHistoryOpen = false;
let selectedMediaIndex = 0;
let mediaPlayback = { mediaId:'', error:'', endedAt:0, lastUpdateAt:0 };
let intervalId = 0;
let heartbeatBusy = false;
let appOpenRevision = 0;
let lastServerAt = 0;
let serverClockOffsetMs = 0;
let serverClockSyncedAt = 0;
let lastInteractionAt = Date.now();
let appliedConfigRevision = 0;
let boardContext = null;
let boardResizeObserver = null;
let boardResizeFrame = 0;
let boardPages = [];
let boardPageIndex = 0;
let boardPreferences = null;
const boardImageCache = new Map();
let boardRemoteControlled = false;
let boardRemoteRevision = -1;
let boardInitialToolTapPending = false;
let boardToolPressTimer = 0;
let suppressBoardToolClickUntil = 0;
let pendingBoardDestination = 'home';
let clockPreferences = null;
let clockEditorTab = 'style';
let clockEditorOpen = false;
let pairCode = '';
let dockTemporarilyVisible = false;
let dockAutoHideRevealed = false;
let topbarTemporarilyVisible = false;
let screenCaptureStream = null;
let screenCaptureVideo = null;
let screenCaptureTimer = 0;
let screenCaptureBusy = false;
let windowStateHeartbeatTimer = 0;
let courseView = (() => { try { return localStorage.getItem(`classnote.display-os.course-view.v2.${terminalId}`) || localStorage.getItem(`classnote.display-os.course-view.${terminalId}`) || 'today'; } catch { return 'today'; } })();
let courseAlertPreferences = null;
let settingsSubpage = '';
let selectedLiveActivityId = '';
let mediaActivityEndedId = '';
let liveActivityStructure = '';
let courseNoticeTimer = 0;
let courseNoticeQueue = [];
let secondaryWindowNode = null;
let splitDividerNode = null;
let windowManagerOpen = false;
let splitDrag = null;
let sceneManager = null;
let automationEngine = null;
let sceneScope = '';
let automationServerRevision = -1;
let automationSyncedSignature = '';
let automationSyncedHistorySignature = '';
let automationSyncDirty = false;
let automationSyncBusy = false;
let automationSyncPromise = Promise.resolve();
let automationSyncErrorAt = 0;
let sceneTab = 'scenes';
let sceneEditor = null;
let automationEditor = null;
let openSceneChoice = '';
let pendingSceneId = '';
let currentSceneId = '';
let focusMode = false;
let focusPreferences = { doNotDisturb:false, teachingLocked:false, hideDock:false };
let scenePreviewId = '';
let sceneExecutionRevision = 0;
let liveActivityOpen = false;
let liveActivityPreferences = null;
let diagnosticLastChecked = 0;
let diagnosticConnection = { status:'unchecked', detail:'' };
let diagnosticFps = null;
let diagnosticStorage = null;
let lastDisplayStateRttMs = null;
let diagnosticServer = null;
let diagnosticServerError = '';
let importedSettingsSnapshot = null;
const buildVersion = document.querySelector('meta[name="classnote-version"]')?.content || '未知';
const buildTime = document.querySelector('meta[name="classnote-build"]')?.content || '';
const buildAssetId = document.querySelector('meta[name="classnote-build-id"]')?.content || buildTime;
const lazyModulePromises = new Map();
let informationWidgetsRuntime = null;
let clockStudioRuntime = null;
let settingsSnapshotRuntime = null;
let qrcodeRuntime = null;
function lazyModuleUrl(source){
  const url=new URL(source,import.meta.url);
  if(buildAssetId)url.searchParams.set('v',buildAssetId);
  return url.href;
}
function loadLazyModule(key,source){
  if(!lazyModulePromises.has(key)){
    const pending=import(lazyModuleUrl(source)).catch(error=>{lazyModulePromises.delete(key);throw error;});
    lazyModulePromises.set(key,pending);
  }
  return lazyModulePromises.get(key);
}
async function ensureAppRuntime(appId){
  const loads=[];
  if(['information','clock'].includes(appId))loads.push(loadLazyModule('information-widgets','./information-widgets.js').then(value=>{informationWidgetsRuntime=value;}));
  if(appId==='information')loads.push(loadLazyModule('qrcode','/vendor/qrcode-generator.mjs').then(value=>{qrcodeRuntime=value.default;}));
  if(appId==='clock')loads.push(loadLazyModule('clock-studio','./clock-studio.js').then(value=>{clockStudioRuntime=value;}));
  if(appId==='settings')loads.push(loadLazyModule('settings-snapshot','./settings-snapshot.js').then(value=>{settingsSnapshotRuntime=value;}));
  await Promise.all(loads);
}
const announcementCenter = new DisplayAnnouncementCenter();
const announcementHost = document.createElement('div');
announcementHost.id = 'dos-announcement-host';
announcementHost.className = 'dos-announcement-host';
announcementHost.setAttribute('aria-live', 'polite');
overlayRoot.parentElement?.insertBefore(announcementHost, overlayRoot);
const layoutCoordinator = new DisplayLayoutCoordinator({
  root: $('#display-os-root'), workspace, topbar: $('#dos-topbar'), dock,
  activity: liveActivityRoot, notices: courseNoticeRoot, status: statusNode,
  getContext: () => ({
    dockPosition: document.body.dataset.dockPosition || config().dock_position || 'bottom',
    activityPosition: document.body.dataset.livePosition || 'above-dock',
    embedded: Boolean(embeddedApp),
    whiteboard: activeApp === 'whiteboard'
  })
});
let announcementManualAt = 0;
let announcementRenderedKey = '';
let snapshotPollAt = 0;
let snapshotPollBusy = false;
const appliedServerSnapshots = new Set();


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
function sceneScopeKey(){
  const info=currentState?.class_info||{};
  const classId=previewClassId||info.class_id||info.id||currentState?.class_id||'unassigned';
  return `${terminalId}.${encodeURIComponent(String(classId)).slice(0,120)}`;
}
function ensureSceneSystem(){
  const scope=sceneScopeKey();if(sceneManager&&automationEngine&&sceneScope===scope)return;
  sceneScope=scope;automationServerRevision=-1;automationSyncedSignature='';automationSyncedHistorySignature='';automationSyncDirty=false;automationSyncBusy=false;automationSyncPromise=Promise.resolve();automationSyncErrorAt=0;
  sceneManager=new DisplaySceneManager({key:`classnote.display-os.scenes.v1.${scope}`,apps});
  automationEngine=new DisplayAutomationEngine({key:`classnote.display-os.automation.v1.${scope}`,sceneIds:()=>sceneManager?.list().map(item=>item.id)||[]});
  try{currentSceneId=localStorage.getItem(`classnote.display-os.active-scene.${scope}`)||'';focusMode=localStorage.getItem(`classnote.display-os.focus.${scope}`)==='true';focusPreferences=normalizeFocusPreferences(JSON.parse(localStorage.getItem(`classnote.display-os.focus-prefs.${scope}`)||'null'));}catch{currentSceneId='';focusMode=false;focusPreferences=normalizeFocusPreferences();}
  syncFocusState();
  sceneManager.subscribe(()=>{if(activeApp==='scenes'&&sceneTab==='scenes'&&!sceneEditor)renderScenes();});
  automationEngine.subscribe(()=>{if(activeApp==='scenes'&&sceneTab==='automation'&&!automationEditor)renderScenes();});
}
function mergeServerSnapshotScenes(scenes){
  if(!sceneManager||!Array.isArray(scenes))return {merged:0,skipped:0};
  let merged=0,skipped=0;
  for(const scene of scenes){
    if(!scene||typeof scene.id!=='string'){skipped+=1;continue;}
    const payload={name:scene.name,description:scene.description,appId:scene.appId,secondaryAppId:scene.secondaryAppId||null,layout:scene.layout,focusMode:scene.focusMode===true,motionProfile:scene.motionProfile};
    try{
      if(sceneManager.get(scene.id))sceneManager.update(scene.id,payload);
      else sceneManager.create({...payload,id:scene.id});
      merged+=1;
    }catch{skipped+=1;}
  }
  return {merged,skipped};
}
/** 应用管理端下发的配置快照：场景合并到本机、服务端设置与规则由服务端写入，结果必须回执。 */
async function applyPendingServerSnapshot(){
  if(preview||embeddedApp||safeMode||snapshotPollBusy||!sceneManager)return null;
  snapshotPollBusy=true;
  try{
    const response=await api('/api/display/config-snapshot');
    const pending=response?.pending;
    if(!pending?.payload)return null;
    const key=`${pending.id}@${pending.assigned_at||''}`;
    if(appliedServerSnapshots.has(key))return null;
    try{
      const {merged,skipped}=mergeServerSnapshotScenes(pending.payload.scenes);
      const ruleCount=Array.isArray(pending.payload.automation?.rules)?pending.payload.automation.rules.length:0;
      const detail=`教学场景合并 ${merged} 个${skipped?`，跳过 ${skipped} 个无效场景`:''}；规则 ${ruleCount} 条由服务端导入并保持暂停。`;
      await api('/api/display/config-snapshot/ack',{method:'POST',body:{snapshot_id:pending.id,status:'applied',detail}});
      appliedServerSnapshots.add(key);
      activityCenter.push({category:'settings',title:'已应用配置快照',detail:`${pending.name||'配置快照'}：${detail}`,priority:'normal',dedupeKey:`snapshot:${key}`});
      if($('.dos-notification-list',overlayRoot))renderNotificationList();
      setStatus(`配置快照已应用：${detail}`,'info',5000);
      return {applied:true,merged,ruleCount};
    }catch(cause){
      const message=cause?.message||'本地应用失败。';
      appliedServerSnapshots.add(key);
      await api('/api/display/config-snapshot/ack',{method:'POST',body:{snapshot_id:pending.id,status:'failed',detail:message}}).catch(()=>{});
      activityCenter.push({category:'settings',title:'配置快照应用失败',detail:`${pending.name||'配置快照'}：${message}。已保留原配置。`,priority:'important',dedupeKey:`snapshot-failed:${key}`});
      if($('.dos-notification-list',overlayRoot))renderNotificationList();
      setStatus(`配置快照应用失败：${message}`,'error',6000);
      return {applied:false,error:message};
    }
  }catch{return null;}
  finally{snapshotPollBusy=false;snapshotPollAt=Date.now();}
}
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
  const requestStarted = performance.now();
  const response = await fetch(path, { ...options, headers, body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body, credentials:'same-origin', cache:'no-store', signal:AbortSignal.timeout(10000) });
  if(path==='/api/display/state')lastDisplayStateRttMs=Math.max(0,performance.now()-requestStarted);
  const serverDate=response.headers.get('Date');if(serverDate){const parsed=Date.parse(serverDate);if(Number.isFinite(parsed)){serverClockOffsetMs=parsed-Date.now();serverClockSyncedAt=Date.now();}}
  const envelope = await response.json().catch(() => null);
  if (!response.ok || envelope?.success === false) {
    const error = new Error(envelope?.message || `请求失败 (${response.status})`);
    error.status = response.status; error.data = envelope?.data || null; throw error;
  }
  return Object.hasOwn(envelope || {}, 'data') ? envelope.data : envelope;
}
function automationServerPayload(){
  const snapshot=automationEngine?.snapshot||{rules:[],paused:false,holdUntil:0};
  return {
    rules:(snapshot.rules||[]).map(rule=>({id:rule.id,name:rule.name,enabled:rule.enabled===true,sceneId:rule.sceneId,trigger:rule.trigger,
      skipWhileWhiteboard:rule.skipWhileWhiteboard!==false,skipWhileLocked:rule.skipWhileLocked!==false,updatedAt:Number(rule.updatedAt)||Date.now()})),
    paused:snapshot.paused===true,hold_until:Number(snapshot.holdUntil)>0?new Date(Number(snapshot.holdUntil)).toISOString():''
  };
}
function automationPayloadSignature(payload=automationServerPayload()){return JSON.stringify(payload);}
function automationLedgerKey(){return `classnote.display-os.automation-deliveries.v1.${sceneScope}`;}
function readAutomationLedger(){try{const value=JSON.parse(localStorage.getItem(automationLedgerKey())||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return{};}}
function writeAutomationLedger(value){
  const entries=Object.entries(value).slice(-200);
  try{localStorage.setItem(automationLedgerKey(),JSON.stringify(Object.fromEntries(entries)));}catch{/* The server keeps the authoritative run ledger. */}
}
async function acknowledgeAutomation(delivery,status,detail='',results=[]){
  return api('/api/display/automation/ack',{method:'POST',body:{execution_id:delivery.executionId,status,detail,results}});
}
async function executeAutomationAction(action){
  if(!action||typeof action!=="object")throw new Error("动作格式无效。");
  if(action.type==="scene"){
    if(!sceneManager.get(action.sceneId))throw new Error("目标教学场景不存在于此终端。");
    const result=await executeScene(action.sceneId,{source:"automation"});
    if(!result?.ok)throw new Error(result?.cancelled?"场景切换被后续操作取代。":"终端没有完成场景切换。");
    return `已切换到“${sceneManager.get(action.sceneId)?.name||"教学场景"}”`;
  }
  if(action.type==="app"){
    await openApp(action.appId,{remoteControl:action.remoteControl===true});
    if(activeApp!==action.appId)throw new Error(`应用 ${appTitle(action.appId)} 没有成功打开。`);
    return `已打开${appTitle(action.appId)}`;
  }
  if(action.type==='window-control'){
    if(embeddedApp)throw new Error('副窗口不能管理主终端的窗口布局。');
    if(action.operation==='open-secondary')windowManager.openSecondary(action.appId);
    else if(action.operation==='close-secondary')windowManager.closeSecondary();
    else if(action.operation==='minimize')windowManager.minimizeSecondary();
    else if(action.operation==='restore')windowManager.restoreSecondary();
    else if(action.operation==='focus')windowManager.focus('secondary');
    else if(action.operation==='focus-main')windowManager.focus('main');
    else if(action.operation==='promote-secondary'){
      const promotedApp=windowManager.snapshot.secondaryApp;
      if(!promotedApp)throw new Error('当前没有可提升的副窗口。');
      await ensureAppRuntime(promotedApp);
      if(['knowledge','information'].includes(promotedApp))await loadKnowledge({force:true});
      if(['information','courses','announcements','timer','media'].includes(promotedApp))await refreshState({quiet:true});
      if(promotedApp==='knowledge'){
        const initial=defaultKnowledgeEntry();selectedEntryId=initial?String(initial.id):null;
        if(selectedEntryId)saveKnowledgeSelection(selectedEntryId);
      }
      windowManager.promoteSecondary();
      setActiveApp(promotedApp);
    }
    else if(action.operation==='layout')windowManager.setLayout(action.layout);
    else throw new Error('窗口操作无效。');
    return action.operation==='open-secondary'?`已打开副窗口：${appTitle(action.appId)}`:action.operation==='promote-secondary'?`已将${appTitle(activeApp)}提升为主应用`:`窗口已${({ 'close-secondary':'关闭','minimize':'最小化','restore':'恢复','focus':'副窗口置前','focus-main':'主窗口置前','layout':'调整布局' })[action.operation]||'更新'}`;
  }
  if(action.type==='app-control'){
    if(activeApp===action.appId){const detail=await executeDisplayOSAppControl(action.appId,action.operation,action.value);void sendHeartbeat();return detail;}
    const windowState=windowManager.snapshot;
    if(!embeddedApp&&windowState.secondaryApp===action.appId&&windowState.focusedWindow==='secondary'&&!windowState.secondaryMinimized){
      const frame=secondaryWindowNode?.querySelector('iframe');
      if(!frame?.contentWindow)throw new Error('目标副窗口尚未准备好，稍后重试。');
      const channel=new MessageChannel();
        const detail=await new Promise((resolve,reject)=>{
        const timeout=window.setTimeout(()=>{channel.port1.close();reject(new Error('副窗口未在期限内确认远程操作。'));},5000);
        channel.port1.onmessage=event=>{window.clearTimeout(timeout);channel.port1.close();event.data?.ok?resolve(String(event.data.detail||'应用操作已执行')):reject(new Error(String(event.data?.error||'副窗口拒绝了远程操作。')));};
        frame.contentWindow.postMessage({type:'classnote:remote-app-control',appId:action.appId,operation:action.operation,value:action.value,requestId:action.requestId||''},location.origin,[channel.port2]);
      });
        void sendHeartbeat();
        return detail;
    }
    throw new Error('目标应用不在当前前台窗口，操作已取消。');
  }
  if(action.type==="notification"){
    activityCenter.push({category:"automation",title:action.title||"课堂提醒",detail:action.message||"",priority:action.level==="important"?"important":"normal",dedupeKey:`automation-note:${action.title}:${action.message}`});
    if(!focusPreferences.doNotDisturb)setStatus(`${action.title||"课堂提醒"}：${action.message||""}`,"info",6000);
    if($(".dos-notification-list",overlayRoot))renderNotificationList();
    return "通知已显示";
  }
  if(action.type==="focus"){
    for(const key of ["doNotDisturb","teachingLocked","hideDock"])if(action[key]!==undefined)updateFocusPreference(key,action[key]);
    if(action.doNotDisturb||action.teachingLocked||action.hideDock)focusMode=true;
    syncFocusState();
    return "课堂专注已更新";
  }
  if(action.type==="timer"){
    const seconds=Math.max(30,Math.min(86400,Math.round(Number(action.seconds)||600)));
    await api("/api/display/local-control",{method:"POST",body:{action:"timer",timer_action:"start",timer_type:"countdown",duration_seconds:seconds,title:action.label||"自动化计时"}});
    await refreshState({quiet:true});
    return `计时已开始（${Math.round(seconds/60)} 分钟）`;
  }
  throw new Error("不支持的动作类型。");
}

async function executeDisplayOSAppControl(appId,operation,value){
  if(activeApp!==appId)throw new Error('目标应用已不在当前窗口，操作已取消。');
  if(appId==='knowledge'&&['previous','next'].includes(operation)){
    const before=selectedEntryId;stepKnowledgeEntry(operation==='next'?1:-1);
    if(selectedEntryId===before)throw new Error('没有可翻阅的其他知识点。');
    return operation==='next'?'已翻到下一条知识点':'已翻到上一条知识点';
  }
  if(appId==='information'&&operation==='refresh'){
    const loaded=await loadKnowledge({force:true});
    await refreshState({quiet:true});
    if(!loaded)throw new Error('知识数据暂不可用；综合信息已刷新其他模块。');
    renderInformation();return '综合信息与知识内容已刷新';
  }
  if(appId==='courses'&&operation==='set-view'&&['week','today','timeline','focus','next'].includes(value)){
    storeCourseView(value);renderCourses();return `已切换到${({week:'完整周',today:'今天',timeline:'时间轴',focus:'专注倒计时',next:'下一教学日'})[value]}课程视图`;
  }
  if(appId==='clock'&&['set-style','set-effect'].includes(operation)){
    await ensureAppRuntime('clock');
    const allowed=operation==='set-style'?clockStudioRuntime.CLOCK_STYLES:clockStudioRuntime.CLOCK_EFFECTS;
    const selected=allowed.find(([id])=>id===value);
    if(!selected)throw new Error('时钟样式或动效不受支持。');
    const preferences=readClockPreferences();preferences[operation==='set-style'?'style':'effect']=value;
    if(!saveClockPreferences())throw new Error('无法将时钟配置保存到此终端。');
    applyClockPreferences();updateClock();if(clockEditorOpen)renderClockEditor();
    return `时钟${operation==='set-style'?'样式':'动效'}已切换为${selected[1]}`;
  }
  if(appId==='announcements'&&operation==='refresh'){
    await refreshState({quiet:true});syncAnnouncements();renderAnnouncements();return '班级公告已刷新';
  }
  if(appId==='timer'&&['start','pause','resume','reset','end'].includes(operation)){
    const settings=currentState?.settings||{};
    await api('/api/display/local-control',{method:'POST',body:{action:'timer',timer_action:operation,timer_type:settings.timer_type||'countdown',display_mode:settings.timer_display_mode||'fullscreen',duration_seconds:Number(settings.countdown_duration_seconds)||2700,title:settings.timer_title||'课堂计时'}});
    await refreshState({quiet:true});
    return `计时${({start:'已开始',pause:'已暂停',resume:'已继续',reset:'已重置',end:'已结束'})[operation]}`;
  }
  if(appId==='media'&&['previous','next','play','pause'].includes(operation)){
    const queue=currentState?.media_queue||[];
    if(!queue.length)throw new Error('当前媒体播放队列为空。');
    if(operation==='previous'||operation==='next'){
      selectedMediaIndex=(selectedMediaIndex+(operation==='next'?1:-1)+queue.length)%queue.length;
      mediaPlayback={mediaId:'',error:'',endedAt:0,lastUpdateAt:0};renderMedia();
    }else{
      const video=$('video[data-dos-media]',primarySurface);
      if(!video)throw new Error('当前媒体不支持播放控制。');
      if(operation==='play')await video.play();else video.pause();
    }
    return `媒体已${({previous:'切换到上一项',next:'切换到下一项',play:'继续播放',pause:'暂停'})[operation]}`;
  }
  throw new Error('此应用不支持该远程操作。');
}

window.addEventListener('message',event=>{
  if(!embeddedApp||event.source!==parent||event.origin!==location.origin||event.data?.type!=='classnote:remote-app-control')return;
  const port=event.ports?.[0],{appId,operation,value}=event.data||{};
  if(!port)return;
  if(appId!==embeddedApp){port.postMessage({ok:false,error:'副窗口应用标识不匹配。'});port.close();return;}
  void executeDisplayOSAppControl(appId,operation,value).then(detail=>port.postMessage({ok:true,detail})).catch(error=>port.postMessage({ok:false,error:String(error?.message||'应用操作失败。').slice(0,180)})).finally(()=>port.close());
});

async function cancelAutomationRun(executionId){
  if(!executionId)return;
  try{await api('/api/display/automation/cancel',{method:'POST',body:{execution_id:executionId}});await syncAutomationFromServer(currentState?.display_os_automation,{initialize:false,deliver:false});setStatus('已取消该次自动化执行。','info',2500);}
  catch(error){setStatus(`取消失败：${error.message}`,'error',4000);}
}
async function processAutomationDeliveries(deliveries=[]){
  if(preview||embeddedApp||!automationEngine||!Array.isArray(deliveries))return;
  const ledger=readAutomationLedger();
  for(const delivery of deliveries){
    const id=delivery?.executionId;
    if(typeof id!=='string'||!/^auto_[A-Za-z0-9_-]{20,80}$/.test(id))continue;
    const existing=ledger[id];
    if(existing?.status==='running'){
      const detail='终端在执行回执前重新加载，结果不确定；为避免重复执行，本次不重放。';
      ledger[id]={status:'failed',detail,updatedAt:Date.now()};writeAutomationLedger(ledger);
      try{await acknowledgeAutomation(delivery,'failed',detail);}catch{}
      continue;
    }
    if(existing?.status==='applied'||existing?.status==='failed'){
      try{await acknowledgeAutomation(delivery,existing.status,existing.detail||'重复投递已按本机执行记录确认。');}catch{}
      continue;
    }
    if(Date.parse(delivery.expiresAt||'')<=Date.now())continue;
    const actions=Array.isArray(delivery.actions)&&delivery.actions.length?delivery.actions:(delivery.sceneId?[{type:'scene',sceneId:delivery.sceneId}]:[]);
    if(!actions.length){
      ledger[id]={status:'failed',detail:'服务端没有提供可执行的动作。',updatedAt:Date.now()};writeAutomationLedger(ledger);
      try{await acknowledgeAutomation(delivery,'failed','服务端没有提供可执行的动作。');}catch{}
      continue;
    }
    ledger[id]={status:'running',detail:'',updatedAt:Date.now()};writeAutomationLedger(ledger);
    const results=[];
    for(const action of actions){
      if(Date.parse(delivery.expiresAt||'')<=Date.now()){results.push({type:action.type,ok:false,detail:'超过 5 分钟有效期，剩余动作未执行。'});break;}
      try{const detail=await executeAutomationAction({...action,requestId:id});results.push({type:action.type,ok:true,detail});}
      catch(error){results.push({type:action.type,ok:false,detail:String(error?.message||'动作失败。').slice(0,160)});break;}
    }
    const failed=results.filter(item=>!item.ok);
    const status=failed.length?'failed':'applied';
    const detail=results.map(item=>`${automationActionLabel({type:item.type,sceneId:delivery.sceneId,...actions.find(action=>action.type===item.type)||{}})}：${item.ok?'成功':`失败（${item.detail}）`}`).join('；').slice(0,400);
    ledger[id]={status,detail,updatedAt:Date.now()};writeAutomationLedger(ledger);
    try{await acknowledgeAutomation(delivery,status,detail,results);}catch(error){
      if(Date.now()-automationSyncErrorAt>30_000){automationSyncErrorAt=Date.now();setStatus(`自动化已在本机${status==='applied'?'执行':'部分失败'}，回执暂未送达，稍后重试。`,'error',5000);}
    }
    activityCenter.push({category:'automation',title:status==='applied'?'自动化已完成':'自动化执行失败',detail:`${delivery.ruleName||delivery.ruleId} · ${detail}`,priority:status==='applied'?'normal':'important',dedupeKey:`automation:${id}`});
  }
  if(activeApp==='scenes'&&sceneTab==='automation'&&!automationEditor)renderScenes();
  renderLiveActivities();
  if($('.dos-notification-list',overlayRoot))renderNotificationList();
}

async function syncAutomationFromServer(remote,{initialize=false,deliver=displayOsBootReady}={}){
  if(!remote||!automationEngine||preview||embeddedApp)return;
  const revision=Math.max(0,Number(remote.revision)||0);
  const local=automationEngine.snapshot;
  const hasLegacy=local.rules.length>0||local.paused||Number(local.holdUntil)>0;
  if(initialize&&revision===0&&hasLegacy){
    automationServerRevision=0;automationSyncDirty=true;
    await syncAutomationToServer({quiet:true});
  }else if(!automationSyncDirty&&(automationServerRevision<0||revision>automationServerRevision)){
    automationEngine.replaceFromServer(remote);
    automationServerRevision=revision;
    automationSyncedSignature=automationPayloadSignature();
    automationSyncedHistorySignature=JSON.stringify(remote.history||[]);
  }else if(automationServerRevision<0){
    automationServerRevision=revision;
    automationEngine.replaceFromServer(remote);
    automationSyncedSignature=automationPayloadSignature();
    automationSyncedHistorySignature=JSON.stringify(remote.history||[]);
  }else if(!automationSyncDirty&&revision===automationServerRevision&&automationSyncedHistorySignature!==JSON.stringify(remote.history||[])){
    automationEngine.replaceFromServer(remote);
    automationSyncedSignature=automationPayloadSignature();
    automationSyncedHistorySignature=JSON.stringify(remote.history||[]);
  }
  if(automationSyncDirty&&!automationSyncBusy)void syncAutomationToServer({quiet:true});
  if(deliver)await processAutomationDeliveries(remote.deliveries||[]);
}
function syncAutomationToServer({quiet=false}={}){
  if(preview||embeddedApp||!automationEngine)return Promise.resolve(false);
  automationSyncDirty=true;
  if(automationSyncBusy)return automationSyncPromise;
  automationSyncBusy=true;
  automationSyncPromise=(async()=>{
    let savedAny=false;
    while(automationSyncDirty){
      automationSyncDirty=false;
      const payload=automationServerPayload(),signature=automationPayloadSignature(payload);
      if(signature===automationSyncedSignature)continue;
      try{
        const saved=await api('/api/display/automation',{method:'PUT',body:{...payload,base_revision:Math.max(0,automationServerRevision)}});
        automationServerRevision=Number(saved.revision)||automationServerRevision+1;
        automationSyncedSignature=signature;savedAny=true;
        if(!quiet)setStatus('自动化规则已保存到服务端。','info',2200);
      }catch(error){
        if(error.status===409){
          try{
            const remote=await api('/api/display/automation');
            const remoteSignature=automationPayloadSignature({rules:(remote.rules||[]).map(rule=>({id:rule.id,name:rule.name,enabled:rule.enabled===true,sceneId:rule.sceneId,trigger:rule.trigger,skipWhileWhiteboard:rule.skipWhileWhiteboard!==false,skipWhileLocked:rule.skipWhileLocked!==false,updatedAt:Number(rule.updatedAt)||0})),paused:remote.paused===true,hold_until:Date.parse(remote.holdUntil||'')>0?new Date(remote.holdUntil).toISOString():''});
            automationServerRevision=Number(remote.revision)||0;
            if(remoteSignature===signature){automationSyncedSignature=signature;}
            else{automationEngine.replaceFromServer(remote);automationSyncedSignature=automationPayloadSignature();automationSyncedHistorySignature=JSON.stringify(remote.history||[]);if(!quiet)setStatus('自动化规则已在其他会话中更新，已载入服务端版本。','error',5000);}
            automationSyncDirty=false;
          }catch(readError){automationSyncDirty=true;if(!quiet)setStatus(`自动化规则冲突后无法读取服务端版本：${readError.message}`,'error',5000);}
        }else{
          automationSyncDirty=true;
          if(!quiet&&Date.now()-automationSyncErrorAt>30_000){automationSyncErrorAt=Date.now();setStatus(`自动化尚未同步到服务端：${error.message}`,'error',5000);}
        }
        break;
      }
    }
    return savedAny;
  })().finally(()=>{automationSyncBusy=false;});
  return automationSyncPromise;
}
function automationClockMs(){return Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0);}
function automationClock(){return new Date(automationClockMs());}
function automationClockStatus(){return serverClockSyncedAt&&Date.now()-serverClockSyncedAt<5*60_000?'服务端时间已校准':'使用设备本地时间';}
function setStatus(message, kind = 'info', hideAfter = 0) {
  if(focusMode&&focusPreferences.doNotDisturb&&kind==='info'){statusNode.hidden=true;return;}
  statusNode.textContent = message;
  statusNode.dataset.kind = kind;
  statusNode.hidden = !message;
  if(message&&kind==='error'){activityCenter.push({category:'system',title:'运行异常',detail:message,priority:'important',dedupeKey:`runtime-error:${message}`});if($('.dos-notification-list',overlayRoot))renderNotificationList();}
  if (hideAfter) window.setTimeout(() => { if (statusNode.textContent === message) statusNode.hidden = true; }, hideAfter);
}
function renderNotificationButton(){
  const button=$('.dos-topbar [data-action="notifications"]');if(!button)return;
  const count=activityCenter.unreadCount(),badge=button.querySelector('[data-notification-count]');
  button.setAttribute('aria-label',count?`通知中心，${count} 条未读`:'通知中心');
  if(badge){badge.hidden=count===0;badge.textContent=count>99?'99+':String(count);}
}
function renderNotificationList(){
  const list=$('.dos-notification-list',overlayRoot),summary=$('.dos-notification-summary',overlayRoot);if(!list)return;
  const items=activityCenter.list({query:notificationQuery,category:notificationCategory});
  if(summary)summary.textContent=`${items.length} 条活动 · ${activityCenter.unreadCount()} 条未读`;
  list.innerHTML=items.length?items.map(item=>{
    const label=ACTIVITY_CATEGORIES.find(category=>category.id===item.category)?.label||'系统';
    const time=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(item.createdAt));
    return `<details class="dos-notification-item" data-notification-id="${escapeHtml(item.id)}" data-read="${item.read}" data-priority="${item.priority}"><summary><span class="dos-notification-dot" aria-hidden="true"></span><span class="dos-notification-title"><strong>${escapeHtml(item.title)}</strong><small>${label} · ${escapeHtml(time)}${item.repeats>1?` · 重复 ${item.repeats} 次`:''}</small></span><span class="dos-notification-chevron">${icon('chevron-down')}</span></summary><div class="dos-notification-detail"><p>${escapeHtml(item.detail||'没有更多详情。')}</p><button class="dos-notification-dismiss" data-action="notification-dismiss" data-id="${escapeHtml(item.id)}">移除此记录</button></div></details>`;
  }).join(''):`<div class="dos-notification-empty"><strong>${notificationQuery||notificationCategory?'没有匹配的活动':'暂无活动'}</strong><span>${notificationQuery||notificationCategory?'调整搜索或类别筛选。':'连接异常和真实运行问题会显示在这里。'}</span></div>`;
}
function openNotificationCenter(){
  notificationQuery='';notificationCategory='';
  overlayRoot.innerHTML=`<div class="dos-notification-backdrop" data-notification-backdrop><section class="dos-notification-center" role="dialog" aria-modal="true" aria-labelledby="dos-notification-heading"><header><div><h2 id="dos-notification-heading">通知中心</h2><p class="dos-notification-summary"></p></div><button class="dos-icon-button" data-action="notification-close" aria-label="关闭">${icon('x')}</button></header><label class="dos-notification-search">${icon('search')}<input type="search" data-notification-search placeholder="搜索活动" aria-label="搜索通知"></label><div class="dos-notification-filters" role="group" aria-label="通知类别"><button data-notification-category="" aria-pressed="true">全部</button>${ACTIVITY_CATEGORIES.map(item=>`<button data-notification-category="${item.id}" aria-pressed="false">${item.label}</button>`).join('')}</div><div class="dos-notification-list" role="list"></div><footer><button class="dos-action" data-action="notification-clear">清除全部历史</button><button class="dos-action dos-action--primary" data-action="notification-close">完成</button></footer></section></div>`;
  renderNotificationButton();renderNotificationList();overlayRoot.querySelector('[data-notification-search]')?.focus();
}
function closeNotificationCenter(){if(!overlayRoot.querySelector('.dos-notification-backdrop'))return;overlayRoot.innerHTML='';$('.dos-topbar [data-action="notifications"]')?.focus();}
activityCenter.subscribe(renderNotificationButton);
function appMode(id) {
  return ({knowledge:'standard',information:'information',courses:'information',clock:'desktop_clock',whiteboard:'whiteboard',media:'media',timer:'countdown',announcements:'information'})[id] || 'standard';
}
function currentSystem() { return currentState?.display_system || {active_system:'classic',desired_system:'classic',system_revision:0}; }
function config() { return currentState?.display_os?.settings || {theme:'light',topbar_style:'minimal',dock_position:'bottom',dock_alignment:'center',dock_item_size:52,dock_icon_size:24,dock_gap:6,dock_background_strength:90,show_topbar:true,show_dock:true,dock_auto_hide:false,desktop_grid_columns:6,desktop_icon_size:64,desktop_tile_gap:16,desktop_labels_visible:true,show_clock:true,show_class:true,reading_layout:'editorial',title_size:64,body_size:38}; }
function desktopWallpaperIds(){
  const settings=config(),cycle=Array.isArray(settings.desktop_wallpaper_cycle_ids)?settings.desktop_wallpaper_cycle_ids.filter(id=>/^[A-Za-z0-9_-]{20,80}$/.test(id)):[];
  const ids=[...new Set([settings.desktop_wallpaper_id,...cycle].filter(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{20,80}$/.test(id)))];
  return ids;
}
function setDesktopWallpaper(id){
  const host=primarySurface.querySelector('.dos-desktop-wallpaper');if(!host)return;
  if(!id){host.replaceChildren();desktopWallpaperActiveId='';return;}
  if(id===desktopWallpaperActiveId&&host.querySelector('[data-active="true"]'))return;
  const image=document.createElement('img');image.className='dos-desktop-wallpaper-layer';image.alt='';image.decoding='async';
  image.addEventListener('load',()=>{
    if(!host.isConnected){image.remove();return;}
    image.dataset.active='true';
    for(const previous of host.querySelectorAll('.dos-desktop-wallpaper-layer'))if(previous!==image){previous.dataset.active='false';window.setTimeout(()=>previous.remove(),550);}
    desktopWallpaperActiveId=id;
  },{once:true});
  image.addEventListener('error',()=>{image.remove();setStatus('桌面壁纸无法读取；请检查当前班级壁纸资源。','error',4500);},{once:true});
  image.src=`/api/media/image/${encodeURIComponent(id)}`;host.append(image);
}
function syncDesktopWallpaper(){
  window.clearTimeout(desktopWallpaperTimer);desktopWallpaperTimer=0;
  if(activeApp!=='home')return;
  const ids=desktopWallpaperIds(),settings=config();
  if(!ids.length){setDesktopWallpaper('');return;}
  if(desktopWallpaperActiveId&&ids.includes(desktopWallpaperActiveId))desktopWallpaperIndex=ids.indexOf(desktopWallpaperActiveId);
  else desktopWallpaperIndex=Math.max(0,ids.indexOf(settings.desktop_wallpaper_id));
  setDesktopWallpaper(ids[desktopWallpaperIndex]||'');
  if(ids.length>1){const delay=Math.max(60,Math.min(86400,Number(settings.desktop_wallpaper_cycle_seconds)||600))*1000;desktopWallpaperTimer=window.setTimeout(()=>{desktopWallpaperIndex=(desktopWallpaperIndex+1)%ids.length;desktopWallpaperActiveId='';setDesktopWallpaper(ids[desktopWallpaperIndex]);syncDesktopWallpaperTimer();},delay);}
}
function syncDesktopWallpaperTimer(){
  window.clearTimeout(desktopWallpaperTimer);desktopWallpaperTimer=0;
  const ids=desktopWallpaperIds(),settings=config();
  if(activeApp!=='home'||ids.length<2)return;
  desktopWallpaperTimer=window.setTimeout(()=>{desktopWallpaperIndex=(desktopWallpaperIndex+1)%ids.length;desktopWallpaperActiveId='';setDesktopWallpaper(ids[desktopWallpaperIndex]);syncDesktopWallpaperTimer();},Math.max(60,Math.min(86400,Number(settings.desktop_wallpaper_cycle_seconds)||600))*1000);
}
function applyConfig() {
  const settings = config();
  document.body.dataset.theme = settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.style.setProperty('--content-title', `${Number(settings.title_size) || 64}px`);
  document.documentElement.style.setProperty('--content-body', `${Number(settings.body_size) || 38}px`);
  const columns=Math.max(3,Math.min(10,Number(settings.desktop_grid_columns)||6));
  document.documentElement.style.setProperty('--desktop-grid-columns',String(columns));
  document.documentElement.style.setProperty('--desktop-mobile-grid-columns',String(Math.min(4,columns)));
  document.documentElement.style.setProperty('--desktop-icon-size',`${Math.max(40,Math.min(96,Number(settings.desktop_icon_size)||64))}px`);
  document.documentElement.style.setProperty('--desktop-tile-gap',`${Math.max(4,Math.min(32,Number(settings.desktop_tile_gap)||16))}px`);
  document.body.dataset.desktopLabels=settings.desktop_labels_visible===false?'hidden':'visible';
  dock.style.setProperty('--dock-item-size',`${Math.max(40,Math.min(76,Number(settings.dock_item_size)||52))}px`);
  dock.style.setProperty('--dock-icon-size',`${Math.max(18,Math.min(40,Number(settings.dock_icon_size)||24))}px`);
  dock.style.setProperty('--dock-gap',`${Math.max(0,Math.min(18,Number(settings.dock_gap)||0))}px`);
  dock.style.setProperty('--dock-background-strength',`${Math.max(78,Math.min(98,Number(settings.dock_background_strength)||90))}%`);
  dock.dataset.alignment=['start','center','end'].includes(settings.dock_alignment)?settings.dock_alignment:'center';
  dock.dataset.position = settings.dock_position === 'left' ? 'left' : 'bottom';
  $('#dos-class-name').textContent = settings.show_class === false ? '' : (currentState?.class_info?.name || '');
  $('#dos-class-name').hidden = settings.show_class === false || !currentState?.class_info?.name;
  $('#dos-topbar-time').hidden = settings.show_clock === false;
  document.body.dataset.topbar = settings.topbar_style || 'minimal';
  const nextRevision = Number(currentState?.display_os?.revision || 0);
  const configChanged = nextRevision !== appliedConfigRevision;
  appliedConfigRevision = nextRevision;
  if(configChanged&&activeApp==='home'&&!preview&&!embeddedApp)renderHome();
  else if(activeApp==='home')syncDesktopWallpaper();
  renderDock();
  renderSystemChrome();
}
function dateString(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? String(value) : new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long',day:'numeric'}).format(date);
}
function appTitle(id) { return apps.find(item => item.id === id)?.name || (id === 'home' ? '桌面' : '应用'); }
function readLiveActivityPreferences(){
  if(liveActivityPreferences)return liveActivityPreferences;
  try{liveActivityPreferences=normalizeLiveActivityPreferences(JSON.parse(localStorage.getItem(`classnote.display-os.live-activities.v1.${terminalId}`)||'null'));}
  catch{liveActivityPreferences=normalizeLiveActivityPreferences();}
  return liveActivityPreferences;
}
function saveLiveActivityPreferences(){
  liveActivityPreferences=normalizeLiveActivityPreferences(liveActivityPreferences);
  try{localStorage.setItem(`classnote.display-os.live-activities.v1.${terminalId}`,JSON.stringify(liveActivityPreferences));}catch{}
}
function currentMediaActivity(){
  const items=currentState?.media_queue||[];
  const video=[...document.querySelectorAll('video[data-dos-media]')][0];
  if(!items.length)return null;
  const item=items[Math.max(0,Math.min(selectedMediaIndex,items.length-1))];
  if(!video||video.dataset.mediaId!==String(item.media_id)||mediaActivityEndedId===video.dataset.mediaId)return{item,active:false};
  return{item,active:true,title:item.filename||'媒体播放',playing:!video.paused&&!video.ended,ended:video.ended,currentTime:Number(video.currentTime)||0,duration:Number(video.duration)||0,error:mediaPlayback.error,endedAt:mediaPlayback.endedAt};
}
function currentLiveActivities(){
  const now=new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0));
  return buildLiveActivities({state:currentState||{},now,activeApp,media:currentMediaActivity(),automationHistory:automationEngine?.history()||[],courseSnapshot:deriveCourseLifecycle(currentState||{},now)});
}
function readCourseAlertPreferences(){
  if(courseAlertPreferences)return courseAlertPreferences;
  try{courseAlertPreferences=normalizeCourseAlertPreferences(JSON.parse(localStorage.getItem(`classnote.display-os.course-alerts.v1.${terminalId}`)||'null'));}
  catch{courseAlertPreferences=normalizeCourseAlertPreferences();}
  return courseAlertPreferences;
}
function saveCourseAlertPreferences(){
  courseAlertPreferences=normalizeCourseAlertPreferences(courseAlertPreferences);
  try{localStorage.setItem(`classnote.display-os.course-alerts.v1.${terminalId}`,JSON.stringify(courseAlertPreferences));}catch{}
}
function activityCanEnd(item){return (item.type==='timer'&&item.status!=='finished')||(item.type==='media'&&!item.ended)||item.type==='announcement';}
function renderLiveActivityItems(activities){
  if(!activities.length)return '<p class="dos-live-empty">当前没有正在进行的实时活动。</p>';
  return activities.map(item=>`<article class="dos-live-activity-item" data-activity-id="${escapeHtml(item.id)}" data-selected="${item.id===selectedLiveActivityId}"><span class="dos-live-indicator" aria-hidden="true"></span><button class="dos-live-activity-select" data-action="live-select-activity" data-activity-id="${escapeHtml(item.id)}"><strong data-live-title>${escapeHtml(item.title)}</strong><small data-live-detail>${escapeHtml(item.detail)}</small>${item.progress==null?'':`<span class="dos-live-progress"><i data-live-progress style="--live-progress:${Math.round(item.progress*100)}%"></i></span>`}</button><div class="dos-live-item-actions"><button data-action="live-open-app" data-app-id="${escapeHtml(item.appId)}" aria-label="打开${escapeHtml(appTitle(item.appId))}" title="打开${escapeHtml(appTitle(item.appId))}">${icon('arrow-up-right')}</button>${item.status==='failed'&&item.sceneId?`<button data-action="live-retry-scene" data-scene-id="${escapeHtml(item.sceneId)}">重试</button>`:''}${activityCanEnd(item)?`<button data-action="live-end-activity" data-activity-id="${escapeHtml(item.id)}" aria-label="结束${escapeHtml(item.title)}" title="结束此活动">${icon('x')}</button>`:''}</div></article>`).join('');
}
function renderLiveActivityPanel(activities){
  const prefs=readLiveActivityPreferences();
  return `<div class="dos-live-activity-details" aria-hidden="${!liveActivityOpen}"><div class="dos-live-activity-details-inner"><div class="dos-live-activity-details-head"><strong>活动控制中心</strong><button data-action="live-activity-hide" aria-label="隐藏整个实时活动胶囊" title="隐藏实时活动">${icon('eye-off')}<span>隐藏</span></button></div><div class="dos-live-activity-list">${renderLiveActivityItems(activities)}</div><details class="dos-live-preferences"><summary>活动显示设置</summary><div><button data-action="live-pref-toggle" data-pref="enabled" role="switch" aria-checked="${prefs.enabled}"><span>启用实时活动</span><i></i></button>${[['timer','课堂计时'],['course','课程'],['announcement','公告'],['media','媒体'],['automation','自动化']].map(([id,label])=>`<button data-action="live-pref-type" data-type="${id}" role="switch" aria-checked="${prefs.types[id]}"><span>${label}</span><i></i></button>`).join('')}<button data-action="live-pref-position" data-position="${prefs.position==='above-dock'?'top':'above-dock'}"><span>显示位置</span><strong>${prefs.position==='above-dock'?'Dock 上方':'顶部导航下方'}</strong></button></div></details></div></div>`;
}
function renderLiveActivities(){
  if(!liveActivityRoot)return;
  const prefs=readLiveActivityPreferences();
  const suppressed=Boolean(embeddedApp)||activeApp==='whiteboard'||document.fullscreenElement;
  const activities=filterLiveActivities(currentLiveActivities(),{...prefs,visible:true},new Date());
  const visible=!suppressed&&prefs.enabled&&prefs.visible&&activities.length>0;
  document.body.dataset.liveActivity=String(visible);
  document.body.dataset.livePosition=prefs.position;
  if(topbarActivityButton)topbarActivityButton.hidden=Boolean(suppressed||!prefs.enabled||prefs.visible||!activities.length);
  liveActivityRoot.hidden=!visible;
  if(!activities.length){liveActivityOpen=false;liveActivityStructure='';liveActivityRoot.replaceChildren();layoutCoordinator.schedule();return;}
  if(!visible){liveActivityStructure='';liveActivityRoot.replaceChildren();layoutCoordinator.schedule();return;}
  if(!activities.some(item=>item.id===selectedLiveActivityId))selectedLiveActivityId=activities[0].id;
  const structure=activities.map(item=>`${item.id}:${item.type}:${item.appId}:${item.status}:${activityCanEnd(item)}:${item.sceneId||''}`).join('|');
  const primary=activities.find(item=>item.id===selectedLiveActivityId)||activities[0];
  if(structure!==liveActivityStructure||!liveActivityRoot.querySelector('.dos-live-activity-surface')){
    liveActivityStructure=structure;
    liveActivityRoot.innerHTML=`<section class="dos-live-activity-surface" data-expanded="${liveActivityOpen}"><button class="dos-live-activity-pill" data-action="live-activity-toggle" aria-haspopup="region" aria-expanded="${liveActivityOpen}"><span class="dos-live-indicator" aria-hidden="true"></span><span class="dos-live-primary-copy"><strong class="dos-live-activity-summary"></strong><small class="dos-live-activity-primary-detail"></small></span><span class="dos-live-primary-progress dos-live-progress--pill"><i data-live-primary-progress></i></span>${icon(liveActivityOpen?'chevron-down':'chevron-up')}</button>${renderLiveActivityPanel(activities)}</section>`;
  }
  const surface=liveActivityRoot.querySelector('.dos-live-activity-surface');surface.dataset.expanded=String(liveActivityOpen);
  const toggle=liveActivityRoot.querySelector('[data-action="live-activity-toggle"]');
  toggle.setAttribute('aria-expanded',String(liveActivityOpen));toggle.setAttribute('aria-label',`${liveActivityOpen?'收起':'展开'}实时活动：${primary.title}`);
  const chevron=toggle.querySelector('img');if(chevron)chevron.src=`/assets/icons/${liveActivityOpen?'chevron-down':'chevron-up'}.svg`;
  const details=liveActivityRoot.querySelector('.dos-live-activity-details');details.setAttribute('aria-hidden',String(!liveActivityOpen));details.inert=!liveActivityOpen;
  toggle.querySelector('.dos-live-activity-summary').textContent=primary.title;
  toggle.querySelector('.dos-live-activity-primary-detail').textContent=primary.detail;
  const primaryProgress=toggle.querySelector('[data-live-primary-progress]');primaryProgress.parentElement.hidden=primary.progress==null;
  if(primary.progress!=null)primaryProgress.style.setProperty('--live-progress',`${Math.round(primary.progress*100)}%`);
  for(const item of activities){
    const row=[...liveActivityRoot.querySelectorAll('[data-activity-id]')].find(node=>node.dataset.activityId===item.id);if(!row)continue;
    row.dataset.selected=String(item.id===selectedLiveActivityId);
    const title=row.querySelector('[data-live-title]'),detail=row.querySelector('[data-live-detail]');if(title)title.textContent=item.title;if(detail)detail.textContent=item.detail;
    const progress=row.querySelector('[data-live-progress]');if(progress)progress.style.setProperty('--live-progress',`${Math.round((item.progress||0)*100)}%`);
  }
  layoutCoordinator.schedule();
}
async function endLiveActivity(activityId){
  const item=currentLiveActivities().find(activity=>activity.id===activityId);
  if(!item)return;
  if(item.type==='timer'){await timerAction('end');}
  else if(item.type==='media'){
    const video=$('video[data-dos-media]',primarySurface);
    if(video){mediaActivityEndedId=video.dataset.mediaId||'';video.pause();}
    renderLiveActivities();
  }else if(item.type==='announcement'){
    const announcement=announcementItems().find(candidate=>String(candidate.id)===String(item.sourceId));
    if(announcement)announcementCenter.dismiss(Number(announcement.id),announcementContext());
    renderAnnouncementLayer();renderLiveActivities();
  }
}
function orderedDisplayApps(ids){
  return orderedWorkspaceApps(apps,ids);
}
function tile(item) { return `<button class="dos-app-tile" data-open-app="${item.id}"><span class="dos-app-icon">${icon(item.icon)}</span><span>${escapeHtml(item.name)}</span></button>`; }
function makeHeader(title, subtitle = '') { return `<header class="dos-app-heading"><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${preview ? '<span class="dos-readonly-tag">只读预览</span>' : ''}</header>`; }
function finishPrimaryRender() {
  const primary = primarySurface.firstElementChild;
  primary?.classList.add('dos-primary-window');
  applyWindowLayout();
  return primary;
}
function renderHome() {
  const configuredApps = orderedDisplayApps(config().desktop_app_ids);
  const now = new Date();
  const timeZone = currentState?.settings?.time_zone || 'Asia/Shanghai';
  const timeStr = (() => {
    try { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(now); }
    catch { return now.toTimeString().slice(0, 5); }
  })();
  const dateStr = (() => {
    try { return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long', timeZone }).format(now); }
    catch { return ''; }
  })();
  const lifecycle = deriveCourseLifecycle(currentState || {}, now);
  const courseSub = lifecycle.current?.course
    ? `正在上课 · ${lifecycle.current.course.title}`
    : lifecycle.next?.course
      ? `下一节 · ${lifecycle.next.course.title} (${lifecycle.next.course.start_time})`
      : lifecycle.totalCount ? '今日课程已结束' : '今日无课程安排';
  const latestEntry = entries[0] || null;
  const knowledgeSub = latestEntry
    ? String(latestEntry.title || '未命名知识点')
    : '当前班级暂无正式知识记录';
  const knowledgeExcerpt = latestEntry
    ? stripMarkdownPreview(latestEntry.content).slice(0, 88)
    : '在管理端发布知识后，这里会实时展示最新内容摘要。';

  const bentoCards = configuredApps.map(item => {
    if (item.id === 'information') {
      return `<button type="button" class="dos-bento-card dos-bento-card--large dos-bento-card--info" data-open-app="information">
        <div class="dos-bento-head"><span class="dos-bento-icon">${icon(item.icon)}</span><span class="dos-bento-kicker">${escapeHtml(item.name)}</span></div>
        <time class="dos-bento-clock" data-bento-clock>${escapeHtml(timeStr)}</time>
        <div class="dos-bento-meta">${escapeHtml(dateStr)}</div>
        <p class="dos-bento-foot">${escapeHtml(courseSub)}</p>
      </button>`;
    }
    if (item.id === 'knowledge') {
      return `<button type="button" class="dos-bento-card dos-bento-card--large dos-bento-card--knowledge" data-open-app="knowledge">
        <div class="dos-bento-head"><span class="dos-bento-icon">${icon(item.icon)}</span><span class="dos-bento-kicker">${escapeHtml(item.name)}</span></div>
        <strong class="dos-bento-title">${escapeHtml(knowledgeSub)}</strong>
        <p class="dos-bento-excerpt">${escapeHtml(knowledgeExcerpt)}</p>
      </button>`;
    }
    return `<button type="button" class="dos-bento-card dos-bento-card--compact" data-open-app="${item.id}">
      <span class="dos-bento-icon">${icon(item.icon)}</span>
      <span class="dos-bento-label">${escapeHtml(item.name)}</span>
    </button>`;
  }).join('');

  primarySurface.innerHTML = `<section class="dos-home dos-bento-launcher"><div class="dos-desktop-wallpaper" aria-hidden="true"></div><div class="dos-bento-grid">${bentoCards}<button type="button" class="dos-bento-card dos-bento-card--compact dos-launcher-tile" data-action="launcher"><span class="dos-bento-icon">${icon('layout-grid')}</span><span class="dos-bento-label">多任务</span></button></div></section>`;
  syncDesktopWallpaper();
  finishPrimaryRender();
}
function currentReadingLayout() {
  const preferred = (() => { try { return localStorage.getItem(`classnote.display-os.reading-layout.${terminalId}`); } catch { return ''; } })();
  return ['full','dual','editorial'].includes(preferred) ? preferred : (['full','dual','editorial'].includes(config().reading_layout) ? config().reading_layout : 'editorial');
}
function defaultKnowledgeEntry() {
  const controlledId = String(currentState?.control?.entry_id || '');
  if (controlledId) {
    const controlled = entries.find(entry => String(entry.id) === controlledId);
    if (controlled) return controlled;
  }
  const savedId = (() => { try { return localStorage.getItem(knowledgeSelectionKey()) || ''; } catch { return ''; } })();
  if (savedId) {
    const saved = entries.find(entry => String(entry.id) === savedId);
    if (saved) return saved;
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Shanghai' }).format(new Date());
  return entries.find(entry => String(entry.date || '').slice(0,10) === today) || entries[0] || null;
}
function matchingKnowledgeEntries() {
  const query = knowledgeQuery.trim().toLocaleLowerCase();
  if (!query) return entries;
  return entries.filter(entry => [entry.title,entry.content,entry.subject,entry.date,entry.source].some(value => String(value || '').toLocaleLowerCase().includes(query)));
}
// --- Overview / Knowledge / Course / Media Rebuild State ---
function readLocalPref(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function writeLocalPref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function readOverviewPreferences() {
  const server = currentState?.display_os?.settings?.overview || {};
  const local = readLocalPref(`classnote.display-os.overview.${terminalId}`, {});
  return normalizeOverviewConfig({ ...server, ...local });
}
function readKnowledgePreferences() {
  const server = currentState?.display_os?.settings?.knowledge || {};
  const local = readLocalPref(`classnote.display-os.knowledge.${terminalId}`, {});
  const legacyLayout = (() => { try { return localStorage.getItem(`classnote.display-os.reading-layout.${terminalId}`); } catch { return ''; } })();
  return {
    mode: normalizeKnowledgeMode(local.mode || server.default_mode || legacyLayout || 'standard'),
    fontScale: normalizeKnowledgeFontScale(local.fontScale || server.font_scale || 'standard'),
    showDate: local.showDate !== undefined ? local.showDate !== false : server.show_date !== false,
    carouselEnabled: local.carouselEnabled !== undefined ? local.carouselEnabled === true : server.carousel_enabled === true,
    carouselSeconds: Math.max(5, Math.min(180, Number(local.carouselSeconds || server.carousel_interval_seconds) || 20))
  };
}
function readMediaPreferences() {
  const server = currentState?.display_os?.settings?.media || {};
  const local = readLocalPref(`classnote.display-os.media.${terminalId}`, {});
  return {
    default_view: local.default_view || server.default_view || 'single',
    default_fit: local.default_fit || server.default_fit || 'contain',
    capsule_auto_hide: local.capsule_auto_hide !== undefined ? local.capsule_auto_hide === true : server.capsule_auto_hide === true,
    slideshow_enabled: local.slideshow_enabled !== undefined ? local.slideshow_enabled === true : server.slideshow_enabled === true,
    slideshow_interval_seconds: Math.max(3, Math.min(120, Number(local.slideshow_interval_seconds || server.slideshow_interval_seconds) || 12))
  };
}

let knowledgePageIndex = 0;
let knowledgePages = [{ start: 0, end: 0 }];
let knowledgeBoardPage = 0;
let knowledgeAnchorBlock = 0;
let knowledgeCarouselTimer = 0;
let knowledgeResizeObserver = null;

function stopKnowledgeTimers() {
  clearInterval(knowledgeCarouselTimer);
  knowledgeCarouselTimer = 0;
  knowledgeResizeObserver?.disconnect();
  knowledgeResizeObserver = null;
}

function stripMarkdownPreview(text) {
  return String(text || '').replace(/[#*_`>$]/g, ' ').replace(/\s+/g, ' ').trim();
}

function renderKnowledgeList(items, selectedId = null) {
  if (!items.length) return `<div class="dos-surface dos-empty">${knowledgeQuery.trim() ? '没有匹配的知识记录。' : '当前班级还没有正式知识记录。'}</div>`;
  return `<div class="dos-reader-history" role="list">${items.map(entry => `<button class="dos-reader-entry" role="listitem" data-entry-id="${escapeHtml(entry.id)}" aria-current="${String(entry.id)===String(selectedId)?'true':'false'}"><strong>${escapeHtml(entry.title || '未命名知识点')}</strong><span>${escapeHtml(stripMarkdownPreview(entry.content).slice(0,180))}</span><time>${escapeHtml(dateString(entry.date))}</time></button>`).join('')}</div>`;
}

function openKnowledgeHistoryDrawer() {
  knowledgeHistoryOpen = true;
  const selected = entries.find(entry => String(entry.id) === String(selectedEntryId));
  const items = matchingKnowledgeEntries();
  overlayRoot.innerHTML = `<div class="dos-drawer-backdrop" data-action="knowledge-drawer-close"><aside class="dos-drawer-panel" role="dialog" aria-modal="true" aria-label="知识历史记录"><header><h2>知识历史记录（${entries.length}）</h2><button type="button" class="dos-icon-button" data-action="knowledge-drawer-close" aria-label="关闭历史记录">${icon('x')}</button></header><label class="dos-reader-search"><span>${icon('search')}</span><input data-knowledge-search type="search" value="${escapeHtml(knowledgeQuery)}" placeholder="搜索标题、正文或日期" aria-label="搜索知识记录"><span class="dos-reader-count">${items.length} 条</span></label><div class="dos-drawer-list">${renderKnowledgeList(items, selected?.id)}</div></aside></div>`;
  $('[data-knowledge-search]', overlayRoot)?.focus();
}

function closeKnowledgeHistoryDrawer() {
  if (!knowledgeHistoryOpen) return;
  knowledgeHistoryOpen = false;
  overlayRoot.replaceChildren();
  $('[data-action="knowledge-history"]', primarySurface)?.focus();
}

function applyKnowledgeSemanticPagination(entry) {
  const content = $('.dos-knowledge-content', primarySurface);
  const stage = $('.dos-knowledge-stage', primarySurface);
  if (!content || !stage) return;
  const blocks = [...content.children];
  if (!blocks.length) {
    knowledgePages = [{ start: 0, end: 1 }];
    knowledgePageIndex = 0;
    return;
  }
  for (const b of blocks) b.hidden = false;
  const stageRect = stage.getBoundingClientRect();
  const headerH = ($('.dos-knowledge-meta', primarySurface)?.offsetHeight || 0) + ($('.dos-knowledge-article h1', primarySurface)?.offsetHeight || 0) + 48;
  const st = getComputedStyle(stage); const padV = (parseFloat(st.paddingTop) || 0) + (parseFloat(st.paddingBottom) || 0); const visibleStageH = Math.min(stageRect.height || window.innerHeight, Math.max(320, window.innerHeight - Math.max(0, stageRect.top))); const availH = Math.max(220, visibleStageH - padV - headerH);
  const heights = blocks.map(b => b.getBoundingClientRect().height || 40);
  knowledgePages = paginateBlocks(heights, availH, 14);
  knowledgePageIndex = Math.max(0, Math.min(knowledgePages.length - 1, resolvePageForBlock(knowledgePages, knowledgeAnchorBlock)));
  const activeSlice = knowledgePages[knowledgePageIndex] || { start: 0, end: blocks.length };
  knowledgeAnchorBlock = activeSlice.start;
  blocks.forEach((b, idx) => {
    b.hidden = idx < activeSlice.start || idx >= activeSlice.end;
  });
  const counter = $('[data-knowledge-counter]', primarySurface);
  const entryIdx = entries.findIndex(item => String(item.id) === String(entry.id));
  if (counter) {
    counter.textContent = knowledgePages.length > 1
      ? `第 ${knowledgePageIndex + 1}/${knowledgePages.length} 页 · ${entryIdx + 1}/${entries.length}`
      : `${entryIdx + 1} / ${entries.length}`;
  }
}

function renderKnowledge() {
  stopKnowledgeTimers();
  const prefs = readKnowledgePreferences();
  let selected = entries.find(entry => String(entry.id) === String(selectedEntryId));
  if (!selected && entries.length) {
    selected = defaultKnowledgeEntry();
    selectedEntryId = selected ? String(selected.id) : null;
    saveKnowledgeSelection(selectedEntryId);
  }
  if (!entries.length) {
    primarySurface.innerHTML = `<section class="dos-app-view dos-knowledge-shell"><div class="dos-knowledge-stage"><div class="dos-surface dos-empty">当前班级还没有正式知识记录。</div></div></section>`;
    finishPrimaryRender();
    return;
  }

  const toolsHtml = `<div class="dos-knowledge-floating-tools"><button type="button" class="dos-knowledge-pill-btn" data-action="knowledge-history" aria-label="打开历史记录">${icon('history')}<span>历史记录 · ${entries.length}</span></button></div>`;

  if (prefs.mode === 'board') {
    const pageSize = 4;
    const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
    knowledgeBoardPage = Math.max(0, Math.min(totalPages - 1, knowledgeBoardPage));
    const slice = entries.slice(knowledgeBoardPage * pageSize, (knowledgeBoardPage + 1) * pageSize);
    const cards = slice.map(entry => {
      const subject = typeof entry.subject === 'string' ? entry.subject : entry.subject?.name || '';
      const excerpt = stripMarkdownPreview(entry.content).slice(0, 220);
      return `<button type="button" class="dos-knowledge-board-card" data-board-entry-id="${escapeHtml(entry.id)}">${subject ? `<span class="dos-knowledge-tag">${escapeHtml(subject)}</span>` : ''}<h2>${escapeHtml(entry.title || '未命名知识点')}</h2><p>${escapeHtml(excerpt || '暂无正文摘要')}</p>${prefs.showDate ? `<footer>${escapeHtml(dateString(entry.date))}</footer>` : ''}</button>`;
    }).join('');
    const navHtml = totalPages > 1
      ? `<nav class="dos-knowledge-nav" aria-label="展板翻页"><button type="button" data-action="board-prev" ${knowledgeBoardPage<=0?'disabled':''}>上一页</button><span>${knowledgeBoardPage + 1} / ${totalPages}</span><button type="button" data-action="board-next" ${knowledgeBoardPage>=totalPages-1?'disabled':''}>下一页</button></nav>`
      : '';
    primarySurface.innerHTML = `<section class="dos-app-view dos-knowledge-shell" data-mode="board" data-font-scale="${prefs.fontScale}">${toolsHtml}<div class="dos-knowledge-board-grid">${cards}</div>${navHtml}</section>`;
    finishPrimaryRender();
    return;
  }

  const index = entries.findIndex(item => String(item.id) === String(selected.id));
  const subject = typeof selected.subject === 'string' ? selected.subject : selected.subject?.name || '';
  const html = typeof window.createClassNoteMarkdown === 'function'
    ? window.createClassNoteMarkdown().render(String(selected.content || ''))
    : `<p>${escapeHtml(selected.content || '').replace(/\n/g, '<br>')}</p>`;
  const isShort = String(selected.content || '').length < 140;
  const navHtml = `<nav class="dos-knowledge-nav" aria-label="知识点翻页">
    <button type="button" data-action="entry-prev" ${entries.length<2 && knowledgePageIndex<=0?'disabled':''}>上一条</button>
    <span data-knowledge-counter>${Math.max(index, 0) + 1} / ${entries.length}</span>
    <button type="button" data-action="entry-next" ${entries.length<2 && knowledgePageIndex>=knowledgePages.length-1?'disabled':''}>下一条</button>
  </nav>`;

  primarySurface.innerHTML = `<section class="dos-app-view dos-knowledge-shell" data-mode="${prefs.mode}" data-font-scale="${prefs.fontScale}">${prefs.mode === 'immersive' ? '' : toolsHtml}<div class="dos-knowledge-stage"><article class="dos-knowledge-article" data-entry-id="${escapeHtml(selected.id)}" data-short="${isShort}"><header class="dos-knowledge-meta">${subject ? `<span class="dos-knowledge-tag">${escapeHtml(subject)}</span>` : ''}${prefs.showDate ? `<time>${escapeHtml(dateString(selected.date))}</time>` : ''}<span>${Math.max(index, 0) + 1} / ${entries.length}</span></header><h1>${escapeHtml(selected.title || '未命名知识点')}</h1><div class="dos-knowledge-content markdown-body">${html}</div></article></div></section>`;
  finishPrimaryRender();
  setDockContext(`<button type="button" class="dos-dock-ctx-btn" data-action="entry-prev" ${entries.length<2 && knowledgePageIndex<=0?'disabled':''} aria-label="上一条">${icon('chevron-left')}</button><span class="dos-dock-ctx-counter" data-knowledge-dock-counter>${Math.max(index,0)+1} / ${entries.length}</span><button type="button" class="dos-dock-ctx-btn" data-action="entry-next" ${entries.length<2 && knowledgePageIndex>=knowledgePages.length-1?'disabled':''} aria-label="下一条">${icon('chevron-right')}</button><span class="dos-dock-ctx-sep" aria-hidden="true"></span><button type="button" class="dos-dock-ctx-btn" data-action="knowledge-history" aria-label="历史记录" title="历史记录">${icon('history')}</button>`, { activate: true });
  requestAnimationFrame(() => applyKnowledgeSemanticPagination(selected));
  const stage = $('.dos-knowledge-stage', primarySurface);
  if (stage && typeof ResizeObserver === 'function') {
    knowledgeResizeObserver = new ResizeObserver(() => applyKnowledgeSemanticPagination(selected));
    knowledgeResizeObserver.observe(stage);
  }
  document.fonts?.ready?.then(() => { if (activeApp === 'knowledge') applyKnowledgeSemanticPagination(selected); });

  if (prefs.carouselEnabled && entries.length > 1) {
    knowledgeCarouselTimer = setInterval(() => {
      if (document.hidden || knowledgeHistoryOpen || activeApp !== 'knowledge') return;
      stepKnowledgeEntry(1);
    }, prefs.carouselSeconds * 1000);
  }
}

function knowledgeSelectionKey(){return `classnote.display-os.reading-entry.${terminalId}`;}
function knowledgePositionKey(entry){return `classnote.display-os.reading-position.${terminalId}.${encodeURIComponent(String(entry.id))}`;}
function saveKnowledgeSelection(entryId){try{if(entryId)localStorage.setItem(knowledgeSelectionKey(),String(entryId));else localStorage.removeItem(knowledgeSelectionKey());}catch{}}
function restoreKnowledgePosition(){}
function persistKnowledgePosition(){}
function stepKnowledgeEntry(delta){
  if (delta > 0 && knowledgePageIndex < knowledgePages.length - 1) {
    knowledgePageIndex++;
    knowledgeAnchorBlock = knowledgePages[knowledgePageIndex]?.start || 0;
    const selected = entries.find(item => String(item.id) === String(selectedEntryId));
    if (selected) applyKnowledgeSemanticPagination(selected);
    return;
  }
  if (delta < 0 && knowledgePageIndex > 0) {
    knowledgePageIndex--;
    knowledgeAnchorBlock = knowledgePages[knowledgePageIndex]?.start || 0;
    const selected = entries.find(item => String(item.id) === String(selectedEntryId));
    if (selected) applyKnowledgeSemanticPagination(selected);
    return;
  }
  if(entries.length<2)return;
  const index=entries.findIndex(item=>String(item.id)===String(selectedEntryId));
  selectedEntryId=entries[(index<0?0:(index+delta+entries.length)%entries.length)].id;
  knowledgePageIndex = 0;
  knowledgeAnchorBlock = 0;
  saveKnowledgeSelection(selectedEntryId);
  renderKnowledge();
}

function renderOverviewModuleCard(mod, model, span) {
  const data = model.data[mod.id];
  if (mod.id === 'clock') {
    const dateLine = [data.dateText, data.weekdayText, data.className].filter(Boolean).join(' · ');
    return `<article class="dos-overview-card dos-overview-card--clock" style="--ov-span:${span}"><time class="dos-overview-clock-time" data-overview-clock-time>${escapeHtml(data.timeText)}</time><div class="dos-overview-clock-meta" data-overview-clock-date>${escapeHtml(dateLine)}</div></article>`;
  }
  if (mod.id === 'course') {
    const lc = data.lifecycle;
    const cur = lc.current?.course;
    const nxt = lc.next?.course;
    const mainCourse = cur || nxt;
    const badge = cur ? '正在上课' : nxt ? '即将上课' : lc.state === 'finished' ? '今日已结束' : '今日无课';
    const sub = cur ? `${cur.start_time}–${cur.end_time} · 剩余 ${formatCourseDuration(lc.remainingSeconds)}` : nxt ? `${nxt.start_time}–${nxt.end_time} · ${Math.ceil(lc.next.secondsUntil / 60)} 分钟后开始` : (lc.totalCount ? `已完成 ${lc.completedCount} / ${lc.totalCount} 节` : '今天没有课程安排');
    return `<article class="dos-overview-card" data-clickable="true" data-open-app="courses" data-empty="${!data.hasContent}" style="--ov-span:${span}"><div class="dos-overview-card-head"><h2>课程安排</h2><span class="dos-overview-badge">${badge}</span></div>${mainCourse ? `<h3 class="dos-overview-course-title">${escapeHtml(mainCourse.title)}</h3><div class="dos-overview-course-time">${escapeHtml(sub)}</div>${cur ? `<div class="dos-overview-progress"><i style="--ov-progress:${Math.round(lc.progress * 100)}%"></i></div>` : ''}` : `<p class="dos-overview-empty">${escapeHtml(sub)}</p>`}</article>`;
  }
  if (mod.id === 'knowledge') {
    const entry = data.entry;
    const excerpt = entry ? stripMarkdownPreview(entry.content) : '';
    return `<article class="dos-overview-card" ${entry ? `data-clickable="true" data-overview-open-entry="${escapeHtml(entry.id)}"` : ''} data-empty="${!data.hasContent}" style="--ov-span:${span}"><div class="dos-overview-card-head"><h2>${data.isToday ? '今日知识' : '最新知识'}</h2>${entry ? `<span class="dos-overview-badge">${escapeHtml(dateString(entry.date))}</span>` : ''}</div>${entry ? `<h3 class="dos-overview-knowledge-title">${escapeHtml(entry.title || '未命名知识点')}</h3><p class="dos-overview-knowledge-excerpt">${escapeHtml(excerpt || '暂无正文摘要')}</p>` : `<p class="dos-overview-empty">当前班级还没有正式知识记录。</p>`}</article>`;
  }
  if (mod.id === 'tasks') {
    return `<article class="dos-overview-card" data-empty="${!data.hasContent}" style="--ov-span:${span}"><div class="dos-overview-card-head"><h2>学习任务</h2>${data.totalCount ? `<span class="dos-overview-badge">${data.totalCount} 项</span>` : ''}</div>${data.items.length ? `<ul class="dos-overview-list">${data.items.map(t => `<li><strong>${escapeHtml(t.title || '未命名任务')}</strong>${t.due_date ? `<small>${escapeHtml(dateString(t.due_date))}</small>` : ''}</li>`).join('')}</ul>` : `<p class="dos-overview-empty">当前没有待展示任务。</p>`}</article>`;
  }
  if (mod.id === 'announcement') {
    const item = data.item;
    return `<article class="dos-overview-card" ${item ? 'data-clickable="true" data-open-app="announcements"' : ''} data-empty="${!data.hasContent}" style="--ov-span:${span}"><div class="dos-overview-card-head"><h2>班级公告</h2>${item?.category ? `<span class="dos-overview-badge">${escapeHtml(item.category)}</span>` : ''}</div>${item ? `<h3 class="dos-overview-knowledge-title">${escapeHtml(item.title || '班级公告')}</h3><p class="dos-overview-knowledge-excerpt">${escapeHtml(item.content || '')}</p>` : `<p class="dos-overview-empty">当前没有正在展示的公告。</p>`}</article>`;
  }
  return '';
}

function renderInformation() {
  const state = currentState || {};
  const savedLayout = state.information_layout;
  if (savedLayout?.preset === 'custom' && Array.isArray(savedLayout.widgets) && savedLayout.widgets.length) {
    const widgets = savedLayout.widgets.filter(widget => widget?.visible !== false);
    primarySurface.innerHTML = `<section class="dos-app-view dos-information-app"><div class="dos-information-canvas" id="dos-information-canvas" data-layout="custom" style="border:0;background:transparent" aria-label="综合信息布局"></div></section>`;
    finishPrimaryRender();
    const canvas = $('#dos-information-canvas');
    for (const widget of widgets) canvas.append(renderInformationWidget(widget, state));
    lastInformationCourseMinute = -1;
    renderedInformationSignature = informationSignature(state);
    return;
  }

  const overviewConfig = readOverviewPreferences();
  const model = buildOverviewModel({ state, entries, overviewConfig, now: new Date() });
  let gridHtml = '';
  if (model.preset === 'clock-focused') {
    const clockMod = model.visibleModules.find(m => m.id === 'clock');
    const courseMod = model.visibleModules.find(m => m.id === 'course');
    const sideMods = model.visibleModules.filter(m => !['clock', 'course'].includes(m.id));
    gridHtml = `<div class="dos-overview-grid" data-preset="clock-focused">
      <div class="dos-overview-clock-column">${clockMod ? renderOverviewModuleCard(clockMod, model, 12) : ''}${courseMod ? renderOverviewModuleCard(courseMod, model, 12) : ''}</div>
      <div class="dos-overview-side-column">${sideMods.map(m => renderOverviewModuleCard(m, model, 12)).join('')}</div>
    </div>`;
  } else {
    gridHtml = `<div class="dos-overview-grid" data-preset="${model.preset}">${model.visibleModules.map(m => renderOverviewModuleCard(m, model, model.spans[m.id] || 6)).join('')}</div>`;
  }
  primarySurface.innerHTML = `<section class="dos-app-view dos-information-app">${gridHtml}</section>`;
  finishPrimaryRender();
  lastInformationCourseMinute = -1;
  renderedInformationSignature = informationSignature(state);
}

function informationSignature(state=currentState||{}) {
  return JSON.stringify([state.information_layout||null,state.display_os?.settings?.overview||null,state.courses||[],state.week_courses||[],state.tasks||[],state.announcement||null,state.weather||null,state.class_info?.name||'',entriesRevision,knowledgeStatus]);
}
function renderInformationWidget(widget,state=currentState||{}) {
  const model = informationWidgetsRuntime.informationWidgetModel(widget,{state,entries,now:new Date(),knowledgeStatus});
  const node=document.createElement('article');
  node.className=`dos-information-widget dos-information-widget--${escapeHtml(model.type)}`;
  node.dataset.widgetId=String(widget.id||'');node.dataset.widgetType=model.type;
  Object.assign(node.style,informationWidgetsRuntime.informationWidgetGeometry(widget));
  const style=widget.style_config||{};
  if(style.show_background===false)node.dataset.transparent='true';
  if(/^#[0-9A-F]{6}$/i.test(style.background||''))node.style.backgroundColor=style.background;
  if(/^#[0-9A-F]{6}$/i.test(style.color||''))node.style.color=style.color;
  if(Number.isFinite(Number(style.font_size)))node.style.setProperty('--dos-widget-font-size',`${Math.max(12,Math.min(96,Number(style.font_size)))}px`);
  if(['left','center','right'].includes(style.align))node.style.textAlign=style.align;
  if(model.title){const heading=document.createElement('h2');heading.className='dos-information-widget-title';heading.textContent=model.title;node.append(heading);}
  const body=document.createElement('div');body.className='dos-information-widget-body';body.dataset.widgetBody='true';node.append(body);
  renderInformationWidgetBody(body,model,widget);
  return node;
}
function renderInformationWidgetBody(body,model,widget) {
  body.replaceChildren();
  const text=(tag,value,className='')=>{const el=document.createElement(tag);el.textContent=String(value??'');if(className)el.className=className;body.append(el);return el;};
  if(model.kind==='text'||model.kind==='countdown') {
    const value=text(model.kind==='countdown'?'strong':'span',model.value,model.kind==='countdown'?'dos-information-countdown':'dos-information-value');
    if(model.live)value.dataset.widgetLive=model.live;
    return;
  }
  if(model.kind==='tasks') {
    if(!model.items.length){text('p',model.empty,'dos-information-empty-copy');return;}
    const list=document.createElement('ul');list.className='dos-information-task-list';
    for(const item of model.items){const row=document.createElement('li');const title=document.createElement('strong');title.textContent=item.title||'未命名任务';row.append(title);const meta=[item.subject,item.due_date].filter(Boolean).join(' · ');if(meta){const detail=document.createElement('small');detail.textContent=meta;row.append(detail);}list.append(row);}
    body.append(list);return;
  }
  if(model.kind==='announcement') {
    if(!model.item){text('p',model.empty,'dos-information-empty-copy');return;}
    if(model.item.category)text('small',model.item.category,'dos-information-kicker');
    text('strong',model.item.title||'班级公告');
    const content=document.createElement('p');content.className='dos-information-copy';content.textContent=model.item.content||'';body.append(content);return;
  }
  if(model.kind==='knowledge') {
    if(!model.item){text('p',model.empty,'dos-information-empty-copy');return;}
    const item=model.item;const title=text('strong',item.title||'未命名知识点','dos-information-knowledge-title');
    title.dataset.knowledgeDate=String(item.date||'');
    const date=text('small',dateString(item.date),'dos-information-kicker');
    const content=document.createElement('div');content.className='dos-information-markdown';
    if(typeof window.createClassNoteMarkdown==='function')content.innerHTML=window.createClassNoteMarkdown().render(String(item.content||''));
    else content.textContent=item.content||'';
    body.append(date,content);return;
  }
  if(model.kind==='selected-course') {
    if(!model.course){text('p',model.empty,'dos-information-empty-copy');return;}
    text('small',model.label,'dos-information-kicker');text('strong',model.course.title||'未命名课程');text('time',`${model.course.start_time||''}–${model.course.end_time||''}`,'dos-information-kicker');
    return;
  }
  if(model.kind==='timeline') {
    if(!model.courses.length){text('p',model.empty,'dos-information-empty-copy');return;}
    const list=document.createElement('ul');list.className='dos-information-course-list';
    for(const item of model.courses){const row=document.createElement('li');row.dataset.state=item.id===model.currentId?'current':item.id===model.nextId?'next':timeMinutesForWidget(item.end_time)<=model.minute?'past':'upcoming';const time=document.createElement('time');time.textContent=`${item.start_time}–${item.end_time}`;const title=document.createElement('strong');title.textContent=item.title||'未命名课程';row.append(time,title);list.append(row);}body.append(list);return;
  }
  if(model.kind==='week') {
    const activeDays=model.days.filter(day=>day.courses.length);
    if(!activeDays.length){text('p','尚未配置课程表。','dos-information-empty-copy');return;}
    for(const day of activeDays){const section=document.createElement('section');section.className='dos-information-weekday';textInto(section,'h3',`周${['','一','二','三','四','五','六','日'][day.weekday]}`);for(const course of day.courses){const row=document.createElement('p');row.textContent=`${course.start_time}–${course.end_time}  ${course.title}`;section.append(row);}body.append(section);}return;
  }
  if(model.kind==='image') {
    if(!model.url){text('p',model.empty,'dos-information-empty-copy');return;}
    const image=document.createElement('img');image.src=model.url;image.alt=model.title||'班级图片';image.loading='lazy';image.addEventListener('error',()=>{body.replaceChildren(Object.assign(document.createElement('p'),{className:'dos-information-empty-copy',textContent:'图片资源暂时无法读取。'}));},{once:true});body.append(image);return;
  }
  if(model.kind==='qr') {
    if(!model.value){text('p','尚未设置二维码内容。','dos-information-empty-copy');return;}
    try{const qr=qrcodeRuntime(0,'M');qr.addData(model.value);qr.make();const image=document.createElement('img');image.className='dos-information-qr';image.alt=model.title||'二维码';image.src=qr.createDataURL(4,8);body.append(image);}catch{text('p','二维码内容暂时无法生成。','dos-information-empty-copy');}return;
  }
  if(model.kind==='weather') {
    if(!model.weather){text('p',model.empty,'dos-information-empty-copy');return;}
    text('strong',`${model.weather.temperature}°`,'dos-information-weather-value');
    text('small',`湿度 ${model.weather.humidity}% · ${dateString(model.weather.updated_at)}`,'dos-information-kicker');return;
  }
  text('p',model.empty||'暂无内容。','dos-information-empty-copy');
}
function textInto(parent,tag,value){const node=document.createElement(tag);node.textContent=String(value??'');parent.append(node);return node;}
function timeMinutesForWidget(value){const match=String(value||'').match(/^(\d{1,2}):(\d{2})$/);return match?Number(match[1])*60+Number(match[2]):-1;}
function updateInformationLiveValues(){
  if(activeApp!=='information')return;
  const now=new Date();
  const clockNode=$('[data-overview-clock-time]',primarySurface);
  if(clockNode){
    const model=buildOverviewModel({state:currentState||{},entries,overviewConfig:readOverviewPreferences(),now});
    const cd=model.data.clock;
    if(clockNode.textContent!==cd.timeText)clockNode.textContent=cd.timeText;
    const dateNode=$('[data-overview-clock-date]',primarySurface);
    const dateLine=[cd.dateText,cd.weekdayText,cd.className].filter(Boolean).join(' · ');
    if(dateNode&&dateNode.textContent!==dateLine)dateNode.textContent=dateLine;
    return;
  }
  for(const value of $('#dos-information-canvas')?.querySelectorAll('[data-widget-live]')||[]){
    const widget=value.closest('[data-widget-id]');if(!widget)continue;
    const data=(currentState?.information_layout?.widgets||informationWidgetsRuntime.defaultInformationWidgets()).find(item=>String(item.id||'')===widget.dataset.widgetId);
    if(!data)continue;
    const model=informationWidgetsRuntime.informationWidgetModel(data,{state:currentState||{},entries,now,knowledgeStatus});
    if(model.live==='clock'||model.live==='date'||model.live==='countdown')value.textContent=model.value;
  }
}

function courseStateLabel(state){return ({'no-classes':'今日无课','before-class':'尚未开始','starting-soon':'即将上课','in-class':'正在上课','ending-soon':'即将下课','break':'课间休息','finished':'今日已结束'})[state]||'课程状态暂不可用';}
function storeCourseView(value){
  if(!['today','timeline','focus','week','next'].includes(value))return false;
  courseView=value;try{localStorage.setItem(`classnote.display-os.course-view.v2.${terminalId}`,value);}catch{}
  return true;
}
function courseRowMarkup(item,index,{timeline=false}={}){
  const course=item.course||item,key=item.key||courseKey(course,index),state=item.state||'upcoming';
  return `<article class="dos-course-row${timeline?' dos-course-row--timeline':''}" data-course-key="${escapeHtml(key)}" data-state="${state}"><div class="dos-course-index">${String(index+1).padStart(2,'0')}</div><div class="dos-course-main"><h2>${escapeHtml(course.title||'未命名课程')}</h2>${course.notes?`<p>${escapeHtml(course.notes)}</p>`:''}${timeline?`<small>${state==='current'?'正在上课':state==='past'?'已结束':'待上课'}</small>`:''}</div><time>${escapeHtml(course.start_time||'')}–${escapeHtml(course.end_time||'')}</time></article>`;
}
function renderCourseRows(items,{timeline=false}={}){
  if(!items.length)return '';
  let previousEnd=-1,markup='';
  items.forEach((item,index)=>{
    if(timeline&&previousEnd>=0){
      const start=Number(item.start),gap=Number(item.start)-previousEnd;
      if(Number.isFinite(start)&&gap>0){const label=gap>=3600?'午休':gap>=1800?'大课间':'课间休息';markup+=`<div class="dos-course-break" data-break-seconds="${gap}"><span></span><strong>${label}</strong><time>${Math.floor(gap/60)} 分钟</time></div>`;}
    }
    markup+=courseRowMarkup(item,index,{timeline});previousEnd=Number(item.end)||previousEnd;
  });
  return markup;
}
function renderCourses(){
  const weekdays=['星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
  const now=new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0));
  const snapshot=deriveCourseLifecycle(currentState||{},now);
  const week=Array.isArray(currentState?.week_courses)?[...currentState.week_courses]:[];
  const serverView=currentState?.display_os?.settings?.course_default_view;
  const validView=['today','timeline','focus','week','next'].includes(courseView)?courseView:(['today','timeline','focus','week','next'].includes(serverView)?serverView:'today');
  courseView=validView;
  const ordered=week.sort((a,b)=>String(a.start_time||'').localeCompare(String(b.start_time||''))||String(a.end_time||'').localeCompare(String(b.end_time||''))||Number(a.weekday)-Number(b.weekday));
  const today=snapshot.weekday;
  let content='';
  if(validView==='week'){
    const slotMap=new Map();
    for(const item of ordered){const key=`${item.start_time||''}|${item.end_time||''}`;if(!slotMap.has(key))slotMap.set(key,{start:item.start_time||'',end:item.end_time||'',items:new Map()});const slot=slotMap.get(key),day=Number(item.weekday);if(!slot.items.has(day))slot.items.set(day,[]);slot.items.get(day).push(item);}
    const slots=[...slotMap.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
    const todayKeys=new Set(snapshot.courses.map(item=>item.key));
    content=`<div class="dos-course-day-heading"><span>完整周课程表</span><small>${weekdays[today-1]||''}</small></div><div class="dos-course-week-scroll" role="region" aria-label="完整周课程表，可横向滚动" tabindex="0"><table class="dos-course-week-grid"><thead><tr><th scope="col">时间</th>${weekdays.map((label,index)=>`<th scope="col" aria-current="${index+1===today?'date':'false'}"><span>${label}</span>${index+1===today?'<small>今天</small>':''}</th>`).join('')}</tr></thead><tbody>${slots.map(slot=>`<tr><th scope="row"><span>${escapeHtml(slot.start||'—')}</span><small>${escapeHtml(slot.end||'')}</small></th>${weekdays.map((_,index)=>{const day=index+1,items=slot.items.get(day)||[];return `<td data-today="${day===today}">${items.map((item,index)=>{const key=courseKey(item,index),active=todayKeys.has(key)&&snapshot.courses.find(row=>row.key===key)?.state==='current';return `<article class="dos-course-cell" data-current="${active}" data-course-key="${escapeHtml(key)}"><strong>${escapeHtml(item.title||'未命名课程')}</strong>${item.notes?`<small>${escapeHtml(item.notes)}</small>`:''}</article>`;}).join('')}</td>`;}).join('')}</tr>`).join('')}</tbody></table>${slots.length?'':'<div class="dos-course-week-empty">本周还没有课程安排。</div>'}</div>`;
  }else if(validView==='next'){
    const day=snapshot.nextTeachingDay,dayCourses=day?.courses||[];
    content=`<div class="dos-course-day-heading">${day?`下一教学日 · ${weekdays[day.weekday-1]}`:'没有后续课程安排'}${day?`<small>${dayCourses.length} 节课程</small>`:''}</div><div class="dos-course-list">${day?dayCourses.map((item,index)=>courseRowMarkup(item,index)).join(''):'<div class="dos-course-week-empty">当前周课表中没有后续教学日课程。</div>'}</div>`;
  }else{
    const rowsMarkup=validView==='today'?renderCourseRows(snapshot.courses):validView==='timeline'?renderCourseRows(snapshot.courses,{timeline:true}):'';
    const list=rowsMarkup?`<div class="dos-course-list${validView==='timeline'?' dos-course-timeline':''}" data-course-list>${rowsMarkup}</div>`:'';
    const mainIsNext=!snapshot.current&&Boolean(snapshot.next);
    const followUpCourse=mainIsNext?snapshot.courses.find(item=>item.start>snapshot.next.start)?.course:snapshot.next?.course;
    const heroTitle=snapshot.current?.course.title||snapshot.next?.course.title||(snapshot.state==='no-classes'?'今天没有课程安排':snapshot.state==='finished'?'今日课程已全部完成':snapshot.state==='unknown'?'课程数据暂不可用':'课间休息');
    const currentTime=snapshot.current?`${snapshot.current.course.start_time}–${snapshot.current.course.end_time}`:snapshot.next?`${snapshot.next.course.start_time} 开始`:'';
    const nextLabel=followUpCourse?`${followUpCourse.title} · ${followUpCourse.start_time}`:snapshot.state==='no-classes'?'无待上课程':snapshot.state==='finished'?'今日无后续课程':'本节后今日无其他课程';
    const progress=snapshot.current?snapshot.current.progress:snapshot.state==='finished'?1:0;
    const countdown=snapshot.current||snapshot.next?snapshot.remainingSeconds:0;
    const countdownLabel=snapshot.current?'剩余时间':snapshot.next?'距离开始':'课时计时';
    content=`<section class="dos-course-dashboard" data-course-state="${snapshot.state}" data-course-view="${validView}"><div class="dos-course-dashboard-main"><div class="dos-course-status"><span data-course-state-label>${courseStateLabel(snapshot.state)}</span><time>${escapeHtml(dateString(snapshot.date))} · ${weekdays[today-1]||''}</time></div><p class="dos-course-current-label">${snapshot.current?'当前课程':snapshot.next?'下一节课程':snapshot.state==='break'?'当前时段':'课程安排'}</p><h1 data-course-title>${escapeHtml(heroTitle)}</h1><div class="dos-course-current-time" data-course-time>${escapeHtml(currentTime)}</div><div class="dos-course-countdown"><time data-course-countdown>${formatCourseDuration(countdown)}</time><span>${countdownLabel}</span></div><div class="dos-course-progress"><i data-course-progress style="--course-progress:${Math.round(progress*100)}%"></i></div><div class="dos-course-metrics"><div><strong data-course-duration>${formatCourseDuration(snapshot.current?.duration||snapshot.next?.duration||0)}</strong><small>本节时长</small></div><div><strong data-course-elapsed>${formatCourseDuration(snapshot.current?.elapsedSeconds||0)}</strong><small>已上课</small></div><div><strong data-course-remaining>${formatCourseDuration(countdown)}</strong><small>剩余</small></div></div></div><aside class="dos-course-dashboard-aside"><div class="dos-course-next-card"><small>课程进度</small><strong><span data-course-completed>${snapshot.completedCount}</span> / <span data-course-total>${snapshot.totalCount}</span></strong><span>已完成课程</span></div><div class="dos-course-next-card" data-course-next-card><small>后续安排</small><strong data-course-next-title>${escapeHtml(nextLabel)}</strong><span>${followUpCourse&&!mainIsNext&&snapshot.next?`还有 ${Math.ceil(snapshot.next.secondsUntil/60)} 分钟开始`:''}</span></div></aside></section>${list}`;
  }
  primarySurface.innerHTML=`<section class="dos-app-view dos-courses-app"><div class="dos-course-content" data-course-view-content="${validView}">${content}</div></section>`;
  finishPrimaryRender();
  updateCourseDashboard(snapshot);
}
function updateCourseDashboard(snapshot=deriveCourseLifecycle(currentState||{},new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0)))){
  if(activeApp!=='courses'&&activeApp!=='home'&&activeApp!=='clock'&&activeApp!=='information')return;
  const dashboard=$('.dos-course-dashboard',primarySurface);
  if(dashboard){
    const course=snapshot.current?.course,next=snapshot.next?.course;
    const mainIsNext=!snapshot.current&&Boolean(snapshot.next);
    const followUpCourse=mainIsNext?snapshot.courses.find(item=>item.start>snapshot.next.start)?.course:next;
    dashboard.dataset.courseState=snapshot.state;
    $('[data-course-state-label]',dashboard).textContent=courseStateLabel(snapshot.state);
    $('[data-course-title]',dashboard).textContent=course?.title||next?.title||(snapshot.state==='no-classes'?'今天没有课程安排':snapshot.state==='finished'?'今日课程已全部完成':'课间休息');
    $('[data-course-time]',dashboard).textContent=snapshot.current?`${course.start_time}–${course.end_time}`:next?`${next.start_time} 开始`:'';
    const countdown=snapshot.current||snapshot.next?snapshot.remainingSeconds:0;
    $('[data-course-countdown]',dashboard).textContent=formatCourseDuration(countdown);
    $('[data-course-duration]',dashboard).textContent=formatCourseDuration(snapshot.current?.duration||snapshot.next?.duration||0);
    $('[data-course-elapsed]',dashboard).textContent=formatCourseDuration(snapshot.current?.elapsedSeconds||0);
    $('[data-course-remaining]',dashboard).textContent=formatCourseDuration(countdown);
    $('[data-course-completed]',dashboard).textContent=String(snapshot.completedCount);
    $('[data-course-total]',dashboard).textContent=String(snapshot.totalCount);
    const progress=snapshot.current?snapshot.current.progress:snapshot.state==='finished'?1:0;
    $('[data-course-progress]',dashboard)?.style.setProperty('--course-progress',`${Math.round(progress*100)}%`);
    const nextTitle=$('[data-course-next-title]',dashboard);
    if(nextTitle)nextTitle.textContent=followUpCourse?`${followUpCourse.title} · ${followUpCourse.start_time}`:snapshot.state==='no-classes'?'无待上课程':snapshot.state==='finished'?'今日无后续课程':'本节后今日无其他课程';
  }
  for(const item of snapshot.courses||[]){for(const node of primarySurface.querySelectorAll('[data-course-key]'))if(node.dataset.courseKey===item.key){node.dataset.state=item.state;node.dataset.current=String(item.state==='current');}}
}
function playCourseAlertSound(){
  if(!readCourseAlertPreferences().sound)return;
  try{
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;
    const context=new AudioContextClass(),oscillator=context.createOscillator(),gain=context.createGain();
    oscillator.type='sine';oscillator.frequency.value=740;gain.gain.setValueAtTime(.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(.12,context.currentTime+.025);gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.32);oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+.34);oscillator.onended=()=>void context.close();
  }catch{}
}
function showCourseLifecycleEvent(event){
  if(!courseNoticeRoot)return;
  if(!['starting-soon','started','ending-soon','ended','day-finished'].includes(event.kind))return;
  if(courseNoticeQueue.some(item=>item.id===event.id)||[...courseNoticeRoot.querySelectorAll('[data-event-id]')].some(node=>node.dataset.eventId===event.id))return;
  courseNoticeQueue.push(event);
  presentCourseLifecycleNotice();
}
function presentCourseLifecycleNotice(){
  if(!courseNoticeRoot||courseNoticeRoot.dataset.visible==='true'||!courseNoticeQueue.length)return;
  const event=courseNoticeQueue.shift(),title=event.course?.title||'课程';
  const message=({'starting-soon':`即将上课 · ${title} · ${event.course?.start_time||''} 开始`,started:`上课啦 · ${title}`,'ending-soon':`即将下课 · ${title}`,ended:`下课啦 · ${title} · 课间休息`,'day-finished':'今日课程已结束'})[event.kind];
  if(!message){presentCourseLifecycleNotice();return;}
  courseNoticeRoot.innerHTML=`<div class="dos-course-notice" data-event-id="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="dos-live-indicator" aria-hidden="true"></span><strong>${escapeHtml(message)}</strong><span>${escapeHtml(event.course?.start_time&&event.course?.end_time?`${event.course.start_time}–${event.course.end_time}`:'')}</span></div>`;
  courseNoticeRoot.dataset.visible='true';
  layoutCoordinator.schedule();
  playCourseAlertSound();
  clearTimeout(courseNoticeTimer);
  courseNoticeTimer=setTimeout(()=>{
    courseNoticeRoot.dataset.visible='false';
    setTimeout(()=>{courseNoticeRoot.innerHTML='';delete courseNoticeRoot.dataset.visible;layoutCoordinator.schedule();presentCourseLifecycleNotice();},240);
  },5500);
}
function syncCourseLifecycle(){
  if(!currentState)return;
  const now=new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0));
  const {snapshot,events}=courseLifecycle.tick(currentState,now,readCourseAlertPreferences());
  updateCourseDashboard(snapshot);
  for(const event of events)showCourseLifecycleEvent(event);
}
function clockPreviewMarkup(){return `<div class="dos-clock-analog" aria-hidden="true"><i class="dos-clock-hand dos-clock-hand--hour" id="dos-clock-hour-hand"></i><i class="dos-clock-hand dos-clock-hand--minute" id="dos-clock-minute-hand"></i><i class="dos-clock-hand dos-clock-hand--second" id="dos-clock-second-hand"></i><i class="dos-clock-pivot"></i><span>12</span><span>3</span><span>6</span><span>9</span></div><div class="dos-clock-readout"><div id="dos-clock-date" class="dos-clock-date"></div><div id="dos-clock-value" class="dos-clock-value" aria-live="off"></div><div id="dos-clock-next-course" class="dos-clock-detail" hidden></div><div id="dos-clock-announcement" class="dos-clock-detail" hidden></div><div id="dos-clock-countdown" class="dos-clock-detail" hidden></div></div>`;}
function renderClock(){
  clockEditorOpen=false;
  primarySurface.innerHTML=`<section class="dos-app-view dos-clock-studio" data-editor-open="false"><div class="dos-clock-studio-grid"><div class="dos-clock-preview" id="dos-clock-preview" aria-label="桌面时钟">${clockPreviewMarkup()}</div></div></section>`;
  finishPrimaryRender();applyClockPreferences();updateClock();
}
function renderClockSettingsPage(){
  primarySurface.innerHTML=`<section class="dos-app-view dos-settings-app dos-clock-settings-page"><header class="dos-app-heading"><div><h1>桌面时钟设置</h1><p>样式、布局、壁纸与日期显示</p></div><button class="dos-clock-settings-back" type="button" data-action="settings-clock-back">${icon('arrow-left')}返回设置</button></header><div class="dos-clock-settings-grid"><div class="dos-clock-preview" id="dos-clock-preview" aria-label="时钟设置预览">${clockPreviewMarkup()}</div><section class="dos-clock-editor" id="dos-clock-editor" aria-label="时钟设置"><div class="dos-clock-tabs" role="tablist" aria-label="时钟设置分类">${clockStudioRuntime.CLOCK_TABS.map(([id,label])=>`<button role="tab" id="dos-clock-tab-${id}" aria-selected="${clockEditorTab===id}" data-action="clock-tab" data-tab="${id}">${label}</button>`).join('')}</div><div class="dos-clock-editor-panel" id="dos-clock-editor-panel" role="tabpanel" aria-labelledby="dos-clock-tab-${clockEditorTab}"></div></section></div></section>`;
  finishPrimaryRender();renderClockEditor();applyClockPreferences();updateClock();
}
function readClockPreferences(){if(clockPreferences)return clockPreferences;let saved={};try{saved=JSON.parse(localStorage.getItem(`classnote.display-os.clock.${terminalId}`)||'{}')||{};}catch{}const layouts=Array.isArray(saved.layouts)?saved.layouts.slice(0,20).filter(item=>item&&typeof item==='object'&&typeof item.id==='string').map(item=>({id:item.id.slice(0,80),name:String(item.name||'时钟布局').slice(0,32),settings:clockStudioRuntime.normalizeClockPreferences(item.settings)})):[];clockPreferences={...clockStudioRuntime.normalizeClockPreferences(saved),activeLayoutId:layouts.some(item=>item.id===saved.activeLayoutId)?saved.activeLayoutId:'',layouts};return clockPreferences;}
function clockPreferenceSnapshot(){const prefs=readClockPreferences();return clockStudioRuntime.normalizeClockPreferences(prefs);}
function saveClockPreferences(){const prefs=readClockPreferences();if(prefs.activeLayoutId){const active=prefs.layouts.find(item=>item.id===prefs.activeLayoutId);if(active)active.settings=clockPreferenceSnapshot();}try{localStorage.setItem(`classnote.display-os.clock.${terminalId}`,JSON.stringify({...clockPreferenceSnapshot(),activeLayoutId:prefs.activeLayoutId,layouts:prefs.layouts}));return true;}catch{return false;}}
function renderClockEditor(){const host=$('#dos-clock-editor-panel');if(!host)return;const prefs=readClockPreferences(),layouts=prefs.layouts,selected=layouts.find(item=>item.id===prefs.activeLayoutId);document.querySelectorAll('.dos-clock-tabs [data-tab]').forEach(button=>button.setAttribute('aria-selected',String(button.dataset.tab===clockEditorTab)));host.setAttribute('aria-labelledby',`dos-clock-tab-${clockEditorTab}`);const selectedButtons=(items,key,active)=>items.map(([id,label])=>`<button class="dos-clock-choice" data-action="${key}" data-value="${id}" aria-pressed="${active===id}">${label}</button>`).join('');
  if(clockEditorTab==='style')host.innerHTML=`<div class="dos-clock-choice-grid">${selectedButtons(clockStudioRuntime.CLOCK_STYLES,'clock-style',prefs.style)}</div>`;
  else if(clockEditorTab==='background')host.innerHTML=`<div class="dos-clock-choice-grid">${selectedButtons([['light','浅色'],['dark','深色'],['warm','暖白'],['blue','浅蓝'],['green','柔绿'],['wallpaper','自定义壁纸']],'clock-background',prefs.background)}</div><div class="dos-clock-wallpaper-actions"><button class="dos-clock-choice" data-action="clock-wallpaper-open">选择本地图片</button><button class="dos-clock-choice" data-action="clock-wallpaper-clear" ${prefs.wallpaper?'':'disabled'}>移除壁纸</button><small>仅保存在当前教室终端，本地图片上限 2 MB。</small><input hidden type="file" accept="image/png,image/jpeg,image/webp" data-clock-wallpaper-file></div>`;
  else if(clockEditorTab==='layout')host.innerHTML=`<div class="dos-clock-range-row"><label for="dos-clock-size">数字字号</label><input id="dos-clock-size" type="range" min="72" max="240" step="2" value="${prefs.size}" data-clock-setting="size"><output>${prefs.size}px</output></div><div class="dos-clock-range-row"><label for="dos-clock-weight">字重</label><input id="dos-clock-weight" type="range" min="200" max="700" step="100" value="${prefs.weight}" data-clock-setting="weight"><output>${prefs.weight}</output></div><div class="dos-clock-range-row"><label for="dos-clock-spacing">字距</label><input id="dos-clock-spacing" type="range" min="-8" max="12" step="1" value="${prefs.spacing}" data-clock-setting="spacing"><output>${prefs.spacing}px</output></div><div class="dos-clock-choice-grid">${selectedButtons([['24','24 小时'],['12','12 小时']],'clock-hour-cycle',prefs.hourCycle)}</div><div class="dos-clock-layout-manager"><h3>保存的布局</h3>${layouts.length?layouts.map(item=>`<div class="dos-clock-layout-row"><button class="dos-clock-layout-name" data-action="clock-layout-select" data-id="${escapeHtml(item.id)}" aria-pressed="${selected?.id===item.id}">${escapeHtml(item.name)}</button><button data-action="clock-layout-copy" data-id="${escapeHtml(item.id)}" aria-label="复制 ${escapeHtml(item.name)}">${icon('copy')}</button><button data-action="clock-layout-delete" data-id="${escapeHtml(item.id)}" aria-label="删除 ${escapeHtml(item.name)}">${icon('trash-2')}</button></div>`).join(''):'<p>尚无保存布局。</p>'}<div class="dos-clock-layout-actions"><input type="text" maxlength="32" placeholder="布局名称" aria-label="布局名称" data-clock-layout-name value="${escapeHtml(selected?.name||'')}"><button data-action="clock-layout-save">${selected?'更新布局':'新建布局'}</button>${selected?'<button data-action="clock-layout-rename">重命名</button>':''}<button data-action="clock-layout-reset">恢复默认</button></div></div>`;
  else if(clockEditorTab==='effect')host.innerHTML=`<div class="dos-clock-choice-grid">${selectedButtons(clockStudioRuntime.CLOCK_EFFECTS,'clock-effect',prefs.effect)}</div><p class="dos-clock-help">切换样式与动画互相独立，效果按系统时间更新，不累计计时误差。</p>`;
  else host.innerHTML=`<div class="dos-clock-component-list">${[['showSeconds','显示秒数'],['showDate','显示日期'],['showWeekday','显示星期'],['showNextCourse','下一节课'],['showAnnouncement','班级公告'],['showCountdown','课堂计时']].map(([id,label])=>`<button class="dos-clock-toggle" data-action="clock-component" data-value="${id}" role="switch" aria-checked="${prefs[id]}"><span>${label}</span><i></i></button>`).join('')}</div>`;
}
function applyClockPreferences(){const prefs=readClockPreferences(),preview=$('#dos-clock-preview');if(!preview)return;preview.dataset.style=prefs.style;preview.dataset.effect=prefs.effect;preview.dataset.background=prefs.background;preview.style.setProperty('--clock-size',`${prefs.size}px`);preview.style.setProperty('--clock-weight',String(prefs.weight));preview.style.setProperty('--clock-spacing',`${prefs.spacing}px`);preview.style.backgroundImage=prefs.wallpaper&&prefs.background==='wallpaper'?`linear-gradient(rgba(0,0,0,.18),rgba(0,0,0,.32)),url("${prefs.wallpaper}")`:'';}
function updateClockHands(now){const timeZone=currentState?.settings?.time_zone||'Asia/Shanghai';let parts;try{parts=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone}).formatToParts(now);}catch{parts=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'UTC'}).formatToParts(now);}const v=Object.fromEntries(parts.filter(item=>item.type!=='literal').map(item=>[item.type,Number(item.value)])),s=v.second||0,m=v.minute||0,h=v.hour||0;$('#dos-clock-hour-hand')?.style.setProperty('--hand-angle',`${((h%12)+m/60)*30}deg`);$('#dos-clock-minute-hand')?.style.setProperty('--hand-angle',`${(m+s/60)*6}deg`);$('#dos-clock-second-hand')?.style.setProperty('--hand-angle',`${s*6}deg`);}
function updateClockDetails(prefs){const next=$('#dos-clock-next-course'),announcement=$('#dos-clock-announcement'),countdown=$('#dos-clock-countdown');if(next){const now=new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0)),schedule=deriveCourseLifecycle(currentState||{},now),course=schedule.next?.course;next.hidden=!prefs.showNextCourse||!course;next.textContent=course?`下一节 · ${course.title} · ${course.start_time}`:'';}if(announcement){const item=currentState?.announcement;announcement.hidden=!prefs.showAnnouncement||!item;announcement.textContent=item?`公告 · ${String(item.title||'班级公告')}`:'';}if(countdown){const settings=currentState?.settings||{},status=settings.countdown_status||settings.timer_status||'idle',value=informationWidgetsRuntime.informationWidgetModel({type:'countdown',title:'课堂计时'},{state:currentState||{},now:new Date(Date.now()+(Date.now()-serverClockSyncedAt<5*60_000?serverClockOffsetMs:0))}).value;countdown.hidden=!prefs.showCountdown||status==='idle';countdown.textContent=`课堂计时 · ${value}`;}}
function updateClock() {
  const time = $('#dos-topbar-time');
  if (time && !time.hidden) time.textContent = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(new Date());
  const value = $('#dos-clock-value'), date = $('#dos-clock-date'),preview=$('#dos-clock-preview');
  if(value&&date&&preview){const now=new Date(),prefs=readClockPreferences(),timeZone=currentState?.settings?.time_zone||'Asia/Shanghai',text=clockStudioRuntime.formatClockValue(now,timeZone,prefs),formattedDate=clockStudioRuntime.formatClockDate(now,timeZone,prefs);if(value.dataset.value!==text){value.dataset.value=text;value.replaceChildren(...[...text].map(char=>{const node=document.createElement('span');node.className=char===':'?'dos-clock-separator':'dos-clock-digit';node.textContent=char;return node;}));if(prefs.effect!=='none'){for(const effect of clockStudioRuntime.CLOCK_EFFECTS.map(([id])=>id))value.classList.remove(`dos-clock-effect-${effect}`);void value.offsetWidth;value.classList.add(`dos-clock-effect-${prefs.effect}`);}}date.textContent=formattedDate;date.hidden=!formattedDate;updateClockHands(now);updateClockDetails(prefs);}
  updateInformationLiveValues();
  renderLiveActivities();
}
function applyClockLayout(id){const prefs=readClockPreferences(),layout=prefs.layouts.find(item=>item.id===id);if(!layout)return;Object.assign(prefs,clockStudioRuntime.normalizeClockPreferences(layout.settings));prefs.activeLayoutId=layout.id;saveClockPreferences();renderClockEditor();applyClockPreferences();updateClock();setStatus(`已应用时钟布局“${layout.name}”。`,'info',1800);}
function handleClockEditorClick(event){const control=event.target.closest('button[data-action^="clock-"]');if(!control)return false;const action=control.dataset.action,prefs=readClockPreferences();if(action==='clock-editor-toggle'){clockEditorOpen=!clockEditorOpen;renderClock();requestAnimationFrame(()=>primarySurface.querySelector(clockEditorOpen?'.dos-clock-editor-close':'.dos-clock-editor-trigger')?.focus());return true;}if(action==='clock-tab'){clockEditorTab=control.dataset.tab;renderClockEditor();return true;}if(action==='clock-wallpaper-open'){$('[data-clock-wallpaper-file]')?.click();return true;}if(action==='clock-wallpaper-clear'){prefs.wallpaper='';if(prefs.background==='wallpaper')prefs.background='light';saveClockPreferences();applyClockPreferences();renderClockEditor();return true;}if(action==='clock-style'){if(clockStudioRuntime.CLOCK_STYLES.some(([id])=>id===control.dataset.value))prefs.style=control.dataset.value;}else if(action==='clock-effect'){if(clockStudioRuntime.CLOCK_EFFECTS.some(([id])=>id===control.dataset.value))prefs.effect=control.dataset.value;}else if(action==='clock-background'){prefs.background=control.dataset.value;if(prefs.background==='wallpaper'&&!prefs.wallpaper)setStatus('请选择一张本地图片作为壁纸。','info',2500);}else if(action==='clock-hour-cycle'){prefs.hourCycle=control.dataset.value==='12'?'12':'24';}else if(action==='clock-component'){const key=control.dataset.value;if(['showSeconds','showDate','showWeekday','showNextCourse','showAnnouncement','showCountdown'].includes(key))prefs[key]=!prefs[key];}else if(action==='clock-layout-select'){applyClockLayout(control.dataset.id);return true;}else if(action==='clock-layout-save'){const name=$('[data-clock-layout-name]')?.value.trim();if(!name){setStatus('请先填写布局名称。','error',2500);return true;}if(prefs.activeLayoutId){const current=prefs.layouts.find(item=>item.id===prefs.activeLayoutId);if(current){current.name=name.slice(0,32);current.settings=clockPreferenceSnapshot();}}else{if(prefs.layouts.length>=20){setStatus('最多保存 20 个时钟布局。','error',2500);return true;}const id=`clock_${crypto.randomUUID?.().replaceAll('-','')||Date.now()}`;prefs.layouts.push({id,name:name.slice(0,32),settings:clockPreferenceSnapshot()});prefs.activeLayoutId=id;}saveClockPreferences();renderClockEditor();setStatus('时钟布局已保存。','info',1800);return true;}else if(action==='clock-layout-copy'){const source=prefs.layouts.find(item=>item.id===control.dataset.id);if(!source)return true;if(prefs.layouts.length>=20){setStatus('最多保存 20 个时钟布局。','error',2500);return true;}const id=`clock_${crypto.randomUUID?.().replaceAll('-','')||Date.now()}`;prefs.layouts.push({id,name:`${source.name} 副本`.slice(0,32),settings:clockStudioRuntime.normalizeClockPreferences(source.settings)});applyClockLayout(id);return true;}else if(action==='clock-layout-rename'){const current=prefs.layouts.find(item=>item.id===prefs.activeLayoutId),name=$('[data-clock-layout-name]')?.value.trim();if(!current||!name){setStatus('先选择布局并填写新名称。','info',2200);return true;}current.name=name.slice(0,32);saveClockPreferences();renderClockEditor();return true;}else if(action==='clock-layout-delete'){const index=prefs.layouts.findIndex(item=>item.id===control.dataset.id);if(index<0)return true;const [removed]=prefs.layouts.splice(index,1);if(prefs.activeLayoutId===removed.id)prefs.activeLayoutId='';saveClockPreferences();renderClockEditor();setStatus('时钟布局已删除。','info',1800);return true;}else if(action==='clock-layout-reset'){const defaults=clockStudioRuntime.normalizeClockPreferences();for(const key of Object.keys(defaults))prefs[key]=defaults[key];prefs.activeLayoutId='';saveClockPreferences();renderClockEditor();applyClockPreferences();updateClock();return true;}else return false;saveClockPreferences();applyClockPreferences();updateClock();renderClockEditor();return true;}
workspace.addEventListener('change',event=>{if(!event.target.matches('[data-clock-wallpaper-file]'))return;const file=event.target.files?.[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){setStatus('壁纸仅支持 PNG、JPEG 或 WebP，且不超过 2 MB。','error',4500);event.target.value='';return;}const reader=new FileReader();reader.onerror=()=>setStatus('读取壁纸失败，请重试。','error',3500);reader.onload=()=>{const prefs=readClockPreferences();prefs.wallpaper=String(reader.result||'');prefs.background='wallpaper';if(!saveClockPreferences()){setStatus('壁纸无法保存在此终端的浏览器存储中。','error',4500);return;}applyClockPreferences();renderClockEditor();setStatus('本地壁纸已应用到时钟预览。','info',2000);};reader.readAsDataURL(file);});
function bindMediaPlayer(item){}
function selectorMediaRetry(video){if(!video)return;try{video.load();void video.play().catch(()=>setStatus('已重新加载媒体；浏览器阻止自动播放，请点按播放。','info',3500));}catch{setStatus('媒体重新加载失败。','error',3500);}renderLiveActivities();}
let dockMode = 'system'; // 'system' | 'context'
let dockContextHtml = '';
let dockIndicatorTimer = 0;
let dockIndicatorInitialized = false;
const screenSessionId = safeRandomId();
let screenFrameSeq = 0;

function setDockContext(html, { activate = true } = {}) {
  dockContextHtml = html || '';
  if (activate && dockContextHtml) dockMode = 'context';
  else if (!dockContextHtml) dockMode = 'system';
  renderDock();
}

const mediaController = new DisplayMediaController({
  host: primarySurface,
  icon,
  escapeHtml,
  useUnifiedDock: true,
  onContextDockUpdate: html => {
    dockContextHtml = html;
    if (activeApp === 'media' && dockMode !== 'system-manual') {
      dockMode = 'context';
    }
    renderDock();
  },
  getQueue: () => currentState?.media_queue || [],
  getClassId: () => currentState?.class_info?.id || 'default',
  getPreferences: readMediaPreferences,
  onStatus: setStatus
});
function renderMedia() {
  mediaController.mount();
  finishPrimaryRender();
}
function renderTimer() {
  const settings = currentState?.settings || {};
  const remaining = Math.max(0, Number(settings.countdown_remaining_seconds || 0));
  const total = Math.floor(remaining / 60).toString().padStart(2,'0') + ':' + (remaining % 60).toString().padStart(2,'0');
  const status = settings.timer_status || settings.countdown_status || 'idle';
  const title = settings.timer_title || settings.countdown_title || '课堂计时';
  primarySurface.innerHTML = `<section class="dos-app-view dos-timer-workspace"><div class="dos-surface dos-timer-view"><p>${escapeHtml(title)}</p><time>${escapeHtml(total)}</time><span>${status==='running'?'计时中':status==='paused'?'已暂停':status==='finished'?'已结束':'未开始'}</span><div class="dos-timer-actions"><button class="dos-action dos-action--primary" data-action="timer-${status==='running'?'pause':status==='paused'?'resume':'start'}">${status==='running'?'暂停':status==='paused'?'继续':'开始'}</button><button class="dos-action" data-action="timer-reset">重置</button></div></div></section>`;
  finishPrimaryRender();
}
function announcementContext(){return{activeApp,whiteboardActive:activeApp==='whiteboard',manualOverrideAt:announcementManualAt};}
function announcementItems(){
  if(Array.isArray(currentState?.announcements))return currentState.announcements;
  return currentState?.announcement?[currentState.announcement]:[];
}
function syncAnnouncements(){
  if(preview||embeddedApp||safeMode){if(announcementHost.innerHTML){announcementHost.innerHTML='';document.body.dataset.announcementMode='';}return;}
  const before=announcementCenter.snapshot();
  const after=announcementCenter.sync(announcementItems(),announcementContext());
  if(after.active?.id!==before.active?.id||after.active?.style!==before.active?.style)renderAnnouncementLayer(after);
  else if(after.active&&before.active&&after.active.startedAt!==before.active.startedAt)renderAnnouncementLayer(after);
}
function tickAnnouncements(){
  if(preview||embeddedApp||safeMode)return;
  const before=announcementCenter.snapshot();
  const after=announcementCenter.tick(announcementContext());
  const changed=after.active?.id!==before.active?.id||after.active?.style!==before.active?.style||after.active?.startedAt!==before.active?.startedAt;
  if(changed)renderAnnouncementLayer(after);
  const restore=announcementCenter.consumeRestore();
  if(restore?.restoreTo&&restore.restoreTo===activeApp)void openApp(restore.restoreTo);
}
function announcementStyleLabel(style){return DISPLAY_ANNOUNCEMENT_STYLES.find(item=>item.id===style)?.label||'班级公告';}
function renderAnnouncementLayer(snapshot=announcementCenter.snapshot()){
  const active=snapshot.active;
  if(!active){announcementHost.innerHTML='';announcementRenderedKey='';delete document.body.dataset.announcementMode;return;}
  const item=active.item,key=`${item.id}:${active.style}:${active.startedAt}`;
  if(key===announcementRenderedKey)return;
  announcementRenderedKey=key;
  document.body.dataset.announcementMode=active.style;
  const meta=`<span class="dos-announcement-category">${escapeHtml(announcementStyleLabel(active.style))}</span>${active.reminder?'<span class="dos-announcement-reminder">再次提醒</span>':''}`;
  const dismiss=`<button class="dos-announcement-dismiss" data-action="announcement-dismiss" data-id="${item.id}" aria-label="关闭公告">${icon('x')}</button>`;
  if(active.style==='ticker'){
    announcementHost.innerHTML=`<section class="dos-announcement-ticker" aria-label="班级公告滚动条">${meta}<div class="dos-announcement-ticker-window"><div class="dos-announcement-ticker-track">${escapeHtml(item.title)} · ${escapeHtml(item.content||'')}</div></div>${dismiss}</section>`;
    return;
  }
  if(active.style==='fullscreen'){
    announcementHost.innerHTML=`<section class="dos-announcement-fullscreen" role="dialog" aria-modal="true" aria-label="班级公告">${dismiss}<div class="dos-announcement-card">${meta}<h2>${escapeHtml(item.title)}</h2><div class="dos-announcement-content">${escapeHtml(item.content||'')}</div><small>${item.publishedAt?escapeHtml(new Date(item.publishedAt).toLocaleString('zh-CN')):''}</small></div></section>`;
    return;
  }
  if(active.style==='widget'){
    announcementHost.innerHTML=`<aside class="dos-announcement-widget" aria-label="班级公告组件">${dismiss}${meta}<strong>${escapeHtml(item.title)}</strong><p>${escapeHtml((item.content||'').slice(0,220))}</p></aside>`;
    return;
  }
  announcementHost.innerHTML=`<section class="dos-announcement-banner" aria-label="班级公告">${meta}<div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml((item.content||'').slice(0,300))}</p></div>${dismiss}</section>`;
}
function renderAnnouncements() {
  const item = currentState?.announcement;
  primarySurface.innerHTML = `<section class="dos-app-view dos-announcements-workspace">${item ? `<article class="dos-surface dos-announcement"><p class="dos-announcement-kind">${escapeHtml(item.category || '班级通知')}</p><h2>${escapeHtml(item.title || '')}</h2><div>${escapeHtml(item.content || '')}</div>${item.published_at?`<time>${escapeHtml(dateString(item.published_at))}</time>`:''}</article>` : '<div class="dos-surface dos-empty">当前没有正在展示的公告。</div>'}</section>`;
  finishPrimaryRender();
}
const SCENE_LAYOUTS=[['single','单应用'],['side-by-side','左右并排'],['stacked','上下分屏'],['floating','浮窗'],['pip','画中画']];
const SCENE_WEEKDAYS=[['1','一'],['2','二'],['3','三'],['4','四'],['5','五'],['6','六'],['7','日']];
function sceneAppName(id){return apps.find(item=>item.id===id)?.name||'未知应用';}
function sceneChoice(context,field,label,options,selected){
  const key=`${context}:${field}`,expanded=openSceneChoice===key,current=options.find(item=>item[0]===selected)?.[1]||'请选择';
  return `<div class="dos-scene-field dos-scene-choice-field"><span>${label}</span><div class="dos-scene-select"><button class="dos-scene-select-trigger" data-action="scene-choice-toggle" data-context="${context}" data-field="${field}" ${context==='scene'?`data-scene-field="${field}"`:`data-rule-field="${field}"`} aria-haspopup="listbox" aria-expanded="${expanded}" data-value="${escapeHtml(selected??'')}"><span>${escapeHtml(current)}</span>${icon('chevron-down')}</button>${expanded?`<div class="dos-scene-select-menu" role="listbox" aria-label="${label}">${options.map(([value,text])=>`<button role="option" aria-selected="${selected===value}" data-action="scene-choice-select" data-context="${context}" data-field="${field}" data-value="${escapeHtml(value)}">${escapeHtml(text)}${selected===value?icon('check'):''}</button>`).join('')}</div>`:''}</div></div>`;
}
function sceneAppOptions({secondary=false}={}){return apps.filter(item=>!['home','settings','scenes'].includes(item.id)&&(!secondary||(item.windowable!==false&&!item.exclusiveSurface))).map(item=>[item.id,item.name]);}
function renderSceneEditor(){
  const editing=sceneEditor||{id:'',name:'新教学场景',description:'',appId:'knowledge',secondaryAppId:'',layout:'side-by-side',focusMode:false,motionProfile:'balanced'};
  return `<section class="dos-scene-editor" aria-labelledby="dos-scene-editor-title"><header><div><h2 id="dos-scene-editor-title">${editing.id?'编辑场景':'创建场景'}</h2><p>场景仅保存在当前班级的此 Display OS 终端。</p></div></header><label class="dos-scene-field"><span>场景名称</span><input maxlength="48" required data-scene-field="name" value="${escapeHtml(editing.name)}"></label><label class="dos-scene-field"><span>用途说明</span><input maxlength="180" data-scene-field="description" value="${escapeHtml(editing.description||'')}"></label><div class="dos-scene-form-grid">${sceneChoice('scene','appId','主工作区应用',sceneAppOptions(),editing.appId)}${sceneChoice('scene','secondaryAppId','辅助窗口',[['','不打开辅助窗口'],...sceneAppOptions({secondary:true})],editing.secondaryAppId||'')}${sceneChoice('scene','layout','窗口布局',SCENE_LAYOUTS,editing.layout)}${sceneChoice('scene','motionProfile','动效级别',DISPLAY_MOTION_PROFILES.map(item=>[item.id,item.label]),editing.motionProfile)}</div><div class="dos-scene-switch-row"><span><strong>课堂专注</strong><small>在顶栏显示专注状态；不隐藏重要连接故障。</small></span><button class="dos-switch" role="switch" aria-checked="${editing.focusMode===true}" data-action="scene-focus-toggle" aria-label="课堂专注"><span></span></button></div><footer><button class="dos-action" data-action="scene-editor-cancel">取消</button><button class="dos-action dos-action--primary" data-action="scene-save">保存场景</button></footer></section>`;
}
function renderAutomationEditor(){
  const rule=automationEditor||defaultAutomationRule();
  const triggerType=rule.trigger?.type||'time',weekdays=new Set(rule.trigger?.weekdays||[1,2,3,4,5]);
  const triggerOptions=DISPLAY_AUTOMATION_TRIGGERS.map(item=>[item.id,item.label]),conditions=rule.conditions||{appIds:[],dnd:'any',teachingLocked:'any',weekdays:[]},actions=Array.isArray(rule.actions)&&rule.actions.length?rule.actions:[{type:'scene',sceneId:sceneManager.list()[0]?.id||''}],conditionDays=new Set(conditions.weekdays||[]);
  return `<section class="dos-scene-editor dos-automation-editor" aria-labelledby="dos-automation-editor-title"><header><div><h2 id="dos-automation-editor-title">${rule.id?'编辑规则':'创建自动化'}</h2><p>目标终端：本机 · 使用班级时区，${automationClockStatus()}。动作只允许下列课堂能力，不能执行脚本。</p></div></header>
  <div class="dos-scene-form-grid"><label class="dos-scene-field"><span>规则名称</span><input maxlength="48" required data-rule-field="name" value="${escapeHtml(rule.name)}"></label><label class="dos-scene-field"><span>冲突优先级（数字越大越优先）</span><input type="number" min="1" max="9" step="1" data-rule-field="priority" value="${Number(rule.priority)||5}"></label></div>
  <div class="dos-scene-form-grid">${sceneChoice('automation','trigger','触发条件',triggerOptions,triggerType)}<div class="dos-rule-summary"><span>当前动作链</span><strong>${escapeHtml(automationActionSummary({actions}))}</strong></div></div>
  <div class="dos-scene-time-field" data-rule-time-row ${triggerType==='time'||triggerType==='date-time'?'':'hidden'}>${triggerType==='date-time'?`<label class="dos-scene-field"><span>执行日期</span><input type="date" value="${escapeHtml(rule.trigger?.date||'')}" data-rule-field="date"></label>`:''}<label class="dos-scene-field"><span>时间（班级时区）</span><input type="time" value="${escapeHtml(rule.trigger?.time||'08:00')}" data-rule-field="time"></label>${triggerType==='time'?`<div class="dos-scene-weekdays" role="group" aria-label="重复星期">${SCENE_WEEKDAYS.map(([id,label])=>`<button data-action="automation-weekday" data-day="${id}" aria-pressed="${weekdays.has(Number(id))}">周${label}</button>`).join('')}</div>`:''}</div>
  <label class="dos-scene-field dos-scene-idle-field" data-rule-idle-row ${triggerType==='idle'?'':'hidden'}><span>空闲时长</span><span class="dos-scene-number"><input type="number" min="5" max="240" step="5" value="${Number(rule.trigger?.idleMinutes)||15}" data-rule-field="idleMinutes"><small>分钟</small></span></label>
  <section class="dos-rule-section"><h3>适用条件</h3><p class="dos-rule-hint">条件不满足时规则记为“已跳过”，不会延后重放。</p><div class="dos-rule-apps" role="group" aria-label="适用应用">${sceneAppOptions().map(([id,name])=>`<button type="button" class="dos-rule-chip" data-action="automation-condition-app" data-app="${id}" aria-pressed="${conditions.appIds?.includes(id)}">${escapeHtml(name)}</button>`).join('')}</div><div class="dos-rule-condition-grid"><label class="dos-scene-field"><span>免打扰</span><select data-condition-field="dnd">${[['any','不限'],['on','必须开启'],['off','必须关闭']].map(([value,label])=>`<option value="${value}" ${conditions.dnd===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="dos-scene-field"><span>教学锁定</span><select data-condition-field="teachingLocked">${[['any','不限'],['on','必须开启'],['off','必须关闭']].map(([value,label])=>`<option value="${value}" ${conditions.teachingLocked===value?'selected':''}>${label}</option>`).join('')}</select></label></div><div class="dos-scene-weekdays" role="group" aria-label="适用星期">${SCENE_WEEKDAYS.map(([id,label])=>`<button data-action="automation-condition-weekday" data-day="${id}" aria-pressed="${conditionDays.has(Number(id))}">周${label}</button>`).join('')}</div></section>
  <section class="dos-rule-section"><h3>动作链</h3><p class="dos-rule-hint">按顺序执行；每一步都会单独回报成功或失败。</p><div class="dos-rule-actions">${actions.map((action,index)=>renderRuleAction(action,index,actions.length)).join('')}</div><div class="dos-rule-add">${AUTOMATION_ACTION_TYPES.map(([id,label])=>`<button type="button" class="dos-action" data-action="automation-action-add" data-type="${id}">+ ${label}</button>`).join('')}</div></section>
  <div class="dos-scene-switch-row"><span><strong>启用规则</strong><small>保存后按上方状态生效；新规则默认关闭。</small></span><button class="dos-switch" role="switch" aria-checked="${rule.enabled===true}" data-action="automation-enabled-toggle" aria-label="启用自动化规则"><span></span></button></div><div class="dos-scene-switch-row"><span><strong>保护白板操作</strong><small>白板使用期间跳过画面切换；通知与计时不打断书写。</small></span><button class="dos-switch" role="switch" aria-checked="${rule.skipWhileWhiteboard!==false}" data-action="automation-whiteboard-toggle" aria-label="保护白板操作"><span></span></button></div><div class="dos-scene-switch-row"><span><strong>教学锁定时跳过</strong><small>锁定时不自动切换画面，但教师仍可手动操作。</small></span><button class="dos-switch" role="switch" aria-checked="${rule.skipWhileLocked!==false}" data-action="automation-locked-toggle" aria-label="教学锁定时跳过"><span></span></button></div>
  <footer><button class="dos-action" data-action="automation-editor-cancel">取消</button><button class="dos-action" data-action="automation-preview-draft">执行预览</button><button class="dos-action dos-action--primary" data-action="automation-save">保存规则</button></footer></section>`;
}
function automationCard(rule){
  const priority=Number(rule.priority)||5;
  return `<article class="dos-automation-card" data-rule-id="${escapeHtml(rule.id)}"><header><div><h3>${escapeHtml(rule.name)}</h3><p>${escapeHtml(automationTriggerLabel(rule))}</p></div><button class="dos-switch" role="switch" aria-checked="${rule.enabled}" data-action="automation-toggle" data-id="${escapeHtml(rule.id)}" aria-label="${rule.enabled?'暂停':'启用'}${escapeHtml(rule.name)}"><span></span></button></header><div class="dos-automation-card-meta"><span>优先级 ${priority}</span><span>${escapeHtml(automationConditionLabel(rule))}</span><span>${rule.skipWhileWhiteboard?'白板保护开启':'白板保护关闭'}</span><span>目标终端：本机</span></div><div class="dos-automation-chain">${(rule.actions||[]).map((action,index)=>`<span>${index+1}. ${escapeHtml(automationActionLabel(action))}</span>`).join('')||'<span>没有动作</span>'}</div><footer><button class="dos-action" data-action="automation-preview" data-id="${escapeHtml(rule.id)}">执行预览</button><button class="dos-action" data-action="automation-edit" data-id="${escapeHtml(rule.id)}">编辑</button><button class="dos-action" data-action="automation-duplicate" data-id="${escapeHtml(rule.id)}">复制</button><button class="dos-action" data-action="automation-delete" data-id="${escapeHtml(rule.id)}">删除</button></footer></article>`;
}
function formValue(node,fallback=''){return node?.tagName==='BUTTON'?(node.dataset.value??fallback):(node?.value??node?.dataset.value??fallback);}
function captureSceneEditorState(){
  if(sceneEditor&&sceneTab==='scenes'&&primarySurface.querySelector('.dos-scene-editor')){
    const value=field=>{const node=primarySurface.querySelector(`[data-scene-field="${field}"]`);return formValue(node,sceneEditor[field]??'');};
    sceneEditor={...sceneEditor,name:value('name'),description:value('description'),appId:value('appId'),secondaryAppId:value('secondaryAppId')||null,layout:value('layout'),motionProfile:value('motionProfile'),focusMode:primarySurface.querySelector('[data-action="scene-focus-toggle"]')?.getAttribute('aria-checked')==='true'};
  }
  if(automationEditor&&sceneTab==='automation'&&primarySurface.querySelector('.dos-automation-editor')){
    const value=field=>{const node=primarySurface.querySelector(`[data-rule-field="${field}"]`);return formValue(node,automationEditor[field]??'');};
    const condition=field=>primarySurface.querySelector(`[data-condition-field="${field}"]`)?.value||'any';
    const actions=readAutomationActionsFromDom();
    automationEditor={...automationEditor,name:value('name')||automationEditor.name,priority:Math.max(1,Math.min(9,Number(value('priority'))||5)),enabled:primarySurface.querySelector('[data-action="automation-enabled-toggle"]')?.getAttribute('aria-checked')==='true',skipWhileWhiteboard:primarySurface.querySelector('[data-action="automation-whiteboard-toggle"]')?.getAttribute('aria-checked')==='true',skipWhileLocked:primarySurface.querySelector('[data-action="automation-locked-toggle"]')?.getAttribute('aria-checked')==='true',conditions:{appIds:[...primarySurface.querySelectorAll('[data-action="automation-condition-app"][aria-pressed="true"]')].map(button=>button.dataset.app),dnd:condition('dnd'),teachingLocked:condition('teachingLocked'),weekdays:[...primarySurface.querySelectorAll('[data-action="automation-condition-weekday"][aria-pressed="true"]')].map(button=>Number(button.dataset.day))},actions:actions.length?actions:automationEditor.actions,trigger:{...(automationEditor.trigger||{}),type:value('trigger')||automationEditor.trigger?.type||'time',time:value('time')||automationEditor.trigger?.time||'08:00',date:value('date')||automationEditor.trigger?.date||'',idleMinutes:Number(value('idleMinutes')||automationEditor.trigger?.idleMinutes||15),weekdays:[...primarySurface.querySelectorAll('[data-action="automation-weekday"][aria-pressed="true"]')].map(button=>Number(button.dataset.day))}};
  }
}
function sceneCard(scene,index,all){
  const previewOpen=scenePreviewId===scene.id;
  const layout=SCENE_LAYOUTS.find(([id])=>id===scene.layout)?.[1]||'单应用';
  const current=String(currentSceneId)===String(scene.id);
  const auxiliary=scene.secondaryAppId?sceneAppName(scene.secondaryAppId):'无';
  return `<article class="dos-scene-card" data-scene-id="${escapeHtml(scene.id)}" data-current="${current}"><div class="dos-scene-card-main"><header><div><h3>${escapeHtml(scene.name)}</h3><p>${escapeHtml(scene.description||'未添加用途说明')}</p></div><span class="dos-scene-kind">${scene.builtin?'内置':'自定义'}${current?' · 当前':''}</span></header><dl><div><dt>主应用</dt><dd>${escapeHtml(sceneAppName(scene.appId))}</dd></div><div><dt>辅助窗口</dt><dd>${escapeHtml(auxiliary)}</dd></div><div><dt>窗口布局</dt><dd>${escapeHtml(layout)}</dd></div></dl>${previewOpen?`<div class="dos-scene-preview"><strong>应用组合</strong><span>${escapeHtml(sceneAppName(scene.appId))}${scene.secondaryAppId?` + ${escapeHtml(auxiliary)}`:''} · ${escapeHtml(layout)} · 课堂专注${scene.focusMode?'开启':'关闭'} · 动效${escapeHtml(DISPLAY_MOTION_PROFILES.find(item=>item.id===scene.motionProfile)?.label||'均衡')}</span></div>`:''}<footer><button class="dos-action dos-action--primary" data-action="scene-run" data-id="${escapeHtml(scene.id)}">${current?'重新应用':'立即应用'}</button><button class="dos-action" data-action="scene-preview" data-id="${escapeHtml(scene.id)}" aria-expanded="${previewOpen}">${previewOpen?'收起预览':'预览'}</button><button class="dos-action" data-action="scene-edit" data-id="${escapeHtml(scene.id)}">编辑</button><button class="dos-action" data-action="scene-duplicate" data-id="${escapeHtml(scene.id)}">复制</button><button class="dos-icon-button dos-scene-order" data-action="scene-move-up" data-id="${escapeHtml(scene.id)}" aria-label="上移 ${escapeHtml(scene.name)}" ${index===0?'disabled':''}>${icon('chevron-up')}</button><button class="dos-icon-button dos-scene-order" data-action="scene-move-down" data-id="${escapeHtml(scene.id)}" aria-label="下移 ${escapeHtml(scene.name)}" ${index===all.length-1?'disabled':''}>${icon('chevron-down')}</button><button class="dos-icon-button dos-scene-delete" data-action="scene-delete" data-id="${escapeHtml(scene.id)}" aria-label="${scene.builtin?'内置场景不可删除':'删除 '+escapeHtml(scene.name)}" ${scene.builtin?'disabled':''}>${icon('trash-2')}</button></footer></div></article>`;
}
function renderScenes(){
  ensureSceneSystem();const tabs=`<div class="dos-scene-tabs" role="tablist" aria-label="场景和自动化"><button role="tab" data-action="scene-tab" data-value="scenes" aria-selected="${sceneTab==='scenes'}">教学场景</button><button role="tab" data-action="scene-tab" data-value="automation" aria-selected="${sceneTab==='automation'}">自动化规则</button></div>`;let content='';
  if(sceneTab==='scenes'){const all=sceneManager.list();content=sceneEditor?renderSceneEditor():`<div class="dos-scene-toolbar"><p>六个内置教学场景可直接运行或复制修改。配置按当前班级和此 Display OS 终端隔离。</p><button class="dos-action dos-action--primary" data-action="scene-create">新建场景</button></div><div class="dos-scene-list">${all.map((scene,index)=>sceneCard(scene,index,all)).join('')}</div>`;}
  else{const snapshot=automationEngine.snapshot,hold=snapshot.holdUntil?new Date(snapshot.holdUntil):null,holdValue=hold&&!Number.isNaN(hold.valueOf())?`${hold.getFullYear()}-${String(hold.getMonth()+1).padStart(2,'0')}-${String(hold.getDate()).padStart(2,'0')}T${String(hold.getHours()).padStart(2,'0')}:${String(hold.getMinutes()).padStart(2,'0')}`:'';const history=automationEngine.history().slice(0,6);content=automationEditor?renderAutomationEditor():`<section class="dos-automation-policy"><div><strong>服务端自动化</strong><p>规则和执行记录由服务端保存；目标终端在线时接收，过期触发不会补播。</p></div><button class="dos-switch" role="switch" aria-checked="${!snapshot.paused}" data-action="automation-pause-toggle" aria-label="${snapshot.paused?'恢复':'暂停'}自动化"><span></span></button></section><section class="dos-automation-hold"><label>保持当前场景至本地时间 <input type="datetime-local" data-automation-hold value="${holdValue}"></label><button class="dos-action" data-action="automation-hold-save">${snapshot.holdUntil?'更新保持时间':'设置保持时间'}</button><button class="dos-action" data-action="automation-hold-clear" ${snapshot.holdUntil?'':'disabled'}>清除</button></section><div class="dos-scene-toolbar"><p>目标终端：本机（${escapeHtml(currentState?.class_info?.name||'当前班级')}） · 支持条件、动作链、优先级与执行预览。</p><button class="dos-action dos-action--primary" data-action="automation-create">新建规则</button></div>${automationEngine.list().length?`<div class="dos-automation-list">${automationEngine.list().map(automationCard).join('')}</div>`:'<div class="dos-scene-empty"><strong>还没有自动化规则</strong><span>新规则默认关闭；服务端会在符合条件时通知目标终端。</span></div>'}<section class="dos-automation-history"><h2>最近执行记录</h2>${history.length?history.map(item=>`<div class="dos-automation-history-row"><strong>${escapeHtml(item.ruleName)}</strong><span>${escapeHtml(sceneManager.get(item.sceneId)?.name||'无场景动作')}</span><time>${escapeHtml(new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(item.createdAt))}</time><em data-state="${escapeHtml(item.status)}">${item.status==='success'?'已完成':item.status==='failed'?'失败':item.status==='skipped'?'已跳过':item.status==='cancelled'?'已取消':item.status==='expired'?'已过期':'执行中'}</em>${item.detail?`<small>${escapeHtml(item.detail)}</small>`:''}${['pending','received'].includes(item.status)?`<button class="dos-action" data-action="automation-cancel-run" data-id="${escapeHtml(item.executionId)}">取消</button>`:''}</div>`).join(''):'<p>尚无执行记录。</p>'}</section>`;}
  primarySurface.innerHTML=`<section class="dos-app-view dos-scene-manager">${makeHeader('教学场景','组合 Display OS 应用、窗口与终端偏好')}${tabs}<div class="dos-scene-content">${content}</div></section>`;
  finishPrimaryRender();
}

function normalizeFocusPreferences(value){const source=value&&typeof value==='object'?value:{};return{doNotDisturb:source.doNotDisturb===true,teachingLocked:source.teachingLocked===true,hideDock:source.hideDock===true};}
function syncFocusState(){
  document.body.dataset.focusMode=String(focusMode);
  document.body.dataset.doNotDisturb=String(focusMode&&focusPreferences.doNotDisturb);
  document.body.dataset.teachingLocked=String(focusMode&&focusPreferences.teachingLocked);
  document.body.dataset.focusHideDock=String(focusMode&&focusPreferences.hideDock);
  const indicator=$('#dos-topbar-focus');if(indicator){indicator.hidden=false;indicator.textContent=focusMode?'专注中':'专注';indicator.setAttribute('aria-pressed',String(focusMode));indicator.setAttribute('title',focusMode?'打开课堂专注设置':'开启课堂专注设置');}
  if(dock)renderDock();
}
function persistFocusState(){try{localStorage.setItem(`classnote.display-os.focus.${sceneScope}`,String(focusMode));localStorage.setItem(`classnote.display-os.focus-prefs.${sceneScope}`,JSON.stringify(focusPreferences));}catch{/* Classroom focus remains available for this session when storage is unavailable. */}}
function applyFocusPreference(value){focusMode=Boolean(value);syncFocusState();persistFocusState();}
function updateFocusPreference(key,value){if(!['doNotDisturb','teachingLocked','hideDock'].includes(key))return;focusPreferences[key]=Boolean(value);syncFocusState();persistFocusState();if(key==='teachingLocked'&&!preview&&!embeddedApp)void sendHeartbeat();}
function renderFocusCenter(){
  const switchRow=(key,label,detail,checked)=>`<button class="dos-focus-setting" data-action="focus-setting" data-setting="${key}" role="switch" aria-checked="${checked}"><span><strong>${label}</strong><small>${detail}</small></span><i aria-hidden="true"></i></button>`;
  overlayRoot.innerHTML=`<div class="dos-focus-backdrop" data-focus-backdrop><section class="dos-focus-center" role="dialog" aria-modal="true" aria-labelledby="dos-focus-title"><header><div><h2 id="dos-focus-title">课堂专注</h2><p>${focusMode?'专注模式已开启':'专注模式已关闭'} · 设置仅保存在此班级与本终端</p></div><button class="dos-icon-button" data-action="focus-close" aria-label="关闭">${icon('x')}</button></header><div class="dos-focus-settings">${switchRow('doNotDisturb','免打扰','普通提示暂不弹出；重要错误仍会显示。',focusPreferences.doNotDisturb)}${switchRow('teachingLocked','教学锁定','自动化场景切换会暂停，教师仍可手动操作。',focusPreferences.teachingLocked)}${switchRow('hideDock','隐藏 Dock','专注期间收起 Dock；顶部专注入口仍可退出。',focusPreferences.hideDock)}</div><footer><button class="dos-action ${focusMode?'':'dos-action--primary'}" data-action="focus-mode-toggle">${focusMode?'结束专注':'开始专注'}</button><button class="dos-action" data-action="focus-close">完成</button></footer></section></div>`;
  overlayRoot.querySelector('[data-action="focus-close"]')?.focus();
}
function closeFocusCenter(){if(!overlayRoot.querySelector('.dos-focus-backdrop'))return;overlayRoot.replaceChildren();$('#dos-topbar-focus')?.focus();}
function openClassicRecoveryDialog(){
  if(preview||embeddedApp)return;
  overlayRoot.innerHTML=`<div class="dos-dialog-backdrop" data-classic-recovery-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-classic-recovery-title"><h2 id="dos-classic-recovery-title">返回 Classic OS？</h2><p>此终端会通过带身份验证的心跳请求恢复 Classic OS。若服务不可达，浏览器会留在当前页面；不会删除本地配置或业务数据。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="classic-recovery-cancel">取消</button><button class="dos-action dos-action--primary" data-action="classic-recovery-confirm">确认返回</button></div></section></div>`;
  overlayRoot.querySelector('[data-action="classic-recovery-cancel"]')?.focus();
}
function restoreWindows(snapshot){try{windowManager.closeSecondary();if(snapshot.mainApp&&apps.some(item=>item.id===snapshot.mainApp))windowManager.openMain(snapshot.mainApp);if(snapshot.secondaryApp){windowManager.openSecondary(snapshot.secondaryApp);windowManager.setLayout(snapshot.layout);}}catch{/* Keep the last valid window state if the old combination is no longer supported. */}}
async function executeScene(sceneId,{source='manual'}={}){
  ensureSceneSystem();const scene=sceneManager.get(sceneId);if(!scene)throw new RangeError('找不到该教学场景。');
  if(activeApp==='whiteboard'&&scene.appId!=='whiteboard')throw new Error('白板正在使用；先保存或结束白板会话，再切换场景。');
  const main=apps.find(item=>item.id===scene.appId),secondary=scene.secondaryAppId?apps.find(item=>item.id===scene.secondaryAppId):null;
  if(!main||main.id==='settings'||main.id==='scenes')throw new Error('场景引用了不可运行的系统页面。');
  if(scene.secondaryAppId&&(!secondary||secondary.windowable===false||secondary.exclusiveSurface))throw new Error('辅助窗口不支持此应用组合。');
  if(main.mediaExclusive&&secondary?.mediaExclusive)throw new Error('同一场景不能同时打开两个媒体播放器。');
  let layout=secondary?scene.layout:'single';const width=workspace.clientWidth||innerWidth,height=workspace.clientHeight||innerHeight;
  if(layout==='side-by-side'&&width<Math.max(680,Number(main.minWidth||300)+Number(secondary?.minWidth||300)))layout='pip';
  if(layout==='stacked'&&height<Math.max(460,Number(main.minHeight||220)+Number(secondary?.minHeight||220)))layout='pip';
  const intent=++sceneExecutionRevision,before={activeApp,windows:windowManager.snapshot};
  try{
    windowManager.closeSecondary();
    await openApp(scene.appId);
    if(intent!==sceneExecutionRevision)return{ok:false,cancelled:true};
    if(activeApp!==scene.appId)throw new Error('主应用没有成功打开；请检查终端连接或白板占用状态。');
    if(secondary){windowManager.openSecondary(secondary.id);windowManager.setLayout(layout);}
    motionController.update({profile:scene.motionProfile});applyFocusPreference(scene.focusMode);currentSceneId=scene.id;
    try{localStorage.setItem(`classnote.display-os.active-scene.${sceneScope}`,scene.id);}catch{}
    setStatus(`已运行场景：${scene.name}${layout==='pip'&&scene.secondaryAppId?'（小屏使用画中画）':''}`,'info',2800);
    return{ok:true,sceneId:scene.id,source,layout};
  }catch(error){
    if(intent===sceneExecutionRevision&&activeApp!==before.activeApp){try{await openApp(before.activeApp);}catch{}}
    if(intent===sceneExecutionRevision)restoreWindows(before.windows);
    throw error;
  }
}
function runSceneFromUi(sceneId){
  ensureSceneSystem();const scene=sceneManager.get(sceneId);if(!scene)return;sceneExecutionRevision++;
  if(activeApp==='whiteboard'&&scene.appId!=='whiteboard'){
    pendingSceneId=sceneId;overlayRoot.innerHTML=`<div class="dos-dialog-backdrop" data-scene-dialog-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-scene-exit-title"><h2 id="dos-scene-exit-title">结束白板后切换场景？</h2><p>离开白板将按当前规则清除本次会话笔迹。请确认已保存需要保留的内容。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="scene-cancel-run">继续书写</button><button class="dos-action dos-action--primary" data-action="scene-confirm-run">结束白板并切换</button></div></section></div>`;return;
  }
  void executeScene(sceneId).catch(error=>setStatus(`场景未运行：${error.message}`,'error',5000));
}
function saveSceneFromForm(){
  const value=selector=>formValue(primarySurface.querySelector(`[data-scene-field="${selector}"]`),sceneEditor?.[selector]??'');
  const patch={name:value('name'),description:value('description'),appId:value('appId'),secondaryAppId:value('secondaryAppId')||null,layout:value('layout'),motionProfile:value('motionProfile'),focusMode:primarySurface.querySelector('[data-action="scene-focus-toggle"]')?.getAttribute('aria-checked')==='true'};
  try{if(sceneEditor?.id)sceneManager.update(sceneEditor.id,patch);else sceneManager.create(patch);sceneEditor=null;renderScenes();setStatus('教学场景已保存在当前班级终端。','info',2500);}catch(error){setStatus(`场景未保存：${error.message}`,'error',4500);}
}
function saveAutomationFromForm(){
  if(!automationEditor)return;
  const draft=automationEditor;
  const actions=Array.isArray(draft.actions)?draft.actions:[];
  if(!actions.length){setStatus('自动化至少需要一个动作。','error',3500);return;}
  if(draft.trigger.type==='date-time'&&!/^\d{4}-\d{2}-\d{2}$/.test(String(draft.trigger.date||''))){setStatus('请选择有效的执行日期。','error',3000);return;}
  const patch={name:draft.name,priority:Number(draft.priority)||5,enabled:draft.enabled===true,skipWhileWhiteboard:draft.skipWhileWhiteboard!==false,skipWhileLocked:draft.skipWhileLocked!==false,conditions:draft.conditions,actions,trigger:draft.trigger};
  try{
    if(draft.id)automationEngine.update(draft.id,patch);else automationEngine.create(patch);
    automationEditor=null;renderScenes();void syncAutomationToServer();
    setStatus('规则已保存；服务端将在触发条件满足时投递到本终端。','info',3000);
  }catch(error){setStatus(`规则未保存：${error.message}`,'error',4500);}
}
function automationDraftPayload(){
  const draft=automationEditor||defaultAutomationRule();
  return{...draft,id:draft.id||`rule_preview_${crypto.randomUUID?.().replaceAll('-','')||Date.now()}`,conditions:draft.conditions||{},actions:Array.isArray(draft.actions)?draft.actions:[]};
}
function showAutomationPreview(result){
  const actions=Array.isArray(result.actions)?result.actions:[];
  const conditions=result.condition_failure?`<p class="dos-rule-warning">当前会跳过：${escapeHtml(result.condition_failure)}</p>`:'<p class="dos-rule-ok">当前条件满足，触发时会执行。</p>';
  overlayRoot.innerHTML=`<div class="dos-dialog-backdrop" data-rule-preview-backdrop><section class="dos-dialog dos-rule-preview" role="dialog" aria-modal="true" aria-labelledby="dos-rule-preview-title"><h2 id="dos-rule-preview-title">自动化执行预览</h2><p>目标终端：${escapeHtml(result.terminal?.terminal_name||'本机')} · ${result.terminal?.online?'在线':'当前离线'} · 触发后 5 分钟内有效</p>${conditions}<ol class="dos-rule-preview-actions">${actions.map(action=>`<li><strong>${escapeHtml(automationActionLabel(action))}</strong></li>`).join('')}</ol><dl class="dos-rule-preview-meta"><div><dt>当前应用</dt><dd>${escapeHtml(appTitle(result.current?.active_app||'home'))}</dd></div><div><dt>免打扰</dt><dd>${result.current?.do_not_disturb?'开启':'关闭'}</dd></div><div><dt>教学锁定</dt><dd>${result.current?.teaching_locked?'开启':'关闭'}</dd></div><div><dt>白板</dt><dd>${result.current?.whiteboard_active?'使用中':'未使用'}</dd></div></dl><p class="helper-text">预览不会创建执行记录，也不会向终端发送动作。</p><div class="dos-dialog-actions"><button class="dos-action dos-action--primary" data-action="automation-preview-close">关闭</button></div></section></div>`;
  overlayRoot.querySelector('[data-action="automation-preview-close"]')?.focus();
}
async function previewAutomationRule(rule){
  try{
    const draft={...rule,id:rule.id||`rule_preview_${crypto.randomUUID?.().replaceAll('-','')||Date.now()}`,conditions:rule.conditions||{},actions:Array.isArray(rule.actions)?rule.actions:[]};
    const result=await api('/api/display/automation/preview',{method:'POST',body:{rule:draft}});
    showAutomationPreview(result);
  }catch(error){setStatus(`预览失败：${error.message}`,'error',4500);}
}
function handleScenesClick(event){
  const drawerEntry=event.target.closest('.dos-drawer-panel button[data-entry-id]');
  if(drawerEntry){selectedEntryId=drawerEntry.dataset.entryId;knowledgePageIndex=0;knowledgeAnchorBlock=0;saveKnowledgeSelection(selectedEntryId);closeKnowledgeHistoryDrawer();renderKnowledge();return;}
  if(event.target.matches('.dos-drawer-backdrop')||event.target.closest('[data-action="knowledge-drawer-close"]')){closeKnowledgeHistoryDrawer();return;}
  const control=event.target.closest('[data-action]');if(!control)return false;const action=control.dataset.action,id=control.dataset.id;
  captureSceneEditorState();
  if(action==='scene-tab'){sceneTab=control.dataset.value==='automation'?'automation':'scenes';sceneEditor=null;automationEditor=null;scenePreviewId='';renderScenes();return true;}
  if(action==='scene-create'){sceneEditor={id:'',name:'新教学场景',description:'',appId:'knowledge',secondaryAppId:null,layout:'side-by-side',focusMode:false,motionProfile:'balanced'};openSceneChoice='';renderScenes();return true;}
  if(action==='scene-editor-cancel'){sceneEditor=null;renderScenes();return true;}
  if(action==='scene-save'){saveSceneFromForm();return true;}
  if(action==='scene-focus-toggle'){control.setAttribute('aria-checked',String(control.getAttribute('aria-checked')!=='true'));return true;}
  if(action==='scene-preview'){scenePreviewId=scenePreviewId===id?'':id;renderScenes();return true;}
  if(action==='scene-edit'){sceneEditor=sceneManager.get(id);openSceneChoice='';renderScenes();return true;}
  if(action==='scene-duplicate'){try{sceneManager.duplicate(id);renderScenes();setStatus('已复制教学场景。','info',2000);}catch(error){setStatus(error.message,'error',4000);}return true;}
  if(action==='scene-delete'){try{sceneManager.remove(id);let removedRule=false;for(const rule of automationEngine.list())if(rule.sceneId===id){automationEngine.remove(rule.id);removedRule=true;}renderScenes();if(removedRule)void syncAutomationToServer({quiet:true});setStatus('场景及引用它的自动化规则已删除。','info',2500);}catch(error){setStatus(error.message,'error',4000);}return true;}
  if(action==='scene-move-up'||action==='scene-move-down'){sceneManager.move(id,action==='scene-move-up'?-1:1);renderScenes();return true;}
  if(action==='scene-run'){runSceneFromUi(id);return true;}
  if(action==='automation-create'){automationEditor=defaultAutomationRule();openSceneChoice='';renderScenes();return true;}
  if(action==='automation-editor-cancel'){automationEditor=null;renderScenes();return true;}
  if(action==='automation-save'){saveAutomationFromForm();return true;}
  if(action==='automation-weekday'){control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true'));return true;}
  if(action==='automation-condition-app'){control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true'));return true;}
  if(action==='automation-condition-weekday'){control.setAttribute('aria-pressed',String(control.getAttribute('aria-pressed')!=='true'));return true;}
  if(action==='automation-action-add'){
    if(!automationEditor)return true;
    const type=control.dataset.type;
    const defaults={scene:{type:'scene',sceneId:sceneManager.list()[0]?.id||''},app:{type:'app',appId:'knowledge'},notification:{type:'notification',title:'课堂提醒',message:'',level:'info'},focus:{type:'focus'},timer:{type:'timer',seconds:600,label:'自动化计时'}};
    const actions=[...(automationEditor.actions||[]),defaults[type]||defaults.scene];
    if(actions.length>8){setStatus('每条规则最多 8 个动作。','error',3000);return true;}
    automationEditor={...automationEditor,actions};renderScenes();return true;
  }
  if(action==='automation-action-remove'||action==='automation-action-up'||action==='automation-action-down'){
    if(!automationEditor)return true;
    const index=Number(control.dataset.index),actions=[...(automationEditor.actions||[])];
    if(action==='automation-action-remove')actions.splice(index,1);
    else if(action==='automation-action-up'&&index>0)[actions[index-1],actions[index]]=[actions[index],actions[index-1]];
    else if(action==='automation-action-down'&&index<actions.length-1)[actions[index+1],actions[index]]=[actions[index],actions[index+1]];
    automationEditor={...automationEditor,actions};renderScenes();return true;
  }
  if(action==='automation-preview-draft'){void previewAutomationRule(automationDraftPayload());return true;}
  if(action==='automation-preview-close'){overlayRoot.innerHTML='';return true;}
  if(action==='scene-choice-toggle'){const key=`${control.dataset.context}:${control.dataset.field}`;openSceneChoice=openSceneChoice===key?'':key;renderScenes();return true;}
  if(action==='scene-choice-select'){
    const context=control.dataset.context,field=control.dataset.field,value=control.dataset.value??'';
    if(context==='scene'){const fallback={id:'',name:'新教学场景',description:'',appId:'knowledge',secondaryAppId:null,layout:'side-by-side',focusMode:false,motionProfile:'balanced'};sceneEditor={...fallback,...sceneEditor,[field]:value||null};}
    else{const fallback=defaultAutomationRule();automationEditor={...fallback,...automationEditor,[field]:value,trigger:{...fallback.trigger,...automationEditor?.trigger,...(field==='trigger'?{type:value}:{})}};}
    openSceneChoice='';renderScenes();return true;
  }
  if(action==='automation-enabled-toggle'||action==='automation-whiteboard-toggle'||action==='automation-locked-toggle'){control.setAttribute('aria-checked',String(control.getAttribute('aria-checked')!=='true'));return true;}
  if(action==='automation-pause-toggle'){automationEngine.setPaused(!automationEngine.snapshot.paused);renderScenes();void syncAutomationToServer({quiet:true});return true;}
  if(action==='automation-hold-save'){const value=primarySurface.querySelector('[data-automation-hold]')?.value||'';if(!value){setStatus('请选择保持当前场景的截止时间。','error',3000);return true;}automationEngine.setHoldUntil(value);renderScenes();void syncAutomationToServer({quiet:true});setStatus('自动化暂停时段已保存。','info',2500);return true;}
  if(action==='automation-hold-clear'){automationEngine.setHoldUntil('');renderScenes();void syncAutomationToServer({quiet:true});setStatus('已清除自动化暂停时段。','info',2000);return true;}
  if(action==='automation-edit'){automationEditor=automationEngine.get(id);openSceneChoice='';renderScenes();return true;}
  if(action==='automation-toggle'){const rule=automationEngine.get(id);if(rule)automationEngine.update(id,{enabled:!rule.enabled});renderScenes();void syncAutomationToServer({quiet:true});return true;}
  if(action==='automation-duplicate'){try{automationEngine.duplicate(id);renderScenes();void syncAutomationToServer({quiet:true});setStatus('已复制规则；复制件默认关闭。','info',2200);}catch(error){setStatus(error.message,'error',4000);}return true;}
  if(action==='automation-delete'){automationEngine.remove(id);renderScenes();void syncAutomationToServer({quiet:true});setStatus('自动化规则已删除。','info',2000);return true;}
  if(action==='automation-cancel-run'){void cancelAutomationRun(id);return true;}
  if(action==='automation-preview'){const rule=automationEngine.get(id);if(rule)void previewAutomationRule(rule);return true;}

  return false;
}

const SETTINGS_CATEGORIES = Object.freeze([
  { id: 'display', label: '显示与外观', icon: 'sun' },
  { id: 'overview', label: '总览与桌面', icon: 'layout-dashboard' },
  { id: 'knowledge', label: '知识与课程', icon: 'book-open' },
  { id: 'media', label: '媒体与播放', icon: 'images' },
  { id: 'upload', label: '连接与回传', icon: 'wifi' },
  { id: 'motion', label: '动态效果', icon: 'sparkles' },
  { id: 'system', label: '系统与快照', icon: 'settings' }
]);

function formatFrameTime(ts) {
  if (!ts) return '尚未回传';
  try { return new Date(ts).toLocaleString('zh-CN', { hour12: false }); } catch { return '未知'; }
}

function framePermissionSummary() {
  if (preview || embeddedApp || safeMode) return '预览或安全模式不可开启';
  if (globalThis.isSecureContext !== true) return '需 HTTPS 安全环境授权';
  if (!navigator.mediaDevices?.getDisplayMedia) return '当前浏览器不支持屏幕共享';
  return screenCaptureStream ? '已授权屏幕共享（运行中）' : '未授权（开启时由本机确认）';
}

function openQuickControlCenter() {
  quickControlOpen = true;
  renderQuickControlCenter();
}

function closeQuickControlCenter() {
  if (!quickControlOpen) return;
  quickControlOpen = false;
  const existing = overlayRoot.querySelector('.dos-quick-control-backdrop');
  if (existing) existing.remove();
}

function renderQuickControlCenter() {
  if (!quickControlOpen) return;
  const settings = config();
  const fu = readFrameUploadPreferences();
  const activeUpload = Boolean(screenCaptureStream);
  const currentTheme = document.body.dataset.theme === 'dark' ? 'dark' : 'light';
  const intervalLabel = fu.intervalSec === 0 ? '仅手动' : fu.intervalSec >= 60 ? `每 ${fu.intervalSec / 60} 分钟` : `每 ${fu.intervalSec} 秒`;
  overlayRoot.innerHTML = `<div class="dos-quick-control-backdrop" data-quick-control-backdrop>
    <aside class="dos-quick-control-panel" role="dialog" aria-modal="true" aria-label="快捷控制中心">
      <header class="dos-qc-header">
        <div><strong>控制中心</strong><span>${escapeHtml(appTitle(activeApp))} · 不中断当前内容</span></div>
        <button type="button" class="dos-icon-button" data-action="qc-close" aria-label="关闭控制中心">${icon('x')}</button>
      </header>
      <div class="dos-qc-grid">
        <button type="button" class="dos-qc-tile" data-action="qc-theme-toggle" aria-pressed="${currentTheme === 'dark'}">
          ${icon(currentTheme === 'dark' ? 'moon' : 'sun')}
          <span><strong>外观主题</strong><small>${currentTheme === 'dark' ? '深色' : '浅色'}</small></span>
        </button>
        <button type="button" class="dos-qc-tile" data-action="qc-focus-toggle" aria-pressed="${focusMode}">
          ${icon('eye')}
          <span><strong>课堂专注</strong><small>${focusMode ? '已开启' : '未开启'}</small></span>
        </button>
        <button type="button" class="dos-qc-tile" data-action="qc-fullscreen">
          ${icon('maximize')}
          <span><strong>全屏显示</strong><small>${document.fullscreenElement ? '退出全屏' : '进入全屏'}</small></span>
        </button>
        <button type="button" class="dos-qc-tile" data-action="qc-open-whiteboard">
          ${icon('pen-tool')}
          <span><strong>电子白板</strong><small>独立沉浸画板</small></span>
        </button>
      </div>
      <section class="dos-qc-card" aria-label="最近画面回传">
        <div class="dos-qc-card-head">
          <div><strong>最近画面回传</strong><small>${activeUpload ? `已开启 · ${intervalLabel}` : '未开启 · 仅静态回传'}</small></div>
          <button type="button" class="dos-switch" role="switch" aria-checked="${activeUpload}" data-action="frame-upload-toggle" aria-label="开启最近画面回传"><span></span></button>
        </div>
        <div class="dos-qc-card-meta"><span>最近成功：${escapeHtml(formatFrameTime(fu.lastSuccessAt))}</span></div>
        <div class="dos-qc-card-actions">
          <button type="button" class="dos-action" data-action="frame-upload-now" ${activeUpload ? '' : 'disabled'}>立即回传</button>
          <button type="button" class="dos-action" data-action="qc-open-upload-settings">回传设置</button>
        </div>
      </section>
      <footer class="dos-qc-footer">
        <button type="button" class="dos-action dos-action--primary dos-qc-full-btn" data-action="open-full-settings">${icon('settings')}<span>全部系统设置</span></button>
      </footer>
    </aside>
  </div>`;
}

function renderSettingsCategoryBody(cat) {
  const settings = config();
  const motion = motionController.snapshot();
  const alerts = readCourseAlertPreferences();
  const selectedEffect = DISPLAY_MOTION_EFFECTS.find(item => item.id === motion.effect) || DISPLAY_MOTION_EFFECTS[0];
  const ov = readOverviewPreferences();
  const kn = readKnowledgePreferences();
  const md = readMediaPreferences();
  const fu = readFrameUploadPreferences();
  const curCourseView = ['today', 'timeline', 'focus', 'week', 'next'].includes(courseView) ? courseView : (settings.course_default_view || 'today');
  const activeUpload = Boolean(screenCaptureStream);

  if (cat === 'display') {
    const currentTheme = document.body.dataset.theme === 'dark' ? 'dark' : 'light';
    return `<section class="dos-settings-panel-section"><h2>显示与外观</h2>
      <div class="dos-row-list">
        <div class="dos-row"><strong>当前外观</strong><button type="button" class="dos-action" data-action="local-theme-toggle">${currentTheme === 'dark' ? '深色（点击切换浅色）' : '浅色（点击切换深色）'}</button></div>
        <div class="dos-row"><strong>顶部样式</strong><span>${settings.topbar_style === 'pill' ? '胶囊' : settings.topbar_style === 'separated' ? '分离信息' : '极简'}</span></div>
        <div class="dos-row"><strong>Dock 位置</strong><span>${settings.dock_position === 'left' ? '左侧' : '底部'}</span></div>
        <div class="dos-row"><strong>启动应用</strong><span>${escapeHtml(appTitle(settings.startup_app || 'home'))}</span></div>
        <div class="dos-row"><strong>运行系统</strong><span>${currentSystem().active_system === 'display-os' ? 'Display OS' : 'Classic OS'}</span></div>
        <div class="dos-row"><strong>系统配置版本</strong><span>v${Number(currentState?.display_os?.revision || 0)}</span></div>
      </div></section>`;
  }
  if (cat === 'overview') {
    return `<section class="dos-settings-panel-section"><h2>总览与桌面</h2>
      <div class="dos-row-list">
        <label class="dos-row"><strong>布局模式</strong><select data-ov-pref="preset">${OVERVIEW_LAYOUT_PRESETS.map(p => `<option value="${p.id}" ${ov.preset === p.id ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}</select></label>
        <div class="dos-row"><strong>自动隐藏空模块</strong><button class="dos-switch" role="switch" aria-checked="${ov.hide_empty}" data-ov-toggle="hide_empty" aria-label="自动隐藏空模块"><span></span></button></div>
        <div class="dos-row"><strong>显示秒数</strong><button class="dos-switch" role="switch" aria-checked="${ov.show_seconds}" data-ov-toggle="show_seconds" aria-label="显示秒数"><span></span></button></div>
        <div class="dos-row"><strong>显示日期与星期</strong><button class="dos-switch" role="switch" aria-checked="${ov.show_date}" data-ov-toggle="show_date" aria-label="显示日期与星期"><span></span></button></div>
        <button type="button" class="dos-row dos-settings-entry" data-action="settings-clock-open"><strong>桌面时钟与壁纸</strong><span>时钟样式、日期与字号 ${icon('chevron-right')}</span></button>
      </div></section>`;
  }
  if (cat === 'knowledge') {
    return `<section class="dos-settings-panel-section"><h2>知识与课程</h2>
      <div class="dos-row-list">
        <label class="dos-row"><strong>知识展示模式</strong><select data-kn-pref="mode">${KNOWLEDGE_MODES.map(m => `<option value="${m.id}" ${kn.mode === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}</select></label>
        <label class="dos-row"><strong>大屏字号</strong><select data-kn-pref="fontScale">${[['compact', '紧凑'], ['standard', '标准（推荐）'], ['large', '超大远距']].map(([id, label]) => `<option value="${id}" ${kn.fontScale === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="dos-row"><strong>自动轮播知识</strong><button class="dos-switch" role="switch" aria-checked="${kn.carouselEnabled}" data-kn-toggle="carouselEnabled" aria-label="自动轮播知识"><span></span></button></div>
        <label class="dos-row"><strong>课程展示模式</strong><select data-course-view-select>${[['today', '今日课程'], ['timeline', '时间轴'], ['focus', '专注计时'], ['week', '完整周课表'], ['next', '下一教学日']].map(([id, label]) => `<option value="${id}" ${curCourseView === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="dos-course-alert-row"><span><strong>上课前提醒</strong><small>提前 ${alerts.startLeadSeconds} 秒提示下一节课程</small></span><input type="range" min="0" max="900" step="30" value="${alerts.startLeadSeconds}" data-course-alert-setting="startLeadSeconds" aria-label="上课前提醒秒数"><output>${alerts.startLeadSeconds} 秒</output></label>
        <label class="dos-course-alert-row"><span><strong>下课前提醒</strong><small>提前 ${alerts.endLeadSeconds} 秒提示当前课程结束</small></span><input type="range" min="0" max="600" step="30" value="${alerts.endLeadSeconds}" data-course-alert-setting="endLeadSeconds" aria-label="下课前提醒秒数"><output>${alerts.endLeadSeconds} 秒</output></label>
        <div class="dos-row dos-course-sound-row"><strong>课程提醒声音</strong><button class="dos-switch" role="switch" aria-checked="${alerts.sound}" data-action="course-alert-toggle" aria-label="课程提醒声音"><span></span></button></div>
      </div></section>`;
  }
  if (cat === 'media') {
    return `<section class="dos-settings-panel-section"><h2>媒体与播放</h2>
      <div class="dos-row-list">
        <label class="dos-row"><strong>默认视图</strong><select data-md-pref="default_view">${[['single', '单媒体'], ['grid', '网格'], ['honeycomb', '蜂窝'], ['filmstrip', '胶片']].map(([id, label]) => `<option value="${id}" ${md.default_view === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="dos-row"><strong>图片默认填充</strong><select data-md-pref="default_fit">${[['contain', '完整包含（推荐）'], ['cover', '铺满裁切']].map(([id, label]) => `<option value="${id}" ${md.default_fit === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="dos-row"><strong>控制栏自动隐藏</strong><button class="dos-switch" role="switch" aria-checked="${md.capsule_auto_hide}" data-md-toggle="capsule_auto_hide" aria-label="控制栏自动隐藏"><span></span></button></div>
        <div class="dos-row"><strong>媒体自动轮播</strong><button class="dos-switch" role="switch" aria-checked="${md.slideshow_enabled}" data-md-toggle="slideshow_enabled" aria-label="媒体自动轮播"><span></span></button></div>
      </div></section>`;
  }
  if (cat === 'upload') {
    return `<section class="dos-settings-panel-section" data-settings-section="upload"><h2>连接与回传 · 最近画面回传</h2>
      <p class="dos-setting-note">开启后，本终端将按设定间隔向管理端回传一张静态画面快照（用于管理端“最近画面”核对），不会开启持续实时视频流；您可随时停止并撤销屏幕共享授权。</p>
      <div class="dos-row-list">
        <div class="dos-row"><strong>启用最近画面回传</strong><button class="dos-switch" role="switch" aria-checked="${activeUpload}" data-action="frame-upload-toggle" aria-label="启用最近画面回传"><span></span></button></div>
        <div class="dos-row"><strong>本机权限状态</strong><span>${escapeHtml(framePermissionSummary())}</span></div>
        <label class="dos-row"><strong>回传间隔</strong><select data-frame-pref="intervalSec">${[[10, '每 10 秒'], [30, '每 30 秒（推荐）'], [60, '每 60 秒'], [300, '每 5 分钟'], [0, '仅手动回传']].map(([val, label]) => `<option value="${val}" ${fu.intervalSec === val ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="dos-row"><strong>切换应用时自动回传</strong><button class="dos-switch" role="switch" aria-checked="${fu.uploadOnSwitch}" data-action="frame-upload-on-switch" aria-label="切换应用时自动回传"><span></span></button></div>
        <label class="dos-row"><strong>画面压缩质量</strong><select data-frame-pref="quality">${[['standard', '标准清晰'], ['compact', '省流压缩']].map(([val, label]) => `<option value="${val}" ${fu.quality === val ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="dos-row"><strong>最近回传成功时间</strong><span>${escapeHtml(formatFrameTime(fu.lastSuccessAt))}</span></div>
      </div>
      <div class="dos-settings-transfer-actions" style="margin-top:14px">
        <button type="button" class="dos-action dos-action--primary" data-action="frame-upload-now" ${activeUpload ? '' : 'disabled'}>立即回传一次</button>
        ${activeUpload ? '<button type="button" class="dos-action" data-action="frame-upload-revoke">撤销授权并停止</button>' : ''}
      </div>
      ${fu.lastError ? `<p class="dos-setting-note" style="color:#ff3b30">最近异常：${escapeHtml(fu.lastError)}</p>` : ''}
    </section>`;
  }
  if (cat === 'motion') {
    return `<section class="dos-motion-studio" aria-labelledby="dos-motion-title"><header class="dos-motion-heading"><div><h2 id="dos-motion-title">动态效果</h2><p>仅保存在此终端的 Display OS 偏好中</p></div><button class="dos-switch" role="switch" aria-checked="${motion.enabled}" data-action="motion-toggle" aria-label="启用动态效果"><span></span></button></header><div class="dos-motion-preview-stage" data-motion-preview-stage data-preview-frame="0" aria-live="polite"><span>${escapeHtml(selectedEffect.label)}预览</span><strong data-motion-preview-copy>知识展示 → 综合信息</strong><button class="dos-action" data-action="motion-preview" aria-label="预览当前动态效果" ${motion.enabled ? '' : 'disabled'}>预览当前效果</button></div><p class="dos-motion-current">当前：${escapeHtml(selectedEffect.label)} · ${DISPLAY_MOTION_PROFILES.find(item => item.id === motion.profile)?.label || '均衡'}${motion.effectiveProfile !== motion.profile ? `（实际采用${motion.effectiveProfile === 'performance' ? '性能' : '均衡'}级别）` : ''}</p><div class="dos-motion-effects" aria-label="场景切换效果">${DISPLAY_MOTION_EFFECTS.map(item => `<button class="dos-motion-effect" data-action="motion-effect" data-value="${item.id}" aria-pressed="${motion.effect === item.id}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.description)}</span><small>用于真实工作区切换</small></button>`).join('')}</div><div class="dos-motion-profiles" role="group" aria-label="动效性能级别">${DISPLAY_MOTION_PROFILES.map(item => `<button class="dos-motion-profile" data-action="motion-profile" data-value="${item.id}" aria-pressed="${motion.profile === item.id}">${item.label}</button>`).join('')}</div><label class="dos-motion-range"><span>切换时长</span><input type="range" min="600" max="1200" step="50" value="${motion.duration}" data-motion-setting="duration"><output>${motion.duration} ms</output></label><label class="dos-motion-range"><span>动效强度</span><input type="range" min="10" max="100" step="5" value="${motion.intensity}" data-motion-setting="intensity"><output>${motion.intensity}%</output></label><div class="dos-row dos-motion-reduced"><strong>遵循系统减少动态效果</strong><button class="dos-switch" role="switch" aria-checked="${motion.respectReducedMotion}" data-action="motion-reduced" aria-label="遵循系统减少动态效果"><span></span></button></div><p class="dos-setting-note">设备开启减少动态效果或选择“性能”时，工作区切换会自动降为轻量反馈。</p></section>`;
  }
  return `<section class="dos-settings-panel-section"><h2>系统与配置快照</h2>
    <div class="dos-row-list">
      <button type="button" class="dos-row dos-settings-entry" data-open-app="scenes"><strong>工作区与教学场景</strong><span>打开场景管理 ${icon('chevron-right')}</span></button>
      <button type="button" class="dos-row dos-settings-entry" data-open-app="diagnostics"><strong>运行诊断</strong><span>查看系统状态 ${icon('chevron-right')}</span></button>
    </div>
    <section class="dos-settings-transfer" aria-labelledby="dos-snapshot-title" style="margin-top:16px"><header><div><h3 id="dos-snapshot-title">配置快照</h3><p>可迁移 Display OS 本地偏好和场景；保存到服务器后可由管理员复制到其他终端，不包含账号凭据或知识内容。</p></div></header><div class="dos-settings-transfer-actions"><button class="dos-action" data-action="snapshot-export">${icon('download')}导出快照</button><button class="dos-action" data-action="snapshot-import">${icon('upload')}导入到本终端</button><button class="dos-action" data-action="snapshot-upload">保存到服务器</button></div><input type="file" accept="application/json,.json" data-settings-snapshot-file hidden></section>
  </section>`;
}

function renderSettings() {
  if (settingsSubpage === 'clock') {
    if (clockStudioRuntime) renderClockSettingsPage();
    else void ensureAppRuntime('clock').then(renderClockSettingsPage).catch(error => setStatus(`时钟设置暂时无法打开：${error.message}`, 'error', 4500));
    return;
  }
  ensureSceneSystem();
  if (!SETTINGS_CATEGORIES.some(c => c.id === settingsCategory)) settingsCategory = 'display';
  primarySurface.innerHTML = `<section class="dos-app-view dos-settings-app dos-settings-2col-shell">${makeHeader('Display OS 系统设置', '左右分栏本地偏好与连接回传')}
    <div class="dos-settings-2col">
      <nav class="dos-settings-sidebar" aria-label="设置分类">
        ${SETTINGS_CATEGORIES.map(c => `<button type="button" class="dos-settings-cat-btn" data-settings-cat="${c.id}" aria-current="${settingsCategory === c.id ? 'page' : 'false'}">${icon(c.icon)}<span>${escapeHtml(c.label)}</span></button>`).join('')}
      </nav>
      <div class="dos-settings-content" id="dos-settings-content">${renderSettingsCategoryBody(settingsCategory)}</div>
    </div>
  </section>`;
  finishPrimaryRender();
}

function currentSettingsSnapshot(){
  ensureSceneSystem();
  let readingLayout='editorial';try{readingLayout=localStorage.getItem(`classnote.display-os.reading-layout.${terminalId}`)||'editorial';}catch{}
  return settingsSnapshotRuntime.createDisplaySettingsSnapshot({clock:readClockPreferences(),windows:windowManager.snapshot,motion:motionController.snapshot(),liveActivities:readLiveActivityPreferences(),whiteboard:readBoardPreferences(),readingLayout,scenes:sceneManager,automation:automationEngine,focus:focusMode,focusPreferences,activeSceneId:currentSceneId});
}
function downloadSettingsSnapshot(){
  try{const data=settingsSnapshotRuntime.exportDisplaySettingsSnapshot(currentSettingsSnapshot()),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=`classnote-display-os-settings-${new Date().toISOString().slice(0,10)}.json`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);setStatus('Display OS 配置快照已导出。','info',2500);}
  catch(error){setStatus(`配置快照导出失败：${error.message}`,'error',5000);}
}
function serverSnapshotPayloadFromLocal(snapshot){
  const sceneIds=new Set(snapshot.classroom.scenes.scenes.map(scene=>scene.id));
  return {
    format:'classnote-display-os-server-snapshot',version:1,
    settings:config(),
    scenes:snapshot.classroom.scenes.scenes.filter(scene=>sceneIds.has(scene.id)).map(scene=>({id:scene.id,name:scene.name,description:scene.description||'',appId:scene.appId,secondaryAppId:scene.secondaryAppId||null,layout:scene.layout,focusMode:scene.focusMode===true,motionProfile:scene.motionProfile})),
    automation:{paused:true,rules:snapshot.classroom.automation.rules.map(rule=>({id:rule.id,name:rule.name,enabled:false,priority:rule.priority,sceneId:rule.sceneId,trigger:rule.trigger,conditions:rule.conditions,actions:rule.actions,skipWhileWhiteboard:rule.skipWhileWhiteboard,skipWhileLocked:rule.skipWhileLocked,updatedAt:rule.updatedAt}))},
    preferences:{motion:snapshot.preferences.motion,liveActivities:snapshot.preferences.liveActivities,focus:snapshot.classroom.focusPreferences,readingLayout:snapshot.preferences.readingLayout,clock:snapshot.preferences.clock}
  };
}
async function uploadSettingsSnapshot(){
  if(preview||embeddedApp){setStatus('预览或嵌入模式不能上传配置快照。','error',4000);return;}
  try{
    const payload=serverSnapshotPayloadFromLocal(currentSettingsSnapshot());
    const name=`${currentState?.class_info?.name||'班级'} · ${new Date().toLocaleString('zh-CN')}`;
    const result=await api('/api/display/config-snapshot/upload',{method:'POST',body:{name,payload}});
    activityCenter.push({category:'settings',title:'配置快照已保存到服务器',detail:`${result.name}：${result.scenes} 个场景、${result.rules} 条规则（暂停）。管理员可在管理端复制到其他终端。`,dedupeKey:`snapshot-upload:${result.id}`});
    if($('.dos-notification-list',overlayRoot))renderNotificationList();
    setStatus(`配置快照已保存到服务器：${result.scenes} 个场景、${result.rules} 条规则。`,'info',5000);
  }catch(error){setStatus(`配置快照上传失败：${error.message}`,'error',6000);}
}
function showSettingsSnapshotPreview(snapshot,fileName){
  motionController.cancel();
  importedSettingsSnapshot=snapshot;
  const className=currentState?.class_info?.name||currentState?.class_info?.class_name||'当前班级';
  const current=currentSettingsSnapshot();
  const clockName=id=>clockStudioRuntime.CLOCK_STYLES.find(([style])=>style===id)?.[1]||'默认样式';
  overlayRoot.innerHTML=`<div class="dos-dialog-backdrop" data-snapshot-backdrop><section class="dos-dialog dos-snapshot-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-snapshot-confirm-title"><h2 id="dos-snapshot-confirm-title">导入 Display OS 配置？</h2><p>文件：${escapeHtml(fileName)}<br>目标：${escapeHtml(className)} · 本终端</p><div class="dos-snapshot-diff"><div><span>主工作区</span><strong>${escapeHtml(appTitle(current.preferences.windows.mainApp))} → ${escapeHtml(appTitle(snapshot.preferences.windows.mainApp))}</strong></div><div><span>时钟样式</span><strong>${escapeHtml(clockName(current.preferences.clock.style))} → ${escapeHtml(clockName(snapshot.preferences.clock.style))}</strong></div><div><span>教学场景</span><strong>${current.classroom.scenes.scenes.length} → ${snapshot.classroom.scenes.scenes.length}</strong></div><div><span>自动化规则</span><strong>${current.classroom.automation.rules.length} → ${snapshot.classroom.automation.rules.length}（全部关闭）</strong></div></div><ul><li>将恢复白板、阅读及动效偏好。</li><li>将替换本班级在此终端的教学场景与自动化规则。</li><li>导入的自动化规则全部关闭并暂停，需要检查后手动启用。</li><li>不会修改服务端配置、Classic OS 设置、知识内容或终端凭据。</li></ul><div class="dos-dialog-actions"><button class="dos-action" data-action="snapshot-cancel">取消</button><button class="dos-action dos-action--primary" data-action="snapshot-confirm">确认导入</button></div></section></div>`;
  overlayRoot.querySelector('[data-action="snapshot-cancel"]')?.focus();
}
async function readSettingsSnapshotFile(input){
  const file=input.files?.[0];input.value='';if(!file)return;
  if(file.size>6*1024*1024){setStatus('配置文件超过 6 MiB 限制。','error',4000);return;}
  if(!preview&&currentSystem().active_system!=='display-os'){setStatus('只有当前正在运行 Display OS 时才能导入新版配置。','error',4000);return;}
  try{const text=await file.text(),snapshot=settingsSnapshotRuntime.validateDisplaySettingsSnapshot(text,{apps});showSettingsSnapshotPreview(snapshot,file.name);}
  catch(error){setStatus(`配置文件未通过校验：${error.message}`,'error',5000);}
}
function handleSettingsTransferClick(event){
  const control=event.target.closest('[data-action^="snapshot-"]');if(!control)return false;
  if(control.dataset.action==='snapshot-export'){downloadSettingsSnapshot();return true;}
  if(control.dataset.action==='snapshot-import'){primarySurface.querySelector('[data-settings-snapshot-file]')?.click();return true;}
  if(control.dataset.action==='snapshot-upload'){void uploadSettingsSnapshot();return true;}
  return false;
}
const BOARD_COLORS = ['#202124','#ffffff','#0a84ff','#34c759','#ff9f0a','#ff3b30','#af52de','#ff2d55','#5ac8fa','#ffd60a'];
const BOARD_PEN_TYPES = ['pen','pencil','marker','highlighter','brush','laser'];
const BOARD_BACKGROUNDS = ['white','cream','gray','green','blue','black','grid','lines','dots','graph','custom'];
const BOARD_PEN_DEFAULTS = Object.freeze({
  pen:{color:'#202124',width:4,opacity:1},
  pencil:{color:'#202124',width:3,opacity:.82},
  marker:{color:'#202124',width:9,opacity:.9},
  highlighter:{color:'#ffd60a',width:14,opacity:.55},
  brush:{color:'#202124',width:8,opacity:.94},
  laser:{color:'#ff3b30',width:7,opacity:1}
});
function normalizeBoardPen(source,fallback){
  const value=source&&typeof source==='object'?source:{};
  const color=typeof value.color==='string'&&/^#[0-9a-f]{6}$/i.test(value.color)?value.color.toLowerCase():fallback.color;
  const width=Number.isFinite(Number(value.width))?Math.max(1,Math.min(24,Number(value.width))):fallback.width;
  const opacity=Number.isFinite(Number(value.opacity))?Math.max(.1,Math.min(1,Number(value.opacity))):fallback.opacity;
  return{color,width,opacity};
}
function activeBoardPenPreferences(prefs=readBoardPreferences(),type=prefs.penType){
  if(!prefs.pens||typeof prefs.pens!=='object')prefs.pens={};
  if(!prefs.pens[type])prefs.pens[type]=normalizeBoardPen(null,BOARD_PEN_DEFAULTS[type]||BOARD_PEN_DEFAULTS.pen);
  return prefs.pens[type];
}
function selectBoardPen(prefs,type){
  if(!BOARD_PEN_TYPES.includes(type))return activeBoardPenPreferences(prefs);
  prefs.penType=type;
  const selected=activeBoardPenPreferences(prefs,type);
  Object.assign(prefs,selected);
  return selected;
}
function updateBoardPenPreference(prefs,key,value,type=prefs.penType){
  const selected=activeBoardPenPreferences(prefs,type);
  selected[key]=value;
  if(type===prefs.penType)prefs[key]=value;
  return selected;
}
function rememberBoardColor(prefs,color){
  const recent=Array.isArray(prefs.recentColors)?prefs.recentColors:[];
  prefs.recentColors=[color,...recent.filter(value=>value.toLowerCase()!==color.toLowerCase())].slice(0,6);
}
function updateBoardRecentColorControl(){
  const root=$('[data-board-recent-colors]');if(!root)return;const prefs=readBoardPreferences(),selected=activeBoardPenPreferences(prefs),colors=prefs.recentColors.filter(color=>!BOARD_COLORS.includes(color));
  root.hidden=!colors.length;root.innerHTML=colors.map(color=>`<button class="dos-board-swatch" data-board-color="${color}" aria-label="最近使用的画笔颜色 ${color}" aria-pressed="${selected.color.toLowerCase()===color.toLowerCase()}" style="--swatch:${color}"></button>`).join('');
}
function readBoardPreferences() {
  if (boardPreferences) return boardPreferences;
  const pens=Object.fromEntries(BOARD_PEN_TYPES.map(type=>[type,{...BOARD_PEN_DEFAULTS[type]}]));
  const defaults = { penType:'pen', pens, recentColors:[], shapeType:'rectangle', color:'#202124', width:4, opacity:1, eraserWidth:24, eraserMode:'area', background:'white', backgroundColor:'#ffffff' };
  try {
    const saved = JSON.parse(localStorage.getItem(`classnote.display-os.whiteboard.${terminalId}`) || 'null');
    if (saved && typeof saved === 'object') {
      if (BOARD_PEN_TYPES.includes(saved.penType)) defaults.penType = saved.penType;
      if (['line','rectangle','ellipse','triangle','arrow','ruler','protractor','compass','axes'].includes(saved.shapeType)) defaults.shapeType = saved.shapeType;
      if(saved.pens&&typeof saved.pens==='object')for(const type of BOARD_PEN_TYPES)defaults.pens[type]=normalizeBoardPen(saved.pens[type],BOARD_PEN_DEFAULTS[type]);
      else defaults.pens[defaults.penType]=normalizeBoardPen(saved,BOARD_PEN_DEFAULTS[defaults.penType]);
      if (Array.isArray(saved.recentColors)) defaults.recentColors=[...new Set(saved.recentColors.filter(value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)).map(value=>value.toLowerCase()))].slice(0,6);
      if (Number.isFinite(Number(saved.eraserWidth))) defaults.eraserWidth = Math.max(8,Math.min(72,Number(saved.eraserWidth)));
      if (['area','stroke'].includes(saved.eraserMode)) defaults.eraserMode = saved.eraserMode;
      if (BOARD_BACKGROUNDS.includes(saved.background)) defaults.background = saved.background;
      else if (saved.background === 'dark') defaults.background = 'black';
      if(typeof saved.backgroundColor==='string'&&/^#[0-9a-f]{6}$/i.test(saved.backgroundColor))defaults.backgroundColor=saved.backgroundColor.toLowerCase();
    }
  } catch { /* Local preferences are optional; safe defaults remain available. */ }
  Object.assign(defaults,defaults.pens[defaults.penType]);
  boardPreferences = defaults;
  return defaults;
}
function saveBoardPreferences() {
  if (!boardPreferences) return;
  try { localStorage.setItem(`classnote.display-os.whiteboard.${terminalId}`,JSON.stringify(boardPreferences)); } catch { /* A private browsing storage limit must not block drawing. */ }
}
function newBoardPage({ title, history, redo, background, backgroundColor } = {}) {
  const prefs=readBoardPreferences();
  return { id:crypto.randomUUID?.() || `page_${Date.now()}_${Math.random().toString(36).slice(2)}`, title:title || `页面 ${boardPages.length+1}`, history:history || [], redo:redo || [], background:background || prefs.background, backgroundColor:backgroundColor||prefs.backgroundColor };
}
function ensureBoardPages() {
  if (!boardPages.length) { boardPageIndex=0; boardPages=[newBoardPage()]; }
  boardPageIndex=Math.max(0,Math.min(boardPageIndex,boardPages.length-1));
}
function syncRemoteBoardDocument(documentValue,revision){
  if(!documentValue||!Array.isArray(documentValue.pages)||!documentValue.pages.length)return false;
  const pages=documentValue.pages.slice(0,50).map((page,index)=>normalizeRemoteWhiteboardPage(page,index));
  const pageIds=documentValue.pages.slice(0,50).map(page=>page.id);
  boardPages=pages.map(page=>newBoardPage(page));
  const activeIndex=pageIds.indexOf(documentValue.active_page_id);
  boardPageIndex=Math.max(0,activeIndex);
  boardRemoteRevision=Number(revision)||0;
  boardRemoteControlled=true;
  boardContext=null;
  return true;
}
function currentBoardPage() { ensureBoardPages(); return boardPages[boardPageIndex]; }
function closeBoardPanels({force=false}={}) {
  const settings=$('#dos-board-settings-panel'), pages=$('#dos-board-pages-panel');
  if(settings && (force || !boardPanelPinned))settings.hidden=true;
  if(pages)pages.hidden=true;
  $('#dos-board-toolbar')?.querySelectorAll('[aria-expanded]').forEach(button=>{
    if(!force && boardPanelPinned && !settings?.hidden && button.getAttribute('aria-expanded')==='true')return;
    button.setAttribute('aria-expanded','false');
  });
  $('#dos-board-toolbar [data-action="board-pages"]')?.setAttribute('aria-expanded','false');
}
function setBoardSettingsPanel(tool,open) {
  const panel=$('#dos-board-settings-panel');
  if(!panel)return;
  if(open)syncBoardSettingsControls(tool);
  panel.hidden=!open;
  panel.querySelectorAll('[data-board-settings]').forEach(section=>{section.hidden=section.dataset.boardSettings!==tool;});
  $('#dos-board-toolbar')?.querySelectorAll('[data-action="board-pen"],[data-action="board-eraser"],[data-action="board-shape"],[data-action="board-rulers"],[data-action="board-math"]').forEach(button=>button.setAttribute('aria-expanded',String(open&&button.dataset.action===`board-${tool}`)));
}
function syncBoardSettingsControls(tool){
  const panel=$('#dos-board-settings-panel'),prefs=readBoardPreferences();if(!panel)return;
  if(tool==='pen'){
    const type=boardContext?.penType||prefs.penType,pen=activeBoardPenPreferences(prefs,type);
    updateBoardRecentColorControl();
    panel.querySelectorAll('[data-board-pen-type]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardPenType===type)));
    panel.querySelectorAll('[data-board-color]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardColor.toLowerCase()===pen.color.toLowerCase())));
    const color=panel.querySelector('[data-board-custom-color]'),width=panel.querySelector('[data-board-width]'),opacity=panel.querySelector('[data-board-opacity]');
    if(color)color.value=pen.color;
    if(width){width.value=String(pen.width);width.nextElementSibling.value=`${pen.width}px`;}
    if(opacity){opacity.value=String(Math.round(pen.opacity*100));opacity.nextElementSibling.value=`${Math.round(pen.opacity*100)}%`;}
  }else if(tool==='eraser'){
    panel.querySelectorAll('[data-board-eraser-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardEraserMode===prefs.eraserMode)));
    const width=panel.querySelector('[data-board-eraser-width]');if(width){width.value=String(prefs.eraserWidth);width.nextElementSibling.value=`${prefs.eraserWidth}px`;}
  }else if(tool==='shape'){
    panel.querySelectorAll('[data-board-background]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardBackground===currentBoardPage().background)));
    const color=panel.querySelector('[data-board-custom-background]');if(color)color.value=currentBoardPage().backgroundColor||prefs.backgroundColor;
  }
}
function renderBoardPagePanel() {
  const panel=$('#dos-board-pages-panel');if(!panel)return;
  panel.innerHTML=`<div class="dos-board-pages-heading"><strong>白板页面管理</strong><span>${boardPages.length} 页</span></div>
    <div class="dos-board-page-list">${boardPages.map((page,index)=>{
      const strokeCount = Array.isArray(page.history) ? page.history.filter(s => s && !['clear-page','erase-strokes'].includes(s.tool)).length : 0;
      return `<div class="dos-board-page-item" data-current="${index===boardPageIndex}">
        <button class="dos-board-page-thumb-btn" data-action="board-page-select" data-page-index="${index}">
          <span class="dos-board-page-thumb" data-bg="${page.background||'white'}">${index+1}</span>
          <span class="dos-board-page-meta"><strong>${escapeHtml(page.title)}</strong><small>${strokeCount} 项笔迹</small></span>
        </button>
        <span class="dos-board-page-ops"><button data-action="board-page-up" data-page-index="${index}" aria-label="上移" ${index===0?'disabled':''}>${icon('chevron-up')}</button><button data-action="board-page-down" data-page-index="${index}" aria-label="下移" ${index===boardPages.length-1?'disabled':''}>${icon('chevron-down')}</button><button data-action="board-page-duplicate" data-page-index="${index}" aria-label="复制页面">${icon('copy')}</button>${boardPages.length>1?`<button data-action="board-page-delete" data-page-index="${index}" aria-label="删除页面">${icon('trash-2')}</button>`:''}</span>
      </div>`;
    }).join('')}</div>
    <div class="dos-board-export-row">
      <button type="button" class="dos-action" data-action="board-export-png">${icon('download')}<span>导出本页 PNG</span></button>
      <button type="button" class="dos-action dos-action--primary" data-action="board-export-pdf">${icon('file-text')}<span>导出全部 PDF</span></button>
    </div>`;
}
function renderWhiteboard() {
  boardResizeObserver?.disconnect();
  boardResizeObserver=null;
  if(boardContext?.laserTimer)window.clearTimeout(boardContext.laserTimer);
  if(boardResizeFrame){cancelAnimationFrame(boardResizeFrame);boardResizeFrame=0;}
  if(boardRemoteControlled&&currentState?.whiteboard?.remote_active&&Number(currentState.whiteboard.revision)!==boardRemoteRevision&&currentState.whiteboard.document){syncRemoteBoardDocument(currentState.whiteboard.document,currentState.whiteboard.revision);}
  ensureBoardPages();
  const page=currentBoardPage(), previous=boardContext, prefs=readBoardPreferences();
  const tool=previous?.tool || 'pen';
  const active = previous?.penType || prefs.penType;
  const activePrefs=activeBoardPenPreferences(prefs,active);
  const colors=BOARD_COLORS.map(color=>`<button class="dos-board-swatch" data-board-color="${color}" aria-label="画笔颜色 ${color}" aria-pressed="${activePrefs.color.toLowerCase()===color.toLowerCase()}" style="--swatch:${color}"></button>`).join('');
  const recentColors=prefs.recentColors.filter(color=>!BOARD_COLORS.includes(color)).map(color=>`<button class="dos-board-swatch" data-board-color="${color}" aria-label="最近使用的画笔颜色 ${color}" aria-pressed="${activePrefs.color.toLowerCase()===color.toLowerCase()}" style="--swatch:${color}"></button>`).join('');
  const shapeButtons=[['line','直线','minus'],['rectangle','矩形','square'],['ellipse','椭圆','circle'],['triangle','三角形','triangle'],['arrow','箭头','arrow-up-right'],['ruler','直尺','ruler'],['protractor','量角器','circle'],['compass','圆规','circle'],['axes','坐标轴','axis-3d']].map(([id,label,glyph])=>`<button data-board-shape="${id}" aria-pressed="${prefs.shapeType===id}">${icon(glyph)}<span>${label}</span></button>`).join('');
  primarySurface.innerHTML=`<section class="dos-app-view dos-board-app" data-immersive-collapsed="${boardImmersiveCollapsed}"><div class="dos-board" id="dos-board" data-background="${page.background}" data-remote-controlled="${boardRemoteControlled}" style="--board-custom-background:${/^#[0-9a-f]{6}$/i.test(page.backgroundColor||'')?page.backgroundColor:'#ffffff'}">${boardRemoteControlled?`<div id="dos-board-remote-banner" class="dos-board-remote-banner" data-remote-active="${Boolean(currentState?.whiteboard?.remote_active)}" role="status">${currentState?.whiteboard?.remote_active?'管理端正在远程控制白板':'远程白板会话已结束 · 画布只读'}</div>`:''}<canvas id="dos-board-canvas" aria-label="白板绘图区域"></canvas><canvas id="dos-board-preview-canvas" aria-hidden="true"></canvas><div id="dos-board-tools-overlay" class="dos-board-tools-overlay"></div><div id="dos-board-text-layer" class="dos-board-text-layer" hidden></div><input type="file" id="dos-board-image-input" accept="image/*" hidden>
    <div id="dos-board-settings-panel" class="dos-board-settings-panel" hidden>
      <div class="dos-board-panel-bar"><span>工具属性</span><button type="button" class="dos-board-pin-btn" data-action="board-panel-pin" aria-pressed="${boardPanelPinned}">${boardPanelPinned?'已固定':'固定面板'}</button></div>
      <section data-board-settings="pen" ${tool==='pen'?'':'hidden'}><div class="dos-board-tool-types" role="group" aria-label="画笔类型">${[['pen','圆珠笔','pen-tool'],['pencil','铅笔','pencil'],['marker','马克笔','highlighter'],['highlighter','荧光笔','highlighter'],['brush','毛笔','paintbrush'],['laser','激光笔','pointer']].map(([id,label,glyph])=>`<button data-board-pen-type="${id}" aria-pressed="${active===id}">${icon(glyph)}<span>${label}</span></button>`).join('')}</div>
        <div class="dos-board-colors" role="group" aria-label="常用颜色">${colors}</div><div class="dos-board-recent-colors" data-board-recent-colors role="group" aria-label="最近使用的颜色" ${recentColors?'':'hidden'}>${recentColors}</div>
        <label class="dos-board-custom-color"><span>自定义 HEX</span><input type="text" inputmode="text" maxlength="7" pattern="#[0-9a-fA-F]{6}" placeholder="#202124" value="${activePrefs.color}" data-board-custom-color aria-label="自定义画笔颜色"></label>
        <label class="dos-board-size"><span>笔画粗细</span><input type="range" min="1" max="24" value="${activePrefs.width}" data-board-width><output>${activePrefs.width}px</output></label>
        <label class="dos-board-size"><span>透明度</span><input type="range" min="10" max="100" step="5" value="${Math.round(activePrefs.opacity*100)}" data-board-opacity><output>${Math.round(activePrefs.opacity*100)}%</output></label></section>
      <section data-board-settings="eraser" ${tool==='eraser'?'':'hidden'}><div class="dos-board-eraser-modes" role="group" aria-label="擦除方式"><button type="button" data-board-eraser-mode="area" aria-pressed="${prefs.eraserMode==='area'}">区域擦除</button><button type="button" data-board-eraser-mode="stroke" aria-pressed="${prefs.eraserMode==='stroke'}">整笔擦除</button></div><label class="dos-board-size"><span>橡皮大小</span><input type="range" min="8" max="72" step="2" value="${prefs.eraserWidth}" data-board-eraser-width><output>${prefs.eraserWidth}px</output></label><p class="dos-board-setting-note">区域擦除按接触范围擦除；整笔擦除删除命中的完整笔迹或图形。</p></section>
      <section data-board-settings="shape" ${tool==='shape'?'':'hidden'}><div class="dos-board-shapes" role="group" aria-label="几何图形">${shapeButtons}</div><div class="dos-board-backgrounds" role="group" aria-label="画布背景">${[['white','白色'],['cream','米色'],['gray','浅灰'],['green','黑板绿'],['blue','深蓝'],['black','纯黑'],['grid','网格'],['lines','横线'],['dots','点阵'],['graph','方格'],['custom','自定义色']].map(([id,label])=>`<button data-board-background="${id}" aria-pressed="${page.background===id}">${label}</button>`).join('')}</div><label class="dos-board-custom-color dos-board-custom-background"><span>背景 HEX</span><input type="text" inputmode="text" maxlength="7" pattern="#[0-9a-fA-F]{6}" placeholder="#ffffff" value="${/^#[0-9a-f]{6}$/i.test(page.backgroundColor||'')?page.backgroundColor:'#ffffff'}" data-board-custom-background aria-label="自定义画布背景颜色"></label><button class="dos-board-setting-action" data-action="board-clear">${icon('trash-2')}<span>清空本页</span></button></section>
      <section data-board-settings="rulers" hidden>
        <div class="dos-board-shapes" role="group" aria-label="互动教学尺规">
          ${TEACHING_TOOLS.map(t=>`<button type="button" data-board-teaching-tool="${t.id}" aria-pressed="${boardActiveTeachingTool?.type===t.id}"><span>${t.label}</span></button>`).join('')}
        </div>
        <p class="dos-board-setting-note">打开直尺或三角板后，可拖拽平移、旋转角度，沿边缘落笔自动吸附画直线；圆规支持调节半径并一键画圆。</p>
      </section>
      <section data-board-settings="math" hidden>
        <div class="dos-board-math-box">
          <div class="dos-board-math-row"><label><span>函数 f(x) =</span><input type="text" id="dos-board-fn-input" value="${escapeHtml(boardFunctionExpr)}" placeholder="例如 sin(x) 或 x^2 - 2x - 3"></label></div>
          <div class="dos-board-math-presets">${['sin(x)','cos(x)','x^2 - 2x - 3','2x + 1','1/x'].map(expr=>`<button type="button" data-board-fn-preset="${expr}">${expr}</button>`).join('')}</div>
          <div class="dos-board-math-actions">
            <button type="button" class="dos-action" data-action="board-insert-axes">插入坐标系</button>
            <button type="button" class="dos-action dos-action--primary" data-action="board-plot-fn">绘制函数图像</button>
          </div>
          <p class="dos-board-setting-note" id="dos-board-fn-error" hidden style="color:#ff3b30"></p>
        </div>
      </section>
    </div><div id="dos-board-pages-panel" class="dos-board-pages-panel" hidden></div>
    <div id="dos-board-selection-toolbar" class="dos-board-selection-toolbar" hidden role="toolbar" aria-label="所选对象操作"><span>已选择对象</span><button data-action="board-object-copy" aria-label="复制所选对象">${icon('copy')}</button><button data-action="board-object-delete" aria-label="删除所选对象">${icon('trash-2')}</button><button data-action="board-selection-clear" aria-label="取消选择">${icon('x')}</button></div>
    <div id="dos-board-toolbar" class="dos-board-toolbar"><div class="dos-board-tools-left"><button class="dos-board-home" type="button" data-action="home" aria-label="返回大屏桌面" title="返回大屏桌面">${icon('arrow-left')}</button><button data-action="board-undo" aria-label="撤销" ${page.history.length?'':'disabled'}>${icon('undo-2')}</button><button data-action="board-redo" aria-label="重做" ${page.redo.length?'':'disabled'}>${icon('redo-2')}</button></div>
      <div class="dos-board-tools-main">
        <button data-action="board-select" aria-label="选择对象" title="选择并移动对象" aria-pressed="${tool==='select'}">${icon('pointer')}</button>
        <button data-action="board-pen" aria-label="画笔" title="画笔（再次点击调参数）" aria-pressed="${tool==='pen'}" aria-expanded="false">${icon(active==='pencil'?'pencil':active==='highlighter'?'highlighter':active==='brush'?'paintbrush':active==='marker'?'highlighter':'pen-tool')}<i style="--swatch:${activePrefs.color}"></i></button>
        <button data-action="board-eraser" aria-label="橡皮擦" title="橡皮擦" aria-pressed="${tool==='eraser'}" aria-expanded="false">${icon('eraser')}</button>
        <button data-action="board-shape" aria-label="几何图形与背景" title="图形与背景" aria-pressed="${tool==='shape'}" aria-expanded="false">${icon(prefs.shapeType==='ellipse'?'circle':prefs.shapeType==='line'?'minus':prefs.shapeType==='arrow'?'arrow-up-right':prefs.shapeType==='triangle'?'triangle':'square')}</button>
        <button data-action="board-text" aria-label="文本输入" title="点击画布输入文本" aria-pressed="${tool==='text'}">${icon('type')}</button>
        <button data-action="board-sticky" aria-label="便签" title="点击画布添加便签" aria-pressed="${tool==='sticky'}">${icon('sticky-note')}</button>
        <button data-action="board-rulers" aria-label="教学尺规" title="直尺、三角板、量角器、圆规" aria-pressed="${Boolean(boardActiveTeachingTool)}" aria-expanded="false">${icon('ruler')}</button>
        <button data-action="board-math" aria-label="数学坐标系与函数" title="坐标系与函数绘图" aria-expanded="false">${icon('axis-3d')}</button>
        <button data-action="board-laser" aria-label="激光笔" title="临时激光指示（不保存笔迹）" aria-pressed="${tool==='laser'}">${icon('sparkles')}</button>
        <button data-action="board-image" aria-label="插入图片" title="插入本地图片">${icon('image')}</button>
      </div>
      <div class="dos-board-page-controls">
        <button data-action="board-page-prev" aria-label="上一页" ${boardPageIndex===0?'disabled':''}>${icon('chevron-left')}</button>
        <button data-action="board-pages" aria-label="管理白板页面与导出" aria-expanded="false">${boardPageIndex+1} / ${boardPages.length}</button>
        <button data-action="board-page-next" aria-label="下一页" ${boardPageIndex===boardPages.length-1?'disabled':''}>${icon('chevron-right')}</button>
        <button data-action="board-page-new" aria-label="新建白板页面">${icon('plus')}</button>
        <button data-action="board-immersive-toggle" aria-label="收起工具栏" title="沉浸收起工具栏">${icon('minimize-2')}</button>
      </div></div>
      <button type="button" class="dos-board-restore-fab" data-action="board-immersive-toggle" aria-label="展开白板工具栏" ${boardImmersiveCollapsed?'':'hidden'}>${icon('pen-tool')}<span>展开工具栏</span></button>
    </div></section>`;
  finishPrimaryRender();
  const canvas=$('#dos-board-canvas'),previewCanvas=$('#dos-board-preview-canvas'),bounds=canvas.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.max(1,Math.floor(bounds.width*dpr));canvas.height=Math.max(1,Math.floor(bounds.height*dpr));
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.lineCap='round';ctx.lineJoin='round';
  previewCanvas.width=canvas.width;previewCanvas.height=canvas.height;const previewCtx=previewCanvas.getContext('2d');previewCtx.scale(dpr,dpr);previewCtx.lineCap='round';previewCtx.lineJoin='round';
  boardContext={canvas,ctx,previewCanvas,previewCtx,dpr,width:bounds.width,height:bounds.height,tool,penType:active,shapeType:prefs.shapeType,color:activePrefs.color,opacity:activePrefs.opacity,brushWidth:activePrefs.width,eraserWidth:prefs.eraserWidth,eraserMode:prefs.eraserMode,drawing:false,currentStroke:null,selectedObjectId:null,selectedObjectIds:[],selectionDrag:null,selectionLasso:null,history:page.history,redo:page.redo,page};
  redrawBoard();
  renderBoardTeachingToolOverlay();
  $('#dos-board-image-input')?.addEventListener('change', handleBoardImageFile);
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==undefined&&event.button!==0)return;
    if(boardRemoteControlled){event.preventDefault();setStatus(currentState?.whiteboard?.remote_active?'白板由管理端远程控制。':'远程白板会话已结束，请由管理端重新开始。','info',2500);return;}
    boardInitialToolTapPending=false;
    event.preventDefault();closeBoardPanels();
    try{canvas.setPointerCapture(event.pointerId);}catch{}
    let point=boardPoint(event,canvas);
    if(boardContext.tool==='text'||boardContext.tool==='sticky'){
      openBoardTextEditor(point, boardContext.tool==='sticky');
      return;
    }
    if(boardContext.tool==='pen' && boardActiveTeachingTool){
      const snapped = snapPointToRulerEdge(point, boardActiveTeachingTool);
      if(snapped.snapped){
        point = { x: snapped.x, y: snapped.y, nx: snapped.x / Math.max(1, boardContext.width), ny: snapped.y / Math.max(1, boardContext.height) };
      }
    }
    if(boardContext.tool==='select'){
      const objects=boardVisibleObjects(boardContext.history),currentIds=boardSelectedObjectIds(),current=currentIds.length===1?objects.find(item=>item.id===currentIds[0]):null,handle=event.shiftKey||event.metaKey||event.ctrlKey?null:current?boardSelectionHandleAt(current,point):null;
      const selected=handle?current:objects.slice().reverse().find(item=>boardStrokeHitTest(item,point,10)),additive=event.shiftKey||event.metaKey||event.ctrlKey;
      if(additive){
        if(selected){const next=currentIds.includes(selected.id)?currentIds.filter(id=>id!==selected.id):[...currentIds,selected.id];setBoardSelection(next);redrawBoard();return;}
        boardContext.selectionLasso={start:boardXY(point),current:boardXY(point),additive:true,baseIds:currentIds};drawBoardLasso();return;
      }
      if(!selected){setBoardSelection([]);boardContext.selectionLasso={start:boardXY(point),current:boardXY(point),additive:false,baseIds:[]};drawBoardLasso();return;}
      if(!currentIds.includes(selected.id))setBoardSelection([selected.id]);
      const selectedIds=boardSelectedObjectIds(),group=selectedIds.length>1;
      boardContext.selectionDrag={id:selected.id,ids:selectedIds,kind:!group&&handle?(handle==='rotate'?'rotate':'resize'):'move',handle,startX:event.clientX,startY:event.clientY,startPoint:boardXY(point),dx:0,dy:0,baseObject:group?null:structuredClone(selected),transform:null};
      drawBoardSelection();updateBoardSelectionUI();return;
    }
    setBoardSelection([]);updateBoardSelectionUI();
    const kind=boardContext.tool==='eraser'?'eraser':boardContext.tool==='shape'?'shape':boardContext.tool==='laser'?'laser':boardContext.penType;
    const pressure=event.pointerType==='pen'&&event.pressure>0?event.pressure:1;
    const stroke={id:crypto.randomUUID?.()||`stroke_${Date.now()}_${Math.random().toString(36).slice(2)}`,tool:kind==='eraser'&&boardContext.eraserMode==='stroke'?'erase-strokes':kind,shape:boardContext.shapeType,color:boardContext.color,width:kind==='eraser'?boardContext.eraserWidth:boardContext.brushWidth,opacity:boardContext.opacity,points:[{...point,pressure}]};
    if(stroke.tool==='erase-strokes'){
      boardContext.drawing=true;boardContext.currentStroke=stroke;boardContext.currentEraseTargets=new Set();collectBoardEraserTargets(point);drawBoardEraserCursor(point);
      return;
    }
    boardContext.drawing=true;boardContext.currentStroke=stroke;if(kind==='shape')drawBoardShapePreview();else if(kind==='laser')drawBoardDot(stroke,stroke.points[0],previewCtx);else{drawBoardDot(stroke,stroke.points[0]);if(kind==='eraser')drawBoardEraserCursor(point);}
  });
  canvas.addEventListener('pointermove',event=>{
    if(boardContext?.tool==='select'&&boardContext.selectionLasso){event.preventDefault();boardContext.selectionLasso.current=boardXY(boardPoint(event,canvas));drawBoardLasso();return;}
    if(boardContext?.tool==='select'&&boardContext.selectionDrag){event.preventDefault();const drag=boardContext.selectionDrag;drag.dx=event.clientX-drag.startX;drag.dy=event.clientY-drag.startY;if(drag.kind==='move')drawBoardSelection(drag.dx,drag.dy);else{drag.transform=boardSelectionTransform(drag,boardPoint(event,canvas));drawBoardSelection(0,0,boardApplyObjectTransform(drag.baseObject,drag.transform));}return;}
    if(!boardContext?.drawing||!boardContext.currentStroke){if(boardContext?.tool==='eraser'&&event.pointerType!=='touch')drawBoardEraserCursor(boardPoint(event,canvas));return;}
    event.preventDefault();let point=boardPoint(event,canvas),stroke=boardContext.currentStroke;
    if(boardContext.tool==='pen' && boardActiveTeachingTool){
      const snapped = snapPointToRulerEdge(point, boardActiveTeachingTool);
      if(snapped.snapped){
        point = { x: snapped.x, y: snapped.y, nx: snapped.x / Math.max(1, boardContext.width), ny: snapped.y / Math.max(1, boardContext.height) };
      }
    }
    const pressure=event.pointerType==='pen'&&event.pressure>0?event.pressure:1;
    if(stroke.tool==='erase-strokes'){stroke.points.push({...point,pressure});collectBoardEraserTargets(point);drawBoardEraserCursor(point);return;}
    if(stroke.tool==='shape'){stroke.points[1]={...point,pressure};drawBoardShapePreview();return;}
    stroke.points.push({...point,pressure});
    if(stroke.tool==='laser'){clearBoardPreview();drawBoardStroke(stroke,previewCtx);return;}
    drawBoardSegment(ctx,stroke,stroke.points[stroke.points.length-2],stroke.points[stroke.points.length-1]);
    if(stroke.tool==='eraser')drawBoardEraserCursor(point);
  });
  const finish=event=>{
    if(!boardContext)return;
    if(event.pointerId!=null&&canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
    if(boardContext.tool==='select'&&boardContext.selectionLasso){const lasso=boardContext.selectionLasso;boardContext.selectionLasso=null;clearBoardPreview();if(event.type==='pointercancel'){setBoardSelection(lasso.baseIds);redrawBoard();return;}const left=Math.min(lasso.start.x,lasso.current.x),right=Math.max(lasso.start.x,lasso.current.x),top=Math.min(lasso.start.y,lasso.current.y),bottom=Math.max(lasso.start.y,lasso.current.y),hits=right-left<4&&bottom-top<4?[]:boardVisibleObjects().filter(item=>{const bounds=boardObjectBounds(item);return bounds&&bounds.right>=left&&bounds.left<=right&&bounds.bottom>=top&&bounds.top<=bottom;}).map(item=>item.id);setBoardSelection(lasso.additive?[...new Set([...lasso.baseIds,...hits])]:hits);redrawBoard();updateBoardSelectionUI();return;}
    if(boardContext.tool==='select'&&boardContext.selectionDrag){
      const drag=boardContext.selectionDrag;boardContext.selectionDrag=null;
      if(event.type==='pointerup'&&Math.hypot(drag.dx,drag.dy)>=2){if(drag.kind==='move'){const targets=drag.ids||[drag.id],offset={dx:drag.dx/Math.max(1,boardContext.width),dy:drag.dy/Math.max(1,boardContext.height)};boardContext.history.push(targets.length>1?{tool:'move-objects',id:crypto.randomUUID?.()||`move_${Date.now()}`,targetIds:targets,...offset,points:[]}:{tool:'move-object',id:crypto.randomUUID?.()||`move_${Date.now()}`,targetId:drag.id,...offset,points:[]});}else if(drag.transform)boardContext.history.push({tool:'transform-object',id:crypto.randomUUID?.()||`transform_${Date.now()}`,targetId:drag.id,transform:drag.transform,points:[]});boardContext.redo.length=0;}
      redrawBoard();drawBoardSelection();updateBoardHistoryButtons();updateBoardSelectionUI();return;
    }
    if(!boardContext.drawing)return;
    boardContext.drawing=false;const stroke=boardContext.currentStroke;let committed=false;
    if(stroke?.tool==='shape'){clearBoardPreview();if(stroke.points.length>1&&Math.hypot(stroke.points[1].x-stroke.points[0].x,stroke.points[1].y-stroke.points[0].y)>=3){boardContext.history.push(stroke);committed=true;redrawBoard();}}
    else if(stroke?.tool==='erase-strokes'){const targetIds=[...(boardContext.currentEraseTargets||[])];if(targetIds.length){boardContext.history.push({tool:'erase-strokes',id:stroke.id,targetIds,points:[]});committed=true;redrawBoard();}clearBoardPreview();boardContext.currentEraseTargets=null;}
    else if(stroke?.tool==='laser'){clearBoardPreview();drawBoardStroke(stroke,previewCtx);window.clearTimeout(boardContext.laserTimer);boardContext.laserTimer=window.setTimeout(clearBoardPreview,900);}
    else if(stroke){boardContext.history.push(stroke);committed=true;}
    boardContext.currentStroke=null;if(committed)boardContext.redo.length=0;ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;updateBoardHistoryButtons();resizeBoard();
  };
  canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);canvas.addEventListener('lostpointercapture',finish);
  canvas.addEventListener('pointerleave',()=>{if(!boardContext?.drawing&&boardContext?.tool==='eraser')clearBoardPreview();});
  if(typeof ResizeObserver==='function'){
    boardResizeObserver=new ResizeObserver(resizeBoard);
    boardResizeObserver.observe(canvas.parentElement);
  }
}
function boardPoint(event,canvas){const rect=canvas.getBoundingClientRect();const x=Math.max(0,Math.min(rect.width,event.clientX-rect.left)),y=Math.max(0,Math.min(rect.height,event.clientY-rect.top));return{x,y,nx:rect.width?x/rect.width:0,ny:rect.height?y/rect.height:0};}
function boardXY(point){return{x:Number.isFinite(point?.nx)?point.nx*(boardContext?.width||1):Number(point?.x)||0,y:Number.isFinite(point?.ny)?point.ny*(boardContext?.height||1):Number(point?.y)||0};}
function boardStrokeAlpha(stroke){const opacity=Number.isFinite(Number(stroke?.opacity))?Math.max(0,Math.min(1,Number(stroke.opacity))):1;return opacity*(stroke?.tool==='highlighter'?.24:stroke?.tool==='pencil'?.68:stroke?.tool==='marker'?.88:stroke?.tool==='brush'?.9:1);}
function boardStrokeWidth(stroke,point){const pressure=Number.isFinite(Number(point?.pressure))?Math.max(.25,Math.min(1,Number(point.pressure))):1;const factor=stroke?.tool==='highlighter'?2.6:stroke?.tool==='marker'?1.9:stroke?.tool==='brush'?1.4:stroke?.tool==='pencil'?.78:1;const pressureFactor=['pen','brush'].includes(stroke?.tool)?(.35+.65*pressure):1;return Math.max(1,Number(stroke?.width)||1)*factor*pressureFactor;}
function drawBoardDot(stroke,point,target=boardContext?.ctx){if(!target)return;const location=boardXY(point);target.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';target.globalAlpha=boardStrokeAlpha(stroke);target.beginPath();target.arc(location.x,location.y,boardStrokeWidth(stroke,point)/2,0,Math.PI*2);target.fillStyle=stroke.color;target.fill();target.globalAlpha=1;target.globalCompositeOperation='source-over';}
function drawBoardSegment(target,stroke,fromPoint,toPoint){const from=boardXY(fromPoint),to=boardXY(toPoint);target.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';target.globalAlpha=boardStrokeAlpha(stroke);target.strokeStyle=stroke.color;target.lineWidth=(boardStrokeWidth(stroke,fromPoint)+boardStrokeWidth(stroke,toPoint))/2;target.lineCap=stroke.tool==='marker'?'square':'round';target.lineJoin='round';target.beginPath();target.moveTo(from.x,from.y);target.lineTo(to.x,to.y);target.stroke();target.globalAlpha=1;target.globalCompositeOperation='source-over';}
function drawBoardGeometry(ctx,stroke){
  if(!stroke?.points?.[0]||!stroke?.points?.[1])return false;
  const start=boardXY(stroke.points[0]),end=boardXY(stroke.points[1]),left=Math.min(start.x,end.x),right=Math.max(start.x,end.x),top=Math.min(start.y,end.y),bottom=Math.max(start.y,end.y),width=Math.max(1,right-left),height=Math.max(1,bottom-top),cx=(left+right)/2,cy=(top+bottom)/2,shape=stroke.shape||stroke.tool,line=(x1,y1,x2,y2)=>{ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);};
  ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=boardStrokeAlpha(stroke);ctx.strokeStyle=stroke.color||'#202124';ctx.lineWidth=Math.max(1,Number(stroke.width)||3);ctx.lineCap='round';ctx.lineJoin='round';ctx.translate(cx,cy);ctx.rotate(Number(stroke.rotation)||0);ctx.beginPath();
  if(shape==='rectangle'||shape==='rect')ctx.rect(-width/2,-height/2,width,height);
  else if(shape==='ellipse')ctx.ellipse(0,0,width/2,height/2,0,0,Math.PI*2);
  else if(shape==='triangle'){line(0,-height/2,width/2,height/2);line(width/2,height/2,-width/2,height/2);line(-width/2,height/2,0,-height/2);}
  else if(shape==='compass')ctx.ellipse(0,0,Math.min(width,height)/2,Math.min(width,height)/2,0,0,Math.PI*2);
  else if(shape==='protractor'){const radius=Math.min(width,height)/2;ctx.ellipse(0,0,radius,radius,Math.PI,Math.PI*2);line(-radius,0,radius,0);for(let degree=0;degree<=180;degree+=10){const angle=Math.PI+degree*Math.PI/180,inner=radius*(degree%30===0?.82:.9);line(Math.cos(angle)*inner,Math.sin(angle)*inner,Math.cos(angle)*radius,Math.sin(angle)*radius);}}
  else if(shape==='ruler'){line(-width/2,0,width/2,0);for(let index=0;index<=20;index++){const x=-width/2+width*index/20,mark=index%5===0?height*.24:height*.12;line(x,-height/2,x,-height/2+mark);}}
  else if(shape==='axes'){line(-width/2,0,width/2,0);line(0,height/2,0,-height/2);line(width/2,0,width/2-10,-5);line(width/2,0,width/2-10,5);line(0,-height/2,-5,-height/2+10);line(0,-height/2,5,-height/2+10);for(let x=-width/2+12;x<width/2;x+=12)line(x,-3,x,3);for(let y=-height/2+12;y<height/2;y+=12)line(-3,y,3,y);}
  else {line(-width/2,-height/2,width/2,height/2);if(shape==='arrow'){const angle=Math.atan2(end.y-start.y,end.x-start.x),head=Math.min(24,Math.max(10,Number(stroke.width||4)*3.5));line(width/2,height/2,width/2-head*Math.cos(angle-Math.PI/6),height/2-head*Math.sin(angle-Math.PI/6));line(width/2,height/2,width/2-head*Math.cos(angle+Math.PI/6),height/2-head*Math.sin(angle+Math.PI/6));}}
  ctx.stroke();ctx.restore();return true;
}
function drawBoardShape(ctx,stroke){drawBoardGeometry(ctx,stroke);}
function clearBoardPreview(){if(!boardContext?.previewCtx)return;const {previewCanvas,previewCtx,dpr}=boardContext;previewCtx.clearRect(0,0,previewCanvas.width/dpr,previewCanvas.height/dpr);}
function drawBoardShapePreview(){if(!boardContext?.currentStroke||boardContext.currentStroke.tool!=='shape')return;clearBoardPreview();drawBoardShape(boardContext.previewCtx,boardContext.currentStroke);}
function drawBoardStroke(stroke,target=boardContext?.ctx){
  if(!target||!stroke?.points?.length||['clear-page','erase-strokes','move-object','transform-object'].includes(stroke.tool))return;
  if(stroke.tool==='shape'||['line','arrow','rect','ellipse','ruler','triangle','protractor','compass','axes'].includes(stroke.tool)){drawBoardShape(target,stroke);return;}
  if(stroke.tool==='text'){const point=boardXY(stroke.points[0]),fontSize=Math.max(10,Math.min(128,Number(stroke.font_size)||32))*Math.max(.35,boardContext.width/1920);target.save();target.globalAlpha=boardStrokeAlpha(stroke);target.fillStyle=stroke.color||'#202124';target.font=`${fontSize}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;target.textBaseline='top';String(stroke.text||'').split(String.fromCharCode(10)).slice(0,8).forEach((line,index)=>target.fillText(line.slice(0,200),point.x,point.y+index*fontSize*1.25,Math.max(fontSize,boardContext.width*.6)));target.restore();return;}
  if(stroke.tool==='sticky'){
    const point=boardXY(stroke.points[0]), w=Math.max(140, Math.min(280, (boardContext?.width||1280)*0.19)), h=Math.max(110, w*0.72);
    target.save(); target.fillStyle=stroke.bg||'#fef08a'; target.strokeStyle='rgba(23,23,26,0.18)'; target.lineWidth=1.5;
    target.beginPath(); target.roundRect ? target.roundRect(point.x, point.y, w, h, 10) : target.rect(point.x, point.y, w, h); target.fill(); target.stroke();
    target.fillStyle='#1f2328'; target.font='600 15px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'; target.textBaseline='top';
    String(stroke.text||'便签').split('\n').slice(0,5).forEach((line,idx)=>target.fillText(line.slice(0,28), point.x+12, point.y+12+idx*21, w-24));
    target.restore(); return;
  }
  if(stroke.tool==='image'){const srcUrl=stroke.data_url|| (stroke.media_id ? `/api/media/image/${encodeURIComponent(String(stroke.media_id))}` : '');if(!srcUrl)return;const cacheKey=stroke.data_url?stroke.id:String(stroke.media_id);let image=boardImageCache.get(cacheKey);if(!image){image=new Image();boardImageCache.set(cacheKey,image);image.onload=()=>{if(activeApp==='whiteboard')redrawBoard();};image.onerror=()=>{boardImageCache.delete(cacheKey);setStatus('白板图片资源无法读取。','error',4000);};image.src=srcUrl;}if(image.complete&&image.naturalWidth&&stroke.points.length>1){const a=boardXY(stroke.points[0]),b=boardXY(stroke.points[1]);target.drawImage(image,Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(1,Math.abs(b.x-a.x)),Math.max(1,Math.abs(b.y-a.y)));}return;}
  drawBoardDot(stroke,stroke.points[0],target);for(let index=1;index<stroke.points.length;index++)drawBoardSegment(target,stroke,stroke.points[index-1],stroke.points[index]);
}
function boardVisibleHistory(history=boardContext?.history||[]){const lastClear=history.map(item=>item?.tool).lastIndexOf('clear-page');return lastClear<0?history:history.slice(lastClear+1);}
function boardSelectedObjectIds(){if(!boardContext)return[];const values=Array.isArray(boardContext.selectedObjectIds)?boardContext.selectedObjectIds:[];return [...new Set([...values,...(boardContext.selectedObjectId?[boardContext.selectedObjectId]:[])])];}
function setBoardSelection(ids=[]){if(!boardContext)return;const objects=new Set(boardVisibleObjects().map(item=>item.id));boardContext.selectedObjectIds=[...new Set(ids.filter(id=>typeof id==='string'&&objects.has(id)))];boardContext.selectedObjectId=boardContext.selectedObjectIds.at(-1)||null;}
function boardTranslateObject(item,offset){if(!offset||(!offset.x&&!offset.y))return item;return{...item,points:(item.points||[]).map(point=>({...point,nx:(Number.isFinite(point.nx)?point.nx:(Number(point.x)||0)/Math.max(1,boardContext.width))+offset.x,ny:(Number.isFinite(point.ny)?point.ny:(Number(point.y)||0)/Math.max(1,boardContext.height))+offset.y}))};}
function boardApplyObjectTransform(item,transform){if(!item?.points?.length||!transform)return item;const width=Math.max(1,boardContext?.width||1),height=Math.max(1,boardContext?.height||1),anchor={x:(Number(transform.anchor?.nx)||0)*width,y:(Number(transform.anchor?.ny)||0)*height},scaleX=Math.max(.1,Math.min(8,Number(transform.scaleX)||1)),scaleY=Math.max(.1,Math.min(8,Number(transform.scaleY)||1)),angle=Number(transform.rotate)||0,cos=Math.cos(angle),sin=Math.sin(angle),geometry=new Set(['shape','line','arrow','rect','rectangle','ellipse','ruler','triangle','protractor','compass','axes']);if(geometry.has(item.tool)&&angle)return{...item,rotation:(Number(item.rotation)||0)+angle};return{...item,points:item.points.map(point=>{const value=boardXY(point),scaled={x:anchor.x+(value.x-anchor.x)*scaleX,y:anchor.y+(value.y-anchor.y)*scaleY},dx=scaled.x-anchor.x,dy=scaled.y-anchor.y,x=anchor.x+dx*cos-dy*sin,y=anchor.y+dx*sin+dy*cos;return{...point,x,y,nx:x/width,ny:y/height};})};}
function boardVisibleObjects(history=boardContext?.history||[]){const visible=boardVisibleHistory(history),objects=new Map(),erased=new Set();for(const item of visible){if(item?.tool==='erase-strokes'){for(const id of item.targetIds||[])erased.add(id);continue;}if(item?.tool==='move-object'||item?.tool==='move-objects'){const ids=item.tool==='move-object'?[item.targetId]:item.targetIds||[];for(const id of ids){const object=objects.get(id);if(object)objects.set(id,boardTranslateObject(object,{x:Number(item.dx)||0,y:Number(item.dy)||0}));}continue;}if(item?.tool==='transform-object'){const object=objects.get(item.targetId);if(object)objects.set(item.targetId,boardApplyObjectTransform(object,item.transform));continue;}if(item?.tool==='add-objects'){for(const object of Array.isArray(item.objects)?item.objects:[])if(object?.id)objects.set(object.id,object);continue;}if(item?.id&&!['clear-page','eraser','laser'].includes(item.tool))objects.set(item.id,item);}return[...objects.values()].filter(item=>!erased.has(item.id));}
function boardObjectBounds(item){const points=(item?.points||[]).map(boardXY);if(!points.length)return null;let left=Math.min(...points.map(point=>point.x)),right=Math.max(...points.map(point=>point.x)),top=Math.min(...points.map(point=>point.y)),bottom=Math.max(...points.map(point=>point.y));if(item.tool==='text'){const size=Math.max(10,Math.min(128,Number(item.font_size)||32))*Math.max(.35,(boardContext?.width||1)/1920),lines=String(item.text||'').split(String.fromCharCode(10)).slice(0,8),ctx=boardContext?.ctx;ctx?.save();if(ctx)ctx.font=`${size}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;right=left+Math.max(size,...lines.map(line=>ctx?.measureText(line.slice(0,200)).width||line.length*size*.56));bottom=top+Math.max(size,lines.length*size*1.25);ctx?.restore();}const rotation=Number(item.rotation)||0;if(rotation&&points.length>1){const cx=(left+right)/2,cy=(top+bottom)/2,cos=Math.cos(rotation),sin=Math.sin(rotation),corners=[[left,top],[right,top],[left,bottom],[right,bottom]].map(([x,y])=>({x:cx+(x-cx)*cos-(y-cy)*sin,y:cy+(x-cx)*sin+(y-cy)*cos}));left=Math.min(...corners.map(point=>point.x));right=Math.max(...corners.map(point=>point.x));top=Math.min(...corners.map(point=>point.y));bottom=Math.max(...corners.map(point=>point.y));}return{left,top,right,bottom};}
function boardSelectionHandleAt(item,point){const bounds=boardObjectBounds(item);if(!bounds)return null;const pad=8,target=boardXY(point),handles=[{id:'nw',x:bounds.left-pad,y:bounds.top-pad},{id:'ne',x:bounds.right+pad,y:bounds.top-pad},{id:'sw',x:bounds.left-pad,y:bounds.bottom+pad},{id:'se',x:bounds.right+pad,y:bounds.bottom+pad},{id:'rotate',x:(bounds.left+bounds.right)/2,y:bounds.top-pad-24}];return handles.find(handle=>Math.hypot(target.x-handle.x,target.y-handle.y)<=12)?.id||null;}
function boardSelectionTransform(drag,point){const bounds=boardObjectBounds(drag.baseObject);if(!bounds)return null;const target=boardXY(point),width=Math.max(1,boardContext.width),height=Math.max(1,boardContext.height);if(drag.kind==='rotate'){const anchor={x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2},start=Math.atan2(drag.startPoint.y-anchor.y,drag.startPoint.x-anchor.x),end=Math.atan2(target.y-anchor.y,target.x-anchor.x);return{anchor:{nx:anchor.x/width,ny:anchor.y/height},scaleX:1,scaleY:1,rotate:end-start};}const corners={nw:{x:bounds.left,y:bounds.top,anchor:{x:bounds.right,y:bounds.bottom}},ne:{x:bounds.right,y:bounds.top,anchor:{x:bounds.left,y:bounds.bottom}},sw:{x:bounds.left,y:bounds.bottom,anchor:{x:bounds.right,y:bounds.top}},se:{x:bounds.right,y:bounds.bottom,anchor:{x:bounds.left,y:bounds.top}}},corner=corners[drag.handle]||corners.se;return{anchor:{nx:corner.anchor.x/width,ny:corner.anchor.y/height},scaleX:Math.max(.1,Math.min(8,Math.abs(target.x-corner.anchor.x)/Math.max(1,Math.abs(corner.x-corner.anchor.x)))),scaleY:Math.max(.1,Math.min(8,Math.abs(target.y-corner.anchor.y)/Math.max(1,Math.abs(corner.y-corner.anchor.y)))),rotate:0};}
function boardSelectionBounds(ids=boardSelectedObjectIds(),override=null){const lookup=new Map(boardVisibleObjects().map(item=>[item.id,item])),items=override?[override]:ids.map(id=>lookup.get(id)).filter(Boolean),bounds=items.map(boardObjectBounds).filter(Boolean);if(!bounds.length)return null;return{left:Math.min(...bounds.map(item=>item.left)),top:Math.min(...bounds.map(item=>item.top)),right:Math.max(...bounds.map(item=>item.right)),bottom:Math.max(...bounds.map(item=>item.bottom)),count:items.length};}
function drawBoardSelection(dx=0,dy=0,objectOverride=null){if(!boardContext?.previewCtx)return;clearBoardPreview();const bounds=boardSelectionBounds(boardSelectedObjectIds(),objectOverride);if(!bounds)return;const ctx=boardContext.previewCtx,left=bounds.left+dx,top=bounds.top+dy,right=bounds.right+dx,bottom=bounds.bottom+dy,pad=8,mid=(left+right)/2;ctx.save();ctx.strokeStyle='#007aff';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(left-pad,top-pad,Math.max(8,right-left)+pad*2,Math.max(8,bottom-top)+pad*2);ctx.setLineDash([]);ctx.fillStyle='#fff';if(bounds.count===1){for(const [x,y] of [[left-pad,top-pad],[right+pad,top-pad],[left-pad,bottom+pad],[right+pad,bottom+pad]]){ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.beginPath();ctx.moveTo(mid,top-pad);ctx.lineTo(mid,top-pad-20);ctx.stroke();ctx.beginPath();ctx.arc(mid,top-pad-24,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.restore();}
function drawBoardLasso(){if(!boardContext?.previewCtx||!boardContext.selectionLasso)return;clearBoardPreview();const {start,current}=boardContext.selectionLasso,ctx=boardContext.previewCtx,left=Math.min(start.x,current.x),top=Math.min(start.y,current.y),width=Math.abs(current.x-start.x),height=Math.abs(current.y-start.y);ctx.save();ctx.fillStyle='rgba(0,122,255,.10)';ctx.strokeStyle='#007aff';ctx.lineWidth=1;ctx.setLineDash([4,3]);ctx.fillRect(left,top,width,height);ctx.strokeRect(left,top,width,height);ctx.restore();}
function updateBoardSelectionUI(){const toolbar=$('#dos-board-selection-toolbar');if(!toolbar)return;const ids=boardSelectedObjectIds();toolbar.hidden=!ids.length;const label=toolbar.querySelector('span');if(label)label.textContent=ids.length>1?`已选择 ${ids.length} 个对象`:'已选择对象';}
function redrawBoard(){if(!boardContext)return;const {canvas,ctx,dpr,history}=boardContext;ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);const visible=boardVisibleHistory(history),objects=boardVisibleObjects(history),byId=new Map(objects.map(item=>[item.id,item]));for(const item of visible){if(item?.tool==='eraser'&&item.points?.length){drawBoardStroke(item,ctx);continue;}if(['clear-page','erase-strokes','move-object','move-objects','transform-object'].includes(item?.tool))continue;if(item?.tool==='add-objects'){for(const object of item.objects||[]){const stroke=byId.get(object?.id);if(stroke)drawBoardStroke(stroke,ctx);}continue;}const stroke=byId.get(item?.id);if(stroke)drawBoardStroke(stroke,ctx);}for(const id of boardContext.currentEraseTargets||[]){const stroke=byId.get(id);if(stroke)drawBoardStroke({...stroke,tool:'eraser',color:'#000',width:boardContext.eraserWidth},ctx);}ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;if(boardContext.tool==='select'){setBoardSelection(boardSelectedObjectIds());if(boardSelectedObjectIds().length)drawBoardSelection();else if(!boardContext.selectionLasso)clearBoardPreview();}else if(!boardContext.selectionLasso)clearBoardPreview();updateBoardSelectionUI();}
function boardSegmentDistance(point,a,b){const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy,t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length)):0;return Math.hypot(point.x-(a.x+t*dx),point.y-(a.y+t*dy));}
function boardStrokeHitTest(stroke,point,radius){
  if(!stroke?.points?.length)return false;
  const target=boardXY(point),points=stroke.points.map(boardXY),hitRadius=radius+(Number(stroke.width)||1)/2;
  if(stroke.tool==='text'){
    const size=Math.max(10,Math.min(128,Number(stroke.font_size)||32))*Math.max(.35,(boardContext?.width||1)/1920),lines=String(stroke.text||'').split(String.fromCharCode(10)).slice(0,8),ctx=boardContext?.ctx;
    ctx?.save();if(ctx)ctx.font=`${size}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;
    const width=Math.max(size,...lines.map(line=>ctx?.measureText(line.slice(0,200)).width||line.length*size*.56)),height=Math.max(size,lines.length*size*1.25),origin=points[0];ctx?.restore();
    return target.x>=origin.x-hitRadius&&target.x<=origin.x+width+hitRadius&&target.y>=origin.y-hitRadius&&target.y<=origin.y+height+hitRadius;
  }
  if(stroke.tool==='image'&&points.length>1){const [a,b]=points,left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);return target.x>=left-hitRadius&&target.x<=right+hitRadius&&target.y>=top-hitRadius&&target.y<=bottom+hitRadius;}
  const geometry=new Set(['shape','line','arrow','rect','rectangle','ellipse','ruler','triangle','protractor','compass','axes']),shape=stroke.tool==='shape'?stroke.shape:stroke.tool==='rect'?'rectangle':stroke.tool;
  if(geometry.has(stroke.tool)&&points.length>1){
    const [a,b]=points,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,rotation=Number(stroke.rotation)||0,cos=Math.cos(-rotation),sin=Math.sin(-rotation),dx=target.x-cx,dy=target.y-cy,hit={x:cx+dx*cos-dy*sin,y:cy+dx*sin+dy*cos},left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y),w=Math.max(1,right-left),h=Math.max(1,bottom-top),center={x:cx,y:cy};
    const edges=[];
    if(shape==='rectangle')edges.push([{x:left,y:top},{x:right,y:top}],[{x:right,y:top},{x:right,y:bottom}],[{x:right,y:bottom},{x:left,y:bottom}],[{x:left,y:bottom},{x:left,y:top}]);
    else if(shape==='triangle')edges.push([{x:cx,y:top},{x:right,y:bottom}],[{x:right,y:bottom},{x:left,y:bottom}],[{x:left,y:bottom},{x:cx,y:top}]);
    else if(shape==='ellipse'||shape==='compass'||shape==='protractor'){
      const radius=shape==='ellipse'?null:Math.min(w,h)/2,rx=shape==='ellipse'?w/2:radius,ry=shape==='ellipse'?h/2:radius,origin=shape==='ellipse'?center:{x:cx,y:cy};let previous={x:origin.x+rx,y:origin.y};
      for(let index=1;index<=48;index++){const angle=(shape==='protractor'?Math.PI+index/48*Math.PI:index/48*Math.PI*2),next={x:origin.x+Math.cos(angle)*rx,y:origin.y+Math.sin(angle)*ry};edges.push([previous,next]);previous=next;}
      if(shape==='protractor')edges.push([{x:cx-rx,y:cy},{x:cx+rx,y:cy}]);
    }else if(shape==='axes')edges.push([{x:left,y:cy},{x:right,y:cy}],[{x:cx,y:top},{x:cx,y:bottom}]);
    else if(shape==='ruler')edges.push([a,b]);
    else edges.push([a,b]);
    if(edges.some(([start,end])=>boardSegmentDistance(hit,start,end)<=hitRadius))return true;
    if(shape==='ruler'||shape==='protractor'||shape==='axes'){
      const inBounds=hit.x>=left-hitRadius&&hit.x<=right+hitRadius&&hit.y>=top-hitRadius&&hit.y<=bottom+hitRadius;
      return inBounds&&Math.min(Math.abs(hit.x-cx),Math.abs(hit.y-cy))<=hitRadius+4;
    }
    return false;
  }
  if(points.length===1)return Math.hypot(points[0].x-target.x,points[0].y-target.y)<=hitRadius;
  for(let index=1;index<points.length;index++)if(boardSegmentDistance(target,points[index-1],points[index])<=hitRadius)return true;
  return false;
}
function collectBoardEraserTargets(point){if(!boardContext?.currentEraseTargets)return;let changed=false;for(const stroke of boardVisibleObjects()){if(boardContext.currentEraseTargets.has(stroke.id))continue;if(boardStrokeHitTest(stroke,point,boardContext.eraserWidth/2)){boardContext.currentEraseTargets.add(stroke.id);changed=true;}}if(changed)redrawBoard();}
function drawBoardEraserCursor(point){if(!boardContext?.previewCtx)return;clearBoardPreview();const target=boardXY(point),ctx=boardContext.previewCtx,radius=boardContext.eraserWidth/2;ctx.save();ctx.globalAlpha=.8;ctx.strokeStyle='#007aff';ctx.lineWidth=1.5;ctx.setLineDash([4,3]);ctx.beginPath();ctx.arc(target.x,target.y,radius,0,Math.PI*2);ctx.stroke();ctx.restore();}
function syncBoardToolbar(){if(!boardContext)return;const toolbar=$('#dos-board-toolbar');toolbar?.querySelectorAll('[data-action="board-select"],[data-action="board-pen"],[data-action="board-eraser"],[data-action="board-shape"],[data-action="board-text"],[data-action="board-sticky"],[data-action="board-laser"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.action===`board-${boardContext.tool}`)));toolbar?.querySelector('[data-action="board-rulers"]')?.setAttribute('aria-pressed',String(Boolean(boardActiveTeachingTool)));const pen=toolbar?.querySelector('[data-action="board-pen"] img'),shape=toolbar?.querySelector('[data-action="board-shape"] img');if(pen)pen.src=`/assets/icons/${boardContext.penType==='pencil'?'pencil':boardContext.penType==='highlighter'?'highlighter':boardContext.penType==='brush'||boardContext.penType==='marker'?'paintbrush':'pen-tool'}.svg`;if(shape)shape.src=`/assets/icons/${boardContext.shapeType==='ellipse'?'circle':boardContext.shapeType==='line'?'minus':boardContext.shapeType==='arrow'?'arrow-up-right':boardContext.shapeType==='triangle'?'triangle':'square'}.svg`;toolbar?.querySelector('[data-action="board-pen"] i')?.style.setProperty('--swatch',boardContext.color);updateBoardSelectionUI();}
function resizeBoard(){
  if(activeApp!=='whiteboard'||boardContext?.drawing||boardResizeFrame)return;
  const canvas=$('#dos-board-canvas'),rect=canvas?.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  if(!rect?.width||!rect.height)return;
  if(Math.abs(rect.width-(boardContext?.width||0))<.5&&Math.abs(rect.height-(boardContext?.height||0))<.5&&dpr===(boardContext?.dpr||dpr))return;
  boardResizeFrame=requestAnimationFrame(()=>{boardResizeFrame=0;if(activeApp==='whiteboard'&&!boardContext?.drawing)renderWhiteboard();});
}
function updateBoardHistoryButtons(){const page=currentBoardPage(),undo=$('#dos-board-toolbar [data-action="board-undo"]'),redo=$('#dos-board-toolbar [data-action="board-redo"]');if(undo)undo.disabled=!page.history.length;if(redo)redo.disabled=!page.redo.length;}
function clearBoard(){if(!boardContext)return;boardContext.history.push({tool:'clear-page',id:crypto.randomUUID?.()||`clear_${Date.now()}`,points:[]});boardContext.redo.length=0;redrawBoard();updateBoardHistoryButtons();}
function clearBoardSession(){boardResizeObserver?.disconnect();boardResizeObserver=null;if(boardResizeFrame){cancelAnimationFrame(boardResizeFrame);boardResizeFrame=0;}if(boardContext?.laserTimer)window.clearTimeout(boardContext.laserTimer);for(const page of boardPages){page.history.length=0;page.redo.length=0;}boardPages=[];boardPageIndex=0;boardContext=null;boardRemoteControlled=false;boardRemoteRevision=-1;}
function undoBoard(){if(!boardContext||!boardContext.history.length)return;boardContext.redo.push(boardContext.history.pop());setBoardSelection(boardSelectedObjectIds());redrawBoard();updateBoardHistoryButtons();}
function redoBoard(){if(!boardContext||!boardContext.redo.length)return;boardContext.history.push(boardContext.redo.pop());setBoardSelection(boardSelectedObjectIds());redrawBoard();updateBoardHistoryButtons();}
function switchBoardPage(index){if(index<0||index>=boardPages.length)return;closeBoardPanels();boardPageIndex=index;boardContext=null;renderWhiteboard();}
function createBoardPage(){const prefs=readBoardPreferences(),current=currentBoardPage();boardPages.push(newBoardPage({background:current.background||prefs.background,backgroundColor:current.backgroundColor||prefs.backgroundColor}));boardPageIndex=boardPages.length-1;boardContext=null;renderWhiteboard();}
function duplicateBoardPage(index=boardPageIndex){const source=boardPages[index];if(!source||boardPages.length>=100){setStatus('白板最多保留 100 页。','info',2200);return;}const clone=newBoardPage({title:`${source.title} 副本`,background:source.background,backgroundColor:source.backgroundColor,history:structuredClone(source.history),redo:[]});boardPages.splice(index+1,0,clone);boardPageIndex=index+1;boardContext=null;renderWhiteboard();}
function deleteBoardPage(index=boardPageIndex){if(boardPages.length<=1)return;const activeId=boardPages[boardPageIndex]?.id,wasActive=boardPages[index]?.id===activeId;boardPages.splice(index,1);boardPageIndex=wasActive?Math.min(index,boardPages.length-1):Math.max(0,boardPages.findIndex(page=>page.id===activeId));boardContext=null;renderWhiteboard();}
function openClearBoardDialog(){overlayRoot.innerHTML='<div class="dos-dialog-backdrop" data-board-dialog-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-clear-board-title"><h2 id="dos-clear-board-title">清空本页白板？</h2><p>当前本地笔迹将被清除。退出白板时也会按规则清空本次会话内容。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="cancel-board-clear">取消</button><button class="dos-action dos-action--primary" data-action="confirm-board-clear">清空画布</button></div></section></div>';overlayRoot.querySelector('[data-action="cancel-board-clear"]')?.focus();}
function closeBoardDialog(){overlayRoot.replaceChildren();pendingBoardDestination='home';}
function boardHasContent(){return boardPages.some(page=>{const visible=boardVisibleHistory(Array.isArray(page.history)?page.history:[]),erased=new Set(visible.filter(item=>item?.tool==='erase-strokes').flatMap(item=>item.targetIds||[])),items=visible.flatMap(item=>item?.tool==='add-objects'?(Array.isArray(item.objects)?item.objects:[]):[item]);return items.some(item=>item?.id&&!['clear-page','erase-strokes','move-object','move-objects','transform-object','add-objects','eraser','laser'].includes(item.tool)&&!erased.has(item.id));});}
function openBoardExitDialog(destination='home'){
  pendingBoardDestination=apps.some(item=>item.id===destination)?destination:'home';
  overlayRoot.innerHTML='<div class="dos-dialog-backdrop" data-board-exit-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dos-board-exit-title"><h2 id="dos-board-exit-title">结束白板会话？</h2><p>离开后会按白板规则清除本次会话笔迹，并保留画布背景与画笔偏好。可先下载当前页图片。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="board-exit-stay">继续绘制</button><button class="dos-action" data-action="board-exit-export">下载当前页 PNG</button><button class="dos-action dos-action--primary" data-action="board-exit-confirm">退出并清空</button></div></section></div>';
  overlayRoot.querySelector('[data-action="board-exit-stay"]')?.focus();
}
function openBoardTextEditor(point, isSticky = false) {
  const layer = $('#dos-board-text-layer');
  if (!layer || !boardContext) return;
  layer.hidden = false;
  const x = Math.max(16, Math.min(boardContext.width - 260, point.x));
  const y = Math.max(16, Math.min(boardContext.height - 140, point.y));
  layer.innerHTML = `<div class="dos-board-text-editor" style="left:${x}px;top:${y}px;background:${isSticky ? boardStickyColor : 'rgba(255,255,255,0.96)'}">
    <textarea rows="3" placeholder="${isSticky ? '输入便签内容…' : '输入文本（支持中文输入法）…'}" autofocus></textarea>
    <div class="dos-board-text-editor-actions">
      <button type="button" class="dos-action" data-board-text-cancel>取消</button>
      <button type="button" class="dos-action dos-action--primary" data-board-text-commit>确认放置</button>
    </div>
  </div>`;
  const ta = layer.querySelector('textarea');
  ta?.focus();
  const commit = () => {
    const val = (ta?.value || '').trim();
    layer.hidden = true;
    layer.innerHTML = '';
    if (!val || !boardContext) return;
    const item = {
      id: crypto.randomUUID?.() || `txt_${Date.now()}`,
      tool: isSticky ? 'sticky' : 'text',
      text: val,
      color: boardContext.color || '#202124',
      bg: boardStickyColor,
      font_size: 32,
      opacity: 1,
      points: [{ x, y, nx: x / Math.max(1, boardContext.width), ny: y / Math.max(1, boardContext.height) }]
    };
    boardContext.history.push(item);
    boardContext.redo.length = 0;
    redrawBoard();
    updateBoardHistoryButtons();
  };
  layer.querySelector('[data-board-text-cancel]')?.addEventListener('click', () => { layer.hidden = true; layer.innerHTML = ''; });
  layer.querySelector('[data-board-text-commit]')?.addEventListener('click', commit);
  ta?.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); layer.hidden = true; layer.innerHTML = ''; }
  });
}

function renderBoardTeachingToolOverlay() {
  const host = $('#dos-board-tools-overlay');
  if (!host) return;
  if (!boardActiveTeachingTool) { host.innerHTML = ''; return; }
  const t = boardActiveTeachingTool;
  host.innerHTML = `<div class="dos-teaching-tool-widget" data-tool-type="${t.type}" style="left:${t.x}px;top:${t.y}px;transform:translate(-50%,-50%) rotate(${t.angle}deg)">
    <div class="dos-teaching-tool-body">${renderTeachingToolSvg(t)}</div>
    <div class="dos-teaching-tool-controls" style="transform:rotate(${-t.angle}deg)">
      <button type="button" data-tool-rotate="-15" title="逆时针 15°">-15°</button>
      <button type="button" data-tool-rotate="15" title="顺时针 15°">+15°</button>
      ${t.type === 'compass' ? `<button type="button" data-tool-radius="-20">半径-</button><button type="button" data-tool-radius="20">半径+</button><button type="button" class="dos-tool-primary" data-tool-draw-circle>画圆</button>` : ''}
      <button type="button" data-tool-close title="收起教具">×</button>
    </div>
  </div>`;
  const widget = host.querySelector('.dos-teaching-tool-widget');
  if (!widget) return;
  let dragging = false, sx = 0, sy = 0, ox = t.x, oy = t.y;
  widget.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.dos-teaching-tool-controls')) return;
    e.stopPropagation();
    dragging = true; sx = e.clientX; sy = e.clientY; ox = t.x; oy = t.y;
    try { widget.setPointerCapture(e.pointerId); } catch {}
  });
  widget.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.stopPropagation();
    t.x = ox + (e.clientX - sx);
    t.y = oy + (e.clientY - sy);
    widget.style.left = `${t.x}px`;
    widget.style.top = `${t.y}px`;
  });
  widget.addEventListener('pointerup', () => { dragging = false; });
  widget.addEventListener('click', (e) => {
    const rot = e.target.closest('[data-tool-rotate]');
    if (rot) { t.angle = (t.angle + Number(rot.dataset.toolRotate) + 360) % 360; renderBoardTeachingToolOverlay(); return; }
    const rad = e.target.closest('[data-tool-radius]');
    if (rad) { t.radius = Math.max(40, Math.min(260, (t.radius || 110) + Number(rad.dataset.toolRadius))); renderBoardTeachingToolOverlay(); return; }
    if (e.target.closest('[data-tool-draw-circle]') && boardContext) {
      const r = t.radius || 110;
      const w = Math.max(1, boardContext.width), h = Math.max(1, boardContext.height);
      boardContext.history.push({
        id: crypto.randomUUID?.() || `compass_${Date.now()}`,
        tool: 'shape',
        shape: 'compass',
        color: boardContext.color || '#0a84ff',
        width: Math.max(2, boardContext.brushWidth || 3),
        opacity: 1,
        points: [
          { x: t.x - r, y: t.y - r, nx: (t.x - r) / w, ny: (t.y - r) / h },
          { x: t.x + r, y: t.y + r, nx: (t.x + r) / w, ny: (t.y + r) / h }
        ]
      });
      boardContext.redo.length = 0;
      redrawBoard();
      updateBoardHistoryButtons();
      setStatus(`已使用圆规绘制圆（r=${Math.round(r)}px）。`, 'info', 2000);
      return;
    }
    if (e.target.closest('[data-tool-close]')) { boardActiveTeachingTool = null; renderBoardTeachingToolOverlay(); syncBoardToolbar(); }
  });
}

function insertBoardCoordinateAxes() {
  if (!boardContext) return;
  const w = boardContext.width, h = boardContext.height;
  const x1 = w * 0.16, y1 = h * 0.16, x2 = w * 0.84, y2 = h * 0.84;
  boardContext.history.push({
    id: crypto.randomUUID?.() || `axes_${Date.now()}`,
    tool: 'shape',
    shape: 'axes',
    color: '#202124',
    width: 2.5,
    opacity: 0.9,
    points: [
      { x: x1, y: y1, nx: x1 / w, ny: y1 / h },
      { x: x2, y: y2, nx: x2 / w, ny: y2 / h }
    ]
  });
  boardContext.redo.length = 0;
  redrawBoard();
  updateBoardHistoryButtons();
}

function plotBoardMathFunction(exprRaw) {
  if (!boardContext) return;
  const errEl = $('#dos-board-fn-error');
  try {
    const expr = String(exprRaw || '').trim();
    boardFunctionExpr = expr;
    const xMin = -10, xMax = 10, yMin = -6, yMax = 6;
    const segments = sampleFunctionSegments(expr, { xMin, xMax, yMin, yMax, steps: 260 });
    if (!segments.length) throw new Error('在区间 [-10, 10] 内无可绘制点');
    const w = boardContext.width, h = boardContext.height;
    const left = w * 0.16, right = w * 0.84, top = h * 0.16, bottom = h * 0.84;
    const mapX = (x) => left + ((x - xMin) / (xMax - xMin)) * (right - left);
    const mapY = (y) => bottom - ((y - yMin) / (yMax - yMin)) * (bottom - top);
    const objects = [
      {
        id: crypto.randomUUID?.() || `axes_${Date.now()}`,
        tool: 'shape', shape: 'axes', color: '#475569', width: 2, opacity: 0.85,
        points: [{ x: left, y: top, nx: left / w, ny: top / h }, { x: right, y: bottom, nx: right / w, ny: bottom / h }]
      },
      ...segments.map((seg, idx) => ({
        id: crypto.randomUUID?.() || `fn_${Date.now()}_${idx}`,
        tool: 'pen',
        color: boardContext.color === '#ffffff' ? '#0a84ff' : (boardContext.color || '#0a84ff'),
        width: Math.max(3, boardContext.brushWidth || 3),
        opacity: 1,
        points: seg.map((pt) => {
          const px = mapX(pt.x), py = mapY(pt.y);
          return { x: px, y: py, nx: px / w, ny: py / h, pressure: 1 };
        })
      })),
      {
        id: crypto.randomUUID?.() || `fnlbl_${Date.now()}`,
        tool: 'text',
        text: `f(x) = ${expr}`,
        color: boardContext.color === '#ffffff' ? '#0a84ff' : (boardContext.color || '#0a84ff'),
        font_size: 26,
        opacity: 1,
        points: [{ x: left + 12, y: top + 8, nx: (left + 12) / w, ny: (top + 8) / h }]
      }
    ];
    boardContext.history.push({ tool: 'add-objects', id: crypto.randomUUID?.() || `plot_${Date.now()}`, objects, points: [] });
    boardContext.redo.length = 0;
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    closeBoardPanels({ force: true });
    redrawBoard();
    updateBoardHistoryButtons();
    setStatus(`已绘制函数 f(x) = ${expr}`, 'info', 2500);
  } catch (error) {
    if (errEl) { errEl.hidden = false; errEl.textContent = error.message || '函数表达式有误'; }
  }
}

function handleBoardImageFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !boardContext) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    if (!dataUrl.startsWith('data:image/')) return;
    const w = boardContext.width, h = boardContext.height;
    const x1 = w * 0.28, y1 = h * 0.22, x2 = w * 0.72, y2 = h * 0.72;
    boardContext.history.push({
      id: crypto.randomUUID?.() || `img_${Date.now()}`,
      tool: 'image',
      data_url: dataUrl,
      points: [{ x: x1, y: y1, nx: x1 / w, ny: y1 / h }, { x: x2, y: y2, nx: x2 / w, ny: y2 / h }]
    });
    boardContext.redo.length = 0;
    redrawBoard();
    updateBoardHistoryButtons();
    setStatus('已插入本地图片到白板。', 'info', 2200);
  };
  reader.readAsDataURL(file);
}

async function exportAllBoardPagesPdf() {
  if (!boardPages.length) return;
  const savedIdx = boardPageIndex;
  const urls = [];
  for (let i = 0; i < boardPages.length; i += 1) {
    boardPageIndex = i;
    boardContext = null;
    renderWhiteboard();
    const srcCanvas = boardContext?.canvas;
    if (srcCanvas) {
      const out = document.createElement('canvas');
      out.width = srcCanvas.width; out.height = srcCanvas.height;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(srcCanvas, 0, 0);
      urls.push(out.toDataURL('image/png'));
    }
  }
  boardPageIndex = savedIdx;
  boardContext = null;
  renderWhiteboard();
  const win = window.open('', '_blank');
  if (!win) { setStatus('浏览器阻止了导出窗口，请允许弹窗或改用单页 PNG 导出。', 'error', 4000); return; }
  win.document.open();
  win.document.write(buildMultiPagePrintHtml(urls, `ClassNote 白板讲义 (${urls.length} 页)`));
  win.document.close();
}

async function exportCurrentBoardPage(){
  const source=boardContext?.canvas;if(!source)return false;
  const output=document.createElement('canvas');output.width=source.width;output.height=source.height;
  const context=output.getContext('2d');if(!context)return false;
  const background=boardContext.page?.background||'white',backgroundColors={white:'#ffffff',cream:'#f5f0e6',gray:'#e8e8ed',green:'#173f35',blue:'#163354',black:'#111111',grid:'#ffffff',graph:'#ffffff',lines:'#ffffff',dots:'#ffffff',custom:boardContext.page?.backgroundColor||'#ffffff'};
  context.fillStyle=backgroundColors[background]||'#ffffff';context.fillRect(0,0,output.width,output.height);
  const step=Math.max(12,Math.round(24*boardContext.dpr));
  if(['grid','graph'].includes(background)){context.strokeStyle='rgba(60,60,67,.16)';context.lineWidth=Math.max(1,boardContext.dpr);context.beginPath();for(let x=0;x<output.width;x+=step){context.moveTo(x,0);context.lineTo(x,output.height);}for(let y=0;y<output.height;y+=step){context.moveTo(0,y);context.lineTo(output.width,y);}context.stroke();}
  else if(background==='lines'){context.strokeStyle='rgba(60,60,67,.18)';context.lineWidth=Math.max(1,boardContext.dpr);context.beginPath();for(let y=0;y<output.height;y+=Math.round(step*1.16)){context.moveTo(0,y);context.lineTo(output.width,y);}context.stroke();}
  else if(background==='dots'){context.fillStyle='rgba(60,60,67,.3)';for(let x=0;x<output.width;x+=step)for(let y=0;y<output.height;y+=step){context.beginPath();context.arc(x,y,Math.max(1,boardContext.dpr),0,Math.PI*2);context.fill();}}
  context.drawImage(source,0,0);
  const blob=await new Promise(resolve=>output.toBlob(resolve,'image/png'));
  if(!blob)throw new Error('浏览器无法生成白板图片。');
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`classnote-whiteboard-${new Date().toISOString().slice(0,10)}-page-${boardPageIndex+1}.png`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
  setStatus('当前页 PNG 已下载；白板会话仍保持打开。','info',2600);return true;
}
async function finalizeBoardExit(destination='home'){
  let ownershipError='';
  try{if(!boardRemoteControlled)await setBoardOwnership(false);}catch(error){ownershipError=error.message||'服务器暂时无法确认白板已释放。';}
  clearBoardSession();selectedEntryId=null;
  windowManager.openMain('home');setActiveApp('home');
  if(ownershipError)setStatus(`已退出白板；服务端占用状态将在下次心跳时更新（${ownershipError}）。`,'error',6500);
  if(destination&&destination!=='home')void openApp(destination);
}
async function setBoardOwnership(active){if(preview)return;try{await api('/api/display/whiteboard/ownership',{method:'POST',body:{active}});}catch(error){if(active)throw error;}}
function diagnosticSnapshot(){
  const settings=config(),windowState=windowManager.snapshot;
  const displayStatus=!navigator.onLine?'浏览器离线':lastServerAt?'服务端最近已连接':'尚未连接服务端';
  const fontAvailable=typeof document.fonts?.check==='function'?document.fonts.check('16px OPPOSans'):null;
  const memory=performance.memory&&Number.isFinite(performance.memory.usedJSHeapSize)?Math.round(performance.memory.usedJSHeapSize/1048576):null;
  return{
    version:buildVersion,buildTime,terminal:`…${terminalId.slice(-6)}`,
    viewport:`${window.innerWidth} × ${window.innerHeight} CSS px`,screen:`${screen.width} × ${screen.height} CSS px`,pixelRatio:window.devicePixelRatio||1,
    system:safeMode?'Display OS · 安全模式':preview?'Display OS · 只读预览':currentSystem().active_system==='display-os'?'Display OS':'Classic OS',app:appTitle(activeApp),
    windowLayout:windowState.layout,secondaryApp:windowState.secondaryApp?appTitle(windowState.secondaryApp):'无',
    network:navigator.onLine?'浏览器网络在线':'浏览器网络离线',service:displayStatus,
    roundTripMs:lastDisplayStateRttMs==null?null:Math.round(lastDisplayStateRttMs),
    lastSync:lastServerAt?new Date(lastServerAt).toISOString():'',
    configRevision:Number(currentState?.display_os?.revision||0),
    font:fontAvailable==null?'浏览器无法检测':fontAvailable?'OPPO Sans 已加载':'OPPO Sans 尚未就绪',
    memoryMb:memory,storage:diagnosticStorage,
    recentErrors:activityCenter.list().filter(item=>['system','network'].includes(item.category)).slice(0,8).map(item=>({category:item.category,title:item.title,detail:item.detail,createdAt:item.createdAt}))
  };
}
async function makeScreenFrameBlob(){
  if(!screenCaptureVideo||screenCaptureVideo.readyState<2)throw new Error('屏幕画面尚未准备好。');
  const fu=readFrameUploadPreferences();
  const maxW=fu.quality==='compact'?960:1280, maxH=fu.quality==='compact'?540:720;
  let scale=Math.min(1,maxW/screenCaptureVideo.videoWidth,maxH/screenCaptureVideo.videoHeight);
  const baseQuality=fu.quality==='compact'?.56:.72;
  for(let attempt=0;attempt<4;attempt++){
    const width=Math.max(1,Math.round(screenCaptureVideo.videoWidth*scale)),height=Math.max(1,Math.round(screenCaptureVideo.videoHeight*scale));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    canvas.getContext('2d',{alpha:false}).drawImage(screenCaptureVideo,0,0,width,height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',Math.max(.42,baseQuality-attempt*.08)));
    if(blob&&blob.size<=400_000)return {blob,width,height};
    scale*=.78;
  }
  throw new Error('画面压缩后仍超过服务器限制。');
}
function rescheduleScreenFrameTimer(){
  window.clearInterval(screenCaptureTimer);screenCaptureTimer=0;
  if(!screenCaptureStream)return;
  const {intervalSec}=readFrameUploadPreferences();
  if(intervalSec>0)screenCaptureTimer=window.setInterval(()=>void uploadScreenFrame(),intervalSec*1000);
}
async function uploadScreenFrame({manual=false}={}){
  if(!screenCaptureStream||screenCaptureBusy||(document.hidden&&!manual))return false;
  screenCaptureBusy=true;
  try{
    const frame=await makeScreenFrameBlob();
    const response=await fetch('/api/display/screen-frame',{method:'POST',headers:requestHeaders({'Content-Type':'image/jpeg','X-ClassNote-Frame-Width':String(frame.width),'X-ClassNote-Frame-Height':String(frame.height),'X-ClassNote-Session-Id':screenSessionId,'X-ClassNote-Frame-Id':String(++screenFrameSeq),'X-ClassNote-Route-Id':activeApp,'X-ClassNote-Config-Version':String(appliedConfigRevision),'X-ClassNote-Capture-Type':'last-frame','X-ClassNote-Protocol-Version':'2'}),body:frame.blob,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(9000)});
    const result=await response.json().catch(()=>null);
    if(!response.ok||result?.success===false)throw new Error(result?.message||`上传失败 (${response.status})`);
    saveFrameUploadPreferences({lastSuccessAt:Date.now(),lastError:''});
    if(manual)setStatus('最近画面已回传至管理端。','info',2600);
    if(activeApp==='settings'&&settingsCategory==='upload')renderSettings();
    if(quickControlOpen)renderQuickControlCenter();
    return true;
  }catch(error){
    saveFrameUploadPreferences({lastError:error.message||'回传失败'});
    if(manual||(screenCaptureStream&&Date.now()-lastScreenCaptureErrorAt>12000)){lastScreenCaptureErrorAt=Date.now();setStatus(`最近画面回传异常：${error.message}`,'error',4500);}
    if(activeApp==='settings'&&settingsCategory==='upload')renderSettings();
    return false;
  }
  finally{screenCaptureBusy=false;}
}
let lastScreenCaptureErrorAt=0;
async function startScreenCapture(){
  if(preview||embeddedApp||safeMode)throw new Error('只允许在正式 Display OS 主终端开启最近画面回传。');
  if(globalThis.isSecureContext!==true)throw new Error('浏览器仅允许在 HTTPS 安全页面共享真实屏幕；请先为大屏站点配置有效证书。');
  if(!navigator.mediaDevices?.getDisplayMedia)throw new Error('当前浏览器不支持屏幕共享，请在新版 Chromium 浏览器的大屏终端上操作。');
  if(screenCaptureStream)return;
  const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:2,max:4}},audio:false});
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=stream;video.style.cssText='position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
  document.body.append(video);screenCaptureStream=stream;screenCaptureVideo=video;
  try{await video.play();}catch(error){stopScreenCapture();throw new Error(`无法读取共享画面：${error.message}`);}
  for(const track of stream.getVideoTracks())track.addEventListener('ended',()=>stopScreenCapture(),{once:true});
  await sendHeartbeat();await uploadScreenFrame({manual:true});
  rescheduleScreenFrameTimer();
  setStatus('已授权最近画面回传；管理端可按需查看最近静态画面。','info',4000);
  if(activeApp==='diagnostics')renderDiagnostics();
  if(activeApp==='settings')renderSettings();
  if(quickControlOpen)renderQuickControlCenter();
}
function stopScreenCapture(){
  window.clearInterval(screenCaptureTimer);screenCaptureTimer=0;
  const stream=screenCaptureStream;screenCaptureStream=null;
  stream?.getTracks().forEach(track=>{try{track.stop();}catch{}});
  if(screenCaptureVideo){screenCaptureVideo.pause();screenCaptureVideo.srcObject=null;screenCaptureVideo.remove();screenCaptureVideo=null;}
  if(currentState&&!preview&&!embeddedApp)void sendHeartbeat();
  if(activeApp==='diagnostics')renderDiagnostics();
  if(activeApp==='settings')renderSettings();
  if(quickControlOpen)renderQuickControlCenter();
}
window.addEventListener('pagehide',()=>{window.clearInterval(screenCaptureTimer);screenCaptureStream?.getTracks().forEach(track=>{try{track.stop();}catch{}});});
function serverDiagnosticRows(){
  if(diagnosticServerError)return [['服务端诊断',`不可用 · ${diagnosticServerError}`]];
  if(!diagnosticServer)return [['服务端诊断','尚未读取']];
  const data=diagnosticServer;
  const uptime=Number.isFinite(Number(data.service?.uptime_seconds))?formatDuration(Number(data.service.uptime_seconds)):'部署环境未提供';
  return [
    ['服务状态',data.service?.status==='normal'?'正常':'异常'],
    ['运行平台',data.service?.platform||'部署环境未提供'],
    ['服务运行时长',uptime],
    ['数据库连通',data.database?.status==='normal'?`正常 · ${Number(data.database.latency_ms)||0} ms`:'不可用'],
    ['本班媒体文件',`${Number(data.media?.count||0)} 个 · ${formatBytes(data.media?.bytes||0)}`],
    ['服务端检查时间',data.checked_at?new Date(data.checked_at).toLocaleString():'未知']
  ];
}
function formatDuration(seconds){const total=Math.max(0,Math.round(seconds));const days=Math.floor(total/86400),hours=Math.floor(total%86400/3600),minutes=Math.floor(total%3600/60);return days?`${days} 天 ${hours} 小时`:`${hours} 小时 ${minutes} 分`;}
async function loadServerDiagnostics(){
  if(preview||embeddedApp)return;
  diagnosticServerError='';
  try{diagnosticServer=await api('/api/display/diagnostics');}
  catch(error){diagnosticServer=null;diagnosticServerError=error.status?`HTTP ${error.status}`:error.name==='TimeoutError'?'请求超时':'请求失败';}
  if(activeApp==='diagnostics')renderDiagnostics();
}
function renderDiagnostics(){
  const data=diagnosticSnapshot(),status=diagnosticConnection.status==='failed'?'异常':diagnosticConnection.status==='checked'?'正常':data.service;
  const rows=[['运行版本',data.version],['构建时间',data.buildTime?new Date(data.buildTime).toLocaleString():'未知'],['终端标识',data.terminal],['当前浏览器视口',data.viewport],['设备屏幕 / DPR',`${data.screen} · DPR ${data.pixelRatio}`],['运行系统',data.system],['当前应用',data.app],['窗口布局',`${data.windowLayout}${data.secondaryApp!=='无'?` · ${data.secondaryApp}`:''}`],['网络状态',data.network],['服务连接',`${status}${diagnosticConnection.detail?` · ${diagnosticConnection.detail}`:''}`],['状态接口耗时',data.roundTripMs==null?'未检测':`${data.roundTripMs} ms`],['最近同步',data.lastSync?new Date(data.lastSync).toLocaleString():'尚无成功同步'],['Display OS 配置修订',String(data.configRevision)],['本地字体',data.font],['浏览器堆内存',data.memoryMb==null?'浏览器未提供':`${data.memoryMb} MB`],['站点存储用量',data.storage?.usage==null?'不可用':`${formatBytes(data.storage.usage)} / ${data.storage.quota?formatBytes(data.storage.quota):'配额未知'}`],['最近活动异常',String(data.recentErrors.length)]];
  primarySurface.innerHTML=`<section class="dos-app-view dos-diagnostics-app">${makeHeader('系统诊断','仅展示当前浏览器可实际读取的信息')}<section class="dos-diagnostics-toolbar"><span data-diagnostic-checked>${diagnosticLastChecked?`最近检测 ${new Date(diagnosticLastChecked).toLocaleTimeString()}`:'尚未主动检测'}</span><button class="dos-action dos-action--primary" data-action="diagnostic-check" ${diagnosticConnection.status==='checking'?'disabled':''}>${diagnosticConnection.status==='checking'?'检测中…':'检测连接'}</button><button class="dos-action" data-action="diagnostic-export">导出脱敏报告</button><button class="dos-action" data-action="diagnostic-fps" ${diagnosticFps==='measuring'?'disabled':''}>${diagnosticFps==='measuring'?'测量中…':'测量渲染帧率'}</button></section><section class="dos-diagnostics-list" aria-label="运行状态">${rows.map(([label,value])=>`<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`).join('')}${diagnosticFps&&diagnosticFps!=='measuring'?`<div><span>实测动画帧率</span><strong>${diagnosticFps} FPS（约 1 秒取样）</strong></div>`:''}</section><section class="dos-diagnostics-list" aria-label="服务端状态">${serverDiagnosticRows().map(([label,value])=>`<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`).join('')}${Array.isArray(diagnosticServer?.unavailable)?diagnosticServer.unavailable.map(text=>`<div><span>不可用</span><strong>${escapeHtml(text)}</strong></div>`).join(''):''}</section><section class="dos-diagnostics-errors"><h2>近期连接与系统活动</h2>${data.recentErrors.length?data.recentErrors.map(item=>`<article><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.detail)}</span><time>${escapeHtml(new Date(item.createdAt).toLocaleString())}</time></article>`).join(''):'<p>当前没有记录到连接或系统异常。</p>'}</section><p class="dos-diagnostics-note">服务端一栏为本班数据卷内可安全读取的服务、数据库与媒体统计；服务器 CPU、内存与原始日志只向管理员诊断页提供，浏览器无法读取的指标会明确标为不可用。导出报告不包含终端凭据、班级内容或完整终端 ID。</p></section>`;
  finishPrimaryRender();
  const diagnosticToolbar=$('.dos-diagnostics-toolbar');
  if(diagnosticToolbar){
    const canCaptureScreen=globalThis.isSecureContext===true&&typeof navigator.mediaDevices?.getDisplayMedia==='function';
    if(!preview&&!embeddedApp)diagnosticToolbar.insertAdjacentHTML('beforeend',`<button class="dos-action ${screenCaptureStream||!canCaptureScreen?'':'dos-action--primary'}" data-action="diagnostic-screen-share" ${!screenCaptureStream&&!canCaptureScreen?'disabled':''}>${screenCaptureStream?'停止分享真实画面':canCaptureScreen?'允许管理员预览真实画面':'HTTPS 后可启用真实画面预览'}</button>`);
    diagnosticToolbar.insertAdjacentHTML('beforeend',safeMode?'<button class="dos-action" data-action="diagnostic-safe-exit">退出安全模式</button>':'<button class="dos-action" data-action="diagnostic-safe-mode">重启至安全模式</button>');
    if(!preview&&!embeddedApp)diagnosticToolbar.insertAdjacentHTML('beforeend','<button class="dos-action" data-action="diagnostic-classic">返回 Classic OS</button>');
  }
  if(!diagnosticStorage&&navigator.storage?.estimate)void navigator.storage.estimate().then(result=>{diagnosticStorage={usage:Number(result.usage)||0,quota:Number(result.quota)||0};if(activeApp==='diagnostics')renderDiagnostics();}).catch(()=>{});
}
function formatBytes(bytes){const value=Math.max(0,Number(bytes)||0);if(value<1024)return `${Math.round(value)} B`;if(value<1048576)return `${(value/1024).toFixed(1)} KB`;return `${(value/1048576).toFixed(1)} MB`;}
async function runDiagnostics(){
  diagnosticConnection={status:'checking',detail:''};renderDiagnostics();
  try{await refreshState({quiet:true});diagnosticConnection={status:'checked',detail:lastDisplayStateRttMs==null?'已获取状态':'状态接口响应'};}
  catch(error){diagnosticConnection={status:'failed',detail:error.status?`HTTP ${error.status}`:error.name==='TimeoutError'?'请求超时':'请求失败'};}
  await loadServerDiagnostics();
  diagnosticLastChecked=Date.now();if(activeApp==='diagnostics')renderDiagnostics();
}
async function measureDisplayFps(){
  if(typeof requestAnimationFrame!=='function'){diagnosticFps='不可用';renderDiagnostics();return;}
  diagnosticFps='measuring';renderDiagnostics();
  const started=performance.now();let frames=0;
  await new Promise(resolve=>{const frame=now=>{frames++;if(now-started>=1000)resolve();else requestAnimationFrame(frame);};requestAnimationFrame(frame);});
  diagnosticFps=Math.round(frames*1000/(performance.now()-started));if(activeApp==='diagnostics')renderDiagnostics();
}
function exportDiagnosticReport(){
  const report={generatedAt:new Date().toISOString(),runtime:diagnosticSnapshot(),connection:{status:diagnosticConnection.status,detail:diagnosticConnection.detail},server:diagnosticServer?{checkedAt:diagnosticServer.checked_at,service:diagnosticServer.service,database:diagnosticServer.database,media:diagnosticServer.media,unavailable:diagnosticServer.unavailable}:{unavailable:diagnosticServerError||'尚未读取'},measuredFps:diagnosticFps==='measuring'?null:diagnosticFps};
  const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`classnote-display-diagnostics-${new Date().toISOString().slice(0,10)}.json`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);setStatus('已导出脱敏诊断报告。','info',2200);
}
function renderApp(id) {
  if(id!=='home'){window.clearTimeout(desktopWallpaperTimer);desktopWallpaperTimer=0;desktopWallpaperActiveId='';}
  primarySurface.dataset.activeApp=id;
  workspace.dataset.activeApp=id;
  document.body.dataset.activeApp=id;
  if (id==='home') renderHome();
  else if (id==='knowledge') renderKnowledge();
  else if (id==='information') renderInformation();
  else if (id==='courses') renderCourses();
  else if (id==='clock') renderClock();
  else if (id==='whiteboard') renderWhiteboard();
  else if (id==='media') renderMedia();
  else if (id==='timer') renderTimer();
  else if (id==='announcements') renderAnnouncements();
  else if (id==='scenes') renderScenes();
  else if (id==='diagnostics') { renderDiagnostics(); void loadServerDiagnostics(); }
  else renderSettings();
  finishPrimaryRender();
}
function secondaryWindowUrl(appId) {
  const query = new URLSearchParams({ window_app: appId });
  if (preview) {
    query.set('preview', '1');
    if (previewClassId) query.set('class_id', previewClassId);
    if (previewTerminalId) query.set('terminal_id', previewTerminalId);
  }
  return `/display-os.html?${query}`;
}
function createSecondaryWindow(appId) {
  const app = apps.find(item => item.id === appId);
  const frame = document.createElement('section');
  frame.className = 'dos-secondary-window';
  frame.dataset.app = appId;
  frame.dataset.focused = 'true';
  frame.innerHTML = `<header class="dos-window-toolbar" data-window-drag-handle><span class="dos-window-app-icon">${icon(app?.icon || 'layout-grid')}</span><strong>${escapeHtml(app?.name || '应用')}</strong><label class="dos-window-ratio"><span class="dos-visually-hidden">分屏比例</span><input type="range" min="30" max="70" value="50" data-wm-ratio aria-label="调整分屏比例"></label><button class="dos-icon-button" data-action="wm-minimize" aria-label="最小化">${icon('minimize')}</button><button class="dos-icon-button" data-action="wm-maximize" aria-label="最大化窗口">${icon('maximize')}</button><button class="dos-icon-button" data-action="wm-close" aria-label="关闭窗口">${icon('x')}</button></header><iframe class="dos-window-frame" src="${secondaryWindowUrl(appId)}" title="${escapeHtml(app?.name || '应用')} 窗口" loading="eager" allow="fullscreen; autoplay; picture-in-picture"></iframe><div class="dos-window-resize-handle" aria-hidden="true"></div>`;
  const iframe = $('.dos-window-frame', frame);
  iframe.addEventListener('load', () => {
    try { iframe.contentDocument.addEventListener('pointerdown', () => windowManager.focus('secondary'), { passive: true }); } catch { /* Same-origin embedding is expected; keep keyboard access if unavailable. */ }
    iframe.contentWindow?.postMessage({ type:'classnote:window-visibility', visible:!windowManager.snapshot.secondaryMinimized }, location.origin);
  }, { once: true });
  frame.addEventListener('pointerdown', event => {
    if (event.target.closest('[data-action]')) return;
    windowManager.focus('secondary');
  }, { passive: true });
  const header = $('[data-window-drag-handle]', frame);
  header.addEventListener('pointerdown', startFloatingDrag);
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (windowManager.snapshot.layout === 'floating') saveFloatingRectFromWindow(frame);
  }) : null;
  resizeObserver?.observe(frame);
  frame._disposeResize = () => resizeObserver?.disconnect();
  return frame;
}
function saveFloatingRectFromWindow(frame) {
  if (!frame.isConnected || frame.dataset.persisting === 'true') return;
  const workspaceRect = workspace.getBoundingClientRect();
  const rect = frame.getBoundingClientRect();
  if (!workspaceRect.width || !workspaceRect.height) return;
  const current = windowManager.snapshot.floatingRect;
  const next = {
    x: (rect.left - workspaceRect.left) / workspaceRect.width,
    y: (rect.top - workspaceRect.top) / workspaceRect.height,
    width: rect.width / workspaceRect.width,
    height: rect.height / workspaceRect.height
  };
  if (['x','y','width','height'].some(key => Math.abs(next[key] - current[key]) > 0.01)) windowManager.setFloatingRect(next);
}
function applyWindowLayout() {
  if (embeddedApp) {
    // Embedded surfaces render only their requested app and never participate
    // in the parent terminal's window layout or focus state.
    workspace.dataset.layout = 'single';
    workspace.dataset.focused = 'main';
    workspace.style.removeProperty('--wm-primary');
    workspace.style.removeProperty('--wm-secondary');
    return;
  }
  const state = windowManager.snapshot;
  const width = workspace.clientWidth || innerWidth;
  const height = workspace.clientHeight || innerHeight;
  const layout = state.secondaryMinimized ? 'single' : (state.layout === 'side-by-side' && width < 680) || (state.layout === 'stacked' && height < 460) ? 'floating' : state.layout;
  workspace.dataset.layout = layout;
  workspace.dataset.focused = state.focusedWindow;
  workspace.style.setProperty('--wm-ratio', String(state.ratio));
  workspace.style.setProperty('--wm-primary', `${state.ratio}fr`);
  workspace.style.setProperty('--wm-secondary', `${1 - state.ratio}fr`);
  const primary = primarySurface.firstElementChild;
  if (primary) primary.inert = layout === 'secondary-maximized' && !state.secondaryMinimized;
  if (!state.secondaryApp) {
    secondaryWindowNode?._disposeResize?.();
    secondaryWindowNode?.remove();
    secondaryWindowNode = null;
    splitDividerNode?.remove();
    splitDividerNode = null;
    workspace.querySelector('.dos-secondary-minimized')?.remove();
    return;
  }
  if (!secondaryWindowNode || secondaryWindowNode.dataset.app !== state.secondaryApp) {
    secondaryWindowNode?._disposeResize?.();
    secondaryWindowNode?.remove();
    secondaryWindowNode = createSecondaryWindow(state.secondaryApp);
  }
  const oldMinimized = workspace.querySelector('.dos-secondary-minimized');
  oldMinimized?.remove();
  secondaryWindowNode.dataset.focused = String(state.focusedWindow === 'secondary');
  secondaryWindowNode.dataset.layout = layout;
  if (secondaryWindowNode.parentElement !== workspace) workspace.append(secondaryWindowNode);
  const split = layout === 'side-by-side' || layout === 'stacked';
  if (split) {
    if (!splitDividerNode) {
      splitDividerNode = document.createElement('div');
      splitDividerNode.className = 'dos-window-divider';
      splitDividerNode.addEventListener('pointerdown', startSplitResize);
      splitDividerNode.addEventListener('dblclick', () => windowManager.setRatio(0.5));
      splitDividerNode.addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const direction = ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1;
        windowManager.setRatio(windowManager.snapshot.ratio + direction * 0.02);
      });
    }
    splitDividerNode.dataset.axis = layout === 'side-by-side' ? 'vertical' : 'horizontal';
    splitDividerNode.setAttribute('role','separator');
    splitDividerNode.setAttribute('aria-label',layout === 'side-by-side' ? '调整左右窗口比例' : '调整上下窗口比例');
    splitDividerNode.setAttribute('aria-orientation',layout === 'side-by-side' ? 'vertical' : 'horizontal');
    splitDividerNode.setAttribute('aria-valuemin','30');
    splitDividerNode.setAttribute('aria-valuemax','70');
    splitDividerNode.setAttribute('aria-valuenow',String(Math.round(state.ratio * 100)));
    if (splitDividerNode.parentElement !== workspace || splitDividerNode.nextElementSibling !== secondaryWindowNode) workspace.insertBefore(splitDividerNode, secondaryWindowNode);
  } else {
    splitDividerNode?.remove();
    splitDividerNode = null;
  }
  const rect = state.floatingRect;
  if (layout === 'floating') {
    secondaryWindowNode.style.left = `${rect.x * 100}%`;
    secondaryWindowNode.style.top = `${rect.y * 100}%`;
    secondaryWindowNode.style.right = 'auto';
    secondaryWindowNode.style.bottom = 'auto';
    secondaryWindowNode.style.width = `${rect.width * 100}%`;
    secondaryWindowNode.style.height = `${rect.height * 100}%`;
  } else if (layout === 'pip') {
    secondaryWindowNode.style.left = 'auto';
    secondaryWindowNode.style.top = 'auto';
    secondaryWindowNode.style.right = '16px';
    secondaryWindowNode.style.bottom = '16px';
    secondaryWindowNode.style.width = 'min(36%, 480px)';
    secondaryWindowNode.style.height = 'min(42%, 360px)';
  } else {
    secondaryWindowNode.style.removeProperty('left');
    secondaryWindowNode.style.removeProperty('top');
    secondaryWindowNode.style.removeProperty('right');
    secondaryWindowNode.style.removeProperty('bottom');
    secondaryWindowNode.style.removeProperty('width');
    secondaryWindowNode.style.removeProperty('height');
  }
  const ratio = $('[data-wm-ratio]', secondaryWindowNode);
  if (ratio && document.activeElement !== ratio) ratio.value = String(Math.round(state.ratio * 100));
  if (state.secondaryMinimized) {
    secondaryWindowNode.hidden = true;
    const restore = document.createElement('button');
    restore.className = 'dos-secondary-minimized';
    restore.dataset.action = 'wm-restore';
    restore.innerHTML = `${icon(apps.find(item => item.id === state.secondaryApp)?.icon || 'layout-grid')}<span>恢复 ${escapeHtml(appTitle(state.secondaryApp))}</span>`;
    workspace.append(restore);
  } else {
    secondaryWindowNode.hidden = false;
    if (secondaryWindowNode.parentElement !== workspace) workspace.append(secondaryWindowNode);
  }
  secondaryWindowNode.querySelector('iframe')?.contentWindow?.postMessage({ type:'classnote:window-visibility', visible:!state.secondaryMinimized }, location.origin);
}
function startSplitResize(event) {
  if (event.button !== 0 || !splitDividerNode || !['side-by-side','stacked'].includes(windowManager.snapshot.layout)) return;
  event.preventDefault();
  splitDividerNode.setPointerCapture(event.pointerId);
  const bounds = workspace.getBoundingClientRect();
  splitDrag = { pointerId:event.pointerId, axis:windowManager.snapshot.layout === 'side-by-side' ? 'x' : 'y', bounds, ratio:windowManager.snapshot.ratio };
}
function openWindowManager() {
  windowManagerOpen = true;
  const state = windowManager.snapshot;
  const secondaryId = state.secondaryApp;
  const candidates = apps.filter(item => !['home','settings','scenes','diagnostics'].includes(item.id) && item.windowable !== false && item.id !== state.mainApp && !(item.mediaExclusive && apps.find(candidate => candidate.id === state.mainApp)?.mediaExclusive));
  const layoutLabels = [['side-by-side','左右分屏'],['stacked','上下分屏'],['floating','悬浮窗口'],['pip','画中画'],['secondary-maximized','最大化窗口']];
  overlayRoot.innerHTML = `<div class="dos-window-manager-backdrop" data-wm-backdrop><section class="dos-window-manager" role="dialog" aria-modal="true" aria-labelledby="dos-wm-title"><header><div><h2 id="dos-wm-title">多任务</h2><p>当前主应用：${escapeHtml(appTitle(state.mainApp))}${secondaryId ? ` · 窗口：${escapeHtml(appTitle(secondaryId))}` : ''}</p></div><button class="dos-icon-button" data-action="wm-dismiss" aria-label="关闭">${icon('x')}</button></header>${secondaryId ? `<div class="dos-wm-layouts" aria-label="窗口布局">${layoutLabels.map(([id,label])=>`<button class="dos-action" data-action="wm-layout" data-layout="${id}" aria-pressed="${state.layout===id}">${label}</button>`).join('')}</div><div class="dos-wm-window-row"><span>${icon(apps.find(item=>item.id===secondaryId)?.icon||'layout-grid')} ${escapeHtml(appTitle(secondaryId))}</span><button class="dos-action" data-action="wm-focus">置前</button><button class="dos-action" data-action="wm-minimize">最小化</button><button class="dos-action" data-action="wm-close">关闭窗口</button></div>` : `<p class="dos-wm-intro">打开一个轻量应用并选择布局。白板和系统设置需要独占工作区。</p>`}<div class="dos-wm-app-list">${candidates.map(item=>`<article class="dos-wm-app-row"><span class="dos-app-icon">${icon(item.icon)}</span><strong>${escapeHtml(item.name)}</strong><button class="dos-action" data-action="wm-open-main" data-app-id="${item.id}">作为主应用</button><button class="dos-action dos-action--primary" data-action="wm-open-secondary" data-app-id="${item.id}" ${activeApp==='whiteboard'||!secondaryId&&state.mainApp==='home'&&item.windowable===false?'disabled':''}>${secondaryId?'替换窗口':'打开窗口'}</button></article>`).join('')}</div><footer>最近使用：${state.recentApps.length ? state.recentApps.map(id=>escapeHtml(appTitle(id))).join(' · ') : '暂无'}</footer></section></div>`;
  $('[data-action="wm-dismiss"]', overlayRoot)?.focus();
}
function dismissWindowManager() { windowManagerOpen = false; overlayRoot.replaceChildren(); }
let dragState = null;
function startFloatingDrag(event) {
  if (event.button !== 0 || event.target.closest('button,input')) return;
  if (!['floating','pip'].includes(windowManager.snapshot.layout)) return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  const rect = secondaryWindowNode.getBoundingClientRect();
  dragState = { pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, left:rect.left, top:rect.top, frame:secondaryWindowNode };
}
document.addEventListener('pointermove', event => {
  if (splitDrag && event.pointerId === splitDrag.pointerId) {
    const position = splitDrag.axis === 'x' ? event.clientX - splitDrag.bounds.left : event.clientY - splitDrag.bounds.top;
    const size = splitDrag.axis === 'x' ? splitDrag.bounds.width : splitDrag.bounds.height;
    splitDrag.ratio = Math.min(.7, Math.max(.3, size ? position / size : .5));
    workspace.style.setProperty('--wm-primary', `${splitDrag.ratio}fr`);
    workspace.style.setProperty('--wm-secondary', `${1 - splitDrag.ratio}fr`);
    splitDividerNode?.setAttribute('aria-valuenow',String(Math.round(splitDrag.ratio * 100)));
    return;
  }
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const bounds = workspace.getBoundingClientRect(), frame = dragState.frame;
  const maxX = bounds.right - Math.min(180, frame.offsetWidth);
  const maxY = bounds.bottom - Math.min(80, frame.offsetHeight);
  const left = Math.max(bounds.left, Math.min(maxX, dragState.left + event.clientX - dragState.startX));
  const top = Math.max(bounds.top, Math.min(maxY, dragState.top + event.clientY - dragState.startY));
  frame.style.left = `${((left - bounds.left) / bounds.width) * 100}%`;
  frame.style.top = `${((top - bounds.top) / bounds.height) * 100}%`;
}, { passive:true });
function finishWindowPointer(event) {
  if (splitDrag && event.pointerId === splitDrag.pointerId) {
    if (splitDividerNode?.hasPointerCapture(event.pointerId)) splitDividerNode.releasePointerCapture(event.pointerId);
    const ratio = splitDrag.ratio;
    splitDrag = null;
    windowManager.setRatio(ratio);
    return;
  }
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const frame = dragState.frame; dragState = null; saveFloatingRectFromWindow(frame);
}
document.addEventListener('pointerup',finishWindowPointer);
document.addEventListener('pointercancel',finishWindowPointer);
if (!embeddedApp) windowManager.subscribe(() => { applyWindowLayout(); renderDock();window.clearTimeout(windowStateHeartbeatTimer);if(!preview&&!safeMode)windowStateHeartbeatTimer=window.setTimeout(()=>void sendHeartbeat(),650); });
function renderDock() {
  const active = activeApp;
  const configured = config();
  const allDockApps = orderedDisplayApps(configured.dock_app_ids);
  const windowState = windowManager.snapshot;
  const previousScrollLeft = dock.scrollLeft;
  const inContext = dockMode === 'context' && Boolean(dockContextHtml) && (active === 'media' || active === 'knowledge');

  dock.dataset.compact = 'false';
  dock.dataset.dockMode = inContext ? 'context' : 'system';
  dock.dataset.position = configured.dock_position === 'left' ? 'left' : 'bottom';
  dock.setAttribute('aria-label', inContext ? '应用上下文控制栏' : '应用 Dock');

  if (inContext) {
    dock.innerHTML = `<button type="button" class="dos-dock-ctx-btn dos-dock-mode-toggle" data-action="dock-to-system" aria-label="切换系统导航" title="系统导航">${icon('layout-grid')}</button><span class="dos-dock-ctx-sep" aria-hidden="true"></span>${dockContextHtml}<span class="dos-dock-active-indicator" aria-hidden="true" hidden></span>`;
  } else {
    const returnCtxBtn = dockContextHtml && (active === 'media' || active === 'knowledge')
      ? `<button type="button" class="dos-dock-button dos-dock-return-ctx" data-action="dock-to-context" aria-label="返回当前应用工具栏" title="返回工具栏">${icon('sliders-horizontal')}</button><span class="dos-dock-ctx-sep" aria-hidden="true"></span>`
      : '';
    dock.innerHTML = `${returnCtxBtn}${allDockApps.map(item => `<button class="dos-dock-button" data-open-app="${item.id}" data-running="${active===item.id||windowState.secondaryApp===item.id}" data-window-focused="${windowState.focusedWindow==='secondary'&&windowState.secondaryApp===item.id}" aria-label="${escapeHtml(item.name)}${active===item.id?'，主窗口':windowState.secondaryApp===item.id?'，副窗口':''}" aria-current="${active===item.id?'page':'false'}" aria-haspopup="${windowState.secondaryApp===item.id?'true':'false'}" title="${escapeHtml(item.name)}">${icon(item.icon)}</button>`).join('')}<span class="dos-dock-active-indicator" aria-hidden="true" hidden></span>`;
    if (configured.show_dock === false && dockTemporarilyVisible && !embeddedApp) {
      dock.insertAdjacentHTML('beforeend', `<button class="dos-dock-button dos-dock-dismiss" data-action="dock-temporary-hide" aria-label="暂时收起 Dock" title="暂时收起 Dock">${icon('chevron-down')}</button>`);
    }
  }
  dock.scrollLeft = previousScrollLeft;
  syncDockIndicator({ immediate: !dockIndicatorInitialized || inContext });
  renderSystemChrome();
}

function syncDockIndicator({ immediate = false } = {}) {
  const marker = $('.dos-dock-active-indicator', dock);
  const active = $('.dos-dock-button[aria-current="page"]', dock);
  if (!marker) return;
  if (!active || dock.dataset.dockMode === 'context') {
    marker.hidden = true;
    return;
  }
  const nav = dock.getBoundingClientRect();
  const item = active.getBoundingClientRect();
  if (!nav.width || !item.width) return;
  const x = Math.round(item.left - nav.left + dock.scrollLeft + item.width / 2 - 10);
  const y = Math.round(item.bottom - nav.top + dock.scrollTop - 6);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.clearTimeout(dockIndicatorTimer);
  marker.hidden = false;
  if (immediate || reduced || !dockIndicatorInitialized) {
    marker.style.transition = 'none';
    marker.style.transform = `translate3d(${x}px,${y}px,0) scaleX(1)`;
    void marker.offsetWidth;
    marker.style.transition = '';
    dockIndicatorInitialized = true;
    return;
  }
  marker.style.transform = `translate3d(${x}px,${y}px,0) scaleX(1.22)`;
  dockIndicatorTimer = window.setTimeout(() => {
    marker.style.transform = `translate3d(${x}px,${y}px,0) scaleX(1)`;
  }, 150);
}

function renderSystemChrome() {
  const configured = config();
  const topbar = $('#dos-topbar');
  const dedicatedWhiteboard = activeApp === 'whiteboard';
  const launcherAutoHideDock = activeApp === 'home' && !dockTemporarilyVisible;
  const topbarHidden = Boolean(embeddedApp) || dedicatedWhiteboard || (configured.show_topbar === false && !topbarTemporarilyVisible);
  const dockHidden = Boolean(embeddedApp) || dedicatedWhiteboard || launcherAutoHideDock || (configured.show_dock === false && !dockTemporarilyVisible) || (configured.dock_auto_hide === true && !dockAutoHideRevealed);
  if (topbar) { topbar.inert = topbarHidden; topbar.setAttribute('aria-hidden', String(topbarHidden)); topbar.dataset.hidden = String(topbarHidden); }
  dock.inert = dockHidden;
  dock.setAttribute('aria-hidden', String(dockHidden));
  dock.dataset.hidden = String(dockHidden);
  document.body.dataset.topbarHidden = String(topbarHidden);
  document.body.dataset.dockHidden = String(dockHidden);
  document.body.dataset.dockPosition = configured.dock_position === 'left' ? 'left' : 'bottom';
  const topbarToggle = $('.dos-topbar-collapse');
  layoutCoordinator.schedule();
  if (topbarToggle) {
    topbarToggle.hidden = configured.show_topbar !== false || topbarHidden;
    topbarToggle.setAttribute('aria-label', '暂时收起系统栏');
    topbarToggle.setAttribute('aria-expanded', String(!topbarHidden));
  }
  syncEdgeRestorePills(topbarHidden, dockHidden, configured);
}

function syncEdgeRestorePills(topbarHidden, dockHidden, configured) {
  const root = $('#display-os-root');
  if (!root) return;
  let topBtn = $('#dos-restore-topbar', root);
  let dockBtn = $('#dos-restore-dock', root);
  if (!topBtn) {
    topBtn = document.createElement('button');
    topBtn.id = 'dos-restore-topbar';
    topBtn.type = 'button';
    topBtn.className = 'dos-edge-restore dos-edge-restore--topbar';
    topBtn.textContent = '显示顶栏';
    topBtn.addEventListener('click', () => temporarilyRevealNavigation('topbar'));
    root.append(topBtn);
  }
  if (!dockBtn) {
    dockBtn = document.createElement('button');
    dockBtn.id = 'dos-restore-dock';
    dockBtn.type = 'button';
    dockBtn.addEventListener('click', () => {
      dockTemporarilyVisible = true;
      dockAutoHideRevealed = true;
      renderDock();
    });
    root.append(dockBtn);
  }
  const allowRestore = !embeddedApp && activeApp !== 'whiteboard';
  topBtn.hidden = !(allowRestore && topbarHidden && configured.show_topbar === false);
  const canRestoreDock = allowRestore && dockHidden && (activeApp === 'home' || configured.show_dock === false || configured.dock_auto_hide === true);
  dockBtn.className = `dos-edge-restore ${configured.dock_position === 'left' ? 'dos-edge-restore--dock-left' : 'dos-edge-restore--dock'}`;
  dockBtn.textContent = '显示导航栏';
  dockBtn.hidden = !canRestoreDock;
}
function temporarilyRevealNavigation(which) {
  if(embeddedApp)return;
  if(which==='topbar'&&config().show_topbar===false){topbarTemporarilyVisible=true;renderSystemChrome();}
  if(which==='dock'&&(config().show_dock===false||config().dock_auto_hide===true)){dockTemporarilyVisible=true;dockAutoHideRevealed=true;renderDock();}
}
function temporarilyHideNavigation(which) {
  if(which==='topbar'&&config().show_topbar===false){topbarTemporarilyVisible=false;renderSystemChrome();}
  if(which==='dock'&&(config().show_dock===false||config().dock_auto_hide===true)){dockTemporarilyVisible=false;dockAutoHideRevealed=false;renderDock();}
}
function revealNavigationAtEdge(event) {
  if(embeddedApp||activeApp==='whiteboard')return;
  const configured=config();
  const touch=event.type==='pointerdown'&&event.pointerType==='touch';
  const topbarEdge=configured.show_topbar===false&&!topbarTemporarilyVisible&&event.clientY<=12;
  const dockEdge=(configured.show_dock===false||configured.dock_auto_hide===true)&&!dockAutoHideRevealed&&(
    configured.dock_position==='left'?event.clientX<=18:event.clientY>=window.innerHeight-18
  );
  if(!topbarEdge&&!dockEdge)return;
  // A 12px edge gesture is reserved only when the administrator has hidden
  // that navigation surface; it does not leave an invisible click overlay.
  if(touch){event.preventDefault();event.stopImmediatePropagation();}
  temporarilyRevealNavigation(topbarEdge?'topbar':'dock');
}
function setActiveApp(id) {
  if (!['home',...apps.map(item=>item.id)].includes(id)) id='home';
  const previousApp=activeApp;
  if(previousApp==='clock'&&id!=='clock')clockEditorOpen=false;
  if(previousApp==='media'&&id!=='media')mediaController.destroy();
  if(previousApp==='knowledge'&&id!=='knowledge')stopKnowledgeTimers();
  if(previousApp!==id){
    if(id==='media'||id==='knowledge'){dockMode='context';}
    else{dockMode='system';dockContextHtml='';}
    if(id==='home')dockTemporarilyVisible=false;
  }
  activeApp=id;
  if (id==='whiteboard') { /* ownership is acquired before changing the view */ }
  if (!preview && !embeddedApp && id!=='whiteboard') { try { localStorage.setItem(`classnote.display-os.app.${terminalId}`,id); } catch {} }
  const commit=()=>{renderApp(id);renderDock();renderLiveActivities();if(!embeddedApp&&!safeMode)void sendHeartbeat();};
  // Whiteboard input must become available immediately; decorative transitions
  // never delay canvas ownership or the first stroke.
  if(embeddedApp||id==='whiteboard'||previousApp==='whiteboard'){motionController.cancel();commit();}
  else void motionController.transition(primarySurface,commit);
}
function handleMotionSettingsClick(event){
  const control=event.target.closest('[data-action^="motion-"]');
  if(!control)return false;
  const action=control.dataset.action;
  if(action==='motion-preview'){
    const stage=$('[data-motion-preview-stage]');
    void motionController.preview(stage,motionController.snapshot().effect);
    return true;
  }
  const patch={};
  if(action==='motion-effect'&&DISPLAY_MOTION_EFFECTS.some(item=>item.id===control.dataset.value))patch.effect=control.dataset.value;
  else if(action==='motion-profile'&&DISPLAY_MOTION_PROFILES.some(item=>item.id===control.dataset.value))patch.profile=control.dataset.value;
  else if(action==='motion-toggle')patch.enabled=control.getAttribute('aria-checked')!=='true';
  else if(action==='motion-reduced')patch.respectReducedMotion=control.getAttribute('aria-checked')!=='true';
  else return false;
  motionController.update(patch);
  void motionController.transition(primarySurface,renderSettings,{effect:motionController.snapshot().effect});
  return true;
}
async function openApp(id,{remoteControl=false}={}) {
  if(safeMode&&!['home','settings','diagnostics'].includes(id)){setStatus('安全模式下仅开放桌面、设置与诊断。','error',4000);return;}
  if(id!=='settings'||activeApp!=='settings')settingsSubpage='';
  const revision=++appOpenRevision;
  if (embeddedApp && id !== embeddedApp) return;
  try{await ensureAppRuntime(id);}catch(error){setStatus(`${appTitle(id)}模块无法加载：${error.message}`,'error',5000);return;}
  if(revision!==appOpenRevision)return;
  if(!embeddedApp&&windowManager.snapshot.secondaryApp===id){windowManager.focus('secondary');return;}
  if(activeApp==='whiteboard'&&id!=='whiteboard'){openBoardExitDialog(id);return;}
  if(id==='whiteboard'&&remoteControl){
    try{await refreshState({quiet:true});}catch(error){setStatus(`无法读取远程白板状态：${error.message}`,'error',5000);return;}
    if(!currentState?.whiteboard?.remote_active||!currentState.whiteboard.document){setStatus('管理端白板会话尚未就绪，终端没有进入远程控制。','error',5000);return;}
    boardRemoteControlled=true;
    syncRemoteBoardDocument(currentState.whiteboard.document,currentState.whiteboard.revision);
  }else if(id==='whiteboard'&&activeApp!=='whiteboard'){
    if(embeddedApp){setStatus('白板必须在主工作区打开。','info',2500);return;}
    boardRemoteControlled=false;boardRemoteRevision=-1;
    try{await setBoardOwnership(true);}catch(error){setStatus(`白板暂不可用：${error.message}`,'error',6000);return;}
    if(revision!==appOpenRevision){await setBoardOwnership(false).catch(()=>{});return;}
    // Temporary reveals from another app must not leak past the dedicated
    // whiteboard workspace; the saved visibility preferences remain intact.
    topbarTemporarilyVisible=false;dockTemporarilyVisible=false;
  }
  if(id==='whiteboard'&&activeApp!=='whiteboard'&&!remoteControl){boardPages=[];boardPageIndex=0;boardContext=null;boardInitialToolTapPending=true;boardPreferences=readBoardPreferences();ensureBoardPages();}
  if(!embeddedApp) windowManager.openMain(id);
  selectedEntryId=null;
  if(id==='knowledge'||id==='information') await loadKnowledge({force:true});
  if(revision!==appOpenRevision)return;
  if(id==='knowledge'){
    const initial=defaultKnowledgeEntry();selectedEntryId=initial?String(initial.id):null;knowledgeHistoryOpen=false;knowledgeToolsOpen=false;
    if(selectedEntryId)saveKnowledgeSelection(selectedEntryId);
  }
  if(['information','courses','announcements','timer','media'].includes(id)) await refreshState({quiet:true});
  if(revision!==appOpenRevision)return;
  setActiveApp(id);
  if (screenCaptureStream && readFrameUploadPreferences().uploadOnSwitch) {
    window.clearTimeout(boardSwitchUploadTimer);
    boardSwitchUploadTimer = window.setTimeout(() => void uploadScreenFrame(), 650);
  }
}
async function closeToHome() { if(embeddedApp)return;if(activeApp==='whiteboard'&&boardHasContent()){openBoardExitDialog('home');return;}if(activeApp==='whiteboard'){await finalizeBoardExit('home');return;}settingsSubpage='';selectedEntryId=null;windowManager.openMain('home');setActiveApp('home'); }
async function loadKnowledge({force=false}={}){
  if(!force&&entriesLoadedAt&&Date.now()-entriesLoadedAt<60000)return true;
  knowledgeStatus='loading';
  try{const wasLoaded=entriesLoadedAt>0,previousRevision=entriesRevision,result=await api('/api/knowledge');entries=Array.isArray(result)?result:[];entriesLoadedAt=Date.now();entriesRevision=JSON.stringify(entries.map(entry=>[entry.id,entry.date,entry.updated_at,entry.title]));knowledgeStatus='loaded';if(wasLoaded&&previousRevision!==entriesRevision&&activeApp==='knowledge'){const oldScroll=primarySurface.scrollTop;renderKnowledge();primarySurface.scrollTop=oldScroll;}return true;}
  catch(error){knowledgeStatus='error';setStatus(`知识内容暂时无法读取：${error.message}`,'error',5000);return false;}
}
let systemLeaving = false;
async function leaveForClassicOS(){
  if(systemLeaving)return;
  systemLeaving=true;
  if(inPersistentShell){
    window.parent.postMessage({type:'classnote:switch-system',target:'classic'},location.origin);
    return;
  }
  // A whiteboard session must never be delayed by an exit animation; the server
  // already refuses system changes while the board is active.
  if(preview||safeMode||embeddedApp||activeApp==='whiteboard'||params.get('recover')||!window.ClassNoteSystemTransition){location.replace('/display.html');return;}
  try{
    await motionController.preload(['/display.html','/assets/display.js','/assets/system-transition.js'],{timeoutMs:1200});
    await window.ClassNoteSystemTransition.leave('spatial-focus','/display.html');
  }catch{location.replace('/display.html');}
}
async function refreshState({quiet=false}={}) {
  try {
    const whiteboardQuery=activeApp==='whiteboard'&&boardRemoteControlled&&boardRemoteRevision>=0?`?whiteboard_revision=${encodeURIComponent(boardRemoteRevision)}`:'';
    const remote=await api(`/api/display/state${whiteboardQuery}`);
    currentState=remote;lastServerAt=Date.now();applyConfig();
    syncAnnouncements();
    if(!sceneManager||!automationEngine)ensureSceneSystem();
    if(!preview&&!embeddedApp&&!safeMode&&Date.now()-snapshotPollAt>30000)await applyPendingServerSnapshot();
    if(remote?.display_os_automation)await syncAutomationFromServer(remote.display_os_automation,{initialize:automationServerRevision<0,deliver:displayOsBootReady});
    else if(automationSyncDirty&&!automationSyncBusy)void syncAutomationToServer({quiet:true});
    if (!preview) {
      const system=currentSystem();
      if(system.desired_system!=='display-os') { void leaveForClassicOS(); return remote; }
    }
    if(activeApp==='whiteboard'&&boardRemoteControlled&&remote?.whiteboard?.remote_active&&remote.whiteboard.document&&Number(remote.whiteboard.revision)!==boardRemoteRevision){syncRemoteBoardDocument(remote.whiteboard.document,remote.whiteboard.revision);renderApp('whiteboard');}
    else if(activeApp==='whiteboard'&&boardRemoteControlled&&remote?.whiteboard?.remote_active===false){setStatus('管理端白板会话已结束，返回大屏桌面。','info',2800);await finalizeBoardExit('home');return remote;}
    if(activeApp==='knowledge'&&!selectedEntryId) await loadKnowledge({force:Date.now()-entriesLoadedAt>=60000});
    else if(activeApp==='information') {
      if(Date.now()-entriesLoadedAt>=60000)await loadKnowledge({force:true});
      if(informationSignature(remote)!==renderedInformationSignature){const oldScroll=primarySurface.scrollTop;renderApp(activeApp);primarySurface.scrollTop=oldScroll;}
      else updateInformationLiveValues();
    } else if(activeApp==='courses'||activeApp==='timer'||activeApp==='announcements') {
      const oldScroll=primarySurface.scrollTop;renderApp(activeApp);primarySurface.scrollTop=oldScroll;
    } else if(activeApp==='media') {
      const sig = JSON.stringify((remote?.media_queue||[]).map(m => [m.media_id, m.url, m.sort_order]));
      if (sig !== window.__dosMediaQueueSig) { window.__dosMediaQueueSig = sig; renderMedia(); }
    }
    if(!quiet) setStatus('', 'info');
    renderDock();
    renderLiveActivities();
    return remote;
  } catch(error) {
    if (!quiet) setStatus(`连接异常：${error.message}`,'error');
    if(error.status===409&&error.data?.pairing_required&&!preview) void beginPairing();
    throw error;
  }
}
async function beginPairing(){
  if (embeddedApp) { setStatus('请先在主屏完成终端绑定。','error'); return; }
  try{const result=await api('/api/display/pairing-code',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,terminal_name:'ClassNote Display OS'}});if(result.paired){location.reload();return;}pairCode=result.code||'';primarySurface.innerHTML=`<section class="dos-pairing"><h1>绑定教室终端</h1><p>在管理端进入终端管理，输入此配对码。</p><strong>${escapeHtml(pairCode||'正在生成…')}</strong><small>${escapeHtml(dateString(result.expires_at))} 失效</small></section>`;finishPrimaryRender();const watch=setInterval(async()=>{try{const status=await api('/api/display/pairing-status',{method:'POST',body:{terminal_id:terminalId,code:pairCode}});if(status.paired){clearInterval(watch);location.reload();}}catch{}},3000);}catch(error){setStatus(`无法生成配对码：${error.message}`,'error');}
}
async function sendHeartbeat() {
  if(preview||embeddedApp||heartbeatBusy||!currentState)return;
  heartbeatBusy=true;
  try{
    const state=currentSystem();
    const canCaptureScreen=globalThis.isSecureContext===true&&typeof navigator.mediaDevices?.getDisplayMedia==='function';
    const mediaQueue=currentState?.media_queue||[],mediaItem=activeApp==='media'?mediaQueue[selectedMediaIndex]:null,mediaVideo=activeApp==='media'?$(`video[data-dos-media]`,primarySurface):null;
    const mediaState={kind:['image','video','pdf'].includes(mediaItem?.kind)?mediaItem.kind:'',playing:Boolean(mediaVideo&&!mediaVideo.paused&&!mediaVideo.ended),index:mediaItem?selectedMediaIndex:0,count:mediaQueue.length,current_time:Number(mediaVideo?.currentTime)||0,duration:Number(mediaVideo?.duration)||0};
    await api('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,kind:'screen',terminal_name:'ClassNote 教室大屏 · Display OS',system_id:'display-os',system_revision:Number(state.system_revision||0),display_os_config_revision:appliedConfigRevision,display_os_runtime:{protocol_version:1,system_version:buildVersion,build_id:buildTime,app_ids:apps.map(app=>app.id),capabilities:['apps.open','apps.return-home','windows.multiwindow','windows.side-by-side','windows.stacked','windows.floating','windows.picture-in-picture','windows.focus','windows.minimize','windows.close','windows.promote','apps.knowledge.navigate','apps.information.refresh','apps.courses.view','apps.clock.control','apps.announcements.refresh','apps.timer.control','apps.media.control','desktop.config','desktop.dock.order','desktop.dock.auto-hide',...(canCaptureScreen?['screen.capture']:[])]},mode:appMode(activeApp),entry_id:selectedEntryId,page:1,resolution:`${screen.width}x${screen.height}`,user_agent:navigator.userAgent.slice(0,512),uptime_seconds:Math.floor((Date.now()-startedAt)/1000),received_config_revision:Number(currentState.config_revision||0),applied_config_revision:Number(currentState.config_revision||0),received_control_revision:Number(currentState.control?.revision||0),applied_control_revision:Number(currentState.control?.revision||0),interaction_state:{active_tool:activeApp==='whiteboard'?'whiteboard':'display',active_app:activeApp,display_os_window_state:windowManager.snapshot,display_os_media_state:mediaState,screen_capture_active:Boolean(screenCaptureStream),timer_status:currentState.settings?.timer_status||currentState.settings?.countdown_status||'idle',whiteboard_active:activeApp==='whiteboard',whiteboard_local_active:activeApp==='whiteboard'&&!boardRemoteControlled,fullscreen:Boolean(document.fullscreenElement),last_activity_at:new Date(lastInteractionAt).toISOString(),idle_seconds:Math.min(86400,Math.max(0,Math.floor((Date.now()-lastInteractionAt)/1000))),teaching_locked:document.body.dataset.teachingLocked==='true',do_not_disturb:focusPreferences.doNotDisturb===true,focus_mode:focusMode===true,manual_scene_at:announcementManualAt?new Date(announcementManualAt).toISOString():'',local_controls_enabled:true}}});
  }catch(error){if(navigator.onLine)setStatus(`终端同步中断：${error.message}`,'error');}
  finally{heartbeatBusy=false;}
}
async function timerAction(action){
  if(preview){setStatus('预览模式不发送计时指令。','info',2500);return;}
  const settings=currentState?.settings||{};
  try{await api('/api/display/local-control',{method:'POST',body:{action:'timer',timer_action:action,timer_type:settings.timer_type||'countdown',display_mode:settings.timer_display_mode||'fullscreen',duration_seconds:Number(settings.countdown_duration_seconds)||2700,title:settings.timer_title||'课堂计时'}});await refreshState({quiet:true});setStatus('计时指令已发送；状态以终端确认和同步数据为准。','info',3500);}catch(error){setStatus(`计时指令失败：${error.message}`,'error',5000);}
}
const clockTick = () => { updateClock(); tickAnnouncements(); syncCourseLifecycle(); };
workspace.addEventListener('pointerdown',event=>{
  if(boardRemoteControlled&&activeApp==='whiteboard'&&event.target.closest('#dos-board-toolbar,#dos-board-settings-panel,#dos-board-pages-panel,#dos-board-selection-toolbar')&&!event.target.closest('[data-action="home"]')){event.preventDefault();event.stopPropagation();return;}
  const control=event.target.closest('[data-action="board-pen"],[data-action="board-eraser"],[data-action="board-shape"]');
  if(!control||activeApp!=='whiteboard'||!boardContext)return;
  window.clearTimeout(boardToolPressTimer);
  const targetTool=control.dataset.action==='board-pen'?'pen':control.dataset.action==='board-eraser'?'eraser':'shape';
  boardToolPressTimer=window.setTimeout(()=>{
    if(!boardContext||activeApp!=='whiteboard')return;
    boardToolPressTimer=0;boardContext.tool=targetTool;closeBoardPanels();setBoardSettingsPanel(targetTool,true);syncBoardToolbar();suppressBoardToolClickUntil=Date.now()+700;
  },420);
});
document.addEventListener('pointerup',()=>{window.clearTimeout(boardToolPressTimer);boardToolPressTimer=0;},true);
document.addEventListener('pointercancel',()=>{window.clearTimeout(boardToolPressTimer);boardToolPressTimer=0;},true);
workspace.addEventListener('click',event=>{
  if(boardRemoteControlled&&activeApp==='whiteboard'&&event.target.closest('#dos-board-toolbar,#dos-board-settings-panel,#dos-board-pages-panel,#dos-board-selection-toolbar,[data-board-pen-type],[data-board-eraser-mode],[data-board-shape],[data-board-color],[data-board-background]')&&!event.target.closest('[data-action="home"]')){event.preventDefault();event.stopImmediatePropagation();setStatus('白板由管理端远程控制，当前终端仅显示同步内容。','info',2500);return;}
  if(!event.target.closest('.dos-secondary-window')&&windowManager.snapshot.focusedWindow!=='main')windowManager.focus('main');
  if(event.target.closest('[data-action="dock-temporary-hide"]')){temporarilyHideNavigation('dock');return;}
  const open=event.target.closest('[data-open-app]');if(open){void openApp(open.dataset.openApp);return;}
  if(activeApp==='settings'&&event.target.closest('[data-action="settings-clock-open"]')){
    settingsSubpage='clock';
    void ensureAppRuntime('clock').then(()=>{if(activeApp==='settings'&&settingsSubpage==='clock')renderSettings();}).catch(error=>setStatus(`时钟设置暂时无法打开：${error.message}`,'error',4500));
    return;
  }
  if(activeApp==='settings'&&settingsSubpage==='clock'&&event.target.closest('[data-action="settings-clock-back"]')){settingsSubpage='';renderSettings();return;}
  if(activeApp==='settings'&&settingsSubpage==='clock'&&handleClockEditorClick(event))return;
  if(activeApp==='settings'&&event.target.closest('[data-action="course-alert-toggle"]')){courseAlertPreferences=readCourseAlertPreferences();courseAlertPreferences.sound=!courseAlertPreferences.sound;saveCourseAlertPreferences();renderSettings();return;}
  if(activeApp==='settings'&&handleSettingsTransferClick(event))return;
  if(activeApp==='settings'&&handleMotionSettingsClick(event))return;
  if(activeApp==='clock'&&handleClockEditorClick(event))return;
  if(activeApp==='scenes'&&handleScenesClick(event))return;
  const readingLayout=event.target.closest('button[data-reading-layout]')?.dataset.readingLayout;
  if(readingLayout&&['full','dual','editorial'].includes(readingLayout)){try{localStorage.setItem(`classnote.display-os.reading-layout.${terminalId}`,readingLayout);}catch{}renderKnowledge();return;}
  const requestedCourseView=event.target.closest('button[data-action="course-view"]')?.dataset.value;
  if(requestedCourseView&&storeCourseView(requestedCourseView)){renderCourses();return;}
  const ovEntry=event.target.closest('[data-overview-open-entry]');
  if(ovEntry){selectedEntryId=ovEntry.dataset.overviewOpenEntry;knowledgePageIndex=0;knowledgeAnchorBlock=0;saveKnowledgeSelection(selectedEntryId);void openApp('knowledge');return;}
  const boardEntry=event.target.closest('[data-board-entry-id]');
  if(boardEntry){selectedEntryId=boardEntry.dataset.boardEntryId;knowledgePageIndex=0;knowledgeAnchorBlock=0;saveKnowledgeSelection(selectedEntryId);writeLocalPref(`classnote.display-os.knowledge.${terminalId}`,{...readLocalPref(`classnote.display-os.knowledge.${terminalId}`,{}),mode:'standard'});renderKnowledge();return;}
  const ovToggle=event.target.closest('[data-ov-toggle]');
  if(ovToggle&&activeApp==='settings'){const key=ovToggle.dataset.ovToggle,cur=readOverviewPreferences();writeLocalPref(`classnote.display-os.overview.${terminalId}`,{...readLocalPref(`classnote.display-os.overview.${terminalId}`,{}),[key]:!cur[key]});renderSettings();return;}
  const knToggle=event.target.closest('[data-kn-toggle]');
  if(knToggle&&activeApp==='settings'){const key=knToggle.dataset.knToggle,cur=readKnowledgePreferences();writeLocalPref(`classnote.display-os.knowledge.${terminalId}`,{...readLocalPref(`classnote.display-os.knowledge.${terminalId}`,{}),[key]:!cur[key]});renderSettings();return;}
  const settingsCatBtn=event.target.closest('[data-settings-cat]');
  if(settingsCatBtn&&activeApp==='settings'){settingsCategory=settingsCatBtn.dataset.settingsCat||'display';renderSettings();return;}
  const mdToggle=event.target.closest('[data-md-toggle]');
  if(mdToggle&&activeApp==='settings'){const key=mdToggle.dataset.mdToggle,cur=readMediaPreferences();writeLocalPref(`classnote.display-os.media.${terminalId}`,{...readLocalPref(`classnote.display-os.media.${terminalId}`,{}),[key]:!cur[key]});renderSettings();return;}
  const entry=event.target.closest('button[data-entry-id]');if(entry){selectedEntryId=entry.dataset.entryId;knowledgeHistoryOpen=false;knowledgeToolsOpen=false;saveKnowledgeSelection(selectedEntryId);renderKnowledge();return;}
  const penType=event.target.closest('[data-board-pen-type]')?.dataset.boardPenType;
  if(penType&&boardContext&&BOARD_PEN_TYPES.includes(penType)){const prefs=readBoardPreferences(),pen=selectBoardPen(prefs,penType);boardContext.penType=penType;boardContext.color=pen.color;boardContext.brushWidth=pen.width;boardContext.opacity=pen.opacity;boardContext.tool='pen';saveBoardPreferences();closeBoardPanels();syncBoardToolbar();return;}
  const eraserMode=event.target.closest('[data-board-eraser-mode]')?.dataset.boardEraserMode;
  if(eraserMode&&boardContext&&['area','stroke'].includes(eraserMode)){const prefs=readBoardPreferences();prefs.eraserMode=eraserMode;boardContext.eraserMode=eraserMode;saveBoardPreferences();$('#dos-board-settings-panel').querySelectorAll('[data-board-eraser-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardEraserMode===eraserMode)));return;}
  const shapeType=event.target.closest('button[data-board-shape]')?.dataset.boardShape;
  if(shapeType&&boardContext&&['line','rectangle','ellipse','triangle','arrow','ruler','protractor','compass','axes'].includes(shapeType)){const prefs=readBoardPreferences();prefs.shapeType=shapeType;boardContext.shapeType=shapeType;boardContext.tool='shape';setBoardSelection([]);saveBoardPreferences();closeBoardPanels();syncBoardToolbar();$('#dos-board-settings-panel').querySelectorAll('[data-board-shape]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardShape===shapeType)));return;}
  const swatch=event.target.closest('button[data-board-color]')?.dataset.boardColor;
  if(swatch&&boardContext){const prefs=readBoardPreferences();updateBoardPenPreference(prefs,'color',swatch);rememberBoardColor(prefs,swatch);boardContext.color=swatch;saveBoardPreferences();const customColor=$('[data-board-custom-color]');if(customColor)customColor.value=swatch;$('#dos-board-settings-panel').querySelectorAll('[data-board-color]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardColor.toLowerCase()===swatch.toLowerCase())));updateBoardRecentColorControl();syncBoardToolbar();return;}
  const background=event.target.closest('button[data-board-background]')?.dataset.boardBackground;
  if(background&&BOARD_BACKGROUNDS.includes(background)&&boardContext){const prefs=readBoardPreferences();boardContext.page.background=background;if(background==='custom'){boardContext.page.backgroundColor=boardContext.page.backgroundColor||prefs.backgroundColor;prefs.backgroundColor=boardContext.page.backgroundColor;}prefs.background=background;saveBoardPreferences();$('#dos-board').dataset.background=background;$('#dos-board').style.setProperty('--board-custom-background',boardContext.page.backgroundColor||prefs.backgroundColor);$('#dos-board-settings-panel').querySelectorAll('[data-board-background]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardBackground===background)));const color=$('[data-board-custom-background]');if(color)color.value=boardContext.page.backgroundColor||prefs.backgroundColor;return;}
  const teachingToolBtn = event.target.closest('[data-board-teaching-tool]');
  if(teachingToolBtn && boardContext){
    const type = teachingToolBtn.dataset.boardTeachingTool;
    if(boardActiveTeachingTool?.type === type) boardActiveTeachingTool = null;
    else boardActiveTeachingTool = createTeachingToolState(type, boardContext.width, boardContext.height);
    renderBoardTeachingToolOverlay();
    closeBoardPanels();
    syncBoardToolbar();
    return;
  }
  const fnPresetBtn = event.target.closest('[data-board-fn-preset]');
  if(fnPresetBtn && boardContext){
    const inp = $('#dos-board-fn-input');
    if(inp) inp.value = fnPresetBtn.dataset.boardFnPreset;
    boardFunctionExpr = fnPresetBtn.dataset.boardFnPreset;
    return;
  }
  const actionControl=event.target.closest('[data-action]');const action=actionControl?.dataset.action;if(!action)return;
  if(action==='home'){void closeToHome();return;}if(action==='launcher'){if(!embeddedApp)openWindowManager();return;}
  if(action==='knowledge-tools'){knowledgeToolsOpen=!knowledgeToolsOpen;renderKnowledge();return;}
  if(action==='knowledge-history'){openKnowledgeHistoryDrawer();return;}
  if(action==='board-prev'){knowledgeBoardPage=Math.max(0,knowledgeBoardPage-1);renderKnowledge();return;}
  if(action==='board-next'){knowledgeBoardPage++;renderKnowledge();return;}
  if(action==='knowledge-list'){knowledgeHistoryOpen=false;knowledgeToolsOpen=false;if(currentReadingLayout()==='dual'){try{localStorage.setItem(`classnote.display-os.reading-layout.${terminalId}`,'full');}catch{}}renderKnowledge();return;}
  if(action==='entry-prev'||action==='entry-next'){stepKnowledgeEntry(action==='entry-next'?1:-1);return;}
  if(action==='media-prev'||action==='media-next'){const items=currentState?.media_queue||[];if(!items.length)return;const nextIndex=Math.max(0,Math.min(items.length-1,selectedMediaIndex+(action==='media-next'?1:-1)));if(nextIndex===selectedMediaIndex)return;selectedMediaIndex=nextIndex;mediaActivityEndedId='';mediaPlayback={mediaId:'',error:'',endedAt:0,lastUpdateAt:0};renderMedia();return;}
  if(action==='media-retry'){const video=$('video[data-dos-media]',primarySurface);mediaPlayback.error='';selectorMediaRetry(video);return;}
  if(action==='fullscreen'){requestShellFullscreenToggle();return;}
  if(boardRemoteControlled&&action.startsWith('board-')){setStatus('白板由管理端远程控制，当前终端仅显示同步内容。','info',2500);return;}
  if(action==='board-panel-pin'){boardPanelPinned=!boardPanelPinned;const btn=$('[data-action="board-panel-pin"]');if(btn){btn.setAttribute('aria-pressed',String(boardPanelPinned));btn.textContent=boardPanelPinned?'已固定':'固定面板';}return;}
  if(action==='board-immersive-toggle'){boardImmersiveCollapsed=!boardImmersiveCollapsed;const root=$('.dos-board-app');if(root)root.dataset.immersiveCollapsed=String(boardImmersiveCollapsed);const fab=$('.dos-board-restore-fab');if(fab)fab.hidden=!boardImmersiveCollapsed;return;}
  if(action==='board-text'&&boardContext){boardContext.tool='text';setBoardSelection([]);closeBoardPanels();syncBoardToolbar();return;}
  if(action==='board-sticky'&&boardContext){boardContext.tool='sticky';setBoardSelection([]);closeBoardPanels();syncBoardToolbar();return;}
  if(action==='board-laser'&&boardContext){boardContext.tool='laser';setBoardSelection([]);closeBoardPanels();syncBoardToolbar();return;}
  if(action==='board-image'&&boardContext){$('#dos-board-image-input')?.click();return;}
  if((action==='board-rulers'||action==='board-math')&&boardContext){const target=action==='board-rulers'?'rulers':'math';const opening=$('#dos-board-settings-panel').hidden || $('#dos-board-settings-panel').querySelector(`[data-board-settings="${target}"]`)?.hidden;setBoardSettingsPanel(target,Boolean(opening));$('#dos-board-pages-panel').hidden=true;return;}
  if(action==='board-insert-axes'&&boardContext){insertBoardCoordinateAxes();closeBoardPanels({force:true});return;}
  if(action==='board-plot-fn'&&boardContext){plotBoardMathFunction($('#dos-board-fn-input')?.value||boardFunctionExpr);return;}
  if(action==='board-export-png'&&boardContext){void exportCurrentBoardPage();return;}
  if(action==='board-export-pdf'&&boardContext){void exportAllBoardPagesPdf();return;}
  if(action==='board-select'&&boardContext){boardContext.tool='select';setBoardSelection([]);closeBoardPanels();syncBoardToolbar();redrawBoard();return;}
  if(action==='board-object-copy'&&boardContext?.selectedObjectId){const ids=boardSelectedObjectIds(),items=boardVisibleObjects().filter(stroke=>ids.includes(stroke.id)),copies=items.map(item=>{const copy=boardTranslateObject(structuredClone(item),{x:18/Math.max(1,boardContext.width),y:18/Math.max(1,boardContext.height)});copy.id=crypto.randomUUID?.()||`stroke_${Date.now()}_${Math.random().toString(36).slice(2)}`;return copy;});if(copies.length===1)boardContext.history.push(copies[0]);else if(copies.length>1)boardContext.history.push({tool:'add-objects',id:crypto.randomUUID?.()||`copy_${Date.now()}`,objects:copies,points:[]});if(copies.length){boardContext.redo.length=0;setBoardSelection(copies.map(item=>item.id));redrawBoard();updateBoardHistoryButtons();}return;}
  if(action==='board-object-delete'&&boardContext?.selectedObjectId){boardContext.history.push({tool:'erase-strokes',id:crypto.randomUUID?.()||`delete_${Date.now()}`,targetIds:boardSelectedObjectIds(),points:[]});boardContext.redo.length=0;setBoardSelection([]);redrawBoard();updateBoardHistoryButtons();return;}
  if(action==='board-selection-clear'&&boardContext){setBoardSelection([]);redrawBoard();return;}
  if(action==='wm-minimize'){windowManager.minimizeSecondary();return;}
  if(action==='wm-maximize'){const current=windowManager.snapshot.layout;try{windowManager.setLayout(current==='secondary-maximized'?'side-by-side':'secondary-maximized');}catch(error){setStatus(error.message,'info',3000);}return;}
  if(action==='wm-close'){windowManager.closeSecondary();return;}
  if(action==='wm-restore'){windowManager.restoreSecondary();return;}
  if(action==='wm-focus'){windowManager.focus('secondary');return;}
  if(['board-pen','board-eraser','board-shape'].includes(action)&&boardContext){if(Date.now()<suppressBoardToolClickUntil){suppressBoardToolClickUntil=0;event.preventDefault();return;}const targetTool=action==='board-pen'?'pen':action==='board-eraser'?'eraser':'shape';if(boardContext.tool===targetTool){if(boardInitialToolTapPending){boardInitialToolTapPending=false;closeBoardPanels();syncBoardToolbar();return;}const opening=$('#dos-board-settings-panel').hidden;setBoardSettingsPanel(targetTool,opening);$('#dos-board-pages-panel').hidden=true;$('#dos-board-toolbar [data-action="board-pages"]')?.setAttribute('aria-expanded','false');}else{boardContext.tool=targetTool;setBoardSelection([]);boardInitialToolTapPending=false;closeBoardPanels();}syncBoardToolbar();redrawBoard();return;}
  if(action==='board-pages'){const panel=$('#dos-board-pages-panel');if(!panel)return;const opening=panel.hidden;closeBoardPanels();panel.hidden=!opening;actionControl.setAttribute('aria-expanded',String(opening));if(opening)renderBoardPagePanel();return;}
  if(action==='board-page-prev'){switchBoardPage(boardPageIndex-1);return;}
  if(action==='board-page-next'){switchBoardPage(boardPageIndex+1);return;}
  if(action==='board-page-new'){createBoardPage();return;}
  if(action==='board-page-select'){switchBoardPage(Number(actionControl.dataset.pageIndex));return;}
  if(action==='board-page-duplicate'){duplicateBoardPage(Number(actionControl.dataset.pageIndex));return;}
  if(action==='board-page-up'||action==='board-page-down'){const index=Number(actionControl.dataset.pageIndex),delta=action==='board-page-up'?-1:1,target=index+delta;if(index>=0&&target>=0&&target<boardPages.length){const activeId=boardPages[boardPageIndex]?.id;[boardPages[index],boardPages[target]]=[boardPages[target],boardPages[index]];boardPageIndex=Math.max(0,boardPages.findIndex(page=>page.id===activeId));boardContext=null;renderWhiteboard();$('#dos-board-pages-panel').hidden=false;$('#dos-board-toolbar [data-action="board-pages"]')?.setAttribute('aria-expanded','true');renderBoardPagePanel();}return;}
  if(action==='board-page-delete'){const index=Number(actionControl.dataset.pageIndex);overlayRoot.innerHTML=`<div class="dos-dialog-backdrop" data-board-dialog-backdrop><section class="dos-dialog" role="alertdialog" aria-modal="true"><h2>删除白板页面？</h2><p>“${escapeHtml(boardPages[index]?.title||'白板页面')}”中的笔迹会被删除。</p><div class="dos-dialog-actions"><button class="dos-action" data-action="cancel-board-clear">取消</button><button class="dos-action dos-action--primary" data-action="confirm-delete-board-page" data-page-index="${index}">删除页面</button></div></section></div>`;return;}
  if((action==='board-pen'||action==='board-eraser'||action==='board-shape')&&boardContext){return;}
  if(action==='board-clear'){openClearBoardDialog();return;}if(action==='board-undo'){undoBoard();return;}if(action==='board-redo'){redoBoard();return;}
  if(action==='local-theme-toggle'){const next=document.body.dataset.theme==='dark'?'light':'dark';document.body.dataset.theme=next;if(activeApp==='settings')renderSettings();return;}
  if(action==='frame-upload-toggle'){if(screenCaptureStream)stopScreenCapture();else void startScreenCapture().catch(error=>setStatus(`无法开启最近画面回传：${error.message}`,'error',5000));return;}
  if(action==='frame-upload-on-switch'){const cur=readFrameUploadPreferences();saveFrameUploadPreferences({uploadOnSwitch:!cur.uploadOnSwitch});renderSettings();return;}
  if(action==='frame-upload-now'){void uploadScreenFrame({manual:true});return;}
  if(action==='frame-upload-revoke'){stopScreenCapture();setStatus('已撤销屏幕共享授权并停止回传。','info',3000);return;}
  if(action.startsWith('timer-')){void timerAction(action.slice(6));return;}
});
workspace.addEventListener('change',event=>{
  if(activeApp==='settings'&&event.target.matches('[data-settings-snapshot-file]')){void readSettingsSnapshotFile(event.target);return;}
  if(activeApp==='settings'&&event.target.matches('[data-ov-pref]')){writeLocalPref(`classnote.display-os.overview.${terminalId}`,{...readLocalPref(`classnote.display-os.overview.${terminalId}`,{}),[event.target.dataset.ovPref]:event.target.value});return;}
  if(activeApp==='settings'&&event.target.matches('[data-kn-pref]')){writeLocalPref(`classnote.display-os.knowledge.${terminalId}`,{...readLocalPref(`classnote.display-os.knowledge.${terminalId}`,{}),[event.target.dataset.knPref]:event.target.value});return;}
  if(activeApp==='settings'&&event.target.matches('[data-md-pref]')){writeLocalPref(`classnote.display-os.media.${terminalId}`,{...readLocalPref(`classnote.display-os.media.${terminalId}`,{}),[event.target.dataset.mdPref]:event.target.value});return;}
  if(activeApp==='settings'&&event.target.matches('[data-course-view-select]')){storeCourseView(event.target.value);return;}
  if(activeApp==='settings'&&event.target.matches('[data-frame-pref]')){const key=event.target.dataset.framePref;const val=key==='intervalSec'?Number(event.target.value):event.target.value;saveFrameUploadPreferences({[key]:val});if(key==='intervalSec')rescheduleScreenFrameTimer();renderSettings();return;}
  if(activeApp==='scenes'&&event.target.matches('[data-rule-field="trigger"]')){const row=primarySurface.querySelector('[data-rule-time-row]');if(row)row.hidden=event.target.value!=='time';}
});
overlayRoot.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');
  if(control?.dataset.action==='snapshot-cancel'||event.target.matches('[data-snapshot-backdrop]')){importedSettingsSnapshot=null;overlayRoot.replaceChildren();return;}
  if(control?.dataset.action==='snapshot-confirm'){
    if(!importedSettingsSnapshot)return;
    try{settingsSnapshotRuntime.applyDisplaySettingsSnapshot(importedSettingsSnapshot,{storage:localStorage,terminalId,scope:sceneScope,apps});importedSettingsSnapshot=null;location.reload();}
    catch(error){setStatus(`配置导入失败：${error.message}`,'error',6000);}
    return;
  }
  if(control?.dataset.action==='qc-close'||event.target.matches('[data-quick-control-backdrop]')){closeQuickControlCenter();return;}
  if(control?.dataset.action==='qc-theme-toggle'){document.body.dataset.theme=document.body.dataset.theme==='dark'?'light':'dark';renderQuickControlCenter();return;}
  if(control?.dataset.action==='qc-focus-toggle'){applyFocusPreference(!focusMode);renderQuickControlCenter();return;}
  if(control?.dataset.action==='qc-fullscreen'){closeQuickControlCenter();requestShellFullscreenToggle();return;}
  if(control?.dataset.action==='qc-open-whiteboard'){closeQuickControlCenter();void openApp('whiteboard');return;}
  if(control?.dataset.action==='qc-open-upload-settings'){closeQuickControlCenter();settingsCategory='upload';void openApp('settings');return;}
  if(control?.dataset.action==='open-full-settings'){closeQuickControlCenter();void openApp('settings');return;}
  if(control?.dataset.action==='frame-upload-toggle'){if(screenCaptureStream)stopScreenCapture();else void startScreenCapture().catch(error=>setStatus(`无法开启最近画面回传：${error.message}`,'error',5000));return;}
  if(control?.dataset.action==='frame-upload-now'){void uploadScreenFrame({manual:true});return;}
  if(control?.dataset.action==='focus-close'||event.target.matches('[data-focus-backdrop]')){closeFocusCenter();return;}
  if(control?.dataset.action==='focus-setting'){updateFocusPreference(control.dataset.setting,control.getAttribute('aria-checked')!=='true');renderFocusCenter();return;}
  if(control?.dataset.action==='focus-mode-toggle'){applyFocusPreference(!focusMode);renderFocusCenter();return;}
  if(control?.dataset.action==='classic-recovery-cancel'||event.target.matches('[data-classic-recovery-backdrop]')){closeBoardDialog();return;}
  if(control?.dataset.action==='classic-recovery-confirm'){location.replace('/display.html?recover=classic');return;}
  if(control?.dataset.action==='scene-confirm-run'){const sceneId=pendingSceneId;pendingSceneId='';closeBoardDialog();if(sceneId)void executeScene(sceneId).catch(error=>setStatus(`场景未运行：${error.message}`,'error',5000));return;}
  if(control?.dataset.action==='scene-cancel-run'||event.target.matches('[data-scene-dialog-backdrop]')){pendingSceneId='';closeBoardDialog();return;}
  if(control?.dataset.action==='notification-close'||event.target.matches('[data-notification-backdrop]')){closeNotificationCenter();return;}
  if(control?.dataset.action==='notification-clear'){activityCenter.clear();renderNotificationList();return;}
  if(control?.dataset.action==='notification-dismiss'){activityCenter.dismiss(control.dataset.id);renderNotificationList();return;}
  const notificationCategoryButton=event.target.closest('[data-notification-category]');
  if(notificationCategoryButton){notificationCategory=notificationCategoryButton.dataset.notificationCategory||'';overlayRoot.querySelectorAll('[data-notification-category]').forEach(button=>button.setAttribute('aria-pressed',String(button===notificationCategoryButton)));renderNotificationList();return;}
  if(control?.dataset.action==='wm-dismiss'||event.target.matches('[data-wm-backdrop]')){dismissWindowManager();return;}
  if(control?.dataset.action==='wm-open-main'){
    const id=control.dataset.appId;dismissWindowManager();void openApp(id);return;
  }
  if(control?.dataset.action==='wm-open-secondary'){
    try{windowManager.openSecondary(control.dataset.appId);dismissWindowManager();}
    catch(error){setStatus(error.message,'info',3500);}
    return;
  }
  if(control?.dataset.action==='wm-layout'){
    try{windowManager.setLayout(control.dataset.layout);}
    catch(error){setStatus(error.message,'info',3500);}
    dismissWindowManager();return;
  }
  if(control?.dataset.action==='wm-minimize'){windowManager.minimizeSecondary();dismissWindowManager();return;}
  if(control?.dataset.action==='wm-focus'){windowManager.focus('secondary');dismissWindowManager();return;}
  if(control?.dataset.action==='wm-close'){windowManager.closeSecondary();dismissWindowManager();return;}
  if(control?.dataset.action==='board-exit-stay'){closeBoardDialog();return;}
  if(control?.dataset.action==='board-exit-export'){
    void exportCurrentBoardPage().then(()=>closeBoardDialog()).catch(error=>setStatus(`白板图片导出失败：${error.message}`,'error',5000));
    return;
  }
  if(control?.dataset.action==='board-exit-confirm'){
    const destination=pendingBoardDestination;
    closeBoardDialog();
    void finalizeBoardExit(destination);
    return;
  }
  if(event.target.closest('[data-action="cancel-board-clear"]')||event.target.matches('[data-board-dialog-backdrop]')){closeBoardDialog();return;}
  if(event.target.closest('[data-action="confirm-delete-board-page"]')){const index=Number(event.target.closest('[data-action="confirm-delete-board-page"]').dataset.pageIndex);deleteBoardPage(index);closeBoardDialog();setStatus('白板页面已删除。','info',1800);return;}
  if(event.target.closest('[data-action="confirm-board-clear"]')){clearBoard();closeBoardDialog();setStatus('本页白板已清空。','info',1800);}
});
overlayRoot.addEventListener('input',event=>{
  const kInput=event.target.closest('[data-knowledge-search]');
  if(kInput){const cursor=kInput.selectionStart;knowledgeQuery=kInput.value;const listHost=$('.dos-drawer-list',overlayRoot);const countEl=$('.dos-reader-count',overlayRoot);const items=matchingKnowledgeEntries();if(listHost)listHost.innerHTML=renderKnowledgeList(items,selectedEntryId);if(countEl)countEl.textContent=`${items.length} 条`;return;}
  const input=event.target.closest('[data-notification-search]');if(!input)return;
  const cursor=input.selectionStart;notificationQuery=input.value;renderNotificationList();
  const next=$('[data-notification-search]',overlayRoot);next?.focus();if(next&&cursor!=null)next.setSelectionRange(cursor,cursor);
});
overlayRoot.addEventListener('toggle',event=>{
  const details=event.target.closest?.('.dos-notification-item');
  if(!details?.open||details.dataset.read==='true')return;
  if(activityCenter.markRead(details.dataset.notificationId)){details.dataset.read='true';const summary=$('.dos-notification-summary',overlayRoot);if(summary)summary.textContent=`${activityCenter.list({query:notificationQuery,category:notificationCategory}).length} 条活动 · ${activityCenter.unreadCount()} 条未读`;}
},true);
overlayRoot.addEventListener('input',event=>{if(event.target.matches('[data-wm-ratio]'))windowManager.setRatio(Number(event.target.value)/100);});
workspace.addEventListener('input',event=>{
  if(boardRemoteControlled&&activeApp==='whiteboard'&&event.target.closest('#dos-board-settings-panel')){event.preventDefault();return;}
  if(!boardContext)return;
  const prefs=readBoardPreferences();
  if(event.target.matches('[data-board-width]')){const pen=updateBoardPenPreference(prefs,'width',Number(event.target.value));boardContext.brushWidth=pen.width;event.target.nextElementSibling.value=`${pen.width}px`;}
  if(event.target.matches('[data-board-opacity]')){const pen=updateBoardPenPreference(prefs,'opacity',Number(event.target.value)/100);boardContext.opacity=pen.opacity;event.target.nextElementSibling.value=`${event.target.value}%`;}
  if(event.target.matches('[data-board-eraser-width]')){prefs.eraserWidth=Number(event.target.value);boardContext.eraserWidth=prefs.eraserWidth;event.target.nextElementSibling.value=`${prefs.eraserWidth}px`;}
  if(event.target.matches('[data-board-width],[data-board-opacity],[data-board-eraser-width]'))saveBoardPreferences();
});
workspace.addEventListener('change',event=>{
  if(boardRemoteControlled&&activeApp==='whiteboard'&&event.target.closest('#dos-board-settings-panel')){event.preventDefault();return;}
  const input=event.target.closest('[data-board-custom-color]');
  const backgroundInput=event.target.closest('[data-board-custom-background]');
  if(!boardContext)return;
  if(backgroundInput){
    const value=backgroundInput.value.trim();
    if(!/^#[0-9a-fA-F]{6}$/.test(value)){backgroundInput.setCustomValidity('请输入 # 加 6 位十六进制颜色，例如 #ffffff。');backgroundInput.reportValidity();backgroundInput.value=boardContext.page.backgroundColor||'#ffffff';return;}
    backgroundInput.setCustomValidity('');const prefs=readBoardPreferences(),color=value.toLowerCase();prefs.background='custom';prefs.backgroundColor=color;boardContext.page.background='custom';boardContext.page.backgroundColor=color;$('#dos-board').dataset.background='custom';$('#dos-board').style.setProperty('--board-custom-background',color);saveBoardPreferences();$('#dos-board-settings-panel').querySelectorAll('[data-board-background]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardBackground==='custom')));return;
  }
  if(!input)return;
  const value=input.value.trim();
  if(!/^#[0-9a-fA-F]{6}$/.test(value)){input.setCustomValidity('请输入 # 加 6 位十六进制颜色，例如 #202124。');input.reportValidity();input.value=boardContext.color;return;}
  input.setCustomValidity('');
  const color=value.toLowerCase(),prefs=readBoardPreferences();updateBoardPenPreference(prefs,'color',color);rememberBoardColor(prefs,color);boardContext.color=color;saveBoardPreferences();updateBoardRecentColorControl();
  $('#dos-board-settings-panel').querySelectorAll('[data-board-color]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardColor.toLowerCase()===color)));
  syncBoardToolbar();
});
workspace.addEventListener('input',event=>{if(!event.target.matches('[data-clock-setting]'))return;const prefs=readClockPreferences(),key=event.target.dataset.clockSetting;if(!['size','weight','spacing'].includes(key))return;prefs[key]=Number(event.target.value);const output=event.target.nextElementSibling;if(output)output.value=key==='size'?`${prefs[key]}px`:key==='spacing'?`${prefs[key]}px`:String(prefs[key]);saveClockPreferences();applyClockPreferences();updateClock();});
workspace.addEventListener('input',event=>{
  const input=event.target.closest('[data-course-alert-setting]');if(!input||activeApp!=='settings')return;
  const key=input.dataset.courseAlertSetting;if(!['startLeadSeconds','endLeadSeconds'].includes(key))return;
  const maximum=key==='startLeadSeconds'?900:600;
  courseAlertPreferences=readCourseAlertPreferences();courseAlertPreferences[key]=Math.max(0,Math.min(maximum,Math.round(Number(input.value)||0)));saveCourseAlertPreferences();
  const output=input.parentElement?.querySelector('output');if(output)output.value=`${courseAlertPreferences[key]} 秒`;
  const description=input.parentElement?.querySelector('small');if(description)description.textContent=key==='startLeadSeconds'?`提前 ${courseAlertPreferences[key]} 秒提示下一节课程`:`提前 ${courseAlertPreferences[key]} 秒提示当前课程结束`;
});
workspace.addEventListener('input',event=>{
  const input=event.target.closest('[data-motion-setting]');if(!input)return;
  const key=input.dataset.motionSetting;
  if(!['duration','intensity'].includes(key))return;
  const value=Number(input.value);motionController.update({[key]:value});
  const output=input.parentElement?.querySelector('output');
  if(output)output.value=key==='duration'?`${motionController.snapshot().duration} ms`:`${motionController.snapshot().intensity}%`;
});
workspace.addEventListener('input',event=>{if(event.target.matches('[data-wm-ratio]'))windowManager.setRatio(Number(event.target.value)/100);});
workspace.addEventListener('input',event=>{
  const input=event.target.closest('[data-knowledge-search]');
  if(!input)return;
  const cursor=input.selectionStart;
  knowledgeQuery=input.value;
  renderKnowledge();
  const next=$('[data-knowledge-search]');
  next?.focus();
  if(next&&cursor!=null)next.setSelectionRange(cursor,cursor);
});
workspace.addEventListener('scroll',persistKnowledgePosition,true);
$('#dos-dock').addEventListener('click',event=>{
  if(event.target.closest('[data-action="dock-temporary-hide"]')){temporarilyHideNavigation('dock');return;}
  if(event.target.closest('[data-action="dock-to-system"]')){dockMode='system-manual';renderDock();return;}
  if(event.target.closest('[data-action="dock-to-context"]')){dockMode='context';renderDock();return;}
  if(activeApp==='media' && mediaController.handleDockInteraction(event.target))return;
  if(activeApp==='knowledge'){
    const act=event.target.closest('[data-action]')?.dataset.action;
    if(act==='entry-prev'){stepKnowledgeEntry(-1);return;}
    if(act==='entry-next'){stepKnowledgeEntry(1);return;}
    if(act==='knowledge-history'){openKnowledgeHistoryDrawer();return;}
  }
  const button=event.target.closest('[data-open-app]');
  if(button){
    if(button.dataset.openApp===activeApp && dockContextHtml){dockMode='context';renderDock();return;}
    void openApp(button.dataset.openApp);
  }
});
$('#dos-dock').addEventListener('pointerenter',()=>{if(config().dock_auto_hide===true&&!dockAutoHideRevealed){dockAutoHideRevealed=true;renderSystemChrome();}});
$('#dos-dock').addEventListener('pointerleave',()=>{if(config().dock_auto_hide===true)window.setTimeout(()=>{if(!dock.matches(':hover')){dockAutoHideRevealed=false;renderSystemChrome();}},180);});
window.addEventListener('pointermove',revealNavigationAtEdge,{passive:true});
window.addEventListener('pointerdown',revealNavigationAtEdge,{capture:true});
$('.dos-topbar').addEventListener('click',event=>{const open=event.target.closest('[data-open-app]');if(open){if(open.dataset.openApp==='settings'){if(quickControlOpen)closeQuickControlCenter();else openQuickControlCenter();return;}void openApp(open.dataset.openApp);return;}if(event.target.closest('[data-action="notifications"]'))openNotificationCenter();else if(event.target.closest('[data-action="live-activity-restore"]')){liveActivityPreferences=readLiveActivityPreferences();liveActivityPreferences.visible=true;saveLiveActivityPreferences();renderLiveActivities();}else if(event.target.closest('[data-action="focus-open"]'))renderFocusCenter();else if(event.target.closest('[data-action="home"]'))void closeToHome();else if(event.target.closest('[data-action="launcher"]'))openWindowManager();else if(event.target.closest('[data-action="topbar-toggle"]'))temporarilyHideNavigation('topbar');else if(event.target.closest('[data-action="fullscreen"]')){requestShellFullscreenToggle();}});
document.addEventListener('click',event=>{
  const dismiss=event.target.closest('[data-action="announcement-dismiss"]');
  if(dismiss){announcementCenter.dismiss(Number(dismiss.dataset.id),announcementContext());renderAnnouncementLayer();return;}
  if(event.target.closest('[data-open-app],[data-action="home"],[data-action="announcement-open-app"]'))announcementManualAt=Date.now();
},true);
document.addEventListener('keydown',event=>{if(event.key==='F2'||event.key==='F3'){event.preventDefault();if(activeApp==='whiteboard')return;const c=config(),target=event.key==='F3'?'dock':'topbar',hidden=target==='topbar'?c.show_topbar===false:c.show_dock===false,visible=target==='topbar'?topbarTemporarilyVisible:dockTemporarilyVisible;if(hidden){if(visible)temporarilyHideNavigation(target);else temporarilyRevealNavigation(target);}return;}if(event.key==='Escape'){if(knowledgeHistoryOpen){event.preventDefault();closeKnowledgeHistoryDrawer();return;}if(activeApp==='settings'&&settingsSubpage==='clock'){event.preventDefault();settingsSubpage='';renderSettings();return;}if(windowManagerOpen){dismissWindowManager();return;}if(liveActivityOpen){liveActivityOpen=false;renderLiveActivities();return;}if(overlayRoot.querySelector('.dos-notification-backdrop')){closeNotificationCenter();return;}if(quickControlOpen){closeQuickControlCenter();return;}if(overlayRoot.querySelector('.dos-focus-backdrop')){closeFocusCenter();return;}if(overlayRoot.firstElementChild){closeBoardDialog();return;}if(activeApp!=='home')void closeToHome();}else if(event.key==='Home'&&event.altKey){event.preventDefault();void closeToHome();}
else if(!event.target.closest('input,textarea,select,video')&&!overlayRoot.firstElementChild){
  if(activeApp==='knowledge'){
    if(event.key==='ArrowLeft'){event.preventDefault();stepKnowledgeEntry(-1);}
    else if(event.key==='ArrowRight'){event.preventDefault();stepKnowledgeEntry(1);}
    else if(event.key.toLowerCase()==='h'){event.preventDefault();openKnowledgeHistoryDrawer();}
  }else if(activeApp==='media'){
    if(event.key==='ArrowLeft'){event.preventDefault();mediaController.step(-1);}
    else if(event.key==='ArrowRight'){event.preventDefault();mediaController.step(1);}
  }
}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!safeMode){void refreshState({quiet:true}).then(sendHeartbeat).catch(()=>{});}});
document.addEventListener('fullscreenchange',()=>{renderLiveActivities();});
for(const activityEvent of ['pointerdown','pointermove','keydown','wheel','touchstart'])document.addEventListener(activityEvent,()=>{const now=Date.now();if(now-lastInteractionAt>=1000)lastInteractionAt=now;},{passive:true,capture:true});
window.addEventListener('offline',()=>{activityCenter.push({category:'network',title:'网络连接已断开',detail:'本终端将继续显示已加载内容；依赖服务端的更新暂不可用。',priority:'important',dedupeKey:'network-offline'});if($('.dos-notification-list',overlayRoot))renderNotificationList();setStatus('网络连接已断开，正在使用已加载内容。','info',4500);});
window.addEventListener('online',()=>{activityCenter.push({category:'network',title:'浏览器网络已恢复',detail:safeMode?'安全模式下不会启动后台同步。':'正在重新校验 ClassNote 服务状态。',dedupeKey:'network-online'});if($('.dos-notification-list',overlayRoot))renderNotificationList();if(!safeMode)void refreshState({quiet:true}).then(sendHeartbeat).catch(()=>{});});
window.addEventListener('resize',applyWindowLayout,{passive:true});
window.addEventListener('resize',syncDockIndicator,{passive:true});
window.addEventListener('resize',resizeBoard,{passive:true});
dock.addEventListener('scroll',syncDockIndicator,{passive:true});
matchMedia('(max-width: 700px)').addEventListener?.('change',renderDock);
liveActivityRoot?.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');if(!control)return;
  const action=control.dataset.action,prefs=readLiveActivityPreferences();
  if(action==='live-activity-toggle'){liveActivityOpen=!liveActivityOpen;renderLiveActivities();return;}
  if(action==='live-activity-close'){liveActivityOpen=false;renderLiveActivities();return;}
  if(action==='live-activity-hide'){prefs.visible=false;liveActivityOpen=false;saveLiveActivityPreferences();renderLiveActivities();return;}
  if(action==='live-select-activity'){selectedLiveActivityId=control.dataset.activityId||'';renderLiveActivities();return;}
  if(action==='live-end-activity'){void endLiveActivity(control.dataset.activityId||'');return;}
  if(action==='live-pref-toggle'){prefs.enabled=!prefs.enabled;saveLiveActivityPreferences();renderLiveActivities();return;}
  if(action==='live-pref-type'&&Object.hasOwn(prefs.types,control.dataset.type)){prefs.types[control.dataset.type]=!prefs.types[control.dataset.type];saveLiveActivityPreferences();renderLiveActivities();return;}
  if(action==='live-pref-position'){prefs.position=control.dataset.position==='top'?'top':'above-dock';saveLiveActivityPreferences();renderLiveActivities();return;}
  if(action==='live-open-app'){liveActivityOpen=false;renderLiveActivities();void openApp(control.dataset.appId);return;}
  if(action==='live-retry-scene'){liveActivityOpen=false;renderLiveActivities();runSceneFromUi(control.dataset.sceneId);}
});
workspace.addEventListener('click',event=>{
  if(activeApp!=='diagnostics')return;
  const action=event.target.closest('[data-action]')?.dataset.action;
  if(action==='diagnostic-check'){void runDiagnostics();return;}
  if(action==='diagnostic-export'){exportDiagnosticReport();return;}
  if(action==='diagnostic-screen-share'){
    if(screenCaptureStream)stopScreenCapture();
    else void startScreenCapture().catch(error=>setStatus(`无法启动真实画面预览：${error.message}`,'error',6000));
    return;
  }
  if(action==='diagnostic-safe-mode'){const next=new URL(location.href);next.searchParams.set('safe','1');location.replace(next);return;}
  if(action==='diagnostic-safe-exit'){const next=new URL(location.href);next.searchParams.delete('safe');location.replace(next);return;}
  if(action==='diagnostic-classic'){openClassicRecoveryDialog();return;}
  if(action==='diagnostic-fps')void measureDisplayFps();
});

async function boot(){
  try{
    if(embeddedApp&&!apps.some(item=>item.id===embeddedApp&&item.windowable!==false)){primarySurface.innerHTML='<section class="dos-surface dos-empty">此应用需要独占主工作区，请从大屏主窗口打开。</section>';finishPrimaryRender();return;}
    if(!safeMode)await refreshState({quiet:true});else{document.body.dataset.safeMode='true';currentState=null;}
    if(!preview&&!safeMode&&currentSystem().desired_system!=='display-os'){void leaveForClassicOS();return;}
    const initial=config().startup_app||'home';
    const savedMain=windowManager.snapshot.mainApp;
    const remembered=!preview&&!embeddedApp?localStorage.getItem(`classnote.display-os.app.${terminalId}`):'';
    const appCandidate=embeddedApp||params.get('app');
    const requested=safeMode?'home':apps.some(item=>item.id===appCandidate&&(!embeddedApp||item.windowable!==false))?appCandidate:apps.some(item=>item.id===savedMain)?savedMain:apps.some(item=>item.id===remembered)?remembered:initial;
    await openApp(requested);
    ensureSceneSystem();
    await Promise.race([document.fonts?.ready||Promise.resolve(),new Promise(resolve=>window.setTimeout(resolve,1200))]).catch(()=>{});
    await Promise.race([new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))),new Promise(resolve=>window.setTimeout(resolve,250))]);
    window.__classnoteSystemReady=true;
    window.dispatchEvent(new CustomEvent('classnote-system-ready',{detail:{ok:true,system:'display-os',source:'first-frame'}}));
    window.dispatchEvent(new Event('classnote-display-os-ready'));
    updateClock();
    if(safeMode)setStatus('安全模式已启用：仅开放桌面、设置与诊断；未清除本地偏好。','info');
    displayOsBootReady=true;
    if(!preview&&!embeddedApp&&!safeMode){await sendHeartbeat();await syncAutomationFromServer(currentState?.display_os_automation);intervalId=window.setInterval(async()=>{try{await refreshState({quiet:true});await sendHeartbeat();}catch{}},5000);}
  }catch(error){
    if(error.status===409&&error.data?.pairing_required&&!preview&&!embeddedApp){await beginPairing();return;}
    setStatus(`Display OS 启动失败：${error.message}`,'error');
    if(!preview&&!embeddedApp&&!safeMode){
      try{await api('/api/display/heartbeat',{method:'POST',body:{terminal_id:terminalId,terminal_token:terminalToken,kind:'screen',system_id:'classic',system_revision:Number(currentSystem().system_revision||0),system_error:`Display OS 初始化失败：${error.message}`}});}catch{}
      // Preserve the handoff cover and let the operator choose retry or the
      // Classic fallback when a routed Display OS transition could not boot.
      const held=window.ClassNoteSystemTransition?.fail?.(`Display OS 初始化失败：${error.message}`);
      if(!held)window.setTimeout(()=>location.replace('/display.html?recover=classic'),800);
    }
  }
}
let clockIntervalId = 0;
function syncClockTicker(){
  const appVisible=!embeddedApp||document.documentElement.dataset.windowVisible!=='false';
  if(document.visibilityState==='visible'&&appVisible&&!clockIntervalId)clockIntervalId=window.setInterval(clockTick,1000);
  else if((document.visibilityState!=='visible'||!appVisible)&&clockIntervalId){window.clearInterval(clockIntervalId);clockIntervalId=0;}
}
let embeddedVideoWasPlaying = false;
window.addEventListener('message',event=>{
  if(!embeddedApp||event.source!==parent||event.origin!==location.origin||event.data?.type!=='classnote:window-visibility')return;
  const visible=event.data.visible===true;
  document.documentElement.dataset.windowVisible=String(visible);
  const video=$('video');
  if(!visible&&video&&!video.paused){embeddedVideoWasPlaying=true;video.pause();}
  else if(visible&&video&&embeddedVideoWasPlaying){embeddedVideoWasPlaying=false;void video.play().catch(()=>setStatus('媒体已恢复；请点按播放继续。','info',3500));}
  syncClockTicker();
});
document.addEventListener('visibilitychange',syncClockTicker);
syncClockTicker();
window.addEventListener('pagehide',event=>{
  window.clearInterval(intervalId);
  window.clearInterval(clockIntervalId);
  window.clearTimeout(desktopWallpaperTimer);
  if(!event.persisted)layoutCoordinator.destroy();
  if(activeApp==='whiteboard'){
    // A normal fetch is cancelled as the page is torn down, which can leave a
    // short-lived remote whiteboard ownership lease behind. Use a bounded
    // keepalive request so the server receives the release during navigation.
    if(!preview){
      void fetch('/api/display/whiteboard/ownership',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,
        headers:requestHeaders({'Content-Type':'application/json'}),body:JSON.stringify({active:false})}).catch(()=>{});
    }
    clearBoardSession();
  }
});
void boot();
