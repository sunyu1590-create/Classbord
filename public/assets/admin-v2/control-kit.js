import { openModal, closeModal } from './components.js';
import { icon } from './icons.js';
import { attr, esc } from './components.js';

const protectedTime = element => element.matches('input[type="time"],input[type="datetime-local"]') || Boolean(element.closest('[data-time-picker],.time-picker,.datetime-picker'));
const hiddenBusinessField = element => element.hidden || element.type === 'hidden' || element.classList.contains('sr-only') || element.getAttribute('aria-hidden') === 'true' || element.closest('[hidden]');
const controlId = element => {
  if (element.id) return element.id;
  element.id = `cn-control-${crypto.randomUUID?.().replaceAll('-', '') || Math.random().toString(36).slice(2)}`;
  return element.id;
};
const emit = (element, type) => element.dispatchEvent(new Event(type, { bubbles: true }));
const labelFor = element => element.getAttribute('aria-label') || element.closest('label')?.querySelector(':scope > span')?.textContent?.trim() || element.name || '选择';
const selectedLabel = element => [...element.selectedOptions].map(option => option.textContent.trim()).join('、') || '请选择';
const readRecentColors = () => { try { const values=JSON.parse(localStorage.getItem('classnote.admin-v2.recent-colors')||'[]');return Array.isArray(values)?values.filter(value=>/^#[0-9a-f]{6}$/i.test(value)).slice(0,6):[]; } catch { return []; } };
const localDate = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
};
const formatDate = value => {
  if (!value) return '选择日期';
  const date = localDate(value);
  return Number.isNaN(date.getTime()) ? '选择日期' : new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
};

function normalizeColor(value) {
  const color=String(value||'').trim();
  if(/^#[0-9a-f]{6}$/i.test(color))return color.toUpperCase();
  const rgb=/^(?:rgb\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?$/i.exec(color);
  if(!rgb)return '';
  const channels=rgb.slice(1).map(Number);if(channels.some(channel=>channel<0||channel>255))return '';
  return `#${channels.map(channel=>channel.toString(16).padStart(2,'0')).join('')}`.toUpperCase();
}
function hexToHsv(hex) {
  const match=/^#([0-9a-f]{6})$/i.exec(hex);if(!match)return {h:210,s:1,v:1};
  const rgb=[0,2,4].map(index=>parseInt(match[1].slice(index,index+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min;
  let h=0;if(delta){if(max===rgb[0])h=((rgb[1]-rgb[2])/delta)%6;else if(max===rgb[1])h=(rgb[2]-rgb[0])/delta+2;else h=(rgb[0]-rgb[1])/delta+4;h=(h*60+360)%360;}
  return {h,s:max?delta/max:0,v:max};
}
function hsvToHex({h,s,v}) {
  const chroma=v*s,x=chroma*(1-Math.abs((h/60)%2-1)),m=v-chroma;
  const rgb=h<60?[chroma,x,0]:h<120?[x,chroma,0]:h<180?[0,chroma,x]:h<240?[0,x,chroma]:h<300?[x,0,chroma]:[chroma,0,x];
  return `#${rgb.map(value=>Math.round((value+m)*255).toString(16).padStart(2,'0')).join('')}`.toUpperCase();
}

function openStackedPicker(select, triggerButton) {
  return new Promise(resolve => {
    const isMulti = select.multiple === true;
    const allOptions = [...select.options].map((opt, idx) => ({
      idx,
      value: opt.value,
      label: opt.textContent.trim(),
      disabled: opt.disabled,
      selected: opt.selected
    }));
    const draft = new Set(allOptions.filter(o => o.selected).map(o => o.value));
    const backdrop = document.createElement('div');
    backdrop.className = 'cn-picker-backdrop';
    backdrop.setAttribute('role', 'presentation');

    const renderOptions = (query = '') => {
      const q = query.trim().toLowerCase();
      return allOptions
        .filter(o => !q || o.label.toLowerCase().includes(q))
        .map(o => {
          const checked = draft.has(o.value);
          return `<button type="button" class="cn-select-option" data-cn-picker-value="${attr(o.value)}" role="option" aria-selected="${checked}" ${checked ? 'data-selected="true"' : ''} ${o.disabled ? 'disabled' : ''}>${checked ? icon('check') : '<span class="cn-option-check-spacer"></span>'}<span>${esc(o.label)}</span></button>`;
        }).join('') || '<div class="cn-picker-empty">没有匹配选项</div>';
    };

    const showSearch = allOptions.length > 7;
    const multiToolbar = isMulti
      ? `<div class="cn-picker-multi-bar"><span data-cn-picker-count>已选 ${draft.size} 项</span><div><button type="button" class="button button--quiet" data-cn-picker-all>全选当前</button><button type="button" class="button button--quiet" data-cn-picker-clear>清空</button></div></div>`
      : '';
    backdrop.innerHTML = `
      <section class="cn-picker-sheet" role="dialog" aria-modal="true" aria-label="${attr(labelFor(select))}">
        <header class="cn-picker-head">
          <strong>${esc(labelFor(select))}</strong>
          <button type="button" class="icon-button" data-cn-picker-cancel aria-label="关闭">${icon('close')}</button>
        </header>
        ${showSearch ? `<label class="search-field cn-select-search">${icon('search')}<input type="search" data-cn-picker-search placeholder="搜索选项" aria-label="搜索选项"></label>` : ''}
        ${multiToolbar}
        <div class="cn-select-options" role="listbox" ${isMulti ? 'aria-multiselectable="true"' : ''} data-cn-picker-list>${renderOptions()}</div>
        <footer class="cn-picker-foot">
          <button type="button" class="button" data-cn-picker-cancel>取消</button>
          ${isMulti ? '<button type="button" class="button button--primary" data-cn-picker-confirm>确认选择</button>' : ''}
        </footer>
      </section>`;

    let closed = false;
    const close = result => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeydown, true);
      backdrop.remove();
      triggerButton?.focus?.({ preventScroll: true });
      resolve(result);
    };
    const syncList = () => {
      const searchVal = backdrop.querySelector('[data-cn-picker-search]')?.value || '';
      const listEl = backdrop.querySelector('[data-cn-picker-list]');
      if (listEl) listEl.innerHTML = renderOptions(searchVal);
      const countEl = backdrop.querySelector('[data-cn-picker-count]');
      if (countEl) countEl.textContent = `已选 ${draft.size} 项`;
    };
    const onKeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(null);
      }
    };

    backdrop.addEventListener('click', event => {
      if (event.target === backdrop || event.target.closest('[data-cn-picker-cancel]')) {
        event.preventDefault();
        event.stopPropagation();
        close(null);
        return;
      }
      if (event.target.closest('[data-cn-picker-confirm]')) {
        event.preventDefault();
        event.stopPropagation();
        close([...draft]);
        return;
      }
      if (event.target.closest('[data-cn-picker-all]')) {
        event.preventDefault();
        event.stopPropagation();
        const q = (backdrop.querySelector('[data-cn-picker-search]')?.value || '').trim().toLowerCase();
        for (const o of allOptions) {
          if (!o.disabled && (!q || o.label.toLowerCase().includes(q))) draft.add(o.value);
        }
        syncList();
        return;
      }
      if (event.target.closest('[data-cn-picker-clear]')) {
        event.preventDefault();
        event.stopPropagation();
        draft.clear();
        syncList();
        return;
      }
      const optBtn = event.target.closest('[data-cn-picker-value]');
      if (optBtn && !optBtn.disabled) {
        event.preventDefault();
        event.stopPropagation();
        const val = optBtn.dataset.cnPickerValue;
        if (isMulti) {
          if (draft.has(val)) draft.delete(val);
          else draft.add(val);
          syncList();
        } else {
          close([val]);
        }
      }
    });

    backdrop.addEventListener('input', event => {
      if (event.target.matches('[data-cn-picker-search]')) syncList();
    });

    document.addEventListener('keydown', onKeydown, true);
    document.body.appendChild(backdrop);
    (backdrop.querySelector('[data-cn-picker-search]') || backdrop.querySelector('.cn-select-option[data-selected="true"]') || backdrop.querySelector('.cn-select-option'))?.focus?.();
  });
}
function monthMarkup(input, year, month) {
  const id = controlId(input), first = new Date(year, month, 1), days = new Date(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const value = input.value;
  const min = input.min || '', max = input.max || '';
  const rangePart=input.dataset.dateRange||'';
  const peer=rangePart?input.form?.querySelector(`input[type="date"][data-date-range="${rangePart==='start'?'end':'start'}"]`):null;
  const rangeStart=rangePart==='start'?value:rangePart==='end'?peer?.value||'':'';
  const rangeEnd=rangePart==='end'?value:rangePart==='start'?peer?.value||'':'';
  const headings = ['一','二','三','四','五','六','日'].map(day => `<span class="cn-date-weekday">${day}</span>`).join('');
  const blanks = Array.from({ length: offset }, () => '<span class="cn-date-empty" aria-hidden="true"></span>').join('');
  const cells = Array.from({ length: days }, (_, index) => {
    const day = index + 1, date = new Date(year, month, day), key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const disabled = Boolean((min && key < min) || (max && key > max));
    const rangeState=key===rangeStart?'start':key===rangeEnd?'end':rangeStart&&rangeEnd&&key>rangeStart&&key<rangeEnd?'middle':'';
    return `<button type="button" class="cn-date-day" data-cn-date-day="${key}" ${rangeState?`data-range-${rangeState}="true"`:''} ${key === value ? 'aria-pressed="true"' : 'aria-pressed="false"'} ${disabled ? 'disabled' : ''} aria-label="${year}年${month + 1}月${day}日">${date.getDate()}</button>`;
  }).join('');
  const now=new Date(),todayKey=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`,todayDisabled=Boolean((min&&todayKey<min)||(max&&todayKey>max));
  return `<div class="cn-date-picker" data-cn-date-picker="${attr(id)}"><header><button type="button" class="icon-button" data-cn-date-step="-1" aria-label="上个月">${icon('chevronLeft')}</button><strong>${year}年${month + 1}月</strong><button type="button" class="icon-button" data-cn-date-step="1" aria-label="下个月">${icon('chevronRight')}</button></header><div class="cn-date-grid">${headings}${blanks}${cells}</div><footer><button type="button" class="button button--quiet" data-cn-date-today ${todayDisabled?'disabled':''}>今天</button>${value ? '<button type="button" class="button button--quiet" data-cn-date-clear>清除</button>' : ''}</footer></div>`;
}

function syncDateRange(input) {
  const part=input.dataset.dateRange,peer=part&&input.form?.querySelector(`input[type="date"][data-date-range="${part==='start'?'end':'start'}"]`);
  if(!peer)return;
  if(peer.dataset.cnRangeOriginals!=='true'){peer.dataset.cnOriginalMin=peer.min||'';peer.dataset.cnOriginalMax=peer.max||'';peer.dataset.cnRangeOriginals='true';}
  if(input.dataset.cnRangeOriginals!=='true'){input.dataset.cnOriginalMin=input.min||'';input.dataset.cnOriginalMax=input.max||'';input.dataset.cnRangeOriginals='true';}
  if(part==='start')peer.min=[input.value,peer.dataset.cnOriginalMin].filter(Boolean).sort().at(-1)||'';
  else peer.max=[input.value,peer.dataset.cnOriginalMax].filter(Boolean).sort()[0]||'';
  if(part==='start')input.max=input.dataset.cnOriginalMax;
  else input.min=input.dataset.cnOriginalMin;
  const start=part==='start'?input:peer,end=part==='end'?input:peer;
  end.setCustomValidity(start.value&&end.value&&start.value>end.value?'结束日期不能早于起始日期。':'');
}

function openDatePicker(input) {
  let visible = localDate(input.value), year = visible.getFullYear(), month = visible.getMonth();
  const id = controlId(input);
  const show = () => openModal({ title: labelFor(input), body: monthMarkup(input, year, month), actions: `<button type="button" class="button" data-modal-close>取消</button>`, label: '日期选择器' });
  const opened = show();
  const update = value => {
    input.value = value;
    syncDateRange(input);
    emit(input, 'input'); emit(input, 'change');
    closeModal(value);
  };
  const modal = document.querySelector('#layer-root .modal-backdrop');
  modal?.setAttribute('data-cn-date-owner', id);
  modal?.addEventListener('click', event => {
    const day = event.target.closest('[data-cn-date-day]');
    if (day && !day.disabled) { event.preventDefault(); update(day.dataset.cnDateDay); return; }
    if (event.target.closest('[data-cn-date-today]')) { event.preventDefault(); const now = new Date(); update(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`); return; }
    if (event.target.closest('[data-cn-date-clear]')) { event.preventDefault(); update(''); return; }
    const step = event.target.closest('[data-cn-date-step]');
    if (step) {
      event.preventDefault(); const next = new Date(year, month + Number(step.dataset.cnDateStep), 1); year = next.getFullYear(); month = next.getMonth();
      const picker = modal?.querySelector('.cn-date-picker'); if (picker) picker.outerHTML = monthMarkup(input, year, month);
    }
  });
  return opened;
}

const colors = ['#1C1C1E','#4D4D52','#FFFFFF','#007AFF','#30D158','#FF9F0A','#FF453A','#BF5AF2','#64D2FF','#FFD60A','#A2845E','#5E5CE6'];
function openColorPicker(input) {
  const id = controlId(input), current = /^#[0-9a-f]{6}$/i.test(input.value) ? input.value : '#007AFF';
  const draft=hexToHsv(current);
  const recent=readRecentColors();
  const recentRow=recent.length?`<div class="cn-color-recent"><strong>最近使用</strong><div class="cn-color-swatches">${recent.map(color=>`<button type="button" class="cn-color-swatch" style="--cn-swatch:${attr(color)}" data-cn-color-value="${attr(color)}" aria-label="最近使用 ${attr(color)}" aria-pressed="${color.toLowerCase()===current.toLowerCase()}"></button>`).join('')}</div></div>`:'';
  const body = `<div class="cn-color-picker" data-cn-color-owner="${attr(id)}"><div class="cn-color-current" style="--cn-picked-color:${attr(current)}"><span></span><strong>${attr(current.toUpperCase())}</strong></div><div class="cn-color-saturation" data-cn-color-saturation role="slider" tabindex="0" aria-label="颜色饱和度和亮度" aria-valuetext="饱和度 ${Math.round(draft.s*100)}%，亮度 ${Math.round(draft.v*100)}%" style="--cn-color-hue:hsl(${draft.h} 100% 50%);--cn-color-saturation:${draft.s*100}%;--cn-color-value:${(1-draft.v)*100}%"><span aria-hidden="true"></span></div><label class="field cn-color-hue"><span>色相 <output data-cn-color-hue-value>${Math.round(draft.h)}°</output></span><input type="range" min="0" max="360" step="1" value="${Math.round(draft.h)}" data-cn-color-hue aria-label="色相"></label><div class="cn-color-swatches">${colors.map(color => `<button type="button" class="cn-color-swatch" style="--cn-swatch:${color}" data-cn-color-value="${color}" aria-label="${color}" aria-pressed="${color.toLowerCase()===current.toLowerCase()}"></button>`).join('')}</div>${recentRow}<label class="field"><span>HEX 或 RGB 颜色</span><input type="text" value="${attr(current)}" data-cn-color-hex inputmode="text" maxlength="24" placeholder="#007AFF 或 rgb(0, 122, 255)" aria-label="HEX 或 RGB 颜色"></label><small class="helper-text">支持 #RRGGBB、rgb(R, G, B) 或三个 0–255 数值；透明度沿用控件原有配置。</small></div>`;
  const result = openModal({ title: labelFor(input), body, actions: `<button type="button" class="button" data-modal-close>取消</button><button type="button" class="button button--primary" data-cn-color-apply>应用颜色</button>`, label: '颜色选择器' });
  const modal = document.querySelector('#layer-root .modal-backdrop');
  const field=modal?.querySelector('[data-cn-color-hex]'),preview=modal?.querySelector('.cn-color-current'),saturation=modal?.querySelector('[data-cn-color-saturation]'),hueInput=modal?.querySelector('[data-cn-color-hue]'),hueValue=modal?.querySelector('[data-cn-color-hue-value]');
  const renderDraft = (hex=hsvToHex(draft)) => {
    if(field){field.value=hex;field.setCustomValidity('');}
    if(preview){preview.style.setProperty('--cn-picked-color',hex);preview.querySelector('strong').textContent=hex;}
    if(saturation){saturation.style.setProperty('--cn-color-hue',`hsl(${draft.h} 100% 50%)`);saturation.style.setProperty('--cn-color-saturation',`${draft.s*100}%`);saturation.style.setProperty('--cn-color-value',`${(1-draft.v)*100}%`);saturation.setAttribute('aria-valuetext',`饱和度 ${Math.round(draft.s*100)}%，亮度 ${Math.round(draft.v*100)}%`);}
    if(hueInput)hueInput.value=String(Math.round(draft.h));if(hueValue)hueValue.textContent=`${Math.round(draft.h)}°`;
  };
  let activePointer=null;
  const applySaturationPoint = event => {
    if(!saturation)return;const rect=saturation.getBoundingClientRect();if(!rect.width||!rect.height)return;
    draft.s=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));draft.v=1-Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));renderDraft();
  };
  modal?.addEventListener('click', event => {
    const swatch = event.target.closest('[data-cn-color-value]');
    if (swatch) { const hex=swatch.dataset.cnColorValue;Object.assign(draft,hexToHsv(hex));renderDraft(hex);modal.querySelectorAll('[data-cn-color-value]').forEach(item=>item.setAttribute('aria-pressed',String(item===swatch))); }
    if (event.target.closest('[data-cn-color-apply]')) {
      const value=normalizeColor(field?.value);
      if (!value) { field.setCustomValidity('请输入 #RRGGBB、rgb(R, G, B) 或三个 0–255 数值。');field.reportValidity();return; }
      const recent=readRecentColors();localStorage.setItem('classnote.admin-v2.recent-colors',JSON.stringify([value,...recent.filter(color=>String(color).toUpperCase()!==value)].slice(0,6)));
      input.value=value;emit(input,'input');emit(input,'change');closeModal(value);
    }
  });
  modal?.addEventListener('input', event => {
    if(event.target.matches('[data-cn-color-hue]')){draft.h=Number(event.target.value);renderDraft();return;}
    if (!event.target.matches('[data-cn-color-hex]')) return;
    const value=normalizeColor(field.value), valid=Boolean(value);field.setCustomValidity(field.value && !valid ? '请输入 #RRGGBB、rgb(R, G, B) 或三个 0–255 数值。' : '');
    if (valid) {Object.assign(draft,hexToHsv(value));renderDraft(value);}
  });
  modal?.addEventListener('pointerdown',event=>{if(event.target.closest('[data-cn-color-saturation]')){activePointer=event.pointerId;saturation.setPointerCapture?.(event.pointerId);applySaturationPoint(event);event.preventDefault();}});
  modal?.addEventListener('pointermove',event=>{if(activePointer===event.pointerId)applySaturationPoint(event);});
  modal?.addEventListener('pointerup',event=>{if(activePointer===event.pointerId)activePointer=null;});
  modal?.addEventListener('pointercancel',()=>{activePointer=null;});
  modal?.addEventListener('keydown',event=>{if(event.target!==saturation||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const step=event.shiftKey ? .1 : .03;if(event.key==='ArrowLeft')draft.s=Math.max(0,draft.s-step);if(event.key==='ArrowRight')draft.s=Math.min(1,draft.s+step);if(event.key==='ArrowUp')draft.v=Math.min(1,draft.v+step);if(event.key==='ArrowDown')draft.v=Math.max(0,draft.v-step);renderDraft();});
  return result;
}

function enhance(root = document) {
  for (const select of root.querySelectorAll?.('select:not([data-cn-enhanced])') || []) {
    if (hiddenBusinessField(select) || protectedTime(select)) continue;
    select.dataset.cnEnhanced = 'true';
    const id = controlId(select), trigger = document.createElement('button');
    trigger.type = 'button'; trigger.className = 'cn-select-trigger'; trigger.dataset.cnOpenSelect = id;
    trigger.setAttribute('aria-label', labelFor(select)); trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = `<span class="cn-select-trigger__value">${esc(selectedLabel(select))}</span>${icon('chevron')}`;
    select.classList.add('cn-select-source'); select.setAttribute('aria-hidden', 'true'); select.tabIndex = -1;
    select.insertAdjacentElement('afterend', trigger);
  }
  for (const input of root.querySelectorAll?.('input[type="date"]:not([data-cn-enhanced]),input[type="color"]:not([data-cn-enhanced])') || []) {
    if (hiddenBusinessField(input) || protectedTime(input)) continue;
    input.dataset.cnEnhanced = 'true';
    const id = controlId(input), color = input.type === 'color', trigger = document.createElement('button');
    trigger.type = 'button'; trigger.className = color ? 'cn-color-trigger' : 'cn-date-trigger'; trigger.dataset[color ? 'cnOpenColor' : 'cnOpenDate'] = id;
    trigger.setAttribute('aria-label', labelFor(input)); trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.innerHTML = color ? `<span class="cn-color-trigger__swatch" style="--cn-picked-color:${attr(input.value)}"></span><span>${attr(input.value.toUpperCase())}</span>${icon('chevron')}` : `<span>${esc(formatDate(input.value))}</span>${icon('calendar')}`;
    input.classList.add('cn-select-source'); input.setAttribute('aria-hidden','true'); input.tabIndex = -1;
    input.insertAdjacentElement('afterend', trigger);
  }
  for (const input of root.querySelectorAll?.('input[type="number"]:not([data-cn-stepper])') || []) {
    if (hiddenBusinessField(input) || protectedTime(input) || input.closest('[data-no-stepper]')) continue;
    input.dataset.cnStepper = 'true';
    const wrap = document.createElement('span'); wrap.className = 'cn-stepper';
    const decrement = document.createElement('button'), increment = document.createElement('button');
    decrement.type = increment.type = 'button'; decrement.className = increment.className = 'cn-stepper__button';
    decrement.dataset.cnStep = '-1'; increment.dataset.cnStep = '1'; decrement.setAttribute('aria-label','减少'); increment.setAttribute('aria-label','增加');
    decrement.innerHTML = icon('minus'); increment.innerHTML = icon('plus');
    input.insertAdjacentElement('beforebegin', wrap); wrap.append(decrement, input, increment);
  }
  for(const input of root.querySelectorAll?.('input[type="date"][data-date-range]:not([data-cn-range-ready])')||[]){input.dataset.cnRangeReady='true';syncDateRange(input);}
}

export function installControlKit() {
  if (window.ClassNoteControlKit) { enhance(document); return; }
  window.ClassNoteControlKit = Object.freeze({ enhance });
  enhance(document);
  document.addEventListener('click', event => {
    const selectButton = event.target.closest('[data-cn-open-select]');
    if (selectButton) {
      event.preventDefault(); event.stopImmediatePropagation();
      const select = document.getElementById(selectButton.dataset.cnOpenSelect); if (!select) return;
      openStackedPicker(select, selectButton).then(values => {
        if (!Array.isArray(values)) return;
        const chosen = new Set(values.map(String));
        for (const opt of select.options) {
          if (select.multiple) opt.selected = chosen.has(String(opt.value));
          else if (chosen.has(String(opt.value))) { select.value = opt.value; break; }
        }
        const proxy = select.nextElementSibling?.matches('.cn-select-trigger') ? select.nextElementSibling : null;
        const label = proxy?.querySelector('.cn-select-trigger__value');
        if (label) label.textContent = selectedLabel(select);
        emit(select, 'input');
        emit(select, 'change');
      });
      return;
    }
    const optionButton = event.target.closest('[data-cn-choice-index]');
    if (optionButton) {
      const list = optionButton.closest('[data-cn-choice-control]'), select = document.getElementById(list?.dataset.cnChoiceControl); if (!select) return;
      event.preventDefault(); event.stopImmediatePropagation(); closeModal(String(optionButton.dataset.cnChoiceIndex)); return;
    }
    const dateButton = event.target.closest('[data-cn-open-date]');
    if (dateButton) { event.preventDefault(); event.stopImmediatePropagation(); const input=document.getElementById(dateButton.dataset.cnOpenDate);if(input)openDatePicker(input).then(value=>{if(value==null)return;const trigger=input.nextElementSibling;if(trigger?.matches('.cn-date-trigger'))trigger.querySelector('span').textContent=formatDate(input.value);});return; }
    const colorButton = event.target.closest('[data-cn-open-color]');
    if (colorButton) { event.preventDefault(); event.stopImmediatePropagation(); const input=document.getElementById(colorButton.dataset.cnOpenColor);if(input)openColorPicker(input).then(value=>{if(value==null)return;const trigger=input.nextElementSibling;if(trigger?.matches('.cn-color-trigger')){trigger.querySelector('.cn-color-trigger__swatch').style.setProperty('--cn-picked-color',input.value);trigger.querySelector('span:nth-child(2)').textContent=input.value.toUpperCase();}});return; }
    const step = event.target.closest('[data-cn-step]');
    if (step) { event.preventDefault(); event.stopImmediatePropagation();const input=step.parentElement.querySelector('input[type="number"]');if(!input||input.disabled)return;const stepValue=Number(input.step)||1,min=input.min===''?-Infinity:Number(input.min),max=input.max===''?Infinity:Number(input.max),current=Number(input.value||0),precision=(String(stepValue).split('.')[1]||'').length;input.value=String(Math.max(min,Math.min(max,Number((current+Number(step.dataset.cnStep)*stepValue).toFixed(precision)))));emit(input,'input');emit(input,'change');input.focus({preventScroll:true}); }
  }, true);
  document.addEventListener('input', event => {
    const input=event.target;
    if(input.matches('[data-cn-choice-search]')){const query=input.value.trim().toLocaleLowerCase();document.querySelectorAll('.cn-select-option').forEach(option=>{option.hidden=!option.textContent.toLocaleLowerCase().includes(query);});}
  }, true);
  document.addEventListener('change',event=>{
    const source=event.target;
    if(source.matches('select.cn-select-source')){const label=source.nextElementSibling?.querySelector('.cn-select-trigger__value');if(label)label.textContent=selectedLabel(source);}
    if(source.matches('input.cn-select-source[type="date"]')){const label=source.nextElementSibling?.querySelector('span');if(label)label.textContent=formatDate(source.value);}
    if(source.matches('input.cn-select-source[type="color"]')){const trigger=source.nextElementSibling;if(trigger){trigger.querySelector('.cn-color-trigger__swatch')?.style.setProperty('--cn-picked-color',source.value);const label=trigger.querySelector('span:nth-child(2)');if(label)label.textContent=source.value.toUpperCase();}}
  },true);
  document.addEventListener('invalid', event => {
    const input=event.target;
    if(input.matches('select.cn-select-source,input.cn-select-source')){event.preventDefault();input.nextElementSibling?.focus?.({preventScroll:true});}
  }, true);
}

export { enhance as enhanceControls, openColorPicker };
