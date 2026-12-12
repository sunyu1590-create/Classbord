/**
 * Unified Feature Registry & Config Schema for ClassNote / ClassBoard
 * Shared across Mobile Admin, Desktop Admin, Display OS, and Classic OS.
 */

export const DISPLAY_OS_APP_IDS = Object.freeze([
  'knowledge', 'information', 'courses', 'clock',
  'whiteboard', 'media', 'timer', 'announcements'
]);

export const DISPLAY_OS_APP_META = Object.freeze({
  home: { id: 'home', label: '桌面启动器', icon: 'home', category: 'system' },
  information: { id: 'information', label: '综合信息', icon: 'layers', category: 'module', bentoSize: 'large' },
  knowledge: { id: 'knowledge', label: '知识展示', icon: 'book', category: 'module', bentoSize: 'large' },
  courses: { id: 'courses', label: '课程与事件', icon: 'calendar', category: 'module', bentoSize: 'compact' },
  clock: { id: 'clock', label: '桌面时钟', icon: 'clock', category: 'module', bentoSize: 'compact' },
  whiteboard: { id: 'whiteboard', label: '电子白板', icon: 'board', category: 'module', bentoSize: 'compact' },
  media: { id: 'media', label: '媒体库', icon: 'image', category: 'module', bentoSize: 'compact' },
  timer: { id: 'timer', label: '课堂计时', icon: 'clock', category: 'module', bentoSize: 'compact' },
  announcements: { id: 'announcements', label: '班级公告', icon: 'bell', category: 'module', bentoSize: 'compact' }
});

export const SETTINGS_CATEGORIES = Object.freeze([
  { id: 'appearance', label: '系统外观', icon: 'sun', description: '主题、风格、排版字号、顶栏与品牌显示', systems: ['display-os', 'classic'] },
  { id: 'playback', label: '播放与翻页', icon: 'play', description: '默认模式、空内容策略、自动翻页、轮播与时区', systems: ['classic'] },
  { id: 'controls', label: '交互与工具栏', icon: 'monitor', description: '本地触控权限、工具栏常驻与自动隐藏、图片缩放', systems: ['classic'] },
  { id: 'desktop', label: '桌面与启动器', icon: 'grid', description: 'Bento 启动器应用排序、图标、间距与壁纸轮播', systems: ['display-os'] },
  { id: 'dock', label: '导航与 Dock', icon: 'layers', description: '位置、对齐、尺寸、上下文模式与自动隐藏', systems: ['display-os'] },
  { id: 'modules', label: '展示模块', icon: 'monitor', description: '知识、总览、课程、时钟、白板、媒体、计时、公告', systems: ['display-os', 'classic'] },
  { id: 'motion', label: '动效与转场', icon: 'play', description: '独立转场效果、动效级别、时长与减少动态效果', systems: ['display-os', 'classic'] },
  { id: 'eyecare', label: '护眼与节能', icon: 'sun', description: '低蓝光暖色滤镜、软件调光、防烧屏微位移与定时息屏', systems: ['display-os', 'classic'] },
  { id: 'sync', label: '连接与同步', icon: 'refresh', description: '终端心跳、画面回传与离线命令策略', systems: ['display-os', 'classic'] },
  { id: 'advanced', label: '预设、历史与快照', icon: 'settings', description: 'Classic 撤销/预设管理 · Display OS 配置快照与自动化', systems: ['display-os', 'classic'] }
]);

export const DISPLAY_MODULES = Object.freeze([
  { id: 'overview', label: '总览（综合信息）', icon: 'layers', description: '自适应网格、时钟主导布局与空模块隐藏', systems: ['display-os', 'classic'] },
  { id: 'knowledge', label: '知识展示', icon: 'book', description: '标准教学、展板、沉浸模式、字号与轮播', systems: ['display-os', 'classic'] },
  { id: 'courses', label: '课程与事件', icon: 'calendar', description: '今日、时间轴、专注、完整周与下一教学日', systems: ['display-os', 'classic'] },
  { id: 'clock', label: '桌面时钟', icon: 'clock', description: '表盘样式、日期、秒数与壁纸编辑', systems: ['display-os', 'classic'], route: 'clock' },
  { id: 'whiteboard', label: '电子白板', icon: 'board', description: '画笔、橡皮、页面控制与远程协作', systems: ['display-os', 'classic'], route: 'whiteboard' },
  { id: 'media', label: '媒体展示', icon: 'image', description: '单图、网格、蜂窝、胶片、缩放与轮播', systems: ['display-os', 'classic'] },
  { id: 'timer', label: '课堂计时', icon: 'clock', description: '倒计时、正计时与结束提醒', systems: ['display-os', 'classic'], route: 'timers' },
  { id: 'announcements', label: '班级公告', icon: 'bell', description: '横幅、滚动条、弹窗与轮播展示', systems: ['display-os', 'classic'], route: 'announcements' }
]);

export const FEATURE_REGISTRY = Object.freeze([
  { id: 'theme', category: 'appearance', label: '外观主题', type: 'enum', options: [['light', '浅色'], ['dark', '深色']], defaultValue: 'light', systems: ['display-os'], keywords: '主题 浅色 深色 暗黑' },
  { id: 'topbar_style', category: 'appearance', label: '顶栏样式', type: 'enum', options: [['minimal', '极简'], ['pill', '胶囊'], ['separated', '分离信息']], defaultValue: 'minimal', systems: ['display-os'], keywords: '顶栏 顶部 系统栏' },
  { id: 'show_topbar', category: 'appearance', label: '显示顶部系统栏', type: 'boolean', defaultValue: true, systems: ['display-os'], keywords: '顶栏 隐藏 显示' },
  { id: 'show_clock', category: 'appearance', label: '顶栏显示时钟', type: 'boolean', defaultValue: true, systems: ['display-os', 'classic'], keywords: '时钟 时间' },
  { id: 'show_class', category: 'appearance', label: '顶栏显示班级名', type: 'boolean', defaultValue: true, systems: ['display-os'], keywords: '班级 名称' },
  { id: 'startup_app', category: 'desktop', label: '启动默认应用', type: 'enum', options: [['home', '桌面启动器'], ['information', '综合信息'], ['knowledge', '知识展示'], ['courses', '课程表'], ['clock', '桌面时钟'], ['media', '媒体库'], ['whiteboard', '电子白板'], ['timer', '课堂计时'], ['announcements', '班级公告']], defaultValue: 'home', systems: ['display-os'], keywords: '启动 默认 首页' },
  { id: 'desktop_grid_columns', category: 'desktop', label: '启动器列数', type: 'number', min: 3, max: 10, step: 1, defaultValue: 6, systems: ['display-os'], keywords: '桌面 列数 网格' },
  { id: 'desktop_icon_size', category: 'desktop', label: '桌面图标尺寸', type: 'number', min: 40, max: 96, step: 2, unit: 'px', defaultValue: 64, systems: ['display-os'], keywords: '图标 大小' },
  { id: 'desktop_tile_gap', category: 'desktop', label: '桌面网格间距', type: 'number', min: 4, max: 32, step: 2, unit: 'px', defaultValue: 16, systems: ['display-os'], keywords: '间距 网格' },
  { id: 'desktop_labels_visible', category: 'desktop', label: '显示应用名称', type: 'boolean', defaultValue: true, systems: ['display-os'], keywords: '名称 标签' },
  { id: 'dock_position', category: 'dock', label: 'Dock 位置', type: 'enum', options: [['bottom', '底部悬浮'], ['left', '左侧悬浮']], defaultValue: 'bottom', systems: ['display-os'], keywords: 'dock 位置 底部 左侧' },
  { id: 'dock_alignment', category: 'dock', label: 'Dock 对齐方式', type: 'enum', options: [['start', '靠前'], ['center', '居中'], ['end', '靠后']], defaultValue: 'center', systems: ['display-os'], keywords: 'dock 对齐' },
  { id: 'dock_item_size', category: 'dock', label: 'Dock 按钮尺寸', type: 'number', min: 40, max: 76, step: 2, unit: 'px', defaultValue: 52, systems: ['display-os'], keywords: 'dock 按钮 尺寸' },
  { id: 'dock_icon_size', category: 'dock', label: 'Dock 图标尺寸', type: 'number', min: 18, max: 40, step: 1, unit: 'px', defaultValue: 24, systems: ['display-os'], keywords: 'dock 图标' },
  { id: 'dock_gap', category: 'dock', label: 'Dock 项目间距', type: 'number', min: 0, max: 18, step: 1, unit: 'px', defaultValue: 6, systems: ['display-os'], keywords: 'dock 间距' },
  { id: 'dock_background_strength', category: 'dock', label: '固态玻璃背景强度', type: 'number', min: 78, max: 98, step: 1, unit: '%', defaultValue: 90, systems: ['display-os'], keywords: '玻璃 透明 模糊' },
  { id: 'show_dock', category: 'dock', label: '显示全局 Dock', type: 'boolean', defaultValue: true, systems: ['display-os'], keywords: 'dock 显示 隐藏' },
  { id: 'dock_auto_hide', category: 'dock', label: '自动隐藏 Dock', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: 'dock 自动隐藏 沉浸' },
  { id: 'overview.preset', category: 'modules', module: 'overview', label: '总览布局模式', type: 'enum', options: [['adaptive', '自适应信息网格'], ['structured', '规则信息网格'], ['clock-focused', '时钟主导']], defaultValue: 'adaptive', systems: ['display-os'], keywords: '总览 网格 时钟主导' },
  { id: 'overview.hide_empty', category: 'modules', module: 'overview', label: '总览隐藏空模块', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: '总览 空模块 隐藏' },
  { id: 'overview.show_seconds', category: 'modules', module: 'overview', label: '总览时钟显示秒数', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: '总览 时钟 秒数' },
  { id: 'knowledge.default_mode', category: 'modules', module: 'knowledge', label: '知识展示默认模式', type: 'enum', options: [['standard', '标准教学展示'], ['board', '知识展板'], ['immersive', '沉浸式阅读']], defaultValue: 'standard', systems: ['display-os'], keywords: '知识 标准 展板 沉浸' },
  { id: 'knowledge.font_scale', category: 'modules', module: 'knowledge', label: '知识大屏字号等级', type: 'enum', options: [['compact', '紧凑'], ['standard', '标准'], ['large', '超大远距']], defaultValue: 'standard', systems: ['display-os'], keywords: '知识 字号 字体' },
  { id: 'knowledge.carousel_enabled', category: 'modules', module: 'knowledge', label: '知识自动轮播', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: '知识 轮播 自动翻页' },
  { id: 'title_size', category: 'modules', module: 'knowledge', label: '知识标题字号', type: 'number', min: 32, max: 96, step: 2, unit: 'px', defaultValue: 64, systems: ['display-os', 'classic'], keywords: '标题 字号' },
  { id: 'body_size', category: 'modules', module: 'knowledge', label: '知识正文字号', type: 'number', min: 22, max: 64, step: 2, unit: 'px', defaultValue: 38, systems: ['display-os', 'classic'], keywords: '正文 字号' },
  { id: 'course_default_view', category: 'modules', module: 'courses', label: '课程默认视图', type: 'enum', options: [['today', '今日课程'], ['timeline', '时间轴'], ['focus', '专注计时'], ['week', '完整周课表'], ['next', '下一教学日']], defaultValue: 'today', systems: ['display-os'], keywords: '课程 今日 时间轴 专注 周课表 下一教学日' },
  { id: 'media.default_view', category: 'modules', module: 'media', label: '媒体默认视图', type: 'enum', options: [['single', '单媒体'], ['grid', '网格'], ['honeycomb', '蜂窝'], ['filmstrip', '胶片']], defaultValue: 'single', systems: ['display-os'], keywords: '媒体 单图 网格 蜂窝 胶片' },
  { id: 'media.default_fit', category: 'modules', module: 'media', label: '图片默认填充方式', type: 'enum', options: [['contain', '完整包含'], ['cover', '铺满裁切']], defaultValue: 'contain', systems: ['display-os'], keywords: '媒体 适应 填充 裁切' },
  { id: 'media.capsule_auto_hide', category: 'modules', module: 'media', label: '媒体工具栏自动隐藏', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: '媒体 工具栏 自动隐藏' },
  { id: 'media.slideshow_enabled', category: 'modules', module: 'media', label: '媒体自动轮播', type: 'boolean', defaultValue: false, systems: ['display-os'], keywords: '媒体 轮播 幻灯片' },
  { id: 'reading_layout', category: 'modules', module: 'knowledge', label: '阅读分栏排版', type: 'enum', options: [['editorial', '编辑排版'], ['full', '单栏全宽'], ['dual', '双栏目录']], defaultValue: 'editorial', systems: ['display-os'], keywords: '阅读 分栏 排版' },
  { id: 'motion.effect', category: 'motion', label: 'Display OS 转场效果', type: 'enum', defaultValue: 'spatial-focus', systems: ['display-os'], keywords: '动效 转场 切换' },
  { id: 'classic.theme', category: 'appearance', label: 'Classic OS 外观主题', type: 'enum', defaultValue: 'dark', systems: ['classic'], keywords: '经典 主题 深色 浅色' },
  { id: 'display_style', category: 'appearance', label: '大屏视觉风格', type: 'enum', defaultValue: 'classic', systems: ['classic'], keywords: '风格 经典 极简' },
  { id: 'line_height', category: 'appearance', label: '正文行高', type: 'number', defaultValue: 1.7, systems: ['classic'], keywords: '行高 排版 行距' },
  { id: 'library_visible', category: 'appearance', label: '显示知识库侧栏', type: 'boolean', defaultValue: true, systems: ['classic'], keywords: '侧栏 知识库 列表' },
  { id: 'auto_page_turn', category: 'playback', label: '自动翻页', type: 'boolean', defaultValue: false, systems: ['classic'], keywords: '自动翻页 翻页 间隔' },
  { id: 'empty_strategy', category: 'playback', label: '无今日知识策略', type: 'enum', defaultValue: 'latest', systems: ['classic'], keywords: '空状态 最近一条' },
  { id: 'local_controls_enabled', category: 'controls', label: '允许终端本地控制', type: 'boolean', defaultValue: true, systems: ['classic'], keywords: '本地控制 触控 锁定' },
  { id: 'toolbar_fixed_visible', category: 'controls', label: '工具栏常驻显示', type: 'boolean', defaultValue: false, systems: ['classic'], keywords: '工具栏 常驻 自动隐藏' },
  { id: 'image_zoom_enabled', category: 'modules', module: 'media', label: '图片缩放与双击放大', type: 'boolean', defaultValue: true, systems: ['classic'], keywords: '图片 缩放 放大' },
  { id: 'whiteboard_smoothing', category: 'modules', module: 'whiteboard', label: '白板笔迹平滑与手写笔', type: 'enum', defaultValue: 'standard', systems: ['classic'], keywords: '白板 笔迹 手写笔 手指' }
]);

export function searchSettingsFeatures(query = '', activeSystem = 'display-os') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  return FEATURE_REGISTRY.filter(item => {
    if (!item.systems.includes(activeSystem)) return false;
    return `${item.label} ${item.keywords || ''} ${item.id}`.toLowerCase().includes(q);
  });
}

export function validateDesktopAndDockConfig({
  desktop_app_ids = [],
  dock_app_ids = [],
  startup_app = 'home',
  show_topbar = true,
  show_dock = true
} = {}) {
  const errors = [];
  const validSet = new Set(DISPLAY_OS_APP_IDS);
  const cleanDesktop = [...new Set((Array.isArray(desktop_app_ids) ? desktop_app_ids : []).map(String).filter(id => validSet.has(id)))];
  const cleanDock = [...new Set((Array.isArray(dock_app_ids) ? dock_app_ids : []).map(String).filter(id => validSet.has(id)))];

  if (!cleanDesktop.length) errors.push('桌面启动器至少需要保留 1 个应用入口。');
  if (show_dock && !cleanDock.length) errors.push('开启 Dock 时至少需要固定 1 个应用。');
  if (!show_topbar && !show_dock && startup_app !== 'home') {
    errors.push('不能同时隐藏顶栏和 Dock 且启动到非桌面应用，以免无法恢复导航。');
  }
  if (startup_app !== 'home' && !cleanDesktop.includes(startup_app) && !cleanDock.includes(startup_app)) {
    errors.push('启动应用必须在桌面或 Dock 中可见。');
  }
  return { valid: errors.length === 0, errors, desktop_app_ids: cleanDesktop, dock_app_ids: cleanDock };
}

export const COMMAND_LIFECYCLE_LABELS = Object.freeze({
  submitted: '已提交',
  pending: '服务端已接受',
  received: '终端已接收',
  executing: '终端执行中',
  applied: '渲染完成',
  confirmed: '画面已确认',
  failed: '执行失败',
  timeout: '等待超时',
  cancelled: '已取消'
});

export function formatCommandLifecycle(command = null, frameMeta = null) {
  if (!command) return { phase: 'idle', label: '暂无命令记录', frameConfirmed: false };
  const raw = String(command.status || 'pending');
  const frameMatches = Boolean(
    frameMeta?.available &&
    frameMeta?.command_id &&
    command.command_id &&
    frameMeta.command_id === command.command_id
  );
  if (raw === 'applied' && frameMatches) {
    return { phase: 'confirmed', label: COMMAND_LIFECYCLE_LABELS.confirmed, frameConfirmed: true };
  }
  if (raw === 'applied') {
    return { phase: 'applied', label: `${COMMAND_LIFECYCLE_LABELS.applied}（画面待确认）`, frameConfirmed: false };
  }
  return {
    phase: raw,
    label: COMMAND_LIFECYCLE_LABELS[raw] || raw,
    frameConfirmed: false
  };
}
