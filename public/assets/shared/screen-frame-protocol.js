/**
 * Strict Screen Frame & Preview Source Isolation Protocol.
 * Prevents stale frames, wrong-terminal races, out-of-order frames,
 * and silent fallback from Live View to Config Preview.
 */

export const FRAME_SOURCES = Object.freeze({
  LIVE: 'live',
  LAST: 'last',
  CONFIG: 'config'
});

export class ScreenFrameStore {
  constructor() {
    this.byTerminal = new Map();
  }

  getSlot(terminalId) {
    const key = String(terminalId || '');
    if (!key) return null;
    if (!this.byTerminal.has(key)) {
      this.byTerminal.set(key, {
        terminalId: key,
        sessionId: '',
        lastFrameId: 0,
        capturedAt: '',
        receivedAt: 0,
        width: 0,
        height: 0,
        osType: '',
        routeId: '',
        configVersion: 0,
        commandId: '',
        captureType: '',
        objectUrl: ''
      });
    }
    return this.byTerminal.get(key);
  }

  /**
   * Validates an incoming frame against the currently selected terminal,
   * session ID, and monotonic frame ID before committing it.
   */
  acceptFrame({
    selectedTerminalId,
    terminalId,
    sessionId = '',
    frameId = 0,
    capturedAt = '',
    width = 0,
    height = 0,
    osType = '',
    routeId = '',
    configVersion = 0,
    commandId = '',
    captureType = 'screen-capture',
    objectUrl = ''
  } = {}) {
    if (!selectedTerminalId || String(terminalId) !== String(selectedTerminalId)) {
      return { accepted: false, reason: 'terminal-mismatch' };
    }
    const slot = this.getSlot(terminalId);
    const numFrameId = Number(frameId) || 0;
    const sameSession = Boolean(sessionId && slot.sessionId && sessionId === slot.sessionId);

    if (sameSession && numFrameId > 0 && numFrameId < slot.lastFrameId) {
      return { accepted: false, reason: 'out-of-order-frame' };
    }
    if (sameSession && numFrameId > 0 && numFrameId === slot.lastFrameId && capturedAt && capturedAt === slot.capturedAt) {
      return { accepted: false, reason: 'duplicate-frame' };
    }
    if (!sameSession && slot.capturedAt && capturedAt && Date.parse(capturedAt) < Date.parse(slot.capturedAt)) {
      return { accepted: false, reason: 'stale-session-frame' };
    }

    const previousUrl = slot.objectUrl;
    slot.sessionId = String(sessionId || slot.sessionId || '');
    slot.lastFrameId = numFrameId > 0 ? numFrameId : slot.lastFrameId + 1;
    slot.capturedAt = String(capturedAt || '');
    slot.receivedAt = Date.now();
    slot.width = Number(width) || slot.width;
    slot.height = Number(height) || slot.height;
    slot.osType = String(osType || '');
    slot.routeId = String(routeId || '');
    slot.configVersion = Number(configVersion) || 0;
    slot.commandId = String(commandId || '');
    slot.captureType = String(captureType || 'screen-capture');
    slot.objectUrl = String(objectUrl || '');

    return { accepted: true, slot: { ...slot }, previousUrl };
  }

  evaluateFreshness(terminalId, { online = false, now = Date.now(), liveThresholdSec = 15 } = {}) {
    const slot = this.byTerminal.get(String(terminalId || ''));
    if (!slot || !slot.capturedAt) {
      return { status: 'empty', ageSeconds: null, label: online ? '终端在线，等待画面回传' : '终端离线，暂无历史画面' };
    }
    const capturedMs = Date.parse(slot.capturedAt);
    const ageSeconds = Number.isFinite(capturedMs) ? Math.max(0, Math.floor((now - capturedMs) / 1000)) : null;
    if (!online) {
      return { status: 'offline-last', ageSeconds, label: `离线 · 最近画面（${ageSeconds === null ? '时间未知' : `${ageSeconds} 秒前`}）` };
    }
    if (ageSeconds !== null && ageSeconds <= liveThresholdSec) {
      return { status: 'live', ageSeconds, label: `实时画面 · ${ageSeconds <= 5 ? '刚刚更新' : `${ageSeconds} 秒前`}` };
    }
    return { status: 'stale', ageSeconds, label: `画面已过期（${ageSeconds === null ? '时间未知' : `${ageSeconds} 秒前`}）` };
  }

  clearTerminal(terminalId) {
    const slot = this.byTerminal.get(String(terminalId || ''));
    const url = slot?.objectUrl || '';
    this.byTerminal.delete(String(terminalId || ''));
    return url;
  }
}
