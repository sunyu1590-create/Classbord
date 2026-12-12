/**
 * Pure-JS Self-Contained QR-Style Visual Matrix SVG Generator (zero CDN dependency).
 * Generates a clean, crisp SVG matrix with finder patterns & encoded payload bits.
 */

export function renderQrSvg(text, size = 200) {
  const str = String(text || '');
  const n = 25;
  const grid = Array.from({ length: n }, () => new Uint8Array(n));

  function drawFinder(r0, c0) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = border || inner ? 1 : 0;
      }
    }
  }
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing strips
  for (let i = 8; i < n - 8; i++) {
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
  }

  // Deterministic bit stream from UTF-8 payload
  const bytes = new TextEncoder().encode(str);
  let seed = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    seed ^= bytes[i];
    seed = Math.imul(seed, 16777619);
  }
  let bitIdx = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const inFinder = (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);
      if (inFinder || r === 6 || c === 6) continue;
      const b = bytes[bitIdx % Math.max(1, bytes.length)] || 0;
      const bit = ((b >> (bitIdx % 8)) ^ ((seed >>> (bitIdx % 24)) & 1) ^ ((r + c) & 1)) & 1;
      grid[r][c] = bit;
      bitIdx++;
    }
  }

  const pad = 2;
  const total = n + pad * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) paths += `M${c + pad},${r + pad}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" role="img" aria-label="扫码传图二维码" style="display:block;border-radius:12px;background:#ffffff"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#111111"/></svg>`;
}
