(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const markdown = window.createClassNoteMarkdown();
  const defaults = {
    mode: 'standard', theme: 'dark', title_size: 58, body_size: 30, line_height: 1.7,
    library_visible: true, library_width: 23, show_brand: true, show_clock: true, hide_header_in_immersive: false,
    auto_standby: false, empty_strategy: 'latest', wake_on_publish: true,
    auto_page_turn: false, page_interval: 12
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
  let source = 'history';
  let entries = [];
  let allEntries = [];
  let selectedId = null;
  let followsLatest = true;
  let selectedPage = 1;
  let pages = [];
  let localModeOverride = false;
  let pollTimer = 0;
  let pollBusy = false;
  let pageTimer = 0;
  let layoutTimer = 0;
  let selectedFingerprint = '';
  const terminalKind = new URLSearchParams(location.search).get('preview') === '1' ? 'preview' : 'screen';
  let terminalId = readOrCreateTerminalId();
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
  function readCache() {
    try { return JSON.parse(localStorage.getItem('classnote.display.cache.v1') || 'null'); } catch { return null; }
  }
  function saveCache(value) {
    try { localStorage.setItem('classnote.display.cache.v1', JSON.stringify(value)); } catch {}
  }
  function renderMedia(container) {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video');
      video.controls = true; video.preload = 'metadata'; video.src = href;
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for (const image of container.querySelectorAll('img')) {
      image.loading = 'eager';
      image.addEventListener('load', schedulePagination, { once: true });
    }
  }
  const dateParts = date => String(date || '').slice(0, 10).split('-');
  const formatDate = date => {
    const [year, month, day] = dateParts(date);
    return year && month && day ? `${year}.${month}.${day}` : '';
  };
  const localDay = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  function getJSON(url, options = {}) {
    return fetch(url, { ...options, headers: { Accept: 'application/json', ...(options.headers || {}) }, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12000) })
      .then(async response => {
        const result = await response.json();
        if (!response.ok || result.success !== true) throw new Error(result.message || `请求失败 (${response.status})`);
        return result.data;
      });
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
  }
  function applySettings() {
    applyTheme();
    const mode = localModeOverride ? 'standard' : settings.mode;
    document.body.dataset.displayMode = mode;
    document.body.classList.toggle('is-immersive', mode === 'immersive');
    document.body.classList.toggle('is-standby', mode === 'standby');
    const showHeader = (settings.show_brand || settings.show_clock) && !(mode === 'immersive' && settings.hide_header_in_immersive);
    document.body.classList.toggle('hide-header', !showHeader);
    $('#display-brand').hidden = !settings.show_brand;
    $('#display-clock').hidden = !settings.show_clock;
    historyPanel.hidden = !settings.library_visible || mode !== 'standard';
    document.body.style.setProperty('--history-width', `${settings.library_width}vw`);
    document.body.style.setProperty('--body-leading', String(settings.line_height));
    const titleScale = Math.max(40, Math.min(88, Number(settings.title_size) || defaults.title_size));
    const bodyScale = Math.max(20, Math.min(54, Number(settings.body_size) || defaults.body_size));
    document.body.style.setProperty('--title-size-responsive', `min(${(titleScale / 1920 * 100).toFixed(3)}vw, ${(titleScale / 1080 * 100).toFixed(3)}vh)`);
    document.body.style.setProperty('--body-size-responsive', `min(${(bodyScale / 1920 * 100).toFixed(3)}vw, ${(bodyScale / 1080 * 100).toFixed(3)}vh)`);
    pageTimerRefresh();
    schedulePagination();
  }
  function updateClock() {
    const now = new Date();
    const dateText = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(now);
    const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now);
    const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
    $('#clock-date').textContent = dateText;
    $('#clock-weekday').textContent = weekday;
    $('#clock-time').textContent = time;
    $('#standby-time').textContent = time;
    $('#standby-date').textContent = dateText;
    $('#standby-weekday').textContent = weekday;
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
    selectedId = entry ? Number(entry.id) : null;
    followsLatest = Boolean(entry && Number(entry.id) === Number(entries[0]?.id));
    selectedPage = remote ? Math.max(1, selectedPage) : 1;
    if (animate) card.classList.add('is-switching');
    window.setTimeout(() => {
      renderSelectedEntry();
      if (animate) requestAnimationFrame(() => card.classList.remove('is-switching'));
    }, animate ? 120 : 0);
  }
  function renderSelectedEntry() {
    const entry = entries.find(item => Number(item.id) === Number(selectedId)) || null;
    pageRoot.replaceChildren(); pages = [];
    noteHeading.hidden = !entry?.title;
    noteTitle.textContent = entry?.title || '';
    if (entry) {
      selectedFingerprint = `${entry.id}:${entry.updated_at || ''}`;
      const rendered = document.createElement('div');
      rendered.innerHTML = markdown.render(String(entry.content || ''));
      renderMedia(rendered);
      const blocks = [...rendered.children];
      if (!blocks.length && entry.content) {
        const paragraph = document.createElement('p'); paragraph.textContent = entry.content; blocks.push(paragraph);
      }
      pages = paginateBlocks(blocks);
    } else {
      selectedFingerprint = '';
      const empty = document.createElement('div');
      empty.className = 'display-empty';
      empty.textContent = '今天还没有知识点';
      pageRoot.append(empty);
    }
    selectedPage = Math.min(Math.max(1, selectedPage), Math.max(1, pages.length));
    showPage(selectedPage, false);
    renderHistory();
    applyEmptyStrategy();
    pageTimerRefresh();
    sendHeartbeat();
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
    const groups = [];
    let group = [];
    for (const block of blocks) {
      const clone = block.cloneNode(true);
      measureContent.append(clone);
      if (measurePage.scrollHeight > measurePage.clientHeight + 2 && group.length) {
        measureContent.removeChild(clone);
        groups.push(group);
        group = [block];
        measureContent.replaceChildren(block.cloneNode(true));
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
    selectedPage = Math.min(Math.max(1, page), pages.length);
    pages.forEach((item, index) => item.classList.toggle('is-current', index + 1 === selectedPage));
    pageControls.hidden = pages.length < 2;
    $('#page-count').textContent = pages.length > 1 ? `${selectedPage} / ${pages.length}` : '';
    $('#page-prev').disabled = selectedPage <= 1;
    $('#page-next').disabled = selectedPage >= pages.length;
    if (animate) pages[selectedPage - 1]?.scrollTo({ top: 0, behavior: 'smooth' });
    sendHeartbeat();
  }
  function schedulePagination() {
    window.clearTimeout(layoutTimer);
    if (!selectedId) return;
    layoutTimer = window.setTimeout(() => {
      const entry = entries.find(item => Number(item.id) === Number(selectedId));
      if (entry) {
        const oldPage = selectedPage;
        renderSelectedEntry();
        showPage(Math.min(oldPage, pages.length || 1), false);
      }
    }, 180);
  }
  function applyEmptyStrategy() {
    const todayExists = allEntries.some(entry => String(entry.date).slice(0, 10) === localDay());
    const mode = localModeOverride ? 'standard' : settings.mode;
    const autoStandby = mode !== 'standby' && settings.auto_standby && !todayExists && settings.empty_strategy === 'standby';
    const shouldStandby = mode === 'standby' || autoStandby;
    const effectiveMode = shouldStandby ? 'standby' : mode;
    document.body.dataset.displayMode = effectiveMode;
    document.body.classList.toggle('is-standby', shouldStandby);
    historyPanel.hidden = !settings.library_visible || effectiveMode !== 'standard';
  }
  async function sendHeartbeat() {
    try {
      await getJSON('/api/display/heartbeat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ terminal_id: terminalId, kind: terminalKind, entry_id: selectedId, page: selectedPage, mode: document.body.dataset.displayMode || 'standard' })
      });
    } catch { /* status is refreshed on the next synchronization pass */ }
  }
  async function refresh() {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const remote = await getJSON('/api/display/state');
      if (Number(remote.config_revision) !== stateRevision) {
        stateRevision = Number(remote.config_revision);
        settings = { ...defaults, ...(remote.settings || {}) };
        localModeOverride = false;
        applySettings();
      }
      const newControl = Number(remote.control?.revision || 0) !== controlRevision;
      if (newControl) {
        controlRevision = Number(remote.control?.revision || 0);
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
      } else if (changedHead && nextFingerprint !== lastHeadFingerprint && settings.wake_on_publish && document.body.classList.contains('is-standby')) {
        localModeOverride = true;
        selectEntry(entries[0], { remote: true, animate: true });
        applySettings();
      } else if (changedHead && followsLatest && Number(selectedId) !== Number(entries[0]?.id)) {
        selectEntry(entries[0], { remote: true, animate: true });
      } else {
        const selected = entries.find(item => Number(item.id) === Number(selectedId));
        const fingerprint = selected ? `${selected.id}:${selected.updated_at || ''}` : '';
        if (fingerprint !== selectedFingerprint) renderSelectedEntry(); else renderHistory();
        applyEmptyStrategy();
      }
      if (changedHead && lastHeadFingerprint && lastHeadFingerprint !== nextFingerprint) {
        card.classList.add('is-new-data');
        window.setTimeout(() => card.classList.remove('is-new-data'), 700);
      }
      lastHeadFingerprint = nextFingerprint;
      saveCache({ state: remote, entries, all_entries: allEntries, saved_at: Date.now() });
      setConnection(true);
      await sendHeartbeat();
    } catch (error) {
      const cached = readCache();
      if ((!entries.length || !selectedId) && cached && Array.isArray(cached.entries)) {
        settings = { ...defaults, ...(cached.state?.settings || {}) };
        stateRevision = Number(cached.state?.config_revision || 0);
        entries = cached.entries; allEntries = cached.all_entries || cached.entries;
        const target = entries.find(item => Number(item.id) === Number(selectedId)) || entries[0] || null;
        applySettings(); selectEntry(target, { remote: true, animate: false });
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
  function pageTimerRefresh() {
    window.clearInterval(pageTimer);
    if (!settings.auto_page_turn || settings.mode === 'standby') return;
    pageTimer = window.setInterval(() => {
      if (pages.length > 1 && selectedPage < pages.length) nextPage(1);
    }, Math.max(5, Number(settings.page_interval) || 12) * 1000);
  }
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch { setConnection(false, '当前浏览器不支持全屏'); }
  }

  $('#page-prev').addEventListener('click', () => nextPage(-1));
  $('#page-next').addEventListener('click', () => nextPage(1));
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); nextEntry(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nextEntry(1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); nextPage(-1); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); nextPage(1); }
    else if (event.key.toLowerCase() === 'f') { event.preventDefault(); toggleFullscreen(); }
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (settings.theme === 'system') applyTheme(); });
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
  refresh();
})();
