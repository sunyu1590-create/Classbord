import { deriveCourseLifecycle } from './course-lifecycle.js';

export const OVERVIEW_LAYOUT_PRESETS = Object.freeze([
  { id: 'adaptive', label: '自适应信息网格', description: '按内容量与启用状态动态分配列宽，空模块自动收起或隐藏' },
  { id: 'structured', label: '规则信息网格', description: '固定 12 列教学信息网格，模块位置始终稳定' },
  { id: 'clock-focused', label: '时钟主导', description: '左侧大号时间与当前课程，右侧纵列展示知识、任务与公告' }
]);

export const DEFAULT_OVERVIEW_MODULES = Object.freeze([
  { id: 'clock', label: '时钟与日期', enabled: true, size: 'normal', priority: 1 },
  { id: 'course', label: '当前课程', enabled: true, size: 'normal', priority: 2 },
  { id: 'knowledge', label: '今日知识', enabled: true, size: 'normal', priority: 3 },
  { id: 'tasks', label: '学习任务', enabled: true, size: 'normal', priority: 4 },
  { id: 'announcement', label: '班级公告', enabled: true, size: 'normal', priority: 5 }
]);

export function normalizeOverviewConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const preset = ['adaptive', 'structured', 'clock-focused'].includes(source.preset)
    ? source.preset
    : 'adaptive';
  const hideEmpty = source.hide_empty === true;
  const showSeconds = source.show_seconds === true;
  const showDate = source.show_date !== false;
  const showWeekday = source.show_weekday !== false;
  const rawModules = Array.isArray(source.modules) ? source.modules : [];
  const byId = new Map(rawModules.filter(m => m && m.id).map(m => [String(m.id), m]));
  const modules = DEFAULT_OVERVIEW_MODULES.map((def, index) => {
    const custom = byId.get(def.id) || {};
    return {
      id: def.id,
      label: def.label,
      enabled: custom.enabled !== false,
      size: ['compact', 'normal', 'large'].includes(custom.size) ? custom.size : def.size,
      priority: Number.isFinite(Number(custom.priority)) ? Number(custom.priority) : index + 1
    };
  }).sort((a, b) => a.priority - b.priority);
  return { preset, hide_empty: hideEmpty, show_seconds: showSeconds, show_date: showDate, show_weekday: showWeekday, modules };
}

function localDateString(now, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(now);
    const map = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function formatClockParts(now, timeZone, showSeconds) {
  const opts = { hour: '2-digit', minute: '2-digit', ...(showSeconds ? { second: '2-digit' } : {}), hourCycle: 'h23', timeZone };
  let formatted;
  try { formatted = new Intl.DateTimeFormat('en-GB', opts).format(now); }
  catch { formatted = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(now); }
  const dateText = (() => {
    try { return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone }).format(now); }
    catch { return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(now); }
  })();
  const weekdayText = (() => {
    try { return new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone }).format(now); }
    catch { return new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' }).format(now); }
  })();
  return { timeText: formatted, dateText, weekdayText };
}

export function buildOverviewModel({ state = {}, entries = [], overviewConfig = {}, now = new Date() } = {}) {
  const cfg = normalizeOverviewConfig(overviewConfig);
  const timeZone = String(state.settings?.time_zone || 'Asia/Shanghai');
  const localDate = String(state.local_date || localDateString(now, timeZone)).slice(0, 10);
  const clock = formatClockParts(now, timeZone, cfg.show_seconds);
  const lifecycle = deriveCourseLifecycle(state, now);

  const sortedEntries = (Array.isArray(entries) ? entries : [])
    .filter(e => e && e.id != null)
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.id) - Number(a.id));
  const todayEntry = sortedEntries.find(e => String(e.date || '').slice(0, 10) === localDate) || sortedEntries[0] || null;

  const tasks = (Array.isArray(state.tasks) ? state.tasks : []).filter(t => t && t.status !== 'completed');
  const announcements = Array.isArray(state.announcements) && state.announcements.length
    ? state.announcements
    : (state.announcement ? [state.announcement] : []);
  const activeAnnouncement = announcements[0] || null;

  const moduleData = {
    clock: {
      id: 'clock',
      hasContent: true,
      timeText: clock.timeText,
      dateText: cfg.show_date ? clock.dateText : '',
      weekdayText: cfg.show_weekday ? clock.weekdayText : '',
      className: String(state.class_info?.name || '')
    },
    course: {
      id: 'course',
      hasContent: lifecycle.totalCount > 0,
      lifecycle,
      current: lifecycle.current,
      next: lifecycle.next,
      state: lifecycle.state
    },
    knowledge: {
      id: 'knowledge',
      hasContent: Boolean(todayEntry),
      entry: todayEntry,
      isToday: Boolean(todayEntry && String(todayEntry.date || '').slice(0, 10) === localDate),
      totalCount: sortedEntries.length
    },
    tasks: {
      id: 'tasks',
      hasContent: tasks.length > 0,
      items: tasks.slice(0, 5),
      totalCount: tasks.length
    },
    announcement: {
      id: 'announcement',
      hasContent: Boolean(activeAnnouncement),
      item: activeAnnouncement,
      totalCount: announcements.length
    }
  };

  const enabledModules = cfg.modules.filter(m => m.enabled);
  const visibleModules = enabledModules.filter(m => {
    if (m.id === 'clock') return true;
    if (!cfg.hide_empty) return true;
    return moduleData[m.id]?.hasContent;
  });

  // Compute 12-column spans for primary row (clock + course) and secondary row (knowledge, tasks, announcement)
  const primaryIds = new Set(['clock', 'course']);
  const primary = visibleModules.filter(m => primaryIds.has(m.id));
  const secondary = visibleModules.filter(m => !primaryIds.has(m.id));

  const spans = {};
  if (cfg.preset === 'structured') {
    spans.clock = primary.some(m => m.id === 'course') ? 6 : 12;
    spans.course = primary.some(m => m.id === 'clock') ? 6 : 12;
    const secSpan = secondary.length ? Math.floor(12 / secondary.length) : 12;
    for (const m of secondary) spans[m.id] = secSpan;
  } else if (cfg.preset === 'adaptive') {
    const hasCourse = primary.some(m => m.id === 'course');
    const courseEmpty = !moduleData.course.hasContent;
    spans.clock = !hasCourse ? 12 : courseEmpty ? 7 : 6;
    spans.course = primary.some(m => m.id === 'clock') ? 12 - spans.clock : 12;
    if (secondary.length === 1) {
      spans[secondary[0].id] = 12;
    } else if (secondary.length === 2) {
      const [a, b] = secondary;
      const aRich = moduleData[a.id]?.hasContent && a.id === 'knowledge';
      const bRich = moduleData[b.id]?.hasContent && b.id === 'knowledge';
      spans[a.id] = aRich && !moduleData[b.id]?.hasContent ? 8 : !moduleData[a.id]?.hasContent && bRich ? 4 : 6;
      spans[b.id] = 12 - spans[a.id];
    } else if (secondary.length === 3) {
      const richCount = secondary.filter(m => moduleData[m.id]?.hasContent).length;
      if (richCount === 1) {
        for (const m of secondary) spans[m.id] = moduleData[m.id]?.hasContent ? 6 : 3;
      } else {
        spans[secondary[0].id] = secondary[0].id === 'knowledge' && moduleData.knowledge.hasContent ? 6 : 4;
        const rem = 12 - spans[secondary[0].id];
        spans[secondary[1].id] = Math.floor(rem / 2);
        spans[secondary[2].id] = rem - spans[secondary[1].id];
      }
    }
  } else {
    // clock-focused
    for (const m of visibleModules) spans[m.id] = 12;
  }

  return {
    config: cfg,
    preset: cfg.preset,
    primary,
    secondary,
    visibleModules,
    spans,
    data: moduleData,
    allEmpty: !moduleData.course.hasContent && !moduleData.knowledge.hasContent && !moduleData.tasks.hasContent && !moduleData.announcement.hasContent
  };
}
