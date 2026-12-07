(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const buildAsset = path => {
    const version = document.querySelector('meta[name="classnote-build"]')?.content;
    return version ? `${path}?v=${encodeURIComponent(version)}` : path;
  };
  const markdown = window.createClassNoteMarkdown();
  const qrCodeReady = import('/vendor/qrcode-generator.mjs').then(module => {
    window.qrcode = module.default;
    renderInformationWidgets();
  }).catch(() => null);
  const defaults = {
    mode: 'standard', theme: 'dark', title_size: 58, body_size: 30, line_height: 1.7,
    library_visible: true, library_width: 23, show_brand: true, show_clock: true, hide_header_in_immersive: false,
    empty_strategy: 'latest', wake_on_publish: true,
    auto_page_turn: false, page_interval: 12,
    layout: 'standard', black_screen: false, frozen: false, auto_play: false, loop_playback: true, switch_interval: 30,
    desktop_clock_style: 'digital', desktop_clock_transition: 'fade', desktop_clock_transition_duration: .32,
    desktop_clock_hour12: false, desktop_clock_seconds: false,
    desktop_clock_date: true, desktop_clock_position: 'center', desktop_clock_size: 190,
    desktop_clock_color: '#F2F2F2', countdown_title: '', countdown_mode: 'duration',
    countdown_duration_seconds: 2700, countdown_target_at: '', countdown_end_at: '',
    countdown_remaining_seconds: 2700, countdown_status: 'idle', countdown_end_behavior: 'hold',
    timer_type: 'countdown', timer_title: '', timer_status: 'idle', timer_started_at: '',
    timer_elapsed_seconds: 0, timer_focus_seconds: 1500, timer_break_seconds: 300,
    timer_focus_cycles: 4, timer_cycle_index: 1, timer_phase: 'focus',
    information_layout: 'main-aside', information_dynamic_mode:'smart', information_priority_profile:'balanced',
    information_clock: true, information_today: true, information_latest: true, information_show_courses:true,
    information_show_tasks:true, information_show_announcements:true, information_show_events:true,
    time_zone: 'Asia/Shanghai', local_controls_enabled: true,
    image_zoom_enabled: true, image_double_tap_zoom: true, image_zoom_max: 3, image_default_fit: 'contain',
    whiteboard_smoothing: 'standard', whiteboard_stylus_priority: false, whiteboard_finger_writing: true,
    toolbar_auto_hide_seconds: 4, toolbar_fixed_visible: false
  };
  const card = $('#note-card');
  const pageRoot = $('#note-pages');
  const noteHeading = $('#note-heading');
  const noteTitle = $('#note-title');
  const historyList = $('#history-list');
  const historyPanel = $('#history-panel');
  const displayNotice = $('#display-connection');
  const noticeText = $('#connection-message');
  const pageControls = $('#page-controls');
  let settings = { ...defaults };
  let stateRevision = -1;
  let controlRevision = -1;
  let displaySystemRevision = 0;
  let forceClassicRecovery = new URLSearchParams(location.search).get('recover') === 'classic';
  let source = 'history';
  let entries = [];
  let allEntries = [];
  let courses = [];
  let weekCourses = [];
  let tasks = [];
  let stateClassName = '';
  let informationLayout = null;
  let previewLayoutOverride = null;
  let weatherData = null;
  let announcementCache = null;
  let informationRenderFingerprint = '';
  let informationHistoryEntryId = null;
  let informationHistoryNextAt = 0;
  let displayStateLoadFailed = false;
  let hasLoadedDisplayState = false;
  let whiteboardDocument = { strokes: [], redo: [] };
  // The display's own board is private to this browser. Remote strokes live in a
  // separate server-backed document and are rendered as an independent layer.
  let remoteWhiteboardDocument = { strokes: [], redo: [] };
  let whiteboardRevision = -1;
  let remoteWhiteboardRevision = -1;
  let whiteboardLocalActive = false;
  let mediaQueue = [];
  let mediaIndex = 0;
  let mediaPlaybackMode = 'loop';
  let mediaQueueFingerprint = '';
  let mediaRenderedKey = '';
  let mediaRotateTimer = 0;
  let mediaImageGeneration = 0;
  let mediaImageSlot = -1;
  let mediaPendingKey = '';
  let mediaImageFailedIdentity = '';
  let mediaImageFailedUrl = '';
  let mediaImageAutoRetryIdentity = '';
  const mediaImageLoads = new WeakMap();
  let mediaUserPaused = false;
  let mediaPauseRequestUntil = 0;
  let mediaWasActive = false;
  let mediaPlaybackErrorRetries = 0;
  let mediaLoadingTimer = 0;
  let mediaRestoreRequestedFor = '';
  const clockParticleStates = new WeakMap();
  const clockCanvasValues = new WeakMap();
  const imageZoom = { element: null, scale: 1, x: 0, y: 0, base: null, pointers: new Map(), gesture: null, lastTap: null };
  const whiteboardViewport = { scale: 1, x: 0, y: 0, base: null, pointers: new Map(), gesture: null };
  let whiteboardResizeObserver = null;
  let displayWhiteboardDrawing = null;
  let activeLocalPanelAnchor = null;
  let activeWhiteboardPanelAnchor = null;
  let activeLocalPanelName = '';
  let annotationDrawing = null;
  let annotationModeActive = false;
  let annotationResumeAuto = false;
  let localModeRestore = null;
  let localModeRestorePending = null;
  let localModeRestoreSyncBusy = false;
  let localModeOverrideMode = '';
  let activeAnnouncementFingerprint = '';
  let announcementReminderTimer = 0;
  let announcementDurationTimer = 0;
  let selectedId = null;
  let followsLatest = true;
  let selectedPage = 1;
  let pages = [];
  let selectedBlocks = [];
  let renderedContentFingerprint = '';
  let pendingContentFingerprint = '';
  let selectedRenderGeneration = 0;
  let paginationSizeFingerprint = '';
  let localModeOverride = false;
  let pollTimer = 0;
  let pollBusy = false;
  let displayModeAnimation = null;
  let countdownTimer = 0;
  let lastDesktopClockMinute = '';
  let desktopWallpaperFingerprint = '';
  let desktopWallpaperGeneration = 0;
  const desktopWallpaperObjectUrls = new Map();
  const desktopWallpaperLoads = new Map();
  let desktopWallpaperActiveIndex = 0;
  let desktopWallpaperCarouselTimer = 0;
  let desktopWallpaperCarouselFingerprint = '';
  let desktopWallpaperCarouselIndex = 0;
  let desktopWallpaperPayload = null;
  let desktopWidgetFingerprint = '';
  let heartbeatWorker = null;
  let heartbeatFallbackTimer = 0;
  let heartbeatFallbackBusy = false;
  let latestHeartbeatPayload = null;
  let spotlightDrag = null;
  let magnifierSource = null;
  let magnifierScale = 1.8;
  let lastRenderedMode = '';
  let terminalPairingCode = '';
  let terminalPairingExpiry = '';
  let terminalPairingTimer = 0;
  const displayStartedAt = Date.now();
  let autoDisplayTimer = 0;
  let autoDisplayTicker = 0;
  let autoDisplayDeadline = 0;
  let autoDisplayTaskKey = '';
  let autoDisplayPaused = false;
  let autoDisplayPausedRemaining = 0;
  let layoutTimer = 0;
  const terminalKind = new URLSearchParams(location.search).get('preview') === '1' ? 'preview' : 'screen';
  document.body.classList.toggle('is-preview',terminalKind==='preview');
  let terminalId = readOrCreateTerminalId();
  let terminalToken = readOrCreateTerminalToken();
  const localModeRestorePendingKey = `classnote.local-mode.pending.${terminalId}`;
  try { localModeRestorePending = JSON.parse(localStorage.getItem(localModeRestorePendingKey) || 'null'); } catch {}
  const brushProfileKey=`classnote.whiteboard.brushes.${terminalId}`;
  const activeBrushKey=`classnote.whiteboard.active-brush.${terminalId}`;
  const brushProfiles={pen:{color:'#24262B',width:4,opacity:100},ballpoint:{color:'#D76A68',width:4,opacity:100},pencil:{color:'#24262B',width:3,opacity:100},marker:{color:'#E6C354',width:12,opacity:100},brush:{color:'#5E8BC5',width:7,opacity:100},eraser:{color:'#FFFFFF',width:18,opacity:100}};
  try{const stored=JSON.parse(localStorage.getItem(brushProfileKey)||'{}');for(const [tool,profile] of Object.entries(stored))if(brushProfiles[tool]&&profile&&typeof profile==='object')brushProfiles[tool]={...brushProfiles[tool],...profile,opacity:Math.max(20,Math.min(100,Number(profile.opacity)||100))};}catch{}
  let lastDrawingBrushTool='ballpoint';
  try{const saved=localStorage.getItem(activeBrushKey);if(['pen','ballpoint','pencil','marker','brush'].includes(saved))lastDrawingBrushTool=saved;}catch{}
  let brushPressTimer=0,brushLongPressTriggered=false;
  let lastHeadFingerprint = '';

  function readOrCreateTerminalId() {
    try {
      const existing = localStorage.getItem('classnote.display.terminal');
      if (existing && /^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
      const generated = crypto.randomUUID().replaceAll('-', '_');
      localStorage.setItem('classnote.display.terminal', generated);
      return generated;
    } catch { return `${Date.now()}_${Math.random().toString(36).slice(2)}`; }
  }
  function readOrCreateTerminalToken() {
    try {
      const existing = localStorage.getItem('classnote.display.credential');
      if (existing && /^[A-Za-z0-9_-]{40,64}$/.test(existing)) return existing;
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
      const token = btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/g,'');
      localStorage.setItem('classnote.display.credential', token);
      return token;
    } catch { return randomFallbackToken(); }
  }
  function randomFallbackToken() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return [...bytes].map(value => value.toString(16).padStart(2,'0')).join('');
  }
  function readCache() {
    try { return JSON.parse(localStorage.getItem('classnote.display.cache.v1') || 'null'); } catch { return null; }
  }
  function saveCache(value) {
    try { localStorage.setItem('classnote.display.cache.v1', JSON.stringify(value)); } catch {}
  }
  // Inline Markdown media hydration and the standalone media queue have separate
  // lifecycles. Keep them named separately so a queue poll cannot replace note media.
  function hydrateInlineMedia(container) {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video');
      video.controls = true; video.preload = 'metadata'; video.src = href;
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for(const link of container.querySelectorAll('a[href]')){const href=link.getAttribute('href')||'';if(!/^\/api\/media\/pdf\/[A-Za-z0-9_-]{20,80}$/.test(href))continue;const frame=document.createElement('iframe');frame.src=href;frame.title=link.textContent||'PDF 课件';frame.loading='lazy';frame.className='display-markdown-pdf';link.replaceWith(frame);}
    for (const image of container.querySelectorAll('img')) {
      image.loading = 'eager';
      image.decoding = 'async';
      image.dataset.classnoteMedia = 'inline';
      image.addEventListener('load', schedulePagination, { once: true });
    }
  }
  function mediaIdentity(item) {
    if (!item) return '';
    const resource = item.media_id || item.id || item.resource_id || canonicalMediaUrl(item.url);
    return `${item.kind || 'media'}:${resource}:${item.version || item.etag || item.updated_at || ''}`;
  }
  function canonicalMediaUrl(value) {
    try { const url = new URL(String(value || ''), location.href); return `${url.origin}${url.pathname}`; }
    catch { return String(value || '').split(/[?#]/, 1)[0]; }
  }
  function hydrateDisplayIcons(root = document) {
    for (const placeholder of root.querySelectorAll('[data-lucide]')) {
      const name = placeholder.dataset.lucide;
      if (!/^[a-z0-9-]+$/.test(name)) continue;
      const image = document.createElement('img');
      image.className = 'ui-icon'; image.src = `/assets/icons/${name}.svg`; image.alt = '';
      image.setAttribute('aria-hidden', 'true'); image.decoding = 'async';
      placeholder.replaceWith(image);
    }
  }
  function updateMediaQueue(nextValue, modeValue = '') {
    const next = Array.isArray(nextValue) ? nextValue : [];
    const oldIdentity = mediaIdentity(mediaQueue[mediaIndex]);
    const nextMode = ['manual','sequence','loop','single-loop','shuffle','stop','restore'].includes(modeValue) ? modeValue : next[0]?.playback_mode || 'loop';
    const fingerprint = JSON.stringify([nextMode,next.map(item => [mediaIdentity(item), item.fit || 'contain', Number(item.duration_seconds) || 12,Number(item.start_page)||1,Number(item.start_at_seconds)||0,item.pdf_auto_page_seconds||null,item.video_end_behavior||'next',item.return_mode||''])]);
    mediaQueue = next;
    mediaPlaybackMode = nextMode;
    if (fingerprint === mediaQueueFingerprint) return false;
    mediaQueueFingerprint = fingerprint;
    mediaRestoreRequestedFor = '';
    const preservedIndex = oldIdentity ? next.findIndex(item => mediaIdentity(item) === oldIdentity) : -1;
    mediaIndex = preservedIndex >= 0 ? preservedIndex : 0;
    return true;
  }
  function contentFingerprint(entry) {
    if (!entry) return '';
    const content = String(entry.content || '');
    let hash = 2166136261;
    for (let index = 0; index < content.length; index += 1) {
      hash ^= content.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `${entry.id}:${content.length}:${hash >>> 0}`;
  }
  async function waitForInlineImages(container) {
    const images = [...container.querySelectorAll('img')];
    await Promise.all(images.map(async image => {
      try {
        if (!image.complete) {
          await Promise.race([
            new Promise(resolve => {
              image.addEventListener('load', resolve, { once: true });
              image.addEventListener('error', resolve, { once: true });
            }),
            new Promise(resolve => window.setTimeout(resolve, 8000))
          ]);
        }
        if (image.naturalWidth > 0 && typeof image.decode === 'function') await image.decode().catch(() => {});
      } catch {}
    }));
  }
  const dateParts = date => String(date || '').slice(0, 10).split('-');
  const formatDate = date => {
    const [year, month, day] = dateParts(date);
    return year && month && day ? `${year}.${month}.${day}` : '';
  };
  const localDay = () => {
    const values = new Intl.DateTimeFormat('en-CA', { timeZone: settings.time_zone || 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const date = Object.fromEntries(values.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
    return `${date.year}-${date.month}-${date.day}`;
  };
  function displayRequestHeaders(extra = {}) {
    const requestHeaders = { Accept: 'application/json', ...extra };
    if (terminalKind === 'preview') {
      const previewParams = new URLSearchParams(location.search);
      const previewClassId = previewParams.get('class_id');
      if (previewClassId) requestHeaders['X-ClassNote-Preview-Class'] = previewClassId;
      const previewTerminalId = previewParams.get('terminal_id');
      if (previewTerminalId) requestHeaders['X-ClassNote-Preview-Terminal'] = previewTerminalId;
    } else {
      requestHeaders['X-ClassNote-Terminal'] = terminalId;
      requestHeaders['X-ClassNote-Terminal-Token'] = terminalToken;
    }
    return requestHeaders;
  }
  function getJSON(url, options = {}) {
    const requestHeaders = displayRequestHeaders(options.headers || {});
    return fetch(url, { ...options, headers: requestHeaders, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12000) })
      .then(async response => {
        const result = await response.json();
        if (!response.ok || result.success !== true) {
          const cause = new Error(result.message || `请求失败 (${response.status})`);
          cause.status = response.status; cause.data = result.data || null; throw cause;
        }
        return result.data;
      });
  }
  function setPairingNotice(visible) {
    const panel = $('#terminal-pairing');
    if (panel) panel.hidden = !visible || terminalKind === 'preview';
    document.body.classList.toggle('is-pairing-required', Boolean(visible) && terminalKind !== 'preview');
  }
  function renderPairingCode() {
    const code = $('#terminal-pairing-code');
    const expires = $('#terminal-pairing-expires');
    if (code) code.textContent = terminalPairingCode || '—';
    if (expires) {
      const seconds = Math.max(0, Math.ceil((Date.parse(terminalPairingExpiry) - Date.now()) / 1000));
      expires.textContent = seconds ? `有效期 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}` : '配对码已过期，正在更新';
    }
  }
  async function issueTerminalPairingCode() {
    const result = await getJSON('/api/display/pairing-code', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ terminal_id: terminalId, terminal_token: terminalToken, terminal_name: 'ClassNote 教室大屏' })
    });
    if (result.paired) {
      setPairingNotice(false); terminalPairingCode = ''; window.clearInterval(terminalPairingTimer); terminalPairingTimer = 0;
      return true;
    }
    terminalPairingCode = result.code || ''; terminalPairingExpiry = result.expires_at || '';
    renderPairingCode(); setPairingNotice(true);
    return false;
  }
  async function pollTerminalPairing() {
    if (!terminalPairingCode || terminalKind === 'preview') return;
    try {
      const result = await getJSON('/api/display/pairing-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ terminal_id: terminalId, code: terminalPairingCode }) });
      if (result.paired) {
        terminalPairingCode = ''; window.clearInterval(terminalPairingTimer); terminalPairingTimer = 0;
        setPairingNotice(false); startTerminalHeartbeat(); void refresh(); return;
      }
      if (result.expired || Date.parse(terminalPairingExpiry) <= Date.now()) await issueTerminalPairingCode();
    } catch {}
    renderPairingCode();
  }
  async function startTerminalPairing() {
    if (terminalKind === 'preview') return;
    try {
      const paired = await issueTerminalPairingCode();
      if (!paired && !terminalPairingTimer) terminalPairingTimer = window.setInterval(pollTerminalPairing, 4000);
    } catch {
      setPairingNotice(true);
      const code = $('#terminal-pairing-code'); if (code) code.textContent = '连接服务后生成';
      window.setTimeout(() => { if (!terminalPairingCode) void startTerminalPairing(); }, 8000);
    }
  }
  function setConnection(connected, message = '') {
    document.body.classList.toggle('is-connected', connected);
    displayNotice.classList.toggle('is-error', !connected);
    displayNotice.hidden = connected;
    noticeText.textContent = message || (connected ? '' : '连接中断，正在重连');
  }
  function applyTheme() {
    const theme = settings.theme === 'system'
      ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : settings.theme;
    document.body.dataset.theme = theme;
    // The display style is independent of the active presentation mode. Older
    // settings do not contain this key, so they remain on the classic design.
    document.body.dataset.displayStyle = settings.display_style === 'apple' ? 'apple' : 'classic';
  }
  async function applyDesktopWallpaper(wallpaper) {
    if (!wallpaper || typeof wallpaper.wallpaper_id !== 'string') return;
    const id = wallpaper.wallpaper_id;
    const config = wallpaper.settings && typeof wallpaper.settings === 'object' ? wallpaper.settings : {};
    const wallpaperId = /^custom:[A-Za-z0-9_-]{20,80}$/.test(id) ? id.slice(7) : '';
    const fit = config.fit === 'contain' ? 'contain' : 'cover';
    const focusX = Math.max(0,Math.min(100,Number(config.focus_x ?? 50)));
    const focusY = Math.max(0,Math.min(100,Number(config.focus_y ?? 50)));
    const overlay = Math.max(0,Math.min(.8,Number(config.overlay ?? 0)));
    const brightness = Math.max(0,Math.min(1,Number(config.brightness ?? 1)));
    const blur = Math.max(0,Math.min(24,Number(config.blur ?? 0)));
    const scale = Math.max(100,Math.min(300,Number(config.scale ?? 100)));
    const background = /^#[0-9a-fA-F]{6}$/.test(settings.desktop_clock_background || '') ? settings.desktop_clock_background : '#050608';
    const fingerprint = `${id}:${fit}:${focusX}:${focusY}:${overlay}:${brightness}:${blur}:${scale}:${config.overlay_color || '#000000'}:${background}`;
    const container = $('#desktop-clock-wallpaper');
    const images = [$('#desktop-clock-wallpaper-a'),$('#desktop-clock-wallpaper-b')];
    if (!container || images.some(image => !image)) return;
    container.style.backgroundColor = background;
    container.style.setProperty('--wallpaper-overlay-color', /^#[0-9a-fA-F]{6}$/.test(config.overlay_color || '') ? config.overlay_color : '#000000');
    container.style.setProperty('--wallpaper-overlay', String(overlay));
    container.style.setProperty('--wallpaper-brightness', String(brightness));
    container.style.setProperty('--wallpaper-blur', `${blur}px`);
    images.forEach(image => { image.style.objectFit = fit; image.style.objectPosition = `${focusX}% ${focusY}%`; image.style.transformOrigin = `${focusX}% ${focusY}%`; });
    if (!wallpaperId) {
      if (fingerprint !== desktopWallpaperFingerprint) {
        images[desktopWallpaperActiveIndex]?.classList.remove('is-active');
        desktopWallpaperFingerprint = fingerprint;
      }
      return;
    }
    if (fingerprint === desktopWallpaperFingerprint) return;
    const generation = ++desktopWallpaperGeneration;
    const nextIndex = 1 - desktopWallpaperActiveIndex;
    const next = images[nextIndex];
    const first = images[desktopWallpaperActiveIndex];
    try {
      const sourceUrl = await loadDesktopWallpaperObjectUrl(wallpaperId);
      if (generation !== desktopWallpaperGeneration) return;
      const preloader = new Image(); preloader.src = sourceUrl;
      if (typeof preloader.decode === 'function') await preloader.decode();
      else if (!preloader.complete) await new Promise((resolve,reject) => { preloader.onload=resolve; preloader.onerror=reject; });
      if (generation !== desktopWallpaperGeneration) return;
      next.src = sourceUrl;
      if (typeof next.decode === 'function') await next.decode();
      else if (!next.complete) await new Promise((resolve,reject) => { next.onload=resolve; next.onerror=reject; });
      if (generation !== desktopWallpaperGeneration) return;
      next.style.filter = `brightness(${brightness}) blur(${blur}px)`;
      next.style.transform = `scale(${scale / 100})`;
      if (config.transition === 'cut') { next.style.transition = 'none'; if (first) first.style.transition = 'none'; }
      next.classList.add('is-active'); first?.classList.remove('is-active');
      if (config.transition === 'cut') requestAnimationFrame(() => { next.style.transition = ''; if (first) first.style.transition = ''; });
      desktopWallpaperActiveIndex = nextIndex;
      desktopWallpaperFingerprint = fingerprint;
    } catch {
      // Keep the last valid wallpaper visible if the newly selected resource fails.
    }
  }
  function syncDesktopWallpaper(wallpaper) {
    const config = wallpaper?.settings && typeof wallpaper.settings === 'object' ? wallpaper.settings : {};
    const rawCarousel = Array.isArray(config.carousel) ? config.carousel.filter(id => /^custom:[A-Za-z0-9_-]{20,80}$/.test(id)) : [];
    const carousel = [...new Set(rawCarousel)];
    if (wallpaper?.wallpaper_id && !carousel.includes(wallpaper.wallpaper_id)) carousel.unshift(wallpaper.wallpaper_id);
    const running = settings.mode === 'desktop_clock' && carousel.length > 1;
    if (!running) {
      window.clearInterval(desktopWallpaperCarouselTimer); desktopWallpaperCarouselTimer = 0;
      desktopWallpaperCarouselFingerprint = '';
      desktopWallpaperPayload = wallpaper;
      void applyDesktopWallpaper(wallpaper);
      return;
    }
    const fingerprint = `${carousel.join('|')}:${Number(config.interval_seconds)||60}:${config.transition||'fade'}:${config.fit||'cover'}:${config.focus_x}:${config.focus_y}:${config.scale}:${config.brightness}:${config.blur}:${config.overlay}:${config.overlay_color}:${settings.desktop_clock_background}`;
    desktopWallpaperPayload = wallpaper;
    if (fingerprint !== desktopWallpaperCarouselFingerprint) {
      window.clearInterval(desktopWallpaperCarouselTimer);
      desktopWallpaperCarouselFingerprint = fingerprint;
      const current = wallpaper.wallpaper_id;
      const currentIndex = carousel.indexOf(current);
      desktopWallpaperCarouselIndex = currentIndex >= 0 ? currentIndex : 0;
      void applyDesktopWallpaper({ ...wallpaper, wallpaper_id: carousel[desktopWallpaperCarouselIndex] });
      desktopWallpaperCarouselTimer = window.setInterval(() => {
        if (document.visibilityState === 'hidden' || settings.mode !== 'desktop_clock') return;
        desktopWallpaperCarouselIndex = (desktopWallpaperCarouselIndex + 1) % carousel.length;
        void applyDesktopWallpaper({ ...desktopWallpaperPayload, wallpaper_id: carousel[desktopWallpaperCarouselIndex] });
      }, Math.max(15,Number(config.interval_seconds)||60) * 1000);
    } else {
      // Refresh non-identity settings without restarting the carousel clock.
      const currentId = carousel[desktopWallpaperCarouselIndex] || wallpaper.wallpaper_id;
      void applyDesktopWallpaper({ ...wallpaper, wallpaper_id: currentId });
    }
  }
  function displayScreenFor(mode) {
    if (mode === 'standard' || mode === 'immersive') return $('#display-layout');
    return ({ desktop_clock: $('#desktop-clock-screen'), countdown: $('#countdown-screen'), information: $('#information-screen'), media: $('#media-screen'), whiteboard: $('#whiteboard-screen') })[mode] || $('#display-layout');
  }
  let displayTransitionEpoch = 0;
  let displayTransitionFinished = Promise.resolve();
  function applySettings() {
    const oldStyle = document.body.dataset.displayStyle || '';
    const oldMode = lastRenderedMode || document.body.dataset.displayMode || 'standard';
    const requestedMode = terminalKind === 'preview' && previewLayoutOverride ? 'information' : localModeOverride ? (localModeOverrideMode || 'standard') : settings.mode;
    const nextMode = requestedMode === 'standby' ? 'desktop_clock' : requestedMode;
    const styleChanged = Boolean(oldStyle && oldStyle !== (settings.display_style === 'apple' ? 'apple' : 'classic'));
    const modeChanged = Boolean(lastRenderedMode && oldMode !== nextMode);
    const profile = settings.display_motion_profile || 'adaptive';
    const motionAvailable = window.ClassNoteDisplayMotion && profile !== 'off' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const effect = window.ClassNoteDisplayMotion?.effectId(settings.display_transition_effect || 'spatial-reflow') || 'spatial-reflow';
    const duration = Math.max(.25, Math.min(1.8, Number(settings.display_transition_duration) || 1.1));
    const constrained = profile === 'performance' || profile === 'adaptive' && (Number(navigator.hardwareConcurrency || 4) <= 2 || Number(navigator.deviceMemory || 4) <= 2);
    const effectiveDuration = constrained ? Math.min(.45, duration) : duration;
    const transitionDirection = styleChanged && settings.display_style !== 'apple' ? 'reverse' : 'forward';
    const previousScreen = displayScreenFor(oldMode);
    const before = window.ClassNoteDisplayMotion?.capture(styleChanged ? document.body : (previousScreen || document.body));
    if ((styleChanged || modeChanged) && motionAvailable && typeof document.startViewTransition === 'function') {
      const epoch = ++displayTransitionEpoch;
      document.documentElement.dataset.displayTransitionEffect = effect;
      document.documentElement.dataset.displayTransitionDirection = transitionDirection;
      document.documentElement.dataset.displayTransitionPerformance = constrained ? 'constrained' : 'full';
      document.documentElement.style.setProperty('--display-transition-duration', `${effectiveDuration * 1000}ms`);
      try {
        const transition = document.startViewTransition(() => applySettingsNow(true));
        displayTransitionFinished = transition.finished.then(() => {
          window.ClassNoteDisplayMotion?.report({effect,status:constrained?'degraded':'finished',duration,effectiveDuration,profile,mode:nextMode,style:settings.display_style,...(constrained?{degradation:'reduced detail for performance profile'}:{})});
        }).catch(error => {
          window.ClassNoteDisplayMotion?.report({effect,status:'cancelled',duration,profile,mode:nextMode,style:settings.display_style,reason:error?.message||'transition cancelled'});
        }).finally(() => {
          if (displayTransitionEpoch === epoch) delete document.documentElement.dataset.displayTransitionEffect;
          if (displayTransitionEpoch === epoch) delete document.documentElement.dataset.displayTransitionDirection;
          if (displayTransitionEpoch === epoch) delete document.documentElement.dataset.displayTransitionPerformance;
          if (displayTransitionEpoch === epoch) document.documentElement.style.removeProperty('--display-transition-duration');
        });
        return;
      } catch {
        delete document.documentElement.dataset.displayTransitionEffect;
        delete document.documentElement.dataset.displayTransitionDirection;
        delete document.documentElement.dataset.displayTransitionPerformance;
        document.documentElement.style.removeProperty('--display-transition-duration');
      }
    }
    applySettingsNow(true);
    if ((styleChanged || modeChanged) && motionAvailable) {
      const nextScreen = displayScreenFor(nextMode);
      if (modeChanged && previousScreen !== nextScreen) {
        displayTransitionFinished = window.ClassNoteDisplayMotion.playBetween(previousScreen, nextScreen, effect, duration, { before, direction: 1, performance: profile });
      } else {
        displayTransitionFinished = window.ClassNoteDisplayMotion.play(document.body, effect, duration, { before, direction: 1, performance: profile });
      }
    } else if (styleChanged || modeChanged) {
      window.ClassNoteDisplayMotion?.report({effect,status:profile==='off'?'disabled':window.matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced-motion':'fallback',duration,profile,mode:nextMode,style:settings.display_style});
    }
  }
  if (terminalKind === 'preview') {
    let previewBaseStyle = '';
    window.ClassNoteDisplayMotionDemo = Object.freeze({
      async prepare(style, motionProfile = 'enhanced') {
        const next=style==='apple'?'apple':'classic';
        const acceptedProfile=['adaptive','cinematic','balanced','performance','off'].includes(motionProfile)?motionProfile:'enhanced';
        settings={...settings,display_style:next,display_motion_profile:acceptedProfile};
        applySettingsNow();
        await document.fonts?.ready;
        await Promise.all([...document.images].filter(image=>!image.complete).map(image=>new Promise(resolve=>{image.addEventListener('load',resolve,{once:true});image.addEventListener('error',resolve,{once:true});})));
        return {style:document.body.dataset.displayStyle};
      },
      async play(effect, duration = 1.1, direction = 'toggle') {
        previewBaseStyle ||= settings.display_style === 'apple' ? 'apple' : 'classic';
        const current = document.body.dataset.displayStyle === 'apple' ? 'apple' : 'classic';
        const from = direction === 'classic-to-apple' ? 'classic' : direction === 'apple-to-classic' ? 'apple' : current;
        const next = direction === 'classic-to-apple' ? 'apple' : direction === 'apple-to-classic' ? 'classic' : current === 'apple' ? 'classic' : 'apple';
        if(current!==from){settings={...settings,display_style:from};applySettingsNow();await document.fonts?.ready;}
        settings = { ...settings, display_style: next, display_transition_effect: effect, display_transition_duration: Number(duration) || 1.1 };
        document.documentElement.dataset.displayTransitionDirection = next === 'apple' ? 'forward' : 'reverse';
        applySettings();
        await displayTransitionFinished;
        return { from, to: next, effect: window.ClassNoteDisplayMotion.effectId(effect), style: document.body.dataset.displayStyle, result: window.ClassNoteDisplayMotion.lastResult() };
      },
      currentStyle() { return document.body.dataset.displayStyle === 'apple' ? 'apple' : 'classic'; },
      async reset() {
        if (!previewBaseStyle || document.body.dataset.displayStyle === previewBaseStyle) return;
        settings = { ...settings, display_style: previewBaseStyle };
        applySettingsNow();
      }
    });
  }
  function applySettingsNow() {
    applyTheme();
    if(!settings.image_zoom_enabled)resetImageZoom();else if(imageZoom.element)paintImageZoom();
    document.body.classList.toggle('is-black-screen', Boolean(settings.black_screen));
    document.body.classList.toggle('is-frozen', Boolean(settings.frozen));
    document.body.classList.toggle('local-controls-locked', !settings.local_controls_enabled);
    document.body.classList.toggle('controls-pinned', Boolean(settings.toolbar_fixed_visible));
    if(settings.toolbar_fixed_visible){window.clearTimeout(controlsIdleTimer);document.body.classList.add('controls-awake');}
    const localLock=$('#display-local-lock');if(localLock)localLock.hidden=Boolean(settings.local_controls_enabled);
    if(!settings.local_controls_enabled){setToolsPanel(false);$('#display-local-library').hidden=true;setAnnotationMode(false);setSpotlight(false);setMagnifier(false);}
    document.body.style.setProperty('--history-width', `${settings.library_width}vw`);
    document.body.style.setProperty('--body-leading', String(settings.line_height));
    const titleScale = Math.max(40, Math.min(88, Number(settings.title_size) || defaults.title_size));
    const bodyScale = Math.max(20, Math.min(54, Number(settings.body_size) || defaults.body_size));
    document.body.style.setProperty('--title-size-responsive', `min(${(titleScale / 1920 * 100).toFixed(3)}vw, ${(titleScale / 1080 * 100).toFixed(3)}vh)`);
    document.body.style.setProperty('--body-size-responsive', `min(${(bodyScale / 1920 * 100).toFixed(3)}vw, ${(bodyScale / 1080 * 100).toFixed(3)}vh)`);
    document.body.style.setProperty('--desktop-clock-color', settings.desktop_clock_color);
    document.body.style.setProperty('--desktop-clock-size', `${settings.desktop_clock_size}px`);
    void installDisplayClockFont(settings.desktop_clock_font === 'custom' ? settings.desktop_clock_custom_font_id : '');
    const mode = terminalKind==='preview'&&previewLayoutOverride ? 'information' : localModeOverride ? (localModeOverrideMode || 'standard') : settings.mode;
    const modeChanged = applyPresentationMode(mode);
    refreshAutoDisplay();
    schedulePagination();
    updateClock();
  }
  function applyPresentationMode(mode) {
    const allowed = ['standard', 'immersive', 'desktop_clock', 'countdown', 'information', 'media', 'whiteboard'];
    const activeMode = mode === 'standby' ? 'desktop_clock' : allowed.includes(mode) ? mode : 'standard';
    const previousMode=lastRenderedMode;
    const modeChanged=Boolean(previousMode&&previousMode!==activeMode);
    if(lastRenderedMode&&lastRenderedMode!==activeMode){
      if(displayWhiteboardDrawing)finishWhiteboardPointer({pointerId:displayWhiteboardDrawing.pointerId});
      if(annotationDrawing)finishAnnotationPointer({pointerId:annotationDrawing.pointerId});
      if(annotationModeActive)setAnnotationMode(false);
      setSpotlight(false);setMagnifier(false);resetImageZoom();
    }
    if(lastRenderedMode==='whiteboard'&&activeMode!=='whiteboard'){
      void setWhiteboardLocalOwnership(false);
      resetWhiteboardViewport();
      closeWhiteboardPopovers();hideEraserCursor();
      whiteboardResizeObserver?.disconnect();whiteboardResizeObserver=null;
      for(const canvas of [$('#display-whiteboard-canvas'),$('#display-whiteboard-remote-canvas'),$('#display-whiteboard-live-canvas')])if(canvas){canvas.width=1;canvas.height=1;}
    }
    if(activeMode==='whiteboard'&&lastRenderedMode!=='whiteboard'){window.clearTimeout(controlsIdleTimer);document.body.classList.remove('controls-awake');setToolsPanel(false);}
    lastRenderedMode=activeMode;
    document.body.dataset.displayMode = activeMode;
    renderAnnouncement(announcementCache);
    document.body.classList.toggle('is-whiteboard-mode', activeMode === 'whiteboard');
    document.body.dataset.displayLayout = settings.layout || 'standard';
    document.body.dataset.layout = settings.layout || 'standard';
    document.body.classList.toggle('is-immersive', activeMode === 'immersive');
    const showHeader = (settings.show_brand || settings.show_clock) && !(activeMode === 'immersive' && settings.hide_header_in_immersive);
    document.body.classList.toggle('hide-header', !showHeader);
    $('#display-brand').hidden = !settings.show_brand;
    $('#display-clock').hidden = !settings.show_clock;
    historyPanel.hidden = !settings.library_visible || activeMode !== 'standard' || settings.layout === 'full';
    $('#desktop-clock-screen').hidden = activeMode !== 'desktop_clock';
    $('#countdown-screen').hidden = activeMode !== 'countdown';
    $('#information-screen').hidden = activeMode !== 'information';
    $('#media-screen').hidden = activeMode !== 'media';
    $('#whiteboard-screen').hidden = activeMode !== 'whiteboard';
    $('#desktop-clock-group').dataset.clockStyle = settings.desktop_clock_style;
    $('#desktop-clock-group').dataset.position = settings.desktop_clock_position;
    $('#desktop-clock-group').dataset.date = String(settings.desktop_clock_date);
    $('#information-content').dataset.layout = settings.information_layout;
    updateInformationView();
    renderMedia();
    renderDesktopClockWidgets();
    if(activeMode==='whiteboard')drawWhiteboard();
    const timerVisible=activeMode==='countdown'||settings.timer_display_mode==='floating'&&['running','paused'].includes(settings.timer_status);
    if(timerVisible&&!countdownTimer)startCountdownTicker();else if(!timerVisible){window.clearInterval(countdownTimer);countdownTimer=0;}
    return modeChanged;
  }
  function animateDisplayMode(mode,previousMode=mode,styleChange=false){
    displayModeAnimation?.cancel();displayModeAnimation=null;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden)return;
    // The whiteboard is an opaque writing surface. Fading it up from low
    // opacity makes the previous lesson bleed through while the teacher is
    // trying to write, so enter that workspace fully opaque without a crossfade.
    if(mode==='whiteboard')return;
    const target=({standard:$('#display-layout'),immersive:$('#display-layout'),desktop_clock:$('#desktop-clock-screen'),countdown:$('#countdown-screen'),information:$('#information-screen'),media:$('#media-screen'),whiteboard:$('#whiteboard-screen')})[mode];
    if(!target||target.hidden||typeof target.animate!=='function')return;
    const profile=settings.display_motion_profile||'adaptive';
    if(profile==='off')return;
    const constrained=profile==='performance'||profile==='adaptive'&&(Number(navigator.hardwareConcurrency||4)<=2||Number(navigator.deviceMemory||4)<=2);
    const effect=constrained?'fade':settings.display_transition_effect||'fade';
    const configured=Math.max(.25,Math.min(.6,Number(settings.display_transition_duration)||.36));
    const duration=constrained ? .18 : profile==='balanced' ? Math.min(.28,configured) : configured;
    const direction=['standard','immersive','information','desktop_clock','countdown','media','whiteboard'].indexOf(mode)>=['standard','immersive','information','desktop_clock','countdown','media','whiteboard'].indexOf(previousMode)?1:-1;
    const frames={
      fade:[{opacity:.12},{opacity:1}],
      push:[{opacity:.55,transform:`translateX(${direction*18}px)`},{opacity:1,transform:'translateX(0)'}],
      zoom:[{opacity:.45,transform:'scale(.985)'},{opacity:1,transform:'scale(1)'}],
      blur:[{opacity:.2,filter:'blur(7px)'},{opacity:1,filter:'blur(0)'}],
      veil:[{opacity:.2,clipPath:direction>0?'inset(0 0 100% 0)':'inset(100% 0 0 0)'},{opacity:1,clipPath:'inset(0 0 0 0)'}],
      dissolve:[{opacity:.15,filter:'blur(3px)',transform:'scale(1.006)'},{opacity:1,filter:'blur(0)',transform:'scale(1)'}]
    }[effect]||[{opacity:.12},{opacity:1}];
    const animation=target.animate(frames,{duration:duration*1000,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});
    displayModeAnimation=animation;
    animation.onfinish=()=>{animation.cancel();if(displayModeAnimation===animation)displayModeAnimation=null;};
  }
  function formatInZone(date, options, locale = 'zh-CN') {
    try { return new Intl.DateTimeFormat(locale, { ...options, timeZone: settings.time_zone || 'Asia/Shanghai' }).format(date); }
    catch { return new Intl.DateTimeFormat(locale, options).format(date); }
  }
  function timeParts(date) {
    const numeric = new Intl.DateTimeFormat('en-US', { timeZone: settings.time_zone || 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    return Object.fromEntries(numeric.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
  }
  function formatClockValue(date, { seconds = false, hour12 = false } = {}) {
    return formatInZone(date, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12 });
  }
  async function loadDesktopWallpaperObjectUrl(id) {
    if (desktopWallpaperObjectUrls.has(id)) return desktopWallpaperObjectUrls.get(id);
    if (desktopWallpaperLoads.has(id)) return desktopWallpaperLoads.get(id);
    const load = (async () => {
      const response = await fetch(`/api/display/desktop-clock/wallpapers/${encodeURIComponent(id)}`, {
        headers: displayRequestHeaders(), credentials: 'same-origin', cache: 'force-cache', signal: AbortSignal.timeout(12000)
      });
      if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(response.headers.get('Content-Type') || '')) throw new Error('壁纸资源无法读取');
      const objectUrl = URL.createObjectURL(await response.blob());
      desktopWallpaperObjectUrls.set(id, objectUrl);
      while (desktopWallpaperObjectUrls.size > 6) {
        const activeUrls = new Set([$('#desktop-clock-wallpaper-a')?.src,$('#desktop-clock-wallpaper-b')?.src]);
        const stale = [...desktopWallpaperObjectUrls].find(([,url])=>!activeUrls.has(url));
        if (!stale) break;
        desktopWallpaperObjectUrls.delete(stale[0]); URL.revokeObjectURL(stale[1]);
      }
      return objectUrl;
    })();
    desktopWallpaperLoads.set(id, load);
    try { return await load; } finally { desktopWallpaperLoads.delete(id); }
  }
  let loadedClockFontId = '';
  async function installDisplayClockFont(fontId) {
    if (!fontId || fontId === loadedClockFontId || !('FontFace' in window)) return;
    try {
      const headers = terminalKind === 'preview'
        ? { 'X-ClassNote-Preview-Class': new URLSearchParams(location.search).get('class_id') || '', 'X-ClassNote-Preview-Terminal': new URLSearchParams(location.search).get('terminal_id') || '' }
        : { 'X-ClassNote-Terminal': terminalId, 'X-ClassNote-Terminal-Token': terminalToken };
      const response = await fetch(`/api/display/desktop-clock/fonts/${encodeURIComponent(fontId)}`, { headers, credentials: 'same-origin', cache: 'force-cache' });
      if (!response.ok) throw new Error('font unavailable');
      const bytes = await response.arrayBuffer();
      const face = new FontFace(`ClassNoteClock-${fontId}`, bytes);
      await face.load(); document.fonts.add(face); loadedClockFontId = fontId;
    } catch { /* The display keeps a readable system fallback if a private font is unavailable. */ }
  }
  const dotGlyphs = {
    '0':['11111','10001','10011','10101','11001','10001','11111'],'1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['11110','00001','00001','11110','10000','10000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],
    '4':['10010','10010','10010','11111','00010','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],
    '6':['01111','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],
    '8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','11110'],
    ':':['00000','00100','00100','00000','00100','00100','00000']
  };
  const segmentGlyphs = { '0':'abcdef','1':'bc','2':'abged','3':'abgcd','4':'fgbc','5':'afgcd','6':'afgecd','7':'abc','8':'abcdefg','9':'abfgcd' };
  function ensureClockCanvas(host) {
    let text = host.querySelector('[data-clock-fallback]');
    let canvas = host.querySelector('canvas[data-clock-renderer]');
    if (!text) { text = document.createElement('span'); text.dataset.clockFallback = ''; host.append(text); }
    if (!canvas) { canvas = document.createElement('canvas'); canvas.dataset.clockRenderer = ''; canvas.setAttribute('aria-hidden','true'); host.append(canvas); }
    return { text, canvas };
  }
  function hexLuminance(value) {
    const match = /^#([0-9a-f]{6})$/i.exec(String(value || ''));
    if (!match) return 0;
    const channels = [0, 2, 4].map(offset => parseInt(match[1].slice(offset, offset + 2), 16) / 255)
      .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  }
  function clockTextColors(compact = false) {
    const background = settings.desktop_clock_background || '#050608';
    const lightSolidBackground = !desktopWallpaperPayload?.wallpaper_id && hexLuminance(background) >= .52;
    const appleLightSurface = compact && document.body.dataset.displayStyle === 'apple';
    const useDarkDefaults = lightSolidBackground || appleLightSurface;
    const useDefault = (value, fallback) => String(value || fallback).toUpperCase() === fallback.toUpperCase();
    return {
      time: useDarkDefaults && useDefault(settings.desktop_clock_color, '#F2F2F2') ? '#1C1C1E' : settings.desktop_clock_color || '#F2F2F2',
      date: useDarkDefaults && useDefault(settings.desktop_clock_date_color, '#C4C4C4') ? '#4D4D52' : settings.desktop_clock_date_color || '#C4C4C4',
      weekday: useDarkDefaults && useDefault(settings.desktop_clock_weekday_color, '#929292') ? '#4D4D52' : settings.desktop_clock_weekday_color || '#929292',
    };
  }
  function drawClockFace(host, value, compact = false) {
    if (!host) return;
    const { text, canvas } = ensureClockCanvas(host);
    const group = compact ? $('#information-clock') : $('#desktop-clock-group');
    const style = settings.desktop_clock_style || 'digital';
    const motion = settings.desktop_clock_transition || 'fade';
    const motionDuration = Math.max(.15,Math.min(.85,Number(settings.desktop_clock_transition_duration)||.32));
    const { time: clockColor } = clockTextColors(compact);
    host.dataset.colon=settings.desktop_clock_colon||'solid';
    const customFamily = settings.desktop_clock_font === 'custom' && settings.desktop_clock_custom_font_id
      ? `"ClassNoteClock-${settings.desktop_clock_custom_font_id}",` : '';
    const family = customFamily + ({ 'oppo-sans':'"OPPO Sans 4.0",sans-serif','system-sans':'system-ui,sans-serif','system-serif':'Georgia,serif','system-rounded':'ui-rounded,system-ui,sans-serif' }[settings.desktop_clock_font] || 'ui-monospace,SFMono-Regular,Menlo,monospace');
    host.dataset.clockStyle = style;
    host.dataset.clockMotion = motion;
    host.style.setProperty('--clock-motion-duration',`${motionDuration}s`);
    host.setAttribute('aria-label', value);
    host.style.fontFamily = family;
    host.style.fontWeight = String(settings.desktop_clock_weight || 350);
    host.style.letterSpacing = `${Number(settings.desktop_clock_letter_spacing ?? -.075)}em`;
    host.style.opacity = String(settings.desktop_clock_opacity ?? 1);
    host.style.textShadow = `0 0 ${Math.round(Number(settings.desktop_clock_shadow || 0) * (compact ? 24 : 44))}px color-mix(in srgb,${clockColor} 28%,transparent)`;
    host.style.color = clockColor;
    const canvasStyle = ['dot','seven_segment','outline','pixel','particles'].includes(style);
    text.hidden = canvasStyle;
    canvas.hidden = !canvasStyle;
    const motionEnabled=settings.desktop_clock_effects!=='static'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canvasStyle) {
      if(window.ClassNoteClockMotion?.renderDigits)window.ClassNoteClockMotion.renderDigits(text,value,{effect:motion,duration:motionDuration,enabled:motionEnabled});
      else if(text.dataset.value!==value){text.dataset.value=value;text.textContent=value;}
      return;
    }
    const previousCanvasValue=clockCanvasValues.get(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) { text.hidden = false; canvas.hidden = true; return; }
    if (window.innerWidth < 1 || host.getBoundingClientRect().width < 1) { text.hidden = false; canvas.hidden = true; return; }
    const fontSize = Math.max(20, parseFloat(getComputedStyle(host).fontSize) || (compact ? 96 : Number(settings.desktop_clock_size) || 190));
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const letterGap = Math.max(-fontSize * .15, Math.min(fontSize * .2, Number(settings.desktop_clock_letter_spacing ?? -.075) * fontSize));
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `${settings.desktop_clock_weight || 350} ${fontSize}px ${family}`;
    const measured = probe.measureText(value).width + Math.max(0, value.length - 1) * letterGap;
    const width = Math.ceil(Math.min(window.innerWidth * .9, measured + fontSize * .22));
    const height = Math.ceil(fontSize * 1.18);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    if (canvas.width !== Math.ceil(width * dpr) || canvas.height !== Math.ceil(height * dpr)) { canvas.width = Math.ceil(width * dpr); canvas.height = Math.ceil(height * dpr); }
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
    const color = clockColor;
    if(style!=='particles'){const previous=clockParticleStates.get(host);if(previous?.frame)cancelAnimationFrame(previous.frame);clockParticleStates.delete(host);}
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.globalAlpha = Math.max(.2,Math.min(1,Number(settings.desktop_clock_digit_brightness ?? 1)));
    ctx.shadowColor=color;ctx.shadowBlur=style==='seven_segment'?fontSize*.14*Math.max(0,Math.min(1,Number(settings.desktop_clock_seven_glow)||0)):0;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.font = `${settings.desktop_clock_weight || 350} ${fontSize}px ${family}`;
    const x = width / 2, y = height / 2;
    if (style === 'outline') { ctx.lineWidth = Math.max(1,Number(settings.desktop_clock_outline_width)||2); ctx.strokeText(value,x,y,width); }
    else if (style === 'dot') {
      const chars = [...value.replace(/[^0-9:]/g,'')], cell = fontSize / 8.4;
      const dot = Math.max(1,Math.min(18,Number(settings.desktop_clock_dot_size)||7));
      const gap = Math.max(dot + 1, Number(settings.desktop_clock_dot_gap) + dot || dot + 7);
      const advance = 6 * gap, natural = chars.length * advance;
      const scale = Math.max(0,Math.min(1,(width - fontSize*.12) / Math.max(1,natural)));
      let cursor = x - natural * scale / 2;
      ctx.fillStyle = color;
      for (const char of chars) { const rows=dotGlyphs[char];const colonAlpha=char===':'&&settings.desktop_clock_colon==='blink'&&Math.floor(Date.now()/1000)%2?.12:1;ctx.globalAlpha=colonAlpha*Math.max(.2,Math.min(1,Number(settings.desktop_clock_digit_brightness??1)));if(rows) for(let row=0;row<7;row++) for(let col=0;col<5;col++) if(rows[row][col]==='1') {const px=cursor+col*gap*scale,py=y-3*gap*scale+row*gap*scale;ctx.beginPath();if(settings.desktop_clock_dot_shape==='square')ctx.rect(px-dot*scale/2,py-dot*scale/2,dot*scale,dot*scale);else ctx.arc(px,py,dot*scale/2,0,Math.PI*2);ctx.fill();} cursor+=advance*scale; }
    } else if (style === 'seven_segment') {
      const chars=[...value.replace(/[^0-9:]/g,'')], digitW=fontSize*.54, digitH=fontSize*.9, thickness=Math.max(3,fontSize*.075), gap=fontSize*.16;
      const total=chars.reduce((sum,char)=>sum+(char===':'?gap:digitW+gap),0)-gap;let cursor=x-total/2;
      const paths={a:[.18,.08,.82,.08],b:[.9,.14,.9,.46],c:[.9,.54,.9,.86],d:[.18,.92,.82,.92],e:[.1,.54,.1,.86],f:[.1,.14,.1,.46],g:[.18,.5,.82,.5]};
      ctx.lineCap='round';for(const char of chars){if(char===':'){ctx.globalAlpha=settings.desktop_clock_colon==='blink'&&Math.floor(Date.now()/1000)%2?.12:.85;ctx.fillRect(cursor+gap*.2,y-fontSize*.2,thickness,thickness);ctx.fillRect(cursor+gap*.2,y+fontSize*.13,thickness,thickness);cursor+=gap;continue;}const lit=segmentGlyphs[char]||'';for(const [name,[x1,y1,x2,y2]] of Object.entries(paths)){ctx.beginPath();ctx.moveTo(cursor+x1*digitW,y-fontSize*.45+y1*digitH);ctx.lineTo(cursor+x2*digitW,y-fontSize*.45+y2*digitH);ctx.globalAlpha=lit.includes(name)?1:Number(settings.desktop_clock_seven_off_segments||.12);ctx.lineWidth=thickness;ctx.stroke();}cursor+=digitW+gap;}ctx.globalAlpha=1;
    } else {
      const off=document.createElement('canvas');off.width=Math.max(1,Math.ceil(width*dpr));off.height=Math.max(1,Math.ceil(height*dpr));const sample=off.getContext('2d');sample.setTransform(dpr,0,0,dpr,0,0);sample.font=ctx.font;sample.textAlign='center';sample.textBaseline='middle';sample.fillStyle='#fff';sample.fillText(value,x,y,width);
      const image=sample.getImageData(0,0,off.width,off.height);
      const requestedStep=Number(style==='pixel'?settings.desktop_clock_pixel_size:settings.desktop_clock_particle_size)||6;
      const step=style==='pixel'?Math.max(2,requestedStep):Math.max(3,requestedStep,Math.sqrt(width*height/1500));
      const density=Math.max(.1,Math.min(1,Number(settings.desktop_clock_particle_density)||.62));let seed=0;for(const c of value)seed=(seed*31+c.charCodeAt(0))>>>0;
      const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
      const points=[];
      for(let py=0;py<off.height;py+=step*dpr)for(let px=0;px<off.width;px+=step*dpr){if(image.data[(py*off.width+px)*4+3]<100)continue;if(style==='particles'&&rand()>density)continue;points.push({x:px/dpr,y:py/dpr});}
      ctx.fillStyle=color;
      if(style==='pixel'){
        ctx.globalAlpha=.98;
        for(const point of points)ctx.fillRect(point.x,point.y,step,step);
      } else {
        const radius=Math.max(1,(Number(settings.desktop_clock_particle_size)||2)/2);
        const draw=(items,alpha,offsets=null,reverse=false)=>{
          ctx.globalAlpha=Math.max(0,Math.min(1,alpha))*Math.max(.2,Math.min(1,Number(settings.desktop_clock_digit_brightness??1)));
          for(let index=0;index<items.length;index++){
            const point=items[index],offset=offsets?.[index];
            const progress=offset?offset.progress:0;
            const px=offset?point.x+offset.dx*(reverse?progress:1-progress):point.x;
            const py=offset?point.y+offset.dy*(reverse?progress:1-progress):point.y;
            ctx.beginPath();ctx.arc(px,py,radius,0,Math.PI*2);ctx.fill();
          }
        };
        const previous=clockParticleStates.get(host);
        const renderKey=`${style}|${width}x${height}|${fontSize}|${color}`;
        const canAnimate=Boolean(settings.desktop_clock_number_particles)&&settings.desktop_clock_effects!=='static'&&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.hidden&&previous?.points?.length&&
          previous.value!==value&&previous.key===renderKey;
        if(previous?.frame)cancelAnimationFrame(previous.frame);
        const state={value,points,key:renderKey,frame:0};clockParticleStates.set(host,state);
        const reducedSpeed=Math.max(.2,Math.min(3,Number(settings.desktop_clock_particle_speed)||1));
        if(canAnimate){
          let animationSeed=0;for(const character of `${value}:${Date.now()}`)animationSeed=(animationSeed*33+character.charCodeAt(0))>>>0;
          const animationRandom=()=>{animationSeed=(animationSeed*1664525+1013904223)>>>0;return animationSeed/4294967296;};
          const duration=Math.max(140,Math.min(620,420/reducedSpeed));
          const start=performance.now();
          const oldOffsets=previous.points.map(()=>({dx:(animationRandom()-.5)*fontSize*.5,dy:(animationRandom()-.5)*fontSize*.5,progress:0}));
          const newOffsets=points.map(()=>({dx:(animationRandom()-.5)*fontSize*.55,dy:(animationRandom()-.5)*fontSize*.55,progress:0}));
          const animate=nowMs=>{
            if(document.hidden||!canvas.isConnected){ctx.clearRect(0,0,width,height);draw(points,1);state.frame=0;return;}
            const raw=Math.max(0,Math.min(1,(nowMs-start)/duration));
            const eased=raw*raw*(3-2*raw);
            ctx.clearRect(0,0,width,height);
            for(const offset of oldOffsets)offset.progress=eased;
            for(const offset of newOffsets)offset.progress=eased;
            draw(previous.points,1-eased,oldOffsets,true);
            draw(points,eased,newOffsets,false);
            if(raw<1)state.frame=requestAnimationFrame(animate);
            else{ctx.clearRect(0,0,width,height);draw(points,1);state.frame=0;}
          };
          state.frame=requestAnimationFrame(animate);
        } else draw(points,.84);
      }
    }
    ctx.globalAlpha=1;
    clockCanvasValues.set(canvas,value);
    if(window.ClassNoteClockMotion?.animateCanvas)window.ClassNoteClockMotion.animateCanvas(canvas,previousCanvasValue,value,{effect:motion,duration:motionDuration,enabled:motionEnabled});
  }
  function updateInformationView() {
    const clock=$('#information-clock');clock.hidden=!settings.information_clock;
    const today=allEntries.find(entry=>String(entry.date).slice(0,10)===localDay()),latest=allEntries[0]||null;
    const now=new Date(),parts=timeParts(now),nowMinutes=parts.hour*60+parts.minute+parts.second/60;
    const timeValue=value=>{if(!/^\d{2}:\d{2}$/.test(String(value||'')))return null;const [hour,minute]=value.split(':').map(Number);return hour*60+minute;};
    const dayCourses=courses.map(course=>({...course,_start:timeValue(course.start_time),_end:timeValue(course.end_time)})).filter(course=>course._start!==null&&course._end!==null&&course._end>course._start);
    const current=dayCourses.find(course=>course._start<=nowMinutes&&nowMinutes<course._end)||null;
    const next=dayCourses.filter(course=>course._start>nowMinutes).sort((a,b)=>a._start-b._start)[0]||null;
    const previous=dayCourses.filter(course=>course._end<=nowMinutes).sort((a,b)=>b._end-a._end)[0]||null;
    const isExam=(settings.timer_status==='running'||settings.countdown_status==='running')&&/考试|测验|考核|月考|期中|期末/.test(settings.timer_title||settings.countdown_title||'');
    const state=isExam?'EXAM':current?'IN_CLASS':next?(previous?'BREAK':'PRE_CLASS'):dayCourses.length?'AFTER_CLASS':'IDLE';
    const stateLabels={PRE_CLASS:'课前',IN_CLASS:'上课中',BREAK:'课间',EXAM:'考试进行中',AFTER_CLASS:'今日课程已结束',IDLE:'今日暂无课程'};
    const currentHost=$('#information-current');currentHost.dataset.state=state;currentHost.dataset.dynamic=settings.information_dynamic_mode||'smart';
    $('#information-class-name').textContent=stateClassName||'';$('#information-class-name').hidden=!stateClassName;
    $('#information-state-label').textContent=stateLabels[state];
    $('#information-content').dataset.layout=settings.information_layout||'main-aside';$('#information-content').dataset.priority=settings.information_priority_profile||'balanced';
    const currentTitle=isExam?(settings.timer_title||settings.countdown_title||'考试'):current?.title||((state==='PRE_CLASS'||state==='BREAK')&&next?next.title:stateLabels[state]);
    $('#information-current-kicker').textContent=isExam?'重要活动':current?'当前课程':(state==='PRE_CLASS'||state==='BREAK')&&next?'下一节课程':'课堂状态';
    $('#information-current-title').textContent=currentTitle;
    $('#information-current-time').textContent=current?`${current.start_time}–${current.end_time}`:((state==='PRE_CLASS'||state==='BREAK')&&next?`${next.start_time}–${next.end_time}`:'');
    const currentRemaining=current?Math.max(0,Math.ceil(current._end-nowMinutes)):0;
    $('#information-current-remaining').textContent=current?`距下课 ${currentRemaining} 分钟`:'';
    const progressWrap=$('#information-progress-wrap');progressWrap.hidden=!(current&&current._end>current._start);
    if(current){$('#information-progress').style.width=`${Math.max(0,Math.min(100,(nowMinutes-current._start)/(current._end-current._start)*100))}%`;}
    const nextSection=$('#information-next');nextSection.hidden=settings.information_show_courses===false||!next;
    if(next){$('#information-next-title').textContent=next.title;$('#information-next-time').textContent=`${next.start_time}–${next.end_time}`;const until=Math.max(0,Math.ceil(next._start-nowMinutes));$('#information-next-remaining').textContent=until<60?`还有 ${until} 分钟`:`还有 ${Math.floor(until/60)} 小时 ${until%60} 分钟`;}
    const currentDay=localDay();const latestEventWidgets=(settings.desktop_clock_layouts||[]).find(layout=>layout.id===settings.desktop_clock_active_layout_id)?.widgets||[];
    const events=(settings.information_show_events===false?[]:latestEventWidgets.filter(item=>item.visible!==false&&['exam_countdown','date_countdown'].includes(item.type)).map(item=>{const config=item.settings||{},target=Date.parse(config.target_at||'');return{title:item.title||config.title||config.text|| (item.type==='exam_countdown'?'考试':'重要日期'),target,day:String(config.target_at||'').slice(0,10)};}).filter(item=>Number.isFinite(item.target)&&item.day>=currentDay).sort((a,b)=>a.target-b.target).slice(0,2));
    const showLatest=settings.information_latest!==false&&latest&&Number(latest.id)!==Number(today?.id);
    const knowledgeTextLength=String(today?.content||'').length;
    const hasVisibleSchedule=Boolean(settings.information_show_courses!==false&&(current||next||dayCourses.length));
    const announcementStyle=announcementCache?.display_style||'legacy';
    const inlineAnnouncement=Boolean(announcementCache&&['legacy','widget'].includes(announcementStyle));
    const visibleModuleCount=Number(hasVisibleSchedule)+Number(settings.information_show_tasks!==false&&tasks.length>0)+Number(settings.information_show_announcements!==false&&inlineAnnouncement)+Number(settings.information_show_events!==false&&events.length>0)+Number(Boolean(showLatest))+Number(Boolean(weatherData));
    const knowledgePrimary=Boolean(today&&settings.information_today!==false&&visibleModuleCount===0);
    const moduleDensity=visibleModuleCount<=1?'low':visibleModuleCount<=3?'medium':'high';
    const fingerprint=JSON.stringify({state,current:current?.id||current?.title||'',next:next?.id||next?.title||'',courses:dayCourses,tasks,announcement:announcementCache,today:today?{id:today.id,title:today.title,content:today.content,updated_at:today.updated_at}:null,latest:latest?{id:latest.id,title:latest.title,date:latest.date}:null,events,settings:[settings.information_dynamic_mode,settings.information_priority_profile,settings.information_show_courses,settings.information_show_tasks,settings.information_show_announcements,settings.information_show_events,settings.information_today,settings.information_latest],weather:weatherData?.updated_at||''});
    if(fingerprint!==informationRenderFingerprint){
      informationRenderFingerprint=fingerprint;
      const courseList=$('#information-course-list');courseList.replaceChildren();
      const courseSection=$('#information-courses');courseSection.hidden=settings.information_show_courses===false||!dayCourses.length;
      $('#information-course-count').textContent=dayCourses.length?`${dayCourses.length} 节`:'';
      for(const course of dayCourses){const row=document.createElement('div');row.className='information-course-row';row.dataset.state=current===course?'current':next===course?'next':course._end<=nowMinutes?'past':'upcoming';const time=document.createElement('time');time.textContent=`${course.start_time}–${course.end_time}`;const title=document.createElement('strong');title.textContent=course.title;row.append(time,title);courseList.append(row);}
      const taskList=$('#information-task-list');taskList.replaceChildren();const taskSection=$('#information-tasks');taskSection.hidden=settings.information_show_tasks===false||!tasks.length;$('#information-task-count').textContent=tasks.length?`${tasks.length} 项`:'';
      for(const task of tasks.slice(0,4)){const row=document.createElement('div');row.className='information-task-row';const title=document.createElement('strong');title.textContent=task.title;row.append(title);if(task.subject){const subject=document.createElement('small');subject.className='information-task-subject';subject.textContent=task.subject;row.append(subject);}if(task.content){const detail=document.createElement('p');detail.textContent=task.content;row.append(detail);}if(task.due_date){const due=document.createElement('time');due.textContent=`截止 ${formatDate(task.due_date)}`;row.append(due);}taskList.append(row);}
      const announcementSection=$('#information-announcement');announcementSection.hidden=settings.information_show_announcements===false||!inlineAnnouncement;
      $('#information-announcement-title').textContent=announcementCache?.title||'';$('#information-announcement-content').textContent=String(announcementCache?.content||'').replace(/[#*_`>]/g,'').slice(0,240);$('#information-announcement-date').textContent=announcementCache?.published_at?formatDate(announcementCache.published_at):'';
      const eventHost=$('#information-event-list');eventHost.replaceChildren();$('#information-events').hidden=!events.length;
      for(const item of events){const row=document.createElement('div');row.className='information-event-row';const title=document.createElement('strong');title.textContent=item.title;const date=document.createElement('time');date.textContent=item.day===currentDay?'今天':formatDate(item.day);const days=Math.max(0,Math.ceil((item.target-Date.now())/86400000));const remaining=document.createElement('b');remaining.textContent=days===0?'今天':`${days} 天`;row.append(title,date,remaining);eventHost.append(row);}
      const todaySection=$('#information-today');todaySection.hidden=settings.information_today===false||!today;$('#information-today-title').textContent=today?.title||'';
      const todayContent=$('#information-today-content');todayContent.innerHTML=today?.content?markdown.render(String(today.content)):'';hydrateInlineMedia(todayContent);
      const hasScheduleData=Boolean(settings.information_show_courses!==false&&dayCourses.length)||Boolean(settings.information_show_courses!==false&&next)||isExam;
      currentHost.hidden=!hasScheduleData;
      $('#information-content').classList.toggle('is-knowledge-primary',knowledgePrimary);
      $('#information-content').dataset.knowledgeLength=knowledgeTextLength>900?'long':knowledgeTextLength>320?'medium':'short';
      $('#information-content').dataset.moduleDensity=moduleDensity;
      $('#information-content').dataset.visibleModules=String(visibleModuleCount);
      const showLatestNow=Boolean(showLatest);$('#information-latest').hidden=!showLatestNow;$('#information-latest-title').textContent=showLatestNow?(latest.title||'') :'';$('#information-latest-date').textContent=showLatestNow?formatDate(latest.date):'';
      const weather=$('#information-weather');weather.hidden=!weatherData;if(weatherData)weather.textContent=`${weatherLabel(weatherData.code)} ${weatherData.temperature}°`;
      currentHost.dataset.state=state;
    }
    if(settings.information_dynamic_mode==='static')currentHost.dataset.state='STATIC';
    renderInformationWidgets();
  }
  function openInformationKnowledge(){
    const today=allEntries.find(entry=>String(entry.date).slice(0,10)===localDay());
    if(!today)return;
    localModeOverride=true;
    applyPresentationMode('standard');
    selectEntry(today,{animate:true});
    sendHeartbeat();
  }
  function renderDesktopClockWidgets() {
    const host = $('#desktop-clock-widgets');
    if (!host) return;
    const layout = settings.desktop_clock_layouts?.find(item => item.id === settings.desktop_clock_active_layout_id);
    const widgets = Array.isArray(layout?.widgets) ? layout.widgets.filter(item => item.visible !== false) : [];
    const fingerprint = JSON.stringify(widgets);
    host.hidden = widgets.length === 0;
    if (fingerprint !== desktopWidgetFingerprint) {
      desktopWidgetFingerprint = fingerprint;
      host.replaceChildren();
      for (const item of widgets) {
        const node = document.createElement('article');
        node.className = 'desktop-clock-widget'; node.dataset.widgetId = item.id; node.dataset.widgetType = item.type;
        node.style.left = `${Number(item.x) || 5}%`; node.style.top = `${Number(item.y) || 5}%`;
        node.style.width = `${Number(item.w) || 24}%`; node.style.minHeight = `${Number(item.h) || 12}%`;
        const configuredWidgetColor=String(item.settings?.color||'#F2F2F2');
        const lightSolidBackground=!desktopWallpaperPayload?.wallpaper_id&&hexLuminance(settings.desktop_clock_background||'#050608')>=.52;
        node.style.color = lightSolidBackground&&configuredWidgetColor.toUpperCase()==='#F2F2F2'?'#1C1C1E':configuredWidgetColor;
        node.style.fontSize = `clamp(14px, ${Math.max(12,Number(item.settings?.font_size)||24)/19.2}vw, ${Number(item.settings?.font_size)||24}px)`;
        node.style.textAlign = item.settings?.align || 'left';
        const title = document.createElement('small'); title.className = 'desktop-clock-widget-title'; title.textContent = item.title || widgetTitle(item.type);
        node.append(title);
        if (item.type === 'image' || item.type === 'logo') {
          const image = document.createElement('img'); image.alt = item.title || ''; image.loading = 'lazy'; image.style.objectFit = item.settings?.fit || 'contain';
          if (item.settings?.media_id) image.src = `/api/media/image/${encodeURIComponent(item.settings.media_id)}`;
          node.append(image);
        } else {
          const value = document.createElement('span'); value.className = 'desktop-clock-widget-value'; value.dataset.widgetValue = item.id; node.append(value);
        }
        host.append(node);
      }
    }
    const now = new Date();
    for (const item of widgets) {
      const value = host.querySelector(`[data-widget-value="${CSS.escape(item.id)}"]`);
      if (value) value.textContent = clockWidgetValue(item, now);
    }
  }
  function widgetTitle(type) {
    return ({ date_week:'日期与星期',week_number:'日历周数',academic_week:'教学周',class_name:'班级',current_course:'当前课程',next_course:'下一节课程',course_countdown:'课程进度',exam_countdown:'考试倒计时',date_countdown:'重要日期',announcement:'班级公告',course_reminder:'课程提醒',task:'待办事项',text:'自定义文字',image:'自定义图片',logo:'班徽',timetable:'今日课表',quote:'每日一句' })[type] || '组件';
  }
  function clockWidgetValue(item, now) {
    const config = item.settings || {};
    const time = Date.now();
    const today = localDay();
    const current = courses.find(course => course.start_time <= formatInZone(now,{hour:'2-digit',minute:'2-digit',hour12:false}) && course.end_time > formatInZone(now,{hour:'2-digit',minute:'2-digit',hour12:false}));
    const next = courses.filter(course => course.start_time > formatInZone(now,{hour:'2-digit',minute:'2-digit',hour12:false})).sort((a,b)=>a.start_time.localeCompare(b.start_time))[0];
    if (item.type === 'date_week') return `${formatInZone(now,{year:'numeric',month:'long',day:'numeric'})} · ${formatInZone(now,{weekday:'long'})}`;
    if (item.type === 'week_number') { const d=new Date(`${today}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));const yearStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));return `第 ${Math.ceil((((d-yearStart)/86400000)+1)/7)} 周`; }
    if (item.type === 'academic_week') { const start=Date.parse(`${config.start_date||today}T00:00:00`);return Number.isFinite(start)?`教学第 ${Math.max(1,Math.floor((time-start)/604800000)+1+(Number(config.week_offset)||0))} 周`:'请设置学期开始日期'; }
    if (item.type === 'class_name') return config.text || stateClassName || '请设置班级名称';
    if (item.type === 'current_course') return current?.title || '当前无课程';
    if (item.type === 'next_course' || item.type === 'course_reminder') return next ? `${next.title} · ${next.start_time}` : '暂无下一节课程';
    if (item.type === 'course_countdown') return current ? `${current.title} · ${current.end_time} 下课` : next ? `距 ${next.title} ${next.start_time}` : '当前无课程';
    if (item.type === 'exam_countdown' || item.type === 'date_countdown') { const target=Date.parse(config.target_at||'');if(!Number.isFinite(target))return config.text||'请设置目标时间';const remaining=target-time;if(remaining<=0)return item.type==='exam_countdown'?'考试已结束':(config.value||'已到期');return `${item.title||config.text|| (item.type==='exam_countdown'?'考试':'重要日期')} · ${Math.ceil(remaining/86400000)} 天`; }
    if (item.type === 'announcement') return announcementCache?.title || '暂无公告';
    if (item.type === 'task') return tasks[0]?.title || config.text || '暂无待办事项';
    if (item.type === 'text') return config.text || '';
    if (item.type === 'quote') { const lines=String(config.text||'').split(/\r?\n/).filter(Boolean);return lines.length?lines[Math.floor(Date.parse(`${today}T00:00:00Z`)/86400000)%lines.length]:''; }
    if (item.type === 'timetable') return courses.map(course=>`${course.start_time}  ${course.title}`).join('\n') || '暂无课程安排';
    return config.text || '';
  }

  function courseMinuteValue(value){if(!/^\d{2}:\d{2}$/.test(String(value||'')))return-1;const [hour,minute]=value.split(':').map(Number);return hour*60+minute;}
  function informationCountdownValue(widget,now=new Date()){
    const config=widget.settings||{},status=settings.timer_status||settings.countdown_status||'idle',type=settings.timer_type||'countdown';
    const target=Date.parse(config.target_at||settings.countdown_target_at||''),end=Date.parse(settings.countdown_end_at||'');let remaining=null;
    if(type==='date'||settings.countdown_mode==='date'){if(Number.isFinite(target))remaining=Math.max(0,Math.ceil((target-now.getTime())/1000));}
    else if(status==='running'&&Number.isFinite(end))remaining=Math.max(0,Math.ceil((end-now.getTime())/1000));
    else if(status==='paused')remaining=Math.max(0,Number(settings.countdown_remaining_seconds)||0);
    if(remaining===null)return status==='finished'?'计时已结束':status==='idle'?'尚未设置目标时间':'计时状态暂不可用';
    const days=Math.floor(remaining/86400),hours=Math.floor(remaining%86400/3600),minutes=Math.floor(remaining%3600/60),seconds=remaining%60;
    return days?`${days} 天 ${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}`:`${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`;
  }
  function historyEntriesForWidget(){return allEntries.filter(entry=>entry&&entry.status!=='trash');}
  function renderInformationKnowledgeWidget(widget,body,type=widget.type){
    const entries=historyEntriesForWidget(),today=entries.find(entry=>String(entry.date).slice(0,10)===localDay())||null;
    if(type==='today'){
      body.replaceChildren();
      if(!today){body.append(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:displayStateLoadFailed?'知识点加载失败':hasLoadedDisplayState?'今天还没有发布知识点':'正在加载知识点'}));return;}
      const title=document.createElement('strong');title.className='information-widget-knowledge-title';title.textContent=today.title||formatDate(today.date);
      const content=document.createElement('div');content.className='information-widget-knowledge-content note-markdown';content.innerHTML=today.content?markdown.render(String(today.content)):'<p class="information-widget-empty">暂无正文内容</p>';
      body.append(title,content);hydrateInlineMedia(content);return;
    }
    if(!entries.length){body.replaceChildren(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:displayStateLoadFailed?'历史知识点加载失败':hasLoadedDisplayState?'暂无历史知识点':'正在加载知识点'}));return;}
    let index=entries.findIndex(entry=>Number(entry.id)===Number(informationHistoryEntryId));if(index<0){index=0;informationHistoryEntryId=entries[0].id;}
    const entry=entries[index];body.replaceChildren();
    const meta=document.createElement('div');meta.className='information-widget-history-meta';const date=document.createElement('time');date.textContent=formatDate(entry.date);
    const controls=document.createElement('span');controls.className='information-widget-history-controls';
    const previous=document.createElement('button');previous.type='button';previous.dataset.historyStep='-1';previous.setAttribute('aria-label','上一条历史知识点');previous.textContent='‹';
    const count=document.createElement('small');count.textContent=`${index+1} / ${entries.length}`;
    const next=document.createElement('button');next.type='button';next.dataset.historyStep='1';next.setAttribute('aria-label','下一条历史知识点');next.textContent='›';previous.disabled=entries.length<2;next.disabled=entries.length<2;controls.append(previous,count,next);meta.append(date,controls);
    const title=document.createElement('strong');title.className='information-widget-knowledge-title';title.textContent=entry.title||formatDate(entry.date);
    const content=document.createElement('div');content.className='information-widget-knowledge-content note-markdown';content.innerHTML=entry.content?markdown.render(String(entry.content)):'<p class="information-widget-empty">暂无正文内容</p>';
    body.append(meta,title,content);hydrateInlineMedia(content);
  }
  function renderInformationCourseWidget(item,body,now=new Date()){
    const view=item.dataset.courseView||item.settings?.view||'today',minuteNow=timeParts(now).hour*60+timeParts(now).minute,minute=value=>courseMinuteValue(value);
    const day=courses.filter(course=>minute(course.start_time)>=0&&minute(course.end_time)>minute(course.start_time)),current=day.find(course=>minute(course.start_time)<=minuteNow&&minute(course.end_time)>minuteNow)||null,next=day.filter(course=>minute(course.start_time)>minuteNow).sort((a,b)=>minute(a.start_time)-minute(b.start_time))[0]||null;
    body.replaceChildren();item.classList.toggle('widget-course-week',view==='week');
    if(view==='week'){
      if(!weekCourses.length){body.append(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:displayStateLoadFailed?'课程数据加载失败':hasLoadedDisplayState?'尚未配置课程表':'正在加载课程表'}));return;}
      for(let dayIndex=1;dayIndex<=7;dayIndex++){const rows=weekCourses.filter(course=>Number(course.weekday)===dayIndex);if(!rows.length)continue;const column=document.createElement('section');column.className='information-course-weekday';const label=document.createElement('small');label.textContent=['','周一','周二','周三','周四','周五','周六','周日'][dayIndex];column.append(label);for(const course of rows){const row=document.createElement('p');const time=document.createElement('time');time.textContent=`${course.start_time}–${course.end_time}`;const title=document.createElement('span');title.textContent=course.title;row.append(time,title);column.append(row);}body.append(column);}return;
    }
    if(view==='timeline'){
      if(!day.length){body.append(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:displayStateLoadFailed?'课程数据加载失败':weekCourses.length?'今天没有课程安排':hasLoadedDisplayState?'尚未配置课程表':'正在加载课程表'}));return;}
      for(const course of day){const row=document.createElement('p');row.className='information-course-widget-row';row.dataset.state=current===course?'current':next===course?'next':minute(course.end_time)<=minuteNow?'past':'upcoming';row.textContent=`${course.start_time}–${course.end_time}  ${course.title}`;body.append(row);}return;
    }
    if(!day.length){body.append(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:displayStateLoadFailed?'课程数据加载失败':weekCourses.length?'今天没有课程安排':hasLoadedDisplayState?'尚未配置课程表':'正在加载课程表'}));return;}
    const course=view==='next'?next:view==='current'?current:current||next;
    if(!course){body.append(Object.assign(document.createElement('p'),{className:'information-widget-empty',textContent:view==='current'?'当前没有正在进行的课程':'今天没有下一节课程'}));return;}
    const label=document.createElement('small');label.className='information-widget-course-state';label.textContent=current===course?'当前课程':'下一节课程';const title=document.createElement('strong');title.textContent=course.title;const time=document.createElement('time');time.textContent=`${course.start_time}–${course.end_time}`;body.append(label,title,time);
  }
  function renderInformationWidgets() {
    const host=$('#information-widgets');
    const content=$('#information-content');
    const todayEntry=allEntries.find(entry=>String(entry.date).slice(0,10)===localDay());
    const latestEntry=allEntries[0]||null;
    const widgets=(informationLayout?.widgets||[]).filter(widget=>widget.visible!==false&&!(widget.type==='weather'&&!weatherData)&&!(widget.type==='course'&&settings.information_show_courses===false)&&!(widget.type==='tasks'&&settings.information_show_tasks===false)&&!(widget.type==='announcement'&&settings.information_show_announcements===false)&&!(widget.type==='exam_countdown'&&settings.information_show_events===false)&&!(widget.type==='date_countdown'&&settings.information_show_events===false)&&!(widget.type==='today'&&settings.information_today===false)&&!(widget.type==='latest'&&settings.information_latest===false));
    const custom=widgets.length>0;
    $('#information-screen').classList.toggle('has-custom-layout',custom);
    content.hidden=custom;
    host.hidden=!custom;
    if(!custom){host.replaceChildren();return;}
    const dataRevision=JSON.stringify([tasks,announcementCache,allEntries.map(entry=>[entry.id,entry.date,entry.title,entry.content,entry.updated_at]),courses,weekCourses,weatherData?.updated_at]);
    const selected=host.dataset.layoutId===String(informationLayout.id)&&host.dataset.revision===String(informationLayout.updated_at||'')&&host.dataset.weatherRevision===String(weatherData?.updated_at||'')&&host.dataset.dataRevision===dataRevision;
    if(selected){refreshLiveInformationWidgets();return;}
    host.dataset.layoutId=String(informationLayout.id);host.dataset.revision=String(informationLayout.updated_at||'');host.dataset.weatherRevision=String(weatherData?.updated_at||'');
    host.dataset.dataRevision=dataRevision;
    host.dataset.layout=informationLayout.preset||'custom';
    host.replaceChildren();
    for(const widget of widgets){
      const item=document.createElement('section');item.className=`information-widget widget-${widget.type} resize-${widget.resize_mode||'fixed'}`;item.dataset.widgetId=String(widget.id||'');const x=Math.max(0,Number(widget.x)||0),y=Math.max(0,Number(widget.y)||0),w=Math.max(3,Number(widget.w)||30),h=Math.max(3,Number(widget.h)||20);item.style.left=`${2+x*.958}%`;item.style.top=`${2+y*.958}%`;item.style.width=`${w*.958}%`;item.style.height=`${h*.958}%`;item.style.zIndex=String(Number(widget.z_index)||0);
      const style=widget.style_config||{};if(style.show_background===false){item.style.background='transparent';item.style.borderColor='transparent';}else if(/^#[0-9A-F]{6}$/i.test(style.background||''))item.style.background=style.background;
      if(/^#[0-9A-F]{6}$/i.test(style.color||''))item.style.color=style.color;if(style.font_size)item.style.setProperty('--information-widget-font-size',`${style.font_size}px`);if(['left','center','right'].includes(style.align))item.style.textAlign=style.align;
      if(widget.title){const title=document.createElement('small');title.textContent=widget.title;item.append(title);}
      const body=document.createElement('div');body.className='information-widget-body';item.append(body);
      const today=allEntries.find(entry=>String(entry.date).slice(0,10)===localDay());
      const latest=allEntries[0]||null;
      if(widget.type==='clock'){const time=document.createElement('time');time.textContent=formatClockValue(new Date());body.append(time);}
      else if(widget.type==='date'){const date=document.createElement('time');date.textContent=`${formatInZone(new Date(),{year:'numeric',month:'long',day:'numeric'})} ${formatInZone(new Date(),{weekday:'long'})}`;body.append(date);}
      else if(widget.type==='today'||widget.type==='latest'){item.dataset.knowledgeWidget=widget.type;renderInformationKnowledgeWidget(widget,body,widget.type);}
      else if(widget.type==='course'){
        const view=widget.settings?.view||'today';item.dataset.courseView=view;renderInformationCourseWidget(item,body);
      }
      else if(widget.type==='countdown'){const value=document.createElement('strong');value.textContent=informationCountdownValue(widget);body.append(value);}
      else if(widget.type==='tasks'){for(const task of tasks.slice(0,4)){const value=document.createElement('p');value.textContent=task.title;body.append(value);}}
      else if(widget.type==='announcement'){if(announcementCache){const value=document.createElement('p');value.textContent=announcementCache.title||announcementCache.content;body.append(value);}}
      else if(widget.type==='text'){const value=document.createElement('p');value.textContent=widget.settings?.text||'';body.append(value);}
      else if(widget.type==='image'){const image=document.createElement('img');image.src=widget.settings.url;image.alt=widget.title||'';image.loading='lazy';body.append(image);}
      else if(widget.type==='qr'){if(typeof window.qrcode==='function'){try{const code=window.qrcode(0,'M');code.addData(widget.settings.value);code.make();const qr=document.createElement('div');qr.className='information-qr';qr.innerHTML=code.createSvgTag(4,8);body.append(qr);}catch{}}}
      else if(widget.type==='weather'&&weatherData){const value=document.createElement('strong');value.textContent=`${weatherData.temperature}°`;body.append(value);const label=document.createElement('span');label.textContent=`${weatherLabel(weatherData.code)} · 湿度 ${weatherData.humidity}%`;body.append(label);}
      host.append(item);
    }
  }
  function refreshLiveInformationWidgets(){
    const now=new Date(),clock=formatClockValue(now),date=`${formatInZone(now,{year:'numeric',month:'long',day:'numeric'})} ${formatInZone(now,{weekday:'long'})}`;
    const host=$('#information-widgets');
    const historyWidgets=[...host.querySelectorAll('[data-knowledge-widget="latest"]')];
    const historyConfig=historyWidgets.map(item=>(informationLayout?.widgets||[]).find(widget=>String(widget.id)===String(item.dataset.widgetId))).filter(Boolean);
    const rotating=historyConfig.find(widget=>widget.settings?.auto_play===true);
    if(rotating&&historyEntriesForWidget().length>1){const interval=Math.max(5,Math.min(3600,Number(rotating.settings?.rotate_interval_seconds)||30))*1000;if(!informationHistoryNextAt)informationHistoryNextAt=Date.now()+interval;if(Date.now()>=informationHistoryNextAt){const list=historyEntriesForWidget(),index=list.findIndex(entry=>Number(entry.id)===Number(informationHistoryEntryId));informationHistoryEntryId=list[(index+1+list.length)%list.length]?.id;informationHistoryNextAt=Date.now()+interval;for(const item of historyWidgets){const widget=historyConfig.find(candidate=>String(candidate.id)===String(item.dataset.widgetId));if(widget)renderInformationKnowledgeWidget(widget,item.querySelector('.information-widget-body'),'latest');}}}
    else informationHistoryNextAt=0;
    for(const item of host.children){const body=item.querySelector('.information-widget-body');if(!body||item.dataset.courseView==='week')continue;
      if(item.classList.contains('widget-clock')){const node=body.querySelector('time');if(node)node.textContent=clock;}
      else if(item.classList.contains('widget-date')){const node=body.querySelector('time');if(node)node.textContent=date;}
      else if(item.classList.contains('widget-countdown')){const node=body.querySelector('strong'),widget=(informationLayout?.widgets||[]).find(candidate=>String(candidate.id)===String(item.dataset.widgetId));if(node&&widget)node.textContent=informationCountdownValue(widget,now);}
      else if(item.classList.contains('widget-course')){const widget=(informationLayout?.widgets||[]).find(candidate=>String(candidate.id)===String(item.dataset.widgetId));if(widget)renderInformationCourseWidget(item,body,now);}
      else if(item.classList.contains('widget-announcement')){const node=body.querySelector('p');if(node)node.textContent=announcementCache?.title||announcementCache?.content||'';}
      else if(item.classList.contains('widget-weather')&&weatherData){const node=body.querySelector('strong');if(node)node.textContent=`${weatherData.temperature}°`;}
    }
  }
  $('#information-widgets')?.addEventListener('click',event=>{
    const button=event.target.closest('[data-history-step]');if(!button)return;
    const list=historyEntriesForWidget();if(list.length<2)return;
    const index=list.findIndex(entry=>Number(entry.id)===Number(informationHistoryEntryId));
    informationHistoryEntryId=list[(index+(Number(button.dataset.historyStep)||1)+list.length)%list.length]?.id;
    const active=(informationLayout?.widgets||[]).filter(widget=>widget.type==='latest'&&widget.visible!==false);
    informationHistoryNextAt=Date.now()+Math.max(5,Number(active.find(widget=>widget.settings?.auto_play===true)?.settings?.rotate_interval_seconds)||30)*1000;
    for(const item of $('#information-widgets').querySelectorAll('[data-knowledge-widget="latest"]')){const widget=active.find(candidate=>String(candidate.id)===String(item.dataset.widgetId));if(widget)renderInformationKnowledgeWidget(widget,item.querySelector('.information-widget-body'),'latest');}
  });
  function weatherLabel(code){const map={0:'晴',1:'大致晴朗',2:'多云',3:'阴',45:'雾',48:'雾凇',51:'毛毛雨',53:'毛毛雨',55:'毛毛雨',61:'小雨',63:'中雨',65:'大雨',71:'小雪',73:'中雪',75:'大雪',80:'阵雨',81:'阵雨',82:'强阵雨',95:'雷雨',96:'雷雨',99:'雷雨'};return map[Number(code)]||'当前天气';}

  function whiteboardUntransformedRect(canvas){
    const visual=canvas.getBoundingClientRect(),scale=Math.max(1,whiteboardViewport.scale||1),width=visual.width/scale,height=visual.height/scale;
    const centerX=visual.left+visual.width/2-(whiteboardViewport.x||0),centerY=visual.top+visual.height/2-(whiteboardViewport.y||0);
    return{left:centerX-width/2,top:centerY-height/2,width,height,centerX,centerY};
  }
  function applyWhiteboardViewport(){
    const value=whiteboardViewport.scale<=1.001?'':`translate3d(${whiteboardViewport.x}px,${whiteboardViewport.y}px,0) scale(${whiteboardViewport.scale})`;
    for(const canvas of [$('#display-whiteboard-canvas'),$('#display-whiteboard-remote-canvas'),$('#display-whiteboard-live-canvas')])if(canvas){canvas.style.transformOrigin='50% 50%';canvas.style.transform=value;}
    document.body.classList.toggle('whiteboard-zoom-active',whiteboardViewport.scale>1.001);
  }
  function clampWhiteboardViewport(scale,x,y){
    const base=whiteboardViewport.base;const nextScale=Math.max(1,Math.min(4,scale));if(nextScale<=1.001)return{scale:1,x:0,y:0};
    const maxX=base?base.width*(nextScale-1)/2:0,maxY=base?base.height*(nextScale-1)/2:0;
    return{scale:nextScale,x:Math.max(-maxX,Math.min(maxX,x)),y:Math.max(-maxY,Math.min(maxY,y))};
  }
  function resetWhiteboardViewport(){whiteboardViewport.pointers.clear();whiteboardViewport.gesture=null;whiteboardViewport.base=null;whiteboardViewport.scale=1;whiteboardViewport.x=0;whiteboardViewport.y=0;applyWhiteboardViewport();}
  function canvasPixelRatio(rect){const area=Math.max(1,rect.width*rect.height);return Math.max(.75,Math.min(2,window.devicePixelRatio||1,Math.sqrt(16000000/area)));}
  function drawWhiteboard(){
    const canvas=$('#display-whiteboard-canvas');if(!canvas)return;const rect=whiteboardUntransformedRect(canvas);if(rect.width<1||rect.height<1)return;
    const ratio=canvasPixelRatio(rect);const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const live=$('#display-whiteboard-live-canvas');if(live&&(live.width!==width||live.height!==height)){live.width=width;live.height=height;}
    const remoteCanvas=$('#display-whiteboard-remote-canvas');if(remoteCanvas&&(remoteCanvas.width!==width||remoteCanvas.height!==height)){remoteCanvas.width=width;remoteCanvas.height=height;}
    const screen=$('#whiteboard-screen');const page=whiteboardDocument.pages?.find(item=>item.id===whiteboardDocument.active_page_id)||whiteboardDocument.pages?.[0];
    if(screen){const background=page?.background||'white',customColor=page?.background_color||'#FFFFFF';screen.dataset.background=background;screen.style.setProperty('--whiteboard-custom-background',customColor);const rgb=background==='custom'?customColor.match(/[a-f\d]{2}/ig)?.map(value=>parseInt(value,16))||[255,255,255]:null;const dark=background==='green'||background==='graphite'||background==='blue'||Boolean(rgb&&rgb[0]*.299+rgb[1]*.587+rgb[2]*.114<145);screen.dataset.backgroundTone=dark?'dark':'light';$('#display-whiteboard-title').textContent=whiteboardDocument.name||'课堂白板';$('#display-whiteboard-sync').textContent=whiteboardLocalActive?'本地占用 · 不上传':'本地保存 · 不上传';$('#display-whiteboard-background').value=background;$('#display-whiteboard-background-color').value=customColor;for(const button of document.querySelectorAll('[data-background-preset]'))button.setAttribute('aria-pressed',String(button.dataset.backgroundPreset===background));$('#display-whiteboard-page-count').textContent=`${Math.max(1,(whiteboardDocument.pages||[]).findIndex(item=>item.id===page?.id)+1)} / ${Math.max(1,whiteboardDocument.pages?.length||1)}`;const thumbnails=$('#display-whiteboard-pages-panel');if(thumbnails&&!thumbnails.hidden&&thumbnails.dataset.closing!=='true')renderWhiteboardPageThumbnails();}
    const context=canvas.getContext('2d');if(!context)return;context.clearRect(0,0,width,height);
    for(const stroke of page?.strokes||whiteboardDocument.strokes||[]){drawWhiteboardStroke(context,stroke,width,height,ratio);}
    if(displayWhiteboardDrawing?.stroke?.tool==='eraser')drawWhiteboardStroke(context,displayWhiteboardDrawing.stroke,width,height,ratio);
    drawRemoteWhiteboardLayer(width,height,ratio);
    if(!whiteboardResizeObserver&&'ResizeObserver'in window){whiteboardResizeObserver=new ResizeObserver(()=>drawWhiteboard());whiteboardResizeObserver.observe(canvas);}
  }
  function renderWhiteboardPageThumbnails(){
    const host=$('#display-whiteboard-page-thumbnails');if(!host)return;
    const doc=normalizeClientWhiteboard(whiteboardDocument),fragment=document.createDocumentFragment();
    doc.pages.forEach((page,index)=>{
      const card=document.createElement('article');card.className=`display-whiteboard-page-card${page.id===doc.active_page_id?' is-active':''}`;card.dataset.pageId=page.id;
      const select=document.createElement('button');select.type='button';select.className='display-whiteboard-page-select';select.dataset.pageSelect=page.id;select.setAttribute('aria-pressed',String(page.id===doc.active_page_id));select.setAttribute('aria-label',`打开第 ${index+1} 页`);
      const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;const context=canvas.getContext('2d');const background=page.background==='custom'?page.background_color:({white:'#fff',warm:'#F6F1E7',gray:'#E9EBEE',green:'#253B30',graphite:'#191B1F',blue:'#202C3C'})[page.background]||'#fff';context.fillStyle=background;context.fillRect(0,0,canvas.width,canvas.height);
      for(const stroke of page.strokes||[])drawWhiteboardStroke(context,stroke,canvas.width,canvas.height,1);
      const meta=document.createElement('span');meta.className='display-whiteboard-page-meta';meta.append(Object.assign(document.createElement('strong'),{textContent:page.name||`第 ${index+1} 页`}),Object.assign(document.createElement('small'),{textContent:`${(page.strokes||[]).length} 笔`}));select.append(canvas,meta);
      const actions=document.createElement('div');actions.className='display-whiteboard-page-order';
      for(const [direction,iconName,label] of [[-1,'arrow-up','上移页面'],[1,'arrow-down','下移页面']]){const button=document.createElement('button');button.type='button';button.dataset.pageShift=String(direction);button.dataset.pageId=page.id;button.disabled=index===0&&direction<0||index===doc.pages.length-1&&direction>0;button.setAttribute('aria-label',`${label}：${page.name||`第 ${index+1} 页`}`);const icon=document.createElement('span');icon.dataset.lucide=iconName;button.append(icon);actions.append(button);}
      card.append(select,actions);fragment.append(card);
    });
    host.replaceChildren(fragment);
    for(const placeholder of host.querySelectorAll('[data-lucide]')){const image=document.createElement('img');image.className='ui-icon';image.src=`/assets/icons/${placeholder.dataset.lucide}.svg`;image.alt='';image.setAttribute('aria-hidden','true');placeholder.replaceWith(image);}
  }
  function drawRemoteWhiteboardLayer(width,height,ratio){
    const canvas=$('#display-whiteboard-remote-canvas');if(!canvas)return;const context=canvas.getContext('2d');if(!context)return;
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    context.clearRect(0,0,width,height);const page=remoteWhiteboardDocument.pages?.find(item=>item.id===remoteWhiteboardDocument.active_page_id)||remoteWhiteboardDocument.pages?.[0];
    for(const stroke of page?.strokes||remoteWhiteboardDocument.strokes||[])drawWhiteboardStroke(context,stroke,width,height,ratio);
  }
  function brushStyle(tool,width,pressure,opacity=100){const p=Number(pressure)>0?Math.max(.15,Math.min(1,Number(pressure))):.5;let style;if(tool==='marker')style={width:width*2.15,alpha:.34};else if(tool==='pencil')style={width:width*.78,alpha:.64};else if(tool==='ballpoint')style={width:width*.72,alpha:.92};else if(tool==='brush')style={width:width*(.45+p*1.25),alpha:.9};else if(tool==='pen')style={width:width*(.68+p*.64),alpha:.98};else style={width,alpha:1};style.alpha*=Math.max(.2,Math.min(1,(Number(opacity)||100)/100));return style;}
  function drawWhiteboardSegment(context,stroke,a,b,width,height,ratio=1){const style=brushStyle(stroke.tool,Number(stroke.width)||4,(Number(a?.p)||Number(b?.p)||.5),stroke.opacity);context.save();context.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':stroke.tool==='marker'?'multiply':'source-over';context.globalAlpha=style.alpha;context.strokeStyle=stroke.color||'#202020';context.lineWidth=style.width*ratio;context.lineCap='round';context.lineJoin='round';context.beginPath();context.moveTo(a.x*width,a.y*height);context.lineTo(b.x*width,b.y*height);context.stroke();context.restore();}
  function drawWhiteboardStroke(context,stroke,width,height,ratio=1){
    const points=stroke?.points||[];if(!points.length)return;context.save();context.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':stroke.tool==='marker'?'multiply':'source-over';context.strokeStyle=stroke.color||'#202020';context.fillStyle=stroke.color||'#202020';context.lineCap='round';context.lineJoin='round';const style=brushStyle(stroke.tool,Number(stroke.width)||4,points[0].p,stroke.opacity);context.globalAlpha=style.alpha;context.lineWidth=style.width*ratio;const first=points[0],last=points.at(-1);
    if(stroke.tool==='text'){const family=typeof stroke.font_family==='string'&&stroke.font_family.trim()?stroke.font_family:'"OPPO Sans 4.0",system-ui,sans-serif';context.font=`${Math.max(16,Number(stroke.font_size)||Number(stroke.width||4)*8)*ratio}px ${family}`;context.textBaseline='top';context.fillText(stroke.text||'',first.x*width,first.y*height,width*.8);context.restore();return;}
    const geometry=window.ClassNoteWhiteboardGeometry;
    if(geometry?.SHAPE_TOOLS.has(stroke.tool)){geometry.drawGeometry(context,stroke,width,height,ratio);context.restore();return;}
    if(points.length===1){context.beginPath();context.arc(first.x*width,first.y*height,Math.max(1,context.lineWidth/2),0,Math.PI*2);context.fill();context.restore();return;}
    if(!window.ClassNoteWhiteboardGeometry?.SHAPE_TOOLS.has(stroke.tool)&&!['line','arrow','rect','ellipse'].includes(stroke.tool)){for(let index=1;index<points.length;index++)drawWhiteboardSegment(context,stroke,points[index-1],points[index],width,height,ratio);context.restore();return;}
    context.beginPath();context.moveTo(first.x*width,first.y*height);
    if(['line','arrow','rect','ellipse'].includes(stroke.tool)&&points.length>1){if(stroke.tool==='line'||stroke.tool==='arrow'){context.lineTo(last.x*width,last.y*height);if(stroke.tool==='arrow'){const angle=Math.atan2((last.y-first.y)*height,(last.x-first.x)*width),size=Math.max(10,Number(stroke.width||4)*3)*ratio;context.lineTo(last.x*width-size*Math.cos(angle-.5),last.y*height-size*Math.sin(angle-.5));context.moveTo(last.x*width,last.y*height);context.lineTo(last.x*width-size*Math.cos(angle+.5),last.y*height-size*Math.sin(angle+.5));}}else if(stroke.tool==='rect'){context.rect(first.x*width,first.y*height,(last.x-first.x)*width,(last.y-first.y)*height);}else context.ellipse((first.x+last.x)*width/2,(first.y+last.y)*height/2,Math.abs(last.x-first.x)*width/2,Math.abs(last.y-first.y)*height/2,0,0,Math.PI*2);}else for(const point of points.slice(1))context.lineTo(point.x*width,point.y*height);context.stroke();context.restore();
  }
  function normalizeClientWhiteboard(value){
    const source=value&&typeof value==='object'?value:{};const inputPages=Array.isArray(source.pages)&&source.pages.length?source.pages:[{id:'page_1',name:'第 1 页',background:'white',background_color:'#FFFFFF',strokes:Array.isArray(source.strokes)?source.strokes:[],redo:Array.isArray(source.redo)?source.redo:[]}];const pages=inputPages.map(page=>({...page,background_color:/^#[0-9a-f]{6}$/i.test(String(page.background_color||''))?String(page.background_color).toUpperCase():'#FFFFFF',strokes:Array.isArray(page.strokes)?page.strokes:[],redo:Array.isArray(page.redo)?page.redo:[],clear_backup:Array.isArray(page.clear_backup)?page.clear_backup:[],clear_redo:page.clear_redo===true}));
    const active=pages.find(page=>page.id===source.active_page_id)||pages[0];return{...source,name:source.name||'课堂白板',mode:source.mode==='annotation'?'annotation':'board',pages,active_page_id:active.id,strokes:active.strokes||[],redo:active.redo||[],annotations:Array.isArray(source.annotations)?source.annotations:[],operation_ids:Array.isArray(source.operation_ids)?source.operation_ids:[]};
  }
  const whiteboardLocalKey=`classnote.whiteboard.local.v2.${terminalId}`;
  const whiteboardLegacyKey=`classnote.whiteboard.outbox.v1.${terminalId}`;
  try{
    const cached=localStorage.getItem(whiteboardLocalKey)||localStorage.getItem(`${whiteboardLegacyKey}.document`);
    if(cached)whiteboardDocument=normalizeClientWhiteboard(JSON.parse(cached));
    // Old outboxes contained local strokes intended for upload. Keep their
    // document locally, but never replay those queued operations to the server.
    localStorage.removeItem(whiteboardLegacyKey);
  }catch{}
  function saveWhiteboardOffline(){try{localStorage.setItem(whiteboardLocalKey,JSON.stringify(whiteboardDocument));}catch{setWhiteboardStatus('本地存储空间不足');}}
  function activeWhiteboardPage(){whiteboardDocument=normalizeClientWhiteboard(whiteboardDocument);return whiteboardDocument.pages.find(page=>page.id===whiteboardDocument.active_page_id)||whiteboardDocument.pages[0];}
  function applyWhiteboardLocal(action,extra={}){
    const page=activeWhiteboardPage();
    if(action==='push'){page.strokes.push(extra.stroke);page.redo=[];page.clear_redo=false;}
    else if(action==='undo'){if(page.strokes.length){const stroke=page.strokes.pop();if(stroke)page.redo.push(stroke);}else if(page.clear_backup.length){page.strokes=page.clear_backup;page.clear_backup=[];page.redo=[];page.clear_redo=true;}}
    else if(action==='redo'){if(page.clear_redo){page.clear_backup=page.strokes.slice(-1500);page.strokes=[];page.redo=[];page.clear_redo=false;}else{const stroke=page.redo.pop();if(stroke)page.strokes.push(stroke);}}
    else if(action==='clear'){page.clear_backup=page.strokes.slice(-1500);page.strokes=[];page.redo=[];page.clear_redo=false;}
    else if(action==='page_create'||action==='page_duplicate'){const copy=action==='page_duplicate';const next={id:`page_${crypto.randomUUID().replaceAll('-','')}`,name:`第 ${whiteboardDocument.pages.length+1} 页`,background:page.background,background_color:page.background_color,strokes:copy?JSON.parse(JSON.stringify(page.strokes)):[],redo:[],clear_backup:[],clear_redo:false};whiteboardDocument.pages.splice(whiteboardDocument.pages.indexOf(page)+1,0,next);whiteboardDocument.active_page_id=next.id;}
    else if(action==='page_select'){if(whiteboardDocument.pages.some(item=>item.id===extra.page_id))whiteboardDocument.active_page_id=extra.page_id;}
    else if(action==='page_delete'){if(whiteboardDocument.pages.length>1){whiteboardDocument.pages=whiteboardDocument.pages.filter(item=>item.id!==extra.page_id);if(whiteboardDocument.active_page_id===extra.page_id)whiteboardDocument.active_page_id=whiteboardDocument.pages.at(-1).id;}}
    else if(action==='page_reorder'&&Array.isArray(extra.page_ids)){whiteboardDocument.pages=extra.page_ids.map(id=>whiteboardDocument.pages.find(item=>item.id===id)).filter(Boolean);}
    else if(action==='page_rename'){const target=whiteboardDocument.pages.find(item=>item.id===(extra.page_id||whiteboardDocument.active_page_id));if(target)target.name=String(extra.name||target.name).slice(0,80);}
    else if(action==='rename'){whiteboardDocument.name=String(extra.name||whiteboardDocument.name).slice(0,80);}
    else if(action==='background'){page.background=extra.background;if(/^#[0-9a-f]{6}$/i.test(String(extra.background_color||'')))page.background_color=extra.background_color.toUpperCase();}
    else if(action==='set_mode'){whiteboardDocument.mode=extra.mode;}
    else if(action==='annotation_push'){const target=extra.target||{};const key=`${target.entry_id||''}:${target.version||''}:${target.page||1}:${target.media_id||''}`;let item=whiteboardDocument.annotations.find(record=>record.key===key);if(!item){item={id:`annotation_${crypto.randomUUID().replaceAll('-','')}`,key,target,strokes:[]};whiteboardDocument.annotations.push(item);}item.strokes.push(extra.stroke);}
    else if(action==='annotation_undo'){whiteboardDocument.annotations.find(record=>record.key===extra.target_key)?.strokes.pop();}
    else if(action==='annotation_clear'){whiteboardDocument.annotations=whiteboardDocument.annotations.filter(record=>record.key!==extra.target_key);}
    if(['page_create','page_duplicate','page_select','page_delete','page_reorder'].includes(action))resetWhiteboardViewport();
    whiteboardDocument.strokes=activeWhiteboardPage().strokes;whiteboardDocument.redo=activeWhiteboardPage().redo;saveWhiteboardOffline();drawWhiteboard();renderAnnotationLayer();
  }
  function postWhiteboardAction(action,extra={}){
    if(!settings.local_controls_enabled){setWhiteboardStatus('本地操作已锁定');showLocalFeedback('本地课堂操作已由管理端锁定。');return Promise.resolve(null);}
    applyWhiteboardLocal(action,extra);setWhiteboardStatus('本地已保存 · 不上传');return Promise.resolve({local:true});
  }
  function queueWhiteboardAction(action,extra={}){return postWhiteboardAction(action,extra);}
  function setWhiteboardStatus(value){const status=$('#display-whiteboard-sync');if(status)status.textContent=value;}
  async function setWhiteboardLocalOwnership(active){
    const next=Boolean(active)&&document.body.dataset.displayMode==='whiteboard';if(next===whiteboardLocalActive)return;
    whiteboardLocalActive=next;setWhiteboardStatus(next?'本地占用 · 不上传':'本地已保存 · 不上传');
    if(terminalKind==='preview'||!terminalId||!terminalToken)return;
    try{await getJSON('/api/display/whiteboard/ownership',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:next})});}
    catch(error){if(next){
      // Local ownership is enforced locally even while disconnected. Do not
      // drop it on a report failure: otherwise a reconnect heartbeat could
      // accidentally offer the board to a remote drawer mid-lesson.
      showLocalFeedback(error.message||'本地白板仍可使用，连接恢复后会更新占用状态。');
    }}
  }
  function renderAnnotationLayer(){
    const canvas=$('#display-annotation-canvas');if(!canvas)return;const active=annotationModeActive;canvas.hidden=!active;document.body.classList.toggle('is-annotating',active);if(!active){if(canvas.width!==1||canvas.height!==1){canvas.width=1;canvas.height=1;}return;}
    const mode=document.body.dataset.displayMode;const current=pages[selectedPage-1];
    const mediaItem=mode==='media'?mediaQueue[mediaIndex]:null;
    const mediaAnchor=mediaItem?.kind==='image'?((mediaImageSlot===0?$('#media-image'):mediaImageSlot===1?$('#media-image-buffer'):null))
      :mediaItem?.kind==='pdf'?$('#media-pdf'):mediaItem?.kind==='video'?$('#media-video'):null;
    const anchor=mediaAnchor||current||$('#note-card');const rect=anchor?.getBoundingClientRect();if(!rect||rect.width<1||rect.height<1)return;
    canvas.style.left=`${rect.left}px`;canvas.style.top=`${rect.top}px`;canvas.style.width=`${rect.width}px`;canvas.style.height=`${rect.height}px`;
    const ratio=canvasPixelRatio(rect);const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const ctx=canvas.getContext('2d');ctx.clearRect(0,0,width,height);const entry=entries.find(item=>Number(item.id)===Number(selectedId));const version=contentFingerprint(entry);const mediaId=mediaItem?.media_id||'';const targetKey=`${selectedId||''}:${version}:${selectedPage}:${mediaId}`;
    const annotation=whiteboardDocument.annotations?.find(item=>item.key===targetKey);for(const stroke of annotation?.strokes||[])drawWhiteboardStroke(ctx,stroke,width,height,ratio);
    if(annotationDrawing)drawWhiteboardStroke(ctx,annotationDrawing.stroke,width,height,ratio);
  }
  function isElementVisible(element){return Boolean(element&&!element.hidden&&element.getClientRects().length);}
  function localDockTool(name){
    const selector=`[data-local-tool="${name}"]`;
    const roots=document.body.dataset.displayMode==='whiteboard'?[$('#display-whiteboard-dock'),$('#classroom-local-toolbar')]:[$('#classroom-local-toolbar'),$('#display-whiteboard-dock')];
    for(const root of roots){const candidate=root?.querySelector(selector);if(isElementVisible(candidate))return candidate;}
    return null;
  }
  function positionPanelAbove(panel,anchor){
    if(!panel)return;
    const viewport=window.visualViewport,margin=12,maxWidth=Math.max(1,Math.min(640,(viewport?.width||innerWidth)-margin*2));
    const isCenterPanel=panel.id==='classroom-tools-panel'||panel.id==='display-local-library';
    const measured=panel.getBoundingClientRect().width||Math.min(isCenterPanel?640:540,maxWidth);
    const width=Math.min(maxWidth,measured);
    const viewportLeft=viewport?.offsetLeft||0,viewportWidth=viewport?.width||innerWidth;
    const dock=anchor?.closest?.('.classroom-local-toolbar,.display-whiteboard-dock,.display-annotation-toolbar')
      || (document.body.dataset.displayMode==='whiteboard'?$('#display-whiteboard-dock'):$('#classroom-local-toolbar'));
    const dockTop=dock?.getBoundingClientRect().top;
    const bottom=Number.isFinite(dockTop)?Math.max(margin,innerHeight-dockTop+6):Math.max(margin,innerHeight-(anchor?.getBoundingClientRect().top||innerHeight)+10);
    const anchorRect=anchor?.getBoundingClientRect();
    const proposedLeft=!isCenterPanel&&anchorRect?anchorRect.left+anchorRect.width/2-width/2:viewportLeft+(viewportWidth-width)/2;
    const left=Math.max(viewportLeft+margin,Math.min(proposedLeft,viewportLeft+viewportWidth-width-margin));
    if(isCenterPanel)panel.style.width=`${width}px`;else panel.style.removeProperty('width');
    panel.style.maxHeight=`min(72dvh,720px)`;
    panel.style.left=`${left}px`;panel.style.right='auto';panel.style.top='auto';panel.style.bottom=`${bottom}px`;panel.style.transform='none';
  }
  function repositionOpenPanels(){
    const panel=$('#classroom-tools-panel'),library=$('#display-local-library');
    if(!panel?.hidden&&activeLocalPanelAnchor)positionPanelAbove(panel,activeLocalPanelAnchor);
    if(!library?.hidden&&activeLocalPanelAnchor)positionPanelAbove(library,activeLocalPanelAnchor);
    for(const id of ['display-brush-panel','display-eraser-panel','display-background-panel','display-whiteboard-page-panel','display-whiteboard-pages-panel']){const open=$(`#${id}`);if(open&&!open.hidden&&activeWhiteboardPanelAnchor)positionPanelAbove(open,activeWhiteboardPanelAnchor);}
  }
  function closeWhiteboardPopovers({immediate=false}={}){
    for(const [id,triggerId] of [['display-brush-panel','display-brush-panel-toggle'],['display-eraser-panel','display-eraser-tool'],['display-background-panel','display-background-panel-toggle'],['display-whiteboard-page-panel','display-whiteboard-page-actions-toggle'],['display-whiteboard-pages-panel','display-whiteboard-page-count']]){
      const panel=$(`#${id}`),trigger=$(`#${triggerId}`);
      if(panel&&immediate){panel._panelMotion?.cancel();panel._panelMotion=null;panel.hidden=true;panel.dataset.closing='false';panel.style.pointerEvents='';}
      else if(panel)setWhiteboardPopoverVisibility(panel,false);
      if(trigger)trigger.setAttribute('aria-expanded','false');
    }
    activeWhiteboardPanelAnchor=null;
  }
  function setWhiteboardPopoverVisibility(panel,visible){
    if(!panel)return;
    panel._panelMotion?.cancel();panel._panelMotion=null;
    if(visible){panel.dataset.closing='false';panel.hidden=false;panel.style.pointerEvents='';if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.body.classList.contains('reduce-motion')){panel._panelMotion=panel.animate([{opacity:0,transform:'translateY(7px) scale(.985)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:200,easing:'cubic-bezier(.22,1,.36,1)'});panel._panelMotion.onfinish=()=>{panel._panelMotion=null;};}return;}
    if(panel.hidden||panel.dataset.closing==='true')return;
    panel.dataset.closing='true';panel.style.pointerEvents='none';
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('reduce-motion')){panel.hidden=true;panel.dataset.closing='false';panel.style.pointerEvents='';return;}
    const animation=panel.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(5px) scale(.99)'}],{duration:140,easing:'cubic-bezier(.4,0,1,1)'});panel._panelMotion=animation;
    animation.onfinish=()=>{if(panel._panelMotion!==animation)return;panel.hidden=true;panel.dataset.closing='false';panel.style.pointerEvents='';panel._panelMotion=null;};
  }
  function toggleWhiteboardPopover(panelId,trigger){
    const panel=$(`#${panelId}`);if(!panel)return;const wasOpen=!panel.hidden&&panel.dataset.closing!=='true';
    // Whiteboard panels are mutually exclusive. Remove the previous layer
    // before opening another so a parent/child choice never overlaps.
    closeWhiteboardPopovers({immediate:!wasOpen});if(wasOpen)return;
    if(panelId==='display-whiteboard-pages-panel')renderWhiteboardPageThumbnails();
    setToolsPanel(false);const library=$('#display-local-library');if(library)library.hidden=true;
    setWhiteboardPopoverVisibility(panel,true);activeWhiteboardPanelAnchor=trigger;trigger?.setAttribute('aria-expanded','true');positionPanelAbove(panel,trigger);
  }
  function closeLocalPanels(event){
    const target=event?.target;
    if(target?.closest?.('.classroom-local-toolbar,.display-whiteboard-dock,.display-whiteboard-pages-control,.classroom-tools-panel,.display-local-library,.display-whiteboard-page-panel,.display-whiteboard-pages-panel,.display-brush-panel,.display-eraser-panel,.display-background-panel'))return;
    const panel=$('#classroom-tools-panel'),library=$('#display-local-library');let didClose=false,closedWhiteboard=false;
    if(['display-brush-panel','display-eraser-panel','display-background-panel','display-whiteboard-page-panel','display-whiteboard-pages-panel'].some(id=>{const node=$(`#${id}`);return node&&!node.hidden&&node.dataset.closing!=='true';})){closeWhiteboardPopovers();didClose=true;closedWhiteboard=true;}
    if(panel&&!panel.hidden){panel.hidden=true;document.body.classList.remove('tools-open');didClose=true;}
    if(library&&!library.hidden){library.hidden=true;didClose=true;}
    if(!didClose)return;
    if(!closedWhiteboard)closeWhiteboardPopovers();activeLocalPanelAnchor=null;activeLocalPanelName='';sendHeartbeat();
    // Closing a transient panel never consumes the same pointerdown that starts
    // a pen stroke. Let the event reach the canvas target and its pointer capture.
  }
  function showLocalFeedback(message){const feedback=$('#display-local-feedback');if(!feedback)return;feedback.textContent=message;feedback.hidden=false;window.clearTimeout(feedback._hideTimer);feedback._hideTimer=window.setTimeout(()=>{feedback.hidden=true;},4000);}
  async function requestLocalMode(mode){
    if(!settings.local_controls_enabled){showLocalFeedback('大屏本地课堂操作已由管理端锁定。');return false;}
    try{const result=await getJSON('/api/display/local-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mode',mode})});showLocalFeedback('已发送切换请求，等待大屏确认。');void refresh();return result;}
    catch(error){showLocalFeedback(error.message||'展示模式切换失败。');return false;}
  }
  async function requestLocalSetting(key,value){
    if(!settings.local_controls_enabled){showLocalFeedback('大屏本地课堂操作已由管理端锁定。');return false;}
    try{const result=await getJSON('/api/display/local-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'setting',key,value})});showLocalFeedback('设置已发送，等待大屏确认。');void refresh();return result;}
    catch(error){showLocalFeedback(error.message||'展示控制失败。');return false;}
  }
  function setToolsPanel(open,view='home',trigger=null){
    const panel=$('#classroom-tools-panel');if(!panel)return;if(open){closeWhiteboardPopovers();$('#display-local-library').hidden=true;}panel.hidden=!open;document.body.classList.toggle('tools-open',open);if(!open){panel.dataset.view='home';activeLocalPanelAnchor=null;activeLocalPanelName='';sendHeartbeat();return;}
    panel.dataset.view=view;const home=$('#classroom-tools-home');if(home)home.hidden=view!=='home';
    const title=$('#classroom-tools-title');if(title)title.textContent=({home:'课堂工具',display:'展示模式',timer:'课堂计时',controls:'终端控制'})[view]||'课堂工具';
    const back=$('#classroom-tools-back');if(back)back.hidden=view==='home';
    for(const section of panel.querySelectorAll('[data-tools-view]')){if(section===home)continue;section.hidden=section.dataset.toolsView!==view;}
    if(open){activeLocalPanelName=view==='home'?'tools':view;activeLocalPanelAnchor=trigger&&!trigger.closest('#classroom-tools-panel')?trigger:localDockTool(activeLocalPanelName);positionPanelAbove(panel,activeLocalPanelAnchor);wakeDisplayControls();window.requestAnimationFrame(()=>positionPanelAbove(panel,activeLocalPanelAnchor));if(view==='timer')updateLocalTimerStatus();panel.querySelector('button:not([hidden])')?.focus();}sendHeartbeat();
  }
  function setAnnotationMode(active){
    if(active&&(!settings.local_controls_enabled||terminalKind==='preview')){showLocalFeedback(terminalKind==='preview'?'布局预览不支持本地批注。':'大屏本地课堂操作已由管理端锁定。');return;}
    if(active&&document.body.dataset.displayMode==='whiteboard'){showLocalFeedback('请先返回知识展示，再开启屏幕批注。');return;}
    if(active){setToolsPanel(false);setSpotlight(false);setMagnifier(false);}
    if(active&&!annotationModeActive){annotationResumeAuto=Boolean(nextAutoDisplayTask())&&!autoDisplayPaused;if(annotationResumeAuto)toggleAutoDisplayPause();}
    annotationModeActive=active;const toolbar=$('#display-annotation-toolbar');if(toolbar)toolbar.hidden=!active;renderAnnotationLayer();
    document.body.classList.toggle('is-annotating',active);
    if(active){window.clearTimeout(controlsIdleTimer);document.body.classList.remove('controls-awake');cancelAnnotationPointer();}
    sendHeartbeat();
    if(!active&&annotationResumeAuto&&autoDisplayPaused){annotationResumeAuto=false;toggleAutoDisplayPause();}
  }
  async function enterLocalWhiteboard(){
    if(terminalKind==='preview'){showLocalFeedback('布局预览不支持本地白板操作。');return;}
    if(!settings.local_controls_enabled){showLocalFeedback('大屏本地课堂操作已由管理端锁定。');return;}
    if(document.body.dataset.displayMode!=='whiteboard'){
      const previousMode=document.body.dataset.displayMode||settings.mode||'standard';
      const result=await requestLocalMode('whiteboard');if(!result)return;
      localModeRestore={mode:previousMode,revision:Number(result.command?.revision||0)};
      try{sessionStorage.setItem(`classnote.local-mode.${terminalId}`,JSON.stringify(localModeRestore));}catch{}
    }
    void postWhiteboardAction('set_mode',{mode:'board'});setToolsPanel(false);window.clearTimeout(controlsIdleTimer);document.body.classList.remove('controls-awake');
  }
  function savePendingLocalModeRestore(value){
    localModeRestorePending=value;
    try{if(value)localStorage.setItem(localModeRestorePendingKey,JSON.stringify(value));else localStorage.removeItem(localModeRestorePendingKey);}catch{}
  }
  async function syncPendingLocalModeRestore(){
    const pending=localModeRestorePending;
    if(!pending||pending.requested||localModeRestoreSyncBusy||terminalKind==='preview')return;
    localModeRestoreSyncBusy=true;
    try{
      const latest=await getJSON('/api/display/state');
      const revision=Number(latest.config_revision||0);
      if(latest.settings?.mode!== 'whiteboard'||revision!==Number(pending.revision)){
        // A newer server state wins. If it already matches the local request,
        // merely clear the retry record; otherwise let normal refresh apply it.
        savePendingLocalModeRestore(null);
        if(latest.settings?.mode!==pending.mode){localModeOverride=false;localModeOverrideMode='';}
        return;
      }
      const result=await getJSON('/api/display/local-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mode',mode:pending.mode})});
      savePendingLocalModeRestore({...pending,requested:true,command_id:result.command?.command_id||''});
      void refresh();
    }catch{
      // The local exit is already complete. Keep the pending record and retry
      // after the next successful poll or an online/pageshow event.
    }finally{localModeRestoreSyncBusy=false;}
  }
  async function exitLocalWhiteboard(){
    if(document.body.dataset.displayMode!=='whiteboard')return;
    if(displayWhiteboardDrawing)finishWhiteboardPointer({pointerId:displayWhiteboardDrawing.pointerId});
    try{localModeRestore=localModeRestore||JSON.parse(sessionStorage.getItem(`classnote.local-mode.${terminalId}`)||'null');}catch{}
    const restore=['standard','immersive','desktop_clock','countdown','information','media'].includes(localModeRestore?.mode)?localModeRestore.mode:'standard';
    const revision=Number.isSafeInteger(Number(localModeRestore?.revision))?Number(localModeRestore.revision):Math.max(0,stateRevision);
    savePendingLocalModeRestore({mode:restore,revision,requested:false,created_at:Date.now()});
    localModeOverride=true;localModeOverrideMode=restore;
    // Exit locally before any network request. Strokes remain in the per-device
    // local document and are restored unchanged the next time whiteboard opens.
    applySettings();closeWhiteboardPopovers();setToolsPanel(false);resetWhiteboardViewport();
    localModeRestore=null;try{sessionStorage.removeItem(`classnote.local-mode.${terminalId}`);}catch{}
    showLocalFeedback('已返回展示；白板笔迹已自动保留。');
    sendHeartbeat();void syncPendingLocalModeRestore();
  }
  function updateLocalTimerStatus(){const host=$('#classroom-timer-state');if(!host)return;const status=settings.timer_status||settings.countdown_status||'idle';const seconds=Math.max(0,Math.ceil(countdownRemaining(Date.now())/1000));const label=status==='running'?'进行中':status==='paused'?'已暂停':status==='finished'?'已结束':'未开始';host.textContent=`${label} · ${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;const type=$('#classroom-timer-type');if(type&&document.activeElement!==type)type.value=settings.timer_type==='countup'?'countup':/考试/.test(settings.timer_title||settings.countdown_title||'')?'exam':'countdown';}
  async function localTimerAction(timerAction){
    if(terminalKind==='preview'){showLocalFeedback('布局预览不支持课堂计时操作。');return;}
    const startAction=timerAction==='start-floating'||timerAction==='start-fullscreen',selectedType=$('#classroom-timer-type')?.value||'countdown';
    const requestFullscreen=timerAction==='start-fullscreen',displayMode=requestFullscreen?'fullscreen':timerAction==='start-floating'?'floating':settings.timer_display_mode||'fullscreen';if(requestFullscreen){await toggleFullscreen();if(!fullscreenElement())return;timerAction='start';}else if(timerAction==='start-floating')timerAction='start';
    const timerType=startAction?(selectedType==='countup'?'countup':'countdown'):settings.timer_type==='countup'?'countup':'countdown';
    const duration=Number($('#classroom-timer-duration')?.value)||2700;const title=selectedType==='exam'&&startAction?'考试':$('#classroom-timer-title')?.value||'课堂练习';
    try{await getJSON('/api/display/local-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'timer',timer_action:timerAction,timer_type:timerType,display_mode:displayMode,duration_seconds:duration,title})});showLocalFeedback('计时操作已发送，等待大屏确认。');void refresh();}
    catch(error){showLocalFeedback(error.message||'计时操作失败。');}
  }
  function setSpotlight(active){
    const layer=$('#display-spotlight-layer');const aperture=$('#display-spotlight-aperture');if(!layer||!aperture)return;
    if(active&&(!settings.local_controls_enabled||terminalKind==='preview')){showLocalFeedback(terminalKind==='preview'?'布局预览不支持聚光灯。':'大屏本地课堂操作已由管理端锁定。');return;}
    layer.hidden=!active;document.body.classList.toggle('spotlight-active',active);
    if(active){setMagnifier(false);setAnnotationMode(false);const size=Number($('#display-spotlight-size')?.value)||280;aperture.style.width=`${size}px`;aperture.style.height=`${size}px`;aperture.style.left=`${Math.round(innerWidth/2)}px`;aperture.style.top=`${Math.round(innerHeight/2)}px`;updateSpotlightDim();wakeDisplayControls();}
    else spotlightDrag=null;sendHeartbeat();
  }
  function updateSpotlightDim(){const aperture=$('#display-spotlight-aperture');if(!aperture)return;const amount=(Number($('#display-spotlight-dim')?.value)||70)/100;aperture.style.boxShadow=`0 0 0 100vmax rgba(0,0,0,${amount})`;}
  function setMagnifier(active){
    const layer=$('#display-magnifier');const lens=$('#display-magnifier-lens');const content=$('#display-magnifier-content');if(!layer||!lens||!content)return;
    if(active&&(!settings.local_controls_enabled||terminalKind==='preview')){showLocalFeedback(terminalKind==='preview'?'布局预览不支持局部放大。':'大屏本地课堂操作已由管理端锁定。');return;}
    if(!active){layer.hidden=true;magnifierSource=null;content.replaceChildren();sendHeartbeat();return;}
    setSpotlight(false);setAnnotationMode(false);
    const isMedia=document.body.dataset.displayMode==='media';
    const source=isMedia?(mediaImageSlot===0?$('#media-image'):mediaImageSlot===1?$('#media-image-buffer'):null):$('#note-card');
    if(!source||source.hidden||isMedia&&(!source.complete||!source.naturalWidth)){showLocalFeedback(isMedia?'当前媒体不是已加载图片，放大镜仅支持图片和知识内容。':'当前没有可放大的教学内容。');return;}
    magnifierSource=source;content.replaceChildren();
    const clone=source.cloneNode(true);clone.removeAttribute('id');clone.setAttribute('aria-hidden','true');clone.style.width=`${source.getBoundingClientRect().width}px`;clone.style.height=`${source.getBoundingClientRect().height}px`;clone.style.maxWidth='none';clone.style.maxHeight='none';clone.style.margin='0';
    for(const media of clone.querySelectorAll('video,iframe')){const placeholder=document.createElement('div');placeholder.textContent=media.tagName==='VIDEO'?'视频内容':'PDF 页面';placeholder.style.cssText='display:grid;place-items:center;width:100%;height:100%;color:#ddd;background:#222';media.replaceWith(placeholder);}
    const sourceScroll=source.querySelector?.('#note-scroll');const cloneScroll=clone.querySelector?.('#note-scroll');if(sourceScroll&&cloneScroll)cloneScroll.scrollTop=sourceScroll.scrollTop;
    content.append(clone);content.style.width=`${source.getBoundingClientRect().width}px`;content.style.height=`${source.getBoundingClientRect().height}px`;
    layer.hidden=false;positionMagnifier({clientX:innerWidth/2,clientY:innerHeight/2});wakeDisplayControls();sendHeartbeat();
  }
  function positionMagnifier(event){
    if(!magnifierSource||$('#display-magnifier')?.hidden)return;
    const lens=$('#display-magnifier-lens');const content=$('#display-magnifier-content');const rect=magnifierSource.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const size=Math.min(lens.getBoundingClientRect().width||240,300);const x=Math.max(0,Math.min(rect.width,event.clientX-rect.left));const y=Math.max(0,Math.min(rect.height,event.clientY-rect.top));
    const left=Math.max(8,Math.min(innerWidth-size-8,event.clientX-size/2));const top=Math.max(8,Math.min(innerHeight-size-8,event.clientY-size/2));
    lens.style.left=`${left}px`;lens.style.top=`${top}px`;lens.style.transform='none';
    content.style.left=`${size/2-x*magnifierScale}px`;content.style.top=`${size/2-y*magnifierScale}px`;content.style.transform=`scale(${magnifierScale})`;
  }
  function beginSpotlightDrag(event){const aperture=$('#display-spotlight-aperture');if(!aperture||$('#display-spotlight-layer')?.hidden)return;event.preventDefault();const rect=aperture.getBoundingClientRect();spotlightDrag={pointerId:event.pointerId,offsetX:event.clientX-(rect.left+rect.width/2),offsetY:event.clientY-(rect.top+rect.height/2)};aperture.setPointerCapture?.(event.pointerId);}
  function moveSpotlight(event){if(!spotlightDrag||spotlightDrag.pointerId!==event.pointerId)return;const aperture=$('#display-spotlight-aperture');if(!aperture)return;const half=aperture.offsetWidth/2;aperture.style.left=`${Math.max(half,Math.min(innerWidth-half,event.clientX-spotlightDrag.offsetX))}px`;aperture.style.top=`${Math.max(half,Math.min(innerHeight-half,event.clientY-spotlightDrag.offsetY))}px`;}
  function whiteboardStrokeFromPointer(event,rect,tool,color,width,opacity=100){
    const points=[],coalesced=event.getCoalescedEvents?.(),samples=coalesced?.length?coalesced:[event];for(const sample of samples)points.push({x:Math.max(0,Math.min(1,(sample.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(sample.clientY-rect.top)/rect.height)),...(sample.pointerType==='pen'&&Number(sample.pressure)>0?{p:Math.max(.05,Math.min(1,Number(sample.pressure)))}:{})});
    return{tool,color,width,opacity:Math.max(20,Math.min(100,Number(opacity)||100)),points};
  }
  function whiteboardStrokeFromBoardPointer(event,rect,tool,color,width,opacity=100){
    const scale=Math.max(1,whiteboardViewport.scale),points=[],coalesced=event.getCoalescedEvents?.(),samples=coalesced?.length?coalesced:[event];
    for(const sample of samples)points.push({x:Math.max(0,Math.min(1,.5+(sample.clientX-rect.centerX-whiteboardViewport.x)/(rect.width*scale))),y:Math.max(0,Math.min(1,.5+(sample.clientY-rect.centerY-whiteboardViewport.y)/(rect.height*scale))),...(sample.pointerType==='pen'&&Number(sample.pressure)>0?{p:Math.max(.05,Math.min(1,Number(sample.pressure)))}:{})});
    return{tool,color,width,opacity:Math.max(20,Math.min(100,Number(opacity)||100)),points};
  }
  function beginWhiteboardViewportPointer(event){
    if(event.pointerType!=='touch'||!event.target.closest?.('#display-whiteboard-live-canvas'))return;
    const canvas=$('#display-whiteboard-live-canvas');if(!canvas)return;
    whiteboardViewport.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    try{canvas.setPointerCapture(event.pointerId);}catch{}
    if(whiteboardViewport.pointers.size>=2){
      if(displayWhiteboardDrawing){displayWhiteboardDrawing=null;const context=canvas.getContext('2d');context?.clearRect(0,0,canvas.width,canvas.height);}
      const rect=whiteboardUntransformedRect(canvas);whiteboardViewport.base={centerX:rect.centerX,centerY:rect.centerY,width:rect.width,height:rect.height};
      const [a,b]=[...whiteboardViewport.pointers.values()].slice(0,2),centerX=(a.x+b.x)/2,centerY=(a.y+b.y)/2,distance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),scale=Math.max(1,whiteboardViewport.scale);
      whiteboardViewport.gesture={type:'pinch',distance,scale,pointX:(centerX-rect.centerX-whiteboardViewport.x)/scale,pointY:(centerY-rect.centerY-whiteboardViewport.y)/scale};
      event.preventDefault();
    }else if(whiteboardViewport.scale>1.001){
      whiteboardViewport.gesture={type:'pan',startX:event.clientX,startY:event.clientY,x:whiteboardViewport.x,y:whiteboardViewport.y};
    }
  }
  function moveWhiteboardViewportPointer(event){
    if(!whiteboardViewport.pointers.has(event.pointerId))return;
    whiteboardViewport.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const gesture=whiteboardViewport.gesture;if(!gesture)return;
    const points=[...whiteboardViewport.pointers.values()];
    if(gesture.type==='pinch'&&points.length>=2){
      const [a,b]=points,centerX=(a.x+b.x)/2,centerY=(a.y+b.y)/2,distance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
      const base=whiteboardViewport.base,scale=Math.max(1,Math.min(4,gesture.scale*distance/gesture.distance));
      const next=clampWhiteboardViewport(scale,centerX-base.centerX-gesture.pointX*scale,centerY-base.centerY-gesture.pointY*scale);
      whiteboardViewport.scale=next.scale;whiteboardViewport.x=next.x;whiteboardViewport.y=next.y;applyWhiteboardViewport();
    }else if(gesture.type==='pan'&&points.length===1){
      const next=clampWhiteboardViewport(whiteboardViewport.scale,gesture.x+points[0].x-gesture.startX,gesture.y+points[0].y-gesture.startY);
      whiteboardViewport.x=next.x;whiteboardViewport.y=next.y;applyWhiteboardViewport();
    }
  }
  function endWhiteboardViewportPointer(event){
    if(!whiteboardViewport.pointers.has(event.pointerId))return;
    whiteboardViewport.pointers.delete(event.pointerId);const points=[...whiteboardViewport.pointers.values()];
    if(points.length===1&&whiteboardViewport.scale>1.001)whiteboardViewport.gesture={type:'pan',startX:points[0].x,startY:points[0].y,x:whiteboardViewport.x,y:whiteboardViewport.y};
    else if(points.length>=2){const canvas=$('#display-whiteboard-live-canvas'),rect=canvas?whiteboardUntransformedRect(canvas):whiteboardViewport.base,[a,b]=points.slice(0,2),centerX=(a.x+b.x)/2,centerY=(a.y+b.y)/2,distance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),scale=whiteboardViewport.scale;whiteboardViewport.gesture={type:'pinch',distance,scale,pointX:(centerX-rect.centerX-whiteboardViewport.x)/scale,pointY:(centerY-rect.centerY-whiteboardViewport.y)/scale};}
    else whiteboardViewport.gesture=null;
    if(whiteboardViewport.scale<=1.001){whiteboardViewport.scale=1;whiteboardViewport.x=0;whiteboardViewport.y=0;whiteboardViewport.base=null;applyWhiteboardViewport();}
  }
  function whiteboardInputAllowed(event){return !(event.pointerType==='touch'&&(settings.whiteboard_stylus_priority||!settings.whiteboard_finger_writing));}
  function smoothWhiteboardPoint(stroke,point){
    const previous=stroke.points.at(-1),mode=settings.whiteboard_smoothing||'standard';if(!previous||mode==='low-latency')return point;
    const amount=mode==='smooth'?.68:.86;return{x:previous.x+(point.x-previous.x)*amount,y:previous.y+(point.y-previous.y)*amount,...(point.p==null?{}:{p:(previous.p??point.p)+((point.p??previous.p)-(previous.p??point.p))*amount})};
  }
  async function finishWhiteboardPointer(event){
    if(!displayWhiteboardDrawing||displayWhiteboardDrawing.pointerId!==event.pointerId)return;
    const drawing=displayWhiteboardDrawing;displayWhiteboardDrawing=null;const text=drawing.tool==='text'?await window.ClassNoteUI.prompt('輸入板書文字：')||'':'';
    const live=$('#display-whiteboard-live-canvas');live?.getContext('2d')?.clearRect(0,0,live.width,live.height);
    if(drawing.tool==='text'&&!text.trim())return;
    queueWhiteboardAction('push',{stroke:{...drawing.stroke,text}});
  }
  function drawAnnotationPointer(event){
    const canvas=$('#display-annotation-canvas');if(!canvas||!annotationModeActive||!annotationDrawing||annotationDrawing.pointerId!==event.pointerId)return;const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const additions=whiteboardStrokeFromPointer(event,rect,annotationDrawing.stroke.tool,annotationDrawing.stroke.color,annotationDrawing.stroke.width).points;const ctx=canvas.getContext('2d'),ratio=canvas.width/rect.width;
    for(const rawPoint of additions){const point=smoothWhiteboardPoint(annotationDrawing.stroke,rawPoint),previous=annotationDrawing.stroke.points.at(-1);annotationDrawing.stroke.points.push(point);if(previous)drawWhiteboardSegment(ctx,annotationDrawing.stroke,previous,point,canvas.width,canvas.height,ratio);}
  }
  function finishAnnotationPointer(event){
    if(!annotationDrawing||(event?.pointerId!=null&&annotationDrawing.pointerId!==event.pointerId))return;const drawing=annotationDrawing;annotationDrawing=null;
    const entry=entries.find(item=>Number(item.id)===Number(selectedId));const mediaId=document.body.dataset.displayMode==='media'?mediaQueue[mediaIndex]?.media_id||'':'';
    const target={entry_id:selectedId,version:contentFingerprint(entry),page:selectedPage,media_id:mediaId};queueWhiteboardAction('annotation_push',{target,stroke:drawing.stroke});
  }
  function cancelAnnotationPointer(event){if(!annotationDrawing||(event?.pointerId!=null&&annotationDrawing.pointerId!==event.pointerId))return;annotationDrawing=null;renderAnnotationLayer();}
  function annotationTargetKey(){const entry=entries.find(item=>Number(item.id)===Number(selectedId));const mediaId=document.body.dataset.displayMode==='media'?mediaQueue[mediaIndex]?.media_id||'':'';return `${selectedId||''}:${contentFingerprint(entry)}:${selectedPage}:${mediaId}`;}
  function renderLocalLibrary(){
    const host=$('#display-local-library-list');if(!host)return;const fragment=document.createDocumentFragment();
    for(const entry of allEntries){const button=document.createElement('button');button.type='button';button.className=`display-local-library-item${Number(entry.id)===Number(selectedId)?' is-current':''}`;button.setAttribute('role','option');button.setAttribute('aria-selected',String(Number(entry.id)===Number(selectedId)));const date=document.createElement('time');date.textContent=formatDate(entry.date);const title=document.createElement('strong');title.textContent=entry.title||'无标题';button.append(date,title);button.addEventListener('click',()=>{selectEntry(entry,{animate:true});$('#display-local-library').hidden=true;});fragment.append(button);}
    host.replaceChildren(fragment);
  }
  function setLocalToolPanel(kind,trigger=null){const panel=$('#classroom-tools-panel');if(panel&&!panel.hidden&&panel.dataset.view===kind){setToolsPanel(false);return;}setToolsPanel(true,kind,trigger);}
  function pageMove(delta){const doc=normalizeClientWhiteboard(whiteboardDocument);const index=doc.pages.findIndex(page=>page.id===doc.active_page_id);const next=doc.pages[index+delta];if(next)void postWhiteboardAction('page_select',{page_id:next.id});}
  function reorderWhiteboardPage(delta){const doc=normalizeClientWhiteboard(whiteboardDocument);const index=doc.pages.findIndex(page=>page.id===doc.active_page_id),target=index+delta;if(index<0||target<0||target>=doc.pages.length)return;const ids=doc.pages.map(page=>page.id);[ids[index],ids[target]]=[ids[target],ids[index]];void postWhiteboardAction('page_reorder',{page_ids:ids});}
  function saveBrushProfiles(){try{localStorage.setItem(brushProfileKey,JSON.stringify(brushProfiles));}catch{}}
  function activeBrushProfile(){const tool=$('#display-whiteboard-tool')?.value||'pen';return brushProfiles[tool]||brushProfiles.pen;}
  function updateBrushPanelPreview(){const color=$('#display-whiteboard-color')?.value||'#24262B',width=Number($('#display-whiteboard-width')?.value)||4,opacity=Number($('#display-whiteboard-opacity')?.value)||100;const preview=$('#display-brush-preview');if(preview){preview.style.setProperty('--preview-color',color);preview.style.background=`linear-gradient(165deg,transparent 46%,${color} 47% ${47+Math.min(8,width*.35)}%,transparent ${48+Math.min(8,width*.35)}%)`;preview.style.opacity=String(opacity/100);}for(const button of document.querySelectorAll('[data-brush-color]'))button.setAttribute('aria-pressed',String(button.dataset.brushColor.toUpperCase()===color.toUpperCase()));for(const button of document.querySelectorAll('[data-brush-width]'))button.setAttribute('aria-pressed',String(Number(button.dataset.brushWidth)===width));const label=$('#display-whiteboard-opacity-value');if(label)label.value=label.textContent=`${opacity}%`;$('#display-brush-panel-toggle')?.style.setProperty('--current-brush-color',color);}
  function selectBrush(tool){if(!brushProfiles[tool]||tool==='eraser')return;const input=$('#display-whiteboard-tool');if(input)input.value=tool;lastDrawingBrushTool=tool;try{localStorage.setItem(activeBrushKey,tool);}catch{}hideEraserCursor();const profile=brushProfiles[tool];$('#display-whiteboard-color').value=profile.color;$('#display-whiteboard-width').value=String(profile.width);$('#display-whiteboard-opacity').value=String(profile.opacity??100);$('#display-brush-panel-toggle')?.setAttribute('aria-pressed','true');$('#display-eraser-tool')?.setAttribute('aria-pressed','false');for(const button of document.querySelectorAll('[data-brush-tool]'))button.setAttribute('aria-pressed',String(button.dataset.brushTool===tool));for(const button of document.querySelectorAll('[data-whiteboard-tool]'))button.setAttribute('aria-pressed',String(button.dataset.whiteboardTool===tool));updateBrushPanelPreview();}
  function rememberBrushProperty(){const tool=$('#display-whiteboard-tool')?.value;if(!brushProfiles[tool])return;brushProfiles[tool]={...brushProfiles[tool],color:$('#display-whiteboard-color').value,width:Number($('#display-whiteboard-width').value)||4,opacity:Math.max(20,Math.min(100,Number($('#display-whiteboard-opacity')?.value)||100))};saveBrushProfiles();updateBrushPanelPreview();}
  function openClassroomTool(name,trigger=null){
    if(terminalKind==='preview'){showLocalFeedback('布局预览不支持本地课堂操作。');return;}
    if(!settings.local_controls_enabled){showLocalFeedback('大屏本地课堂操作已由管理端锁定。');return;}
    if(name==='tools'){const panel=$('#classroom-tools-panel');setToolsPanel(panel?.hidden||panel.dataset.view!=='home','home',trigger);return;}
    if(name==='fullscreen'){void toggleFullscreen();return;}
    if(name==='whiteboard'){void enterLocalWhiteboard();return;}
    if(name==='annotation'){setToolsPanel(false);setAnnotationMode(!annotationModeActive);return;}
    if(name==='timer'||name==='controls'){setLocalToolPanel(name,trigger);return;}
    if(name==='spotlight'){setSpotlight($('#display-spotlight-layer')?.hidden);return;}
    if(name==='magnifier'){setMagnifier($('#display-magnifier')?.hidden);return;}
    if(name==='library'){
      const library=$('#display-local-library');if(library&&!library.hidden){library.hidden=true;activeLocalPanelAnchor=null;activeLocalPanelName='';sendHeartbeat();return;}
      setToolsPanel(false);renderLocalLibrary();library.hidden=false;activeLocalPanelName='library';activeLocalPanelAnchor=trigger&&!trigger.closest('#classroom-tools-panel')?trigger:localDockTool('library');positionPanelAbove(library,activeLocalPanelAnchor);return;
    }
    if(name==='display'){setLocalToolPanel('display',trigger);return;}
    if(name==='mode-standard'||name==='mode-immersive'||name==='mode-clock'||name==='mode-information'||name==='mode-media'||name==='mode-countdown'){
      const mode=({ 'mode-standard':'standard','mode-immersive':'immersive','mode-clock':'desktop_clock','mode-information':'information','mode-media':'media','mode-countdown':'countdown' })[name];setToolsPanel(false);void requestLocalMode(mode);return;
    }
    if(name==='black-screen'){setToolsPanel(false);void requestLocalSetting('black_screen',!settings.black_screen);return;}
    if(name==='freeze'){setToolsPanel(false);void requestLocalSetting('frozen',!settings.frozen);return;}
    if(name==='autoplay'){setToolsPanel(false);void requestLocalSetting('auto_play',!settings.auto_play);return;}
    if(name==='page-turn'){setToolsPanel(false);void requestLocalSetting('auto_page_turn',!settings.auto_page_turn);return;}
  }

  const whiteboardCanvas=$('#display-whiteboard-canvas');
  const whiteboardLiveCanvas=$('#display-whiteboard-live-canvas');
  const eraserCursor=$('#display-eraser-cursor');
  function hideEraserCursor(){if(eraserCursor)eraserCursor.hidden=true;}
  function updateEraserCursor(event){
    if(!eraserCursor||document.body.dataset.displayMode!=='whiteboard'||$('#display-whiteboard-tool')?.value!=='eraser'){hideEraserCursor();return;}
    const rect=$('#display-whiteboard-stage')?.getBoundingClientRect();if(!rect||event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom){hideEraserCursor();return;}
    const size=Math.max(20,(Number($('#display-whiteboard-width')?.value)||18)*(whiteboardViewport.scale||1));eraserCursor.style.left=`${event.clientX}px`;eraserCursor.style.top=`${event.clientY}px`;eraserCursor.style.width=`${size}px`;eraserCursor.style.height=`${size}px`;eraserCursor.hidden=false;
  }
  const brushToggle=$('#display-brush-panel-toggle');
  brushToggle?.addEventListener('pointerdown',()=>{window.clearTimeout(brushPressTimer);brushLongPressTriggered=false;brushPressTimer=window.setTimeout(()=>{brushLongPressTriggered=true;if(!['pen','ballpoint','pencil','marker','brush'].includes($('#display-whiteboard-tool')?.value))selectBrush(lastDrawingBrushTool);void setWhiteboardLocalOwnership(true);toggleWhiteboardPopover('display-brush-panel',brushToggle);},430);});
  for(const name of ['pointerup','pointercancel','pointerleave'])brushToggle?.addEventListener(name,()=>window.clearTimeout(brushPressTimer));
  brushToggle?.addEventListener('contextmenu',event=>event.preventDefault());
  brushToggle?.addEventListener('click',event=>{if(brushLongPressTriggered){brushLongPressTriggered=false;return;}const active=$('#display-whiteboard-tool')?.value||'select',isBrush=['pen','ballpoint','pencil','marker','brush'].includes(active);void setWhiteboardLocalOwnership(true);if(!isBrush){selectBrush(lastDrawingBrushTool);closeWhiteboardPopovers({immediate:true});return;}toggleWhiteboardPopover('display-brush-panel',event.currentTarget);});
  $('#display-background-panel-toggle')?.addEventListener('click',event=>toggleWhiteboardPopover('display-background-panel',event.currentTarget));
  $('#display-whiteboard-page-actions-toggle')?.addEventListener('click',event=>toggleWhiteboardPopover('display-whiteboard-page-panel',event.currentTarget));
  $('#display-whiteboard-page-count')?.addEventListener('click',event=>toggleWhiteboardPopover('display-whiteboard-pages-panel',event.currentTarget));
  $('#display-whiteboard-pages-panel')?.addEventListener('click',event=>{const close=event.target.closest('[data-close-whiteboard-pages]');if(close){closeWhiteboardPopovers();return;}const select=event.target.closest('[data-page-select]');if(select){void postWhiteboardAction('page_select',{page_id:select.dataset.pageSelect});closeWhiteboardPopovers();return;}const shift=event.target.closest('[data-page-shift]');if(shift&&!shift.disabled){const ids=normalizeClientWhiteboard(whiteboardDocument).pages.map(item=>item.id),index=ids.indexOf(shift.dataset.pageId),target=index+Number(shift.dataset.pageShift);if(index>=0&&target>=0&&target<ids.length){[ids[index],ids[target]]=[ids[target],ids[index]];void postWhiteboardAction('page_reorder',{page_ids:ids});}}});
  $('#display-whiteboard-page-panel')?.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.id==='display-background-panel-toggle')return;const localTool=button.dataset.localTool;if(localTool){closeWhiteboardPopovers();openClassroomTool(localTool,button);return;}if(button.dataset.whiteboardTool){const select=$('#display-whiteboard-tool');if(select){select.value=button.dataset.whiteboardTool;select.dispatchEvent(new Event('change',{bubbles:true}));}closeWhiteboardPopovers();return;}closeWhiteboardPopovers();});
  $('#display-whiteboard-dock')?.addEventListener('click',event=>{const button=event.target.closest('[data-local-tool]');if(button)openClassroomTool(button.dataset.localTool,button);});
  $('#display-whiteboard-dock')?.addEventListener('pointerdown',event=>event.stopPropagation());
  document.querySelectorAll('[data-background-preset]').forEach(button=>button.addEventListener('click',()=>{$('#display-whiteboard-background').value=button.dataset.backgroundPreset;queueWhiteboardAction('background',{background:button.dataset.backgroundPreset});}));
  $('#display-whiteboard-background-color')?.addEventListener('input',event=>{const color=event.currentTarget.value;$('#display-whiteboard-background').value='custom';const screen=$('#whiteboard-screen');screen.dataset.background='custom';screen.dataset.backgroundTone=((parseInt(color.slice(1,3),16)*.299+parseInt(color.slice(3,5),16)*.587+parseInt(color.slice(5,7),16)*.114)<145)?'dark':'light';screen.style.setProperty('--whiteboard-custom-background',color);});
  $('#display-whiteboard-background-color')?.addEventListener('change',event=>queueWhiteboardAction('background',{background:'custom',background_color:event.currentTarget.value}));
  $('#display-whiteboard-reset-view')?.addEventListener('click',resetWhiteboardViewport);
  document.querySelectorAll('[data-brush-tool]').forEach(button=>button.addEventListener('click',()=>{selectBrush(button.dataset.brushTool);void setWhiteboardLocalOwnership(true);closeWhiteboardPopovers();}));
  document.querySelectorAll('[data-brush-color]').forEach(button=>button.addEventListener('click',()=>{$('#display-whiteboard-color').value=button.dataset.brushColor;rememberBrushProperty();}));
  document.querySelectorAll('[data-brush-width]').forEach(button=>button.addEventListener('click',()=>{$('#display-whiteboard-width').value=button.dataset.brushWidth;rememberBrushProperty();}));
  $('#display-whiteboard-opacity')?.addEventListener('input',rememberBrushProperty);
  $('#display-whiteboard-tool')?.addEventListener('change',event=>{const tool=event.currentTarget.value;if(brushProfiles[tool]&&tool!=='eraser')selectBrush(tool);else updateBrushPanelPreview();$('#display-brush-panel-toggle')?.setAttribute('aria-pressed',String(['pen','ballpoint','pencil','marker','brush'].includes(tool)));for(const button of document.querySelectorAll('[data-whiteboard-tool]'))button.setAttribute('aria-pressed',String(button.dataset.whiteboardTool===tool));if(tool!=='eraser')hideEraserCursor();if(tool==='select')void setWhiteboardLocalOwnership(false);else if(document.body.dataset.displayMode==='whiteboard')void setWhiteboardLocalOwnership(true);});
  document.querySelectorAll('[data-whiteboard-tool]').forEach(button=>button.addEventListener('click',()=>{const tool=button.dataset.whiteboardTool,select=$('#display-whiteboard-tool'),current=select?.value;if(tool==='eraser'&&current==='eraser'){toggleWhiteboardPopover('display-eraser-panel',button);return;}if(select){select.value=tool;select.dispatchEvent(new Event('change',{bubbles:true}));}if(tool==='eraser'){void setWhiteboardLocalOwnership(true);$('#display-eraser-width').value=String(brushProfiles.eraser.width);$('#display-whiteboard-width').value=String(brushProfiles.eraser.width);closeWhiteboardPopovers({immediate:true});return;}closeWhiteboardPopovers();}));
  document.querySelectorAll('[data-eraser-width]').forEach(button=>button.addEventListener('click',()=>{$('#display-eraser-width').value=button.dataset.eraserWidth;$('#display-whiteboard-width').value=button.dataset.eraserWidth;rememberBrushProperty();}));
  $('#display-eraser-width')?.addEventListener('input',event=>{$('#display-whiteboard-width').value=event.currentTarget.value;rememberBrushProperty();updateEraserCursorSize();});
  function updateEraserCursorSize(){if(!eraserCursor||eraserCursor.hidden)return;const size=Math.max(20,(Number($('#display-whiteboard-width')?.value)||18)*(whiteboardViewport.scale||1));eraserCursor.style.width=`${size}px`;eraserCursor.style.height=`${size}px`;}
  // Resolve the saved brush only after the eraser cursor binding exists.  The
  // initial selectBrush call runs during startup, so calling it above this
  // point would hit the temporal dead zone and abort display initialization.
  selectBrush(lastDrawingBrushTool);
  $('#display-eraser-clear-page')?.addEventListener('click',()=>$('#display-whiteboard-clear')?.click());
  $('#display-whiteboard-color')?.addEventListener('input',rememberBrushProperty);$('#display-whiteboard-width')?.addEventListener('input',rememberBrushProperty);
  $('#display-brush-custom-color')?.addEventListener('input',event=>{$('#display-whiteboard-color').value=event.currentTarget.value;rememberBrushProperty();});
  whiteboardLiveCanvas?.addEventListener('pointerdown',event=>{
    if(!settings.local_controls_enabled||terminalKind==='preview'||!event.isPrimary||(event.pointerType==='mouse'&&event.button!==0)||!whiteboardInputAllowed(event)||displayWhiteboardDrawing)return;
    if(event.pointerType==='touch'&&whiteboardViewport.scale>1.001)return;
    const rect=whiteboardUntransformedRect(whiteboardLiveCanvas);if(rect.width<1||rect.height<1)return;event.preventDefault();whiteboardLiveCanvas.setPointerCapture(event.pointerId);
    const tool=$('#display-whiteboard-tool').value;if(tool==='select')return;
    void setWhiteboardLocalOwnership(true);
    const profile=brushProfiles[tool]||activeBrushProfile();const stroke=whiteboardStrokeFromBoardPointer(event,rect,tool,$('#display-whiteboard-color').value,Number($('#display-whiteboard-width').value)||4,profile.opacity);
    displayWhiteboardDrawing={pointerId:event.pointerId,stroke};
    if(tool==='eraser'){const board=$('#display-whiteboard-canvas'),context=board?.getContext('2d');if(board&&context)drawWhiteboardStroke(context,stroke,board.width,board.height,board.width/rect.width);updateEraserCursor(event);}
    else if(tool!=='text'){const ctx=whiteboardLiveCanvas.getContext('2d');drawWhiteboardStroke(ctx,stroke,whiteboardLiveCanvas.width,whiteboardLiveCanvas.height,whiteboardLiveCanvas.width/rect.width);}
  });
  whiteboardLiveCanvas?.addEventListener('pointermove',event=>{
    if($('#display-whiteboard-tool')?.value==='eraser')updateEraserCursor(event);
    if(!displayWhiteboardDrawing||displayWhiteboardDrawing.pointerId!==event.pointerId)return;const rect=whiteboardUntransformedRect(whiteboardLiveCanvas);if(!rect.width||!rect.height)return;event.preventDefault();
    const stroke=displayWhiteboardDrawing.stroke,ctx=whiteboardLiveCanvas.getContext('2d'),ratio=whiteboardLiveCanvas.width/rect.width;
    const additions=whiteboardStrokeFromBoardPointer(event,rect,stroke.tool,stroke.color,stroke.width).points;
    if(window.ClassNoteWhiteboardGeometry?.SHAPE_TOOLS.has(stroke.tool)||['line','arrow','rect','ellipse'].includes(stroke.tool)){
      stroke.points=[stroke.points[0],...additions.slice(-1)];ctx.clearRect(0,0,whiteboardLiveCanvas.width,whiteboardLiveCanvas.height);drawWhiteboardStroke(ctx,stroke,whiteboardLiveCanvas.width,whiteboardLiveCanvas.height,ratio);return;
    }
    for(const rawPoint of additions){const point=smoothWhiteboardPoint(stroke,rawPoint),previous=stroke.points.at(-1);stroke.points.push(point);if(previous){if(stroke.tool==='eraser'){const board=$('#display-whiteboard-canvas'),boardContext=board?.getContext('2d');if(board&&boardContext)drawWhiteboardSegment(boardContext,stroke,previous,point,board.width,board.height,board.width/rect.width);}else drawWhiteboardSegment(ctx,stroke,previous,point,whiteboardLiveCanvas.width,whiteboardLiveCanvas.height,ratio);}}
  });
  whiteboardLiveCanvas?.addEventListener('pointerleave',event=>{if(!displayWhiteboardDrawing&&event.pointerType!=='touch')hideEraserCursor();});
  whiteboardLiveCanvas?.addEventListener('pointerup',finishWhiteboardPointer);whiteboardLiveCanvas?.addEventListener('pointercancel',finishWhiteboardPointer);whiteboardLiveCanvas?.addEventListener('lostpointercapture',finishWhiteboardPointer);
  document.addEventListener('pointerdown',beginWhiteboardViewportPointer,true);
  document.addEventListener('pointermove',moveWhiteboardViewportPointer,true);
  document.addEventListener('pointerup',endWhiteboardViewportPointer,true);
  document.addEventListener('pointercancel',endWhiteboardViewportPointer,true);
  document.addEventListener('lostpointercapture',endWhiteboardViewportPointer,true);
  const annotationCanvas=$('#display-annotation-canvas');
  annotationCanvas?.addEventListener('pointerdown',event=>{if(!annotationModeActive||!event.isPrimary||(event.pointerType==='mouse'&&event.button!==0)||!whiteboardInputAllowed(event)||annotationDrawing)return;event.preventDefault();annotationCanvas.setPointerCapture(event.pointerId);annotationDrawing={pointerId:event.pointerId,stroke:whiteboardStrokeFromPointer(event,annotationCanvas.getBoundingClientRect(),$('#display-annotation-tool').value,$('#display-annotation-color').value,Number($('#display-annotation-width').value)||5)};const point=annotationDrawing.stroke.points[0],ratio=annotationCanvas.width/annotationCanvas.clientWidth;drawWhiteboardStroke(annotationCanvas.getContext('2d'),annotationDrawing.stroke,annotationCanvas.width,annotationCanvas.height,ratio);});
  annotationCanvas?.addEventListener('pointermove',event=>{if(annotationDrawing?.pointerId===event.pointerId){event.preventDefault();drawAnnotationPointer(event);}});
  annotationCanvas?.addEventListener('pointerup',finishAnnotationPointer);annotationCanvas?.addEventListener('pointercancel',finishAnnotationPointer);annotationCanvas?.addEventListener('lostpointercapture',finishAnnotationPointer);
  window.addEventListener('blur',()=>{if(displayWhiteboardDrawing)finishWhiteboardPointer({pointerId:displayWhiteboardDrawing.pointerId});if(annotationDrawing)finishAnnotationPointer({pointerId:annotationDrawing.pointerId});});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(displayWhiteboardDrawing)finishWhiteboardPointer({pointerId:displayWhiteboardDrawing.pointerId});if(annotationDrawing)finishAnnotationPointer({pointerId:annotationDrawing.pointerId});}});
  $('#display-whiteboard-undo')?.addEventListener('click',()=>{closeWhiteboardPopovers({immediate:true});void postWhiteboardAction('undo');});
  $('#display-whiteboard-redo')?.addEventListener('click',()=>{closeWhiteboardPopovers({immediate:true});void postWhiteboardAction('redo');});
  $('#display-whiteboard-clear')?.addEventListener('click',async()=>{if(await window.ClassNoteUI.confirm('清空当前白板页？此操作会清除本页笔迹。'))void postWhiteboardAction('clear',{confirm:true});});
  $('#display-whiteboard-add-page')?.addEventListener('click',()=>{closeWhiteboardPopovers({immediate:true});void postWhiteboardAction('page_create');});
  $('#display-whiteboard-duplicate-page')?.addEventListener('click',()=>void postWhiteboardAction('page_duplicate'));
  $('#display-whiteboard-move-page-up')?.addEventListener('click',()=>reorderWhiteboardPage(-1));
  $('#display-whiteboard-move-page-down')?.addEventListener('click',()=>reorderWhiteboardPage(1));
  $('#display-whiteboard-delete-page')?.addEventListener('click',async()=>{const page=activeWhiteboardPage();if(whiteboardDocument.pages.length<2){showLocalFeedback('白板至少保留一页。');return;}if(await window.ClassNoteUI.confirm(`删除“${page.name}”？${page.strokes.length?'此页包含笔迹。':''}`))void postWhiteboardAction('page_delete',{page_id:page.id,confirm:true});});
  $('#display-whiteboard-page-prev')?.addEventListener('click',()=>{closeWhiteboardPopovers({immediate:true});pageMove(-1);});
  $('#display-whiteboard-page-next')?.addEventListener('click',()=>{closeWhiteboardPopovers({immediate:true});pageMove(1);});
  $('#display-whiteboard-page-count')?.addEventListener('contextmenu',async event=>{event.preventDefault();const page=activeWhiteboardPage();const name=await window.ClassNoteUI.prompt('页面名称',page.name);if(name?.trim())void postWhiteboardAction('page_rename',{page_id:page.id,name:name.trim()});});
  $('#display-whiteboard-title')?.addEventListener('dblclick',async()=>{const name=await window.ClassNoteUI.prompt('白板名称',whiteboardDocument.name||'课堂白板');if(name?.trim())void postWhiteboardAction('rename',{name:name.trim()});});
  $('#display-whiteboard-background')?.addEventListener('change',event=>queueWhiteboardAction('background',{background:event.currentTarget.value,background_color:$('#display-whiteboard-background-color').value}));
  $('#display-whiteboard-exit')?.addEventListener('click',()=>void exitLocalWhiteboard());
  $('#display-annotation-undo')?.addEventListener('click',()=>void postWhiteboardAction('annotation_undo',{target_key:annotationTargetKey()}));
  $('#display-annotation-close')?.addEventListener('click',()=>setAnnotationMode(false));
  document.querySelectorAll('[data-close-library]').forEach(button=>button.addEventListener('click',()=>{const library=$('#display-local-library');if(library)library.hidden=true;activeLocalPanelAnchor=null;activeLocalPanelName='';sendHeartbeat();}));
  document.querySelectorAll('[data-close-tools]').forEach(button=>button.addEventListener('click',()=>setToolsPanel(false)));
  $('#classroom-tools-back')?.addEventListener('click',()=>setToolsPanel(true,'home',localDockTool('tools')));
  $('#classroom-local-toolbar')?.addEventListener('click',event=>{const button=event.target.closest('[data-local-tool]');if(button)openClassroomTool(button.dataset.localTool,button);});
  $('#classroom-tools-panel')?.addEventListener('click',event=>{const timerAction=event.target.closest('[data-local-timer]');if(timerAction){void localTimerAction(timerAction.dataset.localTimer);return;}const button=event.target.closest('[data-local-tool]');if(button){const name=button.dataset.localTool;if(!['controls','timer'].includes(name))setToolsPanel(false);openClassroomTool(name,button);}});
  $('#display-auto-toggle-local')?.addEventListener('click',()=>toggleAutoDisplayPause());
  $('#classroom-timer-type')?.addEventListener('change',event=>{const duration=$('#classroom-timer-duration');if(duration)duration.disabled=event.currentTarget.value==='countup';const title=$('#classroom-timer-title');if(title&&event.currentTarget.value==='exam'&&!title.value.trim())title.value='考试';});
  document.addEventListener('pointerdown',closeLocalPanels,true);
  $('#display-spotlight-aperture')?.addEventListener('pointerdown',beginSpotlightDrag);
  document.addEventListener('pointermove',event=>{moveSpotlight(event);positionMagnifier(event);},{passive:true});
  document.addEventListener('pointerup',event=>{if(spotlightDrag?.pointerId===event.pointerId)spotlightDrag=null;});
  $('#display-spotlight-size')?.addEventListener('input',event=>{const aperture=$('#display-spotlight-aperture');const size=Number(event.currentTarget.value)||280;if(aperture){aperture.style.width=`${size}px`;aperture.style.height=`${size}px`;}});
  $('#display-spotlight-dim')?.addEventListener('input',updateSpotlightDim);
  $('#display-spotlight-shape')?.addEventListener('click',()=>$('#display-spotlight-layer')?.classList.toggle('is-rect'));
  $('#display-spotlight-close')?.addEventListener('click',()=>setSpotlight(false));
  $('#display-magnifier-close')?.addEventListener('click',()=>setMagnifier(false));
  document.addEventListener('pointerdown',imagePointerDown,true);
  document.addEventListener('pointermove',imagePointerMove,true);
  document.addEventListener('pointerup',imagePointerEnd,true);
  document.addEventListener('pointercancel',imagePointerEnd,true);
  window.addEventListener('blur',()=>{if(imageZoom.pointers.size){imageZoom.pointers.clear();imageZoom.gesture=null;paintImageZoom();}});
  $('#display-image-zoom-controls')?.addEventListener('pointerdown',event=>event.stopPropagation());
  $('#display-image-zoom-controls')?.addEventListener('click',event=>{
    const button=event.target.closest('[data-image-zoom]');if(!button||!imageZoom.element)return;
    event.preventDefault();event.stopPropagation();
    const rect=imageZoom.base||imageZoom.element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    if(button.dataset.imageZoom==='close'||button.dataset.imageZoom==='fit'){resetImageZoom();return;}
    setImageZoomAt(imageZoom.scale*(button.dataset.imageZoom==='in'?1.25:.8),x,y);
  });

  function imageZoomTarget(target) {
    if (!settings.image_zoom_enabled) return null;
    const image = target?.closest?.('#media-screen > img, .note-page.is-current .note-page-content img');
    if (!image || image.hidden || image.closest('[hidden]') || image.closest('#media-screen') && image.id !== (mediaImageSlot === 0 ? 'media-image' : mediaImageSlot === 1 ? 'media-image-buffer' : '')) return null;
    if (image.closest('.note-page-content') && document.body.dataset.displayMode !== 'standard' && document.body.dataset.displayMode !== 'immersive') return null;
    if (image.closest('#media-screen') && document.body.dataset.displayMode !== 'media') return null;
    return image;
  }
  function imageZoomClamp(scale, x, y) {
    const nextScale = Math.max(1, Math.min(Number(settings.image_zoom_max) || 3, Number(scale) || 1));
    if (nextScale <= 1.001) return { scale: 1, x: 0, y: 0 };
    const base = imageZoom.base;
    if (!base) return { scale: nextScale, x, y };
    const maxX = Math.max(0, (base.width * nextScale - Math.min(base.width, innerWidth)) / 2);
    const maxY = Math.max(0, (base.height * nextScale - Math.min(base.height, innerHeight)) / 2);
    return { scale: nextScale, x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  }
  function paintImageZoom() {
    const image = imageZoom.element;
    const controls = $('#display-image-zoom-controls');
    if (!image?.isConnected) { resetImageZoom(); return; }
    const next = imageZoomClamp(imageZoom.scale, imageZoom.x, imageZoom.y);
    imageZoom.scale = next.scale; imageZoom.x = next.x; imageZoom.y = next.y;
    image.style.transformOrigin = '50% 50%';
    image.style.objectFit = settings.image_default_fit === 'cover' ? 'cover' : 'contain';
    image.style.transform = `translate3d(${next.x}px,${next.y}px,0) scale(${next.scale})`;
    image.style.transition = imageZoom.pointers.size ? 'none' : 'transform 120ms cubic-bezier(.2,.7,.2,1)';
    image.style.zIndex = next.scale > 1 ? '4' : '';
    image.dataset.zoomScale = String(next.scale);
    const active = next.scale > 1.001;
    document.body.classList.toggle('image-zoom-active', active || imageZoom.pointers.size > 0);
    if (controls) {
      controls.hidden = !active;
      const output = $('#display-image-zoom-value');
      if (output) output.value = `${Math.round(next.scale * 100)}%`;
    }
  }
  function useImageZoomTarget(image) {
    if (imageZoom.element === image) return;
    resetImageZoom();
    imageZoom.element = image;
    const rect = image.getBoundingClientRect();
    imageZoom.base = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    image.style.transformOrigin = '50% 50%';
    image.style.objectFit = settings.image_default_fit === 'cover' ? 'cover' : 'contain';
  }
  function setImageZoomAt(scale, clientX, clientY) {
    const image = imageZoom.element;
    if (!image) return;
    if (!imageZoom.base) {
      const rect = image.getBoundingClientRect();
      imageZoom.base = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    const centerX = imageZoom.base.left + imageZoom.base.width / 2;
    const centerY = imageZoom.base.top + imageZoom.base.height / 2;
    const pointX = (clientX - centerX - imageZoom.x) / imageZoom.scale;
    const pointY = (clientY - centerY - imageZoom.y) / imageZoom.scale;
    const nextScale = Math.max(1, Math.min(Number(settings.image_zoom_max) || 3, scale));
    const next = imageZoomClamp(nextScale, clientX - centerX - pointX * nextScale, clientY - centerY - pointY * nextScale);
    imageZoom.scale = next.scale; imageZoom.x = next.x; imageZoom.y = next.y;
    paintImageZoom();sendHeartbeat();
  }
  function resetImageZoom() {
    const wasActive=imageZoom.scale>1.001||imageZoom.pointers.size>0;
    imageZoom.pointers.clear(); imageZoom.gesture = null; imageZoom.lastTap = null;
    if (imageZoom.element) {
      imageZoom.element.style.transform = '';
      imageZoom.element.style.transformOrigin = '';
      imageZoom.element.style.transition = '';
      imageZoom.element.style.zIndex = '';
      delete imageZoom.element.dataset.zoomScale;
    }
    imageZoom.element = null; imageZoom.scale = 1; imageZoom.x = 0; imageZoom.y = 0; imageZoom.base = null;
    document.body.classList.remove('image-zoom-active');
    const controls = $('#display-image-zoom-controls'); if (controls) controls.hidden = true;
    if(wasActive)sendHeartbeat();
  }
  function imagePointerDown(event) {
    const image = imageZoomTarget(event.target);
    if (!image || event.pointerType === 'mouse' && event.button !== 0) return;
    if (imageZoom.element && imageZoom.element !== image && imageZoom.pointers.size) return;
    useImageZoomTarget(image);
    event.preventDefault();
    image.setPointerCapture?.(event.pointerId);
    imageZoom.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
    if (imageZoom.pointers.size >= 2) {
      const [a, b] = [...imageZoom.pointers.values()].slice(0, 2);
      const centerX = (a.x + b.x) / 2, centerY = (a.y + b.y) / 2;
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const base = imageZoom.base;
      const originX = base.left + base.width / 2, originY = base.top + base.height / 2;
      imageZoom.gesture = { type: 'pinch', distance, scale: imageZoom.scale, focalX: centerX, focalY: centerY,
        pointX: (centerX - originX - imageZoom.x) / imageZoom.scale, pointY: (centerY - originY - imageZoom.y) / imageZoom.scale };
    } else {
      imageZoom.gesture = { type: 'tap', pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: imageZoom.x, y: imageZoom.y, moved: false };
    }
    paintImageZoom();sendHeartbeat();
  }
  function imagePointerMove(event) {
    if (!imageZoom.element || !imageZoom.pointers.has(event.pointerId)) return;
    event.preventDefault();
    imageZoom.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
    if (imageZoom.pointers.size >= 2 && imageZoom.gesture?.type === 'pinch') {
      const [a, b] = [...imageZoom.pointers.values()].slice(0, 2);
      const centerX = (a.x + b.x) / 2, centerY = (a.y + b.y) / 2;
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const scale = Math.max(1, Math.min(Number(settings.image_zoom_max)||3, imageZoom.gesture.scale * distance / imageZoom.gesture.distance));
      const base = imageZoom.base, originX = base.left + base.width / 2, originY = base.top + base.height / 2;
      const next = imageZoomClamp(scale, centerX - originX - imageZoom.gesture.pointX * scale, centerY - originY - imageZoom.gesture.pointY * scale);
      imageZoom.scale = next.scale; imageZoom.x = next.x; imageZoom.y = next.y;
      paintImageZoom();
      return;
    }
    const gesture = imageZoom.gesture;
    if(gesture?.type==='tap'&&gesture.pointerId===event.pointerId&&Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>9){
      if(imageZoom.scale>1)imageZoom.gesture={...gesture,type:'pan',moved:true};else gesture.moved=true;
    }
    const activeGesture=imageZoom.gesture;
    if (activeGesture?.type === 'pan' && activeGesture.pointerId === event.pointerId) {
      const dx = event.clientX - activeGesture.startX, dy = event.clientY - activeGesture.startY;
      if (Math.abs(dx) + Math.abs(dy) > 5) activeGesture.moved = true;
      const next = imageZoomClamp(imageZoom.scale, activeGesture.x + dx, activeGesture.y + dy);
      imageZoom.x = next.x; imageZoom.y = next.y; paintImageZoom();
    }
  }
  function imagePointerEnd(event) {
    if (!imageZoom.pointers.has(event.pointerId)) return;
    const point = imageZoom.pointers.get(event.pointerId);
    imageZoom.pointers.delete(event.pointerId);
    if (imageZoom.pointers.size === 1) {
      const [id, remaining] = imageZoom.pointers.entries().next().value;
      imageZoom.gesture = { type: 'tap', pointerId: id, startX: remaining.x, startY: remaining.y, x: imageZoom.x, y: imageZoom.y, moved: false };
    } else if (!imageZoom.pointers.size) {
      const gesture = imageZoom.gesture; imageZoom.gesture = null;
      if (gesture?.type === 'tap' && !gesture.moved && point) {
        const now = performance.now(), last = imageZoom.lastTap;
        if (settings.image_double_tap_zoom && last && last.element === imageZoom.element && now - last.time < 340 && Math.hypot(point.x - last.x, point.y - last.y) < 34) {
          if (imageZoom.scale > 1.001) resetImageZoom();
          else setImageZoomAt(2, point.x, point.y);
          imageZoom.lastTap = null;
        } else imageZoom.lastTap = { element: imageZoom.element, time: now, x: point.x, y: point.y };
      }
    }
    paintImageZoom();sendHeartbeat();
  }
  function setMediaLayer(kind) {
    const screen = $('#media-screen');
    const imageA = $('#media-image');
    const imageB = $('#media-image-buffer');
    const video = $('#media-video');
    const pdf = $('#media-pdf');
    const empty = $('#media-empty');
    if (screen) screen.hidden = document.body.dataset.displayMode !== 'media';
    // Let the active image transition finish before hiding the previous buffer.
    // Non-image modes can safely hide both layers immediately.
    if (kind !== 'image') {
      if (imageA) imageA.hidden = true;
      if (imageB) imageB.hidden = true;
    }
    if (video) video.hidden = kind !== 'video';
    if (pdf) pdf.hidden = kind !== 'pdf';
    if (empty) empty.hidden = kind !== 'empty';
  }
  function waitForImage(image) {
    if (image.complete) return Promise.resolve(image.naturalWidth > 0);
    return new Promise(resolve => {
      const finish = () => resolve(image.naturalWidth > 0);
      image.addEventListener('load', finish, { once: true });
      image.addEventListener('error', finish, { once: true });
    });
  }
  function prepareMediaImage(image, item, identity) {
    const nextUrl = String(item.url || '');
    const canonicalUrl = canonicalMediaUrl(nextUrl);
    const sameResource = image.dataset.resourceIdentity === identity
      && canonicalMediaUrl(image.dataset.sourceUrl) === canonicalUrl
      && image.complete && image.naturalWidth > 0;
    if (sameResource) return Promise.resolve(true);
    const pending = mediaImageLoads.get(image);
    if (pending?.identity === identity && pending.canonicalUrl === canonicalUrl) return pending.promise;
    image.hidden = false;
    image.classList.remove('is-visible');
    image.dataset.resourceIdentity = identity;
    image.dataset.sourceUrl = nextUrl;
    image.alt = item.filename || '';
    image.style.objectFit = item.fit || 'contain';
    const promise = (async () => {
      image.src = nextUrl;
      const loaded = await waitForImage(image);
      if (!loaded) return false;
      if (typeof image.decode === 'function') await image.decode().catch(() => {});
      return image.naturalWidth > 0;
    })();
    const record = { identity, canonicalUrl, promise };
    mediaImageLoads.set(image, record);
    promise.then(() => { if (mediaImageLoads.get(image) === record) mediaImageLoads.delete(image); }, () => { if (mediaImageLoads.get(image) === record) mediaImageLoads.delete(image); });
    return promise;
  }
  function preloadNextMediaImage() {
    if (document.body.dataset.displayMode !== 'media' || mediaQueue.length < 2) return;
    const next = mediaQueue[(mediaIndex + 1) % mediaQueue.length];
    if (next?.kind !== 'image') return;
    const identity = mediaIdentity(next);
    const activeSlot = mediaImageSlot;
    const targetSlot = activeSlot < 0 ? 0 : 1 - activeSlot;
    const target = targetSlot === 0 ? $('#media-image') : $('#media-image-buffer');
    if (target?.dataset.resourceIdentity === identity && target.complete && target.naturalWidth === 0) return;
    if (!target || target.dataset.resourceIdentity === identity && target.complete && target.naturalWidth > 0) return;
    target.hidden = false;
    target.classList.remove('is-visible');
    void prepareMediaImage(target, next, identity);
  }
  function stepMedia(delta) {
    if (mediaQueue.length < 2) return;
    window.clearTimeout(mediaRotateTimer);
    mediaRotateTimer = 0;
    mediaIndex = (mediaIndex + delta + mediaQueue.length) % mediaQueue.length;
    mediaUserPaused = false;
    renderMedia();
  }
  function nextPlaybackIndex(index = mediaIndex) {
    if (!mediaQueue.length || mediaPlaybackMode === 'manual' || mediaPlaybackMode === 'single-loop') return index;
    if (mediaQueue.length === 1) return ['sequence','stop','restore'].includes(mediaPlaybackMode) ? -1 : index;
    if (mediaPlaybackMode === 'shuffle') {
      const candidates = mediaQueue.map((_,candidate)=>candidate).filter(candidate=>candidate!==index);
      return candidates[Math.floor(Math.random()*candidates.length)] ?? index;
    }
    if (['sequence','stop','restore'].includes(mediaPlaybackMode) && index >= mediaQueue.length - 1) return -1;
    return (index + 1) % mediaQueue.length;
  }
  async function completeMediaPlayback() {
    if (mediaPlaybackMode !== 'restore' || terminalKind === 'preview') return;
    const item = mediaQueue[mediaIndex];
    if (!item) return;
    const requestKey = `${mediaQueueFingerprint}:${mediaIdentity(item)}`;
    if (mediaRestoreRequestedFor === requestKey) return;
    mediaRestoreRequestedFor = requestKey;
    try {
      await getJSON('/api/display/local-control', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'media_complete',media_id:item.media_id})
      });
      showLocalFeedback('播放列表已结束，正在恢复之前的展示模式。');
      void refresh();
    } catch (cause) {
      showLocalFeedback(cause?.message || '播放结束，恢复展示模式失败。');
    }
  }
  function renderMedia() {
    const screen = $('#media-screen');
    if (!screen) return;
    const activeMode = document.body.dataset.displayMode === 'media';
    const imageA = $('#media-image');
    const imageB = $('#media-image-buffer');
    const video = $('#media-video');
    const pdf = $('#media-pdf');
    const empty = $('#media-empty');
    const item = mediaQueue.length ? mediaQueue[Math.max(0, Math.min(mediaIndex, mediaQueue.length - 1))] : null;
    $('#media-prev').disabled = mediaQueue.length < 2;
    $('#media-next').disabled = mediaQueue.length < 2;
    const identity = mediaIdentity(item);
    if (item?.kind === 'image' && identity === mediaImageFailedIdentity && String(item.url || '') !== mediaImageFailedUrl && mediaImageAutoRetryIdentity !== identity) {
      mediaImageAutoRetryIdentity = identity;
      mediaImageFailedIdentity = '';
      mediaImageFailedUrl = '';
      mediaPendingKey = '';
    }
    const changed = Boolean(item && identity !== mediaRenderedKey);
    const newlySelected = Boolean(item && identity !== mediaPendingKey && changed);

    if (screen.hidden === activeMode) screen.hidden = !activeMode;
    if (!item) {
      window.clearTimeout(mediaRotateTimer); mediaRotateTimer = 0;
      window.clearTimeout(mediaLoadingTimer); mediaLoadingTimer = 0;
      $('#media-loading').hidden = true;
      $('#media-error').hidden = true;
      if (video && !video.paused) { mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
      setMediaLayer('empty');
      $('#media-position').textContent = '';
      mediaRenderedKey = '';
      mediaPendingKey = '';
      mediaImageGeneration += 1;
      mediaWasActive = activeMode;
      return;
    }
    empty.hidden = true;
    $('#media-position').textContent = `${mediaIndex + 1} / ${mediaQueue.length}`;
    if (newlySelected) {
      resetImageZoom();
      window.clearTimeout(mediaRotateTimer); mediaRotateTimer = 0;
      window.clearTimeout(mediaLoadingTimer); mediaLoadingTimer = 0;
      $('#media-loading').hidden = true;
      mediaPlaybackErrorRetries = 0;
      $('#media-error').hidden = true;
      if (identity !== mediaImageFailedIdentity) {
        mediaImageFailedIdentity = '';
        mediaImageFailedUrl = '';
      }
      if (identity !== mediaImageAutoRetryIdentity) mediaImageAutoRetryIdentity = '';
      mediaPendingKey = identity;
    }

    if (item.kind === 'image') {
      const currentSlot = [imageA, imageB].findIndex(image => image.dataset.resourceIdentity === identity && image.complete && image.naturalWidth > 0);
      const targetSlot = currentSlot >= 0 ? currentSlot : mediaImageSlot < 0 ? 0 : 1 - mediaImageSlot;
      const target = targetSlot === 0 ? imageA : imageB;
      target.style.objectFit = item.fit || 'contain';
      target.hidden = false;
      if (video && !video.paused) { mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
      if (pdf) pdf.hidden = true;
      const generation = newlySelected ? ++mediaImageGeneration : mediaImageGeneration;
      const alreadyVisible = currentSlot >= 0 && mediaImageSlot === currentSlot && mediaRenderedKey === identity;
      if (!alreadyVisible && newlySelected) {
        void prepareMediaImage(target, item, identity).then(loaded => {
          if (generation !== mediaImageGeneration || identity !== mediaIdentity(mediaQueue[mediaIndex])) return;
          if (!loaded) {
            const message = $('#media-error');
            if (message) { message.textContent = '图片加载失败，保留上一画面 · 点击重试'; message.hidden = false; }
            if (mediaImageSlot < 0) setMediaLayer('empty');
            mediaImageFailedIdentity = identity;
            mediaImageFailedUrl = String(item.url || '');
            mediaPendingKey = identity;
            return;
          }
          $('#media-error').hidden = true;
          const previous = mediaImageSlot < 0 ? null : mediaImageSlot === 0 ? imageA : imageB;
          target.hidden = false;
          requestAnimationFrame(() => target.classList.add('is-visible'));
          if (previous && previous !== target) {
            previous.classList.remove('is-visible');
            window.setTimeout(() => { if (mediaImageSlot !== (previous === imageA ? 0 : 1)) previous.hidden = true; }, 280);
          }
          mediaImageSlot = targetSlot;
          mediaRenderedKey = identity;
          mediaPendingKey = '';
          setMediaLayer('image');
          preloadNextMediaImage();
        });
      } else {
        if (mediaImageFailedIdentity !== identity) $('#media-error').hidden = true;
        setMediaLayer(mediaImageSlot >= 0 ? 'image' : 'empty');
      }
    } else if (item.kind === 'video') {
      if (newlySelected) mediaImageGeneration += 1;
      if (imageA) imageA.hidden = true;
      if (imageB) imageB.hidden = true;
      if (pdf) pdf.hidden = true;
      if (video) {
        video.loop = mediaPlaybackMode === 'single-loop';
        const nextUrl = String(item.url || '');
        const needsSource = changed || video.dataset.resourceIdentity !== identity || !video.getAttribute('src');
        if (needsSource) {
          if (!video.paused) { mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
          video.dataset.resourceIdentity = identity;
          video.dataset.sourceUrl = nextUrl;
          const startSeconds = Math.max(0, Number(item.start_at_seconds) || 0);
          video.dataset.pendingStartSeconds = String(startSeconds);
          video.addEventListener('loadedmetadata', () => {
            if (video.dataset.resourceIdentity !== identity) return;
            const resumeAt = Math.max(0, Number(video.dataset.pendingStartSeconds) || 0);
            if (resumeAt > 0 && Number.isFinite(video.duration) && resumeAt < video.duration) video.currentTime = resumeAt;
          }, { once:true });
          video.preload = 'auto';
          video.src = nextUrl;
          video.load();
          mediaUserPaused = false;
        } else {
          // A refreshed private URL is only an authorization refresh. Keep the live
          // decoder and playback position; use it only if the current request fails.
          video.dataset.latestSourceUrl = nextUrl;
        }
        video.hidden = false;
        video.classList.remove('is-loading');
        if (activeMode && (needsSource || (!mediaWasActive && video.dataset.resumeAfterMode === 'true')) && !mediaUserPaused) {
          video.play().then(() => { video.dataset.resumeAfterMode = 'false'; $('#media-error').hidden = true; }).catch(() => {
            const message = $('#media-error');
            if (message) { message.textContent = '请在教室大屏本地点击播放'; message.hidden = false; }
          });
        }
        if (!activeMode && mediaWasActive) {
          video.dataset.resumeAfterMode = String(!video.paused && !mediaUserPaused);
          if (!video.paused) { mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
        }
      }
      mediaRenderedKey = identity;
      setMediaLayer('video');
    } else if (item.kind === 'pdf') {
      if (newlySelected) mediaImageGeneration += 1;
      if (video && !video.paused) { mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
      if (imageA) imageA.hidden = true;
      if (imageB) imageB.hidden = true;
      if (pdf) {
        const src = String(item.url || '');
        if (changed || pdf.dataset.resourceIdentity !== identity) { pdf.dataset.resourceIdentity = identity; const page=Math.max(1,Math.trunc(Number(item.start_page)||1));pdf.src = `${src}#page=${page}`; }
        pdf.hidden = false;
      }
      mediaRenderedKey = identity;
      setMediaLayer('pdf');
    } else {
      setMediaLayer('empty');
    }

    if (item.kind !== 'image' && changed) {
      mediaRenderedKey = identity;
      mediaPendingKey = '';
    }
    if (!activeMode) {
      window.clearTimeout(mediaRotateTimer); mediaRotateTimer = 0;
      if (video && mediaWasActive && !video.paused) { video.dataset.resumeAfterMode = String(!mediaUserPaused); mediaPauseRequestUntil = performance.now() + 250; video.pause(); }
      mediaWasActive = false;
      return;
    }
    mediaWasActive = true;
    const imageHasNextTimer = mediaQueue.length > 1 || ['sequence','stop','restore'].includes(mediaPlaybackMode);
    if (imageHasNextTimer && item.kind === 'image' && ['sequence','loop','shuffle','stop','restore'].includes(mediaPlaybackMode) && !mediaRotateTimer) {
      mediaRotateTimer = window.setTimeout(() => {
        mediaRotateTimer = 0;
        const nextIndex=nextPlaybackIndex();
        if(nextIndex<0){void completeMediaPlayback();return;}
        mediaIndex = nextIndex;
        renderMedia();
      }, Math.max(3, Number(item.duration_seconds) || 12) * 1000);
    }
  }
  function handleMediaVideoError() {
    const video = $('#media-video');
    const item = mediaQueue[mediaIndex];
    if (!video || !item || item.kind !== 'video') return;
    const latestUrl = String(item.url || video.dataset.latestSourceUrl || '');
    const failedUrl = video.dataset.sourceUrl || '';
    if (mediaPlaybackErrorRetries >= 1 || !latestUrl || latestUrl === failedUrl) {
      const message = $('#media-error');
      if (message) { message.textContent = '视频无法播放 · 点击重试'; message.hidden = false; }
      return;
    }
    mediaPlaybackErrorRetries += 1;
    const resumeAt = Number(video.currentTime) || 0;
    const resumePlayback = !video.paused && !mediaUserPaused;
    video.dataset.sourceUrl = latestUrl;
    video.src = latestUrl;
    video.load();
    video.addEventListener('loadedmetadata', () => {
      if (resumeAt > 0 && Number.isFinite(video.duration) && resumeAt < video.duration) video.currentTime = resumeAt;
      if (resumePlayback) video.play().catch(() => {});
    }, { once: true });
  }
  $('#media-video')?.addEventListener('ended', () => {
    const current=mediaQueue[mediaIndex];
    if(current?.video_end_behavior==='manual'||current?.video_end_behavior==='stop'||mediaPlaybackMode==='manual'||mediaPlaybackMode==='single-loop')return;
    const nextIndex=nextPlaybackIndex();if(nextIndex<0){void completeMediaPlayback();return;}
    mediaIndex=nextIndex;mediaUserPaused=false;renderMedia();
  });
  function renderAnnouncement(announcement) {
    announcementCache=announcement;
    const section = $('#announcement-screen');
    const displayStyle = announcement?.display_style || 'legacy';
    const informationMode = document.body.dataset.displayMode === 'information';
    const inlineMode = informationMode && ['legacy','widget'].includes(displayStyle);
    const hidden = !announcement || displayStyle === 'admin_only' || inlineMode;
    const publicationId = announcement ? (announcement.publication_id || `${announcement.id}:${announcement.published_at || ''}`) : '';
    const fingerprint = announcement ? `${publicationId}:${announcement.title || ''}:${announcement.content || ''}:${announcement.display_duration_seconds || 0}:${announcement.reminder_enabled ?? 1}:${announcement.reminder_duration_seconds || 3}:${displayStyle}:${announcement.priority||'normal'}:${inlineMode?'inline':'overlay'}` : `empty:${inlineMode?'inline':'overlay'}`;
    if (fingerprint === activeAnnouncementFingerprint) return;
    activeAnnouncementFingerprint = fingerprint;
    window.clearTimeout(announcementReminderTimer); announcementReminderTimer = 0;
    window.clearTimeout(announcementDurationTimer); announcementDurationTimer = 0;
    section.classList.remove('is-alerting');
    section.dataset.displayStyle = displayStyle;
    section.dataset.priority = announcement?.priority || 'normal';
    section.dataset.category = announcement?.category || 'daily';
    section.hidden = hidden;
    document.body.classList.toggle('has-announcement', Boolean(announcement) && !hidden);
    $('#announcement-title').textContent = announcement?.title || '';
    const content = $('#announcement-content');
    content.classList.toggle('announcement-ticker-text', displayStyle === 'ticker');
    content.style.removeProperty('--announcement-ticker-duration');
    if (announcement && displayStyle === 'ticker') {
      const plainText = String(announcement.content || '').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>]/g, ' ').replace(/\s+/g, ' ').trim();
      const tickerText = document.createElement('span');tickerText.textContent = plainText;
      content.replaceChildren(tickerText);
      content.style.setProperty('--announcement-ticker-duration', `${Math.max(14,Math.min(60,plainText.length/4))}s`);
    } else {
      content.innerHTML = announcement ? markdown.render(String(announcement.content || '')) : '';
      hydrateInlineMedia(content);
    }
    if (!announcement || hidden) return;
    const duration = Math.max(0,Math.min(86400,Number(announcement.display_duration_seconds)||0));
    if (duration) {
      const publishedAt = Date.parse(announcement.published_at || '');
      const remaining = duration * 1000 - (Number.isFinite(publishedAt) ? Date.now() - publishedAt : 0);
      if (remaining <= 0) { section.hidden = true; document.body.classList.remove('has-announcement'); }
      else announcementDurationTimer = window.setTimeout(() => { section.hidden = true; document.body.classList.remove('has-announcement'); }, remaining);
    }
    if (Number(announcement.reminder_enabled ?? 1) !== 0 && publicationId) {
      const key = `classnote.announcement.reminded.${publicationId}`;
      let reminded = false;
      try { reminded = localStorage.getItem(key) === '1'; } catch {}
      if (!reminded) {
        try { localStorage.setItem(key, '1'); } catch {}
        const seconds = Math.max(1,Math.min(15,Number(announcement.reminder_duration_seconds)||3));
        section.style.setProperty('--announcement-alert-duration', `${seconds}s`);
        section.classList.add('is-alerting');
        announcementReminderTimer = window.setTimeout(() => section.classList.remove('is-alerting'), seconds * 1000);
      }
    }
  }
  function countdownRemaining(now) {
    if (settings.timer_type === 'countup') {
      const started = Date.parse(settings.timer_started_at || '');
      const elapsed = Math.max(0, Number(settings.timer_elapsed_seconds) || 0) * 1000;
      return settings.timer_status === 'running' && Number.isFinite(started) ? elapsed + Math.max(0, now - started) : elapsed;
    }
    if (settings.countdown_mode === 'date' || settings.timer_type === 'date') {
      const target = Date.parse(settings.countdown_target_at || '');
      return Number.isFinite(target) ? Math.max(0, target - now) : 0;
    }
    if (settings.countdown_status === 'running') {
      const end = Date.parse(settings.countdown_end_at || '');
      return Number.isFinite(end) ? Math.max(0, end - now) : 0;
    }
    if (settings.countdown_status === 'paused') return Math.max(0, Number(settings.countdown_remaining_seconds) || 0) * 1000;
    if (settings.countdown_status === 'finished') return 0;
    return Math.max(0, Number(settings.countdown_duration_seconds) || 0) * 1000;
  }
  function updateCountdown() {
    const remaining = countdownRemaining(Date.now());
    const seconds = Math.ceil(remaining / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    const countup = settings.timer_type === 'countup';
    const dateMode = settings.countdown_mode === 'date' || settings.timer_type === 'date';
    const value = dateMode && days > 0
      ? `${days} 天 ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
      : `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
    const focusLabel = settings.timer_type === 'focus' ? ` · 第 ${settings.timer_cycle_index || 1} 轮${settings.timer_phase === 'break' ? '休息' : '专注'}` : '';
    $('#countdown-title').textContent = `${settings.timer_title || settings.countdown_title || ''}${focusLabel}`;
    $('#countdown-value').textContent = value;
    const duration = settings.timer_type === 'focus'
      ? Math.max(1, Number(settings.timer_phase === 'break' ? settings.timer_break_seconds : settings.timer_focus_seconds) || 1500)
      : Math.max(1, Number(settings.countdown_duration_seconds) || 2700);
    $('#countdown-progress-wrap').hidden = dateMode || countup;
    const progress = countup ? 0 : (1 - remaining / (duration * 1000)) * 100;
    $('#countdown-progress').style.width = `${Math.max(0, Math.min(100, progress))}%`;
    const floating=$('#classroom-floating-timer');if(floating){const show=settings.timer_display_mode==='floating'&&['running','paused'].includes(settings.timer_status)&&document.body.dataset.displayMode!=='countdown';floating.hidden=!show;if(show){$('#classroom-floating-timer-title').textContent=settings.timer_title||'课堂计时';$('#classroom-floating-timer-value').textContent=value;floating.dataset.status=settings.timer_status;}}
    updateLocalTimerStatus();
  }
  function startCountdownTicker() {
    window.clearInterval(countdownTimer);
    updateCountdown();
    countdownTimer = window.setInterval(updateCountdown, 250);
  }
  function updateClock() {
    const now = new Date();
    const dateOptions = settings.desktop_clock_date_format === 'numeric' ? { year:'numeric',month:'2-digit',day:'2-digit' }
      : settings.desktop_clock_date_format === 'iso' ? { year:'numeric',month:'2-digit',day:'2-digit' }
        : settings.desktop_clock_date_format === 'month-day' ? { month:'long',day:'numeric' } : { year:'numeric',month:'long',day:'numeric' };
    const dateText = settings.desktop_clock_date_format === 'iso' ? localDay()
      : settings.desktop_clock_date_format === 'numeric' ? localDay().replaceAll('-', '/') : formatInZone(now, dateOptions);
    const weekday = formatInZone(now, { weekday: 'long' });
    const time = formatClockValue(now);
    const desktopTimeValue = formatClockValue(now, { seconds: settings.desktop_clock_seconds, hour12: settings.desktop_clock_hour12 });
    const desktopTime = settings.desktop_clock_colon === 'hidden' ? desktopTimeValue.replaceAll(':',' ') : desktopTimeValue;
    const period = settings.desktop_clock_ampm && settings.desktop_clock_hour12
      ? new Intl.DateTimeFormat('zh-CN', { timeZone: settings.time_zone || 'Asia/Shanghai', hour: 'numeric', hour12: true }).formatToParts(now).find(part => part.type === 'dayPeriod')?.value || '' : '';
    $('#clock-date').textContent = dateText;
    $('#clock-weekday').textContent = weekday;
    $('#clock-time').textContent = time;
    const desktopDate = $('#desktop-clock-date');
    const desktopDateValue = $('#desktop-clock-date-value');
    const desktopWeekday = $('#desktop-clock-weekday');
    const desktopPeriod = $('#desktop-clock-period');
    const { time: desktopClockColor, date: dateColor, weekday: weekdayColor } = clockTextColors();
    desktopDateValue.textContent = settings.desktop_clock_date ? dateText : '';
    desktopWeekday.textContent = settings.desktop_clock_weekday ? weekday : '';
    desktopPeriod.textContent = period;
    desktopDateValue.hidden = !desktopDateValue.textContent;
    desktopWeekday.hidden = !desktopWeekday.textContent;
    desktopPeriod.hidden = !desktopPeriod.textContent;
    desktopDate.hidden = !desktopDateValue.textContent && !desktopWeekday.textContent && !period;
    Object.assign(desktopDateValue.style,{color:dateColor,fontSize:`${Number(settings.desktop_clock_date_size)||24}px`,fontWeight:String(settings.desktop_clock_date_weight||450)});
    Object.assign(desktopWeekday.style,{color:weekdayColor,fontSize:`${Number(settings.desktop_clock_weekday_size)||20}px`,fontWeight:String(settings.desktop_clock_weekday_weight||400)});
    Object.assign(desktopPeriod.style,{color:dateColor,fontSize:`${Number(settings.desktop_clock_date_size)||24}px`,fontWeight:String(settings.desktop_clock_date_weight||450)});
    const clockGroup = $('#desktop-clock-group');
    clockGroup.dataset.clockStyle = settings.desktop_clock_style || 'digital';
    clockGroup.dataset.colon = settings.desktop_clock_colon || 'solid';
    clockGroup.dataset.position = settings.desktop_clock_position || 'center';
    clockGroup.dataset.align = settings.desktop_clock_align || 'center';
    clockGroup.dataset.date = String(Boolean(settings.desktop_clock_date || settings.desktop_clock_weekday || period));
    clockGroup.dataset.effects = settings.desktop_clock_effects || 'subtle';
    clockGroup.dataset.backgroundParticles = String(Boolean(settings.desktop_clock_background_particles && settings.desktop_clock_effects !== 'static'));
    clockGroup.style.setProperty('--desktop-clock-size', `${Math.max(80,Math.min(400,Number(settings.desktop_clock_size)||190))}px`);
    clockGroup.style.setProperty('--desktop-clock-color', desktopClockColor);
    clockGroup.style.setProperty('--desktop-clock-brightness', String(Math.max(.1,Math.min(1,Number(settings.desktop_clock_brightness)||1))));
    if (document.body.dataset.displayMode === 'desktop_clock') drawClockFace($('#desktop-clock-time'), desktopTime);
    if (document.body.dataset.displayMode === 'information') drawClockFace($('#information-time'), desktopTime, true);
    $('#information-date').textContent = dateText;
    $('#information-weekday').textContent = weekday;
    if (document.body.dataset.displayMode === 'information') updateInformationView();
    const parts = timeParts(now);
    $('#analog-clock-face .clock-hand-hour').style.transform = `rotate(${((parts.hour % 12) + parts.minute / 60) * 30}deg)`;
    $('#analog-clock-face .clock-hand-minute').style.transform = `rotate(${(parts.minute + parts.second / 60) * 6}deg)`;
    $('#analog-clock-face .clock-hand-second').style.transform = `rotate(${parts.second * 6}deg)`;
    const minuteStamp = `${parts.hour}:${parts.minute}`;
    if (settings.desktop_clock_style === 'flip' && lastDesktopClockMinute && minuteStamp !== lastDesktopClockMinute) {
      const group = $('#desktop-clock-group');
      const animateFlip = settings.desktop_clock_flip_animation && settings.desktop_clock_effects !== 'static' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      group.style.setProperty('--clock-flip-duration',`${Math.max(.1,Math.min(1.2,Number(settings.desktop_clock_flip_speed)||.24))}s`);
      group.classList.remove('is-flipping');
      if(animateFlip){void group.offsetWidth;group.classList.add('is-flipping');}
    }
    lastDesktopClockMinute = minuteStamp;
    if (document.body.dataset.displayMode === 'desktop_clock') renderDesktopClockWidgets();
  }
  function renderHistory() {
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `history-item${Number(entry.id) === Number(selectedId) ? ' is-selected' : ''}`;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(Number(entry.id) === Number(selectedId)));
      button.append(document.createElement('span'));
      button.firstChild.className = 'history-date';
      button.firstChild.textContent = formatDate(entry.date);
      const title = document.createElement('span');
      title.className = `history-title${entry.title ? '' : ' is-untitled'}`;
      title.textContent = entry.title || '无标题';
      button.append(title);
      button.addEventListener('click', () => selectEntry(entry, { remote: false }));
      fragment.append(button);
    }
    historyList.replaceChildren(fragment);
  }
  function selectedIndex() { return entries.findIndex(entry => Number(entry.id) === Number(selectedId)); }
  function selectEntry(entry, { remote = false, animate = true } = {}) {
    if (Number(entry?.id) !== Number(selectedId)) resetImageZoom();
    selectedId = entry ? Number(entry.id) : null;
    followsLatest = Boolean(entry && Number(entry.id) === Number(entries[0]?.id));
    selectedPage = remote ? Math.max(1, selectedPage) : 1;
    resetAutoDisplayDeadline();
    if (animate) card.classList.add('is-switching');
    window.setTimeout(() => {
      renderSelectedEntry();
      if (animate) requestAnimationFrame(() => card.classList.remove('is-switching'));
    }, animate ? 120 : 0);
  }
  function renderSelectedEntry() {
    const entry = entries.find(item => Number(item.id) === Number(selectedId)) || null;
    noteHeading.hidden = !entry?.title;
    noteTitle.textContent = entry?.title || '';
    const fingerprint = contentFingerprint(entry);
    if (fingerprint && (fingerprint === renderedContentFingerprint || fingerprint === pendingContentFingerprint)) {
      renderHistory();
      return;
    }
    const generation = ++selectedRenderGeneration;
    pendingContentFingerprint = fingerprint;
    if (!entry) {
      pendingContentFingerprint = '';
      renderedContentFingerprint = '';
      selectedBlocks = [];
      pages = [];
      const empty = document.createElement('div');
      empty.className = 'display-empty';
      empty.textContent = '今天还没有知识点';
      pageRoot.replaceChildren(empty);
      pageControls.hidden = true;
      renderHistory();
      applyEmptyStrategy();
      sendHeartbeat();
      return;
    }
    const rendered = document.createElement('div');
    rendered.innerHTML = markdown.render(String(entry.content || ''));
    hydrateInlineMedia(rendered);
    const blocks = [...rendered.children];
    if (!blocks.length && entry.content) {
      const paragraph = document.createElement('p'); paragraph.textContent = entry.content; blocks.push(paragraph);
    }
    void waitForInlineImages(rendered).then(() => {
      if (generation !== selectedRenderGeneration || Number(selectedId) !== Number(entry.id)) return;
      pages = paginateBlocks(blocks);
      selectedBlocks = blocks;
      renderedContentFingerprint = fingerprint;
      pendingContentFingerprint = '';
      selectedPage = Math.min(Math.max(1, selectedPage), Math.max(1, pages.length));
      paginationSizeFingerprint = `${pageRoot.clientWidth}x${pageRoot.clientHeight}`;
      showPage(selectedPage, false);
      renderHistory();
      applyEmptyStrategy();
      sendHeartbeat();
    });
  }
  function retryCurrentMedia() {
    const item = mediaQueue[mediaIndex];
    if (!item) return;
    $('#media-error').hidden = true;
    if (item.kind === 'image') {
      mediaImageFailedIdentity = '';
      mediaImageFailedUrl = '';
      mediaImageAutoRetryIdentity = '';
      mediaPendingKey = '';
      renderMedia();
      return;
    }
    if (item.kind === 'video') {
      const video = $('#media-video');
      if (!video) return;
      const latestUrl = String(item.url || video.dataset.latestSourceUrl || video.dataset.sourceUrl || '');
      if (!latestUrl) return;
      const resumeAt = Number(video.currentTime) || 0;
      const identity = mediaIdentity(item);
      mediaPlaybackErrorRetries = 0;
      mediaUserPaused = false;
      video.dataset.resourceIdentity = identity;
      video.dataset.sourceUrl = latestUrl;
      video.dataset.latestSourceUrl = latestUrl;
      video.addEventListener('loadedmetadata', () => {
        if (resumeAt > 0 && Number.isFinite(video.duration) && resumeAt < video.duration) video.currentTime = resumeAt;
        video.play().catch(() => {
          const message = $('#media-error');
          if (message) { message.textContent = '请在教室大屏本地点击播放'; message.hidden = false; }
        });
      }, { once: true });
      video.src = latestUrl;
      video.load();
      return;
    }
    if (item.kind === 'pdf') {
      const pdf = $('#media-pdf');
      if (pdf && item.url) pdf.src = item.url;
    }
  }
  function paginateBlocks(blocks) {
    if (!blocks.length) return [];
    const availableHeight = Math.max(120, pageRoot.clientHeight || card.clientHeight - 160);
    const measurePage = document.createElement('div');
    measurePage.className = 'note-page is-current';
    measurePage.style.cssText = `position:absolute;left:-300vw;top:0;width:${pageRoot.clientWidth}px;height:${availableHeight}px;visibility:hidden;pointer-events:none;`;
    const measureContent = document.createElement('div');
    measureContent.className = 'note-page-content';
    measurePage.append(measureContent); pageRoot.append(measurePage);
    const measurementClone = block => {
      const clone = block.cloneNode(true);
      const sourceImages = [...(block.matches?.('img') ? [block] : []), ...(block.querySelectorAll?.('img') || [])];
      const cloneImages = [...(clone.matches?.('img') ? [clone] : []), ...(clone.querySelectorAll?.('img') || [])];
      for (const [index, image] of cloneImages.entries()) {
        const sourceImage = sourceImages[index];
        image.removeAttribute('src'); image.removeAttribute('srcset');
        if (sourceImage?.naturalWidth && sourceImage?.naturalHeight) {
          image.width = sourceImage.naturalWidth; image.height = sourceImage.naturalHeight;
          image.style.aspectRatio = `${sourceImage.naturalWidth} / ${sourceImage.naturalHeight}`;
        }
      }
      return clone;
    };
    const groups = [];
    let group = [];
    for (const block of blocks) {
      const clone = measurementClone(block);
      measureContent.append(clone);
      if (measurePage.scrollHeight > measurePage.clientHeight + 2 && group.length) {
        measureContent.removeChild(clone);
        groups.push(group);
        group = [block];
        measureContent.replaceChildren(measurementClone(block));
      } else group.push(block);
    }
    if (group.length) groups.push(group);
    measurePage.remove();
    const created = [];
    for (const [index, groupBlocks] of groups.entries()) {
      const page = document.createElement('section'); page.className = `note-page${index === 0 ? ' is-current' : ''}`;
      page.setAttribute('aria-label', `第 ${index + 1} 页`);
      const content = document.createElement('div'); content.className = 'note-page-content';
      for (const block of groupBlocks) content.append(block);
      page.append(content); created.push(page);
    }
    pageRoot.replaceChildren(...created);
    return created;
  }
  function showPage(page, animate = true) {
    if (!pages.length) {
      pageControls.hidden = true;
      return;
    }
    const nextPage = Math.min(Math.max(1, page), pages.length);
    if (nextPage !== selectedPage) resetImageZoom();
    selectedPage = nextPage;
    pages.forEach((item, index) => item.classList.toggle('is-current', index + 1 === selectedPage));
    pageControls.hidden = pages.length < 2;
    $('#page-count').textContent = pages.length > 1 ? `${selectedPage} / ${pages.length}` : '';
    $('#page-prev').disabled = selectedPage <= 1;
    $('#page-next').disabled = selectedPage >= pages.length;
    if (animate) pages[selectedPage - 1]?.scrollTo({ top: 0, behavior: 'smooth' });
    resetAutoDisplayDeadline();
    refreshAutoDisplay();
    sendHeartbeat();
  }
  function schedulePagination() {
    window.clearTimeout(layoutTimer);
    if (!selectedId || !selectedBlocks.length) return;
    layoutTimer = window.setTimeout(() => {
      const nextSize = `${pageRoot.clientWidth}x${pageRoot.clientHeight}`;
      if (nextSize === paginationSizeFingerprint) return;
      const oldPage = selectedPage;
      pages = paginateBlocks(selectedBlocks);
      paginationSizeFingerprint = nextSize;
      showPage(Math.min(oldPage, pages.length || 1), false);
    }, 180);
  }
  function applyEmptyStrategy() {
    const mode = terminalKind==='preview'&&previewLayoutOverride ? 'information' : localModeOverride ? (localModeOverrideMode || 'standard') : settings.mode;
    const effectiveMode = mode === 'standby' ? 'desktop_clock' : mode;
    if (document.body.dataset.displayMode !== effectiveMode) applyPresentationMode(effectiveMode);
    refreshAutoDisplay();
  }
  function makeHeartbeatPayload() {
    const activePage=whiteboardDocument.pages?.find(item=>item.id===whiteboardDocument.active_page_id)||whiteboardDocument.pages?.[0];
    const timerStatus=settings.timer_status&&settings.timer_status!=='idle'?settings.timer_status:settings.countdown_status||settings.timer_status||'idle';
    const activeTool=document.body.dataset.displayMode==='whiteboard'?'whiteboard':annotationModeActive?'annotation':$('#display-spotlight-layer')&&!$('#display-spotlight-layer').hidden?'spotlight':$('#display-magnifier')&&!$('#display-magnifier').hidden?'magnifier':document.body.classList.contains('tools-open')?$('#classroom-tools-panel')?.dataset.view||'tools':'display';
    return {
      terminal_id: terminalId, terminal_token: terminalToken, kind: 'screen', terminal_name: 'ClassNote 教室大屏',
      system_id: 'classic', system_revision: displaySystemRevision,
      system_error: forceClassicRecovery ? 'Local Classic OS recovery requested after Display OS startup failure.' : '',
      entry_id: selectedId, page: selectedPage, mode: document.body.dataset.displayMode || 'standard',
      interaction_state: {
        active_tool: activeTool, whiteboard_active: document.body.dataset.displayMode==='whiteboard', annotation_active: annotationModeActive,
        whiteboard_local_active: document.body.dataset.displayMode==='whiteboard'&&whiteboardLocalActive,
        whiteboard_state: document.body.dataset.displayMode==='whiteboard'?(whiteboardLocalActive?'LOCAL_ACTIVE':'IDLE'):'IDLE',
        whiteboard_page: Math.max(1,(whiteboardDocument.pages||[]).findIndex(item=>item.id===activePage?.id)+1), whiteboard_pages: Math.max(1,whiteboardDocument.pages?.length||1),
        whiteboard_sync: $('#display-whiteboard-sync')?.textContent||'未知', timer_status: timerStatus,
        timer_type: settings.timer_type==='countdown'&&/考试/.test(settings.timer_title||settings.countdown_title||'')?'exam':settings.timer_type||'countdown', timer_remaining_seconds: Math.max(0,Math.ceil(countdownRemaining(Date.now())/1000)),
        image_zoom_active: imageZoom.scale>1.001||imageZoom.pointers.size>0, image_zoom_scale: Math.round(imageZoom.scale*100)/100,
        fullscreen: Boolean(fullscreenElement()), toolbar_visible: document.body.classList.contains('controls-awake'),
        local_controls_enabled: Boolean(settings.local_controls_enabled)
      },
      resolution: `${screen.width}x${screen.height}`, user_agent: navigator.userAgent.slice(0, 512),
      uptime_seconds: Math.floor((Date.now() - displayStartedAt) / 1000),
      received_config_revision: Math.max(0, stateRevision), applied_config_revision: Math.max(0, stateRevision),
      received_control_revision: Math.max(0, controlRevision), applied_control_revision: Math.max(0, controlRevision)
    };
  }
  function scheduleFallbackHeartbeat(delay = 0) {
    if (terminalKind === 'preview') return;
    window.clearTimeout(heartbeatFallbackTimer);
    heartbeatFallbackTimer = window.setTimeout(() => {
      heartbeatFallbackTimer = 0;
      void runFallbackHeartbeat();
    }, delay);
  }
  async function runFallbackHeartbeat() {
    if (terminalKind === 'preview') return;
    if (heartbeatFallbackBusy) { scheduleFallbackHeartbeat(1000); return; }
    heartbeatFallbackBusy = true;
    let retryDelay = 5000;
    try {
      latestHeartbeatPayload = makeHeartbeatPayload();
      await getJSON('/api/display/heartbeat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(latestHeartbeatPayload) });
    } catch { retryDelay = navigator.onLine ? 10000 : 15000; }
    finally {
      heartbeatFallbackBusy = false;
      scheduleFallbackHeartbeat(retryDelay);
    }
  }
  function sendHeartbeat() {
    if (terminalKind === 'preview') return;
    const payload = makeHeartbeatPayload();
    latestHeartbeatPayload = payload;
    if (heartbeatWorker) {
      try { heartbeatWorker.postMessage({ type: 'update', payload }); return; }
      catch { heartbeatWorker.terminate(); heartbeatWorker = null; }
    }
    if (!heartbeatFallbackTimer) scheduleFallbackHeartbeat(0);
  }
  function startTerminalHeartbeat() {
    if (terminalKind === 'preview') return;
    if (heartbeatWorker) { sendHeartbeat(); return; }
    if ('Worker' in window) {
      try {
        heartbeatWorker = new Worker(buildAsset('/assets/display-heartbeat-worker.js'));
        heartbeatWorker.onmessage = event => {
          if (event.data?.type === 'heartbeat') {
            document.body.classList.toggle('heartbeat-degraded', !event.data.ok);
            if (!event.data.ok) $('#connection-message').textContent = '终端通信中断，正在重连';
          }
        };
        heartbeatWorker.onerror = () => {
          heartbeatWorker?.terminate(); heartbeatWorker = null;
          scheduleFallbackHeartbeat(0);
        };
        heartbeatWorker.onmessageerror = () => {
          heartbeatWorker?.terminate(); heartbeatWorker = null;
          scheduleFallbackHeartbeat(0);
        };
        heartbeatWorker.postMessage({ type: 'start', payload: makeHeartbeatPayload() });
        window.clearTimeout(heartbeatFallbackTimer); heartbeatFallbackTimer = 0;
        return;
      } catch { heartbeatWorker = null; }
    }
    scheduleFallbackHeartbeat(0);
  }
  var classicReadyPending = false;
  function signalClassicSystemReady(source='server') {
    if(window.__classnoteSystemReady===true||classicReadyPending)return;
    classicReadyPending = true;
    var fontsReady = document.fonts?.ready || Promise.resolve();
    Promise.race([fontsReady,new Promise(resolve=>window.setTimeout(resolve,1200))])
      .catch(()=>{})
      .then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      .then(()=>{
        classicReadyPending = false;
        if(window.__classnoteSystemReady===true)return;
        window.__classnoteSystemReady=true;
        window.dispatchEvent(new CustomEvent('classnote-system-ready',{detail:{ok:true,system:'classic',source}}));
      });
  }
  async function refresh() {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const remote = await getJSON(`/api/display/state?whiteboard_revision=${encodeURIComponent(remoteWhiteboardRevision)}`);
      displayStateLoadFailed=false;const _wasFirstLoad=!hasLoadedDisplayState;hasLoadedDisplayState=true;if(_wasFirstLoad&&new URLSearchParams(location.search).get('shell')==='1'&&window.parent&&window.parent!==window){window.parent.postMessage({type:'classnote:system-ready',system:'classic'},location.origin);}
      if (terminalKind !== 'preview') {
        const desiredSystem = remote.display_system?.desired_system === 'display-os' ? 'display-os' : 'classic';
        displaySystemRevision = Math.max(0, Number(remote.display_system?.system_revision) || 0);
        if (desiredSystem !== 'classic' && !forceClassicRecovery) {
          const inShell = new URLSearchParams(location.search).get('shell') === '1' && window.parent && window.parent !== window;
          if (inShell) {
            window.parent.postMessage({ type: 'classnote:switch-system', target: 'display-os' }, location.origin);
            return;
          }
          const transition=window.ClassNoteSystemTransition;
          if(transition){ void transition.leave('spatial-focus','/display-os.html'); }
          else location.replace('/display-os.html');
          return;
        }
        if (forceClassicRecovery && desiredSystem === 'classic' && remote.display_system?.active_system === 'classic') {
          forceClassicRecovery = false;
          const recoveryUrl = new URL(location.href); recoveryUrl.searchParams.delete('recover');
          history.replaceState(history.state, '', recoveryUrl);
        }
        sendHeartbeat();
      }
      courses = Array.isArray(remote.courses) ? remote.courses : [];
      weekCourses = Array.isArray(remote.week_courses) ? remote.week_courses : [];
      tasks = Array.isArray(remote.tasks) ? remote.tasks : [];
      stateClassName = remote.class_info?.name || '';
      informationLayout=previewLayoutOverride||remote.information_layout||null;weatherData=remote.weather||null;
      let keepLocalModeRestore=false;
      if(localModeRestorePending){
        const pendingRevision=Number(localModeRestorePending.revision);
        if(remote.settings?.mode==='whiteboard'&&Number(remote.config_revision)===pendingRevision){
          localModeOverride=true;localModeOverrideMode=localModeRestorePending.mode;keepLocalModeRestore=true;
          void syncPendingLocalModeRestore();
        }else{
          savePendingLocalModeRestore(null);
          localModeOverride=false;localModeOverrideMode='';
        }
      }
      const incomingWhiteboardRevision=Number(remote.whiteboard?.revision||0);
      if(remote.whiteboard?.document&&incomingWhiteboardRevision!==remoteWhiteboardRevision){remoteWhiteboardDocument=normalizeClientWhiteboard(remote.whiteboard.document);remoteWhiteboardRevision=incomingWhiteboardRevision;whiteboardRevision=incomingWhiteboardRevision;if(document.body.dataset.displayMode==='whiteboard')drawWhiteboard();}
      if(remote.whiteboard&&!remote.whiteboard.document&&remoteWhiteboardRevision>=0){remote.whiteboard={...remote.whiteboard,document:remoteWhiteboardDocument};}
      updateMediaQueue(remote.media_queue,remote.media_playback_mode);
      renderAnnouncement(remote.announcement || null);
      if (Number(remote.config_revision) !== stateRevision) {
        stateRevision = Number(remote.config_revision);
        settings = { ...defaults, ...(remote.settings || {}) };
        if(!keepLocalModeRestore){localModeOverride = false;localModeOverrideMode='';}
        applySettings();
      }
      syncDesktopWallpaper(remote.wallpaper);
      updateInformationView();
      renderDesktopClockWidgets();
      renderMedia();
      renderAnnotationLayer();
      const incomingControlRevision = Number(remote.control?.revision || 0);
      const newControl = incomingControlRevision !== controlRevision;
      if (newControl && !settings.frozen) {
        controlRevision = incomingControlRevision;
        source = remote.control?.source === 'queue' ? 'queue' : 'history';
      }
      if (settings.frozen && selectedId) {
        saveCache({ state: remote, entries, all_entries: allEntries, saved_at: Date.now() });
        setConnection(true);
        signalClassicSystemReady('server');
        await sendHeartbeat();
        return;
      }
      if (newControl) {
        controlRevision = incomingControlRevision;
        source = remote.control?.source === 'queue' ? 'queue' : 'history';
      }
      const [selectedData, allData] = await Promise.all([
        getJSON(source === 'queue' ? '/api/queue' : '/api/knowledge'),
        source === 'queue' ? getJSON('/api/knowledge') : Promise.resolve(null)
      ]);
      if (!Array.isArray(selectedData) || !Array.isArray(allData || selectedData)) throw new Error('大屏内容格式无效。');
      const previousHead = entries[0];
      const nextFingerprint = selectedData[0] ? `${selectedData[0].id}:${selectedData[0].updated_at}` : '';
      entries = selectedData;
      allEntries = allData || selectedData;
      updateInformationView();
      const requestedEntryId = remote.control?.entry_id == null ? null : Number(remote.control.entry_id);
      const requestedEntry = requestedEntryId == null ? null : entries.find(item => Number(item.id) === requestedEntryId);
      const changedHead = nextFingerprint && nextFingerprint !== lastHeadFingerprint;
      if (newControl) {
        const target = requestedEntry || entries[0] || null;
        selectedPage = Math.max(1, Number(remote.control?.page || 1));
        if (target) selectEntry(target, { remote: true, animate: selectedId !== null && Number(selectedId) !== Number(target.id) });
        else selectEntry(null, { remote: true, animate: false });
      } else if (!entries.some(item => Number(item.id) === Number(selectedId))) {
        const target = entries[0] || null;
        selectEntry(target, { remote: true, animate: false });
      } else if (changedHead && nextFingerprint !== lastHeadFingerprint && settings.wake_on_publish && document.body.dataset.displayMode === 'desktop_clock') {
        localModeOverride = true;
        selectEntry(entries[0], { remote: true, animate: true });
        applySettings();
      } else if (changedHead && followsLatest && Number(selectedId) !== Number(entries[0]?.id)) {
        selectEntry(entries[0], { remote: true, animate: true });
      } else {
        const selected = entries.find(item => Number(item.id) === Number(selectedId));
        const fingerprint = contentFingerprint(selected);
        if (fingerprint !== renderedContentFingerprint && fingerprint !== pendingContentFingerprint) renderSelectedEntry();
        else { noteHeading.hidden = !selected?.title; noteTitle.textContent = selected?.title || ''; renderHistory(); }
        applyEmptyStrategy();
      }
      if (changedHead && lastHeadFingerprint && lastHeadFingerprint !== nextFingerprint) {
        card.classList.add('is-new-data');
        window.setTimeout(() => card.classList.remove('is-new-data'), 700);
      }
      lastHeadFingerprint = nextFingerprint;
      refreshAutoDisplay();
      saveCache({ state: remote, entries, all_entries: allEntries, saved_at: Date.now() });
      setConnection(true);
      signalClassicSystemReady('server');
      await sendHeartbeat();
    } catch (error) {
      displayStateLoadFailed=true;
      renderInformationWidgets();
      if (error?.data?.pairing_required) {
        try { localStorage.removeItem('classnote.display.cache.v1'); } catch {}
        setPairingNotice(true); setConnection(false, '请通过管理端完成终端配对');
        return;
      }
      const cached = readCache();
      if ((!entries.length || !selectedId) && cached && Array.isArray(cached.entries)) {
        settings = { ...defaults, ...(cached.state?.settings || {}) };
        hasLoadedDisplayState=true;
        stateRevision = Number(cached.state?.config_revision || 0);
        courses = Array.isArray(cached.state?.courses) ? cached.state.courses : [];
        weekCourses = Array.isArray(cached.state?.week_courses) ? cached.state.week_courses : [];
        tasks = Array.isArray(cached.state?.tasks) ? cached.state.tasks : [];
        stateClassName = cached.state?.class_info?.name || '';
        informationLayout=previewLayoutOverride||cached.state?.information_layout||null;weatherData=cached.state?.weather||null;
        remoteWhiteboardDocument=normalizeClientWhiteboard(cached.state?.whiteboard?.document||{strokes:[],redo:[]});remoteWhiteboardRevision=Number(cached.state?.whiteboard?.revision||0);whiteboardRevision=remoteWhiteboardRevision;
        updateMediaQueue(cached.state?.media_queue,cached.state?.media_playback_mode);
        renderAnnouncement(cached.state?.announcement || null);
        entries = cached.entries; allEntries = cached.all_entries || cached.entries;
        const target = entries.find(item => Number(item.id) === Number(selectedId)) || entries[0] || null;
        applySettings(); selectEntry(target, { remote: true, animate: false });
        signalClassicSystemReady('cache');
      }
      setConnection(false, error?.name === 'TimeoutError' ? '连接超时，正在重连' : '连接中断，正在重连');
    } finally {
      pollBusy = false;
      window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(refresh, 5000);
    }
  }
  function nextEntry(delta) {
    const index = selectedIndex();
    if (index < 0) return;
    const target = entries[index + delta];
    if (target) selectEntry(target);
  }
  function nextPage(delta) { showPage(selectedPage + delta); }
  function nextAutoDisplayTask() {
    if (settings.frozen || ['desktop_clock', 'countdown', 'information', 'media', 'whiteboard'].includes(document.body.dataset.displayMode)) return null;
    // Finish every page of the current entry before switching to another one.
    if (settings.auto_page_turn && pages.length > 1 && selectedPage < pages.length) {
      const seconds = Math.max(5, Number(settings.page_interval) || 12);
      return { type: 'page', key: `page:${selectedId}:${selectedPage}:${seconds}`, seconds };
    }
    if (settings.auto_play && entries.length > 1) {
      const index = selectedIndex();
      const hasNext = index >= 0;
      if (hasNext) {
        const seconds = Math.max(5, Number(settings.switch_interval) || 30);
        return { type: 'entry', key: `entry:${selectedId}:${seconds}`, seconds };
      }
    }
    return null;
  }
  function formatRemaining(milliseconds) {
    const total = Math.max(0, Math.ceil(milliseconds / 1000));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  function updateAutoDisplayIndicator() {
    const indicator = $('#auto-display-indicator');
    if (!indicator) return;
    const task = nextAutoDisplayTask();
    indicator.hidden = !task && !autoDisplayPaused;
    if (indicator.hidden) return;
    const label = $('#auto-display-label');
    const remaining = $('#auto-display-remaining');
    const icon = $('#auto-display-icon');
    const paused = autoDisplayPaused;
    const currentTask = task || { type: autoDisplayTaskKey.startsWith('page:') ? 'page' : 'entry' };
    label.textContent = paused ? '轮播已暂停' : currentTask.type === 'page' ? '自动翻页' : '自动轮播';
    remaining.textContent = formatRemaining(paused ? autoDisplayPausedRemaining : autoDisplayDeadline - Date.now());
    indicator.setAttribute('aria-label', paused ? '继续自动展示' : '暂停自动展示');
    indicator.title = paused ? '继续自动展示' : '暂停自动展示';
    if (icon) icon.src = `/assets/icons/${paused ? 'play' : 'pause'}.svg`;
  }
  function clearAutoDisplayTimer() {
    window.clearTimeout(autoDisplayTimer);
    autoDisplayTimer = 0;
  }
  function resetAutoDisplayDeadline() {
    autoDisplayDeadline = 0;
    autoDisplayTaskKey = '';
    autoDisplayPaused = false;
    autoDisplayPausedRemaining = 0;
    clearAutoDisplayTimer();
  }
  function refreshAutoDisplay({ reset = false } = {}) {
    const task = nextAutoDisplayTask();
    if (!task) {
      clearAutoDisplayTimer();
      autoDisplayDeadline = 0;
      autoDisplayTaskKey = '';
      autoDisplayPaused = false;
      autoDisplayPausedRemaining = 0;
      updateAutoDisplayIndicator();
      return;
    }
    if (reset || task.key !== autoDisplayTaskKey || (!autoDisplayDeadline && !autoDisplayPaused)) {
      clearAutoDisplayTimer();
      autoDisplayTaskKey = task.key;
      autoDisplayDeadline = Date.now() + task.seconds * 1000;
      autoDisplayPaused = false;
      autoDisplayPausedRemaining = 0;
    }
    if (!autoDisplayPaused && !autoDisplayTimer) {
      autoDisplayTimer = window.setTimeout(() => {
        autoDisplayTimer = 0;
        if (Date.now() + 30 < autoDisplayDeadline) { refreshAutoDisplay(); return; }
        const due = nextAutoDisplayTask();
        if (!due || due.key !== autoDisplayTaskKey) { refreshAutoDisplay(); return; }
        autoDisplayDeadline = 0;
        if (due.type === 'page') nextPage(1);
        else {
          const index = selectedIndex();
          let next = index + 1;
          if (next >= entries.length) next = 0;
          if (entries[next]) selectEntry(entries[next], { animate: true });
        }
        refreshAutoDisplay({ reset: true });
      }, Math.max(0, autoDisplayDeadline - Date.now()));
    }
    updateAutoDisplayIndicator();
  }
  function toggleAutoDisplayPause() {
    if (!autoDisplayPaused) {
      if (!autoDisplayTaskKey) return;
      autoDisplayPausedRemaining = Math.max(0, autoDisplayDeadline - Date.now());
      autoDisplayPaused = true;
      clearAutoDisplayTimer();
    } else {
      const task = nextAutoDisplayTask();
      if (!task) { resetAutoDisplayDeadline(); refreshAutoDisplay(); return; }
      autoDisplayPaused = false;
      autoDisplayTaskKey = task.key;
      autoDisplayDeadline = Date.now() + autoDisplayPausedRemaining;
      autoDisplayPausedRemaining = 0;
    }
    refreshAutoDisplay();
  }
  function fullscreenElement(){return document.fullscreenElement||document.webkitFullscreenElement||null;}
  function syncFullscreenControl() {
    const buttons=document.querySelectorAll('[data-local-tool="fullscreen"]');if(!buttons.length)return;
    const active=Boolean(fullscreenElement()),label=active?'退出全屏':'全屏',iconName=active?'minimize':'maximize';
    for(const button of buttons){const image=button.querySelector('.ui-icon');if(image)image.src=`/assets/icons/${iconName}.svg`;const iconPlaceholder=button.querySelector('[data-lucide]');if(iconPlaceholder)iconPlaceholder.dataset.lucide=iconName;const caption=button.lastElementChild;if(caption&&caption!==image)caption.textContent=label;button.setAttribute('aria-label',label);button.title=label;}
    sendHeartbeat();
  }
  function refreshDisplayViewport(){window.requestAnimationFrame(()=>{drawWhiteboard();renderAnnotationLayer();repositionOpenPanels();});}
  function canWakeDisplayControls(event){
    if(annotationModeActive||document.body.dataset.displayMode==='whiteboard'||spotlightDrag||imageZoom.pointers.size||!$('#display-magnifier')?.hidden)return false;
    const target=event?.target;if(target?.closest?.('#display-whiteboard-live-canvas,#display-annotation-canvas,#display-annotation-toolbar,#display-whiteboard-dock,#display-spotlight-controls,#display-magnifier-close'))return false;
    return true;
  }
  let controlsIdleTimer = 0;
  function wakeDisplayControls(event) {
    if(!canWakeDisplayControls(event))return;
    const wasAwake=document.body.classList.contains('controls-awake');
    document.body.classList.add('controls-awake');
    window.clearTimeout(controlsIdleTimer);
    if(!wasAwake)sendHeartbeat();
    if(settings.toolbar_fixed_visible)return;
    controlsIdleTimer = window.setTimeout(() => {if(document.body.classList.contains('controls-awake')){document.body.classList.remove('controls-awake');sendHeartbeat();}}, Math.max(1000,Math.min(30000,(Number(settings.toolbar_auto_hide_seconds)||4)*1000)));
  }
  async function toggleFullscreen() {
    const inShell = new URLSearchParams(location.search).get('shell') === '1' && window.parent && window.parent !== window;
    if (inShell) {
      window.parent.postMessage({ type: 'classnote:toggle-fullscreen' }, location.origin);
      return;
    }
    try {
      if (!fullscreenElement()) {
        const request=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;
        if(!request)throw new Error('当前浏览器不支持网页全屏');
        await request.call(document.documentElement);
      } else {
        const exit=document.exitFullscreen||document.webkitExitFullscreen;
        if(!exit)throw new Error('当前浏览器不支持退出网页全屏');
        await exit.call(document);
      }
    } catch {
      const feedback = $('#display-local-feedback');
      if (feedback) {
        feedback.textContent = '浏览器没有允许网页全屏，请在大屏本地操作';
        feedback.hidden = false;
        window.setTimeout(() => { feedback.hidden = true; }, 3600);
      }
    }
    finally { syncFullscreenControl(); }
  }

  $('#page-prev').addEventListener('click', () => nextPage(-1));
  $('#page-next').addEventListener('click', () => nextPage(1));
  $('#information-today-open')?.addEventListener('click',openInformationKnowledge);
  $('#auto-display-indicator').addEventListener('click', toggleAutoDisplayPause);
  $('#media-prev').addEventListener('click', () => stepMedia(-1));
  $('#media-next').addEventListener('click', () => stepMedia(1));
  $('#terminal-pairing-refresh')?.addEventListener('click', () => { terminalPairingCode = ''; void startTerminalPairing(); });
  $('#media-error').addEventListener('click', retryCurrentMedia);
  document.addEventListener('fullscreenchange',()=>{syncFullscreenControl();refreshDisplayViewport();});
  document.addEventListener('fullscreenerror',()=>{syncFullscreenControl();refreshDisplayViewport();});
  document.addEventListener('webkitfullscreenchange',()=>{syncFullscreenControl();refreshDisplayViewport();});
  document.addEventListener('webkitfullscreenerror',()=>{syncFullscreenControl();refreshDisplayViewport();});
  window.addEventListener('orientationchange',refreshDisplayViewport,{passive:true});
  window.addEventListener('resize',refreshDisplayViewport,{passive:true});
  window.visualViewport?.addEventListener('resize',refreshDisplayViewport,{passive:true});
  window.visualViewport?.addEventListener('scroll',refreshDisplayViewport,{passive:true});
  window.addEventListener('resize',refreshDisplayViewport,{passive:true});
  document.addEventListener('pointerdown', wakeDisplayControls, { passive: true });
  window.addEventListener('scroll', refreshDisplayViewport, { capture: true, passive: true });
  const queueVideo = $('#media-video');
  queueVideo.addEventListener('pause', () => { if (performance.now() > mediaPauseRequestUntil) mediaUserPaused = true; });
  queueVideo.addEventListener('play', () => { mediaUserPaused = false; mediaPlaybackErrorRetries = 0; $('#media-error').hidden = true; });
  queueVideo.addEventListener('waiting', () => {
    queueVideo.classList.add('is-loading');
    window.clearTimeout(mediaLoadingTimer);
    mediaLoadingTimer = window.setTimeout(() => { $('#media-loading').hidden = false; }, 450);
  });
  queueVideo.addEventListener('playing', () => { queueVideo.classList.remove('is-loading'); window.clearTimeout(mediaLoadingTimer); $('#media-loading').hidden = true; $('#media-error').hidden = true; });
  queueVideo.addEventListener('error', () => { window.clearTimeout(mediaLoadingTimer); $('#media-loading').hidden = true; handleMediaVideoError(); });
  function normalizePreviewLayout(value){
    if(!value||typeof value!=='object'||!Array.isArray(value.widgets)||value.widgets.length>24)return null;
    const allowed=new Set(['clock','date','course','countdown','tasks','announcement','today','latest','text','image','qr','weather']);
    const widgets=[];
    for(const [index,raw] of value.widgets.entries()){
      if(!raw||!allowed.has(raw.type))continue;
      const x=Number(raw.x),y=Number(raw.y),w=Number(raw.w),h=Number(raw.h);
      if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<3||h<3||x+w>100.01||y+h>100.01)continue;
      const settings=raw.settings&&typeof raw.settings==='object'?raw.settings:{};
      const style=raw.style_config&&typeof raw.style_config==='object'?raw.style_config:{};
      const safeSettings={};
      if(raw.type==='text')safeSettings.text=String(settings.text||'').slice(0,1000);
      if(raw.type==='qr'){safeSettings.value=String(settings.value||'').slice(0,2048);if(!safeSettings.value.trim())continue;}
      if(raw.type==='image'){if(!/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(String(settings.url||'')))continue;safeSettings.url=settings.url;}
      if(raw.type==='course'&&['today','current','next','timeline','week'].includes(settings.view))safeSettings.view=settings.view;
      if(raw.type==='latest'){safeSettings.auto_play=settings.auto_play===true;const interval=Number(settings.rotate_interval_seconds)||30;safeSettings.rotate_interval_seconds=Math.max(5,Math.min(3600,Math.round(interval)));}
      if(raw.type==='weather'){
        if(settings.latitude===undefined||settings.latitude===null||String(settings.latitude).trim()===''||settings.longitude===undefined||settings.longitude===null||String(settings.longitude).trim()==='')continue;
        const latitude=Number(settings.latitude),longitude=Number(settings.longitude);
        if(!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180)continue;
        safeSettings.latitude=latitude;safeSettings.longitude=longitude;
      }
      widgets.push({id:String(raw.id||`preview_${index}`).slice(0,40),type:raw.type,title:String(raw.title||'').slice(0,80),geometry_unit:'percent',x,y,w,h,z_index:Math.max(0,Math.min(999,Number(raw.z_index)||0)),visible:raw.visible!==false,resize_mode:['fixed','adaptive','smart'].includes(raw.resize_mode)?raw.resize_mode:'fixed',settings:safeSettings,style_config:{show_background:style.show_background!==false,...(/^#[0-9a-f]{6}$/i.test(String(style.background||''))?{background:style.background}:{}),...(/^#[0-9a-f]{6}$/i.test(String(style.color||''))?{color:style.color}:{}),...(Number.isFinite(Number(style.font_size))?{font_size:Math.max(12,Math.min(96,Number(style.font_size)))}:{}),...( ['left','center','right'].includes(style.align)?{align:style.align}:{})}});
    }
    return{id:'layout-preview',name:String(value.name||'当前布局预览').slice(0,120),preset:'custom',updated_at:String(value.updated_at||Date.now()),widgets};
  }
  window.addEventListener('message',event=>{
    if(terminalKind!=='preview'||event.origin!==location.origin||event.source!==window.parent)return;
    if(event.data?.type!=='classnote-layout-preview')return;
    const layout=normalizePreviewLayout(event.data.layout);if(!layout)return;
    previewLayoutOverride=layout;informationLayout=layout;informationRenderFingerprint='';localModeOverride=true;localModeOverrideMode='information';
    applyPresentationMode('information');updateInformationView();
    try{window.parent.postMessage({type:'classnote-layout-preview-applied',count:layout.widgets.length},location.origin);}catch{}
  });
  if(terminalKind==='preview'&&window.parent!==window)window.parent.postMessage({type:'classnote-layout-preview-ready'},location.origin);
  hydrateDisplayIcons();
  syncFullscreenControl();
  autoDisplayTicker = window.setInterval(updateAutoDisplayIndicator, 1000);
  document.addEventListener('keydown', event => {
    const target = event.target;
    if (event.isComposing || target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (event.altKey) return;
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === 'z') {
      if (document.body.dataset.displayMode === 'whiteboard') { event.preventDefault(); void postWhiteboardAction(event.shiftKey ? 'redo' : 'undo'); return; }
      if (!event.shiftKey && annotationModeActive) { event.preventDefault(); void postWhiteboardAction('annotation_undo', { target_key: annotationTargetKey() }); return; }
    } else if (command && event.key.toLowerCase() === 'y' && document.body.dataset.displayMode === 'whiteboard') {
      event.preventDefault(); void postWhiteboardAction('redo'); return;
    }
    if (command) return;
    if (document.body.dataset.displayMode === 'whiteboard' && (event.key === '[' || event.key === ']')) {
      const tool = $('#display-whiteboard-tool');
      if (tool?.options.length) {
        const step = event.key === ']' ? 1 : -1;
        tool.selectedIndex = (tool.selectedIndex + step + tool.options.length) % tool.options.length;
        tool.dispatchEvent(new Event('change', { bubbles: true }));
        event.preventDefault();
      }
      return;
    }
    if (imageZoom.element && ['+', '=', '-', '0'].includes(event.key)) {
      event.preventDefault();
      if (event.key === '0') resetImageZoom();
      else {
        const centerX = imageZoom.base.left + imageZoom.base.width / 2;
        const centerY = imageZoom.base.top + imageZoom.base.height / 2;
        setImageZoomAt(imageZoom.scale * (event.key === '-' ? .85 : 1.15), centerX, centerY);
      }
      return;
    }
    if(event.key==='Escape'&&!$('#classroom-tools-panel').hidden){event.preventDefault();setToolsPanel(false);}
    else if(event.key==='Escape'&&!$('#display-local-library').hidden){event.preventDefault();$('#display-local-library').hidden=true;activeLocalPanelAnchor=null;activeLocalPanelName='';sendHeartbeat();}
    else if(event.key==='Escape'&&['display-brush-panel','display-eraser-panel','display-background-panel','display-whiteboard-page-panel'].some(id=>!$(`#${id}`)?.hidden)){event.preventDefault();closeWhiteboardPopovers();}
    else if(event.key==='Escape'&&!$('#display-spotlight-layer').hidden){event.preventDefault();setSpotlight(false);}
    else if(event.key==='Escape'&&!$('#display-magnifier').hidden){event.preventDefault();setMagnifier(false);}
    else if(event.key==='Escape'&&annotationModeActive){event.preventDefault();setAnnotationMode(false);}
    else if (event.key === 'Escape' && fullscreenElement()) {
      // Keep the exit affordance reliable in kiosk and headless Chromium variants
      // that do not forward Escape to the browser's default fullscreen handler.
      event.preventDefault();
      const exit=document.exitFullscreen||document.webkitExitFullscreen;
      if(exit)void Promise.resolve(exit.call(document)).then(syncFullscreenControl).catch(syncFullscreenControl);
    }
    else if(event.key==='Escape'&&document.body.dataset.displayMode==='whiteboard'){event.preventDefault();void exitLocalWhiteboard();}
    else if(document.body.dataset.displayMode==='whiteboard'&&event.key==='ArrowLeft'){event.preventDefault();pageMove(-1);}
    else if(document.body.dataset.displayMode==='whiteboard'&&event.key==='ArrowRight'){event.preventDefault();pageMove(1);}
    else if (event.key === 'ArrowLeft') { event.preventDefault(); nextEntry(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nextEntry(1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); nextPage(-1); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); nextPage(1); }
    else if (event.key.toLowerCase() === 'f') { event.preventDefault(); toggleFullscreen(); }
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (settings.theme === 'system') applyTheme(); });
  window.addEventListener('online', () => { startTerminalHeartbeat(); void refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { startTerminalHeartbeat(); void refresh(); }
  });
  window.addEventListener('pageshow', () => { startTerminalHeartbeat(); void startTerminalPairing(); void refresh(); });
  window.addEventListener('pagehide', () => {
    if (heartbeatWorker) { heartbeatWorker.postMessage({ type: 'stop' }); heartbeatWorker.terminate(); heartbeatWorker = null; }
    window.clearTimeout(heartbeatFallbackTimer); heartbeatFallbackTimer = 0;
    window.clearInterval(terminalPairingTimer); terminalPairingTimer = 0;
  });
  if ('ResizeObserver' in window) new ResizeObserver(schedulePagination).observe(pageRoot);
  updateClock(); window.setInterval(updateClock, 1000);
  const initialCache = readCache();
  if (initialCache && Array.isArray(initialCache.entries)) {
    settings = { ...defaults, ...(initialCache.state?.settings || {}) };
    entries = initialCache.entries; allEntries = initialCache.all_entries || entries;
    selectedId = entries[0]?.id ?? null;
    followsLatest = true;
    applySettings(); renderSelectedEntry();
  }
  startTerminalHeartbeat();
  void startTerminalPairing();
  refresh();
})();
