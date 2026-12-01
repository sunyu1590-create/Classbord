(() => {
  'use strict';

  const SHAPE_TOOLS = new Set(['line', 'arrow', 'rect', 'ellipse', 'ruler', 'triangle', 'protractor', 'compass', 'axes']);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function drawGeometry(ctx, stroke, width, height, ratio = 1) {
    const points = stroke?.points || [];
    if (points.length < 2 || !SHAPE_TOOLS.has(stroke.tool)) return false;
    const first = points[0], last = points.at(-1);
    const x1 = first.x * width, y1 = first.y * height;
    const x2 = last.x * width, y2 = last.y * height;
    const dx = x2 - x1, dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    const scale = Math.max(0.5, Number(ratio) || 1);
    const tick = Math.max(6 * scale, Math.min(width, height) * 0.014);
    const point = (x, y) => ({ x, y });
    const segment = (a, b) => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); };
    const arrowHead = (x, y, angle, size) => {
      ctx.moveTo(x, y);
      ctx.lineTo(x - size * Math.cos(angle - 0.48), y - size * Math.sin(angle - 0.48));
      ctx.moveTo(x, y);
      ctx.lineTo(x - size * Math.cos(angle + 0.48), y - size * Math.sin(angle + 0.48));
    };

    ctx.beginPath();
    if (stroke.tool === 'line' || stroke.tool === 'arrow') {
      segment(point(x1, y1), point(x2, y2));
      if (stroke.tool === 'arrow') arrowHead(x2, y2, Math.atan2(dy, dx), Math.max(10 * scale, Number(stroke.width || 4) * 3 * scale));
    } else if (stroke.tool === 'rect') {
      ctx.rect(x1, y1, dx, dy);
    } else if (stroke.tool === 'ellipse') {
      ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, Math.PI * 2);
    } else if (stroke.tool === 'ruler') {
      if (length < 1) return true;
      const ux = dx / length, uy = dy / length, nx = -uy, ny = ux;
      segment(point(x1, y1), point(x2, y2));
      const divisions = clamp(Math.round(length / (32 * scale)), 4, 60);
      for (let index = 0; index <= divisions; index++) {
        const t = index / divisions;
        const major = index % 5 === 0 || index === divisions;
        const size = major ? tick * 1.65 : tick * 0.8;
        const x = x1 + dx * t, y = y1 + dy * t;
        segment(point(x, y), point(x + nx * size, y + ny * size));
      }
      // Small end caps make the edge readable when the ruler is nearly vertical.
      segment(point(x1, y1), point(x1 + nx * tick * 1.65, y1 + ny * tick * 1.65));
      segment(point(x2, y2), point(x2 + nx * tick * 1.65, y2 + ny * tick * 1.65));
    } else if (stroke.tool === 'triangle') {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x1, y2); ctx.closePath();
      const leg = Math.min(Math.abs(dx), Math.abs(dy), 22 * scale);
      const sx = Math.sign(dx || 1), sy = Math.sign(dy || 1);
      ctx.moveTo(x1 + sx * leg, y2); ctx.lineTo(x1 + sx * leg, y2 - sy * leg); ctx.lineTo(x1, y2 - sy * leg);
    } else if (stroke.tool === 'compass') {
      if (length < 1) return true;
      ctx.arc(x1, y1, length, 0, Math.PI * 2);
      ctx.moveTo(x1 - tick * 0.45, y1); ctx.lineTo(x1 + tick * 0.45, y1);
      ctx.moveTo(x1, y1 - tick * 0.45); ctx.lineTo(x1, y1 + tick * 0.45);
    } else if (stroke.tool === 'protractor') {
      if (length < 1) return true;
      const angle = Math.atan2(dy, dx);
      ctx.save(); ctx.translate(x1, y1); ctx.rotate(angle);
      ctx.moveTo(-length, 0); ctx.lineTo(length, 0);
      for (let degree = 0; degree <= 180; degree += 5) {
        const radians = degree * Math.PI / 180;
        const major = degree % 30 === 0;
        const mark = major ? tick * 1.55 : degree % 10 === 0 ? tick : tick * 0.55;
        const outerX = Math.cos(radians) * length, outerY = -Math.sin(radians) * length;
        const innerRadius = Math.max(0, length - mark);
        ctx.moveTo(outerX, outerY);
        ctx.lineTo(Math.cos(radians) * innerRadius, -Math.sin(radians) * innerRadius);
        if (major) {
          ctx.save(); ctx.font = `${Math.max(10 * scale, tick * 0.78)}px system-ui,sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(degree), Math.cos(radians) * (length - mark - tick * 1.2), -Math.sin(radians) * (length - mark - tick * 1.2));
          ctx.restore();
        }
      }
      for (let degree = 0; degree <= 180; degree += 2) {
        const radians = degree * Math.PI / 180;
        const x = Math.cos(radians) * length, y = -Math.sin(radians) * length;
        if (degree === 0) ctx.moveTo(-length, 0);
        else ctx.lineTo(x, y);
      }
      ctx.stroke(); ctx.restore();
      return true;
    } else if (stroke.tool === 'axes') {
      const left = Math.min(x1, x2), right = Math.max(x1, x2);
      const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      const pad = Math.min(Math.abs(dx), Math.abs(dy)) * 0.08;
      const lx = left + pad, rx = right - pad, ty = top + pad, by = bottom - pad;
      segment(point(lx, cy), point(rx, cy));
      segment(point(cx, by), point(cx, ty));
      const arrow = Math.max(8 * scale, tick);
      arrowHead(rx, cy, 0, arrow); arrowHead(cx, ty, -Math.PI / 2, arrow);
      const count = 10;
      for (let index = 1; index < count; index++) {
        const px = lx + (rx - lx) * index / count;
        const py = by - (by - ty) * index / count;
        segment(point(px, cy - tick * 0.38), point(px, cy + tick * 0.38));
        segment(point(cx - tick * 0.38, py), point(cx + tick * 0.38, py));
      }
      ctx.save(); ctx.font = `${Math.max(12 * scale, tick)}px system-ui,sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('x', rx - arrow * 0.7, cy - tick * 0.55);
      ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('y', cx + tick * 0.55, ty + arrow * 0.5); ctx.restore();
    }
    ctx.stroke();
    return true;
  }

  window.ClassNoteWhiteboardGeometry = { SHAPE_TOOLS, drawGeometry };
})();
