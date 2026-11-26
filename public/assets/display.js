(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const markdown = window.markdownit({ html: false, linkify: false, breaks: true, typographer: false });
  function renderMedia(container) {
    for (const link of container.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      if (!/^\/api\/media\/video\/[A-Za-z0-9_-]{20,80}$/.test(href || '')) continue;
      const video = document.createElement('video'); video.controls = true; video.preload = 'metadata'; video.src = href;
      video.setAttribute('aria-label', link.textContent || '视频'); link.replaceWith(video);
    }
    for (const image of container.querySelectorAll('img')) image.loading = 'lazy';
  }
  const defaultLinkOpen = markdown.renderer.rules.link_open || ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
  markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener noreferrer');
    return defaultLinkOpen(tokens, index, options, env, self);
  };

  const card = $('#note-card');
  const noteContent = $('#note-content');
  const historyList = $('#history-list');
  const historyEmpty = $('#history-empty');
  const syncState = $('#sync-state');
  const syncText = $('#sync-text');
  const footer = $('#display-footer');
  let entries = [];
  let selectedId = null;
  let followsLatest = true;
  let autoplayTimer = 0;
  let pollTimer = 0;
  let pollBusy = false;
  let footerSize = 13;

  const readSetting = (key, fallback) => {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  };
  const saveSetting = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const dateOnly = value => String(value || '').slice(0, 10);
  const formatDate = value => {
    const date = dateOnly(value);
    if (!date) return '';
    const [year, month, day] = date.split('-');
    return `${year}.${month}.${day}`;
  };
  const summaryText = content => {
    const temp = document.createElement('div');
    temp.innerHTML = markdown.render(String(content || ''));
    return (temp.textContent || '').replace(/\s+/g, ' ').trim();
  };
  const setSync = (message, error = false) => {
    syncText.textContent = message;
    syncState.classList.toggle('is-error', error);
  };

  function renderEntry(entry, animate = true) {
    if (!entry) {
      selectedId = null;
      noteContent.replaceChildren();
      const empty = document.createElement('div');
      empty.className = 'display-empty';
      const label = document.createElement('span'); label.className = 'eyebrow'; label.textContent = 'CLASSNOTE';
      const heading = document.createElement('h1'); heading.textContent = $('#display-mode').value === 'queue' ? '展示队列为空' : '今天还没有知识点';
      const body = document.createElement('p'); body.textContent = $('#display-mode').value === 'queue' ? '请在管理工作台添加知识点' : '已发布的内容会显示在这里';
      empty.append(label, heading, body); noteContent.append(empty);
      renderHistory();
      updateControls();
      return;
    }
    selectedId = entry.id;
    const apply = () => {
      const header = document.createElement('header'); header.className = 'note-header';
      const title = document.createElement('h1'); title.className = 'note-title';
      if (entry.title) title.textContent = entry.title;
      else { title.textContent = '知识点'; title.classList.add('is-untitled'); }
      header.append(title);

      const body = document.createElement('div'); body.className = 'note-markdown'; body.innerHTML = markdown.render(String(entry.content || '')); renderMedia(body);
      const footerLine = document.createElement('div'); footerLine.className = 'note-footer';
      const source = document.createElement('span'); source.className = 'source-name'; source.textContent = entry.source || 'Cici老师';
      const divider = document.createElement('span'); divider.className = 'meta-divider'; divider.textContent = '·';
      const updatedTime = new Date(entry.updated_at);
      const updated = document.createElement('span');
      updated.textContent = Number.isNaN(updatedTime.getTime()) ? '已发布' : `更新于 ${new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(updatedTime)}`;
      footerLine.append(source, divider, updated);
      noteContent.replaceChildren(header, body, footerLine);
      renderHistory();
      updateControls();
    };
    if (!animate) { apply(); return; }
    card.classList.add('is-switching');
    window.setTimeout(() => {
      apply();
      requestAnimationFrame(() => card.classList.remove('is-switching'));
    }, 120);
  }

  function renderHistory() {
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = `history-item${entry.id === selectedId ? ' is-selected' : ''}`;
      button.setAttribute('role', 'option'); button.setAttribute('aria-selected', entry.id === selectedId ? 'true' : 'false');
      const date = document.createElement('span'); date.className = 'history-date'; date.textContent = formatDate(entry.date);
      const summary = document.createElement('p'); summary.className = 'history-summary'; summary.textContent = summaryText(entry.content);
      button.append(date);
      if (entry.title) { const title = document.createElement('span'); title.className = 'history-title'; title.textContent = entry.title; button.append(title); }
      button.append(summary);
      button.addEventListener('click', () => {
        followsLatest = entries[0]?.id === entry.id;
        renderEntry(entry);
      });
      fragment.append(button);
    }
    historyList.replaceChildren(fragment);
    $('#history-count').textContent = String(entries.length);
    historyEmpty.hidden = entries.length > 0;
    historyList.hidden = entries.length === 0;
  }

  function selectedIndex() { return entries.findIndex(entry => entry.id === selectedId); }
  function updateControls() {
    const index = selectedIndex();
    $('#prev-button').disabled = entries.length < 2 || index < 0 || index >= entries.length - 1;
    $('#next-button').disabled = entries.length < 2 || index <= 0;
    $('#today-button').disabled = entries.length === 0 || followsLatest && index === 0;
    const progress = $('#queue-progress');
    progress.hidden = $('#display-mode').value !== 'queue' || index < 0;
    progress.textContent = index < 0 ? '' : `${index + 1} / ${entries.length}`;
  }

  async function refresh() {
    if (pollBusy) return;
    pollBusy = true;
    const requestedMode = $('#display-mode').value;
    try {
      const response = await fetch(requestedMode === 'queue' ? '/api/queue' : '/api/knowledge', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) throw new Error(result.message || '同步失败');
      if (requestedMode !== $('#display-mode').value) return;
      const previousHead = entries[0];
      const oldSelected = selectedId;
      entries = result.data;
      if (!entries.length) {
        renderEntry(null, false);
        setSync('已同步');
      } else {
        const selected = entries.find(entry => entry.id === oldSelected);
        if (followsLatest || !selected) {
          followsLatest = true;
          renderEntry(entries[0], oldSelected !== entries[0].id && oldSelected !== null);
        } else {
          renderHistory();
          updateControls();
        }
        const changed = previousHead && (previousHead.id !== entries[0].id || previousHead.updated_at !== entries[0].updated_at);
        if (changed) {
          card.classList.add('is-new-data');
          window.setTimeout(() => card.classList.remove('is-new-data'), 700);
        }
        setSync('已同步');
      }
    } catch {
      setSync('同步失败，保留当前内容', true);
    } finally {
      pollBusy = false;
      window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(refresh, requestedMode !== $('#display-mode').value ? 0 : 5000);
    }
  }

  function goToday() {
    if (!entries.length) return;
    followsLatest = true;
    renderEntry(entries[0]);
  }
  function move(direction) {
    const index = selectedIndex();
    if (index < 0) return;
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= entries.length) return;
    followsLatest = nextIndex === 0;
    renderEntry(entries[nextIndex]);
  }
  function startAutoplay() {
    window.clearInterval(autoplayTimer);
    if (!$('#autoplay-toggle').checked || entries.length < 2) return;
    const ms = Number($('#interval-select').value) * 1000;
    autoplayTimer = window.setInterval(() => {
      const index = selectedIndex();
      if (index < 0 || index === entries.length - 1) goToday();
      else move(1);
    }, ms);
  }
  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch { setSync('全屏不可用', true); }
  }
  function setFooterSize(value) {
    footerSize = Math.max(10, Math.min(24, value));
    footer.style.setProperty('--footer-font-size', `${footerSize}px`);
    saveSetting('classnote.footerFontSize', String(footerSize));
  }
  function clockTick() {
    const now = new Date();
    $('#clock-date').textContent = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).replaceAll('/', '.');
    $('#clock-weekday').textContent = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now);
    $('#clock-time').textContent = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now);
  }

  $('#today-button').addEventListener('click', goToday);
  $('#prev-button').addEventListener('click', () => move(1));
  $('#next-button').addEventListener('click', () => move(-1));
  $('#display-mode').addEventListener('change', () => { followsLatest = true; selectedId = null; refresh(); });
  $('#autoplay-toggle').addEventListener('change', startAutoplay);
  $('#interval-select').addEventListener('change', startAutoplay);
  $('#fullscreen-button').addEventListener('click', toggleFullscreen);
  $('#font-down').addEventListener('click', () => setFooterSize(footerSize - 1));
  $('#font-up').addEventListener('click', () => setFooterSize(footerSize + 1));
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); move(-1); }
    else if (event.key === 'Home') { event.preventDefault(); goToday(); }
    else if (event.code === 'Space') { event.preventDefault(); $('#autoplay-toggle').click(); }
    else if (event.key.toLowerCase() === 'f') { event.preventDefault(); toggleFullscreen(); }
  });

  const savedInterval = readSetting('classnote.autoplayInterval', '8');
  if ([...$('#interval-select').options].some(option => option.value === savedInterval)) $('#interval-select').value = savedInterval;
  $('#interval-select').addEventListener('change', () => saveSetting('classnote.autoplayInterval', $('#interval-select').value));
  $('#autoplay-toggle').checked = readSetting('classnote.autoplay', 'false') === 'true';
  $('#autoplay-toggle').addEventListener('change', () => { saveSetting('classnote.autoplay', String($('#autoplay-toggle').checked)); startAutoplay(); });
  setFooterSize(Number.parseInt(readSetting('classnote.footerFontSize', '13'), 10) || 13);
  clockTick(); window.setInterval(clockTick, 1000);
  refresh();
})();
