const TYPES = new Set(['timer','course','announcement','media','automation']);

const safeText = (value, max = 100) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const timeMinutes = value => {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
};

function zonedParts(now, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone}).formatToParts(now);
    const fields = Object.fromEntries(parts.filter(item => item.type !== 'literal').map(item => [item.type,Number(item.value)]));
    return {hour:fields.hour || 0,minute:fields.minute || 0};
  } catch {
    return zonedParts(now,'UTC');
  }
}

function timerActivity(settings, now) {
  const status = settings.countdown_status || settings.timer_status || 'idle';
  if (!['running','paused','finished'].includes(status)) return null;
  const type = settings.timer_type || 'countdown';
  const target = Date.parse(settings.countdown_end_at || settings.countdown_target_at || '');
  const started = Date.parse(settings.timer_started_at || '');
  let seconds = null;
  if (status === 'finished') seconds = 0;
  else if (status === 'paused') seconds = Math.max(0,Math.floor(Number(settings.countdown_remaining_seconds ?? settings.timer_elapsed_seconds) || 0));
  else if (type === 'countup' || type === 'focus') {
    if (Number.isFinite(started)) seconds = Math.max(0,Math.floor(Number(settings.timer_elapsed_seconds) || 0) + (now.getTime() - started) / 1000);
    else if (Number.isFinite(target)) seconds = Math.max(0,Math.floor(Number(settings.timer_elapsed_seconds) || 0) + (now.getTime() - target) / 1000);
  } else if (Number.isFinite(target)) seconds = Math.max(0,Math.ceil((target - now.getTime()) / 1000));
  if (seconds == null || !Number.isFinite(seconds)) return {id:'timer',type:'timer',title:'课堂计时',detail:'计时正在运行，但当前没有可用的时间戳。',status,appId:'timer',priority:100,progress:null};
  const duration = Math.max(0,Number(settings.countdown_duration_seconds) || Number(settings.timer_duration_seconds) || 0);
  const elapsed = type === 'countup' || type === 'focus' ? seconds : Math.max(0,duration - seconds);
  const shown = `${String(Math.floor(seconds / 3600)).padStart(2,'0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
  return {id:'timer',type:'timer',title:safeText(settings.timer_title || settings.countdown_title || '课堂计时'),detail:status==='finished'?'计时已结束':status==='paused'?`已暂停 · ${shown}`:`${type==='countup'||type==='focus'?'已计时':'剩余'} ${shown}`,status,appId:'timer',priority:100,progress:duration>0?Math.max(0,Math.min(1,elapsed/duration)):null,remainingSeconds:seconds};
}

function courseActivity(state, now) {
  const courses = Array.isArray(state.courses) ? state.courses : [];
  if (!courses.length) return null;
  const timeZone = String(state.settings?.time_zone || 'Asia/Shanghai');
  const parts = zonedParts(now,timeZone);
  const minute = parts.hour * 60 + parts.minute;
  const sorted = courses.map(course => ({course,start:timeMinutes(course?.start_time),end:timeMinutes(course?.end_time)}))
    .filter(item => item.start >= 0 && item.end > item.start).sort((a,b) => a.start-b.start);
  const current = sorted.find(item => item.start <= minute && minute < item.end);
  if (current) return {id:'course',type:'course',title:`正在上课 · ${safeText(current.course.title || '课程',60)}`,detail:`预计 ${current.course.end_time} 下课`,status:'running',appId:'courses',priority:80,progress:(minute-current.start)/(current.end-current.start)};
  const next = sorted.find(item => item.start > minute);
  if (!next) return null;
  const minutes = next.start-minute;
  if (minutes > 60) return null;
  return {id:'course',type:'course',title:`下一节 · ${safeText(next.course.title || '课程',60)}`,detail:`${next.course.start_time} 开始 · ${minutes} 分钟后`,status:'upcoming',appId:'courses',priority:70,progress:null,minutesUntil:minutes};
}

function automationActivity(history, now) {
  const item = Array.isArray(history) ? history[0] : null;
  if (!item || now.getTime() - Number(item.createdAt || 0) > 15 * 60_000) return null;
  if (!['pending','running','failed','success'].includes(item.status)) return null;
  if (item.status === 'success' && now.getTime() - Number(item.finishedAt || item.createdAt || 0) > 90_000) return null;
  const statusText = item.status === 'pending' ? '等待本机执行' : item.status === 'running' ? '正在执行' : item.status === 'failed' ? '执行失败，可手动重试' : '刚刚完成';
  return {id:'automation',type:'automation',title:safeText(item.ruleName || '自动化任务'),detail:safeText(item.detail || statusText,180) || statusText,status:item.status,appId:'scenes',sceneId:safeText(item.sceneId,96),priority:item.status==='failed'?95:50,progress:null};
}

/** Derive Display OS live activities only from current runtime/server state. */
export function buildLiveActivities({state={},now=new Date(),activeApp='home',mediaPlaying=false,media=null,automationHistory=[]}={}) {
  const instant = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(instant.getTime())) return [];
  const activities = [];
  const timer = timerActivity(state.settings || {},instant);
  if (timer) activities.push(timer);
  const course = courseActivity(state,instant);
  if (course) activities.push(course);
  if (state.announcement && typeof state.announcement === 'object') {
    activities.push({id:'announcement',type:'announcement',title:safeText(state.announcement.title || '班级公告'),detail:'正在此终端展示',status:'displaying',appId:'announcements',priority:60,progress:null});
  }
  if (media && media.active) {
    const duration = Number(media.duration);
    const current = Number(media.currentTime);
    const progress = Number.isFinite(duration) && duration > 0 && Number.isFinite(current) ? Math.max(0, Math.min(1, current / duration)) : null;
    const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;
    const detail = media.error ? `播放失败：${safeText(media.error, 120)}` : media.ended ? '播放已完成' : progress == null ? (media.playing ? '正在播放，时长未知' : '已暂停，时长未知') : `${clock(current)} / ${clock(duration)} · ${media.playing ? '播放中' : '已暂停'}`;
    activities.push({id:'media',type:'media',title:safeText(media.title || '媒体播放',80),detail,status:media.error?'failed':media.ended?'finished':media.playing?'playing':'paused',appId:'media',priority:90,progress,finishedAt:media.endedAt || 0});
  } else if (mediaPlaying) activities.push({id:'media',type:'media',title:'正在播放媒体',detail:'播放器已开始播放，但尚未报告时长',status:'playing',appId:'media',priority:90,progress:null});
  const automation = automationActivity(automationHistory,instant);
  if (automation) activities.push(automation);
  return activities.sort((a,b) => b.priority-a.priority);
}

export function normalizeLiveActivityPreferences(value={}) {
  const source=value&&typeof value==='object'?value:{};
  const types=source.types&&typeof source.types==='object'?source.types:{};
  return {
    enabled:source.enabled!==false,
    types:Object.fromEntries([...TYPES].map(type=>[type,types[type]!==false])),
    position:source.position==='top'?'top':'above-dock',
    hideFinished:source.hideFinished!==false,
    autoHideSeconds:Math.max(30,Math.min(600,Math.round(Number(source.autoHideSeconds)||120)))
  };
}

export function filterLiveActivities(activities,preferences,now=new Date()) {
  const prefs=normalizeLiveActivityPreferences(preferences);
  if(!prefs.enabled)return [];
  const instant=now instanceof Date?now:new Date(now);
  return (Array.isArray(activities)?activities:[]).filter(activity=>{
    if(!TYPES.has(activity?.type)||prefs.types[activity.type]===false)return false;
    if(activity.status==='finished'&&prefs.hideFinished&&instant.getTime()-Number(activity.finishedAt||activity.createdAt||instant.getTime())>prefs.autoHideSeconds*1000)return false;
    return true;
  });
}
