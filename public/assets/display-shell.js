/**
 * ClassNote Persistent Fullscreen Dual-System Shell
 * Keeps `document.fullscreenElement` owned by `#cn-fullscreen-root` across
 * Classic OS <-> Display OS switches while preserving the exact `spatial-focus`
 * transition cadence and lazy-loading the target system on demand.
 */

const EXIT_MS = 600;
const REVEAL_MS = 1000;
const MIN_TOTAL_MS = 3200;
const REDUCED_TOTAL_MS = 500;
const READY_TIMEOUT_MS = 15000;

export function targetUrlForSystem(system, extraSearch = '') {
  const base = system === 'classic' ? '/display.html' : '/display-os.html';
  const url = new URL(base, location.origin);
  const incoming = new URLSearchParams(extraSearch);
  for (const [k, v] of incoming.entries()) {
    if (k !== 'system') url.searchParams.set(k, v);
  }
  url.searchParams.set('shell', '1');
  return `${url.pathname}${url.search}`;
}

export function createPersistentShellController({
  root = document.getElementById('cn-fullscreen-root'),
  stage = document.getElementById('cn-shell-stage'),
  cover = document.getElementById('cn-shell-cover'),
  reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true,
} = {}) {
  let activeSystem = '';
  let activeFrame = null;
  let switching = false;
  let pendingReadyResolver = null;
  let pendingReadySystem = '';

  const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

  function waitForSystemReady(system) {
    return new Promise((resolve) => {
      pendingReadySystem = system;
      const timer = window.setTimeout(() => {
        if (pendingReadyResolver === finish) {
          pendingReadyResolver = null;
          pendingReadySystem = '';
        }
        resolve(false);
      }, READY_TIMEOUT_MS);
      const finish = () => {
        window.clearTimeout(timer);
        pendingReadyResolver = null;
        pendingReadySystem = '';
        resolve(true);
      };
      pendingReadyResolver = finish;
    });
  }

  function broadcastFullscreenState() {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    try {
      activeFrame?.contentWindow?.postMessage({ type: 'classnote:fullscreen-state', active }, location.origin);
    } catch { /* ignore cross-origin or detached frame */ }
  }

  async function toggleFullscreen() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
    } else if (root) {
      await (root.requestFullscreen?.() || root.webkitRequestFullscreen?.());
    }
    broadcastFullscreenState();
  }

  function mountFrame(system, phase = 'active') {
    const iframe = document.createElement('iframe');
    iframe.className = 'cn-shell-frame';
    iframe.dataset.system = system;
    iframe.dataset.phase = phase;
    iframe.setAttribute('allow', 'fullscreen; display-capture; autoplay');
    iframe.setAttribute('allowfullscreen', '');
    iframe.title = system === 'classic' ? 'ClassNote Classic OS' : 'ClassNote Display OS';
    iframe.src = targetUrlForSystem(system, location.search);
    stage.appendChild(iframe);
    return iframe;
  }

  async function bootInitial(initialSystem) {
    activeSystem = initialSystem === 'classic' ? 'classic' : 'display-os';
    if (root) root.dataset.activeSystem = activeSystem;
    activeFrame = mountFrame(activeSystem, 'active');
  }

  async function switchSystem(target) {
    const nextSystem = target === 'classic' ? 'classic' : 'display-os';
    if (switching || nextSystem === activeSystem) return false;
    switching = true;
    const isReduced = reducedMotion();
    const startedAt = Date.now();
    const exitMs = isReduced ? 180 : EXIT_MS;
    const minTotalMs = isReduced ? REDUCED_TOTAL_MS : MIN_TOTAL_MS;

    const previousFrame = activeFrame;
    if (previousFrame) previousFrame.dataset.phase = 'exiting';
    if (cover) cover.dataset.visible = 'true';

    await sleep(exitMs);

    const readyPromise = waitForSystemReady(nextSystem);
    const nextFrame = mountFrame(nextSystem, 'entering');
    await readyPromise;

    const elapsed = Date.now() - startedAt;
    const waitMore = Math.max(0, minTotalMs - elapsed - (isReduced ? 120 : REVEAL_MS));
    if (waitMore > 0) await sleep(waitMore);

    if (previousFrame && previousFrame.parentNode) previousFrame.remove();
    activeFrame = nextFrame;
    activeSystem = nextSystem;
    if (root) root.dataset.activeSystem = activeSystem;

    // Reveal next system while keeping document.fullscreenElement untouched
    requestAnimationFrame(() => {
      nextFrame.dataset.phase = 'active';
      if (cover) cover.dataset.visible = 'false';
    });

    await sleep(isReduced ? 180 : REVEAL_MS);
    switching = false;
    broadcastFullscreenState();
    return true;
  }

  function handleMessage(event) {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'classnote:system-ready') {
      if (pendingReadyResolver && (!pendingReadySystem || data.system === pendingReadySystem)) {
        pendingReadyResolver();
      }
      broadcastFullscreenState();
      return;
    }
    if (data.type === 'classnote:switch-system' && (data.target === 'classic' || data.target === 'display-os')) {
      void switchSystem(data.target);
      return;
    }
    if (data.type === 'classnote:toggle-fullscreen') {
      void toggleFullscreen().catch(() => {});
    }
  }

  window.addEventListener('message', handleMessage);
  document.addEventListener('fullscreenchange', broadcastFullscreenState);
  document.addEventListener('webkitfullscreenchange', broadcastFullscreenState);

  return {
    bootInitial,
    switchSystem,
    toggleFullscreen,
    getActiveSystem: () => activeSystem,
    isSwitching: () => switching,
  };
}

if (typeof document !== 'undefined' && document.getElementById('cn-fullscreen-root')) {
  const params = new URLSearchParams(location.search);
  const initial = params.get('system') === 'classic' ? 'classic' : 'display-os';
  const controller = createPersistentShellController();
  window.__CLASSNOTE_SHELL__ = controller;
  void controller.bootInitial(initial);
}
