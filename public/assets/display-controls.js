/* Site-native controls for the standalone classroom display workspace. */
(() => {
  'use strict';
  const root = document.createElement('div');
  root.className = 'display-control-overlay';
  root.hidden = true;
  root.setAttribute('aria-live', 'polite');
  document.body.append(root);
  let active = null;
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const sourceLabel = element => {
    const explicit=element.getAttribute('aria-label');if(explicit)return explicit;
    const label=element.closest('label');if(!label)return element.name||'选择';
    const copy=label.cloneNode(true);copy.querySelectorAll('select,input,button').forEach(node=>node.remove());
    return copy.textContent.trim().replace(/\s+/g,' ')||element.name||'选择';
  };
  const selectedLabel = select => [...select.selectedOptions].map(option => option.textContent.trim()).join('、') || '请选择';
  const validHex = value => /^#[0-9a-f]{6}$/i.test(String(value || '').trim()) ? String(value).trim().toUpperCase() : '';
  function normalizeColor(value) {
    const text = String(value || '').trim();
    if (validHex(text)) return text.toUpperCase();
    const match = /^(?:rgb\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?$/i.exec(text);
    if (!match) return '';
    const channels = match.slice(1).map(Number);
    return channels.some(channel => channel > 255) ? '' : `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  }
  function hexToHsv(hex) {
    const value = validHex(hex) || '#007AFF';
    const rgb = [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16) / 255);
    const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
    let h = 0;
    if (delta) { if (max === rgb[0]) h = ((rgb[1] - rgb[2]) / delta) % 6; else if (max === rgb[1]) h = (rgb[2] - rgb[0]) / delta + 2; else h = (rgb[0] - rgb[1]) / delta + 4; h = (h * 60 + 360) % 360; }
    return { h, s: max ? delta / max : 0, v: max };
  }
  function hsvToHex({ h, s, v }) {
    const chroma = v * s, x = chroma * (1 - Math.abs((h / 60) % 2 - 1)), m = v - chroma;
    const rgb = h < 60 ? [chroma, x, 0] : h < 120 ? [x, chroma, 0] : h < 180 ? [0, chroma, x] : h < 240 ? [0, x, chroma] : h < 300 ? [x, 0, chroma] : [chroma, 0, x];
    return `#${rgb.map(value => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  }
  function close() {
    if (!active) return;
    const trigger = active.trigger;
    root.hidden = true; root.innerHTML = ''; active = null;
    trigger?.focus({ preventScroll: true });
  }
  function syncTrigger(input) {
    const trigger = input.nextElementSibling;
    if (!trigger?.matches('[data-display-color-trigger]')) return;
    const color = validHex(input.value) || '#007AFF';
    const swatch = trigger.querySelector('.display-control-color-swatch');
    if (swatch) swatch.style.setProperty('--display-control-color', color);
    trigger.setAttribute('aria-label', `${sourceLabel(input)}：${color}`);
    trigger.dataset.colorValue = color;
  }
  function openColor(input, trigger) {
    const original = validHex(input.value) || '#007AFF';
    const draft = hexToHsv(original);
    active = { kind: 'color', input, trigger, original, draft };
    const swatches = ['#1C1C1E','#4D4D52','#FFFFFF','#007AFF','#30D158','#FF9F0A','#FF453A','#BF5AF2','#64D2FF','#FFD60A','#A2845E','#5E5CE6'];
    const h = Math.round(draft.h), color = hsvToHex(draft);
    root.innerHTML = `<div class="display-control-scrim" data-display-control-close></div><section class="display-control-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(sourceLabel(input))}颜色选择器"><header><strong>${escapeHtml(sourceLabel(input))}</strong><button type="button" class="display-control-close" data-display-control-close aria-label="关闭">×</button></header><div class="display-control-color-current"><i class="display-control-color-swatch" style="--display-control-color:${color}"></i><code data-display-current>${color}</code></div><div class="display-control-saturation" data-display-saturation role="slider" tabindex="0" aria-label="颜色饱和度和亮度" aria-valuetext="饱和度 ${Math.round(draft.s*100)}%，亮度 ${Math.round(draft.v*100)}%" style="--display-color-hue:hsl(${h} 100% 50%);--display-color-saturation:${draft.s*100}%;--display-color-value:${(1-draft.v)*100}%"><i></i></div><label class="display-control-field"><span>色相 <output data-display-hue-value>${h}°</output></span><input type="range" min="0" max="360" step="1" value="${h}" data-display-hue aria-label="色相"></label><div class="display-control-swatches">${swatches.map(value=>`<button type="button" data-display-swatch="${value}" aria-label="${value}" aria-pressed="${value===color}" style="--display-control-color:${value}"></button>`).join('')}</div><label class="display-control-field"><span>HEX 或 RGB 颜色</span><input type="text" value="${color}" data-display-color-text maxlength="24" placeholder="#007AFF 或 rgb(0, 122, 255)" aria-label="HEX 或 RGB 颜色"></label><small>支持 #RRGGBB 与 rgb(R, G, B)。</small><footer><button type="button" class="display-control-cancel" data-display-control-close>取消</button><button type="button" class="display-control-apply" data-display-color-apply>应用颜色</button></footer></section>`;
    root.hidden = false;
    root.querySelector('[data-display-color-text]')?.focus({ preventScroll: true });
  }
  function openSelect(select, trigger) {
    const options = [...select.options].filter(option => !option.disabled);
    active = { kind: 'select', input: select, trigger };
    root.innerHTML = `<div class="display-control-scrim" data-display-control-close></div><section class="display-control-panel display-control-select-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(sourceLabel(select))}选项"><header><strong>${escapeHtml(sourceLabel(select))}</strong><button type="button" class="display-control-close" data-display-control-close aria-label="关闭">×</button></header><div class="display-control-options" role="listbox">${options.map(option=>`<button type="button" role="option" aria-selected="${option.selected}" data-display-choice="${escapeHtml(option.value)}" ${option.selected?'data-selected="true"':''}><span>${escapeHtml(option.textContent.trim())}</span>${option.selected?'<b aria-hidden="true">✓</b>':'<b aria-hidden="true"></b>'}</button>`).join('')}</div><footer><button type="button" class="display-control-cancel" data-display-control-close>取消</button></footer></section>`;
    root.hidden = false;
    root.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }
  function enhance() {
    // The shared interaction enhancer owns other controls on this page. Limit
    // this richer display-only control to fields explicitly opted into it.
    for (const select of document.querySelectorAll('select[data-display-control]:not([data-display-enhanced])')) {
      if (select.hidden || select.classList.contains('sr-only') || select.getAttribute('aria-hidden') === 'true') continue;
      select.dataset.displayEnhanced = 'true';
      select.classList.add('display-control-source');
      select.setAttribute('aria-hidden', 'true'); select.tabIndex = -1;
      const trigger = document.createElement('button');
      trigger.type = 'button'; trigger.className = 'display-control-trigger'; trigger.dataset.displaySelectTrigger = select.id;
      trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-label', `${sourceLabel(select)}：${selectedLabel(select)}`);
      trigger.innerHTML = `<span>${escapeHtml(selectedLabel(select))}</span><i aria-hidden="true">⌄</i>`;
      select.insertAdjacentElement('afterend', trigger);
    }
    for (const input of document.querySelectorAll('input[type="color"][data-display-control]:not([data-display-enhanced])')) {
      if (input.hidden || input.classList.contains('sr-only') || input.getAttribute('aria-hidden') === 'true') continue;
      input.dataset.displayEnhanced = 'true'; input.classList.add('display-control-source');
      input.setAttribute('aria-hidden', 'true'); input.tabIndex = -1;
      const color = validHex(input.value) || '#007AFF';
      const trigger = document.createElement('button');
      trigger.type = 'button'; trigger.className = 'display-color-trigger'; trigger.dataset.displayColorTrigger = input.id;
      trigger.dataset.colorValue = color; trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-label', `${sourceLabel(input)}：${color}`);
      trigger.innerHTML = `<i class="display-control-color-swatch" style="--display-control-color:${color}" aria-hidden="true"></i><span>选择颜色</span>`;
      input.insertAdjacentElement('afterend', trigger);
    }
  }
  function updateDraft(color) {
    if (!active || active.kind !== 'color') return;
    const hex = validHex(color) || hsvToHex(active.draft), current = root.querySelector('[data-display-current]'), text = root.querySelector('[data-display-color-text]'), saturation = root.querySelector('[data-display-saturation]');
    if (current) current.textContent = hex;
    if (text) { text.value = hex; text.setCustomValidity(''); }
    if (saturation) { saturation.style.setProperty('--display-color-hue', `hsl(${active.draft.h} 100% 50%)`); saturation.style.setProperty('--display-color-saturation', `${active.draft.s*100}%`); saturation.style.setProperty('--display-color-value', `${(1-active.draft.v)*100}%`); saturation.setAttribute('aria-valuetext', `饱和度 ${Math.round(active.draft.s*100)}%，亮度 ${Math.round(active.draft.v*100)}%`); }
    const hue = root.querySelector('[data-display-hue]'); if (hue) hue.value = String(Math.round(active.draft.h));
    const output = root.querySelector('[data-display-hue-value]'); if (output) output.textContent = `${Math.round(active.draft.h)}°`;
    root.querySelectorAll('[data-display-swatch]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.displaySwatch.toUpperCase()===hex.toUpperCase())));
  }
  function setColorFromPoint(event) {
    const saturation = root.querySelector('[data-display-saturation]'), rect = saturation?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    active.draft.s = Math.max(0, Math.min(1, (event.clientX-rect.left)/rect.width));
    active.draft.v = 1-Math.max(0, Math.min(1, (event.clientY-rect.top)/rect.height));
    updateDraft();
  }
  root.addEventListener('click', event => {
    if (event.target.closest('[data-display-control-close]')) { close(); return; }
    const selectTrigger = event.target.closest('[data-display-select-trigger]');
    if (selectTrigger) { const select = document.getElementById(selectTrigger.dataset.displaySelectTrigger); if (select) openSelect(select, selectTrigger); return; }
    const colorTrigger = event.target.closest('[data-display-color-trigger]');
    if (colorTrigger) { const input = document.getElementById(colorTrigger.dataset.displayColorTrigger); if (input) openColor(input, colorTrigger); return; }
    const option = event.target.closest('[data-display-choice]');
    if (option && active?.kind === 'select') { const select = active.input; select.value = option.dataset.displayChoice; select.dispatchEvent(new Event('input',{bubbles:true})); select.dispatchEvent(new Event('change',{bubbles:true})); const trigger=active.trigger;trigger.querySelector('span').textContent=selectedLabel(select);trigger.setAttribute('aria-label',`${sourceLabel(select)}：${selectedLabel(select)}`);close();return; }
    const swatch = event.target.closest('[data-display-swatch]');
    if (swatch && active?.kind === 'color') { Object.assign(active.draft,hexToHsv(swatch.dataset.displaySwatch)); updateDraft(swatch.dataset.displaySwatch); return; }
    if (event.target.closest('[data-display-color-apply]') && active?.kind === 'color') {
      const text=root.querySelector('[data-display-color-text]'), value=normalizeColor(text?.value);
      if (!value) { text?.setCustomValidity('请输入 #RRGGBB 或 rgb(R, G, B)。'); text?.reportValidity(); return; }
      const input=active.input, trigger=active.trigger; input.value=value; input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true}));
      trigger.querySelector('.display-control-color-swatch')?.style.setProperty('--display-control-color',value); trigger.dataset.colorValue=value; trigger.setAttribute('aria-label',`${sourceLabel(input)}：${value}`); close();
    }
  });
  root.addEventListener('input', event => {
    if (event.target.matches('[data-display-hue]') && active?.kind === 'color') { active.draft.h=Number(event.target.value); updateDraft(); return; }
    if (event.target.matches('[data-display-color-text]') && active?.kind === 'color') { const value=normalizeColor(event.target.value);if(value){Object.assign(active.draft,hexToHsv(value));updateDraft(value);}else event.target.setCustomValidity(''); }
  });
  root.addEventListener('pointerdown', event => { if (event.target.closest('[data-display-saturation]')) { event.preventDefault(); root.dataset.activePointer=String(event.pointerId); root.querySelector('[data-display-saturation]')?.setPointerCapture?.(event.pointerId); setColorFromPoint(event); } });
  root.addEventListener('pointermove', event => { if (root.dataset.activePointer===String(event.pointerId)) setColorFromPoint(event); });
  root.addEventListener('pointerup', event => { if (root.dataset.activePointer===String(event.pointerId)) delete root.dataset.activePointer; });
  root.addEventListener('pointercancel', () => delete root.dataset.activePointer);
  document.addEventListener('click', event => {
    const selectTrigger = event.target.closest('[data-display-select-trigger]');
    if (selectTrigger) { event.preventDefault(); event.stopImmediatePropagation(); const select=document.getElementById(selectTrigger.dataset.displaySelectTrigger);if(select)openSelect(select,selectTrigger);return; }
    const colorTrigger = event.target.closest('[data-display-color-trigger]');
    if (colorTrigger) { event.preventDefault(); event.stopImmediatePropagation(); const input=document.getElementById(colorTrigger.dataset.displayColorTrigger);if(input)openColor(input,colorTrigger); }
  }, true);
  document.addEventListener('change', event => {
    const source=event.target;
    if(source.matches('select[data-display-enhanced]')) { const trigger=source.nextElementSibling;if(trigger?.matches('[data-display-select-trigger]')){trigger.querySelector('span').textContent=selectedLabel(source);trigger.setAttribute('aria-label',`${sourceLabel(source)}：${selectedLabel(source)}`);} }
    if(source.matches('input[type="color"][data-display-enhanced]'))syncTrigger(source);
  }, true);
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    const saturation=root.querySelector('[data-display-saturation]');
    if(event.target===saturation&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();const step=event.shiftKey ? .1 : .03;if(event.key==='ArrowLeft')active.draft.s=Math.max(0,active.draft.s-step);if(event.key==='ArrowRight')active.draft.s=Math.min(1,active.draft.s+step);if(event.key==='ArrowUp')active.draft.v=Math.min(1,active.draft.v+step);if(event.key==='ArrowDown')active.draft.v=Math.max(0,active.draft.v-step);updateDraft();}
  });
  enhance();
  window.ClassNoteDisplayControls = Object.freeze({ enhance });
})();
