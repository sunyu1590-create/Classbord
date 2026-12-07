import { api } from './api.js';
import { state } from './state.js';
import { icon } from './icons.js';
import { button, esc, attr, listRow, emptyState, pageHeading, chip } from './components.js';
const option = (value, label, current = '') => `<option value="${attr(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
const list = rows => `<div class="list">${rows.join('')}</div>`;
import {
  DISPLAY_MODULES,
  DISPLAY_OS_APP_IDS,
  DISPLAY_OS_APP_META,
  SETTINGS_CATEGORIES,
  formatCommandLifecycle,
  searchSettingsFeatures
} from '../shared/display-feature-registry.js';

function statusLabel(value) {
  return ({
    online: '在线', offline: '离线', stale: '心跳超时', unknown: '状态未知',
    standard: '知识展示', immersive: '沉浸式', information: '综合信息',
    desktop_clock: '桌面时钟', media: '媒体展示', whiteboard: '电子白板',
    dark: '深色', light: '浅色', system: '跟随系统'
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
  const [osConfig, osApps, wallpapers] = displayOsActive
    ? await Promise.all([
        api('/api/admin/display-os/config').catch(() => ({ settings: {}, revision: 0 })),
        api('/api/admin/display-os/apps').catch(() => ({ apps: [], runtime: null, terminal: { online: false } })),
        api('/api/admin/desktop-clock/wallpapers').catch(() => [])
      ])
    : [{ settings: {}, revision: 0 }, { apps: [], runtime: null, terminal: { online: false } }, []];

  state.data.set('display-os-system', osSystem);
  state.data.set('display-os-config', osConfig);
  state.data.set('display-settings', saved);
  const selected = devices.find(d => d.terminal_id === state.targetId) || null;
  const online = Boolean(selected && (selected.online_state === 'online' || osSystem.online === true));
  return { saved, devices, selected, status, osSystem, osConfig, osApps, wallpapers, displayOsActive, online };
}

/**
 * 1. Refactored Display Control Homepage (展示控制首页)
 * Strictly focused on: Terminal Status -> Real Screen Viewer -> Quick Controls -> Business Entries.
 * Zero giant inline settings forms; Zero system-switch panel on homepage.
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

  // Default to real frame ('live' if online, 'last' if offline); never silently substitute 'config'
  const storedSource = state.data.get('display-preview-mode');
  const activeSource = ['live', 'last', 'config'].includes(storedSource)
    ? storedSource
    : (online ? 'live' : 'last');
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
    ? `<div class="display-preview-frame-wrap"><iframe class="display-preview-frame" data-screen-width="${screenW}" data-screen-height="${screenH}" src="${previewRoute}?${attr(previewQuery)}" title="配置模拟预览" loading="lazy"></iframe></div>
       <div class="cn-screen-meta-bar"><span>来源：配置模拟预览（独立沙箱渲染，非终端实机截图）</span><span>逻辑分辨率 ${screenW}×${screenH}</span></div>`
    : `<div class="cn-screen-stage" style="--screen-ratio:${attr(screenRatio)}" data-live-frame data-empty="true">
         <img data-live-frame-image alt="终端实际画面" hidden>
         <div class="cn-screen-stage-empty" data-display-frame-status>${!selected ? '请先选择一个目标终端。' : online ? '正在读取终端实际画面…' : '终端当前离线，正在检查最近一次成功回传画面…'}</div>
       </div>
       <div class="cn-screen-meta-bar">
         <span data-frame-source-meta>来源：${activeSource === 'live' ? '实际终端实时画面' : '最近成功回传画面'} · ${esc(systemName(osSystem.active_system))}</span>
         <span data-frame-freshness-meta>${online ? '等待回传确认' : '离线模式（不自动伪装实时画面）'}</span>
       </div>`;

  const quickApps = displayOsActive
    ? ['information', 'knowledge', 'courses', 'media', 'whiteboard', 'clock']
    : ['standard', 'information', 'media', 'whiteboard', 'desktop_clock'];

  return `<section class="cn-dc-stack">
    ${pageHeading('展示控制', selected ? `${selected.terminal_name} · ${online ? '终端在线' : '终端离线'}` : '请选择目标教室终端', button('选择终端', 'choose-target', '', 'device'))}

    <section class="cn-terminal-strip" aria-label="终端运行状态">
      <div class="cn-terminal-metric"><small>目标终端</small><strong>${esc(selected?.terminal_name || '班级默认')}</strong></div>
      <div class="cn-terminal-metric"><small>连接状态</small>${onlineBadge}</div>
      <div class="cn-terminal-metric"><small>运行系统</small><strong>${esc(systemName(osSystem.active_system))}</strong></div>
      <div class="cn-terminal-metric"><small>当前应用</small><strong>${esc(displayOsActive ? appName(currentAppId) : statusLabel(currentAppId))}</strong></div>
      <div class="cn-terminal-metric"><small>最近心跳</small><strong>${esc(lastSeenText)}</strong></div>
    </section>

    <section class="cn-screen-viewer" aria-label="终端画面查看器">
      <div class="cn-screen-viewer-head">
        <div class="display-preview-modes" role="tablist" aria-label="画面来源">
          <button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="live" aria-selected="${activeSource === 'live'}">实时画面</button>
          <button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="last" aria-selected="${activeSource === 'last'}">最近画面</button>
          <button type="button" class="route-tab" role="tab" data-action="display-preview-source" data-source="config" aria-selected="${activeSource === 'config'}">配置预览</button>
        </div>
        <div class="cn-screen-viewer-tools">
          <button type="button" class="icon-button" data-action="frame-zoom-in" aria-label="放大画面" title="放大">${icon('plus')}</button>
          <button type="button" class="icon-button" data-action="frame-zoom-reset" aria-label="重置缩放" title="重置缩放">${icon('refresh')}</button>
          <button type="button" class="icon-button" data-action="frame-fullscreen" aria-label="全屏查看" title="全屏查看">${icon('fullscreen')}</button>
          <button type="button" class="icon-button" data-action="refresh-display" aria-label="刷新画面" title="刷新">${icon('refresh')}</button>
        </div>
      </div>
      ${viewerBody}
    </section>

    <section aria-label="快捷控制">
      <div class="cn-quick-grid">
        <button type="button" class="cn-quick-card" data-go="display-settings">${icon('settings')}<strong>终端设置</strong><small>外观、启动器、Dock 与模块</small></button>
        <button type="button" class="cn-quick-card" data-go="display-desktop-editor" ${displayOsActive ? '' : 'disabled'}>${icon('grid')}<strong>桌面与 Dock 编排</strong><small>可视化排序与壁纸</small></button>
        <button type="button" class="cn-quick-card" data-go="whiteboard">${icon('board')}<strong>远程白板</strong><small>画笔与页面控制</small></button>
        <button type="button" class="cn-quick-card" data-go="timers">${icon('clock')}<strong>课堂计时</strong><small>开始、暂停与重置</small></button>
      </div>
    </section>

    <section aria-label="快速切换大屏应用">
      <div class="cn-settings-group-list">
        <div class="cn-settings-row" style="cursor:default">
          <div class="cn-settings-row-main"><strong>切换当前应用</strong></div>
          <div class="filter-chips">${quickApps.map(id => displayOsActive
            ? `<button type="button" class="route-tab" data-action="open-display-os-app" data-app-id="${attr(id)}" ${online ? '' : 'disabled'} aria-pressed="${currentAppId === id}">${esc(appName(id))}</button>`
            : `<button type="button" class="route-tab" data-action="set-mode" data-value="${attr(id)}" aria-pressed="${settings.mode === id}">${esc(statusLabel(id))}</button>`
          ).join('')}</div>
        </div>
      </div>
    </section>

    <section aria-label="业务与运维入口">
      <div class="cn-settings-group-list">
        <button type="button" class="cn-settings-row" data-go="queue">
          <div class="cn-settings-row-main">${icon('play')}<div class="cn-settings-row-copy"><strong>展示队列</strong><small>管理知识点与媒体播放队列</small></div></div>
          <span class="cn-settings-row-value">${icon('chevron')}</span>
        </button>
        <button type="button" class="cn-settings-row" data-go="display-settings-group?group=advanced">
          <div class="cn-settings-row-main">${icon('layers')}<div class="cn-settings-row-copy"><strong>自动化规则与配置快照</strong><small>跨终端规则摘要与快照迁移</small></div></div>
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
 * 2. Level-1 Terminal Settings Category Hub (一级：终端设置分类中心)
 */
export async function displaySettingsHubView(params = {}) {
  const ctx = await loadDisplayContext();
  const { selected, osSystem, osConfig, displayOsActive, saved } = ctx;
  const activeSys = displayOsActive ? 'display-os' : 'classic';
  const s = displayOsActive ? (osConfig.settings || {}) : (saved.settings || {});
  const query = String(params.q || '');
  const hits = query ? searchSettingsFeatures(query, activeSys) : [];

  const summaryFor = catId => {
    if (catId === 'appearance') return `${s.theme === 'dark' ? '深色' : '浅色'}${displayOsActive ? ` · ${s.topbar_style === 'pill' ? '胶囊顶栏' : s.topbar_style === 'separated' ? '分离顶栏' : '极简顶栏'}` : ''}`;
    if (catId === 'desktop') return `启动：${appName(s.startup_app || 'home')} · ${(s.desktop_app_ids || DISPLAY_OS_APP_IDS).length} 个入口`;
    if (catId === 'dock') return `${s.show_dock === false ? '已隐藏' : s.dock_position === 'left' ? '左侧悬浮' : '底部悬浮'} · ${s.dock_auto_hide ? '自动隐藏' : '常显'}`;
    if (catId === 'modules') return '8 个展示模块配置';
    if (catId === 'motion') return displayOsActive ? '空间聚焦与减动效适配' : statusLabel(s.display_motion_profile || 'adaptive');
    if (catId === 'sync') return selected ? (ctx.online ? '在线 · 已同步' : '离线 · 排队策略') : '班级默认配置';
    if (catId === 'advanced') return `配置版本 v${Number(osConfig.revision || 0)}`;
    return '';
  };

  const categories = SETTINGS_CATEGORIES.filter(c => c.systems.includes(activeSys));

  return `<section class="cn-dc-stack">
    ${pageHeading('终端设置', `${selected?.terminal_name || '班级默认'} · ${systemName(activeSys)}`, button('选择终端', 'choose-target', '', 'device'))}

    <label class="cn-settings-search-box">
      ${icon('search')}
      <input type="search" data-settings-search value="${attr(query)}" placeholder="搜索设置项（如：Dock、蜂窝、总览、字号、课程）" aria-label="搜索终端设置">
    </label>

    ${query ? `<div class="cn-settings-group-list" aria-label="搜索结果">${hits.length ? hits.map(h => `
      <button type="button" class="cn-settings-row" data-go="${h.module ? `display-module-settings?module=${h.module}` : `display-settings-group?group=${h.category}`}">
        <div class="cn-settings-row-main"><div class="cn-settings-row-copy"><strong>${esc(h.label)}</strong><small>${esc(h.category)}${h.module ? ` · ${h.module}` : ''}</small></div></div>
        <span class="cn-settings-row-value">${icon('chevron')}</span>
      </button>`).join('') : '<div class="cn-settings-row"><small>未找到匹配的设置项。</small></div>'}</div>` : ''}

    <div class="cn-settings-group-list" role="list" aria-label="设置分类">
      ${categories.map(cat => `
        <button type="button" class="cn-settings-row" role="listitem" data-go="${cat.id === 'desktop' ? 'display-desktop-editor' : `display-settings-group?group=${cat.id}`}">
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
 * 3. Level-2 Settings Group View (二级：具体领域设置或展示模块列表)
 */
export async function displaySettingsGroupView(params = {}) {
  const group = String(params.group || 'appearance');
  const ctx = await loadDisplayContext();
  const { selected, status, osConfig, displayOsActive, saved } = ctx;
  const activeSys = displayOsActive ? 'display-os' : 'classic';
  const s = displayOsActive ? (osConfig.settings || {}) : (saved.settings || {});
  const cat = SETTINGS_CATEGORIES.find(c => c.id === group) || SETTINGS_CATEGORIES[0];

  const sidebarHtml = `<nav class="cn-settings-sidebar" aria-label="设置分类">
    ${SETTINGS_CATEGORIES.filter(c => c.systems.includes(activeSys)).map(c => `
      <button type="button" class="cn-settings-nav-item" data-go="${c.id === 'desktop' ? 'display-desktop-editor' : `display-settings-group?group=${c.id}`}" aria-current="${c.id === group ? 'page' : 'false'}">${icon(c.icon)}<span>${esc(c.label)}</span></button>`).join('')}
  </nav>`;

  let contentHtml = '';
  if (group === 'modules') {
    contentHtml = `<div class="cn-settings-group-list">${DISPLAY_MODULES.filter(m => m.systems.includes(activeSys)).map(mod => `
      <button type="button" class="cn-settings-row" data-go="${mod.route ? mod.route : `display-module-settings?module=${mod.id}`}">
        <div class="cn-settings-row-main">${icon(mod.icon)}<div class="cn-settings-row-copy"><strong>${esc(mod.label)}</strong><small>${esc(mod.description)}</small></div></div>
        <span class="cn-settings-row-value">${icon('chevron')}</span>
      </button>`).join('')}</div>`;
  } else if (group === 'appearance' && displayOsActive) {
    contentHtml = `<form id="display-os-partial-form" data-partial-group="appearance" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>外观主题</span><select name="theme">${[['light', '浅色'], ['dark', '深色']].map(([v, l]) => option(v, l, s.theme || 'light')).join('')}</select></label>
      <label class="field"><span>顶栏样式</span><select name="topbar_style">${[['minimal', '极简'], ['pill', '胶囊'], ['separated', '分离信息']].map(([v, l]) => option(v, l, s.topbar_style || 'minimal')).join('')}</select></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示顶部系统栏</strong></span><input class="switch" role="switch" name="show_topbar" type="checkbox" ${s.show_topbar !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>顶栏显示时钟</strong></span><input class="switch" role="switch" name="show_clock" type="checkbox" ${s.show_clock !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>顶栏显示班级名称</strong></span><input class="switch" role="switch" name="show_class" type="checkbox" ${s.show_class !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><span class="helper-text">仅更新 Display OS 外观配置，不影响 Classic OS</span><button class="button button--primary" type="submit">保存外观设置</button></div>
    </form>`;
  } else if (group === 'dock' && displayOsActive) {
    contentHtml = `<form id="display-os-partial-form" data-partial-group="dock" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>Dock 位置</span><select name="dock_position">${[['bottom', '底部悬浮'], ['left', '左侧悬浮']].map(([v, l]) => option(v, l, s.dock_position || 'bottom')).join('')}</select></label>
      <label class="field"><span>Dock 对齐</span><select name="dock_alignment">${[['start', '靠前'], ['center', '居中'], ['end', '靠后']].map(([v, l]) => option(v, l, s.dock_alignment || 'center')).join('')}</select></label>
      <label class="field"><span>按钮尺寸（px）</span><input name="dock_item_size" type="number" min="40" max="76" step="2" value="${Number(s.dock_item_size ?? 52)}" required></label>
      <label class="field"><span>图标尺寸（px）</span><input name="dock_icon_size" type="number" min="18" max="40" step="1" value="${Number(s.dock_icon_size ?? 24)}" required></label>
      <label class="field"><span>项目间距（px）</span><input name="dock_gap" type="number" min="0" max="18" step="1" value="${Number(s.dock_gap ?? 6)}" required></label>
      <label class="field"><span>玻璃背景强度（%）</span><input name="dock_background_strength" type="number" min="78" max="98" step="1" value="${Number(s.dock_background_strength ?? 90)}" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示全局 Dock</strong></span><input class="switch" role="switch" name="show_dock" type="checkbox" ${s.show_dock !== false ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>自动隐藏 Dock</strong></span><input class="switch" role="switch" name="dock_auto_hide" type="checkbox" ${s.dock_auto_hide === true ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><button class="button" type="button" data-go="display-desktop-editor">编排 Dock 固定应用</button><button class="button button--primary" type="submit">保存 Dock 设置</button></div>
    </form>`;
  } else if (group === 'motion') {
    contentHtml = `<div class="cn-settings-group-list">
      <button type="button" class="cn-settings-row" data-go="motion">
        <div class="cn-settings-row-main">${icon('play')}<div class="cn-settings-row-copy"><strong>大屏转场动效与预览</strong><small>打开动效实验室调整转场曲线与性能等级</small></div></div>
        <span class="cn-settings-row-value">${icon('chevron')}</span>
      </button>
    </div>`;
  } else if (group === 'sync') {
    const cmd = status?.pending_command || status?.latest_command || null;
    const lc = formatCommandLifecycle(cmd);
    contentHtml = `<div class="cn-settings-group-list">
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>当前终端</strong><small>${esc(selected?.terminal_name || '未选择')}</small></div><span class="cn-settings-row-value">${ctx.online ? '在线' : '离线'}</span></div>
      <div class="cn-settings-row" style="cursor:default"><div class="cn-settings-row-copy"><strong>最近命令状态</strong><small>${esc(cmd?.command_type || '无')}</small></div><span class="cn-settings-row-value">${esc(lc.label)}</span></div>
      <button type="button" class="cn-settings-row" data-go="devices"><div class="cn-settings-row-copy"><strong>终端管理与系统切换</strong><small>前往“更多 → 终端管理”切换系统或解绑设备</small></div><span class="cn-settings-row-value">${icon('chevron')}</span></button>
    </div>`;
  } else if (group === 'advanced') {
    const [snapRes, autoRes] = displayOsActive
      ? await Promise.all([
          api('/api/admin/display-os/snapshots').catch(() => ({ snapshots: [] })),
          api('/api/admin/display-automation/terminals').catch(() => ({ terminals: [] }))
        ])
      : [{ snapshots: [] }, { terminals: [] }];
    const snaps = snapRes.snapshots || [];
    const autos = autoRes.terminals || [];
    contentHtml = `<div class="cn-dc-stack">
      <section class="surface" style="padding:16px;border-radius:14px">
        <h3 style="margin:0 0 10px">配置快照（${snaps.length}）</h3>
        ${snaps.length ? list(snaps.slice(0, 15).map(item => listRow({ title: item.name, detail: `${item.scenes} 场景 · ${item.rules} 规则`, actions: `${button('差异', 'snapshot-diff', 'quiet', '', `data-id="${attr(item.id)}"`)}${button('应用', 'snapshot-apply', 'quiet', '', `data-id="${attr(item.id)}"`)}` }))) : '<p class="helper-text">暂无服务端配置快照。</p>'}
      </section>
      <section class="surface" style="padding:16px;border-radius:14px">
        <h3 style="margin:0 0 10px">终端自动化规则（${autos.length} 台终端）</h3>
        ${autos.length ? list(autos.map(item => listRow({ title: item.terminal_name, detail: `${item.rule_count} 条规则 · ${item.enabled_rules} 条启用`, meta: item.online ? '在线' : '离线' }))) : '<p class="helper-text">暂无绑定终端自动化信息。</p>'}
      </section>
    </div>`;
  } else {
    // Classic OS Appearance fallback
    contentHtml = `<form id="display-settings-form" class="form-grid surface" style="padding:16px;border-radius:14px">
      <label class="field"><span>Classic OS 主题</span><select name="theme">${[['dark', '深色'], ['light', '浅色'], ['system', '跟随系统']].map(([v, l]) => option(v, l, s.theme || 'dark')).join('')}</select></label>
      <label class="field"><span>知识标题字号（px）</span><input name="title_size" type="number" min="40" max="88" value="${Number(s.title_size || 58)}" required></label>
      <label class="field"><span>正文字号（px）</span><input name="body_size" type="number" min="20" max="54" value="${Number(s.body_size || 30)}" required></label>
      <label class="settings-row"><span class="settings-row__label"><strong>显示时钟</strong></span><input class="switch" role="switch" name="show_clock" type="checkbox" ${s.show_clock !== false ? 'checked' : ''}></label>
      <div class="cn-sticky-save-bar field--full"><button class="button button--primary" type="submit">保存 Classic OS 设置</button></div>
    </form>`;
  }

  return `<section class="cn-dc-stack">
    ${pageHeading(cat.label, `${selected?.terminal_name || '班级默认'} · ${systemName(activeSys)}`, button('返回设置中心', 'go-display-settings', 'quiet', 'back'))}
    <div class="cn-settings-shell cn-settings-shell--split">
      <div class="desktop-only">${sidebarHtml}</div>
      <div>${contentHtml}</div>
    </div>
  </section>`;
}

/**
 * 4. Level-2/3 Display Module Settings View (展示模块详细设置)
 */
export async function displayModuleSettingsView(params = {}) {
  const modId = String(params.module || 'overview');
  const mod = DISPLAY_MODULES.find(m => m.id === modId) || DISPLAY_MODULES[0];
  const ctx = await loadDisplayContext();
  const s = ctx.osConfig.settings || {};

  let fieldsHtml = '';
  if (modId === 'overview') {
    const ov = s.overview || {};
    fieldsHtml = `
      <label class="field"><span>总览布局模式</span><select name="overview_preset">${[['adaptive', '自适应信息网格（默认）'], ['structured', '规则信息网格'], ['clock-focused', '时钟主导']].map(([v, l]) => option(v, l, ov.preset || 'adaptive')).join('')}</select></label>
      <label class="settings-row"><span class="settings-row__label"><strong>自动隐藏空模块</strong></span><input class="switch" role="switch" name="overview_hide_empty" type="checkbox" ${ov.hide_empty === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>总览时钟显示秒数</strong></span><input class="switch" role="switch" name="overview_show_seconds" type="checkbox" ${ov.show_seconds === true ? 'checked' : ''}></label>`;
  } else if (modId === 'knowledge') {
    const kn = s.knowledge || {};
    fieldsHtml = `
      <label class="field"><span>默认展示模式</span><select name="knowledge_default_mode">${[['standard', '标准教学展示'], ['board', '知识展板'], ['immersive', '沉浸式阅读']].map(([v, l]) => option(v, l, kn.default_mode || 'standard')).join('')}</select></label>
      <label class="field"><span>大屏字号等级</span><select name="knowledge_font_scale">${[['compact', '紧凑'], ['standard', '标准（推荐）'], ['large', '超大远距']].map(([v, l]) => option(v, l, kn.font_scale || 'standard')).join('')}</select></label>
      <label class="field"><span>标题基准字号（px）</span><input name="title_size" type="number" min="32" max="96" step="2" value="${Number(s.title_size || 64)}" required></label>
      <label class="field"><span>正文基准字号（px）</span><input name="body_size" type="number" min="22" max="64" step="2" value="${Number(s.body_size || 38)}" required></label>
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
      <label class="settings-row"><span class="settings-row__label"><strong>媒体工具栏自动隐藏</strong></span><input class="switch" role="switch" name="media_capsule_auto_hide" type="checkbox" ${md.capsule_auto_hide === true ? 'checked' : ''}></label>
      <label class="settings-row"><span class="settings-row__label"><strong>媒体自动轮播</strong></span><input class="switch" role="switch" name="media_slideshow_enabled" type="checkbox" ${md.slideshow_enabled === true ? 'checked' : ''}></label>
      <div class="field field--full"><button type="button" class="button" data-go="media">打开媒体库管理资源</button></div>`;
  }

  return `<section class="cn-dc-stack">
    ${pageHeading(mod.label, `${ctx.selected?.terminal_name || '班级默认'} · 模块展示配置`, button('返回模块列表', 'go-display-modules', 'quiet', 'back'))}
    <form id="display-os-partial-form" data-partial-group="module:${attr(modId)}" class="form-grid surface" style="padding:16px;border-radius:14px">
      ${fieldsHtml}
      <div class="cn-sticky-save-bar field--full">
        <span class="helper-text">保存后合并写入当前目标终端配置</span>
        <button class="button button--primary" type="submit">保存模块配置</button>
      </div>
    </form>
  </section>`;
}

/**
 * 5. Level-3 Visual Desktop & Dock Editor (可视化桌面与 Dock 编辑器)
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
    ${pageHeading('桌面与 Dock 编排', `${ctx.selected?.terminal_name || '班级默认'} · 可视化排序与壁纸`, button('返回设置中心', 'go-display-settings', 'quiet', 'back'))}
    <form id="display-os-partial-form" data-partial-group="desktop-editor" class="cn-visual-editor-grid">
      <div class="surface" style="padding:16px;border-radius:14px">
        <div class="display-os-desktop-preview-heading" style="margin-bottom:10px"><strong>实时比例预览（16:9）</strong><span>编辑时本地即时更新，保存后同步大屏</span></div>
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
 * 6. System Switch Page under More -> 终端管理 -> 系统切换 (系统切换独立页)
 */
export async function displaySystemSwitchView() {
  const ctx = await loadDisplayContext();
  const { selected, osSystem, online } = ctx;
  const active = osSystem.active_system || 'classic';
  const desired = osSystem.desired_system || active;

  return `<section class="cn-dc-stack">
    ${pageHeading('终端系统切换', selected ? `${selected.terminal_name} · ${online ? '在线' : '离线'}` : '请先选择目标终端', button('选择终端', 'choose-target', '', 'device'))}

    <section class="cn-terminal-strip">
      <div class="cn-terminal-metric"><small>目标终端</small><strong>${esc(selected?.terminal_name || '未选择终端')}</strong></div>
      <div class="cn-terminal-metric"><small>连接状态</small>${online ? '<span class="cn-status-pill cn-status-pill--online">在线</span>' : '<span class="cn-status-pill cn-status-pill--offline">离线</span>'}</div>
      <div class="cn-terminal-metric"><small>当前运行系统</small><strong>${esc(systemName(active))}</strong></div>
      <div class="cn-terminal-metric"><small>目标系统</small><strong>${esc(systemName(desired))}</strong></div>
    </section>

    <section class="surface" style="padding:16px;border-radius:14px">
      <p class="helper-text" style="margin-top:0">Classic OS 与 Display OS 的外观、字号与布局配置相互独立，切换系统不会覆盖另一套系统的已保存设置。切换过程将在终端确认渲染完成后结束，离线时仅排队不会误报成功。</p>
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
          <small>Bento 启动器、融合上下文 Dock 与四视图媒体中心。</small>
        </button>
      </div>
    </section>
  </section>`;
}
