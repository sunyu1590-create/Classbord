import assert from 'node:assert/strict';
import test from 'node:test';
import { CourseLifecycleService, deriveCourseLifecycle, formatCourseDuration, normalizeCourseAlertPreferences } from '../public/assets/display-os/course-lifecycle.js';

const course = (id, title, start_time, end_time, weekday = 5) => ({ id, title, start_time, end_time, weekday });

test('course snapshot derives actual current, next, elapsed, remaining and progress from the classroom timezone', () => {
  const state = {
    settings: { time_zone: 'Asia/Shanghai' },
    courses: [course(1, '语文', '09:00', '09:40'), course(2, '数学', '10:00', '10:45')]
  };
  const snapshot = deriveCourseLifecycle(state, new Date('2026-12-04T01:20:00.000Z'));
  assert.equal(snapshot.date, '2026-12-04');
  assert.equal(snapshot.weekday, 5);
  assert.equal(snapshot.state, 'in-class');
  assert.equal(snapshot.current.course.title, '语文');
  assert.equal(snapshot.current.elapsedSeconds, 1200);
  assert.equal(snapshot.current.remainingSeconds, 1200);
  assert.equal(snapshot.current.progress, .5);
  assert.equal(snapshot.next.course.title, '数学');
  assert.equal(snapshot.completedCount, 0);
  assert.equal(snapshot.totalCount, 2);
});

test('status boundaries cover before class, start and end warnings, breaks and the last class', () => {
  const state = { settings: { time_zone: 'Asia/Shanghai' }, courses: [course(1, '科学', '09:30', '10:00'), course(2, '阅读', '10:20', '10:50')] };
  assert.equal(deriveCourseLifecycle(state, new Date('2026-12-04T00:00:00Z')).state, 'before-class');
  assert.equal(deriveCourseLifecycle(state, new Date('2026-12-04T01:28:30Z')).state, 'starting-soon');
  assert.equal(deriveCourseLifecycle(state, new Date('2026-12-04T01:59:30Z')).state, 'ending-soon');
  assert.equal(deriveCourseLifecycle(state, new Date('2026-12-04T02:05:00Z')).state, 'break');
  assert.equal(deriveCourseLifecycle(state, new Date('2026-12-04T03:00:00Z')).state, 'finished');
  assert.equal(deriveCourseLifecycle({ ...state, courses: [] }, new Date('2026-12-04T03:00:00Z')).state, 'no-classes');
});

test('a previous weekday overnight course continues accurately after midnight', () => {
  const state = {
    settings: { time_zone: 'Asia/Shanghai' }, courses: [],
    week_courses: [course(4, '晚自习', '23:00', '01:00', 1)]
  };
  const snapshot = deriveCourseLifecycle(state, new Date('2026-12-07T16:30:00.000Z')); // Tuesday 00:30 in Shanghai
  assert.equal(snapshot.weekday, 2);
  assert.equal(snapshot.state, 'in-class');
  assert.equal(snapshot.current.course.title, '晚自习');
  assert.equal(snapshot.current.duration, 7200);
  assert.equal(snapshot.current.elapsedSeconds, 5400);
  assert.equal(snapshot.current.remainingSeconds, 1800);
  assert.equal(snapshot.current.progress, .75);
});

test('next teaching day only uses actual weekly course records and duration never goes negative', () => {
  const state = { courses: [], week_courses: [course(1, '音乐', '11:00', '11:40', 1)] };
  const snapshot = deriveCourseLifecycle(state, new Date('2026-12-04T01:00:00Z'));
  assert.equal(snapshot.state, 'no-classes');
  assert.equal(snapshot.nextTeachingDay.weekday, 1);
  assert.equal(snapshot.nextTeachingDay.courses[0].title, '音乐');
  assert.equal(deriveCourseLifecycle({ courses: [], week_courses: [] }, new Date('2026-12-04T01:00:00Z')).nextTeachingDay, null);
  assert.equal(formatCourseDuration(-9), '00:00:00');
});

test('course alert preferences are bounded and lifecycle events emit once at real edges', () => {
  const prefs = normalizeCourseAlertPreferences({ startLeadSeconds: 5000, endLeadSeconds: -10, sound: true });
  assert.equal(prefs.startLeadSeconds, 900);
  assert.equal(prefs.endLeadSeconds, 0);
  assert.equal(prefs.sound, true);
  const saved = new Map();
  const storage = { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) };
  const service = new CourseLifecycleService({ storage, key: 'events' });
  const state = { settings: { time_zone: 'Asia/Shanghai' }, courses: [course(8, '数学', '09:30', '10:00')] };
  assert.deepEqual(service.tick(state, new Date('2026-12-04T01:28:30Z')).events.map(event => event.kind), ['starting-soon']);
  assert.deepEqual(service.tick(state, new Date('2026-12-04T01:28:35Z')).events, []);
  assert.deepEqual(service.tick(state, new Date('2026-12-04T01:30:03Z')).events.map(event => event.kind), ['started']);
  assert.deepEqual(service.tick(state, new Date('2026-12-04T01:30:04Z')).events, []);
  assert.ok(saved.has('events'));
});

test('course boundary notifications survive a throttled clock tick and do not invent breaks', () => {
  const service = new CourseLifecycleService();
  const state = { settings: { time_zone: 'Asia/Shanghai' }, courses: [course(12, '语文', '09:00', '09:40'), course(13, '数学', '09:40', '10:20')] };
  service.tick(state, new Date('2026-12-04T01:39:00Z'));
  const boundary = service.tick(state, new Date('2026-12-04T01:40:45Z'));
  assert.deepEqual(boundary.events.map(event => event.kind), ['started', 'ended']);
  assert.equal(boundary.snapshot.current.course.title, '数学');
  const lateEnd = new CourseLifecycleService();
  lateEnd.tick({ ...state, courses: [state.courses[0]] }, new Date('2026-12-04T01:39:50Z'));
  assert.deepEqual(lateEnd.tick({ ...state, courses: [state.courses[0]] }, new Date('2026-12-04T01:41:10Z')).events.map(event => event.kind), ['day-finished']);
});
