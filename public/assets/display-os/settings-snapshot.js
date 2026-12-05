import { normalizeClockPreferences } from './clock-studio.js';
import { normalizeLiveActivityPreferences } from './live-activities.js';
import { normalizeMotionPreferences } from './motion-engine.js';
import { DisplaySceneManager } from './scene-manager.js';
import { DisplayAutomationEngine } from './automation-engine.js';
import { DisplayWindowManager } from './window-manager.js';

export const DISPLAY_SETTINGS_SNAPSHOT_FORMAT = 'classnote-display-os-settings';
export const DISPLAY_SETTINGS_SNAPSHOT_VERSION = 1;
export const MAX_DISPLAY_SETTINGS_SNAPSHOT_BYTES = 6 * 1024 * 1024;

const READING_LAYOUTS = new Set(['full', 'dual', 'editorial']);
const BOARD_PENS = new Set(['pen', 'pencil', 'marker', 'highlighter', 'brush', 'laser']);
const BOARD_SHAPES = new Set(['line', 'rectangle', 'ellipse', 'arrow', 'triangle', 'ruler', 'protractor', 'compass', 'axes']);
const BOARD_BACKGROUNDS = new Set(['white', 'cream', 'gray', 'green', 'blue', 'black', 'grid', 'lines', 'dots', 'graph', 'custom']);
const BOARD_PEN_DEFAULTS = Object.freeze({
  pen:{color:'#202124',width:4,opacity:1},pencil:{color:'#202124',width:3,opacity:.82},
  marker:{color:'#202124',width:9,opacity:.9},highlighter:{color:'#ffd60a',width:14,opacity:.55},
  brush:{color:'#202124',width:8,opacity:.94},laser:{color:'#ff3b30',width:7,opacity:1}
});

function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function clone(value) { return structuredClone(value); }
function onlyKeys(value, allowed, label) {
  if (!record(value)) throw new TypeError(`${label} 必须是对象。`);
  const unexpected = Object.keys(value).filter(key => !allowed.includes(key));
  if (unexpected.length) throw new TypeError(`${label} 包含不支持的字段。`);
}
function parseObject(value, label) {
  if (!record(value)) throw new TypeError(`${label} 缺少或格式错误。`);
  return value;
}
function parseJson(value, label) {
  if (typeof value !== 'string') return parseObject(value, label);
  try { return parseObject(JSON.parse(value), label); }
  catch (error) { throw new TypeError(`${label} 不是有效 JSON：${error.message}`); }
}
function normalizeBoard(value = {}) {
  const source = record(value) ? value : {};
  const penType=BOARD_PENS.has(source.penType)?source.penType:'pen';
  const normalizePen=(raw,type)=>{
    const pen=record(raw)?raw:{},fallback=BOARD_PEN_DEFAULTS[type];
    return{
      color:/^#[0-9a-f]{6}$/i.test(String(pen.color||''))?String(pen.color).toLowerCase():fallback.color,
      width:Math.max(1,Math.min(24,Number.isFinite(Number(pen.width))&&Number(pen.width)>0?Number(pen.width):fallback.width)),
      opacity:Math.max(.1,Math.min(1,Number.isFinite(Number(pen.opacity))&&Number(pen.opacity)>0?Number(pen.opacity):fallback.opacity))
    };
  };
  const pens=Object.fromEntries([...BOARD_PENS].map(type=>[type,normalizePen(source.pens?.[type]||(type===penType&&!record(source.pens)?source:null),type)]));
  const activePen=pens[penType];
  const recentColors=Array.isArray(source.recentColors)?[...new Set(source.recentColors.filter(color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)).map(color=>color.toLowerCase()))].slice(0,6):[];
  return {
    penType,
    pens,
    recentColors,
    shapeType: BOARD_SHAPES.has(source.shapeType) ? source.shapeType : 'rectangle',
    color: activePen.color,
    width: activePen.width,
    opacity: activePen.opacity,
    eraserWidth: Math.max(8, Math.min(72, Number(source.eraserWidth) || 24)),
    eraserMode: ['area','stroke'].includes(source.eraserMode) ? source.eraserMode : 'area',
    background: BOARD_BACKGROUNDS.has(source.background) ? source.background : source.background === 'dark' ? 'black' : 'white',
    backgroundColor: /^#[0-9a-f]{6}$/i.test(String(source.backgroundColor||''))?String(source.backgroundColor).toLowerCase():'#ffffff'
  };
}
function normalizeClock(value = {}) {
  const source = parseObject(value, '时钟偏好');
  const layouts = Array.isArray(source.layouts) ? source.layouts.slice(0, 20).map(item => {
    if (!record(item) || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(item.id)) throw new TypeError('时钟布局包含无效标识。');
    return { id:item.id, name:String(item.name || '时钟布局').slice(0, 32), settings:normalizeClockPreferences(item.settings) };
  }) : [];
  const ids = new Set(layouts.map(item => item.id));
  if (ids.size !== layouts.length) throw new TypeError('时钟布局标识重复。');
  return { ...normalizeClockPreferences(source), activeLayoutId:ids.has(source.activeLayoutId) ? source.activeLayoutId : '', layouts };
}

class MemoryStorage {
  constructor(entries = {}) { this.entries = new Map(Object.entries(entries)); }
  getItem(key) { return this.entries.has(key) ? this.entries.get(key) : null; }
  setItem(key, value) { this.entries.set(key, String(value)); }
}

function validateWindows(value, apps) {
  const source = parseObject(value, '窗口设置');
  if (source.version !== 1) throw new TypeError('窗口设置版本不受支持。');
  const registry = new Map((apps || []).map(app => [String(app.id), app]));
  if (!registry.has(source.mainApp)) throw new TypeError('窗口设置引用了不存在的主应用。');
  if (source.secondaryApp != null && !registry.has(source.secondaryApp)) throw new TypeError('窗口设置引用了不存在的辅助应用。');
  const storage = { getItem:() => JSON.stringify(source), setItem() {} };
  const normalized = new DisplayWindowManager({ terminalId:'snapshot-validation', apps, storage, viewport:() => ({width:1920,height:1080}) }).snapshot;
  if (normalized.mainApp !== source.mainApp || normalized.secondaryApp !== (source.secondaryApp || null)) throw new TypeError('窗口设置包含当前版本不支持的应用组合。');
  return normalized;
}

function validateScenes(value, apps) {
  const source = parseObject(value, '教学场景');
  if (source.version !== 1 || !Array.isArray(source.scenes) || !Array.isArray(source.order) || source.scenes.length > 100) throw new TypeError('教学场景版本或数量不受支持。');
  const sourceIds = source.scenes.map(scene => scene?.id);
  if (sourceIds.some(id => typeof id !== 'string') || new Set(sourceIds).size !== sourceIds.length) throw new TypeError('教学场景标识无效或重复。');
  if (source.order.some(id => !sourceIds.includes(id)) || new Set(source.order).size !== source.order.length) throw new TypeError('教学场景排序包含无效标识。');
  const storage = { getItem:() => JSON.stringify(source), setItem() {} };
  const manager = new DisplaySceneManager({ storage, key:'snapshot-validation', apps });
  const normalized = manager.snapshot;
  if (sourceIds.some(id => !manager.get(id))) throw new TypeError('教学场景引用了当前版本不支持的应用。');
  const ids = new Set(normalized.scenes.map(scene => scene.id));
  const order = [...normalized.order.filter(id => source.order.includes(id)), ...source.order.filter(id => ids.has(id) && !normalized.order.includes(id))];
  return { version:1, scenes:normalized.scenes, order:[...new Set([...order, ...normalized.order.filter(id => !order.includes(id))])] };
}

function validateAutomation(value, scenes) {
  const source = parseObject(value, '自动化规则');
  if (source.version !== 1 || !Array.isArray(source.rules) || source.rules.length > 100) throw new TypeError('自动化规则版本或数量不受支持。');
  const storage = { getItem:() => JSON.stringify(source), setItem() {} };
  const sceneIds = new Set(scenes.scenes.map(scene => scene.id));
  const manager = new DisplayAutomationEngine({ storage, key:'snapshot-validation', sceneIds:() => [...sceneIds] });
  const normalized = manager.snapshot;
  if (normalized.rules.length !== source.rules.length) throw new TypeError('自动化规则包含无效触发器或场景引用。');
  return { version:1, rules:normalized.rules.map(rule => ({ ...rule, enabled:false })), paused:true, holdUntil:0, history:[], dedupeKeys:[] };
}

/** Capture Display OS preferences only; never includes credentials or server business records. */
export function createDisplaySettingsSnapshot({ clock = {}, windows = {}, motion = {}, liveActivities = {}, whiteboard = {}, readingLayout = 'editorial', scenes, automation, focus = false, focusPreferences = {}, activeSceneId = '' } = {}) {
  const sceneSnapshot = scenes?.snapshot || scenes;
  const ruleSnapshot = automation?.snapshot || automation;
  return {
    format:DISPLAY_SETTINGS_SNAPSHOT_FORMAT,
    version:DISPLAY_SETTINGS_SNAPSHOT_VERSION,
    system:'display-os',
    createdAt:new Date().toISOString(),
    preferences:{
      clock:normalizeClock(clock),
      windows:clone(windows),
      motion:normalizeMotionPreferences(motion),
      liveActivities:normalizeLiveActivityPreferences(liveActivities),
      whiteboard:normalizeBoard(whiteboard),
      readingLayout:READING_LAYOUTS.has(readingLayout) ? readingLayout : 'editorial'
    },
    classroom:{
      scenes:sceneSnapshot,
      automation:ruleSnapshot && Array.isArray(ruleSnapshot.rules)
        ? {version:1,rules:ruleSnapshot.rules.map(rule=>({...rule,enabled:false})),paused:true,holdUntil:0,history:[],dedupeKeys:[]}
        : {version:1,rules:[],paused:true,holdUntil:0,history:[],dedupeKeys:[]},
      focus:false,
      focusPreferences:{doNotDisturb:focusPreferences.doNotDisturb===true,teachingLocked:focusPreferences.teachingLocked===true,hideDock:focusPreferences.hideDock===true},
      activeSceneId:typeof activeSceneId==='string'?activeSceneId:''
    }
  };
}

/** Validate untrusted exported JSON and make imported automation inert until explicitly enabled. */
export function validateDisplaySettingsSnapshot(input, { apps = [] } = {}) {
  let snapshot;
  if (typeof input === 'string') {
    const bytes = new TextEncoder().encode(input).byteLength;
    if (bytes > MAX_DISPLAY_SETTINGS_SNAPSHOT_BYTES) throw new RangeError('配置文件超过 6 MiB 限制。');
    try { snapshot = JSON.parse(input); } catch { throw new TypeError('配置文件不是有效 JSON。'); }
  } else snapshot = input;
  onlyKeys(snapshot, ['format','version','system','createdAt','preferences','classroom'], '配置快照');
  if (snapshot.format !== DISPLAY_SETTINGS_SNAPSHOT_FORMAT || snapshot.version !== DISPLAY_SETTINGS_SNAPSHOT_VERSION || snapshot.system !== 'display-os') throw new TypeError('这不是受支持版本的 Display OS 配置快照。');
  if (!Number.isFinite(Date.parse(snapshot.createdAt))) throw new TypeError('配置快照时间无效。');
  onlyKeys(snapshot.preferences, ['clock','windows','motion','liveActivities','whiteboard','readingLayout'], '设备偏好');
  onlyKeys(snapshot.classroom, ['scenes','automation','focus','focusPreferences','activeSceneId'], '课堂偏好');

  const scenes = validateScenes(snapshot.classroom.scenes, apps);
  const sceneIds = new Set(scenes.scenes.map(scene => scene.id));
  const activeSceneId = snapshot.classroom.activeSceneId || '';
  if (activeSceneId && !sceneIds.has(activeSceneId)) throw new TypeError('当前场景引用不存在。');
  const classroom = {
    scenes,
    automation:validateAutomation(snapshot.classroom.automation, scenes),
    focus:false,
    focusPreferences:{
      doNotDisturb:snapshot.classroom.focusPreferences?.doNotDisturb===true,
      teachingLocked:snapshot.classroom.focusPreferences?.teachingLocked===true,
      hideDock:snapshot.classroom.focusPreferences?.hideDock===true
    },
    activeSceneId
  };

  const readingLayout=snapshot.preferences.readingLayout;
  if (!READING_LAYOUTS.has(readingLayout)) throw new TypeError('知识阅读布局不受支持。');
  return {
    format:DISPLAY_SETTINGS_SNAPSHOT_FORMAT,
    version:DISPLAY_SETTINGS_SNAPSHOT_VERSION,
    system:'display-os',
    createdAt:snapshot.createdAt,
    preferences:{
      clock:normalizeClock(snapshot.preferences.clock),
      windows:validateWindows(snapshot.preferences.windows,apps),
      motion:normalizeMotionPreferences(snapshot.preferences.motion),
      liveActivities:normalizeLiveActivityPreferences(snapshot.preferences.liveActivities),
      whiteboard:normalizeBoard(snapshot.preferences.whiteboard),
      readingLayout
    },
    classroom
  };
}

/** Write all target keys transactionally; on storage failure restore their previous values. */
export function applyDisplaySettingsSnapshot(snapshot, { storage = globalThis.localStorage, terminalId, scope, apps = [] } = {}) {
  if (!terminalId || !scope || !storage) throw new TypeError('当前终端与班级范围必须可用。');
  const validated=validateDisplaySettingsSnapshot(snapshot,{apps});
  const terminal=String(terminalId),classScope=String(scope);
  const entries=new Map([
    [`classnote.display-os.clock.${terminal}`,JSON.stringify(validated.preferences.clock)],
    [`classnote.display-os.windows.v1.${terminal}`,JSON.stringify(validated.preferences.windows)],
    [`classnote.display-os.motion.${terminal}`,JSON.stringify(validated.preferences.motion)],
    [`classnote.display-os.live-activities.v1.${terminal}`,JSON.stringify(validated.preferences.liveActivities)],
    [`classnote.display-os.whiteboard.${terminal}`,JSON.stringify(validated.preferences.whiteboard)],
    [`classnote.display-os.reading-layout.${terminal}`,validated.preferences.readingLayout],
    [`classnote.display-os.scenes.v1.${classScope}`,JSON.stringify(validated.classroom.scenes)],
    [`classnote.display-os.automation.v1.${classScope}`,JSON.stringify(validated.classroom.automation)],
    [`classnote.display-os.focus.${classScope}`,'false'],
    [`classnote.display-os.focus-prefs.${classScope}`,JSON.stringify(validated.classroom.focusPreferences)],
    [`classnote.display-os.active-scene.${classScope}`,validated.classroom.activeSceneId]
  ]);
  const before=new Map([...entries.keys()].map(key=>[key,storage.getItem(key)]));
  try { for (const [key,value] of entries) storage.setItem(key,value); }
  catch (error) {
    for (const [key,value] of before) {
      try { if(value===null)storage.removeItem(key);else storage.setItem(key,value); } catch { /* Best-effort rollback if browser storage itself has failed. */ }
    }
    throw new Error(`配置未能完整保存，已尝试恢复旧值：${error.message}`);
  }
  return { appliedKeys:entries.size, sceneCount:validated.classroom.scenes.scenes.length, automationCount:validated.classroom.automation.rules.length, automationsDisabled:true };
}

export function exportDisplaySettingsSnapshot(snapshot) {
  const text=JSON.stringify(snapshot,null,2);
  if(new TextEncoder().encode(text).byteLength>MAX_DISPLAY_SETTINGS_SNAPSHOT_BYTES)throw new RangeError('配置快照超过 6 MiB 限制，无法导出。');
  return text;
}

export function memoryStorage(entries = {}) { return new MemoryStorage(entries); }
