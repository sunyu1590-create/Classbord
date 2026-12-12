const WEEKDAY = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function zonedParts(date, timeZone = 'Asia/Shanghai') {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    weekday: WEEKDAY[values.weekday] || 1,
    seconds: Number(values.hour || 0) * 3600 + Number(values.minute || 0) * 60 + Number(values.second || 0)
  };
}

function parseClock(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return -1;
  const hours = Number(match[1]), minutes = Number(match[2]), seconds = Number(match[3] || 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return -1;
  return hours * 3600 + minutes * 60 + seconds;
}

export function courseKey(course, index = 0) {
  return String(course?.id ?? `${course?.weekday || 0}:${course?.start_time || ''}:${course?.end_time || ''}:${course?.title || index}`);
}

function normalizeSchedule(courses = [], { previousDay = false } = {}) {
  const seen = new Set();
  return (Array.isArray(courses) ? courses : []).map((course, index) => {
    const start = parseClock(course?.start_time);
    const rawEnd = parseClock(course?.end_time);
    if (start < 0 || rawEnd < 0 || rawEnd === start) return null;
    const end = rawEnd < start ? rawEnd + 86400 : rawEnd;
    // A course crossing midnight belongs to the weekday on which it started.
    // Shift its clock interval into the previous-day window only when the
    // caller explicitly supplies the previous weekday's schedule.
    const normalizedStart = previousDay && end > 86400 ? start - 86400 : start;
    const normalizedEnd = previousDay && end > 86400 ? end - 86400 : end;
    const key = courseKey(course, index);
    if (seen.has(key)) return null;
    seen.add(key);
    return { course, key, start: normalizedStart, end: normalizedEnd, duration: end - start };
  }).filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end);
}

export function deriveCourseLifecycle(state = {}, now = new Date()) {
  const instant = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(instant.getTime())) return { state: 'unknown', courses: [], completedCount: 0, totalCount: 0 };
  const timeZone = String(state.settings?.time_zone || 'Asia/Shanghai');
  let local;
  try { local = zonedParts(instant, timeZone); }
  catch { local = zonedParts(instant, 'UTC'); }
  const today = Array.isArray(state.courses)
    ? state.courses
    : (Array.isArray(state.week_courses) ? state.week_courses.filter(item => Number(item.weekday) === local.weekday) : []);
  const nowSeconds = local.seconds;
  const yesterday = local.weekday === 1 ? 7 : local.weekday - 1;
  const previousOvernight = (Array.isArray(state.week_courses) ? state.week_courses : [])
    .filter(item => Number(item.weekday) === yesterday && parseClock(item?.end_time) < parseClock(item?.start_time))
    .filter(item => parseClock(item?.end_time) > nowSeconds);
  const courses = [
    ...normalizeSchedule(previousOvernight, { previousDay: true }),
    ...normalizeSchedule(today)
  ].filter((item, index, all) => all.findIndex(candidate => candidate.key === item.key) === index);
  courses.sort((a, b) => a.start - b.start || a.end - b.end);
  const current = courses.find(item => item.start <= nowSeconds && nowSeconds < item.end) || null;
  const next = courses.find(item => item.start > nowSeconds) || null;
  const completed = courses.filter(item => item.end <= nowSeconds);
  const finalEnd = courses.reduce((max, item) => Math.max(max, item.end), 0);
  let status = 'no-classes';
  if (current) status = current.end - nowSeconds <= 60 ? 'ending-soon' : 'in-class';
  else if (next) status = next.start - nowSeconds <= 120 ? 'starting-soon' : completed.length ? 'break' : 'before-class';
  else if (courses.length && nowSeconds >= finalEnd) status = 'finished';
  else if (courses.length) status = 'break';

  const activeCourse = current?.course || null;
  const targetCourse = activeCourse || next?.course || null;
  const elapsedSeconds = current ? Math.max(0, nowSeconds - current.start) : 0;
  const remainingSeconds = current ? Math.max(0, current.end - nowSeconds) : next ? Math.max(0, next.start - nowSeconds) : 0;
  const snapshot = {
    date: local.date,
    weekday: local.weekday,
    nowSeconds,
    state: status,
    courses: courses.map(item => ({ ...item, state: current?.key === item.key ? 'current' : item.end <= nowSeconds ? 'past' : 'upcoming' })),
    current: current ? { ...current, elapsedSeconds, remainingSeconds, progress: Math.max(0, Math.min(1, elapsedSeconds / current.duration)) } : null,
    next: next ? { ...next, secondsUntil: Math.max(0, next.start - nowSeconds) } : null,
    targetCourse,
    latestEnded: completed.at(-1) || null,
    completedCount: completed.length,
    totalCount: courses.length,
    durationSeconds: current?.duration || next?.duration || 0,
    elapsedSeconds,
    remainingSeconds,
    progress: current ? Math.max(0, Math.min(1, elapsedSeconds / current.duration)) : 0
  };
  snapshot.nextTeachingDay = findNextTeachingDay(state.week_courses, local.weekday);
  return snapshot;
}

function findNextTeachingDay(weekCourses, today) {
  const courses = Array.isArray(weekCourses) ? weekCourses : [];
  for (let distance = 1; distance <= 7; distance++) {
    const weekday = ((today - 1 + distance) % 7) + 1;
    const dayCourses = normalizeSchedule(courses.filter(course => Number(course.weekday) === weekday));
    if (dayCourses.length) return { weekday, courses: dayCourses.map(item => item.course) };
  }
  return null;
}

export function normalizeCourseAlertPreferences(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    enabled: source.enabled !== false,
    startLeadSeconds: Math.max(0, Math.min(900, Math.round(Number(source.startLeadSeconds ?? 120) || 0))),
    endLeadSeconds: Math.max(0, Math.min(600, Math.round(Number(source.endLeadSeconds ?? 60) || 0))),
    sound: source.sound === true
  };
}

export class CourseLifecycleService {
  constructor({ storage = null, key = 'classnote.display-os.course-events.v1' } = {}) {
    this.storage = storage;
    this.key = key;
    this.seen = new Set();
    this.previous = null;
    try {
      const records = JSON.parse(storage?.getItem(key) || '[]');
      if (Array.isArray(records)) this.seen = new Set(records.filter(item => item && Date.now() - item.at < 3 * 86400000).map(item => item.id));
    } catch {}
  }

  tick(state, now = new Date(), preferences = {}) {
    const snapshot = deriveCourseLifecycle(state, now);
    const prefs = normalizeCourseAlertPreferences(preferences);
    if (!prefs.enabled || snapshot.state === 'unknown') {
      this.previous = snapshot;
      return { snapshot, events: [] };
    }
    const events = [];
    const date = snapshot.date;
    const add = (kind, item) => {
      if (!item) return;
      const id = `${date}:${courseKey(item.course)}:${kind}`;
      if (this.seen.has(id)) return;
      this.seen.add(id);
      events.push({ id, kind, course: item.course, snapshot });
    };
    if (snapshot.next && prefs.startLeadSeconds > 0 && snapshot.next.secondsUntil <= prefs.startLeadSeconds && snapshot.next.secondsUntil > 0) add('starting-soon', snapshot.next);
    const priorNext = this.previous?.next;
    const currentChanged = snapshot.current && this.previous?.current?.key !== snapshot.current.key;
    const startEdgeObserved = Boolean(priorNext && snapshot.current && priorNext.key === snapshot.current.key && priorNext.secondsUntil > 0 && priorNext.secondsUntil <= Math.max(120, prefs.startLeadSeconds));
    if (snapshot.current && currentChanged && (snapshot.current.elapsedSeconds <= 15 || startEdgeObserved)) add('started', snapshot.current);
    if (snapshot.current && prefs.endLeadSeconds > 0 && snapshot.current.remainingSeconds <= prefs.endLeadSeconds && snapshot.current.remainingSeconds > 0) add('ending-soon', snapshot.current);
    const priorCurrent = this.previous?.current;
    if (priorCurrent && priorCurrent.key !== snapshot.current?.key && snapshot.nowSeconds >= priorCurrent.end && snapshot.nowSeconds - priorCurrent.end <= Math.max(120, prefs.endLeadSeconds + 60)) {
      add(snapshot.state === 'finished' ? 'day-finished' : 'ended', priorCurrent);
    }
    if (events.length) this.persist(now instanceof Date ? now.getTime() : Date.parse(now));
    this.previous = snapshot;
    return { snapshot, events };
  }

  persist(now = Date.now()) {
    if (!this.storage) return;
    try {
      const records = [...this.seen].slice(-200).map(id => ({ id, at: now }));
      this.storage.setItem(this.key, JSON.stringify(records));
    } catch {}
  }
}

export function formatCourseDuration(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(safe / 3600)).padStart(2, '0')}:${String(Math.floor(safe % 3600 / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
