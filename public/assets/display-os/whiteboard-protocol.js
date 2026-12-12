const BACKGROUND_MAP = Object.freeze({
  warm: ['cream', null],
  lined: ['lines', null],
  dot: ['dots', null],
  green: ['custom', '#E5EFE3'],
  blue: ['custom', '#E7EFF8'],
  graphite: ['custom', '#242426']
});

function normalizeColor(value, fallback = '#FFFFFF') {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : fallback;
}

function normalizePoint(point) {
  if (!point || typeof point !== 'object') return { x: 0, y: 0, nx: 0, ny: 0 };
  const x = Number.isFinite(Number(point.x)) ? Math.max(0, Math.min(1, Number(point.x))) : 0;
  const y = Number.isFinite(Number(point.y)) ? Math.max(0, Math.min(1, Number(point.y))) : 0;
  const nx = Number.isFinite(Number(point.nx)) ? Math.max(0, Math.min(1, Number(point.nx))) : x;
  const ny = Number.isFinite(Number(point.ny)) ? Math.max(0, Math.min(1, Number(point.ny))) : y;
  const pressure = Number.isFinite(Number(point.pressure)) ? Number(point.pressure) : Number.isFinite(Number(point.p)) ? Number(point.p) : null;
  return { ...point, x, y, nx, ny, ...(pressure === null ? {} : { pressure: Math.max(0, Math.min(1, pressure)) }) };
}

function normalizeStroke(stroke) {
  return { ...stroke, points: Array.isArray(stroke?.points) ? stroke.points.map(normalizePoint) : [] };
}

export function normalizeRemoteWhiteboardPage(page, index = 0) {
  const source = page && typeof page === 'object' ? page : {};
  const background = String(source.background || 'white');
  const mapped = BACKGROUND_MAP[background];
  const supported = new Set(['white', 'gray', 'black', 'grid', 'lines', 'dots', 'graph', 'custom']);
  const mappedBackground = mapped?.[0] || (supported.has(background) ? background : 'white');
  const color = mapped?.[1] || normalizeColor(source.background_color);
  return {
    title: typeof source.name === 'string' && source.name ? source.name : `页面 ${index + 1}`,
    background: mappedBackground,
    backgroundColor: color,
    history: Array.isArray(source.strokes) ? source.strokes.map(normalizeStroke) : [],
    redo: Array.isArray(source.redo) ? source.redo.map(normalizeStroke) : []
  };
}
