export const state = {
  session: null,
  csrf: '',
  route: 'overview',
  routeState: new Map(),
  data: new Map(),
  classId: 'default',
  classes: [],
  devices: [],
  targetId: '',
  theme: 'system',
  tabStyle: 'comfortable',
  quickCreateOpen: false,
  query: '',
  page: 0,
  pageSize: 40,
  busy: false,
};

export function storageKey(name) { return `classnote.admin-v2.${state.classId}.${name}`; }
export function readStored(name, fallback = null) {
  try { const value = localStorage.getItem(storageKey(name)); return value === null ? fallback : JSON.parse(value); }
  catch { return fallback; }
}
export function writeStored(name, value) {
  try { localStorage.setItem(storageKey(name), JSON.stringify(value)); } catch {}
}

export function updateState(patch) {
  Object.assign(state, patch);
  window.dispatchEvent(new CustomEvent('cn-state-change', { detail: patch }));
}
