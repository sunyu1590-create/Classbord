export const DISPLAY_MOTION_EFFECTS = Object.freeze([
  Object.freeze({ id:'spatial', label:'空间重构', description:'以轻微尺度变化衔接新旧工作区。' }),
  Object.freeze({ id:'glass', label:'玻璃聚焦', description:'旧画面柔和退焦，新画面恢复清晰。' }),
  Object.freeze({ id:'layered', label:'层叠展开', description:'以不同方向表现内容进入与离开。' }),
  Object.freeze({ id:'reveal', label:'流光揭幕', description:'用克制的遮罩揭示新画面。' }),
  Object.freeze({ id:'travel', label:'空间穿梭', description:'用小幅纵深变化表现页面层级。' }),
  Object.freeze({ id:'rearrange', label:'模块重组', description:'以短距离位移衔接不同模块布局。' })
]);

export const DISPLAY_MOTION_PROFILES = Object.freeze([
  Object.freeze({ id:'performance', label:'性能' }),
  Object.freeze({ id:'balanced', label:'均衡' }),
  Object.freeze({ id:'enhanced', label:'增强' }),
  Object.freeze({ id:'adaptive', label:'自适应' })
]);

const effectIds = new Set(DISPLAY_MOTION_EFFECTS.map(item => item.id));
const profileIds = new Set(DISPLAY_MOTION_PROFILES.map(item => item.id));

export function normalizeMotionPreferences(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    enabled: source.enabled !== false,
    effect: effectIds.has(source.effect) ? source.effect : 'spatial',
    profile: profileIds.has(source.profile) ? source.profile : 'balanced',
    duration: Math.round(clamp(source.duration, 600, 1200, 800) / 50) * 50,
    intensity: Math.round(clamp(source.intensity, 10, 100, 55)),
    respectReducedMotion: source.respectReducedMotion !== false
  };
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

export class DisplayMotionController {
  constructor({ host, storage = globalThis.localStorage, key, documentRef = globalThis.document, reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), viewTransitions = true, safeMode = false } = {}) {
    this.host = host || null;
    this.storage = storage;
    this.key = key || 'classnote.display-os.motion';
    this.document = documentRef;
    this.reducedMotion = reducedMotion;
    this.viewTransitions = viewTransitions;
    this.safeMode = Boolean(safeMode);
    this.preferences = this.#read();
    this.revision = 0;
    this.activeTransition = null;
    this.slowFrames = 0;
    this.goodFrames = 0;
    this.adaptiveLevel = 0;
  }

  #read() {
    try { return normalizeMotionPreferences(JSON.parse(this.storage?.getItem(this.key) || 'null')); }
    catch { return normalizeMotionPreferences(); }
  }

  snapshot() { return { ...this.preferences, effectiveProfile:this.#effectiveProfile() }; }

  update(patch = {}) {
    this.preferences = normalizeMotionPreferences({ ...this.preferences, ...patch });
    try { this.storage?.setItem(this.key, JSON.stringify(this.preferences)); } catch { /* Motion preferences are non-critical and may be unavailable in private mode. */ }
    this.#syncDocumentState();
    return this.snapshot();
  }

  cancel() {
    const wasActive = Boolean(this.activeTransition);
    this.revision++;
    this.#skipTransition(this.activeTransition);
    this.activeTransition = null;
    this.document?.documentElement?.removeAttribute('data-display-motion-effect');
    return wasActive;
  }

  #skipTransition(transition) {
    if (!transition) return;
    // Chrome rejects updateCallbackDone/ready when a newer interaction
    // intentionally skips a View Transition. Observe those promises so rapid
    // navigation cannot leak an unhandled AbortError into the application.
    for (const promise of [transition.updateCallbackDone, transition.ready, transition.finished]) {
      if (promise && typeof promise.catch === 'function') void promise.catch(() => {});
    }
    try { transition.skipTransition?.(); } catch { /* A transition can finish between reads and cancellation. */ }
  }

  #effectiveProfile() {
    if (this.safeMode) return 'performance';
    if (this.preferences.profile !== 'adaptive') return this.preferences.profile;
    return this.adaptiveLevel > 0 ? 'performance' : 'balanced';
  }

  #syncDocumentState(effect = this.preferences.effect) {
    const root = this.document?.documentElement;
    if (!root) return;
    root.dataset.displayMotionEffect = effect;
    root.dataset.displayMotionProfile = this.#effectiveProfile();
    root.style.setProperty('--dos-motion-duration', `${this.#duration()}ms`);
    root.style.setProperty('--dos-motion-intensity', String(this.preferences.intensity / 100));
    const distance=Math.round(2 + 10 * this.preferences.intensity / 100);
    const depth=Math.round(4 + 20 * this.preferences.intensity / 100);
    root.style.setProperty('--dos-motion-distance', `${distance}px`);
    root.style.setProperty('--dos-motion-distance-negative', `${-distance}px`);
    root.style.setProperty('--dos-motion-depth', `${depth}px`);
    root.style.setProperty('--dos-motion-depth-negative', `${-depth}px`);
    root.style.setProperty('--dos-motion-scale', String(1 + .002 + .018 * this.preferences.intensity / 100));
    root.style.setProperty('--dos-motion-blur', `${Math.round(1 + 7 * this.preferences.intensity / 100)}px`);
  }

  #reduced() {
    return this.preferences.respectReducedMotion && Boolean(this.reducedMotion?.matches);
  }

  #duration() {
    const profile = this.#effectiveProfile();
    if (profile === 'performance') return Math.min(180, this.preferences.duration);
    if (profile === 'balanced') return Math.min(850, this.preferences.duration);
    return this.preferences.duration;
  }

  #measureTransition() {
    if (this.preferences.profile !== 'adaptive' || !globalThis.requestAnimationFrame) return;
    let previous = globalThis.performance?.now?.() || Date.now();
    let frames = 0;
    const sample = now => {
      const delta = now - previous;
      previous = now;
      if (delta > 28) { this.slowFrames++; this.goodFrames = 0; }
      else if (delta < 22) { this.goodFrames++; if (this.slowFrames > 0) this.slowFrames--; }
      if (this.slowFrames >= 3) this.adaptiveLevel = 1;
      if (this.goodFrames >= 20) { this.adaptiveLevel = 0; this.slowFrames = 0; this.goodFrames = 0; }
      if (++frames < 8) globalThis.requestAnimationFrame(sample);
    };
    globalThis.requestAnimationFrame(sample);
  }

  preload(resources = [], { timeoutMs = 4000 } = {}) {
    const urls = [...new Set((Array.isArray(resources) ? resources : []).filter(url => typeof url === 'string' && /^\/[A-Za-z0-9_./-]+$/.test(url)))].slice(0, 10);
    if (!this.document?.head || !urls.length) return Promise.resolve({ requested: 0, ready: false });
    const links = urls.map(url => {
      const link = this.document.createElement('link');
      link.rel = 'preload';
      link.href = url;
      link.as = /\.(?:js|mjs)$/.test(url) ? 'script' : /\.(?:woff2?|ttf|otf)$/.test(url) ? 'font' : /\.(?:png|jpe?g|webp|gif|svg)$/.test(url) ? 'image' : 'fetch';
      if (link.as === 'font') link.crossOrigin = 'anonymous';
      this.document.head.append(link);
      return link;
    });
    return new Promise(resolve => {
      const timer = globalThis.setTimeout(() => {
        for (const link of links) link.remove();
        resolve({ requested: urls.length, ready: false, reason: 'timeout' });
      }, Math.max(500, Math.min(10_000, Number(timeoutMs) || 4000)));
      const done = () => {
        globalThis.clearTimeout(timer);
        for (const link of links) link.remove();
        resolve({ requested: urls.length, ready: true });
      };
      if (this.document.readyState === 'complete') globalThis.setTimeout(done, 120);
      else this.document.addEventListener('load', done, { once: true });
      globalThis.setTimeout(done, Math.min(1200, Number(timeoutMs) || 4000));
    });
  }

  async transition(element, update, { effect = this.preferences.effect, force = false, viewName = 'dos-display-surface', timeoutMs = 0 } = {}) {
    if (typeof update !== 'function') throw new TypeError('A transition update callback is required.');
    const node = element || this.host;
    const id = ++this.revision;
    this.#skipTransition(this.activeTransition);
    this.activeTransition = null;
    const reason = this.safeMode ? 'safe-mode' : !this.preferences.enabled ? 'disabled' : this.#reduced() && !force ? 'reduced-motion' : this.#effectiveProfile() === 'performance' && !force ? 'performance' : '';
    if (!node || !this.document || reason || !this.viewTransitions || typeof this.document.startViewTransition !== 'function') {
      const result = update();
      if (result && typeof result.then === 'function') await result;
      if (!reason && node && this.preferences.enabled && !this.#reduced() && this.#effectiveProfile() !== 'performance') this.#fallbackEnter(node, effect, id);
      return { animated:!reason && Boolean(node), mechanism:reason ? 'none' : 'fallback', reason:reason || (!node ? 'missing-element' : '') };
    }

    this.#syncDocumentState(effect);
    const originalName = node.style.viewTransitionName;
    if (!originalName) node.style.viewTransitionName = viewName;
    this.#measureTransition();
    let transition;
    let updateRan = false;
    const limit = Math.max(200, Number(timeoutMs) || this.#duration() + 600);
    try {
      transition = this.document.startViewTransition(async () => {
        if (id !== this.revision) return;
        updateRan = true;
        const result = update();
        if (result && typeof result.then === 'function') await result;
      });
      this.#skipTransitionPromises(transition);
      this.activeTransition = transition;
      const outcome = await Promise.race([
        transition.finished.then(() => 'finished').catch(() => 'failed'),
        new Promise(resolve => globalThis.setTimeout(() => resolve('timeout'), limit))
      ]);
      if (outcome === 'timeout') {
        this.#skipTransition(transition);
        return { animated:false, mechanism:'timeout', reason:'transition-timeout' };
      }
      if (outcome === 'failed') return { animated:false, mechanism:'fallback', reason:'transition-aborted' };
      return { animated:true, mechanism:'view-transition', effect };
    } catch {
      if (id === this.revision && !updateRan) {
        try { const result = update(); if (result && typeof result.then === 'function') await result; } catch { /* The caller owns business-operation errors. */ }
      }
      return { animated:false, mechanism:'fallback', reason:'transition-failed' };
    } finally {
      if (id === this.revision) {
        this.activeTransition = null;
        this.document.documentElement?.removeAttribute('data-display-motion-effect');
      }
    }
  }

  #skipTransitionPromises(transition) {
    for (const promise of [transition?.updateCallbackDone, transition?.ready, transition?.finished]) {
      if (promise && typeof promise.catch === 'function') void promise.catch(() => {});
    }
  }

  async preview(element, effect = this.preferences.effect) {
    if (!element) return { animated:false, reason:'missing-element' };
    const previous = element.dataset.previewFrame || '0';
    return this.transition(element, () => {
      element.dataset.previewFrame = previous === '0' ? '1' : '0';
      const sample = element.querySelector('[data-motion-preview-copy]');
      if (sample) sample.textContent = element.dataset.previewFrame === '1' ? '知识展示 → 综合信息' : '综合信息 → 知识展示';
    }, { effect, force:true, viewName:'dos-motion-preview' });
  }

  #fallbackEnter(node, effect, id) {
    if (id !== this.revision || typeof node.animate !== 'function') return;
    const intensity = this.preferences.intensity / 100;
    const duration = this.#duration();
    const distance = Math.round(12 * intensity);
    const keyframes = {
      spatial:[{opacity:0,transform:`scale(${1 - .025 * intensity})`},{opacity:1,transform:'scale(1)'}],
      glass:[{opacity:0,filter:`blur(${5 * intensity}px)`},{opacity:1,filter:'blur(0px)'}],
      layered:[{opacity:0,transform:`translateY(${distance}px)`},{opacity:1,transform:'translateY(0)'}],
      reveal:[{opacity:0,clipPath:'inset(0 0 12% 0 round 18px)'},{opacity:1,clipPath:'inset(0 0 0 0 round 0px)'}],
      travel:[{opacity:0,transform:`perspective(1200px) translateZ(-${24 * intensity}px) rotateX(${1.2 * intensity}deg)`},{opacity:1,transform:'perspective(1200px) translateZ(0) rotateX(0)'}],
      rearrange:[{opacity:0,transform:`translateY(${Math.round(5 * intensity)}px) scale(.99)`},{opacity:1,transform:'translateY(0) scale(1)'}]
    }[effect] || [{opacity:0},{opacity:1}];
    try {
      const animation=node.animate(keyframes, { duration, easing:'cubic-bezier(.22,1,.36,1)', fill:'both' });
      animation.onfinish=()=>animation.cancel();
    } catch { /* Reduced/unsupported animation is a harmless no-op. */ }
  }
}
