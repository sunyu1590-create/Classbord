let csrfToken = '';
let targetTerminalId = '';

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function setCsrfToken(value) { csrfToken = typeof value === 'string' ? value : ''; }
export function setTargetTerminalId(value) { targetTerminalId = typeof value === 'string' ? value : ''; }
export function getTargetTerminalId() { return targetTerminalId; }

function targetHeaderPath(path) {
  return /^\/api\/admin\/(?:display(?:\/|$)|display-os(?:\/|$)|whiteboard(?:\/|$)|display-config\/|desktop-clock\/fonts(?:\/|$)|display-scenarios(?:\/|$)|information-layouts\/[^/]+\/activate$|media\/(?:queue(?:\/|$)|play$|playlists\/[^/]+\/apply$))/.test(path);
}

export async function api(url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const { timeoutMs: timeoutOption, signal: callerSignal, ...fetchOptions } = options;
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  const path = new URL(url, location.origin).pathname;
  if (targetTerminalId && targetHeaderPath(path) && !headers.has('X-ClassNote-Target-Terminal')) {
    headers.set('X-ClassNote-Target-Terminal', targetTerminalId);
  }
  let body = options.body;
  if (body !== undefined && !(body instanceof FormData) && !(body instanceof Blob) && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && path !== '/api/admin/login') {
    if (!csrfToken) throw new ApiError('管理会话需要重新验证。', 401);
    headers.set('X-CSRF-Token', csrfToken);
  }
  const controller = new AbortController();
  const timeoutMs = Number(timeoutOption || 30000);
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...fetchOptions,
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: callerSignal && typeof AbortSignal.any === 'function' ? AbortSignal.any([controller.signal, callerSignal]) : controller.signal,
    });
    const result = await response.json().catch(() => ({ success: false, message: '服务器响应无法解析。' }));
    if (!response.ok || result.success === false) {
      const requestId = response.headers.get('X-Request-Id');
      if (response.status === 401 && path.startsWith('/api/admin/') && path !== '/api/admin/login') {
        window.dispatchEvent(new CustomEvent('cn-auth-expired'));
      }
      throw new ApiError(result.message || `请求失败 (${response.status})`, response.status, { ...(result.data || {}), request_id: requestId });
    }
    return Object.hasOwn(result, 'data') ? result.data : result;
  } catch (cause) {
    if (cause instanceof ApiError) throw cause;
    const message = cause?.name === 'AbortError' ? '请求超时，输入内容已保留，可重试。' : '网络连接失败，输入内容已保留。';
    throw new ApiError(message, 0, null);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getSession() {
  const session = await api('/api/admin/session', { timeoutMs: 8000 });
  setCsrfToken(session?.csrf_token || '');
  return session;
}

export async function login(password) {
  const session = await api('/api/admin/login', { method: 'POST', body: { password }, timeoutMs: 12000 });
  setCsrfToken(session?.csrf_token || '');
  return session;
}

export async function logout() {
  try { return await api('/api/admin/logout', { method: 'POST' }); }
  finally { setCsrfToken(''); setTargetTerminalId(''); }
}
