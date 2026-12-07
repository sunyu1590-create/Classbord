/**
 * Display OS Professional Teaching Whiteboard Extensions
 * - Safe recursive-descent math expression evaluator (NO eval / NO new Function)
 * - Function curve sampler with discontinuity detection
 * - Interactive teaching ruler / set square / protractor / compass geometry helpers
 * - Multi-page PDF print export helper
 */

const CONSTANTS = Object.freeze({
  pi: Math.PI,
  e: Math.E,
});

const FUNCTIONS = Object.freeze({
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: (v) => Math.log10(v),
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
});

export function tokenizeMathExpression(raw) {
  const input = String(raw || '').trim().replace(/\s+/g, '');
  if (!input) throw new Error('请输入函数表达式，例如 sin(x) 或 x^2 - 2x');
  if (input.length > 160) throw new Error('函数表达式过长（最多 160 个字符）');

  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dots = 0;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        if (input[i] === '.') dots += 1;
        if (dots > 1) throw new Error('数字格式不正确');
        i += 1;
      }
      const num = Number(input.slice(start, i));
      if (!Number.isFinite(num)) throw new Error('数字超出范围');
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let start = i;
      while (i < input.length && /[a-zA-Z]/.test(input[i])) i += 1;
      const ident = input.slice(start, i).toLowerCase();
      if (ident === 'x') {
        tokens.push({ type: 'var', value: 'x' });
      } else if (Object.hasOwn(CONSTANTS, ident)) {
        tokens.push({ type: 'num', value: CONSTANTS[ident] });
      } else if (Object.hasOwn(FUNCTIONS, ident)) {
        tokens.push({ type: 'fn', value: ident });
      } else {
        throw new Error(`不支持的标识符：${ident}`);
      }
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: ch === '(' ? 'lparen' : ch === ')' ? 'rparen' : 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`不支持的字符：${ch}`);
  }

  // Insert implicit multiplication: 2x, 2sin(x), (x+1)(x-1), x(x+1), pi*x
  const normalized = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const cur = tokens[idx];
    const prev = normalized[normalized.length - 1];
    if (prev) {
      const prevIsValue = prev.type === 'num' || prev.type === 'var' || prev.type === 'rparen';
      const curStartsFactor = cur.type === 'var' || cur.type === 'fn' || cur.type === 'lparen' || cur.type === 'num';
      if (prevIsValue && curStartsFactor) {
        normalized.push({ type: 'op', value: '*' });
      }
    }
    normalized.push(cur);
  }
  return normalized;
}

/**
 * Compiles a safe math expression into a pure evaluator function `(x) => number`.
 * Grammar:
 *   expr   := term (('+' | '-') term)*
 *   term   := unary (('*' | '/') unary)*
 *   unary  := ('+' | '-') unary | power
 *   power  := primary ('^' unary)?
 *   primary:= num | var | fn '(' expr ')' | '(' expr ')'
 */
export function compileMathExpression(raw) {
  const tokens = tokenizeMathExpression(raw);
  let pos = 0;

  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++] || null;

  function parseExpr() {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      const l = left;
      left = op === '+' ? (x) => l(x) + right(x) : (x) => l(x) - right(x);
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      const l = left;
      left = op === '*' ? (x) => l(x) * right(x) : (x) => l(x) / right(x);
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const operand = parseUnary();
      return op === '-' ? (x) => -operand(x) : operand;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parseUnary();
      return (x) => Math.pow(base(x), exponent(x));
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('表达式不完整');
    if (tok.type === 'num') {
      consume();
      const val = tok.value;
      return () => val;
    }
    if (tok.type === 'var') {
      consume();
      return (x) => x;
    }
    if (tok.type === 'fn') {
      consume();
      if (peek()?.type !== 'lparen') throw new Error(`函数 ${tok.value} 后需要括号`);
      consume();
      const arg = parseExpr();
      if (peek()?.type !== 'rparen') throw new Error(`函数 ${tok.value} 缺少右括号`);
      consume();
      const fn = FUNCTIONS[tok.value];
      return (x) => fn(arg(x));
    }
    if (tok.type === 'lparen') {
      consume();
      const inner = parseExpr();
      if (peek()?.type !== 'rparen') throw new Error('缺少右括号');
      consume();
      return inner;
    }
    throw new Error(`意外符号：${tok.value}`);
  }

  const evaluator = parseExpr();
  if (pos < tokens.length) {
    throw new Error(`无法解析剩余符号：${tokens[pos].value}`);
  }
  return evaluator;
}

/**
 * Samples a math function over [xMin, xMax] and splits into continuous polylines
 * to avoid connecting vertical asymptotes (e.g. tan(x), 1/x).
 */
export function sampleFunctionSegments(expr, { xMin = -10, xMax = 10, yMin = -6, yMax = 6, steps = 240 } = {}) {
  const fn = compileMathExpression(expr);
  const segments = [];
  let current = [];
  const ySpan = Math.max(1, yMax - yMin);
  const jumpThreshold = ySpan * 1.35;

  for (let i = 0; i <= steps; i += 1) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    let y;
    try {
      y = fn(x);
    } catch {
      y = NaN;
    }
    if (!Number.isFinite(y) || y < yMin - ySpan * 0.5 || y > yMax + ySpan * 0.5) {
      if (current.length >= 2) segments.push(current);
      current = [];
      continue;
    }
    if (current.length > 0 && Math.abs(y - current[current.length - 1].y) > jumpThreshold) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
    current.push({ x, y });
  }
  if (current.length >= 2) segments.push(current);
  return segments;
}

/**
 * Interactive Teaching Tools State & Geometry Helpers
 */
export const TEACHING_TOOLS = Object.freeze([
  { id: 'ruler', label: '直尺', width: 420, height: 72 },
  { id: 'set-square', label: '三角板', width: 260, height: 180 },
  { id: 'protractor', label: '量角器', width: 260, height: 150 },
  { id: 'compass', label: '圆规', width: 220, height: 220 },
]);

export function createTeachingToolState(type, canvasWidth = 1280, canvasHeight = 720) {
  const def = TEACHING_TOOLS.find((t) => t.id === type) || TEACHING_TOOLS[0];
  return {
    type: def.id,
    label: def.label,
    x: Math.round(canvasWidth * 0.5),
    y: Math.round(canvasHeight * 0.5),
    width: def.width,
    height: def.height,
    angle: 0, // degrees
    radius: 110, // used by compass
  };
}

/**
 * Projects a pointer point onto a teaching ruler's top edge if within `threshold` px.
 * Returns { snapped: boolean, x, y } in canvas pixel coordinates.
 */
export function snapPointToRulerEdge(point, toolState, threshold = 26) {
  if (!toolState || (toolState.type !== 'ruler' && toolState.type !== 'set-square')) {
    return { snapped: false, x: point.x, y: point.y };
  }
  const rad = (Number(toolState.angle) || 0) * (Math.PI / 180);
  const cos = Math.cos(-rad);
  const sin = Math.sin(-rad);
  const dx = point.x - toolState.x;
  const dy = point.y - toolState.y;
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;

  const halfW = toolState.width / 2;
  const edgeY = -toolState.height / 2;
  if (localX >= -halfW - 12 && localX <= halfW + 12 && Math.abs(localY - edgeY) <= threshold) {
    const clampedX = Math.max(-halfW, Math.min(halfW, localX));
    const revCos = Math.cos(rad);
    const revSin = Math.sin(rad);
    return {
      snapped: true,
      x: toolState.x + clampedX * revCos - edgeY * revSin,
      y: toolState.y + clampedX * revSin + edgeY * revCos,
    };
  }
  return { snapped: false, x: point.x, y: point.y };
}

export function renderTeachingToolSvg(tool) {
  if (!tool) return '';
  if (tool.type === 'ruler') {
    const ticks = [];
    const totalCm = 20;
    const step = tool.width / totalCm;
    for (let i = 0; i <= totalCm * 5; i += 1) {
      const x = (i / 5) * step;
      const isCm = i % 5 === 0;
      const h = isCm ? 18 : 9;
      ticks.push(`<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${h}" stroke="currentColor" stroke-width="${isCm ? 1.5 : 1}"/>`);
      if (isCm && i / 5 > 0 && i / 5 < totalCm) {
        ticks.push(`<text x="${x.toFixed(1)}" y="31" text-anchor="middle" font-size="11" fill="currentColor">${i / 5}</text>`);
      }
    }
    return `<svg viewBox="0 0 ${tool.width} ${tool.height}" width="${tool.width}" height="${tool.height}" aria-hidden="true">
      <rect x="0.5" y="0.5" width="${tool.width - 1}" height="${tool.height - 1}" rx="8" fill="rgba(255,255,255,0.82)" stroke="rgba(23,23,26,0.38)" stroke-width="1.5"/>
      ${ticks.join('')}
      <text x="${tool.width / 2}" y="${tool.height - 14}" text-anchor="middle" font-size="12" font-weight="600" fill="rgba(23,23,26,0.7)">${Math.round(tool.angle)}° · 沿上边缘落笔自动贴边画直线</text>
    </svg>`;
  }
  if (tool.type === 'set-square') {
    const w = tool.width;
    const h = tool.height;
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
      <polygon points="2,${h - 2} ${w - 2},${h - 2} 2,2" fill="rgba(255,255,255,0.78)" stroke="rgba(23,23,26,0.42)" stroke-width="1.6"/>
      <polygon points="26,${h - 24} ${w - 64},${h - 24} 26,56" fill="rgba(255,255,255,0.28)" stroke="rgba(23,23,26,0.25)" stroke-width="1"/>
      <text x="48" y="${h - 32}" font-size="12" font-weight="600" fill="rgba(23,23,26,0.75)">90° · ${Math.round(tool.angle)}°</text>
    </svg>`;
  }
  if (tool.type === 'protractor') {
    const w = tool.width;
    const h = tool.height;
    const cx = w / 2;
    const cy = h - 14;
    const r = Math.min(w / 2 - 8, h - 22);
    const marks = [];
    for (let deg = 0; deg <= 180; deg += 10) {
      const rad = Math.PI + (deg * Math.PI) / 180;
      const inner = deg % 30 === 0 ? r - 18 : r - 10;
      marks.push(`<line x1="${(cx + Math.cos(rad) * inner).toFixed(1)}" y1="${(cy + Math.sin(rad) * inner).toFixed(1)}" x2="${(cx + Math.cos(rad) * r).toFixed(1)}" y2="${(cy + Math.sin(rad) * r).toFixed(1)}" stroke="currentColor" stroke-width="${deg % 30 === 0 ? 1.5 : 1}"/>`);
      if (deg % 30 === 0) {
        const tr = r - 28;
        marks.push(`<text x="${(cx + Math.cos(rad) * tr).toFixed(1)}" y="${(cy + Math.sin(rad) * tr + 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor">${deg}°</text>`);
      }
    }
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
      <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z" fill="rgba(255,255,255,0.8)" stroke="rgba(23,23,26,0.42)" stroke-width="1.6"/>
      ${marks.join('')}
      <circle cx="${cx}" cy="${cy}" r="3.5" fill="#007aff"/>
      <text x="${cx}" y="${cy - 18}" text-anchor="middle" font-size="12" font-weight="600" fill="#007aff">${Math.round(tool.angle)}°</text>
    </svg>`;
  }
  // compass
  const r = Math.max(40, Math.min(260, Number(tool.radius) || 110));
  const size = r * 2 + 24;
  const c = size / 2;
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="${c}" cy="${c}" r="${r}" fill="rgba(0,122,255,0.05)" stroke="#007aff" stroke-width="1.5" stroke-dasharray="6 4"/>
    <line x1="${c}" y1="${c}" x2="${c + r}" y2="${c}" stroke="#007aff" stroke-width="1.5"/>
    <circle cx="${c}" cy="${c}" r="4.5" fill="#007aff"/>
    <text x="${c + r / 2}" y="${c - 8}" text-anchor="middle" font-size="12" font-weight="600" fill="#007aff">r = ${Math.round(r)}px</text>
  </svg>`;
}

/**
 * Generates a print-friendly multi-page PDF HTML view for all whiteboard pages.
 */
export function buildMultiPagePrintHtml(pageDataUrls = [], title = 'ClassNote 白板导出') {
  const safeTitle = String(title || 'ClassNote 白板导出').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const pagesHtml = pageDataUrls
    .map(
      (url, idx) =>
        `<section class="wb-print-page"><header><span>${safeTitle}</span><span>第 ${idx + 1} / ${pageDataUrls.length} 页</span></header><img src="${url}" alt="白板第 ${idx + 1} 页"></section>`
    )
    .join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${safeTitle}</title><style>
    @page { size: landscape; margin: 10mm; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f5f7; color: #17171a; }
    .wb-print-page { page-break-after: always; background: #fff; padding: 12px; margin: 0 auto 16px; max-width: 1120px; box-sizing: border-box; }
    .wb-print-page:last-child { page-break-after: auto; }
    .wb-print-page header { display: flex; justify-content: space-between; font-size: 12px; color: #666; margin-bottom: 8px; }
    .wb-print-page img { width: 100%; height: auto; display: block; border: 1px solid #e5e5ea; border-radius: 6px; }
    @media print { body { background: #fff; } .wb-print-page { margin: 0; padding: 0; } }
  </style></head><body>${pagesHtml}<script>window.addEventListener('load', () => { setTimeout(() => window.print(), 250); });</script></body></html>`;
}
