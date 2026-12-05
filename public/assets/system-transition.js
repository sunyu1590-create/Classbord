/* A single, reversible transition between the Classic OS and Display OS documents.
   The incoming document stays covered until its own runtime reports ready. */
(function () {
  'use strict';
  var KEY = 'classnote.system-transition.v2';
  var LEGACY_KEY = 'classnote.system-transition.v1';
  var EFFECT = 'spatial-focus';
  var DURATION = 720;
  var READY_TIMEOUT = 15000;
  var timer = 0;

  function reducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (_) { return false; }
  }

  function normalize() { return EFFECT; }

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
      node.innerHTML = '<strong>classnote</strong><span></span><div class="classnote-system-transition-actions" hidden></div>';
      document.documentElement.appendChild(node);
    }
    node.querySelector('span').textContent = '正在加载' + labelFor(target);
    return node;
  }

  function clear() {
    window.clearTimeout(timer);
    timer = 0;
    document.documentElement.removeAttribute('data-system-transition');
    document.documentElement.removeAttribute('data-system-transition-phase');
    document.querySelector('.classnote-system-transition-status')?.remove();
  }

  function apply(phase, target) {
    var root = document.documentElement;
    root.dataset.systemTransition = EFFECT;
    root.dataset.systemTransitionPhase = phase;
    statusNode(target);
  }

  function animate(phase, target, duration) {
    if (reducedMotion()) {
      clear();
      return Promise.resolve({ animated: false, reason: 'reduced-motion' });
    }
    clear();
    apply(phase, target);
    return new Promise(function (resolve) {
      var done = false;
      var timeout = Math.max(100, Math.min(1000, Number(duration) || DURATION));
      function finish(reason) {
        if (done) return;
        done = true;
        document.body?.removeEventListener('animationend', onEnd);
        document.body?.removeEventListener('animationcancel', onEnd);
        clear();
        resolve({ animated: true, effect: EFFECT, reason: reason || 'finished' });
      }
      function onEnd(event) {
        if (event.target === document.body) finish('finished');
      }
      document.body?.addEventListener('animationend', onEnd);
      document.body?.addEventListener('animationcancel', onEnd);
      timer = window.setTimeout(function () { finish('timeout'); }, timeout + 120);
    });
  }

  function remember(effect, target) {
    var record = { effect: EFFECT, target: String(target || ''), at: Date.now() };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(record));
      sessionStorage.removeItem(LEGACY_KEY);
    } catch (_) {}
  }

  function readRecord() {
    var raw = null;
    try {
      raw = sessionStorage.getItem(KEY);
      if (!raw) raw = sessionStorage.getItem(LEGACY_KEY);
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(LEGACY_KEY);
    } catch (_) { return null; }
    if (!raw) return null;
    try {
      var record = JSON.parse(raw);
      if (!record || typeof record.at !== 'number' || Date.now() - record.at > 20000) return null;
      return record;
    } catch (_) { return null; }
  }

  function showFailure(target, reason) {
    var node = statusNode(target);
    node.querySelector('span').textContent = reason || '系统暂未就绪，原有数据仍保留。';
    var actions = node.querySelector('.classnote-system-transition-actions');
    actions.hidden = false;
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重试载入';
    retry.addEventListener('click', function () { location.reload(); }, { once: true });
    actions.replaceChildren(retry);
    if (String(target).indexOf('display-os') >= 0) {
      var classic = document.createElement('button');
      classic.type = 'button';
      classic.textContent = '返回 Classic OS';
      classic.addEventListener('click', function () { location.replace('/display.html?recover=classic'); }, { once: true });
      actions.appendChild(classic);
    }
  }

  function exit(effect, timeoutMs, target) {
    return animate('exit', target, timeoutMs);
  }

  function enter() {
    var record = readRecord();
    if (!record) return { animated: false, reason: 'no-record' };
    var target = record.target || location.pathname;
    if (reducedMotion()) return { animated: false, reason: 'reduced-motion' };

    function reveal() {
      window.clearTimeout(timer);
      timer = 0;
      window.removeEventListener('classnote-system-ready', onReady);
      void animate('enter', target, 820);
    }
    function onReady(event) {
      if (event?.detail?.ok === false) {
        window.clearTimeout(timer);
        timer = 0;
        window.removeEventListener('classnote-system-ready', onReady);
        showFailure(target, event.detail.message || '目标系统初始化失败。');
        return;
      }
      reveal();
    }

    if (window.__classnoteSystemReady === true) {
      reveal();
      return { animated: true, effect: EFFECT, ready: true };
    }
    apply('waiting', target);
    window.addEventListener('classnote-system-ready', onReady);
    timer = window.setTimeout(function () {
      window.removeEventListener('classnote-system-ready', onReady);
      timer = 0;
      showFailure(target, '系统载入超时。可重试载入，或返回 Classic OS。');
    }, READY_TIMEOUT);
    return { animated: true, effect: EFFECT, waitingForReady: true };
  }

  function leave(effect, target) {
    remember(EFFECT, target);
    return animate('exit', target, DURATION).then(function (result) {
      if (target) location.replace(target);
      return result;
    });
  }

  window.ClassNoteSystemTransition = {
    effects: [EFFECT],
    normalize: normalize,
    remember: remember,
    exit: exit,
    leave: leave,
    enter: enter
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enter, { once: true });
  else enter();
})();
