/* ClassNote display transition engine. Shared by the real display and its admin preview. */
(() => {
  'use strict';
  const definitions = Object.freeze([
    { id: 'spatial-reflow', name: '空间重构', description: '同一内容连续移动并落入新的布局位置。', duration: 1.1 },
    { id: 'glass-focus', name: '玻璃聚焦', description: '内容分层失焦、轻退，再恢复清晰。', duration: 1.1 },
    { id: 'layered-reveal', name: '层叠展开', description: '主内容与侧区依次展开，形成清楚层级。', duration: 1.1 },
    { id: 'light-curtain', name: '流光揭幕', description: '低亮度光幕扫过并揭示新布局。', duration: 1.1 },
    { id: 'spatial-travel', name: '空间穿梭', description: '有限纵深与轻微位移连接前后场景。', duration: 1.1 },
    { id: 'module-recompose', name: '模块重组', description: '按模块分组错峰移动至新的位置。', duration: 1.1 }
  ]);
  const valid = new Set(definitions.map(item => item.id));
  // Kept explicit for old saved settings and documented in the R6 audit.
  const legacy = Object.freeze({ fade: 'crossfade', push: 'spatial-travel', zoom: 'spatial-reflow', blur: 'glass-focus', veil: 'layered-reveal', dissolve: 'module-recompose' });
  const active = new WeakMap();
  let lastResult = Object.freeze({status:'idle'});
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || min));
  const constrainedProfile = performance => performance === 'performance' || performance === 'adaptive' && (Number(navigator.hardwareConcurrency || 4) <= 2 || Number(navigator.deviceMemory || 4) <= 2);
  const effectId = value => valid.has(value) || value === 'crossfade' ? value : (legacy[value] || 'spatial-reflow');
  function report(result) {
    lastResult=Object.freeze({...result,reportedAt:new Date().toISOString()});
    try { window.dispatchEvent(new CustomEvent('classnote:motion-result',{detail:lastResult})); } catch {}
    return lastResult;
  }

  function cancel(root) {
    const running = active.get(root);
    if (!running) return;
    active.delete(root);
    for (const item of running) {
      try { item.cancel(); } catch {}
      if (item.__cnMotionNode) item.__cnMotionNode.style.willChange = '';
    }
    if(root?.style)root.style.pointerEvents='';
  }
  function capture(root) {
    const nodes = [...(root?.querySelectorAll?.('[data-motion-key]') || [])];
    if (root?.matches?.('[data-motion-key]')) nodes.unshift(root);
    return new Map(nodes.map((node, index) => {
      const style = getComputedStyle(node);
      return [node.dataset.motionKey || `node-${index}`, { rect: node.getBoundingClientRect(), radius: style.borderRadius, background: style.backgroundColor }];
    }));
  }
  function animate(node, frames, duration, delay = 0, easing = 'cubic-bezier(.22,1,.36,1)') {
    if (!node?.animate) return null;
    node.style.willChange = 'transform, opacity, filter, clip-path';
    const animation = node.animate(frames, { duration, delay, easing, fill: 'both' });
    animation.__cnMotionNode = node;
    return animation;
  }
  function track(root, animations, temporary = [], detail = {}) {
    const running = animations.filter(Boolean);
    if (!running.length) { temporary.forEach(node => node.remove()); return Promise.resolve(report({...detail,status:'unsupported'})); }
    active.set(root, running);
    const finish = () => {
      for (const animation of running) {
        if (animation.__cnMotionNode?.isConnected) animation.__cnMotionNode.style.willChange = '';
        try { animation.cancel(); } catch {}
      }
      if(root?.style)root.style.pointerEvents='';
      temporary.forEach(node => node.remove());
      if (active.get(root) === running) active.delete(root);
    };
    return Promise.all(running.map(animation => animation.finished.then(()=>true,()=>false))).then(results => {
      finish();
      return report({...detail,status:results.every(Boolean)?'finished':'cancelled'});
    });
  }
  function play(root, requested, durationSeconds = 1.1, { before = capture(root), direction = 1, performance = 'enhanced' } = {}) {
    if (!root) return Promise.resolve(report({status:'unavailable'}));
    cancel(root);
    const id = effectId(requested);
    if (reduced()) return Promise.resolve(report({effect:id,status:'reduced-motion',profile:performance}));
    const requestedDuration = clamp(durationSeconds, .5, 1.8) * 1000;
    const constrained = constrainedProfile(performance);
    const duration = constrained ? Math.min(450, requestedDuration) : requestedDuration;
    const nodes = [...(root.querySelectorAll?.('[data-motion-key]') || [])];
    if (root.matches?.('[data-motion-key]')) nodes.unshift(root);
    const animations = [];
    const directionSign = direction < 0 ? -1 : 1;

    if (id === 'crossfade') {
      animations.push(animate(root, [{ opacity: .7 }, { opacity: 1 }], Math.min(duration, 500)));
    } else if (id === 'spatial-reflow' || id === 'module-recompose') {
      for (const [index, node] of nodes.entries()) {
        const fromData = before.get(node.dataset.motionKey);
        const from = fromData?.rect || fromData;
        if (!from) {
          animations.push(animate(node, [{ opacity: 0, transform: `translate3d(${directionSign * 10}px, 5px, 0)` }, { opacity: 1, transform: 'translate3d(0,0,0)' }], duration * .42, id === 'module-recompose' ? index * 55 : 0));
          continue;
        }
        const to = node.getBoundingClientRect();
        const toStyle = getComputedStyle(node);
        const dx = from.left - to.left, dy = from.top - to.top;
        const sx = clamp(from.width / Math.max(1, to.width), .88, 1.12);
        const sy = clamp(from.height / Math.max(1, to.height), .88, 1.12);
        const stagger = id === 'module-recompose' ? Math.min(index * 55, 385) : 0;
        animations.push(animate(node, [
          { opacity: .78, borderRadius: fromData?.radius || toStyle.borderRadius, backgroundColor: fromData?.background || toStyle.backgroundColor, transform: `translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})` },
          { opacity: 1, borderRadius: toStyle.borderRadius, backgroundColor: toStyle.backgroundColor, transform: 'translate3d(0,0,0) scale(1,1)' }
        ], duration, stagger));
      }
    } else if (id === 'glass-focus') {
      for (const [index, node] of nodes.entries()) {
        animations.push(animate(node, [
          { opacity: .48, filter: constrained ? 'blur(3px)' : 'blur(16px)', transform: 'translateZ(-18px) scale(.988)' },
          { opacity: 1, filter: 'blur(0)', transform: 'translateZ(0) scale(1)' }
        ], duration, Math.min(index * 28, 180)));
      }
    } else if (id === 'layered-reveal') {
      for (const [index, node] of nodes.entries()) {
        animations.push(animate(node, [
          { opacity: .2, clipPath: 'inset(42% 24% 42% 24% round 22px)', transform: 'translateY(8px) scale(.985)' },
          { opacity: 1, clipPath: 'inset(0 0 0 0 round 0px)', transform: 'translateY(0) scale(1)' }
        ], duration, Math.min(index * 65, 455)));
      }
    } else if (id === 'light-curtain') {
      const curtain = document.createElement('div');
      curtain.className = 'display-motion-curtain';
      curtain.setAttribute('aria-hidden', 'true');
      root.append(curtain);
      animations.push(animate(curtain, [
        { opacity: 0, transform: `translateX(${directionSign * -105}%)` },
        { opacity: 1, offset: .22, transform: 'translateX(0)' },
        { opacity: 0, transform: `translateX(${directionSign * 105}%)` }
      ], duration));
      for (const [index, node] of nodes.entries()) animations.push(animate(node, [
        { opacity: .58, clipPath: directionSign > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' },
        { opacity: 1, clipPath: 'inset(0 0 0 0)' }
      ], duration * .8, Math.min(index * 35, 210)));
      return track(root, animations, [curtain],{effect:id,duration:durationSeconds,effectiveDuration:duration/1000,degraded:constrained,profile:performance});
    } else if (id === 'spatial-travel') {
      for (const [index, node] of nodes.entries()) {
        const fromData = before.get(node.dataset.motionKey), from = fromData?.rect || fromData, to = node.getBoundingClientRect();
        const dx = from ? clamp(from.left - to.left, -80, 80) : directionSign * 24;
        const dy = from ? clamp(from.top - to.top, -50, 50) : 10;
        animations.push(animate(node, [
          { opacity: .3, transform: `perspective(1200px) translate3d(${dx + directionSign * 18}px,${dy}px,-24px) scale(.965)` },
          { opacity: 1, transform: 'perspective(1200px) translate3d(0,0,0) scale(1)' }
        ], duration, Math.min(index * 24, 150)));
      }
    }
    if (!animations.some(Boolean)) animations.push(animate(root, [{ opacity: .72 }, { opacity: 1 }], Math.min(duration, 500)));
    return track(root, animations,[],{effect:id,duration:durationSeconds,effectiveDuration:duration/1000,degraded:constrained,profile:performance});
  }
  function playBetween(oldRoot, newRoot, effect, durationSeconds, options = {}) {
    const id = effectId(effect);
    const requestedDuration = clamp(durationSeconds, .5, 1.8) * 1000;
    const constrained = constrainedProfile(options.performance || 'adaptive');
    const duration = constrained ? Math.min(450, requestedDuration) : requestedDuration;
    if (reduced()) return Promise.resolve(report({effect:id,status:'reduced-motion',profile:options.performance||'enhanced'}));
    if (id === 'spatial-reflow' || id === 'module-recompose') return play(newRoot, id, durationSeconds, { ...options, before: options.before || capture(newRoot) });
    cancel(oldRoot);cancel(newRoot);
    const oldAnimation = oldRoot && !oldRoot.hidden ? animate(oldRoot, [
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1)', filter: 'blur(0)' },
      { opacity: 0, transform: id === 'spatial-travel' ? 'perspective(1200px) translate3d(-18px,0,-22px) scale(.98)' : 'translate3d(0,-4px,0) scale(.99)', filter: id === 'glass-focus' ? 'blur(8px)' : 'blur(0)' }
    ], duration * .72) : null;
    if(oldAnimation&&oldRoot){active.set(oldRoot,[oldAnimation]);oldRoot.style.pointerEvents='none';}
    const newAnimation = newRoot ? play(newRoot, id, durationSeconds, options) : Promise.resolve({ status: 'unavailable' });
    const oldFinished=oldAnimation?track(oldRoot,[oldAnimation],[],{effect:id,duration:durationSeconds,effectiveDuration:duration/1000,degraded:constrained,profile:options.performance||'adaptive',phase:'exit'}):Promise.resolve(null);
    return Promise.all([oldFinished,newAnimation]).then(([,result])=>result||report({effect:id,status:'unavailable'}));
  }
  window.ClassNoteDisplayMotion = Object.freeze({ definitions, legacy, effectId, capture, play, playBetween, cancel, report, lastResult:()=>lastResult });
})();
