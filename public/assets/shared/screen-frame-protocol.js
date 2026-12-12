/**
 * 大屏实时画面帧的前端去抖与新鲜度判定。
 *
 * 管理工作台会按定时器拉取终端截图，网络抖动或终端切换时容易拿到
 * 「上一台终端的帧」或「比手上更旧的帧」。这里集中做三件事：
 * 1. 丢弃目标终端不匹配的帧；
 * 2. 丢弃 frameId 倒退的帧（乱序到达）；
 * 3. 给出画面是实时还是历史回传的判定，供界面文案使用。
 */

const DEFAULT_FRESH_MS = 15000;
const DEFAULT_STALE_MS = 120000;

export class ScreenFrameStore {
  constructor({ now = () => Date.now(), freshMs = DEFAULT_FRESH_MS, staleMs = DEFAULT_STALE_MS } = {}) {
    this.now = now;
    this.freshMs = freshMs;
    this.staleMs = staleMs;
    /** @type {Map<string, {frameId:number, capturedAtMs:number, objectUrl:string, sessionId:string, osType:string, capturedAt:string}>} */
    this.frames = new Map();
  }

  #parseTimestamp(value) {
    if (!value) return NaN;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  /**
   * @param {object} frame
   * @param {string} frame.selectedTerminalId 当前界面选中的终端
   * @returns {{accepted:boolean, reason?:string, previousUrl?:string, record?:object}}
   */
  acceptFrame(frame) {
    const {
      selectedTerminalId, terminalId, sessionId = '', frameId = 0, capturedAt = '',
      objectUrl = '', osType = '', routeId = '', configVersion = 0, commandId = '', width = 0, height = 0
    } = frame || {};

    if (!selectedTerminalId || !terminalId) return { accepted: false, reason: 'missing_terminal' };
    if (terminalId !== selectedTerminalId) return { accepted: false, reason: 'terminal_mismatch' };

    const nextFrameId = Number(frameId) || 0;
    const previous = this.frames.get(terminalId);
    // 同一终端下 frameId 单调递增；回退说明是迟到的旧响应。
    if (previous && nextFrameId > 0 && previous.frameId > 0 && nextFrameId < previous.frameId) {
      return { accepted: false, reason: 'stale_sequence' };
    }

    const capturedAtMs = this.#parseTimestamp(capturedAt);
    this.frames.set(terminalId, {
      frameId: nextFrameId,
      capturedAt,
      capturedAtMs: Number.isFinite(capturedAtMs) ? capturedAtMs : this.now(),
      objectUrl,
      sessionId,
      osType,
      routeId,
      configVersion: Number(configVersion) || 0,
      commandId,
      width: Number(width) || 0,
      height: Number(height) || 0
    });

    return {
      accepted: true,
      previousUrl: previous?.objectUrl && previous.objectUrl !== objectUrl ? previous.objectUrl : undefined,
      record: this.frames.get(terminalId)
    };
  }

  /** @returns {{status:'live'|'recent'|'stale'|'offline'|'unknown', label:string, ageMs:number|null}} */
  evaluateFreshness(terminalId, { online = true } = {}) {
    const record = this.frames.get(terminalId);
    if (!record) return { status: 'unknown', label: '尚未收到画面', ageMs: null };

    const ageMs = Math.max(0, this.now() - record.capturedAtMs);
    if (!online) return { status: 'offline', label: '终端离线，显示最近一次画面', ageMs };
    if (ageMs <= this.freshMs) return { status: 'live', label: '画面实时', ageMs };
    if (ageMs <= this.staleMs) {
      return { status: 'recent', label: `画面约 ${Math.round(ageMs / 1000)} 秒前更新`, ageMs };
    }
    const minutes = Math.round(ageMs / 60000);
    return { status: 'stale', label: `历史画面，约 ${minutes} 分钟前`, ageMs };
  }

  /** 切走终端或卸载时释放，避免 objectURL 泄漏。 */
  release(terminalId) {
    const record = this.frames.get(terminalId);
    if (!record) return;
    if (record.objectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      URL.revokeObjectURL(record.objectUrl);
    }
    this.frames.delete(terminalId);
  }

  clear() {
    for (const terminalId of [...this.frames.keys()]) this.release(terminalId);
  }
}

export default ScreenFrameStore;
