const CATEGORIES = new Set(['announcement','system','network','control','resource','automation']);
const MAX_ITEMS = 80;

function safeText(value, max = 600) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    .replace(/\b(password|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[已隐藏]')
    .replace(/\b[A-Za-z0-9_-]{48,}\b/g, '[已隐藏]');
}

function readItems(storage, key) {
  try {
    const value = JSON.parse(storage?.getItem(key) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(item => item && typeof item.id === 'string' && CATEGORIES.has(item.category) && typeof item.title === 'string')
      .slice(0, MAX_ITEMS).map(item => {
        const timestamp=Date.parse(item.createdAt);
        if(!Number.isFinite(timestamp))return null;
        return {
          id:item.id,category:item.category,title:safeText(item.title,100),detail:safeText(item.detail),
          priority:item.priority==='important'?'important':'normal',createdAt:new Date(timestamp).toISOString(),
          read:item.read===true,repeats:Math.max(1,Math.min(999,Number(item.repeats)||1)),dedupeKey:safeText(item.dedupeKey,160)
        };
      }).filter(Boolean);
  } catch { return []; }
}

export class ActivityCenter {
  constructor({ storage = globalThis.localStorage, key = 'classnote.display-os.activity', now = () => Date.now() } = {}) {
    this.storage = storage;
    this.key = key;
    this.now = now;
    this.items = readItems(storage, key);
    this.listeners = new Set();
  }

  list({ query = '', category = '' } = {}) {
    const normalized = safeText(query, 120).toLocaleLowerCase();
    return this.items.filter(item => (!category || item.category === category) && (!normalized || `${item.title} ${item.detail}`.toLocaleLowerCase().includes(normalized))).map(item => ({ ...item }));
  }

  unreadCount() { return this.items.reduce((count, item) => count + (item.read ? 0 : 1), 0); }

  push({ category = 'system', title = '系统消息', detail = '', priority = 'normal', dedupeKey = '' } = {}) {
    if (!CATEGORIES.has(category)) return null;
    const safeTitle = safeText(title, 100) || '系统消息';
    const safeDetail = safeText(detail);
    const now = this.now();
    const existing = dedupeKey ? this.items.find(item => item.dedupeKey === dedupeKey && now - Date.parse(item.createdAt) <= 30000) : null;
    if (existing) {
      existing.createdAt = new Date(now).toISOString();
      existing.detail = safeDetail || existing.detail;
      existing.read = false;
      existing.repeats = Math.min(999, existing.repeats + 1);
      this.#commit();
      return { ...existing };
    }
    const item = {
      id:globalThis.crypto?.randomUUID?.() || `activity_${now}_${Math.random().toString(36).slice(2)}`,
      category,title:safeTitle,detail:safeDetail,priority:priority === 'important' ? 'important' : 'normal',
      createdAt:new Date(now).toISOString(),read:false,repeats:1,dedupeKey:safeText(dedupeKey, 160)
    };
    this.items.unshift(item);
    this.items.length = Math.min(this.items.length, MAX_ITEMS);
    this.#commit();
    return { ...item };
  }

  markRead(id) {
    const item = this.items.find(entry => entry.id === id);
    if (!item || item.read) return false;
    item.read = true; this.#commit(); return true;
  }

  dismiss(id) {
    const before = this.items.length;
    this.items = this.items.filter(item => item.id !== id);
    if (before === this.items.length) return false;
    this.#commit(); return true;
  }

  clear() { if (!this.items.length) return; this.items = []; this.#commit(); }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  #commit() {
    try { this.storage?.setItem(this.key, JSON.stringify(this.items)); } catch { /* The center remains available in memory if local storage is full. */ }
    for (const listener of this.listeners) { try { listener(this.list()); } catch { /* Subscribers cannot prevent activity persistence. */ } }
  }
}

export const ACTIVITY_CATEGORIES = Object.freeze([
  Object.freeze({ id:'announcement', label:'公告' }),
  Object.freeze({ id:'system', label:'系统' }),
  Object.freeze({ id:'network', label:'连接' }),
  Object.freeze({ id:'control', label:'控制' }),
  Object.freeze({ id:'resource', label:'资源' }),
  Object.freeze({ id:'automation', label:'自动化' })
]);
