import { api } from './api.js';
import { button, esc, attr, listRow, emptyState, pageHeading, openModal } from './components.js';
import { renderQrSvg } from '../shared/qr-svg.js';
import { renderShareBundleModalHtml } from './v7-suite-views.js';

const list = rows => `<div class="list">${rows.join('')}</div>`;

function ic(name, size = 15) {
  return window.ClassNoteIcons ? window.ClassNoteIcons.svg(name, size) : '';
}

function daysUntil(dateStr) {
  const target = Date.parse(`${dateStr}T00:00:00`);
  if (!Number.isFinite(target)) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((target - today) / 86400000));
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch { return ''; }
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 1. 考试 / 自习专注模式管理
 */
export async function examsView() {
  const exams = await api('/api/admin/exams').catch(() => []);
  const active = exams.find(e => e.status === 'active') || null;
  const rows = exams.map(item => listRow({
    title: `${item.title}${item.subject ? ` · ${item.subject}` : ''}`,
    detail: `${item.start_time && item.end_time ? `${item.start_time} – ${item.end_time} · ` : ''}交卷前 ${item.reminder_minutes} 分钟提示 · ${item.lock_screen ? '锁屏防误触' : '不锁屏'}`,
    meta: item.status === 'active' ? '进行中' : item.status === 'ended' ? '已结束' : '待开启',
    actions: item.status === 'active'
      ? `${button('结束考试', 'exam-end', 'danger', '', `data-id="${attr(item.id)}"`)}`
      : `${button('开启专注', 'exam-start', 'primary', '', `data-id="${attr(item.id)}"`)}${button('删除', 'exam-delete', 'quiet', '', `data-id="${attr(item.id)}"`)}`
  }));

  return `<section class="cn-dc-stack">
    ${pageHeading('考试 / 自习专注模式', active ? `当前进行中：${active.title}` : '全屏极简校时，自动屏蔽弹窗与轮播', button('新建场次', 'exam-create', 'primary'))}
    ${active ? `<section class="surface" style="padding:16px;border-radius:16px;border:1px solid var(--cn-blue,#0878db)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <strong>正在执行：${esc(active.title)}</strong>
          <p class="helper-text" style="margin:4px 0 0">${esc(active.subject || '自习/考试')} · ${esc(active.start_time || '--:--')}–${esc(active.end_time || '--:--')} · ${active.lock_screen ? '大屏已锁定' : '未锁定'}</p>
        </div>
        ${button('立即结束并恢复大屏', 'exam-end', 'danger', '', `data-id="${attr(active.id)}"`)}
      </div>
    </section>` : ''}
    <section class="surface" style="padding:16px;border-radius:16px">
      <h3 style="margin:0 0 12px">考试与自习排期（${exams.length}）</h3>
      ${rows.length ? list(rows) : emptyState('暂无考试或自习场次', '点击右上角“新建场次”，一键下发全屏极简考试时钟与防干扰锁屏。', button('新建考试场次', 'exam-create', 'primary'))}
    </section>
  </section>`;
}

/**
 * 2. 班级日常看板管理（值日生轮换 / 重要倒数日 / 小组积分）
 */
export async function classBoardView() {
  const [duty, countdowns, points] = await Promise.all([
    api('/api/admin/duty').catch(() => []),
    api('/api/admin/countdowns').catch(() => []),
    api('/api/admin/points').catch(() => [])
  ]);

  return `<section class="cn-dc-stack">
    ${pageHeading('班级日常看板', '大屏实时同步今日值日、倒数日与小组积分榜')}

    <section class="surface" style="padding:16px;border-radius:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <h3 style="margin:0">值日生轮换（${duty.length} 组）</h3>
        <div style="display:flex;gap:8px">${button('轮换到下一组', 'duty-rotate', 'quiet')}${button('添加值日组', 'duty-create', 'primary')}</div>
      </div>
      ${duty.length ? list(duty.map(item => listRow({
        title: `${item.group_name}${item.is_active ? '（今日值日）' : ''}`,
        detail: `${(item.members || []).join('、') || '暂无成员'}${item.note ? ` · ${item.note}` : ''}`,
        meta: item.is_active ? '生效中' : '排班中',
        actions: button('删除', 'duty-delete', 'quiet', '', `data-id="${attr(item.id)}"`)
      }))) : '<p class="helper-text">暂无值日小组，点击“添加值日组”开始排班。</p>'}
    </section>

    <section class="surface" style="padding:16px;border-radius:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <h3 style="margin:0">重要日程倒数日（${countdowns.length}）</h3>
        ${button('添加倒数日', 'countdown-create', 'primary')}
      </div>
      ${countdowns.length ? list(countdowns.map(item => listRow({
        title: item.title,
        detail: `目标日期：${item.target_date}${item.pinned ? ' · 置顶' : ''}`,
        meta: `还有 ${daysUntil(item.target_date)} 天`,
        actions: button('删除', 'countdown-delete', 'quiet', '', `data-id="${attr(item.id)}"`)
      }))) : '<p class="helper-text">暂无重要倒数日（如期中考试、高考、运动会）。</p>'}
    </section>

    <section class="surface" style="padding:16px;border-radius:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <h3 style="margin:0">小组积分 / 表扬榜（${points.length} 组）</h3>
        ${button('新建积分小组', 'points-create', 'primary')}
      </div>
      ${points.length ? list(points.map(item => listRow({
        title: item.name,
        detail: `当前积分：${Number(item.score || 0)} 分`,
        actions: `${button('+1', 'points-adjust', 'quiet', '', `data-id="${attr(item.id)}" data-delta="1"`)}${button('+5', 'points-adjust', 'primary', '', `data-id="${attr(item.id)}" data-delta="5"`)}${button('-1', 'points-adjust', 'quiet', '', `data-id="${attr(item.id)}" data-delta="-1"`)}${button('删除', 'points-delete', 'quiet', '', `data-id="${attr(item.id)}"`)}`
      }))) : '<p class="helper-text">暂无积分小组，新建后支持手机端一键加减分并实时刷新大屏。</p>'}
    </section>
  </section>`;
}

/**
 * 3. 课堂文件传输助手 / 临时媒体库（v7 全面重构：Lucide 图标 + 弹窗二维码 + 全格式查看 + 归档/打包分享）
 */
let transferCache = null;
let transferPollTimer = null;
let transferSelectedId = null;
let transferFilter = 'all';
let transferDevices = [];
let transferSelectedDeviceId = '';

function normalizeTransferDevices(fleet) {
  const list = Array.isArray(fleet?.terminals) ? fleet.terminals : (Array.isArray(fleet?.devices) ? fleet.devices : []);
  return list
    .map((d) => ({
      id: String(d.device_id || d.id || ''),
      name: String(d.device_name || d.name || d.class_name || d.device_id || '未命名大屏'),
      online: Boolean(d.online || d.is_online || d.status === 'online')
    }))
    .filter((d) => d.id)
    .sort((a, b) => Number(b.online) - Number(a.online));
}

function getSelectedTransferDevice() {
  if (transferSelectedDeviceId) {
    const hit = transferDevices.find((d) => d.id === transferSelectedDeviceId);
    if (hit) return hit;
  }
  return transferDevices[0] || { id: '', name: '默认教室大屏', online: true };
}

export async function quickUploadView() {
  const [data, fleet] = await Promise.all([
    api('/api/admin/transfer/items').catch(() => ({
      config: { require_approval: false, retention_hours: 24, active_present_item_id: null },
      token_info: { token: '', upload_url: `${location.origin}/upload`, expires_at: '' },
      items: []
    })),
    api('/api/admin/devices/health').catch(() => ({ terminals: [], total: 0, online_count: 0 }))
  ]);
  transferCache = data;
  transferDevices = normalizeTransferDevices(fleet);
  if (!transferSelectedDeviceId || !transferDevices.some((d) => d.id === transferSelectedDeviceId)) {
    transferSelectedDeviceId = transferDevices[0]?.id || '';
  }
  const activeDev = getSelectedTransferDevice();
  const cfg = data.config || { require_approval: false, retention_hours: 24, active_present_item_id: null };
  const items = Array.isArray(data.items) ? data.items : [];
  if (!transferSelectedId || !items.some(i => i.id === transferSelectedId)) {
    transferSelectedId = items.length ? items[items.length - 1].id : null;
  }

  const deviceOptionsHtml = transferDevices.length
    ? transferDevices.map((d) => `<option value="${attr(d.id)}" ${d.id === transferSelectedDeviceId ? 'selected' : ''}>${esc(d.name)} · ${d.online ? '在线' : '离线'}</option>`).join('')
    : '<option value="">默认教室大屏</option>';

  return `<section class="cn-dc-stack cn-transfer-page" id="cn-transfer-root">
    <section class="surface cn-tf-topbar">
      <div class="cn-tf-topbar-left">
        <div class="cn-tf-device-pill" title="选择已连接的大屏直接传输文件">
          <span class="cn-tf-status-dot ${activeDev.online ? 'is-online' : 'is-idle'}" id="cn-transfer-device-dot"></span>
          <span class="cn-tf-device-ic">${ic('monitor', 15)}</span>
          <select id="cn-transfer-device-select" aria-label="选择目标大屏">${deviceOptionsHtml}</select>
          
        </div>
        <button type="button" class="cn-tf-presenting-pill" id="cn-transfer-close-present" ${cfg.active_present_item_id ? '' : 'hidden'}>
          ${ic('cast', 13)}<span>投屏中 · 点击结束</span>
        </button>
      </div>
      <div class="cn-tf-topbar-right">
        <button type="button" class="button button--primary cn-tf-qr-btn" id="cn-transfer-open-qr">${ic('qr-code', 15)}<span>扫码临时传</span></button>
        <button type="button" class="button cn-tf-more-btn" id="cn-transfer-settings-btn" aria-expanded="false" aria-label="更多传输设置">${ic('settings-2', 16)}</button>
      </div>

      <div class="cn-tf-settings-popover" id="cn-transfer-settings-popover" hidden>
        <div class="cn-tf-pop-row">
          <div class="cn-tf-pop-copy">
            <strong>免审核直传</strong>
            <span>扫码上传后直接可用与投屏</span>
          </div>
          <input type="checkbox" class="cn-tf-check" id="cn-transfer-auto-approve" ${cfg.require_approval ? '' : 'checked'}>
        </div>
        <div class="cn-tf-pop-row">
          <div class="cn-tf-pop-copy">
            <strong>临时保留时长</strong>
            <span>到期自动清理临时文件</span>
          </div>
          <select class="cn-tf-pop-select" id="cn-transfer-retention">
            <option value="6" ${cfg.retention_hours === 6 ? 'selected' : ''}>6 小时</option>
            <option value="24" ${cfg.retention_hours === 24 ? 'selected' : ''}>24 小时</option>
            <option value="72" ${cfg.retention_hours === 72 ? 'selected' : ''}>72 小时</option>
          </select>
        </div>
        <div class="cn-tf-pop-actions">
          <button type="button" class="button cn-tf-pop-btn" id="cn-transfer-create-bundle">${ic('share-2', 15)}<span>课后打包分享</span></button>
          <button type="button" class="button cn-tf-pop-btn is-danger" id="cn-transfer-clear">${ic('trash-2', 15)}<span>清空临时记录</span></button>
        </div>
      </div>
    </section>

    <section class="cn-transfer-workspace">
      <div class="cn-transfer-chat surface" id="cn-transfer-dropzone">
        <header class="cn-transfer-chat-head">
          <div class="cn-transfer-filters" id="cn-transfer-filters">
            <button type="button" class="cn-tf-pill is-active" data-filter="all">全部</button>
            <button type="button" class="cn-tf-pill" data-filter="text">文字</button>
            <button type="button" class="cn-tf-pill" data-filter="image">图片</button>
            <button type="button" class="cn-tf-pill" data-filter="word">Word</button>
            <button type="button" class="cn-tf-pill" data-filter="excel">Excel</button>
            <button type="button" class="cn-tf-pill" data-filter="ppt">PPT</button>
            <button type="button" class="cn-tf-pill" data-filter="pdf">PDF</button>
            <button type="button" class="cn-tf-pill" data-filter="video">视频</button>
          </div>
          <span class="cn-transfer-count" id="cn-transfer-count">${items.length} 条</span>
        </header>

        <div class="cn-transfer-stream" id="cn-transfer-stream"></div>

        <footer class="cn-transfer-composer">
          <div class="cn-transfer-quick-picks">
            <button type="button" class="cn-tf-pick-btn" data-pick-admin="image">${ic('image', 15)}<span>图片</span></button>
            <button type="button" class="cn-tf-pick-btn" data-pick-admin="doc">${ic('file-text', 15)}<span>Word/PDF</span></button>
            <button type="button" class="cn-tf-pick-btn" data-pick-admin="office">${ic('file-spreadsheet', 15)}<span>表格/PPT</span></button>
            <button type="button" class="cn-tf-pick-btn" data-pick-admin="video">${ic('film', 15)}<span>视频</span></button>
            <span class="cn-tf-pick-hint">支持拖拽或 Ctrl+V 粘贴截图</span>
          </div>
          <div class="cn-transfer-input-row">
            <textarea id="cn-transfer-text" rows="2" placeholder="输入文字或课堂通知，直接发送到当前大屏…"></textarea>
            <button type="button" class="button button--primary cn-tf-send-btn" id="cn-transfer-send-text">${ic('send', 15)}<span>发送</span></button>
          </div>
          <input id="cn-admin-pick-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden>
          <input id="cn-admin-pick-doc" type="file" accept=".docx,.doc,.pdf,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,text/plain" multiple hidden>
          <input id="cn-admin-pick-office" type="file" accept=".xlsx,.csv,.pptx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/csv" multiple hidden>
          <input id="cn-admin-pick-video" type="file" accept="video/mp4,video/webm,video/quicktime" hidden>
          <input id="cn-admin-pick-any" type="file" accept="image/*,video/*,.pdf,.docx,.doc,.xlsx,.csv,.pptx,.txt,.md" multiple hidden>
        </footer>
      </div>

      <div class="cn-transfer-preview surface" id="cn-transfer-preview"></div>
    </section>
  </section>`;
}

export function mountTransferWorkspace(route, { toast } = {}) {
  if (transferPollTimer) {
    window.clearInterval(transferPollTimer);
    transferPollTimer = null;
  }
  if (route !== 'quick-upload') return;
  const root = document.getElementById('cn-transfer-root');
  if (!root) return;

  const streamEl = document.getElementById('cn-transfer-stream');
  const previewEl = document.getElementById('cn-transfer-preview');
  const countEl = document.getElementById('cn-transfer-count');
  const closePresentBtn = document.getElementById('cn-transfer-close-present');
  const textInput = document.getElementById('cn-transfer-text');
  const sendTextBtn = document.getElementById('cn-transfer-send-text');
  const dropzone = document.getElementById('cn-transfer-dropzone');
  const deviceSelect = document.getElementById('cn-transfer-device-select');
  const deviceDot = document.getElementById('cn-transfer-device-dot');
  const settingsBtn = document.getElementById('cn-transfer-settings-btn');
  const settingsPopover = document.getElementById('cn-transfer-settings-popover');
  const notify = (msg, kind = 'info') => { if (typeof toast === 'function') toast(msg, kind); };

  function fileBadgeInfo(type) {
    if (type === 'word') return { icon: 'file-text', cls: 'is-word' };
    if (type === 'excel') return { icon: 'file-spreadsheet', cls: 'is-excel' };
    if (type === 'ppt') return { icon: 'presentation', cls: 'is-ppt' };
    if (type === 'pdf') return { icon: 'file-text', cls: 'is-pdf' };
    return { icon: 'film', cls: 'is-video' };
  }

  function closeSettingsPopover() {
    if (!settingsPopover || !settingsBtn) return;
    settingsPopover.hidden = true;
    settingsBtn.setAttribute('aria-expanded', 'false');
  }

  function renderPreview(item) {
    if (!previewEl || !window.ClassNoteViewer) return;
    const cfg = transferCache?.config || {};
    const targetName = getSelectedTransferDevice().name;
    window.ClassNoteViewer.renderInlinePreview(previewEl, item, {
      isPresenting: Boolean(item && cfg.active_present_item_id === item.id),
      onPresent: async (it) => {
        try {
          await api(`/api/admin/transfer/items/${it.id}/present`, {
            method: 'POST',
            body: transferSelectedDeviceId ? { device_id: transferSelectedDeviceId } : {}
          });
          notify(`已一键投屏到「${targetName}」。`, 'success');
          await refreshData(false);
        } catch (err) { notify(err.message, 'error'); }
      },
      onClosePresent: async () => {
        try {
          await api('/api/admin/transfer/present/close', { method: 'POST' });
          notify('已关闭大屏投屏预览。', 'success');
          await refreshData(false);
        } catch (err) { notify(err.message, 'error'); }
      },
      onWhiteboard: async (it) => {
        try {
          await api(`/api/admin/transfer/items/${it.id}/approve`, { method: 'POST', body: { send_to_whiteboard: true } });
          notify('已推送至大屏白板。', 'success');
          await refreshData(false);
        } catch (err) { notify(err.message, 'error'); }
      },
      onPromote: async (it) => {
        try {
          await api(`/api/admin/transfer/items/${it.id}/promote`, { method: 'POST' });
          notify('已转存至永久媒体库。', 'success');
          await refreshData(false);
        } catch (err) { notify(err.message, 'error'); }
      },
      onFullscreen: (it) => {
        window.ClassNoteViewer.openFullscreenViewer(it, {
          isPresenting: Boolean(cfg.active_present_item_id === it.id),
          onPresent: async (x) => {
            await api(`/api/admin/transfer/items/${x.id}/present`, {
              method: 'POST',
              body: transferSelectedDeviceId ? { device_id: transferSelectedDeviceId } : {}
            });
            notify(`已一键投屏到「${targetName}」。`, 'success');
            await refreshData(false);
          }
        });
      }
    });
  }

  function renderStream(scrollBottom = false) {
    if (!streamEl || !transferCache) return;
    const cfg = transferCache.config || {};
    const allItems = Array.isArray(transferCache.items) ? transferCache.items : [];
    const filtered = transferFilter === 'all' ? allItems : allItems.filter(i => i.item_type === transferFilter);
    if (countEl) countEl.textContent = `${filtered.length} 条`;
    if (closePresentBtn) closePresentBtn.hidden = !cfg.active_present_item_id;

    if (!filtered.length) {
      const targetName = getSelectedTransferDevice().name;
      streamEl.innerHTML = `<div class="cn-transfer-empty">
        <div class="cn-transfer-empty-ic">${ic('upload', 24)}</div>
        <strong>直接向「${esc(targetName)}」传文件</strong>
        <span>已连接大屏可直接发送文字、拖入或选择图片、Office 文档、PDF 与视频；未绑定手机点右上角「扫码临时传」即扫即用。</span>
        <button type="button" class="button button--primary cn-transfer-empty-btn" id="cn-transfer-empty-pick">${ic('plus', 15)}<span>选择文件发送</span></button>
      </div>`;
      document.getElementById('cn-transfer-empty-pick')?.addEventListener('click', () => {
        const inp = document.getElementById('cn-admin-pick-any');
        if (inp) { inp.value = ''; inp.click(); }
      });
      renderPreview(null);
      return;
    }

    streamEl.innerHTML = filtered.map(item => {
      const isAdmin = item.sender_role === 'admin';
      const isSelected = item.id === transferSelectedId;
      const isPresenting = cfg.active_present_item_id === item.id;
      let bubbleBody = '';
      if (item.item_type === 'text') {
        bubbleBody = `<div class="cn-wx-text">${esc(item.text_content || item.title)}</div>`;
      } else if (item.item_type === 'image') {
        bubbleBody = `<div class="cn-wx-img"><img src="${attr(item.file_url)}" alt="${attr(item.title)}" loading="lazy"></div>`;
      } else {
        const badge = fileBadgeInfo(item.item_type);
        bubbleBody = `<div class="cn-wx-file">
          <div class="cn-wx-file-info">
            <strong>${esc(item.title)}</strong>
            <small>${formatBytes(item.bytes)}${item.promoted_media_id ? ' · 已转存永久库' : ''}</small>
          </div>
          <span class="cn-wx-file-badge ${badge.cls}">${ic(badge.icon, 18)}</span>
        </div>`;
      }

      return `<article class="cn-wx-row ${isAdmin ? 'is-admin' : 'is-mobile'} ${isSelected ? 'is-selected' : ''}" data-item-id="${item.id}">
        <div class="cn-wx-avatar ${isAdmin ? 'is-admin' : 'is-mobile'}" aria-hidden="true">${ic(isAdmin ? 'monitor' : 'smartphone', 16)}</div>
        <div class="cn-wx-col">
          <div class="cn-wx-meta">${esc(item.sender_label)} · ${formatTime(item.created_at)}${isPresenting ? ' · <b class="cn-wx-live-tag">大屏展示中</b>' : ''}${item.status === 'pending' ? ' · <b class="cn-wx-pending-tag">待审核</b>' : ''}</div>
          <div class="cn-wx-bubble" data-select-item="${item.id}">${bubbleBody}</div>
          <div class="cn-wx-actions">
            <button type="button" class="cn-wx-chip is-primary" data-present-item="${item.id}">${ic('cast', 13)}<span>${isPresenting ? '展示中' : '投屏'}</span></button>
            <button type="button" class="cn-wx-chip" data-archive-item="${item.id}">${ic('bookmark', 13)}<span>归档</span></button>
            ${item.status === 'pending' ? `<button type="button" class="cn-wx-chip" data-approve-item="${item.id}">批准</button>` : ''}
            <button type="button" class="cn-wx-chip is-del" data-delete-item="${item.id}">${ic('trash-2', 13)}<span>删除</span></button>
          </div>
        </div>
      </article>`;
    }).join('');

    if (scrollBottom) streamEl.scrollTop = streamEl.scrollHeight;
    const selectedItem = filtered.find(i => i.id === transferSelectedId) || filtered[filtered.length - 1];
    if (selectedItem) {
      transferSelectedId = selectedItem.id;
      renderPreview(selectedItem);
    }
  }

  let lastSig = '';
  async function refreshData(scrollBottom = false) {
    try {
      const data = await api('/api/admin/transfer/items');
      const sig = JSON.stringify({
        ids: (data.items || []).map(i => `${i.id}:${i.status}:${i.promoted_media_id}`),
        present: data.config?.active_present_item_id,
        req: data.config?.require_approval
      });
      transferCache = data;
      if (sig !== lastSig || scrollBottom) {
        lastSig = sig;
        if (!transferSelectedId && data.items?.length) {
          transferSelectedId = data.items[data.items.length - 1].id;
        }
        renderStream(scrollBottom);
      }
    } catch {}
  }

  function showQrModal() {
    closeSettingsPopover();
    const uploadUrl = transferCache?.token_info?.upload_url || `${location.origin}/upload`;
    const targetName = getSelectedTransferDevice().name;
    openModal({
      title: '扫码临时传文件 / 遥控',
      body: `<div class="v7-qr-modal" id="v7-transfer-qr-modal">
        <div class="v7-qr-modal-svg" id="v7-transfer-qr-svg">${renderQrSvg(uploadUrl, 220)}</div>
        <h4>未绑定设备扫码直连「${esc(targetName)}」</h4>
        <p class="helper-text">无需登录账号、无需重新绑定设备。用微信或浏览器扫一扫即可临时发送文件、图片或切换「大屏遥控」翻页，用完即走。</p>
        <div class="form-actions" style="justify-content:center">
          <a class="button button--primary" id="v7-transfer-qr-open" href="${attr(uploadUrl)}" target="_blank" rel="noopener">打开临时传输页</a>
          <button type="button" class="button" id="v7-transfer-qr-copy" data-url="${attr(uploadUrl)}">复制链接</button>
          <button type="button" class="button button--quiet" id="v7-transfer-qr-refresh">刷新二维码</button>
        </div>
      </div>`
    });
    document.getElementById('v7-transfer-qr-copy')?.addEventListener('click', async (e) => {
      try {
        await navigator.clipboard.writeText(e.currentTarget.dataset.url || '');
        notify('临时传输链接已复制。', 'success');
      } catch { notify('请直接扫码或点击打开链接。', 'info'); }
    });
    document.getElementById('v7-transfer-qr-refresh')?.addEventListener('click', async () => {
      try {
        const tok = await api('/api/admin/transfer/token/refresh', { method: 'POST', body: { ttl_minutes: 120 } });
        if (tok?.upload_url) {
          if (transferCache) transferCache.token_info = tok;
          const svgBox = document.getElementById('v7-transfer-qr-svg');
          if (svgBox) svgBox.innerHTML = renderQrSvg(tok.upload_url, 220);
          const openA = document.getElementById('v7-transfer-qr-open');
          if (openA) openA.href = tok.upload_url;
          const copyBtn = document.getElementById('v7-transfer-qr-copy');
          if (copyBtn) copyBtn.dataset.url = tok.upload_url;
        }
        notify('临时二维码已刷新，旧链接已失效。', 'success');
      } catch (err) { notify(err.message, 'error'); }
    });
  }

  async function createShareBundle() {
    closeSettingsPopover();
    const allItems = Array.isArray(transferCache?.items) ? transferCache.items : [];
    if (!allItems.length) {
      notify('当前临时媒体库为空，请先上传或发送课堂资料。', 'info');
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const bundle = await api('/api/admin/transfer/bundles', {
        method: 'POST',
        body: {
          title: `${today} 课堂资料打包`,
          description: '本节课精选课件、习题与板书资料',
          item_ids: allItems.map(i => i.id),
          ttl_hours: 72
        }
      });
      const shareUrl = bundle.share_url || `${location.origin}/share?code=${encodeURIComponent(bundle.code)}`;
      openModal({
        title: '课后资料打包分享',
        body: renderShareBundleModalHtml({
          title: bundle.title,
          shareUrl,
          code: bundle.code,
          count: allItems.length
        })
      });
      document.querySelector('[data-copy-text]')?.addEventListener('click', async (e) => {
        try {
          await navigator.clipboard.writeText(e.currentTarget.dataset.copyText || '');
          notify('分享链接已复制。', 'success');
        } catch {}
      });
    } catch (err) {
      notify(err.message || '创建分享包失败', 'error');
    }
  }

  async function sendText() {
    const val = textInput?.value.trim() || '';
    if (!val) return;
    sendTextBtn.disabled = true;
    try {
      const payload = { text_content: val };
      if (transferSelectedDeviceId) payload.device_id = transferSelectedDeviceId;
      const created = await api('/api/admin/transfer/send', { method: 'POST', body: payload });
      textInput.value = '';
      transferSelectedId = created?.id || transferSelectedId;
      await refreshData(true);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      sendTextBtn.disabled = false;
    }
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    for (const file of files) {
      const form = new FormData();
      form.append('file', file);
      if (transferSelectedDeviceId) form.append('device_id', transferSelectedDeviceId);
      try {
        const created = await api('/api/admin/transfer/send', { method: 'POST', body: form });
        transferSelectedId = created?.id || transferSelectedId;
      } catch (err) {
        notify(`${file.name} 上传失败：${err.message}`, 'error');
      }
    }
    notify(`文件已发送至「${getSelectedTransferDevice().name}」。`, 'success');
    await refreshData(true);
  }

  deviceSelect?.addEventListener('change', (e) => {
    transferSelectedDeviceId = e.target.value || '';
    const activeDev = getSelectedTransferDevice();
    if (deviceDot) {
      deviceDot.classList.toggle('is-online', Boolean(activeDev.online));
      deviceDot.classList.toggle('is-idle', !activeDev.online);
    }
    notify(`已切换直传目标大屏：${activeDev.name}`, 'info');
    renderStream(false);
  });

  settingsBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!settingsPopover) return;
    const willOpen = settingsPopover.hidden;
    settingsPopover.hidden = !willOpen;
    settingsBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });

  document.addEventListener('click', (e) => {
    if (!settingsPopover || settingsPopover.hidden) return;
    if (e.target.closest('#cn-transfer-settings-popover') || e.target.closest('#cn-transfer-settings-btn')) return;
    closeSettingsPopover();
  });

  document.getElementById('cn-transfer-open-qr')?.addEventListener('click', showQrModal);
  document.getElementById('cn-transfer-create-bundle')?.addEventListener('click', createShareBundle);
  sendTextBtn?.addEventListener('click', sendText);
  textInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); }
  });

  root.querySelectorAll('[data-pick-admin]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(`cn-admin-pick-${btn.dataset.pickAdmin}`);
      if (inp) { inp.value = ''; inp.click(); }
    });
  });
  ['cn-admin-pick-image', 'cn-admin-pick-doc', 'cn-admin-pick-office', 'cn-admin-pick-video', 'cn-admin-pick-any'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', (e) => uploadFiles(e.target.files));
  });

  dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) uploadFiles(e.dataTransfer.files);
  });
  textInput?.addEventListener('paste', (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) { e.preventDefault(); uploadFiles(files); }
  });

  document.getElementById('cn-transfer-filters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    transferFilter = btn.dataset.filter;
    root.querySelectorAll('.cn-tf-pill').forEach(p => p.classList.toggle('is-active', p === btn));
    renderStream(false);
  });

  streamEl?.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-delete-item]');
    if (delBtn) {
      await api(`/api/admin/transfer/items/${delBtn.dataset.deleteItem}`, { method: 'DELETE' }).catch(err => notify(err.message, 'error'));
      notify('已删除记录。', 'success');
      await refreshData(false);
      return;
    }
    const presBtn = e.target.closest('[data-present-item]');
    if (presBtn) {
      const id = Number(presBtn.dataset.presentItem);
      transferSelectedId = id;
      await api(`/api/admin/transfer/items/${id}/present`, {
        method: 'POST',
        body: transferSelectedDeviceId ? { device_id: transferSelectedDeviceId } : {}
      }).catch(err => notify(err.message, 'error'));
      notify(`已一键投屏到「${getSelectedTransferDevice().name}」。`, 'success');
      await refreshData(false);
      return;
    }
    const archBtn = e.target.closest('[data-archive-item]');
    if (archBtn) {
      try {
        await api(`/api/admin/transfer/items/${archBtn.dataset.archiveItem}/archive-knowledge`, { method: 'POST', body: {} });
        notify('已一键归档到班级知识库。', 'success');
      } catch (err) { notify(err.message, 'error'); }
      return;
    }
    const appBtn = e.target.closest('[data-approve-item]');
    if (appBtn) {
      await api(`/api/admin/transfer/items/${appBtn.dataset.approveItem}/approve`, { method: 'POST', body: {} }).catch(err => notify(err.message, 'error'));
      notify('已批准上屏。', 'success');
      await refreshData(false);
      return;
    }
    const sel = e.target.closest('[data-select-item]');
    if (sel) {
      transferSelectedId = Number(sel.dataset.selectItem);
      renderStream(false);
    }
  });

  document.getElementById('cn-transfer-auto-approve')?.addEventListener('change', async (e) => {
    try {
      await api('/api/admin/transfer/config', { method: 'PUT', body: { require_approval: !e.target.checked } });
      notify(e.target.checked ? '已开启免审核直接可用。' : '已切换为需管理端审核上屏。', 'success');
      await refreshData(false);
    } catch (err) { notify(err.message, 'error'); }
  });

  document.getElementById('cn-transfer-retention')?.addEventListener('change', async (e) => {
    try {
      await api('/api/admin/transfer/config', { method: 'PUT', body: { retention_hours: Number(e.target.value) } });
      notify(`临时文件将在 ${e.target.value} 小时后自动清理。`, 'success');
    } catch (err) { notify(err.message, 'error'); }
  });

  closePresentBtn?.addEventListener('click', async () => {
    try {
      await api('/api/admin/transfer/present/close', { method: 'POST' });
      notify('已关闭大屏投屏预览。', 'success');
      await refreshData(false);
    } catch (err) { notify(err.message, 'error'); }
  });

  document.getElementById('cn-transfer-clear')?.addEventListener('click', async () => {
    closeSettingsPopover();
    try {
      await api('/api/admin/transfer/clear', { method: 'POST' });
      transferSelectedId = null;
      notify('临时媒体库已清空。', 'success');
      await refreshData(false);
    } catch (err) { notify(err.message, 'error'); }
  });

  renderStream(true);
  transferPollTimer = window.setInterval(() => {
    if (!document.getElementById('cn-transfer-root')) {
      window.clearInterval(transferPollTimer);
      transferPollTimer = null;
      return;
    }
    refreshData(false);
  }, 4000);
}

/**
 * 4. 多终端分组、健康度与批量控制面板
 */
export async function fleetHealthView() {
  const data = await api('/api/admin/devices/health').catch(() => ({ terminals: [], total: 0, online_count: 0 }));
  const terminals = data.terminals || [];

  return `<section class="cn-dc-stack">
    ${pageHeading('多终端健康与批量控制', `共 ${data.total} 台绑定终端 · ${data.online_count} 台在线`)}

    <section class="surface" style="padding:16px;border-radius:16px">
      <h3 style="margin:0 0 12px">批量下发操作</h3>
      <form id="fleet-batch-form" class="form-grid">
        <div class="field field--full">
          <span>选择目标终端</span>
          <div style="display:flex;flex-wrap:wrap;gap:10px;padding:8px 0">
            ${terminals.length ? terminals.map(t => `<label style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;border:1px solid var(--cn-line,rgba(128,128,128,0.25))"><input type="checkbox" name="terminal_ids" value="${attr(t.terminal_id)}" checked><span>${esc(t.terminal_name)}</span></label>`).join('') : '<span class="helper-text">当前班级暂无已绑定终端，请先在“终端管理”中配对。</span>'}
          </div>
        </div>
        <label class="field"><span>批量操作类型</span><select name="action">
          <option value="urgent_notice">批量发布紧急插播通知（自动恢复）</option>
          <option value="switch_system">批量切换显示系统</option>
          <option value="soft_reload">批量远程软重载刷新</option>
        </select></label>
        <label class="field"><span>目标系统（仅切换系统时生效）</span><select name="system_id">
          <option value="display-os">Display OS（新版大屏）</option>
          <option value="classic">Classic OS（经典大屏）</option>
        </select></label>
        <label class="field field--full"><span>紧急通知标题 / 内容（仅紧急通知时生效）</span><input name="notice_title" type="text" placeholder="例如：10 分钟后全体操场集合"></label>
        <div class="cn-sticky-save-bar field--full">
          <span class="helper-text">逐台记录回执状态</span>
          <button class="button button--primary" type="submit" ${terminals.length ? '' : 'disabled'}>执行批量下发</button>
        </div>
      </form>
    </section>

    <section class="surface" style="padding:16px;border-radius:16px">
      <h3 style="margin:0 0 12px">终端健康度与分组标签（${terminals.length}）</h3>
      ${terminals.length ? list(terminals.map(t => listRow({
        title: `${t.terminal_name} · ${t.active_system === 'display-os' ? 'Display OS' : 'Classic OS'}`,
        detail: `状态：${t.online ? '在线' : '离线'} · 分组标签：${(t.tags || []).join(' / ') || '未分组'} · 内存：${t.health?.memory_mb ?? '--'} MB · 网络：${t.health?.online === false ? '离线缓存' : '正常'}`,
        actions: button('编辑分组标签', 'fleet-edit-tags', 'quiet', '', `data-id="${attr(t.terminal_id)}" data-tags="${attr((t.tags || []).join(', '))}"`)
      }))) : '<p class="helper-text">暂无绑定终端。</p>'}
    </section>
  </section>`;
}
