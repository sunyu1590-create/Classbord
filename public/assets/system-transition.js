/* Cross-document handoff for Classic OS <-> Display OS. The transition cover
   is owned by this early-loaded script and remains mounted until the target
   reports that its first usable frame is ready. */
(function () {
  'use strict';

  var KEY = 'classnote.system-transition.v3';
  var LEGACY_KEYS = ['classnote.system-transition.v2', 'classnote.system-transition.v1'];
  var EFFECT = 'spatial-focus';
  var EXIT_MS = 600;
  var MASK_MS = 600;
  var REVEAL_MS = 1000;
  var MIN_TOTAL_MS = 3200;
  var REDUCED_TOTAL_MS = 500;
  var READY_TIMEOUT = 30000;
  var timer = 0;
  var readyHandler = null;
  var leaving = false;

  function reducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (_) { return false; }
  }

  function labelFor(target) {
    return String(target || location.pathname).indexOf('display-os') >= 0 ? '新版系统' : '经典系统';
  }

  function statusNode(target) {
    var node = document.querySelector('.classnote-system-transition-status');
    if (!node) {
      node = document.createElement('div');
      node.className = 'classnote-system-transition-status';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      node.innerHTML = '<strong>classnote</strong><span></span><i class="classnote-system-transition-progress" aria-hidden="true"></i><div class="classnote-system-transition-actions" hidden></div>';
      document.documentElement.appendChild(node);
    }
    var copy = node.querySelector('span');
    if (copy && !node.dataset.failure) copy.textContent = '正在准备' + labelFor(target);
    return node;
  }

  function clearTimer() {
    window.clearTimeout(timer);
    timer = 0;
    if (readyHandler) window.removeEventListener('classnote-system-ready', readyHandler);
    readyHandler = null;
  }

  function clearRecord() {
    try { sessionStorage.removeItem(KEY); LEGACY_KEYS.forEach(function (key) { sessionStorage.removeItem(key); }); }
    catch (_) {}
  }

  function clearVisuals() {
    document.documentElement.removeAttribute('data-system-transition');
    document.documentElement.removeAttribute('data-system-transition-phase');
    document.documentElement.removeAttribute('data-system-transition-target');
    document.querySelector('.classnote-system-transition-status')?.remove();
  }

  function apply(phase, target) {
    var root = document.documentElement;
    root.dataset.systemTransition = EFFECT;
    root.dataset.systemTransitionPhase = phase;
    root.dataset.systemTransitionTarget = String(target || '');
    statusNode(target);
  }

  function wait(duration) {
    return new Promise(function (resolve) { window.setTimeout(resolve, Math.max(0, duration)); });
  }

  function animate(phase, target, duration) {
    var elapsed = reducedMotion() ? Math.min(80, duration) : duration;
    apply(phase, target);
    return wait(elapsed);
  }

  function remember(effect, target) {
    var record = {
      effect: EFFECT,
      target: String(target || ''),
      at: Date.now(),
      theme: document.body?.dataset.theme || 'light'
    };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(record));
      LEGACY_KEYS.forEach(function (key) { sessionStorage.removeItem(key); });
    } catch (_) {}
    return record;
  }

  function readRecord() {
    var raw = null;
    try {
      raw = sessionStorage.getItem(KEY);
      if (!raw) {
        for (var i = 0; i < LEGACY_KEYS.length && !raw; i += 1) raw = sessionStorage.getItem(LEGACY_KEYS[i]);
      }
    } catch (_) { return null; }
    if (!raw) return null;
    try {
      var record = JSON.parse(raw);
      if (!record || typeof record.at !== 'number' || Date.now() - record.at > 120000 || Date.now() < record.at) {
        clearRecord();
        return null;
      }
      record.key = KEY;
      return record;
    } catch (_) {
      clearRecord();
      return null;
    }
  }

  function showFailure(target, reason) {
    clearTimer();
    apply('failure', target);
    var node = statusNode(target);
    node.dataset.failure = 'true';
    node.querySelector('span').textContent = reason || '系统暂未就绪，当前数据保持不变。';
    var progress = node.querySelector('.classnote-system-transition-progress');
    if (progress) progress.hidden = true;
    var actions = node.querySelector('.classnote-system-transition-actions');
    actions.hidden = false;
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重试载入';
    retry.addEventListener('click', function () { clearRecord(); location.reload(); }, { once: true });
    actions.replaceChildren(retry);
    if (String(target).indexOf('display-os') >= 0) {
      var classic = document.createElement('button');
      classic.type = 'button';
      classic.textContent = '返回 Classic OS';
      classic.addEventListener('click', function () { clearRecord(); location.replace('/display.html?recover=classic'); }, { once: true });
      actions.appendChild(classic);
    } else {
      var displayOS = document.createElement('button');
      displayOS.type = 'button';
      displayOS.textContent = '返回 Display OS';
      displayOS.addEventListener('click', function () { clearRecord(); location.replace('/display-os.html'); }, { once: true });
      actions.appendChild(displayOS);
    }
  }

  function exit(effect, timeoutMs, target) {
    var duration = reducedMotion() ? 80 : Math.max(100, Math.min(1000, Number(timeoutMs) || EXIT_MS));
    return animate('exit', target, duration);
  }

  function enter() {
    var record = readRecord();
    if (!record) return { animated: false, reason: 'no-record' };
    var target = record.target || location.pathname;
    var reduced = reducedMotion();
    apply('waiting', target);

    function reveal() {
      if (timer) window.clearTimeout(timer);
      timer = 0;
      if (readyHandler) window.removeEventListener('classnote-system-ready', readyHandler);
      readyHandler = null;
      var minimumCoveredAt = reduced ? REDUCED_TOTAL_MS - 120 : MIN_TOTAL_MS - REVEAL_MS;
      var remaining = Math.max(0, record.at + minimumCoveredAt - Date.now());
      wait(remaining).then(function () {
        return animate('enter', target, reduced ? 120 : REVEAL_MS);
      }).then(function () {
        clearRecord();
        clearVisuals();
      });
    }

    function onReady(event) {
      if (event?.detail?.ok === false) {
        showFailure(target, event.detail.message || '目标系统初始化失败。');
        return;
      }
      reveal();
    }

    if (window.__classnoteSystemReady === true) {
      reveal();
      return { animated: true, effect: EFFECT, ready: true };
    }
    readyHandler = onReady;
    window.addEventListener('classnote-system-ready', readyHandler);
    timer = window.setTimeout(function () {
      showFailure(target, '系统载入超时。可重试载入，或返回可用的系统模式。');
    }, READY_TIMEOUT);
    return { animated: true, effect: EFFECT, waitingForReady: true };
  }

  function leave(effect, target) {
    if (leaving) return Promise.resolve({ animated: true, reason: 'duplicate-request' });
    leaving = true;
    var record = remember(EFFECT, target);
    var reduced = reducedMotion();
    var exitDuration = reduced ? 80 : EXIT_MS;
    var maskDuration = reduced ? 0 : MASK_MS;
    apply('exit', target);
    return wait(exitDuration).then(function () {
      apply('mask', target);
      var progress = document.querySelector('.classnote-system-transition-progress');
      if (progress) progress.dataset.phase = 'mask';
      return wait(maskDuration);
    }).then(function () {
      apply('waiting', target);
      var minimumBeforeNavigate = reduced ? 80 : EXIT_MS + MASK_MS;
      var remaining = Math.max(0, record.at + minimumBeforeNavigate - Date.now());
      return wait(remaining);
    }).then(function () {
      location.replace(target);
      return { animated: true, effect: EFFECT, reason: 'navigating' };
    });
  }

  window.ClassNoteSystemTransition = {
    effects: [EFFECT],
    normalize: function () { return EFFECT; },
    remember: remember,
    exit: exit,
    leave: leave,
    enter: enter,
    fail: function (reason) {
      var record = readRecord();
      if (!record) return false;
      showFailure(record.target || location.pathname, reason);
      return true;
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enter, { once: true });
  else enter();
})();
