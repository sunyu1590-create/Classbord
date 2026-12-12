const LAYOUTS = new Set(['single','side-by-side','stacked','floating','pip','secondary-maximized']);
const PROFILES = new Set(['performance','balanced','enhanced','adaptive']);

export const DISPLAY_SCENE_TEMPLATES = Object.freeze([
  Object.freeze({id:'pre-class',name:'课前准备',description:'时钟与课程表并排，查看下一节课和课堂安排。',appId:'clock',secondaryAppId:'courses',layout:'side-by-side',focusMode:false,motionProfile:'balanced'}),
  Object.freeze({id:'teaching',name:'课堂教学',description:'打开知识展示与课堂信息，便于讲解和回顾。',appId:'knowledge',secondaryAppId:'information',layout:'side-by-side',focusMode:false,motionProfile:'balanced'}),
  Object.freeze({id:'board',name:'课堂板书',description:'进入白板工作区，优先保护书写操作。',appId:'whiteboard',secondaryAppId:null,layout:'single',focusMode:true,motionProfile:'performance'}),
  Object.freeze({id:'study',name:'自习',description:'知识展示配合课堂计时，减少非必要控件。',appId:'knowledge',secondaryAppId:'timer',layout:'side-by-side',focusMode:true,motionProfile:'balanced'}),
  Object.freeze({id:'break',name:'课间休息',description:'显示桌面时钟和下一节课程安排。',appId:'clock',secondaryAppId:'courses',layout:'side-by-side',focusMode:false,motionProfile:'balanced'}),
  Object.freeze({id:'dismissal',name:'放学',description:'回到桌面时钟与公告信息，显示真实已有安排。',appId:'clock',secondaryAppId:'announcements',layout:'side-by-side',focusMode:false,motionProfile:'performance'})
]);

const TEMPLATE_IDS = new Set(DISPLAY_SCENE_TEMPLATES.map(scene => scene.id));

function clean(value, max = 96) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
}

function safeId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
}

function normalizeScene(input, validApps, validSecondaryApps) {
  if (!input || typeof input !== 'object' || !safeId(input.id)) return null;
  if (!validApps.has(input.appId)) return null;
  const secondaryAppId = validSecondaryApps.has(input.secondaryAppId) && input.secondaryAppId !== input.appId ? input.secondaryAppId : null;
  const layout = LAYOUTS.has(input.layout) ? input.layout : 'single';
  return {
    id:input.id,
    name:clean(input.name,48) || '未命名场景',
    description:clean(input.description,180),
    appId:input.appId,
    secondaryAppId,
    layout:secondaryAppId ? (layout === 'single' ? 'side-by-side' : layout) : 'single',
    focusMode:input.focusMode === true,
    motionProfile:PROFILES.has(input.motionProfile) ? input.motionProfile : 'balanced',
    builtin:TEMPLATE_IDS.has(input.id),
    updatedAt:Number.isFinite(Number(input.updatedAt)) ? Number(input.updatedAt) : 0
  };
}

function clone(value) { return structuredClone(value); }

/** Per-class and per-terminal Display OS teaching scenes; never writes Classic OS preferences. */
export class DisplaySceneManager {
  constructor({storage = globalThis.localStorage, key = 'classnote.display-os.scenes.v1', apps = []} = {}) {
    this.storage = storage;
    this.key = key;
    this.validApps = new Set(apps.filter(item => item && item.id !== 'home' && item.id !== 'settings').map(item => String(item.id)));
    this.validSecondaryApps = new Set(apps.filter(item => item && item.id !== 'home' && item.id !== 'settings' && item.windowable !== false && !item.exclusiveSurface).map(item => String(item.id)));
    this.listeners = new Set();
    this.state = this.#restore();
  }

  #restore() {
    const templates = DISPLAY_SCENE_TEMPLATES.map(scene => normalizeScene(scene,this.validApps,this.validSecondaryApps)).filter(Boolean);
    try {
      const saved = JSON.parse(this.storage?.getItem(this.key) || 'null');
      if (saved?.version !== 1 || !Array.isArray(saved.scenes)) return {version:1,scenes:templates,order:templates.map(scene => scene.id)};
      const custom = saved.scenes.map(scene => normalizeScene(scene,this.validApps,this.validSecondaryApps)).filter(Boolean);
      const byId = new Map([...templates,...custom].map(scene => [scene.id,scene]));
      const order = Array.isArray(saved.order) ? [...new Set(saved.order.filter(id => byId.has(id)))] : [];
      for (const id of byId.keys()) if (!order.includes(id)) order.push(id);
      return {version:1,scenes:[...byId.values()],order};
    } catch { return {version:1,scenes:templates,order:templates.map(scene => scene.id)}; }
  }

  get snapshot() { return clone({version:this.state.version,scenes:this.state.scenes,order:this.state.order}); }
  list() { const byId = new Map(this.state.scenes.map(scene => [scene.id,scene])); return this.state.order.map(id => byId.get(id)).filter(Boolean).map(clone); }
  get(id) { const scene = this.state.scenes.find(item => item.id === id); return scene ? clone(scene) : null; }
  subscribe(listener) { if (typeof listener !== 'function') return () => {}; this.listeners.add(listener); return () => this.listeners.delete(listener); }

  #commit() {
    this.state.scenes = this.state.scenes.map(scene => normalizeScene(scene,this.validApps,this.validSecondaryApps)).filter(Boolean);
    const ids = new Set(this.state.scenes.map(scene => scene.id));
    this.state.order = [...new Set(this.state.order.filter(id => ids.has(id)))];
    for (const id of ids) if (!this.state.order.includes(id)) this.state.order.push(id);
    try { this.storage?.setItem(this.key,JSON.stringify(this.state)); } catch { /* Existing session remains editable when browser storage is full. */ }
    const snapshot = this.snapshot;
    for (const listener of this.listeners) { try { listener(snapshot); } catch { /* A view cannot prevent scene updates. */ } }
    return snapshot;
  }

  create(input = {}) {
    const id = safeId(input.id) ? input.id : `scene_${globalThis.crypto?.randomUUID?.().replaceAll('-','') || Math.random().toString(36).slice(2)}`;
    if (this.state.scenes.some(scene => scene.id === id)) throw new Error('场景标识已存在。');
    const scene = normalizeScene({id,name:input.name,description:input.description,appId:input.appId,secondaryAppId:input.secondaryAppId,layout:input.layout,focusMode:input.focusMode,motionProfile:input.motionProfile,updatedAt:Date.now()},this.validApps,this.validSecondaryApps);
    if (!scene) throw new Error('主应用无效或尚未注册。');
    this.state.scenes.push(scene);this.state.order.push(id);this.#commit();return clone(scene);
  }

  update(id, patch = {}) {
    const index = this.state.scenes.findIndex(scene => scene.id === id);
    if (index < 0) throw new RangeError('找不到要修改的场景。');
    const next = normalizeScene({...this.state.scenes[index],...patch,id,updatedAt:Date.now()},this.validApps,this.validSecondaryApps);
    if (!next) throw new Error('场景配置无效。');
    this.state.scenes[index] = next;this.#commit();return clone(next);
  }

  duplicate(id) {
    const source = this.get(id);if (!source) throw new RangeError('找不到要复制的场景。');
    return this.create({...source,id:undefined,name:`${source.name} 副本`,builtin:false});
  }

  remove(id) {
    const scene = this.state.scenes.find(item => item.id === id);
    if (!scene) return false;
    if (scene.builtin) throw new Error('内置场景不能删除，可以复制后自定义。');
    this.state.scenes = this.state.scenes.filter(item => item.id !== id);this.state.order = this.state.order.filter(item => item !== id);this.#commit();return true;
  }

  move(id, direction) {
    const index = this.state.order.indexOf(id),target = index + (direction < 0 ? -1 : 1);
    if (index < 0 || target < 0 || target >= this.state.order.length) return false;
    [this.state.order[index],this.state.order[target]] = [this.state.order[target],this.state.order[index]];this.#commit();return true;
  }
}
