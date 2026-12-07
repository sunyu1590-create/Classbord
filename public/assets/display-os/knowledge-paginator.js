export const KNOWLEDGE_MODES = Object.freeze([
  { id: 'standard', label: '标准教学展示', description: '单条知识居中大字展示，支持语义分页与翻页' },
  { id: 'board', label: '知识展板', description: '网格展示多条知识要点，点击可进入详情' },
  { id: 'immersive', label: '沉浸式阅读', description: '弱化界面干扰，专注单条知识讲解' }
]);

export function normalizeKnowledgeMode(value) {
  if (value === 'board' || value === 'immersive' || value === 'standard') return value;
  // Migrate legacy reading layouts cleanly
  if (value === 'editorial' || value === 'full' || value === 'dual') return 'standard';
  return 'standard';
}

export function normalizeKnowledgeFontScale(value) {
  if (['compact', 'standard', 'large'].includes(value)) return value;
  return 'standard';
}

/**
 * Splits a list of measured block heights into semantic pages without
 * breaking inside individual blocks, preventing orphan empty trailing pages.
 */
export function paginateBlocks(blockHeights = [], pageHeight = 600, gap = 16) {
  const heights = (Array.isArray(blockHeights) ? blockHeights : []).map(h => Math.max(0, Number(h) || 0));
  const limit = Math.max(120, Number(pageHeight) || 600);
  if (!heights.length) return [{ start: 0, end: 0 }];
  const pages = [];
  let start = 0;
  let used = 0;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i];
    const nextUsed = i === start ? h : used + gap + h;
    if (i > start && nextUsed > limit) {
      pages.push({ start, end: i });
      start = i;
      used = h;
    } else {
      used = nextUsed;
    }
  }
  if (start < heights.length) pages.push({ start, end: heights.length });
  return pages;
}

/**
 * Maps a previous reading progress ratio (0..1) or anchor block index
 * onto a newly computed page list so resize/font-load keeps position.
 */
export function resolvePageForBlock(pages = [], blockIndex = 0) {
  if (!Array.isArray(pages) || !pages.length) return 0;
  const idx = Math.max(0, Number(blockIndex) || 0);
  const found = pages.findIndex(p => idx >= p.start && idx < p.end);
  return found >= 0 ? found : pages.length - 1;
}
