import { api } from './api.js';
import { state } from './state.js';
import { icon } from './icons.js';
import { button, esc, attr, listRow, emptyState, pageHeading } from './components.js';
import {
  DISPLAY_MODULES,
  DISPLAY_OS_APP_IDS,
  DISPLAY_OS_APP_META,
  SETTINGS_CATEGORIES,
  formatCommandLifecycle,
  searchSettingsFeatures
} from '../shared/display-feature-registry.js';

const option = (value, label, current = '') =>
  `<option value="${attr(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
const list = rows => `<div class="list">${rows.join('')}</div>`;

function statusLabel(value) {
  return ({
    online: '在线', offline: '离线', stale: '心跳超时', unknown: '状态未知',
    standard: '知识展示', immersive: '沉浸式', information: '综合信息',
    desktop_clock: '桌面时钟', media: '媒体展示', whiteboard: '电子白板',
    dark: '深色', light: '浅色', system: '跟随系统', adaptive: '自适应', cinematic: '电影级', balanced: '均衡', performance: '性能优先', off: '关闭'
  })[value] || String(value || '未设置');
}

function systemName(id) {
  return id === 'display-os' ? 'Display OS（现代）' : 'Classic OS（经典）';
}

function appName(id) {
  return DISPLAY_OS_APP_META[id]?.label || id || '桌面启动器';
}

async function loadDisplayContext() {
  const [saved, devices, status, osSystem] = await Promise.all([
    api('/api/admin/display/settings'),
    api('/api/admin/devices'),
    api('/api/admin/display/status').catch(() => null),
    api('/api/admin/display-os/system').catch(() => ({
      active_system: 'classic', desired_system: 'classic', system_revision: 0, status: 'unselected', last_error: '', online: false
    }))
  ]);
  const displayOsActive = osSystem.active_system === 'display-os' || osSystem.desired_system === 'display-os';
  const [osConfig, osApps, wallpapers] = await Promise.all([
    api('/api/admin/display-os/config').catch(() => ({ system: 'display-os', settings: {}, revision: 0, config_revision: 0 })),
    displayOsActive
      ? api('/api/admin/display-os/apps').catch(() => ({ apps: [], runtime: null, terminal: { online: false } }))
      : Promise.resolve({ apps: [], runtime: null, terminal: { online: false } }),
    api('/api/admin/desktop-clock/wallpapers').catch(() => [])
  ]);

  state.data.set('display-os-system', osSystem);
  state.data.set('display-os-config', osConfig);
  state.data.set('display-settings', saved?.settings || saved || {});
  state.data.set('display-settings-envelope', saved);
  state.data.set('display-os-apps', osApps);
  const selected = devices.find(d => d.terminal_id === state.targetId) || null;
  const online = Boolean(selected && (selected.online_state === 'online' || osSystem.online === true));
  return { saved, devices, selected, status, osSystem, osConfig, osApps, wallpapers, displayOsActive, online };
}

/**
 * 1. Refactored Display Control Homepage (展示控制首页)
 * - Compact terminal connection summary
 * - Dual-mode Screen Viewer: 配置渲染 (default) | 最近画面 (NO Live Stream)
 * - App Task Center (2-col mobile, 3-4 col desktop) for all 8 real apps
 * - Terminal Management & Business Entries (no duplicate whiteboard/timer cards)
 */
export async function displayHomeView() {
  const ctx = await loadDisplayContext();
  const { saved, selected, status, osSystem, osApps, displayOsActive, online } = ctx;
  const settings = saved.settings || {};
  const previewQuery = new URLSearchParams({
    preview: '1', class_id: state.classId || 'default',
    ...(state.targetId ? { terminal_id: state.targetId } : {})
  }).toString();
  const [rw, rh] = String(selected?.terminal?.resolution || '1920x1080').split(/[x×:]/).map(Number);
  const screenW = rw > 0 ? rw : 1920;
  const screenH = rh > 0 ? rh : 1080;
  const screenRatio = `${screenW} / ${screenH}`;

  // Dual-mode only: 'config' (default) or 'last' (Last Frame)
  const storedSource = state.data.get('display-preview-mode');
  const activeSource = storedSource === 'last' ? 'last' : 'config';
  state.data.set('display-preview-mode', activeSource);

  const currentAppId = displayOsActive ? (osApps.current_app || osSystem.current_app || 'home') : (settings.mode || 'standard');
  const lastSeenText = selected?.last_seen ? new Date(selected.last_seen).toLocaleString('zh-CN') : '尚未上报';
  const onlineBadge = !selected
    ? '<span class="cn-status-pill cn-status-pill--offline">未选择终端</span>'
    : online
      ? '<span class="cn-status-pill cn-status-pill--online">在线</span>'
      : '<span class="cn-status-pill cn-status-pill--offline">离线</span>';

  const command = status?.pending_command || status?.latest_command || null;
  const cmdLifecycle = formatCommandLifecycle(command);
  const previewRoute = osSystem.active_system === 'display-os' ? '/display-os.html' : '/display.html';

  const viewerBody = activeSource === 'config'
    ? `<div class="display-preview-frame-wrap" style="--screen-ratio:${attr(screenRatio)}"><iframe class="display-preview-frame" data-screen-width="${screenW}" data-screen-height="${screenH}" src="${previewRoute}?${attr(previewQuery)}" title="配置渲染预览" loading="lazy"></iframe></div>
       <div class="cn-screen-meta-bar"><span>配置渲染 · ${esc(systemName(osSystem.active_system))} · 独立隔离预览（无副作用）</span><span>${screenW}×${screenH}</span></div>`
    : `<div class="cn-screen-stage" style="--screen-ratio:${attr(screenRatio)}" data-live-frame data-empty="true">
         <img data-live-frame-image alt="终端最近回传画面" hidden>
         <div class="cn-screen-stage-empty" data-display-frame-status>${!selected ? '请先选择一个目标终端。' : '正在读取最近一次成功回传画面…'}</div>
       </div>
       <div class="cn-screen-meta-bar">
         <span data-frame-source-meta>最近画面 · 仅显示终端本地授权采集的最后一张有效帧</span>
         <span data-frame-freshness-meta>${online ? '非实时流' : `离线 · 最后心跳 ${esc(lastSeenText)}`}</span>
       </div>`;

  const taskApps = [
    { id: 'knowledge', classicMode: 'standard', label: '知识展示', icon: 'book', summary: '切换记录与翻页' },
    { id: 'information', classicMode: 'information', label: '综合信息', icon: 'layers', summary: '多模块教学总览' },
    { id: 'courses', classicMode: 'information', label: '课程与事件', icon: 'calendar', summary: '课表视图与计时' },
    { id: 'clock', classicMode: 'desktop_clock', label: '桌面时钟', icon: 'clock', summary: '样式与壁纸表盘' },
    { id: 'whiteboard', classicMode: 'whiteboard', label: '电子白板', icon: 'board', summary: '独立沉浸教学画板' },
    { id: 'media', classicMode: 'media', label: '媒体库', icon: 'image', summary: '四视图展示与轮播' },
    { id: 'timer', classicMode: 'countdown', label: '课堂计时', icon: 'clock', summary: '开始、暂停与重置' },
    { id: 'announcements', classicMode: 'information', label: '班级公告', icon: 'bell', summary: '横幅与全屏通知' }
  ];

  const taskCardsHtml = taskApps.map(app => {
    const isActive = displayOsActive ? currentAppId === app.id : settings.mode === app.classicMode && (app.id !== 'courses' && app.id !== 'announcements');
    return `<button type="button" class="cn-app-task-card" data-go="display-app-panel?app=${attr(app.id)}" data-active="${isActive}">
      <div class="cn-app-task-head">
        <span class="cn-app-task-icon">${icon(app.icon)}</span>
        <span class="cn-app-task-state">${isActive ? (online ? '大屏展示中' : '上次确认') : '进入控制'}</span>
      </div>
      <strong class="cn-app-task-title">${esc(app.label)}</strong>
      <small class="cn-app-task-summary">${esc(app.summary)}</small>
    </button>`;
  }).join('');

  return `<section class="cn-dc-stack">
    ${pageHeading('展示控制', selected ? `${selected.terminal_name} · ${systemName(osSystem.active_system)}` : '请选择目标教室终端', button('选择终端', 'choose-target', '', 'device'))}

    <section class="cn-terminal-compact" aria-label="终端状态摘要">
      <div class="cn-terminal-compact__row">
        <strong>${esc(selected?.terminal_name || '班级默认')}</strong>
        ${onlineBadge}
      </div>
      <div class="cn-terminal-compact__meta">
        <span>${esc(systemName(osSystem.active_system))}</span>
        <span>当前：${esc(displayOsActive ? appName(currentAppId) : statusLabel(currentAppId))}</span>
        <span>心跳：${esc(lastSeenText)}</span>
      </div>
    </section>

    <section class="cn-screen-viewer" aria-label="双模式画面查看器">
      <div class="cn-screen-viewer-head">
        <div class="display-preview-modes" role="tablist" aria-label="画面模式">
          <button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="config" aria-selected="${activeSource === 'config'}">配置渲染</button>
          <button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="last" aria-selected="${activeSource === 'last'}">最近画面</button>
        </div>
        <div class="cn-screen-viewer-tools">
          <button type="button" class="icon-button" data-action="refresh-display" aria-label="刷新画面" title="刷新画面">${icon('refresh')}</button>
          <button type="button" class="icon-button" data-action="frame-fullscreen" aria-label="全屏查看画面" title="全屏查看">${icon('fullscreen')}</button>
        </div>
      </div>
      ${viewerBody}
    </section>

    <section aria-label="应用任务中心">
      <div class="cn-section-label"><h2>应用任务中心</h2><span>点击进入对应应用控制面板</span></div>
      <div class="cn-app-task-grid">${taskCardsHtml}</div>
    </section>

    <section aria-label="终端管理入口">
      <div class="cn-settings-group-list">
        <button type="button" class="cn-settings-row" data-go="display-settings">
          <div class="cn-settings-row-main">${icon('settings')}<div class="cn-settings-row-copy"><strong>终端设置</strong><small>外观、导航、展示模块与回传配置</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        ${displayOsActive ? `<button type="button" class="cn-settings-row" data-go="display-desktop-editor">
          <div class="cn-settings-row-main">${icon('grid')}<div class="cn-settings-row-copy"><strong>桌面与 Dock 编排</strong><small>可视化排序与壁纸设置</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>` : ''}
        <button type="button" class="cn-settings-row" data-action="open-temp-interrupt">
          <div class="cn-settings-row-main">${icon('bell')}<div class="cn-settings-row-copy"><strong>临时插播（结束后自动恢复）</strong><small>紧急通知或临时讨论倒计时，结束自动回到原界面</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="exams">
          <div class="cn-settings-row-main">${icon('clock')}<div class="cn-settings-row-copy"><strong>考试 / 自习专注模式</strong><small>全屏极简校时、15 分钟交卷提示与防误触锁屏</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="class-board">
          <div class="cn-settings-row-main">${icon('users')}<div class="cn-settings-row-copy"><strong>班级日常看板（值日 / 倒数日 / 积分）</strong><small>管理今日值日轮换、重要倒数日与小组积分榜</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="quick-upload">
          <div class="cn-settings-row-main">${icon('image')}<div class="cn-settings-row-copy"><strong>扫码传图 / 讲题上墙</strong><small>手机拍照秒传大屏，支持一键导入电子白板批注</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="fleet-health">
          <div class="cn-settings-row-main">${icon('device')}<div class="cn-settings-row-copy"><strong>多终端健康与批量控制</strong><small>分组标签、批量切换系统/插播与健康度监控</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="queue">
          <div class="cn-settings-row-main">${icon('play')}<div class="cn-settings-row-copy"><strong>展示队列</strong><small>管理知识点与媒体播放队列</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="display-settings-group?group=advanced">
          <div class="cn-settings-row-main">${icon('layers')}<div class="cn-settings-row-copy"><strong>自动化与配置快照</strong><small>跨终端规则摘要与快照迁移</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="display-settings-group?group=sync">
          <div class="cn-settings-row-main">${icon('checkCircle')}<div class="cn-settings-row-copy"><strong>终端回执与连接诊断</strong><small>${esc(cmdLifecycle.label)}</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
      </div>
    </section>
  </section>`;
}

/**
 * 1b. App Task Control Panel (应用任务控制面板)
 */
export async function displayAppPanelView(params = {}) {
  const appId = String(params.app || 'knowledge');
  const ctx = await loadDisplayContext();
  const { selected, osSystem, displayOsActive, online } = ctx;
  const label = appName(appId);
  const classicModeMap = { knowledge: 'standard', information: 'information', courses: 'information', clock: 'desktop_clock', whiteboard: 'whiteboard', media: 'media', timer: 'countdown', announcements: 'information' };
  const moduleSettingsRoute = ['clock', 'whiteboard', 'timers', 'announcements'].includes(appId)
    ? (appId === 'timer' ? 'timers' : appId)
    : `display-module-settings?module=${appId === 'information' ? 'overview' : appId}`;

  let controlsHtml = '';
  if (appId === 'knowledge') {
    controlsHtml = `<div class="form-actions">
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="knowledge" data-operation="previous" ${online && displayOsActive ? '' : 'disabled'}>上一条知识点</button>
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="knowledge" data-operation="next" ${online && displayOsActive ? '' : 'disabled'}>下一条知识点</button>
      <button type="button" class="button button--quiet" data-go="knowledge">前往知识库</button>
    </div>`;
  } else if (appId === 'media') {
    controlsHtml = `<div class="form-actions">
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="media" data-operation="previous" ${online && displayOsActive ? '' : 'disabled'}>上一项媒体</button>
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="media" data-operation="next" ${online && displayOsActive ? '' : 'disabled'}>下一项媒体</button>
      <button type="button" class="button button--quiet" data-go="media">管理媒体库</button>
    </div>`;
  } else if (appId === 'timer') {
    controlsHtml = `<div class="form-actions">
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="start" ${online && displayOsActive ? '' : 'disabled'}>开始</button>
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="pause" ${online && displayOsActive ? '' : 'disabled'}>暂停</button>
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="timer" data-operation="reset" ${online && displayOsActive ? '' : 'disabled'}>重置</button>
      <button type="button" class="button button--quiet" data-go="timers">计时设置</button>
    </div>`;
  } else if (appId === 'whiteboard') {
    controlsHtml = `<div class="form-actions"><button type="button" class="button button--primary" data-go="whiteboard">打开远程协同白板</button></div>`;
  } else if (appId === 'courses') {
    controlsHtml = `<div class="form-actions">
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="courses" data-operation="set-view" data-value="today" ${online && displayOsActive ? '' : 'disabled'}>今日视图</button>
      <button type="button" class="button" data-action="display-os-app-control" data-app-id="courses" data-operation="set-view" data-value="week" ${online && displayOsActive ? '' : 'disabled'}>完整周</button>
      <button type="button" class="button button--quiet" data-go="courses">编辑课程表</button>
    </div>`;
  } else {
    controlsHtml = `<div class="form-actions"><button type="button" class="button button--quiet" data-go="${attr(moduleSettingsRoute)}">打开模块管理</button></div>`;
  }

  return `<section class="cn-dc-stack">
    ${pageHeading(label, `${selected?.terminal_name || '未选择终端'} · ${online ? '在线' : '离线（无法即时执行）'}`)}
    <section class="surface" style="padding:16px;border-radius:14px;display:grid;gap:14px">
      <div class="cn-terminal-compact__row">
        <strong>切换大屏至「${esc(label)}」</strong>
        ${online ? '<span class="cn-status-pill cn-status-pill--online">可立即下发</span>' : '<span class="cn-status-pill cn-status-pill--offline">终端离线</span>'}
      </div>
      <div class="form-actions">
        ${displayOsActive
          ? `<button type="button" class="button button--primary" data-action="open-display-os-app" data-app-id="${attr(appId)}" ${online ? '' : 'disabled'}>切换到大屏显示</button>`
          : `<button type="button" class="button button--primary" data-action="set-mode" data-value="${attr(classicModeMap[appId] || 'standard')}" ${selected ? '' : 'disabled'}>切换至该展示模式</button>`}
        <button type="button" class="button" data-go="${attr(moduleSettingsRoute)}">进入模块设置</button>
      </div>
      ${controlsHtml}
    </section>
  </section>`;
}

function resolveSettingsSystem(params = {}, ctx = {}) {
  const explicit = params?.sys === 'classic' || params?.sys === 'display-os' ? params.sys : '';
  if (explicit) {
    state.data.set('settings-system-scope', explicit);
    return explicit;
  }
  const remembered = state.data.get('settings-system-scope');
  if (remembered === 'classic' || remembered === 'display-os') return remembered;
  return ctx.displayOsActive ? 'display-os' : 'classic';
}

function systemScopeBar(editSys, runningSys, routeFor) {
  return `<div class="cn-sys-scope-bar surface" role="tablist" aria-label="独立系统设置作用域">
    <div class="cn-sys-scope-tabs">
      <button type="button" role="tab" class="cn-sys-scope-tab ${editSys === 'classic' ? 'is-active' : ''}" aria-selected="${editSys === 'classic'}" data-go="${routeFor('classic')}">
        <span>Classic OS（经典大屏）</span>${runningSys === 'classic' ? '<em class="cn-sys-badge">运行中</em>' : ''}
      </button>
      <button type="button" role="tab" class="cn-sys-scope-tab ${editSys === 'display-os' ? 'is-active' : ''}" aria-selected="${editSys === 'display-os'}" data-go="${routeFor('display-os')}">
        <span>Display OS（新版大屏）</span>${runningSys === 'display-os' ? '<em class="cn-sys-badge">运行中</em>' : ''}
      </button>
    </div>
    <p class="cn-sys-scope-hint">${editSys === 'classic' ? '正在编辑 Classic OS 独立配置（读写 /api/admin/display/settings），不会影响 Display OS。' : '正在编辑 Display OS 独立配置（读写 /api/admin/display-os/config），不会影响 Classic OS。'}</p>
  </div>`;
}

/**
 * 2. Level-1 Terminal Settings Category Hub (一级：独立双系统切换 + 分类入口)
 */
export async function displaySettingsHubView(params = {}) {
  const ctx = await loadDisplayContext();
  const { selected, osConfig, displayOsActive, saved } = ctx;
  const runningSys = displayOsActive ? 'display-os' : 'classic';
  const editSys = resolveSettingsSystem(params, ctx);
  const isDos = editSys === 'display-os';
  const s = isDos ? (osConfig.settings || {}) : (saved.settings || {});
  const query = String(params.q || '');
  const hits = query ? searchSettingsFeatures(query, editSys) : [];

  const summaryFor = catId => {
    if (catId === 'appearance') return `${s.theme === 'dark' ? '深色' : s.theme === 'system' ? '跟随系统' : '浅色'}${isDos ? ` · ${s.topbar_style === 'pill' ? '胶囊' : s.topbar_style === 'separated' ? '分离' : '极简'}` : ` · ${Number(s.title_size || 58)}/${Number(s.body_size || 30)}px`}`;
    if (catId === 'playback') return `${s.auto_page_turn ? `自动翻页 ${Number(s.page_interval || 12)}s` : '手动翻页'} · ${s.empty_strategy === 'empty' ? '空提示' : '最近一条'}`;
    if (catId === 'controls') return `${s.local_controls_enabled !== false ? '允许本地控制' : '锁定触控'} · ${s.toolbar_fixed_visible ? '工具栏常驻' : `${Number(s.toolbar_auto_hide_seconds || 4)}s隐藏`}`;
    if (catId === 'desktop') return `启动：${appName(s.startup_app || 'home')}`;
    if (catId === 'dock') return `${s.show_dock === false ? '已隐藏' : s.dock_position === 'left' ? '左侧' : '底部'}`;
    if (catId === 'modules') return '8 个展示模块';
    if (catId === 'motion') return isDos ? `${s.motion?.enabled === false ? '已关闭' : (s.motion?.effect || 'spatial-focus')}` : `${s.display_transition_effect || 'spatial-reflow'} · ${statusLabel(s.display_motion_profile || 'adaptive')}`;
    if (catId === 'eyecare') return s.eyecare?.enabled ? `暖色 ${Number(s.eyecare.warm_filter_percent || 0)}% · 调光 ${Number(s.eyecare.dim_percent || 0)}%` : '未开启';
    if (catId === 'sync') return selected ? (ctx.online ? '在线' : '离线') : '默认配置';
    if (catId === 'advanced') return isDos ? `v${Number(osConfig.revision || 0)}` : `v${Number(saved.revision ?? saved.config_revision ?? 0)}`;
    return '';
  };

  const categories = SETTINGS_CATEGORIES.filter(c => c.systems.includes(editSys));

  return `<section class="cn-dc-stack">
    ${pageHeading('终端设置', `${selected?.terminal_name || '班级默认'} · ${systemName(editSys)}`, button('选择终端', 'choose-target', '', 'device'))}
    ${systemScopeBar(editSys, runningSys, sys => `display-settings?sys=${sys}${query ? `&q=${encodeURIComponent(query)}` : ''}`)}

    <label class="cn-settings-search-box">
      ${icon('search')}
      <input type="search" data-settings-search data-settings-sys="${editSys}" value="${attr(query)}" placeholder="搜索 ${systemName(editSys)} 设置项（如：主题、翻页、Dock、字号、白板）" aria-label="搜索终端设置">
    </label>

    ${query ? `<div class="cn-settings-group-list" aria-label="搜索结果">${hits.length ? hits.map(h => `
      <button type="button" class="cn-settings-row" data-go="${h.module ? `display-module-settings?module=${h.module}&sys=${editSys}` : `display-settings-group?group=${h.category}&sys=${editSys}`}">
        <div class="cn-settings-row-main"><div class="cn-settings-row-copy"><strong>${esc(h.label)}</strong><small>${esc(h.category)}${h.module ? ` · ${h.module}` : ''}</small></div></div>
        <span class="cn-settings-row-value">${icon('chevron')}</span>
      </button>`).join('') : '<div class="cn-settings-row"><small>未找到匹配的设置项。</small></div>'}</div>` : ''}

    <div class="cn-settings-group-list" role="list" aria-label="设置分类">
      ${categories.map(cat => `
        <button type="button" class="cn-settings-row" role="listitem" data-go="${cat.id === 'desktop' ? `display-desktop-editor?sys=display-os` : `display-settings-group?group=${cat.id}&sys=${editSys}`}">
          <div class="cn-settings-row-main">
            ${icon(cat.icon)}
            <div class="cn-settings-row-copy">
              <strong>${esc(cat.label)}</strong>
              <small>${esc(cat.description)}</small>
            </div>
          </div>
          <span class="cn-settings-row-value"><span>${esc(summaryFor(cat.id))}</span>${icon('chevron')}</span>
        </button>`).join('')}
    </div>
  </section>`;
}

/**
 * 3. Level-2 Settings Group View (二级：严格隔离 Classic OS 与 Display OS，全量字段无缺失)
 */
export async function displaySettingsGroupView(params = {}) {
  const ctx = await loadDisplayContext();
  const { selected, status, osConfig, displayOsActive, saved } = ctx;
  const runningSys = displayOsActive ? 'display-os' : 'classic';
  const editSys = resolveSettingsSystem(params, ctx);
  const isDos = editSys === 'display-os';
  const s = isDos ? (osConfig.settings || {}) : (saved.settings || {});
  const validCategories = SETTINGS_CATEGORIES.filter(c => c.systems.includes(editSys));
  const requestedGroup = String(params.group || 'appearance');
  const group = validCategories.some(c => c.id === requestedGroup) ? requestedGroup : validCategories[0].id;

  const sidebarHtml = `<nav class="cn-settings-sidebar" aria-label="设置分类">
    ${validCategories.map(c => `
      <button type="button" class="cn-settings-nav-item" data-go="${c.id === 'desktop' ? 'display-desktop-editor?sys=display-os' : `display-settings-group?group=${c.id}&sys=${editSys}`}" aria-current="${c.id === group ? 'page' : 'false'}">${icon(c.icon)}<span>${esc(c.label)}</span></button>`).join('')}
  </nav>`;

  let contentHtml = '';
  if (group === 'modules') {
    contentHtml = `<div class="cn-settings-group-list">${DISPLAY_MODULES.filter(m => m.systems.includes(editSys)).map(mod => `
      <button type="button" class="cn-settings-row" data-go="${mod.route ? mod.route : `display-module-settings?module=${mod.id}&sys=${editSys}`}">
        <div class="cn-settings-row-main">${icon(mod.icon)}<div class="cn-settings-row-copy"><strong>${esc(mod.label)}</strong><small>${esc(mod.description)}</small></div></div>
        <span class="cn-settings-row-value">${icon('chevron')}</span>
      </button>`).join('')}</div>`;
  } else if (group === 'appearance' && isDos) {
    contentHtml = `<form id="display-os-partial-form" data-partial-group="appearance" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>外观主题</span><select name="theme">${[['light', '浅色'], ['dark', '深色']].map(([v, l]) => option(v, l, s.theme || 'light')).join('')}</select></label>
      <label class="field"><span>顶栏样式</span><select name="topbar_style">${[['minimal', '极简'], ['pill', '胶囊'], ['separated', '分离信息']].map(([v, l]) => option(v, l, s.topbar_style || 'minimal')).join('')}</select></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示顶部系统栏</strong></span><input class="switch" role="switch" name="show_topbar" type="checkbox" ${s.show_topbar !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>顶栏显示时钟</strong></span><input class="switch" role="switch" name="show_clock" type="checkbox" ${s.show_clock !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>顶栏显示班级名称</strong></span><input class="switch" role="switch" name="show_class" type="checkbox" ${s.show_class !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 Display OS 独立配置</span><button class="button button--primary" type="submit">保存 Display OS 外观</button></div>
    </form>`;
  } else if (group === 'dock' && isDos) {
    contentHtml = `<form id="display-os-partial-form" data-partial-group="dock" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>Dock 位置</span><select name="dock_position">${[['bottom', '底部悬浮'], ['left', '左侧悬浮']].map(([v, l]) => option(v, l, s.dock_position || 'bottom')).join('')}</select></label>
      <label class="field"><span>Dock 对齐</span><select name="dock_alignment">${[['start', '靠前'], ['center', '居中'], ['end', '靠后']].map(([v, l]) => option(v, l, s.dock_alignment || 'center')).join('')}</select></label>
      <label class="field"><span>按钮尺寸（px）</span><input name="dock_item_size" type="number" min="40" max="76" step="2" value="${Number(s.dock_item_size ?? 52)}" required></label>
      <label class="field"><span>图标尺寸（px）</span><input name="dock_icon_size" type="number" min="18" max="40" step="1" value="${Number(s.dock_icon_size ?? 24)}" required></label>
      <label class="field"><span>项目间距（px）</span><input name="dock_gap" type="number" min="0" max="18" step="1" value="${Number(s.dock_gap ?? 6)}" required></label>
      <label class="field"><span>玻璃背景强度（%）</span><input name="dock_background_strength" type="number" min="78" max="98" step="1" value="${Number(s.dock_background_strength ?? 90)}" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示全局 Dock</strong></span><input class="switch" role="switch" name="show_dock" type="checkbox" ${s.show_dock !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>自动隐藏 Dock</strong></span><input class="switch" role="switch" name="dock_auto_hide" type="checkbox" ${s.dock_auto_hide === true ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><button class="button" type="button" data-go="display-desktop-editor?sys=display-os">编排 Dock 应用</button><button class="button button--primary" type="submit">保存 Dock 设置</button></div>
    </form>`;
  } else if (group === 'motion' && isDos) {
    const mo = s.motion || {};
    contentHtml = `<form id="display-os-partial-form" data-partial-group="motion" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="settings-row field--full"><span class="settings-row__label"><strong>启用 Display OS 动态效果</strong><small>独立于 Classic OS 动效配置</small></span><input class="switch" role="switch" name="motion_enabled" type="checkbox" ${mo.enabled !== false ? 'checked' : ''}></label>
      <label class="field"><span>工作区转场效果</span><select name="motion_effect">${[['spatial-focus', '空间聚焦（默认）'], ['editorial-slide', '编辑滑动'], ['depth-fade', '景深淡入'], ['parallax-glide', '视差滑移'], ['soft-zoom', '柔和缩放'], ['instant', '即时切换']].map(([v, l]) => option(v, l, mo.effect || 'spatial-focus')).join('')}</select></label>
      <label class="field"><span>动效性能级别</span><select name="motion_profile">${[['rich', '丰富'], ['balanced', '均衡（推荐）'], ['performance', '性能优先'], ['minimal', '极简']].map(([v, l]) => option(v, l, mo.profile || 'balanced')).join('')}</select></label>
      <label class="field"><span>切换时长（ms）</span><input name="motion_duration_ms" type="number" min="300" max="1600" step="50" value="${Number(mo.duration_ms ?? 850)}" required></label>
      <label class="field"><span>动效强度（%）</span><input name="motion_intensity" type="number" min="10" max="100" step="5" value="${Number(mo.intensity ?? 65)}" required></label>
      <label class="settings-row field--full"><span class="settings-row__label"><strong>遵循系统减少动态效果</strong></span><input class="switch" role="switch" name="respect_reduced_motion" type="checkbox" ${mo.respect_reduced_motion !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 Display OS 独立配置</span><button class="button button--primary" type="submit">保存 Display OS 动效</button></div>
    </form>`;
  } else if (group === 'appearance' && !isDos) {
    contentHtml = `<form id="classic-partial-form" data-classic-group="appearance" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>Classic OS 主题</span><select name="theme">${[['dark', '深色'], ['light', '浅色'], ['system', '跟随系统']].map(([v, l]) => option(v, l, s.theme || 'dark')).join('')}</select></label>
      <label class="field"><span>视觉风格</span><select name="display_style">${[['classic', '经典大屏'], ['apple', 'Apple 现代质感']].map(([v, l]) => option(v, l, s.display_style || 'classic')).join('')}</select></label>
      <label class="field"><span>知识标题字号（px）</span><input name="title_size" type="number" min="40" max="88" step="2" value="${Number(s.title_size || 58)}" required></label>
      <label class="field"><span>正文字号（px）</span><input name="body_size" type="number" min="20" max="54" step="2" value="${Number(s.body_size || 30)}" required></label>
      <label class="field"><span>正文行高</span><input name="line_height" type="number" min="1.3" max="2.2" step="0.1" value="${Number(s.line_height || 1.7)}" required></label>
      <label class="field"><span>知识库侧栏宽度（%）</span><input name="library_width" type="number" min="18" max="34" step="1" value="${Number(s.library_width || 23)}" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示顶部时钟</strong></span><input class="switch" role="switch" name="show_clock" type="checkbox" ${s.show_clock !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示品牌标识</strong></span><input class="switch" role="switch" name="show_brand" type="checkbox" ${s.show_brand !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示知识库侧栏</strong></span><input class="switch" role="switch" name="library_visible" type="checkbox" ${s.library_visible !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>沉浸模式隐藏顶栏</strong></span><input class="switch" role="switch" name="hide_header_in_immersive" type="checkbox" ${s.hide_header_in_immersive === true ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 Classic OS，不会影响 Display OS</span><button class="button button--primary" type="submit">保存 Classic OS 外观</button></div>
    </form>`;
  } else if (group === 'playback' && !isDos) {
    contentHtml = `<form id="classic-partial-form" data-classic-group="playback" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>默认展示模式</span><select name="mode">${[['standard', '知识展示'], ['immersive', '沉浸式教学'], ['information', '综合信息'], ['desktop_clock', '桌面时钟'], ['media', '媒体展示'], ['whiteboard', '电子白板'], ['countdown', '课堂计时']].map(([v, l]) => option(v, l, s.mode || 'standard')).join('')}</select></label>
      <label class="field"><span>无今日知识策略</span><select name="empty_strategy">${[['latest', '自动展示最近一条']].map(([v, l]) => option(v, l, s.empty_strategy || 'latest')).join('')}</select></label>
      <label class="field"><span>自动翻页间隔（秒）</span><input name="page_interval" type="number" min="5" max="120" step="1" value="${Number(s.page_interval || 12)}" required></label>
      <label class="field"><span>轮播切换间隔（秒）</span><input name="switch_interval" type="number" min="5" max="300" step="1" value="${Number(s.switch_interval || 30)}" required></label>
      <label class="field"><span>教室时区</span><input name="time_zone" type="text" value="${attr(s.time_zone || 'Asia/Shanghai')}" placeholder="Asia/Shanghai" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>开启自动翻页</strong></span><input class="switch" role="switch" name="auto_page_turn" type="checkbox" ${s.auto_page_turn === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>开启自动轮播</strong></span><input class="switch" role="switch" name="auto_play" type="checkbox" ${s.auto_play === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>循环播放队列</strong></span><input class="switch" role="switch" name="loop_playback" type="checkbox" ${s.loop_playback !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>发布新知识自动唤醒</strong></span><input class="switch" role="switch" name="wake_on_publish" type="checkbox" ${s.wake_on_publish !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 Classic OS</span><button class="button button--primary" type="submit">保存播放与翻页设置</button></div>
    </form>`;
  } else if (group === 'controls' && !isDos) {
    contentHtml = `<form id="classic-partial-form" data-classic-group="controls" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="settings-row"><span class="settings-row__label"><strong>允许终端本地触控操作</strong></span><input class="switch" role="switch" name="local_controls_enabled" type="checkbox" ${s.local_controls_enabled !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>底部工具栏常驻显示</strong></span><input class="switch" role="switch" name="toolbar_fixed_visible" type="checkbox" ${s.toolbar_fixed_visible === true ? 'checked' : ''}></label>
      <label class="field"><span>工具栏自动隐藏时间（秒）</span><input name="toolbar_auto_hide_seconds" type="number" min="1" max="30" step="1" value="${Number(s.toolbar_auto_hide_seconds || 4)}" required></label>
      <label class="field"><span>图片默认填充方式</span><select name="image_default_fit">${[['contain', '完整包含'], ['cover', '铺满裁切']].map(([v, l]) => option(v, l, s.image_default_fit || 'contain')).join('')}</select></label>
      <label class="settings-row"><span class="settings-row__label"><strong>允许图片缩放</strong></span><input class="switch" role="switch" name="image_zoom_enabled" type="checkbox" ${s.image_zoom_enabled !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>允许双击放大图片</strong></span><input class="switch" role="switch" name="image_double_tap_zoom" type="checkbox" ${s.image_double_tap_zoom !== false ? 'checked' : ''}></label>
      <label class="field"><span>最大缩放倍数</span><input name="image_zoom_max" type="number" min="2" max="4" step="0.5" value="${Number(s.image_zoom_max || 3)}" required></label>
      <label class="field"><span>白板笔迹平滑</span><select name="whiteboard_smoothing">${[['low-latency', '低延迟'], ['standard', '标准'], ['smooth', '顺滑']].map(([v, l]) => option(v, l, s.whiteboard_smoothing || 'standard')).join('')}</select></label>
      <label class="settings-row"><span class="settings-row__label"><strong>手写笔优先防误触</strong></span><input class="switch" role="switch" name="whiteboard_stylus_priority" type="checkbox" ${s.whiteboard_stylus_priority === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>允许手指直接书写</strong></span><input class="switch" role="switch" name="whiteboard_finger_writing" type="checkbox" ${s.whiteboard_finger_writing !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 Classic OS</span><button class="button button--primary" type="submit">保存交互与工具栏设置</button></div>
    </form>`;
  } else if (group === 'motion' && !isDos) {
    contentHtml = `<form id="classic-partial-form" data-classic-group="motion" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>Classic OS 转场效果</span><select name="display_transition_effect">${[['spatial-reflow', '空间重排'], ['glass-focus', '玻璃聚焦'], ['layered-reveal', '分层揭示'], ['light-curtain', '光幕过渡'], ['spatial-travel', '空间穿梭'], ['module-recompose', '模块重组']].map(([v, l]) => option(v, l, s.display_transition_effect || 'spatial-reflow')).join('')}</select></label>
      <label class="field"><span>动效性能档位</span><select name="display_motion_profile">${[['adaptive', '自适应（推荐）'], ['cinematic', '电影级'], ['balanced', '均衡'], ['performance', '性能优先'], ['off', '关闭']].map(([v, l]) => option(v, l, s.display_motion_profile || 'adaptive')).join('')}</select></label>
      <label class="field"><span>转场时长（秒）</span><input name="display_transition_duration" type="number" min="0.25" max="1.8" step="0.05" value="${Number(s.display_transition_duration || 1.1)}" required></label>
      <div class="cn-sticky-save-bar field--full"><button class="button" type="button" data-go="motion">打开动效实验室</button><button class="button button--primary" type="submit">保存 Classic OS 动效</button></div>
    </form>`;
  } else if (group === 'eyecare') {
    const ec = s.eyecare || {};
    contentHtml = `<form id="${isDos ? 'display-os-partial-form' : 'classic-partial-form'}" ${isDos ? 'data-partial-group="eyecare"' : 'data-classic-group="eyecare"'} class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="settings-row field--full"><span class="settings-row__label"><strong>启用护眼与节能保护</strong><small>仅作用于 ${systemName(editSys)}，独立配置互不影响</small></span><input class="switch" role="switch" name="eyecare_enabled" type="checkbox" ${ec.enabled === true ? 'checked' : ''}></label>
      <label class="field"><span>低蓝光暖色滤镜强度（0–50%）</span><input name="eyecare_warm_filter_percent" type="number" min="0" max="50" step="5" value="${Number(ec.warm_filter_percent ?? 0)}" required></label>
      <label class="field"><span>软件调光暗度遮罩（0–60%）</span><input name="eyecare_dim_percent" type="number" min="0" max="60" step="5" value="${Number(ec.dim_percent ?? 0)}" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>启用防烧屏微像素位移</strong><small>每 3 分钟轻微位移 1px，保护长时间静止画面</small></span><input class="switch" role="switch" name="eyecare_pixel_shift_enabled" type="checkbox" ${ec.pixel_shift_enabled === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>夜间时段自动加强护眼</strong><small>自动增加暖色滤镜与柔和降亮</small></span><input class="switch" role="switch" name="eyecare_auto_night_enabled" type="checkbox" ${ec.auto_night_enabled === true ? 'checked' : ''}></label>
      <label class="field"><span>夜间护眼开始时间</span><input name="eyecare_auto_night_start" type="time" value="${attr(ec.auto_night_start || '19:00')}" required></label>
      <label class="field"><span>夜间护眼结束时间</span><input name="eyecare_auto_night_end" type="time" value="${attr(ec.auto_night_end || '07:00')}" required></label>
      <label class="settings-row field--full"><span class="settings-row__label"><strong>启用定时节能息屏</strong><small>到点自动进入纯黑息屏，轻触屏幕可临时唤醒 10 分钟</small></span><input class="switch" role="switch" name="eyecare_sleep_enabled" type="checkbox" ${ec.sleep_enabled === true ? 'checked' : ''}></label>
      <label class="field"><span>定时息屏开始时间</span><input name="eyecare_sleep_start" type="time" value="${attr(ec.sleep_start || '22:30')}" required></label>
      <label class="field"><span>定时息屏结束时间</span><input name="eyecare_sleep_end" type="time" value="${attr(ec.sleep_end || '06:30')}" required></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅保存至 ${systemName(editSys)} 独立配置</span><button class="button button--primary" type="submit">保存 ${systemName(editSys)} 护眼与节能</button></div>
    </form>`;
  } else if (group === 'sync') {
    const cmd = status?.pending_command || status?.latest_command || null;
    const lc = formatCommandLifecycle(cmd);
    contentHtml = `<div class="cn-settings-group-list">
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>当前终端</strong><small>${esc(selected?.terminal_name || '未选择')}</small></div><span class="cn-settings-row-value">${ctx.online ? '在线' : '离线'}</span></div>
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>正在编辑的系统</strong><small>${systemName(editSys)}（版本 v${Number(isDos ? osConfig.revision : (saved.revision ?? saved.config_revision ?? 0))}）</small></div><span class="cn-settings-row-value">${editSys === runningSys ? '运行中' : '独立预配置'}</span></div>
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>最近命令回执</strong><small>${esc(cmd?.command_type || '无')}</small></div><span class="cn-settings-row-value">${esc(lc.label)}</span></div>
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>最近画面回传</strong><small>在大屏“快捷控制中心 → 连接与回传”中本地授权开启</small></div><span class="cn-settings-row-value">按需单帧</span></div>
      <button type="button" class="cn-settings-row" data-go="devices"><div class="cn-settings-row-copy"><strong>终端管理与系统切换</strong><small>前往“更多 → 终端管理”切换终端运行系统</small></div><span class="cn-settings-row-value">${icon('chevron')}</span></button>
    </div>`;
  } else if (group === 'advanced' && isDos) {
    const [snapRes, autoRes] = await Promise.all([
      api('/api/admin/display-os/snapshots').catch(() => ({ snapshots: [] })),
      api('/api/admin/display-automation/terminals').catch(() => ({ terminals: [] }))
    ]);
    const snaps = snapRes.snapshots || [];
    const autos = autoRes.terminals || [];
    contentHtml = `<div class="cn-dc-stack">
      <section class="surface" style="padding:16px;border-radius:14px">
        <h3 style="margin:0 0 10px">Display OS 配置快照（${snaps.length}）</h3>
        ${snaps.length ? list(snaps.slice(0, 15).map(item => listRow({ title: item.name, detail: `${item.scenes} 场景 · ${item.rules} 规则`, actions: `${button('差异', 'snapshot-diff', 'quiet', '', `data-id="${attr(item.id)}"`)}${button('应用', 'snapshot-apply', 'quiet', '', `data-id="${attr(item.id)}"`)}` }))) : '<p class="helper-text">暂无服务端配置快照。</p>'}
      </section>
      <section class="surface" style="padding:16px;border-radius:14px">
        <h3 style="margin:0 0 10px">终端自动化规则（${autos.length} 台终端）</h3>
        ${autos.length ? list(autos.map(item => listRow({ title: item.terminal_name, detail: `${item.rule_count} 条规则 · ${item.enabled_rules} 条启用`, meta: item.online ? '在线' : '离线' }))) : '<p class="helper-text">暂无绑定终端自动化信息。</p>'}
      </section>
    </div>`;
  } else {
    const [historyRows, presetRows] = await Promise.all([
      api('/api/admin/display-config/history').catch(() => []),
      api('/api/admin/display-config/presets').catch(() => [])
    ]);
    const histories = Array.isArray(historyRows) ? historyRows : [];
    const presets = Array.isArray(presetRows) ? presetRows : [];
    contentHtml = `<div class="cn-dc-stack">
      <section class="surface" style="padding:16px;border-radius:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <h3 style="margin:0">Classic OS 配置历史（${histories.length}）</h3>
          <div style="display:flex;gap:8px">${button('撤销上一步', 'classic-history-undo', 'quiet')}${button('重做', 'classic-history-redo', 'quiet')}</div>
        </div>
        ${histories.length ? list(histories.slice(0, 8).map(item => listRow({ title: `${item.action || 'settings'} · ${item.to?.mode || ''} / ${item.to?.theme || ''}`, detail: item.created_at ? new Date(item.created_at).toLocaleString('zh-CN') : '', meta: item.is_undone ? '已撤销' : '生效中' }))) : '<p class="helper-text">暂无可撤销的配置记录。</p>'}
      </section>
      <section class="surface" style="padding:16px;border-radius:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <h3 style="margin:0">Classic OS 展示预设（${presets.length}）</h3>
          ${button('保存当前为预设', 'classic-preset-create', 'primary')}
        </div>
        ${presets.length ? list(presets.map(item => listRow({ title: item.name, detail: `${item.settings?.mode || 'standard'} · ${item.settings?.theme || 'dark'}`, actions: `${button('应用', 'classic-preset-apply', 'quiet', '', `data-id="${attr(item.id)}"`)}${button('删除', 'classic-preset-delete', 'danger', '', `data-id="${attr(item.id)}"`)}` }))) : '<p class="helper-text">暂无 Classic OS 展示预设，可将当前配置保存为预设以便一键切换。</p>'}
      </section>
    </div>`;
  }

  return `<section class="cn-dc-stack">
    ${systemScopeBar(editSys, runningSys, sys => `display-settings-group?group=${group}&sys=${sys}`)}
    <div class="cn-settings-shell cn-settings-shell--split">
      <div class="desktop-only">${sidebarHtml}</div>
      <div>${contentHtml}</div>
    </div>
  </section>`;
}

/**
 * 4. Level-2/3 Display Module Settings View (按 sys 严格隔离 Classic OS / Display OS 模块配置)
 */
export async function displayModuleSettingsView(params = {}) {
  const modId = String(params.module || 'overview');
  const mod = DISPLAY_MODULES.find(m => m.id === modId) || DISPLAY_MODULES[0];
  const ctx = await loadDisplayContext();
  const runningSys = ctx.displayOsActive ? 'display-os' : 'classic';
  const editSys = resolveSettingsSystem(params, ctx);
  const isDos = editSys === 'display-os';
  const s = isDos ? (ctx.osConfig.settings || {}) : (ctx.saved.settings || {});

  let fieldsHtml = '';
  if (isDos) {
    if (modId === 'overview') {
      const ov = s.overview || {};
      fieldsHtml = `
        <label class="field"><span>总览布局模式</span><select name="overview_preset">${[['adaptive', '自适应信息网格（默认）'], ['structured', '规则信息网格'], ['clock-focused', '时钟主导']].map(([v, l]) => option(v, l, ov.preset || 'adaptive')).join('')}</select></label>
        <label class="settings-row"><span class="settings-row__label"><strong>自动隐藏空模块</strong></span><input class="switch" role="switch" name="overview_hide_empty" type="checkbox" ${ov.hide_empty === true ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>总览时钟显示秒数</strong></span><input class="switch" role="switch" name="overview_show_seconds" type="checkbox" ${ov.show_seconds === true ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>总览显示日期</strong></span><input class="switch" role="switch" name="overview_show_date" type="checkbox" ${ov.show_date !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>总览显示星期</strong></span><input class="switch" role="switch" name="overview_show_weekday" type="checkbox" ${ov.show_weekday !== false ? 'checked' : ''}></label>`;
    } else if (modId === 'knowledge') {
      const kn = s.knowledge || {};
      fieldsHtml = `
        <label class="field"><span>默认展示模式</span><select name="knowledge_default_mode">${[['standard', '标准教学展示'], ['board', '知识展板'], ['immersive', '沉浸式阅读']].map(([v, l]) => option(v, l, kn.default_mode || 'standard')).join('')}</select></label>
        <label class="field"><span>阅读排版布局</span><select name="reading_layout">${[['editorial', '编辑排版（推荐）'], ['full', '单栏全宽'], ['dual', '双栏目录']].map(([v, l]) => option(v, l, s.reading_layout || 'editorial')).join('')}</select></label>
        <label class="field"><span>大屏字号等级</span><select name="knowledge_font_scale">${[['compact', '紧凑'], ['standard', '标准（推荐）'], ['large', '超大远距']].map(([v, l]) => option(v, l, kn.font_scale || 'standard')).join('')}</select></label>
        <label class="field"><span>标题基准字号（px）</span><input name="title_size" type="number" min="32" max="96" step="2" value="${Number(s.title_size || 64)}" required></label>
        <label class="field"><span>正文基准字号（px）</span><input name="body_size" type="number" min="22" max="64" step="2" value="${Number(s.body_size || 38)}" required></label>
        <label class="field"><span>轮播间隔（秒）</span><input name="knowledge_carousel_interval_seconds" type="number" min="5" max="180" step="1" value="${Number(kn.carousel_interval_seconds || 20)}" required></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示知识点日期</strong></span><input class="switch" role="switch" name="knowledge_show_date" type="checkbox" ${kn.show_date !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>自动轮播知识</strong></span><input class="switch" role="switch" name="knowledge_carousel_enabled" type="checkbox" ${kn.carousel_enabled === true ? 'checked' : ''}></label>`;
    } else if (modId === 'courses') {
      fieldsHtml = `
        <label class="field"><span>默认课程视图</span><select name="course_default_view">${[['today', '今日课程'], ['timeline', '时间轴'], ['focus', '专注计时'], ['week', '完整周课表'], ['next', '下一教学日']].map(([v, l]) => option(v, l, s.course_default_view || 'today')).join('')}</select></label>
        <div class="field field--full"><button type="button" class="button" data-go="courses">管理周课程表数据</button></div>`;
    } else if (modId === 'media') {
      const md = s.media || {};
      fieldsHtml = `
        <label class="field"><span>默认媒体视图</span><select name="media_default_view">${[['single', '单媒体'], ['grid', '网格'], ['honeycomb', '蜂窝'], ['filmstrip', '胶片']].map(([v, l]) => option(v, l, md.default_view || 'single')).join('')}</select></label>
        <label class="field"><span>图片默认填充</span><select name="media_default_fit">${[['contain', '完整包含（推荐）'], ['cover', '铺满裁切']].map(([v, l]) => option(v, l, md.default_fit || 'contain')).join('')}</select></label>
        <label class="field"><span>轮播切换间隔（秒）</span><input name="media_slideshow_interval_seconds" type="number" min="3" max="120" step="1" value="${Number(md.slideshow_interval_seconds || 12)}" required></label>
        <label class="settings-row"><span class="settings-row__label"><strong>媒体工具栏自动隐藏</strong></span><input class="switch" role="switch" name="media_capsule_auto_hide" type="checkbox" ${md.capsule_auto_hide === true ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>媒体自动轮播</strong></span><input class="switch" role="switch" name="media_slideshow_enabled" type="checkbox" ${md.slideshow_enabled === true ? 'checked' : ''}></label>
        <div class="field field--full"><button type="button" class="button" data-go="media">打开媒体库管理资源</button></div>`;
    }
  } else {
    if (modId === 'overview') {
      fieldsHtml = `
        <label class="field"><span>综合信息布局</span><select name="information_layout">${[['main-aside', '主副分栏'], ['columns', '多列并排'], ['single', '单栏聚焦']].map(([v, l]) => option(v, l, s.information_layout || 'main-aside')).join('')}</select></label>
        <label class="field"><span>动态调度策略</span><select name="information_dynamic_mode">${[['smart', '智能动态'], ['static', '固定静态']].map(([v, l]) => option(v, l, s.information_dynamic_mode || 'smart')).join('')}</select></label>
        <label class="field"><span>信息优先级方案</span><select name="information_priority_profile">${[['balanced', '均衡'], ['schedule-first', '课程优先'], ['tasks-first', '任务优先']].map(([v, l]) => option(v, l, s.information_priority_profile || 'balanced')).join('')}</select></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示时钟卡片</strong></span><input class="switch" role="switch" name="information_clock" type="checkbox" ${s.information_clock !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示今日知识</strong></span><input class="switch" role="switch" name="information_today" type="checkbox" ${s.information_today !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示最近知识</strong></span><input class="switch" role="switch" name="information_latest" type="checkbox" ${s.information_latest !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示课程表模块</strong></span><input class="switch" role="switch" name="information_show_courses" type="checkbox" ${s.information_show_courses !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示学习任务模块</strong></span><input class="switch" role="switch" name="information_show_tasks" type="checkbox" ${s.information_show_tasks !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示班级公告模块</strong></span><input class="switch" role="switch" name="information_show_announcements" type="checkbox" ${s.information_show_announcements !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示近期事件模块</strong></span><input class="switch" role="switch" name="information_show_events" type="checkbox" ${s.information_show_events !== false ? 'checked' : ''}></label>
        <div class="field field--full"><button type="button" class="button" data-go="layouts">打开综合信息画布编排器</button></div>`;
    } else if (modId === 'knowledge') {
      fieldsHtml = `
        <label class="field"><span>标题字号（px）</span><input name="title_size" type="number" min="40" max="88" step="2" value="${Number(s.title_size || 58)}" required></label>
        <label class="field"><span>正文字号（px）</span><input name="body_size" type="number" min="20" max="54" step="2" value="${Number(s.body_size || 30)}" required></label>
        <label class="field"><span>正文行高</span><input name="line_height" type="number" min="1.3" max="2.2" step="0.1" value="${Number(s.line_height || 1.7)}" required></label>
        <label class="field"><span>无今日知识策略</span><select name="empty_strategy">${[['latest', '自动展示最近一条']].map(([v, l]) => option(v, l, s.empty_strategy || 'latest')).join('')}</select></label>
        <label class="field"><span>自动翻页间隔（秒）</span><input name="page_interval" type="number" min="5" max="120" step="1" value="${Number(s.page_interval || 12)}" required></label>
        <label class="settings-row"><span class="settings-row__label"><strong>开启自动翻页</strong></span><input class="switch" role="switch" name="auto_page_turn" type="checkbox" ${s.auto_page_turn === true ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示知识库侧栏</strong></span><input class="switch" role="switch" name="library_visible" type="checkbox" ${s.library_visible !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>发布新知识自动唤醒</strong></span><input class="switch" role="switch" name="wake_on_publish" type="checkbox" ${s.wake_on_publish !== false ? 'checked' : ''}></label>`;
    } else if (modId === 'courses') {
      fieldsHtml = `
        <label class="settings-row"><span class="settings-row__label"><strong>在综合信息页显示课程</strong></span><input class="switch" role="switch" name="information_show_courses" type="checkbox" ${s.information_show_courses !== false ? 'checked' : ''}></label>
        <label class="field"><span>教室时区</span><input name="time_zone" type="text" value="${attr(s.time_zone || 'Asia/Shanghai')}" required></label>
        <div class="field field--full"><button type="button" class="button" data-go="courses">管理周课程表数据</button></div>`;
    } else if (modId === 'media') {
      fieldsHtml = `
        <label class="field"><span>图片默认填充</span><select name="image_default_fit">${[['contain', '完整包含'], ['cover', '铺满裁切']].map(([v, l]) => option(v, l, s.image_default_fit || 'contain')).join('')}</select></label>
        <label class="field"><span>最大缩放倍数</span><input name="image_zoom_max" type="number" min="2" max="4" step="0.5" value="${Number(s.image_zoom_max || 3)}" required></label>
        <label class="field"><span>轮播切换间隔（秒）</span><input name="switch_interval" type="number" min="5" max="300" step="1" value="${Number(s.switch_interval || 30)}" required></label>
        <label class="settings-row"><span class="settings-row__label"><strong>允许图片缩放</strong></span><input class="switch" role="switch" name="image_zoom_enabled" type="checkbox" ${s.image_zoom_enabled !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>双击放大图片</strong></span><input class="switch" role="switch" name="image_double_tap_zoom" type="checkbox" ${s.image_double_tap_zoom !== false ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>自动轮播媒体</strong></span><input class="switch" role="switch" name="auto_play" type="checkbox" ${s.auto_play === true ? 'checked' : ''}></label>
        <label class="settings-row"><span class="settings-row__label"><strong>循环播放</strong></span><input class="switch" role="switch" name="loop_playback" type="checkbox" ${s.loop_playback !== false ? 'checked' : ''}></label>
        <div class="field field--full"><button type="button" class="button" data-go="media">打开媒体库管理资源</button></div>`;
    }
  }

  return `<section class="cn-dc-stack">
    ${systemScopeBar(editSys, runningSys, sys => `display-module-settings?module=${modId}&sys=${sys}`)}
    <form id="${isDos ? 'display-os-partial-form' : 'classic-partial-form'}" ${isDos ? `data-partial-group="module:${attr(modId)}"` : `data-classic-group="module:${attr(modId)}"`} class="form-grid surface" style="padding:16px;border-radius:14px">
      ${fieldsHtml}
      <div class="cn-sticky-save-bar field--full">
        <span class="helper-text">仅保存至 ${systemName(editSys)} 独立配置</span>
        <button class="button button--primary" type="submit">保存 ${systemName(editSys)} · ${esc(mod.label)}</button>
      </div>
    </form>
  </section>`;
}

/**
 * 5. Level-3 Visual Desktop & Dock Editor
 */
export async function displayDesktopEditorView() {
  const ctx = await loadDisplayContext();
  const s = ctx.osConfig.settings || {};
  const desktopIds = Array.isArray(s.desktop_app_ids) ? s.desktop_app_ids : [...DISPLAY_OS_APP_IDS];
  const dockIds = Array.isArray(s.dock_app_ids) ? s.dock_app_ids : [...DISPLAY_OS_APP_IDS];
  const wallpapers = (ctx.wallpapers || []).map(item => [item.id, item.name || item.filename || '壁纸']);
  const orderGroup = (title, name, values) => {
    const ordered = [...values.filter(id => DISPLAY_OS_APP_IDS.includes(id)), ...DISPLAY_OS_APP_IDS.filter(id => !values.includes(id))];
    return `<fieldset class="display-os-order-group"><legend>${title}</legend>${ordered.map((id, index) => `
      <div class="display-os-order-row" data-order-row data-app-id="${id}">
        <label><input type="checkbox" name="${name}" value="${id}" ${values.includes(id) ? 'checked' : ''}><span>${esc(appName(id))}</span></label>
        <div>
          <button type="button" class="icon-button" data-action="display-os-order-move" data-direction="up" aria-label="${esc(appName(id))}上移" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon-button" data-action="display-os-order-move" data-direction="down" aria-label="${esc(appName(id))}下移" ${index === ordered.length - 1 ? 'disabled' : ''}>↓</button>
        </div>
      </div>`).join('')}</fieldset>`;
  };

  return `<section class="cn-dc-stack">
    <form id="display-os-partial-form" data-partial-group="desktop-editor" class="cn-visual-editor-grid">
      <div class="surface" style="padding:16px;border-radius:14px">
        <div class="display-os-desktop-preview-heading" style="margin-bottom:10px"><strong>实时比例预览（16:9）</strong><span>编辑时本地即时更新</span></div>
        <div class="display-os-desktop-preview-screen" data-display-os-desktop-preview data-theme="${s.theme === 'dark' ? 'dark' : 'light'}" style="--preview-columns:${Number(s.desktop_grid_columns) || 6};--preview-icon-size:${Number(s.desktop_icon_size) || 64}px;--preview-gap:${Number(s.desktop_tile_gap) || 16}px;--preview-dock-size:${Number(s.dock_item_size) || 52}px;--preview-dock-icon:${Number(s.dock_icon_size) || 24}px;--preview-dock-gap:${Number(s.dock_gap) || 6}px;--preview-dock-strength:${Number(s.dock_background_strength) || 90}%;--preview-wallpaper:${s.desktop_wallpaper_id ? `url('/api/media/image/${attr(s.desktop_wallpaper_id)}')` : 'none'}" data-dock-position="${attr(s.dock_position || 'bottom')}" data-dock-alignment="${attr(s.dock_alignment || 'center')}" data-labels-visible="${s.desktop_labels_visible !== false}" data-dock-visible="${s.show_dock !== false}">
          <div class="display-os-desktop-preview-apps">${DISPLAY_OS_APP_IDS.map(id => `<div class="display-os-desktop-preview-app" data-preview-app-id="${id}" ${desktopIds.includes(id) ? '' : 'hidden'}><span>${icon(DISPLAY_OS_APP_META[id]?.icon || 'grid')}</span><small>${esc(appName(id))}</small></div>`).join('')}</div>
          <div class="display-os-desktop-preview-dock" data-preview-dock data-dock-position="${attr(s.dock_position || 'bottom')}" data-dock-alignment="${attr(s.dock_alignment || 'center')}">${DISPLAY_OS_APP_IDS.map(id => `<span class="display-os-desktop-preview-dock-item" data-preview-dock-id="${id}" ${dockIds.includes(id) ? '' : 'hidden'}>${icon(DISPLAY_OS_APP_META[id]?.icon || 'grid')}</span>`).join('')}</div>
        </div>
      </div>

      <div class="form-grid surface" style="padding:16px;border-radius:14px">
        <label class="field"><span>启动默认应用</span><select name="startup_app">${[['home', '桌面启动器'], ...DISPLAY_OS_APP_IDS.map(id => [id, appName(id)])].map(([v, l]) => option(v, l, s.startup_app || 'home')).join('')}</select></label>
        <label class="field"><span>桌面壁纸</span><select name="desktop_wallpaper_id">${option('', '使用主题背景', s.desktop_wallpaper_id || '')}${wallpapers.map(([v, l]) => option(v, l, s.desktop_wallpaper_id || '')).join('')}</select></label>
        <label class="field"><span>图标列数</span><input name="desktop_grid_columns" type="number" min="3" max="10" step="1" value="${Number(s.desktop_grid_columns ?? 6)}" required></label>
        <label class="field"><span>图标尺寸（px）</span><input name="desktop_icon_size" type="number" min="40" max="96" step="2" value="${Number(s.desktop_icon_size ?? 64)}" required></label>
        <label class="field"><span>磁贴间距（px）</span><input name="desktop_tile_gap" type="number" min="8" max="40" step="2" value="${Number(s.desktop_tile_gap ?? 16)}" required></label>
        <label class="field"><span>壁纸轮换间隔（秒，0 为关闭）</span><input name="desktop_wallpaper_cycle_seconds" type="number" min="0" max="3600" step="10" value="${Number(s.desktop_wallpaper_cycle_seconds ?? 0)}" required></label>
        <label class="settings-row"><span class="settings-row__label"><strong>显示应用名称</strong></span><input class="switch" role="switch" name="desktop_labels_visible" type="checkbox" ${s.desktop_labels_visible !== false ? 'checked' : ''}></label>
        <div class="field--full display-os-order-columns">${orderGroup('启动器应用显示与顺序', 'desktop_app_ids', desktopIds)}${orderGroup('Dock 固定应用与顺序', 'dock_app_ids', dockIds)}</div>
        <div class="cn-sticky-save-bar field--full">
          <button class="button" type="button" data-action="desktop-editor-reset">恢复默认顺序</button>
          <button class="button button--primary" type="submit">保存编排</button>
        </div>
      </div>
    </form>
  </section>`;
}

/**
 * 6. System Switch Page under More -> 终端管理 -> 系统切换
 */
export async function displaySystemSwitchView() {
  const ctx = await loadDisplayContext();
  const { selected, osSystem, online } = ctx;
  const active = osSystem.active_system || 'classic';
  const desired = osSystem.desired_system || active;

  return `<section class="cn-dc-stack">
    ${pageHeading('终端系统切换', selected ? `${selected.terminal_name} · ${online ? '在线' : '离线'}` : '请先选择目标终端', button('选择终端', 'choose-target', '', 'device'))}

    <section class="cn-terminal-compact">
      <div class="cn-terminal-compact__row">
        <strong>${esc(selected?.terminal_name || '未选择终端')}</strong>
        ${online ? '<span class="cn-status-pill cn-status-pill--online">在线</span>' : '<span class="cn-status-pill cn-status-pill--offline">离线</span>'}
      </div>
      <div class="cn-terminal-compact__meta">
        <span>当前：${esc(systemName(active))}</span>
        <span>目标：${esc(systemName(desired))}</span>
      </div>
    </section>

    <section class="surface" style="padding:16px;border-radius:14px">
      <p class="helper-text" style="margin-top:0">Classic OS 与 Display OS 的外观、字号与布局配置相互独立，切换系统不会覆盖另一套系统的已保存设置。双向切换完整保留大屏当前全屏状态与原有切换动画。</p>
      ${osSystem.last_error ? `<p class="receipt-error">上次切换异常：${esc(osSystem.last_error)}</p>` : ''}
      <div class="screen-style-options">
        <button type="button" class="style-option" data-action="set-display-system" data-value="classic" aria-pressed="${active === 'classic' && desired === 'classic'}" ${!selected ? 'disabled' : ''}>
          <span class="style-swatch">ClassNote<br>Classic OS</span>
          <strong>Classic OS（经典系统）</strong>
          <small>保留原有经典展示风格与独立配置。</small>
        </button>
        <button type="button" class="style-option" data-action="set-display-system" data-value="display-os" aria-pressed="${active === 'display-os' && desired === 'display-os'}" ${!selected ? 'disabled' : ''}>
          <span class="style-swatch style-swatch--apple">ClassNote<br>Display OS</span>
          <strong>Display OS（现代系统）</strong>
          <small>Bento 启动器、融合上下文 Dock 与独立沉浸白板。</small>
        </button>
      </div>
    </section>
  </section>`;
}
