(() => {
  const code = new URLSearchParams(location.search).get('code') || '';
  const brandIc = document.getElementById('sb-brand-ic');
  const classEl = document.getElementById('sb-class-name');
  const titleEl = document.getElementById('sb-title');
  const metaEl = document.getElementById('sb-meta');
  const descEl = document.getElementById('sb-desc');
  const listEl = document.getElementById('sb-list');

  let bundleItems = [];

  function ic(name, size = 18) {
    return window.ClassNoteIcons ? window.ClassNoteIcons.svg(name, size) : '';
  }

  function esc(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function iconByType(type) {
    if (type === 'word') return { icon: 'file-text', cls: 'is-word', label: 'Word 文档' };
    if (type === 'excel') return { icon: 'table', cls: 'is-excel', label: '电子表格' };
    if (type === 'ppt') return { icon: 'presentation', cls: 'is-ppt', label: '幻灯片' };
    if (type === 'pdf') return { icon: 'file-spreadsheet', cls: 'is-pdf', label: 'PDF 文档' };
    if (type === 'image') return { icon: 'image', cls: 'is-image', label: '图片' };
    if (type === 'video') return { icon: 'video', cls: 'is-video', label: '视频' };
    return { icon: 'file-text', cls: 'is-text', label: '文本' };
  }

  if (brandIc) brandIc.innerHTML = ic('share', 22);

  async function load() {
    if (!code) {
      titleEl.textContent = '无效的分享链接';
      listEl.innerHTML = '<div class="sb-empty">缺少资料包分享码，请重新扫描课堂二维码。</div>';
      return;
    }
    try {
      const res = await fetch(`/api/public/share/${encodeURIComponent(code)}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || '分享包不存在或已过期');
      const data = body.data || body;
      classEl.textContent = `${data.class_name || 'ClassNote'} · 课后资料包`;
      titleEl.textContent = data.title || '课堂资料打包分享';
      if (data.description) {
        descEl.textContent = data.description;
        descEl.hidden = false;
      }
      const items = Array.isArray(data.items) ? data.items : [];
      bundleItems = items;
      metaEl.innerHTML = `
        <span class="sb-chip">共 ${items.length} 份资料</span>
        <span class="sb-chip">分享码：${esc(data.code || code)}</span>
        ${data.expires_at ? `<span class="sb-chip">有效期至 ${esc(String(data.expires_at).slice(0, 16).replace('T', ' '))}</span>` : ''}
      `;

      if (!items.length) {
        listEl.innerHTML = '<div class="sb-empty">该资料包内暂无文件。</div>';
        return;
      }

      listEl.innerHTML = items.map((item) => {
        const meta = iconByType(item.item_type);
        const bytesStr = window.ClassNoteViewer ? window.ClassNoteViewer.formatBytes(item.bytes) : '';
        return `
          <article class="sb-item">
            <div class="sb-item-main">
              <div class="sb-item-ic ${meta.cls}">${ic(meta.icon, 20)}</div>
              <div class="sb-item-info">
                <div class="sb-item-title">${esc(item.title || '未命名资料')}</div>
                <div class="sb-item-sub">${meta.label}${bytesStr ? ` · ${bytesStr}` : ''}</div>
              </div>
            </div>
            <div class="sb-item-actions">
              <button type="button" class="sb-btn is-primary" data-preview="${item.id}">${ic('eye', 14)}<span>在线预览</span></button>
              ${item.file_url ? `<a class="sb-btn" href="${esc(item.file_url)}" download="${esc(item.title || 'file')}">${ic('download', 14)}<span>下载</span></a>` : ''}
            </div>
          </article>`;
      }).join('');
    } catch (err) {
      titleEl.textContent = '无法打开资料包';
      listEl.innerHTML = `<div class="sb-empty">${esc(err.message || '分享包已失效')}</div>`;
    }
  }

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preview]');
    if (!btn) return;
    const item = bundleItems.find((i) => i.id === Number(btn.dataset.preview));
    if (item && window.ClassNoteViewer) {
      window.ClassNoteViewer.open(item);
    }
  });

  load();
})();
