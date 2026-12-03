import { lucidePaths } from './lucide-icons.generated.js';

const warned = new Set();

function escapeAttribute(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function Icon(name, { className = '', size = 20, label = '' } = {}) {
  let body = lucidePaths[name];
  if (!body) {
    if (!warned.has(name)) {
      warned.add(name);
      console.warn(`[ClassNote Icon] Unknown local icon (missing Lucide asset): ${name}`);
    }
    body = lucidePaths.file;
  }
  const safeSize = Math.max(12, Math.min(48, Number(size) || 20));
  const accessible = label ? `role="img" aria-label="${escapeAttribute(label)}"` : 'aria-hidden="true"';
  return `<svg class="cn-icon${className ? ` ${escapeAttribute(className)}` : ''}" width="${safeSize}" height="${safeSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ${accessible} focusable="false">${body}</svg>`;
}

export function icon(name, className = '') {
  return Icon(name, { className });
}

export const availableIcons = Object.freeze(Object.keys(lucidePaths));
