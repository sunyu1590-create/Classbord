/**
 * ClassNote Eye-Care, Software Dimming, Anti-Burn-In Pixel Shift & Scheduled Sleep Runtime
 * Shared by Display OS and Classic OS.
 */

function parseMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function inTimeWindow(nowMinutes, startStr, endStr) {
  const start = parseMinutes(startStr);
  const end = parseMinutes(endStr);
  if (start === null || end === null || start === end) return false;
  if (start < end) return nowMinutes >= start && nowMinutes < end;
  return nowMinutes >= start || nowMinutes < end;
}

export function createEyecareRuntime() {
  if (typeof document === 'undefined') return { apply() {}, destroy() {} };

  let overlay = document.getElementById('cn-eyecare-veil');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'cn-eyecare-veil';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483635;pointer-events:none;transition:background-color 320ms ease,opacity 320ms ease;opacity:0;';
    document.body.appendChild(overlay);
  }

  let sleepCover = document.getElementById('cn-eyecare-sleep');
  if (!sleepCover) {
    sleepCover = document.createElement('div');
    sleepCover.id = 'cn-eyecare-sleep';
    sleepCover.hidden = true; sleepCover.style.display = 'none';
    sleepCover.style.cssText = 'position:fixed;inset:0;z-index:2147483642;background:#000;color:rgba(255,255,255,0.45);display:none;place-items:center;font:500 15px/1.5 system-ui,sans-serif;cursor:pointer;';
    sleepCover.innerHTML = '<div style="text-align:center"><strong style="display:block;font-size:22px;color:rgba(255,255,255,0.65);margin-bottom:8px">定时节能息屏中</strong><span>轻触屏幕任意位置临时唤醒 10 分钟</span></div>';
    document.body.appendChild(sleepCover);
  }

  let currentConfig = null;
  let manualWakeUntil = 0;
  let shiftIndex = 0;
  const shiftOffsets = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]];

  sleepCover.addEventListener('click', () => {
    manualWakeUntil = Date.now() + 10 * 60 * 1000;
    sleepCover.hidden = true;
  });

  function tick() {
    const cfg = currentConfig;
    if (!cfg || !cfg.enabled) {
      overlay.style.opacity = '0';
      sleepCover.hidden = true; sleepCover.style.display = 'none';
      document.documentElement.style.removeProperty('--cn-pixel-shift-x');
      document.documentElement.style.removeProperty('--cn-pixel-shift-y');
      return;
    }
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const isNight = cfg.auto_night_enabled && inTimeWindow(mins, cfg.auto_night_start, cfg.auto_night_end);
    const warmPct = Math.max(0, Math.min(50, Number(cfg.warm_filter_percent || 0) + (isNight ? 14 : 0)));
    const dimPct = Math.max(0, Math.min(65, Number(cfg.dim_percent || 0) + (isNight ? 12 : 0)));

    if (warmPct > 0 || dimPct > 0) {
      const warmAlpha = (warmPct / 100) * 0.42;
      const dimAlpha = (dimPct / 100) * 0.72;
      overlay.style.background = `linear-gradient(rgba(255, 166, 62, ${warmAlpha.toFixed(3)}), rgba(255, 149, 40, ${warmAlpha.toFixed(3)})), rgba(0, 0, 0, ${dimAlpha.toFixed(3)})`;
      overlay.style.opacity = '1';
    } else {
      overlay.style.opacity = '0';
    }

    const shouldSleep = Boolean(cfg.sleep_enabled && inTimeWindow(mins, cfg.sleep_start, cfg.sleep_end) && Date.now() > manualWakeUntil);
    sleepCover.hidden = !shouldSleep; sleepCover.style.display = shouldSleep ? 'grid' : 'none';
  }

  const shiftTimer = setInterval(() => {
    if (!currentConfig?.enabled || !currentConfig?.pixel_shift_enabled) return;
    shiftIndex = (shiftIndex + 1) % shiftOffsets.length;
    const [dx, dy] = shiftOffsets[shiftIndex];
    const root = document.getElementById('display-os-root') || document.body;
    if (root) root.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  }, 180000);

  const clockTimer = setInterval(tick, 30000);

  return {
    apply(config) {
      currentConfig = config || null;
      if (!config?.enabled || !config?.pixel_shift_enabled) {
        const root = document.getElementById('display-os-root') || document.body;
        if (root && root.style.transform.startsWith('translate3d')) root.style.transform = '';
      }
      tick();
    },
    destroy() {
      clearInterval(shiftTimer);
      clearInterval(clockTimer);
    }
  };
}
