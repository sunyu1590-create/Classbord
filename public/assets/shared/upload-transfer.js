(() => {
  const token = new URLSearchParams(location.search).get('token') || '';
  const streamEl = document.getElementById('wx-stream');
  const remotePanel = document.getElementById('wx-remote-panel');
  const composerWrap = document.getElementById('wx-composer-wrap');
  const titleEl = document.getElementById('wx-class-title');
  const statusText = document.getElementById('wx-status-text');
  const dotEl = document.getElementById('wx-dot');
  const modePill = document.getElementById('wx-mode-pill');
  const presentBar = document.getElementById('wx-present-bar');
  const presentLabel = document.getElementById('wx-present-label');
  const closePresentBtn = document.getElementById('wx-close-present');
  const inputEl = document.getElementById('wx-input');
  const sendBtn = document.getElementById('wx-send-btn');
  const plusBtn = document.getElementById('wx-plus-btn');
  const drawerEl = document.getElementById('wx-drawer');
  const toastEl = document.getElementById('wx-toast');
  const tabBtns = Array.from(document.querySelectorAll('[data-tab]'));

  let items = [];
  let activePresentId = null;
  let lastSig = '';
  let toastTimer = null;
  let tokenValid = false;
  let currentTab = 'transfer';

  function ic(name, size = 18) {
    if (window.ClassNoteIcons) return window.ClassNoteIcons.svg(name, size);
    return '';
  }

  function hydrateStaticIcons() {
    const brandIcon = document.getElementById('wx-brand-icon');
    if (brandIcon) brandIcon.innerHTML = ic('send', 18);
    if (plusBtn) plusBtn.innerHTML = ic('plus', 20);
    if (sendBtn) sendBtn.innerHTML = `${ic('send', 15)}<span>发送</span>`;
    document.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.getAttribute('data-icon');
      const size = el.classList.contains('wx-remote-head-ic') ? 19 : (el.classList.contains('wx-tile-box') || el.classList.contains('wx-empty-ic') || el.classList.contains('wx-remote-ic') ? 22 : 16);
      el.innerHTML = ic(name, size);
    });
  }

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 2400);
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch { return ''; }
  }

  function switchTab(tab) {
    currentTab = tab === 'remote' ? 'remote' : 'transfer';
    tabBtns.forEach((btn) => {
      const active = btn.dataset.tab === currentTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    streamEl.hidden = currentTab !== 'transfer';
    composerWrap.hidden = currentTab !== 'transfer';
    remotePanel.hidden = currentTab !== 'remote';
    if (presentBar) presentBar.hidden = currentTab === 'remote';
  }

  function fileMetaByType(type) {
    if (type === 'word') return { icon: 'file-text', cls: 'is-word', label: 'Word 文档 · 内置查看器' };
    if (type === 'excel') return { icon: 'table', cls: 'is-excel', label: '电子表格 · 内置查看器' };
    if (type === 'ppt') return { icon: 'presentation', cls: 'is-ppt', label: '幻灯片 · 内置查看器' };
    if (type === 'pdf') return { icon: 'file-spreadsheet', cls: 'is-pdf', label: 'PDF 文档 · 在线预览' };
    return { icon: 'video', cls: 'is-video', label: '视频文件 · 在线播放' };
  }

  function renderStream(forceScroll = false) {
    const sig = JSON.stringify({ ids: items.map((i) => `${i.id}:${i.status}:${i.promoted_media_id}`), activePresentId });
    if (sig === lastSig && !forceScroll) return;
    const wasAtBottom = streamEl.scrollHeight - streamEl.scrollTop - streamEl.clientHeight < 80;
    lastSig = sig;

    const presenting = items.find((i) => i.id === activePresentId);
    const remoteStatus = document.getElementById('wx-remote-status');
    const remoteTitle = document.getElementById('wx-remote-status-title');
    const remoteSub = document.getElementById('wx-remote-status-sub');
    const remoteClose = document.getElementById('wx-remote-status-close');
    if (presenting) {
      presentLabel.textContent = `大屏展示中：${presenting.title || '文本消息'}`;
      presentBar.classList.add('is-show');
      if (remoteStatus) remoteStatus.classList.add('is-presenting');
      if (remoteTitle) remoteTitle.textContent = `正在投屏：${presenting.title || '文本消息'}`;
      if (remoteSub) remoteSub.textContent = '可直接点击下方按钮翻页、滚动或开启分屏白板';
      if (remoteClose) remoteClose.hidden = false;
    } else {
      presentBar.classList.remove('is-show');
      if (remoteStatus) remoteStatus.classList.remove('is-presenting');
      if (remoteTitle) remoteTitle.textContent = '大屏待机中 · 未打开课件';
      if (remoteSub) remoteSub.textContent = '在「文件传输」点任意课件即可一键投屏';
      if (remoteClose) remoteClose.hidden = true;
    }

    if (!items.length) {
      streamEl.innerHTML = `
        <div class="wx-empty">
          <div class="wx-empty-ic">${ic('upload', 24)}</div>
          <strong>课堂文件传输助手</strong>
          <span>发送文字、图片、Word、Excel、PPT、PDF 或视频，管理端与教室大屏实时同步，点击即可预览或投屏。</span>
        </div>`;
      return;
    }

    streamEl.innerHTML = items.map((item) => {
      const isMe = item.sender_role !== 'admin';
      const isPresenting = item.id === activePresentId;
      const bytesStr = window.ClassNoteViewer ? window.ClassNoteViewer.formatBytes(item.bytes) : '';
      let bodyHtml = '';
      if (item.item_type === 'text') {
        bodyHtml = `<div class="wx-bubble-text" data-open="${item.id}">${esc(item.text_content || item.title)}</div>`;
      } else if (item.item_type === 'image') {
        bodyHtml = `<div class="wx-bubble-image" data-open="${item.id}"><img src="${esc(item.file_url)}" alt="${esc(item.title)}" loading="lazy"></div>`;
      } else {
        const meta = fileMetaByType(item.item_type);
        bodyHtml = `
          <div class="wx-file-card" data-open="${item.id}">
            <div class="wx-file-main">
              <div class="wx-file-info">
                <div class="wx-file-name">${esc(item.title)}</div>
                <div class="wx-file-meta">${bytesStr}${item.status === 'pending' ? ' · 待审核' : ''}</div>
              </div>
              <div class="wx-file-icon ${meta.cls}">${ic(meta.icon, 20)}</div>
            </div>
            <div class="wx-file-foot">
              <span>${meta.label}</span>
              <span>点击打开</span>
            </div>
          </div>`;
      }

      return `
        <div class="wx-row ${isMe ? 'is-me' : 'is-other'}">
          <div class="wx-row-avatar ${isMe ? 'is-mobile' : 'is-admin'}" aria-hidden="true">${ic(isMe ? 'smartphone' : 'monitor', 16)}</div>
          <div class="wx-msg-col">
            <div class="wx-sender">${esc(item.sender_label || (isMe ? '手机扫码' : '电脑管理端'))} · ${formatTime(item.created_at)}</div>
            ${bodyHtml}
            <div class="wx-msg-ops">
              <button type="button" class="wx-op-btn" data-open="${item.id}">${ic('eye', 13)}<span>预览</span></button>
              ${item.status === 'approved' ? `<button type="button" class="wx-op-btn is-present ${isPresenting ? 'is-active' : ''}" data-present="${item.id}">${ic('cast', 13)}<span>${isPresenting ? '展示中' : '投屏'}</span></button>` : ''}
              <button type="button" class="wx-op-btn is-del" data-del="${item.id}">${ic('trash', 13)}<span>撤回</span></button>
            </div>
          </div>
        </div>`;
    }).join('');

    if (forceScroll || wasAtBottom) {
      streamEl.scrollTop = streamEl.scrollHeight;
    }
  }

  async function syncItems(forceScroll = false) {
    if (!token) {
      dotEl.classList.add('is-off');
      statusText.textContent = '缺少令牌，请重新扫描教室大屏或管理端二维码';
      return;
    }
    try {
      const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/items`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || '通道已失效');
      const data = body.data || body;
      tokenValid = true;
      dotEl.classList.remove('is-off');
      titleEl.textContent = `${data.class_name || 'ClassNote'} · 传输助手`;
      const remainMin = Math.max(1, Math.round((Date.parse(data.expires_at) - Date.now()) / 60000));
      statusText.textContent = `临时媒体库已连接 · 有效约 ${remainMin} 分钟`;
      modePill.textContent = data.require_approval ? '需管理端审核' : '免审核直传';
      modePill.classList.toggle('is-review', Boolean(data.require_approval));
      items = Array.isArray(data.items) ? data.items : [];
      activePresentId = data.active_present_item_id || null;
      renderStream(forceScroll);
    } catch (err) {
      tokenValid = false;
      dotEl.classList.add('is-off');
      statusText.textContent = err.message || '传输通道已过期';
    }
  }

  async function sendText() {
    const text = inputEl.value.trim();
    if (!text || !tokenValid) return;
    sendBtn.disabled = true;
    try {
      const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text_content: text })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || '发送失败');
      inputEl.value = '';
      inputEl.style.height = 'auto';
      await syncItems(true);
    } catch (err) {
      showToast(err.message || '发送失败');
    } finally {
      sendBtn.disabled = false;
    }
  }

  async function uploadFiles(fileList) {
    if (!tokenValid || !fileList || !fileList.length) return;
    const files = Array.from(fileList);
    drawerEl.classList.remove('is-open');
    plusBtn.classList.remove('is-open');
    plusBtn.setAttribute('aria-expanded', 'false');
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      showToast(`正在上传 (${i + 1}/${files.length})：${file.name}`);
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/send`, {
          method: 'POST',
          body: form
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.message || '上传失败');
      } catch (err) {
        showToast(`${file.name} 上传失败：${err.message}`);
      }
    }
    showToast('已发送到临时媒体库');
    await syncItems(true);
  }

  async function presentItem(id) {
    try {
      const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/items/${id}/present`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || '投屏失败');
      showToast('已在大屏全屏打开展示');
      await syncItems(false);
    } catch (err) {
      showToast(err.message || '投屏失败');
    }
  }

  async function closePresent() {
    try {
      await fetch(`/api/public/transfer/${encodeURIComponent(token)}/present/close`, { method: 'POST' });
      showToast('已关闭大屏展示');
      await syncItems(false);
    } catch {}
  }

  async function deleteItem(id) {
    try {
      const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/items/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('撤回失败');
      showToast('已撤回');
      await syncItems(false);
    } catch (err) {
      showToast(err.message || '撤回失败');
    }
  }

  async function sendRemoteCommand(command) {
    if (!tokenValid) {
      showToast('请先等待通道连接');
      return;
    }
    try {
      const res = await fetch(`/api/public/transfer/${encodeURIComponent(token)}/remote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command_type: command })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || '遥控指令发送失败');
      showToast('已发送遥控指令到教室大屏');
      if (command === 'close_present') await syncItems(false);
    } catch (err) {
      showToast(err.message || '遥控指令发送失败');
    }
  }

  hydrateStaticIcons();

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  sendBtn.addEventListener('click', sendText);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendText();
    }
  });
  inputEl.addEventListener('input', () => {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(112, inputEl.scrollHeight) + 'px';
  });
  plusBtn.addEventListener('click', () => {
    const open = drawerEl.classList.toggle('is-open');
    plusBtn.classList.toggle('is-open', open);
    plusBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  closePresentBtn.addEventListener('click', closePresent);
  document.getElementById('wx-remote-status-close')?.addEventListener('click', closePresent);

  drawerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick]');
    if (!btn) return;
    const inp = document.getElementById(`pick-${btn.dataset.pick}`);
    if (inp) { inp.value = ''; inp.click(); }
  });

  ['pick-image', 'pick-doc', 'pick-office', 'pick-video', 'pick-all'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', (e) => uploadFiles(e.target.files));
  });

  streamEl.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-del]');
    if (delBtn) { deleteItem(Number(delBtn.dataset.del)); return; }
    const presBtn = e.target.closest('[data-present]');
    if (presBtn) { presentItem(Number(presBtn.dataset.present)); return; }
    const openEl = e.target.closest('[data-open]');
    if (openEl) {
      const item = items.find((i) => i.id === Number(openEl.dataset.open));
      if (item && window.ClassNoteViewer) {
        window.ClassNoteViewer.open(item, {
          onPresent: item.status === 'approved' ? () => presentItem(item.id) : null
        });
      }
    }
  });

  remotePanel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remote]');
    if (!btn) return;
    sendRemoteCommand(btn.dataset.remote);
  });

  syncItems(true);
  setInterval(() => syncItems(false), 3500);
})();
