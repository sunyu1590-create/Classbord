import {
  MEDIA_VIEWS,
  buildHoneycombLayout,
  computeMediaTransform,
  honeycombCellScale,
  normalizeMediaFit,
  normalizeMediaQueue,
  normalizeMediaView,
  zoomCanvasAroundPoint
} from './media-studio.js';

export class DisplayMediaController {
  constructor({
    host,
    icon,
    escapeHtml,
    getQueue = () => [],
    getClassId = () => 'default',
    getPreferences = () => ({}),
    useUnifiedDock = true,
    onContextDockUpdate = null,
    onStatus = () => {},
    onMediaChange = () => {}
  }) {
    this.host = host;
    this.icon = icon;
    this.escapeHtml = escapeHtml;
    this.getQueue = getQueue;
    this.getClassId = getClassId;
    this.getPreferences = getPreferences;
    this.useUnifiedDock = useUnifiedDock;
    this.onContextDockUpdate = onContextDockUpdate;
    this.onStatus = onStatus;
    this.onMediaChange = onMediaChange;

    this.state = {
      activeId: '',
      view: 'single',
      fitMode: 'contain',
      userScale: 1,
      translateX: 0,
      translateY: 0,
      rotation: 0,
      pixelRatioMode: false,
      capsuleHidden: false,
      filmstripCollapsed: false,
      gridScrollTop: 0,
      honeycomb: { offsetX: 0, offsetY: 0, scale: 1 },
      errorId: '',
      errorMessage: ''
    };
    this.naturalSizes = new Map();
    this.preloadCache = new Map();
    this.autoHideTimer = 0;
    this.slideshowTimer = 0;
    this.inertiaFrame = 0;
    this.activePointers = new Map();
    this.dragContext = null;
    this.pinchContext = null;
    this.hexLayout = [];
    this.hexNodes = new Map();
    this.lastGridFocusId = '';
    this.pendingTransitionRect = null;
    this.mounted = false;
  }

  syncPreferences(prefs = {}) {
    const p = prefs && typeof prefs === 'object' ? prefs : {};
    if (!this.mounted) {
      this.state.view = normalizeMediaView(p.default_view);
      this.state.fitMode = normalizeMediaFit(p.default_fit);
    }
    this.slideshowConfig = {
      enabled: p.slideshow_enabled === true,
      intervalMs: Math.max(3000, Math.min(120000, (Number(p.slideshow_interval_seconds) || 12) * 1000)),
      autoHideCapsule: p.capsule_auto_hide === true
    };
  }

  queue() {
    return normalizeMediaQueue(this.getQueue(), this.getClassId());
  }

  activeItem(items = this.queue()) {
    if (!items.length) return { item: null, index: -1 };
    let index = items.findIndex(item => item.id === this.state.activeId);
    if (index < 0) index = 0;
    this.state.activeId = items[index].id;
    return { item: items[index], index };
  }

  mount() {
    this.mounted = true;
    this.syncPreferences(this.getPreferences());
    this.render();
    this.resetSlideshow();
    this.scheduleAutoHide();
  }

  destroy() {
    this.mounted = false;
    clearTimeout(this.autoHideTimer);
    clearInterval(this.slideshowTimer);
    cancelAnimationFrame(this.inertiaFrame);
    this.activePointers.clear();
    this.stopAllVideos();
    this.hexNodes.clear();
  }

  stopAllVideos() {
    if (!this.host) return;
    for (const video of this.host.querySelectorAll('video')) {
      try { video.pause(); } catch {}
    }
  }

  resetTransform() {
    this.state.userScale = 1;
    this.state.translateX = 0;
    this.state.translateY = 0;
    this.state.rotation = 0;
    this.state.pixelRatioMode = false;
  }

  selectById(id, { toSingle = false, fromRect = null } = {}) {
    const items = this.queue();
    const found = items.find(item => item.id === String(id));
    if (!found) return;
    const changed = this.state.activeId !== found.id;
    if (changed) {
      this.stopAllVideos();
      this.resetTransform();
      this.state.errorId = '';
      this.state.errorMessage = '';
    }
    this.state.activeId = found.id;
    if (toSingle) {
      this.pendingTransitionRect = fromRect;
      this.state.returnView = this.state.view;
      this.state.view = 'single';
    }
    this.render();
    this.onMediaChange(found);
    this.preloadNeighbors(items);
  }

  step(delta) {
    const items = this.queue();
    if (items.length < 2) return;
    const { index } = this.activeItem(items);
    const nextIndex = Math.max(0, Math.min(items.length - 1, index + delta));
    if (nextIndex === index) return;
    this.selectById(items[nextIndex].id);
  }

  setView(view) {
    const next = normalizeMediaView(view);
    if (next === this.state.view) return;
    if (this.state.view === 'grid') {
      const gridScroll = this.host?.querySelector('.dos-media-grid-scroll');
      if (gridScroll) this.state.gridScrollTop = gridScroll.scrollTop;
    }
    this.stopAllVideos();
    this.state.returnView = '';
    this.state.view = next;
    this.render();
  }

  preloadNeighbors(items) {
    const { index } = this.activeItem(items);
    for (const offset of [-1, 1]) {
      const neighbor = items[index + offset];
      if (!neighbor || neighbor.kind !== 'image' || !neighbor.url || this.preloadCache.has(neighbor.url)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = neighbor.url;
      this.preloadCache.set(neighbor.url, img);
      if (this.preloadCache.size > 16) {
        const firstKey = this.preloadCache.keys().next().value;
        this.preloadCache.delete(firstKey);
      }
    }
  }

  scheduleAutoHide() {
    clearTimeout(this.autoHideTimer);
    if (!this.slideshowConfig?.autoHideCapsule) return;
    this.autoHideTimer = setTimeout(() => {
      const capsule = this.host?.querySelector('.dos-media-capsule');
      if (capsule && capsule.contains(document.activeElement)) {
        this.scheduleAutoHide();
        return;
      }
      this.state.capsuleHidden = true;
      this.syncCapsuleVisibility();
    }, 4500);
  }

  wakeCapsule() {
    if (this.state.capsuleHidden) {
      this.state.capsuleHidden = false;
      this.syncCapsuleVisibility();
    }
    this.scheduleAutoHide();
  }

  syncCapsuleVisibility() {
    const capsule = this.host?.querySelector('.dos-media-capsule');
    const wake = this.host?.querySelector('.dos-media-capsule-wake');
    if (capsule) capsule.dataset.hidden = String(this.state.capsuleHidden);
    if (wake) wake.hidden = !this.state.capsuleHidden;
  }

  resetSlideshow() {
    clearInterval(this.slideshowTimer);
    if (!this.slideshowConfig?.enabled) return;
    this.slideshowTimer = setInterval(() => {
      if (document.hidden || !this.mounted) return;
      if (this.state.view !== 'single' && this.state.view !== 'filmstrip') return;
      if (this.state.userScale > 1.05) return;
      const items = this.queue();
      if (items.length < 2) return;
      const { index } = this.activeItem(items);
      const next = items[(index + 1) % items.length];
      this.selectById(next.id);
    }, this.slideshowConfig.intervalMs);
  }

  render() {
    if (!this.host) return;
    const items = this.queue();
    if (!items.length) {
      this.host.innerHTML = `<section class="dos-app-view dos-media-app"><div class="dos-media-stage"><div class="dos-surface dos-empty">当前终端的媒体播放队列为空。</div></div></section>`;
      return;
    }
    const { item, index } = this.activeItem(items);
    const view = this.state.view;
    let bodyHtml = '';
    if (view === 'grid') {
      bodyHtml = `<div class="dos-media-grid-scroll"><div class="dos-media-grid" role="list">${items.map(entry => {
        const selected = entry.id === item.id;
        const badge = entry.kind === 'video' ? '视频' : entry.kind === 'pdf' ? 'PDF' : '';
        const thumb = entry.thumbUrl
          ? `<img src="${this.escapeHtml(entry.thumbUrl)}" alt="${this.escapeHtml(entry.title)}" loading="lazy" decoding="async">`
          : `<div class="dos-hex-cell-fallback">${this.escapeHtml(entry.title)}</div>`;
        return `<button type="button" class="dos-media-tile" role="listitem" data-media-select="${this.escapeHtml(entry.id)}" data-selected="${selected}"><div class="dos-media-tile-thumb">${thumb}${badge ? `<span class="dos-media-tile-badge">${badge}</span>` : ''}</div><span class="dos-media-tile-title">${this.escapeHtml(entry.title)}</span></button>`;
      }).join('')}</div></div>`;
    } else if (view === 'honeycomb') {
      bodyHtml = `<div class="dos-honeycomb-viewport" data-honeycomb-viewport tabindex="0" aria-label="蜂窝媒体视图，支持拖拽、滚轮缩放与方向键"><div class="dos-honeycomb-canvas" data-honeycomb-canvas></div></div>`;
    } else {
      const hasFilmstrip = view === 'filmstrip' && !this.state.filmstripCollapsed;
      const failed = this.state.errorId === item.id;
      let mediaHtml = '';
      if (failed) {
        mediaHtml = `<div class="dos-surface dos-empty" role="alert"><p>${this.escapeHtml(this.state.errorMessage || '媒体资源暂时无法加载。')}</p><button type="button" class="dos-action" data-media-action="retry">重试加载</button></div>`;
      } else if (item.kind === 'image') {
        mediaHtml = `<div class="dos-media-transform-layer" data-media-transform><img src="${this.escapeHtml(item.url)}" alt="${this.escapeHtml(item.title)}" data-media-img draggable="false"></div>`;
      } else if (item.kind === 'video') {
        mediaHtml = `<div class="dos-media-transform-layer" data-media-transform><video src="${this.escapeHtml(item.url)}" ${item.poster ? `poster="${this.escapeHtml(item.poster)}"` : ''} data-dos-media data-media-id="${this.escapeHtml(item.id)}" controls playsinline preload="metadata"></video></div>`;
      } else if (item.kind === 'pdf') {
        mediaHtml = `<iframe src="${this.escapeHtml(item.url)}#page=${item.start_page}" title="${this.escapeHtml(item.title)}" loading="lazy" sandbox="allow-scripts allow-same-origin"></iframe>`;
      } else {
        mediaHtml = `<div class="dos-surface dos-empty">当前资源格式不支持直接预览。</div>`;
      }
      const filmstripHtml = view === 'filmstrip'
        ? `<div class="dos-media-filmstrip" data-filmstrip ${this.state.filmstripCollapsed ? 'hidden' : ''} role="listbox" aria-label="媒体缩略图轨道">${items.map(entry => `<button type="button" class="dos-filmstrip-thumb" role="option" aria-selected="${entry.id === item.id}" data-selected="${entry.id === item.id}" data-media-select="${this.escapeHtml(entry.id)}" title="${this.escapeHtml(entry.title)}">${entry.thumbUrl ? `<img src="${this.escapeHtml(entry.thumbUrl)}" alt="" loading="lazy" decoding="async">` : `<span class="dos-hex-cell-fallback">${this.escapeHtml(entry.title)}</span>`}</button>`).join('')}</div>`
        : '';
      bodyHtml = `<div class="dos-media-stage" data-media-stage data-has-filmstrip="${hasFilmstrip}">${mediaHtml}</div>${filmstripHtml}`;
    }

    const capsuleHtml = this.useUnifiedDock ? '' : this.renderCapsule(items, item, index);
    this.host.innerHTML = `<section class="dos-app-view dos-media-app" data-media-view="${view}">${bodyHtml}${capsuleHtml}${this.useUnifiedDock ? '' : `<button type="button" class="dos-media-capsule-wake" data-media-action="wake-capsule" ${this.state.capsuleHidden ? '' : 'hidden'}>显示控制条</button>`}</section>`;
    if (this.useUnifiedDock && typeof this.onContextDockUpdate === 'function') {
      this.onContextDockUpdate(this.renderUnifiedContextControls(items, item, index));
    }
    this.bindRenderedView(items, item);
  }

  renderCapsule(items, item, index) {
    const view = this.state.view;
    const isSingleLike = view === 'single' || view === 'filmstrip';
    const isImage = isSingleLike && item.kind === 'image';
    const zoomPercent = Math.round(this.state.userScale * 100);
    const viewButtons = MEDIA_VIEWS.map(v => `<button type="button" data-media-view-set="${v.id}" aria-pressed="${view === v.id}" title="${v.label}" aria-label="${v.label}">${this.icon(v.icon)}</button>`).join('');
    const backFromSingle = this.state.returnView && (this.state.returnView === 'honeycomb' || this.state.returnView === 'grid')
      ? `<button type="button" data-media-action="return-overview" title="返回${this.state.returnView === 'honeycomb' ? '蜂窝' : '网格'}" aria-label="返回">${this.icon('arrow-left')}</button><span class="dos-media-capsule-sep" aria-hidden="true"></span>`
      : '';
    const imageTools = isImage
      ? `<span class="dos-media-capsule-sep" aria-hidden="true"></span>
         <button type="button" data-media-action="zoom-out" aria-label="缩小" title="缩小">${this.icon('zoom-out')}</button>
         <button type="button" data-media-action="zoom-reset" aria-label="适应窗口复位" title="适应窗口（100%）">${this.state.pixelRatioMode ? '1:1' : `${zoomPercent}%`}</button>
         <button type="button" data-media-action="zoom-in" aria-label="放大" title="放大">${this.icon('zoom-in')}</button>
         <button type="button" data-media-action="pixel-ratio" aria-pressed="${this.state.pixelRatioMode}" aria-label="原始像素 1:1" title="原始像素 1:1">1:1</button>
         <button type="button" data-media-action="rotate" aria-label="旋转 90 度" title="顺时针旋转 90°">${this.icon('rotate-cw')}</button>
         <button type="button" data-media-action="fit-toggle" aria-pressed="${this.state.fitMode === 'cover'}" aria-label="切换适应或铺满" title="${this.state.fitMode === 'cover' ? '切换为完整包含' : '切换为铺满窗口'}">${this.state.fitMode === 'cover' ? '铺满' : '适应'}</button>`
      : '';
    const honeycombTools = view === 'honeycomb'
      ? `<span class="dos-media-capsule-sep" aria-hidden="true"></span>
         <button type="button" data-media-action="hex-zoom-out" aria-label="缩小画布">${this.icon('zoom-out')}</button>
         <button type="button" data-media-action="hex-center" aria-label="回到中心" title="回到中心">${Math.round(this.state.honeycomb.scale * 100)}%</button>
         <button type="button" data-media-action="hex-zoom-in" aria-label="放大画布">${this.icon('zoom-in')}</button>`
      : '';
    const filmstripToggle = view === 'filmstrip'
      ? `<button type="button" data-media-action="filmstrip-toggle" aria-pressed="${!this.state.filmstripCollapsed}" title="收起/展开胶片轨道" aria-label="收起或展开胶片轨道">${this.icon('chevrons-up-down')}</button>`
      : '';

    return `<nav class="dos-media-capsule" data-hidden="${this.state.capsuleHidden}" aria-label="媒体控制栏">
      ${backFromSingle}
      <button type="button" data-media-action="prev" aria-label="上一项" ${index <= 0 ? 'disabled' : ''}>${this.icon('chevron-left')}</button>
      <span class="dos-media-capsule-counter" aria-live="polite">${index + 1} / ${items.length}</span>
      <button type="button" data-media-action="next" aria-label="下一项" ${index >= items.length - 1 ? 'disabled' : ''}>${this.icon('chevron-right')}</button>
      ${imageTools}${honeycombTools}${filmstripToggle}
      <span class="dos-media-capsule-sep" aria-hidden="true"></span>
      ${viewButtons}
      <button type="button" data-media-action="fullscreen" aria-label="全屏">${this.icon('maximize')}</button>
      <button type="button" data-media-action="hide-capsule" aria-label="隐藏控制栏" title="隐藏控制栏">${this.icon('eye-off')}</button>
    </nav>`;
  }

  renderUnifiedContextControls(items, item, index) {
    const view = this.state.view;
    const isSingleLike = view === 'single' || view === 'filmstrip';
    const isImage = isSingleLike && item.kind === 'image';
    const zoomPercent = Math.round(this.state.userScale * 100);
    const viewButtons = MEDIA_VIEWS.map(v => `<button type="button" class="dos-dock-ctx-btn" data-media-view-set="${v.id}" aria-pressed="${view === v.id}" title="${v.label}" aria-label="${v.label}">${this.icon(v.icon)}</button>`).join('');
    const backFromSingle = this.state.returnView && (this.state.returnView === 'honeycomb' || this.state.returnView === 'grid')
      ? `<button type="button" class="dos-dock-ctx-btn" data-media-action="return-overview" title="返回${this.state.returnView === 'honeycomb' ? '蜂窝' : '网格'}" aria-label="返回">${this.icon('arrow-left')}</button>`
      : '';
    const imageTools = isImage
      ? `<span class="dos-dock-ctx-sep" aria-hidden="true"></span>
         <button type="button" class="dos-dock-ctx-btn" data-media-action="zoom-out" aria-label="缩小" title="缩小">${this.icon('zoom-out')}</button>
         <button type="button" class="dos-dock-ctx-btn dos-dock-ctx-text" data-media-action="zoom-reset" aria-label="适应窗口复位" title="适应窗口（100%）">${this.state.pixelRatioMode ? '1:1' : `${zoomPercent}%`}</button>
         <button type="button" class="dos-dock-ctx-btn" data-media-action="zoom-in" aria-label="放大" title="放大">${this.icon('zoom-in')}</button>
         <button type="button" class="dos-dock-ctx-btn dos-dock-ctx-text" data-media-action="pixel-ratio" aria-pressed="${this.state.pixelRatioMode}" aria-label="原始像素 1:1" title="原始像素 1:1">1:1</button>
         <button type="button" class="dos-dock-ctx-btn" data-media-action="rotate" aria-label="旋转 90 度" title="顺时针旋转 90°">${this.icon('rotate-cw')}</button>
         <button type="button" class="dos-dock-ctx-btn dos-dock-ctx-text" data-media-action="fit-toggle" aria-pressed="${this.state.fitMode === 'cover'}" aria-label="切换适应或铺满">${this.state.fitMode === 'cover' ? '铺满' : '适应'}</button>`
      : '';
    const honeycombTools = view === 'honeycomb'
      ? `<span class="dos-dock-ctx-sep" aria-hidden="true"></span>
         <button type="button" class="dos-dock-ctx-btn" data-media-action="hex-zoom-out" aria-label="缩小画布">${this.icon('zoom-out')}</button>
         <button type="button" class="dos-dock-ctx-btn dos-dock-ctx-text" data-media-action="hex-center" aria-label="回到中心">${Math.round(this.state.honeycomb.scale * 100)}%</button>
         <button type="button" class="dos-dock-ctx-btn" data-media-action="hex-zoom-in" aria-label="放大画布">${this.icon('zoom-in')}</button>`
      : '';
    const filmstripToggle = view === 'filmstrip'
      ? `<button type="button" class="dos-dock-ctx-btn" data-media-action="filmstrip-toggle" aria-pressed="${!this.state.filmstripCollapsed}" aria-label="收起或展开胶片轨道">${this.icon('chevrons-up-down')}</button>`
      : '';
    return `${backFromSingle}
      <button type="button" class="dos-dock-ctx-btn" data-media-action="prev" aria-label="上一项" ${index <= 0 ? 'disabled' : ''}>${this.icon('chevron-left')}</button>
      <span class="dos-dock-ctx-counter" aria-live="polite">${index + 1} / ${items.length}</span>
      <button type="button" class="dos-dock-ctx-btn" data-media-action="next" aria-label="下一项" ${index >= items.length - 1 ? 'disabled' : ''}>${this.icon('chevron-right')}</button>
      ${imageTools}${honeycombTools}${filmstripToggle}
      <span class="dos-dock-ctx-sep" aria-hidden="true"></span>
      ${viewButtons}
      <button type="button" class="dos-dock-ctx-btn" data-media-action="fullscreen" aria-label="全屏">${this.icon('maximize')}</button>`;
  }

  handleDockInteraction(target) {
    const items = this.queue();
    const { item } = this.activeItem(items);
    if (!item) return false;
    const actionBtn = target.closest('[data-media-action]');
    if (actionBtn) {
      this.handleAction(actionBtn.dataset.mediaAction, items, item);
      if (this.useUnifiedDock && typeof this.onContextDockUpdate === 'function') {
        const latest = this.queue();
        const cur = this.activeItem(latest);
        if (cur.item) this.onContextDockUpdate(this.renderUnifiedContextControls(latest, cur.item, cur.index));
      }
      return true;
    }
    const viewBtn = target.closest('[data-media-view-set]');
    if (viewBtn) {
      this.setView(viewBtn.dataset.mediaViewSet);
      return true;
    }
    return false;
  }

  bindRenderedView(items, item) {
    const appNode = this.host.querySelector('.dos-media-app');
    if (!appNode) return;

    appNode.addEventListener('click', event => {
      this.wakeCapsule();
      const actionBtn = event.target.closest('[data-media-action]');
      if (actionBtn) {
        this.handleAction(actionBtn.dataset.mediaAction, items, item);
        return;
      }
      const viewBtn = event.target.closest('[data-media-view-set]');
      if (viewBtn) {
        this.setView(viewBtn.dataset.mediaViewSet);
        return;
      }
      const selectBtn = event.target.closest('[data-media-select]');
      if (selectBtn) {
        const id = selectBtn.dataset.mediaSelect;
        const rect = selectBtn.getBoundingClientRect();
        if (this.state.view === 'grid' || this.state.view === 'honeycomb') {
          this.selectById(id, { toSingle: true, fromRect: rect });
        } else {
          this.selectById(id);
        }
      }
    });

    if (this.state.view === 'grid') {
      const gridScroll = appNode.querySelector('.dos-media-grid-scroll');
      if (gridScroll) {
        gridScroll.scrollTop = this.state.gridScrollTop || 0;
        const selectedTile = gridScroll.querySelector(`[data-media-select="${CSS.escape(item.id)}"]`);
        if (selectedTile) selectedTile.focus({ preventScroll: true });
      }
      return;
    }

    if (this.state.view === 'honeycomb') {
      this.mountHoneycomb(items, item);
      return;
    }

    // Single / Filmstrip view
    const filmstrip = appNode.querySelector('[data-filmstrip]');
    if (filmstrip) {
      const selectedThumb = filmstrip.querySelector(`[data-media-select="${CSS.escape(item.id)}"]`);
      selectedThumb?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
    }

    const stage = appNode.querySelector('[data-media-stage]');
    const img = appNode.querySelector('[data-media-img]');
    if (img) {
      const apply = () => {
        if (img.naturalWidth && img.naturalHeight) {
          this.naturalSizes.set(item.id, { width: img.naturalWidth, height: img.naturalHeight });
        }
        this.applySingleTransform(item);
      };
      if (img.complete && img.naturalWidth) apply();
      else {
        img.addEventListener('load', apply, { once: true });
        img.addEventListener('error', () => {
          this.state.errorId = item.id;
          this.state.errorMessage = '图片加载失败，请检查网络连接后重试。';
          this.render();
        }, { once: true });
      }
    }

    if (this.pendingTransitionRect && stage) {
      this.runSharedEnterTransition(this.pendingTransitionRect, stage, item);
      this.pendingTransitionRect = null;
    }

    if (stage) this.bindStageGestures(stage, item);
  }

  applySingleTransform(item) {
    const stage = this.host?.querySelector('[data-media-stage]');
    const layer = this.host?.querySelector('[data-media-transform]');
    const img = this.host?.querySelector('[data-media-img]');
    if (!stage || !layer || !img) return;
    const rect = stage.getBoundingClientRect();
    const nat = this.naturalSizes.get(item.id) || { width: item.width || rect.width, height: item.height || rect.height };
    const t = computeMediaTransform({
      viewportWidth: rect.width,
      viewportHeight: rect.height,
      naturalWidth: nat.width,
      naturalHeight: nat.height,
      rotation: this.state.rotation,
      fitMode: this.state.fitMode,
      userScale: this.state.pixelRatioMode ? (1 / Math.max(0.05, computeMediaTransform({ viewportWidth: rect.width, viewportHeight: rect.height, naturalWidth: nat.width, naturalHeight: nat.height, rotation: this.state.rotation, fitMode: 'contain' }).fitScale)) : this.state.userScale,
      translateX: this.state.translateX,
      translateY: this.state.translateY
    });
    this.state.translateX = t.translateX;
    this.state.translateY = t.translateY;
    img.style.width = `${nat.width}px`;
    img.style.height = `${nat.height}px`;
    layer.style.transform = `translate3d(${t.translateX}px, ${t.translateY}px, 0) scale(${t.totalScale}) rotate(${t.rotation}deg)`;
    const counter = document.querySelector('[data-media-action="zoom-reset"]');
    if (counter) counter.textContent = this.state.pixelRatioMode ? '1:1' : `${Math.round(this.state.userScale * 100)}%`;
  }

  bindStageGestures(stage, item) {
    stage.addEventListener('wheel', event => {
      if (item.kind !== 'image') return;
      event.preventDefault();
      this.wakeCapsule();
      this.state.pixelRatioMode = false;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const prev = this.state.userScale;
      const next = Math.max(0.5, Math.min(4, prev * factor));
      const rect = stage.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const ratio = next / prev;
      this.state.translateX = (event.clientX - cx) * (1 - ratio) + this.state.translateX * ratio;
      this.state.translateY = (event.clientY - cy) * (1 - ratio) + this.state.translateY * ratio;
      this.state.userScale = next;
      this.applySingleTransform(item);
    }, { passive: false });

    stage.addEventListener('dblclick', () => {
      if (item.kind !== 'image') return;
      this.wakeCapsule();
      this.state.pixelRatioMode = false;
      if (this.state.userScale > 1.15) {
        this.state.userScale = 1;
        this.state.translateX = 0;
        this.state.translateY = 0;
      } else {
        this.state.userScale = 2;
      }
      this.applySingleTransform(item);
    });

    stage.addEventListener('pointerdown', event => {
      if (event.target.closest('video,iframe,button')) return;
      this.wakeCapsule();
      stage.setPointerCapture?.(event.pointerId);
      this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.activePointers.size === 1) {
        this.dragContext = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          baseTx: this.state.translateX,
          baseTy: this.state.translateY,
          moved: false
        };
      } else if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.pinchContext = {
          startDist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startScale: this.state.userScale
        };
      }
    });

    stage.addEventListener('pointermove', event => {
      if (!this.activePointers.has(event.pointerId)) return;
      this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.activePointers.size === 2 && this.pinchContext && item.kind === 'image') {
        const pts = [...this.activePointers.values()];
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        this.state.pixelRatioMode = false;
        this.state.userScale = Math.max(0.5, Math.min(4, this.pinchContext.startScale * (dist / this.pinchContext.startDist)));
        this.applySingleTransform(item);
        return;
      }
      if (this.dragContext && event.pointerId === this.dragContext.pointerId) {
        const dx = event.clientX - this.dragContext.startX;
        const dy = event.clientY - this.dragContext.startY;
        if (Math.hypot(dx, dy) > 6) this.dragContext.moved = true;
        if (item.kind === 'image' && (this.state.userScale > 1.02 || this.state.pixelRatioMode)) {
          this.state.translateX = this.dragContext.baseTx + dx;
          this.state.translateY = this.dragContext.baseTy + dy;
          this.applySingleTransform(item);
        }
      }
    });

    const endPointer = event => {
      this.activePointers.delete(event.pointerId);
      if (this.activePointers.size < 2) this.pinchContext = null;
      if (this.dragContext && event.pointerId === this.dragContext.pointerId) {
        const dx = event.clientX - this.dragContext.startX;
        const dy = event.clientY - this.dragContext.startY;
        const zoomed = this.state.userScale > 1.02 || this.state.pixelRatioMode;
        this.dragContext = null;
        if (!zoomed && Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          this.step(dx < 0 ? 1 : -1);
        }
      }
    };
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', endPointer);
  }

  runSharedEnterTransition(fromRect, stage, item) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const url = item.thumbUrl || item.url;
    if (!url || item.kind !== 'image') return;
    const ghost = document.createElement('div');
    ghost.className = 'dos-media-shared-ghost';
    ghost.style.left = `${fromRect.left}px`;
    ghost.style.top = `${fromRect.top}px`;
    ghost.style.width = `${fromRect.width}px`;
    ghost.style.height = `${fromRect.height}px`;
    ghost.style.clipPath = 'polygon(50% 0%, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%)';
    ghost.innerHTML = `<img src="${this.escapeHtml(url)}" alt="">`;
    document.body.append(ghost);
    const target = stage.getBoundingClientRect();
    const scaleX = Math.min(target.width * 0.72, 900) / Math.max(1, fromRect.width);
    const tx = target.left + target.width / 2 - (fromRect.left + fromRect.width / 2);
    const ty = target.top + target.height / 2 - (fromRect.top + fromRect.height / 2);
    requestAnimationFrame(() => {
      ghost.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scaleX})`;
      ghost.style.clipPath = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
      ghost.style.opacity = '0';
    });
    setTimeout(() => ghost.remove(), 360);
  }

  mountHoneycomb(items, activeItem) {
    const viewport = this.host.querySelector('[data-honeycomb-viewport]');
    const canvas = this.host.querySelector('[data-honeycomb-canvas]');
    if (!viewport || !canvas) return;
    this.hexNodes.clear();
    const radius = window.innerWidth < 768 ? 68 : 92;
    this.hexLayout = buildHoneycombLayout(items.length, radius, 14);
    const renderVisibleHexes = () => {
      const rect = viewport.getBoundingClientRect();
      const vw = rect.width || window.innerWidth;
      const vh = rect.height || window.innerHeight;
      const { offsetX, offsetY, scale } = this.state.honeycomb;
      const activeSet = new Set();

      for (let i = 0; i < items.length; i++) {
        const entry = items[i];
        const cell = this.hexLayout[i];
        const sx = vw / 2 + offsetX + cell.x * scale;
        const sy = vh / 2 + offsetY + cell.y * scale;
        const rPx = cell.radius * scale;
        if (sx + rPx * 1.4 < 0 || sx - rPx * 1.4 > vw || sy + rPx * 1.4 < 0 || sy - rPx * 1.4 > vh) continue;
        activeSet.add(entry.id);
        let node = this.hexNodes.get(entry.id);
        if (!node) {
          node = document.createElement('button');
          node.type = 'button';
          node.className = 'dos-hex-cell';
          node.dataset.mediaSelect = entry.id;
          node.dataset.selected = String(entry.id === activeItem.id);
          node.setAttribute('aria-label', entry.title);
          node.innerHTML = entry.thumbUrl
            ? `<img src="${this.escapeHtml(entry.thumbUrl)}" alt="" loading="lazy" decoding="async">`
            : `<span class="dos-hex-cell-fallback">${this.escapeHtml(entry.title)}</span>`;
          canvas.append(node);
          this.hexNodes.set(entry.id, node);
        }
        const focusScale = honeycombCellScale(sx, sy, vw, vh);
        const size = cell.radius * 2;
        node.style.width = `${size}px`;
        node.style.height = `${size}px`;
        node.style.marginLeft = `${-cell.radius}px`;
        node.style.marginTop = `${-cell.radius}px`;
        node.style.transform = `translate3d(${offsetX + cell.x * scale}px, ${offsetY + cell.y * scale}px, 0) scale(${scale * focusScale})`;
      }
      for (const [id, node] of this.hexNodes.entries()) {
        if (!activeSet.has(id)) {
          node.remove();
          this.hexNodes.delete(id);
        }
      }
      const zoomBtn = document.querySelector('[data-media-action="hex-center"]');
      if (zoomBtn) zoomBtn.textContent = `${Math.round(scale * 100)}%`;
    };

    renderVisibleHexes();

    let drag = null;
    let vx = 0, vy = 0, lastT = 0;
    const pointers = new Map();
    let pinch = null;

    viewport.addEventListener('pointerdown', event => {
      this.wakeCapsule();
      cancelAnimationFrame(this.inertiaFrame);
      viewport.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        drag = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          baseX: this.state.honeycomb.offsetX,
          baseY: this.state.honeycomb.offsetY,
          moved: false
        };
        lastT = performance.now();
        vx = 0; vy = 0;
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        pinch = {
          dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          scale: this.state.honeycomb.scale
        };
      }
    });

    viewport.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinch) {
        const pts = [...pointers.values()];
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const rect = viewport.getBoundingClientRect();
        const anchorX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const anchorY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const next = zoomCanvasAroundPoint({
          offsetX: this.state.honeycomb.offsetX,
          offsetY: this.state.honeycomb.offsetY,
          scale: this.state.honeycomb.scale,
          nextScale: pinch.scale * (dist / pinch.dist),
          anchorX,
          anchorY,
          centerX: rect.width / 2,
          centerY: rect.height / 2
        });
        this.state.honeycomb = next;
        renderVisibleHexes();
        return;
      }
      if (drag && event.pointerId === drag.id) {
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (Math.hypot(dx, dy) > 6) drag.moved = true;
        const now = performance.now();
        const dt = Math.max(8, now - lastT);
        vx = (event.clientX - drag.lastX) / dt * 16;
        vy = (event.clientY - drag.lastY) / dt * 16;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;
        lastT = now;
        this.state.honeycomb.offsetX = drag.baseX + dx;
        this.state.honeycomb.offsetY = drag.baseY + dy;
        renderVisibleHexes();
      }
    });

    const endHexPointer = event => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (drag && event.pointerId === drag.id) {
        const wasMoved = drag.moved;
        drag = null;
        if (wasMoved && Math.hypot(vx, vy) > 1.2) {
          const stepInertia = () => {
            vx *= 0.9;
            vy *= 0.9;
            this.state.honeycomb.offsetX += vx;
            this.state.honeycomb.offsetY += vy;
            renderVisibleHexes();
            if (Math.hypot(vx, vy) > 0.35) this.inertiaFrame = requestAnimationFrame(stepInertia);
          };
          this.inertiaFrame = requestAnimationFrame(stepInertia);
        }
      }
    };
    viewport.addEventListener('pointerup', endHexPointer);
    viewport.addEventListener('pointercancel', endHexPointer);

    viewport.addEventListener('wheel', event => {
      event.preventDefault();
      this.wakeCapsule();
      const rect = viewport.getBoundingClientRect();
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      this.state.honeycomb = zoomCanvasAroundPoint({
        offsetX: this.state.honeycomb.offsetX,
        offsetY: this.state.honeycomb.offsetY,
        scale: this.state.honeycomb.scale,
        nextScale: this.state.honeycomb.scale * factor,
        anchorX: event.clientX - rect.left,
        anchorY: event.clientY - rect.top,
        centerX: rect.width / 2,
        centerY: rect.height / 2
      });
      renderVisibleHexes();
    }, { passive: false });
  }

  handleAction(action, items, item) {
    if (action === 'prev') { this.step(-1); return; }
    if (action === 'next') { this.step(1); return; }
    if (action === 'retry') { this.state.errorId = ''; this.render(); return; }
    if (action === 'return-overview') {
      const target = this.state.returnView || 'grid';
      this.state.returnView = '';
      this.setView(target);
      return;
    }
    if (action === 'zoom-in' || action === 'zoom-out') {
      this.state.pixelRatioMode = false;
      this.state.userScale = Math.max(0.5, Math.min(4, this.state.userScale * (action === 'zoom-in' ? 1.25 : 0.8)));
      this.applySingleTransform(item);
      return;
    }
    if (action === 'zoom-reset') {
      this.resetTransform();
      this.applySingleTransform(item);
      return;
    }
    if (action === 'pixel-ratio') {
      this.state.pixelRatioMode = !this.state.pixelRatioMode;
      this.state.translateX = 0;
      this.state.translateY = 0;
      this.applySingleTransform(item);
      return;
    }
    if (action === 'rotate') {
      this.state.rotation = (this.state.rotation + 90) % 360;
      this.applySingleTransform(item);
      return;
    }
    if (action === 'fit-toggle') {
      this.state.fitMode = this.state.fitMode === 'cover' ? 'contain' : 'cover';
      this.state.userScale = 1;
      this.state.translateX = 0;
      this.state.translateY = 0;
      this.render();
      return;
    }
    if (action === 'hex-zoom-in' || action === 'hex-zoom-out') {
      this.state.honeycomb.scale = Math.max(0.35, Math.min(3, this.state.honeycomb.scale * (action === 'hex-zoom-in' ? 1.2 : 0.82)));
      this.render();
      return;
    }
    if (action === 'hex-center') {
      this.state.honeycomb = { offsetX: 0, offsetY: 0, scale: 1 };
      this.render();
      return;
    }
    if (action === 'filmstrip-toggle') {
      this.state.filmstripCollapsed = !this.state.filmstripCollapsed;
      this.render();
      return;
    }
    if (action === 'fullscreen') {
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void document.documentElement.requestFullscreen?.().catch(() => this.onStatus('浏览器未允许全屏；请在终端本地确认。', 'error', 3500));
      return;
    }
    if (action === 'hide-capsule') {
      this.state.capsuleHidden = true;
      this.syncCapsuleVisibility();
      return;
    }
    if (action === 'wake-capsule') {
      this.wakeCapsule();
    }
  }
}
