const LAYOUTS = new Set(['single', 'side-by-side', 'stacked', 'floating', 'pip', 'secondary-maximized']);
const MIN_RATIO = 0.3;
const MAX_RATIO = 0.7;

/** Return visible registered apps in their configured order; an explicit empty list hides every app tile. */
export function orderedWorkspaceApps(apps, ids, excluded = ['home','settings','scenes','diagnostics']) {
  const catalog = Array.isArray(apps) ? apps.filter(item => item && typeof item.id === 'string' && !excluded.includes(item.id)) : [];
  const byId = new Map(catalog.map(item => [item.id, item]));
  const defaults = catalog.map(item => item.id);
  const order = Array.isArray(ids) ? [...new Set(ids.filter(id => byId.has(id)))] : defaults;
  return order.map(id => byId.get(id)).filter(Boolean);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(Number(value)) ? Number(value) : min));
}

function safeRect(rect, viewport) {
  const width = clamp(rect?.width, 0.28, 0.88);
  const height = clamp(rect?.height, 0.24, 0.82);
  return {
    x: clamp(rect?.x, 0, 1 - width),
    y: clamp(rect?.y, 0, 1 - height),
    width,
    height,
    viewportWidth: Math.max(1, Number(viewport?.width) || 1),
    viewportHeight: Math.max(1, Number(viewport?.height) || 1)
  };
}

function validApp(id, registry) {
  return registry.has(id);
}

/** Serializable, terminal-scoped state for the Display OS app window manager. */
export class DisplayWindowManager {
  constructor({ terminalId, apps, storage = globalThis.localStorage, viewport = () => ({ width: globalThis.innerWidth, height: globalThis.innerHeight }) }) {
    if (!terminalId) throw new TypeError('terminalId is required');
    this.key = `classnote.display-os.windows.v1.${terminalId}`;
    this.registry = new Map((apps || []).map(app => [String(app.id), app]));
    this.storage = storage;
    this.viewport = viewport;
    this.listeners = new Set();
    this.state = this.#restore();
  }

  #restore() {
    const view = this.viewport();
    const defaults = {
      version: 1,
      layout: 'single',
      mainApp: 'home',
      secondaryApp: null,
      secondaryMinimized: false,
      focusedWindow: 'main',
      ratio: 0.5,
      floatingRect: { x: 0.34, y: 0.18, width: 0.56, height: 0.62, viewportWidth: view.width || 1, viewportHeight: view.height || 1 },
      recentApps: []
    };
    try {
      const raw = this.storage?.getItem(this.key);
      const saved = raw ? JSON.parse(raw) : null;
      if (!saved || saved.version !== 1) return defaults;
      const mainApp = validApp(saved.mainApp, this.registry) ? saved.mainApp : 'home';
      const secondary = this.registry.get(saved.secondaryApp);
      const secondaryApp = validApp(saved.secondaryApp, this.registry) && saved.secondaryApp !== mainApp && saved.secondaryApp !== 'home' && secondary?.windowable !== false && !secondary?.exclusiveSurface ? saved.secondaryApp : null;
      const layout = secondaryApp && LAYOUTS.has(saved.layout) && saved.layout !== 'single' ? saved.layout : 'single';
      const recentApps = Array.isArray(saved.recentApps)
        ? [...new Set(saved.recentApps.filter(id => validApp(id, this.registry)))].slice(0, 8)
        : [];
      return {
        ...defaults,
        mainApp,
        secondaryApp,
        layout,
        secondaryMinimized: Boolean(saved.secondaryMinimized && secondaryApp),
        focusedWindow: saved.focusedWindow === 'secondary' && secondaryApp ? 'secondary' : 'main',
        ratio: clamp(saved.ratio, MIN_RATIO, MAX_RATIO),
        floatingRect: safeRect(saved.floatingRect, view),
        recentApps
      };
    } catch {
      return defaults;
    }
  }

  get snapshot() {
    return structuredClone(this.state);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  #commit(next) {
    this.state = next;
    try { this.storage?.setItem(this.key, JSON.stringify(next)); } catch { /* Window state remains usable when storage is unavailable. */ }
    for (const listener of this.listeners) listener(this.snapshot);
    return this.snapshot;
  }

  #remember(id) {
    const recentApps = [id, ...this.state.recentApps.filter(item => item !== id)].slice(0, 8);
    return recentApps;
  }

  openMain(appId) {
    if (!validApp(appId, this.registry)) throw new RangeError('This app cannot be opened in the Display OS window manager.');
    const mainCapability = this.registry.get(appId);
    const secondaryApp = this.state.secondaryApp === appId || mainCapability?.windowable === false || mainCapability?.exclusiveSurface ? null : this.state.secondaryApp;
    return this.#commit({
      ...this.state,
      mainApp: appId,
      secondaryApp,
      layout: secondaryApp ? this.state.layout : 'single',
      secondaryMinimized: false,
      focusedWindow: 'main',
      recentApps: this.#remember(appId)
    });
  }

  openSecondary(appId) {
    if (!validApp(appId, this.registry)) throw new RangeError('This app cannot be opened in a secondary window.');
    if (appId === this.state.mainApp) throw new RangeError('An app cannot be opened twice in separate windows.');
    const main = this.registry.get(this.state.mainApp);
    const secondary = this.registry.get(appId);
    if (appId === 'home' || secondary?.windowable === false || main?.exclusiveSurface || secondary?.exclusiveSurface) throw new RangeError('This app requires the full teaching workspace.');
    if (main?.mediaExclusive && secondary?.mediaExclusive) throw new RangeError('Only one media player can run at a time.');
    const viewport = this.viewport();
    const nextLayout = this.state.layout === 'single'
      ? (Number(viewport.width) < 680 || Number(viewport.height) < 460 ? 'floating' : 'side-by-side')
      : this.state.layout;
    return this.#commit({
      ...this.state,
      secondaryApp: appId,
      layout: nextLayout,
      secondaryMinimized: false,
      focusedWindow: 'secondary',
      recentApps: this.#remember(appId)
    });
  }

  setLayout(layout) {
    if (!LAYOUTS.has(layout)) throw new RangeError('Unknown window layout.');
    if (layout !== 'single' && this.registry.get(this.state.mainApp)?.exclusiveSurface) throw new Error('This app requires the full teaching workspace.');
    if (layout !== 'single' && !this.state.secondaryApp) throw new Error('Open a second app before choosing a multi-window layout.');
    if (layout === 'single') return this.#commit({
      ...this.state,
      layout: this.state.secondaryApp ? this.state.layout : 'single',
      secondaryMinimized: Boolean(this.state.secondaryApp),
      focusedWindow: 'main'
    });
    const viewport = this.viewport();
    const mainApp = this.registry.get(this.state.mainApp) || {};
    const secondaryApp = this.registry.get(this.state.secondaryApp) || {};
    const minimumWidth = Math.max(680, Number(mainApp.minWidth || 300) + Number(secondaryApp.minWidth || 300));
    const minimumHeight = Math.max(460, Number(mainApp.minHeight || 220) + Number(secondaryApp.minHeight || 220));
    if (layout === 'side-by-side' && Number(viewport.width) < minimumWidth) throw new Error(`Side-by-side layout needs at least ${minimumWidth} CSS pixels.`);
    if (layout === 'stacked' && Number(viewport.height) < minimumHeight) throw new Error(`Stacked layout needs at least ${minimumHeight} CSS pixels of height.`);
    return this.#commit({ ...this.state, layout, secondaryMinimized: false });
  }

  setRatio(ratio) {
    return this.#commit({ ...this.state, ratio: clamp(ratio, MIN_RATIO, MAX_RATIO) });
  }

  setFloatingRect(rect) {
    return this.#commit({ ...this.state, floatingRect: safeRect(rect, this.viewport()) });
  }

  focus(windowId) {
    if (windowId === 'secondary' && !this.state.secondaryApp) return this.snapshot;
    return this.#commit({ ...this.state, focusedWindow: windowId === 'secondary' ? 'secondary' : 'main', secondaryMinimized: windowId === 'secondary' ? false : this.state.secondaryMinimized });
  }

  minimizeSecondary() {
    if (!this.state.secondaryApp) return this.snapshot;
    return this.#commit({ ...this.state, secondaryMinimized: true, focusedWindow: 'main' });
  }

  restoreSecondary() {
    if (!this.state.secondaryApp) return this.snapshot;
    return this.#commit({ ...this.state, secondaryMinimized: false, focusedWindow: 'secondary' });
  }

  promoteSecondary() {
    const promoted = this.state.secondaryApp;
    if (!promoted) return this.snapshot;
    const previousMain = this.registry.get(this.state.mainApp);
    const keepPreviousMain = this.state.mainApp !== 'home'
      && previousMain?.windowable !== false
      && !previousMain?.exclusiveSurface
      && !previousMain?.mediaExclusive;
    return this.#commit({
      ...this.state,
      mainApp: promoted,
      secondaryApp: keepPreviousMain ? this.state.mainApp : null,
      layout: keepPreviousMain ? this.state.layout : 'single',
      secondaryMinimized: false,
      focusedWindow: 'main',
      recentApps: this.#remember(promoted)
    });
  }

  closeSecondary() {
    if (!this.state.secondaryApp) return this.snapshot;
    return this.#commit({ ...this.state, secondaryApp: null, layout: 'single', secondaryMinimized: false, focusedWindow: 'main' });
  }
}

export const DISPLAY_WINDOW_LAYOUTS = Object.freeze([...LAYOUTS]);
