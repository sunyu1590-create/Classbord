/* Cross-document system transitions for ClassNote.
   Display OS and Classic OS are separate documents, so a shared-element FLIP is
   not possible. Both directions use a real exit animation on the outgoing
   document and a matching entrance animation on the incoming document. The
   effect id travels through sessionStorage and is consumed exactly once. */
(function () {
  'use strict';
  var KEY = 'classnote.system-transition.v1';
  var EFFECTS = ['spatial', 'glass', 'layered', 'reveal', 'travel', 'rearrange'];
  var timers = new Set();
  var MAX_EXIT_MS = 900;

  function reducedMotion() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (_) { return false; }
  }

  function normalize(effect) {
    return EFFECTS.indexOf(effect) >= 0 ? effect : '';
  }

  function clearTimer(timer) {
    if (timer) { clearTimeout(timer); timers.delete(timer); }
  }

  function apply(effect, phase) {
    var root = document.documentElement;
    root.dataset.systemTransition = effect;
    root.dataset.systemTransitionPhase = phase;
    return function cleanup() {
      delete root.dataset.systemTransition;
      delete root.dataset.systemTransitionPhase;
    };
  }

  function exit(effect, timeoutMs) {
    var value = normalize(effect);
    if (!value || reducedMotion()) return Promise.resolve({ animated: false, reason: 'disabled' });
    var cleanup = apply(value, 'exit');
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        cleanup();
        resolve({ animated: true, reason: 'timeout' });
      }, Math.max(200, Math.min(MAX_EXIT_MS, Number(timeoutMs) || 700)));
      timers.add(timer);
      var node = document.body;
      var finish = function () {
        if (done) return;
        done = true;
        clearTimer(timer);
        cleanup();
        resolve({ animated: true, effect: value });
      };
      if (!node) { finish(); return; }
      node.addEventListener('animationend', finish, { once: true });
      node.addEventListener('animationcancel', finish, { once: true });
      // Some browsers skip animations for hidden documents; never block navigation.
      setTimeout(finish, MAX_EXIT_MS + 60);
    });
  }

  function enter() {
    var raw = null;
    try { raw = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (_) { raw = null; }
    if (!raw) return { animated: false, reason: 'no-record' };
    var record;
    try { record = JSON.parse(raw); } catch (_) { return { animated: false, reason: 'invalid' }; }
    if (!record || typeof record.at !== 'number' || Date.now() - record.at > 20_000) return { animated: false, reason: 'stale' };
    var value = normalize(record.effect);
    if (!value || reducedMotion()) return { animated: false, reason: 'disabled' };
    var cleanup = apply(value, 'enter');
    var node = document.body;
    var finish = function () { cleanup(); };
    if (!node) { finish(); return { animated: false }; }
    node.addEventListener('animationend', finish, { once: true });
    setTimeout(finish, 1200);
    return { animated: true, effect: value };
  }

  function remember(effect) {
    var value = normalize(effect);
    if (!value) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ effect: value, at: Date.now() })); } catch (_) {}
  }

  function leave(effect, target) {
    remember(effect);
    return exit(effect).then(function (result) {
      if (target) location.replace(target);
      return result;
    });
  }

  window.ClassNoteSystemTransition = {
    effects: EFFECTS.slice(),
    normalize: normalize,
    remember: remember,
    exit: exit,
    leave: leave,
    enter: enter
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enter, { once: true });
  else enter();
})();
