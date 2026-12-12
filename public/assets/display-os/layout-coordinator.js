const clamp = (value, minimum = 0, maximum = 4000) => Math.max(minimum, Math.min(maximum, Number(value) || 0));

/**
 * Computes overlay safe-area geometry for Display OS without shrinking the
 * primary workspace viewport. Dock and Topbar float above the workspace;
 * scrollable pages consume `--dos-topbar-safe` and `--dos-scroll-safe-bottom`
 * locally while full-bleed surfaces extend edge-to-edge.
 */
export function computeDisplayLayout({
  width = 0, height = 0, safeTop = 0, safeRight = 0, safeBottom = 0, safeLeft = 0,
  topbar = null, dock = null, activity = null, topbarHidden = false, dockHidden = false,
  activityHidden = true, dockPosition = 'bottom', activityPosition = 'above-dock', embedded = false, whiteboard = false,
  gap = 12
} = {}) {
  const viewWidth = clamp(width), viewHeight = clamp(height);
  if (embedded || whiteboard) {
    return {
      top: 0, right: 0, bottom: 0, left: 0,
      topbarSafeTop: 0, dockSafeBottom: 0, dockSafeLeft: 0,
      floatingTop: 12, floatingBottom: 16, scrollSafeBottom: 16,
      activityTop: 0, activityBottom: 0, noticeTop: 12
    };
  }
  const topbarBottom = !topbarHidden && topbar ? clamp(topbar.bottom + gap, safeTop, viewHeight) : safeTop;
  const visibleDock = !dockHidden && dock ? dock : null;
  const dockSafeBottom = visibleDock && dockPosition === 'bottom'
    ? clamp(viewHeight - visibleDock.top + gap, safeBottom, viewHeight)
    : safeBottom;
  const dockSafeLeft = visibleDock && dockPosition === 'left'
    ? clamp(visibleDock.right + gap, safeLeft, viewWidth)
    : safeLeft;

  const visibleActivity = !activityHidden && activity ? activity : null;
  const activityHeight = visibleActivity ? clamp(visibleActivity.height, 0, viewHeight) : 0;
  const activityAtTop = Boolean(visibleActivity && activityPosition === 'top');

  const activityBottom = visibleActivity && !activityAtTop
    ? (dockPosition === 'bottom' ? dockSafeBottom : safeBottom)
    : safeBottom;
  const activityTop = visibleActivity && activityAtTop ? topbarBottom : 0;

  const floatingTop = activityAtTop ? clamp(topbarBottom + activityHeight + gap, safeTop, viewHeight) : topbarBottom;
  const floatingBottom = visibleActivity && !activityAtTop
    ? clamp(activityBottom + activityHeight + gap, safeBottom, viewHeight)
    : Math.max(dockSafeBottom, safeBottom);
  const scrollSafeBottom = Math.max(floatingBottom, dockSafeBottom, safeBottom);
  const noticeTop = clamp(Math.max(topbarBottom, floatingTop) + gap, 0, viewHeight);

  return {
    // Primary workspace always spans the full viewport (no Dock/Topbar deduction).
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    topbarSafeTop: Math.min(topbarBottom, viewHeight),
    dockSafeBottom: Math.min(dockSafeBottom, viewHeight),
    dockSafeLeft: Math.min(dockSafeLeft, viewWidth),
    floatingTop: Math.min(floatingTop, viewHeight),
    floatingBottom: Math.min(floatingBottom, viewHeight),
    scrollSafeBottom: Math.min(scrollSafeBottom, viewHeight),
    activityTop,
    activityBottom,
    noticeTop
  };
}

/** Measures shared Display OS chrome and expresses overlay safe zones as CSS variables. */
export class DisplayLayoutCoordinator {
  constructor({ root, workspace, topbar, dock, activity, notices, status, getContext = () => ({}) } = {}) {
    this.root = root;
    this.workspace = workspace;
    this.topbar = topbar;
    this.dock = dock;
    this.activity = activity;
    this.notices = notices;
    this.status = status;
    this.getContext = getContext;
    this.frame = 0;
    this.lastState = null;
    this.listeners = new Set();
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.schedule()) : null;
    for (const node of [root, topbar, dock, activity, notices, status]) if (node) this.observer?.observe(node);
    this.schedule = this.schedule.bind(this);
    window.addEventListener('resize', this.schedule, { passive: true });
    window.addEventListener('orientationchange', this.schedule, { passive: true });
    document.addEventListener('fullscreenchange', this.schedule);
    window.visualViewport?.addEventListener('resize', this.schedule, { passive: true });
    window.visualViewport?.addEventListener('scroll', this.schedule, { passive: true });
    this.schedule();
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this.listeners.add(listener);
    if (this.lastState) listener(this.lastState);
    return () => this.listeners.delete(listener);
  }

  getState() {
    return this.lastState;
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.measure();
    });
  }

  measure() {
    if (!this.root || !this.workspace) return null;
    const viewport = window.visualViewport;
    const viewWidth = viewport?.width || window.innerWidth;
    const viewHeight = viewport?.height || window.innerHeight;
    const visible = node => Boolean(node && !node.hidden && node.dataset.hidden !== 'true' && getComputedStyle(node).display !== 'none');
    const rect = node => {
      if (!visible(node)) return null;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height, width: box.width };
    };
    const context = this.getContext() || {};
    const safe = getComputedStyle(this.root);
    const number = name => parseFloat(safe.getPropertyValue(name)) || 0;
    const topbarRect = rect(this.topbar);
    const dockRect = rect(this.dock);
    const activityRect = rect(this.activity);
    const offsets = computeDisplayLayout({
      width: viewWidth,
      height: viewHeight,
      safeTop: number('--dos-safe-top'),
      safeRight: number('--dos-safe-right'),
      safeBottom: number('--dos-safe-bottom'),
      safeLeft: number('--dos-safe-left'),
      topbar: topbarRect,
      dock: dockRect,
      activity: activityRect,
      topbarHidden: !visible(this.topbar),
      dockHidden: !visible(this.dock),
      activityHidden: !visible(this.activity),
      dockPosition: context.dockPosition,
      activityPosition: context.activityPosition,
      embedded: context.embedded,
      whiteboard: context.whiteboard
    });
    const write = (name, value) => {
      const next = `${Math.round(value * 10) / 10}px`;
      if (this.root.style.getPropertyValue(name) !== next) this.root.style.setProperty(name, next);
    };
    write('--dos-layout-top', 0);
    write('--dos-layout-right', 0);
    write('--dos-layout-bottom', 0);
    write('--dos-layout-left', 0);
    write('--dos-topbar-safe', offsets.topbarSafeTop);
    write('--dos-dock-safe-bottom', offsets.dockSafeBottom);
    write('--dos-dock-safe-left', offsets.dockSafeLeft);
    write('--dos-floating-top', offsets.floatingTop);
    write('--dos-floating-bottom', offsets.floatingBottom);
    write('--dos-scroll-safe-bottom', offsets.scrollSafeBottom);
    write('--dos-live-top', offsets.activityTop);
    write('--dos-live-bottom', offsets.activityBottom);
    write('--dos-notice-top', offsets.noticeTop);
    const noticeRect = rect(this.notices);
    const statusTop = noticeRect ? clamp(noticeRect.bottom + 10, 0, viewHeight) : offsets.noticeTop;
    write('--dos-status-top', statusTop);
    this.root.dataset.chromeLayout = `0:0:0:0|${Math.round(offsets.topbarSafeTop)}:${Math.round(offsets.floatingBottom)}:${Math.round(offsets.dockSafeLeft)}`;
    this.notices?.style.setProperty('--dos-notice-top', `${offsets.noticeTop}px`);
    this.status?.style.setProperty('--dos-status-top', `${statusTop}px`);
    this.lastState = {
      viewportWidth: viewWidth,
      viewportHeight: viewHeight,
      topbar: topbarRect,
      dock: dockRect,
      activity: activityRect,
      ...offsets
    };
    for (const listener of this.listeners) listener(this.lastState);
    return offsets;
  }

  destroy() {
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
    this.listeners.clear();
    window.removeEventListener('resize', this.schedule);
    window.removeEventListener('orientationchange', this.schedule);
    document.removeEventListener('fullscreenchange', this.schedule);
    window.visualViewport?.removeEventListener('resize', this.schedule);
    window.visualViewport?.removeEventListener('scroll', this.schedule);
  }
}
