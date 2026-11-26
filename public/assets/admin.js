(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const markdown = window.createClassNoteMarkdown();

  const titles = { dashboard: '总览', library: '知识库', queue: '展示', editor: '编辑器', drafts: '草稿', scheduled: '待发布', trash: '回收站', settings: '系统设置' };
  const buttonIcons = {
    '新建知识点': 'plus', '创建今日知识点': 'plus', '编辑': 'pencil', '继续编辑': 'pencil', '版本': 'file-clock',
    '比较': 'sliders-horizontal', '恢复': 'rotate-ccw', '永久删除': 'trash-2', '移除': 'x', '取消': 'x',
    '加入队列': 'list-video', '重新展示': 'monitor-play', '复制': 'copy', '预览': 'eye', '下载': 'download',
    '保存': 'save', '发布': 'monitor-play', '重试': 'refresh-cw', '上移': 'chevron-up', '下移': 'chevron-down'
  };
  const pageLimit = 40;
  const defaultDisplaySettings = Object.freeze({
    mode: 'standard', theme: 'dark', title_size: 58, body_size: 30, line_height: 1.7,
    library_visible: true, library_width: 23, show_brand: true, show_clock: true,
    hide_header_in_immersive: false, auto_standby: false, empty_strategy: 'latest',
    wake_on_publish: true, auto_page_turn: false, page_interval: 12
  });
  let csrfToken = '';
  let libraryMode = 'published';
  let calendarMonth = new Date().toISOString().slice(0, 7);
  let libraryOffset = 0;
  let libraryHasMore = false;
  let libraryRequest = 0;
  let searchTimer = 0;
  let autosaveTimer = 0;
  let pendingAutosave = Promise.resolve();
  let editorPublished = false;
  let scheduledId = null;
  let editorSnapshot = '';
  let currentView = 'dashboard';
  let returnView = 'dashboard';
  let lastSyncAt = 0;
  let savedTheme = 'system';
  let displaySettings = { ...defaultDisplaySettings };
  let displayState = { control: { source: 'history', entry_id: null, page: 1, revision: 0 } };
  let displayStatus = null;
  let displayEntries = { history: [], queue: [] };
  let displaySettingsTimer = 0;
  let displayStatusTimer = 0;
  let displayControlRequest = Promise.resolve();
  const loadedViews = new Set();
  const scrollPositions = new Map();

  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const formatDate = value => String(value || '').slice(0, 10);
  const formatTime = value => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  };
  const formatClock = value => new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(value);
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function icon(name, className = 'ui-icon') {
    const img = document.createElement('img');
    img.className = className;
    img.src = `/assets/icons/${name}.svg`;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    return img;
  }
  function hydrateIcons(root = document) {
    for (const placeholder of root.querySelectorAll('[data-lucide]')) {
      placeholder.replaceWith(icon(placeholder.dataset.lucide));
    }
  }
  function previewText(content) {
    const temp = document.createElement('div');
    temp.innerHTML = markdown.render(String(content || ''));
    return (temp.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function renderMedia(container) {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video');
      video.controls = true; video.preload = 'metadata'; video.src = href; video.className = 'display-markdown-video';
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for (const image of container.querySelectorAll('img')) {
      image.loading = 'lazy'; image.classList.add('display-markdown-image');
    }
  }
  function toast(message, type = 'success', action = null) {
    const region = $('#toast-region');
    const item = element('div', `toast${type === 'error' ? ' is-error' : type === 'success' ? ' is-success' : ''}`);
    item.append(element('span', '', message));
    if (action) {
      const button = element('button', 'text-link toast-action', action.label);
      button.type = 'button';
      button.addEventListener('click', () => { button.disabled = true; item.remove(); action.run(); });
      item.append(button);
    }
    region.append(item);
    window.setTimeout(() => item.remove(), action ? 12000 : 4600);
  }
  class ApiError extends Error {
    constructor(message, status, data) { super(message); this.status = status; this.data = data; }
  }
  async function api(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    headers.set('Accept', 'application/json');
    let body = options.body;
    if (body !== undefined && !(body instanceof FormData) && !(body instanceof Blob) && typeof body !== 'string') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) headers.set('X-CSRF-Token', csrfToken);
    const response = await fetch(url, { ...options, method, headers, body, credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json().catch(() => ({ success: false, message: '服务器响应无法解析。' }));
    if (!response.ok || result.success === false) throw new ApiError(result.message || `请求失败 (${response.status})`, response.status, result.data);
    return result.data;
  }
  const editorValues = () => {
    const form = $('#editor-form');
    return { date: form.elements.date.value, title: form.elements.title.value, content: form.elements.content.value };
  };
  const editorKey = values => JSON.stringify(values);
  function editorStateKey() { return editorKey({ ...editorValues(), publish_at: scheduledId ? $('#publish-at').value : '' }); }
  function setEditorSnapshot() { editorSnapshot = editorStateKey(); }
  function canLeaveEditor() {
    if (currentView !== 'editor') return true;
    if (editorSnapshot === editorStateKey() && !autosaveTimer) return true;
    const leave = window.confirm('还有尚未保存的修改。确定退出编辑器吗？');
    if (leave) { window.clearTimeout(autosaveTimer); autosaveTimer = 0; }
    return leave;
  }
  function panelScrollSave() {
    if (currentView !== 'editor') scrollPositions.set(currentView, window.scrollY);
  }
  function setNavState(view) {
    const mainView = ['dashboard', 'library', 'queue'].includes(view) ? view : 'more';
    $$('.nav-item[data-view]').forEach(button => button.classList.toggle('is-active', button.dataset.view === mainView));
    $$('.dock-item[data-view]').forEach(button => button.classList.toggle('is-active', button.dataset.view === mainView));
    $$('[data-open-more]').forEach(button => button.classList.toggle('is-active', mainView === 'more'));
  }
  function setView(view, { force = false } = {}) {
    if (!titles[view]) return false;
    if (currentView === 'editor' && view !== 'editor' && !force && !canLeaveEditor()) return false;
    panelScrollSave();
    currentView = view;
    $$('[data-panel]').forEach(panel => {
      const active = panel.dataset.panel === view;
      panel.hidden = !active;
      panel.classList.toggle('is-visible', active);
    });
    document.body.classList.toggle('is-editing', view === 'editor');
    $('#view-title').textContent = view === 'editor' ? ($('#editor-heading').textContent || '新建知识点') : titles[view];
    setNavState(view);
    if (view === 'dashboard') loadDashboard();
    if (view === 'library' && !loadedViews.has('library')) loadLibrary();
    if (view === 'queue' && !loadedViews.has('queue')) loadQueue();
    if (view === 'drafts' && !loadedViews.has('drafts')) loadDrafts();
    if (view === 'scheduled' && !loadedViews.has('scheduled')) loadScheduled();
    if (view === 'trash' && !loadedViews.has('trash')) loadTrash();
    if (view === 'settings' && !loadedViews.has('settings')) loadSettings();
    if (view === 'queue') {
      ensurePreviewFrame('control-preview');
      loadDisplayControl();
      startDisplayStatusPolling();
    } else {
      window.clearInterval(displayStatusTimer);
    }
    if (view !== 'editor') requestAnimationFrame(() => window.scrollTo({ top: scrollPositions.get(view) || 0, behavior: 'instant' }));
    return true;
  }
  function openMoreSheet() {
    const dialog = $('#more-sheet');
    if (!dialog.open) dialog.showModal();
  }
  function updatePreviewFrameScale(frameId) {
    const frame = document.getElementById(frameId);
    const wrap = frame?.parentElement;
    if (!frame || !wrap) return;
    wrap.style.setProperty('--preview-scale', String(wrap.clientWidth / 1600));
  }
  function ensurePreviewFrame(frameId) {
    const frame = document.getElementById(frameId);
    if (!frame || frame.dataset.loaded === 'true') return;
    frame.dataset.loaded = 'true';
    frame.src = '/display.html?preview=1';
    updatePreviewFrameScale(frameId);
  }
  function setServiceState(ok, timestamp = Date.now()) {
    lastSyncAt = ok ? timestamp : lastSyncAt;
    const value = lastSyncAt ? `管理端读取于 ${formatClock(new Date(lastSyncAt))}` : '尚未读取';
    $('#display-last-sync').textContent = value;
    $('#control-last-sync').textContent = value;
  }
  function renderDisplayStatus(status) {
    displayStatus = status;
    const online = Boolean(status?.online);
    const label = online ? '终端在线' : status?.last_seen ? '终端离线' : '未连接';
    for (const id of ['service-status', 'control-service-status', 'display-terminal-status']) {
      const pill = document.getElementById(id);
      if (!pill) continue;
      pill.classList.toggle('is-connected', online);
      pill.classList.toggle('is-error', Boolean(status?.last_seen) && !online);
      pill.replaceChildren(icon(online ? 'wifi' : 'wifi-off'), element('span', '', label));
    }
    const value = status?.last_seen
      ? `${online ? '最后同步' : '最后在线'} ${formatTime(status.last_seen)}`
      : '等待教室大屏连接';
    $('#display-terminal-sync').textContent = value;
    $('#display-last-sync').textContent = value;
    $('#control-last-sync').textContent = value;
    if (status?.entry_id) {
      const current = [...displayEntries.history, ...displayEntries.queue].find(item => Number(item.id) === Number(status.entry_id));
      if (current) showControlEntry(current);
    }
  }
  function showControlEntry(entry) {
    const title = entry?.title || (entry ? '无标题知识点' : '暂无已发布内容');
    $('#display-current-title').textContent = title;
    $('#control-current-title').textContent = title;
    $('#control-current-date').textContent = entry ? formatDate(entry.date) : '—';
  }
  function syncDisplaySettingsForm() {
    for (const input of $$('[data-display-setting]')) {
      const key = input.dataset.displaySetting;
      const value = displaySettings[key];
      if (input.type === 'checkbox') input.checked = Boolean(value);
      else input.value = String(value ?? '');
      updateDisplaySettingOutput(key, value);
    }
    $('#display-settings-save-state').textContent = '设置已同步';
  }
  function updateDisplaySettingOutput(key, value) {
    const output = document.getElementById(`display-${key.replaceAll('_', '-')}-value`);
    if (!output) return;
    output.textContent = key === 'line_height' ? Number(value).toFixed(2) : key === 'library_width' ? `${value}%` : `${value} px`;
  }
  function updateDisplayEntryOptions() {
    const source = $('#display-source').value === 'queue' ? 'queue' : 'history';
    const list = displayEntries[source] || [];
    const select = $('#display-entry-select');
    const selectedId = displayState.control?.entry_id;
    select.replaceChildren(new Option(source === 'queue' ? '队列首条' : '最新内容', ''));
    for (const entry of list) {
      const label = `${formatDate(entry.date)} · ${entry.title || '无标题知识点'}`;
      select.append(new Option(label, String(entry.id)));
    }
    select.value = selectedId == null ? '' : String(selectedId);
    if (!select.value && selectedId != null) select.value = '';
    $('#remote-page-label').textContent = `第 ${Math.max(1, Number(displayStatus?.page || displayState.control?.page || 1))} 页`;
  }
  async function loadDisplayControl() {
    try {
      const [state, status, history, queue] = await Promise.all([
        api('/api/admin/display/settings'), api('/api/admin/display/status'), api('/api/knowledge'), api('/api/queue')
      ]);
      displayState = state;
      displaySettings = { ...defaultDisplaySettings, ...(state.settings || {}) };
      displayEntries = { history, queue };
      syncDisplaySettingsForm();
      $('#display-source').value = state.control?.source === 'queue' ? 'queue' : 'history';
      updateDisplayEntryOptions();
      renderDisplayStatus(status);
    } catch (error) {
      $('#display-settings-save-state').textContent = '设置读取失败';
      setServiceState(false);
      toast(error.message, 'error');
    }
  }
  async function pollDisplayStatus() {
    try { renderDisplayStatus(await api('/api/admin/display/status')); }
    catch { renderDisplayStatus({ online: false, last_seen: displayStatus?.last_seen || null }); }
  }
  function startDisplayStatusPolling() {
    window.clearInterval(displayStatusTimer);
    displayStatusTimer = window.setInterval(pollDisplayStatus, 8000);
  }
  async function persistDisplaySettings() {
    $('#display-settings-save-state').textContent = '正在保存…';
    try {
      displayState = await api('/api/admin/display/settings', { method: 'PUT', body: { settings: displaySettings } });
      displaySettings = { ...defaultDisplaySettings, ...(displayState.settings || {}) };
      syncDisplaySettingsForm();
      $('#display-settings-save-state').textContent = '已保存至服务器';
    } catch (error) {
      $('#display-settings-save-state').textContent = '保存失败 · 点击重试';
      toast(error.message, 'error');
    }
  }
  function queueDisplaySettingsSave(delay = 250) {
    window.clearTimeout(displaySettingsTimer);
    displaySettingsTimer = window.setTimeout(persistDisplaySettings, delay);
  }
  async function saveDisplayControl(next) {
    displayControlRequest = displayControlRequest.then(async () => {
      const result = await api('/api/admin/display/control', { method: 'PUT', body: next });
      displayState = result;
      displayStatus = { ...(displayStatus || {}), display: result, page: result.control.page };
      updateDisplayEntryOptions();
      return result;
    });
    return displayControlRequest;
  }
  async function moveRemoteEntry(delta) {
    const currentSource = $('#display-source').value === 'queue' ? 'queue' : 'history';
    const list = displayEntries[currentSource] || [];
    const currentId = displayState.control?.entry_id;
    const index = currentId == null ? 0 : list.findIndex(item => Number(item.id) === Number(currentId));
    const nextIndex = (index < 0 ? 0 : index) + delta;
    if (nextIndex < 0 || nextIndex >= list.length) return;
    try {
      await saveDisplayControl({ source: currentSource, entry_id: list[nextIndex].id, page: 1 });
      toast('大屏内容已切换。');
    } catch (error) { toast(error.message, 'error'); }
  }
  async function moveRemotePage(delta) {
    const current = Math.max(1, Number(displayStatus?.page || displayState.control?.page || 1));
    const next = Math.max(1, current + delta);
    try { await saveDisplayControl({ source: displayState.control?.source || 'history', entry_id: displayState.control?.entry_id ?? null, page: next }); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function loadDashboard() {
    const skeleton = $('#dashboard-skeleton');
    const errorBox = $('#dashboard-error');
    skeleton.hidden = loadedViews.has('dashboard');
    errorBox.hidden = true;
    try {
      const [data, scheduled, draftsToday, terminalStatus] = await Promise.all([
        api('/api/admin/dashboard'),
        api('/api/admin/scheduled'),
        api(`/api/admin/drafts/${localDate()}`),
        api('/api/admin/display/status')
      ]);
      loadedViews.add('dashboard');
      skeleton.hidden = true;
      setServiceState(true);
      renderDisplayStatus(terminalStatus);
      $('#metric-total').textContent = String(data.total ?? 0);
      $('#metric-drafts').textContent = String(data.drafts ?? 0);
      $('#metric-scheduled').textContent = String(scheduled.length);
      $('#more-draft-count').textContent = String(data.drafts ?? 0);
      $('#more-scheduled-count').textContent = String(scheduled.length);
      const today = data.today_entry;
      const empty = $('#today-empty');
      const details = $('#today-details');
      empty.hidden = Boolean(today);
      details.hidden = !today;
      $('#today-empty-copy').textContent = draftsToday ? '今天还没有发布内容，已有草稿' : '今天还没有发布内容';
      $('#today-empty-state').textContent = draftsToday ? `草稿已保存于 ${formatTime(draftsToday.updated_at)}` : '';
      const pill = $('#today-state');
      pill.replaceChildren(icon(today ? 'circle-check' : draftsToday ? 'file-pen' : 'clock'), element('span', '', today ? '已发布' : draftsToday ? '有草稿' : '待录入'));
      if (today) {
        $('#today-title').textContent = today.title || '无标题知识点';
        $('#today-summary').textContent = previewText(today.content);
        $('#today-updated').textContent = `更新于 ${formatTime(today.updated_at)}`;
        const actions = $('#today-actions'); actions.replaceChildren();
        actions.append(actionButton('编辑', () => openEditor(today.id), 'button button-secondary', 'pencil'));
        actions.append(actionButton('预览', () => { ensurePreviewFrame('dashboard-preview'); window.open('/display.html?preview=1', '_blank', 'noopener'); }, 'button button-quiet', 'eye'));
      }
      const latest = [...data.recent].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0] || null;
      showControlEntry(latest);
      const recentDrafts = await api('/api/admin/drafts?limit=8&offset=0');
      renderRecent([...data.recent.map(entry => ({ ...entry, kind: 'published' })), ...recentDrafts.map(entry => ({ ...entry, kind: 'draft' }))]);
      ensurePreviewFrame('dashboard-preview');
      setServiceState(true);
    } catch (error) {
      skeleton.hidden = true;
      errorBox.hidden = false;
      setServiceState(false);
      toast(error.message, 'error');
    }
  }
  function renderRecent(entries) {
    const container = $('#recent-list'); container.replaceChildren();
    const recent = entries.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))).slice(0, 6);
    if (!recent.length) { container.append(element('p', 'empty-inline', '还没有编辑记录。')); return; }
    for (const entry of recent) {
      const row = element('button', 'compact-row');
      row.type = 'button';
      row.append(element('span', 'compact-date', formatDate(entry.date)));
      row.append(element('span', 'compact-title', entry.title || previewText(entry.content).slice(0, 42) || (entry.kind === 'draft' ? '未命名草稿' : '无标题知识点')));
      row.append(element('span', 'compact-meta', entry.kind === 'draft' ? '草稿' : '已发布'));
      row.addEventListener('click', () => entry.kind === 'draft' ? openDraft(entry.date) : openEditor(entry.id));
      container.append(row);
    }
  }

  function queryParams() {
    const params = new URLSearchParams();
    const q = $('#library-search').value.trim();
    const from = $('#filter-from').value;
    const to = $('#filter-to').value;
    if (q) params.set('q', q);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('limit', String(pageLimit));
    params.set('offset', String(libraryOffset));
    return params.toString();
  }
  async function loadLibrary({ append = false } = {}) {
    const list = $('#entry-list');
    const requestId = ++libraryRequest;
    if (!append) {
      libraryOffset = 0;
      $('#library-skeleton').hidden = false;
      $('#library-empty').hidden = true;
      list.replaceChildren();
    }
    try {
      const params = queryParams();
      const data = await api(`/api/admin/${libraryMode === 'drafts' ? 'drafts' : 'entries'}?${params}`);
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      if (!append) list.replaceChildren();
      renderEntryRows(data, libraryMode === 'drafts', 'entry-list', { append });
      libraryHasMore = data.length === pageLimit;
      libraryOffset = append ? libraryOffset + data.length : data.length;
      $('#load-more').hidden = !libraryHasMore;
      $('#search-count').textContent = `${libraryMode === 'drafts' ? '草稿' : '记录'} ${libraryOffset}${libraryHasMore ? '+' : ''}`;
      const noRows = list.children.length === 0;
      $('#library-empty').hidden = !noRows;
      loadedViews.add('library');
      list.hidden = !$('#calendar-view').hidden;
      if (libraryMode === 'drafts') $('#calendar-toggle').disabled = true;
    } catch (error) {
      if (requestId !== libraryRequest) return;
      $('#library-skeleton').hidden = true;
      list.replaceChildren();
      $('#library-empty').hidden = true;
      list.append(errorRow(error.message, () => loadLibrary()));
      toast(error.message, 'error');
    }
  }
  function errorRow(message, retry) {
    const row = element('div', 'error-inline');
    row.append(element('span', '', message), actionButton('重试', retry, 'text-button', 'refresh-cw'));
    return row;
  }
  function renderEntryRows(entries, isDraft, listId = 'entry-list', { append = false } = {}) {
    const list = document.getElementById(listId);
    const fragment = document.createDocumentFragment();
    const term = $('#library-search')?.value.trim() || '';
    for (const entry of entries) {
      const row = element('article', 'entry-row');
      row.append(element('time', 'entry-date', formatDate(entry.date)));
      const summary = element('div', 'entry-summary'); summary.tabIndex = 0; summary.setAttribute('role', 'button');
      const title = element('h3', '', entry.title || (isDraft ? '未命名草稿' : '无标题知识点'));
      const text = previewText(entry.content);
      const matchIndex = term ? text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) : -1;
      const excerptValue = matchIndex > 70 ? `…${text.slice(Math.max(0, matchIndex - 28))}` : text;
      const excerpt = element('p', '', excerptValue || (isDraft ? '还没有正文内容' : ''));
      if (term) { highlight(title, term); highlight(excerpt, term); }
      summary.append(title, excerpt);
      summary.addEventListener('click', () => isDraft ? openDraft(entry.date) : openEditor(entry.id));
      summary.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); isDraft ? openDraft(entry.date) : openEditor(entry.id); }
      });
      row.append(summary, renderEntryMenu(entry, isDraft));
      fragment.append(row);
    }
    if (!append) list.replaceChildren();
    list.append(fragment);
  }
  function highlight(node, term) {
    const source = node.textContent;
    const position = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (position < 0) return;
    node.replaceChildren(document.createTextNode(source.slice(0, position)), element('mark', '', source.slice(position, position + term.length)), document.createTextNode(source.slice(position + term.length)));
  }
  function actionButton(label, callback, className = 'button button-secondary', iconName = buttonIcons[label]) {
    const button = element('button', className);
    button.type = 'button';
    if (iconName) button.append(icon(iconName));
    if (className.split(/\s+/).includes('icon-button')) {
      button.setAttribute('aria-label', label);
      button.title = label;
    } else button.append(element('span', 'button-label', label));
    button.addEventListener('click', callback);
    return button;
  }
  function renderEntryMenu(entry, isDraft) {
    const details = element('details', 'entry-more-menu');
    const summary = element('summary', 'icon-button'); summary.setAttribute('aria-label', '更多操作'); summary.append(icon('ellipsis'));
    details.append(summary);
    const menu = element('div', 'entry-actions-menu');
    if (isDraft) {
      menu.append(actionButton('继续编辑', () => openDraft(entry.date), 'menu-action', 'pencil'));
      menu.append(actionButton('预览', async () => { await openDraft(entry.date); openPreviewDialog(); }, 'menu-action', 'eye'));
      menu.append(actionButton('复制', () => copyEntry(entry), 'menu-action', 'copy'));
      menu.append(actionButton('移除', () => deleteDraft(entry.date), 'menu-action danger-action', 'trash-2'));
    } else {
      menu.append(actionButton('编辑', () => openEditor(entry.id), 'menu-action', 'pencil'));
      menu.append(actionButton('复制', () => copyEntry(entry), 'menu-action', 'copy'));
      menu.append(actionButton('重新展示', () => requeueEntry(entry.id), 'menu-action', 'monitor-play'));
      menu.append(actionButton('版本', () => openEditor(entry.id, true), 'menu-action', 'file-clock'));
      menu.append(actionButton('移除', () => deleteEntry(entry), 'menu-action danger-action', 'trash-2'));
    }
    details.append(menu);
    return details;
  }
  async function copyEntry(entry) {
    const value = `${entry.title ? `# ${entry.title}\n\n` : ''}${entry.content || ''}`;
    try { await navigator.clipboard.writeText(value); toast('已复制内容。'); }
    catch { toast('无法访问剪贴板，请长按正文复制。', 'error'); }
  }
  async function addToQueue(id, { first = false } = {}) {
    const queue = await api('/api/admin/queue');
    const ids = queue.map(item => item.id).filter(entryId => entryId !== id);
    if (first) ids.unshift(id); else ids.push(id);
    await api('/api/admin/queue', { method: 'PUT', body: { ids } });
    loadedViews.delete('queue');
    toast(first ? '已置于队首。' : '已加入展示队列。');
    if (currentView === 'queue') loadQueue();
  }
  async function requeueEntry(id) {
    try { await addToQueue(id, { first: true }); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function deleteEntry(entry) {
    if (!window.confirm(`将“${entry.title || '无标题知识点'}”移入回收站？`)) return;
    try {
      await api(`/api/admin/entries/${entry.id}`, { method: 'DELETE' });
      loadedViews.delete('library'); loadedViews.delete('trash'); loadedViews.delete('dashboard');
      toast('已移入回收站。', 'success', { label: '撤销', run: async () => {
        try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('已恢复。'); loadedViews.delete('library'); loadedViews.delete('dashboard'); loadLibrary(); loadDashboard(); }
        catch (error) { toast(error.message, 'error'); }
      } });
      loadLibrary(); loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
  }
  async function deleteDraft(date) {
    if (!window.confirm('删除这条草稿？')) return;
    try {
      await api(`/api/admin/drafts/${date}`, { method: 'DELETE' });
      loadedViews.delete('drafts'); loadedViews.delete('library'); loadedViews.delete('dashboard');
      toast('草稿已删除。');
      if (currentView === 'drafts') loadDrafts();
      if (currentView === 'library') loadLibrary();
      loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
  }

  async function saveQueue(ids) {
    await api('/api/admin/queue', { method: 'PUT', body: { ids } });
    loadedViews.delete('queue');
    await loadQueue();
  }
  async function loadQueue() {
    const list = $('#queue-list'); list.replaceChildren(element('div', 'list-skeleton'));
    try {
      const queue = await api('/api/admin/queue');
      list.replaceChildren();
      if (!queue.length) {
        const empty = element('div', 'queue-empty'); empty.append(icon('list-video'), element('div', '', '队列为空'));
        list.append(empty); loadedViews.add('queue'); return;
      }
      queue.forEach((entry, index) => {
        const row = element('article', 'entry-row'); row.draggable = true; row.dataset.id = String(entry.id);
        row.append(element('span', 'queue-index', String(index + 1)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', previewText(entry.content)));
        const controls = element('div', 'queue-controls');
        const move = async delta => {
          const ids = queue.map(item => item.id); const target = index + delta;
          if (target < 0 || target >= ids.length) return;
          [ids[index], ids[target]] = [ids[target], ids[index]];
          try { await saveQueue(ids); } catch (error) { toast(error.message, 'error'); }
        };
        const up = actionButton('上移', () => move(-1), 'icon-button', 'chevron-up'); up.setAttribute('aria-label', '上移'); up.disabled = index === 0;
        const down = actionButton('下移', () => move(1), 'icon-button', 'chevron-down'); down.setAttribute('aria-label', '下移'); down.disabled = index === queue.length - 1;
        const remove = actionButton('移除', async () => {
          const ids = queue.map(item => item.id); ids.splice(index, 1);
          try { await saveQueue(ids); toast('已从队列移除。'); } catch (error) { toast(error.message, 'error'); }
        }, 'icon-button', 'x'); remove.setAttribute('aria-label', '移出队列');
        controls.append(up, down, remove);
        row.append(summary, controls);
        row.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', String(entry.id)); event.dataTransfer.effectAllowed = 'move'; });
        row.addEventListener('dragover', event => { event.preventDefault(); row.classList.add('is-drag-over'); });
        row.addEventListener('dragleave', () => row.classList.remove('is-drag-over'));
        row.addEventListener('drop', async event => {
          event.preventDefault(); row.classList.remove('is-drag-over');
          const sourceId = Number(event.dataTransfer.getData('text/plain')); const ids = queue.map(item => item.id); const from = ids.indexOf(sourceId);
          if (from < 0 || from === index) return;
          ids.splice(from, 1); ids.splice(index, 0, sourceId);
          try { await saveQueue(ids); } catch (error) { toast(error.message, 'error'); }
        });
        list.append(row);
      });
      loadedViews.add('queue');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadQueue)); setServiceState(false); toast(error.message, 'error'); }
  }

  async function loadDrafts() {
    const list = $('#draft-list'); list.replaceChildren();
    try {
      const drafts = await api('/api/admin/drafts?limit=100&offset=0');
      $('#draft-empty').hidden = drafts.length > 0;
      renderEntryRows(drafts, true, 'draft-list');
      loadedViews.add('drafts');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadDrafts)); toast(error.message, 'error'); }
  }
  async function loadScheduled() {
    const list = $('#scheduled-list'); list.replaceChildren();
    try {
      const entries = await api('/api/admin/scheduled');
      $('#scheduled-empty').hidden = entries.length > 0;
      for (const entry of entries) {
        const row = element('article', 'entry-row'); row.append(element('time', 'entry-date', formatTime(entry.publish_at)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', `${entry.date} · ${entry.status === 'conflict' ? '日期冲突，需要调整' : previewText(entry.content)}`));
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('编辑', () => openScheduled(entry.id), 'icon-button', 'pencil'));
        actions.append(actionButton('取消', async () => {
          if (!window.confirm('取消这条定时发布？')) return;
          try { await api(`/api/admin/scheduled/${entry.id}`, { method: 'DELETE' }); loadedViews.delete('scheduled'); loadedViews.delete('dashboard'); loadScheduled(); loadDashboard(); toast('已取消。'); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button button-danger', 'x'));
        row.append(summary, actions); list.append(row);
      }
      loadedViews.add('scheduled');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadScheduled)); toast(error.message, 'error'); }
  }
  async function openScheduled(id) {
    try {
      const entry = await api(`/api/admin/scheduled/${id}`);
      await openEditor();
      scheduledId = id; editorPublished = true;
      const form = $('#editor-form'); form.elements.date.value = entry.date; form.elements.title.value = entry.title; form.elements.content.value = entry.content;
      $('#publish-at').value = toLocalDateTime(entry.publish_at);
      $('#editor-heading').textContent = entry.title || '定时知识点';
      $('#autosave-state').textContent = '待发布';
      $('#save-draft').hidden = true;
      $('#schedule-details').open = true;
      updatePreview(); setEditorSnapshot();
    } catch (error) { toast(error.message, 'error'); }
  }
  const toLocalDateTime = value => {
    const date = new Date(value);
    const shift = date.getTimezoneOffset();
    return new Date(date.getTime() - shift * 60000).toISOString().slice(0, 16);
  };
  async function loadLibraryPanelDrafts() {
    libraryMode = 'drafts';
    $$('.segment[data-library-mode]').forEach(button => {
      const active = button.dataset.libraryMode === 'drafts';
      button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active));
    });
    $('#calendar-view').hidden = true; $('#entry-list').hidden = false; $('#calendar-toggle').disabled = true;
    await loadLibrary();
  }

  function showConflict(error) {
    const existing = error.data?.existing_entry;
    toast(error.message, 'error', existing ? { label: '编辑原条目', run: () => openEditor(existing.id) } : null);
  }
  async function fillDraft(date) {
    const draft = await api(`/api/admin/drafts/${date}`);
    if (draft) {
      const form = $('#editor-form'); form.elements.title.value = draft.title || ''; form.elements.content.value = draft.content || '';
      $('#autosave-state').textContent = '草稿已保存';
    }
    return draft;
  }
  async function openEditor(id = null, showVersions = false) {
    if (currentView === 'editor' && !canLeaveEditor()) return;
    if (currentView !== 'editor') returnView = currentView;
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    form.elements.date.value = localDate(); form.elements.title.value = ''; form.elements.content.value = '';
    editorPublished = false; scheduledId = null;
    $('#publish-at').value = ''; $('#schedule-details').open = false;
    $('#save-draft').hidden = false; $('#version-card').hidden = true; $('#version-list').replaceChildren(); $('#version-compare').hidden = true;
    $('#editor-heading').textContent = id ? '编辑知识点' : '新建知识点';
    $('#autosave-state').textContent = '草稿自动保存'; $('#editor-status').textContent = '自动保存草稿';
    if (id) {
      try {
        const entry = await api(`/api/admin/entries/${id}`);
        form.elements.id.value = String(entry.id); form.elements.date.value = entry.date;
        form.elements.title.value = entry.title || ''; form.elements.content.value = entry.content || '';
        editorPublished = true;
        $('#editor-heading').textContent = entry.title || '编辑知识点';
        $('#autosave-state').textContent = '正式记录 · 保存时生成新版本';
        $('#save-draft').hidden = true;
        if (showVersions) await loadVersions(entry.id);
      } catch (error) { toast(error.message, 'error'); return; }
    } else {
      const requestedDate = new URLSearchParams(location.search).get('date');
      if (requestedDate) form.elements.date.value = requestedDate;
      try { await fillDraft(form.elements.date.value); } catch (error) { toast(error.message, 'error'); }
    }
    updatePreview(); setEditorSnapshot();
    $('#word-count').textContent = `${form.elements.content.value.length} / 100000`;
    setView('editor', { force: true });
    form.elements.title.focus({ preventScroll: true });
  }
  async function openDraft(date) {
    if (currentView === 'editor' && !canLeaveEditor()) return;
    if (currentView !== 'editor') returnView = currentView;
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    form.elements.date.value = date; form.elements.title.value = ''; form.elements.content.value = '';
    editorPublished = false; scheduledId = null; $('#publish-at').value = '';
    $('#save-draft').hidden = false; $('#version-card').hidden = true; $('#version-list').replaceChildren();
    $('#editor-heading').textContent = '编辑草稿'; $('#autosave-state').textContent = '草稿已保存';
    try { await fillDraft(date); } catch (error) { toast(error.message, 'error'); }
    updatePreview(); setEditorSnapshot(); setView('editor', { force: true });
  }
  function leaveEditor() {
    if (!canLeaveEditor()) return;
    const next = returnView || 'dashboard';
    setView(next, { force: true });
    history.replaceState(null, '', '/admin.html');
  }
  function updatePreview() {
    const values = editorValues();
    $('#word-count').textContent = `${values.content.length} / 100000`;
    $('#preview-title').textContent = values.title || '知识点';
    $('#preview-date').textContent = formatDate(values.date);
    const body = $('#preview-markdown');
    body.innerHTML = markdown.render(values.content || '');
    renderMedia(body);
  }
  function openPreviewDialog() {
    updatePreview();
    $('#preview-save').hidden = editorPublished;
    const dialog = $('#preview-dialog');
    if (!dialog.open) dialog.showModal();
  }
  async function saveDraft(date, title, content, quiet = false) {
    if (!date) return false;
    try {
      const saved = await api(`/api/admin/drafts/${date}`, { method: 'PUT', body: { title, content } });
      $('#autosave-state').textContent = `草稿已保存 ${formatTime(saved.updated_at)}`;
      $('#editor-status').textContent = '草稿已保存';
      if (editorKey({ date, title, content }) === editorKey(editorValues())) setEditorSnapshot();
      loadedViews.delete('drafts'); loadedViews.delete('library'); loadedViews.delete('dashboard');
      if (!quiet) toast('草稿已保存。');
      return true;
    } catch (error) {
      $('#autosave-state').textContent = '保存失败';
      $('#editor-status').textContent = '保存失败 · 点击重试';
      if (!quiet) toast(error.message, 'error');
      return false;
    }
  }
  function scheduleAutosave(delay = 650) {
    if (editorPublished) {
      $('#editor-status').textContent = '未保存的修改';
      $('#autosave-state').textContent = '保存版本后生效';
      return;
    }
    $('#editor-status').textContent = '正在保存…';
    $('#autosave-state').textContent = '正在保存草稿…';
    window.clearTimeout(autosaveTimer);
    const values = editorValues();
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = 0;
      pendingAutosave = saveDraft(values.date, values.title, values.content, true);
    }, delay);
  }
  async function saveDraftNow() {
    if (editorPublished) { toast('正式记录请先保存为新版本。', 'info'); return; }
    window.clearTimeout(autosaveTimer); autosaveTimer = 0;
    const values = editorValues();
    const ok = await saveDraft(values.date, values.title, values.content);
    if (ok) setEditorSnapshot();
  }
  async function publishCurrent() {
    window.clearTimeout(autosaveTimer); autosaveTimer = 0;
    await pendingAutosave;
    const values = editorValues();
    const id = $('#editor-form').elements.id.value;
    try {
      const previous = id ? await api(`/api/admin/entries/${id}`) : null;
      const result = id
        ? await api(`/api/admin/entries/${id}`, { method: 'PUT', body: values })
        : await api('/api/admin/entries', { method: 'POST', body: values });
      if (scheduledId) await api(`/api/admin/scheduled/${scheduledId}`, { method: 'DELETE' });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      $('#preview-dialog').close();
      if (id && result.changed) {
        toast(`已保存新版本 v${result.version}。`, 'success', { label: '撤销', run: async () => {
          try {
            const current = await api(`/api/admin/entries/${id}`);
            if (current.updated_at !== result.entry.updated_at) throw new Error('内容已再次修改，请从历史版本恢复。');
            await api(`/api/admin/entries/${id}`, { method: 'PUT', body: { date: previous.date, title: previous.title, content: previous.content } });
            toast('已撤销修改，并保留版本记录。'); loadedViews.delete('dashboard'); loadDashboard();
          } catch (error) { toast(error.message, 'error'); }
        } });
      } else toast(id ? '内容没有变化。' : '知识点已发布。');
      loadedViews.delete('dashboard'); loadedViews.delete('library'); loadedViews.delete('scheduled');
      document.body.classList.remove('is-editing'); currentView = 'editor'; setView('dashboard', { force: true });
    } catch (error) {
      if (error.status === 409) showConflict(error); else toast(error.message, 'error');
    }
  }
  async function scheduleCurrent() {
    if (editorPublished && !scheduledId) { toast('已发布内容不能再次定时发布。', 'info'); return; }
    const input = $('#publish-at').value;
    if (!input || !Number.isFinite(new Date(input).getTime())) { toast('请选择发布时间。', 'error'); return; }
    window.clearTimeout(autosaveTimer); autosaveTimer = 0; await pendingAutosave;
    const values = { ...editorValues(), publish_at: new Date(input).toISOString() };
    try {
      await api(scheduledId ? `/api/admin/scheduled/${scheduledId}` : '/api/admin/scheduled', { method: scheduledId ? 'PUT' : 'POST', body: values });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      $('#preview-dialog').close(); loadedViews.delete('scheduled'); loadedViews.delete('dashboard');
      toast('已设置定时发布。');
      document.body.classList.remove('is-editing'); currentView = 'editor'; setView('scheduled', { force: true });
    } catch (error) { if (error.status === 409) showConflict(error); else toast(error.message, 'error'); }
  }
  async function uploadMedia(file) {
    if (!file) return;
    const kind = file.type.startsWith('image/') ? 'image' : 'video';
    const button = document.getElementById(kind === 'image' ? 'add-image' : 'add-video');
    button.disabled = true;
    try {
      const result = await api('/api/admin/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const textarea = $('#editor-form').elements.content;
      const label = file.name.replace(/[\[\]\\]/g, '').slice(0, 80) || (kind === 'image' ? '图片' : '视频');
      const syntax = kind === 'image' ? `![${label}](${result.url})` : `[${label}](${result.url})`;
      const prefix = textarea.value && !textarea.value.endsWith('\n') ? '\n' : '';
      textarea.setRangeText(`${prefix}${syntax}\n`, textarea.selectionStart, textarea.selectionEnd, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true })); textarea.focus();
      toast('媒体已插入。');
    } catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; }
  }
  function applyFormat(type) {
    const textarea = $('#editor-form').elements.content;
    const start = textarea.selectionStart; const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const config = {
      bold: ['**', '**', '粗体'], italic: ['*', '*', '斜体'], code: ['`', '`', '代码'], link: ['[', '](https://)', '链接文字']
    };
    if (config[type]) {
      const [before, after, fallback] = config[type];
      textarea.setRangeText(`${before}${selected || fallback}${after}`, start, end, 'select');
      if (type === 'link') textarea.setSelectionRange(start + 1, start + 1 + (selected || fallback).length);
    } else if (type === 'heading') textarea.setRangeText(`## ${selected || '标题'}`, start, end, 'select');
    else if (type === 'quote') textarea.setRangeText(selected.split('\n').map(line => `> ${line}`).join('\n'), start, end, 'select');
    else if (type === 'ul' || type === 'ol') {
      const lines = selected || '列表项';
      textarea.setRangeText(lines.split('\n').map((line, index) => `${type === 'ol' ? `${index + 1}.` : '-'} ${line}`).join('\n'), start, end, 'select');
    }
    textarea.focus(); textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function loadVersions(id) {
    try {
      const versions = await api(`/api/admin/entries/${id}/versions`);
      const section = $('#version-card'); const list = $('#version-list');
      section.hidden = false; list.replaceChildren(); $('#version-compare').hidden = true;
      if (!versions.length) { list.append(element('p', 'empty-inline', '暂无历史版本。')); return; }
      const latest = versions[0].version_number;
      for (const version of versions) {
        const row = element('div', 'version-row');
        row.append(element('span', 'version-number', `v${version.version_number}`));
        row.append(element('span', 'version-time', formatTime(version.created_at)));
        row.append(element('span', 'version-title', `${version.change_type} · ${version.title || previewText(version.content).slice(0, 42) || '无标题'}`));
        const actions = element('div', 'version-actions');
        actions.append(actionButton('比较', () => compareVersions(id, version.version_number, latest), 'button button-secondary', 'sliders-horizontal'));
        if (version.version_number !== latest) actions.append(actionButton('恢复', () => restoreVersion(id, version.id, version.version_number), 'button button-quiet', 'rotate-ccw'));
        row.append(actions); list.append(row);
      }
    } catch (error) { toast(error.message, 'error'); }
  }
  async function compareVersions(id, from, to) {
    try {
      const result = await api(`/api/admin/entries/${id}/versions/diff?from=${from}&to=${to}`);
      const container = $('#version-compare'); container.replaceChildren(); container.hidden = false;
      for (const [label, version] of [[`v${from}`, result.from], [`v${to}`, result.to]]) {
        const pane = element('section', 'compare-pane'); pane.append(element('h3', '', `${label} · ${formatTime(version.created_at)}`));
        pane.append(element('pre', '', `${version.title ? `${version.title}\n\n` : ''}${version.content}`)); container.append(pane);
      }
      if (!result.changed) toast('这两个版本内容相同。', 'info');
    } catch (error) { toast(error.message, 'error'); }
  }
  async function restoreVersion(id, versionId, versionNumber) {
    if (!window.confirm(`将知识点恢复为 v${versionNumber}？这会创建一个新版本。`)) return;
    try { await api(`/api/admin/entries/${id}/versions/${versionId}/restore`, { method: 'POST', body: {} }); toast('已恢复为新版本。'); await openEditor(id, true); }
    catch (error) { toast(error.message, 'error'); }
  }
  async function loadTrash() {
    const list = $('#trash-list');
    try {
      const entries = await api('/api/admin/trash');
      list.replaceChildren(); $('#trash-empty').hidden = entries.length > 0;
      for (const entry of entries) {
        const row = element('article', 'entry-row'); row.append(element('time', 'entry-date', formatDate(entry.deleted_at || entry.date)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', previewText(entry.content)));
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('恢复', async () => {
          try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('知识点已恢复。'); loadedViews.delete('trash'); loadedViews.delete('dashboard'); loadTrash(); loadDashboard(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button', 'rotate-ccw'));
        actions.append(actionButton('永久删除', async () => {
          if (!window.confirm('此操作会永久删除知识点和所有版本，无法恢复。继续吗？')) return;
          if (!window.confirm('再次确认永久删除？')) return;
          try { await api(`/api/admin/trash/${entry.id}`, { method: 'DELETE', body: { confirm_permanent: true } }); toast('知识点已永久删除。'); loadedViews.delete('trash'); loadTrash(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'icon-button button-danger', 'trash-2'));
        row.append(summary, actions); list.append(row);
      }
      loadedViews.add('trash');
    } catch (error) { list.replaceChildren(errorRow(error.message, loadTrash)); toast(error.message, 'error'); }
  }
  async function loadCalendar() {
    $('#calendar-month').textContent = calendarMonth;
    try { const data = await api(`/api/admin/calendar?month=${calendarMonth}`); renderCalendar(data.entries.concat(data.drafts)); }
    catch (error) { toast(error.message, 'error'); }
  }
  function renderCalendar(entries) {
    const grid = $('#calendar-grid'); grid.replaceChildren();
    for (const name of ['日', '一', '二', '三', '四', '五', '六']) grid.append(element('div', 'calendar-cell calendar-weekday', name));
    const [year, month] = calendarMonth.split('-').map(Number);
    const first = new Date(year, month - 1, 1).getDay(); const days = new Date(year, month, 0).getDate();
    const cellCount = Math.ceil((first + days) / 7) * 7; const byDate = new Map(entries.map(entry => [entry.date, entry]));
    for (let index = 0; index < cellCount; index++) {
      const dateObject = new Date(year, month - 1, index - first + 1);
      const date = `${dateObject.getFullYear()}-${String(dateObject.getMonth() + 1).padStart(2, '0')}-${String(dateObject.getDate()).padStart(2, '0')}`;
      const cell = element('div', 'calendar-cell'); if (dateObject.getMonth() !== month - 1) cell.classList.add('is-other');
      cell.append(element('span', 'calendar-date', String(dateObject.getDate())));
      const entry = byDate.get(date);
      if (entry) {
        const item = element('button', 'calendar-entry', entry.title || (entry.status === 'draft' ? '草稿' : '知识点'));
        item.type = 'button'; item.addEventListener('click', () => entry.status === 'draft' ? openDraft(date) : openEditor(entry.id)); cell.append(item);
      }
      grid.append(cell);
    }
  }

  async function loadSettings() {
    try {
      const [backups, status, logs] = await Promise.all([api('/api/admin/backups'), api('/api/admin/status'), api('/api/admin/logs')]);
      renderBackups(backups); renderStatus(status); renderLogs(logs); loadedViews.add('settings');
    } catch (error) { toast(error.message, 'error'); }
  }
  function renderBackups(backups) {
    const list = $('#backup-list'); list.replaceChildren();
    if (!backups.length) { list.append(element('p', 'empty-inline', '还没有备份。')); return; }
    for (const backup of backups) {
      const row = element('div', 'backup-row'); const meta = element('div');
      meta.append(element('div', 'backup-name', backup.filename), element('div', 'backup-sub', `${formatTime(backup.created_at)} · ${Math.ceil(backup.size / 1024)} KB`));
      const actions = element('div', 'backup-actions');
      const download = element('a', 'button button-secondary'); download.href = `/api/admin/backups/${encodeURIComponent(backup.filename)}/download`; download.append(icon('download'), element('span', 'button-label', '下载'));
      actions.append(download, actionButton('恢复', async () => {
        if (!window.confirm(`恢复到 ${formatTime(backup.created_at)} 的备份？恢复前会创建快照。`)) return;
        try { await api(`/api/admin/backups/${encodeURIComponent(backup.filename)}/restore`, { method: 'POST', body: { confirm: true } }); toast('备份已恢复。'); loadedViews.clear(); await loadSettings(); await loadDashboard(); }
        catch (error) { toast(error.message, 'error'); }
      }, 'button button-secondary', 'rotate-ccw'));
      row.append(meta, actions); list.append(row);
    }
  }
  function renderStatus(status) {
    $('#backup-retention').textContent = String(status.backup_retention);
    const list = $('#system-stats'); list.replaceChildren();
    const items = [
      ['运行环境', status.node], ['运行时间', Number.isFinite(status.uptime_seconds) ? `${status.uptime_seconds}s` : '由平台管理'],
      ['数据库大小', Number.isFinite(status.database_size_bytes) ? `${Math.ceil(status.database_size_bytes / 1024)} KB` : '由平台管理'],
      ['正式记录', String(status.published_count)], ['草稿', String(status.draft_count)], ['回收站', String(status.trash_count)],
      ['数据目录', status.data_dir], ['安全 Cookie', status.secure_cookie ? '已启用' : '非生产模式']
    ];
    for (const [label, value] of items) { const row = element('div'); row.append(element('dt', '', label), element('dd', '', value)); list.append(row); }
  }
  function renderLogs(logs) {
    const list = $('#log-list'); list.replaceChildren();
    if (!logs.length) { list.append(element('p', 'empty-inline', '还没有操作记录。')); return; }
    const names = { 'entry.publish': '发布知识点', 'entry.update': '编辑知识点', 'entry.trash': '移入回收站', 'entry.restore': '恢复知识点', 'entry.permanent_delete': '永久删除', 'draft.save': '保存草稿', 'draft.delete': '删除草稿', 'backup.create': '创建备份', 'backup.restore': '恢复备份', 'data.import': '导入数据', 'database.integrity_check': '完整性检查', 'version.restore': '恢复历史版本', 'migration.import': '旧版数据迁移', 'queue.update': '更新展示队列', 'schedule.create': '设置定时发布', 'schedule.update': '调整定时发布', 'schedule.cancel': '取消定时发布', 'media.upload': '上传媒体' };
    for (const log of logs) {
      const row = element('div', 'log-row'); const detail = element('div');
      detail.append(element('span', 'log-action', names[log.action] || log.action));
      if (log.target) detail.append(element('span', 'log-target', log.target));
      row.append(detail, element('time', 'log-time', formatTime(log.created_at))); list.append(row);
    }
  }
  async function importFile(file) {
    if (!file) return;
    if (!window.confirm(`导入 ${file.name}？有效且日期不冲突的记录会加入知识库。`)) { $('#import-file').value = ''; return; }
    try {
      const text = await file.text(); const format = file.name.toLowerCase().endsWith('.txt') ? 'txt' : 'json';
      const report = await api('/api/admin/import', { method: 'POST', body: { format, text } });
      toast(`导入完成：${report.imported} 条新增，${report.skipped} 条跳过。`);
      loadedViews.clear(); await loadSettings(); await loadDashboard();
    } catch (error) { toast(error.message, 'error'); }
    finally { $('#import-file').value = ''; }
  }
  async function integrityCheck() {
    try {
      const result = await api('/api/admin/integrity'); const target = $('#integrity-result');
      const okay = result.integrity === 'ok' && result.foreign_key_violations === 0;
      target.textContent = okay ? '数据完整，未发现外键问题' : `发现问题：${result.integrity} · 外键冲突 ${result.foreign_key_violations}`;
      target.classList.toggle('is-ok', okay); target.classList.toggle('is-error', !okay);
    } catch (error) { toast(error.message, 'error'); }
  }
  async function syncDisplay() {
    const buttons = [$('#sync-display'), $('#control-sync')].filter(Boolean);
    buttons.forEach(button => { button.disabled = true; button.classList.add('is-loading'); });
    try {
      await loadDisplayControl();
      await saveDisplayControl({
        source: displayState.control?.source || 'history',
        entry_id: displayState.control?.entry_id ?? null,
        page: displayState.control?.page || 1
      });
      await pollDisplayStatus();
      toast('已向教室大屏发送同步指令。');
    } catch (error) { setServiceState(false); toast(error.message, 'error'); }
    finally { buttons.forEach(button => { button.disabled = false; button.classList.remove('is-loading'); }); }
  }
  function openSettingsCategory(name) {
    $$('[data-settings-category]').forEach(button => button.classList.toggle('is-active', button.dataset.settingsCategory === name));
    $$('[data-settings-panel]').forEach(panel => { panel.hidden = panel.dataset.settingsPanel !== name; });
  }
  function applyTheme(theme, persist = true) {
    savedTheme = theme;
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const actual = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
    document.body.dataset.theme = actual;
    $$('[data-theme-option]').forEach(button => button.classList.toggle('is-selected', button.dataset.themeOption === theme));
    if (persist) { try { localStorage.setItem('classnote.admin.theme', theme); } catch {} }
  }

  function closeDialog(dialog) { if (dialog?.open) dialog.close(); }
  $$('.nav-item[data-view], .dock-item[data-view], [data-view]:not([data-panel])').forEach(button => {
    button.addEventListener('click', () => {
      const dialog = button.closest('#more-sheet');
      if (dialog) closeDialog(dialog);
      setView(button.dataset.view);
    });
  });
  $$('[data-action="new-entry"]').forEach(button => button.addEventListener('click', () => openEditor()));
  $$('[data-action="refresh-dashboard"]').forEach(button => button.addEventListener('click', loadDashboard));
  $$('[data-open-more]').forEach(button => button.addEventListener('click', openMoreSheet));
  $$('[data-close-dialog]').forEach(button => button.addEventListener('click', () => closeDialog(button.closest('dialog'))));
  $('#more-sheet').addEventListener('click', event => { if (event.target === $('#more-sheet')) closeDialog($('#more-sheet')); });
  $('#preview-dialog').addEventListener('click', event => { if (event.target === $('#preview-dialog')) closeDialog($('#preview-dialog')); });
  $('#quick-create').addEventListener('click', () => openEditor());
  $('#editor-back').addEventListener('click', leaveEditor);
  $('#editor-more').addEventListener('click', openMoreSheet);
  $('#editor-status').addEventListener('click', saveDraftNow);
  $('#save-draft').addEventListener('click', saveDraftNow);
  $('#publish-entry').addEventListener('click', openPreviewDialog);
  $('#preview-save').addEventListener('click', async () => { closeDialog($('#preview-dialog')); await saveDraftNow(); });
  $('#schedule-entry').addEventListener('click', scheduleCurrent);
  $('[data-new-schedule]').addEventListener('click', () => { openEditor(); $('#schedule-details').open = true; });
  $('#add-image').addEventListener('click', () => $('#image-file').click());
  $('#add-video').addEventListener('click', () => $('#video-file').click());
  $('#image-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $('#video-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $$('.editor-tools [data-format]').forEach(button => button.addEventListener('click', () => applyFormat(button.dataset.format)));
  $('#editor-form').elements.content.addEventListener('input', () => { updatePreview(); scheduleAutosave(); });
  $('#editor-form').elements.title.addEventListener('input', () => {
    $('#editor-heading').textContent = $('#editor-form').elements.title.value || (editorPublished ? '编辑知识点' : '新建知识点');
    $('#view-title').textContent = $('#editor-heading').textContent;
    updatePreview(); scheduleAutosave();
  });
  $('#editor-form').elements.date.addEventListener('change', () => { updatePreview(); scheduleAutosave(180); });
  $('#publish-at').addEventListener('input', () => { $('#editor-status').textContent = '发布时间已调整'; });
  $('#library-search').addEventListener('input', () => { window.clearTimeout(searchTimer); searchTimer = window.setTimeout(() => loadLibrary(), 240); });
  $('#filter-from').addEventListener('change', () => loadLibrary());
  $('#filter-to').addEventListener('change', () => loadLibrary());
  $('#clear-filters').addEventListener('click', () => { $('#filter-from').value = ''; $('#filter-to').value = ''; loadLibrary(); });
  $$('.segment[data-library-mode]').forEach(button => button.addEventListener('click', async () => {
    libraryMode = button.dataset.libraryMode;
    $$('.segment[data-library-mode]').forEach(item => { const selected = item === button; item.classList.toggle('is-active', selected); item.setAttribute('aria-selected', String(selected)); });
    $('#calendar-toggle').disabled = libraryMode === 'drafts';
    if (libraryMode === 'drafts') { $('#calendar-view').hidden = true; $('#entry-list').hidden = false; }
    await loadLibrary();
  }));
  $('#load-more').addEventListener('click', () => loadLibrary({ append: true }));
  $('#calendar-toggle').addEventListener('click', () => {
    const calendar = $('#calendar-view'); calendar.hidden = !calendar.hidden;
    $('#entry-list').hidden = !calendar.hidden; $('#library-empty').hidden = true;
    if (!calendar.hidden) loadCalendar(); else loadLibrary();
  });
  $('#calendar-prev').addEventListener('click', () => {
    const [year, month] = calendarMonth.split('-').map(Number); const date = new Date(year, month - 2, 1);
    calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar();
  });
  $('#calendar-next').addEventListener('click', () => {
    const [year, month] = calendarMonth.split('-').map(Number); const date = new Date(year, month, 1);
    calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar();
  });
  $('#queue-clear').addEventListener('click', async () => {
    if (!window.confirm('清空展示队列？知识点本身会保留。')) return;
    try { await saveQueue([]); toast('展示队列已清空。'); } catch (error) { toast(error.message, 'error'); }
  });
  $('#queue-add-entry').addEventListener('click', () => setView('library'));
  $('#sync-display').addEventListener('click', syncDisplay);
  $('#control-sync').addEventListener('click', syncDisplay);
  $$('[data-display-setting]').forEach(input => {
    const update = delay => {
      const key = input.dataset.displaySetting;
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' || input.type === 'number' ? Number(input.value) : input.value;
      displaySettings = { ...displaySettings, [key]: value };
      updateDisplaySettingOutput(key, value);
      queueDisplaySettingsSave(delay);
    };
    input.addEventListener('input', () => update(input.type === 'range' ? 350 : 180));
    input.addEventListener('change', () => update(0));
  });
  $('#display-source').addEventListener('change', async () => {
    try {
      await saveDisplayControl({ source: $('#display-source').value, entry_id: null, page: 1 });
      updateDisplayEntryOptions();
      toast('大屏内容来源已更新。');
    } catch (error) { toast(error.message, 'error'); }
  });
  $('#display-entry-select').addEventListener('change', async () => {
    const entryId = $('#display-entry-select').value ? Number($('#display-entry-select').value) : null;
    try { await saveDisplayControl({ source: $('#display-source').value, entry_id: entryId, page: 1 }); toast('大屏内容已切换。'); }
    catch (error) { toast(error.message, 'error'); }
  });
  $('#remote-entry-previous').addEventListener('click', () => moveRemoteEntry(-1));
  $('#remote-entry-next').addEventListener('click', () => moveRemoteEntry(1));
  $('#remote-page-previous').addEventListener('click', () => moveRemotePage(-1));
  $('#remote-page-next').addEventListener('click', () => moveRemotePage(1));
  $('#display-settings-reset').addEventListener('click', async () => {
    displaySettings = { ...defaultDisplaySettings };
    syncDisplaySettingsForm();
    await persistDisplaySettings();
    toast('已恢复大屏默认设置。');
  });
  $('#refresh-logs').addEventListener('click', async () => {
    try { renderLogs(await api('/api/admin/logs')); } catch (error) { toast(error.message, 'error'); }
  });
  $('#create-backup').addEventListener('click', async () => {
    const button = $('#create-backup'); button.disabled = true;
    try { await api('/api/admin/backups', { method: 'POST', body: {} }); toast('备份已创建。'); loadedViews.delete('settings'); await loadSettings(); }
    catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#import-file').addEventListener('change', event => importFile(event.target.files?.[0]));
  $('#check-integrity').addEventListener('click', integrityCheck);
  $$('[data-settings-category]').forEach(button => button.addEventListener('click', () => openSettingsCategory(button.dataset.settingsCategory)));
  $$('[data-theme-option]').forEach(button => button.addEventListener('click', () => applyTheme(button.dataset.themeOption)));
  window.addEventListener('resize', () => { updatePreviewFrameScale('dashboard-preview'); updatePreviewFrameScale('control-preview'); });
  if (window.visualViewport) {
    const updateKeyboardInset = () => {
      const inset = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
      document.documentElement.style.setProperty('--keyboard-inset', `${inset}px`);
    };
    window.visualViewport.addEventListener('resize', updateKeyboardInset);
    window.visualViewport.addEventListener('scroll', updateKeyboardInset);
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (savedTheme === 'system') applyTheme('system', false); });

  async function init() {
    hydrateIcons();
    const now = new Date();
    $('#header-date').textContent = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).format(now);
    try { savedTheme = localStorage.getItem('classnote.admin.theme') || 'system'; } catch { savedTheme = 'system'; }
    applyTheme(savedTheme, false);
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(() => { updatePreviewFrameScale('dashboard-preview'); updatePreviewFrameScale('control-preview'); });
      observer.observe($('.display-preview-frame')); observer.observe($('.control-preview-frame'));
    }
    try {
      const session = await api('/api/admin/session'); csrfToken = session.csrf_token;
      await loadDashboard();
      const params = new URLSearchParams(location.search); const edit = params.get('edit'); const date = params.get('date');
      if (edit) openEditor(edit, true); else if (date) openEditor();
    } catch (error) { setServiceState(false); toast(error.message || '工作台无法连接服务。', 'error'); }
  }
  init();
})();
