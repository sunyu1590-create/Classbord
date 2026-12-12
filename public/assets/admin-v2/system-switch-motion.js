/**
 * 管理端 Classic OS ↔ Display OS 切换的过渡层。
 *
 * 切换是一次「下发指令 + 终端上报确认」的异步过程，等待期间不能让管理员
 * 重复点击，否则会互相打架。这里负责：
 * 1. 全局互斥标记（isSystemSwitchInProgress）；
 * 2. 一层不可交互的过渡遮罩，避免看到中间态；
 * 3. 轮询直到终端上报的 active_system 等于目标，或超时。
 *
 * 真正的接口调用与成功提示由调用方通过 submitSwitch / pollStatus / onComplete 注入。
 */

const DEFAULT_TIMEOUT_MS = 45000;
const DEFAULT_INTERVAL_MS = 2000;
const OVERLAY_ID = 'cn-system-switch-overlay';

let switchInProgress = false;

export function isSystemSwitchInProgress() {
  return switchInProgress;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function ensureOverlay(targetSystem, terminalName) {
  if (typeof document === 'undefined') return null;
  const label = targetSystem === 'display-os' ? 'Display OS' : 'Classic OS';
  let overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'cn-system-switch';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = `
      <div class="cn-system-switch__panel">
        <div class="cn-system-switch__spinner" aria-hidden="true"></div>
        <p class="cn-system-switch__title"></p>
        <p class="cn-system-switch__hint" data-switch-hint>正在等待终端上报，通常需要几秒</p>
      </div>`;
    const style = document.createElement('style');
    style.textContent = `
      .cn-system-switch{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;
        background:color-mix(in srgb, var(--cn-surface,#fff) 72%, transparent);backdrop-filter:blur(6px);
        opacity:0;transition:opacity .18s ease}
      .cn-system-switch.is-visible{opacity:1}
      .cn-system-switch__panel{display:grid;justify-items:center;gap:10px;padding:24px 28px;border-radius:18px;
        background:var(--cn-surface,#fff);box-shadow:0 18px 48px rgba(15,23,42,.18);max-width:min(86vw,320px);text-align:center}
      .cn-system-switch__spinner{width:26px;height:26px;border-radius:50%;
        border:2.5px solid color-mix(in srgb, var(--cn-accent,#2563eb) 26%, transparent);
        border-top-color:var(--cn-accent,#2563eb);animation:cn-switch-spin .8s linear infinite}
      .cn-system-switch__title{margin:0;font-weight:600;color:var(--cn-text,#0f172a)}
      .cn-system-switch__hint{margin:0;font-size:12px;line-height:1.5;color:var(--cn-muted,#64748b)}
      @keyframes cn-switch-spin{to{transform:rotate(360deg)}}
      @media (prefers-reduced-motion: reduce){.cn-system-switch__spinner{animation-duration:2.4s}}
    `;
    document.head.appendChild(style);
    document.body.appendChild(overlay);
  }
  overlay.querySelector('.cn-system-switch__title').textContent = `正在切换至 ${label}`;
  const hint = overlay.querySelector('[data-switch-hint]');
  if (hint) hint.textContent = terminalName ? `${terminalName} 正在准备，通常需要几秒` : '正在等待终端上报，通常需要几秒';
  requestAnimationFrame(() => overlay.classList.add('is-visible'));
  if (prefersReducedMotion()) overlay.style.transition = 'none';
  return overlay;
}

function removeOverlay(overlay) {
  if (!overlay) return;
  overlay.classList.remove('is-visible');
  const delay = prefersReducedMotion() ? 0 : 180;
  window.setTimeout(() => overlay.remove(), delay);
}

function sleep(ms) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

/**
 * @param {object} options
 * @param {string} options.targetSystem 'classic' | 'display-os'
 * @param {string} [options.terminalName]
 * @param {() => Promise<any>} options.submitSwitch
 * @param {() => Promise<any>} options.pollStatus
 * @param {(result:{ok:boolean, state?:any, error?:Error, timedOut?:boolean}) => any} [options.onComplete]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.intervalMs]
 */
export async function runAdminSystemSwitch({
  terminalName = '',
  targetSystem,
  submitSwitch,
  pollStatus,
  onComplete,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  intervalMs = DEFAULT_INTERVAL_MS
} = {}) {
  if (switchInProgress) return { ok: false, error: new Error('已有切换正在进行') };
  if (typeof submitSwitch !== 'function') throw new Error('runAdminSystemSwitch 需要 submitSwitch');

  switchInProgress = true;
  const overlay = ensureOverlay(targetSystem, terminalName);

  try {
    const submitted = await submitSwitch();
    if (submitted && submitted.active_system === targetSystem) {
      const result = { ok: true, state: submitted };
      await onComplete?.(result);
      return result;
    }

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(intervalMs);
      const latest = await pollStatus();
      if (latest && latest.active_system === targetSystem) {
        const result = { ok: true, state: latest };
        await onComplete?.(result);
        return result;
      }
    }

    const latest = await pollStatus().catch(() => null);
    const result = { ok: false, timedOut: true, state: latest, error: new Error('等待终端确认超时') };
    await onComplete?.(result);
    return result;
  } catch (error) {
    const result = { ok: false, error };
    await onComplete?.(result);
    return result;
  } finally {
    removeOverlay(overlay);
    switchInProgress = false;
  }
}

export default runAdminSystemSwitch;
