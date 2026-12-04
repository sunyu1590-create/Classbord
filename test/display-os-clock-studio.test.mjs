import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOCK_EFFECTS, CLOCK_STYLES, CLOCK_TABS, formatClockDate, formatClockValue, normalizeClockPreferences } from '../public/assets/display-os/clock-studio.js';

test('clock studio exposes eight distinct styles, six effects and five editor tabs', () => {
  assert.equal(CLOCK_STYLES.length, 8);
  assert.equal(new Set(CLOCK_STYLES.map(([id]) => id)).size, 8);
  assert.equal(CLOCK_EFFECTS.length, 6);
  assert.equal(new Set(CLOCK_EFFECTS.map(([id]) => id)).size, 6);
  assert.deepEqual(CLOCK_TABS.map(([id]) => id), ['style','background','layout','effect','components']);
});

test('clock preferences clamp sizes and reject unsafe wallpaper values', () => {
  const prefs = normalizeClockPreferences({style:'not-a-style',effect:'fake',size:999,weight:0,spacing:-99,background:'url(x)',wallpaper:'data:text/html,bad',hourCycle:'anything',showDate:false});
  assert.equal(prefs.style,'digital');
  assert.equal(prefs.effect,'crossfade');
  assert.equal(prefs.size,240);
  assert.equal(prefs.weight,200);
  assert.equal(prefs.spacing,-8);
  assert.equal(prefs.background,'light');
  assert.equal(prefs.wallpaper,'');
  assert.equal(prefs.hourCycle,'24');
  assert.equal(prefs.showDate,false);
});

test('clock formatting honors 12/24 hour, seconds, selected date fields and timezone', () => {
  const instant = new Date('2026-12-04T12:05:09.000Z');
  const base = normalizeClockPreferences({hourCycle:'24',showSeconds:false,showDate:true,showWeekday:false});
  const value24 = formatClockValue(instant,'UTC',base);
  const date = formatClockDate(instant,'UTC',base);
  assert.match(value24,/12.*05/);
  assert.doesNotMatch(value24,/09/);
  assert.match(date,/2026/);
  assert.doesNotMatch(date,/星期/);
  const value12 = formatClockValue(instant,'UTC',normalizeClockPreferences({hourCycle:'12',showSeconds:true}));
  assert.match(value12,/12.*05.*09/);
});
