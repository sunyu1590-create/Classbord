/**
 * ClassNote Classroom Suite v7 Display Runtime
 * Runs on both Display OS (/display-os) and Classic OS (/display):
 * - Lucide SVG Floating Launcher Pill (Board, Homework, Transfer, Mini Timer, Photo Wall, Touch-Lock)
 * - Exam / Study Focus Mode Fullscreen View
 * - Temporary Interruption Overlay with Auto-Restore
 * - Class Daily Board (Duty Roster, Countdowns, Group Points, Odd/Even Week Parity)
 * - Subject Homework Blackboard Wall
 * - Daily Quote / Daily Question Corner Widget
 * - Bottom Smooth Marquee Notice Ticker
 * - Quick QR Share Card Overlay
 * - Class Photo Wall / Honor Slideshow
 * - Draggable Floating Classroom Mini Timer (1/3/5/10 min + Stopwatch)
 * - Scheduled Scene Automation Runner & Quiet-Hour Watchdog Auto-Reload
 * - Mobile Remote Command Executor & Live Display Snapshot Reporter
 * - Eye-Care Runtime & Offline IndexedDB Cache
 */

import { saveOfflineSnapshot, loadOfflineSnapshot, installOfflineIndicator } from './offline-cache.js';
import { createEyecareRuntime } from './eyecare-runtime.js';
import { renderQrSvg } from './qr-svg.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ic(name, size = 16) {
  return window.ClassNoteIcons ? window.ClassNoteIcons.svg(name, size) : '';
}

function formatHHMMSS(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function daysUntil(dateStr) {
  const target = Date.parse(`${dateStr}T00:00:00`);
  if (!Number.isFinite(target)) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((target - today) / 86400000));
}

function parseClockToTodayMs(hhmm) {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const d = new Date();
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.getTime();
}

function computeWeekParity(prefs) {
  const mode = prefs?.week_parity || 'auto';
  const d = new Date();
  const jan1 = new Date(d.getFullYear(), 0, 1);
  const weekNum = Math.max(1, Math.ceil((((d - jan1) / 86400000) + jan1.getDay() + 1) / 7));
  const parity = mode === 'odd' ? '单周' : mode === 'even' ? '双周' : (weekNum % 2 === 1 ? '单周' : '双周');
  return { weekNum, parity, label: `第 ${weekNum} 周 · ${parity}` };
}

export function initClassroomSuiteOverlay() {
  if (typeof window === 'undefined' || window.__cnClassroomSuiteInitialized) return;
  window.__cnClassroomSuiteInitialized = true;

  const isPreview = new URLSearchParams(location.search).get('preview') === '1';
  const eyecare = createEyecareRuntime();
  let suiteData = null;
  let touchLocked = false;
  let currentQrToken = null;
  let dismissedQuoteId = null;
  let dismissedQrCardId = null;
  let photoIndex = 0;
  let photoTimer = null;
  let activeModalKind = null;
  let lastAutomationMinute = '';
  const handledRemoteIds = new Set();

  // Mini Timer State
  const miniTimer = {
    open: false,
    mode: 'countdown', // 'countdown' | 'stopwatch'
    presetSec: 300,
    seconds: 300,
    running: false
  };

  // Create native launcher integration (Scheme 4):
  // - Display OS: native Dock separator + Transfer button & Topbar Control Center dropdown (zero second bottom bar)
  // - Classic OS: right-edge collapsible frosted rail (zero bottom bar clutter)
  const dosTopbar = document.getElementById('dos-topbar');
  const dosDock = document.getElementById('dos-dock');
  const isDisplayOsShell = Boolean(dosTopbar && dosDock);

  const ccPanel = document.createElement('aside');
  ccPanel.id = 'cn-control-center';
  ccPanel.className = 'cn-cc-panel';
  ccPanel.setAttribute('aria-label', '课堂工具控制中心');
  ccPanel.hidden = true;

  const unlockPill = document.createElement('button');
  unlockPill.type = 'button';
  unlockPill.id = 'cn-touch-unlock-pill';
  unlockPill.className = 'cn-touch-unlock-pill';
  unlockPill.setAttribute('data-suite-action', 'touch-lock');
  unlockPill.innerHTML = `${ic('unlock', 15)}<span>解除防误触</span>`;
  unlockPill.hidden = true;
  if (!isPreview) document.body.appendChild(unlockPill);

  let ccTriggerBtn = null;
  let classicEdge = null;

  function renderControlCenter() {
    const week = computeWeekParity(suiteData?.class_prefs);
    const transferCount = Array.isArray(suiteData?.transfer_items) ? suiteData.transfer_items.length : 0;
    ccPanel.innerHTML = `
      <header class="cn-cc-head">
        <div class="cn-cc-title-wrap">
          <strong>课堂工具箱</strong>
          <span>${esc(week.label)}</span>
        </div>
        <button type="button" class="cn-cc-close" data-cc-close aria-label="关闭控制中心">${ic('x', 15)}</button>
      </header>
      <div class="cn-cc-grid">
        <button type="button" class="cn-cc-tile is-accent" data-suite-open="qr">
          <span class="cn-cc-tile-ic">${ic('send', 19)}</span>
          <strong>文件传输</strong>
          <small>${transferCount ? `${transferCount} 条课堂资料` : '扫码直传 / 投屏'}</small>
        </button>
        <button type="button" class="cn-cc-tile" data-suite-open="homework">
          <span class="cn-cc-tile-ic">${ic('book-open', 19)}</span>
          <strong>作业黑板</strong>
          <small>分学科作业墙</small>
        </button>
        <button type="button" class="cn-cc-tile" data-suite-open="board">
          <span class="cn-cc-tile-ic">${ic('clipboard-list', 19)}</span>
          <strong>今日看板</strong>
          <small>值日 / 倒计时 / 积分</small>
        </button>
        <button type="button" class="cn-cc-tile ${miniTimer.open ? 'is-active' : ''}" data-suite-action="mini-timer">
          <span class="cn-cc-tile-ic">${ic('timer', 19)}</span>
          <strong>悬浮计时</strong>
          <small>${miniTimer.open ? '运行 / 已开启' : '倒计时 / 秒表'}</small>
        </button>
        <button type="button" class="cn-cc-tile" data-suite-open="photo-wall">
          <span class="cn-cc-tile-ic">${ic('images', 19)}</span>
          <strong>班级照片墙</strong>
          <small>荣誉与风采轮播</small>
        </button>
        <button type="button" class="cn-cc-tile ${touchLocked ? 'is-active' : ''}" data-suite-action="touch-lock" aria-pressed="${touchLocked ? 'true' : 'false'}">
          <span class="cn-cc-tile-ic">${ic(touchLocked ? 'unlock' : 'lock', 19)}</span>
          <strong>${touchLocked ? '解除防误触' : '防误触锁'}</strong>
          <small>${touchLocked ? '已锁定系统栏' : '锁定顶栏与底栏'}</small>
        </button>
      </div>
    `;
  }

  function closeControlCenter() {
    ccPanel.hidden = true;
    if (ccTriggerBtn) {
      ccTriggerBtn.setAttribute('aria-expanded', 'false');
      ccTriggerBtn.classList.remove('is-active');
    }
  }

  function toggleControlCenter() {
    if (ccPanel.hidden) {
      renderControlCenter();
      ccPanel.hidden = false;
      if (ccTriggerBtn) {
        ccTriggerBtn.setAttribute('aria-expanded', 'true');
        ccTriggerBtn.classList.add('is-active');
      }
    } else {
      closeControlCenter();
    }
  }

  function ensureDosDockExtension() {
    if (!isDisplayOsShell || isPreview) return;
    if (dosDock.dataset.dockMode === 'context') return;
    const nativeCount = dosDock.querySelectorAll('.dos-dock-button:not(.cn-dos-dock-transfer)').length;
    if (nativeCount === 0) {
      dosDock.querySelector('.cn-dos-dock-sep')?.remove();
      dosDock.querySelector('.cn-dos-dock-transfer')?.remove();
      return;
    }
    const count = Array.isArray(suiteData?.transfer_items) ? suiteData.transfer_items.length : 0;
    let btn = dosDock.querySelector('.cn-dos-dock-transfer');
    if (!btn) {
      const sep = document.createElement('span');
      sep.className = 'dos-dock-ctx-sep cn-dos-dock-sep';
      sep.setAttribute('aria-hidden', 'true');
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dos-dock-button cn-dos-dock-transfer';
      btn.setAttribute('data-suite-open', 'qr');
      btn.setAttribute('aria-label', '文件传输助手');
      btn.title = '文件传输助手';
      btn.innerHTML = `${ic('send', 20)}<span class="cn-dos-dock-dot" hidden></span>`;
      const dismissBtn = dosDock.querySelector('.dos-dock-dismiss');
      if (dismissBtn) {
        dosDock.insertBefore(sep, dismissBtn);
        dosDock.insertBefore(btn, dismissBtn);
      } else {
        dosDock.appendChild(sep);
        dosDock.appendChild(btn);
      }
    }
    const dot = btn.querySelector('.cn-dos-dock-dot');
    if (dot) dot.hidden = count === 0;
  }

  if (!isPreview) {
    if (isDisplayOsShell) {
      const actions = dosTopbar.querySelector('.dos-topbar-actions');
      if (actions && !document.getElementById('cn-dos-cc-trigger')) {
        ccTriggerBtn = document.createElement('button');
        ccTriggerBtn.type = 'button';
        ccTriggerBtn.id = 'cn-dos-cc-trigger';
        ccTriggerBtn.className = 'dos-icon-button cn-dos-cc-btn';
        ccTriggerBtn.setAttribute('aria-label', '课堂工具箱');
        ccTriggerBtn.setAttribute('aria-expanded', 'false');
        ccTriggerBtn.title = '课堂工具箱';
        ccTriggerBtn.innerHTML = ic('sliders', 19);
        const fsBtn = actions.querySelector('[data-action="fullscreen"]');
        if (fsBtn) actions.insertBefore(ccTriggerBtn, fsBtn);
        else actions.appendChild(ccTriggerBtn);
        ccTriggerBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleControlCenter();
        });
      }
      document.body.appendChild(ccPanel);

      ensureDosDockExtension();
      let dockSyncQueued = false;
      const dockObserver = new MutationObserver(() => {
        if (dockSyncQueued) return;
        dockSyncQueued = true;
        queueMicrotask(() => {
          dockSyncQueued = false;
          ensureDosDockExtension();
        });
      });
      dockObserver.observe(dosDock, { childList: true });
    } else {
      classicEdge = document.createElement('aside');
      classicEdge.className = 'cn-classic-edge';
      classicEdge.id = 'cn-classic-edge';
      classicEdge.innerHTML = `
        <button type="button" class="cn-classic-edge-handle" id="cn-classic-edge-toggle" aria-label="展开课堂工具" aria-expanded="false" title="课堂工具">
          ${ic('chevron-left', 16)}
        </button>
        <div class="cn-classic-edge-tray" id="cn-classic-edge-tray" hidden>
          <button type="button" data-suite-open="qr" title="文件传输">${ic('send', 16)}<span>传输</span></button>
          <button type="button" data-suite-open="homework" title="作业黑板">${ic('book-open', 16)}<span>作业</span></button>
          <button type="button" data-suite-open="board" title="今日看板">${ic('clipboard-list', 16)}<span>看板</span></button>
          <button type="button" data-suite-action="mini-timer" title="悬浮计时">${ic('timer', 16)}<span>计时</span></button>
          <button type="button" data-suite-open="photo-wall" title="班级照片墙">${ic('images', 16)}<span>照片墙</span></button>
          <button type="button" data-suite-action="touch-lock" aria-pressed="false" title="防误触锁">${ic('lock', 16)}<span>防误触</span></button>
        </div>
      `;
      document.body.appendChild(classicEdge);
      const handle = classicEdge.querySelector('#cn-classic-edge-toggle');
      const tray = classicEdge.querySelector('#cn-classic-edge-tray');
      handle?.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = tray.hidden;
        tray.hidden = !open;
        classicEdge.classList.toggle('is-open', open);
        handle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
  }

  const marqueeBar = document.createElement('aside');
  marqueeBar.id = 'cn-marquee-bar';
  marqueeBar.className = 'cn-marquee-bar';
  marqueeBar.hidden = true;
  if (!isPreview) document.body.appendChild(marqueeBar);

  const quoteWidget = document.createElement('aside');
  quoteWidget.id = 'cn-quote-widget';
  quoteWidget.className = 'cn-quote-widget';
  quoteWidget.hidden = true;
  if (!isPreview) document.body.appendChild(quoteWidget);

  const qrCardOverlay = document.createElement('aside');
  qrCardOverlay.id = 'cn-qr-card-overlay';
  qrCardOverlay.className = 'cn-qr-card-overlay';
  qrCardOverlay.hidden = true;
  if (!isPreview) document.body.appendChild(qrCardOverlay);

  const miniTimerEl = document.createElement('aside');
  miniTimerEl.id = 'cn-mini-timer';
  miniTimerEl.className = 'cn-mini-timer';
  miniTimerEl.hidden = true;
  if (!isPreview) document.body.appendChild(miniTimerEl);

  const examRoot = document.createElement('section');
  examRoot.id = 'cn-exam-screen';
  examRoot.className = 'cn-exam-screen';
  examRoot.setAttribute('aria-label', '考试专注模式');
  examRoot.hidden = true;
  document.body.appendChild(examRoot);

  const interruptRoot = document.createElement('section');
  interruptRoot.id = 'cn-interrupt-overlay';
  interruptRoot.className = 'cn-interrupt-overlay';
  interruptRoot.setAttribute('aria-label', '临时插播');
  interruptRoot.hidden = true;
  document.body.appendChild(interruptRoot);

  const modalRoot = document.createElement('div');
  modalRoot.id = 'cn-suite-modal';
  modalRoot.className = 'cn-suite-modal';
  modalRoot.hidden = true;
  document.body.appendChild(modalRoot);

  // Draggable Mini Timer
  let dragState = null;
  miniTimerEl.addEventListener('pointerdown', (e) => {
    const head = e.target.closest('.cn-mini-timer-head');
    if (!head || e.target.closest('button')) return;
    const rect = miniTimerEl.getBoundingClientRect();
    dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    miniTimerEl.setPointerCapture(e.pointerId);
  });
  miniTimerEl.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const left = Math.max(10, Math.min(window.innerWidth - miniTimerEl.offsetWidth - 10, e.clientX - dragState.dx));
    const top = Math.max(10, Math.min(window.innerHeight - miniTimerEl.offsetHeight - 10, e.clientY - dragState.dy));
    miniTimerEl.style.left = `${left}px`;
    miniTimerEl.style.top = `${top}px`;
    miniTimerEl.style.right = 'auto';
  });
  miniTimerEl.addEventListener('pointerup', () => { dragState = null; });

  function renderMiniTimer() {
    miniTimerEl.hidden = !miniTimer.open;
    const btn = fab.querySelector('[data-suite-action="mini-timer"]');
    if (btn) btn.classList.toggle('is-active', miniTimer.open);
    if (!miniTimer.open) return;
    const isDone = miniTimer.mode === 'countdown' && miniTimer.seconds <= 0;
    miniTimerEl.innerHTML = `
      <div class="cn-mini-timer-head">
        <span class="cn-mini-timer-head-left">${ic('timer', 15)}<span>${miniTimer.mode === 'stopwatch' ? '课堂正计时' : '课堂倒计时'}</span></span>
        <button type="button" class="cn-quote-close" data-mt="close" aria-label="关闭计时器">${ic('x', 15)}</button>
      </div>
      <div class="cn-mini-timer-val ${isDone ? 'is-done' : ''}">${formatMMSS(miniTimer.seconds)}</div>
      <div class="cn-mini-timer-presets">
        <button type="button" data-mt-preset="60" class="${miniTimer.mode === 'countdown' && miniTimer.presetSec === 60 ? 'is-active' : ''}">1m</button>
        <button type="button" data-mt-preset="180" class="${miniTimer.mode === 'countdown' && miniTimer.presetSec === 180 ? 'is-active' : ''}">3m</button>
        <button type="button" data-mt-preset="300" class="${miniTimer.mode === 'countdown' && miniTimer.presetSec === 300 ? 'is-active' : ''}">5m</button>
        <button type="button" data-mt-preset="600" class="${miniTimer.mode === 'countdown' && miniTimer.presetSec === 600 ? 'is-active' : ''}">10m</button>
        <button type="button" data-mt="stopwatch" class="${miniTimer.mode === 'stopwatch' ? 'is-active' : ''}">正计</button>
      </div>
      <div class="cn-mini-timer-ops">
        <button type="button" class="is-primary" data-mt="toggle">${miniTimer.running ? '暂停' : '开始'}</button>
        <button type="button" data-mt="reset">重置</button>
      </div>
    `;
  }

  function renderMarquee() {
    if (isPreview) return;
    const list = (suiteData?.marquees || []).filter((m) => m.active !== false && m.active !== 0);
    const blocked = Boolean(suiteData?.active_exam) || suiteData?.runtime_prefs?.marquee_enabled === false;
    if (!list.length || blocked) {
      marqueeBar.hidden = true;
      document.documentElement.dataset.cnHasMarquee = 'false';
      return;
    }
    const text = list.map((m) => m.text || m.content || '').filter(Boolean).join('     ·     ');
    const durationSec = Math.max(12, Math.min(90, Number(list[0]?.speed_seconds || 28)));
    const sig = `${text}|${durationSec}`;
    if (marqueeBar.dataset.sig !== sig) {
      marqueeBar.dataset.sig = sig;
      marqueeBar.innerHTML = `
        <span class="cn-marquee-badge">${ic('megaphone', 14)}<span>通知</span></span>
        <div class="cn-marquee-track-wrap">
          <div class="cn-marquee-track" style="--cn-marquee-duration:${durationSec}s">${esc(text)}</div>
        </div>
      `;
    }
    marqueeBar.hidden = false;
    document.documentElement.dataset.cnHasMarquee = 'true';
  }

  function renderDailyQuote() {
    if (isPreview) return;
    const quote = suiteData?.daily_quote || null;
    const blocked = Boolean(suiteData?.active_exam || suiteData?.active_transfer_item) || suiteData?.runtime_prefs?.daily_quote_enabled === false;
    if (!quote || blocked || dismissedQuoteId === quote.id) {
      quoteWidget.hidden = true;
      return;
    }
    if (quoteWidget.dataset.qid !== String(quote.id)) {
      quoteWidget.dataset.qid = String(quote.id);
      const label = quote.category || '每日一句';
      const author = quote.author_or_answer || quote.author || '';
      quoteWidget.innerHTML = `
        <div class="cn-quote-head">
          <span class="cn-quote-head-left">${ic('sparkles', 14)}<span>${esc(label)}</span></span>
          <button type="button" class="cn-quote-close" data-dismiss-quote="${quote.id}" aria-label="收起">${ic('x', 14)}</button>
        </div>
        <div class="cn-quote-body">${esc(quote.content)}</div>
        ${author ? `<div class="cn-quote-author">—— ${esc(author)}</div>` : ''}
      `;
    }
    quoteWidget.hidden = false;
  }

  function renderQuickQrCard() {
    if (isPreview) return;
    const card = suiteData?.active_qr_card || null;
    if (!card || suiteData?.active_exam || dismissedQrCardId === card.id) {
      qrCardOverlay.hidden = true;
      return;
    }
    if (qrCardOverlay.dataset.cid !== String(card.id)) {
      qrCardOverlay.dataset.cid = String(card.id);
      qrCardOverlay.innerHTML = `
        <div class="cn-qr-card-head">
          <span style="display:inline-flex;align-items:center;gap:5px">${ic('qr-code', 14)}<span>快捷扫码</span></span>
          <button type="button" class="cn-quote-close" data-dismiss-qrcard="${card.id}" aria-label="关闭">${ic('x', 14)}</button>
        </div>
        <div class="cn-qr-card-svg">${renderQrSvg(card.content || card.payload || '', 176)}</div>
        <h3 class="cn-qr-card-title">${esc(card.title)}</h3>
        <p class="cn-qr-card-sub">${esc(String(card.content || '').slice(0, 64))}</p>
      `;
    }
    qrCardOverlay.hidden = false;
  }

  function renderExam() {
    const exam = suiteData?.active_exam;
    if (!exam) {
      examRoot.hidden = true;
      return;
    }
    examRoot.hidden = false;
    const now = new Date();
    const startMs = parseClockToTodayMs(exam.start_time);
    const endMs = parseClockToTodayMs(exam.end_time);
    let progress = 0;
    let remainingText = '';
    let warnHtml = '';
    if (startMs && endMs && endMs > startMs) {
      const total = endMs - startMs;
      const elapsed = Math.max(0, Math.min(total, now.getTime() - startMs));
      progress = Math.round((elapsed / total) * 100);
      const remSec = Math.max(0, Math.ceil((endMs - now.getTime()) / 1000));
      const remMin = Math.floor(remSec / 60);
      const remS = remSec % 60;
      remainingText = remSec > 0 ? `剩余 ${remMin} 分 ${String(remS).padStart(2, '0')} 秒` : '考试时间已到';
      if (exam.reminder_minutes > 0 && remSec > 0 && remSec <= exam.reminder_minutes * 60) {
        warnHtml = `<div class="cn-exam-warn">距离交卷不足 ${exam.reminder_minutes} 分钟，请检查答题卡与姓名</div>`;
      }
    }
    examRoot.innerHTML = `
      <header class="cn-exam-head">
        <span class="cn-exam-badge">${ic('clock', 16)}<span>考试 / 自习专注模式${exam.subject ? ` · ${esc(exam.subject)}` : ''}</span></span>
        ${exam.lock_screen ? '<span class="cn-exam-lock-pill">大屏已锁定 · 已屏蔽弹窗与轮播</span>' : ''}
      </header>
      <div class="cn-exam-main">
        <h1 class="cn-exam-title">${esc(exam.title)}</h1>
        <time class="cn-exam-clock">${formatHHMMSS(now)}</time>
        <div class="cn-exam-meta">
          ${exam.start_time && exam.end_time ? `<span>考试时段：${esc(exam.start_time)} – ${esc(exam.end_time)}</span>` : ''}
          ${remainingText ? `<span>${esc(remainingText)}</span>` : ''}
        </div>
        ${warnHtml}
        ${startMs && endMs ? `<div class="cn-exam-progress"><span style="width:${progress}%"></span></div>` : ''}
      </div>
      <footer class="cn-exam-foot">
        <span>考场纪律：${esc(exam.discipline_note || '请保持考场安静，独立作答。')}</span>
        <span>ClassNote 考场精准校时</span>
      </footer>
    `;
  }

  function renderInterruption() {
    const intr = suiteData?.active_interruption;
    if (!intr || suiteData?.active_exam) {
      interruptRoot.hidden = true;
      return;
    }
    const endMs = Date.parse(intr.ends_at);
    const startMs = Date.parse(intr.started_at);
    const remSec = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
    if (remSec <= 0) {
      interruptRoot.hidden = true;
      return;
    }
    const totalMs = Math.max(1000, endMs - startMs);
    const pct = Math.max(0, Math.min(100, Math.round(((endMs - Date.now()) / totalMs) * 100)));
    interruptRoot.hidden = false;
    interruptRoot.innerHTML = `
      <article class="cn-interrupt-card">
        <span class="cn-exam-badge" style="justify-self:center">${ic('megaphone', 15)}<span>${intr.type === 'timer' ? '临时讨论计时' : '临时通知插播'}${intr.auto_restore ? ' · 结束后自动恢复原界面' : ''}</span></span>
        <h2>${esc(intr.title)}</h2>
        ${intr.content ? `<p>${esc(intr.content)}</p>` : ''}
        <div class="cn-interrupt-timer">${formatMMSS(remSec)}</div>
        <div class="cn-interrupt-bar"><span style="width:${pct}%"></span></div>
      </article>
    `;
  }

  let transferLobbyTimer = null;

  function detectDisplayMeta() {
    const classEl = document.querySelector('#dos-class-name, .dos-topbar-class, .display-class-name');
    const className = (classEl?.textContent || '').trim().slice(0, 48);
    let terminalId = '';
    try {
      const raw = localStorage.getItem('classnote.display.terminal');
      if (raw) {
        const parsed = JSON.parse(raw);
        terminalId = String(parsed?.terminal_id || parsed?.id || '');
      }
    } catch {}
    return { terminalId, className, terminalName: className ? `${className}大屏` : '教室大屏' };
  }

  function pingTransferLobby(active) {
    if (!currentQrToken?.token && !currentQrToken?.pair_code) return;
    const meta = detectDisplayMeta();
    fetch('/api/display/transfer/lobby', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        active: Boolean(active),
        token: currentQrToken.token || '',
        pair_code: currentQrToken.pair_code || '',
        terminal_name: meta.terminalName,
        class_name: meta.className
      })
    }).catch(() => {});
  }

  function stopTransferLobbyHeartbeat() {
    if (transferLobbyTimer) { clearInterval(transferLobbyTimer); transferLobbyTimer = null; }
  }

  function closeModal() {
    const wasQr = activeModalKind === 'qr';
    modalRoot.hidden = true;
    activeModalKind = null;
    if (photoTimer) { clearInterval(photoTimer); photoTimer = null; }
    stopTransferLobbyHeartbeat();
    if (wasQr) pingTransferLobby(false);
  }

  function openBoardModal() {
    const duty = suiteData?.active_duty || null;
    const countdowns = suiteData?.countdowns || [];
    const points = suiteData?.group_points || [];
    const maxScore = Math.max(10, ...points.map((p) => Number(p.score || 0)));
    const weekInfo = computeWeekParity(suiteData?.runtime_prefs);

    activeModalKind = 'board';
    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <section class="cn-suite-sheet" role="dialog" aria-modal="true" aria-label="班级日常看板">
        <header class="cn-suite-sheet-head">
          <h2>${ic('clipboard', 20)}<span>班级日常看板</span></h2>
          <div class="cn-suite-head-meta">
            <span class="cn-week-pill">${esc(weekInfo.label)}</span>
            <button type="button" class="cn-suite-close" data-suite-close>${ic('x', 15)}<span>关闭</span></button>
          </div>
        </header>
        <div class="cn-board-grid">
          <article class="cn-board-card">
            <h3>${ic('users', 15)}<span>今日值日生</span></h3>
            ${duty ? `
              <strong style="font-size:20px">${esc(duty.group_name)}</strong>
              <div class="cn-duty-members">${(duty.members || []).map((m) => `<span class="cn-duty-chip">${esc(m)}</span>`).join('') || '<span style="color:#8e8e93">未配置成员</span>'}</div>
              ${duty.note ? `<small style="color:#a1a1a6">${esc(duty.note)}</small>` : ''}
            ` : '<p style="margin:0;color:#8e8e93">暂无值日排班，可在管理端添加。</p>'}
          </article>
          <article class="cn-board-card">
            <h3>${ic('calendar', 15)}<span>重要倒数日</span></h3>
            ${countdowns.length ? countdowns.slice(0, 5).map((c) => `
              <div class="cn-cd-row">
                <div><strong style="display:block">${esc(c.title)}</strong><small style="color:#a1a1a6">${esc(c.target_date)}</small></div>
                <span class="cn-cd-days" style="color:${esc(c.color || '#0a84ff')}">${daysUntil(c.target_date)}<small style="font-size:13px;font-weight:500"> 天</small></span>
              </div>
            `).join('') : '<p style="margin:0;color:#8e8e93">暂无倒数日，可在管理端添加。</p>'}
          </article>
          <article class="cn-board-card">
            <h3>${ic('award', 15)}<span>小组积分榜</span></h3>
            ${points.length ? points.slice(0, 6).map((p, idx) => `
              <div class="cn-pts-row">
                <div class="cn-pts-head"><span>${idx + 1}. ${esc(p.name)}</span><span>${Number(p.score || 0)} 分</span></div>
                <div class="cn-pts-bar"><span style="width:${Math.round((Number(p.score || 0) / maxScore) * 100)}%;background:${esc(p.color || '#30d158')}"></span></div>
              </div>
            `).join('') : '<p style="margin:0;color:#8e8e93">暂无积分小组，可在管理端添加。</p>'}
          </article>
        </div>
      </section>
    `;
  }

  function openHomeworkModal() {
    const homework = (suiteData?.homework || []).filter((h) => !h.completed);
    activeModalKind = 'homework';
    modalRoot.hidden = false;
    modalRoot.innerHTML = `
      <section class="cn-suite-sheet" role="dialog" aria-modal="true" aria-label="各科作业黑板墙">
        <header class="cn-suite-sheet-head">
          <h2>${ic('book-open', 20)}<span>各科作业黑板墙</span></h2>
          <div class="cn-suite-head-meta">
            <span class="cn-week-pill">共 ${homework.length} 项作业</span>
            <button type="button" class="cn-suite-close" data-suite-close>${ic('x', 15)}<span>关闭</span></button>
          </div>
        </header>
        ${homework.length ? `
          <div class="cn-hw-grid">
            ${homework.map((h) => `
              <article class="cn-hw-card ${h.pinned ? 'is-high' : ''}">
                <div class="cn-hw-head">
                  <span class="cn-hw-subj">${esc(h.subject)}</span>
                  <span class="cn-hw-due">${esc(h.due_label || '今日布置')}</span>
                </div>
                <p class="cn-hw-content">${esc(h.content)}</p>
              </article>
            `).join('')}
          </div>
        ` : '<p style="margin:0;color:#989aa6;text-align:center;padding:36px 0">今日暂未布置作业，可在管理端「作业黑板」中添加。</p>'}
      </section>
    `;
  }

  function renderPhotoWallModal() {
    const photos = suiteData?.photo_wall || [];
    activeModalKind = 'photo-wall';
    modalRoot.hidden = false;
    if (!photos.length) {
      modalRoot.innerHTML = `
        <section class="cn-suite-sheet" role="dialog" aria-modal="true" aria-label="班级照片墙">
          <header class="cn-suite-sheet-head">
            <h2>${ic('image', 20)}<span>班级照片墙 / 荣誉风采</span></h2>
            <button type="button" class="cn-suite-close" data-suite-close>${ic('x', 15)}<span>关闭</span></button>
          </header>
          <p style="margin:0;color:#989aa6;text-align:center;padding:40px 0">暂无班级照片，可在管理端「班级文化」中上传照片或荣誉奖状。</p>
        </section>`;
      return;
    }
    const idx = ((photoIndex % photos.length) + photos.length) % photos.length;
    const item = photos[idx];
    modalRoot.innerHTML = `
      <section class="cn-suite-sheet" role="dialog" aria-modal="true" aria-label="班级照片墙">
        <header class="cn-suite-sheet-head">
          <h2>${ic('image', 20)}<span>班级照片墙 / 荣誉风采</span></h2>
          <div class="cn-suite-head-meta">
            <span class="cn-week-pill">${idx + 1} / ${photos.length}</span>
            <button type="button" class="cn-suite-close" data-suite-close>${ic('x', 15)}<span>关闭</span></button>
          </div>
        </header>
        <div class="cn-photo-stage">
          <img src="${esc(item.image_url)}" alt="${esc(item.title)}">
          <div class="cn-photo-caption">
            <div>
              <strong style="font-size:18px;display:block">${esc(item.caption || '班级风采')}</strong>
            </div>
            <span class="cn-week-pill">班级风采</span>
          </div>
        </div>
        <div class="cn-photo-nav">
          <button type="button" class="cn-photo-btn" data-photo-step="-1">${ic('chevron-left', 16)}<span>上一张</span></button>
          <span style="font-size:12.5px;color:#989aa6">每 8 秒自动切换</span>
          <button type="button" class="cn-photo-btn" data-photo-step="1"><span>下一张</span>${ic('chevron-right', 16)}</button>
        </div>
      </section>
    `;
  }

  function openPhotoWallModal() {
    photoIndex = 0;
    renderPhotoWallModal();
    if (photoTimer) clearInterval(photoTimer);
    photoTimer = setInterval(() => {
      if (activeModalKind !== 'photo-wall' || modalRoot.hidden) return;
      photoIndex += 1;
      renderPhotoWallModal();
    }, 8000);
  }

  async function openQrModal(forceRefresh = false) {
    activeModalKind = 'qr';
    modalRoot.hidden = false;
    const meta = detectDisplayMeta();
    const codeExpired = !currentQrToken?.pair_code || (currentQrToken.code_expires_at && Date.parse(currentQrToken.code_expires_at) <= Date.now() + 30000);
    if (forceRefresh || !currentQrToken || Date.parse(currentQrToken.expires_at) <= Date.now() + 30000 || codeExpired) {
      try {
        const res = await fetch('/api/display/quick-upload/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ttl_minutes: 120,
            terminal_id: meta.terminalId,
            terminal_name: meta.terminalName,
            class_name: meta.className
          })
        });
        const body = await res.json();
        if (res.ok) currentQrToken = body.data || body;
      } catch {}
    }
    pingTransferLobby(true);
    stopTransferLobbyHeartbeat();
    transferLobbyTimer = setInterval(() => {
      if (activeModalKind !== 'qr' || modalRoot.hidden) { stopTransferLobbyHeartbeat(); return; }
      pingTransferLobby(true);
    }, 20000);
    const items = suiteData?.transfer_items || [];
    const url = currentQrToken?.upload_url || `${location.origin}/upload`;
    const pairCode = String(currentQrToken?.pair_code || '').replace(/\D/g, '').slice(0, 4);
    const typeStyle = (t) => {
      if (t === 'word') return { bg: '#0878db', label: 'WORD', icon: 'file-text' };
      if (t === 'excel') return { bg: '#248a3d', label: 'EXCEL', icon: 'table' };
      if (t === 'ppt') return { bg: '#c96a00', label: 'PPT', icon: 'presentation' };
      if (t === 'pdf') return { bg: '#d70015', label: 'PDF', icon: 'file-spreadsheet' };
      if (t === 'video') return { bg: '#4f46e5', label: '视频', icon: 'video' };
      return { bg: '#0878db', label: '文本', icon: 'file-text' };
    };
    modalRoot.innerHTML = `
      <section class="cn-suite-sheet" role="dialog" aria-modal="true" aria-label="课堂文件传输助手">
        <header class="cn-suite-sheet-head">
          <h2>${ic('send', 20)}<span>课堂文件传输助手 · 临时媒体库</span></h2>
          <button type="button" class="cn-suite-close" data-suite-close>${ic('x', 15)}<span>关闭</span></button>
        </header>
        <div class="cn-qr-grid">
          <div class="cn-qr-box">
            ${renderQrSvg(url, 188)}
            <strong style="font-size:15px">手机扫码传文件 / 遥控大屏</strong>
            ${pairCode ? `
              <div class="cn-qr-pair-code-wrap">
                <div class="cn-qr-pair-code-head">
                  <span>4 位数字连接码</span>
                  <button type="button" class="cn-qr-pair-refresh" data-refresh-pair-code title="换一个连接码">${ic('refresh-cw', 12)}<span>刷新</span></button>
                </div>
                <div class="cn-qr-pair-digits" aria-label="4位连接码 ${esc(pairCode)}">
                  ${pairCode.split('').map((d) => `<span class="cn-qr-pair-digit">${esc(d)}</span>`).join('')}
                </div>
                <small class="cn-qr-pair-hint">管理端顶栏点扫码或输码即可直连，已自动通知管理端</small>
              </div>
            ` : ''}
            <small style="color:#a1a1a6;font-size:12px">支持 Word / Excel / PPT / PDF / 图片 / 视频 / 文字，免审核直传</small>
          </div>
          <div style="display:grid;gap:12px;align-content:start">
            <h3 style="margin:0;font-size:15px;color:#a1a1a6">临时媒体库（${items.length}）· 点击直接全屏打开</h3>
            <div class="cn-qr-photos">
              ${items.length ? items.map((it) => {
                const st = typeStyle(it.item_type);
                return `
                  <article class="cn-qr-photo-card" data-open-transfer="${it.id}">
                    ${it.item_type === 'image'
                      ? `<img src="${esc(it.file_url)}" alt="${esc(it.title)}">`
                      : `<div class="cn-qr-doc-thumb">
                          <span class="cn-qr-doc-badge" style="background:${st.bg}">${ic(st.icon, 14)}<span>${st.label}</span></span>
                          <span style="font-size:12.5px;color:#e5e5ea;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(it.title || it.text_content)}</span>
                        </div>`}
                    <div class="cn-qr-photo-foot">
                      <small style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.title || '文本消息')}</small>
                      ${it.item_type === 'image'
                        ? `<button type="button" data-push-wb="${esc(it.file_url)}">导入白板</button>`
                        : `<button type="button" data-open-transfer="${it.id}">全屏查看</button>`}
                    </div>
                  </article>`;
              }).join('') : '<p style="margin:0;color:#8e8e93">暂无临时文件，手机扫码即可发送文字、图片、Office 文档、PDF 或视频。</p>'}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function pushImageToWhiteboard(imageUrl) {
    closeModal();
    const wbBtn = document.querySelector('[data-open-app="whiteboard"]');
    if (wbBtn) wbBtn.click();
    window.dispatchEvent(new CustomEvent('classnote:whiteboard-import-image', { detail: { imageUrl } }));
    setTimeout(() => {
      const stage = document.querySelector('.dos-wb-stage, #display-whiteboard-stage, #dos-primary-surface');
      if (stage) {
        let bgImg = stage.querySelector('.cn-wb-imported-img');
        if (!bgImg) {
          bgImg = document.createElement('img');
          bgImg.className = 'cn-wb-imported-img';
          bgImg.style.cssText = 'position:absolute;inset:10% 10%;width:80%;height:80%;object-fit:contain;pointer-events:none;z-index:1;opacity:0.94;border-radius:12px;';
          stage.style.position = stage.style.position || 'relative';
          stage.prepend(bgImg);
        }
        bgImg.src = imageUrl;
      }
    }, 250);
  }

  function toggleTouchLock() {
    touchLocked = !touchLocked;
    document.documentElement.dataset.cnTouchLock = touchLocked ? 'true' : 'false';
    unlockPill.hidden = !touchLocked;
    if (classicEdge) {
      const lockBtn = classicEdge.querySelector('[data-suite-action="touch-lock"]');
      if (lockBtn) {
        lockBtn.classList.toggle('is-active', touchLocked);
        lockBtn.setAttribute('aria-pressed', String(touchLocked));
        lockBtn.innerHTML = `${ic(touchLocked ? 'unlock' : 'lock', 16)}<span>${touchLocked ? '已防误触' : '防误触'}</span>`;
      }
    }
    if (!ccPanel.hidden) renderControlCenter();
    window.__cnLocalTouchLocked = touchLocked;
  }

  async function reportLiveSnapshot() {
    if (isPreview) return;
    try {
      const isDos = location.pathname.includes('display-os');
      const activeMode = !examRoot.hidden
        ? '考试专注模式'
        : !interruptRoot.hidden
          ? '临时插播'
          : suiteData?.active_transfer_item
            ? `投屏展示：${suiteData.active_transfer_item.title || '文档'}`
            : activeModalKind
              ? `弹窗面板：${activeModalKind}`
              : (document.body.dataset.displayMode || (isDos ? 'Display OS 桌面' : 'Classic OS 展示'));

      // Generate a crisp lightweight canvas preview card representing live display state
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 270;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0f141e';
      ctx.fillRect(0, 0, 480, 270);
      ctx.fillStyle = '#182235';
      ctx.fillRect(16, 16, 448, 238);
      ctx.fillStyle = '#3b9eff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(isDos ? 'ClassNote · Display OS' : 'ClassNote · Classic OS', 32, 52);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(String(activeMode).slice(0, 22), 32, 112);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px sans-serif';
      ctx.fillText(`时间：${formatHHMMSS(new Date())}  |  分辨率：${window.innerWidth}x${window.innerHeight}`, 32, 152);
      ctx.fillText(`作业：${(suiteData?.homework || []).length} 条  |  媒体库：${(suiteData?.transfer_items || []).length} 项  |  防误触：${touchLocked ? '开' : '关'}`, 32, 182);
      ctx.fillStyle = '#248a3d';
      ctx.fillRect(32, 214, 10, 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('终端在线 · 实时画面快照', 50, 224);

      const snapshotDataUrl = canvas.toDataURL('image/png');
      await fetch('/api/display/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          terminal_id: isDos ? 'display-os-main' : 'classic-os-main',
          system_id: isDos ? 'display-os' : 'classic',
          mode: activeMode,
          title: `${isDos ? 'Display OS' : 'Classic OS'} · ${activeMode}`,
          summary: { width: window.innerWidth, height: window.innerHeight, touch_locked: touchLocked, homework_count: (suiteData?.homework || []).length },
          preview_data_url: snapshotDataUrl
        })
      });
    } catch {}
  }

  async function processPendingRemoteCommands() {
    const cmds = suiteData?.pending_remote_commands || [];
    if (!cmds.length) return;
    const ackIds = [];
    for (const cmd of cmds) {
      if (handledRemoteIds.has(cmd.id)) continue;
      handledRemoteIds.add(cmd.id);
      ackIds.push(cmd.id);
      const action = cmd.command_type || cmd.command;
      if (action === 'prev_page') window.ClassNoteViewer?.stepSlide?.(-1);
      else if (action === 'next_page') window.ClassNoteViewer?.stepSlide?.(1);
      else if (action === 'scroll_up') window.ClassNoteViewer?.scrollStage?.(-340);
      else if (action === 'scroll_down') window.ClassNoteViewer?.scrollStage?.(340);
      else if (action === 'split_whiteboard') window.ClassNoteViewer?.toggleSplitWhiteboard?.();
      else if (action === 'close_present') {
        window.ClassNoteViewer?.closeFullscreenViewer?.();
        fetch('/api/display/transfer/present/close', { method: 'POST' }).catch(() => {});
      }
      else if (action === 'mini_timer') { miniTimer.open = !miniTimer.open; renderMiniTimer(); }
      else if (action === 'open_board') openBoardModal();
      else if (action === 'open_homework') openHomeworkModal();
      else if (action === 'open_photo_wall') openPhotoWallModal();
      else if (action === 'open_transfer') void openQrModal();
      else if (action === 'toggle_touch_lock') toggleTouchLock();
      else if (action === 'request_snapshot' || action === 'capture_snapshot') void reportLiveSnapshot();
    }
    for (const id of ackIds) {
      fetch('/api/display/remote/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      }).catch(() => {});
    }
  }

  function runAutomationsAndWatchdog() {
    if (isPreview) return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (hhmm === lastAutomationMinute) return;
    lastAutomationMinute = hhmm;

    // 1. Quiet-hour Watchdog Auto-Reload
    const prefs = suiteData?.runtime_prefs;
    const wdHour = Number(prefs?.watchdog_reload_hour ?? -1);
    if (wdHour >= 0 && now.getHours() === wdHour && now.getMinutes() === 0) {
      const key = `cn_watchdog_reloaded_${now.toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        location.reload();
        return;
      }
    }

    // 2. Scheduled Scene Automations
    const day = now.getDay(); // 0-6
    const rules = (suiteData?.automations || []).filter((r) => r.enabled);
    for (const rule of rules) {
      if (rule.trigger_time !== hhmm) continue;
      const days = Array.isArray(rule.days) ? rule.days.map(Number) : [1, 2, 3, 4, 5];
      if (!days.includes(day)) continue;
      const act = rule.action_type;
      if (act === 'class_board') openBoardModal();
      else if (act === 'homework_wall') openHomeworkModal();
      else if (act === 'photo_wall') openPhotoWallModal();
      else if (act === 'eyecare_sleep') eyecare.apply({ enabled: true, warm_strength: 35, dim_percent: 15 });
      else if (act === 'soft_reload') location.reload();
    }
  }

  // Event delegation
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-cc-close]')) {
      closeControlCenter();
      return;
    }
    const openBtn = event.target.closest('[data-suite-open]');
    if (openBtn) {
      closeControlCenter();
      if (classicEdge) {
        const tray = classicEdge.querySelector('#cn-classic-edge-tray');
        if (tray) tray.hidden = true;
        classicEdge.classList.remove('is-open');
      }
      const target = openBtn.dataset.suiteOpen;
      if (target === 'board') openBoardModal();
      else if (target === 'homework') openHomeworkModal();
      else if (target === 'qr') void openQrModal();
      else if (target === 'photo-wall') openPhotoWallModal();
      return;
    }
    const actionBtn = event.target.closest('[data-suite-action]');
    if (actionBtn) {
      closeControlCenter();
      if (classicEdge) {
        const tray = classicEdge.querySelector('#cn-classic-edge-tray');
        if (tray) tray.hidden = true;
        classicEdge.classList.remove('is-open');
      }
      if (actionBtn.dataset.suiteAction === 'touch-lock') toggleTouchLock();
      else if (actionBtn.dataset.suiteAction === 'mini-timer') {
        miniTimer.open = !miniTimer.open;
        renderMiniTimer();
      }
      return;
    }
    if (!ccPanel.hidden && !event.target.closest('#cn-control-center') && !event.target.closest('#cn-dos-cc-trigger')) {
      closeControlCenter();
    }
    if (classicEdge && classicEdge.classList.contains('is-open') && !event.target.closest('#cn-classic-edge')) {
      const tray = classicEdge.querySelector('#cn-classic-edge-tray');
      if (tray) tray.hidden = true;
      classicEdge.classList.remove('is-open');
    }
    const mtPreset = event.target.closest('[data-mt-preset]');
    if (mtPreset) {
      const sec = Number(mtPreset.dataset.mtPreset);
      miniTimer.mode = 'countdown';
      miniTimer.presetSec = sec;
      miniTimer.seconds = sec;
      miniTimer.running = false;
      renderMiniTimer();
      return;
    }
    const mtBtn = event.target.closest('[data-mt]');
    if (mtBtn) {
      const act = mtBtn.dataset.mt;
      if (act === 'close') { miniTimer.open = false; miniTimer.running = false; }
      else if (act === 'stopwatch') { miniTimer.mode = 'stopwatch'; miniTimer.seconds = 0; miniTimer.running = false; }
      else if (act === 'toggle') { miniTimer.running = !miniTimer.running; }
      else if (act === 'reset') { miniTimer.running = false; miniTimer.seconds = miniTimer.mode === 'stopwatch' ? 0 : miniTimer.presetSec; }
      renderMiniTimer();
      return;
    }
    const dismissQuote = event.target.closest('[data-dismiss-quote]');
    if (dismissQuote) {
      dismissedQuoteId = Number(dismissQuote.dataset.dismissQuote);
      quoteWidget.hidden = true;
      return;
    }
    const dismissQr = event.target.closest('[data-dismiss-qrcard]');
    if (dismissQr) {
      dismissedQrCardId = Number(dismissQr.dataset.dismissQrcard);
      qrCardOverlay.hidden = true;
      return;
    }
    const photoStep = event.target.closest('[data-photo-step]');
    if (photoStep) {
      photoIndex += Number(photoStep.dataset.photoStep);
      renderPhotoWallModal();
      return;
    }
    if (event.target.closest('[data-refresh-pair-code]')) { void openQrModal(true); return; }
    if (event.target.closest('[data-suite-close]') || event.target === modalRoot) {
      closeModal();
      return;
    }
    const wbPush = event.target.closest('[data-push-wb]');
    if (wbPush) {
      event.stopPropagation();
      pushImageToWhiteboard(wbPush.dataset.pushWb);
      return;
    }
    const openTransfer = event.target.closest('[data-open-transfer]');
    if (openTransfer && window.ClassNoteViewer) {
      const id = Number(openTransfer.dataset.openTransfer);
      const item = (suiteData?.transfer_items || []).find((i) => i.id === id);
      if (item) {
        closeModal();
        window.ClassNoteViewer.openFullscreenViewer(item, {
          isDisplayPresent: true,
          closeLabel: '关闭预览',
          onWhiteboard: item.item_type === 'image' ? (it) => { window.ClassNoteViewer.closeFullscreenViewer(); pushImageToWhiteboard(it.file_url); } : null
        });
      }
    }
  });

  let activePresentedId = null;
  function syncActiveTransferPresent() {
    if (!window.ClassNoteViewer) return;
    const active = suiteData?.active_transfer_item || null;
    if (active && active.id !== activePresentedId) {
      activePresentedId = active.id;
      closeModal();
      window.ClassNoteViewer.openFullscreenViewer(active, {
        isDisplayPresent: true,
        closeLabel: '关闭投屏',
        onWhiteboard: active.item_type === 'image' ? (it) => { window.ClassNoteViewer.closeFullscreenViewer(); pushImageToWhiteboard(it.file_url); } : null,
        onClose: () => {
          activePresentedId = null;
          fetch('/api/display/transfer/present/close', { method: 'POST' }).catch(() => {});
        }
      });
    } else if (!active && activePresentedId !== null) {
      activePresentedId = null;
      window.ClassNoteViewer.closeFullscreenViewer();
    }
  }

  async function syncSuiteAndSettings() {
    try {
      const [suiteRes, stateRes] = await Promise.all([
        fetch('/api/display/classroom-suite').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/display/state').then((r) => (r.ok ? r.json() : null)).catch(() => null)
      ]);
      if (suiteRes?.data) {
        offlineIndicator.setOffline(false);
        suiteData = suiteRes.data;
        void saveOfflineSnapshot('classroom-suite', suiteData);
      }
      if (stateRes?.data) {
        const d = stateRes.data;
        void saveOfflineSnapshot('display-state', d);
        const isDos = location.pathname.includes('display-os');
        const activeSettings = isDos ? (d.display_os_config?.settings || d.settings || {}) : (d.settings || {});
        if (activeSettings.eyecare) eyecare.apply(activeSettings.eyecare);
        if (isDos && activeSettings.motion) {
          const mo = activeSettings.motion;
          document.documentElement.dataset.dosMotionEffect = mo.enabled === false ? 'instant' : (mo.effect || 'spatial-focus');
          document.documentElement.dataset.dosMotionProfile = mo.profile || 'balanced';
          document.documentElement.style.setProperty('--dos-motion-duration', `${Number(mo.duration_ms || 850)}ms`);
          document.documentElement.style.setProperty('--dos-motion-intensity', String(Number(mo.intensity || 65) / 100));
        }
      }
    } catch {
      offlineIndicator.setOffline(true);
      const cached = await loadOfflineSnapshot('classroom-suite');
      if (cached?.data && !suiteData) suiteData = cached.data;
    }
    renderExam();
    renderInterruption();
    renderMarquee();
    renderDailyQuote();
    renderQuickQrCard();
    ensureDosDockExtension();
    syncActiveTransferPresent();
    void processPendingRemoteCommands();
    runAutomationsAndWatchdog();
  }

  const offlineIndicator = installOfflineIndicator({ onReconnect: () => void syncSuiteAndSettings() });
  void syncSuiteAndSettings();
  setInterval(() => void syncSuiteAndSettings(), 3500);
  setInterval(() => void reportLiveSnapshot(), 45000);
  setTimeout(() => void reportLiveSnapshot(), 3000);

  setInterval(() => {
    if (!examRoot.hidden) renderExam();
    if (!interruptRoot.hidden) renderInterruption();
    if (miniTimer.open && miniTimer.running) {
      if (miniTimer.mode === 'countdown') {
        if (miniTimer.seconds > 0) miniTimer.seconds -= 1;
        else miniTimer.running = false;
      } else {
        miniTimer.seconds += 1;
      }
      renderMiniTimer();
    }
  }, 1000);
}

initClassroomSuiteOverlay();
