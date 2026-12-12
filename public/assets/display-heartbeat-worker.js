'use strict';

let payload = null;
let timer = 0;
let busy = false;
let failures = 0;
let sequence = 0;
let fingerprint = '';
let lastRtt = null;

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(sendHeartbeat, delay);
}

async function sendHeartbeat() {
  if (!payload) return;
  if (busy) { schedule(1000); return; }
  busy = true;
  const started = performance.now();
  const report = { ...payload, latency_ms: lastRtt };
  let retryDelay = 5000;
  try {
    const response = await fetch('/api/display/heartbeat', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(report), signal: AbortSignal.timeout(9000)
    });
    const result = await response.json();
    if (!response.ok || result.success !== true || result.data?.registered !== true) {
      throw new Error(result.message || `Heartbeat HTTP ${response.status}`);
    }
    lastRtt = Math.max(0, Math.round(performance.now() - started));
    failures = 0;
    postMessage({ type: 'heartbeat', ok: true, server_time: result.data.server_time, latency_ms: lastRtt });
  } catch {
    failures = Math.min(failures + 1, 4);
    retryDelay = Math.min(15000, 5000 * (2 ** (failures - 1)));
    postMessage({ type: 'heartbeat', ok: false, retry_in: retryDelay });
  } finally {
    busy = false;
    schedule(retryDelay);
  }
}

onmessage = event => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'stop') {
    clearTimeout(timer);
    close();
    return;
  }
  if (!['start', 'update'].includes(message.type) || !message.payload) return;
  payload = message.payload;
  const interaction = { ...(payload.interaction_state || {}) };
  // Timer seconds are refreshed with the next heartbeat, but a ticking clock must
  // not turn the worker into a per-second network loop.
  delete interaction.timer_remaining_seconds;
  // System hand-off is an acknowledgement-bearing transition. Include its
  // generation in the heartbeat fingerprint so a system switch is sent now,
  // instead of waiting for the periodic keepalive when the visible mode did
  // not change.
  const nextFingerprint = [payload.system_id, payload.system_revision, payload.system_error,
    payload.entry_id, payload.page, payload.mode, payload.applied_config_revision,
    payload.applied_control_revision, JSON.stringify(interaction)].join(':');
  if (message.type === 'start' || nextFingerprint !== fingerprint) {
    fingerprint = nextFingerprint;
    sequence++;
    clearTimeout(timer);
    void sendHeartbeat();
  }
};
