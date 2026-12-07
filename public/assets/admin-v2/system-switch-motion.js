/**
 * Mobile & Web Admin System Switch Global Transition
 * Ports the exact ClassNote Display OS `spatial-focus` visual language:
 *   - Exit: 600ms cubic-bezier(.22,1,.36,1), scale(1 -> .98), blur(0 -> 12px)
 *   - Cover: rgba(18,18,20,.32) + backdrop-filter: blur(20px) saturate(1.08)
 *   - Waiting: Driven by real terminal heartbeat / system status polling (no fake %)
 *   - Reveal: 1000ms cubic-bezier(.22,1,.36,1), scale(.98 -> 1), blur(12px -> 0)
 * Does NOT alter the Display side `system-transition.js` / `.css` in any way.
 */

const EXIT_MS = 600;
const REVEAL_MS = 1000;
const POLL_MS = 1500;
const TIMEOUT_MS = 35000;

function isReducedMotion() {
  try { return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches); }
  catch { return false; }
}

function wait(ms) {
  return new Promise(resolve => window.setTimeout(resolve, Math.max(0, ms)));
}

let activeSwitch = null;

function ensureOverlay() {
  let node = document.querySelector('.cn-admin-switch-overlay');
  if (!node) {
    node = document.createElement('div');
    node.className = 'cn-admin-switch-overlay';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    node.innerHTML = `
      <div class="cn-admin-switch-card">
        <strong>classnote</strong>
        <span data-switch-copy>正在下发系统切换指令</span>
        <small data-switch-detail></small>
        <i class="cn-admin-switch-progress" aria-hidden="true"></i>
        <div class="cn-admin-switch-actions" hidden></div>
      </div>`;
    document.documentElement.appendChild(node);
  }
  return node;
}

function setPhase(phase) {
  document.documentElement.dataset.adminSystemSwitch = 'spatial-focus';
  document.documentElement.dataset.adminSystemSwitchPhase = phase;
}

function clearOverlay() {
  document.documentElement.removeAttribute('data-admin-system-switch');
  document.documentElement.removeAttribute('data-admin-system-switch-phase');
  document.querySelector('.cn-admin-switch-overlay')?.remove();
}

function updateOverlayCopy(copy, detail = '', { failed = false, actions = [] } = {}) {
  const node = ensureOverlay();
  const copyEl = node.querySelector('[data-switch-copy]');
  const detailEl = node.querySelector('[data-switch-detail]');
  const progressEl = node.querySelector('.cn-admin-switch-progress');
  const actionsEl = node.querySelector('.cn-admin-switch-actions');
  if (copyEl) copyEl.textContent = copy;
  if (detailEl) detailEl.textContent = detail;
  if (progressEl) progressEl.hidden = failed;
  if (actionsEl) {
    actionsEl.replaceChildren();
    actionsEl.hidden = !actions.length;
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = act.label;
      btn.addEventListener('click', act.onClick, { once: true });
      actionsEl.appendChild(btn);
    }
  }
}

export function isSystemSwitchInProgress() {
  return Boolean(activeSwitch);
}

/**
 * Executes a real terminal system switch wrapped in the ported spatial-focus
 * transition. Persists pending tracking across route navigation.
 */
export async function runAdminSystemSwitch({
  terminalName = '目标终端',
  targetSystem = 'display-os',
  submitSwitch,
  pollStatus,
  onComplete = () => {}
}) {
  if (activeSwitch) return { ok: false, reason: 'duplicate' };
  const targetLabel = targetSystem === 'display-os' ? 'Display OS（现代系统）' : 'Classic OS（经典系统）';
  const reduced = isReducedMotion();
  let cancelled = false;
  activeSwitch = { targetSystem, startedAt: Date.now(), cancel: () => { cancelled = true; } };

  ensureOverlay();
  setPhase('exit');
  updateOverlayCopy(`正在切换至${targetLabel}`, `${terminalName} · 提交指令中…`);
  await wait(reduced ? 80 : EXIT_MS);
  setPhase('waiting');

  const finishSmoothly = async (ok, detail, state) => {
    setPhase('enter');
    if (ok) updateOverlayCopy(`已切换至${targetLabel}`, detail || `${terminalName} 已确认渲染完成`);
    await wait(reduced ? 120 : REVEAL_MS);
    clearOverlay();
    activeSwitch = null;
    await onComplete({ ok, state });
    return { ok, state };
  };

  const showFailureAndWait = (reason, detail) => new Promise(resolve => {
    setPhase('failure');
    updateOverlayCopy(reason, detail, {
      failed: true,
      actions: [
        {
          label: '返回管理界面',
          onClick: async () => {
            setPhase('enter');
            await wait(reduced ? 100 : 420);
            clearOverlay();
            activeSwitch = null;
            await onComplete({ ok: false, reason });
            resolve({ ok: false, reason });
          }
        }
      ]
    });
  });

  let submitted;
  try {
    submitted = await submitSwitch();
  } catch (error) {
    return showFailureAndWait('切换指令提交失败', error?.message || '请检查网络连接或终端状态后重试。');
  }

  if (submitted?.status === 'offline-pending' || submitted?.online === false) {
    return showFailureAndWait(
      '终端当前离线，指令已排队',
      `${terminalName} 重连后将自动切换至${targetLabel}，当前不会误报为已完成。`
    );
  }

  if (submitted?.active_system === targetSystem && submitted?.desired_system === targetSystem) {
    return finishSmoothly(true, `${terminalName} 已运行${targetLabel}`, submitted);
  }

  updateOverlayCopy(`等待终端完成${targetLabel}渲染`, `${terminalName} 已接收指令，正在等待心跳确认…`, {
    failed: false,
    actions: [
      {
        label: '后台继续等待',
        onClick: () => {
          cancelled = true;
          clearOverlay();
          activeSwitch = null;
        }
      }
    ]
  });

  const deadline = Date.now() + TIMEOUT_MS;
  while (!cancelled && Date.now() < deadline) {
    await wait(POLL_MS);
    if (cancelled) return { ok: false, reason: 'backgrounded' };
    try {
      const latest = await pollStatus();
      if (latest?.last_error) {
        return showFailureAndWait('终端切换失败', latest.last_error);
      }
      if (latest?.active_system === targetSystem && latest?.desired_system === targetSystem) {
        return finishSmoothly(true, `${terminalName} 已确认就绪`, latest);
      }
      if (latest?.online === false) {
        return showFailureAndWait('等待期间终端离线', `${terminalName} 已断开连接，指令保留待重连后执行。`);
      }
    } catch {
      // transient network hiccup; keep polling until deadline
    }
  }

  if (cancelled) return { ok: false, reason: 'backgrounded' };
  return showFailureAndWait('等待终端确认超时', `${terminalName} 尚未返回完成回执，可返回后在终端状态中查看最新结果。`);
}
