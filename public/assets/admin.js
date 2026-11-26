(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const markdown = window.markdownit({ html: false, linkify: false, breaks: true, typographer: false });
  const renderMedia = container => {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video'); video.controls = true; video.preload = 'metadata'; video.src = href;
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for (const image of container.querySelectorAll('img')) image.loading = 'lazy';
  };
  const defaultLinkOpen = markdown.renderer.rules.link_open || ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
  markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener noreferrer');
    return defaultLinkOpen(tokens, index, options, env, self);
  };
  const headings = {
    dashboard: ['OVERVIEW', '仪表板'], library: ['KNOWLEDGE BASE', '知识库'],
    queue: ['', '展示队列'], scheduled: ['', '待发布'], editor: ['', '编辑器'], trash: ['', '回收站'], settings: ['', '设置']
  };
  let csrfToken = '';
  let libraryMode = 'published';
  let calendarMonth = new Date().toISOString().slice(0, 7);
  let editorPublished = false;
  let scheduledId = null;
  let autosaveTimer = 0;
  let pendingAutosave = Promise.resolve();
  let searchTimer = 0;
  let libraryRequest = 0;
  let lastEditorDate = '';

  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const formatDate = value => String(value || '').slice(0, 10);
  const formatTime = value => {
    if (!value) return '';
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
  };
  const previewText = content => {
    const temp = document.createElement('div'); temp.innerHTML = markdown.render(String(content || ''));
    return (temp.textContent || '').replace(/\s+/g, ' ').trim();
  };
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function toast(message, type = 'success', action = null) {
    const region = $('#toast-region');
    const item = element('div', `toast${type === 'error' ? ' is-error' : type === 'success' ? ' is-success' : ''}`);
    const text = element('span', '', message);
    item.append(text);
    if (action) {
      const button = element('button', 'text-link', action.label);
      button.type = 'button'; button.classList.add('toast-action');
      button.addEventListener('click', () => { button.disabled = true; item.remove(); action.run(); }); item.append(button);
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
      headers.set('Content-Type', 'application/json'); body = JSON.stringify(body);
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) headers.set('X-CSRF-Token', csrfToken);
    const response = await fetch(url, { ...options, method, headers, body, credentials: 'same-origin' });
    const result = await response.json().catch(() => ({ success: false, message: '服务器响应无法解析。' }));
    if (!response.ok || result.success === false) throw new ApiError(result.message || `请求失败 (${response.status})`, response.status, result.data);
    return result.data;
  }

  function switchView(view) {
    if (!headings[view]) return;
    $$('.nav-item').forEach(button => button.classList.toggle('is-active', button.dataset.view === view));
    $$('[data-panel]').forEach(panel => {
      const active = panel.dataset.panel === view;
      panel.hidden = !active; panel.classList.toggle('is-visible', active);
    });
    $('#view-eyebrow').textContent = headings[view][0];
    $('#view-title').textContent = headings[view][1];
    if (view === 'dashboard') loadDashboard();
    if (view === 'library') loadLibrary();
    if (view === 'queue') loadQueue();
    if (view === 'scheduled') loadScheduled();
    if (view === 'trash') loadTrash();
    if (view === 'settings') loadSettings();
  }

  function draftValues() {
    const form = $('#editor-form');
    return { date: form.elements.date.value, title: form.elements.title.value, content: form.elements.content.value };
  }

  async function loadDashboard() {
    try {
      const data = await api('/api/admin/dashboard');
      $('#metric-today').textContent = data.today_entry ? '已发布' : '待录入';
      $('#metric-today-title').textContent = data.today_entry?.title || (data.today_entry ? '知识点已更新' : '今天还没有发布内容');
      $('#metric-total').textContent = String(data.total);
      $('#metric-drafts').textContent = String(data.drafts);
      const quickDate = $('#quick-form').elements.date;
      if (!quickDate.value) quickDate.value = localDate();
      renderRecent(data.recent);
    } catch (error) { toast(error.message, 'error'); }
  }

  function renderRecent(entries) {
    const container = $('#recent-list');
    container.replaceChildren();
    if (!entries.length) { container.append(element('p', 'muted-copy', '还没有正式知识点。')); return; }
    for (const entry of entries) {
      const row = element('div', 'compact-row'); row.tabIndex = 0; row.setAttribute('role', 'button');
      row.append(element('span', 'compact-date', formatDate(entry.date)));
      row.append(element('span', 'compact-title', entry.title || previewText(entry.content).slice(0, 40) || '无标题知识点'));
      row.append(element('span', 'compact-arrow', '↗'));
      row.addEventListener('click', () => openEditor(entry.id));
      row.addEventListener('keydown', event => { if (event.key === 'Enter') openEditor(entry.id); });
      container.append(row);
    }
  }

  function queryParams() {
    const params = new URLSearchParams();
    const q = $('#library-search').value.trim();
    const from = $('#filter-from').value; const to = $('#filter-to').value;
    if (q) params.set('q', q);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params.toString();
  }

  async function loadLibrary() {
    const list = $('#entry-list');
    const requestId = ++libraryRequest;
    list.replaceChildren(element('p', 'muted-copy', '正在载入…'));
    try {
      const params = queryParams();
      const data = await api(`/api/admin/${libraryMode === 'drafts' ? 'drafts' : 'entries'}${params ? `?${params}` : ''}`);
      $('#search-count').textContent = params ? `找到 ${data.length} 条记录` : `共 ${data.length} 条记录`;
      if (requestId !== libraryRequest) return;
      const calendarVisible = !$('#calendar-view').hidden;
      $('#library-empty').hidden = data.length > 0 || calendarVisible;
      list.hidden = calendarVisible;
      if (!data.length) { list.replaceChildren(); return; }
      renderEntryRows(data, libraryMode === 'drafts');
    } catch (error) { if (requestId !== libraryRequest) return; list.replaceChildren(); $('#library-empty').hidden = false; toast(error.message, 'error'); }
  }

  function renderEntryRows(entries, isDraft) {
    const list = $('#entry-list'); const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const row = element('article', 'entry-row');
      row.append(element('time', 'entry-date', formatDate(entry.date)));
      const summary = element('div', 'entry-summary'); summary.tabIndex = 0; summary.setAttribute('role', 'button');
      const title = element('h3', '', entry.title || (isDraft ? '未命名草稿' : '无标题知识点'));
      const term = $('#library-search').value.trim();
      const plain = previewText(entry.content);
      const match = term ? plain.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()) : -1;
      const excerptText = match > 65 ? `…${plain.slice(Math.max(0, match - 28))}` : plain;
      const excerpt = element('p', '', excerptText || (isDraft ? '还没有正文内容' : ''));
      if (term) { highlight(title, term); highlight(excerpt, term); }
      summary.append(title, excerpt);
      summary.addEventListener('click', () => isDraft ? openDraft(entry.date) : openEditor(entry.id));
      summary.addEventListener('keydown', event => { if (event.key === 'Enter') isDraft ? openDraft(entry.date) : openEditor(entry.id); });
      row.append(summary);
      const actions = element('div', 'entry-actions');
      actions.append(actionButton(isDraft ? '继续编辑' : '编辑', () => isDraft ? openDraft(entry.date) : openEditor(entry.id), 'button button-quiet'));
      if (!isDraft) {
        actions.append(actionButton('加入队列', async () => {
          try { const queue = await api('/api/admin/queue'); if (queue.some(item => item.id === entry.id)) { toast('该知识点已在队列中。', 'info'); return; } await api('/api/admin/queue', { method: 'PUT', body: { ids: [...queue.map(item => item.id), entry.id] } }); toast('已加入展示队列。'); } catch (error) { toast(error.message, 'error'); }
        }));
        actions.append(actionButton('版本', () => openEditor(entry.id, true), 'button button-secondary'));
        actions.append(actionButton('移除', async () => {
          if (!window.confirm(`将“${entry.title || '无标题知识点'}”移入回收站？`)) return;
          try { await api(`/api/admin/entries/${entry.id}`, { method: 'DELETE' }); toast('知识点已移入回收站。', 'success', { label: '撤销', run: async () => { try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('已撤销删除。'); loadLibrary(); loadDashboard(); } catch (error) { toast(error.message, 'error'); } } }); loadLibrary(); loadDashboard(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'button button-danger'));
      }
      else actions.append(element('span', 'mono-note', `保存于 ${formatTime(entry.updated_at)}`));
      row.append(actions); fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  function highlight(node, term) {
    const source = node.textContent;
    const position = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (position < 0) return;
    const mark = element('mark', '', source.slice(position, position + term.length));
    node.replaceChildren(document.createTextNode(source.slice(0, position)), mark, document.createTextNode(source.slice(position + term.length)));
  }

  async function saveQueue(ids) {
    await api('/api/admin/queue', { method: 'PUT', body: { ids } });
    await loadQueue();
  }
  async function loadQueue() {
    const list = $('#queue-list');
    list.replaceChildren(element('p', 'muted-copy', '正在载入…'));
    try {
      const queue = await api('/api/admin/queue');
      list.replaceChildren();
      if (!queue.length) { list.append(element('p', 'muted-copy', '队列为空。请在知识库中添加知识点。')); return; }
      queue.forEach((entry, index) => {
        const row = element('article', 'entry-row');
        row.draggable = true; row.dataset.id = String(entry.id);
        row.append(element('time', 'entry-date', `${index + 1} · ${formatDate(entry.date)}`));
        row.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', String(entry.id)); event.dataTransfer.effectAllowed = 'move'; });
        row.addEventListener('dragover', event => { event.preventDefault(); row.classList.add('is-drag-over'); });
        row.addEventListener('dragleave', () => row.classList.remove('is-drag-over'));
        row.addEventListener('drop', async event => {
          event.preventDefault(); row.classList.remove('is-drag-over');
          const source = Number(event.dataTransfer.getData('text/plain'));
          const ids = queue.map(item => item.id); const from = ids.indexOf(source);
          if (from < 0 || from === index) return;
          ids.splice(from, 1); ids.splice(index, 0, source);
          try { await saveQueue(ids); } catch (error) { toast(error.message, 'error'); }
        });
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', previewText(entry.content)));
        const actions = element('div', 'entry-actions');
        const change = async (kind) => {
          const ids = queue.map(item => item.id);
          if (kind === 'remove') ids.splice(index, 1);
          else { const target = index + kind; [ids[index], ids[target]] = [ids[target], ids[index]]; }
          try { await saveQueue(ids); toast('展示队列已更新。'); } catch (error) { toast(error.message, 'error'); }
        };
        const up = actionButton('上移', () => change(-1)); up.disabled = index === 0;
        const down = actionButton('下移', () => change(1)); down.disabled = index === queue.length - 1;
        actions.append(up, down, actionButton('移出', () => change('remove'), 'button button-danger'));
        row.append(summary, actions); list.append(row);
      });
    } catch (error) { list.replaceChildren(); toast(error.message, 'error'); }
  }
  $('#queue-clear').addEventListener('click', async () => {
    if (!window.confirm('清空展示队列？知识点本身会保留。')) return;
    try { await saveQueue([]); toast('展示队列已清空。'); } catch (error) { toast(error.message, 'error'); }
  });

  async function loadScheduled() {
    const list = $('#scheduled-list'); list.replaceChildren(element('p', 'muted-copy', '正在载入…'));
    try {
      const entries = await api('/api/admin/scheduled'); list.replaceChildren();
      if (!entries.length) { list.append(element('p', 'muted-copy', '没有待发布的知识点。')); return; }
      for (const entry of entries) {
        const row = element('article', 'entry-row');
        row.append(element('time', 'entry-date', formatTime(entry.publish_at)));
        const summary = element('div', 'entry-summary');
        summary.append(element('h3', '', entry.title || '无标题知识点'), element('p', '', `${entry.date} · ${entry.status === 'conflict' ? '日期冲突' : previewText(entry.content)}`));
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('编辑', () => openScheduled(entry.id)), actionButton('取消', async () => {
          if (!window.confirm('取消定时发布？')) return;
          try { await api(`/api/admin/scheduled/${entry.id}`, { method: 'DELETE' }); await loadScheduled(); toast('已取消。'); }
          catch (error) { toast(error.message, 'error'); }
        }, 'button button-danger'));
        row.append(summary, actions); list.append(row);
      }
    } catch (error) { list.replaceChildren(); toast(error.message, 'error'); }
  }

  async function openScheduled(id) {
    try {
      const entry = await api(`/api/admin/scheduled/${id}`);
      await openEditor(); scheduledId = id;
      const form = $('#editor-form'); form.elements.date.value = entry.date; form.elements.title.value = entry.title;
      form.elements.content.value = entry.content; editorPublished = true;
      $('#publish-at').value = new Date(entry.publish_at).toLocaleString('sv-SE', { hour12: false }).replace(' ', 'T').slice(0, 16);
      $('#editor-heading').textContent = entry.title || '定时知识点'; $('#editor-state').textContent = '待发布';
      $('#save-draft').hidden = true; $('#autosave-state').textContent = formatTime(entry.publish_at);
      updatePreview();
    } catch (error) { toast(error.message, 'error'); }
  }

  function actionButton(label, callback, className = 'button button-secondary') {
    const button = element('button', className, label); button.type = 'button'; button.addEventListener('click', callback); return button;
  }

  function showConflict(error) {
    const existing = error.data?.existing_entry;
    const action = existing ? { label: '编辑原条目', run: () => openEditor(existing.id) } : null;
    toast(error.message, 'error', action);
  }

  async function openEditor(id = null, showVersions = false) {
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    scheduledId = null; $('#publish-at').value = '';
    form.elements.date.value = localDate(); form.elements.title.value = ''; form.elements.content.value = '';
    editorPublished = false; lastEditorDate = form.elements.date.value;
    $('#save-draft').hidden = false; $('#publish-entry').textContent = '发布';
    $('#version-card').hidden = true; $('#version-list').replaceChildren(); $('#version-compare').hidden = true;
    $('#editor-state').textContent = 'NEW ENTRY'; $('#editor-heading').textContent = '编写知识点';
    $('#autosave-state').textContent = '草稿按日期自动保存';
    if (id) {
      try {
        const entry = await api(`/api/admin/entries/${id}`);
        form.elements.id.value = String(entry.id); form.elements.date.value = entry.date;
        form.elements.title.value = entry.title || ''; form.elements.content.value = entry.content || '';
        editorPublished = true; lastEditorDate = entry.date;
        $('#save-draft').hidden = true; $('#publish-entry').textContent = '保存版本';
        $('#editor-state').textContent = `PUBLISHED · ${entry.date}`; $('#editor-heading').textContent = entry.title || '无标题知识点';
        $('#autosave-state').textContent = '正式记录 · 保存后生成新版本';
        if (showVersions) await loadVersions(entry.id);
      } catch (error) { toast(error.message, 'error'); return; }
    } else if (new URLSearchParams(location.search).has('date')) {
      form.elements.date.value = new URLSearchParams(location.search).get('date');
      lastEditorDate = form.elements.date.value;
      await fillDraft(form.elements.date.value);
    } else {
      await fillDraft(form.elements.date.value);
    }
    $('#word-count').textContent = `${form.elements.content.value.length} / 100000`;
    updatePreview(); switchView('editor');
    form.elements.title.focus({ preventScroll: true });
  }

  async function openDraft(date) {
    const form = $('#editor-form'); form.reset(); form.elements.id.value = '';
    scheduledId = null; $('#publish-at').value = '';
    editorPublished = false; lastEditorDate = date;
    $('#save-draft').hidden = false; $('#publish-entry').textContent = '发布';
    form.elements.date.value = date;
    try {
      const draft = await api(`/api/admin/drafts/${date}`);
      form.elements.title.value = draft?.title || ''; form.elements.content.value = draft?.content || '';
      $('#editor-state').textContent = `DRAFT · ${date}`; $('#editor-heading').textContent = draft?.title || '编辑草稿';
      $('#autosave-state').textContent = `草稿已保存 ${formatTime(draft?.updated_at)}`;
      $('#version-card').hidden = true; updatePreview(); switchView('editor');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function fillDraft(date) {
    try {
      const draft = await api(`/api/admin/drafts/${date}`);
      if (draft) {
        const form = $('#editor-form'); form.elements.title.value = draft.title || ''; form.elements.content.value = draft.content || '';
        $('#editor-state').textContent = `DRAFT · ${date}`; $('#editor-heading').textContent = draft.title || '编辑草稿';
      }
    } catch (error) { toast(error.message, 'error'); }
  }

  function updatePreview() {
    const content = $('#editor-form').elements.content.value;
    const preview = $('#markdown-preview');
    if (!content.trim()) { preview.replaceChildren(element('p', 'preview-placeholder', '输入内容后将在这里显示预览。')); }
    else { preview.innerHTML = markdown.render(content); renderMedia(preview); }
    $('#word-count').textContent = `${content.length} / 100000`;
  }

  async function saveDraft(date, title, content, quiet = false) {
    if (!date) return;
    try {
      const saved = await api(`/api/admin/drafts/${date}`, { method: 'PUT', body: { title, content } });
      $('#autosave-state').textContent = `草稿已保存 ${formatTime(saved.updated_at)}`;
      if (!quiet) toast('草稿已保存。');
    } catch (error) {
      $('#autosave-state').textContent = '自动保存失败';
      if (!quiet) toast(error.message, 'error');
    }
  }

  async function publishCurrent() {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    await pendingAutosave;
    const values = draftValues();
    const id = $('#editor-form').elements.id.value;
    try {
      const previous = id ? await api(`/api/admin/entries/${id}`) : null;
      const result = id
        ? await api(`/api/admin/entries/${id}`, { method: 'PUT', body: values })
        : await api('/api/admin/entries', { method: 'POST', body: values });
      if (scheduledId) await api(`/api/admin/scheduled/${scheduledId}`, { method: 'DELETE' });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      const undo = id && result.changed ? { label: '撤销', run: async () => {
        try {
          const current = await api(`/api/admin/entries/${id}`);
          if (current.updated_at !== result.entry.updated_at) throw new Error('内容已被再次修改，请在历史版本中恢复。');
          await api(`/api/admin/entries/${id}`, { method: 'PUT', body: { date: previous.date, title: previous.title, content: previous.content } });
          toast('已撤销修改，并保留版本记录。'); await openEditor(id, true); loadDashboard();
        } catch (error) { toast(error.message, 'error'); }
      } } : null;
      toast(id ? (result.changed ? `已保存新版本 v${result.version}。` : '内容没有变化。') : '知识点已发布。', 'success', undo);
      if (id) await openEditor(id, true);
      else await openEditor(result.id);
      loadDashboard();
    } catch (error) {
      if (error.status === 409) showConflict(error);
      else toast(error.message, 'error');
    }
  }

  async function scheduleCurrent() {
    if (editorPublished && !scheduledId) { toast('已发布内容可保存新版本。', 'info'); return; }
    const local = $('#publish-at').value;
    if (!local || !Number.isFinite(new Date(local).getTime())) { toast('请选择发布时间。', 'error'); return; }
    window.clearTimeout(autosaveTimer); await pendingAutosave;
    const values = { ...draftValues(), publish_at: new Date(local).toISOString() };
    try {
      const saved = await api(scheduledId ? `/api/admin/scheduled/${scheduledId}` : '/api/admin/scheduled', {
        method: scheduledId ? 'PUT' : 'POST', body: values
      });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      toast('已设置定时发布。'); switchView('scheduled');
      return saved;
    } catch (error) { if (error.status === 409) showConflict(error); else toast(error.message, 'error'); }
  }

  async function uploadMedia(file) {
    if (!file) return;
    const kind = file.type.startsWith('image/') ? 'image' : 'video';
    const button = $(kind === 'image' ? '#add-image' : '#add-video');
    button.disabled = true;
    try {
      const data = await api('/api/admin/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const textarea = $('#editor-form').elements.content;
      const label = file.name.replace(/[\[\]\\]/g, '').slice(0, 80) || (kind === 'image' ? '图片' : '视频');
      const snippet = kind === 'image' ? `![${label}](${data.url})` : `[${label}](${data.url})`;
      textarea.setRangeText(`${textarea.value && !textarea.value.endsWith('\n') ? '\n' : ''}${snippet}\n`, textarea.selectionStart, textarea.selectionEnd, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true })); textarea.focus(); toast('媒体已插入。');
    } catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; }
  }

  async function loadVersions(id) {
    try {
      const versions = await api(`/api/admin/entries/${id}/versions`);
      const section = $('#version-card'); const list = $('#version-list');
      section.hidden = false; list.replaceChildren(); $('#version-compare').hidden = true;
      if (!versions.length) { list.append(element('p', 'muted-copy', '暂无历史版本。')); return; }
      const latest = versions[0].version_number;
      for (const version of versions) {
        const row = element('div', 'version-row');
        row.append(element('span', 'version-number', `v${version.version_number}`));
        row.append(element('span', 'version-time', formatTime(version.created_at)));
        row.append(element('span', 'version-title', `${version.change_type} · ${version.title || previewText(version.content).slice(0, 48) || '无标题'}`));
        const actions = element('div', 'version-actions');
        actions.append(actionButton('比较', () => compareVersions(id, version.version_number, latest), 'button button-secondary'));
        if (version.version_number !== latest) actions.append(actionButton('恢复', () => restoreVersion(id, version.id, version.version_number), 'button button-quiet'));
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
        const pre = element('pre', '', `${version.title ? `${version.title}\n\n` : ''}${version.content}`); pane.append(pre); container.append(pane);
      }
      if (!result.changed) toast('这两个版本内容相同。', 'info');
    } catch (error) { toast(error.message, 'error'); }
  }

  async function restoreVersion(id, versionId, versionNumber) {
    if (!window.confirm(`将知识点恢复为 v${versionNumber}？此操作会创建一个新版本。`)) return;
    try {
      const result = await api(`/api/admin/entries/${id}/versions/${versionId}/restore`, { method: 'POST', body: {} });
      toast(result.message || `已恢复为新版本 v${result.version}。`);
      await openEditor(id, true);
    } catch (error) { toast(error.message, 'error'); }
  }

  async function loadTrash() {
    try {
      const entries = await api('/api/admin/trash');
      const list = $('#trash-list'); const empty = $('#trash-empty');
      empty.hidden = entries.length > 0; list.replaceChildren();
      for (const entry of entries) {
        const row = element('article', 'entry-row'); row.append(element('time', 'entry-date', formatDate(entry.date)));
        const summary = element('div', 'entry-summary'); summary.append(element('h3', '', entry.title || '无标题知识点'));
        summary.append(element('p', '', previewText(entry.content))); row.append(summary);
        const actions = element('div', 'entry-actions');
        actions.append(actionButton('恢复', async () => {
          try { await api(`/api/admin/trash/${entry.id}/restore`, { method: 'POST', body: {} }); toast('知识点已恢复。'); loadTrash(); }
          catch (error) { toast(error.message, 'error'); }
        }));
        actions.append(actionButton('永久删除', async () => {
          if (!window.confirm('此操作将永久删除知识点和所有历史版本。')) return;
          if (!window.confirm('再次确认：永久删除后无法恢复，继续吗？')) return;
          try { await api(`/api/admin/trash/${entry.id}`, { method: 'DELETE', body: { confirm_permanent: true } }); toast('知识点已永久删除。'); loadTrash(); }
          catch (error) { toast(error.message, 'error'); }
        }, 'button button-danger'));
        row.append(actions); list.append(row);
      }
    } catch (error) { toast(error.message, 'error'); }
  }

  async function loadCalendar() {
    $('#calendar-month').textContent = calendarMonth;
    try {
      const data = await api(`/api/admin/calendar?month=${calendarMonth}`);
      renderCalendar(data.entries.concat(data.drafts));
    } catch (error) { toast(error.message, 'error'); }
  }

  function renderCalendar(entries) {
    const grid = $('#calendar-grid'); grid.replaceChildren();
    for (const name of ['日', '一', '二', '三', '四', '五', '六']) grid.append(element('div', 'calendar-cell calendar-weekday', name));
    const [year, month] = calendarMonth.split('-').map(Number);
    const first = new Date(year, month - 1, 1).getDay();
    const days = new Date(year, month, 0).getDate();
    const cellCount = Math.ceil((first + days) / 7) * 7;
    const byDate = new Map(entries.map(entry => [entry.date, entry]));
    for (let index = 0; index < cellCount; index++) {
      const cellDate = new Date(year, month - 1, index - first + 1);
      const cellYear = cellDate.getFullYear(); const cellMonth = cellDate.getMonth() + 1; const day = cellDate.getDate();
      const date = `${cellYear}-${String(cellMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const cell = element('div', 'calendar-cell');
      if (cellDate.getMonth() !== month - 1 || cellDate.getFullYear() !== year) cell.classList.add('is-other');
      cell.append(element('span', 'calendar-date', String(Number(date.slice(-2)))));
      const entry = byDate.get(date);
      if (entry) {
        const item = element('button', `calendar-entry${entry.status === 'draft' ? ' is-draft' : ''}`, entry.title || (entry.status === 'draft' ? '草稿' : '知识点'));
        item.type = 'button'; item.addEventListener('click', () => entry.status === 'draft' ? openDraft(date) : openEditor(entry.id)); cell.append(item);
      }
      grid.append(cell);
    }
  }

  async function loadSettings() {
    try {
      const [backups, status, logs] = await Promise.all([api('/api/admin/backups'), api('/api/admin/status'), api('/api/admin/logs')]);
      renderBackups(backups); renderStatus(status); renderLogs(logs);
    } catch (error) { toast(error.message, 'error'); }
  }

  function renderBackups(backups) {
    $('#backup-retention').textContent = String(backups.length ? Math.max(1, backups.length) : 20);
    const list = $('#backup-list'); list.replaceChildren();
    if (!backups.length) { list.append(element('p', 'muted-copy', '还没有数据库备份。')); return; }
    for (const backup of backups) {
      const row = element('div', 'backup-row'); const meta = element('div');
      meta.append(element('div', 'backup-name', backup.filename));
      meta.append(element('div', 'backup-sub', `${formatTime(backup.created_at)} · ${Math.ceil(backup.size / 1024)} KB`));
      const actions = element('div', 'backup-actions');
      const download = element('a', 'button button-secondary', '下载'); download.href = `/api/admin/backups/${encodeURIComponent(backup.filename)}/download`;
      const restore = actionButton('恢复', async () => {
        if (!window.confirm(`将数据库恢复到 ${formatTime(backup.created_at)} 的状态？恢复前会自动生成快照。`)) return;
        try { await api(`/api/admin/backups/${encodeURIComponent(backup.filename)}/restore`, { method: 'POST', body: { confirm: true } }); toast('备份已恢复。请重新载入管理页面。'); await loadSettings(); }
        catch (error) { toast(error.message, 'error'); }
      });
      actions.append(download, restore); row.append(meta, actions); list.append(row);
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
    for (const [label, value] of items) {
      const row = element('div'); row.append(element('dt', '', label), element('dd', '', value)); list.append(row);
    }
  }

  function renderLogs(logs) {
    const list = $('#log-list'); list.replaceChildren();
    if (!logs.length) { list.append(element('p', 'muted-copy', '还没有操作记录。')); return; }
    const names = { 'entry.publish': '发布知识点', 'entry.update': '编辑知识点', 'entry.trash': '移入回收站', 'entry.restore': '恢复知识点', 'entry.permanent_delete': '永久删除', 'draft.save': '保存草稿', 'draft.delete': '删除草稿', 'backup.create': '创建备份', 'backup.restore': '恢复备份', 'data.import': '导入数据', 'database.integrity_check': '完整性检查', 'version.restore': '恢复历史版本', 'migration.import': '旧版数据迁移' };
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
    const text = await file.text();
    const format = file.name.toLowerCase().endsWith('.txt') ? 'txt' : 'json';
    try {
      const report = await api('/api/admin/import', { method: 'POST', body: { format, text } });
      const conflictNote = report.conflicts?.length ? `其中 ${report.conflicts.length} 条日期冲突` : '';
      const errorNote = report.errors?.length ? `${report.errors.length} 条格式错误` : '';
      toast(`导入完成：${report.imported} 条新增，${report.skipped} 条跳过。${[conflictNote, errorNote].filter(Boolean).join('，')}`);
      if (report.conflicts?.length || report.errors?.length) console.info('ClassNote import report', report);
      await loadSettings();
    } catch (error) { toast(error.message, 'error'); }
    finally { $('#import-file').value = ''; }
  }

  async function integrityCheck() {
    try {
      const result = await api('/api/admin/integrity');
      const target = $('#integrity-result');
      if (result.integrity === 'ok' && result.foreign_key_violations === 0) {
        target.textContent = 'D1 consistency check: ok · foreign key violations: 0'; target.classList.remove('is-error'); target.classList.add('is-ok');
      } else {
        target.textContent = `检查发现问题：${result.integrity} · 外键冲突 ${result.foreign_key_violations}`; target.classList.remove('is-ok'); target.classList.add('is-error');
      }
    } catch (error) { toast(error.message, 'error'); }
  }

  function setTodayInQuickForm() {
    const date = $('#quick-form').elements.date;
    if (!date.value) date.value = localDate();
  }

  $$('.nav-item').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  $$('[data-go-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.goView)));
  $('#quick-create').addEventListener('click', () => { history.replaceState(null, '', '/admin.html'); openEditor(); });
  $('#quick-form').elements.date.value = localDate();
  $('#quick-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = { date: form.elements.date.value, title: form.elements.title.value, content: form.elements.content.value };
    try {
      const result = await api('/api/admin/entries', { method: 'POST', body: values });
      await api(`/api/admin/drafts/${values.date}`, { method: 'DELETE' }).catch(() => {});
      toast('知识点已发布。'); form.elements.title.value = ''; form.elements.content.value = ''; loadDashboard();
      return result;
    } catch (error) {
      if (error.status === 409) showConflict(error); else toast(error.message, 'error');
    }
  });
  $('[data-quick-draft]').addEventListener('click', () => {
    const form = $('#quick-form');
    saveDraft(form.elements.date.value, form.elements.title.value, form.elements.content.value);
  });

  $$('[data-library-mode]').forEach(button => button.addEventListener('click', () => {
    libraryMode = button.dataset.libraryMode;
    $$('[data-library-mode]').forEach(item => item.classList.toggle('is-active', item === button));
    $('#calendar-toggle').disabled = libraryMode === 'drafts';
    if (libraryMode === 'drafts') { $('#calendar-view').hidden = true; $('#entry-list').hidden = false; }
    loadLibrary();
  }));
  $('#library-search').addEventListener('input', () => { window.clearTimeout(searchTimer); searchTimer = window.setTimeout(loadLibrary, 260); });
  $('#filter-from').addEventListener('change', loadLibrary); $('#filter-to').addEventListener('change', loadLibrary);
  $('#calendar-toggle').addEventListener('click', () => {
    const view = $('#calendar-view'); view.hidden = !view.hidden;
    $('#entry-list').hidden = !view.hidden; $('#library-empty').hidden = true;
    $('#calendar-toggle').textContent = view.hidden ? '日历视图' : '列表视图';
    if (!view.hidden) loadCalendar(); else loadLibrary();
  });
  $('#calendar-prev').addEventListener('click', () => { const [y, m] = calendarMonth.split('-').map(Number); const date = new Date(y, m - 2, 1); calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar(); });
  $('#calendar-next').addEventListener('click', () => { const [y, m] = calendarMonth.split('-').map(Number); const date = new Date(y, m, 1); calendarMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; loadCalendar(); });

  $('#editor-form').elements.content.addEventListener('input', () => {
    updatePreview();
    if (editorPublished) return;
    $('#autosave-state').textContent = '正在保存草稿…';
    window.clearTimeout(autosaveTimer);
    const { date, title, content } = draftValues();
    autosaveTimer = window.setTimeout(() => { pendingAutosave = saveDraft(date, title, content, true); }, 850);
  });
  $('#editor-form').elements.title.addEventListener('input', () => {
    $('#editor-heading').textContent = $('#editor-form').elements.title.value || (editorPublished ? '无标题知识点' : '编写知识点');
    if (editorPublished) return;
    window.clearTimeout(autosaveTimer);
    const { date, title, content } = draftValues();
    autosaveTimer = window.setTimeout(() => { pendingAutosave = saveDraft(date, title, content, true); }, 850);
  });
  $('#editor-form').elements.date.addEventListener('change', () => {
    lastEditorDate = $('#editor-form').elements.date.value;
    if (!editorPublished) {
      const { date, title, content } = draftValues();
      window.clearTimeout(autosaveTimer); autosaveTimer = window.setTimeout(() => { pendingAutosave = saveDraft(date, title, content, true); }, 200);
    }
  });
  $('#save-draft').addEventListener('click', () => {
    if (editorPublished) { toast('正式知识点请使用“保存版本”。', 'info'); return; }
    const { date, title, content } = draftValues(); saveDraft(date, title, content);
  });
  $('#publish-entry').addEventListener('click', publishCurrent);
  $('#schedule-entry').addEventListener('click', scheduleCurrent);
  $('[data-new-schedule]').addEventListener('click', () => openEditor());
  $('#add-image').addEventListener('click', () => $('#image-file').click());
  $('#add-video').addEventListener('click', () => $('#video-file').click());
  $('#image-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $('#video-file').addEventListener('change', event => { uploadMedia(event.target.files?.[0]); event.target.value = ''; });
  $('#refresh-logs').addEventListener('click', async () => { try { renderLogs(await api('/api/admin/logs')); } catch (error) { toast(error.message, 'error'); } });
  $('#create-backup').addEventListener('click', async () => {
    const button = $('#create-backup'); button.disabled = true;
    try { await api('/api/admin/backups', { method: 'POST', body: {} }); toast('备份已创建。'); await loadSettings(); }
    catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#import-file').addEventListener('change', event => importFile(event.target.files?.[0]));
  $('#check-integrity').addEventListener('click', integrityCheck);

  async function init() {
    $('#header-date').textContent = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).format(new Date());
    try {
      const session = await api('/api/admin/session'); csrfToken = session.csrf_token;
      await loadDashboard();
      const params = new URLSearchParams(location.search);
      const edit = params.get('edit'); const date = params.get('date');
      if (edit) openEditor(edit, true);
      else if (date) openEditor();
    } catch (error) { toast(error.message || '工作台无法连接服务。', 'error'); }
  }
  init();
})();
