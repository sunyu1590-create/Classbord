export const CLOCK_STYLES = Object.freeze([
  ['digital','极简数字'],['flip','经典翻页'],['analog','模拟表盘'],['oversized','超大数字'],
  ['wallpaper','壁纸时钟'],['pixel','像素时钟'],['outline','轮廓时钟'],['information','信息时钟']
]);
export const CLOCK_EFFECTS = Object.freeze([
  ['roll','数字滚动'],['flip','机械翻页'],['crossfade','叠化'],['blur','模糊'],['elastic','弹性缩放'],['none','无动画']
]);
export const CLOCK_TABS = Object.freeze([
  ['style','样式'],['background','背景'],['layout','布局'],['effect','效果'],['components','组件']
]);

const STYLES = new Set(CLOCK_STYLES.map(([id]) => id));
const EFFECTS = new Set(CLOCK_EFFECTS.map(([id]) => id));
const COLORS = new Set(['light','dark','warm','blue','green','wallpaper']);
const clamp = (value,min,max,fallback) => Math.min(max,Math.max(min,Number.isFinite(Number(value))?Number(value):fallback));

export function normalizeClockPreferences(value = {}) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    style:STYLES.has(source.style)?source.style:'digital',
    effect:EFFECTS.has(source.effect)?source.effect:'crossfade',
    background:COLORS.has(source.background)?source.background:'light',
    wallpaper:/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(source.wallpaper||'')) && String(source.wallpaper).length<=2_800_000?String(source.wallpaper):'',
    hourCycle:source.hourCycle==='12'?'12':'24',
    showSeconds:Boolean(source.showSeconds),
    showDate:source.showDate!==false,
    showWeekday:source.showWeekday!==false,
    showNextCourse:Boolean(source.showNextCourse),
    showAnnouncement:Boolean(source.showAnnouncement),
    showCountdown:Boolean(source.showCountdown),
    size:clamp(source.size,72,240,150),
    weight:clamp(source.weight,200,700,400),
    spacing:clamp(source.spacing,-8,12,-3)
  };
}

export function formatClockValue(now, timeZone, preferences) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      hour:'2-digit',minute:'2-digit',...(preferences.showSeconds?{second:'2-digit'}:{}),
      hourCycle:preferences.hourCycle==='12'?'h12':'h23',timeZone
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat('zh-CN', {
      hour:'2-digit',minute:'2-digit',...(preferences.showSeconds?{second:'2-digit'}:{}),
      hourCycle:preferences.hourCycle==='12'?'h12':'h23',timeZone:'UTC'
    }).format(now);
  }
}

export function formatClockDate(now, timeZone, preferences) {
  if (!preferences.showDate && !preferences.showWeekday) return '';
  const options = {};
  if (preferences.showDate) Object.assign(options,{year:'numeric',month:'long',day:'numeric'});
  if (preferences.showWeekday) options.weekday='long';
  try { return new Intl.DateTimeFormat('zh-CN',{...options,timeZone}).format(now); }
  catch { return new Intl.DateTimeFormat('zh-CN',{...options,timeZone:'UTC'}).format(now); }
}
