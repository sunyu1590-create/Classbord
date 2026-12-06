import { deriveCourseLifecycle } from './course-lifecycle.js';

const WIDGETS = Object.freeze({
  clock: '桌面时钟',
  date: '日期与星期',
  course: '课程表',
  countdown: '课堂计时',
  tasks: '学习任务',
  announcement: '班级公告',
  today: '今日知识点',
  latest: '历史知识点',
  text: '自定义文字',
  image: '自定义图片',
  qr: '二维码',
  weather: '天气'
});

export const INFORMATION_WIDGET_TYPES = Object.freeze(Object.keys(WIDGETS));

export function defaultInformationWidgets() {
  return [
    { id:'default-clock', type:'clock', x:0, y:1, w:55, h:24, title:'', settings:{}, style_config:{show_background:false}, z_index:1 },
    { id:'default-date', type:'date', x:59, y:2, w:39, h:13, title:'', settings:{}, style_config:{show_background:false}, z_index:1 },
    { id:'default-course', type:'course', x:59, y:18, w:39, h:31, title:'今日课程', settings:{view:'timeline'}, style_config:{}, z_index:1 },
    { id:'default-today', type:'today', x:0, y:29, w:56, h:34, title:'今日知识', settings:{}, style_config:{}, z_index:1 },
    { id:'default-tasks', type:'tasks', x:0, y:66, w:47, h:32, title:'学习任务', settings:{}, style_config:{}, z_index:1 },
    { id:'default-announcement', type:'announcement', x:50, y:66, w:48, h:32, title:'班级公告', settings:{}, style_config:{}, z_index:1 }
  ];
}

function dateParts(now, timeZone) {
  try {
    return Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      year:'numeric', month:'2-digit', day:'2-digit', timeZone
    }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  } catch {
    return Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      year:'numeric', month:'2-digit', day:'2-digit', timeZone:'UTC'
    }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  }
}

function formatTime(now, timeZone, options) {
  try { return new Intl.DateTimeFormat('zh-CN', { ...options, timeZone }).format(now); }
  catch { return new Intl.DateTimeFormat('zh-CN', { ...options, timeZone:'UTC' }).format(now); }
}

function clockMinutes(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', { hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone }).formatToParts(now);
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
  return (values.hour || 0) * 60 + (values.minute || 0);
}

function timeMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

function normalizeEntries(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter(entry => entry && entry.id != null)
    .slice()
    .sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.id) - Number(a.id));
}

function countdownValue(settings, now) {
  const status = settings.countdown_status || settings.timer_status || 'idle';
  const type = settings.timer_type || 'countdown';
  let seconds = null;
  if (type === 'countup') {
    const start = Date.parse(settings.timer_started_at || '');
    seconds = Math.max(0, Number(settings.timer_elapsed_seconds) || 0) + (status === 'running' && Number.isFinite(start) ? Math.floor((now.getTime() - start) / 1000) : 0);
  } else if (type === 'date' || settings.countdown_mode === 'date') {
    const target = Date.parse(settings.countdown_target_at || settings.countdown_end_at || '');
    if (Number.isFinite(target)) seconds = Math.max(0, Math.ceil((target - now.getTime()) / 1000));
  } else if (status === 'running') {
    const end = Date.parse(settings.countdown_end_at || '');
    if (Number.isFinite(end)) seconds = Math.max(0, Math.ceil((end - now.getTime()) / 1000));
  } else if (status === 'paused') seconds = Math.max(0, Number(settings.countdown_remaining_seconds) || 0);

  if (seconds === null) return status === 'finished' ? '计时已结束' : status === 'idle' ? '尚未开始' : '计时状态暂不可用';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const remainder = seconds % 60;
  return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(remainder).padStart(2,'0')}`;
}

function courseModel(widget, state, now, timeZone) {
  const settings = widget.settings || {};
  const view = ['today','current','next','timeline','week'].includes(settings.view) ? settings.view : 'today';
  const lifecycle = deriveCourseLifecycle(state, now);
  const today = lifecycle.courses;
  const current = lifecycle.current?.course || null;
  const next = lifecycle.next?.course || null;
  if (view === 'week') {
    const days = Array.from({length:7}, (_,index) => ({ weekday:index+1, courses:(state.week_courses || []).filter(course => Number(course.weekday) === index+1).slice().sort((a,b) => timeMinutes(a.start_time)-timeMinutes(b.start_time)) }));
    return { kind:'week', view, days };
  }
  if (view === 'current') return { kind:'selected-course', label:'当前课程', course:current, lifecycle:lifecycle.state, progress:lifecycle.progress, remainingSeconds:lifecycle.remainingSeconds, empty:lifecycle.state==='no-classes'?'今天没有课程安排。':'当前没有正在进行的课程。' };
  if (view === 'next') return { kind:'selected-course', label:'下一节课程', course:next, lifecycle:lifecycle.state, remainingSeconds:lifecycle.next?.secondsUntil||0, empty:lifecycle.state==='no-classes'?'今天没有课程安排。':'今天没有下一节课程。' };
  if (view === 'today') {
    const selected = current || next;
    return { kind:'selected-course', label:current ? '当前课程' : next ? '下一节课程' : lifecycle.state==='break'?'课间休息':'今日课程', course:selected, lifecycle:lifecycle.state, progress:lifecycle.progress, remainingSeconds:lifecycle.remainingSeconds, completedCount:lifecycle.completedCount, totalCount:lifecycle.totalCount, empty:lifecycle.state==='no-classes'?'今天没有课程安排。':lifecycle.state==='finished'?'今天的课程已结束。':'当前没有正在进行的课程。' };
  }
  return { kind:'timeline', courses:today.map(item=>({ ...item.course, lifecycleState:item.state, key:item.key })), currentId:current?.id ?? null, nextId:next?.id ?? null, minute:lifecycle.nowSeconds/60, lifecycle:lifecycle.state, remainingSeconds:lifecycle.remainingSeconds, empty:lifecycle.state==='no-classes'?'今天没有课程安排。':'今日课程已结束。' };
}

export function informationWidgetModel(widget, { state = {}, entries = [], now = new Date(), knowledgeStatus = 'loaded' } = {}) {
  const settings = state.settings || {};
  const timeZone = String(settings.time_zone || 'Asia/Shanghai');
  const localDate = String(state.local_date || `${dateParts(now,timeZone).year}-${dateParts(now,timeZone).month}-${dateParts(now,timeZone).day}`).slice(0,10);
  const knowledge = normalizeEntries(entries);
  const todayEntry = knowledge.find(entry => String(entry.date || '').slice(0,10) === localDate) || null;
  const latestEntry = knowledge[0] || null;
  const base = { type:widget.type, title:String(widget.title || WIDGETS[widget.type] || '组件'), state:'ready' };

  if (widget.type === 'clock') return { ...base, kind:'text', value:formatTime(now,timeZone,{hour:'2-digit',minute:'2-digit',hour12:false}), live:'clock' };
  if (widget.type === 'date') return { ...base, kind:'text', value:`${formatTime(now,timeZone,{year:'numeric',month:'long',day:'numeric'})} · ${formatTime(now,timeZone,{weekday:'long'})}`, live:'date' };
  if (widget.type === 'course') return { ...base, ...courseModel(widget,state,now,timeZone) };
  if (widget.type === 'countdown') return { ...base, kind:'countdown', value:countdownValue(settings,now), live:'countdown' };
  if (widget.type === 'tasks') return { ...base, kind:'tasks', items:(Array.isArray(state.tasks)?state.tasks:[]).slice(0,6), empty:'当前没有待展示任务。' };
  if (widget.type === 'announcement') return { ...base, kind:'announcement', item:state.announcement || null, empty:'当前没有正在展示的公告。' };
  if (widget.type === 'today' || widget.type === 'latest') {
    const entry = widget.type === 'today' ? todayEntry : latestEntry;
    const empty = knowledgeStatus === 'error' ? '知识内容暂时无法读取。' : widget.type === 'today' ? '今天还没有正式知识记录。' : '当前没有历史知识记录。';
    return { ...base, kind:'knowledge', item:entry, empty };
  }
  if (widget.type === 'text') return { ...base, kind:'text', value:String(widget.settings?.text || '') };
  if (widget.type === 'image') {
    const url = String(widget.settings?.url || '');
    return { ...base, kind:'image', url:/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(url) ? url : '', empty:'图片资源不可用。' };
  }
  if (widget.type === 'qr') return { ...base, kind:'qr', value:String(widget.settings?.value || '') };
  if (widget.type === 'weather') return { ...base, kind:'weather', weather:state.weather || null, empty:'天气数据暂不可用。' };
  return { ...base, kind:'empty', empty:'此组件类型暂不支持。' };
}

export function informationWidgetGeometry(widget) {
  const x = Math.max(0, Math.min(97, Number(widget.x) || 0));
  const y = Math.max(0, Math.min(97, Number(widget.y) || 0));
  const width = Math.max(3, Math.min(100-x, Number(widget.w) || 30));
  const height = Math.max(3, Math.min(100-y, Number(widget.h) || 20));
  return { left:`${2+x*.958}%`, top:`${2+y*.958}%`, width:`${width*.958}%`, height:`${height*.958}%`, zIndex:String(Math.max(0,Math.min(999,Math.round(Number(widget.z_index)||0)))) };
}
