(() => {
  'use strict';
  const link = document.getElementById('dos-recovery-link');
  const entry = document.querySelector('script[data-display-os-entry]');
  const safeMode = new URLSearchParams(location.search).get('safe') === '1';
  let ready = false;
  let recovering = false;
  let revealTimer = 0;

  const reveal = () => { if (link) link.hidden = false; };
  const markReady = () => {
    ready = true;
    window.__CLASSNOTE_DISPLAY_OS_READY__ = true;
    window.clearTimeout(revealTimer);
    if (link) link.hidden = true;
  };

  async function reportBootstrapFailure(reason) {
    reveal();
    if (safeMode) return;
    if (recovering || ready) return;
    recovering = true;
    try {
      const terminalId = localStorage.getItem('classnote.display.terminal') || '';
      const terminalToken = localStorage.getItem('classnote.display.credential') || '';
      if (!/^[A-Za-z0-9_-]{16,80}$/.test(terminalId) || !/^[A-Za-z0-9_-]{16,80}$/.test(terminalToken)) return;
      const headers = { Accept: 'application/json', 'X-ClassNote-Terminal': terminalId, 'X-ClassNote-Terminal-Token': terminalToken };
      const stateResponse = await fetch('/api/display/state', { headers, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) });
      const envelope = await stateResponse.json().catch(() => null);
      const state = envelope?.data;
      if (!stateResponse.ok || !state?.display_system) return;
      const report = await fetch('/api/display/heartbeat', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ terminal_id: terminalId, terminal_token: terminalToken, kind: 'screen', system_id: 'classic',
          system_revision: Number(state.display_system.system_revision || 0), system_error: String(reason || 'Display OS startup failed').slice(0, 180),
          mode: 'standard', page: 1, resolution: `${screen.width}x${screen.height}`, user_agent: navigator.userAgent.slice(0, 512) }),
        signal: AbortSignal.timeout(5000)
      });
      if (report.ok) location.replace('/display.html?recover=classic');
    } catch {
      // Keep the local recovery affordance visible; do not claim server rollback
      // while offline or when the heartbeat endpoint cannot be reached.
    }
  }

  if (entry) entry.addEventListener('error', () => { void reportBootstrapFailure('Display OS entry bundle could not be loaded'); }, { once: true });
  window.addEventListener('error', event => {
    if (ready) return;
    const source = String(event.filename || '');
    if (source.includes('/assets/display-os/')) void reportBootstrapFailure('Display OS initialization failed');
  });
  window.addEventListener('unhandledrejection', () => { if (!ready) void reportBootstrapFailure('Display OS startup request failed'); });
  window.addEventListener('classnote-display-os-ready', markReady, { once: true });
  revealTimer = window.setTimeout(() => {
    if (ready) return;
    reveal();
    // An entry bundle can fail before its own error event reaches this guard,
    // or stall during module initialization without throwing. Treat a missed
    // ready signal as a startup failure and ask the authenticated runtime to
    // restore Classic OS; the visible link remains as the manual escape hatch.
    void reportBootstrapFailure('Display OS did not finish startup before the recovery timeout');
  }, 12000);
})();
