const ASSETS = JSON.parse('__CLASSNOTE_ASSET_JSON__');
const decodedAssetBodies = new Map();

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_TITLE = 300;
const MAX_CONTENT = 100000;
const SESSION_COOKIE = 'classnote.sid';
const SESSION_TTL = 14 * 24 * 60 * 60;
const backupOperations = new Map();
const encoder = new TextEncoder();
const DEFAULT_EYECARE_CONFIG = Object.freeze({
  enabled: false,
  warm_filter_percent: 0,
  dim_percent: 0,
  pixel_shift_enabled: false,
  auto_night_enabled: false,
  auto_night_start: '19:00',
  auto_night_end: '07:00',
  sleep_enabled: false,
  sleep_start: '22:30',
  sleep_end: '06:30'
});

function validateEyecareConfig(input, current = DEFAULT_EYECARE_CONFIG) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ...DEFAULT_EYECARE_CONFIG, ...(current || {}) };
  const base = { ...DEFAULT_EYECARE_CONFIG, ...(current || {}) };
  const hhmm = (v, fallback) => (typeof v === 'string' && /^d{2}:d{2}$/.test(v.trim()) ? v.trim() : fallback);
  const clamp = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  return {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : Boolean(base.enabled),
    warm_filter_percent: clamp(input.warm_filter_percent ?? base.warm_filter_percent, 0, 50, base.warm_filter_percent),
    dim_percent: clamp(input.dim_percent ?? base.dim_percent, 0, 60, base.dim_percent),
    pixel_shift_enabled: input.pixel_shift_enabled !== undefined ? Boolean(input.pixel_shift_enabled) : Boolean(base.pixel_shift_enabled),
    auto_night_enabled: input.auto_night_enabled !== undefined ? Boolean(input.auto_night_enabled) : Boolean(base.auto_night_enabled),
    auto_night_start: hhmm(input.auto_night_start, base.auto_night_start),
    auto_night_end: hhmm(input.auto_night_end, base.auto_night_end),
    sleep_enabled: input.sleep_enabled !== undefined ? Boolean(input.sleep_enabled) : Boolean(base.sleep_enabled),
    sleep_start: hhmm(input.sleep_start, base.sleep_start),
    sleep_end: hhmm(input.sleep_end, base.sleep_end)
  };
}

const DISPLAY_OS_DEFAULT_CONFIG = Object.freeze({
  schema_version: 2, theme: 'light', topbar_style: 'minimal', dock_position: 'bottom', dock_alignment: 'center',
  dock_item_size: 52, dock_icon_size: 24, dock_gap: 6, dock_background_strength: 90, show_topbar: true, show_dock: true, dock_auto_hide: false,
  desktop_grid_columns: 6, desktop_icon_size: 64, desktop_tile_gap: 16, desktop_labels_visible: true,
  desktop_wallpaper_id: '', desktop_wallpaper_cycle_ids: [], desktop_wallpaper_cycle_seconds: 600,
  show_clock: true, show_class: true, startup_app: 'home', reading_layout: 'editorial', title_size: 64, body_size: 38,
  course_default_view: 'today',
  overview: { preset: 'adaptive', hide_empty: false, show_seconds: false, show_date: true, show_weekday: true },
  knowledge: { default_mode: 'standard', font_scale: 'standard', show_date: true, carousel_enabled: false, carousel_interval_seconds: 20 },
  media: { default_view: 'single', default_fit: 'contain', capsule_auto_hide: false, slideshow_enabled: false, slideshow_interval_seconds: 12 },
  motion: { enabled: true, effect: 'spatial-focus', profile: 'balanced', duration_ms: 850, intensity: 65, respect_reduced_motion: true },
  eyecare: { ...DEFAULT_EYECARE_CONFIG },
  desktop_app_ids: ['knowledge','information','courses','clock','whiteboard','media','timer','announcements'],
  dock_app_ids: ['knowledge','information','courses','clock','whiteboard','media','timer','announcements']
});
const DISPLAY_OS_APPS = new Set(['home','knowledge','information','courses','clock','whiteboard','media','timer','announcements']);
const DISPLAY_OS_REGISTERED_APPS = new Set([...DISPLAY_OS_APPS,'scenes','diagnostics','settings']);
const DISPLAY_OS_APP_CATALOG = Object.freeze([
  { id:'home', name:'桌面', windowable:false },
  { id:'knowledge', name:'知识展示', windowable:true },
  { id:'information', name:'综合信息', windowable:true },
  { id:'courses', name:'课程表', windowable:true },
  { id:'clock', name:'桌面时钟', windowable:true },
  { id:'whiteboard', name:'电子白板', windowable:false, exclusiveSurface:true },
  { id:'media', name:'媒体播放器', windowable:true, mediaExclusive:true },
  { id:'timer', name:'课堂计时', windowable:true },
  { id:'announcements', name:'班级公告', windowable:true },
  { id:'scenes', name:'教学场景', windowable:true },
  { id:'diagnostics', name:'系统诊断', windowable:true },
  { id:'settings', name:'系统设置', windowable:false }
]);
const DISPLAY_OS_RUNTIME_CAPABILITIES = new Set([
  'apps.open','apps.return-home','windows.multiwindow','windows.side-by-side','windows.stacked',
  'windows.floating','windows.picture-in-picture','windows.focus','windows.minimize','windows.close',
  'windows.promote','apps.knowledge.navigate','apps.information.refresh','apps.courses.view','apps.clock.control','apps.announcements.refresh','apps.timer.control','apps.media.control','desktop.config',
  'desktop.dock.order','desktop.dock.auto-hide','screen.capture'
]);
const DISPLAY_OS_PINNABLE_APPS = Object.freeze(['knowledge','information','courses','clock','whiteboard','media','timer','announcements']);
const DISPLAY_AUTOMATION_TRIGGERS = new Set(['time','date-time','course-start','course-end','announcement-published','knowledge-updated','network-online','timer-ended','idle']);
const DISPLAY_AUTOMATION_RUN_STATUSES = new Set(['pending','received','applied','failed','skipped','expired']);
const DEFAULT_DISPLAY_SETTINGS = Object.freeze({
  mode: 'standard', theme: 'dark', display_style: 'classic', display_transition_effect: 'spatial-reflow', display_transition_duration: 1.1, display_motion_profile: 'adaptive', title_size: 58, body_size: 30, line_height: 1.7,
  library_visible: true, library_width: 23, show_brand: true, show_clock: true,
  hide_header_in_immersive: false,
  empty_strategy: 'latest', wake_on_publish: true,
  auto_page_turn: false, page_interval: 12,
  layout: 'standard', black_screen: false, frozen: false, auto_play: false, loop_playback: true, switch_interval: 30,
  desktop_clock_style: 'digital', desktop_clock_hour12: false, desktop_clock_seconds: false,
  desktop_clock_ampm: false, desktop_clock_colon: 'solid', desktop_clock_date: true,
  desktop_clock_weekday: true, desktop_clock_date_format: 'long', desktop_clock_position: 'center',
  desktop_clock_date_size: 24, desktop_clock_date_color: '#C4C4C4', desktop_clock_date_weight: 450,
  desktop_clock_weekday_size: 20, desktop_clock_weekday_color: '#929292', desktop_clock_weekday_weight: 400,
  desktop_clock_align: 'center', desktop_clock_size: 190, desktop_clock_color: '#F2F2F2',
  desktop_clock_font: 'oppo-sans', desktop_clock_custom_font_id: '', desktop_clock_weight: 350,
  desktop_clock_opacity: 1, desktop_clock_letter_spacing: -0.075, desktop_clock_shadow: 0.15,
  desktop_clock_dot_shape: 'circle', desktop_clock_dot_size: 7, desktop_clock_dot_gap: 7,
  desktop_clock_digit_brightness: 1, desktop_clock_seven_glow: 0.35, desktop_clock_seven_off_segments: 0.12,
  desktop_clock_flip_animation: true, desktop_clock_flip_speed: 0.24,
  desktop_clock_transition: 'fade', desktop_clock_transition_duration: 0.32, desktop_clock_outline_width: 2,
  desktop_clock_pixel_size: 6, desktop_clock_particle_size: 2, desktop_clock_particle_density: 0.62,
  desktop_clock_particle_speed: 1, desktop_clock_effects: 'subtle', desktop_clock_number_particles: true,
  desktop_clock_background_particles: false, desktop_clock_background: '#050608', desktop_clock_brightness: 1,
  desktop_clock_layouts: [], desktop_clock_active_layout_id: 'default',
  countdown_title: '', countdown_mode: 'duration', countdown_duration_seconds: 2700,
  countdown_target_at: '', countdown_end_at: '', countdown_remaining_seconds: 2700,
  countdown_status: 'idle', countdown_end_behavior: 'hold',
  timer_type: 'countdown', timer_title: '', timer_status: 'idle', timer_started_at: '', timer_display_mode: 'fullscreen', timer_previous_mode: 'standard',
  timer_elapsed_seconds: 0, timer_focus_seconds: 1500, timer_break_seconds: 300,
  timer_focus_cycles: 4, timer_cycle_index: 1, timer_phase: 'focus',
  information_layout: 'main-aside', information_dynamic_mode: 'smart', information_priority_profile: 'balanced',
  information_clock: true, information_today: true, information_latest: true,
  information_show_courses: true, information_show_tasks: true, information_show_announcements: true, information_show_events: true,
  information_layout_config: null,
  time_zone: 'Asia/Shanghai', active_plan_id: '', active_plan_updated_at: '', plan_base_settings: null,
  local_controls_enabled: true, image_zoom_enabled: true, image_double_tap_zoom: true, image_zoom_max: 3,
  image_default_fit: 'contain', whiteboard_smoothing: 'standard', whiteboard_stylus_priority: false,
  whiteboard_finger_writing: true, toolbar_auto_hide_seconds: 4, toolbar_fixed_visible: false
});

const WIDGET_TYPES = new Set(['clock','date','course','countdown','tasks','announcement','today','latest','text','image','qr','weather']);
const TOOL_IDS = new Set(['courses','tasks','announcements','timers','library','queue','display-control','settings','whiteboard','layouts','plans','scenarios','media','search','special-schedule']);
const CLOCK_STYLES = new Set(['digital','dot','seven_segment','flip','outline','pixel','particles','analog']);
const CLOCK_WIDGET_TYPES = new Set(['date_week','week_number','academic_week','class_name','current_course','next_course','course_countdown','exam_countdown','date_countdown','announcement','course_reminder','task','text','image','logo','timetable','quote']);
const weatherCache = new Map();

class HttpError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function responseHeaders(extra = {}) {
  return new Headers({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Content-Security-Policy': "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'",
    ...extra
  });
}

function json(data, status = 200, message = 'OK', headers = {}) {
  return new Response(JSON.stringify({ success: status < 400, data, message }), {
    status,
    headers: responseHeaders({ 'Content-Type': 'application/json; charset=utf-8', ...headers })
  });
}

function rawJson(data, headers = {}) {
  return new Response(JSON.stringify(data), { headers: responseHeaders({ 'Content-Type': 'application/json; charset=utf-8', ...headers }) });
}

function error(status, message, data = null) {
  throw new HttpError(status, message, data);
}

function timestamp() { return new Date().toISOString(); }
function dateToday() { return timestamp().slice(0, 10); }
function encodeBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}
function decodeBase64Url(value) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
function randomToken(size = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return encodeBase64Url(bytes);
}
function randomHex(size = 16) {
  return [...crypto.getRandomValues(new Uint8Array(size))].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}


async function signature(value, secret) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return encodeBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

async function sha256Hex(value) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(String(value))));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  for (const pair of cookieHeader.split(';')) {
    const split = pair.trim().indexOf('=');
    if (split < 0) continue;
    if (pair.slice(0, split).trim() === name) {
      try { return decodeURIComponent(pair.slice(split + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

function getDb(env) {
  if (!env.DB) error(503, '站点数据库尚未连接。');
  return env.DB;
}

function classDb(db, classId = 'default') {
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(String(classId || ''))) error(400, '班级上下文无效。');
  if (typeof db.forClass !== 'function') error(503, '当前数据库适配器尚未启用班级隔离。');
  const scoped = db.forClass(classId);
  try { Object.defineProperty(scoped, 'classNoteClassId', { configurable: true, value: classId }); } catch {}
  return scoped;
}

async function displayClassDb(request, db, env) {
  const previewClassId = request.headers.get('X-ClassNote-Preview-Class');
  if (previewClassId) {
    const session = await readSession(request, db, env);
    if (!isAuthenticatedSession(session) || session.active_class_id !== previewClassId) error(403, '预览班级与当前管理会话不匹配。');
    const selected = await first(db, "SELECT class_id,status FROM classes WHERE class_id=?", previewClassId);
    if (!selected) error(404, '找不到该班级。');
    return classDb(db, previewClassId);
  }
  const terminalId = request.headers.get('X-ClassNote-Terminal') || '';
  if (terminalId && /^[A-Za-z0-9_-]{16,80}$/.test(terminalId)) {
    const binding = await first(db, "SELECT class_id,status,credential_hash FROM class_devices WHERE terminal_id=?", terminalId);
    if (!binding || binding.status !== 'bound') error(409, '该大屏尚未绑定班级，请先完成终端配对。', { pairing_required: true });
    if (binding.credential_hash) {
      const supplied = request.headers.get('X-ClassNote-Terminal-Token') || '';
      if (!safeEqual(binding.credential_hash, await sha256Hex(supplied))) error(403, '大屏终端凭证无效，请重新配对。', { pairing_required: true });
    }
    return classDb(db, binding.class_id);
  }
  return classDb(db, 'default');
}

async function previewTerminalForClass(request, rootDb, classId) {
  const terminalId = request.headers.get('X-ClassNote-Preview-Terminal') || '';
  if (!terminalId) return null;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(terminalId)) error(400, '预览终端标识无效。');
  const binding = await first(rootDb, 'SELECT class_id,status FROM class_devices WHERE terminal_id=?', terminalId);
  if (!binding || binding.status !== 'bound' || binding.class_id !== classId) error(403, '预览终端不属于当前班级或已经解除绑定。');
  return terminalId;
}

function requireSecret(env) {
  const secret = env.SESSION_SECRET;
  if (typeof secret !== 'string' || encoder.encode(secret).length < 32) error(503, '站点会话密钥尚未配置。');
  return secret;
}

async function first(db, sql, ...values) {
  return db.prepare(sql).bind(...values).first();
}
async function all(db, sql, ...values) {
  const result = await db.prepare(sql).bind(...values).all();
  return result.results || [];
}
async function run(db, sql, ...values) {
  return db.prepare(sql).bind(...values).run();
}

async function readDatabaseMetrics(db, env) {
  const provider = env.DATABASE_CAPABILITIES;
  if (!provider || typeof provider.getMetrics !== 'function') {
    return { status: 'unavailable', dialect: provider?.dialect || db?.dialect || 'unknown', reason: '数据库适配器未提供存储统计能力。' };
  }
  try {
    const metrics = await provider.getMetrics(db);
    if (!metrics || !Number.isFinite(Number(metrics.size_bytes)) || Number(metrics.size_bytes) < 0) {
      return { status: 'unavailable', dialect: provider.dialect || 'unknown', reason: '数据库适配器未返回有效大小。' };
    }
    return { status: 'available', dialect: provider.dialect || metrics.dialect || 'unknown', ...metrics, size_bytes: Number(metrics.size_bytes) };
  } catch (cause) {
    console.error('ClassNote database metrics unavailable', String(cause?.message || cause));
    return { status: 'unavailable', dialect: provider.dialect || 'unknown', reason: '数据库大小暂时不可用。' };
  }
}

async function logAction(db, action, target = null, details = {}) {
  await run(db, 'INSERT INTO system_logs(action,target,details,created_at) VALUES(?,?,?,?)', action,
    target == null ? null : String(target), JSON.stringify(details), timestamp());
}

async function transitionTask(db, id, action) {
  const row = await first(db, 'SELECT id,class_id,title,content,due_date,status,show_on_display,priority,pinned,repeat_rule,recurrence_series_id,subject_id,archived_at,deleted_at FROM learning_tasks WHERE id=?', id);
  if (!row) return { id, success: false, error: '任务不存在。' };
  const now = timestamp();
  let sql = '';
  let values = [];
  const followUpStatements = [];
  switch (action) {
    case 'complete':
    case 'reopen': {
      if (row.deleted_at || row.archived_at) return { id, title: row.title, success: false, error: '只能在当前任务列表中更改完成状态。' };
      const status = action === 'complete' ? 'done' : 'open';
      if (row.status === status) return { id, title: row.title, success: true, changed: false };
      sql = 'UPDATE learning_tasks SET status=?,updated_at=? WHERE id=? AND deleted_at=\'\' AND archived_at=\'\'';
      values = [status, now, id];
      if (action === 'complete' && row.repeat_rule && row.repeat_rule !== 'none' && !row.recurrence_series_id) {
        return { id, title: row.title, success: false, error: '重复任务缺少周期标识，请先编辑并重新保存。' };
      }
      if (action === 'complete' && row.repeat_rule && row.repeat_rule !== 'none') {
        const nextDueDate = nextTaskDueDate(row.repeat_rule, row.due_date);
        if (!nextDueDate) return { id, title: row.title, success: false, error: '重复任务的截止日期无效，无法生成下一周期。' };
        followUpStatements.push(db.prepare(`INSERT INTO learning_tasks(class_id,title,content,due_date,status,show_on_display,priority,pinned,repeat_rule,recurrence_series_id,subject_id,created_at,updated_at)
          VALUES(?,?,?,?,'open',?,?,?,?,?,?,?,?) ON CONFLICT(class_id,recurrence_series_id,due_date) DO NOTHING`)
          .bind(row.class_id, row.title, row.content || '', nextDueDate, Number(row.show_on_display) ? 1 : 0,
            ['normal','high','urgent'].includes(row.priority) ? row.priority : 'normal', Number(row.pinned) ? 1 : 0,
            row.repeat_rule, row.recurrence_series_id, row.subject_id || '', now, now));
      }
      break;
    }
    case 'archive':
      if (row.deleted_at) return { id, title: row.title, success: false, error: '回收站中的任务不能直接归档。' };
      if (row.archived_at) return { id, title: row.title, success: true, changed: false };
      sql = 'UPDATE learning_tasks SET archived_at=?,updated_at=? WHERE id=? AND deleted_at=\'\' AND archived_at=\'\'';
      values = [now, now, id];
      break;
    case 'unarchive':
      if (row.deleted_at || !row.archived_at) return { id, title: row.title, success: false, error: '任务已不在归档列表中。' };
      sql = 'UPDATE learning_tasks SET archived_at=\'\',updated_at=? WHERE id=? AND deleted_at=\'\' AND archived_at<>\'\'';
      values = [now, id];
      break;
    case 'trash':
      if (row.deleted_at) return { id, title: row.title, success: true, changed: false };
      sql = 'UPDATE learning_tasks SET deleted_at=?,updated_at=? WHERE id=? AND deleted_at=\'\'';
      values = [now, now, id];
      break;
    case 'restore':
      if (!row.deleted_at) return { id, title: row.title, success: false, error: '任务不在回收站中。' };
      sql = 'UPDATE learning_tasks SET deleted_at=\'\',updated_at=? WHERE id=? AND deleted_at<>\'\'';
      values = [now, id];
      break;
    case 'permanent':
      if (!row.deleted_at) return { id, title: row.title, success: false, error: '永久删除仅适用于回收站中的任务。' };
      sql = 'DELETE FROM learning_tasks WHERE id=? AND deleted_at<>\'\'';
      values = [id];
      break;
    default:
      return { id, title: row.title, success: false, error: '任务操作类型无效。' };
  }
  const audit = db.prepare('INSERT INTO system_logs(action,target,details,created_at) VALUES(?,?,?,?)')
    .bind(`task.${action}`, String(id), JSON.stringify({ title: row.title }), now);
  try {
    await db.batch([db.prepare(sql).bind(...values), ...followUpStatements, audit]);
    return { id, title: row.title, success: true, changed: true };
  } catch (cause) {
    console.error(`ClassNote task transition failed (${action}, ${id})`, String(cause?.message || cause));
    return { id, title: row.title, success: false, error: '保存失败，请重试。' };
  }
}

async function readSession(request, db, env) {
  const value = cookieValue(request, SESSION_COOKIE);
  if (!value) return null;
  const dot = value.lastIndexOf('.');
  if (dot < 1) return null;
  const sid = value.slice(0, dot);
  const supplied = value.slice(dot + 1);
  let expected;
  try { expected = await signature(sid, requireSecret(env)); } catch { return null; }
  if (!safeEqual(supplied, expected)) return null;
  const session = await first(db, 'SELECT sid,csrf_token,expires_at,active_class_id,password_authenticated FROM admin_sessions WHERE sid=?', sid);
  if (!session || session.expires_at <= timestamp()) {
    if (session) await run(db, 'DELETE FROM admin_sessions WHERE sid=?', sid);
    return null;
  }
  return session;
}

function isAuthenticatedSession(session) {
  // Old releases could mint a signed admin cookie while login was disabled.
  // Only sessions explicitly issued after password verification are accepted.
  return Boolean(session?.sid && session.sid.startsWith('admin_') && Number(session.password_authenticated) === 1);
}

function isAdministratorAuthenticationRequired() {
  // Authentication is a server policy, not a user-editable presentation flag.
  // Local previews also use a generated password, so anonymous access is not
  // needed for development or first-run initialization.
  return true;
}

async function verifyAdminPassword(password, configured, env) {
  configured = typeof configured === 'string' ? configured : '';
  const match = configured.match(/^pbkdf2-sha256\$(\d{6})\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/);
  if (!match || typeof password !== 'string' || password.length < 12 || password.length > 512) return false;
  const iterations = Number(match[1]);
  if (iterations < 150000 || iterations > 600000) return false;
  try {
    const key = await crypto.subtle.importKey('raw', encoder.encode(`${password}\0${requireSecret(env)}`), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: decodeBase64Url(match[2]), iterations, hash: 'SHA-256' }, key, 256);
    return safeEqual(encodeBase64Url(new Uint8Array(bits)), match[3]);
  } catch { return false; }
}

async function hashAdminPassword(password, env) {
  const iterations = 210000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(`${password}\0${requireSecret(env)}`), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return `pbkdf2-sha256$${iterations}$${encodeBase64Url(salt)}$${encodeBase64Url(new Uint8Array(bits))}`;
}

async function adminLoginRateKey(request, env) {
  const forwarded = request.headers.get('x-real-ip') || request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0];
  const source = String(forwarded || `agent:${request.headers.get('user-agent') || 'unknown'}`).trim().slice(0, 256);
  return signature(`classnote-admin-login:${source}`, requireSecret(env));
}

async function assertAdminLoginAllowed(db, request, env) {
  const key = await adminLoginRateKey(request, env);
  const now = timestamp();
  const row = await first(db, 'SELECT blocked_until FROM admin_login_attempt_limits WHERE source_key=?', key);
  const blockedUntil = Date.parse(row?.blocked_until || '');
  if (Number.isFinite(blockedUntil) && blockedUntil > Date.now()) {
    const retryAfter = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000));
    error(429, '登录尝试过于频繁，请稍后重试。', { retry_after_seconds: retryAfter });
  }
  await run(db, 'DELETE FROM admin_login_attempt_limits WHERE updated_at<?', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  return { key, now };
}

async function recordAdminLoginFailure(db, key, now) {
  const windowStart = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const blockedUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await run(db, `INSERT INTO admin_login_attempt_limits(source_key,window_started_at,attempts,blocked_until,updated_at)
    VALUES(?,?,1,'',?) ON CONFLICT(source_key) DO UPDATE SET
      attempts=CASE WHEN admin_login_attempt_limits.window_started_at<=? THEN 1 ELSE admin_login_attempt_limits.attempts+1 END,
      window_started_at=CASE WHEN admin_login_attempt_limits.window_started_at<=? THEN excluded.window_started_at ELSE admin_login_attempt_limits.window_started_at END,
      blocked_until=CASE WHEN admin_login_attempt_limits.window_started_at<=? THEN ''
        WHEN admin_login_attempt_limits.attempts+1>=6 THEN ? ELSE admin_login_attempt_limits.blocked_until END,
      updated_at=excluded.updated_at`, key, now, now, windowStart, windowStart, windowStart, blockedUntil);
}

async function clearAdminLoginFailures(db, key) {
  await run(db, 'DELETE FROM admin_login_attempt_limits WHERE source_key=?', key);
}

async function readAdminSecuritySettings(db, env) {
  const row = await first(db, 'SELECT login_enabled,password_hash,updated_at FROM admin_security_settings WHERE id=1');
  return {
    // The database flag is retained for backward compatibility, but cannot
    // disable authentication on a remotely reachable deployment.
    login_enabled: true,
    configured_login_enabled: Number(row?.login_enabled ?? 1) !== 0,
    has_password: Boolean(row?.password_hash || env.ADMIN_PASSWORD_HASH),
    password_hash: row?.password_hash || env.ADMIN_PASSWORD_HASH || '',
    stored_password_hash: row?.password_hash || '',
    updated_at: row?.updated_at || ''
  };
}

async function issueAdminSession(db, env) {
  const secret = requireSecret(env);
  const sid = `admin_${randomToken()}`;
  const csrf = randomToken();
  const created = timestamp();
  const expires = new Date(Date.now() + SESSION_TTL * 1000).toISOString();
  await run(db, 'INSERT INTO admin_sessions(sid,csrf_token,expires_at,created_at,active_class_id,password_authenticated) VALUES(?,?,?,?,?,1)', sid, csrf, expires, created, 'default');
  const signed = `${sid}.${await signature(sid, secret)}`;
  const cookie = `${SESSION_COOKIE}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${SESSION_TTL}`;
  return { session: { sid, csrf_token: csrf, expires_at: expires }, cookie };
}

async function requireCsrf(request, db, env) {
  const session = await readSession(request, db, env);
  if (!isAuthenticatedSession(session)) error(401, '管理会话已失效，请重新登录。');
  if (!safeEqual(request.headers.get('X-CSRF-Token'), session.csrf_token)) {
    error(403, '写入请求缺少有效的会话 CSRF Token。');
  }
  return session;
}

async function readJson(request) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) error(413, '请求内容超过 5 MB 限制。');
  if (!request.body) return {};
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      error(413, '请求内容超过 5 MB 限制。');
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { error(400, '请求 JSON 格式无效。'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) error(400, '请求内容必须是 JSON 对象。');
  return parsed;
}

async function readMedia(request, maxBytes) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > maxBytes) error(413, '媒体文件过大。');
  if (!request.body) error(400, '请选择媒体文件。');
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); error(413, '媒体文件过大。'); }
    chunks.push(value);
  }
  if (!total) error(400, '媒体文件为空。');
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function mediaType(bytes, declared) {
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (declared === 'image/png' && bytes[0] === 137 && ascii(1, 4) === 'PNG') return ['image', 'image/png'];
  if (declared === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ['image', 'image/jpeg'];
  if (declared === 'image/gif' && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return ['image', 'image/gif'];
  if (declared === 'image/webp' && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return ['image', 'image/webp'];
  if (declared === 'video/mp4' && ascii(4, 8) === 'ftyp') return ['video', 'video/mp4'];
  if (declared === 'video/webm' && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return ['video', 'video/webm'];
  if (declared === 'application/pdf' && ascii(0, 5) === '%PDF-') return ['pdf', 'application/pdf'];
  error(400, '仅支持 PNG、JPEG、GIF、WebP、MP4、WebM 和 PDF 文件。');
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysByMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const days = daysByMonth[month - 1];
  return day >= 1 && day <= days;
}

function validateEntry(input, publishing = false) {
  const errors = [];
  const date = input?.date;
  const title = input?.title ?? '';
  const content = input?.content ?? '';
  if (!isValidDate(date)) errors.push('日期必须是有效的 YYYY-MM-DD。');
  if (typeof title !== 'string' || title.length > MAX_TITLE) errors.push(`标题不能超过 ${MAX_TITLE} 个字符。`);
  if (typeof content !== 'string' || content.length > MAX_CONTENT) errors.push(`正文不能超过 ${MAX_CONTENT} 个字符。`);
  if (publishing && typeof content === 'string' && !content.trim()) errors.push('正式知识点正文不能为空。');
  if (errors.length) error(400, errors.join(' '), { errors });
  return { date, title, content };
}

function knowledgeSearchText(value) {
  // The raw Markdown remains the source of truth. This normalized companion
  // field keeps common Markdown punctuation from reducing Chinese search
  // recall, while preserving a portable fallback for SQLite and PostgreSQL.
  return String(`${value?.title || ''} ${value?.content || ''}`)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?(?:\[[^\]]*\])\([^)]*\)/g, ' ')
    .replace(/[#>*_`~|\[\](){}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CONTENT + MAX_TITLE + 1);
}

function normalizeKnowledgeId(value, label) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(value)) error(400, `${label}无效。`);
  return value;
}

function normalizeTagIds(value) {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length > 20) error(400, '标签数量无效。');
  const ids = [...new Set(value.map(item => normalizeKnowledgeId(item, '标签')))].filter(Boolean);
  if (ids.length !== value.length) error(400, '标签不能重复。');
  return ids;
}

function storedTagIds(value) {
  const parsed = parseStoredJson(value, []);
  return Array.isArray(parsed) ? [...new Set(parsed.filter(item => typeof item === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(item)))] : [];
}

function validateKnowledgeName(value, label) {
  if (typeof value !== 'string') error(400, `${label}名称无效。`);
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 48) error(400, `${label}名称需为 1 至 48 个字符。`);
  return name;
}

function validateTagColor(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) error(400, '标签颜色格式无效。');
  return value.toUpperCase();
}

function knowledgeUserKey(session) {
  // ClassNote currently has one administrator identity rather than a
  // multi-user account table. Keeping this key stable means favorites and
  // recent-access history survive a normal session refresh without exposing
  // another class or account's records.
  return 'administrator';
}

async function ensureSubject(db, classId, subjectId) {
  if (!subjectId) return '';
  const subject = await first(db, 'SELECT id FROM knowledge_subjects WHERE class_id=? AND id=?', classId, subjectId);
  if (!subject) error(400, '所选学科不存在或不属于当前班级。');
  return subjectId;
}

async function replaceEntryTags(db, classId, entryId, tagIds) {
  if (tagIds === null) return;
  await validateTagIds(db, classId, tagIds);
  await run(db, 'DELETE FROM knowledge_entry_tags WHERE class_id=? AND entry_id=?', classId, entryId);
  if (tagIds.length) {
    const created = timestamp();
    await db.batch(tagIds.map(tagId => db.prepare('INSERT INTO knowledge_entry_tags(class_id,entry_id,tag_id,created_at) VALUES(?,?,?,?)').bind(classId, entryId, tagId, created)));
  }
}

async function validateTagIds(db, classId, tagIds) {
  if (tagIds.length) {
    const placeholders = tagIds.map(() => '?').join(',');
    const rows = await all(db, `SELECT id FROM knowledge_tags WHERE class_id=? AND id IN (${placeholders})`, classId, ...tagIds);
    if (rows.length !== tagIds.length) error(400, '所选标签不存在或不属于当前班级。');
  }
}

async function enrichKnowledgeEntries(db, classId, rows, session) {
  if (!rows.length) return rows;
  const ids = [...new Set(rows.map(row => Number(row.id)).filter(Number.isSafeInteger))];
  if (!ids.length) return rows;
  const placeholders = ids.map(() => '?').join(',');
  const [subjects, tags, states] = await Promise.all([
    all(db, `SELECT id,name FROM knowledge_subjects WHERE class_id=?`, classId),
    all(db, `SELECT et.entry_id,t.id,t.name,t.color FROM knowledge_entry_tags et JOIN knowledge_tags t ON t.id=et.tag_id AND t.class_id=et.class_id WHERE et.class_id=? AND et.entry_id IN (${placeholders}) ORDER BY lower(t.name),t.id`, classId, ...ids),
    all(db, `SELECT entry_id,favorite,pinned,last_accessed_at FROM knowledge_entry_user_state WHERE class_id=? AND user_key=? AND entry_id IN (${placeholders})`, classId, knowledgeUserKey(session), ...ids)
  ]);
  const subjectById = new Map(subjects.map(item => [item.id, item]));
  const tagsByEntry = new Map();
  for (const tag of tags) {
    const entryTags = tagsByEntry.get(Number(tag.entry_id)) || [];
    entryTags.push({ id: tag.id, name: tag.name, color: tag.color || '' });
    tagsByEntry.set(Number(tag.entry_id), entryTags);
  }
  const stateByEntry = new Map(states.map(item => [Number(item.entry_id), item]));
  return rows.map(row => {
    const state = stateByEntry.get(Number(row.id));
    const subject = subjectById.get(row.subject_id || '');
    return { ...row, subject: subject ? { id: subject.id, name: subject.name } : null, subject_name: subject?.name || '', tags: tagsByEntry.get(Number(row.id)) || [], favorite: Number(state?.favorite || 0) === 1, pinned: Number(state?.pinned || 0) === 1, last_accessed_at: state?.last_accessed_at || null };
  });
}

function knowledgeListParts(url, alias = 'e') {
  const where = [`${alias}.status='published'`];
  const values = [];
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const query = (url.searchParams.get('q') || '').trim();
  const subjectId = normalizeKnowledgeId(url.searchParams.get('subject_id'), '学科');
  const tagIds = [...new Set(url.searchParams.getAll('tag_id').flatMap(item => item.split(',')).filter(Boolean).map(item => normalizeKnowledgeId(item, '标签')))];
  if (from) { if (!isValidDate(from)) error(400, '起始日期无效。'); where.push(`${alias}.date>=?`); values.push(from); }
  if (to) { if (!isValidDate(to)) error(400, '结束日期无效。'); where.push(`${alias}.date<=?`); values.push(to); }
  if (from && to && from > to) error(400, '起始日期不能晚于结束日期。');
  if (subjectId) { where.push(`${alias}.subject_id=?`); values.push(subjectId); }
  for (const tagId of tagIds) { where.push(`EXISTS (SELECT 1 FROM knowledge_entry_tags ket WHERE ket.entry_id=${alias}.id AND ket.tag_id=?)`); values.push(tagId); }
  if (url.searchParams.get('has_media') === '1') where.push(`(instr(${alias}.content,'/api/media/')>0 OR instr(${alias}.content,'/api/display/')>0)`);
  if (query) {
    if (query.length > 300) error(400, '搜索内容不能超过 300 个字符。');
    where.push(`(instr(lower(${alias}.title),lower(?))>0 OR instr(lower(${alias}.content),lower(?))>0 OR instr(lower(${alias}.search_text),lower(?))>0 OR EXISTS (SELECT 1 FROM knowledge_subjects ks WHERE ks.id=${alias}.subject_id AND instr(lower(ks.name),lower(?))>0) OR EXISTS (SELECT 1 FROM knowledge_entry_tags ket JOIN knowledge_tags kt ON kt.id=ket.tag_id AND kt.class_id=ket.class_id WHERE ket.entry_id=${alias}.id AND instr(lower(kt.name),lower(?))>0))`);
    values.push(query, query, query, query, query);
  }
  return { where, values };
}

function knowledgeOrder(url, alias = 'e') {
  const sort = url.searchParams.get('sort') || 'updated';
  if (sort === 'created') return `${alias}.created_at DESC,${alias}.id DESC`;
  if (sort === 'oldest') return `${alias}.created_at ASC,${alias}.id ASC`;
  if (sort === 'date') return `${alias}.date DESC,${alias}.id DESC`;
  if (sort === 'title') return `lower(${alias}.title) ASC,${alias}.id DESC`;
  return `${alias}.updated_at DESC,${alias}.id DESC`;
}

function publicBaseUrl(request, env) {
  const configured = typeof env.PUBLIC_BASE_URL === 'string' ? env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '') : '';
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.origin;
    } catch { /* Use the request origin below when an operator configuration is invalid. */ }
  }
  return new URL(request.url).origin;
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validClockTime(value) { return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
function validateCourse(input) {
  const weekday = Number(input?.weekday);
  const title = input?.title;
  const start = input?.start_time;
  const end = input?.end_time;
  const notes = input?.notes ?? '';
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) error(400, '请选择星期一至星期日。');
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 120) error(400, '课程名称为必填项，最多 120 个字符。');
  if (!validClockTime(start) || !validClockTime(end) || start >= end) error(400, '课程时间无效，结束时间必须晚于开始时间。');
  if (typeof notes !== 'string' || notes.length > 1000) error(400, '课程备注不能超过 1000 个字符。');
  return { weekday, title: title.trim(), start_time: start, end_time: end, notes };
}
function validateTask(input, current = null) {
  const title = input?.title;
  const content = input?.content ?? '';
  const dueDate = input?.due_date ?? '';
  const status = input?.status ?? 'open';
  const show = input?.show_on_display ?? Boolean(current?.show_on_display);
  const priority = input?.priority ?? current?.priority ?? 'normal';
  const pinnedInput = input?.pinned ?? Boolean(current?.pinned);
  const repeatRule = input?.repeat_rule ?? current?.repeat_rule ?? 'none';
  const subjectId = normalizeKnowledgeId(input?.subject_id ?? current?.subject_id ?? '', '学科');
  const pinned = pinnedInput === true || pinnedInput === 1;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > MAX_TITLE) error(400, '任务标题为必填项，最多 300 个字符。');
  if (typeof content !== 'string' || content.length > MAX_CONTENT) error(400, '任务内容不能超过 100000 个字符。');
  if (dueDate !== '' && !isValidDate(dueDate)) error(400, '截止日期必须是有效的 YYYY-MM-DD。');
  if (!['open', 'done'].includes(status)) error(400, '任务状态无效。');
  if (typeof show !== 'boolean') error(400, '大屏显示选项无效。');
  if (!['normal', 'high', 'urgent'].includes(priority)) error(400, '任务优先级无效。');
  if (pinnedInput !== true && pinnedInput !== false && pinnedInput !== 0 && pinnedInput !== 1) error(400, '任务置顶选项无效。');
  if (!['none','daily','weekdays','weekly'].includes(repeatRule)) error(400, '任务重复规则无效。');
  if (repeatRule !== 'none' && !dueDate) error(400, '重复任务必须设置截止日期。');
  if (current?.status === 'done' && input?.repeat_rule != null && repeatRule !== (current.repeat_rule || 'none')) {
    error(409, '已完成任务的下一周期已独立生成；请编辑当前未完成的周期来调整重复规则。');
  }
  const recurrenceSeriesId = repeatRule === 'none' ? null : current?.recurrence_series_id || randomHex(16);
  return { title: title.trim(), content, due_date: dueDate, status, show_on_display: show ? 1 : 0, priority, pinned: pinned ? 1 : 0, repeat_rule: repeatRule, recurrence_series_id: recurrenceSeriesId, subject_id: subjectId };
}
function nextTaskDueDate(rule, dueDate) {
  if (!['daily','weekdays','weekly'].includes(rule) || !isValidDate(dueDate)) return '';
  const [year, month, day] = dueDate.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day));
  if (rule === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  else {
    next.setUTCDate(next.getUTCDate() + 1);
    if (rule === 'weekdays') while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString().slice(0, 10);
}
function validateAnnouncement(input, defaults = {}) {
  const title = input?.title ?? '';
  const content = input?.content;
  const category = input?.category ?? defaults.category ?? 'daily';
  const priority = input?.priority ?? defaults.priority ?? 'normal';
  const displayStyle = input?.display_style ?? defaults.display_style ?? 'legacy';
  const scheduledAt = input?.scheduled_at ?? '';
  const expiresAt = input?.expires_at ?? '';
  const pinned = input?.pinned ?? false;
  const displayDuration = input?.display_duration_seconds ?? 0;
  const reminderEnabled = input?.reminder_enabled ?? true;
  const reminderDuration = input?.reminder_duration_seconds ?? 3;
  if (typeof title !== 'string' || title.length > MAX_TITLE) error(400, '公告标题不能超过 300 个字符。');
  if (typeof content !== 'string' || !content.trim() || content.length > MAX_CONTENT) error(400, '公告正文为必填项，最多 100000 个字符。');
  for (const [label, value] of [['发布时间', scheduledAt], ['失效时间', expiresAt]]) {
    if (value !== '' && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value)) error(400, `${label}无效。`);
  }
  if (scheduledAt && expiresAt && expiresAt <= scheduledAt) error(400, '公告失效时间必须晚于发布时间。');
  if (!['daily','important','exam','schedule','event','urgent'].includes(category)) error(400, '公告分类无效。');
  if (!['normal','important','urgent'].includes(priority)) error(400, '公告优先级无效。');
  if (!['legacy','banner','fullscreen','ticker','widget','admin_only'].includes(displayStyle)) error(400, '公告展示样式无效。');
  if (typeof pinned !== 'boolean' || typeof reminderEnabled !== 'boolean') error(400, '公告显示选项无效。');
  if (!Number.isSafeInteger(Number(displayDuration)) || Number(displayDuration) < 0 || Number(displayDuration) > 86400) error(400, '公告展示时长须为 0 至 86400 秒。');
  if (!Number.isSafeInteger(Number(reminderDuration)) || Number(reminderDuration) < 1 || Number(reminderDuration) > 15) error(400, '公告提醒时长须为 1 至 15 秒。');
  return { title: title.trim(), content, category, priority, display_style: displayStyle, scheduled_at: scheduledAt, expires_at: expiresAt, pinned: pinned ? 1 : 0, display_duration_seconds: Number(displayDuration), reminder_enabled: reminderEnabled ? 1 : 0, reminder_duration_seconds: Number(reminderDuration) };
}

async function processAnnouncementSchedule(db) {
  const now = timestamp();
  const due = await all(db, `SELECT id,title FROM classroom_announcements
    WHERE status='scheduled' AND scheduled_at<>'' AND scheduled_at<=? AND paused_at='' AND deleted_at='' ORDER BY scheduled_at,id LIMIT 100`, now);
  for (const announcement of due) {
    const published = await run(db, `UPDATE classroom_announcements SET status='published',published_at=CASE WHEN published_at='' THEN ? ELSE published_at END,
      publication_id=CASE WHEN publication_id='' THEN CAST(id AS TEXT)||':'||? ELSE publication_id END,updated_at=?
      WHERE id=? AND status='scheduled' AND scheduled_at<>'' AND scheduled_at<=? AND paused_at='' AND deleted_at=''`,
      now, now, now, announcement.id, now);
    if (Number(published.meta?.changes || 0) > 0) await logAction(db, 'announcement.publish', announcement.id, { title:announcement.title, source:'schedule' });
  }
  await run(db, "UPDATE classroom_announcements SET status='expired',updated_at=? WHERE status='published' AND expires_at<>'' AND expires_at<=? AND paused_at='' AND deleted_at=''", now, now);
  // `display_duration_seconds` is the per-放映 duration used by the terminal renderer.
  // It must not end the announcement itself; only `expires_at` and explicit stop do that.
}

function displayAnnouncementPresentation(row) {
  const expiresAt = Date.parse(row.expires_at || '');
  return {
    style: row.display_style || 'legacy',
    category: row.category || 'daily',
    priority: row.priority || 'normal',
    pinned: row.pinned === 1 || row.pinned === true,
    duration_seconds: Number(row.display_duration_seconds) || 0,
    reminder_enabled: row.reminder_enabled === 1 || row.reminder_enabled === true,
    reminder_seconds: Number(row.reminder_duration_seconds) || 0,
    published_at: row.published_at || row.scheduled_at || '',
    expires_at: row.expires_at || '',
    remaining_seconds: Number.isFinite(expiresAt) ? Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)) : null
  };
}

async function activeAnnouncements(db, { limit = 12 } = {}) {
  const now = timestamp();
  const rows = await all(db, `SELECT id,title,content,published_at,publication_id,scheduled_at,expires_at,updated_at,pinned,display_duration_seconds,reminder_enabled,reminder_duration_seconds,category,priority,display_style FROM classroom_announcements
    WHERE (status='published' OR (status='scheduled' AND scheduled_at<>'' AND scheduled_at<=?))
      AND (expires_at='' OR expires_at>?) AND paused_at='' AND deleted_at='' AND display_style<>'admin_only'
    ORDER BY CASE priority WHEN 'urgent' THEN 2 WHEN 'important' THEN 1 ELSE 0 END DESC,pinned DESC,COALESCE(NULLIF(published_at,''),scheduled_at) ASC,id ASC LIMIT ?`, now, now, Math.max(1, Math.min(50, Number(limit) || 12)));
  return rows.map(row => ({ ...row, presentation: displayAnnouncementPresentation(row) }));
}

async function activeAnnouncement(db) {
  const items = await activeAnnouncements(db, { limit: 1 });
  return items[0] || null;
}

const DESKTOP_CLOCK_CONFIG_KEYS = [
  'desktop_clock_style','desktop_clock_hour12','desktop_clock_seconds','desktop_clock_ampm','desktop_clock_colon',
  'desktop_clock_date','desktop_clock_weekday','desktop_clock_date_format','desktop_clock_position','desktop_clock_align',
  'desktop_clock_date_size','desktop_clock_date_color','desktop_clock_date_weight','desktop_clock_weekday_size','desktop_clock_weekday_color','desktop_clock_weekday_weight',
  'desktop_clock_size','desktop_clock_color','desktop_clock_font','desktop_clock_custom_font_id','desktop_clock_weight',
  'desktop_clock_opacity','desktop_clock_letter_spacing','desktop_clock_shadow','desktop_clock_dot_shape','desktop_clock_dot_size',
  'desktop_clock_dot_gap','desktop_clock_digit_brightness','desktop_clock_seven_glow','desktop_clock_seven_off_segments',
  'desktop_clock_flip_animation','desktop_clock_flip_speed','desktop_clock_transition','desktop_clock_transition_duration','desktop_clock_outline_width','desktop_clock_pixel_size',
  'desktop_clock_particle_size','desktop_clock_particle_density','desktop_clock_particle_speed','desktop_clock_effects',
  'desktop_clock_number_particles','desktop_clock_background_particles','desktop_clock_background','desktop_clock_brightness'
];

function validateDesktopClockLayouts(value, baseConfig) {
  const finite = (value, min, max, fallback) => { const number = Number(value); return Math.round(Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback)) * 100) / 100; };
  const source = Array.isArray(value) ? value : [];
  if (source.length > 20) error(400, '桌面时钟最多保存 20 套布局。');
  const ids = new Set();
  return source.map((layout, index) => {
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) error(400, `桌面时钟布局 ${index + 1} 无效。`);
    const id = typeof layout.id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(layout.id) ? layout.id : '';
    if (!id || ids.has(id)) error(400, '桌面时钟布局编号无效或重复。');
    ids.add(id);
    const name = typeof layout.name === 'string' ? layout.name.trim() : '';
    if (!name || name.length > 80) error(400, '桌面时钟布局名称须为 1 至 80 个字符。');
    const rawConfig = layout.config && typeof layout.config === 'object' && !Array.isArray(layout.config) ? layout.config : {};
    const config = {};
    for (const key of DESKTOP_CLOCK_CONFIG_KEYS) {
      const fallback = baseConfig[key];
      const candidate = rawConfig[key] === undefined ? fallback : rawConfig[key];
      if (candidate === undefined) continue;
      config[key] = candidate;
    }
    if (!CLOCK_STYLES.has(config.desktop_clock_style)) config.desktop_clock_style = baseConfig.desktop_clock_style || 'digital';
    if (!['center','left','right','top','bottom'].includes(config.desktop_clock_position)) config.desktop_clock_position = 'center';
    if (!['left','center','right'].includes(config.desktop_clock_align)) config.desktop_clock_align = 'center';
    if (!['oppo-sans','system-mono','system-sans','system-serif','system-rounded','system-digital','custom'].includes(config.desktop_clock_font)) config.desktop_clock_font = 'oppo-sans';
    if (!['solid','blink','hidden'].includes(config.desktop_clock_colon)) config.desktop_clock_colon = 'solid';
    if (!['long','numeric','iso','month-day'].includes(config.desktop_clock_date_format)) config.desktop_clock_date_format = 'long';
    if (!['circle','square'].includes(config.desktop_clock_dot_shape)) config.desktop_clock_dot_shape = 'circle';
    if (!['static','subtle','full'].includes(config.desktop_clock_effects)) config.desktop_clock_effects = 'subtle';
    if (!['scroll','flip','fade','blur','elastic','none'].includes(config.desktop_clock_transition)) config.desktop_clock_transition = baseConfig.desktop_clock_transition || 'fade';
    for (const [key,min,max,fallback] of [['desktop_clock_size',80,400,190],['desktop_clock_weight',200,900,350],['desktop_clock_date_size',12,72,24],['desktop_clock_date_weight',200,900,450],['desktop_clock_weekday_size',12,72,20],['desktop_clock_weekday_weight',200,900,400],['desktop_clock_opacity',.25,1,1],['desktop_clock_letter_spacing',-.15,.2,-.075],['desktop_clock_shadow',0,1,.15],['desktop_clock_dot_size',1,18,7],['desktop_clock_dot_gap',1,14,7],['desktop_clock_digit_brightness',.2,1,1],['desktop_clock_seven_glow',0,1,.35],['desktop_clock_seven_off_segments',0,.5,.12],['desktop_clock_flip_speed',.1,1.2,.24],['desktop_clock_transition_duration',.15,.85,.32],['desktop_clock_outline_width',1,8,2],['desktop_clock_pixel_size',2,14,6],['desktop_clock_particle_size',1,8,2],['desktop_clock_particle_density',.1,1,.62],['desktop_clock_particle_speed',.2,3,1],['desktop_clock_brightness',.1,1,1]]) config[key] = finite(config[key],min,max,fallback);
    for (const key of ['desktop_clock_hour12','desktop_clock_seconds','desktop_clock_ampm','desktop_clock_date','desktop_clock_weekday','desktop_clock_flip_animation','desktop_clock_number_particles','desktop_clock_background_particles']) config[key] = config[key] === true;
    for (const [key,fallback] of [['desktop_clock_color','#F2F2F2'],['desktop_clock_background','#050608'],['desktop_clock_date_color','#C4C4C4'],['desktop_clock_weekday_color','#929292']]) if (!/^#[0-9a-fA-F]{6}$/.test(String(config[key] || ''))) config[key] = fallback;
    config.desktop_clock_color = config.desktop_clock_color.toUpperCase(); config.desktop_clock_background = config.desktop_clock_background.toUpperCase(); config.desktop_clock_date_color = config.desktop_clock_date_color.toUpperCase(); config.desktop_clock_weekday_color = config.desktop_clock_weekday_color.toUpperCase();
    if (config.desktop_clock_custom_font_id && !/^[A-Za-z0-9_-]{16,80}$/.test(config.desktop_clock_custom_font_id)) config.desktop_clock_custom_font_id = '';
    const wallpaperSource = layout.wallpaper && typeof layout.wallpaper === 'object' ? layout.wallpaper : {};
    const wallpaperId = typeof wallpaperSource.id === 'string' && (/^custom:[A-Za-z0-9_-]{20,80}$/.test(wallpaperSource.id) || wallpaperSource.id === '') ? wallpaperSource.id : '';
    const idsInCarousel = Array.isArray(wallpaperSource.carousel) ? wallpaperSource.carousel.filter(item => typeof item === 'string' && /^custom:[A-Za-z0-9_-]{20,80}$/.test(item)).slice(0,20) : [];
    const wallpaper = {
      id: wallpaperId,
      carousel: idsInCarousel,
      fit: ['cover','contain'].includes(wallpaperSource.fit) ? wallpaperSource.fit : 'cover',
      focus_x: finite(wallpaperSource.focus_x ?? 50,0,100,50),
      focus_y: finite(wallpaperSource.focus_y ?? 50,0,100,50),
      scale: finite(wallpaperSource.scale ?? 100,100,300,100),
      brightness: finite(wallpaperSource.brightness ?? 1,0,1,1),
      blur: finite(wallpaperSource.blur ?? 0,0,24,0),
      overlay_color: /^#[0-9a-fA-F]{6}$/.test(String(wallpaperSource.overlay_color || '')) ? String(wallpaperSource.overlay_color).toUpperCase() : '#000000',
      overlay: finite(wallpaperSource.overlay ?? 0,0,.8,0),
      interval_seconds: finite(wallpaperSource.interval_seconds ?? 60,15,86400,60),
      transition: ['fade','cut'].includes(wallpaperSource.transition) ? wallpaperSource.transition : 'fade'
    };
    const widgetIds = new Set();
    const widgets = (Array.isArray(layout.widgets) ? layout.widgets : []).slice(0,40).map((widget, widgetIndex) => {
      if (!widget || typeof widget !== 'object' || !CLOCK_WIDGET_TYPES.has(widget.type)) error(400, `桌面时钟小组件 ${widgetIndex + 1} 类型无效。`);
      const widgetId = typeof widget.id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(widget.id) ? widget.id : '';
      if (!widgetId || widgetIds.has(widgetId)) error(400, '桌面时钟小组件编号无效或重复。');
      widgetIds.add(widgetId);
      const settings = widget.settings && typeof widget.settings === 'object' && !Array.isArray(widget.settings) ? widget.settings : {};
      return {
        id: widgetId, type: widget.type,
        title: typeof widget.title === 'string' ? widget.title.slice(0,120) : '',
        x: finite(widget.x ?? 5,0,95,5),
        y: finite(widget.y ?? 5,0,95,5),
        w: finite(widget.w ?? 24,5,100,24),
        h: finite(widget.h ?? 12,5,100,12),
        visible: widget.visible !== false, locked: widget.locked === true,
        settings: {
          text: typeof settings.text === 'string' ? settings.text.slice(0,3000) : '',
          value: typeof settings.value === 'string' ? settings.value.slice(0,2048) : '',
          target_at: typeof settings.target_at === 'string' && Number.isFinite(Date.parse(settings.target_at)) ? settings.target_at : '',
          start_date: typeof settings.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(settings.start_date) ? settings.start_date : '',
          week_offset: Math.round(Math.max(-5,Math.min(5,Number(settings.week_offset ?? 0)))),
          color: /^#[0-9a-fA-F]{6}$/.test(String(settings.color || '')) ? String(settings.color).toUpperCase() : '#F2F2F2',
          font_size: finite(settings.font_size ?? 24,12,96,24),
          align: ['left','center','right'].includes(settings.align) ? settings.align : 'left',
          media_id: typeof settings.media_id === 'string' && /^[A-Za-z0-9_-]{20,80}$/.test(settings.media_id) ? settings.media_id : '',
          fit: ['cover','contain'].includes(settings.fit) ? settings.fit : 'contain'
        }
      };
    });
    return { id, name, config, wallpaper, widgets, updated_at: typeof layout.updated_at === 'string' ? layout.updated_at : timestamp() };
  });
}

function validateDisplaySettings(input, current = DEFAULT_DISPLAY_SETTINGS) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) error(400, '大屏设置格式无效。');
  if (input.display_style !== undefined && !['classic','apple'].includes(input.display_style)) input = { ...input, display_style: 'classic' };
  const next = { ...current };
  // Preserve legacy custom information layouts, while exposing only one information mode.
  if (input.mode === 'custom_information' || input.mode === 'information_custom') input = { ...input, mode: 'information' };
  const enums = {
    mode: ['standard', 'immersive', 'desktop_clock', 'countdown', 'information', 'media', 'whiteboard'],
    theme: ['dark', 'light', 'system'], display_style: ['classic', 'apple'], empty_strategy: ['latest'], layout: ['standard', 'full', 'equal'],
    // Legacy ids remain readable for already-saved class/device settings. New
    // writes use the six registered effects from public/assets/display-motion.js.
    display_transition_effect: ['fade','push','zoom','blur','veil','dissolve','spatial-reflow','glass-focus','layered-reveal','light-curtain','spatial-travel','module-recompose'], display_motion_profile: ['adaptive','cinematic','balanced','performance','off'],
    desktop_clock_style: [...CLOCK_STYLES], desktop_clock_position: ['center', 'left', 'right', 'top', 'bottom'],
    desktop_clock_align: ['left','center','right'], desktop_clock_colon: ['solid','blink','hidden'],
    desktop_clock_date_format: ['long','numeric','iso','month-day'],
    desktop_clock_font: ['oppo-sans','system-mono','system-sans','system-serif','system-rounded','system-digital','custom'],
    desktop_clock_dot_shape: ['circle','square'], desktop_clock_effects: ['static','subtle','full'],
    desktop_clock_transition: ['scroll','flip','fade','blur','elastic','none'],
    countdown_mode: ['duration', 'date'], countdown_status: ['idle', 'running', 'paused', 'finished'],
    timer_type: ['countdown', 'countup', 'focus', 'date'], timer_status: ['idle', 'running', 'paused', 'finished'],
    timer_phase: ['focus', 'break'], timer_display_mode: ['floating', 'fullscreen'],
    timer_previous_mode: ['standard', 'immersive', 'desktop_clock', 'information', 'media'],
    countdown_end_behavior: ['hold', 'desktop_clock', 'standard'],
    information_layout: ['main-aside', 'columns', 'single'],
    information_dynamic_mode: ['smart','static'], information_priority_profile: ['balanced','schedule-first','tasks-first'],
    image_default_fit: ['contain', 'cover'], whiteboard_smoothing: ['low-latency', 'standard', 'smooth']
  };
  const legacyMode = input.mode === 'standby';
  for (const [key, allowed] of Object.entries(enums)) {
    if (input[key] === undefined) continue;
    if (key === 'mode' && legacyMode) { next.mode = 'desktop_clock'; continue; }
    if (key === 'empty_strategy' && input[key] === 'standby') { next.empty_strategy = 'latest'; continue; }
    if (key === 'countdown_end_behavior' && input[key] === 'standby') { next.countdown_end_behavior = 'desktop_clock'; continue; }
    if (key === 'timer_previous_mode' && input[key] === 'standby') { next.timer_previous_mode = 'desktop_clock'; continue; }
    if (!allowed.includes(input[key])) error(400, `大屏设置 ${key} 无效。`);
    next[key] = input[key];
  }
  const numbers = {
    title_size: [40, 88], body_size: [20, 54], line_height: [1.3, 2.2], library_width: [18, 34], page_interval: [5, 180], switch_interval: [5, 3600],
    display_transition_duration: [.25, 1.8], desktop_clock_size: [80, 400], desktop_clock_weight: [200, 900], desktop_clock_opacity: [.25, 1], desktop_clock_letter_spacing: [-.15, .2], desktop_clock_shadow: [0, 1],
    desktop_clock_date_size: [12,72], desktop_clock_date_weight: [200,900], desktop_clock_weekday_size: [12,72], desktop_clock_weekday_weight: [200,900],
    desktop_clock_dot_size: [1, 18], desktop_clock_dot_gap: [1, 14], desktop_clock_digit_brightness: [.2, 1], desktop_clock_seven_glow: [0, 1], desktop_clock_seven_off_segments: [0, .5],
    desktop_clock_flip_speed: [.1, 1.2], desktop_clock_transition_duration: [.15,.85], desktop_clock_outline_width: [1, 8], desktop_clock_pixel_size: [2, 14], desktop_clock_particle_size: [1, 8], desktop_clock_particle_density: [.1, 1], desktop_clock_particle_speed: [.2, 3], desktop_clock_brightness: [.1,1],
    countdown_duration_seconds: [30, 86400], countdown_remaining_seconds: [0, 86400],
    timer_elapsed_seconds: [0, 86400], timer_focus_seconds: [60, 10800], timer_break_seconds: [30, 3600],
    timer_focus_cycles: [1, 12], timer_cycle_index: [1, 12], image_zoom_max: [2, 4], toolbar_auto_hide_seconds: [1, 30]
  };
  for (const [key, [minimum, maximum]] of Object.entries(numbers)) {
    if (input[key] === undefined) continue;
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < minimum || value > maximum) error(400, `大屏设置 ${key} 超出范围。`);
    const decimalKeys = new Set([
      'line_height','desktop_clock_opacity','desktop_clock_letter_spacing','desktop_clock_shadow','desktop_clock_digit_brightness','desktop_clock_seven_glow',
      'display_transition_duration','desktop_clock_seven_off_segments','desktop_clock_flip_speed','desktop_clock_transition_duration','desktop_clock_particle_density','desktop_clock_particle_speed','desktop_clock_brightness','image_zoom_max'
    ]);
    next[key] = decimalKeys.has(key) ? Math.round(value * 100) / 100 : Math.round(value);
  }
  for (const key of [
    'library_visible', 'show_brand', 'show_clock', 'hide_header_in_immersive', 'wake_on_publish', 'auto_page_turn', 'black_screen', 'frozen', 'auto_play', 'loop_playback',
    'desktop_clock_hour12','desktop_clock_seconds','desktop_clock_ampm','desktop_clock_date','desktop_clock_weekday','desktop_clock_flip_animation','desktop_clock_number_particles','desktop_clock_background_particles',
    'information_clock', 'information_today', 'information_latest', 'information_show_courses', 'information_show_tasks', 'information_show_announcements', 'information_show_events', 'local_controls_enabled', 'image_zoom_enabled',
    'image_double_tap_zoom', 'whiteboard_stylus_priority', 'whiteboard_finger_writing', 'toolbar_fixed_visible'
  ]) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'boolean') error(400, `大屏设置 ${key} 必须为布尔值。`);
    next[key] = input[key];
  }
  // Automatic carousel is intentionally cyclic: callers can enable or pause playback,
  // but reaching the last eligible item never turns the carousel into a one-shot queue.
  next.loop_playback = true;
  for (const key of ['desktop_clock_color','desktop_clock_background','desktop_clock_date_color','desktop_clock_weekday_color']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(input[key])) error(400, `大屏设置 ${key} 必须是有效的十六进制颜色。`);
    next[key] = input[key].toUpperCase();
  }
  if (input.countdown_title !== undefined) {
    if (typeof input.countdown_title !== 'string' || input.countdown_title.length > 120) error(400, '倒计时标题不能超过 120 个字符。');
    next.countdown_title = input.countdown_title;
  }
  if (input.timer_title !== undefined) {
    if (typeof input.timer_title !== 'string' || input.timer_title.length > 120) error(400, '计时标题不能超过 120 个字符。');
    next.timer_title = input.timer_title.trim();
  }
  if (input.timer_started_at !== undefined) {
    if (input.timer_started_at !== '' && (typeof input.timer_started_at !== 'string' || !Number.isFinite(Date.parse(input.timer_started_at)))) error(400, '计时开始时间无效。');
    next.timer_started_at = input.timer_started_at;
  }
  for (const key of ['countdown_target_at', 'countdown_end_at']) {
    if (input[key] === undefined) continue;
    const value = input[key];
    if (value !== '' && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) error(400, `大屏设置 ${key} 必须是有效的时间。`);
    next[key] = value;
  }
  if (input.time_zone !== undefined) {
    try { new Intl.DateTimeFormat('zh-CN', { timeZone: input.time_zone }).format(); }
    catch { error(400, '大屏时区无效。'); }
    next.time_zone = input.time_zone;
  }
  if (input.active_plan_id !== undefined) {
    if (typeof input.active_plan_id !== 'string' || input.active_plan_id.length > 40) error(400, '当前展示计划标识无效。');
    next.active_plan_id = input.active_plan_id;
  }
  if(input.active_plan_updated_at!==undefined){if(typeof input.active_plan_updated_at!=='string'||input.active_plan_updated_at.length>40)error(400,'计划更新时间无效。');next.active_plan_updated_at=input.active_plan_updated_at;}
  if (input.plan_base_settings !== undefined) {
    if (input.plan_base_settings !== null && (!input.plan_base_settings || typeof input.plan_base_settings !== 'object' || Array.isArray(input.plan_base_settings))) error(400, '计划恢复配置无效。');
    next.plan_base_settings = input.plan_base_settings;
  }
  if (input.information_layout_config !== undefined) {
    const layout=input.information_layout_config;
    if(layout===null) next.information_layout_config=null;
    else {
      if(!layout||typeof layout!=='object'||Array.isArray(layout))error(400,'设备综合信息布局无效。');
      if(typeof layout.name!=='string'||!layout.name.trim()||layout.name.length>120)error(400,'设备布局名称无效。');
      const widgets=validateInformationWidgets(layout.widgets||[]);
      next.information_layout_config={id:String(layout.id||'custom').slice(0,80),name:layout.name.trim(),preset:['main-aside','columns','single','custom'].includes(layout.preset)?layout.preset:'custom',revision:Math.max(1,Math.round(Number(layout.revision)||1)),widgets,updated_at:typeof layout.updated_at==='string'?layout.updated_at:timestamp()};
    }
  }
  if (input.eyecare !== undefined) next.eyecare = validateEyecareConfig(input.eyecare, current.eyecare || DEFAULT_EYECARE_CONFIG);
  else if (!next.eyecare) next.eyecare = { ...DEFAULT_EYECARE_CONFIG };
  const layoutsInput = input.desktop_clock_layouts === undefined ? current.desktop_clock_layouts : input.desktop_clock_layouts;
  let layouts = validateDesktopClockLayouts(layoutsInput, next);
  if (!layouts.length) layouts = [{ id:'default', name:'日常布局', config:Object.fromEntries(DESKTOP_CLOCK_CONFIG_KEYS.map(key=>[key,next[key]])),
    wallpaper:{ id:'',carousel:[],fit:'cover',focus_x:50,focus_y:50,scale:100,brightness:1,blur:0,overlay_color:'#000000',overlay:0,interval_seconds:60,transition:'fade' }, widgets:[], updated_at:timestamp() }];
  const requestedActiveLayout = typeof input.desktop_clock_active_layout_id === 'string' ? input.desktop_clock_active_layout_id : (current.desktop_clock_active_layout_id || layouts[0].id);
  const activeLayoutId = layouts.some(layout => layout.id === requestedActiveLayout) ? requestedActiveLayout : layouts[0].id;
  const activeLayout = layouts.find(layout => layout.id === activeLayoutId);
  const selectingSavedLayout = activeLayoutId !== (current.desktop_clock_active_layout_id || '');
  if (selectingSavedLayout && activeLayout?.config) for (const key of DESKTOP_CLOCK_CONFIG_KEYS) if (activeLayout.config[key] !== undefined) next[key] = activeLayout.config[key];
  const activeClockConfig = Object.fromEntries(DESKTOP_CLOCK_CONFIG_KEYS.map(key => [key,next[key]]));
  layouts = layouts.map(layout => layout.id === activeLayoutId ? { ...layout, config:activeClockConfig, updated_at:timestamp() } : layout);
  next.desktop_clock_layouts = layouts;
  next.desktop_clock_active_layout_id = activeLayoutId;
  next.desktop_clock_version = 1;
  if (input.desktop_clock_custom_font_id !== undefined) {
    if (typeof input.desktop_clock_custom_font_id !== 'string' || (input.desktop_clock_custom_font_id && !/^[A-Za-z0-9_-]{16,80}$/.test(input.desktop_clock_custom_font_id))) error(400,'自定义字体资源标识无效。');
    next.desktop_clock_custom_font_id = input.desktop_clock_custom_font_id;
  }
  return next;
}

function validateDisplayOSConfig(input, current = DISPLAY_OS_DEFAULT_CONFIG) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) error(400, 'Display OS 配置格式无效。');
  const next = { ...DISPLAY_OS_DEFAULT_CONFIG, ...current };
  const enums = {
    theme: ['light','dark'], topbar_style: ['minimal','pill','separated'], dock_position: ['bottom','left'], dock_alignment: ['start','center','end'],
    startup_app: [...DISPLAY_OS_APPS], reading_layout: ['full','dual','editorial'], course_default_view: ['today','timeline','focus','week','next']
  };
  for (const [key, choices] of Object.entries(enums)) {
    if (input[key] === undefined) continue;
    if (!choices.includes(input[key])) error(400, `Display OS 配置 ${key} 无效。`);
    next[key] = input[key];
  }
  for (const key of ['show_topbar','show_dock','show_clock','show_class','dock_auto_hide','desktop_labels_visible']) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== 'boolean') error(400, `Display OS 配置 ${key} 必须为布尔值。`);
    next[key] = input[key];
  }
  for (const key of ['desktop_app_ids','dock_app_ids']) {
    if (input[key] === undefined) continue;
    if (!Array.isArray(input[key]) || input[key].length > DISPLAY_OS_PINNABLE_APPS.length || input[key].some(value => !DISPLAY_OS_PINNABLE_APPS.includes(String(value)))) error(400, `Display OS 配置 ${key} 无效。`);
    next[key] = [...new Set(input[key].map(String))];
  }
  if (input.desktop_wallpaper_id !== undefined) {
    const value=String(input.desktop_wallpaper_id||'');
    if(value&&!/^[A-Za-z0-9_-]{20,80}$/.test(value))error(400,'Display OS 桌面壁纸标识无效。');
    next.desktop_wallpaper_id=value;
  }
  if(input.desktop_wallpaper_cycle_ids!==undefined){
    if(!Array.isArray(input.desktop_wallpaper_cycle_ids)||input.desktop_wallpaper_cycle_ids.length>20||input.desktop_wallpaper_cycle_ids.some(value=>typeof value!=='string'||!/^[A-Za-z0-9_-]{20,80}$/.test(value)))error(400,'Display OS 桌面轮播壁纸列表无效。');
    next.desktop_wallpaper_cycle_ids=[...new Set(input.desktop_wallpaper_cycle_ids)];
  }
  if(input.desktop_wallpaper_cycle_seconds!==undefined){
    const value=Number(input.desktop_wallpaper_cycle_seconds);
    if(!Number.isInteger(value)||value<60||value>86400)error(400,'Display OS 桌面壁纸轮播间隔必须为 60 至 86400 秒。');
    next.desktop_wallpaper_cycle_seconds=value;
  }
  for (const [key, min, max] of [['title_size',32,96],['body_size',22,64]]) {
    if (input[key] === undefined) continue;
    const value = Number(input[key]);
    if (!Number.isInteger(value) || value < min || value > max) error(400, `Display OS 配置 ${key} 超出范围。`);
    next[key] = value;
  }
  for (const [key, min, max] of [
    ['desktop_grid_columns',3,10],['desktop_icon_size',40,96],['desktop_tile_gap',4,32],
    ['dock_item_size',40,76],['dock_icon_size',18,40],['dock_gap',0,18],['dock_background_strength',78,98]
  ]) {
    if (input[key] === undefined) continue;
    const value = Number(input[key]);
    if (!Number.isInteger(value) || value < min || value > max) error(400, `Display OS 配置 ${key} 超出范围。`);
    next[key] = value;
  }
  if (input.overview !== undefined) {
    if (!input.overview || typeof input.overview !== 'object' || Array.isArray(input.overview)) error(400, 'Display OS 总览配置格式无效。');
    const curOv = current.overview || DISPLAY_OS_DEFAULT_CONFIG.overview;
    const preset = ['adaptive', 'structured', 'clock-focused'].includes(input.overview.preset) ? input.overview.preset : curOv.preset;
    next.overview = {
      preset,
      hide_empty: input.overview.hide_empty !== undefined ? Boolean(input.overview.hide_empty) : Boolean(curOv.hide_empty),
      show_seconds: input.overview.show_seconds !== undefined ? Boolean(input.overview.show_seconds) : Boolean(curOv.show_seconds),
      show_date: input.overview.show_date !== undefined ? Boolean(input.overview.show_date) : curOv.show_date !== false,
      show_weekday: input.overview.show_weekday !== undefined ? Boolean(input.overview.show_weekday) : curOv.show_weekday !== false
    };
  }
  if (input.knowledge !== undefined) {
    if (!input.knowledge || typeof input.knowledge !== 'object' || Array.isArray(input.knowledge)) error(400, 'Display OS 知识配置格式无效。');
    const curKn = current.knowledge || DISPLAY_OS_DEFAULT_CONFIG.knowledge;
    const default_mode = ['standard', 'board', 'immersive'].includes(input.knowledge.default_mode) ? input.knowledge.default_mode : curKn.default_mode;
    const font_scale = ['compact', 'standard', 'large'].includes(input.knowledge.font_scale) ? input.knowledge.font_scale : curKn.font_scale;
    const interval = Number(input.knowledge.carousel_interval_seconds ?? curKn.carousel_interval_seconds);
    next.knowledge = {
      default_mode,
      font_scale,
      show_date: input.knowledge.show_date !== undefined ? Boolean(input.knowledge.show_date) : curKn.show_date !== false,
      carousel_enabled: input.knowledge.carousel_enabled !== undefined ? Boolean(input.knowledge.carousel_enabled) : Boolean(curKn.carousel_enabled),
      carousel_interval_seconds: Number.isFinite(interval) ? Math.max(5, Math.min(180, Math.round(interval))) : 20
    };
  }
  if (input.media !== undefined) {
    if (!input.media || typeof input.media !== 'object' || Array.isArray(input.media)) error(400, 'Display OS 媒体配置格式无效。');
    const curMd = current.media || DISPLAY_OS_DEFAULT_CONFIG.media;
    const default_view = ['single', 'grid', 'honeycomb', 'filmstrip'].includes(input.media.default_view) ? input.media.default_view : curMd.default_view;
    const default_fit = ['contain', 'cover'].includes(input.media.default_fit) ? input.media.default_fit : curMd.default_fit;
    const interval = Number(input.media.slideshow_interval_seconds ?? curMd.slideshow_interval_seconds);
    next.media = {
      default_view,
      default_fit,
      capsule_auto_hide: input.media.capsule_auto_hide !== undefined ? Boolean(input.media.capsule_auto_hide) : Boolean(curMd.capsule_auto_hide),
      slideshow_enabled: input.media.slideshow_enabled !== undefined ? Boolean(input.media.slideshow_enabled) : Boolean(curMd.slideshow_enabled),
      slideshow_interval_seconds: Number.isFinite(interval) ? Math.max(3, Math.min(120, Math.round(interval))) : 12
    };
  }
  if (input.motion !== undefined) {
    if (!input.motion || typeof input.motion !== 'object' || Array.isArray(input.motion)) error(400, 'Display OS 动效配置格式无效。');
    const curMo = current.motion || DISPLAY_OS_DEFAULT_CONFIG.motion;
    const effect = ['spatial-focus', 'editorial-slide', 'depth-fade', 'parallax-glide', 'soft-zoom', 'instant'].includes(input.motion.effect) ? input.motion.effect : curMo.effect;
    const profile = ['rich', 'balanced', 'performance', 'minimal'].includes(input.motion.profile) ? input.motion.profile : curMo.profile;
    const duration = Number(input.motion.duration_ms ?? curMo.duration_ms);
    const intensity = Number(input.motion.intensity ?? curMo.intensity);
    next.motion = {
      enabled: input.motion.enabled !== undefined ? Boolean(input.motion.enabled) : curMo.enabled !== false,
      effect,
      profile,
      duration_ms: Number.isFinite(duration) ? Math.max(300, Math.min(1600, Math.round(duration))) : 850,
      intensity: Number.isFinite(intensity) ? Math.max(10, Math.min(100, Math.round(intensity))) : 65,
      respect_reduced_motion: input.motion.respect_reduced_motion !== undefined ? Boolean(input.motion.respect_reduced_motion) : curMo.respect_reduced_motion !== false
    };
  }
  if (input.eyecare !== undefined) {
    next.eyecare = validateEyecareConfig(input.eyecare, current.eyecare || DISPLAY_OS_DEFAULT_CONFIG.eyecare);
  } else if (!next.eyecare) {
    next.eyecare = { ...DEFAULT_EYECARE_CONFIG };
  }
  next.schema_version = 2;
  return next;
}

async function readDisplayOSConfig(db, terminalId = null) {
  if (terminalId) {
    const device = await first(db, 'SELECT scope_key,schema_version,revision,config_json,updated_at FROM display_os_configs WHERE scope_key=?', terminalId);
    if (device) return { settings: validateDisplayOSConfig(parseStoredJson(device.config_json, {})), schema_version: Number(device.schema_version || 1), revision: Number(device.revision || 1), updated_at: device.updated_at || null, scope: 'terminal' };
  }
  const shared = await first(db, "SELECT scope_key,schema_version,revision,config_json,updated_at FROM display_os_configs WHERE scope_key='default'");
  if (!shared) return { settings: { ...DISPLAY_OS_DEFAULT_CONFIG }, schema_version: 2, revision: 0, updated_at: null, scope: 'default' };
  return { settings: validateDisplayOSConfig(parseStoredJson(shared.config_json, {})), schema_version: Number(shared.schema_version || 1), revision: Number(shared.revision || 1), updated_at: shared.updated_at || null, scope: 'default' };
}

async function readDisplayOSSystem(db, terminalId) {
  const row = terminalId ? await first(db, 'SELECT active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at FROM display_os_systems WHERE terminal_id=?', terminalId) : null;
  return row ? {
    active_system: row.active_system === 'display-os' ? 'display-os' : 'classic',
    desired_system: row.desired_system === 'display-os' ? 'display-os' : 'classic',
    system_revision: Number(row.system_revision || 0), applied_config_revision: Number(row.applied_config_revision || 0),
    last_error: String(row.last_error || ''), updated_at: row.updated_at || null
  } : { active_system: 'classic', desired_system: 'classic', system_revision: 0, applied_config_revision: 0, last_error: '', updated_at: null };
}

function normalizeDisplayOSRuntime(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const appById = new Map(DISPLAY_OS_APP_CATALOG.map(app => [app.id, app]));
  const appIds = [...new Set((Array.isArray(input.app_ids) ? input.app_ids : [])
    .map(value => String(value || '')).filter(value => appById.has(value)))].slice(0, DISPLAY_OS_APP_CATALOG.length);
  const capabilities = [...new Set((Array.isArray(input.capabilities) ? input.capabilities : [])
    .map(value => String(value || '')).filter(value => DISPLAY_OS_RUNTIME_CAPABILITIES.has(value)))].slice(0, DISPLAY_OS_RUNTIME_CAPABILITIES.size);
  const protocol = Number(input.protocol_version);
  const reportedAt = typeof input.reported_at === 'string' && Number.isFinite(Date.parse(input.reported_at))
    ? new Date(Date.parse(input.reported_at)).toISOString() : timestamp();
  return {
    protocol_version: Number.isSafeInteger(protocol) && protocol > 0 && protocol <= 100 ? protocol : null,
    system_version: String(input.system_version || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40),
    build_id: String(input.build_id || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80),
    app_ids: appIds,
    capabilities,
    reported_at: reportedAt
  };
}

function normalizeDisplayOSWindowState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const read = (camel, snake) => input[camel] ?? input[snake];
  const validApp = value => DISPLAY_OS_REGISTERED_APPS.has(value);
  const layouts = new Set(['side-by-side','stacked','floating','pip','secondary-maximized']);
  const recentApps = read('recentApps','recent_apps');
  const recent = Array.isArray(recentApps) ? [...new Set(recentApps.filter(validApp))].slice(0,8) : [];
  const secondaryValue = read('secondaryApp','secondary_app');
  const secondary = validApp(secondaryValue) ? secondaryValue : '';
  const layout = read('layout','layout');
  const ratio = read('ratio','ratio');
  const focusedWindow = read('focusedWindow','focused_window');
  const secondaryMinimized = read('secondaryMinimized','secondary_minimized');
  const mainApp = read('mainApp','main_app');
  const safeMain = validApp(mainApp) ? mainApp : 'home';
  const secondaryMetadata = DISPLAY_OS_APP_CATALOG.find(app=>app.id===secondary);
  const safeSecondary = secondary !== safeMain && secondaryMetadata?.windowable === true && !secondaryMetadata.exclusiveSurface ? secondary : '';
  const safeSecondaryMinimized = Boolean(secondaryMinimized && safeSecondary);
  return {
    main_app: safeMain,
    secondary_app: safeSecondary,
    layout: safeSecondary && layouts.has(layout) ? layout : 'side-by-side',
    ratio: Number.isFinite(Number(ratio)) ? Math.max(0.3,Math.min(0.7,Number(ratio))) : 0.5,
    focused_window: focusedWindow === 'secondary' && safeSecondary && !safeSecondaryMinimized ? 'secondary' : 'main',
    secondary_minimized: safeSecondaryMinimized,
    recent_apps: recent
  };
}

function displayOSRuntimeFromInteraction(interaction) {
  const runtime = interaction?.display_os_runtime;
  if (!runtime || typeof runtime !== 'object' || Array.isArray(runtime)) return null;
  return normalizeDisplayOSRuntime(runtime);
}

const DISPLAY_AUTOMATION_ACTION_TYPES = new Set(['scene','app','notification','focus','timer']);
const DISPLAY_AUTOMATION_RESULT_TYPES = new Set([...DISPLAY_AUTOMATION_ACTION_TYPES,'window-control','app-control']);
const DISPLAY_AUTOMATION_CONDITION_MODES = new Set(['any','on','off']);
const DISPLAY_AUTOMATION_PRIORITY_MIN = 1;
const DISPLAY_AUTOMATION_PRIORITY_MAX = 9;
const DISPLAY_AUTOMATION_MAX_ACTIONS = 8;

function automationText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeDisplayAutomationConditions(input) {
  if (input === undefined) return { appIds: [], dnd: 'any', teachingLocked: 'any', weekdays: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input)) error(400, '自动化适用条件格式无效。');
  const allowed = new Set(['appIds','dnd','teachingLocked','weekdays']);
  if (Object.keys(input).some(key => !allowed.has(key))) error(400, '自动化适用条件包含不支持的字段。');
  const appIds = [...new Set((Array.isArray(input.appIds) ? input.appIds : []).map(value => String(value || '')).filter(value => DISPLAY_OS_APPS.has(value)))];
  if (appIds.length > DISPLAY_OS_APPS.size) error(400, '自动化适用应用过多。');
  const dnd = input.dnd === undefined ? 'any' : String(input.dnd);
  const teachingLocked = input.teachingLocked === undefined ? 'any' : String(input.teachingLocked);
  if (!DISPLAY_AUTOMATION_CONDITION_MODES.has(dnd)) error(400, '免打扰适用条件无效。');
  if (!DISPLAY_AUTOMATION_CONDITION_MODES.has(teachingLocked)) error(400, '教学锁定适用条件无效。');
  const weekdays = [...new Set((Array.isArray(input.weekdays) ? input.weekdays : []).map(Number).filter(day => Number.isInteger(day) && day >= 1 && day <= 7))].sort((a,b) => a-b);
  return { appIds, dnd, teachingLocked, weekdays };
}

function normalizeDisplayAutomationActions(input, sceneId) {
  const source = Array.isArray(input) ? input : sceneId ? [{ type:'scene', sceneId }] : [];
  if (!source.length) error(400, '自动化规则至少需要一个动作。');
  if (source.length > DISPLAY_AUTOMATION_MAX_ACTIONS) error(400, `自动化规则最多包含 ${DISPLAY_AUTOMATION_MAX_ACTIONS} 个动作。`);
  return source.map(action => {
    if (!action || typeof action !== 'object' || Array.isArray(action) || !DISPLAY_AUTOMATION_ACTION_TYPES.has(action.type)) error(400, '自动化动作类型无效。');
    if (action.type === 'scene') {
      if (Object.keys(action).some(key => !['type','sceneId'].includes(key))) error(400, '场景动作包含不支持的字段。');
      const target = String(action.sceneId || '');
      if (!/^[A-Za-z0-9_-]{1,96}$/.test(target)) error(400, '自动化目标场景标识无效。');
      return { type:'scene', sceneId:target };
    }
    if (action.type === 'app') {
      if (Object.keys(action).some(key => !['type','appId'].includes(key))) error(400, '应用动作包含不支持的字段。');
      const appId = String(action.appId || '');
      if (!DISPLAY_OS_APPS.has(appId)) error(400, '自动化目标应用无效。');
      return { type:'app', appId };
    }
    if (action.type === 'notification') {
      if (Object.keys(action).some(key => !['type','title','message','level'].includes(key))) error(400, '通知动作包含不支持的字段。');
      const title = automationText(action.title, 48) || '课堂提醒';
      const message = automationText(action.message, 180);
      if (!message) error(400, '通知动作需要提醒内容。');
      const level = action.level === 'important' ? 'important' : 'info';
      return { type:'notification', title, message, level };
    }
    if (action.type === 'focus') {
      if (Object.keys(action).some(key => !['type','doNotDisturb','teachingLocked','hideDock'].includes(key))) error(400, '专注动作包含不支持的字段。');
      const next = { type:'focus' };
      let changed = false;
      for (const key of ['doNotDisturb','teachingLocked','hideDock']) {
        if (action[key] === undefined) continue;
        if (typeof action[key] !== 'boolean') error(400, '专注动作的开关值必须为布尔值。');
        next[key] = action[key];
        changed = true;
      }
      if (!changed) error(400, '专注动作至少需要设置一个开关。');
      return next;
    }
    if (Object.keys(action).some(key => !['type','seconds','label'].includes(key))) error(400, '计时动作包含不支持的字段。');
    const seconds = Number(action.seconds);
    if (!Number.isInteger(seconds) || seconds < 10 || seconds > 86400) error(400, '计时动作时长须为 10 至 86400 秒。');
    return { type:'timer', seconds, label: automationText(action.label, 32) || '自动化计时' };
  });
}

function normalizeDisplayAutomationRule(input) {
  const allowed = new Set(['id','name','enabled','priority','sceneId','trigger','conditions','actions','skipWhileWhiteboard','skipWhileLocked','updatedAt','revision']);
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.has(key))) error(400, '自动化规则包含不支持的字段。');
  const id = String(input.id || '');
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) error(400, '自动化规则标识无效。');
  const trigger = input.trigger;
  const triggerKeys = new Set(['type','time','date','weekdays','idleMinutes']);
  if (!trigger || typeof trigger !== 'object' || Array.isArray(trigger) || Object.keys(trigger).some(key => !triggerKeys.has(key)) || !DISPLAY_AUTOMATION_TRIGGERS.has(trigger.type)) error(400, '自动化触发条件无效。');
  const type = trigger.type;
  const time = trigger.time === undefined ? '08:00' : trigger.time;
  if (!validClockTime(time)) error(400, '自动化触发时间无效。');
  const date = type === 'date-time' ? String(trigger.date || '') : '';
  if (type === 'date-time' && !isValidDate(date)) error(400, '自动化日期无效。');
  const weekdays = [...new Set((Array.isArray(trigger.weekdays) ? trigger.weekdays : []).map(Number).filter(day => Number.isInteger(day) && day >= 1 && day <= 7))].sort((a,b) => a-b);
  const idleMinutes = Math.max(5, Math.min(240, Math.round(Number(trigger.idleMinutes) || 15)));
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') error(400, '自动化启用状态无效。');
  if (input.skipWhileWhiteboard !== undefined && typeof input.skipWhileWhiteboard !== 'boolean') error(400, '白板保护选项无效。');
  if (input.skipWhileLocked !== undefined && typeof input.skipWhileLocked !== 'boolean') error(400, '教学锁定保护选项无效。');
  const priority = input.priority === undefined ? 5 : Number(input.priority);
  if (!Number.isInteger(priority) || priority < DISPLAY_AUTOMATION_PRIORITY_MIN || priority > DISPLAY_AUTOMATION_PRIORITY_MAX) error(400, '自动化优先级须为 1 至 9。');
  const legacySceneId = input.sceneId === undefined ? '' : String(input.sceneId || '');
  if (legacySceneId && !/^[A-Za-z0-9_-]{1,96}$/.test(legacySceneId)) error(400, '自动化目标场景标识无效。');
  const actions = normalizeDisplayAutomationActions(input.actions, legacySceneId);
  const sceneId = actions.find(action => action.type === 'scene')?.sceneId || '';
  return {
    id,
    name: automationText(input.name, 48) || '未命名规则',
    enabled: input.enabled === true,
    priority,
    sceneId,
    trigger: { type, time, date, weekdays: weekdays.length ? weekdays : [1,2,3,4,5], idleMinutes },
    conditions: normalizeDisplayAutomationConditions(input.conditions),
    actions,
    skipWhileWhiteboard: input.skipWhileWhiteboard !== false,
    skipWhileLocked: input.skipWhileLocked !== false,
    updatedAt: Number.isFinite(Number(input.updatedAt)) ? Number(input.updatedAt) : Date.now()
  };
}

function validateDisplayAutomationRules(value) {
  if (!Array.isArray(value) || value.length > 100) error(400, '自动化规则必须为数组，最多保存 100 条。');
  const rules = value.map(normalizeDisplayAutomationRule);
  if (new Set(rules.map(rule => rule.id)).size !== rules.length) error(400, '自动化规则标识重复。');
  return rules;
}

const DISPLAY_SNAPSHOT_FORMAT = 'classnote-display-os-server-snapshot';
const DISPLAY_SNAPSHOT_MAX_BYTES = 256 * 1024;
const DISPLAY_SNAPSHOT_FORBIDDEN_KEY = /(token|credential|password|secret|authorization|cookie|hash|script|command)/i;

function assertSnapshotSafeKeys(value, depth = 0) {
  if (depth > 8) error(400, '配置快照嵌套过深。');
  if (Array.isArray(value)) { for (const item of value) assertSnapshotSafeKeys(item, depth + 1); return; }
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    if (DISPLAY_SNAPSHOT_FORBIDDEN_KEY.test(key)) error(400, `配置快照不能包含敏感或可执行字段：${key}`);
    assertSnapshotSafeKeys(item, depth + 1);
  }
}

function validateDisplaySnapshotPayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) error(400, '配置快照格式无效。');
  if (input.format !== DISPLAY_SNAPSHOT_FORMAT || Number(input.version) !== 1) error(400, '配置快照格式或版本不受支持。');
  assertSnapshotSafeKeys(input);
  const settings = validateDisplayOSConfig(input.settings || {});
  const sceneSource = Array.isArray(input.scenes) ? input.scenes : [];
  if (sceneSource.length > 20) error(400, '配置快照最多包含 20 个教学场景。');
  const scenes = sceneSource.map((scene, index) => {
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) error(400, `教学场景 ${index + 1} 无效。`);
    const keys = new Set(['id','name','description','appId','secondaryAppId','layout','focusMode','motionProfile']);
    if (Object.keys(scene).some(key => !keys.has(key))) error(400, `教学场景 ${index + 1} 包含不支持的字段。`);
    const id = String(scene.id || '');
    if (!/^[A-Za-z0-9_-]{1,96}$/.test(id)) error(400, '教学场景标识无效。');
    if (!DISPLAY_OS_APPS.has(scene.appId)) error(400, '教学场景主应用无效。');
    if (scene.secondaryAppId && !DISPLAY_OS_APPS.has(scene.secondaryAppId)) error(400, '教学场景辅助应用无效。');
    return {
      id, name: automationText(scene.name, 48) || '未命名场景', description: automationText(scene.description, 180),
      appId: scene.appId, secondaryAppId: scene.secondaryAppId || null,
      layout: ['single','side-by-side','stacked','floating','pip'].includes(scene.layout) ? scene.layout : 'side-by-side',
      focusMode: scene.focusMode === true,
      motionProfile: ['performance','balanced','enhanced','adaptive'].includes(scene.motionProfile) ? scene.motionProfile : 'balanced'
    };
  });
  const automationInput = input.automation && typeof input.automation === 'object' ? input.automation : {};
  const rules = validateDisplayAutomationRules(Array.isArray(automationInput.rules) ? automationInput.rules : []).map(rule => ({ ...rule, enabled: false }));
  const prefsInput = input.preferences && typeof input.preferences === 'object' && !Array.isArray(input.preferences) ? input.preferences : {};
  const motion = motionPreferencesServer(prefsInput.motion);
  const live = liveActivityPreferencesServer(prefsInput.liveActivities);
  const focus = prefsInput.focus && typeof prefsInput.focus === 'object' ? {
    doNotDisturb: prefsInput.focus.doNotDisturb === true,
    teachingLocked: prefsInput.focus.teachingLocked === true,
    hideDock: prefsInput.focus.hideDock === true
  } : { doNotDisturb:false, teachingLocked:false, hideDock:false };
  const clock = prefsInput.clock && typeof prefsInput.clock === 'object' && !Array.isArray(prefsInput.clock) ? prefsInput.clock : {};
  const readingLayout = ['full','dual','editorial'].includes(prefsInput.readingLayout) ? prefsInput.readingLayout : 'editorial';
  return {
    format: DISPLAY_SNAPSHOT_FORMAT, version: 1, settings, scenes,
    automation: { rules, paused: true },
    preferences: { motion, liveActivities: live, focus, readingLayout, clock }
  };
}

function motionPreferencesServer(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const effects = new Set(['spatial','glass','layered','reveal','travel','rearrange']);
  const profiles = new Set(['performance','balanced','enhanced','adaptive']);
  const clamp = (number, min, max, fallback) => { const parsed = Number(number); return Number.isFinite(parsed) ? Math.max(min, Math.min(max, Math.round(parsed))) : fallback; };
  return {
    enabled: source.enabled !== false,
    effect: effects.has(source.effect) ? source.effect : 'spatial',
    profile: profiles.has(source.profile) ? source.profile : 'balanced',
    duration: clamp(source.duration, 600, 1200, 800),
    intensity: clamp(source.intensity, 10, 100, 55),
    respectReducedMotion: source.respectReducedMotion !== false
  };
}

function liveActivityPreferencesServer(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const types = source.types && typeof source.types === 'object' ? source.types : {};
  const allowed = ['timer','course','announcement','media','automation'];
  return {
    enabled: source.enabled !== false,
    types: Object.fromEntries(allowed.map(type => [type, types[type] !== false])),
    position: source.position === 'top' ? 'top' : 'above-dock',
    hideFinished: source.hideFinished !== false,
    autoHideSeconds: Math.max(30, Math.min(600, Math.round(Number(source.autoHideSeconds) || 120)))
  };
}

async function displayTerminalOr404(db, terminalId) {
  const id = String(terminalId || '');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(id)) error(400, '终端标识无效。');
  const row = await first(db, "SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", id);
  if (!row) error(404, '找不到该显示终端。');
  return row;
}

function displayAutomationPreview(rule, terminal) {
  const interaction = parseStoredJson(terminal?.interaction_state_json, {});
  const activeApp = DISPLAY_OS_APPS.has(interaction.active_app) ? interaction.active_app : 'home';
  const context = {
    activeApp,
    doNotDisturb: interaction.do_not_disturb === true,
    teachingLocked: interaction.teaching_locked === true,
    local: { weekday: 1 }
  };
  const condition = displayAutomationConditionFailure(rule, context);
  const online = terminal?.last_seen ? Date.now() - Date.parse(terminal.last_seen) <= 30_000 : false;
  return {
    rule,
    terminal: { terminal_id: terminal.terminal_id, terminal_name: terminal.terminal_name || '教室大屏', online, last_seen: terminal.last_seen || null },
    current: { active_app: activeApp, do_not_disturb: context.doNotDisturb, teaching_locked: context.teachingLocked, whiteboard_active: interaction.whiteboard_state === 'LOCAL_ACTIVE' || interaction.whiteboard_state === 'REMOTE_ACTIVE' },
    condition_failure: condition,
    would_run: !condition,
    actions: rule.actions,
    expires_in_seconds: 300
  };
}

async function readDisplayAutomation(db, terminalId) {
  const [storedState, storedRules, storedHistory] = await Promise.all([
    first(db, 'SELECT revision,paused,hold_until,last_evaluated_at,updated_at FROM display_os_automation_state WHERE terminal_id=?', terminalId),
    all(db, 'SELECT rule_id,revision,enabled,rule_json,updated_at FROM display_os_automation_rules WHERE terminal_id=? ORDER BY updated_at,rule_id', terminalId),
    all(db, 'SELECT execution_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at FROM display_os_automation_runs WHERE terminal_id=? ORDER BY created_at DESC LIMIT 100', terminalId)
  ]);
  const rules = [];
  for (const row of storedRules) {
    const parsed = parseStoredJson(row.rule_json, null);
    if (!parsed) continue;
    try { rules.push({ ...normalizeDisplayAutomationRule(parsed), enabled: Boolean(Number(row.enabled)), revision: Number(row.revision || 1) }); } catch { /* Ignore corrupt legacy rows; a valid save replaces the rule set. */ }
  }
  return {
    revision: Number(storedState?.revision || 0), paused: Boolean(Number(storedState?.paused || 0)), holdUntil: storedState?.hold_until || '',
    lastEvaluatedAt: storedState?.last_evaluated_at || '',
    updatedAt: storedState?.updated_at || null, rules,
    history: storedHistory.map(row => ({ executionId:row.execution_id, ruleId:row.rule_id, ruleRevision:Number(row.rule_revision || 0), triggerKey:row.idempotency_key, sceneId:row.scene_id, status:row.status, detail:row.detail || '', actions:parseStoredJson(row.actions_json, []), triggerType:row.trigger_type || '', priority:Number(row.priority || 5), createdAt:Date.parse(row.created_at) || 0, expiresAt:row.expires_at, receivedAt:row.received_at || '', finishedAt:row.finished_at || '' }))
  };
}

async function saveDisplayAutomation(db, terminalId, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['base_revision','rules','paused','hold_until'].includes(key))) error(400, '自动化配置包含不支持的字段。');
  const current = await readDisplayAutomation(db, terminalId);
  const baseRevision = body.base_revision === undefined ? current.revision : Number(body.base_revision);
  if (!Number.isSafeInteger(baseRevision) || baseRevision !== current.revision) error(409, '自动化规则已在其他页面更新，请重新读取后再保存。', { revision:current.revision });
  const incomingRules = validateDisplayAutomationRules(body.rules);
  if (body.paused !== undefined && typeof body.paused !== 'boolean') error(400, '自动化暂停状态无效。');
  let holdUntil = body.hold_until === undefined ? current.holdUntil : String(body.hold_until || '');
  if (holdUntil && (!Number.isFinite(Date.parse(holdUntil)) || Date.parse(holdUntil) > Date.now() + 30 * 24 * 60 * 60 * 1000)) error(400, '自动化保持时间无效；最多只能设置到 30 天内。');
  if (holdUntil && Date.parse(holdUntil) <= Date.now()) holdUntil = '';
  const revision = current.revision + 1;
  const previousRules = new Map(current.rules.map(rule => [rule.id, rule]));
  const comparable = value => JSON.stringify({ id:value.id, name:value.name, enabled:value.enabled, priority:value.priority, sceneId:value.sceneId, trigger:value.trigger,
    conditions:value.conditions, actions:value.actions, skipWhileWhiteboard:value.skipWhileWhiteboard, skipWhileLocked:value.skipWhileLocked, updatedAt:value.updatedAt });
  const rules = incomingRules.map(rule => {
    const previous = previousRules.get(rule.id);
    return { ...rule, revision: previous && comparable(previous) === comparable(rule) ? previous.revision : revision };
  });
  const now = timestamp();
  const statements = [
    db.prepare('DELETE FROM display_os_automation_rules WHERE terminal_id=?').bind(terminalId),
    db.prepare(`INSERT INTO display_os_automation_state(terminal_id,revision,paused,hold_until,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(class_id,terminal_id) DO UPDATE SET revision=excluded.revision,paused=excluded.paused,hold_until=excluded.hold_until,updated_at=excluded.updated_at`)
      .bind(terminalId, revision, body.paused === undefined ? Number(current.paused) : Number(body.paused), holdUntil, now),
    ...rules.map(rule => db.prepare(`INSERT INTO display_os_automation_rules(terminal_id,rule_id,revision,enabled,rule_json,updated_at) VALUES(?,?,?,?,?,?)`)
      .bind(terminalId, rule.id, rule.revision, Number(rule.enabled), JSON.stringify(rule), now)),
    db.prepare(`DELETE FROM display_os_automation_runs WHERE terminal_id=? AND created_at<?`).bind(terminalId, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
  ];
  await db.batch(statements);
  await logAction(db, 'display-os.automation.save', terminalId, { revision, rules:rules.length, enabled:rules.filter(rule=>rule.enabled).length, paused:body.paused === undefined ? current.paused : body.paused });
  return readDisplayAutomation(db, terminalId);
}

function displayAutomationEventType(action) {
  if (action === 'announcement.publish' || action === 'announcement.create_publish') return 'announcement-published';
  if (['entry.publish','entry.update','entry.restore','version.restore'].includes(action)) return 'knowledge-updated';
  if (['display.timer.finished','display.countdown.finished','display.timer.end','display.countdown.end'].includes(action)) return 'timer-ended';
  if (action === 'terminal.reconnected') return 'network-online';
  return '';
}

function displayAutomationConditionFailure(rule, context) {
  const conditions = rule.conditions || {};
  if (Array.isArray(conditions.weekdays) && conditions.weekdays.length && !conditions.weekdays.includes(context.local.weekday)) return '今天不在规则的适用星期内。';
  if (Array.isArray(conditions.appIds) && conditions.appIds.length && !conditions.appIds.includes(context.activeApp)) return `当前应用不在适用范围内（当前：${context.activeApp || '未知'}）。`;
  if (conditions.dnd === 'on' && !context.doNotDisturb) return '规则要求免打扰已开启。';
  if (conditions.dnd === 'off' && context.doNotDisturb) return '规则要求免打扰未开启。';
  if (conditions.teachingLocked === 'on' && !context.teachingLocked) return '规则要求教学锁定已开启。';
  if (conditions.teachingLocked === 'off' && context.teachingLocked) return '规则要求教学锁定未开启。';
  return '';
}

function displayAutomationPrimaryActions(rule) {
  return (rule.actions || []).filter(action => action.type === 'scene' || action.type === 'app');
}

async function evaluateDisplayAutomation(db, terminalId, nowMs = Date.now(), { maxHeartbeatAgeMs = 30_000 } = {}) {
  const [system, terminal, storedAutomation, display] = await Promise.all([
    readDisplayOSSystem(db, terminalId),
    first(db, "SELECT last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", terminalId),
    readDisplayAutomation(db, terminalId),
    readDeviceDisplayState(db, terminalId)
  ]);
  let automation=storedAutomation;
  const nowIso = new Date(nowMs).toISOString();
  const expired=await run(db, `UPDATE display_os_automation_runs SET status='expired',detail='触发已过期，未在有效期内执行。',finished_at=?
    WHERE terminal_id=? AND status IN ('pending','received') AND expires_at<=?`, nowIso, terminalId, nowIso);
  if(Number(expired.meta?.changes||0)>0)automation=await readDisplayAutomation(db,terminalId);
  const lastSeen = Date.parse(terminal?.last_seen || '');
  const watermark = Date.parse(automation.lastEvaluatedAt || '');
  const advanceWatermark = async () => {
    await run(db, `INSERT INTO display_os_automation_state(terminal_id,revision,paused,hold_until,last_evaluated_at,updated_at)
      VALUES(?,0,0,'',?,?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET last_evaluated_at=excluded.last_evaluated_at`,
      terminalId, nowIso, nowIso);
  };
  // A terminal that is offline or running Classic OS must not replay stale minutes when it returns.
  if (system.active_system !== 'display-os' || system.desired_system !== 'display-os' || !Number.isFinite(lastSeen) || nowMs - lastSeen > maxHeartbeatAgeMs) {
    await advanceWatermark();
    return automation;
  }
  if (automation.paused || (automation.holdUntil && Date.parse(automation.holdUntil) > nowMs)) {
    await advanceWatermark();
    return automation;
  }
  const enabledRules = automation.rules.filter(rule => rule.enabled);
  if (!enabledRules.length) {
    await advanceWatermark();
    return automation;
  }
  let timeZone = display.settings.time_zone || 'Asia/Shanghai';
  const currentMinute = Math.floor(nowMs / 60_000) * 60_000;
  const minuteStarts = [currentMinute];
  if (Number.isFinite(watermark)) {
    const earliest = Math.max(currentMinute - 4 * 60_000, Math.floor(watermark / 60_000) * 60_000 + 60_000);
    for (let minuteMs = earliest; minuteMs < currentMinute && minuteStarts.length < 5; minuteMs += 60_000) minuteStarts.push(minuteMs);
  }
  const interaction = parseStoredJson(terminal?.interaction_state_json, {});
  const activeApp = DISPLAY_OS_APPS.has(interaction.active_app) ? interaction.active_app : (interaction.active_tool === 'whiteboard' ? 'whiteboard' : 'home');
  const lastInteractionAt = Date.parse(interaction.last_activity_at || '');
  const busyWhiteboard = interaction.whiteboard_state === 'LOCAL_ACTIVE' || interaction.whiteboard_state === 'REMOTE_ACTIVE' || interaction.whiteboard_active === true;
  const teachingLocked = interaction.teaching_locked === true;
  const doNotDisturb = interaction.do_not_disturb === true;
  const manualSceneAt = Date.parse(interaction.manual_scene_at || '');
  const recentManualScene = Number.isFinite(manualSceneAt) && nowMs - manualSceneAt >= 0 && nowMs - manualSceneAt <= 60_000;

  const needsCourses = enabledRules.some(rule => rule.trigger.type === 'course-start' || rule.trigger.type === 'course-end');
  const needsEvents = enabledRules.some(rule => ['announcement-published','knowledge-updated','network-online','timer-ended'].includes(rule.trigger.type));
  const [currentCourses, recentLogs] = await Promise.all([
    needsCourses ? coursesForDate(db, localCalendarParts(new Date(nowMs), timeZone).date, localCalendarParts(new Date(nowMs), timeZone).weekday) : Promise.resolve([]),
    needsEvents ? all(db, 'SELECT id,action,created_at FROM system_logs WHERE created_at>=? ORDER BY id DESC LIMIT 120', new Date(nowMs - 120_000).toISOString()) : Promise.resolve([])
  ]);
  const events = recentLogs.map(row => ({ id:String(row.id), type:displayAutomationEventType(row.action), occurredAt:Date.parse(row.created_at) || 0 }))
    .filter(event => event.type && event.occurredAt >= lastSeen && nowMs - event.occurredAt <= 120_000);

  const candidates = [];
  const dedupe = new Set();
  for (const minuteMs of minuteStarts) {
    let local;
    try { local = localCalendarParts(new Date(minuteMs), timeZone); }
    catch { local = localCalendarParts(new Date(minuteMs), 'UTC'); }
    const minute = local.time;
    const isCurrentMinute = minuteMs === currentMinute;
    const courses = minuteMs === currentMinute ? currentCourses : (needsCourses ? await coursesForDate(db, local.date, local.weekday) : []);
    for (const rule of enabledRules) {
      const type = rule.trigger.type;
      const keys = [];
      if (type === 'time' && rule.trigger.weekdays.includes(local.weekday) && rule.trigger.time === minute) keys.push(`time:${local.date}:${minute}`);
      else if (type === 'date-time' && rule.trigger.date === local.date && rule.trigger.time === minute) keys.push(`date-time:${local.date}:${minute}`);
      else if (type === 'course-start' || type === 'course-end') {
        const field = type === 'course-start' ? 'start_time' : 'end_time';
        for (const course of courses) if (course[field] === minute) keys.push(`${type}:${local.date}:${course.id || course.title}:${course[field]}`);
      } else if (type === 'idle' && isCurrentMinute && Number.isFinite(lastInteractionAt) && nowMs - lastInteractionAt >= rule.trigger.idleMinutes * 60_000) {
        const quietStart = Math.floor(lastInteractionAt / 60_000) * 60_000;
        keys.push(`idle:${quietStart}:${rule.trigger.idleMinutes}`);
      } else if (isCurrentMinute) {
        for (const event of events) if (event.type === type) keys.push(`${type}:event:${event.id}`);
      }
      for (const triggerKey of keys.slice(0,5)) {
        const idempotencyKey = `${rule.id}:${rule.revision || automation.revision}:${triggerKey}`.slice(0,240);
        if (dedupe.has(idempotencyKey)) continue;
        dedupe.add(idempotencyKey);
        candidates.push({ rule, triggerKey, idempotencyKey, minuteMs, local });
      }
    }
  }

  const contextBase = { local: null, activeApp, doNotDisturb, teachingLocked };
  const skipReason = candidate => {
    const conditional = displayAutomationConditionFailure(candidate.rule, { ...contextBase, local: candidate.local });
    if (conditional) return conditional;
    const primary = displayAutomationPrimaryActions(candidate.rule);
    if (!primary.length) return '';
    if (candidate.rule.skipWhileWhiteboard && busyWhiteboard) return '白板正在使用，已跳过画面切换，避免打断书写。';
    if (candidate.rule.skipWhileLocked && teachingLocked) return '教学锁定中，已跳过自动画面切换。';
    if (recentManualScene) return '教师刚刚手动切换了内容，自动化不覆盖手动操作。';
    return '';
  };

  candidates.sort((a,b) => Number(b.rule.priority || 5) - Number(a.rule.priority || 5) || Number(a.rule.updatedAt || 0) - Number(b.rule.updatedAt || 0) || a.rule.id.localeCompare(b.rule.id));
  const claimed = new Set();
  const accepted = [];
  for (const candidate of candidates) {
    let reason = skipReason(candidate);
    const actionTypes = new Set((candidate.rule.actions || []).map(action => action.type));
    if (!reason) {
      if (actionTypes.has('scene') || actionTypes.has('app')) {
        if (claimed.has('primary')) reason = '同一时间已有更高优先级的自动化接管画面，本条被跳过。';
        else claimed.add('primary');
      }
      if (!reason && actionTypes.has('timer')) {
        if (claimed.has('timer')) reason = '同一时间已有更高优先级的计时动作。';
        else claimed.add('timer');
      }
      if (!reason && actionTypes.has('focus')) {
        if (claimed.has('focus')) reason = '同一时间已有更高优先级的专注设置。';
        else claimed.add('focus');
      }
    }
    accepted.push({ ...candidate, reason });
  }

  const statements = [];
  for (const candidate of accepted) {
    // 补算的分钟只在 5 分钟有效期内执行；更早的触发记为过期而不是重放。
    const missedWindow = candidate.minuteMs + 5 * 60_000 <= nowMs;
    const status = candidate.reason ? 'skipped' : missedWindow ? 'expired' : 'pending';
    const detail = candidate.reason || (missedWindow ? '触发已超出 5 分钟有效期，未重放。' : '等待终端执行。');
    const settled = Boolean(candidate.reason) || missedWindow;
    statements.push(db.prepare(`INSERT INTO display_os_automation_runs(execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(class_id,terminal_id,idempotency_key) DO NOTHING`)
      .bind(`auto_${randomToken(18)}`, terminalId, candidate.rule.id, Number(candidate.rule.revision || automation.revision), candidate.idempotencyKey,
        candidate.rule.sceneId || '', status, detail, JSON.stringify(candidate.rule.actions || []), candidate.rule.trigger.type, Number(candidate.rule.priority || 5),
        nowIso, new Date(candidate.minuteMs + 5 * 60_000).toISOString(),
        '', settled ? nowIso : ''));
  }
  statements.push(db.prepare(`INSERT INTO display_os_automation_state(terminal_id,revision,paused,hold_until,last_evaluated_at,updated_at)
    VALUES(?,0,0,'',?,?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET last_evaluated_at=excluded.last_evaluated_at`).bind(terminalId, nowIso, nowIso));
  if (statements.length) await db.batch(statements);
  return readDisplayAutomation(db, terminalId);
}

async function dispatchDisplayAutomation(db, terminalId, automation, nowMs = Date.now()) {
  const now = new Date(nowMs).toISOString();
  await run(db, `UPDATE display_os_automation_runs SET status='received',received_at=CASE WHEN received_at='' THEN ? ELSE received_at END,detail='已送达终端，等待执行结果。'
    WHERE terminal_id=? AND status='pending' AND expires_at>?`, now, terminalId, now);
  const deliveries = await all(db, `SELECT execution_id,rule_id,rule_revision,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at
    FROM display_os_automation_runs WHERE terminal_id=? AND status='received' AND expires_at>? ORDER BY created_at,execution_id LIMIT 10`, terminalId, now);
  const ruleNames = new Map(automation.rules.map(rule => [rule.id, rule.name]));
  return { ...automation, deliveries:deliveries.map(row => ({
    executionId:row.execution_id, ruleId:row.rule_id, ruleName:ruleNames.get(row.rule_id) || '', ruleRevision:Number(row.rule_revision || 0),
    sceneId:row.scene_id, status:row.status, detail:row.detail, actions:parseStoredJson(row.actions_json, []),
    triggerType:row.trigger_type || '', priority:Number(row.priority || 5),
    createdAt:Date.parse(row.created_at)||0, expiresAt:row.expires_at
  })) };
}

function decodeDisplaySettings(raw) {
  try {
    const saved = JSON.parse(raw || '{}');
    if (!['classic','apple'].includes(saved.display_style)) saved.display_style = 'classic';
    if (saved.mode === 'standby') saved.mode = 'desktop_clock';
    if (saved.mode === 'custom_information' || saved.mode === 'information_custom') saved.mode = 'information';
    if (saved.empty_strategy === 'standby') saved.empty_strategy = 'latest';
    if (saved.countdown_end_behavior === 'standby') saved.countdown_end_behavior = 'desktop_clock';
    if (saved.timer_previous_mode === 'standby') saved.timer_previous_mode = 'desktop_clock';
    if (CLOCK_STYLES.has(saved.standby_clock_style) && (!saved.desktop_clock_style || (saved.desktop_clock_style === 'digital' && saved.standby_clock_style !== 'digital'))) saved.desktop_clock_style = saved.standby_clock_style;
    if (saved.desktop_clock_hour12 === undefined && saved.standby_clock_hour12 !== undefined) saved.desktop_clock_hour12 = saved.standby_clock_hour12 === true || saved.standby_clock_hour12 === 1 || saved.standby_clock_hour12 === 'true';
    if (saved.desktop_clock_weekday === undefined && saved.standby_clock_weekday !== undefined) saved.desktop_clock_weekday = saved.standby_clock_weekday === true || saved.standby_clock_weekday === 1 || saved.standby_clock_weekday === 'true';
    delete saved.auto_standby; delete saved.standby_clock_style; delete saved.standby_clock_hour12; delete saved.standby_clock_weekday;
    if (!Array.isArray(saved.desktop_clock_layouts) || !saved.desktop_clock_layouts.length) {
      const config = Object.fromEntries(DESKTOP_CLOCK_CONFIG_KEYS.map(key=>[key, saved[key] ?? DEFAULT_DISPLAY_SETTINGS[key]]));
      saved.desktop_clock_layouts = [{ id:'default',name:'日常布局',config,wallpaper:{id:'',carousel:[],fit:'cover',focus_x:50,focus_y:50,scale:100,brightness:1,blur:0,overlay_color:'#000000',overlay:0,interval_seconds:60,transition:'fade'},widgets:[],updated_at:timestamp() }];
      saved.desktop_clock_active_layout_id = 'default';
    }
    return validateDisplaySettings(saved);
  }
  catch { return { ...DEFAULT_DISPLAY_SETTINGS }; }
}

function shapeDisplayState(row) {
  if (!row) return {
    settings: { ...DEFAULT_DISPLAY_SETTINGS }, config_revision: 0,
    control: { source: 'history', entry_id: null, page: 1, revision: 0 }, updated_at: null
  };
  return {
    settings: decodeDisplaySettings(row.settings), config_revision: Number(row.config_revision || 0),
    control: {
      source: row.control_source === 'queue' ? 'queue' : 'history',
      entry_id: row.current_entry_id == null ? null : Number(row.current_entry_id),
      page: Math.max(1, Number(row.current_page || 1)), revision: Number(row.control_revision || 0)
    },
    updated_at: row.updated_at || null
  };
}

async function readDisplayState(db) {
  return shapeDisplayState(await first(db, 'SELECT * FROM display_state WHERE id=1'));
}

function parseStoredJson(value, fallback) {
  try { return JSON.parse(value || ''); } catch { return fallback; }
}

async function readDeviceDisplayState(db, terminalId, baseState = null) {
  const base = baseState || await readDisplayState(db);
  if (!terminalId) return base;
  const row = await first(db, `SELECT settings_json,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at
    FROM display_device_states WHERE terminal_id=?`, terminalId);
  if (!row) return { ...base, target_terminal_id: terminalId, device_override: false };
  return {
    ...base,
    settings: decodeDisplaySettings(row.settings_json),
    config_revision: Number(row.config_revision || 0),
    control: {
      source: row.control_source === 'queue' ? 'queue' : 'history',
      entry_id: row.current_entry_id == null ? null : Number(row.current_entry_id),
      page: Math.max(1, Number(row.current_page || 1)),
      revision: Number(row.control_revision || 0)
    },
    updated_at: row.updated_at || null,
    target_terminal_id: terminalId,
    device_override: true
  };
}

async function selectedDisplayTargetId(request, rootDb, classId) {
  const targetId = request.headers.get('X-ClassNote-Target-Terminal') || '';
  if (!targetId) return null;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(targetId)) error(400, '目标大屏标识无效。');
  const device = await first(rootDb, "SELECT terminal_id FROM class_devices WHERE terminal_id=? AND class_id=? AND status='bound'", targetId, classId);
  if (!device) error(409, '所选大屏已解除绑定或不属于当前班级，请重新选择设备。');
  return targetId;
}

function localCalendarParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}`, weekday: ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[values.weekday] || 1 };
}

async function applyCurrentDisplayPlan(db, initialState = null, terminalId = null, { persist = true } = {}) {
  let state = initialState || (terminalId ? await readDeviceDisplayState(db, terminalId) : await readDisplayState(db));
  const zone = state.settings.time_zone || 'Asia/Shanghai';
  let local;
  try { local = localCalendarParts(new Date(), zone); } catch { local = localCalendarParts(new Date(), 'UTC'); }
  const plans = await all(db, 'SELECT id,name,weekdays_json,plan_date,start_time,end_time,priority,settings_json,updated_at FROM display_plans WHERE enabled=1 ORDER BY priority DESC,id');
  const matches = plans.filter(plan => {
    if (plan.plan_date) return plan.plan_date === local.date && plan.start_time <= local.time && local.time < plan.end_time;
    return parseStoredJson(plan.weekdays_json, []).includes(local.weekday) && plan.start_time <= local.time && local.time < plan.end_time;
  }).sort((a,b)=>Number(b.priority)-Number(a.priority)||Number(Boolean(b.plan_date))-Number(Boolean(a.plan_date))||Number(a.id)-Number(b.id));
  const active = matches[0] || null;
  const activeId = active ? String(active.id) : '';
  if (activeId === state.settings.active_plan_id && (!active || active.updated_at === state.settings.active_plan_updated_at)) return { ...state, active_plan: active ? { id: Number(active.id), name: active.name } : null, plan_conflicts: matches.slice(1).map(row => ({ id: Number(row.id), name: row.name })) };
  let base = state.settings.plan_base_settings || null;
  let next;
  if (active) {
    if (!state.settings.active_plan_id) {
      base = { ...state.settings, active_plan_id: '', active_plan_updated_at:'', plan_base_settings: null };
    }
    const requested = parseStoredJson(active.settings_json, {});
    next = validateDisplaySettings({ ...base, ...requested, active_plan_id: activeId, active_plan_updated_at:active.updated_at||'', plan_base_settings: base }, base || state.settings);
  } else if (state.settings.active_plan_id && base) {
    next = validateDisplaySettings({ ...base, active_plan_id: '', active_plan_updated_at:'', plan_base_settings: null }, state.settings);
  } else {
    return { ...state, active_plan: null, plan_conflicts: matches.slice(1).map(row => ({ id: Number(row.id), name: row.name })) };
  }
  if (!persist) return { ...state, settings: next, active_plan: active ? { id: Number(active.id), name: active.name } : null, plan_conflicts: matches.slice(1).map(row => ({ id: Number(row.id), name: row.name })) };
  await saveDisplaySettingsCommand(db, state, next, 'settings', terminalId);
  state = terminalId ? await readDeviceDisplayState(db, terminalId) : await readDisplayState(db);
  return { ...state, active_plan: active ? { id: Number(active.id), name: active.name } : null, plan_conflicts: matches.slice(1).map(row => ({ id: Number(row.id), name: row.name })) };
}

function validateInformationWidgets(widgets) {
  if (!Array.isArray(widgets) || widgets.length > 24) error(400, '布局最多支持 24 个小组件。');
  const ids = new Set();
  return widgets.map((widget, index) => {
    if (!widget || typeof widget !== 'object' || !WIDGET_TYPES.has(widget.type)) error(400, `第 ${index + 1} 个小组件类型无效。`);
    const id = typeof widget.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(widget.id) ? widget.id : `widget_${index + 1}`;
    if (ids.has(id)) error(400, '小组件标识不能重复。'); ids.add(id);
    const percentGeometry = widget.geometry_unit === 'percent';
    let x = Number(widget.x ?? 0), y = Number(widget.y ?? index), w = Number(widget.w ?? 4), h = Number(widget.h ?? 2);
    if (percentGeometry) {
      if (![x,y,w,h].every(Number.isFinite) || x < 0 || y < 0 || w < 3 || h < 3 || x > 97 || y > 97 || x + w > 100.001 || y + h > 100.001) error(400, '小组件百分比位置或尺寸无效。');
      x=Math.round(x*100)/100;y=Math.round(y*100)/100;w=Math.round(w*100)/100;h=Math.round(h*100)/100;
    } else {
      if (![x,y,w,h].every(Number.isInteger) || x < 0 || x > 11 || y < 0 || y > 23 || w < 1 || w > 12 || h < 1 || h > 8 || x + w > 12) error(400, '小组件网格位置或尺寸无效。');
      // Convert the former 12×24 layout to normalized canvas geometry. Existing layouts
      // retain their exact relative placement while new edits can be freely positioned.
      x=Math.round((x/12)*10000)/100; y=Math.round((y/24)*10000)/100;
      w=Math.round((w/12)*10000)/100; h=Math.round((h/24)*10000)/100;
    }
    const settings = widget.settings && typeof widget.settings === 'object' && !Array.isArray(widget.settings) ? widget.settings : {};
    if (widget.type === 'course' && settings.view !== undefined && !['today','current','next','timeline','week'].includes(settings.view)) error(400, '课程表组件展示方式无效。');
    if (widget.type === 'latest') {
      if (settings.auto_play !== undefined && typeof settings.auto_play !== 'boolean') error(400, '历史知识点轮播状态无效。');
      if (settings.rotate_interval_seconds !== undefined) {
        const interval = Number(settings.rotate_interval_seconds);
        if (!Number.isFinite(interval) || interval < 5 || interval > 3600) error(400, '历史知识点轮播间隔需为 5 至 3600 秒。');
        settings.rotate_interval_seconds = Math.round(interval);
      }
      settings.auto_play = settings.auto_play === true;
    }
    if (widget.type === 'text' && (typeof settings.text !== 'string' || settings.text.length > 1000)) error(400, '文字小组件内容最多 1000 个字符。');
    if (widget.type === 'image' && (typeof settings.url !== 'string' || !/^\/api\/media\/image\/[A-Za-z0-9_-]{20,80}$/.test(settings.url))) error(400, '图片小组件需要已上传的图片资源。');
    if (widget.type === 'qr' && (typeof settings.value !== 'string' || !settings.value.trim() || settings.value.length > 2048)) error(400, '二维码内容不能为空且不能超过 2048 个字符。');
    if (widget.type === 'weather') {
      if (settings.latitude === undefined || settings.latitude === null || String(settings.latitude).trim() === '' ||
          settings.longitude === undefined || settings.longitude === null || String(settings.longitude).trim() === '') {
        error(400, '天气小组件需要填写学校所在地的纬度和经度。');
      }
      const latitude = Number(settings.latitude), longitude = Number(settings.longitude);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) error(400, '天气小组件需要有效的经纬度。');
      settings.latitude = latitude; settings.longitude = longitude;
    }
    const resizeMode=['fixed','adaptive','smart'].includes(widget.resize_mode)?widget.resize_mode:'fixed';
    const styleInput=widget.style_config&&typeof widget.style_config==='object'&&!Array.isArray(widget.style_config)?widget.style_config:{};
    const style_config={};
    if(typeof styleInput.background==='string'&&/^#[0-9a-fA-F]{6}$/.test(styleInput.background))style_config.background=styleInput.background.toUpperCase();
    if(typeof styleInput.color==='string'&&/^#[0-9a-fA-F]{6}$/.test(styleInput.color))style_config.color=styleInput.color.toUpperCase();
    if(Number.isFinite(Number(styleInput.font_size)))style_config.font_size=Math.max(12,Math.min(96,Number(styleInput.font_size)));
    if(['left','center','right'].includes(styleInput.align))style_config.align=styleInput.align;
    if(typeof styleInput.show_background==='boolean')style_config.show_background=styleInput.show_background;
    return { id, type: widget.type, geometry_unit:'percent', x, y, w, h, z_index:Math.max(0,Math.min(999,Math.round(Number(widget.z_index)||0))), visible:widget.visible!==false, locked:widget.locked===true, resize_mode:resizeMode, title: String(widget.title || '').slice(0, 80), settings, style_config };
  });
}

function validatePlan(input, current = null) {
  const name = input?.name ?? current?.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 120) error(400, '计划名称为必填项，最多 120 个字符。');
  const start = input?.start_time ?? current?.start_time;
  const end = input?.end_time ?? current?.end_time;
  if (!validClockTime(start) || !validClockTime(end) || start >= end) error(400, '计划时段无效，结束时间必须晚于开始时间。');
  const planDate = input?.plan_date ?? current?.plan_date ?? '';
  if (planDate && !isValidDate(planDate)) error(400, '计划日期无效。');
  let weekdays = input?.weekdays ?? parseStoredJson(current?.weekdays_json, []);
  if (!Array.isArray(weekdays) || weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) error(400, '计划星期需为 1 至 7。');
  weekdays = [...new Set(weekdays)].sort((a,b) => a-b);
  if (!planDate && !weekdays.length) error(400, '请选择计划星期或指定日期。');
  const priority = Number(input?.priority ?? current?.priority ?? 0);
  if (!Number.isInteger(priority) || priority < -100 || priority > 100) error(400, '计划优先级需在 -100 至 100 之间。');
  const enabled = input?.enabled ?? (current ? Number(current.enabled) === 1 : true);
  if (typeof enabled !== 'boolean') error(400, '计划开关值无效。');
  const rawSettings = input?.settings ?? parseStoredJson(current?.settings_json, {});
  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) error(400, '计划展示设置无效。');
  const settings = validateDisplaySettings(rawSettings);
  return { name: name.trim(), start_time: start, end_time: end, plan_date: planDate, weekdays, priority, enabled, settings };
}

function validateScenario(input, current = null) {
  const name = input?.name ?? current?.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 120) error(400, '场景名称为必填项，最多 120 个字符。');
  const icon = input?.icon ?? current?.icon ?? 'monitor-play';
  if (typeof icon !== 'string' || !/^[a-z0-9-]{1,40}$/.test(icon)) error(400, '场景图标无效。');
  const raw = input?.settings ?? parseStoredJson(current?.settings_json, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) error(400, '场景设置无效。');
  const settings = validateDisplaySettings(raw);
  return { name: name.trim(), icon, settings };
}

function validateWhiteboardStroke(input) {
  if (!input || typeof input !== 'object') error(400, '白板笔迹无效。');
  const tool = input.tool;
  if (!['pen','ballpoint','pencil','brush','marker','highlighter','eraser','line','arrow','rect','ellipse','ruler','triangle','protractor','compass','axes','text','image'].includes(tool)) error(400, '白板工具无效。');
  const color = typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color.toUpperCase() : '#FFFFFF';
  const width = Number(input.width ?? 4);
  if (!Number.isFinite(width) || width < 1 || width > 32) error(400, '白板笔迹粗细无效。');
  const points = input.points;
  if (!Array.isArray(points) || points.length < 1 || points.length > 2000 || points.some(point => !point || !Number.isFinite(Number(point.x)) || !Number.isFinite(Number(point.y)) || Number(point.x) < 0 || Number(point.x) > 1 || Number(point.y) < 0 || Number(point.y) > 1 || (point.p != null && (!Number.isFinite(Number(point.p)) || Number(point.p) < 0 || Number(point.p) > 1)))) error(400, '白板坐标无效。');
  const text = typeof input.text === 'string' ? input.text.slice(0, 200) : '';
  if (tool === 'text' && !text.trim()) error(400, '文字笔迹内容不能为空。');
  if (['line','arrow','rect','ellipse','ruler','triangle','protractor','compass','axes','image'].includes(tool) && points.length < 2) error(400, '该白板对象需要两个定位点。');
  const opacity = input.opacity == null ? 1 : Number(input.opacity);
  if (!Number.isFinite(opacity) || opacity < 0.1 || opacity > 1) error(400, '白板笔迹透明度无效。');
  const fontSize = input.font_size == null ? 32 : Number(input.font_size);
  if (!Number.isFinite(fontSize) || fontSize < 10 || fontSize > 128) error(400, '白板文字字号无效。');
  const mediaId = input.media_id == null ? '' : String(input.media_id);
  if (tool === 'image' && !/^[A-Za-z0-9_-]{20,80}$/.test(mediaId)) error(400, '白板图片资源无效。');
  return { id: randomToken(12), tool, color, width, opacity, font_size: Math.round(fontSize), ...(mediaId ? { media_id: mediaId } : {}), points: points.map(point => ({ x: Math.round(Number(point.x) * 10000) / 10000, y: Math.round(Number(point.y) * 10000) / 10000, ...(point.p == null ? {} : { p: Math.round(Number(point.p) * 1000) / 1000 }) })), text, created_at: timestamp() };
}

function normalizeWhiteboardDocument(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const sourcePages = Array.isArray(source.pages) ? source.pages.slice(0, 50) : [];
  const pages = sourcePages.map((page, index) => ({
    id: typeof page?.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(page.id) ? page.id : `page_${index + 1}`,
    name: typeof page?.name === 'string' ? page.name.slice(0, 80) : `第 ${index + 1} 页`,
    background: ['white','warm','gray','green','graphite','blue','grid','lined','dot','custom'].includes(page?.background) ? page.background : 'white',
    background_color: typeof page?.background_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(page.background_color) ? page.background_color.toUpperCase() : '#FFFFFF',
    strokes: Array.isArray(page?.strokes) ? page.strokes.slice(-1500) : [],
    redo: Array.isArray(page?.redo) ? page.redo.slice(-1500) : [],
    clear_backup: Array.isArray(page?.clear_backup) ? page.clear_backup.slice(-1500) : [],
    clear_redo: page?.clear_redo === true
  }));
  if (!pages.length) pages.push({
    id: 'page_1', name: '第 1 页', background: 'white',
    strokes: Array.isArray(source.strokes) ? source.strokes.slice(-1500) : [],
    redo: Array.isArray(source.redo) ? source.redo.slice(-1500) : [], clear_backup: [], clear_redo: false
  });
  const ids = new Set();
  for (const page of pages) {
    if (ids.has(page.id)) page.id = `page_${randomToken(6)}`;
    ids.add(page.id);
  }
  const active = pages.find(page => page.id === source.active_page_id) || pages[0];
  return {
    id: typeof source.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(source.id) ? source.id : `board_${randomToken(8)}`,
    name: typeof source.name === 'string' ? source.name.slice(0, 80) : '课堂白板',
    mode: source.mode === 'annotation' ? 'annotation' : 'board',
    pages,
    active_page_id: active.id,
    annotations: Array.isArray(source.annotations) ? source.annotations.slice(-200) : [],
    operation_ids: Array.isArray(source.operation_ids) ? source.operation_ids.filter(id => typeof id === 'string').slice(-200) : [],
    // Keep the original single-canvas fields available for older clients and backups.
    strokes: active.strokes,
    redo: active.redo
  };
}

function whiteboardActivePage(document) {
  return document.pages.find(page => page.id === document.active_page_id) || document.pages[0];
}

function validateWhiteboardPageId(value, document) {
  const id = String(value || '');
  const page = document.pages.find(item => item.id === id);
  if (!page) error(404, '白板页面不存在。');
  return page;
}

function applyWhiteboardOperation(document, body) {
  const page = whiteboardActivePage(document);
  if (body.action === 'push') {
    page.strokes.push(validateWhiteboardStroke(body.stroke));
    if (page.strokes.length > 1500) page.strokes = page.strokes.slice(-1500);
    page.redo = []; page.clear_redo = false;
  } else if (body.action === 'undo') {
    if (page.strokes.length) { const item = page.strokes.pop(); page.redo.push(item); }
    else if (page.clear_backup.length) { page.strokes = page.clear_backup; page.clear_backup = []; page.redo = []; page.clear_redo = true; }
  } else if (body.action === 'redo') {
    if (page.clear_redo) { page.clear_backup = page.strokes.slice(-1500); page.strokes = []; page.redo = []; page.clear_redo = false; }
    else { const item = page.redo.pop(); if (item) page.strokes.push(item); }
  } else if (body.action === 'clear') {
    if (body.confirm !== true) error(400, '清空白板需要明确确认。');
    page.clear_backup = page.strokes.slice(-1500); page.clear_redo = false;
    page.strokes = []; page.redo = [];
  } else if (body.action === 'page_create' || body.action === 'page_duplicate') {
    if (document.pages.length >= 50) error(409, '一个白板最多支持 50 页。');
    const copy = body.action === 'page_duplicate';
    const created = { id: `page_${randomToken(10)}`, name: `第 ${document.pages.length + 1} 页`, background: page.background, background_color:page.background_color,
      strokes: copy ? structuredClone(page.strokes) : [], redo: [], clear_backup: [], clear_redo: false };
    const index = document.pages.findIndex(item => item.id === page.id);
    document.pages.splice(index + 1, 0, created); document.active_page_id = created.id;
  } else if (body.action === 'page_select') {
    document.active_page_id = validateWhiteboardPageId(body.page_id, document).id;
  } else if (body.action === 'page_delete') {
    const target = validateWhiteboardPageId(body.page_id, document);
    if (document.pages.length === 1) error(409, '白板至少保留一页。');
    if (target.strokes.length && body.confirm !== true) error(400, '该页包含笔迹，删除前需要确认。');
    document.pages = document.pages.filter(item => item.id !== target.id);
    if (document.active_page_id === target.id) document.active_page_id = document.pages[Math.max(0, document.pages.length - 1)].id;
  } else if (body.action === 'page_reorder') {
    if (!Array.isArray(body.page_ids) || body.page_ids.length !== document.pages.length || new Set(body.page_ids).size !== document.pages.length || body.page_ids.some(id => !document.pages.some(item => item.id === id))) error(400, '页面顺序无效。');
    document.pages = body.page_ids.map(id => document.pages.find(item => item.id === id));
  } else if (body.action === 'page_rename') {
    const title = typeof body.name === 'string' ? body.name.trim() : '';
    if (!title || title.length > 80) error(400, '页面名称需为 1 至 80 个字符。');
    validateWhiteboardPageId(body.page_id || document.active_page_id, document).name = title;
  } else if (body.action === 'background') {
    const background = String(body.background || '');
    if (!['white','warm','gray','green','graphite','blue','grid','lined','dot','custom'].includes(background)) error(400, '白板背景无效。');
    const page=validateWhiteboardPageId(body.page_id || document.active_page_id, document);page.background=background;
    if(body.background_color!==undefined){if(typeof body.background_color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(body.background_color))error(400,'自定义白板颜色无效。');page.background_color=body.background_color.toUpperCase();}
  } else if (body.action === 'rename') {
    const title = typeof body.name === 'string' ? body.name.trim() : '';
    if (!title || title.length > 80) error(400, '白板名称需为 1 至 80 个字符。');
    document.name = title;
  } else if (body.action === 'set_mode') {
    if (!['board','annotation'].includes(body.mode)) error(400, '白板模式无效。');
    document.mode = body.mode;
  } else if (body.action === 'annotation_push') {
    const rawTarget = body.target && typeof body.target === 'object' ? body.target : {};
    const entryId = rawTarget.entry_id == null ? null : validId(rawTarget.entry_id);
    if (rawTarget.entry_id != null && !entryId) error(400, '批注知识点无效。');
    const targetPage = Number(rawTarget.page || 1);
    if (!Number.isSafeInteger(targetPage) || targetPage < 1 || targetPage > 1000) error(400, '批注页码无效。');
    const mediaId = rawTarget.media_id == null ? '' : String(rawTarget.media_id);
    if (mediaId && !/^[A-Za-z0-9_-]{20,80}$/.test(mediaId)) error(400, '批注媒体标识无效。');
    const target = { entry_id: entryId, version: String(rawTarget.version || '').slice(0, 100), page: targetPage, media_id: mediaId };
    const key = `${target.entry_id || ''}:${target.version}:${target.page}:${target.media_id}`;
    let annotation = document.annotations.find(item => item.key === key);
    if (!annotation) { annotation = { id: `annotation_${randomToken(8)}`, key, target, strokes: [] }; document.annotations.push(annotation); }
    annotation.strokes.push(validateWhiteboardStroke(body.stroke));
    if (annotation.strokes.length > 1000) annotation.strokes = annotation.strokes.slice(-1000);
  } else if (body.action === 'annotation_undo' || body.action === 'annotation_clear') {
    const key = typeof body.target_key === 'string' ? body.target_key.slice(0, 320) : '';
    const annotation = document.annotations.find(item => item.key === key);
    if (!annotation) return;
    if (body.action === 'annotation_clear') {
      if (body.confirm !== true) error(400, '清除批注需要明确确认。');
      document.annotations = document.annotations.filter(item => item.key !== key);
    } else annotation.strokes.pop();
  } else {
    error(400, '白板操作无效。');
  }
  const current = whiteboardActivePage(document);
  document.strokes = current.strokes; document.redo = current.redo;
  return document;
}

async function resolveDisplayTerminal(request, rootDb) {
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) error(403, '大屏本地操作来源无效。');
  const terminalId = request.headers.get('X-ClassNote-Terminal') || '';
  const token = request.headers.get('X-ClassNote-Terminal-Token') || '';
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(terminalId)) error(401, '未识别已绑定的大屏终端。');
  const binding = await first(rootDb, "SELECT class_id,status,credential_hash,terminal_name FROM class_devices WHERE terminal_id=?", terminalId);
  if (!binding || binding.status !== 'bound') error(403, '该大屏尚未绑定到班级。');
  if (binding.credential_hash && !safeEqual(binding.credential_hash, await sha256Hex(token))) error(403, '大屏终端凭证无效。');
  return { terminalId, binding, db: classDb(rootDb, binding.class_id) };
}

function readWhiteboardOwnership(terminal) {
  if (!terminal) return { state: 'DISCONNECTED', local_active: false, remote_active: false, last_seen: null };
  const lastSeen = terminal.last_seen || null;
  const age = lastSeen ? (Date.now() - Date.parse(lastSeen)) / 1000 : Number.POSITIVE_INFINITY;
  const online = Number.isFinite(age) && age <= 30;
  const interaction = parseStoredJson(terminal.interaction_state_json, {});
  const localActive = online && interaction.whiteboard_local_active === true;
  const remoteExpires = Date.parse(interaction.whiteboard_remote_expires_at || '');
  const remoteActive = online && !localActive && typeof interaction.whiteboard_remote_session_id === 'string'
    && interaction.whiteboard_remote_session_id.length >= 12 && Number.isFinite(remoteExpires) && remoteExpires > Date.now();
  return {
    state: !online ? 'DISCONNECTED' : localActive ? 'LOCAL_ACTIVE' : remoteActive ? 'REMOTE_ACTIVE' : 'IDLE',
    local_active: localActive, remote_active: remoteActive, last_seen: lastSeen,
    remote_session_id: remoteActive ? interaction.whiteboard_remote_session_id : null,
    expires_at: remoteActive ? interaction.whiteboard_remote_expires_at : null
  };
}

function scenarioDefaults() {
  const now = timestamp();
  return [
    ['开始上课','monitor-play',{ mode:'standard', black_screen:false, frozen:false }],
    ['开始考试','timer',{ mode:'countdown', timer_type:'countdown', countdown_mode:'duration', countdown_duration_seconds:2700, countdown_remaining_seconds:2700, countdown_status:'idle', countdown_end_at:'', countdown_title:'考试' }],
    ['开始自习','book-open',{ mode:'desktop_clock', desktop_clock_style:'digital' }],
    ['课间休息','clock-3',{ mode:'desktop_clock', desktop_clock_style:'digital' }],
    ['午休模式','moon',{ mode:'desktop_clock', desktop_clock_effects:'static', desktop_clock_brightness:.5 }],
    ['放学模式','monitor-off',{ mode:'desktop_clock', desktop_clock_effects:'static', desktop_clock_brightness:.2, desktop_clock_background:'#000000' }]
  ].map(([name, icon, settings]) => ({ name, icon, settings, created_at: now, updated_at: now }));
}

async function informationLayout(db) {
  const row = await first(db, 'SELECT id,name,preset,widgets_json,active,updated_at FROM information_layouts WHERE active=1 ORDER BY id DESC LIMIT 1');
  return row ? { ...row, id: Number(row.id), active: Boolean(Number(row.active)), widgets: validateInformationWidgets(parseStoredJson(row.widgets_json, [])) } : null;
}

async function coursesForDate(db, date, weekday) {
  const [weekly, overrides] = await Promise.all([
    all(db, 'SELECT id,weekday,title,start_time,end_time,notes FROM class_schedule WHERE weekday=? ORDER BY start_time,id', weekday),
    all(db, 'SELECT id,action,course_id,title,start_time,end_time,notes FROM class_schedule_specials WHERE schedule_date=? ORDER BY id', date)
  ]);
  const cancelled = new Set(overrides.filter(item => item.action === 'cancel').map(item => Number(item.course_id)));
  const added = overrides.filter(item => item.action === 'add').map(item => ({
    id: -Number(item.id), weekday, title: item.title, start_time: item.start_time, end_time: item.end_time, notes: item.notes, special: true
  }));
  return [...weekly.filter(item => !cancelled.has(Number(item.id))), ...added].sort((a,b) => a.start_time.localeCompare(b.start_time));
}

async function activeWeatherForLayout(layout) {
  const weather = layout?.widgets?.find(widget => widget.type === 'weather');
  if (!weather) return null;
  const data = await fetchWeather(weather.settings.latitude, weather.settings.longitude);
  return data ? { ...data, widget_id: weather.id } : null;
}

async function fetchWeather(latitude, longitude) {
  const key = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  const cached = weatherCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.data;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto`, { signal: controller.signal });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const data = await response.json();
    const result = data.current && Number.isFinite(Number(data.current.temperature_2m)) ? { temperature: Number(data.current.temperature_2m), humidity: Number(data.current.relative_humidity_2m), code: Number(data.current.weather_code), updated_at: data.current.time } : null;
    if (result) weatherCache.set(key, { at: Date.now(), data: result });
    return result;
  } catch { return cached?.data || null; }
}

function upsertDeviceDisplayState(db, terminalId, state, now) {
  return db.prepare(`INSERT INTO display_device_states(terminal_id,settings_json,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET settings_json=excluded.settings_json,
      config_revision=excluded.config_revision,control_source=excluded.control_source,current_entry_id=excluded.current_entry_id,
      current_page=excluded.current_page,control_revision=excluded.control_revision,updated_at=excluded.updated_at`)
    .bind(terminalId, JSON.stringify(state.settings), Number(state.config_revision || 0), state.control?.source === 'queue' ? 'queue' : 'history',
      state.control?.entry_id == null ? null : Number(state.control.entry_id), Math.max(1, Number(state.control?.page || 1)),
      Number(state.control?.revision || 0), now);
}

async function saveDisplaySettingsCommand(db, previousState, settings, commandType = 'settings', requestedTerminalId = null, commandMeta = {}) {
  const now = timestamp();
  const revision = previousState.config_revision + 1;
  const commandId = requestedTerminalId ? randomToken(24) : null;
  // A missing target means this is a saved class default only. Never infer a
  // physical screen from a global last-seen query: the caller must explicitly
  // select a terminal before a remote command can be created.
  const target = requestedTerminalId
    ? await first(db, "SELECT terminal_id,last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", requestedTerminalId)
    : null;
  if (requestedTerminalId) {
    if (previousState.settings.mode === 'whiteboard' && settings.mode !== 'whiteboard') {
      // Leaving the board is a presentation change, not a destructive board action.
      // Keep the saved document intact and only release the active interaction lock.
      if (target?.terminal_id) {
        const interaction = parseStoredJson(target.interaction_state_json, {});
        interaction.whiteboard_remote_session_id = '';
        interaction.whiteboard_remote_expires_at = '';
        interaction.whiteboard_state = 'IDLE';
        interaction.whiteboard_local_active = false;
        await run(db, 'UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?', JSON.stringify(interaction), requestedTerminalId);
      }
    }
    const deviceState = { ...previousState, settings, config_revision: revision, target_terminal_id: requestedTerminalId };
    const statements = [
      upsertDeviceDisplayState(db, requestedTerminalId, deviceState, now),
      db.prepare(`UPDATE display_commands SET status='expired',error='被该设备较新的展示状态替代。'
        WHERE target_terminal_id=? AND status IN ('pending','received')`).bind(requestedTerminalId),
      db.prepare(`INSERT INTO display_commands(command_id,command_type,revision,target_terminal_id,payload,status,created_at)
        VALUES(?,?,?,?,?,'pending',?)`).bind(commandId, commandType, revision, requestedTerminalId, JSON.stringify({ mode: settings.mode, target_terminal_id: requestedTerminalId, ...commandMeta }), now)
    ];
    await db.batch(statements);
    return { command_id: commandId, command_type: commandType, revision, target_terminal_id: requestedTerminalId, status: 'pending', created_at: now };
  }
  const statements = [
    db.prepare('UPDATE display_state SET settings=?,config_revision=?,updated_at=? WHERE id=1').bind(JSON.stringify(settings), revision, now),
  ];
  if (target?.terminal_id) statements.push(db.prepare(`UPDATE display_commands SET status='expired',error='被该设备较新的展示状态替代。'
    WHERE target_terminal_id=? AND status IN ('pending','received')`).bind(target.terminal_id));
  if (previousState.settings.mode === 'whiteboard' && settings.mode !== 'whiteboard') {
    // Exiting whiteboard must never imply clearing its strokes. Clearing remains
    // an explicit whiteboard action; this transition only releases the session.
    if (target?.terminal_id) {
      const interaction = parseStoredJson(target.interaction_state_json, {});
      interaction.whiteboard_remote_session_id = '';
      interaction.whiteboard_remote_expires_at = '';
      interaction.whiteboard_state = 'IDLE';
      interaction.whiteboard_local_active = false;
      statements.push(db.prepare('UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?').bind(JSON.stringify(interaction), target.terminal_id));
    }
  }
  await db.batch(statements);
  return { command_id: commandId, command_type: commandType, revision, target_terminal_id: target?.terminal_id || null, status: target?.terminal_id ? 'pending' : 'unassigned', created_at: now };
}

async function recordDisplayConfigHistory(db, actorSid, action, from, to, targetTerminalId = null) {
  const now=timestamp();
  const scopeSql = targetTerminalId ? 'target_terminal_id=?' : 'target_terminal_id IS NULL';
  const scopeArgs = targetTerminalId ? [targetTerminalId] : [];
  await run(db,`DELETE FROM display_config_history WHERE actor_sid=? AND is_undone=1 AND ${scopeSql}`,actorSid,...scopeArgs);
  const last=await first(db,`SELECT id,created_at,action FROM display_config_history WHERE actor_sid=? AND ${scopeSql} ORDER BY id DESC LIMIT 1`,actorSid,...scopeArgs);
  const recent=last&&last.action===action&&Date.now()-Date.parse(last.created_at)<3000;
  if(recent)await run(db,'UPDATE display_config_history SET to_settings_json=?,created_at=?,is_undone=0 WHERE id=?',JSON.stringify(to),now,Number(last.id));
  else await run(db,'INSERT INTO display_config_history(actor_sid,action,from_settings_json,to_settings_json,is_undone,created_at,target_terminal_id) VALUES(?,?,?,?,0,?,?)',actorSid,action,JSON.stringify(from),JSON.stringify(to),now,targetTerminalId);
  await run(db,`DELETE FROM display_config_history WHERE actor_sid=? AND ${scopeSql} AND id NOT IN (SELECT id FROM display_config_history WHERE actor_sid=? AND ${scopeSql} ORDER BY id DESC LIMIT 100)`,actorSid,...scopeArgs,actorSid,...scopeArgs);
}

async function settleExpiredCountdown(db, terminalId = null) {
  const globalRow = terminalId ? null : await first(db, 'SELECT * FROM display_state WHERE id=1');
  if (!terminalId && !globalRow) return;
  const state = terminalId ? await readDeviceDisplayState(db, terminalId) : shapeDisplayState(globalRow);
  const settings = state.settings;
  const end = Date.parse(settings.countdown_end_at || '');
  if (settings.countdown_status !== 'running' || !Number.isFinite(end) || end > Date.now() || settings.timer_type === 'countup') return;
  const nowMs = Date.now();
  const persist = async (next, action) => {
    if (terminalId) {
      await saveDisplaySettingsCommand(db, state, next, 'countdown', terminalId);
      await logAction(db, action, terminalId, { mode: next.mode, timer_phase: next.timer_phase || '', cycle: next.timer_cycle_index || 0 });
      return true;
    }
    const revision = Number(globalRow.config_revision || 0) + 1;
    const now = timestamp();
    const update = await run(db, 'UPDATE display_state SET settings=?,config_revision=?,updated_at=? WHERE id=1 AND config_revision=?',
      JSON.stringify(next), revision, now, Number(globalRow.config_revision || 0));
    if (!Number(update.meta?.changes)) return false;
    await logAction(db, action, null, { mode: next.mode, timer_phase: next.timer_phase || '', cycle: next.timer_cycle_index || 0 });
    return true;
  };
  if (settings.timer_type === 'focus') {
    const cycle = Math.max(1, Number(settings.timer_cycle_index) || 1);
    const cycles = Math.max(1, Number(settings.timer_focus_cycles) || 1);
    let next;
    if (settings.timer_phase === 'focus' && cycle < cycles) {
      const duration = Number(settings.timer_break_seconds) || 300;
      next = { ...settings, timer_phase: 'break', countdown_duration_seconds: duration,
        countdown_remaining_seconds: duration, countdown_end_at: new Date(nowMs + duration * 1000).toISOString() };
    } else if (settings.timer_phase === 'break' && cycle < cycles) {
      const nextCycle = cycle + 1;
      const duration = Number(settings.timer_focus_seconds) || 1500;
      next = { ...settings, timer_phase: 'focus', timer_cycle_index: nextCycle,
        countdown_duration_seconds: duration, countdown_remaining_seconds: duration,
        countdown_end_at: new Date(nowMs + duration * 1000).toISOString() };
    } else {
      next = { ...settings, timer_status: 'finished', countdown_status: 'finished',
        countdown_remaining_seconds: 0, countdown_end_at: '', timer_started_at: '' };
    }
    if (next.timer_status === 'finished') {
      const behavior = settings.countdown_end_behavior;
      next.mode = behavior === 'desktop_clock' || behavior === 'standard' ? behavior : settings.mode;
      await persist(next, 'display.timer.finished');
    } else await persist(next, 'display.timer.phase');
    return;
  }
  const behavior = settings.countdown_end_behavior;
  const next = validateDisplaySettings({
    ...settings,
    mode: behavior === 'desktop_clock' || behavior === 'standard' ? behavior : settings.mode,
    countdown_status: 'finished', timer_status: 'finished', timer_started_at: '', countdown_remaining_seconds: 0, countdown_end_at: ''
  }, settings);
  await persist(next, 'display.countdown.finished');
}

function projectExpiredCountdown(state) {
  const settings = state?.settings;
  const end = Date.parse(settings?.countdown_end_at || '');
  if (settings?.countdown_status !== 'running' || !Number.isFinite(end) || end > Date.now() || settings.timer_type === 'countup') return state;
  const nowMs = Date.now();
  if (settings.timer_type === 'focus') {
    const cycle = Math.max(1, Number(settings.timer_cycle_index) || 1);
    const cycles = Math.max(1, Number(settings.timer_focus_cycles) || 1);
    let next;
    if (settings.timer_phase === 'focus' && cycle < cycles) {
      const duration = Number(settings.timer_break_seconds) || 300;
      next = { ...settings, timer_phase: 'break', countdown_duration_seconds: duration,
        countdown_remaining_seconds: duration, countdown_end_at: new Date(nowMs + duration * 1000).toISOString() };
    } else if (settings.timer_phase === 'break' && cycle < cycles) {
      const nextCycle = cycle + 1;
      const duration = Number(settings.timer_focus_seconds) || 1500;
      next = { ...settings, timer_phase: 'focus', timer_cycle_index: nextCycle,
        countdown_duration_seconds: duration, countdown_remaining_seconds: duration,
        countdown_end_at: new Date(nowMs + duration * 1000).toISOString() };
    } else {
      next = { ...settings, timer_status: 'finished', countdown_status: 'finished',
        countdown_remaining_seconds: 0, countdown_end_at: '', timer_started_at: '' };
    }
    if (next.timer_status === 'finished') {
      const behavior = settings.countdown_end_behavior;
      next.mode = behavior === 'desktop_clock' || behavior === 'standard' ? behavior : settings.mode;
    }
    return { ...state, settings: next };
  }
  const behavior = settings.countdown_end_behavior;
  return { ...state, settings: validateDisplaySettings({
    ...settings,
    mode: behavior === 'desktop_clock' || behavior === 'standard' ? behavior : settings.mode,
    countdown_status: 'finished', timer_status: 'finished', timer_started_at: '',
    countdown_remaining_seconds: 0, countdown_end_at: ''
  }, settings) };
}

function boundedRevision(value, maximum) {
  const revision = Number(value);
  return Number.isSafeInteger(revision) && revision >= 0 ? Math.min(revision, maximum) : 0;
}

function searchParts(url) {
  const where = [];
  const values = [];
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const query = url.searchParams.get('q');
  if (from) {
    if (!isValidDate(from)) error(400, '起始日期无效。');
    where.push('date >= ?'); values.push(from);
  }
  if (to) {
    if (!isValidDate(to)) error(400, '结束日期无效。');
    where.push('date <= ?'); values.push(to);
  }
  if (from && to && from > to) error(400, '起始日期不能晚于结束日期。');
  if (query) {
    if (query.length > 300) error(400, '搜索内容不能超过 300 个字符。');
    const trimmed = query.trim();
    if (trimmed) {
      where.push('(instr(lower(title),lower(?)) > 0 OR instr(lower(content),lower(?)) > 0 OR instr(lower(date),lower(?)) > 0)');
      values.push(trimmed, trimmed, trimmed);
    }
  }
  return { where, values };
}

function pageParts(url) {
  const rawLimit = url.searchParams.get('limit');
  const rawOffset = url.searchParams.get('offset');
  if (rawLimit === null && rawOffset === null) return { sql: '', values: [] };
  const limit = rawLimit === null ? 40 : Number(rawLimit);
  const offset = rawOffset === null ? 0 : Number(rawOffset);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
    error(400, '分页参数无效。');
  }
  return { sql: ' LIMIT ? OFFSET ?', values: [limit, offset] };
}

function parseTxt(text) {
  const records = [];
  const source = String(text).replace(/^\uFEFF/, '').trim();
  if (!source) return records;
  const chunks = source.split(/\r?\n(?:[ \t]*\r?\n)+(?=\d{4}-\d{2}-\d{2}(?:\s*\|[^\r\n]*)?\r?\n)/);
  for (const chunk of chunks) {
    const match = chunk.match(/^\s*(\d{4}-\d{2}-\d{2})(?:\s*\|\s*([^\r\n]*))?\r?\n([\s\S]*)$/);
    if (match) records.push({ date: match[1], title: match[2] || '', content: match[3].trimEnd() });
  }
  return records;
}

function normalizeImport(body) {
  if (Array.isArray(body.records)) return body.records;
  if (body.format === 'txt' && typeof body.text === 'string') return parseTxt(body.text);
  if (body.format === 'json' && typeof body.text === 'string') {
    let parsed;
    try { parsed = JSON.parse(body.text); } catch (cause) { error(400, `无法解析导入内容：${cause.message}`); }
    if (Array.isArray(parsed)) return parsed;
    for (const key of ['entries', 'knowledge', 'items', 'data']) if (Array.isArray(parsed?.[key])) return parsed[key];
    error(400, 'JSON 文件需要数组或 entries/knowledge/items/data 数组。');
  }
  if (Array.isArray(body.payload)) return body.payload;
  return [];
}

async function duplicateForDate(db, date, exceptId = null) {
  if (exceptId) return first(db, "SELECT id,date,title FROM knowledge_entries WHERE date=? AND status='published' AND id<>?", date, exceptId);
  return first(db, "SELECT id,date,title FROM knowledge_entries WHERE date=? AND status='published'", date);
}

async function addEntry(db, value, changeType = 'create', origin = 'native', requestId = null, metadata = { subject_id: '', tag_ids: [] }, classId = 'default') {
  const created = timestamp();
  metadata = metadata || { subject_id: '', tag_ids: [] };
  metadata.subject_id = await ensureSubject(db, classId, metadata.subject_id || '');
  if (metadata.tag_ids !== null) await validateTagIds(db, classId, metadata.tag_ids || []);
  if (requestId) {
    const existing = await first(db, 'SELECT id,date,title,content,source,created_at,updated_at,status FROM knowledge_entries WHERE client_request_id=?', requestId);
    if (existing) {
      if (existing.date !== value.date || existing.title !== value.title || existing.content !== value.content || existing.status !== 'published') {
        error(409, '此发布请求编号已用于其他内容，请重新尝试发布。');
      }
      return existing;
    }
  }
  try {
    const statements = [
      db.prepare(`INSERT INTO knowledge_entries(date,title,content,status,source,origin,created_at,updated_at,client_request_id,subject_id,search_text)
        VALUES(?,?,?,'published','Cici老师',?,?,?,?,?,?)`).bind(value.date, value.title, value.content, origin, created, created, requestId, metadata.subject_id || '', knowledgeSearchText(value)),
      db.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
        SELECT id,1,?,?,?,? FROM knowledge_entries WHERE ${requestId ? 'client_request_id=?' : 'date=? AND status=\'published\''}`)
        .bind(value.title, value.content, created, changeType, requestId || value.date),
      db.prepare(`INSERT INTO system_logs(action,target,details,created_at)
        SELECT 'entry.publish',CAST(id AS TEXT),?,? FROM knowledge_entries WHERE ${requestId ? 'client_request_id=?' : 'date=? AND status=\'published\''}`)
        .bind(JSON.stringify({ date: value.date, title: value.title, request_id: requestId }), created, requestId || value.date)
    ];
    if (origin !== 'import') statements.push(db.prepare('DELETE FROM knowledge_drafts WHERE date=?').bind(value.date));
    await db.batch(statements);
  } catch (cause) {
    if (/UNIQUE constraint failed|idx_entries_(published_date|client_request_id)|duplicate key value violates unique constraint/i.test(String(cause.message))) {
      if (requestId) {
        const existing = await first(db, 'SELECT id,date,title,content,source,created_at,updated_at,status FROM knowledge_entries WHERE client_request_id=?', requestId);
        if (existing && existing.date === value.date && existing.title === value.title && existing.content === value.content && existing.status === 'published') return existing;
      }
      const duplicate = await duplicateForDate(db, value.date);
      error(409, '该日期已有正式知识点，请打开原条目编辑。', {
        existing_entry: duplicate,
        edit_path: duplicate ? `/admin.html?edit=${duplicate.id}` : null
      });
    }
    throw cause;
  }
  const entry = requestId
    ? await first(db, 'SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE client_request_id=?', requestId)
    : await first(db, 'SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE date=? AND status=?', value.date, 'published');
  if (entry && metadata.tag_ids !== null) await replaceEntryTags(db, classId, Number(entry.id), metadata.tag_ids || []);
  return entry;
}

async function publishDue(db, classId = db.classNoteClassId || 'default') {
  const due = await all(db, "SELECT id,date,title,content,subject_id,tag_ids_json FROM scheduled_entries WHERE status='pending' AND publish_at<=? ORDER BY publish_at,id LIMIT 20", timestamp());
  for (const item of due) {
    const claim = await run(db, "UPDATE scheduled_entries SET status='publishing',updated_at=? WHERE id=? AND status='pending'", timestamp(), item.id);
    if (!claim?.meta?.changes) continue;
    try {
      const tagIds = storedTagIds(item.tag_ids_json);
      const validSubject = await first(db, 'SELECT id FROM knowledge_subjects WHERE class_id=? AND id=?', classId, item.subject_id || '');
      const validTags = tagIds.length ? await all(db, `SELECT id FROM knowledge_tags WHERE class_id=? AND id IN (${tagIds.map(() => '?').join(',')})`, classId, ...tagIds) : [];
      await addEntry(db, item, 'scheduled', 'schedule', null, { subject_id: validSubject?.id || '', tag_ids: validTags.map(row => row.id) }, classId);
      await run(db, "UPDATE scheduled_entries SET status='published',updated_at=? WHERE id=?", timestamp(), item.id);
    } catch (cause) {
      if (cause instanceof HttpError && cause.status === 409) {
        await run(db, "UPDATE scheduled_entries SET status='conflict',updated_at=? WHERE id=?", timestamp(), item.id);
        await logAction(db, 'schedule.conflict', item.id, { date: item.date });
      } else {
        await run(db, "UPDATE scheduled_entries SET status='pending',updated_at=? WHERE id=?", timestamp(), item.id);
        throw cause;
      }
    }
  }
}

async function createBackup(env, kind = 'manual', classId = 'default') {
  if (!env.BUCKET) error(503, '备份存储尚未连接。');
  const rootDb = getDb(env);
  const classInfo = await first(rootDb, 'SELECT class_id,name,class_code,status,created_at,updated_at FROM classes WHERE class_id=?', classId);
  if (!classInfo) error(404, '找不到要备份的班级。');
  const db = classDb(rootDb, classId);
  const filename = `classnote-${classId}-${Date.now()}-${randomToken(8)}.json`;
  const mediaAssets = await all(db, 'SELECT id,kind,filename,content_type,bytes,created_at,deleted_at,last_used_at FROM media_assets ORDER BY id');
  const mediaPrefix = `media-backups/${filename.replace(/\.json$/,'')}/`;
  for (const asset of mediaAssets) {
    const object = await env.BUCKET.get(`media/${asset.kind}/${asset.id}`);
    if (!object) error(503, `媒体备份失败：缺少资源 ${asset.filename || asset.id}。`);
    await env.BUCKET.put(`${mediaPrefix}${asset.kind}/${asset.id}`, new Uint8Array(await object.arrayBuffer()), {
      httpMetadata: { contentType: asset.content_type || object.httpMetadata?.contentType || 'application/octet-stream' }, customMetadata: { source_id: asset.id }
    });
  }
  const snapshot = {
    format: 'classnote-d1-backup-v1',
    created_at: timestamp(),
    kind,
    class_info: classInfo,
    entries: await all(db, 'SELECT * FROM knowledge_entries ORDER BY id'),
    knowledge_subjects: await all(db, 'SELECT * FROM knowledge_subjects ORDER BY id'),
    knowledge_tags: await all(db, 'SELECT * FROM knowledge_tags ORDER BY id'),
    knowledge_entry_tags: await all(db, 'SELECT * FROM knowledge_entry_tags ORDER BY entry_id,tag_id'),
    knowledge_entry_user_state: await all(db, 'SELECT * FROM knowledge_entry_user_state ORDER BY entry_id,user_key'),
    display_queue: await all(db, 'SELECT * FROM display_queue ORDER BY position'),
    scheduled_entries: await all(db, 'SELECT * FROM scheduled_entries ORDER BY id'),
    versions: await all(db, 'SELECT * FROM knowledge_versions ORDER BY id'),
    drafts: await all(db, 'SELECT * FROM knowledge_drafts ORDER BY id'),
    logs: await all(db, 'SELECT * FROM system_logs ORDER BY id'),
    migration_history: await all(db, 'SELECT * FROM migration_history ORDER BY id'),
    display_state: await first(db, 'SELECT * FROM display_state WHERE id=1'),
    class_schedule: await all(db, 'SELECT * FROM class_schedule ORDER BY id'),
    learning_tasks: await all(db, 'SELECT * FROM learning_tasks ORDER BY id'),
    classroom_announcements: await all(db, 'SELECT * FROM classroom_announcements ORDER BY id'),
    class_schedule_specials: await all(db,'SELECT * FROM class_schedule_specials ORDER BY id'),
    class_students: await all(db,'SELECT id,class_id,name,group_name,status,created_at,updated_at FROM class_students ORDER BY id'),
    classroom_roll_call_draws: await all(db,'SELECT id,class_id,session_id,draw_id,student_id,drawn_at FROM classroom_roll_call_draws ORDER BY id'),
    display_plans: await all(db,'SELECT * FROM display_plans ORDER BY id'),
    display_scenarios: await all(db,'SELECT * FROM display_scenarios ORDER BY id'),
    workspace_preferences: await first(db,'SELECT * FROM workspace_preferences WHERE id=1'),
    information_layouts: await all(db,'SELECT * FROM information_layouts ORDER BY id'),
    whiteboard_state: await first(db,'SELECT * FROM whiteboard_state WHERE id=1'),
    whiteboard_snapshots: await all(db,'SELECT * FROM whiteboard_snapshots ORDER BY id'),
    display_config_presets: await all(db,'SELECT * FROM display_config_presets ORDER BY id'),
    display_config_history: await all(db,'SELECT * FROM display_config_history ORDER BY id'),
    display_device_states: await all(db,'SELECT * FROM display_device_states ORDER BY terminal_id'),
    media_assets: mediaAssets,
    desktop_clock_wallpapers: await all(db,'SELECT id,name,created_at FROM desktop_clock_wallpapers WHERE class_id=? ORDER BY id',classId),
    display_media_queue: await all(db,'SELECT * FROM display_media_queue ORDER BY position'),
    display_device_media_queue: await all(db,'SELECT * FROM display_device_media_queue ORDER BY terminal_id,position'),
    media_collections: await all(db,'SELECT * FROM media_collections ORDER BY created_at,id'),
    media_collection_items: await all(db,'SELECT * FROM media_collection_items ORDER BY collection_id,position'),
    media_playlists: await all(db,'SELECT * FROM media_playlists ORDER BY created_at,id'),
    media_playlist_items: await all(db,'SELECT * FROM media_playlist_items ORDER BY playlist_id,position'),
    media_backup_prefix: mediaPrefix
  };
  const body = JSON.stringify(snapshot);
  await env.BUCKET.put(`backups/${filename}`, body, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: { created_at: snapshot.created_at, kind, class_id: classId, size: String(encoder.encode(body).length) }
  });
  const recordKind = kind === 'pre-restore' ? 'pre-restore' : kind === 'manual' ? 'manual' : 'scheduled';
  await run(rootDb, 'INSERT INTO class_backup_records(backup_id,class_id,filename,kind,bytes,status,error,created_at) VALUES(?,?,?,?,?,\'complete\',\'\',?)',
    `bk_${randomToken(12)}`, classId, filename, recordKind, encoder.encode(body).length, snapshot.created_at);
  await logAction(db, 'backup.create', filename, { kind, size: encoder.encode(body).length });
  await pruneBackups(env, classId);
  return { filename, created_at: snapshot.created_at, size: encoder.encode(body).length, kind };
}

async function listBackupObjects(env) {
  if (!env.BUCKET) error(503, '备份存储尚未连接。');
  const objects = [];
  let cursor;
  do {
    const page = await env.BUCKET.list({ prefix: 'backups/classnote-', cursor, limit: 1000 });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

async function listMediaObjectKeys(env) {
  if (!env.BUCKET?.list) throw new Error('media object listing is unavailable');
  const keys = new Set();
  let cursor;
  let pages = 0;
  do {
    const page = await env.BUCKET.list({ prefix: 'media/', cursor, limit: 1000 });
    for (const object of page.objects || []) if (typeof object.key === 'string') keys.add(object.key);
    pages++;
    if (pages >= 10000 && page.truncated) throw new Error('media listing exceeded the safety limit');
    cursor = page.truncated ? page.cursor : undefined;
    if (page.truncated && !cursor) throw new Error('media listing did not return a continuation cursor');
  } while (cursor);
  return keys;
}

async function withBackupOperation(classId, label, action) {
  if (backupOperations.has(classId)) error(409, `该班级正在${backupOperations.get(classId)}，请稍后重试。`);
  backupOperations.set(classId, label);
  try { return await action(); }
  finally { backupOperations.delete(classId); }
}

async function deleteBackupBundle(env, classId, filename) {
  if (!env.BUCKET) error(503, '备份存储尚未连接，未删除备份。');
  if (!/^[A-Za-z0-9_.-]+\.json$/.test(filename)) error(400, '备份文件名无效。');
  const key = `backups/${filename}`;
  const object = await env.BUCKET.get(key);
  const rootDb = getDb(env);
  const record = await first(rootDb, 'SELECT backup_id FROM class_backup_records WHERE class_id=? AND filename=?', classId, filename);
  if (!object && !record) error(404, '找不到该班级的备份文件。');
  if (object && (object.customMetadata?.class_id || 'default') !== classId) error(404, '找不到该班级的备份文件。');
  const mediaPrefix = `media-backups/${filename.replace(/\.json$/, '')}/`;
  await run(rootDb, "UPDATE class_backup_records SET status='failed',error='删除处理中' WHERE class_id=? AND filename=?", classId, filename);
  try {
    let cursor;
    do {
      const page = await env.BUCKET.list({ prefix: mediaPrefix, cursor, limit: 1000 });
      for (const media of page.objects) await env.BUCKET.delete(media.key);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    await env.BUCKET.delete(key);
    if (await env.BUCKET.get(key)) throw new Error('backup object remains');
    const remainingMedia = await env.BUCKET.list({ prefix: mediaPrefix, limit: 1 });
    if (remainingMedia.objects?.length) throw new Error('backup media objects remain');
    await run(rootDb, 'DELETE FROM class_backup_records WHERE class_id=? AND filename=?', classId, filename);
    await logAction(classDb(rootDb, classId), 'backup.delete', filename, { bytes: Number(object?.size || 0), kind: object?.customMetadata?.kind || 'manual' });
    return { filename, deleted: true, metadata_removed: Boolean(record) };
  } catch (cause) {
    try { await run(rootDb, "UPDATE class_backup_records SET status='failed',error='删除未完成，请重试' WHERE class_id=? AND filename=?", classId, filename); } catch {}
    throw new HttpError(502, '备份文件或关联媒体删除未完成，记录已保留；请重试删除。');
  }
}

function emptyWhiteboardSession(input) {
  const previous = normalizeWhiteboardDocument(input);
  const active = whiteboardActivePage(previous);
  const page = {
    id: `page_${randomToken(10)}`, name: '第 1 页',
    background: active?.background || 'white',
    background_color: active?.background_color || '#FFFFFF',
    strokes: [], redo: [], clear_backup: [], clear_redo: false
  };
  return {
    ...previous,
    id: `board_${randomToken(10)}`,
    pages: [page], active_page_id: page.id,
    annotations: [], operation_ids: [], strokes: page.strokes, redo: page.redo
  };
}

async function pruneBackups(env, classId = null) {
  const retention = Math.max(1, Math.min(1000, Number.parseInt(env.BACKUP_RETENTION || '20', 10) || 20));
  const objects = (await listBackupObjects(env)).filter(object => classId === null || (object.customMetadata?.class_id || 'default') === classId)
    .sort((left, right) => String(right.uploaded).localeCompare(String(left.uploaded)));
  const expired = objects.slice(retention);
  for (const object of expired) {
    const filename = object.key.slice('backups/'.length);
    await env.BUCKET.delete(object.key);
    const prefix = `media-backups/${filename.replace(/\.json$/,'')}/`;
    let cursor;
    do {
      const page = await env.BUCKET.list({ prefix, cursor, limit:1000 });
      for (const media of page.objects) await env.BUCKET.delete(media.key);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    const ownerClassId = object.customMetadata?.class_id || 'default';
    try { await run(getDb(env), 'DELETE FROM class_backup_records WHERE class_id=? AND filename=?', ownerClassId, filename); } catch {}
  }
}

async function snapshotResponse(env, filename, classId = 'default') {
  if (!/^[A-Za-z0-9_.-]+\.json$/.test(filename)) error(400, '备份文件名无效。');
  const object = await env.BUCKET?.get(`backups/${filename}`);
  if (!object) error(404, '找不到备份文件。');
  if ((object.customMetadata?.class_id || 'default') !== classId) error(404, '找不到该班级的备份文件。');
  return new Response(object.body, {
    headers: responseHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store'
    })
  });
}

async function restoreSnapshot(db, snapshot) {
  if (!snapshot || snapshot.format !== 'classnote-d1-backup-v1' || !Array.isArray(snapshot.entries) ||
      !Array.isArray(snapshot.versions) || !Array.isArray(snapshot.drafts)) {
    error(400, '备份格式不受支持或文件已损坏。');
  }
  const statements = [
    db.prepare('DELETE FROM display_queue'), db.prepare('DELETE FROM scheduled_entries'), db.prepare('DELETE FROM knowledge_versions'),
    db.prepare('DELETE FROM knowledge_entry_tags'), db.prepare('DELETE FROM knowledge_entry_user_state'),
    db.prepare('DELETE FROM knowledge_tags'), db.prepare('DELETE FROM knowledge_subjects'), db.prepare('DELETE FROM knowledge_entries'),
    db.prepare('DELETE FROM knowledge_drafts'), db.prepare('DELETE FROM system_logs'),
    db.prepare('DELETE FROM migration_history')
  ];
  if (Array.isArray(snapshot.class_schedule)) statements.push(db.prepare('DELETE FROM class_schedule'));
  if (Array.isArray(snapshot.learning_tasks)) statements.push(db.prepare('DELETE FROM learning_tasks'));
  if (Array.isArray(snapshot.classroom_announcements)) statements.push(db.prepare('DELETE FROM classroom_announcements'));
  if (Array.isArray(snapshot.class_schedule_specials)) statements.push(db.prepare('DELETE FROM class_schedule_specials'));
  if (Array.isArray(snapshot.classroom_roll_call_draws)) statements.push(db.prepare('DELETE FROM classroom_roll_call_draws'));
  if (Array.isArray(snapshot.class_students)) statements.push(db.prepare('DELETE FROM class_students'));
  if (Array.isArray(snapshot.display_plans)) statements.push(db.prepare('DELETE FROM display_plans'));
  if (Array.isArray(snapshot.display_scenarios)) statements.push(db.prepare('DELETE FROM display_scenarios'));
  if (Array.isArray(snapshot.information_layouts)) statements.push(db.prepare('DELETE FROM information_layouts'));
  if (Array.isArray(snapshot.whiteboard_snapshots)) statements.push(db.prepare('DELETE FROM whiteboard_snapshots'));
  if (Array.isArray(snapshot.display_config_presets)) statements.push(db.prepare('DELETE FROM display_config_presets'));
  if (Array.isArray(snapshot.display_config_history)) statements.push(db.prepare('DELETE FROM display_config_history'));
  if (Array.isArray(snapshot.display_device_states)) statements.push(db.prepare('DELETE FROM display_device_states'));
  if (Array.isArray(snapshot.display_device_media_queue)) statements.push(db.prepare('DELETE FROM display_device_media_queue'));
  if (Array.isArray(snapshot.media_playlist_items)) statements.push(db.prepare('DELETE FROM media_playlist_items'));
  if (Array.isArray(snapshot.media_playlists)) statements.push(db.prepare('DELETE FROM media_playlists'));
  if (Array.isArray(snapshot.media_collection_items)) statements.push(db.prepare('DELETE FROM media_collection_items'));
  if (Array.isArray(snapshot.media_collections)) statements.push(db.prepare('DELETE FROM media_collections'));
  if (Array.isArray(snapshot.display_media_queue)) statements.push(db.prepare('DELETE FROM display_media_queue'));
  if (Array.isArray(snapshot.media_assets)) statements.push(db.prepare('DELETE FROM media_assets'));
  await db.batch(statements);
  const entryRows = snapshot.entries.filter(row => row && Number.isSafeInteger(Number(row.id)) && isValidDate(row.date) &&
    typeof row.title === 'string' && typeof row.content === 'string' && ['published', 'trash'].includes(row.status));
  const entryStatements = entryRows.map(row => db.prepare(`INSERT INTO knowledge_entries(id,date,title,content,status,source,origin,created_at,updated_at,deleted_at,client_request_id,subject_id,search_text)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(Number(row.id), row.date, row.title, row.content, row.status,
      String(row.source || 'Cici老师'), String(row.origin || 'restore'), String(row.created_at || timestamp()),
      String(row.updated_at || timestamp()), row.deleted_at || null, row.client_request_id || null, String(row.subject_id || ''), knowledgeSearchText(row)));
  for (let index = 0; index < entryStatements.length; index += 80) await db.batch(entryStatements.slice(index, index + 80));

  const subjectRows = (Array.isArray(snapshot.knowledge_subjects) ? snapshot.knowledge_subjects : []).filter(row => row && typeof row.id === 'string' && typeof row.name === 'string');
  if (subjectRows.length) await db.batch(subjectRows.map(row => db.prepare('INSERT INTO knowledge_subjects(id,class_id,name,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(row.id, String(row.class_id || 'default'), row.name, Number(row.sort_order) || 0, String(row.created_at || timestamp()), String(row.updated_at || timestamp()))));
  const tagRows = (Array.isArray(snapshot.knowledge_tags) ? snapshot.knowledge_tags : []).filter(row => row && typeof row.id === 'string' && typeof row.name === 'string');
  if (tagRows.length) await db.batch(tagRows.map(row => db.prepare('INSERT INTO knowledge_tags(id,class_id,name,color,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(row.id, String(row.class_id || 'default'), row.name, String(row.color || ''), String(row.created_at || timestamp()), String(row.updated_at || timestamp()))));
  const restoredEntryIds = new Set(entryRows.map(row => Number(row.id)));
  const entryTagRows = (Array.isArray(snapshot.knowledge_entry_tags) ? snapshot.knowledge_entry_tags : []).filter(row => restoredEntryIds.has(Number(row.entry_id)) && tagRows.some(tag => tag.id === row.tag_id));
  if (entryTagRows.length) await db.batch(entryTagRows.map(row => db.prepare('INSERT INTO knowledge_entry_tags(class_id,entry_id,tag_id,created_at) VALUES(?,?,?,?)').bind(String(row.class_id || 'default'), Number(row.entry_id), row.tag_id, String(row.created_at || timestamp()))));
  const stateRows = (Array.isArray(snapshot.knowledge_entry_user_state) ? snapshot.knowledge_entry_user_state : []).filter(row => restoredEntryIds.has(Number(row.entry_id)) && typeof row.user_key === 'string');
  if (stateRows.length) await db.batch(stateRows.map(row => db.prepare('INSERT INTO knowledge_entry_user_state(class_id,user_key,entry_id,favorite,pinned,last_accessed_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(String(row.class_id || 'default'), row.user_key, Number(row.entry_id), Number(row.favorite) ? 1 : 0, Number(row.pinned) ? 1 : 0, row.last_accessed_at || null, String(row.updated_at || timestamp()))));

  const entryIds = new Set(entryRows.map(row => Number(row.id)));
  const queueRows = (Array.isArray(snapshot.display_queue) ? snapshot.display_queue : []).filter(row => entryIds.has(Number(row.entry_id)) && Number.isSafeInteger(Number(row.position)));
  if (queueRows.length) await db.batch(queueRows.map(row => db.prepare('INSERT INTO display_queue(entry_id,position) VALUES(?,?)').bind(Number(row.entry_id), Number(row.position))));
  const versionRows = snapshot.versions.filter(row => row && entryIds.has(Number(row.entry_id)) &&
    Number.isSafeInteger(Number(row.id)) && Number.isSafeInteger(Number(row.version_number)) &&
    typeof row.title === 'string' && typeof row.content === 'string');
  const versionStatements = versionRows.map(row => db.prepare(`INSERT INTO knowledge_versions(id,entry_id,version_number,title,content,created_at,change_type)
    VALUES(?,?,?,?,?,?,?)`).bind(Number(row.id), Number(row.entry_id), Number(row.version_number), row.title, row.content,
      String(row.created_at || timestamp()), String(row.change_type || 'restore')));
  for (let index = 0; index < versionStatements.length; index += 80) await db.batch(versionStatements.slice(index, index + 80));

  const draftRows = (snapshot.drafts || []).filter(row => row && isValidDate(row.date) && typeof row.title === 'string' && typeof row.content === 'string');
  const draftStatements = draftRows.map(row => db.prepare(`INSERT INTO knowledge_drafts(id,date,title,content,updated_at,subject_id,tag_ids_json)
    VALUES(?,?,?,?,?,?,?)`).bind(Number(row.id) || null, row.date, row.title, row.content, String(row.updated_at || timestamp()), String(row.subject_id || ''), JSON.stringify(Array.isArray(row.tag_ids) ? row.tag_ids : parseStoredJson(row.tag_ids_json, []))));
  for (let index = 0; index < draftStatements.length; index += 80) await db.batch(draftStatements.slice(index, index + 80));

  const scheduledRows = (Array.isArray(snapshot.scheduled_entries) ? snapshot.scheduled_entries : []).filter(row =>
    row && isValidDate(row.date) && typeof row.title === 'string' && typeof row.content === 'string' &&
    ['pending', 'published', 'conflict'].includes(row.status) && Number.isFinite(Date.parse(row.publish_at)));
  for (let index = 0; index < scheduledRows.length; index += 80) {
    await db.batch(scheduledRows.slice(index, index + 80).map(row => db.prepare(`INSERT INTO scheduled_entries(id,date,title,content,publish_at,status,created_at,updated_at,subject_id,tag_ids_json) VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .bind(Number(row.id) || null, row.date, row.title, row.content, row.publish_at, row.status, row.created_at || timestamp(), row.updated_at || timestamp(), String(row.subject_id || ''), JSON.stringify(Array.isArray(row.tag_ids) ? row.tag_ids : parseStoredJson(row.tag_ids_json, [])))));
  }

  const logRows = (snapshot.logs || []).filter(row => row && typeof row.action === 'string');
  const logStatements = logRows.map(row => db.prepare('INSERT INTO system_logs(id,action,target,details,created_at) VALUES(?,?,?,?,?)')
    .bind(Number(row.id) || null, row.action, row.target == null ? null : String(row.target),
      typeof row.details === 'string' ? row.details : JSON.stringify(row.details || {}), String(row.created_at || timestamp())));
  for (let index = 0; index < logStatements.length; index += 80) await db.batch(logStatements.slice(index, index + 80));

  const historyRows = (snapshot.migration_history || []).filter(row => row && typeof row.source_hash === 'string');
  const historyStatements = historyRows.map(row => db.prepare(`INSERT INTO migration_history(id,source_hash,source_path,report_path,imported_count,skipped_count,created_at)
    VALUES(?,?,?,?,?,?,?)`).bind(Number(row.id) || null, row.source_hash, String(row.source_path || ''), String(row.report_path || ''),
      Number(row.imported_count) || 0, Number(row.skipped_count) || 0, String(row.created_at || timestamp())));
  for (let index = 0; index < historyStatements.length; index += 80) await db.batch(historyStatements.slice(index, index + 80));

  if (Array.isArray(snapshot.class_schedule)) {
    const rows = snapshot.class_schedule.filter(row => row && Number.isSafeInteger(Number(row.id)) && Number(row.weekday) >= 1 && Number(row.weekday) <= 7 &&
      typeof row.title === 'string' && validClockTime(row.start_time) && validClockTime(row.end_time) && row.start_time < row.end_time);
    const inserts = rows.map(row => db.prepare('INSERT INTO class_schedule(id,weekday,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(Number(row.id), Number(row.weekday), row.title, row.start_time, row.end_time, String(row.notes || ''), String(row.created_at || timestamp()), String(row.updated_at || timestamp())));
    for (let index = 0; index < inserts.length; index += 80) await db.batch(inserts.slice(index, index + 80));
  }
  if (Array.isArray(snapshot.learning_tasks)) {
    const rows = snapshot.learning_tasks.filter(row => row && Number.isSafeInteger(Number(row.id)) && typeof row.title === 'string' && typeof row.content === 'string' && ['open', 'done'].includes(row.status));
    const subjectIds = new Set(subjectRows.map(row => String(row.id)));
    const inserts = rows.map(row => {
      const repeatRule = ['none','daily','weekdays','weekly'].includes(row.repeat_rule) ? row.repeat_rule : 'none';
      const recurrenceSeriesId = repeatRule !== 'none' && typeof row.recurrence_series_id === 'string' && /^[A-F0-9]{32}$/.test(row.recurrence_series_id) ? row.recurrence_series_id : null;
      const subjectId = subjectIds.has(String(row.subject_id || '')) ? String(row.subject_id) : '';
      return db.prepare('INSERT INTO learning_tasks(id,title,content,due_date,status,show_on_display,priority,pinned,subject_id,repeat_rule,recurrence_series_id,archived_at,deleted_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(Number(row.id), row.title, row.content, String(row.due_date || ''), row.status, Number(row.show_on_display) ? 1 : 0,
        ['normal','high','urgent'].includes(row.priority) ? row.priority : 'normal', Number(row.pinned) ? 1 : 0, subjectId,
        recurrenceSeriesId ? repeatRule : 'none', recurrenceSeriesId, String(row.archived_at || ''), String(row.deleted_at || ''),
        String(row.created_at || timestamp()), String(row.updated_at || timestamp()));
    });
    for (let index = 0; index < inserts.length; index += 80) await db.batch(inserts.slice(index, index + 80));
  }
  if (Array.isArray(snapshot.classroom_announcements)) {
    const rows = snapshot.classroom_announcements.filter(row => row && Number.isSafeInteger(Number(row.id)) && typeof row.title === 'string' &&
      typeof row.content === 'string' && ['draft', 'scheduled', 'published', 'expired'].includes(row.status));
    const inserts = rows.map(row => db.prepare('INSERT INTO classroom_announcements(id,title,content,status,scheduled_at,expires_at,published_at,category,priority,display_style,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(Number(row.id), row.title, row.content, row.status, String(row.scheduled_at || ''), String(row.expires_at || ''), String(row.published_at || ''), ['daily','important','exam','schedule','event','urgent'].includes(row.category) ? row.category : 'daily', ['normal','important','urgent'].includes(row.priority) ? row.priority : 'normal', ['legacy','banner','fullscreen','ticker','widget','admin_only'].includes(row.display_style) ? row.display_style : 'legacy', String(row.created_at || timestamp()), String(row.updated_at || timestamp())));
    for (let index = 0; index < inserts.length; index += 80) await db.batch(inserts.slice(index, index + 80));
  }
  if(Array.isArray(snapshot.class_schedule_specials)){
    const rows=snapshot.class_schedule_specials.filter(row=>row&&isValidDate(row.schedule_date)&&['add','cancel'].includes(row.action));
    const inserts=rows.map(row=>db.prepare('INSERT INTO class_schedule_specials(id,schedule_date,action,course_id,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(Number(row.id)||null,row.schedule_date,row.action,Number(row.course_id)||0,String(row.title||''),String(row.start_time||''),String(row.end_time||''),String(row.notes||''),String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if (Array.isArray(snapshot.class_students)) {
    const rows = snapshot.class_students.filter(row => row && Number.isSafeInteger(Number(row.id)) && typeof row.name === 'string' && row.name.trim() && row.name.length <= 80 && typeof row.group_name === 'string' && row.group_name.length <= 80 && ['active','archived'].includes(row.status));
    const classId = String(snapshot.class_info?.class_id || 'default');
    const inserts = rows.map(row => db.prepare('INSERT INTO class_students(id,class_id,name,group_name,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
      .bind(Number(row.id), classId, row.name, row.group_name, row.status, String(row.created_at || timestamp()), String(row.updated_at || timestamp())));
    for (let index = 0; index < inserts.length; index += 80) await db.batch(inserts.slice(index, index + 80));
  }
  if (Array.isArray(snapshot.classroom_roll_call_draws) && Array.isArray(snapshot.class_students)) {
    const studentIds = new Set((snapshot.class_students || []).map(row => Number(row.id)));
    const rows = snapshot.classroom_roll_call_draws.filter(row => row && Number.isSafeInteger(Number(row.id)) && typeof row.session_id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(row.session_id) && typeof row.draw_id === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(row.draw_id) && studentIds.has(Number(row.student_id)));
    const classId = String(snapshot.class_info?.class_id || 'default');
    const inserts = rows.map(row => db.prepare('INSERT INTO classroom_roll_call_draws(id,class_id,session_id,draw_id,student_id,drawn_at) VALUES(?,?,?,?,?,?)')
      .bind(Number(row.id), classId, row.session_id, row.draw_id, Number(row.student_id), String(row.drawn_at || timestamp())));
    for (let index = 0; index < inserts.length; index += 80) await db.batch(inserts.slice(index, index + 80));
  }
  if(Array.isArray(snapshot.display_plans)){
    const inserts=snapshot.display_plans.filter(row=>row&&typeof row.name==='string'&&validClockTime(row.start_time)&&validClockTime(row.end_time)&&row.start_time<row.end_time).map(row=>db.prepare('INSERT INTO display_plans(id,name,weekdays_json,plan_date,start_time,end_time,priority,enabled,settings_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(Number(row.id)||null,row.name,String(row.weekdays_json||'[]'),String(row.plan_date||''),row.start_time,row.end_time,Number(row.priority)||0,Number(row.enabled)?1:0,String(row.settings_json||'{}'),String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.display_scenarios)){
    const inserts=snapshot.display_scenarios.filter(row=>row&&typeof row.name==='string'&&typeof row.settings_json==='string').map(row=>db.prepare('INSERT INTO display_scenarios(id,name,icon,settings_json,created_at,updated_at) VALUES(?,?,?,?,?,?)').bind(Number(row.id)||null,row.name,String(row.icon||'monitor-play'),row.settings_json,String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.information_layouts)){
    const inserts=snapshot.information_layouts.filter(row=>row&&typeof row.name==='string'&&typeof row.widgets_json==='string').map(row=>db.prepare('INSERT INTO information_layouts(id,name,preset,widgets_json,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(Number(row.id)||null,row.name,String(row.preset||'custom'),row.widgets_json,Number(row.active)?1:0,String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.media_assets)){
    const inserts=snapshot.media_assets.filter(row=>row&&/^[A-Za-z0-9_-]{20,80}$/.test(row.id)&&['image','video','pdf'].includes(row.kind)).map(row=>db.prepare('INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at,deleted_at,last_used_at) VALUES(?,?,?,?,?,?,?,?)').bind(row.id,row.kind,String(row.filename||''),String(row.content_type||''),Number(row.bytes)||1,String(row.created_at||timestamp()),row.deleted_at||null,row.last_used_at||null));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.desktop_clock_wallpapers)){
    const classId=String(snapshot.class_info?.class_id||'default');
    const rows=snapshot.desktop_clock_wallpapers.filter(row=>row&&/^[A-Za-z0-9_-]{20,80}$/.test(row.id)&&Array.isArray(snapshot.media_assets)&&snapshot.media_assets.some(asset=>asset.id===row.id&&asset.kind==='image'));
    for(const row of rows)await run(db,'INSERT INTO desktop_clock_wallpapers(id,class_id,name,created_at) VALUES(?,?,?,?) ON CONFLICT(class_id,id) DO NOTHING',row.id,classId,String(row.name||'我的壁纸').slice(0,180),String(row.created_at||timestamp()));
  }
  if(Array.isArray(snapshot.display_media_queue)){
    const rows=snapshot.display_media_queue.filter(row=>row&&typeof row.media_id==='string'&&Array.isArray(snapshot.media_assets)&&snapshot.media_assets.some(asset=>asset.id===row.media_id));
    const inserts=rows.map(row=>db.prepare('INSERT INTO display_media_queue(id,media_id,position,duration_seconds,fit,playback_mode,pdf_auto_page_seconds,video_end_behavior) VALUES(?,?,?,?,?,?,?,?)').bind(Number(row.id)||null,row.media_id,Number(row.position)||0,Math.max(3,Math.min(3600,Number(row.duration_seconds)||12)),row.fit==='cover'?'cover':'contain',['manual','sequence','loop','single-loop','shuffle','stop','restore'].includes(row.playback_mode)?row.playback_mode:'loop',Number.isInteger(Number(row.pdf_auto_page_seconds))&&Number(row.pdf_auto_page_seconds)>=5?Math.min(3600,Number(row.pdf_auto_page_seconds)):null,['next','stop','manual'].includes(row.video_end_behavior)?row.video_end_behavior:'next'));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.media_collections)){
    const rows=snapshot.media_collections.filter(row=>row&&/^[A-Za-z0-9_-]{20,80}$/.test(row.id)&&typeof row.name==='string'&&row.name.trim());
    const inserts=rows.map(row=>db.prepare('INSERT INTO media_collections(id,name,description,created_at,updated_at) VALUES(?,?,?,?,?)').bind(row.id,row.name.slice(0,100),String(row.description||'').slice(0,1000),String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.media_collection_items)){
    const collections=new Set((snapshot.media_collections||[]).map(row=>row.id)),assets=new Set((snapshot.media_assets||[]).map(row=>row.id));
    const inserts=snapshot.media_collection_items.filter(row=>row&&collections.has(row.collection_id)&&assets.has(row.media_id)).map(row=>db.prepare('INSERT INTO media_collection_items(collection_id,media_id,position,created_at) VALUES(?,?,?,?)').bind(row.collection_id,row.media_id,Math.max(0,Number(row.position)||0),String(row.created_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.media_playlists)){
    const allowed=new Set(['manual','sequence','loop','single-loop','shuffle','stop','restore']);
    const rows=snapshot.media_playlists.filter(row=>row&&/^[A-Za-z0-9_-]{20,80}$/.test(row.id)&&typeof row.name==='string'&&row.name.trim());
    const inserts=rows.map(row=>db.prepare('INSERT INTO media_playlists(id,name,playback_mode,created_at,updated_at) VALUES(?,?,?,?,?)').bind(row.id,row.name.slice(0,100),allowed.has(row.playback_mode)?row.playback_mode:'manual',String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.media_playlist_items)){
    const playlists=new Set((snapshot.media_playlists||[]).map(row=>row.id)),assets=new Set((snapshot.media_assets||[]).map(row=>row.id));
    const inserts=snapshot.media_playlist_items.filter(row=>row&&playlists.has(row.playlist_id)&&assets.has(row.media_id)).map(row=>db.prepare('INSERT INTO media_playlist_items(playlist_id,media_id,position,duration_seconds,fit,pdf_auto_page_seconds,video_end_behavior) VALUES(?,?,?,?,?,?,?)').bind(row.playlist_id,row.media_id,Math.max(0,Number(row.position)||0),Math.max(3,Math.min(3600,Number(row.duration_seconds)||12)),row.fit==='cover'?'cover':'contain',Number.isInteger(Number(row.pdf_auto_page_seconds))&&Number(row.pdf_auto_page_seconds)>=5?Math.min(3600,Number(row.pdf_auto_page_seconds)):null,['next','stop','manual'].includes(row.video_end_behavior)?row.video_end_behavior:'next'));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.display_device_media_queue)){
    const assets=new Set((snapshot.media_assets||[]).map(row=>row.id));
    const inserts=snapshot.display_device_media_queue.filter(row=>row&&assets.has(row.media_id)&&/^[A-Za-z0-9_-]{16,80}$/.test(row.terminal_id||'')).map(row=>db.prepare('INSERT INTO display_device_media_queue(terminal_id,media_id,position,duration_seconds,fit,start_page,start_at_seconds,playback_mode,pdf_auto_page_seconds,video_end_behavior,return_mode) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(row.terminal_id,row.media_id,Math.max(0,Number(row.position)||0),Math.max(3,Math.min(3600,Number(row.duration_seconds)||12)),row.fit==='cover'?'cover':'contain',Math.max(1,Number(row.start_page)||1),Math.max(0,Number(row.start_at_seconds)||0),['manual','sequence','loop','single-loop','shuffle','stop','restore'].includes(row.playback_mode)?row.playback_mode:'manual',Number.isInteger(Number(row.pdf_auto_page_seconds))&&Number(row.pdf_auto_page_seconds)>=5?Math.min(3600,Number(row.pdf_auto_page_seconds)):null,['next','stop','manual'].includes(row.video_end_behavior)?row.video_end_behavior:'next',['standard','immersive','whiteboard','desktop_clock','countdown','information'].includes(row.return_mode)?row.return_mode:''));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(snapshot.workspace_preferences){const row=snapshot.workspace_preferences;await run(db,'INSERT INTO workspace_preferences(id,quick_tools_json,recent_items_json,search_history_json,course_templates_json,updated_at) VALUES(1,?,?,?,?,?) ON CONFLICT(class_id,id) DO UPDATE SET quick_tools_json=excluded.quick_tools_json,recent_items_json=excluded.recent_items_json,search_history_json=excluded.search_history_json,course_templates_json=excluded.course_templates_json,updated_at=excluded.updated_at',String(row.quick_tools_json||'[]'),'[]',String(row.search_history_json||'[]'),String(row.course_templates_json||'[]'),String(row.updated_at||timestamp()));}
  if(snapshot.whiteboard_state&&typeof snapshot.whiteboard_state.document_json==='string')await run(db,'INSERT INTO whiteboard_state(id,document_json,revision,updated_at) VALUES(1,?,?,?) ON CONFLICT(class_id,id) DO UPDATE SET document_json=excluded.document_json,revision=excluded.revision,updated_at=excluded.updated_at',snapshot.whiteboard_state.document_json,Number(snapshot.whiteboard_state.revision)||0,String(snapshot.whiteboard_state.updated_at||timestamp()));
  if(Array.isArray(snapshot.whiteboard_snapshots)){
    const inserts=snapshot.whiteboard_snapshots.filter(row=>row&&typeof row.title==='string'&&typeof row.document_json==='string').map(row=>db.prepare('INSERT INTO whiteboard_snapshots(id,title,document_json,created_at) VALUES(?,?,?,?)').bind(Number(row.id)||null,row.title.slice(0,120),row.document_json,String(row.created_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.display_config_presets)){
    const inserts=snapshot.display_config_presets.filter(row=>row&&typeof row.name==='string'&&typeof row.settings_json==='string').map(row=>db.prepare('INSERT INTO display_config_presets(id,name,settings_json,created_at,updated_at) VALUES(?,?,?,?,?)').bind(Number(row.id)||null,row.name.slice(0,120),row.settings_json,String(row.created_at||timestamp()),String(row.updated_at||timestamp())));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.display_config_history)){
    const inserts=snapshot.display_config_history.filter(row=>row&&typeof row.actor_sid==='string'&&['settings','preset'].includes(row.action)&&typeof row.from_settings_json==='string'&&typeof row.to_settings_json==='string').map(row=>db.prepare('INSERT INTO display_config_history(id,actor_sid,action,from_settings_json,to_settings_json,is_undone,created_at,target_terminal_id) VALUES(?,?,?,?,?,?,?,?)').bind(Number(row.id)||null,row.actor_sid,row.action,row.from_settings_json,row.to_settings_json,Number(row.is_undone)?1:0,String(row.created_at||timestamp()),row.target_terminal_id||null));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if(Array.isArray(snapshot.display_device_states)){
    const inserts=snapshot.display_device_states.filter(row=>row&&typeof row.terminal_id==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(row.terminal_id)&&typeof row.settings_json==='string')
      .map(row=>db.prepare(`INSERT INTO display_device_states(terminal_id,settings_json,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at)
        SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM class_devices WHERE terminal_id=? AND class_id=? AND status='bound')
        ON CONFLICT(class_id,terminal_id) DO UPDATE SET settings_json=excluded.settings_json,config_revision=excluded.config_revision,
        control_source=excluded.control_source,current_entry_id=excluded.current_entry_id,current_page=excluded.current_page,
        control_revision=excluded.control_revision,updated_at=excluded.updated_at`)
        .bind(row.terminal_id,row.settings_json,Number(row.config_revision)||0,row.control_source==='queue'?'queue':'history',row.current_entry_id==null?null:Number(row.current_entry_id),Math.max(1,Number(row.current_page)||1),Number(row.control_revision)||0,String(row.updated_at||timestamp()),row.terminal_id,String(snapshot.class_info?.class_id||'default')));
    for(let index=0;index<inserts.length;index+=80)await db.batch(inserts.slice(index,index+80));
  }
  if (snapshot.display_state && typeof snapshot.display_state.settings === 'string') {
    const row = snapshot.display_state;
    await run(db, `INSERT INTO display_state(id,settings,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at)
      VALUES(1,?,?,?,?,?,?,?) ON CONFLICT(class_id,id) DO UPDATE SET settings=excluded.settings,config_revision=excluded.config_revision,
      control_source=excluded.control_source,current_entry_id=excluded.current_entry_id,current_page=excluded.current_page,
      control_revision=excluded.control_revision,updated_at=excluded.updated_at`, row.settings, Number(row.config_revision || 0),
    row.control_source === 'queue' ? 'queue' : 'history', row.current_entry_id == null ? null : Number(row.current_entry_id),
    Math.max(1, Number(row.current_page || 1)), Number(row.control_revision || 0), String(row.updated_at || timestamp()));
  }

  await logAction(db, 'backup.restore', null, { entries: entryRows.length, drafts: draftRows.length });
  if (typeof db.resetSequences === 'function') await db.resetSequences();
  return { entries: entryRows.length, drafts: draftRows.length, integrity: 'ok' };
}

async function pruneOrphanedDeviceQueues(rootDb, scopedDb, classId) {
  const [boundRows, queuedRows] = await Promise.all([
    all(rootDb, "SELECT terminal_id FROM class_devices WHERE class_id=? AND status='bound'", classId),
    all(scopedDb, 'SELECT DISTINCT terminal_id FROM display_device_media_queue')
  ]);
  const boundIds = new Set(boundRows.map(row => row.terminal_id));
  const staleIds = queuedRows.map(row => row.terminal_id).filter(terminalId => !boundIds.has(terminalId));
  for (const terminalId of staleIds) await run(scopedDb, 'DELETE FROM display_device_media_queue WHERE terminal_id=?', terminalId);
  return staleIds.length;
}

async function retireDeviceFromClass(scopedDb, terminalId, now, rootDb, classId) {
  if (scopedDb !== rootDb) {
    await run(scopedDb, "UPDATE class_devices SET status='unbound',credential_hash=NULL,updated_at=? WHERE terminal_id=? AND class_id=?", now, terminalId, classId);
  }
  await run(scopedDb, 'DELETE FROM display_device_media_queue WHERE terminal_id=?', terminalId);
}

async function expireStaleDisplayCommands(db) {
  const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await run(db, `UPDATE display_commands SET status='expired',error='终端超过有效时间未确认。'
    WHERE status IN ('pending','received') AND created_at<?`, cutoff);
}

async function importRecords(db, body) {
  const records = normalizeImport(body);
  if (!records.length) error(400, '没有可导入的记录。');
  if (records.length > 10000) error(400, '单次导入不能超过 10000 条记录。');
  const seen = new Set();
  const report = { total: records.length, imported: 0, skipped: 0, conflicts: [], errors: [] };
  for (let index = 0; index < records.length; index++) {
    let value;
    try { value = validateEntry(records[index], true); }
    catch (cause) { report.skipped++; report.errors.push({ record: index, message: cause.message }); continue; }
    if (seen.has(value.date)) {
      report.skipped++; report.conflicts.push({ record: index, date: value.date, reason: '导入文件内日期重复。' }); continue;
    }
    seen.add(value.date);
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) {
      report.skipped++; report.conflicts.push({ record: index, date: value.date, existing_id: duplicate.id, reason: '该日期已有正式知识点。' }); continue;
    }
    try { await addEntry(db, value, 'import', 'import'); report.imported++; }
    catch (cause) {
      report.skipped++;
      if (cause instanceof HttpError && cause.status === 409) report.conflicts.push({ record: index, date: value.date, reason: cause.message });
      else report.errors.push({ record: index, message: cause.message });
    }
  }
  await logAction(db, 'data.import', null, { imported: report.imported, skipped: report.skipped });
  return report;
}

async function routeApi(request, env, url) {
  const rootDb = getDb(env);
  let db = rootDb;
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const adminSecurity = path.startsWith('/api/admin/') ? await readAdminSecuritySettings(rootDb, env) : null;

  if (method === 'GET' && (['/api/display/state','/api/queue','/api/knowledge'].includes(path) || /^\/api\/knowledge\/[^/]+$/.test(path))) {
    db = await displayClassDb(request, rootDb, env);
  }

  const publicMedia = path.match(/^\/api\/media\/(image|video|pdf|word|excel|ppt|text)\/([A-Za-z0-9_-]{20,80})$/);
  if (publicMedia && (method === 'GET' || method === 'HEAD')) {
    const object = await env.BUCKET?.get(`media/${publicMedia[1]}/${publicMedia[2]}`);
    if (!object) error(404, '找不到媒体文件。');
    const type = object.httpMetadata?.contentType || object.customMetadata?.type;
    const kind = publicMedia[1];
    const validType = kind === 'pdf'
      ? type === 'application/pdf'
      : kind === 'word'
        ? (type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || type === 'application/msword' || type === 'application/octet-stream')
        : kind === 'excel'
          ? (type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || type === 'text/csv' || type === 'application/vnd.ms-excel' || type === 'application/octet-stream')
          : kind === 'ppt'
            ? (type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' || type === 'application/vnd.ms-powerpoint' || type === 'application/octet-stream')
            : kind === 'text'
              ? Boolean(type?.startsWith('text/'))
              : Boolean(type?.startsWith(`${kind}/`));
    if (!validType) error(404, '找不到媒体文件。');
    const headers = responseHeaders({ 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes', ...(publicMedia[1] === 'pdf' ? { 'X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':"default-src 'self'; frame-ancestors 'self'; object-src 'self'; sandbox allow-scripts allow-same-origin" } : {}) });
    const range = request.headers.get('Range');
    if (range && method === 'GET') {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) error(416, '媒体范围无效。');
      const size = Number(object.size);
      const suffix = !match[1] && match[2] ? Number(match[2]) : null;
      const start = suffix !== null ? Math.max(0, size - suffix) : Number(match[1] || 0);
      const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (start > end || start >= size) error(416, '媒体范围无效。');
      // Ask the private object store for only the requested bytes. The CVM
      // storage adapter implements this R2-compatible range contract.
      const ranged = await env.BUCKET.get(`media/${publicMedia[1]}/${publicMedia[2]}`, { range: { offset: start, length: end - start + 1 } });
      if (!ranged) error(404, '找不到媒体文件。');
      headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(ranged.body, { status: 206, headers });
    }
    headers.set('Content-Length', String(object.size));
    return new Response(method === 'HEAD' ? null : object.body, { headers });
  }

  const displayClockFontRoute = path.match(/^\/api\/display\/desktop-clock\/fonts\/([A-Za-z0-9_-]{16,80})$/);
  if (displayClockFontRoute && method === 'GET') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const id = displayClockFontRoute[1];
    const font = await first(terminal.db, 'SELECT content_type FROM desktop_clock_fonts WHERE class_id=? AND id=?', terminal.binding.class_id, id);
    if (!font || !env.BUCKET) error(404, '找不到自定义时钟字体。');
    const object = await env.BUCKET.get(`desktop-clock-fonts/${id}`);
    if (!object) error(404, '字体文件暂时不可访问。');
    return new Response(object.body, { headers: responseHeaders({
      'Content-Type': font.content_type,
      'Cache-Control': 'private, max-age=86400, immutable',
      'Content-Length': String(object.size)
    }) });
  }

  const displayClockWallpaperRoute = path.match(/^\/api\/display\/desktop-clock\/wallpapers\/([A-Za-z0-9_-]{20,80})$/);
  if (displayClockWallpaperRoute && (method === 'GET' || method === 'HEAD')) {
    const previewClassId = request.headers.get('X-ClassNote-Preview-Class') || '';
    const context = previewClassId
      ? { binding: { class_id: previewClassId }, db: await displayClassDb(request, rootDb, env), terminalId: await previewTerminalForClass(request, rootDb, previewClassId) }
      : (() => null)();
    const terminal = context || await resolveDisplayTerminal(request, rootDb);
    const id = displayClockWallpaperRoute[1];
    let registered = await first(terminal.db, 'SELECT id FROM desktop_clock_wallpapers WHERE class_id=? AND id=?', terminal.binding.class_id, id);
    let asset = registered ? await first(terminal.db, "SELECT id,content_type,bytes FROM media_assets WHERE id=? AND kind='image'", id) : null;
    if (!asset) {
      // Keep an already configured wallpaper working after this additive
      // migration, while refusing arbitrary images from the general library.
      const [candidate, state, classWallpaper, deviceWallpaper] = await Promise.all([
        first(terminal.db, "SELECT id,filename,content_type,bytes FROM media_assets WHERE id=? AND kind='image'", id),
        readDeviceDisplayState(terminal.db, terminal.terminalId),
        first(rootDb, 'SELECT wallpaper_id FROM class_wallpapers WHERE class_id=?', terminal.binding.class_id),
        terminal.terminalId ? first(rootDb, 'SELECT wallpaper_id FROM device_wallpaper_overrides WHERE terminal_id=? AND class_id=?', terminal.terminalId, terminal.binding.class_id) : Promise.resolve(null)
      ]);
      const reference = `custom:${id}`;
      const selected = classWallpaper?.wallpaper_id === reference || deviceWallpaper?.wallpaper_id === reference || (state.settings.desktop_clock_layouts || []).some(layout => layout.wallpaper?.id === reference || (layout.wallpaper?.carousel || []).includes(reference));
      if (candidate && selected) {
        registered = { id };
        asset = candidate;
      }
    }
    if (!asset || !env.BUCKET) error(404, '找不到该班级的时钟壁纸。');
    const object = await env.BUCKET.get(`media/image/${id}`);
    if (!object) error(404, '时钟壁纸文件暂时不可访问。');
    return new Response(method === 'HEAD' ? null : object.body, { headers: responseHeaders({
      'Content-Type': asset.content_type || object.httpMetadata?.contentType || 'image/jpeg',
      'Content-Length': String(object.size || asset.bytes),
      'Cache-Control': 'private, max-age=86400, immutable'
    }) });
  }

  if (path === '/api/display/pairing-code' && method === 'POST') {
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) error(403, '终端配对请求来源无效。');
    const body = await readJson(request);
    if (typeof body.terminal_id !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.terminal_id)) error(400, '大屏终端标识无效。');
    if (typeof body.terminal_token !== 'string' || !/^[A-Za-z0-9_-]{40,64}$/.test(body.terminal_token)) error(400, '大屏终端凭证无效。');
    const binding = await first(rootDb, 'SELECT class_id,status FROM class_devices WHERE terminal_id=?', body.terminal_id);
    if (binding?.status === 'bound') return json({ paired: true, class_id: binding.class_id }, 200, '该大屏已经绑定班级。', { 'Cache-Control': 'no-store' });
    const name = typeof body.terminal_name === 'string' ? body.terminal_name.trim().slice(0, 80) || '教室大屏' : '教室大屏';
    const now = timestamp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const activeCodes = Number((await first(rootDb, "SELECT COUNT(*) AS count FROM device_pairing_codes WHERE consumed_at IS NULL AND terminal_id<>'' AND expires_at>?", now))?.count || 0);
    if (activeCodes >= 100) error(429, '当前待配对终端过多，请稍后再试。');
    const pairingId = randomHex(4);
    let secret = '';
    let codeHash = '';
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const random = new Uint32Array(1);
      crypto.getRandomValues(random);
      // Rejection sampling avoids modulo bias and preserves leading zeroes.
      if (random[0] >= 4294000000) continue;
      secret = String(random[0] % 1000000).padStart(6, '0');
      codeHash = await sha256Hex(secret);
      const collision = await first(rootDb, 'SELECT pairing_id FROM device_pairing_codes WHERE code_hash=? AND consumed_at IS NULL AND expires_at>? LIMIT 1', codeHash, now);
      if (!collision) break;
      secret = '';
    }
    if (!secret) error(503, '暂时无法生成唯一配对码，请稍后重试。');
    await run(rootDb, "DELETE FROM device_pairing_codes WHERE terminal_id=? AND consumed_at IS NULL", body.terminal_id);
    await run(rootDb, `INSERT INTO device_pairing_codes(code_hash,pairing_id,terminal_id,terminal_name,expires_at,attempts,consumed_at,created_at,class_id,credential_hash)
      VALUES(?,?,?,?,?,0,NULL,?,NULL,?)`, codeHash, pairingId, body.terminal_id, name, expiresAt, now, await sha256Hex(body.terminal_token));
    return json({ paired: false, code: secret, expires_at: expiresAt }, 201, '请在管理端输入该一次性配对码。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/pairing-status' && method === 'POST') {
    const body = await readJson(request);
    if (typeof body.terminal_id !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.terminal_id) || typeof body.code !== 'string') error(400, '配对状态请求无效。');
    const normalizedCode = body.code.trim().toUpperCase();
    const legacyMatch = normalizedCode.match(/^([A-F0-9]{8})-([A-F0-9]{16})$/);
    const codeHash = /^\d{6}$/.test(normalizedCode) ? await sha256Hex(normalizedCode) : legacyMatch ? await sha256Hex(legacyMatch[2]) : '';
    if (!codeHash) return json({ paired: false }, 200, '配对尚未确认。', { 'Cache-Control': 'no-store' });
    const row = legacyMatch
      ? await first(rootDb, 'SELECT code_hash,class_id,expires_at,consumed_at FROM device_pairing_codes WHERE pairing_id=? AND terminal_id=?', legacyMatch[1], body.terminal_id)
      : await first(rootDb, 'SELECT code_hash,class_id,expires_at,consumed_at FROM device_pairing_codes WHERE code_hash=? AND terminal_id=? ORDER BY created_at DESC LIMIT 1', codeHash, body.terminal_id);
    if (!row) return json({ paired: false }, 200, '配对尚未确认。', { 'Cache-Control': 'no-store' });
    if (!safeEqual(row.code_hash, codeHash)) return json({ paired: false }, 200, '配对尚未确认。', { 'Cache-Control': 'no-store' });
    if (row.consumed_at && row.class_id) return json({ paired: true, class_id: row.class_id, paired_at: row.consumed_at }, 200, '终端已完成配对。', { 'Cache-Control': 'no-store' });
    if (Date.parse(row.expires_at) <= Date.now()) return json({ paired: false, expired: true }, 200, '配对码已过期。', { 'Cache-Control': 'no-store' });
    return json({ paired: false, expires_at: row.expires_at }, 200, '等待管理端确认。', { 'Cache-Control': 'no-store' });
  }

  if ((path === '/api/display/students' && method === 'GET') || (path === '/api/display/roll-call' && method === 'POST')) {
    await resolveDisplayTerminal(request, rootDb);
    error(404, '此版本不提供学生名单或随机抽选功能；已有历史数据仍保留。');
  }

  if (path === '/api/display/whiteboard/ownership' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    if (typeof body.active !== 'boolean') error(400, '白板占用状态无效。');
    const displayState = await readDeviceDisplayState(terminal.db, terminal.terminalId);
    if (body.active && !displayState.settings.local_controls_enabled) error(403, '大屏本地课堂操作已由管理端锁定。');
    const row = await first(terminal.db, "SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", terminal.terminalId);
    if (!row) error(409, '终端尚未完成首次心跳，暂时无法更新白板占用状态。');
    const interaction = parseStoredJson(row.interaction_state_json, {});
    const remoteExpiry = Date.parse(interaction.whiteboard_remote_expires_at || '');
    const remoteActive = typeof interaction.whiteboard_remote_session_id === 'string'
      && interaction.whiteboard_remote_session_id.length >= 12 && Number.isFinite(remoteExpiry) && remoteExpiry > Date.now();
    if (body.active && remoteActive) error(409, '管理端正在远程使用白板；请先结束远程会话。');
    interaction.whiteboard_local_active = body.active;
    interaction.whiteboard_state = body.active ? 'LOCAL_ACTIVE' : remoteActive ? 'REMOTE_ACTIVE' : 'IDLE';
    if (body.active) {
      interaction.whiteboard_remote_session_id = '';
      interaction.whiteboard_remote_expires_at = '';
    }
    await run(terminal.db, 'UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?', JSON.stringify(interaction), terminal.terminalId);
    return json({ state: interaction.whiteboard_state, local_active: body.active, remote_active: !body.active && remoteActive }, 200, '白板占用状态已更新。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/whiteboard' && ['GET','POST'].includes(method)) {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const state = await first(terminal.db, 'SELECT document_json,revision,updated_at FROM whiteboard_state WHERE id=1');
    const document = normalizeWhiteboardDocument(parseStoredJson(state?.document_json, { strokes: [], redo: [] }));
    if (method === 'GET') return json({ document, revision: Number(state?.revision || 0), updated_at: state?.updated_at || null }, 200, '白板已同步。', { 'Cache-Control': 'no-store' });
    error(403, '大屏本地白板只保存在本机；远程白板笔迹仅允许管理端单向推送。');
  }

  if (path === '/api/display/local-control' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const state = await readDeviceDisplayState(terminal.db, terminal.terminalId);
    const body = await readJson(request);
    const canExitWhiteboard = body.action === 'mode' && body.mode !== 'whiteboard' && state.settings.mode === 'whiteboard';
    // A local control lock prevents entering new tools, but must never trap the
    // teacher inside an already-open whiteboard.
    const isMediaCompletion = body.action === 'media_complete';
    if (!state.settings.local_controls_enabled && !canExitWhiteboard && !isMediaCompletion) error(403, '大屏本地课堂操作已由管理端锁定。');
    let settings;
    if (body.action === 'mode' && ['standard','immersive','whiteboard','desktop_clock','countdown','information','media'].includes(body.mode)) {
      settings = validateDisplaySettings({ ...state.settings, mode: body.mode, black_screen: false, frozen: false }, state.settings);
    } else if (body.action === 'setting') {
      const allowed = new Set(['library_visible','auto_play','auto_page_turn','loop_playback','black_screen','frozen']);
      if (!allowed.has(body.key) || typeof body.value !== 'boolean') error(400, '该本地展示设置无效。');
      settings = validateDisplaySettings({ ...state.settings, [body.key]: body.value }, state.settings);
    } else if (isMediaCompletion) {
      if (state.settings.mode !== 'media') error(409, '大屏已经离开媒体展示，未更改当前模式。');
      const current = await first(terminal.db,'SELECT media_id,playback_mode,return_mode FROM display_device_media_queue WHERE terminal_id=? ORDER BY position LIMIT 1',terminal.terminalId);
      if (!current || current.playback_mode !== 'restore' || (body.media_id && body.media_id !== current.media_id)) error(409, '当前播放任务不需要恢复展示模式。');
      const returnMode = ['standard','immersive','whiteboard','desktop_clock','countdown','information'].includes(current.return_mode) ? current.return_mode : 'standard';
      settings = validateDisplaySettings({ ...state.settings, mode:returnMode, auto_play:false, black_screen:false, frozen:false }, state.settings);
    } else if (body.action === 'timer') {
      const action = body.timer_action;
      if (!['start','pause','resume','reset','end'].includes(action)) error(400, '课堂计时操作无效。');
      const nowMs = Date.now();
      const timerType = body.timer_type === 'countup' ? 'countup' : 'countdown';
      const duration = Number(body.duration_seconds ?? state.settings.countdown_duration_seconds ?? 2700);
      if (!Number.isSafeInteger(duration) || duration < 30 || duration > 86400) error(400, '计时时长须为 30 秒至 24 小时。');
      const title = body.title === undefined ? state.settings.timer_title || state.settings.countdown_title : String(body.title).slice(0,120);
      const current = state.settings;
      const remaining = current.countdown_status === 'running' && current.countdown_end_at
        ? Math.max(0, Math.ceil((Date.parse(current.countdown_end_at) - nowMs) / 1000))
        : Math.max(0, Number(current.countdown_remaining_seconds) || duration);
      const displayMode = ['floating','fullscreen'].includes(body.display_mode) ? body.display_mode : current.timer_display_mode || 'fullscreen';
      const elapsed = current.timer_status === 'running' && Number.isFinite(Date.parse(current.timer_started_at || ''))
        ? Math.max(0, Math.ceil((Number(current.timer_elapsed_seconds)||0)+(nowMs-Date.parse(current.timer_started_at))/1000))
        : Math.max(0,Number(current.timer_elapsed_seconds)||0);
      settings = { ...current, timer_type:timerType, timer_display_mode:displayMode, countdown_mode:'duration', timer_title:title, countdown_title:title, countdown_duration_seconds:duration };
      if(action==='start'){
        if(displayMode==='fullscreen'){
          if(current.mode!=='countdown')settings.timer_previous_mode=current.mode;
          settings.mode='countdown';
        }else if(current.mode==='countdown'&&current.timer_display_mode==='fullscreen')settings.mode=current.timer_previous_mode||'standard';
      }
      if (timerType === 'countup') {
        if(action==='start'){settings.timer_status='running';settings.countdown_status='running';settings.timer_started_at=new Date(nowMs).toISOString();settings.timer_elapsed_seconds=0;settings.countdown_remaining_seconds=0;settings.countdown_end_at='';}
        else if(action==='pause'){if(current.timer_status!=='running')error(409,'当前计时没有运行。');settings.timer_status='paused';settings.countdown_status='paused';settings.timer_elapsed_seconds=elapsed;settings.timer_started_at='';settings.countdown_remaining_seconds=elapsed;settings.countdown_end_at='';}
        else if(action==='resume'){if(current.timer_status!=='paused')error(409,'当前计时无法继续。');settings.timer_status='running';settings.countdown_status='running';settings.timer_started_at=new Date(nowMs).toISOString();settings.timer_elapsed_seconds=elapsed;settings.countdown_end_at='';}
        else {settings.timer_status=action==='end'?'finished':'idle';settings.countdown_status=action==='end'?'finished':'idle';settings.timer_elapsed_seconds=action==='end'?elapsed:0;settings.timer_started_at='';settings.countdown_end_at='';settings.countdown_remaining_seconds=action==='end'?elapsed:0;if(current.mode==='countdown'&&current.timer_display_mode==='fullscreen')settings.mode=current.timer_previous_mode||'standard';}
      } else if (action === 'start') { settings.timer_status='running'; settings.countdown_status='running'; settings.timer_started_at=''; settings.countdown_remaining_seconds=duration; settings.countdown_end_at=new Date(nowMs+duration*1000).toISOString(); }
      else if (action === 'pause') { if(current.timer_status!=='running') error(409,'当前计时没有运行。'); settings.timer_status='paused'; settings.countdown_status='paused'; settings.countdown_remaining_seconds=remaining; settings.countdown_end_at=''; }
      else if (action === 'resume') { if(current.timer_status!=='paused'||remaining<=0) error(409,'当前计时无法继续。'); settings.timer_status='running'; settings.countdown_status='running'; settings.countdown_remaining_seconds=remaining; settings.countdown_end_at=new Date(nowMs+remaining*1000).toISOString(); }
      else { settings.timer_status=action==='end'?'finished':'idle'; settings.countdown_status=action==='end'?'finished':'idle'; settings.timer_started_at=''; settings.countdown_end_at=''; settings.countdown_remaining_seconds=action==='end'?0:duration;if(action==='end'&&current.mode==='countdown'&&current.timer_display_mode==='fullscreen')settings.mode=current.timer_previous_mode||'standard'; }
      settings = validateDisplaySettings(settings, current);
    } else error(400, '该大屏本地操作不受支持。');
    const command = await saveDisplaySettingsCommand(terminal.db, state, settings, body.action === 'timer' ? 'countdown' : 'settings', terminal.terminalId);
    await logAction(terminal.db, body.action==='timer'?'display.local.timer':'display.local.mode', terminal.terminalId, { mode: settings.mode, timer_status:settings.timer_status, command_id: command.command_id });
    return json({ command, mode: settings.mode, settings }, 202, '本地操作已发送，等待大屏应用确认。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/diagnostics' && method === 'GET') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const started = Date.now();
    let database = { status: 'error', latency_ms: null };
    try { await first(terminal.db, 'SELECT 1 AS healthy'); database = { status: 'normal', latency_ms: Date.now() - started }; } catch {}
    const media = await first(terminal.db, 'SELECT COUNT(*) AS count,COALESCE(SUM(bytes),0) AS bytes FROM media_assets WHERE deleted_at IS NULL');
    return json({
      checked_at: timestamp(),
      service: { status: 'normal', uptime_seconds: typeof env.UPTIME_SECONDS === 'function' ? Number(env.UPTIME_SECONDS()) : null, platform: env.RUNTIME_PLATFORM || '' },
      database,
      media: { count: Number(media?.count || 0), bytes: Number(media?.bytes || 0) },
      terminal: { terminal_id: terminal.terminalId },
      unavailable: ['服务器 CPU 与内存仅向管理员诊断页提供；终端无权读取。', '数据库原始日志不向终端提供。']
    }, 200, '终端诊断信息已读取。', { 'Cache-Control':'no-store' });
  }

  if (path === '/api/display/config-snapshot' && method === 'GET') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const row = await first(terminal.db, 'SELECT config_json FROM display_os_configs WHERE scope_key=?', `snapshot-target:${terminal.terminalId}`);
    if (!row) return json({ pending: null }, 200, '当前没有待应用的配置快照。', { 'Cache-Control':'no-store' });
    const record = parseStoredJson(row.config_json, {});
    const snapshotRow = await first(terminal.db, 'SELECT config_json FROM display_os_configs WHERE scope_key=?', `snapshot:${record.snapshot_id}`);
    if (!snapshotRow) return json({ pending: null }, 200, '配置快照已被删除。', { 'Cache-Control':'no-store' });
    const snapshot = parseStoredJson(snapshotRow.config_json, {});
    return json({ pending: { id: record.snapshot_id, name: snapshot.name || record.name || '配置快照', assigned_at: record.assigned_at || '', assigned_by: record.assigned_by || '', payload: snapshot.payload || null } }, 200, '配置快照已读取。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/display/config-snapshot/ack' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    const snapshotId = typeof body.snapshot_id === 'string' && /^snap_[A-Za-z0-9_-]{8,80}$/.test(body.snapshot_id) ? body.snapshot_id : '';
    if (!snapshotId) error(400, '快照标识无效。');
    if (!['applied','failed'].includes(body.status)) error(400, '快照应用状态无效。');
    const detail = String(body.detail || '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,300);
    const row = await first(terminal.db, 'SELECT config_json FROM display_os_configs WHERE scope_key=?', `snapshot-target:${terminal.terminalId}`);
    if (!row || parseStoredJson(row.config_json, {}).snapshot_id !== snapshotId) error(409, '该快照已不是当前终端的待应用目标。');
    if (body.status === 'applied') await run(terminal.db, 'DELETE FROM display_os_configs WHERE scope_key=?', `snapshot-target:${terminal.terminalId}`);
    await logAction(terminal.db, `display-os.snapshot.${body.status}`, snapshotId, { terminal_id: terminal.terminalId, detail });
    return json({ snapshot_id: snapshotId, status: body.status }, 200, '快照应用结果已记录。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/display/config-snapshot/upload' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    const payload = validateDisplaySnapshotPayload(body.payload);
    const serialized = JSON.stringify(payload);
    if (new TextEncoder().encode(serialized).byteLength > DISPLAY_SNAPSHOT_MAX_BYTES) error(413, '配置快照超过 256 KB 限制。');
    const snapshotId = `snap_${randomToken(12)}`;
    const name = automationText(body.name, 48) || '终端配置快照';
    const created = timestamp();
    await run(terminal.db, `INSERT INTO display_os_configs(scope_key,schema_version,revision,config_json,updated_at) VALUES(?,1,1,?,?)`,
      `snapshot:${snapshotId}`, JSON.stringify({ name, payload, created_by: 'terminal', created_at: created, source_terminal_id: terminal.terminalId }), created);
    await logAction(terminal.db, 'display-os.snapshot.upload', snapshotId, { name, scenes: payload.scenes.length, rules: payload.automation.rules.length, terminal_id: terminal.terminalId });
    return json({ id: snapshotId, name, created_at: created, scenes: payload.scenes.length, rules: payload.automation.rules.length }, 201, '终端配置已保存为服务端快照。');
  }

  if (path === '/api/display/automation' && (method === 'GET' || method === 'PUT')) {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    if (method === 'GET') return json(await readDisplayAutomation(terminal.db, terminal.terminalId), 200, '终端自动化规则已读取。', { 'Cache-Control':'no-store' });
    const body = await readJson(request);
    const saved = await saveDisplayAutomation(terminal.db, terminal.terminalId, body);
    return json(saved, 200, '自动化规则已保存到服务端。', { 'Cache-Control':'no-store' });
  }

  if (path === '/api/display/automation/preview' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    const row = await first(terminal.db, "SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", terminal.terminalId);
    const rule = normalizeDisplayAutomationRule(body.rule || {});
    return json(displayAutomationPreview(rule, row || { terminal_id: terminal.terminalId, terminal_name: '教室大屏', last_seen: '', interaction_state_json: '{}' }), 200, '自动化预览已生成；未写入执行记录。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/display/automation/cancel' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    const executionId = typeof body.execution_id === 'string' && /^auto_[A-Za-z0-9_-]{20,80}$/.test(body.execution_id) ? body.execution_id : '';
    if (!executionId) error(400, '执行记录标识无效。');
    const row = await first(terminal.db, 'SELECT status FROM display_os_automation_runs WHERE execution_id=? AND terminal_id=?', executionId, terminal.terminalId);
    if (!row) error(404, '找不到该执行记录。');
    if (!['pending','received'].includes(row.status)) error(409, '该执行已经结束，不能取消。', { status: row.status });
    const now = timestamp();
    await run(terminal.db, "UPDATE display_os_automation_runs SET status='cancelled',detail='教师在本终端取消了该次自动化执行。',finished_at=? WHERE execution_id=? AND terminal_id=? AND status IN ('pending','received')", now, executionId, terminal.terminalId);
    await logAction(terminal.db, 'display-os.automation.cancel', executionId, { terminal_id: terminal.terminalId });
    return json({ execution_id: executionId, status: 'cancelled', finished_at: now }, 200, '自动化执行已取消。');
  }

  if (path === '/api/display/automation/ack' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request, rootDb);
    const body = await readJson(request);
    const executionId = typeof body.execution_id === 'string' && /^auto_[A-Za-z0-9_-]{20,80}$/.test(body.execution_id) ? body.execution_id : '';
    if (!executionId || !['applied','failed'].includes(body.status)) error(400, '自动化执行回执无效。');
    const runRow = await first(terminal.db, 'SELECT status,expires_at FROM display_os_automation_runs WHERE execution_id=? AND terminal_id=?', executionId, terminal.terminalId);
    if (!runRow) error(404, '找不到本终端的自动化执行记录。');
    if (runRow.status === body.status) return json({ execution_id:executionId, status:runRow.status, replayed:true }, 200, '重复回执已安全确认。');
    if (!['pending','received'].includes(runRow.status)) error(409, '自动化执行记录已经结束，不能覆盖原状态。', { status:runRow.status });
    const now = timestamp();
    if (Date.parse(runRow.expires_at) <= Date.now()) {
      await run(terminal.db, "UPDATE display_os_automation_runs SET status='expired',detail='触发已过期，未在有效期内执行。',finished_at=? WHERE execution_id=? AND terminal_id=?", now, executionId, terminal.terminalId);
      error(409, '自动化执行已超过有效时间。');
    }
    const results = Array.isArray(body.results) ? body.results.slice(0, 8).map(item => ({
      type: DISPLAY_AUTOMATION_RESULT_TYPES.has(item?.type) ? item.type : 'unknown',
      ok: item?.ok === true,
      detail: String(item?.detail || '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,160)
    })) : [];
    const failedResults = results.filter(item => !item.ok);
    const status = body.status === 'failed' || failedResults.length ? 'failed' : 'applied';
    const summary = results.length
      ? results.map(item => `${item.type}:${item.ok ? '成功' : `失败${item.detail ? `（${item.detail}）` : ''}`}`).join('；')
      : '';
    const detail = (String(body.detail || '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim() || summary || (status === 'applied' ? '终端已完成全部动作。' : '终端报告执行失败。')).slice(0,400);
    await run(terminal.db, 'UPDATE display_os_automation_runs SET status=?,detail=?,finished_at=? WHERE execution_id=? AND terminal_id=? AND status IN (\'pending\',\'received\')', status, detail, now, executionId, terminal.terminalId);
    await logAction(terminal.db, `display-os.automation.${status}`, executionId, { terminal_id:terminal.terminalId, detail, results:results.length });
    return json({ execution_id:executionId, status, finished_at:now, results }, 200, '自动化执行结果已记录。', { 'Cache-Control':'no-store' });
  }

  if (path === '/api/display/state' && method === 'GET') {
    const terminalId = request.headers.get('X-ClassNote-Terminal') || '';
    const previewClassId = request.headers.get('X-ClassNote-Preview-Class') || '';
    const displayTerminalId = previewClassId
      ? await previewTerminalForClass(request, rootDb, previewClassId)
      : /^[A-Za-z0-9_-]{16,80}$/.test(terminalId) ? terminalId : null;
    let state = projectExpiredCountdown(await applyCurrentDisplayPlan(db, displayTerminalId ? await readDeviceDisplayState(db, displayTerminalId) : await readDisplayState(db), displayTerminalId, { persist: false }));
    let local;
    try { local = localCalendarParts(new Date(), state.settings.time_zone || 'Asia/Shanghai'); }
    catch { local = localCalendarParts(new Date(), 'UTC'); }
    const terminalBinding = displayTerminalId ? await first(rootDb, "SELECT class_id,status FROM class_devices WHERE terminal_id=? AND status='bound'", displayTerminalId) : null;
    const wallpaperClassId = previewClassId || terminalBinding?.class_id || 'default';
    const requestedWhiteboardRevisionRaw = new URL(request.url).searchParams.get('whiteboard_revision');
    const requestedWhiteboardRevision = requestedWhiteboardRevisionRaw === null ? Number.NaN : Number(requestedWhiteboardRevisionRaw);
    const [announcement, courses, weekCourses, tasks, layout, whiteboardMeta, classWallpaper, deviceWallpaper, classInfo, displayTerminal] = await Promise.all([
      activeAnnouncements(db, { limit: 12 }),
      coursesForDate(db, local.date, local.weekday),
      all(db,'SELECT id,weekday,title,start_time,end_time,notes FROM class_schedule ORDER BY weekday,start_time,id'),
      all(db, "SELECT t.id,t.title,t.content,t.due_date,t.subject_id,COALESCE(s.name,'') AS subject FROM learning_tasks t LEFT JOIN knowledge_subjects s ON s.class_id=t.class_id AND s.id=t.subject_id WHERE t.status='open' AND t.show_on_display=1 AND t.archived_at='' AND t.deleted_at='' ORDER BY t.pinned DESC,CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,CASE WHEN t.due_date='' THEN 1 ELSE 0 END,t.due_date,t.id LIMIT 12"),
      informationLayout(db),
      first(db, 'SELECT revision,updated_at FROM whiteboard_state WHERE id=1'),
      first(rootDb, 'SELECT wallpaper_id,settings_json,updated_at FROM class_wallpapers WHERE class_id=?', wallpaperClassId),
      terminalBinding ? first(rootDb, 'SELECT wallpaper_id,settings_json,updated_at FROM device_wallpaper_overrides WHERE terminal_id=? AND class_id=?', displayTerminalId, wallpaperClassId) : Promise.resolve(null),
      first(rootDb, 'SELECT class_id,name FROM classes WHERE class_id=?', wallpaperClassId),
      displayTerminalId ? first(db, "SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'", displayTerminalId) : Promise.resolve(null)
    ]);
    const [displayOsConfig, displaySystem] = await Promise.all([
      readDisplayOSConfig(db, displayTerminalId),
      readDisplayOSSystem(db, displayTerminalId)
    ]);
    let mediaQueue = displayTerminalId ? await all(db, `SELECT q.id,q.media_id,q.position,q.duration_seconds,q.fit,q.start_page,q.start_at_seconds,q.playback_mode,q.pdf_auto_page_seconds,q.video_end_behavior,q.return_mode,a.kind,a.filename,a.content_type,a.bytes
      FROM display_device_media_queue q JOIN media_assets a ON a.id=q.media_id
      WHERE q.terminal_id=? AND a.deleted_at IS NULL ORDER BY q.position`, displayTerminalId) : [];
    if (!mediaQueue.length) mediaQueue = await all(db, `SELECT q.id,q.media_id,q.position,q.duration_seconds,q.fit,1 AS start_page,0 AS start_at_seconds,q.playback_mode,q.pdf_auto_page_seconds,q.video_end_behavior,'' AS return_mode,a.kind,a.filename,a.content_type,a.bytes
      FROM display_media_queue q JOIN media_assets a ON a.id=q.media_id WHERE a.deleted_at IS NULL ORDER BY q.position`);
    state.announcements = announcement;
    state.announcement = announcement[0] || null;
    state.courses = courses;
    state.week_courses = weekCourses;
    state.tasks = tasks;
    state.class_info = classInfo ? { class_id: classInfo.class_id, name: classInfo.name } : null;
    const resolvedLayout = state.settings.information_layout_config || layout;
    state.information_layout = resolvedLayout ? { ...resolvedLayout, widgets: resolvedLayout.widgets } : null;
    state.weather = await activeWeatherForLayout(resolvedLayout);
    const whiteboardOwnership = readWhiteboardOwnership(displayTerminal);
    const includeRemoteWhiteboard = (state.settings.mode === 'whiteboard' || whiteboardOwnership.remote_active)
      && (!Number.isSafeInteger(requestedWhiteboardRevision) || requestedWhiteboardRevision !== Number(whiteboardMeta?.revision || 0));
    const whiteboardDocumentRow = includeRemoteWhiteboard
      ? await first(db, 'SELECT document_json FROM whiteboard_state WHERE id=1')
      : null;
    state.whiteboard = {
      ...(whiteboardDocumentRow ? { document: normalizeWhiteboardDocument(parseStoredJson(whiteboardDocumentRow.document_json, { strokes: [], redo: [] })) } : {}),
      revision: Number(whiteboardMeta?.revision || 0), updated_at: whiteboardMeta?.updated_at || null,
      ownership: whiteboardOwnership.state, local_active: whiteboardOwnership.local_active, remote_active: whiteboardOwnership.remote_active
    };
    state.media_queue = mediaQueue.map(item => ({ ...item, url: `/api/media/${item.kind}/${item.media_id}` }));
    state.media_playback_mode = mediaQueue[0]?.playback_mode || 'manual';
    const selectedWallpaper = deviceWallpaper || classWallpaper;
    const activeClockLayout = state.settings.desktop_clock_layouts?.find(item => item.id === state.settings.desktop_clock_active_layout_id);
    const layoutWallpaperId = activeClockLayout?.wallpaper?.id || '';
    const legacyWallpaperId = selectedWallpaper?.wallpaper_id || '';
    const activeWallpaperId = /^custom:[A-Za-z0-9_-]{20,80}$/.test(layoutWallpaperId) ? layoutWallpaperId : /^custom:[A-Za-z0-9_-]{20,80}$/.test(legacyWallpaperId) ? legacyWallpaperId : '';
    state.wallpaper = {
      wallpaper_id: activeWallpaperId,
      settings: activeClockLayout?.wallpaper || parseStoredJson(selectedWallpaper?.settings_json, {}),
      updated_at: selectedWallpaper?.updated_at || null,
      is_device_override: Boolean(deviceWallpaper)
    };
    state.local_date = local.date;
    state.display_os = displayOsConfig;
    state.display_system = displaySystem;
    if (displayTerminalId && !previewClassId && displaySystem.active_system === 'display-os' && displaySystem.desired_system === 'display-os') {
      const automation = await evaluateDisplayAutomation(db, displayTerminalId);
      state.display_os_automation = await dispatchDisplayAutomation(db, displayTerminalId, automation);
    }
    return json(state, 200, '大屏状态已同步。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/screen-frame' && method === 'POST') {
    const terminal = await resolveDisplayTerminal(request,rootDb);
    if (!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/jpeg')) error(415,'终端画面必须是 JPEG 图像。');
    const contentLengthHeader = request.headers.get('Content-Length');
    const declaredBytes = contentLengthHeader === null ? Number.NaN : Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && (declaredBytes < 4 || declaredBytes > 400_000)) error(413,'终端画面超过 400 KB 限制。');
    const width = Number(request.headers.get('X-ClassNote-Frame-Width'));
    const height = Number(request.headers.get('X-ClassNote-Frame-Height'));
    if (!Number.isInteger(width)||width<1||width>1920||!Number.isInteger(height)||height<1||height>1080) error(400,'终端画面分辨率无效。');
    if (!env.BUCKET) error(503,'对象存储未配置，终端画面上传不可用。');
    const system = await readDisplayOSSystem(terminal.db,terminal.terminalId);
    if (system.active_system!=='display-os') error(409,'只有当前运行 Display OS 的终端可以上传预览画面。');
    const interaction = await first(terminal.db,"SELECT last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen'",terminal.terminalId);
    const lastSeen = Date.parse(interaction?.last_seen||'');
    if (!Number.isFinite(lastSeen)||Date.now()-lastSeen>30_000) error(409,'终端心跳已过期，请重新连接后再分享画面。');
    const report = parseStoredJson(interaction?.interaction_state_json,{});
    const runtime = displayOSRuntimeFromInteraction(report);
    if (!runtime?.capabilities.includes('screen.capture')||report.screen_capture_active!==true) error(403,'尚未通过终端本地用户授权屏幕预览。');
    const previous = await first(terminal.db,'SELECT object_key,captured_at FROM display_os_screen_frames WHERE terminal_id=?',terminal.terminalId);
    if (previous?.captured_at&&Date.now()-Date.parse(previous.captured_at)<1_400) error(429,'屏幕预览帧上传过于频繁，请降低采样频率。');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength<4||bytes.byteLength>400_000) error(413,'终端画面必须在 4 字节至 400 KB 之间。');
    if (bytes[0]!==0xff||bytes[1]!==0xd8||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9) error(415,'终端画面不是有效的 JPEG 文件。');
    const capturedAt = timestamp();
    const objectKey = `display-os/screen-frames/${encodeURIComponent(terminal.binding.class_id)}/${encodeURIComponent(terminal.terminalId)}/${Date.now()}-${randomToken(6)}.jpg`;
    try {
      const sessionId = String(request.headers.get('X-ClassNote-Session-Id') || '').slice(0, 64);
      const frameId = Math.max(0, Number.parseInt(request.headers.get('X-ClassNote-Frame-Id') || '0', 10) || 0);
      const routeId = String(request.headers.get('X-ClassNote-Route-Id') || report.active_app || 'home').slice(0, 64);
      const configVersion = Math.max(0, Number.parseInt(request.headers.get('X-ClassNote-Config-Version') || String(system.applied_config_revision || 0), 10) || 0);
      const commandId = String(request.headers.get('X-ClassNote-Command-Id') || '').slice(0, 80);
      const captureType = String(request.headers.get('X-ClassNote-Capture-Type') || 'screen-capture').slice(0, 32);
      await env.BUCKET.put(objectKey,bytes,{httpMetadata:{contentType:'image/jpeg',cacheControl:'no-store'},customMetadata:{class_id:terminal.binding.class_id,terminal_id:terminal.terminalId,captured_at:capturedAt,session_id:sessionId,frame_id:String(frameId),os_type:system.active_system,route_id:routeId,config_version:String(configVersion),command_id:commandId,capture_type:captureType,protocol_version:'2'}});
      await run(terminal.db,`INSERT INTO display_os_screen_frames(terminal_id,object_key,width,height,byte_count,captured_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(class_id,terminal_id) DO UPDATE SET object_key=excluded.object_key,width=excluded.width,height=excluded.height,byte_count=excluded.byte_count,captured_at=excluded.captured_at`,
        terminal.terminalId,objectKey,width,height,bytes.byteLength,capturedAt);
    } catch (cause) {
      try { await env.BUCKET.delete(objectKey); } catch {}
      throw cause;
    }
    if (previous?.object_key&&previous.object_key!==objectKey) try { await env.BUCKET.delete(previous.object_key); } catch {}
    return json({terminal_id:terminal.terminalId,width,height,byte_count:bytes.byteLength,captured_at:capturedAt},201,'真实终端画面已接收。',{'Cache-Control':'no-store'});
  }


  // --- Classroom Suite v5 Public / Display Endpoints ---
  async function ensureClassroomSuiteSchema(targetDb) {
    await targetDb.batch([
      targetDb.prepare("CREATE TABLE IF NOT EXISTS exam_sessions (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, title text NOT NULL, subject text NOT NULL DEFAULT '', start_time text NOT NULL DEFAULT '', end_time text NOT NULL DEFAULT '', reminder_minutes integer NOT NULL DEFAULT 15, discipline_note text NOT NULL DEFAULT '请保持考场安静，独立作答，禁止交头接耳。', lock_screen integer NOT NULL DEFAULT 1, status text NOT NULL DEFAULT 'scheduled', created_at text NOT NULL, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS duty_groups (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, group_name text NOT NULL, members_json text NOT NULL DEFAULT '[]', sort_order integer NOT NULL DEFAULT 0, is_active integer NOT NULL DEFAULT 0, active_date text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '', updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS class_countdowns (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, title text NOT NULL, target_date text NOT NULL, color text NOT NULL DEFAULT '#0a84ff', pinned integer NOT NULL DEFAULT 0, created_at text NOT NULL, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS group_points (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, name text NOT NULL, score integer NOT NULL DEFAULT 0, color text NOT NULL DEFAULT '#30d158', updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS quick_upload_tokens (token text PRIMARY KEY NOT NULL, terminal_id text NOT NULL DEFAULT '', expires_at text NOT NULL, require_approval integer NOT NULL DEFAULT 0, max_uploads integer NOT NULL DEFAULT 10, upload_count integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'active', created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS quick_uploads (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, token text NOT NULL, media_id text NOT NULL, filename text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'approved', send_to_whiteboard integer NOT NULL DEFAULT 0, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS temp_interruptions (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, type text NOT NULL DEFAULT 'notice', title text NOT NULL, content text NOT NULL DEFAULT '', duration_seconds integer NOT NULL DEFAULT 180, started_at text NOT NULL, ends_at text NOT NULL, auto_restore integer NOT NULL DEFAULT 1, previous_app text NOT NULL DEFAULT '', previous_mode text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'active', created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS device_fleet_meta (terminal_id text PRIMARY KEY NOT NULL, tags_json text NOT NULL DEFAULT '[]', health_json text NOT NULL DEFAULT '{}', updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS temp_transfer_items (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, token text NOT NULL DEFAULT '', item_type text NOT NULL DEFAULT 'text', title text NOT NULL DEFAULT '', text_content text NOT NULL DEFAULT '', media_id text NOT NULL DEFAULT '', content_type text NOT NULL DEFAULT '', bytes integer NOT NULL DEFAULT 0, sender_role text NOT NULL DEFAULT 'mobile', sender_label text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'approved', send_to_whiteboard integer NOT NULL DEFAULT 0, promoted_media_id text NOT NULL DEFAULT '', expires_at text NOT NULL DEFAULT '', created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS temp_transfer_config (id integer PRIMARY KEY NOT NULL DEFAULT 1, require_approval integer NOT NULL DEFAULT 0, retention_hours integer NOT NULL DEFAULT 24, active_present_item_id integer DEFAULT NULL, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS homework_items (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, subject text NOT NULL DEFAULT '通用', content text NOT NULL, due_label text NOT NULL DEFAULT '明早交', completed integer NOT NULL DEFAULT 0, pinned integer NOT NULL DEFAULT 0, created_at text NOT NULL, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS daily_quotes (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, category text NOT NULL DEFAULT '每日一言', content text NOT NULL, author_or_answer text NOT NULL DEFAULT '', created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS marquee_notices (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, text text NOT NULL, level text NOT NULL DEFAULT 'info', active integer NOT NULL DEFAULT 1, speed_seconds integer NOT NULL DEFAULT 28, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS qr_share_cards (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, title text NOT NULL, content text NOT NULL, active integer NOT NULL DEFAULT 0, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS photo_wall_items (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, media_id text NOT NULL, caption text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0, active integer NOT NULL DEFAULT 1, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS scene_automations (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, name text NOT NULL, trigger_time text NOT NULL, days_json text NOT NULL DEFAULT '[1,2,3,4,5]', action_type text NOT NULL DEFAULT 'class_board', payload_json text NOT NULL DEFAULT '{}', enabled integer NOT NULL DEFAULT 1, created_at text NOT NULL, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS share_bundles (code text PRIMARY KEY NOT NULL, title text NOT NULL DEFAULT '课堂学习资料包', item_ids_json text NOT NULL DEFAULT '[]', expires_at text NOT NULL, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS terminal_snapshots (terminal_id text PRIMARY KEY NOT NULL, system_id text NOT NULL DEFAULT 'display-os', mode text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '', summary_json text NOT NULL DEFAULT '{}', preview_data_url text NOT NULL DEFAULT '', captured_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS remote_display_commands (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, command_type text NOT NULL, payload_json text NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'pending', created_at text NOT NULL, acked_at text NOT NULL DEFAULT '')"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS classroom_runtime_prefs (id integer PRIMARY KEY NOT NULL DEFAULT 1, week_parity text NOT NULL DEFAULT 'auto', watchdog_reload_hour integer NOT NULL DEFAULT 3, marquee_enabled integer NOT NULL DEFAULT 1, daily_quote_enabled integer NOT NULL DEFAULT 1, photo_wall_idle_minutes integer NOT NULL DEFAULT 10, updated_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS transfer_lobby_sessions (code text PRIMARY KEY NOT NULL, token text NOT NULL, terminal_id text NOT NULL DEFAULT '', terminal_name text NOT NULL DEFAULT '', class_name text NOT NULL DEFAULT '', active integer NOT NULL DEFAULT 1, expires_at text NOT NULL, last_seen_at text NOT NULL, created_at text NOT NULL)"),
      targetDb.prepare("CREATE TABLE IF NOT EXISTS transfer_code_attempts (ip_key text PRIMARY KEY NOT NULL, fail_count integer NOT NULL DEFAULT 0, window_start text NOT NULL)")
    ]);
  }

  async function readRuntimePrefs(targetDb) {
    const row = await first(targetDb, 'SELECT * FROM classroom_runtime_prefs WHERE id=1');
    if (row) {
      return {
        week_parity: ['auto', 'odd', 'even'].includes(row.week_parity) ? row.week_parity : 'auto',
        watchdog_reload_hour: Math.max(-1, Math.min(23, Number(row.watchdog_reload_hour ?? 3))),
        marquee_enabled: Boolean(Number(row.marquee_enabled ?? 1)),
        daily_quote_enabled: Boolean(Number(row.daily_quote_enabled ?? 1)),
        photo_wall_idle_minutes: Math.max(0, Math.min(120, Number(row.photo_wall_idle_minutes ?? 10))),
        updated_at: row.updated_at || ''
      };
    }
    const nowIso = timestamp();
    await run(targetDb, "INSERT OR IGNORE INTO classroom_runtime_prefs(id,week_parity,watchdog_reload_hour,marquee_enabled,daily_quote_enabled,photo_wall_idle_minutes,updated_at) VALUES(1,'auto',3,1,1,10,?)", nowIso);
    return { week_parity: 'auto', watchdog_reload_hour: 3, marquee_enabled: true, daily_quote_enabled: true, photo_wall_idle_minutes: 10, updated_at: nowIso };
  }

  async function readTransferConfig(targetDb) {
    const row = await first(targetDb, 'SELECT * FROM temp_transfer_config WHERE id=1');
    if (row) {
      return {
        require_approval: Boolean(Number(row.require_approval)),
        retention_hours: Math.max(1, Math.min(168, Number(row.retention_hours || 24))),
        active_present_item_id: row.active_present_item_id == null ? null : Number(row.active_present_item_id),
        updated_at: row.updated_at || ''
      };
    }
    const nowIso = timestamp();
    await run(targetDb, 'INSERT OR IGNORE INTO temp_transfer_config(id,require_approval,retention_hours,active_present_item_id,updated_at) VALUES(1,0,24,NULL,?)', nowIso);
    return { require_approval: false, retention_hours: 24, active_present_item_id: null, updated_at: nowIso };
  }

  function shapeTransferItem(row) {
    if (!row) return null;
    const itemType = String(row.item_type || 'text');
    const mediaId = String(row.media_id || '');
    const mediaKind = ['image', 'video', 'pdf', 'word', 'excel', 'ppt', 'text'].includes(itemType) ? itemType : 'image';
    return {
      id: Number(row.id),
      item_type: itemType,
      title: String(row.title || ''),
      text_content: String(row.text_content || ''),
      media_id: mediaId,
      file_url: mediaId ? `/api/media/${mediaKind}/${encodeURIComponent(mediaId)}` : '',
      content_type: String(row.content_type || ''),
      bytes: Number(row.bytes || 0),
      sender_role: String(row.sender_role || 'mobile'),
      sender_label: String(row.sender_label || (row.sender_role === 'admin' ? '电脑管理端' : '手机扫码')),
      status: String(row.status || 'approved'),
      send_to_whiteboard: Boolean(Number(row.send_to_whiteboard)),
      promoted_media_id: String(row.promoted_media_id || ''),
      expires_at: String(row.expires_at || ''),
      created_at: String(row.created_at || '')
    };
  }

  function inferTransferKind(mime, filename) {
    const lowerMime = String(mime || '').toLowerCase().split(';')[0].trim();
    const lowerName = String(filename || '').toLowerCase();
    if (lowerMime.startsWith('image/') || /.(png|jpe?g|webp|gif)$/i.test(lowerName)) {
      const m = lowerMime.startsWith('image/') ? lowerMime : (lowerName.endsWith('.png') ? 'image/png' : lowerName.endsWith('.webp') ? 'image/webp' : lowerName.endsWith('.gif') ? 'image/gif' : 'image/jpeg');
      return { itemType: 'image', mime: m, maxBytes: 15 * 1024 * 1024 };
    }
    if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      return { itemType: 'pdf', mime: 'application/pdf', maxBytes: 50 * 1024 * 1024 };
    }
    if (lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || lowerName.endsWith('.docx')) {
      return { itemType: 'word', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', maxBytes: 30 * 1024 * 1024 };
    }
    if (lowerMime === 'application/msword' || lowerName.endsWith('.doc')) {
      return { itemType: 'word', mime: 'application/msword', maxBytes: 30 * 1024 * 1024 };
    }
    if (lowerMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || lowerName.endsWith('.xlsx')) {
      return { itemType: 'excel', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', maxBytes: 30 * 1024 * 1024 };
    }
    if (lowerMime === 'text/csv' || lowerName.endsWith('.csv')) {
      return { itemType: 'excel', mime: 'text/csv', maxBytes: 15 * 1024 * 1024 };
    }
    if (lowerMime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' || lowerName.endsWith('.pptx')) {
      return { itemType: 'ppt', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', maxBytes: 50 * 1024 * 1024 };
    }
    if (lowerMime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(lowerName)) {
      const m = lowerMime.startsWith('video/') ? lowerMime : (lowerName.endsWith('.webm') ? 'video/webm' : lowerName.endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
      return { itemType: 'video', mime: m, maxBytes: 100 * 1024 * 1024 };
    }
    if (lowerMime.startsWith('text/') || /.(txt|md|csv|json)$/i.test(lowerName)) {
      return { itemType: 'text', mime: lowerMime.startsWith('text/') ? lowerMime : 'text/plain; charset=utf-8', maxBytes: 5 * 1024 * 1024 };
    }
    return null;
  }

  async function pruneExpiredTransferItems(targetDb) {
    const nowIso = timestamp();
    await run(targetDb, "DELETE FROM temp_transfer_items WHERE promoted_media_id='' AND expires_at<>'' AND expires_at<=?", nowIso);
  }

  async function ingestTransferPayload(req, targetDb, { token = '', senderRole = 'mobile', senderLabel = '手机扫码', requireApproval = false, retentionHours = 24 }) {
    const contentType = (req.headers.get('Content-Type') || '').toLowerCase();
    const nowIso = timestamp();
    const expiresAt = new Date(Date.now() + Math.max(1, Math.min(168, Number(retentionHours || 24))) * 3600 * 1000).toISOString();
    const status = (senderRole === 'admin' || !requireApproval) ? 'approved' : 'pending';

    if (contentType.includes('application/json')) {
      const body = await readJson(req);
      const textContent = String(body.text_content ?? body.text ?? '').trim().slice(0, 12000);
      if (!textContent) error(400, '请输入要发送的文字内容。');
      const title = String(body.title || textContent.split(/\r?\n/)[0] || '文本消息').trim().slice(0, 120);
      const ins = await run(
        targetDb,
        'INSERT INTO temp_transfer_items(token,item_type,title,text_content,media_id,content_type,bytes,sender_role,sender_label,status,send_to_whiteboard,promoted_media_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        token, 'text', title, textContent, '', 'text/plain', new TextEncoder().encode(textContent).byteLength, senderRole, senderLabel, status, 0, '', expiresAt, nowIso
      );
      const row = await first(targetDb, 'SELECT * FROM temp_transfer_items WHERE id=?', ins.meta.last_row_id);
      return shapeTransferItem(row);
    }

    let bytes = null;
    let filename = '';
    let declaredMime = contentType.split(';')[0].trim();
    let sendToWhiteboard = req.headers.get('X-Send-To-Whiteboard') === '1';

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') {
        const textVal = String(form.get('text_content') || form.get('text') || '').trim().slice(0, 12000);
        if (!textVal) error(400, '请选择文件或输入文字内容。');
        const title = String(form.get('title') || textVal.split(/\r?\n/)[0] || '文本消息').trim().slice(0, 120);
        const ins = await run(
          targetDb,
          'INSERT INTO temp_transfer_items(token,item_type,title,text_content,media_id,content_type,bytes,sender_role,sender_label,status,send_to_whiteboard,promoted_media_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          token, 'text', title, textVal, '', 'text/plain', new TextEncoder().encode(textVal).byteLength, senderRole, senderLabel, status, 0, '', expiresAt, nowIso
        );
        const row = await first(targetDb, 'SELECT * FROM temp_transfer_items WHERE id=?', ins.meta.last_row_id);
        return shapeTransferItem(row);
      }
      filename = String(file.name || '课堂文件').slice(0, 160);
      declaredMime = String(file.type || '').toLowerCase();
      bytes = new Uint8Array(await file.arrayBuffer());
      sendToWhiteboard = String(form.get('send_to_whiteboard') || '') === '1';
    } else {
      const hdrName = req.headers.get('X-Filename');
      if (hdrName) {
        try { filename = decodeURIComponent(hdrName).slice(0, 160); } catch { filename = hdrName.slice(0, 160); }
      }
      bytes = new Uint8Array(await req.arrayBuffer());
    }

    const detected = inferTransferKind(declaredMime, filename);
    if (!detected) error(415, '仅支持图片、PDF、Word (.docx/.doc)、视频或纯文本文件。');
    if (!bytes || !bytes.byteLength || bytes.byteLength > detected.maxBytes) {
      error(400, `文件大小超出限制（最大 ${Math.round(detected.maxBytes / (1024 * 1024))}MB）。`);
    }
    const safeName = (filename || `课堂文件.${detected.itemType === 'word' ? 'docx' : detected.itemType}`).replace(/[\r\n"\\]/g, '').slice(0, 160);
    let extractedText = '';
    if (detected.itemType === 'text') {
      try { extractedText = new TextDecoder('utf-8').decode(bytes).slice(0, 12000); } catch {}
    }
    const mediaId = randomToken(24);
    if (env.BUCKET) {
      await env.BUCKET.put(`media/${detected.itemType}/${mediaId}`, bytes, {
        httpMetadata: { contentType: detected.mime },
        customMetadata: { filename: safeName, type: detected.mime, temporary: '1' }
      });
    }
    const ins = await run(
      targetDb,
      'INSERT INTO temp_transfer_items(token,item_type,title,text_content,media_id,content_type,bytes,sender_role,sender_label,status,send_to_whiteboard,promoted_media_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      token, detected.itemType, safeName, extractedText, mediaId, detected.mime, bytes.byteLength, senderRole, senderLabel, status, sendToWhiteboard ? 1 : 0, '', expiresAt, nowIso
    );
    const row = await first(targetDb, 'SELECT * FROM temp_transfer_items WHERE id=?', ins.meta.last_row_id);
    return shapeTransferItem(row);
  }

  if (path === '/api/display/classroom-suite' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const nowIso = timestamp();
    // Auto-expire finished temporary interruptions
    await run(db, "UPDATE temp_interruptions SET status='ended' WHERE status='active' AND ends_at<=?", nowIso);
    await pruneExpiredTransferItems(db);
    const [exams, dutyRows, countdowns, points, activeInterrupt, recentUploads, transferCfg, transferRows, homeworkRows, quoteRows, marqueeRows, activeQrCard, photoRows, automationRows, runtimePrefs, pendingRemote] = await Promise.all([
      all(db, "SELECT * FROM exam_sessions ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, start_time ASC, id DESC LIMIT 20"),
      all(db, 'SELECT * FROM duty_groups ORDER BY sort_order ASC, id ASC'),
      all(db, 'SELECT * FROM class_countdowns ORDER BY pinned DESC, target_date ASC, id ASC'),
      all(db, 'SELECT * FROM group_points ORDER BY score DESC, id ASC'),
      first(db, "SELECT * FROM temp_interruptions WHERE status='active' ORDER BY id DESC LIMIT 1"),
      all(db, "SELECT q.*, m.filename AS media_filename FROM quick_uploads q LEFT JOIN media_assets m ON m.id=q.media_id WHERE q.status='approved' ORDER BY q.id DESC LIMIT 12"),
      readTransferConfig(db),
      all(db, "SELECT * FROM temp_transfer_items WHERE status='approved' ORDER BY id DESC LIMIT 24"),
      all(db, 'SELECT * FROM homework_items ORDER BY pinned DESC, completed ASC, id DESC LIMIT 30'),
      all(db, 'SELECT * FROM daily_quotes ORDER BY id ASC LIMIT 60'),
      all(db, 'SELECT * FROM marquee_notices WHERE active=1 ORDER BY id DESC LIMIT 12'),
      first(db, 'SELECT * FROM qr_share_cards WHERE active=1 ORDER BY id DESC LIMIT 1'),
      all(db, 'SELECT * FROM photo_wall_items WHERE active=1 ORDER BY sort_order ASC, id DESC LIMIT 30'),
      all(db, 'SELECT * FROM scene_automations WHERE enabled=1 ORDER BY trigger_time ASC, id ASC'),
      readRuntimePrefs(db),
      all(db, "SELECT * FROM remote_display_commands WHERE status='pending' ORDER BY id ASC LIMIT 10")
    ]);
    const dayIndex = Math.floor(Date.now() / 86400000);
    const todayQuote = quoteRows.length ? quoteRows[dayIndex % quoteRows.length] : null;
    const shapedTransferItems = transferRows.map(shapeTransferItem);
    const activeTransferItem = transferCfg.active_present_item_id
      ? shapedTransferItems.find(it => it.id === transferCfg.active_present_item_id) || null
      : null;
    const shapedDuty = dutyRows.map(r => ({
      id: Number(r.id),
      group_name: r.group_name,
      members: parseStoredJson(r.members_json, []),
      sort_order: Number(r.sort_order || 0),
      is_active: Boolean(Number(r.is_active)),
      active_date: r.active_date || '',
      note: r.note || '',
      updated_at: r.updated_at
    }));
    const activeDuty = shapedDuty.find(d => d.is_active) || shapedDuty[0] || null;
    const activeExam = exams.find(e => e.status === 'active') || null;
    return json({
      active_exam: activeExam ? { ...activeExam, id: Number(activeExam.id), lock_screen: Boolean(Number(activeExam.lock_screen)) } : null,
      upcoming_exams: exams.filter(e => e.status === 'scheduled').map(e => ({ ...e, id: Number(e.id), lock_screen: Boolean(Number(e.lock_screen)) })),
      duty_groups: shapedDuty,
      active_duty: activeDuty,
      countdowns: countdowns.map(c => ({ ...c, id: Number(c.id), pinned: Boolean(Number(c.pinned)) })),
      group_points: points.map(p => ({ ...p, id: Number(p.id), score: Number(p.score || 0) })),
      active_interruption: activeInterrupt ? { ...activeInterrupt, id: Number(activeInterrupt.id), auto_restore: Boolean(Number(activeInterrupt.auto_restore)) } : null,
      recent_quick_uploads: recentUploads.map(u => ({
        id: Number(u.id),
        media_id: u.media_id,
        filename: u.filename || u.media_filename || '课堂传图',
        image_url: `/api/media/image/${encodeURIComponent(u.media_id)}`,
        send_to_whiteboard: Boolean(Number(u.send_to_whiteboard)),
        created_at: u.created_at
      })),
      transfer_items: shapedTransferItems,
      active_transfer_item: activeTransferItem,
      transfer_config: transferCfg,
      homework: homeworkRows.map(h => ({ ...h, id: Number(h.id), completed: Boolean(Number(h.completed)), pinned: Boolean(Number(h.pinned)) })),
      daily_quote: todayQuote ? { ...todayQuote, id: Number(todayQuote.id) } : null,
      marquees: marqueeRows.map(m => ({ ...m, id: Number(m.id), active: Boolean(Number(m.active)), speed_seconds: Number(m.speed_seconds || 28) })),
      active_qr_card: activeQrCard ? { ...activeQrCard, id: Number(activeQrCard.id), active: true } : null,
      photo_wall: photoRows.map(p => ({ ...p, id: Number(p.id), image_url: `/api/media/image/${encodeURIComponent(p.media_id)}` })),
      automations: automationRows.map(a => ({ ...a, id: Number(a.id), days: parseStoredJson(a.days_json, [1,2,3,4,5]), payload: parseStoredJson(a.payload_json, {}), enabled: Boolean(Number(a.enabled)) })),
      runtime_prefs: runtimePrefs,
      pending_remote_commands: pendingRemote.map(c => ({ id: Number(c.id), command_type: c.command_type, payload: parseStoredJson(c.payload_json, {}), created_at: c.created_at })),
      server_time: nowIso
    }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/remote/ack' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const cmdId = validId(body.id);
    if (cmdId) {
      await run(db, "UPDATE remote_display_commands SET status='applied', acked_at=? WHERE id=?", timestamp(), cmdId);
    }
    return json({ acked: true, id: cmdId }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/snapshot' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const terminalId = String(body.terminal_id || 'classroom-main').slice(0, 80);
    const systemId = String(body.system_id || 'display-os').slice(0, 32);
    const mode = String(body.mode || '').slice(0, 60);
    const title = String(body.title || '').slice(0, 140);
    const summaryJson = JSON.stringify(body.summary || {}).slice(0, 4000);
    const previewDataUrl = typeof body.preview_data_url === 'string' && body.preview_data_url.startsWith('data:image/')
      ? body.preview_data_url.slice(0, 220000) : '';
    const nowIso = timestamp();
    await run(db, 'INSERT INTO terminal_snapshots(terminal_id,system_id,mode,title,summary_json,preview_data_url,captured_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(terminal_id) DO UPDATE SET system_id=excluded.system_id, mode=excluded.mode, title=excluded.title, summary_json=excluded.summary_json, preview_data_url=excluded.preview_data_url, captured_at=excluded.captured_at',
      terminalId, systemId, mode, title, summaryJson, previewDataUrl, nowIso);
    return json({ terminal_id: terminalId, captured_at: nowIso }, 200, '快照已上报。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/whiteboard/save-snapshot' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const dataUrl = String(body.data_url || '');
    const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!m) error(400, '请提供有效的图片数据。');
    const mime = m[1];
    const rawBin = atob(m[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(rawBin.length);
    for (let i = 0; i < rawBin.length; i++) bytes[i] = rawBin.charCodeAt(i);
    if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) error(400, '板书图片大小超出限制。');
    const filename = String(body.filename || `课堂板书_${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`).slice(0, 140);
    const mediaId = randomToken(24);
    const nowIso = timestamp();
    if (env.BUCKET) {
      await env.BUCKET.put(`media/image/${mediaId}`, bytes, { httpMetadata: { contentType: mime }, customMetadata: { filename, type: mime } });
    }
    await run(db, 'INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at,deleted_at) VALUES(?,?,?,?,?,?,NULL)',
      mediaId, 'image', filename, mime, bytes.byteLength, nowIso);
    const cfg = await readTransferConfig(db);
    const expiresAt = new Date(Date.now() + cfg.retention_hours * 3600 * 1000).toISOString();
    const ins = await run(db, 'INSERT INTO temp_transfer_items(token,item_type,title,text_content,media_id,content_type,bytes,sender_role,sender_label,status,send_to_whiteboard,promoted_media_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      'display', 'image', filename, '', mediaId, mime, bytes.byteLength, 'admin', '大屏板书', 'approved', 0, mediaId, expiresAt, nowIso);
    return json(shapeTransferItem(await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', ins.meta.last_row_id)), 201, '板书已保存至媒体库与文件传输助手！');
  }

  if (path === '/api/display/transfer/present/close' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    await readTransferConfig(db);
    await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
    return json({ closed: true }, 200, '已关闭大屏投屏预览。', { 'Cache-Control': 'no-store' });
  }

  async function allocateTransferPairCode(targetDb, { token, terminalId = '', terminalName = '', className = '', expiresAt }) {
    const nowIso = timestamp();
    await run(targetDb, 'DELETE FROM transfer_lobby_sessions WHERE expires_at<=?', nowIso);
    const codeExpiresAt = new Date(Math.min(Date.parse(expiresAt) || (Date.now() + 15 * 60 * 1000), Date.now() + 15 * 60 * 1000)).toISOString();
    const buf = new Uint32Array(1);
    for (let attempt = 0; attempt < 24; attempt++) {
      crypto.getRandomValues(buf);
      const code = String(buf[0] % 10000).padStart(4, '0');
      const existing = await first(targetDb, 'SELECT code FROM transfer_lobby_sessions WHERE code=?', code);
      if (!existing) {
        await run(targetDb,
          'INSERT INTO transfer_lobby_sessions(code,token,terminal_id,terminal_name,class_name,active,expires_at,last_seen_at,created_at) VALUES(?,?,?,?,?,1,?,?,?)',
          code, token, terminalId, terminalName, className, codeExpiresAt, nowIso, nowIso);
        return { pair_code: code, code_expires_at: codeExpiresAt };
      }
    }
    const fallbackCode = String(Date.now() % 10000).padStart(4, '0');
    await run(targetDb,
      'INSERT OR REPLACE INTO transfer_lobby_sessions(code,token,terminal_id,terminal_name,class_name,active,expires_at,last_seen_at,created_at) VALUES(?,?,?,?,?,1,?,?,?)',
      fallbackCode, token, terminalId, terminalName, className, codeExpiresAt, nowIso, nowIso);
    return { pair_code: fallbackCode, code_expires_at: codeExpiresAt };
  }

  if (path === '/api/display/quick-upload/token' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const cfg = await readTransferConfig(db);
    const token = randomToken().slice(0, 24);
    const ttlMinutes = Math.max(5, Math.min(1440, Number(body.ttl_minutes || 120)));
    const nowIso = timestamp();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    const requireApproval = body.require_approval === undefined ? (cfg.require_approval ? 1 : 0) : (body.require_approval ? 1 : 0);
    const terminalId = typeof body.terminal_id === 'string' ? body.terminal_id.slice(0, 80) : '';
    const terminalName = typeof body.terminal_name === 'string' ? body.terminal_name.trim().slice(0, 60) : '';
    const className = typeof body.class_name === 'string' ? body.class_name.trim().slice(0, 60) : '';
    await run(db, 'INSERT INTO quick_upload_tokens(token,terminal_id,expires_at,require_approval,max_uploads,upload_count,status,created_at) VALUES(?,?,?,?,?,?,?,?)',
      token, terminalId, expiresAt, requireApproval, 200, 0, 'active', nowIso);
    const { pair_code, code_expires_at } = await allocateTransferPairCode(db, {
      token, terminalId, terminalName, className, expiresAt
    });
    const origin = new URL(request.url).origin;
    return json({
      token,
      pair_code,
      code_expires_at,
      upload_url: `${origin}/upload?token=${encodeURIComponent(token)}`,
      expires_at: expiresAt,
      require_approval: Boolean(requireApproval)
    }, 201, '扫码与连接码传输通道已生成。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/display/transfer/lobby' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const active = body.active !== false;
    const token = typeof body.token === 'string' ? body.token.trim().slice(0, 64) : '';
    const pairCode = typeof body.pair_code === 'string' ? body.pair_code.trim().slice(0, 8) : '';
    const terminalName = typeof body.terminal_name === 'string' ? body.terminal_name.trim().slice(0, 60) : '';
    const className = typeof body.class_name === 'string' ? body.class_name.trim().slice(0, 60) : '';
    const nowIso = timestamp();
    if (pairCode && /^\d{4}$/.test(pairCode)) {
      await run(db,
        "UPDATE transfer_lobby_sessions SET active=?, last_seen_at=?, terminal_name=CASE WHEN ?<>'' THEN ? ELSE terminal_name END, class_name=CASE WHEN ?<>'' THEN ? ELSE class_name END WHERE code=?",
        active ? 1 : 0, nowIso, terminalName, terminalName, className, className, pairCode);
    } else if (token) {
      await run(db,
        "UPDATE transfer_lobby_sessions SET active=?, last_seen_at=?, terminal_name=CASE WHEN ?<>'' THEN ? ELSE terminal_name END, class_name=CASE WHEN ?<>'' THEN ? ELSE class_name END WHERE token=?",
        active ? 1 : 0, nowIso, terminalName, terminalName, className, className, token);
    }
    return json({ active, updated_at: nowIso }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/public/transfer/resolve-code' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const code = String(body.code || '').replace(/\s+/g, '');
    if (!/^\d{4}$/.test(code)) error(400, '请输入 4 位纯数字连接码。');
    const ipKey = (request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local').split(',')[0].trim().slice(0, 64);
    const nowMs = Date.now();
    const nowIso = timestamp();
    const attemptRow = await first(db, 'SELECT * FROM transfer_code_attempts WHERE ip_key=?', ipKey);
    const windowMs = 5 * 60 * 1000;
    const withinWindow = attemptRow && attemptRow.window_start && (nowMs - Date.parse(attemptRow.window_start)) < windowMs;
    if (withinWindow && Number(attemptRow.fail_count || 0) >= 8) {
      error(429, '连接码输错次数过多，请 5 分钟后再试或直接扫码连接。');
    }
    const lobby = await first(db, 'SELECT * FROM transfer_lobby_sessions WHERE code=? AND expires_at>?', code, nowIso);
    const tok = lobby ? await first(db, "SELECT * FROM quick_upload_tokens WHERE token=? AND status='active' AND expires_at>?", lobby.token, nowIso) : null;
    if (!lobby || !tok) {
      const nextCount = withinWindow ? Number(attemptRow.fail_count || 0) + 1 : 1;
      const nextWindow = withinWindow ? attemptRow.window_start : nowIso;
      await run(db, 'INSERT OR REPLACE INTO transfer_code_attempts(ip_key,fail_count,window_start) VALUES(?,?,?)', ipKey, nextCount, nextWindow);
      error(404, '连接码无效或已过期，请核对大屏上的 4 位数字码。');
    }
    await run(db, 'DELETE FROM transfer_code_attempts WHERE ip_key=?', ipKey);
    const origin = new URL(request.url).origin;
    return json({
      token: tok.token,
      pair_code: lobby.code,
      upload_url: `${origin}/upload?token=${encodeURIComponent(tok.token)}`,
      terminal_name: lobby.terminal_name || '',
      class_name: lobby.class_name || '',
      expires_at: tok.expires_at
    }, 200, '连接码验证成功。', { 'Cache-Control': 'no-store' });
  }

  // Public WeChat-style File Transfer Assistant APIs (scoped by QR token)
  // Public Student/Parent Lesson Share Bundle viewer
  const publicShareBundle = path.match(/^\/api\/public\/share\/([A-Za-z0-9_-]{8,48})$/);
  if (publicShareBundle && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const bundle = await first(db, 'SELECT * FROM share_bundles WHERE code=?', publicShareBundle[1]);
    if (!bundle || (bundle.expires_at && Date.parse(bundle.expires_at) <= Date.now())) {
      error(410, '该课堂资料分享链接已过期或不存在。');
    }
    const ids = parseStoredJson(bundle.item_ids_json, []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    let items = [];
    if (ids.length) {
      const ph = ids.map(() => '?').join(',');
      const rows = await all(db, `SELECT * FROM temp_transfer_items WHERE id IN (${ph}) ORDER BY id ASC`, ...ids);
      items = rows.map(shapeTransferItem);
    }
    return json({ code: bundle.code, title: bundle.title, expires_at: bundle.expires_at, created_at: bundle.created_at, items }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }

  const publicTransferRoute = path.match(/^\/api\/public\/transfer\/([A-Za-z0-9_-]{12,64})(?:\/(items|send|remote|present\/close)|\/items\/(\d+)(?:\/(present))?)?$/);
  if (publicTransferRoute) {
    await ensureClassroomSuiteSchema(db);
    const tokenStr = publicTransferRoute[1];
    const subAction = publicTransferRoute[2] || '';
    const itemId = publicTransferRoute[3] ? validId(publicTransferRoute[3]) : null;
    const itemAction = publicTransferRoute[4] || '';
    const tok = await first(db, 'SELECT * FROM quick_upload_tokens WHERE token=?', tokenStr);
    if (!tok || tok.status !== 'active' || Date.parse(tok.expires_at) <= Date.now()) {
      error(410, '传输通道二维码已过期或失效，请在大屏或管理端重新扫码。');
    }
    const cfg = await readTransferConfig(db);
    if (method === 'GET' && (!subAction || subAction === 'items') && !itemId) {
      await pruneExpiredTransferItems(db);
      const [rows, clsInfo] = await Promise.all([
        all(db, 'SELECT * FROM temp_transfer_items ORDER BY id ASC LIMIT 80'),
        first(rootDb, 'SELECT name FROM classes LIMIT 1').catch(() => null)
      ]);
      return json({
        valid: true,
        class_name: clsInfo?.name || 'ClassNote 课堂',
        expires_at: tok.expires_at,
        require_approval: cfg.require_approval,
        retention_hours: cfg.retention_hours,
        active_present_item_id: cfg.active_present_item_id,
        items: rows.map(shapeTransferItem)
      }, 200, 'ok', { 'Cache-Control': 'no-store' });
    }
    if (method === 'POST' && subAction === 'send') {
      if (Number(tok.upload_count || 0) >= Number(tok.max_uploads || 200)) {
        error(429, '该临时传输通道已达到发送上限，请重新扫码。');
      }
      const item = await ingestTransferPayload(request, db, {
        token: tok.token,
        senderRole: 'mobile',
        senderLabel: '手机扫码',
        requireApproval: cfg.require_approval,
        retentionHours: cfg.retention_hours
      });
      await run(db, 'UPDATE quick_upload_tokens SET upload_count=upload_count+1 WHERE token=?', tok.token);
      return json(item, 201, item.status === 'pending' ? '已发送，等待管理端确认上屏。' : '已发送到课堂文件传输助手！');
    }
    if (method === 'POST' && itemId && itemAction === 'present') {
      const target = await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', itemId);
      if (!target) error(404, '找不到该临时文件。');
      if (target.status !== 'approved') error(403, '该文件尚未通过管理端审核，暂无法直接投屏。');
      await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=?, updated_at=? WHERE id=1', itemId, timestamp());
      return json({ active_present_item_id: itemId, item: shapeTransferItem(target) }, 200, '已在大屏全屏打开展示！');
    }
    if (method === 'POST' && subAction === 'present/close') {
      await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
      return json({ active_present_item_id: null }, 200, '已关闭大屏展示。');
    }
    if (method === 'POST' && subAction === 'remote') {
      const body = await readJson(request).catch(() => ({}));
      const cmdType = String(body.command_type || '').trim();
      const allowed = ['next_page', 'prev_page', 'scroll_down', 'scroll_up', 'toggle_touch_lock', 'close_present', 'mini_timer', 'open_board', 'open_homework', 'open_photo_wall', 'split_whiteboard'];
      if (!allowed.includes(cmdType)) error(400, '不支持的遥控指令类型。');
      const nowIso = timestamp();
      const ins = await run(db, 'INSERT INTO remote_display_commands(command_type,payload_json,status,created_at,acked_at) VALUES(?,?,?,?,?)',
        cmdType, JSON.stringify(body.payload || {}), 'pending', nowIso, '');
      return json({ id: Number(ins.meta.last_row_id), command_type: cmdType, status: 'pending' }, 201, '遥控指令已发送到教室大屏！');
    }
    if (method === 'DELETE' && itemId && !itemAction) {
      await run(db, 'DELETE FROM temp_transfer_items WHERE id=?', itemId);
      if (cfg.active_present_item_id === itemId) {
        await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
      }
      return json({ id: itemId }, 200, '已撤回该条传输记录。');
    }
  }

  const publicQuickUploadMatch = path.match(/^\/api\/public\/quick-upload\/([A-Za-z0-9_-]{12,64})$/);
  if (publicQuickUploadMatch && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const tok = await first(db, 'SELECT * FROM quick_upload_tokens WHERE token=?', publicQuickUploadMatch[1]);
    if (!tok || tok.status !== 'active' || Date.parse(tok.expires_at) <= Date.now()) {
      error(410, '传图二维码已过期或失效，请在大屏重新生成。');
    }
    return json({
      valid: true,
      expires_at: tok.expires_at,
      require_approval: Boolean(Number(tok.require_approval)),
      remaining: Math.max(0, Number(tok.max_uploads || 10) - Number(tok.upload_count || 0))
    }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }

  if (publicQuickUploadMatch && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const tok = await first(db, 'SELECT * FROM quick_upload_tokens WHERE token=?', publicQuickUploadMatch[1]);
    if (!tok || tok.status !== 'active' || Date.parse(tok.expires_at) <= Date.now()) {
      error(410, '传图二维码已过期或失效，请在大屏重新生成。');
    }
    if (Number(tok.upload_count || 0) >= Number(tok.max_uploads || 10)) {
      error(429, '该二维码已达到上传次数上限。');
    }
    const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
    let bytes;
    let mime = 'image/png';
    let filename = '课堂扫码传图.png';
    let sendToWhiteboard = request.headers.get('X-Send-To-Whiteboard') === '1';
    if (contentType.includes('application/json')) {
      const body = await readJson(request);
      const dataUrl = String(body.data_url || '');
      const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
      if (!m) error(400, '请上传 PNG、JPEG 或 WebP 格式图片。');
      mime = m[1];
      const rawBin = atob(m[2].replace(/\s+/g, ''));
      bytes = new Uint8Array(rawBin.length);
      for (let i = 0; i < rawBin.length; i++) bytes[i] = rawBin.charCodeAt(i);
      filename = String(body.filename || filename).slice(0, 120);
      sendToWhiteboard = Boolean(body.send_to_whiteboard);
    } else if (/^image\/(png|jpeg|webp)/.test(contentType)) {
      mime = contentType.split(';')[0].trim();
      bytes = new Uint8Array(await request.arrayBuffer());
      const hdrName = request.headers.get('X-Filename');
      if (hdrName) try { filename = decodeURIComponent(hdrName).slice(0, 120); } catch {}
    } else {
      error(415, '仅支持 PNG、JPEG 或 WebP 图片上传。');
    }
    if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) error(400, '图片大小必须在 1B 到 10MB 之间。');
    const mediaId = randomToken().slice(0, 28);
    const nowIso = timestamp();
    if (env.BUCKET) {
      await env.BUCKET.put(`media/image/${mediaId}`, bytes, { httpMetadata: { contentType: mime }, customMetadata: { filename } });
    }
    await run(db, "INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at) VALUES(?,?,?,?,?,?)",
      mediaId, 'image', filename, mime, bytes.byteLength, nowIso);
    const uploadStatus = Number(tok.require_approval) ? 'pending' : 'approved';
    const ins = await run(db, 'INSERT INTO quick_uploads(token,media_id,filename,status,send_to_whiteboard,created_at) VALUES(?,?,?,?,?,?)',
      tok.token, mediaId, filename, uploadStatus, sendToWhiteboard ? 1 : 0, nowIso);
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await run(db, 'INSERT INTO temp_transfer_items(token,item_type,title,text_content,media_id,content_type,bytes,sender_role,sender_label,status,send_to_whiteboard,promoted_media_id,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      tok.token, 'image', filename, '', mediaId, mime, bytes.byteLength, 'mobile', '手机扫码', uploadStatus, sendToWhiteboard ? 1 : 0, '', expiresAt, nowIso);
    await run(db, 'UPDATE quick_upload_tokens SET upload_count=upload_count+1 WHERE token=?', tok.token);
    return json({
      id: Number(ins.meta.last_row_id),
      media_id: mediaId,
      filename,
      status: uploadStatus,
      send_to_whiteboard: sendToWhiteboard,
      image_url: `/api/media/image/${encodeURIComponent(mediaId)}`
    }, 201, uploadStatus === 'pending' ? '图片已上传，等待管理员审核上屏。' : '图片已上传并推送至大屏！');
  }

  if (path === '/api/display/heartbeat' && method === 'POST') {
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) error(403, '大屏状态上报来源无效。');
    if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) error(415, '大屏状态上报必须使用 JSON。');
    const body = await readJson(request);
    if (typeof body.terminal_id !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.terminal_id)) error(400, '大屏终端标识无效。');
    const entryId = body.entry_id == null ? null : validId(body.entry_id);
    if (body.entry_id != null && !entryId) error(400, '当前知识点标识无效。');
    const page = Number(body.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) error(400, '当前页码无效。');
    const terminalKind = body.kind === 'preview' ? 'preview' : 'screen';
    // A same-origin preview iframe is not a classroom device and must never overwrite
    // the persistent physical-screen row (both share localStorage on this origin).
    if (terminalKind === 'preview') return json({ registered: false, preview: true, server_time: timestamp() }, 200, '布局预览不注册为教室终端。', { 'Cache-Control': 'no-store' });
    const binding = await first(rootDb, 'SELECT class_id,terminal_name,status,credential_hash FROM class_devices WHERE terminal_id=?', body.terminal_id);
    if (!binding || binding.status !== 'bound') return json({ registered: false, pairing_required: true, terminal_id: body.terminal_id, server_time: timestamp() }, 200, '请先通过管理端完成终端配对。', { 'Cache-Control': 'no-store' });
    if (binding.credential_hash && !safeEqual(binding.credential_hash, await sha256Hex(typeof body.terminal_token === 'string' ? body.terminal_token : ''))) {
      error(403, '终端凭证无效，请在管理端解除绑定后重新配对。');
    }
    const displayClassId = binding.class_id;
    db = classDb(rootDb, displayClassId);
    await settleExpiredCountdown(db, body.terminal_id);
    const state = await readDeviceDisplayState(db, body.terminal_id);
    let systemState = await readDisplayOSSystem(db, body.terminal_id);
    const reportedSystem = ['classic','display-os'].includes(body.system_id) ? body.system_id : null;
    const reportedSystemRevision = Number(body.system_revision);
    const reportedOsConfigRevision = Number(body.display_os_config_revision);
    const systemError = typeof body.system_error === 'string' ? body.system_error.trim().slice(0,240) : '';
    if (reportedSystem && Number.isSafeInteger(reportedSystemRevision) && reportedSystemRevision === systemState.system_revision) {
      if (systemError && reportedSystem !== systemState.desired_system) {
        const restoredRevision = systemState.system_revision + 1;
        await run(db, `INSERT INTO display_os_systems(terminal_id,active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET active_system=excluded.active_system,desired_system=excluded.desired_system,
          system_revision=excluded.system_revision,last_error=excluded.last_error,updated_at=excluded.updated_at`,
          body.terminal_id, reportedSystem, reportedSystem, restoredRevision, systemState.applied_config_revision, systemError, timestamp());
      } else if (reportedSystem === systemState.desired_system) {
        const config = await readDisplayOSConfig(db, body.terminal_id);
        const appliedConfigRevision = reportedSystem === 'display-os' && Number.isSafeInteger(reportedOsConfigRevision)
          ? Math.max(0, Math.min(config.revision, reportedOsConfigRevision)) : systemState.applied_config_revision;
        await run(db, `INSERT INTO display_os_systems(terminal_id,active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at)
          VALUES(?,?,?,?,?,'',?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET active_system=excluded.active_system,
          desired_system=excluded.desired_system,applied_config_revision=excluded.applied_config_revision,last_error='',updated_at=excluded.updated_at`,
          body.terminal_id, reportedSystem, systemState.desired_system, systemState.system_revision, appliedConfigRevision, timestamp());
      }
      systemState = await readDisplayOSSystem(db, body.terminal_id);
    }
    const modes = ['standard', 'immersive', 'desktop_clock', 'countdown', 'information', 'media', 'whiteboard'];
    const mode = modes.includes(body.mode) ? body.mode : state.settings.mode;
    const now = timestamp();
    await run(db, `UPDATE display_commands SET status='expired',error='终端超过有效时间未确认。'
      WHERE status IN ('pending','received') AND created_at<?`, new Date(Date.now() - 5 * 60 * 1000).toISOString());
    const resolution = typeof body.resolution === 'string' && /^\d{2,5}x\d{2,5}$/.test(body.resolution) ? body.resolution : '';
    if (body.health && typeof body.health === 'object' && !Array.isArray(body.health)) {
      try {
        await run(db, `CREATE TABLE IF NOT EXISTS device_fleet_meta (terminal_id text PRIMARY KEY NOT NULL, tags_json text NOT NULL DEFAULT '[]', health_json text NOT NULL DEFAULT '{}', updated_at text NOT NULL)`);
        const healthPayload = {
          version_hash: String(body.health.version_hash || '').slice(0, 64),
          fullscreen: Boolean(body.health.fullscreen),
          local_lock: Boolean(body.health.local_lock),
          offline_cached: Boolean(body.health.offline_cached),
          applied_revision: Number(body.health.applied_revision || 0),
          active_app: String(body.health.active_app || '').slice(0, 40),
          memory_mb: Number.isFinite(Number(body.health.memory_mb)) ? Math.round(Number(body.health.memory_mb)) : null,
          reported_at: now
        };
        await run(db, `INSERT INTO device_fleet_meta(terminal_id,tags_json,health_json,updated_at) VALUES(?,?,?,?)
          ON CONFLICT(terminal_id) DO UPDATE SET health_json=excluded.health_json,updated_at=excluded.updated_at`,
          body.terminal_id, '[]', JSON.stringify(healthPayload), now);
      } catch {}
    }
    const terminalName = typeof body.terminal_name === 'string' && body.terminal_name.trim().length <= 80
      ? body.terminal_name.trim() : '教室大屏';
    const userAgent = typeof body.user_agent === 'string' ? body.user_agent.slice(0, 512) : '';
    const appliedConfigRevision = boundedRevision(body.applied_config_revision, state.config_revision);
    const appliedControlRevision = boundedRevision(body.applied_control_revision, state.control.revision);
    const receivedConfigRevision = boundedRevision(body.received_config_revision, state.config_revision);
    const receivedControlRevision = boundedRevision(body.received_control_revision, state.control.revision);
    const uptime = Number(body.uptime_seconds);
    const latency = body.latency_ms == null ? Number.NaN : Number(body.latency_ms);
    const safeUptime = Number.isFinite(uptime) && uptime >= 0 ? Math.min(315360000, Math.floor(uptime)) : 0;
    const safeLatency = Number.isFinite(latency) && latency >= 0 ? Math.min(60000, Math.floor(latency)) : null;
    const reportedInteraction = body.interaction_state && typeof body.interaction_state === 'object' && !Array.isArray(body.interaction_state)
      ? body.interaction_state : {};
    const interactionTools = new Set(['display','whiteboard','annotation','spotlight','magnifier','tools','timer','controls','library','media','pdf']);
    const interactionStatuses = new Set(['idle','running','paused','finished']);
    const previousTerminal = await first(db, "SELECT last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind='screen' ORDER BY last_seen DESC LIMIT 1", body.terminal_id);
    const previousInteraction = parseStoredJson(previousTerminal?.interaction_state_json, {});
    const previousLastSeen = Date.parse(previousTerminal?.last_seen || '');
    const reconnected = Number.isFinite(previousLastSeen) && Date.now() - previousLastSeen > 30_000;
    const previousRemoteExpiry = Date.parse(previousInteraction.whiteboard_remote_expires_at || '');
    const remoteSessionActive = typeof previousInteraction.whiteboard_remote_session_id === 'string'
      && previousInteraction.whiteboard_remote_session_id.length >= 12 && Number.isFinite(previousRemoteExpiry) && previousRemoteExpiry > Date.now();
    const whiteboardLocalActive = reportedInteraction.whiteboard_active === true && reportedInteraction.whiteboard_local_active === true;
    const displayOsRuntime = reportedSystem === 'display-os'
      ? normalizeDisplayOSRuntime(body.display_os_runtime)
      : reportedSystem === 'classic' ? null : previousInteraction.display_os_runtime || null;
    const interactionState = {
      active_tool: interactionTools.has(reportedInteraction.active_tool) ? reportedInteraction.active_tool : 'display',
      whiteboard_active: reportedInteraction.whiteboard_active === true,
      whiteboard_local_active: whiteboardLocalActive,
      whiteboard_state: whiteboardLocalActive ? 'LOCAL_ACTIVE' : remoteSessionActive ? 'REMOTE_ACTIVE' : 'IDLE',
      whiteboard_remote_session_id: !whiteboardLocalActive && remoteSessionActive ? previousInteraction.whiteboard_remote_session_id : '',
      whiteboard_remote_expires_at: !whiteboardLocalActive && remoteSessionActive ? previousInteraction.whiteboard_remote_expires_at : '',
      annotation_active: reportedInteraction.annotation_active === true,
      whiteboard_page: Number.isSafeInteger(Number(reportedInteraction.whiteboard_page)) ? Math.max(1, Math.min(1000, Number(reportedInteraction.whiteboard_page))) : 1,
      whiteboard_pages: Number.isSafeInteger(Number(reportedInteraction.whiteboard_pages)) ? Math.max(1, Math.min(1000, Number(reportedInteraction.whiteboard_pages))) : 1,
      whiteboard_sync: typeof reportedInteraction.whiteboard_sync === 'string' ? reportedInteraction.whiteboard_sync.slice(0, 40) : '未知',
      timer_status: interactionStatuses.has(reportedInteraction.timer_status) ? reportedInteraction.timer_status : 'idle',
      timer_type: typeof reportedInteraction.timer_type === 'string' && ['countdown','countup','focus','date','exam'].includes(reportedInteraction.timer_type) ? reportedInteraction.timer_type : 'countdown',
      timer_remaining_seconds: Number.isFinite(Number(reportedInteraction.timer_remaining_seconds)) ? Math.max(0, Math.min(31536000, Math.floor(Number(reportedInteraction.timer_remaining_seconds)))) : 0,
      last_activity_at: (() => {
        const reportedAt = Date.parse(reportedInteraction.last_activity_at || '');
        const idleSeconds = Number(reportedInteraction.idle_seconds);
        const previousAt = Date.parse(previousInteraction.last_activity_at || '');
        if (Number.isFinite(reportedAt) && reportedAt <= Date.now() + 5_000 && Date.now() - reportedAt <= 86400_000) return new Date(Math.min(reportedAt, Date.now())).toISOString();
        if (Number.isSafeInteger(idleSeconds) && idleSeconds >= 0 && idleSeconds <= 86400) return new Date(Date.now() - idleSeconds * 1000).toISOString();
        return Number.isFinite(previousAt) ? new Date(previousAt).toISOString() : now;
      })(),
      teaching_locked: reportedInteraction.teaching_locked === true,
      active_app: DISPLAY_OS_REGISTERED_APPS.has(reportedInteraction.active_app) ? reportedInteraction.active_app : 'home',
      display_os_window_state: normalizeDisplayOSWindowState(reportedInteraction.display_os_window_state),
      display_os_media_state: (() => {
        const value=reportedInteraction.display_os_media_state;
        if(!value||typeof value!=='object'||Array.isArray(value))return {kind:'',playing:false,index:0,count:0,current_time:0,duration:0};
        const finite=value=>Number.isFinite(Number(value))?Math.max(0,Math.min(86_400_000,Number(value))):0;
        return {
          kind:['image','video','pdf'].includes(value.kind)?value.kind:'',
          playing:value.playing===true,
          index:Number.isSafeInteger(Number(value.index))?Math.max(0,Math.min(499,Number(value.index))):0,
          count:Number.isSafeInteger(Number(value.count))?Math.max(0,Math.min(500,Number(value.count))):0,
          current_time:finite(value.current_time),duration:finite(value.duration)
        };
      })(),
      screen_capture_active: reportedInteraction.screen_capture_active === true,
      do_not_disturb: reportedInteraction.do_not_disturb === true,
      focus_mode: reportedInteraction.focus_mode === true,
      manual_scene_at: (() => {
        const reportedAt = Date.parse(reportedInteraction.manual_scene_at || '');
        return Number.isFinite(reportedAt) && reportedAt <= Date.now() + 5_000 && Date.now() - reportedAt <= 86_400_000 ? new Date(reportedAt).toISOString() : '';
      })(),
      ...(reconnected ? { network_reconnected_at:now } : previousInteraction.network_reconnected_at ? { network_reconnected_at:previousInteraction.network_reconnected_at } : {}),
      image_zoom_active: reportedInteraction.image_zoom_active === true,
      image_zoom_scale: Number.isFinite(Number(reportedInteraction.image_zoom_scale)) ? Math.max(1, Math.min(8, Number(reportedInteraction.image_zoom_scale))) : 1,
      fullscreen: reportedInteraction.fullscreen === true,
      toolbar_visible: reportedInteraction.toolbar_visible === true,
      local_controls_enabled: reportedInteraction.local_controls_enabled !== false,
      ...(displayOsRuntime || Object.hasOwn(previousInteraction, 'display_os_runtime') ? { display_os_runtime: displayOsRuntime } : {})
    };
    await run(db, `INSERT INTO display_terminals(
        terminal_id,terminal_kind,terminal_name,first_seen,last_seen,entry_id,current_page,mode,config_revision,control_revision,
        resolution,user_agent,applied_config_revision,applied_control_revision,uptime_seconds,latency_ms,interaction_state_json
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(class_id,terminal_id) DO UPDATE SET
        terminal_kind='screen',terminal_name=excluded.terminal_name,first_seen=CASE WHEN display_terminals.first_seen='' THEN excluded.first_seen ELSE display_terminals.first_seen END,
        last_seen=excluded.last_seen,entry_id=excluded.entry_id,current_page=excluded.current_page,mode=excluded.mode,
        config_revision=excluded.config_revision,control_revision=excluded.control_revision,resolution=excluded.resolution,
        user_agent=excluded.user_agent,applied_config_revision=excluded.applied_config_revision,
        applied_control_revision=excluded.applied_control_revision,uptime_seconds=excluded.uptime_seconds,latency_ms=excluded.latency_ms,
        interaction_state_json=excluded.interaction_state_json`,
      body.terminal_id, terminalKind, terminalName, now, now, entryId, page, mode, state.config_revision, state.control.revision,
      resolution, userAgent, appliedConfigRevision, appliedControlRevision, safeUptime, safeLatency, JSON.stringify(interactionState));
    await run(rootDb, 'UPDATE class_devices SET terminal_name=?,last_seen=?,updated_at=? WHERE terminal_id=? AND status=\'bound\'', terminalName, now, now, body.terminal_id);
    if (reconnected) await logAction(db, 'terminal.reconnected', body.terminal_id, { previous_last_seen:previousTerminal.last_seen });
    await run(db, `UPDATE display_commands SET status='received',received_at=COALESCE(received_at,?)
      WHERE status='pending' AND target_terminal_id=?
        AND ((command_type IN ('settings','countdown') AND revision<=?) OR (command_type='control' AND revision<=?))`,
      now, body.terminal_id, receivedConfigRevision, receivedControlRevision);
    await run(db, `UPDATE display_commands SET status='applied',received_at=COALESCE(received_at,?),applied_at=COALESCE(applied_at,?)
      WHERE status IN ('pending','received') AND target_terminal_id=?
        AND ((command_type IN ('settings','countdown') AND revision<=?) OR (command_type='control' AND revision<=?))`,
      now, now, body.terminal_id, appliedConfigRevision, appliedControlRevision);
    return json({ registered: true, terminal_id: body.terminal_id, last_seen: now, server_time: now,
      config_revision: state.config_revision, control_revision: state.control.revision,
      applied_config_revision: appliedConfigRevision, applied_control_revision: appliedControlRevision,
      active_system: systemState.active_system, desired_system: systemState.desired_system, system_revision: systemState.system_revision,
      display_os_config_revision: systemState.applied_config_revision, system_error: systemState.last_error },
    200, '大屏状态已上报。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/queue' && method === 'GET') {
    return json(await all(db, `SELECT e.id,e.date,e.title,e.content,e.source,e.created_at,e.updated_at FROM display_queue q JOIN knowledge_entries e ON e.id=q.entry_id WHERE e.status='published' ORDER BY q.position`));
  }
  if (path === '/api/knowledge' && method === 'GET') {
    return json(await all(db, "SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC,id DESC"));
  }
  const publicEntry = path.match(/^\/api\/knowledge\/([^/]+)$/);
  if (publicEntry && method === 'GET') {
    const id = validId(decodeURIComponent(publicEntry[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id,date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE id=? AND status='published'", id);
    if (!entry) error(404, '找不到该正式知识点。');
    return json(entry);
  }

  if (path === '/api/admin/login' && method === 'POST') {
    const origin = request.headers.get('Origin');
    if (!origin || new URL(origin).host !== new URL(request.url).host) error(403, '登录请求来源无效。');
    if (!(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) error(415, '登录请求必须使用 JSON。');
    const body = await readJson(request);
    if (!isAdministratorAuthenticationRequired()) error(503, '管理端认证策略未配置。');
    if (!adminSecurity.password_hash) error(503, '管理员密码尚未设置，请由部署管理员通过安全初始化流程设置。');
    const rate = await assertAdminLoginAllowed(rootDb, request, env);
    if (!await verifyAdminPassword(body.password, adminSecurity.password_hash, env)) {
      await recordAdminLoginFailure(rootDb, rate.key, timestamp());
      error(401, '管理员密码不正确。');
    }
    await clearAdminLoginFailures(rootDb, rate.key);
    const issued = await issueAdminSession(rootDb, env);
    const activeClassId = issued.session.active_class_id || 'default';
    const activeClass = await first(rootDb, 'SELECT class_id,name,class_code,status FROM classes WHERE class_id=?', activeClassId);
    return json({ authenticated: true, csrf_token: issued.session.csrf_token, expires_at: issued.session.expires_at,
      active_class_id: activeClassId, active_class: activeClass || { class_id: 'default', name: '默认班级', class_code: 'DEFAULT', status: 'active' } }, 200, '会话已就绪。',
      { 'Set-Cookie': issued.cookie, 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/session' && method === 'GET') {
    const session = await readSession(request, rootDb, env);
    if (!isAuthenticatedSession(session)) error(401, '请先登录管理端。');
    const activeClassId = session.active_class_id || 'default';
    const activeClass = await first(rootDb, 'SELECT class_id,name,class_code,status FROM classes WHERE class_id=?', activeClassId);
    return json({ authenticated: true, csrf_token: session.csrf_token, expires_at: session.expires_at,
      active_class_id: activeClassId, active_class: activeClass || { class_id: 'default', name: '默认班级', class_code: 'DEFAULT', status: 'active' },
      login_enabled: true }, 200, '管理会话有效。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/logout' && method === 'POST') {
    const session = await requireCsrf(request, rootDb, env);
    await run(rootDb, 'DELETE FROM admin_sessions WHERE sid=?', session.sid);
    return json({ logged_out: true }, 200, '已退出管理端。', {
      'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0`,
      'Cache-Control': 'no-store'
    });
  }
  if (!path.startsWith('/api/admin/')) error(404, '找不到该 API。');

  let session = null;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) session = await requireCsrf(request, rootDb, env);
  else session = await readSession(request, rootDb, env);
  if (!isAuthenticatedSession(session)) error(401, '请先登录管理端。');

  if (path === '/api/admin/security' && method === 'GET') {
    return json({ login_enabled: adminSecurity.login_enabled, has_password: adminSecurity.has_password, updated_at: adminSecurity.updated_at }, 200, '管理员访问设置已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/security' && method === 'PUT') {
    const body = await readJson(request);
    if (body.login_enabled !== undefined && typeof body.login_enabled !== 'boolean') error(400, '登录开关值无效。');
    if (body.login_enabled === false) error(409, '公网管理端必须启用管理员密码登录，此设置不能关闭。');
    const loginEnabled = true;
    const newPassword = body.new_password === undefined ? '' : body.new_password;
    const confirmPassword = body.confirm_password === undefined ? '' : body.confirm_password;
    let passwordHash = adminSecurity.stored_password_hash;
    if (newPassword !== '') {
      if (typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 512) error(400, '管理员密码长度需为 12 至 512 个字符。');
      if (newPassword !== confirmPassword) error(400, '两次输入的管理员密码不一致。');
      if (adminSecurity.has_password && !await verifyAdminPassword(body.current_password, adminSecurity.password_hash, env)) error(401, '当前管理员密码不正确。');
      passwordHash = await hashAdminPassword(newPassword, env);
    } else if (confirmPassword) {
      error(400, '请输入新的管理员密码。');
    }
    if (loginEnabled && !adminSecurity.login_enabled && !passwordHash) error(409, '重新启用管理员登录前，请先设置新密码。');
    if (loginEnabled && !passwordHash && !env.ADMIN_PASSWORD_HASH) error(409, '启用管理员登录前，请先设置管理员密码。');

    const now = timestamp();
    await run(rootDb, `INSERT INTO admin_security_settings(id,login_enabled,password_hash,updated_at) VALUES(1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET login_enabled=excluded.login_enabled,password_hash=excluded.password_hash,updated_at=excluded.updated_at`,
      loginEnabled ? 1 : 0, passwordHash, now);
    const sessionRevoked = Boolean(newPassword);
    if (sessionRevoked) await run(rootDb, 'DELETE FROM admin_sessions');
    await logAction(rootDb, 'admin.security.update', null, { login_enabled: loginEnabled, password_changed: Boolean(newPassword) });
    const headers = { 'Cache-Control': 'no-store' };
    if (sessionRevoked) headers['Set-Cookie'] = `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0`;
    return json({ login_enabled: loginEnabled, has_password: Boolean(passwordHash || env.ADMIN_PASSWORD_HASH), updated_at: now, session_revoked: sessionRevoked }, 200,
      loginEnabled ? '管理员登录已开启。' : '管理员登录已关闭。', headers);
  }

  if (path === '/api/admin/classes' && method === 'GET') {
    const rows = await all(rootDb, 'SELECT class_id,name,class_code,notes,status,created_at,updated_at FROM classes ORDER BY CASE WHEN status=\'active\' THEN 0 ELSE 1 END,name,class_id');
    const classes = await Promise.all(rows.map(async row => {
      const scoped = classDb(rootDb, row.class_id);
      const [entries, drafts, scheduled, terminals, totalDevices] = await Promise.all([
        first(scoped, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='published'"),
        first(scoped, 'SELECT COUNT(*) AS count FROM knowledge_drafts'),
        first(scoped, "SELECT COUNT(*) AS count FROM scheduled_entries WHERE status IN ('pending','publishing')"),
        all(scoped, "SELECT terminal_id,last_seen,mode,terminal_name FROM display_terminals WHERE terminal_kind='screen' ORDER BY last_seen DESC"),
        first(rootDb, "SELECT COUNT(*) AS count FROM class_devices WHERE class_id=? AND status='bound'", row.class_id)
      ]);
      const nowMs = Date.now();
      const online = terminals.filter(item => nowMs - Date.parse(item.last_seen) <= 15_000).length;
      const unstable = terminals.filter(item => { const age = nowMs - Date.parse(item.last_seen); return age > 15_000 && age <= 30_000; }).length;
      const entryCount = Number(entries?.count || 0);
      return { ...row, current: row.class_id === (session?.active_class_id || 'default'),
        entry_count: entryCount, draft_count: Number(drafts?.count || 0), scheduled_count: Number(scheduled?.count || 0),
        terminal_count: Number(totalDevices?.count || terminals.length), online_count: online, unstable_count: unstable,
        offline_count: Math.max(0, Number(totalDevices?.count || terminals.length) - online - unstable) };
    }));
    return json(classes);
  }
  if (path === '/api/admin/classes/active' && method === 'PUT') {
    const body = await readJson(request);
    const classId = typeof body.class_id === 'string' ? body.class_id : '';
    const target = await first(rootDb, "SELECT class_id,name,status FROM classes WHERE class_id=?", classId);
    if (!target) error(404, '找不到该班级。');
    if (target.status !== 'active') error(409, '归档班级需要先恢复，才能切换进入。');
    await run(rootDb, 'UPDATE admin_sessions SET active_class_id=? WHERE sid=?', classId, session.sid);
    await logAction(rootDb, 'class.switch', classId, { name: target.name });
    return json({ class_id: target.class_id, name: target.name, status: target.status }, 200, '已切换班级。');
  }
  if (path === '/api/admin/classes' && method === 'POST') {
    const body = await readJson(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const code = typeof body.class_code === 'string' ? body.class_code.trim().toUpperCase() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    if (name.length < 1 || name.length > 100) error(400, '班级名称需为 1 至 100 个字符。');
    if (code && (code.length > 32 || !/^[A-Z0-9_-]+$/.test(code))) error(400, '班级编号仅支持 32 位以内的大写字母、数字、横线和下划线。');
    if (notes.length > 500) error(400, '班级备注不能超过 500 个字符。');
    if (code && await first(rootDb, 'SELECT class_id FROM classes WHERE upper(class_code)=?', code)) error(409, '该班级编号已使用。');
    const classId = `cl_${randomToken(12)}`;
    const now = timestamp();
    await run(rootDb, 'INSERT INTO classes(class_id,name,class_code,notes,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', classId,name,code,notes,'active',now,now);
    const scoped = classDb(rootDb, classId);
    await run(scoped, `INSERT INTO display_state(id,settings,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at)
      VALUES(1,?,1,'history',NULL,1,1,?) ON CONFLICT(class_id,id) DO NOTHING`, JSON.stringify(DEFAULT_DISPLAY_SETTINGS), now);
    await run(scoped, `INSERT INTO workspace_preferences(id,quick_tools_json,recent_items_json,search_history_json,updated_at)
      VALUES(1,'["courses","timers","announcements","whiteboard","media","tasks","layouts","plans"]','[]','[]',?) ON CONFLICT(class_id,id) DO NOTHING`, now);
    await run(scoped, `INSERT INTO whiteboard_state(id,document_json,revision,updated_at) VALUES(1,'{"strokes":[],"redo":[]}',0,?) ON CONFLICT(class_id,id) DO NOTHING`, now);
    await run(rootDb, `INSERT INTO class_wallpapers(class_id,wallpaper_id,settings_json,updated_at) VALUES(?, '','{}',?) ON CONFLICT(class_id) DO NOTHING`, classId, now);
    await logAction(rootDb, 'class.create', classId, { name, class_code: code });
    return json({ class_id: classId, name, class_code: code, notes, status: 'active', created_at: now, updated_at: now }, 201, '班级已创建。');
  }
  const classRoute = path.match(/^\/api\/admin\/classes\/([A-Za-z0-9_-]{3,80})(?:\/(archive|restore))?$/);
  if (classRoute && classRoute[1] !== 'active') {
    const classId = classRoute[1];
    const action = classRoute[2] || '';
    const row = await first(rootDb, 'SELECT * FROM classes WHERE class_id=?', classId);
    if (!row) error(404, '找不到该班级。');
    if (method === 'PUT' && !action) {
      const body = await readJson(request);
      const name = typeof body.name === 'string' ? body.name.trim() : row.name;
      const code = body.class_code === undefined ? row.class_code : typeof body.class_code === 'string' ? body.class_code.trim().toUpperCase() : '';
      const notes = body.notes === undefined ? row.notes : typeof body.notes === 'string' ? body.notes.trim() : '';
      if (!name || name.length > 100 || notes.length > 500 || (code && (code.length > 32 || !/^[A-Z0-9_-]+$/.test(code)))) error(400, '班级信息格式无效。');
      if (code && await first(rootDb, 'SELECT class_id FROM classes WHERE upper(class_code)=? AND class_id<>?', code, classId)) error(409, '该班级编号已使用。');
      await run(rootDb, 'UPDATE classes SET name=?,class_code=?,notes=?,updated_at=? WHERE class_id=?', name,code,notes,timestamp(),classId);
      await logAction(rootDb, 'class.update', classId, { name, class_code: code });
      return json(await first(rootDb, 'SELECT class_id,name,class_code,notes,status,created_at,updated_at FROM classes WHERE class_id=?', classId), 200, '班级信息已保存。');
    }
    if (method === 'POST' && (action === 'archive' || action === 'restore')) {
      if (classId === 'default' && action === 'archive') error(409, '默认班级不能归档。');
      const status = action === 'archive' ? 'archived' : 'active';
      await run(rootDb, 'UPDATE classes SET status=?,updated_at=? WHERE class_id=?', status,timestamp(),classId);
      await logAction(rootDb, `class.${action}`, classId, { name: row.name });
      return json({ class_id: classId, status }, 200, action === 'archive' ? '班级已归档。' : '班级已恢复。');
    }
    if (method === 'DELETE' && !action) {
      const body = await readJson(request);
      if (classId === 'default' || row.status !== 'archived' || body.confirm_delete !== true) error(400, '删除班级前必须先归档，并确认永久删除。');
      const scoped = classDb(rootDb, classId);
      const dependencies = await Promise.all([
        ['正式知识点', "SELECT COUNT(*) AS count FROM knowledge_entries"], ['草稿', 'SELECT COUNT(*) AS count FROM knowledge_drafts'],
        ['待发布', 'SELECT COUNT(*) AS count FROM scheduled_entries'], ['课程表', 'SELECT COUNT(*) AS count FROM class_schedule'],
        ['学习任务', "SELECT COUNT(*) AS count FROM learning_tasks WHERE archived_at='' AND deleted_at=''"], ['公告', 'SELECT COUNT(*) AS count FROM classroom_announcements'],
        ['学生名单', 'SELECT COUNT(*) AS count FROM class_students'], ['点名记录', 'SELECT COUNT(*) AS count FROM classroom_roll_call_draws'],
        ['媒体', 'SELECT COUNT(*) AS count FROM media_assets'], ['展示计划', 'SELECT COUNT(*) AS count FROM display_plans'],
        ['展示队列', 'SELECT COUNT(*) AS count FROM display_queue'], ['白板记录', 'SELECT COUNT(*) AS count FROM whiteboard_snapshots']
      ]);
      const activeReferences = [];
      for (const [label, sql] of dependencies) { const result = await first(scoped, sql); if (Number(result?.count || 0)) activeReferences.push({ type: label, count: Number(result.count) }); }
      const deviceCount = Number((await first(rootDb, "SELECT COUNT(*) AS count FROM class_devices WHERE class_id=?", classId))?.count || 0);
      if (deviceCount) activeReferences.push({ type: '绑定终端', count: deviceCount });
      if (activeReferences.length) error(409, '该班级仍有关联数据，请保留班级或先处理相关记录。', { dependencies: activeReferences });
      await run(rootDb, 'UPDATE admin_sessions SET active_class_id=\'default\' WHERE active_class_id=?', classId);
      const cleanup = ['display_commands','display_terminals','display_state','workspace_preferences','whiteboard_state','classroom_roll_call_draws','class_students','class_schedule_specials','display_scenarios','information_layouts','display_config_presets','display_config_history','whiteboard_snapshots','display_media_queue','media_assets','system_logs','classroom_announcements','learning_tasks','class_schedule','display_plans','display_queue','scheduled_entries','knowledge_versions','knowledge_entry_tags','knowledge_entry_user_state','knowledge_tags','knowledge_subjects','knowledge_drafts','knowledge_entries'];
      await scoped.batch(cleanup.map(table => scoped.prepare(`DELETE FROM ${table}`)));
      const savedBackups = (await listBackupObjects(env)).filter(object => (object.customMetadata?.class_id || 'default') === classId);
      for (const object of savedBackups) {
        const filename = object.key.slice('backups/'.length);
        await env.BUCKET.delete(object.key);
        let cursor;
        do {
          const page = await env.BUCKET.list({ prefix: `media-backups/${filename.replace(/\.json$/,'')}/`, cursor, limit: 1000 });
          for (const media of page.objects) await env.BUCKET.delete(media.key);
          cursor = page.truncated ? page.cursor : undefined;
        } while (cursor);
      }
      await run(rootDb, 'DELETE FROM class_wallpapers WHERE class_id=?', classId);
      await run(rootDb, 'DELETE FROM class_members WHERE class_id=?', classId);
      await run(rootDb, 'DELETE FROM class_backup_records WHERE class_id=?', classId);
      await run(rootDb, 'DELETE FROM classes WHERE class_id=?', classId);
      await logAction(rootDb, 'class.delete', classId, { name: row.name });
      return json({ class_id: classId, deleted: true }, 200, '空班级已删除。');
    }
  }

  const classCopyRoute = path.match(/^\/api\/admin\/classes\/([A-Za-z0-9_-]{3,80})\/copy-entries$/);
  if (classCopyRoute && method === 'POST') {
    const targetClassId = classCopyRoute[1];
    const sourceClassId = session?.active_class_id || 'default';
    if (targetClassId === sourceClassId) error(400, '请选择其他班级作为复制目标。');
    const [sourceClass, targetClass] = await Promise.all([
      first(rootDb, 'SELECT class_id,status FROM classes WHERE class_id=?', sourceClassId),
      first(rootDb, 'SELECT class_id,name,status FROM classes WHERE class_id=?', targetClassId)
    ]);
    if (!sourceClass || !targetClass) error(404, '找不到源班级或目标班级。');
    if (sourceClass.status !== 'active' || targetClass.status !== 'active') error(409, '归档班级不能参与知识点复制。');

    const body = await readJson(request);
    if (!Array.isArray(body.entry_ids) || body.entry_ids.length < 1 || body.entry_ids.length > 50) error(400, '请选择 1 至 50 条知识点。');
    const entryIds = body.entry_ids.map(validId);
    if (entryIds.some(id => !id) || new Set(entryIds).size !== entryIds.length) error(400, '知识点列表无效。');
    const dateOverrides = body.dates && typeof body.dates === 'object' && !Array.isArray(body.dates) ? body.dates : {};
    const sourceDb = classDb(rootDb, sourceClassId);
    const targetDb = classDb(rootDb, targetClassId);
    const sourceEntries = [];
    for (const id of entryIds) {
      const entry = await first(sourceDb, "SELECT id,date,title,content,source FROM knowledge_entries WHERE id=? AND status='published'", id);
      if (!entry) error(404, '所选知识点中包含不存在或未发布的记录。', { entry_id: id });
      const date = dateOverrides[String(id)] === undefined ? entry.date : dateOverrides[String(id)];
      const value = validateEntry({ date, title: entry.title, content: entry.content }, true);
      sourceEntries.push({ ...entry, date: value.date, title: value.title, content: value.content });
    }
    const dates = sourceEntries.map(entry => entry.date);
    if (new Set(dates).size !== dates.length) error(409, '复制后的知识点日期不能重复。');
    for (const entry of sourceEntries) {
      if (await duplicateForDate(targetDb, entry.date)) error(409, `目标班级在 ${entry.date} 已有正式知识点。`, { date: entry.date });
      const scheduled = await first(targetDb, "SELECT id FROM scheduled_entries WHERE date=? AND status IN ('pending','publishing')", entry.date);
      if (scheduled) error(409, `目标班级在 ${entry.date} 已有待发布内容。`, { date: entry.date });
    }

    const mediaPattern = /\/api\/media\/(image|video|pdf)\/([A-Za-z0-9_-]{20,80})/g;
    const mediaRefs = new Map();
    for (const entry of sourceEntries) {
      for (const match of entry.content.matchAll(mediaPattern)) mediaRefs.set(`${match[1]}:${match[2]}`, { kind: match[1], id: match[2] });
    }
    const copiedMedia = [];
    let mediaBytes = 0;
    try {
      for (const assetRef of mediaRefs.values()) {
        const asset = await first(sourceDb, 'SELECT id,kind,filename,content_type,bytes,created_at FROM media_assets WHERE id=? AND kind=?', assetRef.id, assetRef.kind);
        if (!asset) error(409, '正文引用的媒体资源已不存在，无法安全复制。', { media_id: assetRef.id });
        mediaBytes += Number(asset.bytes) || 0;
        if (mediaBytes > 256 * 1024 * 1024) error(413, '单次跨班复制的附件总量不能超过 256 MB。');
        if (!env.BUCKET) error(503, '媒体存储尚未连接，无法复制附件。');
        const object = await env.BUCKET.get(`media/${asset.kind}/${asset.id}`);
        if (!object) error(409, '正文引用的媒体文件暂时不可访问，未执行复制。', { media_id: asset.id });
        const newId = randomToken(24);
        const bytes = new Uint8Array(await object.arrayBuffer());
        await env.BUCKET.put(`media/${asset.kind}/${newId}`, bytes, {
          httpMetadata: { contentType: asset.content_type || object.httpMetadata?.contentType || 'application/octet-stream' },
          customMetadata: { copied_from_class: sourceClassId, copied_from_asset: asset.id }
        });
        copiedMedia.push({ ...asset, id: newId, bytes: bytes.byteLength, oldId: asset.id });
      }

      const copiedContent = new Map(sourceEntries.map(entry => [entry.id, entry.content.replace(mediaPattern, (url, kind, oldId) => {
        const replacement = copiedMedia.find(asset => asset.kind === kind && asset.oldId === oldId);
        return replacement ? `/api/media/${kind}/${replacement.id}` : url;
      })]));
      const createdAt = timestamp();
      const statements = copiedMedia.map(asset => targetDb.prepare(
        'INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at) VALUES(?,?,?,?,?,?)'
      ).bind(asset.id, asset.kind, asset.filename, asset.content_type, asset.bytes, createdAt));
      for (const entry of sourceEntries) {
        const content = copiedContent.get(entry.id);
        statements.push(
          targetDb.prepare(`INSERT INTO knowledge_entries(date,title,content,status,source,origin,created_at,updated_at)
            VALUES(?,?,?,'published',?,'cross-class-copy',?,?)`).bind(entry.date, entry.title, content, entry.source || 'Cici老师', createdAt, createdAt),
          targetDb.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
            SELECT id,1,?,?,?,'copy' FROM knowledge_entries WHERE date=? AND status='published'`)
            .bind(entry.title, content, createdAt, entry.date),
          targetDb.prepare(`INSERT INTO system_logs(action,target,details,created_at)
            SELECT 'entry.copy.in',CAST(id AS TEXT),?,? FROM knowledge_entries WHERE date=? AND status='published'`)
            .bind(JSON.stringify({ from_class_id: sourceClassId, source_entry_id: entry.id }), createdAt, entry.date)
        );
      }
      await targetDb.batch(statements);
    } catch (cause) {
      // If the database acknowledgement is uncertain, retain any object now
      // referenced by a committed asset row; only remove confirmed orphans.
      for (const asset of copiedMedia) {
        try {
          const referenced = await first(targetDb, 'SELECT id FROM media_assets WHERE id=?', asset.id);
          if (!referenced) await env.BUCKET?.delete(`media/${asset.kind}/${asset.id}`);
        } catch {}
      }
      throw cause;
    }
    const copiedEntries = [];
    for (const entry of sourceEntries) {
      copiedEntries.push(await first(targetDb, "SELECT id,date,title,updated_at FROM knowledge_entries WHERE date=? AND status='published'", entry.date));
    }
    await logAction(sourceDb, 'entry.copy.out', targetClassId, { entry_ids: entryIds, count: copiedEntries.length });
    return json({ target_class_id: targetClassId, target_class_name: targetClass.name, entries: copiedEntries, media_count: copiedMedia.length }, 201, '知识点及附件已复制到目标班级。');
  }

  const requestedClassId = session?.active_class_id || 'default';
  const activeClassId = requestedClassId;
  const activeClass = await first(rootDb, 'SELECT class_id,status FROM classes WHERE class_id=?', requestedClassId);
  if (!activeClass) error(409, '当前班级不存在，请重新选择班级。');
  if (activeClass.status === 'archived' && ['POST','PUT','PATCH','DELETE'].includes(method)) error(409, '当前班级已归档，只能查看内容。');
  db = classDb(rootDb, requestedClassId);
  // Remote operations are always explicitly scoped to the selected terminal.
  // No target means save class defaults without creating a device command.
  const getDisplayTargetId = async () => selectedDisplayTargetId(request, rootDb, requestedClassId);

  if (path === '/api/admin/display-os/config' && method === 'GET') {
    const targetTerminalId = await getDisplayTargetId();
    const cfg = await readDisplayOSConfig(db, targetTerminalId);
    return json({
      ...cfg,
      system: 'display-os',
      config_revision: Number(cfg.revision || 0),
      target_terminal_id: targetTerminalId || null,
      command: null
    }, 200, 'Display OS 配置已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/display-os/config' && method === 'PUT') {
    const targetTerminalId = await getDisplayTargetId();
    const body = await readJson(request);
    const scopeKey = targetTerminalId || 'default';
    const previous = await readDisplayOSConfig(db, targetTerminalId);
    const baseRevision = body.base_revision == null ? previous.revision : Number(body.base_revision);
    if (!Number.isSafeInteger(baseRevision) || baseRevision !== previous.revision) error(409, 'Display OS 配置已在其他页面更新，请重新读取后再保存。', { revision: previous.revision });
    const settings = validateDisplayOSConfig(body.settings || body, previous.settings);
    const desktopWallpaperIds=[...new Set([settings.desktop_wallpaper_id,...settings.desktop_wallpaper_cycle_ids].filter(Boolean))];
    if(desktopWallpaperIds.length){
      const placeholders=desktopWallpaperIds.map(()=>'?').join(',');
      const validWallpapers=await all(db,`SELECT w.id FROM desktop_clock_wallpapers w JOIN media_assets a ON a.id=w.id AND a.kind='image' WHERE w.class_id=? AND w.id IN (${placeholders})`,requestedClassId,...desktopWallpaperIds);
      if(validWallpapers.length!==desktopWallpaperIds.length)error(404,'所选桌面壁纸不存在于当前班级的已登记壁纸库。');
    }
    const nextRevision = previous.revision + 1;
    const now = timestamp();
    await run(db, `INSERT INTO display_os_configs(scope_key,schema_version,revision,config_json,updated_at) VALUES(?,2,?,?,?)
      ON CONFLICT(class_id,scope_key) DO UPDATE SET schema_version=2,revision=excluded.revision,config_json=excluded.config_json,updated_at=excluded.updated_at`,
      scopeKey, nextRevision, JSON.stringify(settings), now);
    if (targetTerminalId) {
      const system = await readDisplayOSSystem(db, targetTerminalId);
      await run(db, `INSERT INTO display_os_systems(terminal_id,active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at)
        VALUES(?,?,?,?,?,'',?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET updated_at=excluded.updated_at`,
        targetTerminalId, system.active_system, system.desired_system, system.system_revision, system.applied_config_revision, now);
    }
    await logAction(db, 'display-os.config', targetTerminalId, { scope: targetTerminalId ? 'terminal' : 'class', revision: nextRevision });
    return json({
      system: 'display-os',
      settings,
      schema_version: 2,
      revision: nextRevision,
      config_revision: nextRevision,
      updated_at: now,
      scope: targetTerminalId ? 'terminal' : 'default',
      target_terminal_id: targetTerminalId || null,
      command: null
    }, 200, targetTerminalId ? 'Display OS 配置已保存；终端确认应用后会更新状态。' : 'Display OS 班级默认配置已保存。');
  }
  if (path === '/api/admin/display-os/system' && method === 'GET') {
    const targetTerminalId = await getDisplayTargetId();
    if (!targetTerminalId) return json({ target_terminal_id: null, active_system: 'classic', desired_system: 'classic', system_revision: 0, status: 'unselected', last_error: '' }, 200, '请先选择一个终端。');
    const [system, terminal] = await Promise.all([
      readDisplayOSSystem(db, targetTerminalId),
      first(db, 'SELECT last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind=\'screen\'', targetTerminalId)
    ]);
    const age = terminal?.last_seen ? Math.max(0, (Date.now() - Date.parse(terminal.last_seen)) / 1000) : Number.POSITIVE_INFINITY;
    const online = Number.isFinite(age) && age <= 30;
    const state = system.active_system === system.desired_system ? 'active' : online ? 'switching' : 'offline-pending';
    const interaction = parseStoredJson(terminal?.interaction_state_json, {});
    const runtime = system.active_system === 'display-os' ? displayOSRuntimeFromInteraction(interaction) : null;
    return json({ ...system, target_terminal_id: targetTerminalId, online, last_seen: terminal?.last_seen || null, status: state, runtime, current_app: DISPLAY_OS_REGISTERED_APPS.has(interaction.active_app) ? interaction.active_app : 'home' }, 200, '终端运行系统状态已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/display-os/system' && method === 'PUT') {
    const targetTerminalId = await getDisplayTargetId();
    if (!targetTerminalId) error(409, '请先选择要切换系统的终端。');
    const body = await readJson(request);
    const desired = body.system_id;
    if (!['classic','display-os'].includes(desired)) error(400, '目标运行系统无效。');
    const now = timestamp();
    const current = await readDisplayOSSystem(db, targetTerminalId);
    if (body.base_revision !== undefined && Number(body.base_revision) !== current.system_revision) error(409, '终端系统状态已变化，请重新读取后再操作。', { system_revision: current.system_revision });
    const terminal = await first(db, 'SELECT last_seen,interaction_state_json FROM display_terminals WHERE terminal_id=? AND terminal_kind=\'screen\'', targetTerminalId);
    const interaction = parseStoredJson(terminal?.interaction_state_json, {});
    const remoteExpiry = Date.parse(interaction.whiteboard_remote_expires_at || '');
    const whiteboardBusy = interaction.whiteboard_state === 'LOCAL_ACTIVE' || (interaction.whiteboard_state === 'REMOTE_ACTIVE' && Number.isFinite(remoteExpiry) && remoteExpiry > Date.now());
    if (desired !== current.active_system && whiteboardBusy) error(409, '白板会话正在使用中，请先安全退出白板后再切换系统。');
    if (desired === current.desired_system) {
      const age = terminal?.last_seen ? Math.max(0, (Date.now() - Date.parse(terminal.last_seen)) / 1000) : Number.POSITIVE_INFINITY;
      return json({ ...current, target_terminal_id: targetTerminalId, online: age <= 30, status: current.active_system === desired ? 'active' : age <= 30 ? 'switching' : 'offline-pending' }, 200, '目标运行系统没有变化。');
    }
    const nextRevision = current.system_revision + 1;
    await run(db, `INSERT INTO display_os_systems(terminal_id,active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at)
      VALUES(?,?,?,?,?,'',?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET desired_system=excluded.desired_system,
      system_revision=excluded.system_revision,last_error='',updated_at=excluded.updated_at`,
      targetTerminalId, current.active_system, desired, nextRevision, current.applied_config_revision, now);
    await logAction(db, 'display-os.switch.request', targetTerminalId, { from: current.active_system, to: desired, revision: nextRevision });
    const age = terminal?.last_seen ? Math.max(0, (Date.now() - Date.parse(terminal.last_seen)) / 1000) : Number.POSITIVE_INFINITY;
    const online = Number.isFinite(age) && age <= 30;
    return json({ ...current, desired_system: desired, system_revision: nextRevision, target_terminal_id: targetTerminalId, online, status: online ? 'switching' : 'offline-pending', last_error: '' }, 202,
      online ? '系统切换已发送，等待终端实际确认。' : '终端当前离线；切换请求已保存，重连后再执行。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/admin/display-os/apps' && method === 'GET') {
    const targetTerminalId = await getDisplayTargetId();
    const terminal = targetTerminalId ? await first(db, `SELECT terminal_id,terminal_name,last_seen,interaction_state_json
      FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?`, targetTerminalId) : null;
    const system = targetTerminalId ? await readDisplayOSSystem(db, targetTerminalId) : { active_system:'classic', desired_system:'classic' };
    const interaction = parseStoredJson(terminal?.interaction_state_json, {});
    const whiteboardExpiry=Date.parse(interaction.whiteboard_remote_expires_at||'');
    const remoteWhiteboardActive=typeof interaction.whiteboard_remote_session_id==='string'&&interaction.whiteboard_remote_session_id.length>=12&&Number.isFinite(whiteboardExpiry)&&whiteboardExpiry>Date.now();
    const runtime = system.active_system === 'display-os' ? displayOSRuntimeFromInteraction(interaction) : null;
    const age = terminal?.last_seen ? Math.max(0, (Date.now() - Date.parse(terminal.last_seen)) / 1000) : Number.POSITIVE_INFINITY;
    const online = Number.isFinite(age) && age <= 30;
    const requestedExecutionId = new URL(request.url).searchParams.get('execution_id') || '';
    if (requestedExecutionId && !/^auto_[A-Za-z0-9_-]{20,80}$/.test(requestedExecutionId)) error(400, '应用任务标识无效。');
    const history = terminal ? await all(db, `SELECT execution_id,status,detail,created_at,finished_at,actions_json,trigger_type
      FROM display_os_automation_runs WHERE terminal_id=? AND trigger_type IN ('remote-app','remote-control') ORDER BY created_at DESC LIMIT 12`, targetTerminalId) : [];
    const execution = requestedExecutionId && terminal ? await first(db, `SELECT execution_id,status,detail,created_at,finished_at,actions_json,trigger_type
      FROM display_os_automation_runs WHERE terminal_id=? AND execution_id=? AND trigger_type IN ('remote-app','remote-control')`, targetTerminalId, requestedExecutionId) : null;
    const remoteOpen = runtime?.capabilities.includes('apps.open') === true;
    const returnHome = runtime?.capabilities.includes('apps.return-home') === true;
    const windowState=normalizeDisplayOSWindowState(interaction.display_os_window_state);
    const mainApp=DISPLAY_OS_REGISTERED_APPS.has(interaction.active_app)?interaction.active_app:'home';
    const focusedApp=windowState?.focused_window==='secondary'&&windowState.secondary_app?windowState.secondary_app:mainApp;
    const media=interaction.display_os_media_state&&typeof interaction.display_os_media_state==='object'?interaction.display_os_media_state:{};
    return json({
      target_terminal_id: targetTerminalId,
      terminal: terminal ? { id:terminal.terminal_id, name:terminal.terminal_name || '教室大屏', online, last_seen:terminal.last_seen || null } : null,
      active_system: system.active_system, desired_system: system.desired_system,
      current_app: DISPLAY_OS_REGISTERED_APPS.has(interaction.active_app) ? interaction.active_app : null,
      focused_app:focusedApp,
      timer_status: interaction.timer_status || 'idle',
      window_state: windowState,
      media_state:{kind:['image','video','pdf'].includes(media.kind)?media.kind:'',playing:media.playing===true,index:Number(media.index)||0,count:Number(media.count)||0,current_time:Number(media.current_time)||0,duration:Number(media.duration)||0},
      screen_capture_active: interaction.screen_capture_active === true,
      whiteboard_remote_active:remoteWhiteboardActive,
      runtime,
      apps: DISPLAY_OS_APP_CATALOG.map(app => ({ ...app, installed:Boolean(runtime?.app_ids.includes(app.id)), remotely_openable:app.id === 'home' ? returnHome : remoteOpen && Boolean(runtime?.app_ids.includes(app.id)) && (app.id!=='whiteboard'||remoteWhiteboardActive) })),
      history: history.map(row => ({ ...row, actions:parseStoredJson(row.actions_json, []) })),
      execution: execution ? { ...execution, actions:parseStoredJson(execution.actions_json, []) } : null
    }, 200, 'Display OS 应用清单及终端能力已读取。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/admin/display-os/apps' && method === 'POST') {
    const targetTerminalId = await getDisplayTargetId();
    if (!targetTerminalId) error(409, '请先选择要控制的终端；应用命令不会广播到整个班级。');
    const body = await readJson(request);
    if (Object.keys(body).some(key => !['app_id','request_id'].includes(key))) error(400, '应用控制请求包含不支持的字段。');
    const appId = String(body.app_id || '');
    if (!DISPLAY_OS_REGISTERED_APPS.has(appId)) error(400, '目标应用不在 Display OS 注册清单中。');
    const system = await readDisplayOSSystem(db, targetTerminalId);
    if (system.active_system !== 'display-os' || system.desired_system !== 'display-os') error(409, '目标终端当前没有运行 Display OS。');
    const terminal = await first(db, `SELECT terminal_name,last_seen,interaction_state_json FROM display_terminals
      WHERE terminal_kind='screen' AND terminal_id=?`, targetTerminalId);
    const lastSeen = Date.parse(terminal?.last_seen || '');
    if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 30_000) error(409, '目标终端离线或连接不稳定，无法即时打开应用。');
    const interaction = parseStoredJson(terminal.interaction_state_json, {});
    if (interaction.local_controls_enabled === false) error(409, '目标终端已关闭远程控制，无法打开应用。');
    const whiteboardExpiry=Date.parse(interaction.whiteboard_remote_expires_at||'');
    const remoteWhiteboardActive=typeof interaction.whiteboard_remote_session_id==='string'&&interaction.whiteboard_remote_session_id.length>=12&&Number.isFinite(whiteboardExpiry)&&whiteboardExpiry>Date.now();
    if(appId==='whiteboard'&&!remoteWhiteboardActive)error(409,'请从管理端电子白板页面启动，以先建立受控白板会话。');
    const runtime = displayOSRuntimeFromInteraction(interaction);
    if (!runtime?.protocol_version) error(409, '终端尚未上报 Display OS 协议版本；请先更新并重新连接终端。');
    if (!runtime.app_ids.includes(appId)) error(409, '目标应用未在该终端的运行清单中注册。');
    const requiredCapability = appId === 'home' ? 'apps.return-home' : 'apps.open';
    if (!runtime.capabilities.includes(requiredCapability)) error(409, '该终端没有报告支持此远程应用操作。');
    const currentApp = DISPLAY_OS_REGISTERED_APPS.has(interaction.active_app) ? interaction.active_app : 'home';
    if (currentApp === appId) return json({ status:'already-active', execution_id:null, target_terminal_id:targetTerminalId, current_app:currentApp }, 200, '目标应用已在前台运行。');
    const remoteExpiry = Date.parse(interaction.whiteboard_remote_expires_at || '');
    const whiteboardBusy = interaction.whiteboard_state === 'LOCAL_ACTIVE' || (interaction.whiteboard_state === 'REMOTE_ACTIVE' && Number.isFinite(remoteExpiry) && remoteExpiry > Date.now());
    if (whiteboardBusy && appId !== 'whiteboard') error(409, '白板正在使用中，请先结束当前白板会话再切换应用。');
    const requestId = typeof body.request_id === 'string' && /^[A-Za-z0-9_-]{12,80}$/.test(body.request_id) ? body.request_id : randomToken(18);
    const idempotencyKey = `remote-app:${requestId}`;
    const existing = await first(db, 'SELECT execution_id,status,detail,created_at,expires_at FROM display_os_automation_runs WHERE terminal_id=? AND idempotency_key=?', targetTerminalId, idempotencyKey);
    if (existing) return json({ ...existing, target_terminal_id:targetTerminalId, replayed:true }, 200, '该应用操作已排队，返回原任务状态。', { 'Cache-Control':'no-store' });
    const executionId = `auto_${randomToken(18)}`;
    const now = timestamp();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const actions = [{ type:'app', appId, ...(appId==='whiteboard'?{remoteControl:true}:{}) }];
    await run(db, `INSERT INTO display_os_automation_runs(execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at)
      VALUES(?,?,?,?,?,?,'pending','管理端请求打开 Display OS 应用，等待终端确认。',?,'remote-app',9,?,?, '', '')`,
      executionId, targetTerminalId, 'remote-app', 1, idempotencyKey, '', JSON.stringify(actions), now, expiresAt);
    await logAction(db, 'display-os.app.open.request', executionId, { terminal_id:targetTerminalId, app_id:appId });
    return json({ execution_id:executionId, target_terminal_id:targetTerminalId, terminal_name:terminal.terminal_name || '教室大屏', app_id:appId, status:'pending', created_at:now, expires_at:expiresAt }, 202, '应用命令已发送；终端完成操作后会回报真实结果。', { 'Cache-Control':'no-store' });
  }

  if (path === '/api/admin/display-os/control' && method === 'POST') {
    const targetTerminalId = await getDisplayTargetId();
    if (!targetTerminalId) error(409, '请先选择目标终端；命令不会广播到整个班级。');
    const body = await readJson(request);
    if (Object.keys(body).some(key => !['request_id','category','operation','app_id','layout','value'].includes(key))) error(400, '远程控制请求包含不支持的字段。');
    const category = body.category === 'window' ? 'window' : body.category === 'app' ? 'app' : '';
    const operation = String(body.operation || '');
    const appId = String(body.app_id || '');
    const system = await readDisplayOSSystem(db, targetTerminalId);
    if (system.active_system !== 'display-os' || system.desired_system !== 'display-os') error(409, '目标终端当前没有运行 Display OS。');
    const terminal = await first(db, `SELECT terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?`, targetTerminalId);
    const lastSeen = Date.parse(terminal?.last_seen || '');
    if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 30_000) error(409, '目标终端离线，无法执行即时控制。');
    const interaction = parseStoredJson(terminal.interaction_state_json, {});
    if (interaction.local_controls_enabled === false) error(409, '目标终端已关闭远程控制。');
    const runtime = displayOSRuntimeFromInteraction(interaction);
    if (!runtime?.protocol_version) error(409, '终端尚未报告有效 Display OS 协议。');
    const cap = value => runtime.capabilities.includes(value);
    const activeApp = DISPLAY_OS_REGISTERED_APPS.has(interaction.active_app) ? interaction.active_app : 'home';
    const whiteboardExpiry = Date.parse(interaction.whiteboard_remote_expires_at || '');
    const whiteboardBusy = interaction.whiteboard_state === 'LOCAL_ACTIVE' || (interaction.whiteboard_state === 'REMOTE_ACTIVE' && Number.isFinite(whiteboardExpiry) && whiteboardExpiry > Date.now());
    let action;
    if (category === 'window') {
      const allowed = new Set(['open-secondary','close-secondary','minimize','restore','focus','focus-main','promote-secondary','layout']);
      if (!allowed.has(operation)) error(400, '不支持的窗口操作。');
      const required = operation === 'layout' ? ({'side-by-side':'windows.side-by-side','stacked':'windows.stacked','floating':'windows.floating','pip':'windows.picture-in-picture','secondary-maximized':'windows.multiwindow'})[body.layout] : ({'open-secondary':'windows.multiwindow','close-secondary':'windows.close','minimize':'windows.minimize','restore':'windows.minimize','focus':'windows.focus','focus-main':'windows.focus','promote-secondary':'windows.promote'}[operation]);
      if (!required || !cap(required)) error(409, '目标终端尚未报告支持该窗口操作。');
      const currentWindowState=normalizeDisplayOSWindowState(interaction.display_os_window_state);
      const hasSecondary=Boolean(currentWindowState?.secondary_app);
      if (operation === 'open-secondary') {
        const app = DISPLAY_OS_APP_CATALOG.find(item => item.id === appId);
        if (!app?.windowable || !runtime.app_ids.includes(appId)) error(400, '该应用不能作为副窗口运行。');
        if (appId === activeApp) error(409, '该应用已在主窗口运行，不能重复打开为副窗口。');
        if(hasSecondary)error(409,'请先关闭当前副窗口，再打开另一个应用。');
      } else if (operation === 'layout' && !['side-by-side','stacked','floating','pip','secondary-maximized'].includes(body.layout)) error(400, '窗口布局无效。');
      if(operation!=='open-secondary'&&!hasSecondary)error(409,'当前没有可管理的副窗口。');
      if(operation==='minimize'&&currentWindowState.secondary_minimized)error(409,'副窗口已经最小化。');
      if(operation==='restore'&&!currentWindowState.secondary_minimized)error(409,'副窗口当前没有处于最小化状态。');
      if (whiteboardBusy) error(409, '白板会话正在使用中，不能切换多窗口布局。');
      action = { type:'window-control', operation, ...(appId ? { appId } : {}), ...(body.layout ? { layout:body.layout } : {}) };
    } else if (category === 'app') {
      const allowed = {
        knowledge: new Set(['previous','next']),
        information: new Set(['refresh']),
        courses: new Set(['set-view']),
        clock: new Set(['set-style','set-effect']),
        announcements: new Set(['refresh']),
        timer: new Set(['start','pause','resume','reset','end']),
        media: new Set(['previous','next','play','pause'])
      };
      const capability = ({knowledge:'apps.knowledge.navigate',information:'apps.information.refresh',courses:'apps.courses.view',clock:'apps.clock.control',announcements:'apps.announcements.refresh',timer:'apps.timer.control',media:'apps.media.control'})[appId];
      if (!capability || !allowed[appId]?.has(operation)) error(400, '应用专属操作无效。');
      if (!cap(capability) || !runtime.app_ids.includes(appId)) error(409, '目标终端尚未报告支持该应用操作。');
      const windowState=normalizeDisplayOSWindowState(interaction.display_os_window_state);
      const focusedApp=windowState?.focused_window==='secondary'&&windowState.secondary_app?windowState.secondary_app:activeApp;
      if (focusedApp !== appId) error(409, `请先将${({knowledge:'知识展示',information:'综合信息',courses:'课程表',clock:'桌面时钟',announcements:'班级公告',timer:'课堂计时',media:'媒体播放器'})[appId]}切换到前台，再发送应用专属控制。`);
      if(!['set-view','set-style','set-effect'].includes(operation)&&body.value!==undefined)error(400,'此应用操作不接受额外参数。');
      if(operation==='set-view'&&!['week','today','timeline','focus','next'].includes(body.value))error(400,'课程表视图无效。');
      if(operation==='set-style'&&!['digital','flip','analog','oversized','wallpaper','pixel','outline','information'].includes(body.value))error(400,'时钟样式无效。');
      if(operation==='set-effect'&&!['roll','flip','crossfade','blur','elastic','none'].includes(body.value))error(400,'时钟动效无效。');
      if (whiteboardBusy) error(409, '白板正在使用中，不能发送应用控制。');
      action = { type:'app-control', appId, operation, ...(body.value!==undefined?{value:body.value}:{}) };
    } else error(400, '控制类别无效。');
    const requestId = typeof body.request_id === 'string' && /^[A-Za-z0-9_-]{12,80}$/.test(body.request_id) ? body.request_id : randomToken(18);
    const idempotencyKey = `remote-control:${requestId}`;
    const existing = await first(db, 'SELECT execution_id,status,detail,created_at,expires_at FROM display_os_automation_runs WHERE terminal_id=? AND idempotency_key=?', targetTerminalId, idempotencyKey);
    if (existing) return json({ ...existing, target_terminal_id:targetTerminalId, replayed:true }, 200, '该控制任务已存在，返回原任务状态。', { 'Cache-Control':'no-store' });
    const executionId = `auto_${randomToken(18)}`;
    const now = timestamp();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    await run(db, `INSERT INTO display_os_automation_runs(execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at)
      VALUES(?,?,?,?,?,?,'pending','等待 Display OS 终端执行并回执。',?,'remote-control',9,?,?, '', '')`,
      executionId, targetTerminalId, 'remote-control', 1, idempotencyKey, '', JSON.stringify([action]), now, expiresAt);
    await logAction(db, 'display-os.remote-control.request', executionId, { terminal_id:targetTerminalId, category, operation, app_id:appId, ...(body.value!==undefined?{value:body.value}:{}) });
    return json({ execution_id:executionId, target_terminal_id:targetTerminalId, terminal_name:terminal.terminal_name || '教室大屏', status:'pending', created_at:now, expires_at:expiresAt }, 202, '远程控制已发送；等待终端执行回执。', { 'Cache-Control':'no-store' });
  }

  if (path === '/api/admin/display-os/screen-frame' && method === 'GET') {
    const targetTerminalId = await getDisplayTargetId();
    if (!targetTerminalId) error(409, '请先选择目标终端。');
    const system = await readDisplayOSSystem(db,targetTerminalId);
    const frame = await first(db,'SELECT object_key,width,height,byte_count,captured_at FROM display_os_screen_frames WHERE terminal_id=?',targetTerminalId);
    const terminal = await first(db,'SELECT last_seen FROM display_terminals WHERE terminal_kind=\'screen\' AND terminal_id=?',targetTerminalId);
    const ageSeconds = frame ? Math.max(0,(Date.now()-Date.parse(frame.captured_at))/1000) : null;
    const metadata = { available:Boolean(frame), target_terminal_id:targetTerminalId, active_system:system.active_system,
      online:Boolean(terminal?.last_seen&&Date.now()-Date.parse(terminal.last_seen)<=30_000),
      width:Number(frame?.width||0),height:Number(frame?.height||0),byte_count:Number(frame?.byte_count||0),
      captured_at:frame?.captured_at||null,age_seconds:Number.isFinite(ageSeconds)?ageSeconds:null };
    if (new URL(request.url).searchParams.get('metadata') === '1') return json(metadata,200,'终端画面状态已读取。',{'Cache-Control':'no-store'});
    if (!frame) error(404,'目标终端尚未上传真实画面；请在大屏本地允许屏幕预览。',metadata);
    const sourceParam = new URL(request.url).searchParams.get('source') || 'live';
    if (system.active_system!=='display-os' && sourceParam!=='last') error(409,'目标终端当前未运行 Display OS。',metadata);
    if (!env.BUCKET) error(503,'对象存储未配置，无法读取终端画面。');
    const object = await env.BUCKET.get(frame.object_key);
    if (!object) error(502,'画面记录存在，但对应图片对象暂时不可用。',metadata);
    const meta = object.customMetadata || {};
    const effectiveSource = metadata.online && Number.isFinite(ageSeconds) && ageSeconds <= 15 ? 'live' : 'last';
    return new Response(object.body,{status:200,headers:responseHeaders({
      'Content-Type':'image/jpeg','Content-Length':String(object.size||frame.byte_count),
      'Cache-Control':'private, no-store, max-age=0',
      'X-Frame-Captured-At':frame.captured_at,
      'X-Frame-Width':String(frame.width),'X-Frame-Height':String(frame.height),
      'X-Frame-Terminal-Id':targetTerminalId,
      'X-Frame-Session-Id':String(meta.session_id || ''),
      'X-Frame-Id':String(meta.frame_id || '0'),
      'X-Frame-Os-Type':String(meta.os_type || system.active_system),
      'X-Frame-Route-Id':String(meta.route_id || ''),
      'X-Frame-Config-Version':String(meta.config_version || system.applied_config_revision || 0),
      'X-Frame-Command-Id':String(meta.command_id || ''),
      'X-Frame-Capture-Type':String(meta.capture_type || 'screen-capture'),
      'X-Frame-Online':String(metadata.online),
      'X-Frame-Source':effectiveSource
    })});
  }

  const snapshotRoute = path.match(/^\/api\/admin\/display-os\/snapshots(?:\/([A-Za-z0-9_-]{8,80}))?(?:\/(apply|diff))?$/);
  if (snapshotRoute) {
    const snapshotId = snapshotRoute[1] || '';
    const action = snapshotRoute[2] || '';
    if (method === 'GET' && !snapshotId) {
      const rows = await all(db, "SELECT scope_key,config_json,updated_at FROM display_os_configs WHERE scope_key LIKE 'snapshot:%' ORDER BY updated_at DESC LIMIT 50");
      const snapshots = rows.map(row => {
        const record = parseStoredJson(row.config_json, {});
        return { id: row.scope_key.slice('snapshot:'.length), name: record.name || '未命名快照', created_at: record.created_at || row.updated_at, created_by: record.created_by || '', source_terminal_id: record.source_terminal_id || '', bytes: Buffer.byteLength(JSON.stringify(record.payload || {})), scenes: Array.isArray(record.payload?.scenes) ? record.payload.scenes.length : 0, rules: Array.isArray(record.payload?.automation?.rules) ? record.payload.automation.rules.length : 0 };
      });
      return json({ snapshots }, 200, '配置快照列表已读取。', { 'Cache-Control':'no-store' });
    }
    if (method === 'POST' && !snapshotId) {
      const body = await readJson(request);
      const payload = validateDisplaySnapshotPayload(body.payload);
      const serialized = JSON.stringify(payload);
      if (Buffer.byteLength(serialized) > DISPLAY_SNAPSHOT_MAX_BYTES) error(413, '配置快照超过 256 KB 限制。');
      const id = `snap_${randomToken(12)}`;
      const name = automationText(body.name, 48) || 'Display OS 配置快照';
      const created = timestamp();
      await run(db, `INSERT INTO display_os_configs(scope_key,schema_version,revision,config_json,updated_at) VALUES(?,1,1,?,?)
        ON CONFLICT(class_id,scope_key) DO UPDATE SET revision=display_os_configs.revision+1,config_json=excluded.config_json,updated_at=excluded.updated_at`,
        `snapshot:${id}`, JSON.stringify({ name, payload, created_by: session?.username || 'admin', created_at: created, source_terminal_id: body.source_terminal_id || '' }), created);
      await logAction(db, 'display-os.snapshot.create', id, { name, scenes: payload.scenes.length, rules: payload.automation.rules.length });
      return json({ id, name, created_at: created, scenes: payload.scenes.length, rules: payload.automation.rules.length }, 201, '配置快照已保存到服务器。');
    }
    if (snapshotId && method === 'GET' && action === 'diff') {
      const row = await first(db, 'SELECT config_json FROM display_os_configs WHERE scope_key=?', `snapshot:${snapshotId}`);
      if (!row) error(404, '找不到该配置快照。');
      const record = parseStoredJson(row.config_json, {});
      const terminalId = new URL(request.url).searchParams.get('terminal_id') || '';
      const terminal = await displayTerminalOr404(db, terminalId);
      const [currentConfig, currentAutomation] = await Promise.all([readDisplayOSConfig(db, terminal.terminal_id), readDisplayAutomation(db, terminal.terminal_id)]);
      const payload = record.payload || {};
      const settingsChanges = [];
      for (const key of Object.keys(DISPLAY_OS_DEFAULT_CONFIG)) {
        const before = currentConfig.settings[key], after = payload.settings?.[key];
        if (JSON.stringify(before) !== JSON.stringify(after)) settingsChanges.push({ key, before, after });
      }
      const currentRuleNames = new Set(currentAutomation.rules.map(rule => rule.name));
      const snapshotRuleNames = new Set((payload.automation?.rules || []).map(rule => rule.name));
      return json({
        snapshot: { id: snapshotId, name: record.name || '配置快照' },
        terminal: { terminal_id: terminal.terminal_id, terminal_name: terminal.terminal_name || '教室大屏' },
        settings: settingsChanges,
        scenes: { before: 0, after: (payload.scenes || []).length, note: '教学场景保存在终端本地；应用后由终端合并，不会删除未提及的场景。' },
        automation: { before: currentAutomation.rules.length, after: (payload.automation?.rules || []).length, added: [...snapshotRuleNames].filter(name => !currentRuleNames.has(name)), removed: [...currentRuleNames].filter(name => !snapshotRuleNames.has(name)), note: '快照中的规则全部以暂停状态导入。' },
        preferences: { readingLayout: payload.preferences?.readingLayout || 'editorial', motionEffect: payload.preferences?.motion?.effect || 'spatial' }
      }, 200, '配置差异预览已生成。', { 'Cache-Control':'no-store' });
    }
    if (snapshotId && method === 'POST' && action === 'apply') {
      const body = await readJson(request);
      const row = await first(db, 'SELECT config_json FROM display_os_configs WHERE scope_key=?', `snapshot:${snapshotId}`);
      if (!row) error(404, '找不到该配置快照。');
      const record = parseStoredJson(row.config_json, {});
      const targets = [...new Set((Array.isArray(body.terminal_ids) ? body.terminal_ids : []).map(value => String(value || '')))].slice(0, 20);
      if (!targets.length) error(400, '请选择至少一个目标终端。');
      const assignedAt = timestamp();
      const payload = record.payload || {};
      const results = [];
      for (const targetId of targets) {
        try {
          const terminal = await displayTerminalOr404(db, targetId);
          // 服务端设置按目标终端现状合并后写入，终端随后只需合并本地场景与规则。
          const previousConfig = await readDisplayOSConfig(db, terminal.terminal_id);
          const mergedSettings = validateDisplayOSConfig(payload.settings || {}, previousConfig.settings);
          await run(db, `INSERT INTO display_os_configs(scope_key,schema_version,revision,config_json,updated_at) VALUES(?,1,?,?,?)
            ON CONFLICT(class_id,scope_key) DO UPDATE SET schema_version=1,revision=excluded.revision,config_json=excluded.config_json,updated_at=excluded.updated_at`,
            terminal.terminal_id, previousConfig.revision + 1, JSON.stringify(mergedSettings), assignedAt);
          // 规则一律以暂停状态导入，且不覆盖目标终端同标识的既有规则。
          const currentAutomation = await readDisplayAutomation(db, terminal.terminal_id);
          const existingRuleIds = new Set(currentAutomation.rules.map(rule => rule.id));
          const importedRules = (payload.automation?.rules || []).map(rule => ({ ...rule, enabled: false }));
          const appendedRules = importedRules.filter(rule => !existingRuleIds.has(rule.id));
          const mergedRules = [...currentAutomation.rules, ...appendedRules].slice(0, 100);
          if (appendedRules.length) {
            await saveDisplayAutomation(db, terminal.terminal_id, { base_revision: currentAutomation.revision, rules: mergedRules });
          }
          await run(db, `INSERT INTO display_os_configs(scope_key,schema_version,revision,config_json,updated_at) VALUES(?,1,1,?,?)
            ON CONFLICT(class_id,scope_key) DO UPDATE SET revision=display_os_configs.revision+1,config_json=excluded.config_json,updated_at=excluded.updated_at`,
            `snapshot-target:${terminal.terminal_id}`, JSON.stringify({ snapshot_id: snapshotId, name: record.name || '配置快照', assigned_at: assignedAt, assigned_by: session?.username || 'admin', scenes: payload.scenes || [] }), assignedAt);
          results.push({
            terminal_id: terminal.terminal_id, terminal_name: terminal.terminal_name || '教室大屏', ok: true,
            settings_applied: true, scenes_pending: (payload.scenes || []).length,
            rules_imported: appendedRules.length, rules_skipped: importedRules.length - appendedRules.length
          });
        } catch (cause) {
          results.push({ terminal_id: targetId, ok: false, error: cause?.message || '应用失败。' });
        }
      }
      await logAction(db, 'display-os.snapshot.apply', snapshotId, { targets: targets.length });
      return json({ snapshot_id: snapshotId, results }, 200, '快照已分配给目标终端；终端应用后回报结果。');
    }
    if (snapshotId && method === 'DELETE') {
      const result = await run(db, "DELETE FROM display_os_configs WHERE scope_key=?", `snapshot:${snapshotId}`);
      if (!Number(result.meta?.changes || 0)) error(404, '找不到该配置快照。');
      await logAction(db, 'display-os.snapshot.delete', snapshotId, {});
      return json({ id: snapshotId, deleted: true }, 200, '配置快照已删除。');
    }
    error(405, '配置快照请求方法不受支持。');
  }

  if (path === '/api/admin/display-automation/terminals' && method === 'GET') {
    const rows = await all(db, "SELECT terminal_id,terminal_name,last_seen FROM display_terminals WHERE terminal_kind='screen' ORDER BY last_seen DESC,terminal_id");
    const terminals = [];
    for (const row of rows) {
      const automation = await readDisplayAutomation(db, row.terminal_id);
      terminals.push({
        terminal_id: row.terminal_id, terminal_name: row.terminal_name || '教室大屏', last_seen: row.last_seen || null,
        online: row.last_seen ? Date.now() - Date.parse(row.last_seen) <= 30_000 : false,
        rule_count: automation.rules.length, enabled_rules: automation.rules.filter(rule => rule.enabled).length,
        paused: automation.paused, revision: automation.revision,
        failed_runs: automation.history.filter(item => item.status === 'failed').length
      });
    }
    return json({ terminals }, 200, 'Display OS 终端自动化摘要已读取。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/admin/display-automation' && method === 'GET') {
    const terminalId = new URL(request.url).searchParams.get('terminal_id') || '';
    const terminal = await displayTerminalOr404(db, terminalId);
    const automation = await readDisplayAutomation(db, terminal.terminal_id);
    return json({ ...automation, terminal: { terminal_id: terminal.terminal_id, terminal_name: terminal.terminal_name || '教室大屏', last_seen: terminal.last_seen || null, online: terminal.last_seen ? Date.now() - Date.parse(terminal.last_seen) <= 30_000 : false } }, 200, '终端自动化规则已读取。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/admin/display-automation' && method === 'PUT') {
    const body = await readJson(request);
    const terminal = await displayTerminalOr404(db, body.terminal_id);
    const saved = await saveDisplayAutomation(db, terminal.terminal_id, body);
    return json({ ...saved, terminal: { terminal_id: terminal.terminal_id, terminal_name: terminal.terminal_name || '教室大屏' } }, 200, '终端自动化规则已保存。');
  }
  if (path === '/api/admin/display-automation/preview' && method === 'POST') {
    const body = await readJson(request);
    const terminal = await displayTerminalOr404(db, body.terminal_id);
    const rule = normalizeDisplayAutomationRule(body.rule || {});
    return json(displayAutomationPreview(rule, terminal), 200, '自动化预览已生成；未写入执行记录。', { 'Cache-Control':'no-store' });
  }
  if (path === '/api/admin/display-automation/copy' && method === 'POST') {
    const body = await readJson(request);
    const sourceTerminal = await displayTerminalOr404(db, body.terminal_id);
    const source = await readDisplayAutomation(db, sourceTerminal.terminal_id);
    const rule = source.rules.find(item => item.id === body.rule_id);
    if (!rule) error(404, '找不到要复制的自动化规则。');
    const targets = [...new Set((Array.isArray(body.target_terminal_ids) ? body.target_terminal_ids : [sourceTerminal.terminal_id]).map(value => String(value || '')))].filter(Boolean).slice(0, 20);
    if (!targets.length) error(400, '请选择至少一个目标终端。');
    const results = [];
    for (const targetId of targets) {
      try {
        const target = await displayTerminalOr404(db, targetId);
        const current = await readDisplayAutomation(db, target.terminal_id);
        if (current.rules.length >= 100) throw new Error('目标终端规则数量已达上限。');
        let id = `rule_${randomToken(12)}`;
        while (current.rules.some(item => item.id === id)) id = `rule_${randomToken(12)}`;
        const copied = { ...rule, id, name: `${rule.name} 副本`.slice(0,48), enabled: false, updatedAt: Date.now() };
        const saved = await saveDisplayAutomation(db, target.terminal_id, { base_revision: current.revision, rules: [...current.rules, copied] });
        results.push({ terminal_id: target.terminal_id, terminal_name: target.terminal_name || '教室大屏', ok: true, rule_id: id, revision: saved.revision });
      } catch (cause) {
        results.push({ terminal_id: targetId, ok: false, error: cause?.message || '复制失败。' });
      }
    }
    return json({ source_rule_id: rule.id, results }, 200, '自动化规则复制完成。');
  }
  if (path === '/api/admin/display-automation/run-now' && method === 'POST') {
    const body = await readJson(request);
    const terminal = await displayTerminalOr404(db, body.terminal_id);
    const automation = await readDisplayAutomation(db, terminal.terminal_id);
    const rule = automation.rules.find(item => item.id === body.rule_id);
    if (!rule) error(404, '找不到要执行的自动化规则。');
    if (automation.paused) error(409, '自动化当前已暂停，请先恢复。');
    const now = timestamp();
    const executionId = `auto_${randomToken(18)}`;
    await run(db, `INSERT INTO display_os_automation_runs(execution_id,terminal_id,rule_id,rule_revision,idempotency_key,scene_id,status,detail,actions_json,trigger_type,priority,created_at,expires_at,received_at,finished_at)
      VALUES(?,?,?,?,?,?,'pending','管理员手动触发，等待终端执行。',?,?,?,?,?, '','')`,
      executionId, terminal.terminal_id, rule.id, Number(rule.revision || automation.revision), `manual:${executionId}`.slice(0,240), rule.sceneId || '',
      JSON.stringify(rule.actions), 'manual', Number(rule.priority || 5), now, new Date(Date.now() + 5 * 60_000).toISOString());
    await logAction(db, 'display-os.automation.manual', executionId, { terminal_id:terminal.terminal_id, rule_id:rule.id });
    return json({ execution_id: executionId, status: 'pending' }, 202, '手动触发已排队；终端下次同步时接收，超过 5 分钟不执行。');
  }
  if (path === '/api/admin/display-automation/cancel' && method === 'POST') {
    const body = await readJson(request);
    const terminal = await displayTerminalOr404(db, body.terminal_id);
    const executionId = typeof body.execution_id === 'string' && /^auto_[A-Za-z0-9_-]{20,80}$/.test(body.execution_id) ? body.execution_id : '';
    if (!executionId) error(400, '执行记录标识无效。');
    const row = await first(db, 'SELECT status FROM display_os_automation_runs WHERE execution_id=? AND terminal_id=?', executionId, terminal.terminal_id);
    if (!row) error(404, '找不到该执行记录。');
    if (!['pending','received'].includes(row.status)) error(409, '该执行已经结束，不能取消。', { status: row.status });
    const now = timestamp();
    await run(db, "UPDATE display_os_automation_runs SET status='cancelled',detail='管理员已取消该次自动化执行。',finished_at=? WHERE execution_id=? AND terminal_id=? AND status IN ('pending','received')", now, executionId, terminal.terminal_id);
    await logAction(db, 'display-os.automation.cancel', executionId, { terminal_id:terminal.terminal_id });
    return json({ execution_id: executionId, status: 'cancelled', finished_at: now }, 200, '自动化执行已取消。');
  }

  const adminClockFontRoute = path.match(/^\/api\/admin\/desktop-clock\/fonts(?:\/([A-Za-z0-9_-]{16,80}))?$/);
  if (adminClockFontRoute) {
    const id = adminClockFontRoute[1] || '';
    if (method === 'GET' && !id) {
      return json(await all(db, 'SELECT id,name,filename,content_type,bytes,created_at FROM desktop_clock_fonts WHERE class_id=? ORDER BY created_at DESC,id', requestedClassId));
    }
    if (method === 'GET' && id) {
      const font = await first(db, 'SELECT content_type,bytes FROM desktop_clock_fonts WHERE class_id=? AND id=?', requestedClassId, id);
      if (!font || !env.BUCKET) error(404, '找不到自定义时钟字体。');
      const object = await env.BUCKET.get(`desktop-clock-fonts/${id}`);
      if (!object) error(404, '字体文件暂时不可访问。');
      return new Response(object.body, { headers: responseHeaders({
        'Content-Type': font.content_type,
        'Cache-Control': 'private, max-age=86400, immutable',
        'Content-Length': String(object.size)
      }) });
    }
    if (method === 'POST' && !id) {
      if (!env.BUCKET) error(503, '私有文件存储尚未连接。');
      const bytes = await readMedia(request, 3 * 1024 * 1024);
      const signature = new TextDecoder('ascii').decode(bytes.slice(0, 4));
      const formats = new Map([['wOF2','font/woff2'],['wOFF','font/woff'],['OTTO','font/otf'],['true','font/ttf'],['typ1','font/ttf']]);
      let contentType = formats.get(signature) || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0 ? 'font/ttf' : '');
      const declared = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType || (declared.startsWith('font/') && declared !== contentType) || (!declared.startsWith('font/') && declared !== 'application/octet-stream')) error(415, '字体格式无效；请使用 WOFF、WOFF2、TTF 或 OTF 文件。');
      let filename = request.headers.get('X-Filename') || `clock-font.${contentType.split('/')[1]}`;
      try { filename = decodeURIComponent(filename); } catch {}
      filename = filename.split(/[\\/]/).pop().replace(/[\r\n\0]/g,'').trim().slice(0,180);
      let name = request.headers.get('X-Font-Name') || filename.replace(/\.[^.]+$/,'');
      try { name = decodeURIComponent(name); } catch {}
      name = name.replace(/[\r\n\0]/g,'').trim().slice(0,80);
      if (!name) error(400, '字体名称不能为空。');
      const fontId = randomToken(24);
      const createdAt = timestamp();
      await env.BUCKET.put(`desktop-clock-fonts/${fontId}`, bytes, { httpMetadata: { contentType }, customMetadata: { class_id: requestedClassId, font_id: fontId } });
      try {
        await run(db, 'INSERT INTO desktop_clock_fonts(id,class_id,name,filename,content_type,bytes,created_at) VALUES(?,?,?,?,?,?,?)', fontId, requestedClassId, name, filename, contentType, bytes.byteLength, createdAt);
      } catch (cause) {
        await env.BUCKET.delete(`desktop-clock-fonts/${fontId}`).catch(() => {});
        throw cause;
      }
      await logAction(db, 'desktop_clock.font.upload', fontId, { filename, bytes: bytes.byteLength });
      return json({ id: fontId, class_id: requestedClassId, name, filename, content_type: contentType, bytes: bytes.byteLength, created_at: createdAt }, 201, '时钟字体已上传到班级私有存储。');
    }
    if (method === 'DELETE' && id) {
      const font = await first(db, 'SELECT id,name FROM desktop_clock_fonts WHERE class_id=? AND id=?', requestedClassId, id);
      if (!font) error(404, '找不到自定义时钟字体。');
      const targetTerminalId = await getDisplayTargetId();
      const previous = targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db);
      const current = previous.settings;
      let changed = false;
      const layouts = (current.desktop_clock_layouts || []).map(layout => {
        const config = { ...(layout.config || {}) };
        if (config.desktop_clock_custom_font_id === id) { config.desktop_clock_custom_font_id = ''; config.desktop_clock_font = 'oppo-sans'; changed = true; }
        return { ...layout, config };
      });
      let settings = { ...current, desktop_clock_layouts: layouts };
      if (settings.desktop_clock_custom_font_id === id) { settings.desktop_clock_custom_font_id = ''; settings.desktop_clock_font = 'oppo-sans'; changed = true; }
      if (changed) {
        settings = validateDisplaySettings(settings, current);
        await saveDisplaySettingsCommand(db, previous, settings, 'settings', targetTerminalId);
        await recordDisplayConfigHistory(db, session.sid, 'settings', current, settings, targetTerminalId);
      }
      await env.BUCKET?.delete(`desktop-clock-fonts/${id}`);
      await run(db, 'DELETE FROM desktop_clock_fonts WHERE class_id=? AND id=?', requestedClassId, id);
      await logAction(db, 'desktop_clock.font.delete', id, { name: font.name, fallback: changed ? 'oppo-sans' : null });
      return json({ id, fallback: changed ? 'oppo-sans' : null }, 200, '自定义时钟字体已删除。');
    }
    error(405, '字体资源操作无效。');
  }

  const adminClockWallpaperRoute = path.match(/^\/api\/admin\/desktop-clock\/wallpapers(?:\/([A-Za-z0-9_-]{20,80}))?$/);
  if (adminClockWallpaperRoute) {
    const id = adminClockWallpaperRoute[1] || '';
    if (method === 'GET' && id) {
      const row = await first(db, "SELECT a.content_type,a.bytes FROM desktop_clock_wallpapers w JOIN media_assets a ON a.id=w.id WHERE w.class_id=? AND w.id=? AND a.kind='image'", requestedClassId, id);
      if (!row || !env.BUCKET) error(404, '找不到时钟壁纸。');
      const object = await env.BUCKET.get(`media/image/${id}`);
      if (!object) error(404, '壁纸文件暂时不可访问。');
      return new Response(object.body, { headers: responseHeaders({ 'Content-Type': row.content_type || 'image/jpeg', 'Content-Length': String(object.size || row.bytes), 'Cache-Control': 'private, max-age=86400, immutable' }) });
    }
    if (method === 'GET' && !id) {
      // Register only assets already selected in legacy clock configurations.
      // Other media-library images never become clock wallpapers implicitly.
      const [state, classWallpaper, deviceWallpapers] = await Promise.all([
        readDisplayState(db), first(rootDb, 'SELECT wallpaper_id FROM class_wallpapers WHERE class_id=?', requestedClassId),
        all(rootDb, 'SELECT wallpaper_id FROM device_wallpaper_overrides WHERE class_id=?', requestedClassId)
      ]);
      const selected = new Set();
      const addRef = value => { if (typeof value === 'string' && /^custom:[A-Za-z0-9_-]{20,80}$/.test(value)) selected.add(value.slice(7)); };
      addRef(classWallpaper?.wallpaper_id);
      for (const device of deviceWallpapers) addRef(device.wallpaper_id);
      for (const layout of state.settings.desktop_clock_layouts || []) {
        addRef(layout.wallpaper?.id);
        for (const value of layout.wallpaper?.carousel || []) addRef(value);
        for (const widget of layout.widgets || []) if (['image','logo'].includes(widget.type) && typeof widget.settings?.media_id === 'string') selected.add(widget.settings.media_id);
      }
      for (const legacyId of selected) {
        const asset = await first(db, "SELECT id,filename FROM media_assets WHERE id=? AND kind='image'", legacyId);
        if (asset) await run(db, 'INSERT INTO desktop_clock_wallpapers(id,class_id,name,created_at) VALUES(?,?,?,?) ON CONFLICT(class_id,id) DO NOTHING', legacyId, requestedClassId, String(asset.filename || '我的壁纸').slice(0,180) || '我的壁纸', timestamp());
      }
      return json(await all(db, `SELECT w.id,w.name,a.filename,a.kind,a.content_type,a.bytes,a.created_at FROM desktop_clock_wallpapers w JOIN media_assets a ON a.id=w.id WHERE w.class_id=? AND a.kind='image' ORDER BY w.created_at DESC,w.id DESC`, requestedClassId).then(rows=>rows.map(row=>({...row,bytes:Number(row.bytes),url:`/api/admin/desktop-clock/wallpapers/${row.id}`}))));
    }
    if (method === 'POST' && !id) {
      if (!env.BUCKET) error(503, '私有图片存储尚未连接。');
      const bytes = await readMedia(request, 10 * 1024 * 1024);
      const declared = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      const [kind, contentType] = mediaType(bytes, declared);
      if (kind !== 'image' || !['image/jpeg','image/png','image/webp'].includes(contentType)) error(415, '桌面时钟壁纸仅支持 JPEG、PNG 或 WebP 图片。');
      const assetId = randomToken(24);
      let filename = request.headers.get('X-Filename') || `壁纸.${contentType.split('/')[1]}`;
      try { filename = decodeURIComponent(filename); } catch {}
      filename = filename.split(/[\\/]/).pop().replace(/[\r\n\0]/g,'').trim().slice(0,180) || `壁纸.${contentType.split('/')[1]}`;
      let name = request.headers.get('X-Asset-Name') || filename.replace(/\.[^.]+$/,'');
      try { name = decodeURIComponent(name); } catch {}
      name = name.replace(/[\r\n\0]/g,'').trim().slice(0,180) || '我的壁纸';
      const createdAt = timestamp();
      await env.BUCKET.put(`media/image/${assetId}`, bytes, { httpMetadata:{contentType}, customMetadata:{class_id:requestedClassId,kind:'desktop-clock-wallpaper'} });
      try {
        await run(db, 'INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at) VALUES(?,?,?,?,?,?)', assetId, 'image', filename, contentType, bytes.byteLength, createdAt);
        await run(db, 'INSERT INTO desktop_clock_wallpapers(id,class_id,name,created_at) VALUES(?,?,?,?)', assetId, requestedClassId, name, createdAt);
      } catch (cause) { await env.BUCKET.delete(`media/image/${assetId}`).catch(()=>{}); throw cause; }
      await logAction(db,'desktop_clock.wallpaper.upload',assetId,{name,bytes:bytes.byteLength});
      return json({id:assetId,name,filename,content_type:contentType,bytes:bytes.byteLength,created_at:createdAt,url:`/api/admin/desktop-clock/wallpapers/${assetId}`},201,'时钟壁纸已加入专用资源库。');
    }
    if (method === 'PUT' && id) {
      const row = await first(db,'SELECT id FROM desktop_clock_wallpapers WHERE class_id=? AND id=?',requestedClassId,id);
      if (!row) error(404,'找不到时钟壁纸。');
      const body = await readJson(request);const name=typeof body.name==='string'?body.name.trim():'';
      if(!name||name.length>180||/[\\/\r\n\0]/.test(name))error(400,'壁纸名称须为 1 至 180 个字符，且不能包含路径或控制字符。');
      await run(db,'UPDATE desktop_clock_wallpapers SET name=? WHERE class_id=? AND id=?',name,requestedClassId,id);
      await logAction(db,'desktop_clock.wallpaper.rename',id,{name});
      return json({id,name},200,'壁纸名称已保存。');
    }
    if (method === 'DELETE' && id) {
      if (!env.BUCKET) error(503,'私有图片存储尚未连接，未删除壁纸。');
      const asset = await first(db,'SELECT w.id,w.name FROM desktop_clock_wallpapers w JOIN media_assets a ON a.id=w.id WHERE w.class_id=? AND w.id=? AND a.kind=\'image\'',requestedClassId,id);
      if(!asset)error(404,'找不到时钟壁纸。');
      const used = await Promise.all([
        first(db,'SELECT id FROM knowledge_entries WHERE instr(content,?)>0 LIMIT 1',`/api/media/image/${id}`),
        first(db,'SELECT id FROM knowledge_drafts WHERE instr(content,?)>0 LIMIT 1',`/api/media/image/${id}`),
        first(db,'SELECT id FROM display_media_queue WHERE media_id=? LIMIT 1',id),
        first(db,'SELECT id FROM information_layouts WHERE instr(widgets_json,?)>0 LIMIT 1',id),
        first(db,'SELECT id FROM display_state WHERE instr(settings,?)>0 LIMIT 1',id)
      ]);
      if(used.some(Boolean))error(409,'这张图片还被知识点、媒体队列或其他展示组件使用。请先移除其他引用，再删除壁纸。');
      await run(rootDb,'UPDATE class_wallpapers SET wallpaper_id=\'\',settings_json=\'{}\',updated_at=? WHERE class_id=? AND wallpaper_id=?',timestamp(),requestedClassId,`custom:${id}`);
      await run(rootDb,'UPDATE device_wallpaper_overrides SET wallpaper_id=\'\',settings_json=\'{}\',updated_at=? WHERE class_id=? AND wallpaper_id=?',timestamp(),requestedClassId,`custom:${id}`);
      await run(db,'DELETE FROM desktop_clock_wallpapers WHERE class_id=? AND id=?',requestedClassId,id);
      await env.BUCKET?.delete(`media/image/${id}`);
      await run(db,'DELETE FROM media_assets WHERE id=? AND kind=\'image\'',id);
      await logAction(db,'desktop_clock.wallpaper.delete',id,{name:asset.name});
      return json({id},200,'壁纸及私有文件已删除。');
    }
    error(405,'壁纸资源操作无效。');
  }

  if (path === '/api/admin/students' || path.startsWith('/api/admin/students/')) {
    error(404, '此版本不提供学生名单管理；已有历史数据仍保留。');
  }

  if (path === '/api/admin/devices' && method === 'GET') {
    const [devices, terminals, overrides, inheritedWallpaper, savedStates] = await Promise.all([
      all(rootDb, 'SELECT terminal_id,class_id,terminal_name,status,first_seen,last_seen,created_at,updated_at FROM class_devices WHERE class_id=? ORDER BY created_at DESC,terminal_id', requestedClassId),
      all(db, 'SELECT terminal_id,terminal_name,first_seen,last_seen,entry_id,current_page,mode,resolution,user_agent,applied_config_revision,applied_control_revision,uptime_seconds,latency_ms FROM display_terminals WHERE terminal_kind=\'screen\' ORDER BY last_seen DESC'),
      all(rootDb, 'SELECT terminal_id,wallpaper_id,settings_json FROM device_wallpaper_overrides WHERE class_id=?', requestedClassId),
      first(rootDb, 'SELECT wallpaper_id,settings_json FROM class_wallpapers WHERE class_id=?', requestedClassId),
      all(db, 'SELECT terminal_id,settings_json,config_revision,control_source,current_entry_id,current_page,control_revision,updated_at FROM display_device_states')
    ]);
    const byId = new Map(terminals.map(item => [item.terminal_id, item]));
    const wallpaperById = new Map(overrides.map(item => [item.terminal_id, item]));
    const displayStateById = new Map(savedStates.map(item => [item.terminal_id, item]));
    const now = Date.now();
    return json(devices.map(device => {
      const terminal = byId.get(device.terminal_id) || null;
      const lastSeen = terminal?.last_seen || device.last_seen || null;
      const age = lastSeen ? Math.max(0, (now - Date.parse(lastSeen)) / 1000) : null;
      const state = device.status !== 'bound' || age === null || age > 30 ? 'offline' : age <= 15 ? 'online' : 'unstable';
      const override = wallpaperById.get(device.terminal_id);
      const displayState = displayStateById.get(device.terminal_id);
      const deviceSettings = displayState ? decodeDisplaySettings(displayState.settings_json) : null;
      const appliedRevision=Number(terminal?.applied_config_revision||0),configRevision=Number(displayState?.config_revision||0);
      return { ...device, wallpaper_id: /^custom:[A-Za-z0-9_-]{20,80}$/.test((override || inheritedWallpaper)?.wallpaper_id || '') ? (override || inheritedWallpaper).wallpaper_id : '', inherited_wallpaper_id: /^custom:[A-Za-z0-9_-]{20,80}$/.test(inheritedWallpaper?.wallpaper_id || '') ? inheritedWallpaper.wallpaper_id : '', wallpaper_override: Boolean(override), last_seen: lastSeen, online_state: state, online: state === 'online', terminal: terminal ? {
        entry_id: terminal.entry_id == null ? null : Number(terminal.entry_id), page: Number(terminal.current_page || 1), mode: terminal.mode,
        resolution: terminal.resolution || null, orientation: terminal.resolution ? (()=>{const match=String(terminal.resolution).match(/(\d+)\s*[x×]\s*(\d+)/i);return match?Number(match[1])>=Number(match[2])?'横屏':'竖屏':'未知'} )() : null, user_agent: terminal.user_agent || null,
        applied_config_revision: Number(terminal.applied_config_revision || 0), applied_control_revision: Number(terminal.applied_control_revision || 0),
        uptime_seconds: Number(terminal.uptime_seconds || 0), latency_ms: terminal.latency_ms == null ? null : Number(terminal.latency_ms)
      } : null, device_display: displayState ? { mode: deviceSettings?.mode || 'standard', layout_name:deviceSettings?.information_layout_config?.name||'', config_revision:configRevision, applied_config_revision:appliedRevision, sync_state:!terminal?'unknown':appliedRevision>=configRevision?'synced':'pending', control_revision:Number(displayState.control_revision||0), entry_id:displayState.current_entry_id==null?null:Number(displayState.current_entry_id), page:Number(displayState.current_page||1), updated_at:displayState.updated_at } : null };
    }));
  }

  if (path === '/api/admin/display/commands/batch' && method === 'POST') {
    const body = await readJson(request);
    const requested = Array.isArray(body.target_terminal_ids) ? [...new Set(body.target_terminal_ids)] : [];
    const operation = typeof body.operation === 'string' ? body.operation : 'mode';
    const mode = typeof body.mode === 'string' ? body.mode : '';
    const idempotencyKey = typeof body.idempotency_key === 'string' ? body.idempotency_key : '';
    if (!requested.length || requested.length > 50 || requested.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(id))) error(400, '请选择 1 至 50 台有效大屏。');
    const allowedOperations = new Set(['mode','sync','black_screen_on','black_screen_off','freeze_on','freeze_off','auto_play_on','auto_play_off']);
    if (!allowedOperations.has(operation)) error(400, '批量操作无效。');
    if (operation === 'mode' && !['standard','immersive','desktop_clock','countdown','information','media','whiteboard'].includes(mode)) error(400, '展示模式无效。');
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(idempotencyKey)) error(400, '批量任务标识无效。');
    const valid = await all(rootDb, `SELECT terminal_id,terminal_name FROM class_devices WHERE class_id=? AND status='bound' AND terminal_id IN (${requested.map(()=>'?').join(',')})`, requestedClassId, ...requested);
    const validIds = new Set(valid.map(row => row.terminal_id));
    if (requested.some(id => !validIds.has(id))) error(409, '部分目标大屏已解除绑定或不属于当前班级，请刷新后重新选择。');
    const now = timestamp(), cutoff = new Date(Date.now() - 60_000).toISOString(), results = [];
    for (const terminalId of requested) {
      const terminal = await first(db, 'SELECT last_seen FROM display_terminals WHERE terminal_kind=\'screen\' AND terminal_id=?', terminalId);
      const age = terminal?.last_seen ? Date.now() - Date.parse(terminal.last_seen) : Infinity;
      const terminal_name = valid.find(row => row.terminal_id === terminalId)?.terminal_name || '教室大屏';
      if (!Number.isFinite(age) || age > 30_000) {
        results.push({ terminal_id: terminalId, terminal_name, status: 'offline', error: '终端当前离线，未创建待确认指令。' });
        continue;
      }
      const duplicate = await first(db, `SELECT command_id,command_type,revision,target_terminal_id,status,created_at,received_at,applied_at,error,payload
        FROM display_commands WHERE target_terminal_id=? AND created_at>=? AND payload LIKE ? ORDER BY created_at DESC LIMIT 1`, terminalId, cutoff, `%\"batch_id\":\"${idempotencyKey}\"%`);
      if (duplicate) {
        results.push({ terminal_id: terminalId, terminal_name, status: duplicate.status, deduplicated: true, command: { command_id: duplicate.command_id, command_type: duplicate.command_type, revision: Number(duplicate.revision||0), target_terminal_id: terminalId, status: duplicate.status, created_at: duplicate.created_at, received_at: duplicate.received_at, applied_at: duplicate.applied_at, error: duplicate.error, terminal_name } });
        continue;
      }
      const previous = await readDeviceDisplayState(db, terminalId);
      const patch = operation === 'mode' ? { mode }
        : operation === 'black_screen_on' ? { black_screen: true }
          : operation === 'black_screen_off' ? { black_screen: false }
            : operation === 'freeze_on' ? { frozen: true }
              : operation === 'freeze_off' ? { frozen: false }
                : operation === 'auto_play_on' ? { auto_play: true }
                  : operation === 'auto_play_off' ? { auto_play: false } : {};
      const settings = validateDisplaySettings({ ...previous.settings, ...patch }, previous.settings);
      const command = await saveDisplaySettingsCommand(db, previous, settings, 'settings', terminalId, { batch_id: idempotencyKey, batch_operation: operation });
      results.push({ terminal_id: terminalId, terminal_name, status: command.status, command: { ...command, terminal_name } });
    }
    await logAction(db, 'display.command.batch', idempotencyKey, { operation, mode: operation === 'mode' ? mode : '', target_terminal_ids: requested, count: requested.length });
    return json({ batch_id: idempotencyKey, operation, devices: results, created_at: now }, 202, '批量任务已分别定向提交。', { 'Cache-Control': 'no-store' });
  }

  const deviceModeRoute = path.match(/^\/api\/admin\/devices\/([A-Za-z0-9_-]{16,80})\/mode$/);
  if (deviceModeRoute && method === 'POST') {
    const terminalId = deviceModeRoute[1];
    const device = await first(rootDb, "SELECT terminal_id FROM class_devices WHERE terminal_id=? AND class_id=? AND status='bound'", terminalId, requestedClassId);
    if (!device) error(404, '找不到当前班级中已绑定的目标大屏。');
    const body = await readJson(request);
    const mode = typeof body.mode === 'string' ? body.mode : '';
    if (!['standard','immersive','desktop_clock','countdown','information','media','whiteboard'].includes(mode)) error(400, '展示模式无效。');
    const previous = await readDeviceDisplayState(db, terminalId);
    const settings = validateDisplaySettings({ ...previous.settings, mode }, previous.settings);
    const command = await saveDisplaySettingsCommand(db, previous, settings, 'settings', terminalId);
    await logAction(db, 'display.device.mode', terminalId, { mode, command_id: command.command_id });
    const state = await readDeviceDisplayState(db, terminalId);
    state.command = command;
    return json(state, 202, '设备模式已保存，等待该大屏确认。');
  }

  if (path === '/api/admin/devices/pair' && method === 'POST') {
    const body = await readJson(request);
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const attemptKey=await sha256Hex(`${session.sid}:${requestedClassId}:pair`),attemptNow=timestamp(),attemptWindowStart=new Date(Date.now()-10*60*1000).toISOString();
    const attemptLimit=await first(rootDb,'SELECT window_started_at,attempts FROM device_pairing_attempt_limits WHERE attempt_key=?',attemptKey);
    if(attemptLimit&&attemptLimit.window_started_at>attemptWindowStart&&Number(attemptLimit.attempts)>=10)error(429,'配对尝试过于频繁，请等待 10 分钟后重试。');
    await run(rootDb,`INSERT INTO device_pairing_attempt_limits(attempt_key,window_started_at,attempts,updated_at) VALUES(?,?,1,?)
      ON CONFLICT(attempt_key) DO UPDATE SET attempts=CASE WHEN device_pairing_attempt_limits.window_started_at<=? THEN 1 ELSE device_pairing_attempt_limits.attempts+1 END,
      window_started_at=CASE WHEN device_pairing_attempt_limits.window_started_at<=? THEN excluded.window_started_at ELSE device_pairing_attempt_limits.window_started_at END,updated_at=excluded.updated_at`,
      attemptKey,attemptNow,attemptNow,attemptWindowStart,attemptWindowStart);
    if(Math.random()<.01)await run(rootDb,'DELETE FROM device_pairing_attempt_limits WHERE updated_at<?',new Date(Date.now()-24*60*60*1000).toISOString());
    const legacyMatch = code.match(/^([A-F0-9]{8})-([A-F0-9]{16})$/);
    const pairing = /^\d{6}$/.test(code)
      ? await first(rootDb, 'SELECT * FROM device_pairing_codes WHERE code_hash=? ORDER BY created_at DESC LIMIT 1', await sha256Hex(code))
      : legacyMatch ? await first(rootDb, 'SELECT * FROM device_pairing_codes WHERE pairing_id=?', legacyMatch[1]) : null;
    if (!pairing) error(400, '配对码无效或已过期。');
    if (pairing.consumed_at) error(409, '该配对码已经使用，请在大屏重新生成。');
    if (Date.parse(pairing.expires_at) <= Date.now()) error(410, '配对码已过期，请在大屏重新生成。');
    if (Number(pairing.attempts || 0) >= 10) error(429, '配对码尝试次数过多，请在大屏重新生成。');
    const codeHash = await sha256Hex(legacyMatch ? legacyMatch[2] : code);
    if (!safeEqual(pairing.code_hash, codeHash)) {
      await run(rootDb, 'UPDATE device_pairing_codes SET attempts=attempts+1 WHERE pairing_id=?', pairing.pairing_id);
      error(Number(pairing.attempts || 0) >= 9 ? 429 : 400, Number(pairing.attempts || 0) >= 9 ? '配对码尝试次数过多，请在大屏重新生成。' : '配对码无效，请核对后重试。');
    }
    if (!pairing.credential_hash || !/^[A-Za-z0-9_-]{16,80}$/.test(pairing.terminal_id || '')) error(400, '配对信息不完整，请在大屏重新生成。');
    const name = typeof body.terminal_name === 'string' ? body.terminal_name.trim() : '';
    const terminalName = (name || pairing.terminal_name || '教室大屏').slice(0, 80);
    const existing = await first(rootDb, 'SELECT class_id,status FROM class_devices WHERE terminal_id=?', pairing.terminal_id);
    if (existing?.status === 'bound') error(409, existing.class_id === requestedClassId ? '该终端已经绑定到当前班级。' : '该终端仍绑定在其他班级，请先在原班级解除绑定。');
    const now = timestamp();
    await run(rootDb, `INSERT INTO class_devices(terminal_id,class_id,terminal_name,credential_hash,status,first_seen,last_seen,created_at,updated_at)
      VALUES(?,?,?,?, 'bound',?,?,?,?) ON CONFLICT(terminal_id) DO UPDATE SET class_id=excluded.class_id,terminal_name=excluded.terminal_name,
      credential_hash=excluded.credential_hash,status='bound',last_seen=excluded.last_seen,updated_at=excluded.updated_at`,
      pairing.terminal_id, requestedClassId, terminalName, pairing.credential_hash, now, now, now, now);
    await run(rootDb, 'UPDATE device_pairing_codes SET consumed_at=?,class_id=?,attempts=attempts+1 WHERE pairing_id=? AND consumed_at IS NULL', now, requestedClassId, pairing.pairing_id);
    await logAction(db, 'device.pair', pairing.terminal_id, { terminal_name: terminalName });
    return json({ terminal_id: pairing.terminal_id, terminal_name: terminalName, class_id: requestedClassId, status: 'bound', paired_at: now }, 200, '终端已绑定；大屏正在连接班级数据。');
  }

  const deviceRoute = path.match(/^\/api\/admin\/devices\/([A-Za-z0-9_-]{16,80})(?:\/(unbind|wallpaper|move))?$/);
  if (deviceRoute) {
    const terminalId = deviceRoute[1];
    const action = deviceRoute[2] || '';
    const device = await first(rootDb, 'SELECT * FROM class_devices WHERE terminal_id=? AND class_id=?', terminalId, requestedClassId);
    if (!device) error(404, '找不到当前班级的终端。');
    if (action === 'wallpaper' && method === 'GET') {
      const [override, inherited] = await Promise.all([
        first(rootDb, 'SELECT wallpaper_id,settings_json,updated_at FROM device_wallpaper_overrides WHERE terminal_id=? AND class_id=?', terminalId, requestedClassId),
        first(rootDb, 'SELECT wallpaper_id,settings_json,updated_at FROM class_wallpapers WHERE class_id=?', requestedClassId)
      ]);
      const row = override || inherited;
      return json(row ? { wallpaper_id: /^custom:[A-Za-z0-9_-]{20,80}$/.test(row.wallpaper_id) ? row.wallpaper_id : '', settings: parseStoredJson(row.settings_json, {}), updated_at: row.updated_at, is_device_override: Boolean(override) } : { wallpaper_id:'',settings:{},is_device_override:false });
    }
    if (action === 'wallpaper' && method === 'PUT') {
      const body = await readJson(request);
      const wallpaperId = typeof body.wallpaper_id === 'string' ? body.wallpaper_id : '';
      if (wallpaperId !== '' && !/^custom:[A-Za-z0-9_-]{20,80}$/.test(wallpaperId)) error(400, '壁纸选择无效。');
      if (wallpaperId.startsWith('custom:') && !await first(db, "SELECT id FROM media_assets WHERE id=? AND kind='image'", wallpaperId.slice(7))) error(404, '找不到当前班级中的壁纸图片。');
      const candidate = body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings) ? body.settings : {};
      const fit = ['cover','contain','blur'].includes(candidate.fit) ? candidate.fit : 'cover';
      const focusX = Math.max(0, Math.min(100, Number(candidate.focus_x ?? 50)));
      const focusY = Math.max(0, Math.min(100, Number(candidate.focus_y ?? 50)));
      const overlay = Math.max(0, Math.min(0.8, Number(candidate.overlay ?? 0.24)));
      if (![focusX,focusY,overlay].every(Number.isFinite)) error(400, '壁纸显示参数无效。');
      const now = timestamp(); const settings = { fit, focus_x: focusX, focus_y: focusY, overlay };
      await run(rootDb, `INSERT INTO device_wallpaper_overrides(terminal_id,class_id,wallpaper_id,settings_json,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(terminal_id) DO UPDATE SET class_id=excluded.class_id,wallpaper_id=excluded.wallpaper_id,settings_json=excluded.settings_json,updated_at=excluded.updated_at`,
        terminalId, requestedClassId, wallpaperId, JSON.stringify(settings), now);
      await logAction(db, 'device.wallpaper', terminalId, { wallpaper_id: wallpaperId });
      return json({ terminal_id: terminalId, wallpaper_id: wallpaperId, settings, updated_at: now, is_device_override: true }, 200, '终端壁纸已更新。');
    }
    if (action === 'wallpaper' && method === 'DELETE') {
      await run(rootDb, 'DELETE FROM device_wallpaper_overrides WHERE terminal_id=? AND class_id=?', terminalId, requestedClassId);
      await logAction(db, 'device.wallpaper.inherit', terminalId, {});
      return json({ terminal_id: terminalId, inherited: true }, 200, '终端已恢复继承班级壁纸。');
    }
    if (method === 'PUT' && !action) {
      const body = await readJson(request);
      const name = typeof body.terminal_name === 'string' ? body.terminal_name.trim() : '';
      if (!name || name.length > 80) error(400, '终端名称需为 1 至 80 个字符。');
      await run(rootDb, 'UPDATE class_devices SET terminal_name=?,updated_at=? WHERE terminal_id=? AND class_id=?', name, timestamp(), terminalId, requestedClassId);
      await run(db, 'UPDATE display_terminals SET terminal_name=? WHERE terminal_id=?', name, terminalId);
      await logAction(db, 'device.rename', terminalId, { terminal_name: name });
      return json({ terminal_id: terminalId, terminal_name: name }, 200, '终端名称已更新。');
    }
    if(method==='POST'&&action==='move'){
      const body=await readJson(request),targetClassId=typeof body.target_class_id==='string'?body.target_class_id:'';
      if(!/^[A-Za-z0-9_-]{3,80}$/.test(targetClassId))error(400,'目标班级无效。');
      if(targetClassId===requestedClassId)error(409,'终端已经属于当前班级。');
      const targetClass=await first(rootDb,'SELECT class_id,name,status FROM classes WHERE class_id=?',targetClassId);
      if(!targetClass)error(404,'找不到目标班级。');
      if(targetClass.status!=='active')error(409,'目标班级已归档，请先恢复后再转移终端。');
      const now=timestamp();
      await run(rootDb,'UPDATE class_devices SET class_id=?,updated_at=? WHERE terminal_id=? AND class_id=?',targetClassId,now,terminalId,requestedClassId);
      const targetDb=classDb(rootDb,targetClassId);
      // Keep the terminal row visible to class-scoped adapters as well. On the
      // CloudBase shared schema this is an idempotent upsert of the root row;
      // local/D1 class adapters keep a scoped projection for the FK used by
      // per-terminal display state.
      await run(targetDb,`INSERT INTO classes(class_id,name,class_code,notes,status,created_at,updated_at)
        VALUES(?,?,'','',?,?,?) ON CONFLICT(class_id) DO NOTHING`,targetClassId,targetClass.name,targetClass.status,now,now);
      await run(targetDb,`INSERT INTO class_devices(terminal_id,class_id,terminal_name,credential_hash,status,first_seen,last_seen,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(terminal_id) DO UPDATE SET class_id=excluded.class_id,terminal_name=excluded.terminal_name,
        credential_hash=excluded.credential_hash,status=excluded.status,first_seen=excluded.first_seen,last_seen=excluded.last_seen,updated_at=excluded.updated_at`,
        terminalId,targetClassId,device.terminal_name,device.credential_hash,device.status,device.first_seen,device.last_seen,device.created_at,now);
      const [history,targetState]=await Promise.all([
        first(db,'SELECT terminal_kind,last_seen,terminal_name,first_seen,resolution,user_agent,uptime_seconds,latency_ms FROM display_terminals WHERE terminal_id=? AND terminal_kind=\'screen\'',terminalId),
        readDeviceDisplayState(targetDb,terminalId)
      ]);
      try{
        await run(targetDb,`INSERT INTO display_terminals(terminal_id,terminal_kind,terminal_name,first_seen,last_seen,entry_id,current_page,mode,config_revision,control_revision,resolution,user_agent,applied_config_revision,applied_control_revision,uptime_seconds,latency_ms,interaction_state_json)
          VALUES(?,'screen',?,?,?,NULL,1,?,?,?,?,?,0,0,?,?,'{}')
          ON CONFLICT(class_id,terminal_id) DO UPDATE SET terminal_kind='screen',terminal_name=excluded.terminal_name,
          first_seen=CASE WHEN display_terminals.first_seen='' THEN excluded.first_seen ELSE display_terminals.first_seen END,
          last_seen=excluded.last_seen,entry_id=NULL,current_page=1,mode=excluded.mode,config_revision=excluded.config_revision,
          control_revision=excluded.control_revision,resolution=excluded.resolution,user_agent=excluded.user_agent,
          applied_config_revision=0,applied_control_revision=0,uptime_seconds=excluded.uptime_seconds,latency_ms=excluded.latency_ms,
          interaction_state_json='{}'`,
          terminalId,device.terminal_name,history?.first_seen||device.first_seen||now,history?.last_seen||device.last_seen||now,
          targetState.settings.mode,targetState.config_revision,targetState.control.revision,history?.resolution||'',history?.user_agent||'',
          Number(history?.uptime_seconds||0),history?.latency_ms==null?null:Number(history.latency_ms));
      }catch(cause){
        await run(rootDb,'UPDATE class_devices SET class_id=?,updated_at=? WHERE terminal_id=? AND class_id=?',requestedClassId,timestamp(),terminalId,targetClassId).catch(()=>{});
        throw cause;
      }
      await retireDeviceFromClass(db, terminalId, now, rootDb, requestedClassId);
      await logAction(db,'device.move',terminalId,{from_class_id:requestedClassId,to_class_id:targetClassId,target_class_name:targetClass.name,terminal_name:device.terminal_name});
      return json({terminal_id:terminalId,from_class_id:requestedClassId,to_class_id:targetClassId,status:device.status,moved_at:now},200,`终端已转移至“${targetClass.name}”。`);
    }
    if (method === 'POST' && action === 'unbind') {
      if (device.status !== 'bound') error(409, '该终端已经解除绑定。');
      const now = timestamp();
      await run(rootDb, "UPDATE class_devices SET status='unbound',credential_hash=NULL,updated_at=? WHERE terminal_id=? AND class_id=?", now, terminalId, requestedClassId);
      await retireDeviceFromClass(db, terminalId, now, rootDb, requestedClassId);
      await logAction(db, 'device.unbind', terminalId, { terminal_name: device.terminal_name });
      return json({ terminal_id: terminalId, status: 'unbound', unbound_at: now }, 200, '终端已解除绑定，历史展示记录已保留。');
    }
    if (method === 'DELETE' && !action) {
      if (device.status === 'bound') error(409, '请先解除终端与班级的绑定，再删除设备记录。');
      const now=timestamp();
      await run(rootDb, 'DELETE FROM class_devices WHERE terminal_id=? AND class_id=? AND status=\'unbound\'', terminalId, requestedClassId);
      await logAction(db, 'device.delete', terminalId, { terminal_name: device.terminal_name, status: device.status, deleted_at: now, history_retained: true });
      return json({ terminal_id: terminalId, deleted: true, history_retained: true, deleted_at: now }, 200, '设备记录已删除；终端历史数据保留。');
    }
  }

  if (path === '/api/admin/workspace/preferences' && method === 'GET') {
    const row = await first(db, 'SELECT quick_tools_json,search_history_json,course_templates_json,updated_at FROM workspace_preferences WHERE id=1');
    return json({ quick_tools: parseStoredJson(row?.quick_tools_json, []), search_history: parseStoredJson(row?.search_history_json, []), course_templates:parseStoredJson(row?.course_templates_json,[]), updated_at: row?.updated_at || null });
  }
  if (path === '/api/admin/workspace/preferences' && method === 'PUT') {
    const body = await readJson(request);
    const previous = await first(db, 'SELECT * FROM workspace_preferences WHERE id=1');
    const quickTools = body.quick_tools === undefined ? parseStoredJson(previous?.quick_tools_json, []) : body.quick_tools;
    const searchHistory = body.search_history === undefined ? parseStoredJson(previous?.search_history_json, []) : body.search_history;
    if (!Array.isArray(quickTools) || quickTools.length > 12 || quickTools.some(id => !TOOL_IDS.has(id)) || new Set(quickTools).size !== quickTools.length) error(400, '快捷工具列表无效。');
    if (!Array.isArray(searchHistory) || searchHistory.length > 12 || searchHistory.some(item => typeof item !== 'string' || item.length > 100)) error(400, '搜索历史无效。');
    const updated = timestamp();
    await run(db, `INSERT INTO workspace_preferences(id,quick_tools_json,recent_items_json,search_history_json,updated_at) VALUES(1,?,?,?,?)
      ON CONFLICT(class_id,id) DO UPDATE SET quick_tools_json=excluded.quick_tools_json,recent_items_json=excluded.recent_items_json,search_history_json=excluded.search_history_json,updated_at=excluded.updated_at`,
      JSON.stringify(quickTools), '[]', JSON.stringify(searchHistory), updated);
    return json({ quick_tools: quickTools, search_history: searchHistory, updated_at: updated }, 200, '工作台设置已保存。');
  }

  if(path==='/api/admin/course-templates'&&method==='GET'){
    const row=await first(db,'SELECT course_templates_json FROM workspace_preferences WHERE id=1');
    return json(parseStoredJson(row?.course_templates_json,[]));
  }
  if(path==='/api/admin/course-templates'&&method==='POST'){
    const body=await readJson(request),name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>80)error(400,'课程表模板名称为必填项，最多 80 个字符。');
    if(!Array.isArray(body.courses)||body.courses.length>350)error(400,'课程表模板最多保存 350 条课程安排。');
    const courses=body.courses.map(validateCourse),occupied=new Map();
    for(const course of courses){const list=occupied.get(course.weekday)||[];const conflict=list.find(item=>item.start_time<course.end_time&&item.end_time>course.start_time);if(conflict)error(409,`星期${course.weekday}的“${course.title}”与“${conflict.title}”时间重叠。`);list.push(course);occupied.set(course.weekday,list);}
    const current=await first(db,'SELECT quick_tools_json,recent_items_json,search_history_json,course_templates_json,updated_at FROM workspace_preferences WHERE id=1');
    const templates=parseStoredJson(current?.course_templates_json,[]);
    const template={id:`ct_${randomToken(9)}`,name,courses,created_at:timestamp()};
    templates.unshift(template);if(templates.length>30)templates.length=30;
    const updated=timestamp();
    await run(db,`INSERT INTO workspace_preferences(id,quick_tools_json,recent_items_json,search_history_json,course_templates_json,updated_at) VALUES(1,?,?,?,?,?)
      ON CONFLICT(class_id,id) DO UPDATE SET course_templates_json=excluded.course_templates_json,updated_at=excluded.updated_at`,
      String(current?.quick_tools_json||'[]'),String(current?.recent_items_json||'[]'),String(current?.search_history_json||'[]'),JSON.stringify(templates),updated);
    await logAction(db,'course.template.create',template.id,{name,courses:courses.length});
    return json(template,201,'课程表模板已保存。');
  }
  const courseTemplateRoute=path.match(/^\/api\/admin\/course-templates\/([A-Za-z0-9_-]{4,40})(?:\/(apply))?$/);
  if(courseTemplateRoute&&method==='DELETE'){
    const row=await first(db,'SELECT quick_tools_json,recent_items_json,search_history_json,course_templates_json,updated_at FROM workspace_preferences WHERE id=1');
    const templates=parseStoredJson(row?.course_templates_json,[]),next=templates.filter(item=>item.id!==courseTemplateRoute[1]);
    if(next.length===templates.length)error(404,'课程表模板不存在。');
    await run(db,'UPDATE workspace_preferences SET course_templates_json=?,updated_at=? WHERE id=1',JSON.stringify(next),timestamp());
    await logAction(db,'course.template.delete',courseTemplateRoute[1],{});return json({id:courseTemplateRoute[1]},200,'课程表模板已删除。');
  }
  if(courseTemplateRoute&&courseTemplateRoute[2]==='apply'&&method==='POST'){
    const body=await readJson(request);if(body.confirm_replace!==true)error(400,'应用课程表模板需要明确确认覆盖整周课程。');
    const row=await first(db,'SELECT course_templates_json FROM workspace_preferences WHERE id=1');
    const template=parseStoredJson(row?.course_templates_json,[]).find(item=>item.id===courseTemplateRoute[1]);if(!template)error(404,'课程表模板不存在。');
    const courses=template.courses.map(validateCourse),statements=[db.prepare('DELETE FROM class_schedule')],now=timestamp();
    for(const course of courses)statements.push(db.prepare('INSERT INTO class_schedule(weekday,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(course.weekday,course.title,course.start_time,course.end_time,course.notes,now,now));
    await db.batch(statements);await logAction(db,'course.template.apply',courseTemplateRoute[1],{name:template.name,courses:courses.length});
    return json({id:template.id,name:template.name,count:courses.length},200,'课程表模板已应用。');
  }

  if (path === '/api/admin/search/global' && method === 'GET') {
    const query = (url.searchParams.get('q') || '').trim().slice(0, 100);
    if (!query) return json({ query, groups: [] });
    const [entries, drafts, scheduled, courses, tasks, announcements, layouts, scenarios, plans, specialCourses] = await Promise.all([
      all(db, "SELECT id,title,date,'正式知识点' AS type,'library' AS view FROM knowledge_entries WHERE status='published' AND (instr(lower(title),lower(?))>0 OR instr(lower(content),lower(?))>0 OR instr(lower(date),lower(?))>0) ORDER BY date DESC LIMIT 10", query, query, query),
      all(db, "SELECT id,title,date,'草稿' AS type,'drafts' AS view FROM knowledge_drafts WHERE instr(lower(title),lower(?))>0 OR instr(lower(content),lower(?))>0 OR instr(lower(date),lower(?))>0 ORDER BY updated_at DESC LIMIT 8", query, query, query),
      all(db, "SELECT id,title,date,'待发布' AS type,'scheduled' AS view FROM scheduled_entries WHERE status IN ('pending','conflict') AND (instr(lower(title),lower(?))>0 OR instr(lower(content),lower(?))>0) ORDER BY publish_at LIMIT 8", query, query),
      all(db, "SELECT id,title,'课程表' AS type,'courses' AS view FROM class_schedule WHERE instr(lower(title),lower(?))>0 OR instr(lower(notes),lower(?))>0 LIMIT 6", query, query),
      all(db, "SELECT t.id,t.title,'学习任务' AS type,'tasks' AS view FROM learning_tasks t WHERE t.archived_at='' AND t.deleted_at='' AND (instr(lower(t.title),lower(?))>0 OR instr(lower(t.content),lower(?))>0 OR EXISTS(SELECT 1 FROM knowledge_subjects ks WHERE ks.class_id=t.class_id AND ks.id=t.subject_id AND instr(lower(ks.name),lower(?))>0)) LIMIT 6", query, query, query),
      all(db, "SELECT id,title,'班级公告' AS type,'announcements' AS view FROM classroom_announcements WHERE instr(lower(title),lower(?))>0 OR instr(lower(content),lower(?))>0 LIMIT 6", query, query),
      all(db, "SELECT id,name AS title,'信息布局' AS type,'layouts' AS view FROM information_layouts WHERE instr(lower(name),lower(?))>0 LIMIT 4", query),
      all(db, "SELECT id,name AS title,'场景预设' AS type,'scenarios' AS view FROM display_scenarios WHERE instr(lower(name),lower(?))>0 LIMIT 4", query),
      all(db, "SELECT id,name AS title,'展示计划' AS type,'plans' AS view FROM display_plans WHERE instr(lower(name),lower(?))>0 LIMIT 4", query),
      all(db, "SELECT id,title,schedule_date AS date,CASE WHEN action='cancel' THEN '取消课程' ELSE '临时调课' END AS type,'special-schedule' AS view FROM class_schedule_specials WHERE instr(lower(title),lower(?))>0 OR instr(lower(notes),lower(?))>0 OR instr(lower(schedule_date),lower(?))>0 ORDER BY schedule_date DESC LIMIT 6", query, query, query)
    ]);
    const catalog = [
      { id:'timers', title:'课堂计时', type:'教学工具', view:'timers' }, { id:'whiteboard', title:'电子白板', type:'教学工具', view:'whiteboard' },
      { id:'courses', title:'课程表', type:'教学工具', view:'courses' }, { id:'tasks', title:'学习任务', type:'教学工具', view:'tasks' },
      { id:'announcements', title:'班级公告', type:'教学工具', view:'announcements' }, { id:'layouts', title:'信息布局', type:'展示设置', view:'layouts' },
      { id:'plans', title:'自动展示计划', type:'展示设置', view:'plans' }, { id:'scenarios', title:'场景预设', type:'展示设置', view:'scenarios' },
      { id:'settings', title:'系统设置', type:'设置', view:'settings' }
    ].filter(item => item.title.toLowerCase().includes(query.toLowerCase()));
    const groups = [
      { type:'知识内容', items:[...entries,...drafts,...scheduled] }, { type:'教学工具', items:[...courses,...tasks,...announcements,...specialCourses] },
      { type:'展示与设置', items:[...layouts,...scenarios,...plans,...catalog] }
    ].filter(group => group.items.length);
    return json({ query, groups });
  }

  if (path === '/api/admin/schedule-specials' && method === 'GET') {
    const date = url.searchParams.get('date');
    if (date && !isValidDate(date)) error(400, '临时调课日期无效。');
    return json(await all(db, `SELECT id,schedule_date,action,course_id,title,start_time,end_time,notes,created_at,updated_at FROM class_schedule_specials${date ? ' WHERE schedule_date=?' : ''} ORDER BY schedule_date DESC,start_time,id`, ...(date ? [date] : [])));
  }
  if (path === '/api/admin/schedule-specials' && method === 'POST') {
    const body = await readJson(request);
    if (!isValidDate(body.schedule_date) || !['add','cancel'].includes(body.action)) error(400, '临时调课日期或类型无效。');
    let item;
    if (body.action === 'cancel') {
      const courseId = validId(body.course_id);
      const course = courseId ? await first(db, 'SELECT id,title FROM class_schedule WHERE id=?', courseId) : null;
      if (!course) error(400, '要取消的固定课程不存在。');
      item = { schedule_date:body.schedule_date, action:'cancel', course_id:courseId, title:course.title, start_time:'', end_time:'', notes:'' };
    } else {
      const value = validateCourse({ weekday:1, title:body.title, start_time:body.start_time, end_time:body.end_time, notes:body.notes || '' });
      item = { schedule_date:body.schedule_date, action:'add', course_id:0, ...value };
      const currentState=await readDisplayState(db);let specialWeekday;try{specialWeekday=localCalendarParts(new Date(`${body.schedule_date}T12:00:00Z`),currentState.settings.time_zone||'Asia/Shanghai').weekday;}catch{specialWeekday=localCalendarParts(new Date(`${body.schedule_date}T12:00:00Z`),'UTC').weekday;}
      const conflict = await first(db, `SELECT title FROM class_schedule WHERE weekday=? AND start_time<? AND end_time>? LIMIT 1`, specialWeekday, item.end_time, item.start_time);
      if (conflict && !body.allow_conflict) error(409, `与固定课程“${conflict.title}”冲突。`, { conflict:true, confirmation_required:true });
    }
    const now = timestamp();
    const inserted = await run(db, 'INSERT INTO class_schedule_specials(schedule_date,action,course_id,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
      item.schedule_date,item.action,item.course_id,item.title,item.start_time,item.end_time,item.notes,now,now);
    const id = Number(inserted.meta.last_row_id);
    await logAction(db, 'schedule.special.create', id, { date:item.schedule_date, action:item.action });
    return json({ id, ...item, created_at:now, updated_at:now },201,'临时课程安排已保存。');
  }
  const specialRoute = path.match(/^\/api\/admin\/schedule-specials\/(\d+)$/);
  if (specialRoute && method === 'DELETE') {
    const id = validId(specialRoute[1]);
    const item = await first(db, 'SELECT id,schedule_date FROM class_schedule_specials WHERE id=?', id);
    if (!item) error(404, '临时课程安排不存在。');
    await run(db, 'DELETE FROM class_schedule_specials WHERE id=?', id);
    await logAction(db, 'schedule.special.delete', id, { date:item.schedule_date });
    return json({ id },200,'临时课程安排已删除。');
  }

  if (path === '/api/admin/information-layouts' && method === 'GET') {
    const rows = await all(db, 'SELECT id,name,preset,widgets_json,active,created_at,updated_at FROM information_layouts ORDER BY active DESC,updated_at DESC,id DESC');
    return json(rows.map(row => ({ ...row,id:Number(row.id),active:Boolean(Number(row.active)),widgets:parseStoredJson(row.widgets_json,[]) })));
  }
  if (path === '/api/admin/information-layouts' && method === 'POST') {
    const body = await readJson(request);
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 120) error(400, '布局名称为必填项，最多 120 个字符。');
    const widgets = validateInformationWidgets(body.widgets || []);
    const preset = ['main-aside','columns','single','custom'].includes(body.preset) ? body.preset : 'custom';
    const now = timestamp();
    const inserted = await run(db, 'INSERT INTO information_layouts(name,preset,widgets_json,active,created_at,updated_at) VALUES(?,?,?,0,?,?)', body.name.trim(),preset,JSON.stringify(widgets),now,now);
    const id = Number(inserted.meta.last_row_id);
    await logAction(db, 'information.layout.create', id, { name:body.name.trim(), widgets:widgets.length });
    return json({ id,name:body.name.trim(),preset,widgets,active:false,created_at:now,updated_at:now },201,'信息布局已保存。');
  }
  if(path==='/api/admin/information-layouts/apply'&&method==='POST'){
    const body=await readJson(request),layoutId=validId(body.layout_id);
    if(!layoutId)error(400,'请选择要应用的布局。');
    const targets=Array.isArray(body.terminal_ids)?[...new Set(body.terminal_ids)]:[];
    if(!targets.length||targets.length>50||targets.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(id)))error(400,'请选择 1 至 50 台有效大屏。');
    const row=await first(db,'SELECT id,name,preset,widgets_json,updated_at FROM information_layouts WHERE id=?',layoutId);
    if(!row)error(404,'信息布局不存在。');
    const widgets=validateInformationWidgets(parseStoredJson(row.widgets_json,[]));
    const valid=await all(rootDb,`SELECT terminal_id,terminal_name FROM class_devices WHERE class_id=? AND status='bound' AND terminal_id IN (${targets.map(()=>'?').join(',')})`,requestedClassId,...targets);
    const validIds=new Set(valid.map(item=>item.terminal_id));
    if(targets.some(id=>!validIds.has(id)))error(409,'部分目标大屏已解除绑定或不属于当前班级，请刷新设备列表。');
    const results=[];
    for(const terminalId of targets){
      const previous=await readDeviceDisplayState(db,terminalId);
      const config={id:`layout_${row.id}`,name:row.name,preset:row.preset,revision:Number(previous.config_revision||0)+1,widgets,updated_at:timestamp()};
      const settings=validateDisplaySettings({...previous.settings,mode:'information',information_layout_config:config},previous.settings);
      const command=await saveDisplaySettingsCommand(db,previous,settings,'settings',terminalId);
      const terminal=await first(db,'SELECT last_seen FROM display_terminals WHERE terminal_id=?',terminalId);
      const age=terminal?.last_seen?Date.now()-Date.parse(terminal.last_seen):Infinity;
      results.push({terminal_id:terminalId,terminal_name:valid.find(item=>item.terminal_id===terminalId)?.terminal_name||'教室大屏',status:age<=30000?'PENDING':'OFFLINE',revision:config.revision,command});
    }
    await logAction(db,'information.layout.batch_apply',layoutId,{terminal_ids:targets,count:targets.length,name:row.name});
    return json({layout_id:layoutId,devices:results},202,'布局已分别保存到目标大屏，等待在线设备确认应用。');
  }
  const layoutRoute = path.match(/^\/api\/admin\/information-layouts\/(\d+)(?:\/(activate))?$/);
  if (layoutRoute && method === 'PUT') {
    const id = validId(layoutRoute[1]);
    const row = await first(db, 'SELECT * FROM information_layouts WHERE id=?', id);
    if (!row) error(404, '信息布局不存在。');
    const now = timestamp();
    if (layoutRoute[2] === 'activate') {
      const requestedTerminalId=await selectedDisplayTargetId(request,rootDb,requestedClassId);
      if(requestedTerminalId){
        const previous=await readDeviceDisplayState(db,requestedTerminalId);
        const config={id:`layout_${row.id}`,name:row.name,preset:row.preset,revision:Number(previous.config_revision||0)+1,widgets:validateInformationWidgets(parseStoredJson(row.widgets_json,[])),updated_at:now};
        const settings=validateDisplaySettings({...previous.settings,mode:'information',information_layout_config:config},previous.settings);
        const command=await saveDisplaySettingsCommand(db,previous,settings,'settings',requestedTerminalId);
        await logAction(db,'information.layout.device_activate',id,{name:row.name,terminal_id:requestedTerminalId,revision:config.revision});
        return json({id,terminal_id:requestedTerminalId,command},200,'布局已发送至所选大屏，等待终端确认。');
      }
      const layouts = await all(db, 'SELECT id FROM information_layouts');
      const statements = [db.prepare('UPDATE information_layouts SET active=0')];
      for (const item of layouts) statements.push(db.prepare('UPDATE information_layouts SET active=?,updated_at=? WHERE id=?').bind(Number(item.id)===id?1:0,now,Number(item.id)));
      await db.batch(statements);
      const targetTerminalId = await getDisplayTargetId();
      const previous = targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db);
      const settings = validateDisplaySettings({ ...previous.settings, mode:'information' }, previous.settings);
      const command = await saveDisplaySettingsCommand(db, previous, settings, 'settings', targetTerminalId);
      await logAction(db,'information.layout.activate',id,{ name:row.name });
      return json({ id,command },200,'布局已应用，等待大屏确认。');
    }
    const body = await readJson(request);
    const name = body.name === undefined ? row.name : body.name;
    if (typeof name !== 'string' || !name.trim() || name.length > 120) error(400,'布局名称无效。');
    const widgets = validateInformationWidgets(body.widgets === undefined ? parseStoredJson(row.widgets_json,[]) : body.widgets);
    const preset = body.preset === undefined ? row.preset : body.preset;
    if (!['main-aside','columns','single','custom'].includes(preset)) error(400,'布局预设无效。');
    await run(db,'UPDATE information_layouts SET name=?,preset=?,widgets_json=?,updated_at=? WHERE id=?',name.trim(),preset,JSON.stringify(widgets),now,id);
    await logAction(db,'information.layout.update',id,{ widgets:widgets.length });
    return json({ id,name:name.trim(),preset,widgets,active:Boolean(Number(row.active)),updated_at:now },200,'信息布局已保存。');
  }
  if (layoutRoute && method === 'DELETE') {
    const id = validId(layoutRoute[1]);
    const row = await first(db,'SELECT id,name,active FROM information_layouts WHERE id=?',id);
    if (!row) error(404,'信息布局不存在。');
    await run(db,'DELETE FROM information_layouts WHERE id=?',id);
    await logAction(db,'information.layout.delete',id,{ name:row.name });
    return json({ id },200,'信息布局已删除。');
  }

  if (path === '/api/admin/display-plans' && method === 'GET') {
    const rows = await all(db,'SELECT * FROM display_plans ORDER BY enabled DESC,priority DESC,plan_date,start_time,id');
    return json(rows.map(row=>({ ...row,id:Number(row.id),priority:Number(row.priority),enabled:Boolean(Number(row.enabled)),weekdays:parseStoredJson(row.weekdays_json,[]),settings:parseStoredJson(row.settings_json,{}) })));
  }
  if (path === '/api/admin/display-plans' && method === 'POST') {
    const body = await readJson(request); const value=validatePlan(body); const now=timestamp();
    const overlaps=await all(db,'SELECT id,name,start_time,end_time,priority FROM display_plans WHERE enabled=1 AND start_time<? AND end_time>?',value.end_time,value.start_time);
    const inserted=await run(db,'INSERT INTO display_plans(name,weekdays_json,plan_date,start_time,end_time,priority,enabled,settings_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',value.name,JSON.stringify(value.weekdays),value.plan_date,value.start_time,value.end_time,value.priority,value.enabled?1:0,JSON.stringify(value.settings),now,now);
    const id=Number(inserted.meta.last_row_id); await logAction(db,'display.plan.create',id,{ name:value.name,conflicts:overlaps.map(row=>Number(row.id)) });
    return json({ id,...value,conflicts:overlaps.filter(row=>Number(row.priority)===value.priority) },201,'展示计划已保存。');
  }
  const planRoute=path.match(/^\/api\/admin\/display-plans\/(\d+)$/);
  if(planRoute&&['PUT','DELETE'].includes(method)){
    const id=validId(planRoute[1]); const row=await first(db,'SELECT * FROM display_plans WHERE id=?',id); if(!row)error(404,'展示计划不存在。');
    if(method==='DELETE'){await run(db,'DELETE FROM display_plans WHERE id=?',id);await logAction(db,'display.plan.delete',id,{name:row.name});return json({id},200,'展示计划已删除。');}
    const value=validatePlan(await readJson(request),row); const now=timestamp();
    await run(db,'UPDATE display_plans SET name=?,weekdays_json=?,plan_date=?,start_time=?,end_time=?,priority=?,enabled=?,settings_json=?,updated_at=? WHERE id=?',value.name,JSON.stringify(value.weekdays),value.plan_date,value.start_time,value.end_time,value.priority,value.enabled?1:0,JSON.stringify(value.settings),now,id);
    await logAction(db,'display.plan.update',id,{name:value.name}); return json({id,...value,updated_at:now},200,'展示计划已更新。');
  }

  if (path === '/api/admin/display-scenarios' && method === 'GET') {
    let rows=await all(db,'SELECT * FROM display_scenarios ORDER BY id');
    if(!rows.length){for(const item of scenarioDefaults()){const inserted=await run(db,'INSERT INTO display_scenarios(name,icon,settings_json,created_at,updated_at) VALUES(?,?,?,?,?)',item.name,item.icon,JSON.stringify(item.settings),item.created_at,item.updated_at);rows.push({id:Number(inserted.meta.last_row_id),name:item.name,icon:item.icon,settings_json:JSON.stringify(item.settings),created_at:item.created_at,updated_at:item.updated_at});}}
    return json(rows.map(row=>({...row,id:Number(row.id),settings:parseStoredJson(row.settings_json,{})})));
  }
  if(path==='/api/admin/display-scenarios'&&method==='POST'){
    const value=validateScenario(await readJson(request)); const now=timestamp();
    const inserted=await run(db,'INSERT INTO display_scenarios(name,icon,settings_json,created_at,updated_at) VALUES(?,?,?,?,?)',value.name,value.icon,JSON.stringify(value.settings),now,now);
    const id=Number(inserted.meta.last_row_id); await logAction(db,'display.scenario.create',id,{name:value.name}); return json({id,...value,created_at:now,updated_at:now},201,'场景已保存。');
  }
  const scenarioRoute=path.match(/^\/api\/admin\/display-scenarios\/(\d+)(?:\/(apply))?$/);
  if(scenarioRoute&&method==='PUT'){
    const id=validId(scenarioRoute[1]); const row=await first(db,'SELECT * FROM display_scenarios WHERE id=?',id);if(!row)error(404,'展示场景不存在。');
    if(scenarioRoute[2]==='apply'){
      const targetTerminalId=await getDisplayTargetId();const previous=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db); const requested=parseStoredJson(row.settings_json,{}); const settings=validateDisplaySettings({...previous.settings,...requested,active_plan_id:'',plan_base_settings:null},previous.settings);
      if(settings.countdown_status==='running'&&!settings.countdown_end_at&&settings.timer_type!=='date')settings.countdown_end_at=new Date(Date.now()+Math.max(30,Number(settings.countdown_remaining_seconds)||2700)*1000).toISOString();
      const command=await saveDisplaySettingsCommand(db,previous,settings,'settings',targetTerminalId); await logAction(db,'display.scenario.apply',id,{name:row.name,mode:settings.mode,target_terminal_id:targetTerminalId});return json({id,name:row.name,command},200,'场景已提交，等待大屏确认。');
    }
    const value=validateScenario(await readJson(request),row);const now=timestamp();await run(db,'UPDATE display_scenarios SET name=?,icon=?,settings_json=?,updated_at=? WHERE id=?',value.name,value.icon,JSON.stringify(value.settings),now,id);await logAction(db,'display.scenario.update',id,{name:value.name});return json({id,...value,updated_at:now},200,'场景已更新。');
  }
  if(scenarioRoute&&method==='DELETE'){const id=validId(scenarioRoute[1]);const row=await first(db,'SELECT id,name FROM display_scenarios WHERE id=?',id);if(!row)error(404,'展示场景不存在。');await run(db,'DELETE FROM display_scenarios WHERE id=?',id);await logAction(db,'display.scenario.delete',id,{name:row.name});return json({id},200,'场景已删除。');}

  if(path==='/api/admin/whiteboard/session'&&method==='POST'){
    const body=await readJson(request);const action=body.action;
    if(!['begin','renew','end'].includes(action))error(400,'远程白板会话操作无效。');
    const targetTerminalId=await getDisplayTargetId();
    if(!targetTerminalId)error(409,'请先选择要操作的大屏。');
    const terminal=await first(db,"SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?",targetTerminalId);
    const ownership=readWhiteboardOwnership(terminal);
    if(ownership.state==='DISCONNECTED')error(409,'教室大屏当前离线，远程笔迹无法发送。');
    const interaction=parseStoredJson(terminal.interaction_state_json,{});
    const sessionId=typeof body.session_id==='string'?body.session_id:'';
    if(action==='begin'){
      if(ownership.state==='LOCAL_ACTIVE')error(409,'正在使用白板');
      if(ownership.state==='REMOTE_ACTIVE'&&sessionId&&sessionId===interaction.whiteboard_remote_session_id){
        const expiresAt=new Date(Date.now()+30000).toISOString();interaction.whiteboard_remote_expires_at=expiresAt;
        await run(db,'UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?',JSON.stringify(interaction),terminal.terminal_id);
        const row=await first(db,'SELECT document_json,revision,updated_at FROM whiteboard_state WHERE id=1');
        return json({session_id:sessionId,expires_at:expiresAt,state:'REMOTE_ACTIVE',document:normalizeWhiteboardDocument(parseStoredJson(row?.document_json,{})),revision:Number(row?.revision||0)},200,'远程白板会话已恢复。',{ 'Cache-Control':'no-store' });
      }
      if(ownership.state==='REMOTE_ACTIVE')error(409,'另一台管理设备正在使用远程白板。');
      const nextSessionId=randomToken(18),expiresAt=new Date(Date.now()+30000).toISOString();
      interaction.whiteboard_local_active=false;interaction.whiteboard_remote_session_id=nextSessionId;interaction.whiteboard_remote_expires_at=expiresAt;interaction.whiteboard_state='REMOTE_ACTIVE';
      const row=await first(db,'SELECT document_json,revision FROM whiteboard_state WHERE id=1');
      const document=emptyWhiteboardSession(parseStoredJson(row?.document_json,{}));
      const revision=Number(row?.revision||0)+1,now=timestamp();
      await db.batch([
        db.prepare('UPDATE whiteboard_state SET document_json=?,revision=?,updated_at=? WHERE id=1').bind(JSON.stringify(document),revision,now),
        db.prepare('UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?').bind(JSON.stringify(interaction),terminal.terminal_id)
      ]);
      return json({session_id:nextSessionId,expires_at:expiresAt,state:'REMOTE_ACTIVE',document,revision},200,'远程白板已连接，新会话已初始化。',{ 'Cache-Control':'no-store' });
    }
    if(!sessionId||interaction.whiteboard_remote_session_id!==sessionId)error(409,'远程白板会话已失效。');
    if(action==='renew'){
      const expiresAt=new Date(Date.now()+30000).toISOString();interaction.whiteboard_remote_expires_at=expiresAt;interaction.whiteboard_state='REMOTE_ACTIVE';
      await run(db,'UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?',JSON.stringify(interaction),terminal.terminal_id);
      return json({session_id:sessionId,expires_at:expiresAt,state:'REMOTE_ACTIVE'},200,'远程白板连接已续期。',{ 'Cache-Control':'no-store' });
    }
    interaction.whiteboard_remote_session_id='';interaction.whiteboard_remote_expires_at='';interaction.whiteboard_state=ownership.local_active?'LOCAL_ACTIVE':'IDLE';
    const row=await first(db,'SELECT document_json,revision FROM whiteboard_state WHERE id=1');
    const document=emptyWhiteboardSession(parseStoredJson(row?.document_json,{}));
    const revision=Number(row?.revision||0)+1,now=timestamp();
    await db.batch([
      db.prepare('UPDATE whiteboard_state SET document_json=?,revision=?,updated_at=? WHERE id=1').bind(JSON.stringify(document),revision,now),
      db.prepare('UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?').bind(JSON.stringify(interaction),terminal.terminal_id)
    ]);
    return json({state:ownership.local_active?'LOCAL_ACTIVE':'IDLE',revision,document},200,'远程白板会话已结束，笔迹已清除并保留当前背景。',{ 'Cache-Control':'no-store' });
  }

  if(path==='/api/admin/whiteboard/status'&&method==='GET'){
    const row=await first(db,'SELECT revision,updated_at FROM whiteboard_state WHERE id=1');
    const targetTerminalId=await getDisplayTargetId();
    const terminal=targetTerminalId?await first(db,"SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?",targetTerminalId):null;
    return json({revision:Number(row?.revision||0),updated_at:row?.updated_at||null,target_terminal_id:targetTerminalId,ownership:readWhiteboardOwnership(terminal)},200,'白板状态已读取。',{'Cache-Control':'no-store'});
  }
  if(path==='/api/admin/whiteboard'&&method==='GET'){
    const row=await first(db,'SELECT document_json,revision,updated_at FROM whiteboard_state WHERE id=1');
    const targetTerminalId=await getDisplayTargetId();
    const terminal=targetTerminalId?await first(db,"SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?",targetTerminalId):null;
    return json({document:normalizeWhiteboardDocument(parseStoredJson(row?.document_json,{strokes:[],redo:[]})),revision:Number(row?.revision||0),updated_at:row?.updated_at||null,target_terminal_id:targetTerminalId,ownership:readWhiteboardOwnership(terminal)},200,'白板状态已读取。',{ 'Cache-Control':'no-store' });
  }
  if(path==='/api/admin/whiteboard'&&method==='POST'){
    const targetTerminalId=await getDisplayTargetId();
    if(!targetTerminalId)error(409,'请先选择要操作的大屏。');
    const body=await readJson(request);const row=await first(db,'SELECT document_json,revision FROM whiteboard_state WHERE id=1');
    const doc=normalizeWhiteboardDocument(parseStoredJson(row?.document_json,{strokes:[],redo:[]}));
    const operationId=typeof body.operation_id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(body.operation_id)?body.operation_id:'';
    if(operationId&&doc.operation_ids.includes(operationId))return json({document:doc,revision:Number(row?.revision||0),duplicate:true},200,'该白板操作已处理。');
    const terminal=await first(db,"SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?",targetTerminalId);
    const ownership=readWhiteboardOwnership(terminal);
    if(ownership.state==='LOCAL_ACTIVE'&&['push','undo','redo','clear','page_create','page_duplicate','page_select','page_delete','page_reorder','page_rename','background','rename','set_mode','annotation_push','annotation_undo','annotation_clear'].includes(body.action))error(409,'正在使用白板');
    if(body.action==='push'){
      const interaction=parseStoredJson(terminal?.interaction_state_json,{}),expiresAt=Date.parse(interaction.whiteboard_remote_expires_at||'');
      if(ownership.state==='DISCONNECTED')error(409,'教室大屏当前离线，远程笔迹无法发送。');
      if(typeof body.session_id!=='string'||body.session_id!==interaction.whiteboard_remote_session_id||!Number.isFinite(expiresAt)||expiresAt<=Date.now())error(409,'远程白板会话已过期，请重新开始书写。');
    }
    if(Number.isSafeInteger(Number(body.base_revision))&&Number(body.base_revision)!==Number(row?.revision||0))error(409,'白板已在其他设备更新，请先同步。',{revision:Number(row?.revision||0)});
    if(body.action==='push'){
      const latestTerminal=await first(db,"SELECT terminal_id,terminal_name,last_seen,interaction_state_json FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?",targetTerminalId);
      const latestOwnership=readWhiteboardOwnership(latestTerminal),latestInteraction=parseStoredJson(latestTerminal?.interaction_state_json,{}),latestExpiry=Date.parse(latestInteraction.whiteboard_remote_expires_at||'');
      if(latestOwnership.state==='LOCAL_ACTIVE')error(409,'正在使用白板');
      if(latestOwnership.state==='DISCONNECTED'||body.session_id!==latestInteraction.whiteboard_remote_session_id||!Number.isFinite(latestExpiry)||latestExpiry<=Date.now())error(409,'远程白板会话已过期，请重新开始书写。');
    }
    if(ownership.state==='REMOTE_ACTIVE'&&['push','undo','redo','clear','page_create','page_duplicate','page_select','page_delete','page_reorder','page_rename','background','rename','set_mode','annotation_push','annotation_undo','annotation_clear'].includes(body.action)){
      const activeSession=parseStoredJson(terminal?.interaction_state_json,{}).whiteboard_remote_session_id;
      if(!body.session_id||body.session_id!==activeSession)error(409,'另一台管理设备正在使用远程白板。');
    }
    if(body.action==='push'&&body.stroke?.tool==='image'){
      const asset=await first(db,"SELECT id FROM media_assets WHERE id=? AND kind='image' AND deleted_at IS NULL",String(body.stroke.media_id||''));
      if(!asset)error(409,'白板图片不属于当前班级或已移入回收站。');
    }
    applyWhiteboardOperation(doc,body);
    const revision=Number(row?.revision||0)+1,now=timestamp();
    if(operationId)doc.operation_ids=[...doc.operation_ids,operationId].slice(-200);
    await run(db,'UPDATE whiteboard_state SET document_json=?,revision=?,updated_at=? WHERE id=1',JSON.stringify(doc),revision,now);
    if(body.session_id&&terminal){const current=parseStoredJson((await first(db,'SELECT interaction_state_json FROM display_terminals WHERE terminal_id=?',terminal.terminal_id))?.interaction_state_json,{});if(current.whiteboard_remote_session_id===body.session_id){current.whiteboard_remote_expires_at=new Date(Date.now()+30000).toISOString();current.whiteboard_state='REMOTE_ACTIVE';await run(db,'UPDATE display_terminals SET interaction_state_json=? WHERE terminal_id=?',JSON.stringify(current),terminal.terminal_id);}}
    await logAction(db,`whiteboard.${body.action}`,null,{revision,strokes:doc.strokes.length,page_id:doc.active_page_id,operation_id:operationId||undefined});return json({document:doc,revision,updated_at:now},200,'白板内容已保存到服务端。');
  }
  if(path==='/api/admin/whiteboard/snapshots'&&method==='GET'){
    const rows=await all(db,'SELECT id,title,document_json,created_at FROM whiteboard_snapshots ORDER BY created_at DESC,id DESC LIMIT 100');
    return json(rows.map(row=>{const document=normalizeWhiteboardDocument(parseStoredJson(row.document_json,{strokes:[]}));return{id:Number(row.id),title:row.title,pages:document.pages.length,strokes:document.pages.reduce((sum,page)=>sum+page.strokes.length,0),created_at:row.created_at};}));
  }
  if(path==='/api/admin/whiteboard/snapshots'&&method==='POST'){
    const body=await readJson(request);const title=typeof body.title==='string'?body.title.trim():'';
    if(!title||title.length>120)error(400,'白板记录名称为必填项，最多 120 个字符。');
    const count=await first(db,'SELECT COUNT(*) AS count FROM whiteboard_snapshots');if(Number(count?.count||0)>=100)error(409,'白板记录已达到 100 条，请先删除不需要的记录。');
    const current=await first(db,'SELECT document_json FROM whiteboard_state WHERE id=1');const document=normalizeWhiteboardDocument(parseStoredJson(current?.document_json,{strokes:[],redo:[]}));
    const strokes=document.pages.reduce((sum,page)=>sum+page.strokes.length,0);
    const now=timestamp();const inserted=await run(db,'INSERT INTO whiteboard_snapshots(title,document_json,created_at) VALUES(?,?,?)',title,JSON.stringify(document),now);const id=Number(inserted.meta.last_row_id);
    await logAction(db,'whiteboard.snapshot.create',id,{title,strokes,pages:document.pages.length});return json({id,title,strokes,pages:document.pages.length,created_at:now},201,'白板记录已保存。');
  }
  const whiteboardSnapshotRoute=path.match(/^\/api\/admin\/whiteboard\/snapshots\/(\d+)(?:\/(restore))?$/);
  if(whiteboardSnapshotRoute&&method==='POST'&&whiteboardSnapshotRoute[2]==='restore'){
    const id=validId(whiteboardSnapshotRoute[1]);const body=await readJson(request);if(body.confirm!==true)error(400,'恢复白板记录需要明确确认。');
    const snapshot=await first(db,'SELECT id,title,document_json FROM whiteboard_snapshots WHERE id=?',id);if(!snapshot)error(404,'白板记录不存在。');
    const active=await first(db,'SELECT revision FROM whiteboard_state WHERE id=1');if(Number(body.base_revision)!==Number(active?.revision||0))error(409,'当前白板已在其他设备更新，请先同步。',{revision:Number(active?.revision||0)});
    const parsed=parseStoredJson(snapshot.document_json,null);if(!parsed||(!Array.isArray(parsed.strokes)&&!Array.isArray(parsed.pages)))error(409,'白板记录已损坏，无法恢复。');
    const document=normalizeWhiteboardDocument(parsed);document.operation_ids=[];document.pages.forEach(page=>{page.redo=[];page.clear_backup=[];page.clear_redo=false;});document.redo=[];
    const revision=Number(active?.revision||0)+1,now=timestamp();await run(db,'UPDATE whiteboard_state SET document_json=?,revision=?,updated_at=? WHERE id=1',JSON.stringify(document),revision,now);
    await logAction(db,'whiteboard.snapshot.restore',id,{title:snapshot.title,revision,pages:document.pages.length});return json({id,title:snapshot.title,document,revision,updated_at:now},200,'白板记录已恢复。');
  }
  if(whiteboardSnapshotRoute&&method==='DELETE'){
    const id=validId(whiteboardSnapshotRoute[1]);const row=await first(db,'SELECT id,title FROM whiteboard_snapshots WHERE id=?',id);if(!row)error(404,'白板记录不存在。');
    await run(db,'DELETE FROM whiteboard_snapshots WHERE id=?',id);await logAction(db,'whiteboard.snapshot.delete',id,{title:row.title});return json({id},200,'白板记录已删除。');
  }

  if (path === '/api/admin/courses' && method === 'GET') {
    return json(await all(db, 'SELECT id,weekday,title,start_time,end_time,notes,created_at,updated_at FROM class_schedule ORDER BY weekday,start_time,id'));
  }
  if(path==='/api/admin/courses/copy-day'&&method==='POST'){
    const body=await readJson(request),source=Number(body.source_weekday),target=Number(body.target_weekday);
    if(!Number.isInteger(source)||source<1||source>7||!Number.isInteger(target)||target<1||target>7||source===target)error(400,'请选择两个不同的星期。');
    const sourceCourses=await all(db,'SELECT title,start_time,end_time,notes FROM class_schedule WHERE weekday=? ORDER BY start_time,id',source);
    if(!sourceCourses.length)error(409,'源星期没有课程安排。');
    const existing=await all(db,'SELECT title,start_time,end_time FROM class_schedule WHERE weekday=? ORDER BY start_time,id',target);
    for(const item of sourceCourses){const conflict=existing.find(row=>row.start_time<item.end_time&&row.end_time>item.start_time);if(conflict)error(409,`复制被阻止：“${item.title}”与星期${target}的“${conflict.title}”时间冲突。`,{conflict_title:conflict.title});}
    const now=timestamp(),statements=sourceCourses.map(item=>db.prepare('INSERT INTO class_schedule(weekday,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind(target,item.title,item.start_time,item.end_time,item.notes,now,now));
    await db.batch(statements);await logAction(db,'course.day.copy',`${source}-${target}`,{count:sourceCourses.length});return json({source_weekday:source,target_weekday:target,count:sourceCourses.length},201,'整天课程已复制。');
  }
  const courseRoute = path.match(/^\/api\/admin\/courses\/(\d+)$/);
  if (courseRoute && ['PUT', 'DELETE'].includes(method)) {
    const id = validId(courseRoute[1]);
    const current = await first(db, 'SELECT id,weekday,title,start_time,end_time,notes FROM class_schedule WHERE id=?', id);
    if (!current) error(404, '课程安排不存在。');
    if (method === 'DELETE') {
      await run(db, 'DELETE FROM class_schedule WHERE id=?', id);
      await logAction(db, 'course.delete', id, { title: current.title, weekday: current.weekday });
      return json({ id }, 200, '课程安排已删除。');
    }
    const value = validateCourse(await readJson(request));
    const overlap = await first(db, `SELECT id,title FROM class_schedule WHERE weekday=? AND id<>? AND start_time<? AND end_time>? LIMIT 1`,
      value.weekday, id, value.end_time, value.start_time);
    if (overlap) error(409, `与“${overlap.title}”的时间冲突。`, { conflict_id: Number(overlap.id) });
    const now = timestamp();
    await run(db, 'UPDATE class_schedule SET weekday=?,title=?,start_time=?,end_time=?,notes=?,updated_at=? WHERE id=?',
      value.weekday, value.title, value.start_time, value.end_time, value.notes, now, id);
    await logAction(db, 'course.update', id, { title: value.title, weekday: value.weekday });
    return json({ id, ...value, updated_at: now }, 200, '课程安排已更新。');
  }
  if (path === '/api/admin/courses' && method === 'POST') {
    const value = validateCourse(await readJson(request));
    const overlap = await first(db, 'SELECT id,title FROM class_schedule WHERE weekday=? AND start_time<? AND end_time>? LIMIT 1', value.weekday, value.end_time, value.start_time);
    if (overlap) error(409, `与“${overlap.title}”的时间冲突。`, { conflict_id: Number(overlap.id) });
    const now = timestamp();
    const result = await run(db, 'INSERT INTO class_schedule(weekday,title,start_time,end_time,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
      value.weekday, value.title, value.start_time, value.end_time, value.notes, now, now);
    const id = Number(result.meta.last_row_id);
    await logAction(db, 'course.create', id, { title: value.title, weekday: value.weekday });
    return json({ id, ...value, created_at: now, updated_at: now }, 201, '课程安排已保存。');
  }

  if (path === '/api/admin/tasks' && method === 'GET') {
    const view = url.searchParams.get('view') || 'active';
    if (!['active','archived','trash'].includes(view)) error(400, '任务列表范围无效。');
    const scope = view === 'trash' ? "deleted_at<>''" : view === 'archived' ? "deleted_at='' AND archived_at<>''" : "deleted_at='' AND archived_at=''";
    return json(await all(db, `SELECT id,title,content,due_date,status,show_on_display,priority,pinned,subject_id,repeat_rule,recurrence_series_id,archived_at,deleted_at,created_at,updated_at
      FROM learning_tasks WHERE ${scope}
      ORDER BY CASE WHEN status='open' THEN 0 ELSE 1 END,pinned DESC,
        CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
        CASE WHEN due_date='' THEN 1 ELSE 0 END,due_date,updated_at DESC,id DESC`));
  }
  if (path === '/api/admin/tasks/batch' && method === 'POST') {
    const body = await readJson(request);
    const action = body.action;
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(validId).filter(Boolean))] : [];
    if (!['complete','reopen','archive','unarchive','trash','restore','permanent'].includes(action)) error(400, '请选择有效的批量任务操作。');
    if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 100 || ids.length !== body.ids.length) error(400, '一次可选择 1 至 100 条有效任务。');
    const results = [];
    for (const id of ids) results.push(await transitionTask(db, id, action));
    const succeeded = results.filter(item => item.success).length;
    return json({ action, requested: ids.length, succeeded, failed: ids.length - succeeded, results }, 200,
      ids.length === succeeded ? `已处理 ${succeeded} 项任务。` : `已处理 ${succeeded}/${ids.length} 项任务；失败项可查看明细后重试。`);
  }
  const taskActionRoute = path.match(/^\/api\/admin\/tasks\/(\d+)\/(archive|unarchive|restore|permanent)$/);
  if (taskActionRoute && ['POST','DELETE'].includes(method)) {
    const id = validId(taskActionRoute[1]);
    const action = taskActionRoute[2];
    if (action === 'permanent' && method !== 'DELETE' || action !== 'permanent' && method !== 'POST') error(405, '该任务操作不支持此请求方法。');
    const result = await transitionTask(db, id, action);
    if (!result.success) error(result.error.includes('不存在') ? 404 : 409, result.error);
    const message = ({ archive:'任务已归档。', unarchive:'任务已移出归档。', restore:'任务已恢复。', permanent:'任务已永久删除。' })[action];
    return json({ id, success: true, changed: Boolean(result.changed) }, 200, message);
  }
  const taskRoute = path.match(/^\/api\/admin\/tasks\/(\d+)$/);
  if (taskRoute && ['PUT', 'DELETE'].includes(method)) {
    const id = validId(taskRoute[1]);
    const current = await first(db, 'SELECT id,class_id,title,content,due_date,status,show_on_display,priority,pinned,subject_id,repeat_rule,recurrence_series_id,archived_at,deleted_at FROM learning_tasks WHERE id=?', id);
    if (!current) error(404, '学习任务不存在。');
    if (method === 'DELETE') {
      const result = await transitionTask(db, id, 'trash');
      if (!result.success) error(409, result.error);
      return json({ id, deleted_at: result.changed ? timestamp() : current.deleted_at }, 200, '任务已移入回收站。');
    }
    if (current.deleted_at) error(409, '回收站中的任务不能直接编辑，请先恢复。');
    const value = validateTask(await readJson(request), current);
    value.subject_id = await ensureSubject(db, activeClassId, value.subject_id);
    const now = timestamp();
    const statements = [db.prepare(`UPDATE learning_tasks SET title=?,content=?,due_date=?,status=?,show_on_display=?,priority=?,pinned=?,repeat_rule=?,recurrence_series_id=?,subject_id=?,updated_at=? WHERE id=?`)
      .bind(value.title, value.content, value.due_date, value.status, value.show_on_display, value.priority, value.pinned, value.repeat_rule, value.recurrence_series_id, value.subject_id, now, id)];
    if (current.status !== 'done' && value.status === 'done' && value.repeat_rule !== 'none') {
      const nextDueDate = nextTaskDueDate(value.repeat_rule, value.due_date);
      if (!nextDueDate) error(400, '重复任务的截止日期无效，无法生成下一周期。');
      statements.push(db.prepare(`INSERT INTO learning_tasks(class_id,title,content,due_date,status,show_on_display,priority,pinned,repeat_rule,recurrence_series_id,subject_id,created_at,updated_at)
        VALUES(?,?,?,?,'open',?,?,?,?,?,?,?,?) ON CONFLICT(class_id,recurrence_series_id,due_date) DO NOTHING`)
        .bind(current.class_id, value.title, value.content, nextDueDate, value.show_on_display, value.priority, value.pinned,
          value.repeat_rule, value.recurrence_series_id, value.subject_id, now, now));
    }
    statements.push(db.prepare('INSERT INTO system_logs(action,target,details,created_at) VALUES(?,?,?,?)')
      .bind('task.update', String(id), JSON.stringify({ title: value.title, status: value.status, priority: value.priority, pinned: value.pinned, repeat_rule: value.repeat_rule }), now));
    try { await db.batch(statements); }
    catch (cause) { console.error(`ClassNote task update failed (${id})`, String(cause?.message || cause)); error(500, '学习任务保存失败，请重试。'); }
    return json({ id, ...value, updated_at: now }, 200, '学习任务已更新。');
  }
  if (path === '/api/admin/tasks' && method === 'POST') {
    const value = validateTask(await readJson(request));
    value.subject_id = await ensureSubject(db, activeClassId, value.subject_id);
    const now = timestamp();
    const result = await run(db, 'INSERT INTO learning_tasks(title,content,due_date,status,show_on_display,priority,pinned,subject_id,repeat_rule,recurrence_series_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      value.title, value.content, value.due_date, value.status, value.show_on_display, value.priority, value.pinned, value.subject_id, value.repeat_rule, value.recurrence_series_id, now, now);
    const id = Number(result.meta.last_row_id);
    await logAction(db, 'task.create', id, { title: value.title });
    return json({ id, ...value, created_at: now, updated_at: now }, 201, '学习任务已保存。');
  }

  if (path === '/api/admin/announcements' && method === 'GET') {
    const trashView = url.searchParams.get('view') === 'trash';
    const deletedFilter = trashView ? "deleted_at<>''" : "deleted_at=''";
    const now = timestamp();
    const rows = await all(db, `SELECT id,title,content,
      CASE WHEN expires_at<>'' AND expires_at<=? THEN 'expired' WHEN paused_at<>'' THEN 'paused' ELSE status END AS status,status AS stored_status,
      scheduled_at,expires_at,published_at,publication_id,pinned,display_duration_seconds,reminder_enabled,reminder_duration_seconds,category,priority,display_style,
      paused_at,paused_remaining_seconds,deleted_at,created_at,updated_at
      FROM classroom_announcements WHERE ${deletedFilter}
      ORDER BY CASE WHEN paused_at<>'' THEN 1 WHEN status='published' THEN 0 WHEN status='scheduled' THEN 1 ELSE 2 END,
      pinned DESC,updated_at DESC,id DESC`, now);
    return json(rows);
  }
  const announcementRoute = path.match(/^\/api\/admin\/announcements\/(\d+)(?:\/(publish|stop|pause|resume|restore|permanent))?$/);
  if (announcementRoute) {
    const id = validId(announcementRoute[1]);
    const action = announcementRoute[2] || '';
    const current = await first(db, 'SELECT id,title,status,scheduled_at,expires_at,published_at,publication_id,display_duration_seconds,paused_at,paused_remaining_seconds,deleted_at,category,priority,display_style FROM classroom_announcements WHERE id=?', id);
    if (!current) error(404, '班级公告不存在。');
    if (method === 'DELETE' && !action) {
      if (current.deleted_at) error(409, '公告已经在回收站中。');
      const now = timestamp();
      await run(db, "UPDATE classroom_announcements SET deleted_at=?,updated_at=? WHERE id=? AND deleted_at=''", now, now, id);
      await logAction(db, 'announcement.trash', id, { title: current.title });
      return json({ id, deleted_at: now }, 200, '公告已移入回收站。');
    }
    if (method === 'DELETE' && action === 'permanent') {
      if (!current.deleted_at) error(409, '请先将公告移入回收站，再永久删除。');
      await run(db, 'DELETE FROM classroom_announcements WHERE id=? AND deleted_at<>\'\'', id);
      await logAction(db, 'announcement.delete.permanent', id, { title: current.title });
      return json({ id, deleted: true }, 200, '公告已永久删除。');
    }
    if (method === 'POST' && action === 'restore') {
      if (!current.deleted_at) error(409, '该公告不在回收站中。');
      const now = timestamp();
      const expired = Boolean(current.expires_at && current.expires_at <= now);
      const remainsPaused = !expired && Boolean(current.paused_at);
      const publishDue = !expired && !remainsPaused && current.status === 'scheduled' && current.scheduled_at && current.scheduled_at <= now;
      const status = expired ? 'expired' : current.display_style === 'admin_only' ? 'draft' : publishDue ? 'published' : current.status;
      const scheduledAt = publishDue ? '' : current.scheduled_at;
      const publishedAt = publishDue ? now : (current.published_at || '');
      const publicationId = publishDue ? randomToken(18) : current.publication_id;
      const pausedAt = expired ? '' : current.paused_at;
      const pausedRemaining = expired ? -1 : Number(current.paused_remaining_seconds);
      await run(db, 'UPDATE classroom_announcements SET status=?,scheduled_at=?,published_at=?,publication_id=?,paused_at=?,paused_remaining_seconds=?,deleted_at=\'\',updated_at=? WHERE id=?', status, scheduledAt, publishedAt, publicationId, pausedAt, pausedRemaining, now, id);
      await logAction(db, 'announcement.restore', id, { title: current.title, status });
      return json({ id, status: remainsPaused ? 'paused' : status, stored_status: status, deleted_at: '', paused_at: pausedAt }, 200,
        remainsPaused ? '公告已恢复到回收站前的暂停状态。' : status === 'published' ? '公告已恢复并开始展示。' : '公告已恢复。');
    }
    if (current.deleted_at) error(409, '请先从回收站恢复公告，再执行此操作。');
    if (method === 'POST' && action === 'pause') {
      if (current.paused_at) return json({ id, status: 'paused', paused_at: current.paused_at }, 200, '公告已经暂停。');
      if (!['published', 'scheduled'].includes(current.status)) error(409, '只有展示中或待展示的公告可以暂停。');
      const now = timestamp();
      if (current.expires_at && current.expires_at <= now) {
        await run(db, "UPDATE classroom_announcements SET status='expired',updated_at=? WHERE id=?", now, id);
        return json({ id, status: 'expired' }, 200, '公告已超过有效期，不能暂停。');
      }
      let remaining = -1;
      if (current.status === 'published' && Number(current.display_duration_seconds) > 0) {
        const publishedAt = Date.parse(current.published_at || '');
        remaining = Number.isFinite(publishedAt) ? Math.ceil((publishedAt + Number(current.display_duration_seconds) * 1000 - Date.now()) / 1000) : 0;
        if (remaining <= 0) {
          await run(db, "UPDATE classroom_announcements SET status='expired',updated_at=? WHERE id=?", now, id);
          return json({ id, status: 'expired' }, 200, '公告展示时长已结束，不能暂停。');
        }
      }
      const publicationId = current.status === 'published' ? (current.publication_id || `${id}:${current.published_at || ''}`) : current.publication_id;
      await run(db, 'UPDATE classroom_announcements SET paused_at=?,paused_remaining_seconds=?,publication_id=?,updated_at=? WHERE id=?', now, remaining, publicationId, now, id);
      await logAction(db, 'announcement.pause', id, { title: current.title, remaining_seconds: remaining });
      return json({ id, status: 'paused', stored_status: current.status, paused_at: now, paused_remaining_seconds: remaining }, 200, '公告已暂停；暂停期间冻结展示时长。');
    }
    if (method === 'POST' && action === 'resume') {
      if (!current.paused_at) error(409, '该公告当前没有暂停。');
      const now = timestamp();
      if (current.expires_at && current.expires_at <= now) {
        await run(db, "UPDATE classroom_announcements SET status='expired',paused_at='',paused_remaining_seconds=-1,updated_at=? WHERE id=?", now, id);
        await logAction(db, 'announcement.expire', id, { title: current.title, reason: 'absolute_expiry_while_paused' });
        return json({ id, status: 'expired', paused_at: '' }, 200, '公告已超过有效期，恢复后不会重新展示。');
      }
      let status = current.status;
      let scheduledAt = current.scheduled_at;
      let publishedAt = current.published_at;
      let publicationId = current.publication_id;
      if (status === 'scheduled' && scheduledAt && scheduledAt <= now) {
        status = 'published'; scheduledAt = ''; publishedAt = now; publicationId = randomToken(18);
      } else if (status === 'published' && Number(current.display_duration_seconds) > 0 && Number(current.paused_remaining_seconds) >= 0) {
        const duration = Number(current.display_duration_seconds);
        const remaining = Math.max(0, Math.min(duration, Number(current.paused_remaining_seconds)));
        const elapsed = duration - remaining;
        publishedAt = new Date(Date.now() - elapsed * 1000).toISOString();
      }
      await run(db, 'UPDATE classroom_announcements SET status=?,scheduled_at=?,published_at=?,publication_id=?,paused_at=\'\',paused_remaining_seconds=-1,updated_at=? WHERE id=?', status, scheduledAt, publishedAt, publicationId, now, id);
      await logAction(db, 'announcement.resume', id, { title: current.title, status });
      return json({ id, status, scheduled_at: scheduledAt, published_at: publishedAt, publication_id: publicationId, paused_at: '' }, 200, status === 'published' ? '公告已恢复展示。' : '公告已恢复，等待计划时间。');
    }
    if (method === 'POST' && action === 'publish') {
      const now = timestamp();
      if (current.display_style === 'admin_only') error(409, '仅管理端保存的公告不能发布到大屏，请先更改展示样式。');
      if (current.expires_at && current.expires_at <= now) error(409, '公告已超过有效期，请先修改有效时间。');
      const publicationId = randomToken(18);
      await run(db, "UPDATE classroom_announcements SET status='published',scheduled_at='',published_at=?,publication_id=?,paused_at='',paused_remaining_seconds=-1,updated_at=? WHERE id=?", now, publicationId, now, id);
      await logAction(db, 'announcement.publish', id, { title: current.title });
      return json({ id, status: 'published', published_at: now, publication_id: publicationId }, 200, '公告已发布到大屏。');
    }
    if (method === 'POST' && action === 'stop') {
      const now = timestamp();
      await run(db, "UPDATE classroom_announcements SET status='expired',paused_at='',paused_remaining_seconds=-1,updated_at=? WHERE id=?", now, id);
      await logAction(db, 'announcement.stop', id, { title: current.title });
      return json({ id, status: 'expired' }, 200, '大屏公告已结束。');
    }
    if (method === 'PUT' && !action) {
      const body = await readJson(request);
      const value = validateAnnouncement(body, current);
      const now = timestamp();
      const publishNow = body.publish_now === true;
      if (value.display_style === 'admin_only' && (publishNow || value.scheduled_at)) error(400, '仅管理端保存的公告不能设置立即展示或定时发布。');
      const preserveStatus = body.preserve_status === true;
      if (publishNow && value.expires_at && value.expires_at <= now) error(400, '立即展示的公告有效期必须晚于当前时间。');
      const scheduled = !publishNow && value.scheduled_at && value.scheduled_at > now;
      const status = value.display_style === 'admin_only' ? 'draft' : publishNow ? 'published' : preserveStatus ? current.status : scheduled ? 'scheduled' : current.status === 'published' ? 'published' : 'draft';
      const scheduledAt = status === 'scheduled' ? value.scheduled_at : '';
      const publishedAt = publishNow ? now : status === 'published' ? (current.published_at || now) : '';
      const publicationId = publishNow ? randomToken(18) : status === 'published' ? current.publication_id : '';
      const pausedAt = publishNow || !['published', 'scheduled'].includes(status) ? '' : current.paused_at;
      const pausedRemaining = !pausedAt || value.display_duration_seconds === 0
        ? -1
        : Number(current.paused_remaining_seconds) < 0
          ? value.display_duration_seconds
          : Math.max(0, Math.min(value.display_duration_seconds, Number(current.paused_remaining_seconds)));
      const updateStatement = db.prepare(`UPDATE classroom_announcements SET title=?,content=?,status=?,scheduled_at=?,expires_at=?,published_at=?,publication_id=?,pinned=?,display_duration_seconds=?,reminder_enabled=?,reminder_duration_seconds=?,category=?,priority=?,display_style=?,paused_at=?,paused_remaining_seconds=?,updated_at=? WHERE id=?`)
        .bind(value.title, value.content, status, scheduledAt, value.expires_at, publishedAt, publicationId, value.pinned, value.display_duration_seconds, value.reminder_enabled, value.reminder_duration_seconds, value.category, value.priority, value.display_style, pausedAt, pausedRemaining, now, id);
      if (publishNow) {
        const logStatement = db.prepare('INSERT INTO system_logs(action,target,details,created_at) VALUES(?,?,?,?)')
          .bind('announcement.update_publish', String(id), JSON.stringify({ title: value.title, status }), now);
        await db.batch([updateStatement, logStatement]);
      } else {
        await updateStatement.run();
        await logAction(db, 'announcement.update', id, { title: value.title, status });
      }
      return json({ id, ...value, scheduled_at: scheduledAt, published_at: publishedAt, publication_id: publicationId, status: pausedAt ? 'paused' : status, stored_status: status, paused_at: pausedAt, updated_at: now }, 200, publishNow ? '公告已保存并开始展示。' : '公告已更新。');
    }
    error(405, '公告操作无效。');
  }
  if (path === '/api/admin/announcements' && method === 'POST') {
    const body = await readJson(request);
    const value = validateAnnouncement(body);
    const now = timestamp();
    const publishNow = body.publish_now === true;
    if (value.display_style === 'admin_only' && (publishNow || value.scheduled_at)) error(400, '仅管理端保存的公告不能设置立即展示或定时发布。');
    if (publishNow && value.expires_at && value.expires_at <= now) error(400, '立即展示的公告有效期必须晚于当前时间。');
    const scheduled = !publishNow && value.scheduled_at && value.scheduled_at > now;
    const status = publishNow ? 'published' : scheduled ? 'scheduled' : 'draft';
    const scheduledAt = publishNow ? '' : value.scheduled_at;
    const publicationId = publishNow ? randomToken(18) : '';
    const result = await run(db, 'INSERT INTO classroom_announcements(title,content,status,scheduled_at,expires_at,published_at,publication_id,pinned,display_duration_seconds,reminder_enabled,reminder_duration_seconds,category,priority,display_style,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      value.title, value.content, status, scheduledAt, value.expires_at, publishNow ? now : '', publicationId, value.pinned, value.display_duration_seconds, value.reminder_enabled, value.reminder_duration_seconds, value.category, value.priority, value.display_style, now, now);
    const id = Number(result.meta.last_row_id);
    await logAction(db, publishNow ? 'announcement.create_publish' : 'announcement.create', id, { title: value.title, status });
    return json({ id, ...value, status, scheduled_at: scheduledAt, published_at: publishNow ? now : '', publication_id: publicationId, created_at: now, updated_at: now }, 201,
      publishNow ? '公告已保存并开始展示。' : scheduled ? '公告已加入定时发布。' : '公告已保存为草稿。');
  }

  if (path === '/api/admin/display/settings' && method === 'GET') {
    const targetTerminalId = await getDisplayTargetId();
    const state = projectExpiredCountdown(targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db));
    const rev = Number(state.config_revision || 0);
    return json({
      ...state,
      system: 'classic',
      schema_version: 2,
      revision: rev,
      config_revision: rev,
      scope: targetTerminalId ? 'terminal' : 'default',
      target_terminal_id: targetTerminalId || null,
      updated_at: state.updated_at || null,
      command: null
    }, 200, 'Classic OS 配置已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/wallpaper' && method === 'GET') {
    const row = await first(rootDb, 'SELECT wallpaper_id,settings_json,updated_at FROM class_wallpapers WHERE class_id=?', requestedClassId);
    return json(row ? { wallpaper_id: /^custom:[A-Za-z0-9_-]{20,80}$/.test(row.wallpaper_id) ? row.wallpaper_id : '', settings: parseStoredJson(row.settings_json, {}), updated_at: row.updated_at } : { wallpaper_id: '', settings: {}, updated_at: null });
  }
  if (path === '/api/admin/wallpaper' && method === 'PUT') {
    const body = await readJson(request);
    const wallpaperId = typeof body.wallpaper_id === 'string' ? body.wallpaper_id : '';
    if (wallpaperId !== '' && !/^custom:[A-Za-z0-9_-]{20,80}$/.test(wallpaperId)) error(400, '壁纸选择无效。');
    if (wallpaperId.startsWith('custom:') && !await first(db, "SELECT id FROM media_assets WHERE id=? AND kind='image'", wallpaperId.slice(7))) error(404, '找不到当前班级中的壁纸图片。');
    const candidate = body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings) ? body.settings : {};
    const fit = ['cover','contain','blur'].includes(candidate.fit) ? candidate.fit : 'cover';
    const focusX = Math.max(0, Math.min(100, Number(candidate.focus_x ?? 50)));
    const focusY = Math.max(0, Math.min(100, Number(candidate.focus_y ?? 50)));
    const overlay = Math.max(0, Math.min(0.8, Number(candidate.overlay ?? 0.24)));
    if (![focusX,focusY,overlay].every(Number.isFinite)) error(400, '壁纸显示参数无效。');
    const now = timestamp();
    const settings = { fit, focus_x: focusX, focus_y: focusY, overlay };
    await run(rootDb, `INSERT INTO class_wallpapers(class_id,wallpaper_id,settings_json,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(class_id) DO UPDATE SET wallpaper_id=excluded.wallpaper_id,settings_json=excluded.settings_json,updated_at=excluded.updated_at`,
      requestedClassId, wallpaperId, JSON.stringify(settings), now);
    await logAction(db, 'wallpaper.update', wallpaperId, { fit, overlay });
    return json({ wallpaper_id: wallpaperId, settings, updated_at: now }, 200, '班级桌面时钟壁纸已更新。');
  }
  if (path === '/api/admin/display/settings' && method === 'PUT') {
    const targetTerminalId = await getDisplayTargetId();
    const body = await readJson(request);
    const previousState = targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db);
    const current = previousState.settings;
    const settings = validateDisplaySettings(body.settings || body, current);
    const command = await saveDisplaySettingsCommand(db, previousState, settings, 'settings', targetTerminalId);
    await recordDisplayConfigHistory(db,session.sid,'settings',current,settings,targetTerminalId);
    await logAction(db, 'display.settings', null, { mode: settings.mode, theme: settings.theme });
    const state = targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db);
    const rev = Number(state.config_revision || 0);
    return json({
      ...state,
      system: 'classic',
      schema_version: 2,
      revision: rev,
      config_revision: rev,
      scope: targetTerminalId ? 'terminal' : 'default',
      target_terminal_id: targetTerminalId || null,
      updated_at: state.updated_at || timestamp(),
      command: command || null
    }, 200, targetTerminalId ? 'Classic OS 配置已保存，等待目标终端确认。' : 'Classic OS 班级默认配置已保存；未选择目标终端，本次未下发指令。');
  }
  if(path==='/api/admin/display-config/history'&&method==='GET'){
    const targetTerminalId=await getDisplayTargetId();const historySession=await readSession(request,db,env);const rows=historySession?await all(db,`SELECT id,action,from_settings_json,to_settings_json,is_undone,created_at FROM display_config_history WHERE actor_sid=? AND ${targetTerminalId?'target_terminal_id=?':'target_terminal_id IS NULL'} ORDER BY id DESC LIMIT 40`,...(targetTerminalId?[historySession.sid,targetTerminalId]:[historySession.sid])):[];
    return json(rows.map(row=>{const from=parseStoredJson(row.from_settings_json,{}),to=parseStoredJson(row.to_settings_json,{});return{id:Number(row.id),action:row.action,is_undone:Boolean(Number(row.is_undone)),created_at:row.created_at,from:{mode:from.mode,theme:from.theme},to:{mode:to.mode,theme:to.theme}};}));
  }
  if(path==='/api/admin/display-config/history/action'&&method==='POST'){
    const targetTerminalId=await getDisplayTargetId();const scopeSql=targetTerminalId?'target_terminal_id=?':'target_terminal_id IS NULL';const scopeArgs=targetTerminalId?[targetTerminalId]:[];const body=await readJson(request);if(!['undo','redo'].includes(body.action))error(400,'配置历史操作无效。');
    const row=body.action==='undo'
      ? await first(db,`SELECT * FROM display_config_history WHERE actor_sid=? AND is_undone=0 AND ${scopeSql} ORDER BY id DESC LIMIT 1`,session.sid,...scopeArgs)
      : await first(db,`SELECT * FROM display_config_history WHERE actor_sid=? AND is_undone=1 AND ${scopeSql} ORDER BY id ASC LIMIT 1`,session.sid,...scopeArgs);
    if(!row)error(409,body.action==='undo'?'没有可撤销的展示设置。':'没有可重做的展示设置。');
    const previous=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);const raw=parseStoredJson(body.action==='undo'?row.from_settings_json:row.to_settings_json,null);if(!raw||typeof raw!=='object')error(409,'展示配置历史记录已损坏。');
    const settings=validateDisplaySettings(raw,previous.settings);const command=await saveDisplaySettingsCommand(db,previous,settings,'settings',targetTerminalId);
    await run(db,'UPDATE display_config_history SET is_undone=? WHERE id=?',body.action==='undo'?1:0,Number(row.id));
    await logAction(db,`display.settings.${body.action}`,Number(row.id),{mode:settings.mode,theme:settings.theme});
    const state=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);state.command=command;state.history_id=Number(row.id);return json(state,200,body.action==='undo'?'已撤销上一项展示设置，等待终端确认。':'已重做展示设置，等待终端确认。');
  }
  if(path==='/api/admin/display-config/presets'&&method==='GET'){
    const rows=await all(db,'SELECT id,name,settings_json,created_at,updated_at FROM display_config_presets ORDER BY updated_at DESC,id DESC');
    return json(rows.map(row=>({id:Number(row.id),name:row.name,settings:parseStoredJson(row.settings_json,{}),created_at:row.created_at,updated_at:row.updated_at})));
  }
  if(path==='/api/admin/display-config/presets'&&method==='POST'){
    const body=await readJson(request);const name=typeof body.name==='string'?body.name.trim():'';if(!name||name.length>120)error(400,'预设名称为必填项，最多 120 个字符。');
    if(await first(db,'SELECT id FROM display_config_presets WHERE name=?',name))error(409,'该预设名称已存在。');
    const targetTerminalId=await getDisplayTargetId();const current=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);const settings=validateDisplaySettings(body.settings||current.settings,current.settings);const now=timestamp();
    const inserted=await run(db,'INSERT INTO display_config_presets(name,settings_json,created_at,updated_at) VALUES(?,?,?,?)',name,JSON.stringify(settings),now,now);const id=Number(inserted.meta.last_row_id);
    await logAction(db,'display.preset.create',id,{name});return json({id,name,settings,created_at:now,updated_at:now},201,'展示预设已保存。');
  }
  const displayPresetRoute=path.match(/^\/api\/admin\/display-config\/presets\/(\d+)(?:\/(apply))?$/);
  if(displayPresetRoute&&method==='POST'&&displayPresetRoute[2]==='apply'){
    const id=validId(displayPresetRoute[1]);const preset=await first(db,'SELECT id,name,settings_json FROM display_config_presets WHERE id=?',id);if(!preset)error(404,'展示预设不存在。');
    const targetTerminalId=await getDisplayTargetId();const previous=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);const settings=validateDisplaySettings(parseStoredJson(preset.settings_json,{}),previous.settings);const command=await saveDisplaySettingsCommand(db,previous,settings,'settings',targetTerminalId);
    await recordDisplayConfigHistory(db,session.sid,'preset',previous.settings,settings,targetTerminalId);await logAction(db,'display.preset.apply',id,{name:preset.name,mode:settings.mode,target_terminal_id:targetTerminalId});
    const state=targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);state.command=command;return json(state,200,'展示预设已应用，等待终端确认。');
  }
  if(displayPresetRoute&&['PUT','DELETE'].includes(method)){
    const id=validId(displayPresetRoute[1]);const preset=await first(db,'SELECT * FROM display_config_presets WHERE id=?',id);if(!preset)error(404,'展示预设不存在。');
    if(method==='DELETE'){await run(db,'DELETE FROM display_config_presets WHERE id=?',id);await logAction(db,'display.preset.delete',id,{name:preset.name});return json({id},200,'展示预设已删除。');}
    const body=await readJson(request);const name=body.name===undefined?preset.name:typeof body.name==='string'?body.name.trim():'';if(!name||name.length>120)error(400,'预设名称无效。');
    if(name!==preset.name&&await first(db,'SELECT id FROM display_config_presets WHERE name=?',name))error(409,'该预设名称已存在。');
    const settings=validateDisplaySettings(body.settings===undefined?parseStoredJson(preset.settings_json,{}):body.settings);const now=timestamp();await run(db,'UPDATE display_config_presets SET name=?,settings_json=?,updated_at=? WHERE id=?',name,JSON.stringify(settings),now,id);
    await logAction(db,'display.preset.update',id,{name});return json({id,name,settings,updated_at:now},200,'展示预设已更新。');
  }
  if (path === '/api/admin/display/timer' && method === 'POST') {
    const targetTerminalId=await getDisplayTargetId();
    const body = await readJson(request);
    const action = body.action;
    if (!['configure', 'start', 'pause', 'resume', 'reset', 'end'].includes(action)) error(400, '计时器操作无效。');
    const previousState = targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);
    const current = previousState.settings;
    if (action === 'configure' && current.timer_status === 'running') error(409, '计时运行期间不能更改类型或时长。');
    const displayMode = body.display_mode === undefined ? current.timer_display_mode || 'fullscreen' : body.display_mode;
    if (!['floating','fullscreen'].includes(displayMode)) error(400, '计时展示方式无效。');
    const type = body.timer_type ?? current.timer_type ?? 'countdown';
    if (!['countdown', 'countup', 'focus', 'date'].includes(type)) error(400, '计时类型无效。');
    const title = body.title === undefined ? current.timer_title : body.title;
    if (typeof title !== 'string' || title.length > 120) error(400, '计时名称不能超过 120 个字符。');
    const duration = body.duration_seconds === undefined ? Number(current.countdown_duration_seconds) || 2700 : Number(body.duration_seconds);
    const focus = body.focus_seconds === undefined ? Number(current.timer_focus_seconds) || 1500 : Number(body.focus_seconds);
    const rest = body.break_seconds === undefined ? Number(current.timer_break_seconds) || 300 : Number(body.break_seconds);
    const cycles = body.cycles === undefined ? Number(current.timer_focus_cycles) || 4 : Number(body.cycles);
    if (!Number.isSafeInteger(duration) || duration < 30 || duration > 86400) error(400, '倒计时时长须为 30 秒至 24 小时。');
    if (!Number.isSafeInteger(focus) || focus < 60 || focus > 10800) error(400, '专注时长须为 1 分钟至 3 小时。');
    if (!Number.isSafeInteger(rest) || rest < 30 || rest > 3600) error(400, '休息时长须为 30 秒至 1 小时。');
    if (!Number.isSafeInteger(cycles) || cycles < 1 || cycles > 12) error(400, '专注循环次数须为 1 至 12 次。');
    const target = body.target_at === undefined ? current.countdown_target_at : body.target_at;
    if (target !== '' && (typeof target !== 'string' || !Number.isFinite(Date.parse(target)))) error(400, '目标时间无效。');
    let settings = validateDisplaySettings({ ...current, timer_type: type, timer_display_mode: displayMode, timer_title: title.trim(),
      timer_focus_seconds: focus, timer_break_seconds: rest, timer_focus_cycles: cycles,
      countdown_title: title.trim(), countdown_mode: type === 'date' ? 'date' : 'duration',
      countdown_duration_seconds: type === 'focus' ? focus : duration, countdown_target_at: target }, current);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const remaining = settings.countdown_status === 'running' && settings.countdown_end_at
      ? Math.max(0, Math.ceil((Date.parse(settings.countdown_end_at) - nowMs) / 1000))
      : Math.max(0, Number(settings.countdown_remaining_seconds) || 0);
    if (action === 'configure') {
      if (settings.timer_status !== 'running') {
        settings.timer_status = 'idle';
        settings.timer_started_at = '';
        settings.timer_elapsed_seconds = 0;
        settings.timer_cycle_index = 1;
        settings.timer_phase = 'focus';
        settings.countdown_status = 'idle';
        settings.countdown_end_at = '';
        settings.countdown_remaining_seconds = type === 'focus' ? focus : duration;
      }
    } else if (action === 'start') {
      if (displayMode === 'fullscreen') {
        if (current.mode !== 'countdown') settings.timer_previous_mode = current.mode;
        settings.mode = 'countdown';
      } else if (current.mode === 'countdown' && current.timer_display_mode === 'fullscreen') {
        settings.mode = current.timer_previous_mode || 'standard';
      }
      settings.timer_status = 'running';
      settings.countdown_status = 'running';
      settings.countdown_end_behavior = settings.countdown_end_behavior || 'hold';
      settings.timer_elapsed_seconds = 0;
      settings.timer_started_at = type === 'countup' ? nowIso : '';
      settings.timer_cycle_index = 1;
      settings.timer_phase = 'focus';
      if (type === 'countup') {
        settings.countdown_mode = 'duration';
        settings.countdown_end_at = '';
        settings.countdown_remaining_seconds = 0;
      } else {
        const targetMs = type === 'date' ? Date.parse(target || '') : 0;
        if (type === 'date' && (!Number.isFinite(targetMs) || targetMs <= nowMs)) error(400, '请设置未来的目标时间。');
        const seconds = type === 'date' ? Math.ceil((targetMs - nowMs) / 1000) : type === 'focus' ? focus : duration;
        settings.countdown_mode = type === 'date' ? 'date' : 'duration';
        settings.countdown_duration_seconds = type === 'focus' ? focus : duration;
        settings.countdown_end_at = type === 'date' ? new Date(targetMs).toISOString() : new Date(nowMs + seconds * 1000).toISOString();
        settings.countdown_remaining_seconds = Math.min(86400, seconds);
      }
    } else if (action === 'pause') {
      if (type === 'date') error(400, '指定日期倒计时不能暂停。');
      if (settings.timer_status !== 'running') error(409, '当前计时没有运行。');
      if (type === 'countup') {
        const started = Date.parse(settings.timer_started_at || '');
        settings.timer_elapsed_seconds = Math.max(0, Number(settings.timer_elapsed_seconds) || 0) + (Number.isFinite(started) ? Math.floor((nowMs - started) / 1000) : 0);
        settings.timer_started_at = '';
      } else {
        settings.countdown_remaining_seconds = remaining;
        settings.countdown_end_at = '';
      }
      settings.timer_status = 'paused';
      settings.countdown_status = 'paused';
    } else if (action === 'resume') {
      if (settings.timer_status !== 'paused') error(409, '当前计时无法继续。');
      settings.timer_status = 'running';
      settings.countdown_status = 'running';
      if (type === 'countup') settings.timer_started_at = nowIso;
      else {
        if (remaining <= 0) error(409, '计时已结束，请重新开始。');
        settings.countdown_remaining_seconds = remaining;
        settings.countdown_end_at = new Date(nowMs + remaining * 1000).toISOString();
      }
    } else if (action === 'reset') {
      settings.timer_status = 'idle';
      settings.countdown_status = 'idle';
      settings.timer_started_at = '';
      settings.timer_elapsed_seconds = 0;
      settings.timer_cycle_index = 1;
      settings.timer_phase = 'focus';
      settings.countdown_end_at = '';
      settings.countdown_remaining_seconds = type === 'focus' ? focus : type === 'countup' ? 0 : duration;
    } else {
      settings.timer_status = 'finished';
      settings.countdown_status = 'finished';
      settings.timer_started_at = '';
      settings.countdown_end_at = '';
      if (type !== 'countup') settings.countdown_remaining_seconds = 0;
      if (settings.mode === 'countdown' && displayMode === 'fullscreen') settings.mode = settings.timer_previous_mode || 'standard';
    }
    const validated = validateDisplaySettings(settings, current);
    const command = await saveDisplaySettingsCommand(db, previousState, validated, 'countdown', targetTerminalId);
    await logAction(db, `display.timer.${action}`, null, { type, status: validated.timer_status });
    const state = targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);
    state.command = command;
    return json(state, 200, action === 'configure' ? '计时设置已保存。' : '计时操作已提交，等待教室大屏确认。');
  }
  if (path === '/api/admin/display/countdown' && method === 'POST') {
    const targetTerminalId=await getDisplayTargetId();
    const body = await readJson(request);
    const action = body.action;
    if (!['start', 'pause', 'resume', 'reset'].includes(action)) error(400, '倒计时操作无效。');
    const previousState = targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);
    const current = previousState.settings;
    const nowMs = Date.now();
    let remaining = Math.max(0, Number(current.countdown_remaining_seconds) || Number(current.countdown_duration_seconds) || 2700);
    if (current.countdown_status === 'running' && current.countdown_end_at) {
      remaining = Math.max(0, Math.ceil((Date.parse(current.countdown_end_at) - nowMs) / 1000));
    }
    const settings = { ...current, mode: 'countdown', timer_type: 'countdown' };
    if (action === 'start') {
      if (settings.countdown_mode === 'date') {
        const target = Date.parse(settings.countdown_target_at || '');
        if (!Number.isFinite(target) || target <= nowMs) error(400, '请先设置未来的目标时间。');
        settings.countdown_status = 'running';
        settings.countdown_end_at = new Date(target).toISOString();
        settings.countdown_remaining_seconds = Math.ceil((target - nowMs) / 1000);
      } else {
        const duration = Math.max(30, Math.min(86400, Number(settings.countdown_duration_seconds) || 2700));
        settings.countdown_status = 'running';
        settings.countdown_end_at = new Date(nowMs + duration * 1000).toISOString();
        settings.countdown_remaining_seconds = duration;
      }
    } else if (action === 'pause') {
      if (settings.countdown_mode === 'date') error(400, '指定日期倒计时不支持暂停。');
      if (settings.countdown_status !== 'running') error(409, '当前倒计时没有运行。');
      settings.countdown_status = remaining > 0 ? 'paused' : 'finished';
      settings.countdown_remaining_seconds = remaining;
      settings.countdown_end_at = '';
    } else if (action === 'resume') {
      if (settings.countdown_mode === 'date') error(400, '指定日期倒计时不支持继续。');
      if (settings.countdown_status !== 'paused' || remaining <= 0) error(409, '当前倒计时无法继续。');
      settings.countdown_status = 'running';
      settings.countdown_remaining_seconds = remaining;
      settings.countdown_end_at = new Date(nowMs + remaining * 1000).toISOString();
    } else if (settings.countdown_mode === 'date') {
      const target = Date.parse(settings.countdown_target_at || '');
      if (Number.isFinite(target) && target > nowMs) {
        settings.countdown_status = 'running';
        settings.countdown_end_at = new Date(target).toISOString();
        settings.countdown_remaining_seconds = Math.ceil((target - nowMs) / 1000);
      } else {
        settings.countdown_status = 'finished';
        settings.countdown_remaining_seconds = 0;
        settings.countdown_end_at = '';
      }
    } else {
      settings.countdown_status = 'idle';
      settings.countdown_remaining_seconds = Number(settings.countdown_duration_seconds) || 2700;
      settings.countdown_end_at = '';
    }
    settings.timer_status = settings.countdown_status;
    settings.timer_title = settings.countdown_title || '';
    const validated = validateDisplaySettings(settings, current);
    const command = await saveDisplaySettingsCommand(db, previousState, validated, 'countdown', targetTerminalId);
    await logAction(db, `display.countdown.${action}`, null, { status: validated.countdown_status, mode: validated.countdown_mode });
    const state = targetTerminalId?await readDeviceDisplayState(db,targetTerminalId):await readDisplayState(db);
    state.command = command;
    return json(state, 200, '倒计时设置已更新，等待教室大屏确认。');
  }
  if (path === '/api/admin/display/control' && method === 'PUT') {
    await publishDue(db);
    const targetTerminalId = await getDisplayTargetId();
    const body = await readJson(request);
    const previousState = targetTerminalId ? await readDeviceDisplayState(db, targetTerminalId) : await readDisplayState(db);
    const previous = previousState.control;
    const source = body.source ?? previous.source ?? 'history';
    if (!['history', 'queue'].includes(source)) error(400, '展示内容来源无效。');
    const hasEntryId = Object.prototype.hasOwnProperty.call(body, 'entry_id');
    const entryId = hasEntryId ? (body.entry_id === null ? null : validId(body.entry_id)) : previous.entry_id;
    if (hasEntryId && body.entry_id !== null && !entryId) error(400, '展示内容标识无效。');
    if (entryId != null) {
      const entry = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", entryId);
      if (!entry) error(404, '该知识点不存在或已移入回收站。');
      if (source === 'queue' && !await first(db, 'SELECT entry_id FROM display_queue WHERE entry_id=?', entryId)) error(400, '所选知识点不在展示队列中。');
    }
    const page = body.page === undefined ? Math.max(1, Number(previous.page || 1)) : Number(body.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) error(400, '页码必须在 1 到 1000 之间。');
    const now = timestamp();
    const revision = previousState.control.revision + 1;
    const commandId = randomToken(24);
    const nextState={...previousState,control:{source,entry_id:entryId,page,revision},updated_at:now};
    if(targetTerminalId){
      await db.batch([
        upsertDeviceDisplayState(db,targetTerminalId,nextState,now),
        db.prepare("UPDATE display_commands SET status='expired',error='被该设备较新的展示位置替代。' WHERE target_terminal_id=? AND command_type='control' AND status IN ('pending','received')").bind(targetTerminalId),
        db.prepare(`INSERT INTO display_commands(command_id,command_type,revision,target_terminal_id,payload,status,created_at)
          VALUES(?,'control',?,?,?,'pending',?)`).bind(commandId, revision, targetTerminalId, JSON.stringify({ source, entry_id: entryId, page }), now)
      ]);
    }else{
      await run(db,'UPDATE display_state SET control_source=?,current_entry_id=?,current_page=?,control_revision=?,updated_at=? WHERE id=1',source,entryId,page,revision,now);
    }
    await logAction(db, 'display.control', entryId, { source, page });
    const state = targetTerminalId ? await readDeviceDisplayState(db,targetTerminalId) : await readDisplayState(db);
    state.command = { command_id: targetTerminalId ? commandId : null, command_type: 'control', revision, target_terminal_id: targetTerminalId, status: targetTerminalId ? 'pending' : 'unassigned', created_at: now };
    return json(state, 200, targetTerminalId ? '大屏指令已发送，等待目标终端确认。' : '控制状态已保存；当前没有已绑定的在线大屏。');
  }
  if (path === '/api/admin/display/commands' && method === 'GET') {
    const url = new URL(request.url);
    const expiryBoundary = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const idsRaw = url.searchParams.get('ids') || '';
    const ids = [...new Set(idsRaw.split(',').filter(Boolean))];
    if (ids.length > 50 || ids.some(id => !/^[A-Za-z0-9_-]{16,80}$/.test(id))) error(400, '命令状态查询标识无效。');
    const rows = ids.length
      ? await all(db, `SELECT c.command_id,c.command_type,c.revision,c.target_terminal_id,c.status,c.created_at,c.received_at,c.applied_at,c.error,t.terminal_name
          FROM display_commands c LEFT JOIN display_terminals t ON t.terminal_id=c.target_terminal_id
          WHERE c.command_id IN (${ids.map(()=>'?').join(',')}) ORDER BY c.created_at DESC`, ...ids)
      : await all(db, `SELECT c.command_id,c.command_type,c.revision,c.target_terminal_id,c.status,c.created_at,c.received_at,c.applied_at,c.error,t.terminal_name
          FROM display_commands c LEFT JOIN display_terminals t ON t.terminal_id=c.target_terminal_id
          WHERE c.status IN ('pending','received') ORDER BY c.created_at DESC LIMIT 50`);
    return json(rows.map(row => {
      const expired = ['pending','received'].includes(row.status) && row.created_at < expiryBoundary;
      return { ...row, status: expired ? 'expired' : row.status,
        error: expired ? (row.error || '终端超过有效时间未确认。') : row.error,
        revision:Number(row.revision||0), terminal_name:row.terminal_name||'教室大屏' };
    }), 200, '终端命令状态已读取。', { 'Cache-Control':'no-store' });
  }
  const retryDisplayCommand = path.match(/^\/api\/admin\/display\/commands\/([A-Za-z0-9_-]{16,80})\/retry$/);
  if (retryDisplayCommand && method === 'POST') {
    const original = await first(db, 'SELECT command_id,command_type,target_terminal_id,status FROM display_commands WHERE command_id=?', retryDisplayCommand[1]);
    if (!original || !original.target_terminal_id) error(404, '找不到可重试的终端命令。');
    if (!['failed','expired'].includes(original.status)) error(409, '当前命令尚未失败或超时，无需重试。');
    const terminal = await first(rootDb, "SELECT terminal_id,status,last_seen FROM class_devices WHERE terminal_id=? AND class_id=?", original.target_terminal_id, requestedClassId);
    if (!terminal || terminal.status !== 'bound') error(409, '目标终端已解除绑定或不属于当前班级。');
    const seenAt = Date.parse(terminal.last_seen || '');
    if (!Number.isFinite(seenAt) || Date.now()-seenAt > 30000) error(409, '目标终端当前离线，暂时无法重试。');
    const state = await readDeviceDisplayState(db, original.target_terminal_id);
    let command;
    if (original.command_type === 'control') {
      const now = timestamp(), revision = Number(state.control.revision||0)+1;
      const control = { ...state.control, revision };
      const nextState = { ...state, control, updated_at:now };
      command = { command_id:randomToken(24), command_type:'control', revision, target_terminal_id:original.target_terminal_id, status:'pending', created_at:now };
      await db.batch([
        upsertDeviceDisplayState(db,original.target_terminal_id,nextState,now),
        db.prepare("UPDATE display_commands SET status='expired',error='被该设备较新的展示位置替代。' WHERE target_terminal_id=? AND command_type='control' AND status IN ('pending','received')").bind(original.target_terminal_id),
        db.prepare("INSERT INTO display_commands(command_id,command_type,revision,target_terminal_id,payload,status,created_at) VALUES(?,'control',?,?,?,'pending',?)").bind(command.command_id,revision,original.target_terminal_id,JSON.stringify({source:control.source,entry_id:control.entry_id,page:control.page}),now)
      ]);
    } else {
      if (!['settings','countdown'].includes(original.command_type)) error(400, '该命令类型不支持安全重试。');
      command = await saveDisplaySettingsCommand(db,state,state.settings,original.command_type,original.target_terminal_id);
    }
    await logAction(db,'display.command.retry',command.command_id,{original_command_id:original.command_id,target_terminal_id:original.target_terminal_id});
    return json({ command },202,'已重新发送当前展示状态，等待终端真实回执。',{ 'Cache-Control':'no-store' });
  }

  if (path === '/api/admin/display/status' && method === 'GET') {
    const targetTerminalId=await getDisplayTargetId();
    if(targetTerminalId)await settleExpiredCountdown(db,targetTerminalId);
    await run(db, `UPDATE display_commands SET status='expired',error='终端超过有效时间未确认。'
      WHERE status IN ('pending','received') AND created_at<?`, new Date(Date.now() - 5 * 60 * 1000).toISOString());
    const [state, terminal] = await Promise.all([
      targetTerminalId?readDeviceDisplayState(db,targetTerminalId):readDisplayState(db), targetTerminalId
        ? first(db, `SELECT terminal_id,terminal_name,first_seen,last_seen,entry_id,current_page,mode,resolution,user_agent,
        applied_config_revision,applied_control_revision,uptime_seconds,latency_ms,interaction_state_json
        FROM display_terminals WHERE terminal_kind='screen' AND terminal_id=?`,targetTerminalId)
        : Promise.resolve(null)
    ]);
    const deviceBinding = terminal ? await first(rootDb, 'SELECT status FROM class_devices WHERE terminal_id=? AND class_id=?', terminal.terminal_id, requestedClassId) : null;
    const lastSeen = terminal?.last_seen || null;
    const parsedLastSeen = lastSeen ? Date.parse(lastSeen) : Number.NaN;
    const ageSeconds = Number.isFinite(parsedLastSeen) ? Math.max(0, (Date.now() - parsedLastSeen) / 1000) : null;
    const onlineState = !deviceBinding || deviceBinding.status !== 'bound' || ageSeconds === null || ageSeconds > 30 ? 'offline' : ageSeconds <= 15 ? 'online' : 'unstable';
    const [latestCommand, pendingCommand] = await Promise.all([
      terminal ? first(db, `SELECT command_id,command_type,revision,status,created_at,received_at,applied_at,error
        FROM display_commands WHERE target_terminal_id=? ORDER BY created_at DESC LIMIT 1`, terminal.terminal_id) : Promise.resolve(null),
      terminal ? first(db, "SELECT command_id,command_type,revision,status,created_at,received_at,applied_at,error FROM display_commands WHERE status IN ('pending','received') AND target_terminal_id=? ORDER BY created_at DESC LIMIT 1", terminal.terminal_id) : Promise.resolve(null)
    ]);
    const appliedConfigRevision = Number(terminal?.applied_config_revision || 0);
    const appliedControlRevision = Number(terminal?.applied_control_revision || 0);
    const syncStatus = !terminal || onlineState === 'offline' ? 'offline'
      : state.config_revision > appliedConfigRevision || state.control.revision > appliedControlRevision || Boolean(pendingCommand) ? 'waiting'
        : 'applied';
    const terminalInteraction = parseStoredJson(terminal?.interaction_state_json, {});
    const displayOsRuntime = displayOSRuntimeFromInteraction(terminalInteraction);
    delete terminalInteraction.display_os_runtime;
    return json({
      online: onlineState === 'online', online_state: onlineState, age_seconds: ageSeconds,
      last_seen: lastSeen, first_seen: terminal?.first_seen || null,
      terminal: terminal ? {
        id: terminal.terminal_id, name: terminal.terminal_name || '教室大屏', resolution: terminal.resolution || null,
        user_agent: terminal.user_agent || null, uptime_seconds: Number(terminal.uptime_seconds || 0), latency_ms: terminal.latency_ms == null ? null : Number(terminal.latency_ms),
        applied_config_revision: appliedConfigRevision, applied_control_revision: appliedControlRevision,
        display_os_runtime: displayOsRuntime,
        interaction_state: terminalInteraction
      } : null,
      entry_id: terminal?.entry_id == null ? null : Number(terminal.entry_id), page: Number(terminal?.current_page || 1),
      mode: terminal?.mode || null, sync_status: syncStatus,
      latest_command: latestCommand, pending_command: pendingCommand, display: state
    }, 200, '大屏连接状态已读取。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/admin/media' && method === 'POST') {
    if (!env.BUCKET) error(503, '媒体存储尚未连接。');
    const declared = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    const max = declared.startsWith('image/') ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    const bytes = await readMedia(request, max);
    const [kind, type] = mediaType(bytes, declared);
    const id = randomToken(24);
    const objectKey = `media/${kind}/${id}`;
    await env.BUCKET.put(objectKey, bytes, { httpMetadata: { contentType: type }, customMetadata: { type, class_id: requestedClassId } });
    let filename = request.headers.get('X-Filename') || `${id}.${kind === 'pdf' ? 'pdf' : kind}`;
    try { filename = decodeURIComponent(filename); } catch {}
    filename = filename.replace(/[\r\n"\\]/g,'').slice(0,180);
    try {
      await run(db,'INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at,deleted_at) VALUES(?,?,?,?,?,?,NULL)',id,kind,filename,type,bytes.length,timestamp());
    } catch (cause) {
      try { await env.BUCKET.delete(objectKey); } catch (cleanupError) { console.error('ClassNote orphan media cleanup failed', { media_id:id, class_id:requestedClassId, error:String(cleanupError?.message||cleanupError) }); }
      throw new HttpError(500, '媒体文件已上传，但资源记录未能保存；系统已尝试清理未登记文件，请重试。');
    }
    await logAction(db, 'media.upload', id, { kind, bytes: bytes.length });
    return json({ url: `/api/media/${kind}/${id}`, kind, bytes: bytes.length }, 201, '媒体已上传。');
  }

  if(path==='/api/admin/media'&&method==='GET'){
    const assets=await all(db,'SELECT id,kind,filename,content_type,bytes,created_at,last_used_at FROM media_assets WHERE deleted_at IS NULL ORDER BY created_at DESC,id DESC');
    const queued=await all(db,'SELECT media_id,position,duration_seconds,fit FROM display_media_queue ORDER BY position');
    const queueIds=new Set(queued.map(row=>row.media_id));
    return json(assets.map(row=>({...row,bytes:Number(row.bytes),in_queue:queueIds.has(row.id),url:`/api/media/${row.kind}/${row.id}`})));
  }
  const mediaAssetRoute=path.match(/^\/api\/admin\/media\/([A-Za-z0-9_-]{20,80})$/);
  const mediaAssetUseRoute=path.match(/^\/api\/admin\/media\/([A-Za-z0-9_-]{20,80})\/use$/);
  if(mediaAssetUseRoute&&method==='POST'){
    const id=mediaAssetUseRoute[1],asset=await first(db,'SELECT id FROM media_assets WHERE id=? AND deleted_at IS NULL',id);if(!asset)error(404,'媒体资源不存在或已移入回收站。');
    const usedAt=timestamp();await run(db,'UPDATE media_assets SET last_used_at=? WHERE id=? AND deleted_at IS NULL',usedAt,id);return json({id,last_used_at:usedAt},200,'媒体资源最近使用时间已更新。');
  }
  if(mediaAssetRoute&&method==='PUT'){
    const id=mediaAssetRoute[1];
    const asset=await first(db,'SELECT id,kind,filename FROM media_assets WHERE id=? AND deleted_at IS NULL',id);
    if(!asset)error(404,'媒体资源不存在。');
    const body=await readJson(request);
    const filename=typeof body.filename==='string'?body.filename.trim():'';
    if(!filename||filename.length>180||/[\\/\r\n\0]/.test(filename))error(400,'文件名称须为 1 至 180 个字符，且不能包含路径或控制字符。');
    await run(db,'UPDATE media_assets SET filename=? WHERE id=?',filename,id);
    await logAction(db,'media.rename',id,{kind:asset.kind,from:asset.filename,to:filename});
    return json({id,kind:asset.kind,filename},200,'资源名称已更新。');
  }
  if(mediaAssetRoute&&method==='DELETE'){
    const id=mediaAssetRoute[1];const asset=await first(db,'SELECT id,kind,filename,content_type,bytes FROM media_assets WHERE id=? AND deleted_at IS NULL',id);if(!asset)error(404,'媒体资源不存在或已移入回收站。');
    const referenceUrl=`/api/media/${asset.kind}/${id}`;
    const references=await Promise.all([
      first(db,'SELECT id FROM knowledge_entries WHERE instr(content,?)>0 LIMIT 1',referenceUrl),
      first(db,'SELECT id FROM knowledge_drafts WHERE instr(content,?)>0 LIMIT 1',referenceUrl),
      first(db,'SELECT id FROM knowledge_versions WHERE instr(content,?)>0 LIMIT 1',referenceUrl),
      first(db,'SELECT id FROM display_media_queue WHERE media_id=? LIMIT 1',id),
      first(db,'SELECT id FROM display_device_media_queue WHERE media_id=? LIMIT 1',id),
      first(db,'SELECT id FROM information_layouts WHERE instr(widgets_json,?)>0 LIMIT 1',id),
      first(db,'SELECT id FROM display_state WHERE instr(settings,?)>0 LIMIT 1',id),
      first(db,'SELECT id FROM whiteboard_state WHERE instr(document_json,?)>0 LIMIT 1',id),
      first(db,'SELECT id FROM display_scenarios WHERE instr(settings_json,?)>0 LIMIT 1',id),
      first(db,'SELECT id FROM display_config_presets WHERE instr(settings_json,?)>0 LIMIT 1',id),
      first(db,'SELECT id FROM display_config_history WHERE instr(from_settings_json,?)>0 OR instr(to_settings_json,?)>0 LIMIT 1',id,id),
      first(rootDb,'SELECT class_id FROM class_wallpapers WHERE instr(wallpaper_id,?)>0 OR instr(settings_json,?)>0 LIMIT 1',id,id),
      first(rootDb,'SELECT terminal_id FROM device_wallpaper_overrides WHERE instr(wallpaper_id,?)>0 OR instr(settings_json,?)>0 LIMIT 1',id,id)
    ]);
    if(references.some(Boolean))error(409,'该资源仍被知识点、历史版本、展示队列或展示配置引用。先移除引用或停止当前展示后再移入回收站。');
    const now=timestamp();
    await db.batch([
      db.prepare('DELETE FROM media_collection_items WHERE media_id=?').bind(id),
      db.prepare('DELETE FROM media_playlist_items WHERE media_id=?').bind(id),
      db.prepare('UPDATE media_assets SET deleted_at=? WHERE id=? AND deleted_at IS NULL').bind(now,id)
    ]);
    await logAction(db,'media.trash',id,{kind:asset.kind,bytes:Number(asset.bytes||0)});return json({id,deleted_at:now},200,'媒体资源已移入回收站，原文件仍保留，可恢复。');
  }
  const mediaRestoreRoute=path.match(/^\/api\/admin\/media\/([A-Za-z0-9_-]{20,80})\/restore$/);
  if(mediaRestoreRoute&&method==='POST'){
    const id=mediaRestoreRoute[1];const asset=await first(db,'SELECT id,kind,filename FROM media_assets WHERE id=? AND deleted_at IS NOT NULL',id);if(!asset)error(404,'回收站中找不到该媒体资源。');
    if(!env.BUCKET)error(503,'私有媒体存储尚未连接，资源未恢复。');
    let object;try{object=await env.BUCKET.get(`media/${asset.kind}/${id}`);}catch(cause){console.error('ClassNote media restore lookup failed',{media_id:id,error:String(cause?.message||cause)});error(502,'原媒体文件暂时无法验证，资源未恢复。');}
    if(!object)error(502,'原媒体文件当前不可访问，资源未恢复。');
    await run(db,'UPDATE media_assets SET deleted_at=NULL WHERE id=? AND deleted_at IS NOT NULL',id);await logAction(db,'media.restore',id,{kind:asset.kind});return json({id,kind:asset.kind,filename:asset.filename},200,'媒体资源已恢复。');
  }
  const mediaPermanentRoute=path.match(/^\/api\/admin\/media\/([A-Za-z0-9_-]{20,80})\/permanent$/);
  if(mediaPermanentRoute&&method==='DELETE'){
    const id=mediaPermanentRoute[1];const asset=await first(db,'SELECT id,kind,filename,content_type,bytes FROM media_assets WHERE id=? AND deleted_at IS NOT NULL',id);if(!asset)error(404,'回收站中找不到该媒体资源。');
    if(!env.BUCKET)error(503,'私有媒体存储尚未连接，资源记录保持不变。');
    const key=`media/${asset.kind}/${id}`;let stored;
    try{stored=await env.BUCKET.get(key);}catch(cause){console.error('ClassNote permanent media read failed',{media_id:id,error:String(cause?.message||cause)});error(502,'无法读取待删除媒体文件，资源记录保持不变。');}
    if(!stored)error(502,'待删除媒体文件在私有存储中不存在；资源记录保持不变，请先执行数据完整性检查。');
    const bytes=new Uint8Array(await stored.arrayBuffer()),httpMetadata=stored.httpMetadata||{},customMetadata=stored.customMetadata||{};
    try{
      await env.BUCKET.delete(key);
      if(await env.BUCKET.get(key))error(502,'对象存储未确认永久删除，数据库记录保持不变。');
      await db.batch([
        db.prepare('DELETE FROM desktop_clock_wallpapers WHERE class_id=? AND id=?').bind(requestedClassId,id),
        db.prepare('DELETE FROM media_assets WHERE id=? AND deleted_at IS NOT NULL').bind(id)
      ]);
      if(await first(db,'SELECT id FROM media_assets WHERE id=?',id))error(502,'数据库未确认资源记录删除，系统已尝试恢复原文件。');
    }catch(cause){
      try{if(!(await env.BUCKET.get(key)))await env.BUCKET.put(key,bytes,{httpMetadata,customMetadata});}catch(restoreError){console.error('ClassNote permanent media compensation failed',{media_id:id,error:String(restoreError?.message||restoreError)});}
      if(cause instanceof HttpError)throw cause;
      console.error('ClassNote permanent media database delete failed',{media_id:id,error:String(cause?.message||cause)});
      throw new HttpError(502,'数据库未能完成永久删除；系统已尝试恢复原文件，请重试。');
    }
    await logAction(db,'media.permanent_delete',id,{kind:asset.kind,bytes:Number(asset.bytes||0)});return json({id},200,'媒体文件及其资源记录已永久删除。');
  }
  if(path==='/api/admin/media/trash'&&method==='GET')return json(await all(db,'SELECT id,kind,filename,content_type,bytes,created_at,deleted_at FROM media_assets WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id DESC'));
  if(path==='/api/admin/media/collections'&&method==='GET'){
    const [collections,items]=await Promise.all([
      all(db,'SELECT c.id,c.name,c.description,c.created_at,c.updated_at,COUNT(a.id) AS item_count FROM media_collections c LEFT JOIN media_collection_items i ON i.collection_id=c.id LEFT JOIN media_assets a ON a.id=i.media_id AND a.deleted_at IS NULL GROUP BY c.id,c.name,c.description,c.created_at,c.updated_at ORDER BY c.updated_at DESC,c.id'),
      all(db,'SELECT i.collection_id,i.media_id,i.position,a.kind,a.filename,a.content_type,a.bytes FROM media_collection_items i JOIN media_assets a ON a.id=i.media_id WHERE a.deleted_at IS NULL ORDER BY i.collection_id,i.position')
    ]);
    const byId=new Map(collections.map(row=>[row.id,{...row,item_count:Number(row.item_count||0),items:[]}]));
    for(const item of items)byId.get(item.collection_id)?.items.push({...item,bytes:Number(item.bytes||0)});
    return json([...byId.values()]);
  }
  if(path==='/api/admin/media/collections'&&method==='POST'){
    const body=await readJson(request),name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>100)error(400,'合集名称须为 1 至 100 个字符。');
    const description=typeof body.description==='string'?body.description.trim().slice(0,1000):'',now=timestamp(),id=randomToken(18);
    await run(db,'INSERT INTO media_collections(id,name,description,created_at,updated_at) VALUES(?,?,?,?,?)',id,name,description,now,now);
    await logAction(db,'media.collection.create',id,{name});return json({id,name,description,item_count:0,items:[],created_at:now,updated_at:now},201,'媒体合集已创建。');
  }
  const collectionToPlaylist=path.match(/^\/api\/admin\/media\/collections\/([A-Za-z0-9_-]{20,80})\/to-playlist$/);
  if(collectionToPlaylist&&method==='POST'){
    const source=await first(db,'SELECT id,name FROM media_collections WHERE id=?',collectionToPlaylist[1]);if(!source)error(404,'媒体合集不存在。');
    const body=await readJson(request),name=typeof body.name==='string'?body.name.trim():`${source.name} 播放列表`;
    if(!name||name.length>100)error(400,'播放列表名称须为 1 至 100 个字符。');
    const items=await all(db,'SELECT i.media_id,i.position FROM media_collection_items i JOIN media_assets a ON a.id=i.media_id WHERE i.collection_id=? AND a.deleted_at IS NULL ORDER BY i.position',source.id);
    const id=randomToken(18),now=timestamp();
    const statements=[db.prepare('INSERT INTO media_playlists(id,name,playback_mode,created_at,updated_at) VALUES(?,?,\'manual\',?,?)').bind(id,name,now,now),...items.map((item,index)=>db.prepare('INSERT INTO media_playlist_items(playlist_id,media_id,position) VALUES(?,?,?)').bind(id,item.media_id,index))];
    await db.batch(statements);await logAction(db,'media.playlist.from_collection',id,{collection_id:source.id,item_count:items.length});
    return json({id,name,playback_mode:'manual',item_count:items.length},201,'已将合集资源复制为独立播放列表；原媒体文件未复制。');
  }
  const collectionRoute=path.match(/^\/api\/admin\/media\/collections\/([A-Za-z0-9_-]{20,80})$/);
  if(collectionRoute&&method==='PUT'){
    const id=collectionRoute[1],row=await first(db,'SELECT id,name,description,created_at,updated_at FROM media_collections WHERE id=?',id);if(!row)error(404,'媒体合集不存在。');
    const body=await readJson(request),name=body.name===undefined?row.name:typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>100)error(400,'合集名称须为 1 至 100 个字符。');
    const description=body.description===undefined?row.description:typeof body.description==='string'?body.description.trim().slice(0,1000):'';
    let items;
    if(body.items!==undefined){
      if(!Array.isArray(body.items)||body.items.length>500)error(400,'合集最多可包含 500 个媒体资源。');
      items=body.items.map(item=>typeof item==='string'?item:item?.media_id);
      if(items.some(item=>typeof item!=='string'||!/^[A-Za-z0-9_-]{20,80}$/.test(item))||new Set(items).size!==items.length)error(400,'合集媒体引用无效或重复。');
      for(const mediaId of items)if(!await first(db,'SELECT id FROM media_assets WHERE id=? AND deleted_at IS NULL',mediaId))error(404,'合集包含不属于当前班级或已删除的媒体资源。');
    }
    const now=timestamp(),statements=[db.prepare('UPDATE media_collections SET name=?,description=?,updated_at=? WHERE id=?').bind(name,description,now,id)];
    if(items){statements.push(db.prepare('DELETE FROM media_collection_items WHERE collection_id=?').bind(id));for(let index=0;index<items.length;index++)statements.push(db.prepare('INSERT INTO media_collection_items(collection_id,media_id,position,created_at) VALUES(?,?,?,?)').bind(id,items[index],index,now));}
    await db.batch(statements);await logAction(db,'media.collection.update',id,{name,item_count:items?.length});return json({id,name,description,updated_at:now},200,'媒体合集已保存。');
  }
  if(collectionRoute&&method==='DELETE'){
    const row=await first(db,'SELECT id,name FROM media_collections WHERE id=?',collectionRoute[1]);if(!row)error(404,'媒体合集不存在。');
    await run(db,'DELETE FROM media_collections WHERE id=?',row.id);await logAction(db,'media.collection.delete',row.id,{name:row.name,resources_retained:true});return json({id:row.id,deleted:true,resources_retained:true},200,'媒体合集已删除，原始资源保留。');
  }
  if(path==='/api/admin/media/playlists'&&method==='GET'){
    const [playlists,items]=await Promise.all([
      all(db,'SELECT p.id,p.name,p.playback_mode,p.created_at,p.updated_at,COUNT(a.id) AS item_count FROM media_playlists p LEFT JOIN media_playlist_items i ON i.playlist_id=p.id LEFT JOIN media_assets a ON a.id=i.media_id AND a.deleted_at IS NULL GROUP BY p.id,p.name,p.playback_mode,p.created_at,p.updated_at ORDER BY p.updated_at DESC,p.id'),
      all(db,'SELECT i.playlist_id,i.media_id,i.position,i.duration_seconds,i.fit,i.pdf_auto_page_seconds,i.video_end_behavior,a.kind,a.filename,a.content_type,a.bytes FROM media_playlist_items i JOIN media_assets a ON a.id=i.media_id WHERE a.deleted_at IS NULL ORDER BY i.playlist_id,i.position')
    ]);
    const byId=new Map(playlists.map(row=>[row.id,{...row,item_count:Number(row.item_count||0),items:[]}]));for(const item of items)byId.get(item.playlist_id)?.items.push({...item,bytes:Number(item.bytes||0),duration_seconds:Number(item.duration_seconds||12)});return json([...byId.values()]);
  }
  if(path==='/api/admin/media/playlists'&&method==='POST'){
    const body=await readJson(request),name=typeof body.name==='string'?body.name.trim():'';if(!name||name.length>100)error(400,'播放列表名称须为 1 至 100 个字符。');
    const modes=new Set(['manual','sequence','loop','single-loop','shuffle','stop','restore']),mode=modes.has(body.playback_mode)?body.playback_mode:'manual',now=timestamp(),id=randomToken(18);
    await run(db,'INSERT INTO media_playlists(id,name,playback_mode,created_at,updated_at) VALUES(?,?,?,?,?)',id,name,mode,now,now);await logAction(db,'media.playlist.create',id,{name,playback_mode:mode});return json({id,name,playback_mode:mode,item_count:0,items:[],created_at:now,updated_at:now},201,'播放列表已创建。');
  }
  const playlistRoute=path.match(/^\/api\/admin\/media\/playlists\/([A-Za-z0-9_-]{20,80})$/);
  if(playlistRoute&&method==='PUT'){
    const id=playlistRoute[1],row=await first(db,'SELECT id,name,playback_mode,created_at,updated_at FROM media_playlists WHERE id=?',id);if(!row)error(404,'播放列表不存在。');
    const body=await readJson(request),name=body.name===undefined?row.name:typeof body.name==='string'?body.name.trim():'';if(!name||name.length>100)error(400,'播放列表名称须为 1 至 100 个字符。');
    const modes=new Set(['manual','sequence','loop','single-loop','shuffle','stop','restore']),mode=body.playback_mode===undefined?row.playback_mode:body.playback_mode;if(!modes.has(mode))error(400,'播放规则无效。');
    let items;if(body.items!==undefined){if(!Array.isArray(body.items)||body.items.length>500)error(400,'播放列表最多可包含 500 个媒体资源。');items=body.items.map((item,index)=>{if(!item||typeof item.media_id!=='string'||!/^[A-Za-z0-9_-]{20,80}$/.test(item.media_id))error(400,'播放列表资源引用无效。');const duration=Number(item.duration_seconds??12),fit=item.fit??'contain',pdf= item.pdf_auto_page_seconds==null?null:Number(item.pdf_auto_page_seconds),video=item.video_end_behavior??'next';if(!Number.isInteger(duration)||duration<3||duration>3600||!['contain','cover'].includes(fit)||pdf!==null&&(!Number.isInteger(pdf)||pdf<5||pdf>3600)||!['next','stop','manual'].includes(video))error(400,'播放列表中的媒体规则无效。');return{media_id:item.media_id,position:index,duration,fit,pdf,video};});for(const item of items)if(!await first(db,'SELECT id FROM media_assets WHERE id=? AND deleted_at IS NULL',item.media_id))error(404,'播放列表包含不属于当前班级或已删除的媒体资源。');}
    const now=timestamp(),statements=[db.prepare('UPDATE media_playlists SET name=?,playback_mode=?,updated_at=? WHERE id=?').bind(name,mode,now,id)];if(items){statements.push(db.prepare('DELETE FROM media_playlist_items WHERE playlist_id=?').bind(id));for(const item of items)statements.push(db.prepare('INSERT INTO media_playlist_items(playlist_id,media_id,position,duration_seconds,fit,pdf_auto_page_seconds,video_end_behavior) VALUES(?,?,?,?,?,?,?)').bind(id,item.media_id,item.position,item.duration,item.fit,item.pdf,item.video));}
    await db.batch(statements);await logAction(db,'media.playlist.update',id,{name,playback_mode:mode,item_count:items?.length});return json({id,name,playback_mode:mode,updated_at:now},200,'播放列表已保存。');
  }
  if(playlistRoute&&method==='DELETE'){
    const row=await first(db,'SELECT id,name FROM media_playlists WHERE id=?',playlistRoute[1]);if(!row)error(404,'播放列表不存在。');await run(db,'DELETE FROM media_playlists WHERE id=?',row.id);await logAction(db,'media.playlist.delete',row.id,{name:row.name});return json({id:row.id,deleted:true},200,'播放列表已删除，原始资源保留。');
  }
  const playlistApplyRoute=path.match(/^\/api\/admin\/media\/playlists\/([A-Za-z0-9_-]{20,80})\/apply$/);
  if(playlistApplyRoute&&method==='POST'){
    const body=await readJson(request),terminalId=await getDisplayTargetId();if(!terminalId)error(409,'请先选择目标教室大屏，再应用播放列表。');
    const playlist=await first(db,'SELECT id,name,playback_mode FROM media_playlists WHERE id=?',playlistApplyRoute[1]);if(!playlist)error(404,'播放列表不存在。');
    const items=await all(db,'SELECT i.media_id,i.position,i.duration_seconds,i.fit,i.pdf_auto_page_seconds,i.video_end_behavior FROM media_playlist_items i JOIN media_assets a ON a.id=i.media_id WHERE i.playlist_id=? AND a.deleted_at IS NULL ORDER BY i.position',playlist.id);if(!items.length)error(409,'播放列表没有可用资源。');
    const previous=await readDeviceDisplayState(db,terminalId);
    const storedReturn=await first(db,'SELECT return_mode FROM display_device_media_queue WHERE terminal_id=? AND return_mode<>? ORDER BY position LIMIT 1',terminalId,'');
    const returnMode=previous.settings.mode==='media'?(storedReturn?.return_mode||'standard'):previous.settings.mode;
    const statements=[db.prepare('DELETE FROM display_device_media_queue WHERE terminal_id=?').bind(terminalId),...items.map((item,index)=>db.prepare('INSERT INTO display_device_media_queue(terminal_id,media_id,position,duration_seconds,fit,playback_mode,pdf_auto_page_seconds,video_end_behavior,return_mode) VALUES(?,?,?,?,?,?,?,?,?)').bind(terminalId,item.media_id,index,Number(item.duration_seconds)||12,item.fit==='cover'?'cover':'contain',playlist.playback_mode,item.pdf_auto_page_seconds==null?null:Number(item.pdf_auto_page_seconds),['next','stop','manual'].includes(item.video_end_behavior)?item.video_end_behavior:'next',returnMode))];
    await db.batch(statements);let command=null;
    if(body.switch_mode===true){const settings=validateDisplaySettings({...previous.settings,mode:'media',black_screen:false,frozen:false,auto_play:playlist.playback_mode!=='manual'},previous.settings);command=await saveDisplaySettingsCommand(db,previous,settings,'settings',terminalId);}
    await logAction(db,'media.playlist.apply',playlist.id,{terminal_id:terminalId,item_count:items.length,switch_mode:body.switch_mode===true,playback_mode:playlist.playback_mode});
    return json({playlist_id:playlist.id,terminal_id:terminalId,item_count:items.length,playback_mode:playlist.playback_mode,command},body.switch_mode===true?202:200,body.switch_mode===true?'播放列表已发送至所选大屏，等待终端确认。':'播放配置已保存到所选大屏，不会切换当前展示模式。');
  }
  if(path==='/api/admin/media/queue/apply'&&method==='POST'){
    const body=await readJson(request),terminalId=await getDisplayTargetId();if(!terminalId)error(409,'请先选择目标教室大屏，再应用播放队列。');
    const items=await all(db,'SELECT q.media_id,q.position,q.duration_seconds,q.fit,a.kind,a.filename FROM display_media_queue q JOIN media_assets a ON a.id=q.media_id WHERE a.deleted_at IS NULL ORDER BY q.position');if(!items.length)error(409,'播放队列为空，没有可应用的资源。');
    const playbackMode=['manual','sequence','loop','single-loop','shuffle','stop','restore'].includes(body.playback_mode)?body.playback_mode:'loop';
    const previous=await readDeviceDisplayState(db,terminalId);
    const storedReturn=await first(db,'SELECT return_mode FROM display_device_media_queue WHERE terminal_id=? AND return_mode<>? ORDER BY position LIMIT 1',terminalId,'');
    const returnMode=previous.settings.mode==='media'?(storedReturn?.return_mode||'standard'):previous.settings.mode;
    const statements=[db.prepare('DELETE FROM display_device_media_queue WHERE terminal_id=?').bind(terminalId),...items.map((item,index)=>db.prepare('INSERT INTO display_device_media_queue(terminal_id,media_id,position,duration_seconds,fit,playback_mode,pdf_auto_page_seconds,video_end_behavior,return_mode) VALUES(?,?,?,?,?,?,?,?,?)').bind(terminalId,item.media_id,index,Number(item.duration_seconds)||12,item.fit==='cover'?'cover':'contain',playbackMode,item.pdf_auto_page_seconds??null,item.video_end_behavior||'next',returnMode))];
    await db.batch(statements);let command=null;
    if(body.switch_mode===true){const settings=validateDisplaySettings({...previous.settings,mode:'media',black_screen:false,frozen:false,auto_play:playbackMode!=='manual'},previous.settings);command=await saveDisplaySettingsCommand(db,previous,settings,'settings',terminalId);}
    await logAction(db,'media.queue.apply',null,{terminal_id:terminalId,item_count:items.length,playback_mode:playbackMode,switch_mode:body.switch_mode===true});
    return json({terminal_id:terminalId,item_count:items.length,playback_mode:playbackMode,command},body.switch_mode===true?202:200,body.switch_mode===true?'播放队列已发送至所选大屏，等待终端确认。':'播放配置已保存到所选大屏，不会切换当前展示模式。');
  }
  if(path==='/api/admin/media/play'&&method==='POST'){
    const body=await readJson(request),terminalId=await getDisplayTargetId();if(!terminalId)error(409,'请先选择目标教室大屏，再投放媒体。');
    const id=typeof body.media_id==='string'?body.media_id:'',asset=await first(db,'SELECT id,kind,filename FROM media_assets WHERE id=? AND deleted_at IS NULL',id);if(!asset)error(404,'所选媒体不存在或已移入回收站。');
    const startPage=asset.kind==='pdf'?Math.max(1,Math.min(10000,Math.trunc(Number(body.page)||1))):1,startSeconds=asset.kind==='video'?Math.max(0,Math.min(86400,Math.trunc(Number(body.position_seconds)||0))):0;
    const item={media_id:id,kind:asset.kind,filename:asset.filename,duration_seconds:30,fit:'contain',start_page:startPage,start_at_seconds:startSeconds};
    const previous=await readDeviceDisplayState(db,terminalId);
    const storedReturn=await first(db,'SELECT return_mode FROM display_device_media_queue WHERE terminal_id=? AND return_mode<>? ORDER BY position LIMIT 1',terminalId,'');
    const returnMode=previous.settings.mode==='media'?(storedReturn?.return_mode||'standard'):previous.settings.mode;
    await db.batch([db.prepare('DELETE FROM display_device_media_queue WHERE terminal_id=?').bind(terminalId),db.prepare('INSERT INTO display_device_media_queue(terminal_id,media_id,position,duration_seconds,fit,start_page,start_at_seconds,playback_mode,return_mode) VALUES(?,?,0,30,\'contain\',?,?,\'manual\',?)').bind(terminalId,id,startPage,startSeconds,returnMode)]);
    const settings=validateDisplaySettings({...previous.settings,mode:'media',black_screen:false,frozen:false,auto_play:false},previous.settings),command=await saveDisplaySettingsCommand(db,previous,settings,'settings',terminalId);
    await logAction(db,'media.play.now',id,{terminal_id:terminalId,kind:asset.kind,page:startPage,position_seconds:startSeconds,command_id:command.command_id});
    return json({terminal_id:terminalId,media:item,command},202,'指定媒体已发送至所选大屏，等待终端执行回执。');
  }
  if(path==='/api/admin/media/queue'&&method==='GET')return json(await all(db,'SELECT q.id,q.media_id,q.position,q.duration_seconds,q.fit,q.playback_mode,q.pdf_auto_page_seconds,q.video_end_behavior,a.kind,a.filename,a.content_type,a.bytes FROM display_media_queue q JOIN media_assets a ON a.id=q.media_id WHERE a.deleted_at IS NULL ORDER BY q.position'));
  if(path==='/api/admin/media/queue'&&method==='PUT'){
    const body=await readJson(request);if(!Array.isArray(body.items)||body.items.length>200)error(400,'媒体队列无效。');
    const defaultMode=['manual','sequence','loop','single-loop','shuffle','stop','restore'].includes(body.playback_mode)?body.playback_mode:'loop';
    const values=body.items.map((item,index)=>{if(!item||typeof item.media_id!=='string')error(400,'媒体队列项目无效。');const duration=Number(item.duration_seconds??12);const fit=item.fit??'contain',pdf=item.pdf_auto_page_seconds==null?null:Number(item.pdf_auto_page_seconds),video=item.video_end_behavior||'next';if(!Number.isInteger(duration)||duration<3||duration>3600||!['contain','cover'].includes(fit)||pdf!==null&&(!Number.isInteger(pdf)||pdf<5||pdf>3600)||!['next','stop','manual'].includes(video))error(400,'媒体展示时长或填充方式无效。');return {media_id:item.media_id,position:index,duration,fit,pdf,video,playback_mode:defaultMode};});
    if(new Set(values.map(item=>item.media_id)).size!==values.length)error(400,'同一媒体不能在队列中重复。');
    for(const item of values)if(!await first(db,'SELECT id FROM media_assets WHERE id=? AND deleted_at IS NULL',item.media_id))error(400,'媒体队列包含不存在或已删除的资源。');
    await db.batch([db.prepare('DELETE FROM display_media_queue'),...values.map(item=>db.prepare('INSERT INTO display_media_queue(media_id,position,duration_seconds,fit,playback_mode,pdf_auto_page_seconds,video_end_behavior) VALUES(?,?,?,?,?,?,?)').bind(item.media_id,item.position,item.duration,item.fit,item.playback_mode,item.pdf,item.video))]);
    await logAction(db,'media.queue.update',null,{count:values.length,playback_mode:defaultMode,applied:false});return json({items:values,saved:true,playback_mode:defaultMode,command:null},200,'媒体播放队列已保存；未更改大屏当前展示。');
  }

  if (path === '/api/admin/scheduled' && method === 'GET') {
    return json((await all(db, "SELECT id,date,title,content,publish_at,status,created_at,updated_at,subject_id,tag_ids_json FROM scheduled_entries WHERE status IN ('pending','conflict') ORDER BY publish_at,id")).map(row => ({ ...row, tag_ids: storedTagIds(row.tag_ids_json) })));
  }
  if (path === '/api/admin/scheduled' && method === 'POST') {
    const body = await readJson(request);
    const value = validateEntry(body, true);
    const subjectId = await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科'));
    const tagIds = normalizeTagIds(body.tag_ids) ?? [];
    await validateTagIds(db, activeClassId, tagIds);
    if (typeof body.publish_at !== 'string' || !Number.isFinite(Date.parse(body.publish_at)) ||
      new Date(body.publish_at).toISOString() !== body.publish_at || body.publish_at <= timestamp()) error(400, '请选择未来的发布时间。');
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
    const occupied = await first(db, "SELECT id FROM scheduled_entries WHERE date=? AND status IN ('pending','publishing')", value.date);
    if (occupied) error(409, '该日期已有待发布知识点。');
    const now = timestamp();
    const result = await run(db, "INSERT INTO scheduled_entries(date,title,content,publish_at,status,created_at,updated_at,subject_id,tag_ids_json) VALUES(?,?,?,?,'pending',?,?,?,?)", value.date, value.title, value.content, body.publish_at, now, now, subjectId, JSON.stringify(tagIds));
    await logAction(db, 'schedule.create', result.meta.last_row_id, { date: value.date, publish_at: body.publish_at });
    return json({ id: Number(result.meta.last_row_id), ...value, subject_id: subjectId, tag_ids: tagIds, publish_at: body.publish_at, status: 'pending' }, 201, '已设置定时发布。');
  }
  const scheduledRecord = path.match(/^\/api\/admin\/scheduled\/(\d+)$/);
  if (scheduledRecord) {
    const id = validId(scheduledRecord[1]);
    const record = await first(db, 'SELECT * FROM scheduled_entries WHERE id=?', id);
    if (!record) error(404, '找不到定时知识点。');
    if (method === 'GET') return json({ ...record, tag_ids: storedTagIds(record.tag_ids_json) });
    if (method === 'DELETE') {
      if (record.status !== 'pending' && record.status !== 'conflict') error(409, '该知识点已发布，无法取消。');
      await run(db, 'DELETE FROM scheduled_entries WHERE id=?', id);
      await logAction(db, 'schedule.cancel', id, { date: record.date });
      return json({ id }, 200, '已取消定时发布。');
    }
    if (method === 'PUT') {
      if (record.status !== 'pending' && record.status !== 'conflict') error(409, '该知识点已发布，无法修改。');
      const body = await readJson(request);
      const value = validateEntry(body, true);
      const subjectId = body.subject_id === undefined
        ? String(record.subject_id || '')
        : await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科'));
      const tagIds = normalizeTagIds(body.tag_ids) ?? storedTagIds(record.tag_ids_json);
      await validateTagIds(db, activeClassId, tagIds);
      if (typeof body.publish_at !== 'string' || !Number.isFinite(Date.parse(body.publish_at)) ||
        new Date(body.publish_at).toISOString() !== body.publish_at || body.publish_at <= timestamp()) error(400, '请选择未来的发布时间。');
      const duplicate = await duplicateForDate(db, value.date);
      if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate });
      const occupied = await first(db, "SELECT id FROM scheduled_entries WHERE date=? AND id<>? AND status IN ('pending','publishing')", value.date, id);
      if (occupied) error(409, '该日期已有待发布知识点。');
      await run(db, "UPDATE scheduled_entries SET date=?,title=?,content=?,publish_at=?,status='pending',updated_at=?,subject_id=?,tag_ids_json=? WHERE id=?", value.date, value.title, value.content, body.publish_at, timestamp(), subjectId, JSON.stringify(tagIds), id);
      await logAction(db, 'schedule.update', id, { date: value.date, publish_at: body.publish_at });
      return json({ id, ...value, subject_id: subjectId, tag_ids: tagIds, publish_at: body.publish_at, status: 'pending' }, 200, '定时发布已更新。');
    }
  }

  if (path === '/api/admin/queue' && method === 'GET') {
    return json(await all(db, `SELECT e.id,e.date,e.title,e.content FROM display_queue q JOIN knowledge_entries e ON e.id=q.entry_id WHERE e.status='published' ORDER BY q.position`));
  }
  if (path === '/api/admin/queue' && method === 'PUT') {
    const body = await readJson(request);
    if (!Array.isArray(body.ids) || body.ids.length > 500 || body.ids.some(id => !validId(id)) || new Set(body.ids.map(Number)).size !== body.ids.length) error(400, '队列内容无效。');
    const ids = body.ids.map(Number);
    for (const id of ids) if (!await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", id)) error(400, '队列中包含不存在或未发布的知识点。');
    await db.batch([db.prepare('DELETE FROM display_queue'), ...ids.map((id, position) => db.prepare('INSERT INTO display_queue(entry_id,position) VALUES(?,?)').bind(id, position))]);
    await logAction(db, 'queue.update', null, { count: ids.length });
    return json({ ids }, 200, '展示队列已保存。');
  }

  if (path === '/api/admin/dashboard' && method === 'GET') {
    const [total, drafts, todayEntry, recent] = await Promise.all([
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='published'"),
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_drafts'),
      first(db, "SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE status='published' AND date=?", dateToday()),
      all(db, "SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC,id DESC LIMIT 8")
    ]);
    return json({ today: dateToday(), today_entry: todayEntry || null, total: Number(total?.count || 0), drafts: Number(drafts?.count || 0), recent });
  }

  if (path === '/api/admin/runtime/config' && method === 'GET') {
    return json({ public_base_url: publicBaseUrl(request, env), api_base_url: '/api', realtime_url: null, class_id: activeClassId }, 200, '运行地址配置已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/runtime/diagnostics' && method === 'GET') {
    const checkedAt = timestamp();
    let database = { status: 'normal', detail: '数据库查询探测正常；未执行写入测试。' };
    try { await first(db, 'SELECT 1 AS healthy'); } catch { database = { status: 'error', detail: '数据库连接不可用。' }; }
    let media = { status: 'unavailable', detail: '媒体存储服务暂不可用。' };
    try {
      if (typeof env.BUCKET?.list === 'function') { await env.BUCKET.list({ prefix: '', limit: 1 }); media = { status: 'normal', detail: '媒体存储读取探测正常。' }; }
    } catch { media = { status: 'error', detail: '媒体存储读取探测失败。' }; }
    let runtime = { status: 'unavailable', detail: '当前部署适配器未提供主机资源指标。' };
    if (typeof env.RUNTIME_DIAGNOSTICS === 'function') {
      try { runtime = await env.RUNTIME_DIAGNOSTICS(); } catch { runtime = { status: 'unavailable', detail: '运行环境指标暂不可用。' }; }
    }
    let logs = [];
    try {
      const rows = await all(db, 'SELECT id,action,target,created_at FROM system_logs ORDER BY id DESC LIMIT 20');
      logs = rows.map(row => ({ id:Number(row.id) || 0, action:String(row.action || '').slice(0,80), target:String(row.target || '').slice(0,80), created_at:row.created_at || '' }));
    } catch { logs = []; }
    return json({ checked_at: checkedAt, application: { status: 'normal', public_base_url: publicBaseUrl(request, env), platform: env.RUNTIME_PLATFORM || '部署环境未提供', uptime_seconds: typeof env.UPTIME_SECONDS === 'function' ? Number(env.UPTIME_SECONDS()) : null, secure_transport: new URL(request.url).protocol === 'https:' }, database, media, realtime: { status: 'unavailable', detail: '当前部署没有独立的实时通道指标。' }, runtime, logs }, 200, '运行环境诊断完成。', { 'Cache-Control': 'no-store' });
  }

  if (path === '/api/admin/knowledge/metadata' && method === 'GET') {
    const [subjects, tags] = await Promise.all([
      all(db, 'SELECT id,name,sort_order,created_at,updated_at FROM knowledge_subjects WHERE class_id=? ORDER BY sort_order,name,id', activeClassId),
      all(db, 'SELECT id,name,color,created_at,updated_at FROM knowledge_tags WHERE class_id=? ORDER BY lower(name),id', activeClassId)
    ]);
    return json({ subjects, tags });
  }
  if (path === '/api/admin/knowledge/counts' && method === 'GET') {
    const [published, drafts, scheduled, trash] = await Promise.all([
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE class_id=? AND status='published'", activeClassId),
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_drafts WHERE class_id=?', activeClassId),
      first(db, "SELECT COUNT(*) AS count FROM scheduled_entries WHERE class_id=? AND status IN ('pending','conflict')", activeClassId),
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE class_id=? AND status='trash'", activeClassId)
    ]);
    return json({
      published: Number(published?.count || 0),
      drafts: Number(drafts?.count || 0),
      scheduled: Number(scheduled?.count || 0),
      trash: Number(trash?.count || 0)
    }, 200, '知识库分类数量已读取。', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/knowledge/batch' && method === 'POST') {
    const body = await readJson(request);
    if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 50 || body.ids.some(id => !validId(id))) error(400, '批量操作最多选择 50 条正式知识点。');
    const ids = [...new Set(body.ids.map(Number))];
    if (ids.length !== body.ids.length) error(400, '批量选择中包含重复知识点。');
    const placeholders = ids.map(() => '?').join(',');
    const entries = await all(db, `SELECT id FROM knowledge_entries WHERE status='published' AND id IN (${placeholders})`, ...ids);
    if (entries.length !== ids.length) error(409, '所选记录已变化，请刷新列表后重试。');
    const action = body.action;
    const now = timestamp();
    let statements = [];
    if (action === 'favorite' || action === 'pinned') {
      if (typeof body.value !== 'boolean') error(400, '批量状态无效。');
      const states = await all(db, `SELECT entry_id,favorite,pinned,last_accessed_at FROM knowledge_entry_user_state WHERE class_id=? AND user_key=? AND entry_id IN (${placeholders})`, activeClassId, knowledgeUserKey(session), ...ids);
      const byEntry = new Map(states.map(row => [Number(row.entry_id), row]));
      statements = ids.map(id => {
        const previous = byEntry.get(id);
        const favorite = action === 'favorite' ? Number(body.value) : Number(previous?.favorite || 0);
        const pinned = action === 'pinned' ? Number(body.value) : Number(previous?.pinned || 0);
        return db.prepare(`INSERT INTO knowledge_entry_user_state(class_id,user_key,entry_id,favorite,pinned,last_accessed_at,updated_at) VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(class_id,user_key,entry_id) DO UPDATE SET favorite=excluded.favorite,pinned=excluded.pinned,updated_at=excluded.updated_at`)
          .bind(activeClassId, knowledgeUserKey(session), id, favorite, pinned, previous?.last_accessed_at || null, now);
      });
    } else if (action === 'subject') {
      const subjectId = await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科'));
      statements = ids.map(id => db.prepare('UPDATE knowledge_entries SET subject_id=?,updated_at=? WHERE class_id=? AND id=? AND status=\'published\'').bind(subjectId, now, activeClassId, id));
    } else if (action === 'tags') {
      const tagIds = normalizeTagIds(body.tag_ids) ?? [];
      if (tagIds.length > 12) error(400, '批量操作最多保留 12 个标签。');
      await validateTagIds(db, activeClassId, tagIds);
      statements = ids.flatMap(id => [
        db.prepare('DELETE FROM knowledge_entry_tags WHERE class_id=? AND entry_id=?').bind(activeClassId, id),
        ...tagIds.map(tagId => db.prepare('INSERT INTO knowledge_entry_tags(class_id,entry_id,tag_id,created_at) VALUES(?,?,?,?)').bind(activeClassId, id, tagId, now))
      ]);
    } else if (action === 'trash') {
      statements = ids.flatMap(id => [
        db.prepare("UPDATE knowledge_entries SET status='trash',deleted_at=?,updated_at=? WHERE class_id=? AND id=? AND status='published'").bind(now, now, activeClassId, id),
        db.prepare('DELETE FROM display_queue WHERE entry_id=?').bind(id)
      ]);
    } else error(400, '批量操作类型无效。');
    if (statements.length) await db.batch(statements);
    await logAction(db, `knowledge.batch.${action}`, null, { count: ids.length, ids });
    return json({ action, count: ids.length, ids, updated_at: now }, 200, `已处理 ${ids.length} 条知识点。`);
  }
  if (path === '/api/admin/knowledge/recent' && method === 'GET') {
    const page = pageParts(url);
    const values = page.values.length ? page.values : [40, 0];
    const [limit, offset] = values;
    const [items, total] = await Promise.all([
      all(db, `SELECT * FROM (
        SELECT id,date,title,content,created_at,updated_at,'published' AS kind FROM knowledge_entries WHERE status='published'
        UNION ALL
        SELECT id,date,title,content,updated_at AS created_at,updated_at,'draft' AS kind FROM knowledge_drafts
      ) AS recent_entries ORDER BY updated_at DESC,kind,id DESC LIMIT ? OFFSET ?`, limit, offset),
      first(db, "SELECT (SELECT COUNT(*) FROM knowledge_entries WHERE status='published') + (SELECT COUNT(*) FROM knowledge_drafts) AS count")
    ]);
    const count = Number(total?.count || 0);
    return json({ items, total: count, limit: Number(limit), offset: Number(offset), has_more: Number(offset) + items.length < count });
  }
  if (path === '/api/admin/knowledge/subjects' && method === 'POST') {
    const body = await readJson(request);
    const name = validateKnowledgeName(body.name, '学科');
    const sortOrder = Number.isSafeInteger(Number(body.sort_order)) ? Math.max(0, Math.min(100000, Number(body.sort_order))) : 0;
    const now = timestamp();
    const id = `sub_${randomToken(9)}`;
    try {
      await run(db, 'INSERT INTO knowledge_subjects(id,class_id,name,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, activeClassId, name, sortOrder, now, now);
    } catch (cause) {
      if (/unique/i.test(String(cause.message))) error(409, '当前班级已有同名学科。');
      throw cause;
    }
    await logAction(db, 'knowledge.subject.create', id, { name });
    return json({ id, name, sort_order: sortOrder, created_at: now, updated_at: now }, 201, '学科已创建。');
  }
  const subjectPath = path.match(/^\/api\/admin\/knowledge\/subjects\/([^/]+)$/);
  if (subjectPath) {
    const id = normalizeKnowledgeId(decodeURIComponent(subjectPath[1]), '学科');
    const current = await first(db, 'SELECT id,name,sort_order FROM knowledge_subjects WHERE class_id=? AND id=?', activeClassId, id);
    if (!current) error(404, '找不到该学科。');
    if (method === 'PUT') {
      const body = await readJson(request);
      const name = body.name === undefined ? current.name : validateKnowledgeName(body.name, '学科');
      const sortOrder = body.sort_order === undefined ? Number(current.sort_order || 0) : (Number.isSafeInteger(Number(body.sort_order)) ? Math.max(0, Math.min(100000, Number(body.sort_order))) : (() => { error(400, '学科排序无效。'); })());
      const now = timestamp();
      try { await run(db, 'UPDATE knowledge_subjects SET name=?,sort_order=?,updated_at=? WHERE class_id=? AND id=?', name, sortOrder, now, activeClassId, id); }
      catch (cause) { if (/unique/i.test(String(cause.message))) error(409, '当前班级已有同名学科。'); throw cause; }
      await logAction(db, 'knowledge.subject.update', id, { name });
      return json({ id, name, sort_order: sortOrder, updated_at: now }, 200, '学科已更新。');
    }
    if (method === 'DELETE') {
      const now = timestamp();
      await db.batch([
        db.prepare("UPDATE knowledge_entries SET subject_id='',updated_at=? WHERE class_id=? AND subject_id=?").bind(now, activeClassId, id),
        db.prepare("UPDATE knowledge_drafts SET subject_id='' WHERE class_id=? AND subject_id=?").bind(activeClassId, id),
      db.prepare("UPDATE scheduled_entries SET subject_id='' WHERE class_id=? AND subject_id=?").bind(activeClassId, id),
      db.prepare("UPDATE learning_tasks SET subject_id='',updated_at=? WHERE class_id=? AND subject_id=?").bind(now, activeClassId, id),
        db.prepare('DELETE FROM knowledge_subjects WHERE class_id=? AND id=?').bind(activeClassId, id)
      ]);
      await logAction(db, 'knowledge.subject.delete', id, { name: current.name });
      return json({ id, moved_to_uncategorized: true }, 200, '学科已删除，关联知识点已转为未分类。');
    }
  }
  if (path === '/api/admin/knowledge/tags' && method === 'POST') {
    const body = await readJson(request);
    const name = validateKnowledgeName(body.name, '标签');
    const color = validateTagColor(body.color);
    const now = timestamp();
    const id = `tag_${randomToken(9)}`;
    try { await run(db, 'INSERT INTO knowledge_tags(id,class_id,name,color,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, activeClassId, name, color, now, now); }
    catch (cause) { if (/unique/i.test(String(cause.message))) error(409, '当前班级已有同名标签。'); throw cause; }
    await logAction(db, 'knowledge.tag.create', id, { name });
    return json({ id, name, color, created_at: now, updated_at: now }, 201, '标签已创建。');
  }
  const tagPath = path.match(/^\/api\/admin\/knowledge\/tags\/([^/]+)$/);
  if (tagPath) {
    const id = normalizeKnowledgeId(decodeURIComponent(tagPath[1]), '标签');
    const current = await first(db, 'SELECT id,name,color FROM knowledge_tags WHERE class_id=? AND id=?', activeClassId, id);
    if (!current) error(404, '找不到该标签。');
    if (method === 'PUT') {
      const body = await readJson(request);
      const name = body.name === undefined ? current.name : validateKnowledgeName(body.name, '标签');
      const color = body.color === undefined ? current.color : validateTagColor(body.color);
      const now = timestamp();
      try { await run(db, 'UPDATE knowledge_tags SET name=?,color=?,updated_at=? WHERE class_id=? AND id=?', name, color, now, activeClassId, id); }
      catch (cause) { if (/unique/i.test(String(cause.message))) error(409, '当前班级已有同名标签。'); throw cause; }
      await logAction(db, 'knowledge.tag.update', id, { name });
      return json({ id, name, color, updated_at: now }, 200, '标签已更新。');
    }
    if (method === 'DELETE') {
      const links = await all(db, "SELECT id,tag_ids_json FROM knowledge_drafts WHERE class_id=?", activeClassId);
      const schedules = await all(db, "SELECT id,tag_ids_json FROM scheduled_entries WHERE class_id=?", activeClassId);
      const draftUpdates = links.filter(row => storedTagIds(row.tag_ids_json).includes(id)).map(row => db.prepare('UPDATE knowledge_drafts SET tag_ids_json=?,updated_at=? WHERE class_id=? AND id=?').bind(JSON.stringify(storedTagIds(row.tag_ids_json).filter(tagId => tagId !== id)), timestamp(), activeClassId, row.id));
      const scheduleUpdates = schedules.filter(row => storedTagIds(row.tag_ids_json).includes(id)).map(row => db.prepare('UPDATE scheduled_entries SET tag_ids_json=?,updated_at=? WHERE class_id=? AND id=?').bind(JSON.stringify(storedTagIds(row.tag_ids_json).filter(tagId => tagId !== id)), timestamp(), activeClassId, row.id));
      await db.batch([...draftUpdates, ...scheduleUpdates, db.prepare('DELETE FROM knowledge_tags WHERE class_id=? AND id=?').bind(activeClassId, id)]);
      await logAction(db, 'knowledge.tag.delete', id, { name: current.name });
      return json({ id }, 200, '标签已删除，关联关系已解除。');
    }
  }
  if (path === '/api/admin/knowledge/entries' && method === 'GET') {
    const { where, values } = knowledgeListParts(url, 'e');
    const favorite = url.searchParams.get('favorite') === '1';
    const pinned = url.searchParams.get('pinned') === '1';
    if (favorite) { where.push('EXISTS (SELECT 1 FROM knowledge_entry_user_state kus WHERE kus.entry_id=e.id AND kus.class_id=? AND kus.user_key=? AND kus.favorite=1)'); values.push(activeClassId, knowledgeUserKey(session)); }
    if (pinned) { where.push('EXISTS (SELECT 1 FROM knowledge_entry_user_state kus WHERE kus.entry_id=e.id AND kus.class_id=? AND kus.user_key=? AND kus.pinned=1)'); values.push(activeClassId, knowledgeUserKey(session)); }
    const page = pageParts(url);
    const pageValues = page.values.length ? page.values : [40, 0];
    const pageSql = page.sql || ' LIMIT ? OFFSET ?';
    const whereSql = where.join(' AND ');
    const [limit, offset] = pageValues;
    const [rows, count] = await Promise.all([
      all(db, `SELECT e.id,e.date,e.title,e.content,e.source,e.origin,e.created_at,e.updated_at,e.subject_id FROM knowledge_entries e WHERE ${whereSql} ORDER BY ${knowledgeOrder(url, 'e')}${pageSql}`, ...values, ...pageValues),
      first(db, `SELECT COUNT(*) AS count FROM knowledge_entries e WHERE ${whereSql}`, ...values)
    ]);
    const items = await enrichKnowledgeEntries(db, activeClassId, rows, session);
    const total = Number(count?.count || 0);
    return json({ items, total, limit: Number(limit), offset: Number(offset), has_more: Number(offset) + items.length < total });
  }
  const knowledgeEntryState = path.match(/^\/api\/admin\/knowledge\/entries\/([^/]+)\/state$/);
  if (knowledgeEntryState && method === 'PUT') {
    const id = validId(decodeURIComponent(knowledgeEntryState[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", id);
    if (!entry) error(404, '找不到该正式知识点。');
    const body = await readJson(request);
    if (body.favorite !== undefined && typeof body.favorite !== 'boolean') error(400, '收藏状态无效。');
    if (body.pinned !== undefined && typeof body.pinned !== 'boolean') error(400, '置顶状态无效。');
    if (body.favorite === undefined && body.pinned === undefined) error(400, '请提供需要修改的个人状态。');
    const previous = await first(db, 'SELECT favorite,pinned,last_accessed_at FROM knowledge_entry_user_state WHERE class_id=? AND user_key=? AND entry_id=?', activeClassId, knowledgeUserKey(session), id);
    const favorite = body.favorite === undefined ? Number(previous?.favorite || 0) : Number(body.favorite);
    const pinned = body.pinned === undefined ? Number(previous?.pinned || 0) : Number(body.pinned);
    const now = timestamp();
    await run(db, `INSERT INTO knowledge_entry_user_state(class_id,user_key,entry_id,favorite,pinned,last_accessed_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(class_id,user_key,entry_id) DO UPDATE SET favorite=excluded.favorite,pinned=excluded.pinned,updated_at=excluded.updated_at`, activeClassId, knowledgeUserKey(session), id, favorite, pinned, previous?.last_accessed_at || null, now);
    const enriched = await enrichKnowledgeEntries(db, activeClassId, [await first(db, 'SELECT id,date,title,content,source,origin,created_at,updated_at,subject_id FROM knowledge_entries WHERE id=?', id)], session);
    return json(enriched[0], 200, '知识点个人状态已更新。');
  }
  const knowledgeEntryVisit = path.match(/^\/api\/admin\/knowledge\/entries\/([^/]+)\/visit$/);
  if (knowledgeEntryVisit && method === 'POST') {
    const id = validId(decodeURIComponent(knowledgeEntryVisit[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='published'", id);
    if (!entry) error(404, '找不到该正式知识点。');
    const previous = await first(db, 'SELECT favorite,pinned FROM knowledge_entry_user_state WHERE class_id=? AND user_key=? AND entry_id=?', activeClassId, knowledgeUserKey(session), id);
    const now = timestamp();
    await run(db, `INSERT INTO knowledge_entry_user_state(class_id,user_key,entry_id,favorite,pinned,last_accessed_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(class_id,user_key,entry_id) DO UPDATE SET last_accessed_at=excluded.last_accessed_at,updated_at=excluded.updated_at`, activeClassId, knowledgeUserKey(session), id, Number(previous?.favorite || 0), Number(previous?.pinned || 0), now, now);
    return json({ id, last_accessed_at: now }, 200, '最近访问已记录。');
  }

  if (path === '/api/admin/entries' && method === 'GET') {
    const { where, values } = searchParts(url);
    const page = pageParts(url);
    const sql = `SELECT id,date,title,content,source,origin,created_at,updated_at,subject_id FROM knowledge_entries WHERE status='published'${where.length ? ` AND ${where.join(' AND ')}` : ''} ORDER BY date DESC,id DESC${page.sql}`;
    const rows = await all(db, sql, ...values, ...page.values);
    return json(await enrichKnowledgeEntries(db, activeClassId, rows, session));
  }
  if (path === '/api/admin/search' && method === 'GET') {
    const { where, values } = searchParts(url);
    const page = pageParts(url);
    const filters = where.length ? ` AND ${where.join(' AND ')}` : '';
    const results = await all(db, `
      SELECT id,date,title,content,updated_at,'published' AS status FROM knowledge_entries WHERE status='published'${filters}
      UNION ALL
      SELECT id,date,title,content,updated_at,'draft' AS status FROM knowledge_drafts WHERE 1=1${filters}
      UNION ALL
      SELECT id,date,title,content,updated_at,status FROM scheduled_entries WHERE status IN ('pending','conflict')${filters}
      UNION ALL
      SELECT id,date,title,content,updated_at,'trash' AS status FROM knowledge_entries WHERE status='trash'${filters}
      ORDER BY updated_at DESC LIMIT ? OFFSET ?`, ...values, ...values, ...values, ...values, ...page.values);
    return json(results);
  }
  if (path === '/api/admin/entries' && method === 'POST') {
    const body = await readJson(request);
    const value = validateEntry(body, true);
    const metadata = { subject_id: await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科')), tag_ids: normalizeTagIds(body.tag_ids) ?? [] };
    const requestId = body.request_id == null ? null : body.request_id;
    if (requestId !== null && (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(requestId))) error(400, '发布请求编号无效。');
    if (requestId) {
      const existing = await first(db, 'SELECT id,date,title,content,source,created_at,updated_at,status FROM knowledge_entries WHERE client_request_id=?', requestId);
      if (existing) {
        if (existing.date !== value.date || existing.title !== value.title || existing.content !== value.content || existing.status !== 'published') error(409, '此发布请求编号已用于其他内容，请重新尝试发布。');
        const [enriched] = await enrichKnowledgeEntries(db, activeClassId, [existing], session);
        return json({ ...enriched, id: Number(enriched.id), replayed: true }, 200, '该知识点已发布。');
      }
    }
    const duplicate = await duplicateForDate(db, value.date);
    if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
    const entry = await addEntry(db, value, 'create', 'native', requestId, metadata, activeClassId);
    return json((await enrichKnowledgeEntries(db, activeClassId, [entry], session))[0], 201, '知识点已发布。');
  }

  const entryVersionsDiff = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions\/diff$/);
  if (entryVersionsDiff && method === 'GET') {
    const id = validId(decodeURIComponent(entryVersionsDiff[1]));
    const from = Number.parseInt(url.searchParams.get('from'), 10);
    const to = Number.parseInt(url.searchParams.get('to'), 10);
    if (!id || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) error(400, '版本参数无效。');
    const left = await first(db, 'SELECT version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? AND version_number=?', id, from);
    const right = await first(db, 'SELECT version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? AND version_number=?', id, to);
    if (!left || !right) error(404, '找不到指定版本。');
    return json({ from: left, to: right, changed: left.title !== right.title || left.content !== right.content });
  }

  const entryVersionRestore = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions\/([^/]+)\/restore$/);
  if (entryVersionRestore && method === 'POST') {
    const id = validId(decodeURIComponent(entryVersionRestore[1]));
    const versionId = validId(decodeURIComponent(entryVersionRestore[2]));
    if (!id || !versionId) error(400, '版本参数无效。');
    const entry = await first(db, 'SELECT * FROM knowledge_entries WHERE id=?', id);
    const version = await first(db, 'SELECT * FROM knowledge_versions WHERE id=? AND entry_id=?', versionId, id);
    if (!entry || entry.status !== 'published' || !version) error(404, '找不到可恢复的版本。');
    if (entry.title === version.title && entry.content === version.content) return json({ changed: false }, 200, '当前内容已与该版本一致。');
    const created = timestamp();
    await db.batch([
      db.prepare('UPDATE knowledge_entries SET title=?,content=?,updated_at=? WHERE id=?').bind(version.title, version.content, created, id),
      db.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
        SELECT ?,COALESCE(MAX(version_number),0)+1,?,?,?,'restore' FROM knowledge_versions WHERE entry_id=?`).bind(id, version.title, version.content, created, id)
    ]);
    const current = await first(db, 'SELECT COALESCE(MAX(version_number),0) AS version FROM knowledge_versions WHERE entry_id=?', id);
    await logAction(db, 'version.restore', id, { source_version: version.version_number, new_version: current.version });
    return json({ version: Number(current.version), entry: await first(db, 'SELECT id,date,title,content,updated_at FROM knowledge_entries WHERE id=?', id) }, 200,
      `已恢复为新版本 v${current.version}。`);
  }

  const entryVersions = path.match(/^\/api\/admin\/entries\/([^/]+)\/versions$/);
  if (entryVersions && method === 'GET') {
    const id = validId(decodeURIComponent(entryVersions[1]));
    if (!id) error(400, '知识点 ID 无效。');
    return json(await all(db, 'SELECT id,entry_id,version_number,title,content,created_at,change_type FROM knowledge_versions WHERE entry_id=? ORDER BY version_number DESC', id));
  }

  const entryPath = path.match(/^\/api\/admin\/entries\/([^/]+)$/);
  if (entryPath) {
    const id = validId(decodeURIComponent(entryPath[1]));
    if (!id) error(400, '知识点 ID 无效。');
    if (method === 'GET') {
      const entry = await first(db, "SELECT id,date,title,content,source,origin,created_at,updated_at,subject_id FROM knowledge_entries WHERE id=? AND status='published'", id);
      if (!entry) error(404, '找不到该正式知识点。');
      const [enriched] = await enrichKnowledgeEntries(db, activeClassId, [entry], session);
      return json(enriched);
    }
    if (method === 'PUT') {
      const current = await first(db, "SELECT * FROM knowledge_entries WHERE id=? AND status='published'", id);
      if (!current) error(404, '找不到该正式知识点。');
      const body = await readJson(request);
      const value = validateEntry(body, true);
      const subjectId = body.subject_id === undefined ? (current.subject_id || '') : await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科'));
      const tagIds = normalizeTagIds(body.tag_ids);
      if (current.date !== value.date) {
        const duplicate = await duplicateForDate(db, value.date, id);
        if (duplicate) error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: `/admin.html?edit=${duplicate.id}` });
      }
      const textChanged = current.date !== value.date || current.title !== value.title || current.content !== value.content;
      const currentTagRows = await all(db, 'SELECT tag_id FROM knowledge_entry_tags WHERE class_id=? AND entry_id=? ORDER BY tag_id', activeClassId, id);
      const currentTagIds = currentTagRows.map(row => row.tag_id).sort();
      const nextTagIds = tagIds === null ? currentTagIds : [...tagIds].sort();
      const metadataChanged = subjectId !== (current.subject_id || '') || JSON.stringify(currentTagIds) !== JSON.stringify(nextTagIds);
      if (!textChanged && !metadataChanged) {
        const [enriched] = await enrichKnowledgeEntries(db, activeClassId, [current], session);
        return json({ entry: enriched, changed: false }, 200, '内容没有变化。');
      }
      const created = timestamp();
      try {
        const statements = [db.prepare('UPDATE knowledge_entries SET date=?,title=?,content=?,subject_id=?,search_text=?,updated_at=? WHERE id=?').bind(value.date, value.title, value.content, subjectId, knowledgeSearchText(value), created, id)];
        if (textChanged) statements.push(db.prepare(`INSERT INTO knowledge_versions(entry_id,version_number,title,content,created_at,change_type)
            SELECT ?,COALESCE(MAX(version_number),0)+1,?,?,?,'edit' FROM knowledge_versions WHERE entry_id=?`).bind(id, value.title, value.content, created, id));
        await db.batch(statements);
        await replaceEntryTags(db, activeClassId, id, tagIds);
      } catch (cause) {
        if (/UNIQUE constraint failed|idx_entries_published_date/i.test(String(cause.message))) {
          const duplicate = await duplicateForDate(db, value.date, id);
          error(409, '该日期已有正式知识点，请打开原条目编辑。', { existing_entry: duplicate, edit_path: duplicate ? `/admin.html?edit=${duplicate.id}` : null });
        }
        throw cause;
      }
      const currentVersion = await first(db, 'SELECT COALESCE(MAX(version_number),0) AS version FROM knowledge_versions WHERE entry_id=?', id);
      await logAction(db, 'entry.update', id, { date: value.date, version: currentVersion.version });
      const [enriched] = await enrichKnowledgeEntries(db, activeClassId, [await first(db, 'SELECT id,date,title,content,source,origin,created_at,updated_at,subject_id FROM knowledge_entries WHERE id=?', id)], session);
      return json({ entry: enriched, changed: textChanged, metadata_changed: metadataChanged, version_created: textChanged, version: Number(currentVersion.version) }, 200, textChanged ? '新版本已保存。' : '知识分类已保存。');
    }
    if (method === 'DELETE') {
      const deletedAt = timestamp();
      const result = await run(db, "UPDATE knowledge_entries SET status='trash',deleted_at=?,updated_at=? WHERE id=? AND status='published'", deletedAt, deletedAt, id);
      if (!Number(result.meta?.changes)) error(404, '找不到该正式知识点。');
      await logAction(db, 'entry.trash', id);
      return json({ id }, 200, '知识点已移入回收站。');
    }
  }

  if (path === '/api/admin/drafts' && method === 'GET') {
    const { where, values } = searchParts(url);
    const page = pageParts(url);
    const sql = `SELECT id,date,title,content,updated_at,subject_id,tag_ids_json FROM knowledge_drafts${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY updated_at DESC,date DESC${page.sql}`;
    return json((await all(db, sql, ...values, ...page.values)).map(row => ({ ...row, tag_ids: storedTagIds(row.tag_ids_json) })));
  }
  const draftPath = path.match(/^\/api\/admin\/drafts\/([^/]+)$/);
  if (draftPath) {
    const date = decodeURIComponent(draftPath[1]);
    if (!isValidDate(date)) error(400, '日期无效。');
    if (method === 'GET') {
      const draft = await first(db, 'SELECT id,date,title,content,updated_at,subject_id,tag_ids_json FROM knowledge_drafts WHERE date=?', date);
      return json(draft ? { ...draft, tag_ids: storedTagIds(draft.tag_ids_json) } : null);
    }
    if (method === 'PUT') {
      const body = await readJson(request);
      const value = validateEntry({ date, title: body.title ?? '', content: body.content ?? '' });
      const existingDraft = await first(db, 'SELECT subject_id,tag_ids_json FROM knowledge_drafts WHERE class_id=? AND date=?', activeClassId, date);
      const subjectId = body.subject_id === undefined
        ? String(existingDraft?.subject_id || '')
        : await ensureSubject(db, activeClassId, normalizeKnowledgeId(body.subject_id, '学科'));
      const tagIds = normalizeTagIds(body.tag_ids) ?? storedTagIds(existingDraft?.tag_ids_json);
      await validateTagIds(db, activeClassId, tagIds);
      const updated = timestamp();
      await run(db, `INSERT INTO knowledge_drafts(date,title,content,updated_at,subject_id,tag_ids_json) VALUES(?,?,?,?,?,?)
        ON CONFLICT(class_id,date) DO UPDATE SET title=excluded.title,content=excluded.content,updated_at=excluded.updated_at,subject_id=excluded.subject_id,tag_ids_json=excluded.tag_ids_json`, value.date, value.title, value.content, updated, subjectId, JSON.stringify(tagIds));
      await logAction(db, 'draft.save', date, { title_length: value.title.length, content_length: value.content.length });
      return json({ ...value, updated_at: updated, subject_id: subjectId, tag_ids: tagIds }, 200, '草稿已保存。');
    }
    if (method === 'DELETE') {
      const result = await run(db, 'DELETE FROM knowledge_drafts WHERE date=?', date);
      const deleted = Number(result.meta?.changes) > 0;
      if (deleted) await logAction(db, 'draft.delete', date);
      return json({ deleted }, 200, deleted ? '草稿已删除。' : '没有找到草稿。');
    }
  }

  if (path === '/api/admin/trash' && method === 'GET') {
    return json(await all(db, "SELECT id,date,title,content,source,created_at,updated_at,deleted_at FROM knowledge_entries WHERE status='trash' ORDER BY deleted_at DESC"));
  }
  const trashRestore = path.match(/^\/api\/admin\/trash\/([^/]+)\/restore$/);
  if (trashRestore && method === 'POST') {
    const id = validId(decodeURIComponent(trashRestore[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const entry = await first(db, "SELECT id,date,title FROM knowledge_entries WHERE id=? AND status='trash'", id);
    if (!entry) error(404, '找不到回收站条目。');
    const duplicate = await duplicateForDate(db, entry.date);
    if (duplicate) error(409, '该日期已存在正式知识点，无法恢复。', { existing_entry: duplicate });
    try {
      await run(db, "UPDATE knowledge_entries SET status='published',deleted_at=NULL,updated_at=? WHERE id=?", timestamp(), id);
    } catch (cause) {
      if (/UNIQUE constraint failed|idx_entries_published_date/i.test(String(cause.message))) {
        error(409, '该日期已存在正式知识点，无法恢复。', { existing_entry: await duplicateForDate(db, entry.date) });
      }
      throw cause;
    }
    await logAction(db, 'entry.restore', id, { date: entry.date });
    return json({ id }, 200, '知识点已恢复。');
  }
  const trashEntry = path.match(/^\/api\/admin\/trash\/([^/]+)$/);
  if (trashEntry && method === 'DELETE') {
    const id = validId(decodeURIComponent(trashEntry[1]));
    if (!id) error(400, '知识点 ID 无效。');
    const body = await readJson(request);
    if (body.confirm_permanent !== true) error(400, '永久删除需要明确确认。');
    const exists = await first(db, "SELECT id FROM knowledge_entries WHERE id=? AND status='trash'", id);
    if (!exists) error(404, '找不到回收站条目。');
    await logAction(db, 'entry.permanent_delete', id);
    await run(db, "DELETE FROM knowledge_entries WHERE id=? AND status='trash'", id);
    return json({ id }, 200, '知识点和关联版本已永久删除。');
  }

  if (path === '/api/admin/calendar' && method === 'GET') {
    const month = url.searchParams.get('month');
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) error(400, '月份格式应为 YYYY-MM。');
    const [year, monthNumber] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
    const [entries, drafts] = await Promise.all([
      all(db, "SELECT id,date,title,content,'published' AS status FROM knowledge_entries WHERE status='published' AND date BETWEEN ? AND ? ORDER BY date", `${month}-01`, end),
      all(db, "SELECT id,date,title,content,'draft' AS status FROM knowledge_drafts WHERE date BETWEEN ? AND ? ORDER BY date", `${month}-01`, end)
    ]);
    return json({ month, entries, drafts });
  }

  if (path === '/api/admin/export.json' && method === 'GET') {
    return rawJson({
      exported_at: timestamp(),
      entries: await all(db, "SELECT date,title,content,source,created_at,updated_at FROM knowledge_entries WHERE status='published' ORDER BY date DESC"),
      drafts: await all(db, 'SELECT date,title,content,updated_at FROM knowledge_drafts ORDER BY date DESC')
    }, { 'Content-Disposition': 'attachment; filename="classnote-export.json"' });
  }
  if (path === '/api/admin/export.txt' && method === 'GET') {
    const entries = await all(db, "SELECT date,title,content FROM knowledge_entries WHERE status='published' ORDER BY date DESC");
    const body = entries.map(entry => `${entry.date}${entry.title ? ` | ${entry.title}` : ''}\n${entry.content}`).join('\n\n');
    return new Response(body, { headers: responseHeaders({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="classnote-export.txt"' }) });
  }
  if (path === '/api/admin/import' && method === 'POST') {
    const report = await importRecords(db, await readJson(request));
    return json(report, 200, `导入完成：${report.imported} 条新增。`);
  }

  if (path === '/api/admin/backups' && method === 'GET') {
    const objects = (await listBackupObjects(env)).filter(object => (object.customMetadata?.class_id || 'default') === requestedClassId);
    const records = await all(getDb(env), 'SELECT filename,kind,status,error,created_at FROM class_backup_records WHERE class_id=?', requestedClassId);
    const recordByFilename = new Map(records.map(record => [record.filename, record]));
    const backups = objects.map(object => {
      const filename=object.key.slice('backups/'.length),record=recordByFilename.get(filename);
      recordByFilename.delete(filename);
      return {
      filename,
      created_at: object.customMetadata?.created_at || object.uploaded?.toISOString?.() || String(object.uploaded || ''),
      size: Number(object.customMetadata?.size || object.size || 0),
      kind: object.customMetadata?.kind || 'manual', class_id: object.customMetadata?.class_id || 'default',
      status: record?.status || 'complete',
      error: record?.error || ''
    };});
    for(const record of recordByFilename.values())backups.push({filename:record.filename,created_at:record.created_at,size:0,kind:record.kind||'manual',class_id:requestedClassId,status:'failed',error:record.error||'备份主文件缺失，可清理关联文件和元数据'});
    backups.sort((left, right) => right.created_at.localeCompare(left.created_at));
    return json(backups);
  }
  if (path === '/api/admin/backups' && method === 'POST') {
    await readJson(request);
    return json(await withBackupOperation(requestedClassId, '创建备份', () => createBackup(env, 'manual', requestedClassId)), 201, '班级备份已创建。');
  }
  const backupDelete = path.match(/^\/api\/admin\/backups\/([^/]+)$/);
  if (backupDelete && method === 'DELETE') {
    const filename = decodeURIComponent(backupDelete[1]);
    return json(await withBackupOperation(requestedClassId, '处理备份', () => deleteBackupBundle(env, requestedClassId, filename)), 200, '备份和关联媒体文件已删除。');
  }
  const backupDownload = path.match(/^\/api\/admin\/backups\/([^/]+)\/download$/);
  if (backupDownload && method === 'GET') return snapshotResponse(env, decodeURIComponent(backupDownload[1]), requestedClassId);
  const backupRestore = path.match(/^\/api\/admin\/backups\/([^/]+)\/restore$/);
  if (backupRestore && method === 'POST') {
    const body = await readJson(request);
    if (body.confirm !== true) error(400, '恢复备份需要明确确认。');
    const filename = decodeURIComponent(backupRestore[1]);
    return json(await withBackupOperation(requestedClassId, '恢复备份', async () => {
    if (!/^[A-Za-z0-9_.-]+\.json$/.test(filename)) error(400, '备份文件名无效。');
    const backupRecord = await first(getDb(env), 'SELECT status,error FROM class_backup_records WHERE class_id=? AND filename=?', requestedClassId, filename);
    if (backupRecord?.status === 'failed' && /删除/.test(backupRecord.error || '')) error(409, '此备份的关联文件删除未完成，已暂停恢复；请先重试删除或联系管理员。');
    const object = await env.BUCKET?.get(`backups/${filename}`);
    if (!object) error(404, '找不到备份文件。');
    if ((object.customMetadata?.class_id || 'default') !== requestedClassId) error(404, '找不到该班级的备份文件。');
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength > 100 * 1024 * 1024) error(413, '备份文件超过 100 MB 限制。');
    let snapshot;
    try { snapshot = JSON.parse(new TextDecoder().decode(bytes)); } catch { error(400, '备份文件不是有效 JSON。'); }
    await createBackup(env, 'pre-restore', requestedClassId);
    if (Array.isArray(snapshot.media_assets) && snapshot.media_assets.length) {
      if (typeof snapshot.media_backup_prefix !== 'string' || !snapshot.media_backup_prefix.startsWith('media-backups/')) error(400, '备份中缺少媒体资源备份索引。');
      const mediaObjects=[];
      for (const asset of snapshot.media_assets) {
        if (!asset || !['image','video','pdf'].includes(asset.kind) || !/^[A-Za-z0-9_-]{20,80}$/.test(asset.id)) error(400,'备份媒体资源信息无效。');
        const saved=await env.BUCKET.get(`${snapshot.media_backup_prefix}${asset.kind}/${asset.id}`);
        if(!saved)error(400,`备份缺少媒体文件：${asset.filename||asset.id}。`);
        mediaObjects.push({asset,bytes:new Uint8Array(await saved.arrayBuffer())});
      }
      for(const item of mediaObjects)await env.BUCKET.put(`media/${item.asset.kind}/${item.asset.id}`,item.bytes,{httpMetadata:{contentType:item.asset.content_type||'application/octet-stream'}});
    }
    const result = await restoreSnapshot(db, snapshot);
    return { ...result, pre_restore_backup: true };
    }), 200, '备份已恢复，完整性检查通过。');
  }

  if (path === '/api/admin/integrity' && method === 'GET') {
    const [orphans, invalidDates, duplicates] = await Promise.all([
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_versions v LEFT JOIN knowledge_entries e ON e.id=v.entry_id WHERE e.id IS NULL'),
      first(db, `SELECT COUNT(*) AS count FROM knowledge_entries WHERE length(date)<>10 OR date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
      first(db, "SELECT COUNT(*) AS count FROM (SELECT date FROM knowledge_entries WHERE status='published' GROUP BY date HAVING COUNT(*)>1)")
    ]);
    const foreignKeyViolations = Number(orphans?.count || 0);
    const violations = [];
    if (foreignKeyViolations) violations.push({ type: 'orphan_versions', count: foreignKeyViolations });
    if (Number(invalidDates?.count || 0)) violations.push({ type: 'invalid_dates', count: Number(invalidDates.count) });
    if (Number(duplicates?.count || 0)) violations.push({ type: 'duplicate_published_dates', count: Number(duplicates.count) });
    let mediaIntegrity = { status: 'unavailable', checked: 0, missing_count: 0, missing: [] };
    if (env.BUCKET?.list) {
      try {
        const [assets, objectKeys] = await Promise.all([
          all(db, 'SELECT id,kind,filename FROM media_assets ORDER BY id'),
          listMediaObjectKeys(env)
        ]);
        const missing = assets.filter(asset => ['image','video','pdf'].includes(asset.kind) && !objectKeys.has(`media/${asset.kind}/${asset.id}`));
        mediaIntegrity = {
          status: missing.length ? 'missing' : 'ok',
          checked: assets.length,
          missing_count: missing.length,
          missing: missing.slice(0, 50).map(asset => ({ id: asset.id, kind: asset.kind, filename: asset.filename }))
        };
        if (missing.length) violations.push({ type: 'missing_media_objects', count: missing.length });
      } catch {
        // A storage listing outage must be reported as unavailable, not mistaken for missing assets.
      }
    }
    const integrity = violations.length ? 'failed' : 'ok';
    await logAction(db, 'database.integrity_check', null, { integrity, foreign_key_violations: foreignKeyViolations, media_status: mediaIntegrity.status, missing_media: mediaIntegrity.missing_count });
    return json({ integrity, foreign_key_violations: foreignKeyViolations, media_integrity: mediaIntegrity, violations });
  }
  if (path === '/api/admin/status' && method === 'GET') {
    const [published, drafts, trash, databaseResult, backupResult] = await Promise.all([
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='published'"),
      first(db, 'SELECT COUNT(*) AS count FROM knowledge_drafts'),
      first(db, "SELECT COUNT(*) AS count FROM knowledge_entries WHERE status='trash'"),
      readDatabaseMetrics(db, env),
      env.BUCKET ? listBackupObjects(env).then(objects => ({ status: 'available', objects }))
        .catch(cause => {
          console.error('ClassNote backup metrics unavailable', String(cause?.message || cause));
          return { status: 'unavailable', objects: [], reason: '备份存储当前不可读取。' };
        }) : Promise.resolve({ status: 'unavailable', objects: [], reason: '备份存储未配置。' })
    ]);
    const backupObjects = backupResult.objects;
    const backupBytes = backupObjects.reduce((sum, object) => sum + Math.max(0, Number(object.size) || 0), 0);
    const databaseMetrics = databaseResult;
    return json({
      node: env.DATABASE_CAPABILITIES?.label || env.RUNTIME_PLATFORM || 'Cloudflare Workers',
      uptime_seconds: typeof env.UPTIME_SECONDS === 'function' ? env.UPTIME_SECONDS() : null,
      database_size_bytes: databaseMetrics.status === 'available' ? databaseMetrics.size_bytes : null,
      database: databaseMetrics,
      object_storage: { status: 'unavailable', reason: '当前存储适配器未提供对象存储总用量统计。' },
      backup_storage: { status: backupResult.status, count: backupObjects.length, size_bytes: backupResult.status === 'available' ? backupBytes : null, reason: backupResult.reason || null },
      data_dir: env.DATABASE_CAPABILITIES?.label || env.RUNTIME_PLATFORM || '托管数据库与对象存储',
      published_count: Number(published?.count || 0),
      draft_count: Number(drafts?.count || 0), trash_count: Number(trash?.count || 0),
      backup_retention: Math.max(1, Number.parseInt(env.BACKUP_RETENTION || '20', 10) || 20),
      backup_count: backupObjects.length, secure_cookie: true
    });
  }
  if (path === '/api/admin/logs' && method === 'GET') {
    const requested = Number.parseInt(url.searchParams.get('limit') || '100', 10) || 100;
    const limit = Math.min(250, Math.max(1, requested));
    const logs = await all(db, 'SELECT id,action,target,details,created_at FROM system_logs ORDER BY id DESC LIMIT ?', limit);
    return json(logs.map(row => ({ ...row, details: (() => { try { return JSON.parse(row.details || '{}'); } catch { return {}; } })() })));
  }


  // --- Classroom Suite v5 Admin Endpoints ---
  if (path === '/api/admin/exams' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, "SELECT * FROM exam_sessions ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, start_time ASC, id DESC");
    return json(rows.map(r => ({ ...r, id: Number(r.id), lock_screen: Boolean(Number(r.lock_screen)) })));
  }
  if (path === '/api/admin/exams' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const title = String(body.title || '').trim().slice(0, 120);
    if (!title) error(400, '考试或自习标题为必填项。');
    const subject = String(body.subject || '').trim().slice(0, 60);
    const startTime = String(body.start_time || '').trim().slice(0, 40);
    const endTime = String(body.end_time || '').trim().slice(0, 40);
    const reminder = Math.max(0, Math.min(60, Math.round(Number(body.reminder_minutes ?? 15) || 15)));
    const note = String(body.discipline_note || '请保持考场安静，独立作答，禁止交头接耳。').trim().slice(0, 300);
    const lockScreen = body.lock_screen === false ? 0 : 1;
    const nowIso = timestamp();
    const ins = await run(db, "INSERT INTO exam_sessions(title,subject,start_time,end_time,reminder_minutes,discipline_note,lock_screen,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'scheduled',?,?)",
      title, subject, startTime, endTime, reminder, note, lockScreen, nowIso, nowIso);
    const id = Number(ins.meta.last_row_id);
    await logAction(db, 'exam.create', id, { title, subject });
    return json({ id, title, subject, start_time: startTime, end_time: endTime, reminder_minutes: reminder, discipline_note: note, lock_screen: Boolean(lockScreen), status: 'scheduled', created_at: nowIso, updated_at: nowIso }, 201, '考试/自习场次已创建。');
  }
  const examRoute = path.match(/^\/api\/admin\/exams\/(\d+)(?:\/(start|end))?$/);
  if (examRoute) {
    await ensureClassroomSuiteSchema(db);
    const examId = validId(examRoute[1]);
    const action = examRoute[2] || '';
    const existing = await first(db, 'SELECT * FROM exam_sessions WHERE id=?', examId);
    if (!existing) error(404, '找不到该考试场次。');
    const nowIso = timestamp();
    if (method === 'POST' && action === 'start') {
      await run(db, "UPDATE exam_sessions SET status='ended', updated_at=? WHERE status='active' AND id<>?", nowIso, examId);
      await run(db, "UPDATE exam_sessions SET status='active', updated_at=? WHERE id=?", nowIso, examId);
      await logAction(db, 'exam.start', examId, { title: existing.title });
      const updated = await first(db, 'SELECT * FROM exam_sessions WHERE id=?', examId);
      return json({ ...updated, id: Number(updated.id), lock_screen: Boolean(Number(updated.lock_screen)) }, 200, '考试/自习专注模式已开启。');
    }
    if (method === 'POST' && action === 'end') {
      await run(db, "UPDATE exam_sessions SET status='ended', updated_at=? WHERE id=?", nowIso, examId);
      await logAction(db, 'exam.end', examId, { title: existing.title });
      const updated = await first(db, 'SELECT * FROM exam_sessions WHERE id=?', examId);
      return json({ ...updated, id: Number(updated.id), lock_screen: Boolean(Number(updated.lock_screen)) }, 200, '考试/自习专注模式已结束。');
    }
    if (method === 'DELETE' && !action) {
      await run(db, 'DELETE FROM exam_sessions WHERE id=?', examId);
      await logAction(db, 'exam.delete', examId, { title: existing.title });
      return json({ id: examId }, 200, '考试场次已删除。');
    }
  }

  // Duty Roster
  if (path === '/api/admin/duty' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM duty_groups ORDER BY sort_order ASC, id ASC');
    return json(rows.map(r => ({ id: Number(r.id), group_name: r.group_name, members: parseStoredJson(r.members_json, []), sort_order: Number(r.sort_order || 0), is_active: Boolean(Number(r.is_active)), active_date: r.active_date || '', note: r.note || '', updated_at: r.updated_at })));
  }
  if (path === '/api/admin/duty' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const groupName = String(body.group_name || '').trim().slice(0, 60);
    if (!groupName) error(400, '值日小组名称为必填项。');
    const members = Array.isArray(body.members)
      ? body.members.map(m => String(m).trim()).filter(Boolean).slice(0, 20)
      : String(body.members || '').split(/[,，、\s]+/).map(m => m.trim()).filter(Boolean).slice(0, 20);
    const note = String(body.note || '').trim().slice(0, 160);
    const existingCount = await first(db, 'SELECT COUNT(*) AS c FROM duty_groups');
    const isActive = Number(existingCount?.c || 0) === 0 || body.is_active ? 1 : 0;
    const nowIso = timestamp();
    if (isActive) await run(db, 'UPDATE duty_groups SET is_active=0');
    const ins = await run(db, 'INSERT INTO duty_groups(group_name,members_json,sort_order,is_active,active_date,note,updated_at) VALUES(?,?,?,?,?,?,?)',
      groupName, JSON.stringify(members), Number(existingCount?.c || 0), isActive, nowIso.slice(0, 10), note, nowIso);
    const id = Number(ins.meta.last_row_id);
    return json({ id, group_name: groupName, members, is_active: Boolean(isActive), active_date: nowIso.slice(0, 10), note, updated_at: nowIso }, 201, '值日小组已添加。');
  }
  if (path === '/api/admin/duty/rotate' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM duty_groups ORDER BY sort_order ASC, id ASC');
    if (!rows.length) error(409, '请先添加至少一个值日小组。');
    const curIdx = rows.findIndex(r => Number(r.is_active) === 1);
    const nextIdx = (curIdx + 1) % rows.length;
    const nextRow = rows[nextIdx];
    const nowIso = timestamp();
    await run(db, 'UPDATE duty_groups SET is_active=0');
    await run(db, 'UPDATE duty_groups SET is_active=1, active_date=?, updated_at=? WHERE id=?', nowIso.slice(0, 10), nowIso, Number(nextRow.id));
    return json({ id: Number(nextRow.id), group_name: nextRow.group_name, members: parseStoredJson(nextRow.members_json, []), is_active: true, active_date: nowIso.slice(0, 10) }, 200, `已轮换至 ${nextRow.group_name} 值日。`);
  }
  const dutyRoute = path.match(/^\/api\/admin\/duty\/(\d+)$/);
  if (dutyRoute && method === 'DELETE') {
    await ensureClassroomSuiteSchema(db);
    const dutyId = validId(dutyRoute[1]);
    await run(db, 'DELETE FROM duty_groups WHERE id=?', dutyId);
    return json({ id: dutyId }, 200, '值日小组已删除。');
  }

  // Class Countdowns
  if (path === '/api/admin/countdowns' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM class_countdowns ORDER BY pinned DESC, target_date ASC, id ASC');
    return json(rows.map(r => ({ ...r, id: Number(r.id), pinned: Boolean(Number(r.pinned)) })));
  }
  if (path === '/api/admin/countdowns' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const title = String(body.title || '').trim().slice(0, 80);
    const targetDate = String(body.target_date || '').trim();
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) error(400, '请填写有效的倒数日标题和日期（YYYY-MM-DD）。');
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#0a84ff';
    const pinned = body.pinned ? 1 : 0;
    const nowIso = timestamp();
    const ins = await run(db, 'INSERT INTO class_countdowns(title,target_date,color,pinned,created_at,updated_at) VALUES(?,?,?,?,?,?)',
      title, targetDate, color, pinned, nowIso, nowIso);
    return json({ id: Number(ins.meta.last_row_id), title, target_date: targetDate, color, pinned: Boolean(pinned), created_at: nowIso, updated_at: nowIso }, 201, '重要倒数日已添加。');
  }
  const cdRoute = path.match(/^\/api\/admin\/countdowns\/(\d+)$/);
  if (cdRoute && method === 'DELETE') {
    await ensureClassroomSuiteSchema(db);
    const cdId = validId(cdRoute[1]);
    await run(db, 'DELETE FROM class_countdowns WHERE id=?', cdId);
    return json({ id: cdId }, 200, '倒数日已删除。');
  }

  // Group Points
  if (path === '/api/admin/points' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM group_points ORDER BY score DESC, id ASC');
    return json(rows.map(r => ({ ...r, id: Number(r.id), score: Number(r.score || 0) })));
  }
  if (path === '/api/admin/points' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) error(400, '小组名称为必填项。');
    const score = Math.round(Number(body.score || 0)) || 0;
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#30d158';
    const nowIso = timestamp();
    const ins = await run(db, 'INSERT INTO group_points(name,score,color,updated_at) VALUES(?,?,?,?)', name, score, color, nowIso);
    return json({ id: Number(ins.meta.last_row_id), name, score, color, updated_at: nowIso }, 201, '积分小组已创建。');
  }
  const ptsRoute = path.match(/^\/api\/admin\/points\/(\d+)(?:\/(adjust))?$/);
  if (ptsRoute) {
    await ensureClassroomSuiteSchema(db);
    const pid = validId(ptsRoute[1]);
    const action = ptsRoute[2] || '';
    const existing = await first(db, 'SELECT * FROM group_points WHERE id=?', pid);
    if (!existing) error(404, '找不到该积分小组。');
    if (method === 'POST' && action === 'adjust') {
      const body = await readJson(request);
      const delta = Math.max(-100, Math.min(100, Math.round(Number(body.delta || 0))));
      const nextScore = Math.max(0, Number(existing.score || 0) + delta);
      const nowIso = timestamp();
      await run(db, 'UPDATE group_points SET score=?, updated_at=? WHERE id=?', nextScore, nowIso, pid);
      return json({ id: pid, name: existing.name, score: nextScore, delta, updated_at: nowIso }, 200, `${existing.name} 积分已更新为 ${nextScore}。`);
    }
    if (method === 'DELETE' && !action) {
      await run(db, 'DELETE FROM group_points WHERE id=?', pid);
      return json({ id: pid }, 200, '积分小组已删除。');
    }
  }

  // Quick Upload Admin Management
  if (path === '/api/admin/quick-upload/list' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM quick_uploads ORDER BY id DESC LIMIT 40');
    return json(rows.map(r => ({
      id: Number(r.id),
      media_id: r.media_id,
      filename: r.filename,
      status: r.status,
      send_to_whiteboard: Boolean(Number(r.send_to_whiteboard)),
      image_url: `/api/media/image/${encodeURIComponent(r.media_id)}`,
      created_at: r.created_at
    })));
  }
  const quAdminRoute = path.match(/^\/api\/admin\/quick-upload\/(\d+)(?:\/(approve))?$/);
  if (quAdminRoute) {
    await ensureClassroomSuiteSchema(db);
    const qid = validId(quAdminRoute[1]);
    const action = quAdminRoute[2] || '';
    if (method === 'POST' && action === 'approve') {
      const body = await readJson(request).catch(() => ({}));
      const toWb = body.send_to_whiteboard ? 1 : 0;
      await run(db, "UPDATE quick_uploads SET status='approved', send_to_whiteboard=? WHERE id=?", toWb, qid);
      return json({ id: qid, status: 'approved', send_to_whiteboard: Boolean(toWb) }, 200, toWb ? '已审核并推送至大屏白板。' : '已审核并上屏展示。');
    }
    if (method === 'DELETE' && !action) {
      await run(db, 'DELETE FROM quick_uploads WHERE id=?', qid);
      return json({ id: qid }, 200, '课堂传图记录已删除。');
    }
  }

  // Admin Classroom File Transfer Assistant & Temporary Media Library APIs
  if (path === '/api/admin/transfer/lobby' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const nowIso = timestamp();
    const freshSince = new Date(Date.now() - 120 * 1000).toISOString();
    const rows = await all(db,
      'SELECT code,token,terminal_id,terminal_name,class_name,expires_at,last_seen_at FROM transfer_lobby_sessions WHERE active=1 AND expires_at>? AND last_seen_at>=? ORDER BY last_seen_at DESC LIMIT 5',
      nowIso, freshSince);
    const origin = new URL(request.url).origin;
    return json({
      active_lobbies: rows.map((r) => ({
        pair_code: r.code,
        token: r.token,
        terminal_id: r.terminal_id || '',
        terminal_name: r.terminal_name || '教室大屏',
        class_name: r.class_name || '',
        upload_url: `${origin}/upload?token=${encodeURIComponent(r.token)}`,
        expires_at: r.expires_at,
        last_seen_at: r.last_seen_at
      }))
    }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/transfer/items' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    await pruneExpiredTransferItems(db);
    const cfg = await readTransferConfig(db);
    const rows = await all(db, 'SELECT * FROM temp_transfer_items ORDER BY id ASC LIMIT 120');
    const nowIso = timestamp();
    let tok = await first(db, "SELECT * FROM quick_upload_tokens WHERE status='active' AND expires_at>? ORDER BY created_at DESC LIMIT 1", nowIso);
    if (!tok) {
      const token = randomToken().slice(0, 24);
      const expiresAt = new Date(Date.now() + 120 * 60 * 1000).toISOString();
      await run(db, 'INSERT INTO quick_upload_tokens(token,terminal_id,expires_at,require_approval,max_uploads,upload_count,status,created_at) VALUES(?,?,?,?,?,?,?,?)',
        token, '', expiresAt, cfg.require_approval ? 1 : 0, 200, 0, 'active', nowIso);
      tok = { token, expires_at: expiresAt };
    }
    const origin = new URL(request.url).origin;
    return json({
      config: cfg,
      token_info: {
        token: tok.token,
        upload_url: `${origin}/upload?token=${encodeURIComponent(tok.token)}`,
        expires_at: tok.expires_at
      },
      items: rows.map(shapeTransferItem)
    }, 200, 'ok', { 'Cache-Control': 'no-store' });
  }
  if (path === '/api/admin/transfer/token/refresh' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const cfg = await readTransferConfig(db);
    await run(db, "UPDATE quick_upload_tokens SET status='revoked' WHERE status='active'");
    const token = randomToken().slice(0, 24);
    const ttlMinutes = Math.max(5, Math.min(1440, Number(body.ttl_minutes || 120)));
    const nowIso = timestamp();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    await run(db, 'INSERT INTO quick_upload_tokens(token,terminal_id,expires_at,require_approval,max_uploads,upload_count,status,created_at) VALUES(?,?,?,?,?,?,?,?)',
      token, '', expiresAt, cfg.require_approval ? 1 : 0, 200, 0, 'active', nowIso);
    const origin = new URL(request.url).origin;
    return json({
      token,
      upload_url: `${origin}/upload?token=${encodeURIComponent(token)}`,
      expires_at: expiresAt
    }, 201, '已刷新扫码传输二维码，旧二维码已作废。');
  }
  if (path === '/api/admin/transfer/config' && method === 'PUT') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const cur = await readTransferConfig(db);
    const requireApproval = body.require_approval === undefined ? (cur.require_approval ? 1 : 0) : (body.require_approval ? 1 : 0);
    const retentionHours = body.retention_hours === undefined ? cur.retention_hours : Math.max(1, Math.min(168, Math.round(Number(body.retention_hours || 24))));
    const nowIso = timestamp();
    await run(db, 'UPDATE temp_transfer_config SET require_approval=?, retention_hours=?, updated_at=? WHERE id=1', requireApproval, retentionHours, nowIso);
    await run(db, "UPDATE quick_upload_tokens SET require_approval=? WHERE status='active'", requireApproval);
    return json(await readTransferConfig(db), 200, '临时媒体库设置已保存。');
  }
  if (path === '/api/admin/transfer/send' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const cfg = await readTransferConfig(db);
    const item = await ingestTransferPayload(request, db, {
      token: 'admin',
      senderRole: 'admin',
      senderLabel: '电脑管理端',
      requireApproval: false,
      retentionHours: cfg.retention_hours
    });
    return json(item, 201, '已发送到临时媒体库。');
  }
  if (path === '/api/admin/transfer/present/close' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    await readTransferConfig(db);
    await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
    return json({ active_present_item_id: null }, 200, '已关闭大屏投屏预览。');
  }
  if (path === '/api/admin/transfer/clear' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    await readTransferConfig(db);
    await run(db, 'DELETE FROM temp_transfer_items');
    await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
    return json({ cleared: true }, 200, '临时媒体库已清空。');
  }
  const adminTransferItemRoute = path.match(/^\/api\/admin\/transfer\/items\/(\d+)(?:\/(approve|present|promote))?$/);
  if (adminTransferItemRoute) {
    await ensureClassroomSuiteSchema(db);
    const tid = validId(adminTransferItemRoute[1]);
    const act = adminTransferItemRoute[2] || '';
    const item = await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', tid);
    if (!item) error(404, '找不到该临时媒体记录。');
    if (method === 'POST' && act === 'approve') {
      const body = await readJson(request).catch(() => ({}));
      const toWb = body.send_to_whiteboard ? 1 : 0;
      await run(db, "UPDATE temp_transfer_items SET status='approved', send_to_whiteboard=? WHERE id=?", toWb, tid);
      return json(shapeTransferItem(await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', tid)), 200, toWb ? '已批准并推送白板。' : '已批准上屏。');
    }
    if (method === 'POST' && act === 'present') {
      await readTransferConfig(db);
      await run(db, "UPDATE temp_transfer_items SET status='approved' WHERE id=?", tid);
      await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=?, updated_at=? WHERE id=1', tid, timestamp());
      return json({ active_present_item_id: tid, item: shapeTransferItem(await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', tid)) }, 200, '已一键投屏到大屏！');
    }
    if (method === 'POST' && act === 'promote') {
      if (!item.media_id || !['image', 'video', 'pdf'].includes(item.item_type)) {
        error(400, '仅图片、PDF、视频支持转存至永久媒体库。');
      }
      if (!item.promoted_media_id) {
        const exists = await first(db, 'SELECT id FROM media_assets WHERE id=?', item.media_id);
        if (!exists) {
          await run(db, 'INSERT INTO media_assets(id,kind,filename,content_type,bytes,created_at,deleted_at) VALUES(?,?,?,?,?,?,NULL)',
            item.media_id, item.item_type, item.title || '课堂素材', item.content_type || 'application/octet-stream', Number(item.bytes || 1), timestamp());
        }
        await run(db, 'UPDATE temp_transfer_items SET promoted_media_id=?, expires_at=? WHERE id=?', item.media_id, '', tid);
      }
      return json(shapeTransferItem(await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', tid)), 200, '已转存至永久媒体库（不再自动过期清理）。');
    }
    if (method === 'DELETE' && !act) {
      const cfg = await readTransferConfig(db);
      await run(db, 'DELETE FROM temp_transfer_items WHERE id=?', tid);
      if (cfg.active_present_item_id === tid) {
        await run(db, 'UPDATE temp_transfer_config SET active_present_item_id=NULL, updated_at=? WHERE id=1', timestamp());
      }
      return json({ id: tid }, 200, '已删除该条传输记录。');
    }
  }

  // Archive temporary transfer item to Knowledge Base
  const archiveKnowledgeMatch = path.match(/^\/api\/admin\/transfer\/items\/(\d+)\/archive-knowledge$/);
  if (archiveKnowledgeMatch && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const tid = validId(archiveKnowledgeMatch[1]);
    const item = await first(db, 'SELECT * FROM temp_transfer_items WHERE id=?', tid);
    if (!item) error(404, '找不到该临时传输记录。');
    const body = await readJson(request).catch(() => ({}));
    const title = String(body.title || item.title || '课堂归档资料').trim().slice(0, 140);
    const nowIso = timestamp();
    const todayStr = nowIso.slice(0, 10);
    const fileUrl = item.media_id ? `/api/media/${item.item_type}/${encodeURIComponent(item.media_id)}` : '';
    const content = item.item_type === 'text'
      ? (item.text_content || title)
      : item.item_type === 'image'
        ? `![${title}](${fileUrl})`
        : `[${title}](${fileUrl})`;
    const ins = await run(db, "INSERT INTO knowledge_entries(date,title,content,status,search_text,created_at,updated_at) VALUES(?,?,?,'published',?,?,?)",
      todayStr, title, content, `${title} ${item.text_content || ''}`.slice(0, 2000), nowIso, nowIso);
    await logAction(db, 'transfer.archive_knowledge', String(tid), { entry_id: Number(ins.meta.last_row_id), title });
    return json({ entry_id: Number(ins.meta.last_row_id), title }, 201, '已一键归档至学科知识库！');
  }

  // Share Bundles (Lesson Material QR Packs)
  if (path === '/api/admin/transfer/bundles' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM share_bundles ORDER BY created_at DESC LIMIT 20');
    const origin = new URL(request.url).origin;
    return json(rows.map(r => ({
      code: r.code,
      title: r.title,
      item_ids: parseStoredJson(r.item_ids_json, []),
      share_url: `${origin}/share?code=${encodeURIComponent(r.code)}`,
      expires_at: r.expires_at,
      created_at: r.created_at
    })));
  }
  if (path === '/api/admin/transfer/bundles' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request).catch(() => ({}));
    const title = String(body.title || '本节课堂学习资料包').trim().slice(0, 120);
    let itemIds = Array.isArray(body.item_ids) ? body.item_ids.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
    if (!itemIds.length) {
      const latest = await all(db, "SELECT id FROM temp_transfer_items WHERE status='approved' ORDER BY id DESC LIMIT 12");
      itemIds = latest.map(r => Number(r.id));
    }
    if (!itemIds.length) error(400, '临时媒体库暂无可分享的文件。');
    const code = randomToken(16);
    const hours = Math.max(1, Math.min(168, Number(body.ttl_hours || 48)));
    const nowIso = timestamp();
    const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
    await run(db, 'INSERT INTO share_bundles(code,title,item_ids_json,expires_at,created_at) VALUES(?,?,?,?,?)',
      code, title, JSON.stringify(itemIds), expiresAt, nowIso);
    const origin = new URL(request.url).origin;
    const shareUrl = `${origin}/share?code=${encodeURIComponent(code)}`;
    if (body.show_on_display) {
      await run(db, 'UPDATE qr_share_cards SET active=0');
      await run(db, 'INSERT INTO qr_share_cards(title,content,active,created_at) VALUES(?,?,1,?)', `课后资料领取 · ${title}`, shareUrl, nowIso);
    }
    await logAction(db, 'transfer.create_bundle', code, { count: itemIds.length, title });
    return json({ code, title, item_ids: itemIds, share_url: shareUrl, expires_at: expiresAt }, 201, '课后资料分享包已生成！');
  }

  // Homework Blackboard Wall CRUD
  if (path === '/api/admin/homework' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM homework_items ORDER BY pinned DESC, completed ASC, id DESC LIMIT 50');
    return json(rows.map(r => ({ ...r, id: Number(r.id), completed: Boolean(Number(r.completed)), pinned: Boolean(Number(r.pinned)) })));
  }
  if (path === '/api/admin/homework' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const subject = String(body.subject || '通用').trim().slice(0, 30);
    const content = String(body.content || '').trim().slice(0, 800);
    if (!content) error(400, '作业内容不能为空。');
    const dueLabel = String(body.due_label || '明早交').trim().slice(0, 40);
    const pinned = body.pinned ? 1 : 0;
    const nowIso = timestamp();
    const ins = await run(db, 'INSERT INTO homework_items(subject,content,due_label,completed,pinned,created_at,updated_at) VALUES(?,?,?,0,?,?,?)',
      subject, content, dueLabel, pinned, nowIso, nowIso);
    await logAction(db, 'homework.create', String(ins.meta.last_row_id), { subject });
    return json({ id: Number(ins.meta.last_row_id), subject, content, due_label: dueLabel, completed: false, pinned: Boolean(pinned) }, 201, '作业已发布到大屏黑板墙。');
  }
  const hwRoute = path.match(/^\/api\/admin\/homework\/(\d+)$/);
  if (hwRoute) {
    await ensureClassroomSuiteSchema(db);
    const hid = validId(hwRoute[1]);
    if (method === 'PUT') {
      const body = await readJson(request);
      const cur = await first(db, 'SELECT * FROM homework_items WHERE id=?', hid);
      if (!cur) error(404, '找不到该条作业。');
      const completed = body.completed === undefined ? Number(cur.completed) : (body.completed ? 1 : 0);
      const pinned = body.pinned === undefined ? Number(cur.pinned) : (body.pinned ? 1 : 0);
      await run(db, 'UPDATE homework_items SET completed=?, pinned=?, updated_at=? WHERE id=?', completed, pinned, timestamp(), hid);
      return json({ id: hid, completed: Boolean(completed), pinned: Boolean(pinned) }, 200, '作业状态已更新。');
    }
    if (method === 'DELETE') {
      await run(db, 'DELETE FROM homework_items WHERE id=?', hid);
      return json({ id: hid }, 200, '作业已删除。');
    }
  }

  // Daily Quotes / Daily Question CRUD
  if (path === '/api/admin/daily-quotes' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM daily_quotes ORDER BY id DESC LIMIT 60');
    return json(rows.map(r => ({ ...r, id: Number(r.id) })));
  }
  if (path === '/api/admin/daily-quotes' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const category = String(body.category || '每日一言').trim().slice(0, 30);
    const content = String(body.content || '').trim().slice(0, 400);
    if (!content) error(400, '内容不能为空。');
    const author = String(body.author_or_answer || '').trim().slice(0, 120);
    const ins = await run(db, 'INSERT INTO daily_quotes(category,content,author_or_answer,created_at) VALUES(?,?,?,?)',
      category, content, author, timestamp());
    return json({ id: Number(ins.meta.last_row_id), category, content, author_or_answer: author }, 201, '已添加到每日轮换词库。');
  }
  const quoteDel = path.match(/^\/api\/admin\/daily-quotes\/(\d+)$/);
  if (quoteDel && method === 'DELETE') {
    await ensureClassroomSuiteSchema(db);
    await run(db, 'DELETE FROM daily_quotes WHERE id=?', validId(quoteDel[1]));
    return json({ id: validId(quoteDel[1]) }, 200, '已删除词条。');
  }

  // Marquee Notices CRUD
  if (path === '/api/admin/marquee' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM marquee_notices ORDER BY id DESC LIMIT 30');
    return json(rows.map(r => ({ ...r, id: Number(r.id), active: Boolean(Number(r.active)), speed_seconds: Number(r.speed_seconds || 28) })));
  }
  if (path === '/api/admin/marquee' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const text = String(body.text || '').trim().slice(0, 260);
    if (!text) error(400, '跑马灯内容不能为空。');
    const level = ['info', 'warn', 'urgent'].includes(body.level) ? body.level : 'info';
    const speed = Math.max(12, Math.min(90, Number(body.speed_seconds || 28)));
    const ins = await run(db, 'INSERT INTO marquee_notices(text,level,active,speed_seconds,created_at) VALUES(?,?,1,?,?)',
      text, level, speed, timestamp());
    return json({ id: Number(ins.meta.last_row_id), text, level, active: true, speed_seconds: speed }, 201, '底部跑马灯通知已启用。');
  }
  const marqueeRoute = path.match(/^\/api\/admin\/marquee\/(\d+)$/);
  if (marqueeRoute) {
    await ensureClassroomSuiteSchema(db);
    const mid = validId(marqueeRoute[1]);
    if (method === 'PUT') {
      const body = await readJson(request);
      await run(db, 'UPDATE marquee_notices SET active=? WHERE id=?', body.active ? 1 : 0, mid);
      return json({ id: mid, active: Boolean(body.active) }, 200, '跑马灯状态已更新。');
    }
    if (method === 'DELETE') {
      await run(db, 'DELETE FROM marquee_notices WHERE id=?', mid);
      return json({ id: mid }, 200, '跑马灯已删除。');
    }
  }

  // Quick QR Share Cards CRUD
  if (path === '/api/admin/qr-cards' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM qr_share_cards ORDER BY active DESC, id DESC LIMIT 20');
    return json(rows.map(r => ({ ...r, id: Number(r.id), active: Boolean(Number(r.active)) })));
  }
  if (path === '/api/admin/qr-cards' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const title = String(body.title || '扫码打开').trim().slice(0, 80);
    const content = String(body.content || '').trim().slice(0, 500);
    if (!content) error(400, '二维码内容或链接不能为空。');
    const active = body.active === false ? 0 : 1;
    if (active) await run(db, 'UPDATE qr_share_cards SET active=0');
    const ins = await run(db, 'INSERT INTO qr_share_cards(title,content,active,created_at) VALUES(?,?,?,?)',
      title, content, active, timestamp());
    return json({ id: Number(ins.meta.last_row_id), title, content, active: Boolean(active) }, 201, active ? '大屏快捷二维码已弹出展示。' : '快捷二维码已保存。');
  }
  const qrCardRoute = path.match(/^\/api\/admin\/qr-cards\/(\d+)(?:\/(toggle))?$/);
  if (qrCardRoute) {
    await ensureClassroomSuiteSchema(db);
    const qid = validId(qrCardRoute[1]);
    if (method === 'POST' && qrCardRoute[2] === 'toggle') {
      const cur = await first(db, 'SELECT * FROM qr_share_cards WHERE id=?', qid);
      if (!cur) error(404, '找不到该二维码卡片。');
      const next = Number(cur.active) ? 0 : 1;
      if (next) await run(db, 'UPDATE qr_share_cards SET active=0');
      await run(db, 'UPDATE qr_share_cards SET active=? WHERE id=?', next, qid);
      return json({ id: qid, active: Boolean(next) }, 200, next ? '已在大屏弹出该二维码。' : '已收起大屏二维码。');
    }
    if (method === 'DELETE' && !qrCardRoute[2]) {
      await run(db, 'DELETE FROM qr_share_cards WHERE id=?', qid);
      return json({ id: qid }, 200, '二维码卡片已删除。');
    }
  }

  // Class Photo Wall / Honor Gallery CRUD
  if (path === '/api/admin/photo-wall' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM photo_wall_items ORDER BY sort_order ASC, id DESC LIMIT 40');
    return json(rows.map(r => ({ ...r, id: Number(r.id), active: Boolean(Number(r.active)), image_url: `/api/media/image/${encodeURIComponent(r.media_id)}` })));
  }
  if (path === '/api/admin/photo-wall' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const mediaId = String(body.media_id || '').trim();
    if (!mediaId) error(400, '请选择一张图片加入照片墙。');
    const caption = String(body.caption || '班级风采').trim().slice(0, 120);
    const ins = await run(db, 'INSERT INTO photo_wall_items(media_id,caption,sort_order,active,created_at) VALUES(?,?,0,1,?)',
      mediaId, caption, timestamp());
    return json({ id: Number(ins.meta.last_row_id), media_id: mediaId, caption, active: true, image_url: `/api/media/image/${encodeURIComponent(mediaId)}` }, 201, '已加入班级电子照片墙。');
  }
  const pwDel = path.match(/^\/api\/admin\/photo-wall\/(\d+)$/);
  if (pwDel && method === 'DELETE') {
    await ensureClassroomSuiteSchema(db);
    await run(db, 'DELETE FROM photo_wall_items WHERE id=?', validId(pwDel[1]));
    return json({ id: validId(pwDel[1]) }, 200, '已从照片墙移除。');
  }

  // Scene Automations CRUD
  if (path === '/api/admin/automations' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM scene_automations ORDER BY trigger_time ASC, id ASC');
    return json(rows.map(r => ({ ...r, id: Number(r.id), days: parseStoredJson(r.days_json, [1,2,3,4,5]), payload: parseStoredJson(r.payload_json, {}), enabled: Boolean(Number(r.enabled)) })));
  }
  if (path === '/api/admin/automations' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const name = String(body.name || '').trim().slice(0, 80);
    const triggerTime = String(body.trigger_time || '').trim();
    if (!name || !/^\d{2}:\d{2}$/.test(triggerTime)) error(400, '请填写规则名称与 HH:MM 格式触发时间。');
    const actionType = ['class_board', 'homework_wall', 'photo_wall', 'eyecare_sleep', 'exam_focus', 'soft_reload'].includes(body.action_type) ? body.action_type : 'class_board';
    const days = Array.isArray(body.days) ? body.days.map(Number).filter(n => n >= 0 && n <= 6) : [1, 2, 3, 4, 5];
    const nowIso = timestamp();
    const ins = await run(db, 'INSERT INTO scene_automations(name,trigger_time,days_json,action_type,payload_json,enabled,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)',
      name, triggerTime, JSON.stringify(days), actionType, JSON.stringify(body.payload || {}), nowIso, nowIso);
    await logAction(db, 'automation.create', String(ins.meta.last_row_id), { name, triggerTime, actionType });
    return json({ id: Number(ins.meta.last_row_id), name, trigger_time: triggerTime, days, action_type: actionType, enabled: true }, 201, '定时场景规则已创建。');
  }
  const autoRoute = path.match(/^\/api\/admin\/automations\/(\d+)$/);
  if (autoRoute) {
    await ensureClassroomSuiteSchema(db);
    const aid = validId(autoRoute[1]);
    if (method === 'PUT') {
      const body = await readJson(request);
      await run(db, 'UPDATE scene_automations SET enabled=?, updated_at=? WHERE id=?', body.enabled ? 1 : 0, timestamp(), aid);
      return json({ id: aid, enabled: Boolean(body.enabled) }, 200, '规则状态已更新。');
    }
    if (method === 'DELETE') {
      await run(db, 'DELETE FROM scene_automations WHERE id=?', aid);
      return json({ id: aid }, 200, '定时规则已删除。');
    }
  }

  // Runtime Preferences (Odd/Even Week Parity, Watchdog Auto-Reload, Marquee/Quote toggles)
  if (path === '/api/admin/runtime-prefs' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    return json(await readRuntimePrefs(db));
  }
  if (path === '/api/admin/runtime-prefs' && method === 'PUT') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const cur = await readRuntimePrefs(db);
    const weekParity = ['auto', 'odd', 'even'].includes(body.week_parity) ? body.week_parity : cur.week_parity;
    const watchdogHour = body.watchdog_reload_hour === undefined ? cur.watchdog_reload_hour : Math.max(-1, Math.min(23, Math.round(Number(body.watchdog_reload_hour))));
    const marqueeEn = body.marquee_enabled === undefined ? (cur.marquee_enabled ? 1 : 0) : (body.marquee_enabled ? 1 : 0);
    const quoteEn = body.daily_quote_enabled === undefined ? (cur.daily_quote_enabled ? 1 : 0) : (body.daily_quote_enabled ? 1 : 0);
    const idleMin = body.photo_wall_idle_minutes === undefined ? cur.photo_wall_idle_minutes : Math.max(0, Math.min(120, Math.round(Number(body.photo_wall_idle_minutes))));
    const nowIso = timestamp();
    await run(db, 'UPDATE classroom_runtime_prefs SET week_parity=?, watchdog_reload_hour=?, marquee_enabled=?, daily_quote_enabled=?, photo_wall_idle_minutes=?, updated_at=? WHERE id=1',
      weekParity, watchdogHour, marqueeEn, quoteEn, idleMin, nowIso);
    await logAction(db, 'runtime_prefs.update', '1', { weekParity, watchdogHour });
    return json(await readRuntimePrefs(db), 200, '课表与终端运维偏好已保存。');
  }

  // Live Terminal Snapshots
  if (path === '/api/admin/snapshots' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const rows = await all(db, 'SELECT * FROM terminal_snapshots ORDER BY captured_at DESC LIMIT 20');
    return json(rows.map(r => ({ ...r, summary: parseStoredJson(r.summary_json, {}) })));
  }
  if (path === '/api/admin/snapshots/request' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const ins = await run(db, 'INSERT INTO remote_display_commands(command_type,payload_json,status,created_at,acked_at) VALUES(?,?,?,?,?)',
      'capture_snapshot', '{}', 'pending', timestamp(), '');
    return json({ id: Number(ins.meta.last_row_id), requested: true }, 201, '已向教室大屏下发实时画面回传请求。');
  }

  // Audit Logs Viewer & Full Class Config Backup/Restore
  if (path === '/api/admin/audit-logs' && method === 'GET') {
    const rows = await all(db, 'SELECT id,action,target,details,created_at FROM system_logs ORDER BY id DESC LIMIT 100').catch(() => []);
    return json(rows.map(r => ({ id: Number(r.id), action: r.action, target_id: r.target || '', detail: parseStoredJson(r.details, {}), created_at: r.created_at })));
  }
  if (path === '/api/admin/config-backup' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const [runtimePrefs, transferCfg, homework, quotes, marquees, automations, duty, countdowns, points] = await Promise.all([
      readRuntimePrefs(db),
      readTransferConfig(db),
      all(db, 'SELECT subject,content,due_label,completed,pinned FROM homework_items'),
      all(db, 'SELECT category,content,author_or_answer FROM daily_quotes'),
      all(db, 'SELECT text,level,active,speed_seconds FROM marquee_notices'),
      all(db, 'SELECT name,trigger_time,days_json,action_type,payload_json,enabled FROM scene_automations'),
      all(db, 'SELECT group_name,members_json,sort_order,is_active,note FROM duty_groups'),
      all(db, 'SELECT title,target_date,color,pinned FROM class_countdowns'),
      all(db, 'SELECT name,score,color FROM group_points')
    ]);
    return json({
      schema_version: 7,
      exported_at: timestamp(),
      runtime_prefs: runtimePrefs,
      transfer_config: transferCfg,
      homework, daily_quotes: quotes, marquees, automations, duty_groups: duty, countdowns, group_points: points
    }, 200, '班级全量配置快照已导出。');
  }
  if (path === '/api/admin/config-restore' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    if (!body || typeof body !== 'object') error(400, '无效的配置快照 JSON。');
    const nowIso = timestamp();
    if (body.runtime_prefs) {
      const rp = body.runtime_prefs;
      await readRuntimePrefs(db);
      await run(db, 'UPDATE classroom_runtime_prefs SET week_parity=?, watchdog_reload_hour=?, marquee_enabled=?, daily_quote_enabled=?, photo_wall_idle_minutes=?, updated_at=? WHERE id=1',
        ['auto', 'odd', 'even'].includes(rp.week_parity) ? rp.week_parity : 'auto',
        Math.max(-1, Math.min(23, Number(rp.watchdog_reload_hour ?? 3))),
        rp.marquee_enabled === false ? 0 : 1,
        rp.daily_quote_enabled === false ? 0 : 1,
        Math.max(0, Math.min(120, Number(rp.photo_wall_idle_minutes ?? 10))),
        nowIso);
    }
    if (Array.isArray(body.homework)) {
      await run(db, 'DELETE FROM homework_items');
      for (const h of body.homework.slice(0, 50)) {
        if (!h?.content) continue;
        await run(db, 'INSERT INTO homework_items(subject,content,due_label,completed,pinned,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',
          String(h.subject || '通用').slice(0, 30), String(h.content).slice(0, 800), String(h.due_label || '明早交').slice(0, 40), h.completed ? 1 : 0, h.pinned ? 1 : 0, nowIso, nowIso);
      }
    }
    if (Array.isArray(body.daily_quotes)) {
      await run(db, 'DELETE FROM daily_quotes');
      for (const q of body.daily_quotes.slice(0, 60)) {
        if (!q?.content) continue;
        await run(db, 'INSERT INTO daily_quotes(category,content,author_or_answer,created_at) VALUES(?,?,?,?)',
          String(q.category || '每日一言').slice(0, 30), String(q.content).slice(0, 400), String(q.author_or_answer || '').slice(0, 120), nowIso);
      }
    }
    if (Array.isArray(body.marquees)) {
      await run(db, 'DELETE FROM marquee_notices');
      for (const m of body.marquees.slice(0, 30)) {
        if (!m?.text) continue;
        await run(db, 'INSERT INTO marquee_notices(text,level,active,speed_seconds,created_at) VALUES(?,?,?,?,?)',
          String(m.text).slice(0, 260), ['info', 'warn', 'urgent'].includes(m.level) ? m.level : 'info', m.active ? 1 : 0, Math.max(12, Math.min(90, Number(m.speed_seconds || 28))), nowIso);
      }
    }
    await logAction(db, 'config.restore', 'snapshot', { restored_at: nowIso });
    return json({ restored: true, restored_at: nowIso }, 200, '班级配置快照已成功恢复！');
  }

  // Temporary Interruption with Auto-Restore
  if (path === '/api/admin/display/interrupt' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const nowIso = timestamp();
    await run(db, "UPDATE temp_interruptions SET status='ended' WHERE status='active' AND ends_at<=?", nowIso);
    const active = await first(db, "SELECT * FROM temp_interruptions WHERE status='active' ORDER BY id DESC LIMIT 1");
    return json(active ? { ...active, id: Number(active.id), auto_restore: Boolean(Number(active.auto_restore)) } : null);
  }
  if (path === '/api/admin/display/interrupt' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const type = ['notice', 'timer'].includes(body.type) ? body.type : 'notice';
    const title = String(body.title || '').trim().slice(0, 120);
    if (!title) error(400, '插播标题为必填项。');
    const content = String(body.content || '').trim().slice(0, 500);
    const durationSeconds = Math.max(15, Math.min(3600, Math.round(Number(body.duration_seconds || 180))));
    const autoRestore = body.auto_restore === false ? 0 : 1;
    const nowIso = timestamp();
    const endsAt = new Date(Date.now() + durationSeconds * 1000).toISOString();
    await run(db, "UPDATE temp_interruptions SET status='ended' WHERE status='active'");
    const ins = await run(db, "INSERT INTO temp_interruptions(type,title,content,duration_seconds,started_at,ends_at,auto_restore,previous_app,previous_mode,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,'active',?)",
      type, title, content, durationSeconds, nowIso, endsAt, autoRestore, String(body.previous_app || ''), String(body.previous_mode || ''), nowIso);
    await logAction(db, 'display.interrupt.start', Number(ins.meta.last_row_id), { type, title, duration_seconds: durationSeconds, auto_restore: Boolean(autoRestore) });
    return json({ id: Number(ins.meta.last_row_id), type, title, content, duration_seconds: durationSeconds, started_at: nowIso, ends_at: endsAt, auto_restore: Boolean(autoRestore), status: 'active' }, 201, autoRestore ? '临时插播已下发，结束后将自动恢复原界面。' : '临时插播已下发。');
  }
  if (path === '/api/admin/display/interrupt/end' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    await run(db, "UPDATE temp_interruptions SET status='ended' WHERE status='active'");
    return json({ ended: true }, 200, '临时插播已提前结束，大屏将恢复原界面。');
  }

  // Multi-Terminal Fleet Tags, Health & Batch Control
  if (path === '/api/admin/devices/health' && method === 'GET') {
    await ensureClassroomSuiteSchema(db);
    const devices = await all(rootDb, "SELECT terminal_id,terminal_name,status,last_seen FROM class_devices WHERE class_id=? AND status='bound' ORDER BY created_at DESC", requestedClassId);
    const metaRows = await all(db, 'SELECT * FROM device_fleet_meta');
    const metaMap = new Map(metaRows.map(r => [r.terminal_id, r]));
    const items = await Promise.all(devices.map(async d => {
      const m = metaMap.get(d.terminal_id);
      const tags = m ? parseStoredJson(m.tags_json, []) : [];
      const health = m ? parseStoredJson(m.health_json, {}) : {};
      const sys = await readDisplayOSSystem(db, d.terminal_id);
      const lastSeenMs = d.last_seen ? Date.parse(d.last_seen) : 0;
      const online = Boolean(lastSeenMs && Date.now() - lastSeenMs < 45000);
      return {
        terminal_id: d.terminal_id,
        terminal_name: d.terminal_name || '教室大屏',
        online,
        online_state: online ? 'online' : (health.offline_cached ? 'offline-cached' : 'offline'),
        active_system: sys.active_system || 'classic',
        desired_system: sys.desired_system || 'classic',
        tags,
        health: {
          version_hash: health.version_hash || '',
          fullscreen: Boolean(health.fullscreen),
          local_lock: Boolean(health.local_lock),
          offline_cached: Boolean(health.offline_cached),
          applied_revision: Number(health.applied_revision || 0),
          active_app: health.active_app || '',
          memory_mb: health.memory_mb ?? null,
          reported_at: health.reported_at || d.last_seen || null
        }
      };
    }));
    return json({ terminals: items, total: items.length, online_count: items.filter(i => i.online).length });
  }
  const deviceTagsRoute = path.match(/^\/api\/admin\/devices\/([A-Za-z0-9_-]{8,80})\/tags$/);
  if (deviceTagsRoute && method === 'PUT') {
    await ensureClassroomSuiteSchema(db);
    const tid = deviceTagsRoute[1];
    const body = await readJson(request);
    const tags = Array.isArray(body.tags)
      ? [...new Set(body.tags.map(t => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 10)
      : String(body.tags || '').split(/[,，、\s]+/).map(t => t.trim().slice(0, 24)).filter(Boolean).slice(0, 10);
    const nowIso = timestamp();
    await run(db, `INSERT INTO device_fleet_meta(terminal_id,tags_json,health_json,updated_at) VALUES(?,?,'{}',?)
      ON CONFLICT(terminal_id) DO UPDATE SET tags_json=excluded.tags_json,updated_at=excluded.updated_at`,
      tid, JSON.stringify(tags), nowIso);
    return json({ terminal_id: tid, tags, updated_at: nowIso }, 200, '终端分组标签已保存。');
  }
  if (path === '/api/admin/devices/batch-action' && method === 'POST') {
    await ensureClassroomSuiteSchema(db);
    const body = await readJson(request);
    const ids = Array.isArray(body.terminal_ids) ? body.terminal_ids.map(x => String(x).trim()).filter(Boolean) : [];
    const action = String(body.action || '');
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    if (!ids.length) error(400, '请至少选择一台目标终端。');
    if (!['switch_system', 'urgent_notice', 'soft_reload'].includes(action)) error(400, '不支持的批量操作类型。');
    const results = [];
    const nowIso = timestamp();
    for (const tid of ids) {
      try {
        if (action === 'switch_system') {
          const targetSys = ['classic', 'display-os'].includes(payload.system_id) ? payload.system_id : 'display-os';
          const curSys = await readDisplayOSSystem(db, tid);
          const nextRev = Number(curSys.system_revision || 0) + 1;
          await run(db, `INSERT INTO display_os_systems(terminal_id,active_system,desired_system,system_revision,applied_config_revision,last_error,updated_at)
            VALUES(?,?,?,?,?,'',?) ON CONFLICT(class_id,terminal_id) DO UPDATE SET desired_system=excluded.desired_system,system_revision=excluded.system_revision,updated_at=excluded.updated_at`,
            tid, curSys.active_system || 'classic', targetSys, nextRev, curSys.applied_config_revision || 0, nowIso);
          results.push({ terminal_id: tid, ok: true, status: 'queued', message: `已下发切换至 ${targetSys}` });
        } else if (action === 'urgent_notice') {
          const title = String(payload.title || '紧急通知').trim().slice(0, 120);
          const content = String(payload.content || '').trim().slice(0, 500);
          const duration = Math.max(30, Math.min(1800, Number(payload.duration_seconds || 180)));
          const endsAt = new Date(Date.now() + duration * 1000).toISOString();
          await run(db, "INSERT INTO temp_interruptions(type,title,content,duration_seconds,started_at,ends_at,auto_restore,previous_app,previous_mode,status,created_at) VALUES('notice',?,?,?,?,?,1,'','','active',?)",
            title, content, duration, nowIso, endsAt, nowIso);
          results.push({ terminal_id: tid, ok: true, status: 'sent', message: '紧急通知已下发' });
        } else if (action === 'soft_reload') {
          const cmdId = randomToken().slice(0, 20);
          await run(db, "INSERT INTO display_commands(id,command_type,payload_json,status,target_terminal_id,created_at,updated_at) VALUES(?,?,?,'pending',?,?,?)",
            cmdId, 'soft_reload', JSON.stringify({ reason: 'admin-batch-reload' }), tid, nowIso, nowIso);
          results.push({ terminal_id: tid, ok: true, status: 'queued', message: '软重载指令已入队' });
        }
      } catch (err) {
        results.push({ terminal_id: tid, ok: false, status: 'failed', message: String(err?.message || '执行失败') });
      }
    }
    await logAction(db, `devices.batch.${action}`, null, { count: ids.length, ok: results.filter(r => r.ok).length });
    return json({ action, results, ok_count: results.filter(r => r.ok).length, total: results.length }, 200, `批量操作已提交（${results.filter(r => r.ok).length}/${results.length} 成功）。`);
  }

  error(404, '找不到该 API。');
}

function assetPath(pathname) {
  if (pathname === '/') return '/display.html';
  if (pathname === '/admin' || pathname === '/admin/') return '/admin.html';
  if (pathname === '/display' || pathname === '/display/') return '/display.html';
  if (pathname === '/display-os' || pathname === '/display-os/') return '/display-os.html';
  if (pathname === '/upload' || pathname === '/upload/') return '/upload.html';
  if (pathname === '/share' || pathname === '/share/') return '/share.html';
  return pathname;
}

function serveAsset(request, pathname) {
  const asset = ASSETS[pathname];
  if (!asset) return new Response('Not found', { status: 404, headers: responseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }) });
  const previewFramePolicy = ['/display.html','/display-os.html'].includes(pathname) ? {
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'self'; img-src 'self' data:; media-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'"
  } : {};
  const headers = responseHeaders({
    'Content-Type': asset.contentType,
    'Cache-Control': pathname.endsWith('.html') ? 'no-cache' : pathname.endsWith('/assets/fonts/oppo-sans-4.0.ttf') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    ...previewFramePolicy
  });
  let body = asset.body;
  if (asset.encoding === 'base64') {
    body = decodedAssetBodies.get(pathname);
    if (!body) {
      body = Uint8Array.from(atob(asset.body), character => character.charCodeAt(0));
      decodedAssetBodies.set(pathname, body);
    }
  }
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}

async function handle(request, env) {
  const requestId = randomToken(12);
  try {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const apiResponse = await routeApi(request, env, url);
      apiResponse.headers.set('X-Request-Id', requestId);
      return apiResponse;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: responseHeaders({ Allow: 'GET, HEAD' }) });
    return serveAsset(request, assetPath(url.pathname));
  } catch (cause) {
    const status = cause instanceof HttpError ? cause.status : 500;
    if (status >= 500) console.error('ClassNote request failed', requestId, request.method, new URL(request.url).pathname, cause?.stack || cause);
    const diagnostics = env.SESSION_SECRET && request.headers.get('x-classnote-diagnostics') === env.SESSION_SECRET;
    const message = status === 413 ? '请求内容超过 5 MB 限制。' : cause instanceof HttpError ? cause.message : diagnostics ? String(cause?.message || cause) : '服务器暂时无法处理该请求。';
    const data = cause instanceof HttpError ? cause.data : null;
    const headers = { 'X-Request-Id': requestId };
    if (status === 429 && Number.isSafeInteger(Number(data?.retry_after_seconds))) headers['Retry-After'] = String(data.retry_after_seconds);
    return json(data, status, message, headers);
  }
}

export default {
  fetch: handle,
  async scheduled(event, env) {
    // Scheduled work is evaluated independently inside each active class scope.
    try {
      const rootDb = getDb(env);
      const classes = await all(rootDb, "SELECT class_id FROM classes WHERE status='active' ORDER BY class_id");
      for (const row of classes) {
        const scoped = classDb(rootDb, row.class_id);
        await expireStaleDisplayCommands(scoped);
        await processAnnouncementSchedule(scoped);
        await publishDue(scoped);
        await settleExpiredCountdown(scoped);
        const boundDeviceRows = await all(rootDb, "SELECT terminal_id FROM class_devices WHERE class_id=? AND status='bound'", row.class_id);
        const boundDeviceIds = new Set(boundDeviceRows.map(device => device.terminal_id));
        const deviceStates = await all(scoped, 'SELECT terminal_id FROM display_device_states');
        for (const deviceState of deviceStates) if (boundDeviceIds.has(deviceState.terminal_id)) await settleExpiredCountdown(scoped, deviceState.terminal_id);
        const automationNow=new Date().toISOString();
        await run(scoped, `UPDATE display_os_automation_runs SET status='expired',detail='触发已过期，未在有效期内执行。',finished_at=?
          WHERE status IN ('pending','received') AND expires_at<=?`, automationNow, automationNow);
        const automationSystems=await all(scoped, "SELECT terminal_id FROM display_os_systems WHERE active_system='display-os' AND desired_system='display-os'");
        for(const device of automationSystems)if(boundDeviceIds.has(device.terminal_id))await evaluateDisplayAutomation(scoped,device.terminal_id,Date.now(),{maxHeartbeatAgeMs:5*60_000});
        await applyCurrentDisplayPlan(scoped);
        await pruneOrphanedDeviceQueues(rootDb, scoped, row.class_id);
      }
      const cron = String(event?.cron || '');
      if (['0 2 * * *', '0 2 * * 1', '0 2 1 * *'].includes(cron)) {
        const kind = cron === '0 2 * * 1' ? 'weekly' : cron === '0 2 1 * *' ? 'monthly' : 'daily';
        const today = dateToday();
        const backups = await listBackupObjects(env);
        for (const row of classes) {
          const alreadyCreated = backups.some(object =>
            (object.customMetadata?.class_id || 'default') === row.class_id && object.customMetadata?.kind === kind &&
            String(object.customMetadata?.created_at || '').slice(0, 10) === today
          );
          if (!alreadyCreated) await withBackupOperation(row.class_id, '创建定时备份', () => createBackup(env, kind, row.class_id));
        }
      }
      return true;
    } catch (cause) {
      console.error('ClassNote scheduled backup failed', cause?.stack || cause);
      return false;
    }
  }
};
