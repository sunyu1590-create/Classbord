import { state, updateState } from './state.js';

export const routes = {
  overview: { title: '总览', icon: 'home', level: 'primary', tab: 'overview' },
  knowledge: { title: '知识库', icon: 'book', level: 'primary', tab: 'knowledge' },
  display: { title: '展示控制', icon: 'monitor', level: 'primary', tab: 'display' },
  'display-app-panel': { title: '应用控制', icon: 'monitor', level: 'secondary', parent: 'display', tab: 'display' },
  'display-settings': { title: '终端设置', icon: 'settings', level: 'secondary', parent: 'display', tab: 'display' },
  'display-settings-group': { title: '设置详情', icon: 'settings', level: 'tertiary', parent: 'display-settings' },
  'display-module-settings': { title: '模块设置', icon: 'monitor', level: 'tertiary', parent: 'display-settings' },
  'display-desktop-editor': { title: '桌面与 Dock 编排', icon: 'grid', level: 'tertiary', parent: 'display-settings' },
  'display-system': { title: '终端系统切换', icon: 'monitor', level: 'tertiary', parent: 'devices' },
  features: { title: '功能中心', icon: 'grid', level: 'primary', tab: 'more' },
  editor: { title: '知识点编辑', icon: 'fileEdit', level: 'immersive', parent: 'knowledge' },
  drafts: { title: '草稿箱', icon: 'fileEdit', level: 'secondary', parent: 'knowledge', tab: 'knowledge' },
  scheduled: { title: '待发布', icon: 'clock', level: 'secondary', parent: 'knowledge', tab: 'knowledge' },
  trash: { title: '回收站', icon: 'trash', level: 'secondary', parent: 'knowledge', tab: 'knowledge' },
  classes: { title: '班级管理', icon: 'users', level: 'secondary', parent: 'features' },
  devices: { title: '终端管理', icon: 'device', level: 'secondary', parent: 'features' },
  courses: { title: '课程表', icon: 'calendar', level: 'secondary', parent: 'features' },
  tasks: { title: '学习任务', icon: 'task', level: 'secondary', parent: 'features' },
  announcements: { title: '班级公告', icon: 'bell', level: 'secondary', parent: 'features' },
  timers: { title: '课堂计时', icon: 'clock', level: 'secondary', parent: 'features' },
  exams: { title: '考试 / 自习模式', icon: 'clock', level: 'secondary', parent: 'display' },
  'class-board': { title: '班级日常看板', icon: 'users', level: 'secondary', parent: 'display' },
  'quick-upload': { title: '文件传输助手', icon: 'image', level: 'secondary', parent: 'display' },
  'fleet-health': { title: '多终端健康与批量', icon: 'device', level: 'secondary', parent: 'devices' },
  'homework-wall': { title: '作业黑板墙', icon: 'bookOpen', level: 'secondary', parent: 'display' },
  'campus-culture': { title: '班级文化与组件', icon: 'image', level: 'secondary', parent: 'display' },
  automations: { title: '场景自动化与监控', icon: 'clock', level: 'secondary', parent: 'devices' },
  'audit-backup': { title: '审计日志与备份', icon: 'history', level: 'secondary', parent: 'settings' },
  specialSchedule: { title: '临时调课', icon: 'calendar', level: 'secondary', parent: 'features' },
  media: { title: '媒体库', icon: 'image', level: 'secondary', parent: 'features' },
  plans: { title: '展示计划', icon: 'plan', level: 'secondary', parent: 'features' },
  scenarios: { title: '教学场景', icon: 'layers', level: 'secondary', parent: 'features' },
  whiteboard: { title: '电子白板', icon: 'board', level: 'immersive', parent: 'display' },
  layouts: { title: '信息布局设计器', icon: 'layers', level: 'immersive', parent: 'display' },
  'layout-editor': { title: '布局编辑器', icon: 'layers', level: 'immersive', parent: 'layouts' },
  clock: { title: '桌面时钟', icon: 'clock', level: 'secondary', parent: 'display' },
  queue: { title: '展示队列', icon: 'play', level: 'secondary', parent: 'display' },
  search: { title: '全局搜索', icon: 'search', level: 'secondary', parent: 'features' },
  settings: { title: '系统设置', icon: 'settings', level: 'secondary', parent: 'features' },
  security: { title: '管理员访问', icon: 'settings', level: 'tertiary', parent: 'settings' },
  runtime: { title: '运行环境', icon: 'globe', level: 'tertiary', parent: 'settings' },
  help: { title: '帮助中心', icon: 'bookOpen', level: 'secondary', parent: 'features' },
  about: { title: '关于 ClassNote', icon: 'bookOpen', level: 'secondary', parent: 'features' },
  'product-info': { title: '产品信息', icon: 'info', level: 'tertiary', parent: 'about' },
  'privacy-info': { title: '隐私说明', icon: 'lock', level: 'tertiary', parent: 'about' },
  motion: { title: '大屏转场动效', icon: 'layers', level: 'secondary', parent: 'display' },
  'release-history': { title: '版本更新记录', icon: 'history', level: 'tertiary', parent: 'about' },
  licenses: { title: '开源组件', icon: 'layers', level: 'tertiary', parent: 'about' },
  'component-studio': { title: '组件实验室', icon: 'settings', level: 'tertiary', parent: 'settings' },
};

export const primaryTabs = [
  { id: 'overview', label: '总览', icon: 'home' },
  { id: 'knowledge', label: '知识库', icon: 'book' },
  { id: 'create', label: '创建', icon: 'plus' },
  { id: 'display', label: '展示', icon: 'monitor' },
  { id: 'features', label: '更多', icon: 'grid' },
];

export const featureGroups = [
  { title: '内容管理', items: [
    ['drafts', '草稿箱', '草稿 编辑 未完成'], ['scheduled', '待发布', '定时发布'], ['trash', '回收站', '恢复 删除'], ['media', '媒体库', '图片 视频 PDF 文件']
  ] },
  { title: '教学管理', items: [
    ['courses', '课程表', '课程 周课表'], ['specialSchedule', '临时调课', '调课 代课'], ['tasks', '学习任务', '任务 截止'], ['announcements', '班级公告', '公告 提醒'], ['timers', '课堂计时', '倒计时 正计时'], ['exams', '考试专注模式', '考试 自习 锁屏'], ['class-board', '班级日常看板', '值日 倒数日 积分'], ['quick-upload', '文件传输助手', '扫码 临时媒体库 Word Excel PPT PDF 视频 文字 遥控'], ['homework-wall', '作业黑板墙', '作业 学科 布置'], ['campus-culture', '班级文化与组件', '每日一句 跑马灯 二维码 照片墙']
  ] },
  { title: '设备与展示', items: [
    ['classes', '班级管理', '班级 切换'], ['devices', '终端管理', '大屏 设备 配对'], ['fleet-health', '多终端健康与批量', '分组 批量 健康度'], ['automations', '场景自动化与监控', '定时 单双周 看门狗 实时快照'], ['display-system', '系统切换', 'Classic Display OS 切换'], ['plans', '展示计划', '定时 自动展示'], ['scenarios', '教学场景', '场景'], ['whiteboard', '电子白板', '白板 绘画'], ['layouts', '信息布局', '综合信息 设计器'], ['clock', '桌面时钟', '时钟 外观 壁纸 字体 自定义布局'], ['queue', '展示队列', '知识点 队列']
  ] },
  { title: '系统', items: [
    ['settings', '系统设置', '外观 主题 底栏'], ['runtime', '运行环境', '诊断 服务器'], ['audit-backup', '审计日志与备份', '日志 备份 恢复 快照'], ['help', '帮助中心', '使用说明'], ['about', '关于 ClassNote', '版本']
  ] },
];

export function navigate(route, params = {}, options = {}) {
  if (typeof route === 'string' && route.includes('?')) {
    const [path, query = ''] = route.split('?');
    route = path;
    params = { ...Object.fromEntries(new URLSearchParams(query)), ...params };
  }
  if (!routes[route]) route = 'overview';
  if (state.route) {
    const scroll = document.querySelector('#content-scroll')?.scrollTop || 0;
    state.routeState.set(state.route, { scroll, query: state.query });
  }
  const search = new URLSearchParams(params).toString();
  const href = `#/${route}${search ? `?${search}` : ''}`;
  if (options.replace) history.replaceState({ route, params }, '', href);
  else history.pushState({ route, params }, '', href);
  updateState({ route, query: params.q || '', busy: false });
  window.dispatchEvent(new CustomEvent('cn-navigate', { detail: { route, params } }));
}

export function parseLocation() {
  const legacyEdit = new URLSearchParams(location.search).get('edit');
  if (legacyEdit) return { route: 'editor', params: { id: legacyEdit } };
  const raw = location.hash.replace(/^#\/?/, '');
  if (!raw) return { route: 'overview', params: {} };
  const [path, query = ''] = raw.split('?');
  const route = Object.hasOwn(routes, path) ? path : 'overview';
  return { route, params: Object.fromEntries(new URLSearchParams(query)) };
}

export function back() {
  const page = routes[state.route];
  if (!page || page.level === 'primary') { navigate('overview'); return; }
  const parent = page.parent || 'overview';
  if (history.state?.route && history.state.route !== state.route) history.back();
  else navigate(parent);
}
