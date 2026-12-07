export const MEDIA_VIEWS = Object.freeze([
  { id: 'single', label: '单媒体', icon: 'image' },
  { id: 'grid', label: '网格', icon: 'layout-grid' },
  { id: 'honeycomb', label: '蜂窝', icon: 'hexagon' },
  { id: 'filmstrip', label: '胶片', icon: 'film' }
]);

export function normalizeMediaView(value) {
  return ['single', 'grid', 'honeycomb', 'filmstrip'].includes(value) ? value : 'single';
}

export function normalizeMediaFit(value) {
  return value === 'cover' ? 'cover' : 'contain';
}

export function normalizeMediaQueue(queue = [], classId = 'default') {
  if (!Array.isArray(queue)) return [];
  return queue.map((item, index) => {
    if (!item || typeof item !== 'object') return null;
    const id = String(item.media_id ?? item.id ?? `media_${index}`);
    const kind = ['image', 'video', 'pdf'].includes(item.kind) ? item.kind : 'unknown';
    const url = String(item.url || '');
    const thumbUrl = String(item.thumbnail_url || item.thumb_url || (kind === 'image' ? url : ''));
    return {
      id,
      media_id: item.media_id ?? item.id ?? index,
      kind,
      url,
      thumbUrl,
      poster: String(item.poster_url || item.poster || ''),
      width: Number(item.width) > 0 ? Number(item.width) : 0,
      height: Number(item.height) > 0 ? Number(item.height) : 0,
      duration: Number(item.duration) > 0 ? Number(item.duration) : 0,
      order: Number.isFinite(Number(item.sort_order ?? item.order)) ? Number(item.sort_order ?? item.order) : index,
      title: String(item.title || item.filename || `媒体 ${index + 1}`),
      filename: String(item.filename || item.title || `media_${index + 1}`),
      classId: String(item.class_id || classId || 'default'),
      start_page: Number(item.start_page) || 1
    };
  }).filter(Boolean);
}

/**
 * Computes fit scale and clamped pan bounds for a media item inside a viewport.
 */
export function computeMediaTransform({
  viewportWidth = 1280,
  viewportHeight = 720,
  naturalWidth = 1280,
  naturalHeight = 720,
  rotation = 0,
  fitMode = 'contain',
  userScale = 1,
  translateX = 0,
  translateY = 0
} = {}) {
  const vw = Math.max(1, Number(viewportWidth) || 1);
  const vh = Math.max(1, Number(viewportHeight) || 1);
  const nw = Math.max(1, Number(naturalWidth) || vw);
  const nh = Math.max(1, Number(naturalHeight) || vh);
  const rot = ((Number(rotation) || 0) % 360 + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  const effW = swapped ? nh : nw;
  const effH = swapped ? nw : nh;

  const fitScale = fitMode === 'cover'
    ? Math.max(vw / effW, vh / effH)
    : Math.min(vw / effW, vh / effH);

  const clampedUserScale = Math.max(0.5, Math.min(4, Number(userScale) || 1));
  const totalScale = fitScale * clampedUserScale;
  const renderedW = effW * totalScale;
  const renderedH = effH * totalScale;
  const maxPanX = Math.max(0, (renderedW - vw) / 2 + Math.min(80, vw * 0.08));
  const maxPanY = Math.max(0, (renderedH - vh) / 2 + Math.min(80, vh * 0.08));

  return {
    fitScale,
    userScale: clampedUserScale,
    totalScale,
    pixelRatioScale: 1 / Math.max(0.01, fitScale),
    renderedW,
    renderedH,
    translateX: Math.max(-maxPanX, Math.min(maxPanX, Number(translateX) || 0)),
    translateY: Math.max(-maxPanY, Math.min(maxPanY, Number(translateY) || 0)),
    rotation: rot
  };
}

/**
 * Generates deterministic spiral axial hex coordinates (q, r) and 2D world
 * positions (x, y) for N items, centering cleanly around (0, 0).
 */
export function buildHoneycombLayout(count = 0, hexRadius = 96, gap = 14) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return [];
  const step = hexRadius * Math.sqrt(3) + gap;
  const coords = [{ q: 0, r: 0 }];
  const dirs = [
    [1, 0], [1, -1], [0, -1],
    [-1, 0], [-1, 1], [0, 1]
  ];
  let ring = 1;
  while (coords.length < n) {
    let q = -ring;
    let r = ring;
    for (let d = 0; d < 6 && coords.length < n; d++) {
      const [dq, dr] = dirs[d];
      for (let s = 0; s < ring && coords.length < n; s++) {
        coords.push({ q, r });
        q += dq;
        r += dr;
      }
    }
    ring++;
  }
  return coords.slice(0, n).map((c, index) => {
    // Pointy-top axial -> pixel
    const x = step * (c.q + c.r / 2);
    const y = step * (Math.sqrt(3) / 2) * c.r;
    return { index, q: c.q, r: c.r, x, y, radius: hexRadius };
  });
}

/**
 * Computes Apple Watch-like spatial focus scale for a hex cell based on
 * distance from the viewport center.
 */
export function honeycombCellScale(screenX, screenY, viewWidth, viewHeight) {
  const dx = screenX - viewWidth / 2;
  const dy = screenY - viewHeight / 2;
  const maxDist = Math.max(120, Math.hypot(viewWidth / 2, viewHeight / 2));
  const norm = Math.min(1, Math.hypot(dx, dy) / maxDist);
  // Center items slightly emphasized (1.06), edge items smoothly taper (0.76)
  return Number((1.06 - norm * 0.3).toFixed(3));
}

/**
 * Zooms a 2D canvas camera around a pointer/gesture anchor in screen space.
 */
export function zoomCanvasAroundPoint({
  offsetX = 0,
  offsetY = 0,
  scale = 1,
  nextScale = 1,
  anchorX = 0,
  anchorY = 0,
  centerX = 0,
  centerY = 0
} = {}) {
  const prev = Math.max(0.35, Math.min(3, Number(scale) || 1));
  const next = Math.max(0.35, Math.min(3, Number(nextScale) || 1));
  const worldX = (anchorX - centerX - offsetX) / prev;
  const worldY = (anchorY - centerY - offsetY) / prev;
  return {
    scale: next,
    offsetX: anchorX - centerX - worldX * next,
    offsetY: anchorY - centerY - worldY * next
  };
}
