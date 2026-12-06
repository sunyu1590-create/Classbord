const clamp = (value, minimum = 0, maximum = 2000) => Math.max(minimum, Math.min(maximum, Number(value) || 0));

export function computeDisplayLayout({
  width = 0, height = 0, safeTop = 0, safeRight = 0, safeBottom = 0, safeLeft = 0,
  topbar = null, dock = null, activity = null, topbarHidden = false, dockHidden = false,
  activityHidden = true, dockPosition = 'bottom', activityPosition = 'above-dock', embedded = false, whiteboard = false,
  gap = 12
} = {}) {
  const viewWidth = clamp(width), viewHeight = clamp(height);
  if (embedded || whiteboard) return { top: 0, right: 0, bottom: 0, left: 0, activityTop: 0, activityBottom: 0, noticeTop: 12 };
  const topbarBottom = !topbarHidden && topbar ? clamp(topbar.bottom + gap) : safeTop;
  const visibleDock = !dockHidden && dock ? dock : null;
  const verticalDock = visibleDock && dockPosition === 'bottom' ? clamp(viewHeight - visibleDock.top + gap) : 0;
  const horizontalDock = visibleDock && dockPosition === 'left' ? clamp(visibleDock.right + gap) : 0;
  const visibleActivity = !activityHidden && activity ? activity : null;
  const activityHeight = visibleActivity ? clamp(visibleActivity.height) : 0;
  const activityAtTop = Boolean(visibleActivity && activityPosition === 'top');
  const activityBottom = visibleActivity && !activityAtTop
    ? (dockPosition === 'bottom' ? verticalDock : safeBottom)
    : safeBottom;
  const activityTop = visibleActivity && activityAtTop ? topbarBottom : 0;
  const top = activityAtTop ? clamp(topbarBottom + activityHeight + gap) : topbarBottom;
  const bottom = visibleActivity && !activityAtTop
    ? clamp((dockPosition === 'bottom' ? verticalDock : safeBottom) + activityHeight + gap)
    : verticalDock || safeBottom;
  const left = horizontalDock || safeLeft;
  const noticeTop = clamp(Math.max(topbarBottom, activityAtTop ? topbarBottom + activityHeight + gap : topbarBottom) + gap, 0, viewHeight);
  return {
    top: Math.min(top, viewHeight),
    right: Math.min(safeRight, viewWidth),
    bottom: Math.min(bottom, viewHeight),
    left: Math.min(left, viewWidth),
    activityTop,
    activityBottom,
    noticeTop
  };
}

/** Measures shared Display OS chrome and expresses the usable workspace as CSS variables. */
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
    const visible = node => Boolean(node && !node.hidden && getComputedStyle(node).display !== 'none');
    const rect = node => {
      if (!visible(node)) return null;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height, width: box.width };
    };
    const context = this.getContext() || {};
    const safe = getComputedStyle(this.root);
    const number = name => parseFloat(safe.getPropertyValue(name)) || 0;
    const offsets = computeDisplayLayout({
      width: viewport?.width || window.innerWidth,
      height: viewport?.height || window.innerHeight,
      safeTop: number('--dos-safe-top'),
      safeRight: number('--dos-safe-right'),
      safeBottom: number('--dos-safe-bottom'),
      safeLeft: number('--dos-safe-left'),
      topbar: rect(this.topbar),
      dock: rect(this.dock),
      activity: rect(this.activity),
      topbarHidden: !visible(this.topbar) || this.topbar.dataset.hidden === 'true',
      dockHidden: !visible(this.dock) || this.dock.dataset.hidden === 'true',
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
    write('--dos-layout-top', offsets.top);
    write('--dos-layout-right', offsets.right);
    write('--dos-layout-bottom', offsets.bottom);
    write('--dos-layout-left', offsets.left);
    write('--dos-live-top', offsets.activityTop);
    write('--dos-live-bottom', offsets.activityBottom);
    write('--dos-notice-top', offsets.noticeTop);
    const noticeRect = rect(this.notices);
    const statusTop = noticeRect ? clamp(noticeRect.bottom + 10, 0, (viewport?.height || window.innerHeight)) : offsets.noticeTop;
    write('--dos-status-top', statusTop);
    this.root.dataset.chromeLayout = `${Math.round(offsets.top)}:${Math.round(offsets.right)}:${Math.round(offsets.bottom)}:${Math.round(offsets.left)}`;
    this.notices?.style.setProperty('--dos-notice-top', `${offsets.noticeTop}px`);
    this.status?.style.setProperty('--dos-status-top', `${statusTop}px`);
    return offsets;
  }

  destroy() {
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.schedule);
    window.removeEventListener('orientationchange', this.schedule);
    document.removeEventListener('fullscreenchange', this.schedule);
    window.visualViewport?.removeEventListener('resize', this.schedule);
    window.visualViewport?.removeEventListener('scroll', this.schedule);
  }
}
