const STYLES = new Set(['banner', 'fullscreen', 'ticker', 'widget', 'legacy']);
const PRIORITY_ORDER = { urgent: 3, important: 2, normal: 1 };
const MAX_REMINDERS = 5;

const safeText = (value, max = 200) => String(value ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

function timestamp(value) {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeAnnouncementQueue(items = [], now = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  return list
    .filter(item => item && typeof item === 'object' && Number.isSafeInteger(Number(item.id)) && safeText(item.title))
    .map(item => {
      const presentation = item.presentation && typeof item.presentation === 'object' ? item.presentation : {};
      const expiresAt = timestamp(presentation.expires_at || item.expires_at);
      return {
        id: Number(item.id),
        title: safeText(item.title, 120),
        content: safeText(item.content, 4000),
        category: safeText(item.category || presentation.category || 'daily', 24),
        publishedAt: timestamp(item.published_at || item.scheduled_at),
        expiresAt,
        style: STYLES.has(presentation.style) ? presentation.style : 'legacy',
        priority: PRIORITY_ORDER[presentation.priority || item.priority] ? (presentation.priority || item.priority) : 'normal',
        pinned: presentation.pinned === true || item.pinned === 1,
        durationSeconds: Math.max(0, Math.min(86400, Number(presentation.duration_seconds ?? item.display_duration_seconds) || 0)),
        reminderEnabled: presentation.reminder_enabled === true || item.reminder_enabled === 1,
        reminderSeconds: Math.max(0, Math.min(3600, Number(presentation.reminder_seconds ?? item.reminder_duration_seconds) || 0)),
        raw: item
      };
    })
    .filter(item => !item.expiresAt || item.expiresAt > now)
    .sort((a, b) => (PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]) || (Number(b.pinned) - Number(a.pinned)) || (a.publishedAt - b.publishedAt) || (a.id - b.id));
}

/**
 * Terminal-side announcement queue. It never marks an announcement as read and
 * never mutates the whiteboard document. A fullscreen takeover records the
 * previous app so the caller can restore it only when the teacher has not
 * changed content manually in the meantime.
 */
export class DisplayAnnouncementCenter {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.queue = [];
    this.records = new Map();
    this.active = null;
    this.takeover = null;
    this.lastRestore = null;
  }

  #record(id) {
    if (!this.records.has(id)) this.records.set(id, { firstShownAt: 0, lastShownAt: 0, completedAt: 0, reminderCount: 0, dismissed: false });
    return this.records.get(id);
  }

  #expired(item, now) { return item.expiresAt > 0 && item.expiresAt <= now; }

  #canShow(item, now) {
    const record = this.#record(item.id);
    if (record.dismissed || this.#expired(item, now)) return false;
    if (record.completedAt) {
      if (!item.reminderEnabled || !item.reminderSeconds || record.reminderCount >= MAX_REMINDERS) return false;
      return now - record.completedAt >= item.reminderSeconds * 1000;
    }
    return true;
  }

  sync(items, context = {}) {
    const now = this.now();
    this.queue = normalizeAnnouncementQueue(items, now);
    this.#reconcile(context, now);
    return this.snapshot();
  }

  tick(context = {}) {
    this.#reconcile(context, this.now());
    return this.snapshot();
  }

  #finishActive(reason, context, now) {
    const active = this.active;
    if (!active) return;
    const record = this.#record(active.id);
    record.completedAt = now;
    if (active.reminder) record.reminderCount += 1;
    this.active = null;
    if (active.style === 'fullscreen' && this.takeover) {
      const manual = Number(context.manualOverrideAt || 0) > this.takeover.at;
      const stillSameApp = context.activeApp === this.takeover.app;
      this.lastRestore = { at: now, id: active.id, reason, restoreTo: manual || !stillSameApp ? null : this.takeover.app, manualOverride: manual };
      this.takeover = null;
    }
  }

  #reconcile(context, now) {
    if (this.active) {
      const item = this.queue.find(entry => entry.id === this.active.id);
      if (!item || this.#expired(item, now)) {
        this.#finishActive('expired', context, now);
      } else {
        const style = item.style === 'fullscreen' && context.whiteboardActive ? 'banner' : item.style;
        this.active.style = style;
        this.active.endsAt = item.durationSeconds > 0 ? this.active.startedAt + item.durationSeconds * 1000 : 0;
        if (this.active.endsAt && now >= this.active.endsAt) this.#finishActive('duration', context, now);
      }
      if (this.active) return;
    }
    const next = this.queue.find(item => this.#canShow(item, now));
    if (!next) return;
    const record = this.#record(next.id);
    const reminder = Boolean(record.completedAt);
    record.firstShownAt = record.firstShownAt || now;
    record.lastShownAt = now;
    const style = next.style === 'fullscreen' && context.whiteboardActive ? 'banner' : next.style;
    this.active = {
      id: next.id,
      item: next,
      style,
      reminder,
      startedAt: now,
      endsAt: next.durationSeconds > 0 ? now + next.durationSeconds * 1000 : 0
    };
    if (style === 'fullscreen') this.takeover = { app: context.activeApp || 'home', at: now, id: next.id };
  }

  dismiss(id, context = {}) {
    const record = this.#record(Number(id));
    record.dismissed = true;
    const now = this.now();
    if (this.active?.id === Number(id)) {
      this.#finishActive('dismissed', context, now);
      this.#reconcile(context, now);
    }
    return this.snapshot();
  }

  consumeRestore() {
    const restore = this.lastRestore;
    this.lastRestore = null;
    return restore;
  }

  snapshot() {
    return {
      active: this.active ? {
        id: this.active.id,
        style: this.active.style,
        reminder: this.active.reminder,
        startedAt: this.active.startedAt,
        endsAt: this.active.endsAt,
        item: this.active.item
      } : null,
      queue: this.queue.map(item => {
        const record = this.#record(item.id);
        return { id: item.id, title: item.title, style: item.style, priority: item.priority, dismissed: record.dismissed, completed: Boolean(record.completedAt), reminders: record.reminderCount };
      }),
      takeover: this.takeover ? { ...this.takeover } : null,
      lastRestore: this.lastRestore ? { ...this.lastRestore } : null
    };
  }
}

export const DISPLAY_ANNOUNCEMENT_STYLES = Object.freeze([
  Object.freeze({ id:'banner', label:'顶部横幅', description:'不遮挡主要内容，适合常规通知。' }),
  Object.freeze({ id:'fullscreen', label:'全屏公告', description:'白板使用期间自动降级为横幅，避免打断书写。' }),
  Object.freeze({ id:'ticker', label:'底部滚动', description:'单行滚动显示，适合简短提醒。' }),
  Object.freeze({ id:'widget', label:'综合信息组件', description:'在综合信息页作为组件展示；其他应用内以卡片呈现。' })
]);
