import { icon } from './icons.js';
import { readStored } from './state.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const attr = esc;
export const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value.includes?.('T') ? value : `${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? esc(value) : new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
};
export const formatTime = value => value ? new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '—';
export const shortText = (value, max = 130) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max)}…` : text; };

export function button(label, action, variant = '', iconName = '', extra = '') {
  return `<button type="button" class="button ${variant ? `button--${variant}` : ''}" data-action="${attr(action)}"${extra ? ` ${extra}` : ''}>${iconName ? icon(iconName) : ''}<span>${esc(label)}</span></button>`;
}
export function iconButton(label, action, iconName) {
  return `<button type="button" class="icon-button" data-action="${attr(action)}" aria-label="${attr(label)}" title="${attr(label)}">${icon(iconName)}</button>`;
}
export function pageHeading(title, subtitle = '', actions = '') {
  return `<div class="page-heading"><div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><div class="heading-actions">${actions}</div></div>`;
}
export function section(title, inner, action = '', description = '') {
  return `<section class="section"><div class="section-heading"><div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>${action}</div>${inner}</section>`;
}
export function collapsibleSection(title, summary, inner, { key, iconName = 'settings', open = false } = {}) {
  const storageName = `section.${String(key || title).replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 100)}`;
  const storedOpen = readStored(storageName, null);
  const isOpen = typeof storedOpen === 'boolean' ? storedOpen : open;
  return `<details class="collapsible-section" data-collapsible-key="${attr(storageName)}" ${isOpen ? 'open' : ''}>
    <summary class="collapsible-section__summary"><span class="collapsible-section__icon">${icon(iconName)}</span><span class="collapsible-section__labels"><strong>${esc(title)}</strong><small>${esc(summary || '')}</small></span><span class="collapsible-section__chevron">${icon('chevron')}</span></summary>
    <div class="collapsible-section__body"><div>${inner}</div></div>
  </details>`;
}
export function settingsRow(title, detail, control, iconName = '') {
  return `<div class="settings-row">${iconName ? `<span class="settings-row__icon">${icon(iconName)}</span>` : ''}<div class="settings-row__label"><strong>${esc(title)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</div><div class="settings-row__control">${control}</div></div>`;
}
export function chip(label, kind = '') { return `<span class="chip ${kind ? `chip--${attr(kind)}` : ''}">${esc(label)}</span>`; }
export function emptyState(title, detail = '', action = '') {
  return `<div class="empty-state"><strong>${esc(title)}</strong>${detail ? `<span>${esc(detail)}</span>` : ''}${action ? `<div class="form-actions">${action}</div>` : ''}</div>`;
}
export function errorState(message, retryAction = '') {
  return `<div class="error-state"><strong>暂时无法加载</strong><span>${esc(message)}</span>${retryAction ? `<div class="form-actions"><button class="button button--quiet" data-action="${attr(retryAction)}">${icon('refresh')}<span>重试</span></button></div>` : ''}</div>`;
}
export function loadingState() { return `<div class="loading-state" role="status" aria-live="polite"><div class="skeleton" style="width:44%;margin:0 auto 12px"></div><div class="skeleton" style="width:72%;margin:0 auto"></div><span class="sr-only">正在加载</span></div>`; }
export function listRow({ title, detail = '', meta = '', actions = '', id = '', iconName = '' }) {
  return `<article class="list-row" ${id ? `data-row-id="${attr(id)}"` : ''}><div class="list-row__body">${iconName ? `<span class="row-icon">${icon(iconName)}</span>` : ''}<h3 class="list-row__title">${esc(title)}</h3>${detail ? `<div class="list-row__detail">${esc(detail)}</div>` : ''}${meta ? `<div class="list-row__meta">${meta}</div>` : ''}</div><div class="list-row__actions">${actions}</div></article>`;
}

let toastQueue = [];
let toastActive = false;
export function toast(message, kind = 'success', duration = 2800) {
  toastQueue.push({ message: String(message), kind, duration });
  if (!toastActive) showNextToast();
}
function showNextToast() {
  const root = $('#toast-root');
  const item = toastQueue.shift();
  if (!root || !item) { toastActive = false; return; }
  toastActive = true;
  const node = document.createElement('div');
  node.className = 'toast'; node.dataset.kind = item.kind; node.setAttribute('role', item.kind === 'error' ? 'alert' : 'status'); node.textContent = item.message;
  root.replaceChildren(node);
  window.setTimeout(() => { node.style.opacity = '0'; node.style.transform = 'translateY(-4px)'; window.setTimeout(() => { node.remove(); toastActive = false; showNextToast(); }, 180); }, item.duration);
}

let activeModal = null;
export function closeModal(result = null) {
  if (!activeModal) return;
  const { node, resolve, previousFocus, scroll, previousAriaHidden } = activeModal;
  activeModal = null;
  node.classList.add('is-closing');
  window.setTimeout(() => node.remove(), 150);
  const content = $('#content-scroll');
  if (content) {
    content.style.overflow = '';
    content.removeAttribute('aria-hidden');
    if (Number.isFinite(scroll)) content.scrollTop = scroll;
  }
  document.documentElement.classList.remove('has-modal');
  if (previousAriaHidden !== null) $('#app-shell')?.setAttribute('aria-hidden', previousAriaHidden);
  else $('#app-shell')?.removeAttribute('aria-hidden');
  previousFocus?.focus?.({ preventScroll: true });
  resolve?.(result);
}
export function openModal({ title, body, actions = '', wide = false, onSubmit = null, label = '对话框' }) {
  closeModal(null);
  const root = $('#layer-root');
  const previousFocus = document.activeElement;
  const content = $('#content-scroll');
  const scroll = content?.scrollTop || 0;
  const previousAriaHidden = $('#app-shell')?.getAttribute('aria-hidden') ?? null;
  const node = document.createElement('div');
  node.className = 'modal-backdrop'; node.setAttribute('role', 'presentation');
  node.innerHTML = `<section class="modal-panel ${wide ? 'modal-panel--wide' : ''}" role="dialog" aria-modal="true" aria-label="${attr(label || title)}"><header class="modal-panel__head"><h2>${esc(title)}</h2><button class="icon-button" type="button" data-modal-close aria-label="关闭">${icon('close')}</button></header><form class="modal-panel__body" id="cn-modal-form">${body}<div class="modal-error" role="alert" hidden></div><footer class="modal-panel__foot">${actions || `<button type="button" class="button" data-modal-close>完成</button>`}</footer></form></section>`;
  root.replaceChildren(node);
  window.ClassNoteControlKit?.enhance(node);
  document.documentElement.classList.add('has-modal');
  if (content) { content.style.overflow = 'hidden'; content.setAttribute('aria-hidden','true'); }
  $('#app-shell')?.setAttribute('aria-hidden','true');
  const form = $('#cn-modal-form', node);
  node.addEventListener('click', event => {
    if (event.target === node || event.target.closest('[data-modal-close]')) { event.preventDefault(); closeModal(null); }
  });
  node.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeModal(null); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...node.querySelectorAll('button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')].filter(item=>item.offsetParent!==null&&!item.closest('[hidden],[aria-hidden="true"]')&&!item.classList.contains('cn-select-source')&&item.tabIndex>=0);
    if (!focusable.length) { event.preventDefault(); return; }
    const first=focusable[0],last=focusable.at(-1);
    if (event.shiftKey && document.activeElement===first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement===last) { event.preventDefault(); first.focus(); }
  });
  if (onSubmit) form.addEventListener('submit', async event => {
    event.preventDefault();
    const error=$('.modal-error',form);if(error){error.hidden=true;error.textContent='';}
    const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try { await onSubmit(new FormData(form), form); }
    catch (cause) { if(error){error.hidden=false;error.textContent=cause?.message||'操作未完成，请重试。';} }
    finally { if(submit?.isConnected)submit.disabled=false; }
  });
  const firstInput = $('input:not([type="hidden"]):not(.cn-select-source):not([aria-hidden="true"]),select:not(.cn-select-source):not([aria-hidden="true"]),textarea:not([aria-hidden="true"]),button:not([aria-hidden="true"])', form);
  window.requestAnimationFrame(() => firstInput?.focus?.({ preventScroll: true }));
  return new Promise(resolve => { activeModal = { node, resolve, previousFocus, scroll, previousAriaHidden }; });
}
export async function confirmAction(title, message, confirmLabel = '确认') {
  const result = await openModal({ title, body: `<p class="prewrap">${esc(message)}</p>`, actions: `<button type="button" class="button" data-modal-close>取消</button><button type="submit" class="button button--danger" data-confirm>${esc(confirmLabel)}</button>`, onSubmit: () => closeModal(true), label: title });
  return result === true;
}

export function field(label, name, value = '', options = {}) {
  const { type = 'text', placeholder = '', required = false, full = false, rows = 4, min = '', max = '', step = '', valueType = 'value', dateRangePart = '' } = options;
  if (type === 'hidden') return `<input name="${attr(name)}" type="hidden" value="${attr(value)}">`;
  if (type === 'textarea') return `<label class="field ${full ? 'field--full' : ''}"><span>${esc(label)}</span><textarea name="${attr(name)}" rows="${rows}" placeholder="${attr(placeholder)}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
  if (type === 'select') {
    const choices = options.choices || [];
    const isMulti = options.multiple === true;
    const selectedSet = new Set(Array.isArray(value) ? value.map(String) : [String(value)]);
    return `<label class="field ${full ? 'field--full' : ''}"><span>${esc(label)}</span><select name="${attr(name)}" ${isMulti ? 'multiple' : ''} ${required ? 'required' : ''}>${choices.map(choice => `<option value="${attr(choice.value)}" ${selectedSet.has(String(choice.value)) ? 'selected' : ''}>${esc(choice.label)}</option>`).join('')}</select></label>`;
  }
  if (type === 'checkbox') return `<label class="field field--check ${full ? 'field--full' : ''}"><input name="${attr(name)}" type="checkbox" ${value ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  const constraints = `${min !== '' ? `min="${attr(min)}"` : ''} ${max !== '' ? `max="${attr(max)}"` : ''} ${step !== '' ? `step="${attr(step)}"` : ''}`;
  return `<label class="field ${full ? 'field--full' : ''}"><span>${esc(label)}</span><input name="${attr(name)}" type="${attr(type)}" ${type==='date'&&dateRangePart?`data-date-range="${attr(dateRangePart)}"`:''} ${valueType === 'value' ? `value="${attr(value)}"` : ''} placeholder="${attr(placeholder)}" ${required ? 'required' : ''} ${constraints}></label>`;
}
