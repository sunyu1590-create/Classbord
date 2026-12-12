/* ClassNote Built-in Multi-Format Office/Media Viewer (v7)
 * Zero CDN dependencies: Word (.docx), Excel (.xlsx/.csv), PowerPoint (.pptx), PDF, Image, Video, Text
 * + Transparent Pen Annotation Layer + Split-Screen Multi-Page Geometric Whiteboard
 */
(function () {
  if (window.ClassNoteViewer) return;

  function ic(name, size = 16) {
    return window.ClassNoteIcons ? window.ClassNoteIcons.svg(name, size) : '';
  }

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function badgeMeta(type) {
    switch (type) {
      case 'word': return { label: 'WORD', cls: 'is-word', icon: 'file-text' };
      case 'excel': return { label: 'EXCEL', cls: 'is-excel', icon: 'file-spreadsheet' };
      case 'ppt': return { label: 'PPTX', cls: 'is-ppt', icon: 'presentation' };
      case 'pdf': return { label: 'PDF', cls: 'is-pdf', icon: 'file-text' };
      case 'image': return { label: '图片', cls: 'is-image', icon: 'image' };
      case 'video': return { label: '视频', cls: 'is-video', icon: 'film' };
      default: return { label: '文本', cls: 'is-text', icon: 'file-text' };
    }
  }

  // ---- Pure-JS ZIP Reader + Native deflate-raw ----
  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('当前浏览器不支持原生解压流，请下载文档查看。');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }

  async function unzipOffice(arrayBuffer, filterFn) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
    }
    if (eocdOffset < 0) throw new Error('无效的 Office 压缩包结构');
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = new Map();
    const dec = new TextDecoder('utf-8');
    let ptr = cdOffset;
    const end = cdOffset + cdSize;
    while (ptr < end && ptr + 46 <= bytes.length) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compression = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);
      const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;
      if (filterFn(name)) {
        const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
        const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const slice = bytes.subarray(dataStart, dataStart + compSize);
        if (compression === 0) entries.set(name, slice);
        else if (compression === 8) entries.set(name, await inflateRaw(slice));
      }
    }
    return entries;
  }

  function guessImageMime(path) {
    const p = path.toLowerCase();
    if (p.endsWith('.png')) return 'image/png';
    if (p.endsWith('.gif')) return 'image/gif';
    if (p.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  function localName(el) { return (el && (el.localName || el.nodeName.split(':').pop())) || ''; }
  function findDirectChild(parent, name) {
    for (const child of parent.childNodes) if (child.nodeType === 1 && localName(child) === name) return child;
    return null;
  }
  function getAttr(el, name) {
    if (!el || !el.attributes) return '';
    for (const a of el.attributes) if (a.localName === name || a.name === name || a.name.endsWith(':' + name)) return a.value;
    return '';
  }

  // ---- 1. Word (.docx) Renderer ----
  async function renderDocxToHtml(arrayBuffer) {
    const entries = await unzipOffice(arrayBuffer, n => n === 'word/document.xml' || n === 'word/_rels/document.xml.rels' || n.startsWith('word/media/'));
    const docBytes = entries.get('word/document.xml');
    if (!docBytes) throw new Error('文档中缺少 word/document.xml');
    const dec = new TextDecoder('utf-8');
    const parser = new DOMParser();
    const docXml = parser.parseFromString(dec.decode(docBytes), 'application/xml');

    const relsMap = new Map();
    const relsBytes = entries.get('word/_rels/document.xml.rels');
    if (relsBytes) {
      const relsXml = parser.parseFromString(dec.decode(relsBytes), 'application/xml');
      for (const rel of relsXml.getElementsByTagName('*')) {
        if (localName(rel) === 'Relationship') {
          const id = rel.getAttribute('Id');
          const target = rel.getAttribute('Target') || '';
          if (id && target) {
            const fullPath = target.startsWith('word/') ? target : `word/${target.replace(/^\/+/, '')}`;
            const imgBytes = entries.get(fullPath);
            if (imgBytes) relsMap.set(id, URL.createObjectURL(new Blob([imgBytes], { type: guessImageMime(fullPath) })));
          }
        }
      }
    }

    function renderRun(runEl) {
      const rPr = findDirectChild(runEl, 'rPr');
      const styles = [];
      let bold = false, italic = false, underline = false;
      if (rPr) {
        if (findDirectChild(rPr, 'b')) bold = true;
        if (findDirectChild(rPr, 'i')) italic = true;
        if (findDirectChild(rPr, 'u')) underline = true;
        const colVal = getAttr(findDirectChild(rPr, 'color'), 'val');
        if (colVal && /^[0-9a-fA-F]{6}$/.test(colVal)) styles.push(`color:#${colVal}`);
        const szVal = Number(getAttr(findDirectChild(rPr, 'sz'), 'val'));
        if (szVal >= 14 && szVal <= 120) styles.push(`font-size:${(szVal / 2).toFixed(1)}pt`);
      }
      let out = '';
      for (const child of runEl.childNodes) {
        if (child.nodeType !== 1) continue;
        const ln = localName(child);
        if (ln === 't') out += esc(child.textContent || '');
        else if (ln === 'tab') out += '&emsp;';
        else if (ln === 'br') out += '<br>';
        else if (ln === 'drawing' || ln === 'pict') {
          for (const d of child.getElementsByTagName('*')) {
            if (localName(d) === 'blip') {
              const src = relsMap.get(getAttr(d, 'embed'));
              if (src) out += `<img src="${esc(src)}" alt="文档图片">`;
            }
          }
        }
      }
      if (!out) return '';
      if (bold) out = `<strong>${out}</strong>`;
      if (italic) out = `<em>${out}</em>`;
      if (underline) out = `<u>${out}</u>`;
      if (styles.length) out = `<span style="${styles.join(';')}">${out}</span>`;
      return out;
    }

    function renderParagraph(pEl) {
      const pPr = findDirectChild(pEl, 'pPr');
      let tag = 'p', alignStyle = '', isList = false;
      if (pPr) {
        const styleVal = (getAttr(findDirectChild(pPr, 'pStyle'), 'val') || '').toLowerCase();
        if (styleVal === 'title' || styleVal === 'heading1' || styleVal === '1') tag = 'h1';
        else if (styleVal === 'heading2' || styleVal === 'subtitle' || styleVal === '2') tag = 'h2';
        else if (styleVal === 'heading3' || styleVal === '3') tag = 'h3';
        if (findDirectChild(pPr, 'numPr')) isList = true;
        const jcVal = getAttr(findDirectChild(pPr, 'jc'), 'val');
        if (['center', 'right', 'both', 'justify'].includes(jcVal)) alignStyle = ` style="text-align:${jcVal === 'both' ? 'justify' : jcVal}"`;
      }
      let inner = '';
      for (const child of pEl.childNodes) {
        if (child.nodeType !== 1) continue;
        const ln = localName(child);
        if (ln === 'r') inner += renderRun(child);
        else if (ln === 'hyperlink') {
          let linkText = '';
          for (const hc of child.childNodes) if (hc.nodeType === 1 && localName(hc) === 'r') linkText += renderRun(hc);
          inner += `<span style="color:#0878db;text-decoration:underline">${linkText}</span>`;
        }
      }
      if (!inner.trim()) return '<p>&nbsp;</p>';
      return isList ? `<li>${inner}</li>` : `<${tag}${alignStyle}>${inner}</${tag}>`;
    }

    function renderTable(tblEl) {
      let rowsHtml = '';
      for (const child of tblEl.childNodes) {
        if (child.nodeType !== 1 || localName(child) !== 'tr') continue;
        let cellsHtml = '';
        for (const tc of child.childNodes) {
          if (tc.nodeType !== 1 || localName(tc) !== 'tc') continue;
          let cellInner = '';
          for (const p of tc.childNodes) if (p.nodeType === 1 && localName(p) === 'p') cellInner += renderParagraph(p);
          cellsHtml += `<td>${cellInner || '&nbsp;'}</td>`;
        }
        rowsHtml += `<tr>${cellsHtml}</tr>`;
      }
      return `<table>${rowsHtml}</table>`;
    }

    const bodyEl = Array.from(docXml.getElementsByTagName('*')).find(el => localName(el) === 'body');
    if (!bodyEl) throw new Error('文档结构为空');
    const chunks = [];
    let inList = false;
    for (const child of bodyEl.childNodes) {
      if (child.nodeType !== 1) continue;
      const ln = localName(child);
      if (ln === 'p') {
        const html = renderParagraph(child);
        if (html.startsWith('<li>')) {
          if (!inList) { chunks.push('<ul>'); inList = true; }
          chunks.push(html);
        } else {
          if (inList) { chunks.push('</ul>'); inList = false; }
          chunks.push(html);
        }
      } else if (ln === 'tbl') {
        if (inList) { chunks.push('</ul>'); inList = false; }
        chunks.push(renderTable(child));
      }
    }
    if (inList) chunks.push('</ul>');
    return chunks.join('\n') || '<p>（空白文档）</p>';
  }

  // ---- 2. Excel (.xlsx / .csv) Parser ----
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return [{ name: '工作表 1', rows: rows.filter(r => r.some(c => c !== '')) }];
  }

  async function parseXlsxSheets(arrayBuffer) {
    const entries = await unzipOffice(arrayBuffer, n => n === 'xl/workbook.xml' || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const dec = new TextDecoder('utf-8');
    const parser = new DOMParser();

    const sharedStrings = [];
    const ssBytes = entries.get('xl/sharedStrings.xml');
    if (ssBytes) {
      const ssXml = parser.parseFromString(dec.decode(ssBytes), 'application/xml');
      for (const si of ssXml.getElementsByTagName('*')) {
        if (localName(si) === 'si') {
          let txt = '';
          for (const t of si.getElementsByTagName('*')) if (localName(t) === 't') txt += t.textContent || '';
          sharedStrings.push(txt);
        }
      }
    }

    const sheetNames = [];
    const wbBytes = entries.get('xl/workbook.xml');
    if (wbBytes) {
      const wbXml = parser.parseFromString(dec.decode(wbBytes), 'application/xml');
      for (const sh of wbXml.getElementsByTagName('*')) {
        if (localName(sh) === 'sheet') sheetNames.push(sh.getAttribute('name') || `Sheet ${sheetNames.length + 1}`);
      }
    }

    const sheetKeys = Array.from(entries.keys()).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

    const sheets = [];
    sheetKeys.forEach((key, idx) => {
      const sXml = parser.parseFromString(dec.decode(entries.get(key)), 'application/xml');
      const rows = [];
      for (const rowEl of sXml.getElementsByTagName('*')) {
        if (localName(rowEl) !== 'row') continue;
        const cells = [];
        for (const c of rowEl.childNodes) {
          if (c.nodeType !== 1 || localName(c) !== 'c') continue;
          const t = c.getAttribute('t') || '';
          const vEl = findDirectChild(c, 'v');
          const isEl = findDirectChild(c, 'is');
          let val = '';
          if (t === 's' && vEl) val = sharedStrings[Number(vEl.textContent || 0)] ?? '';
          else if (t === 'inlineStr' && isEl) val = isEl.textContent || '';
          else if (vEl) val = vEl.textContent || '';
          cells.push(val);
        }
        if (cells.length) rows.push(cells);
      }
      sheets.push({ name: sheetNames[idx] || `Sheet ${idx + 1}`, rows });
    });
    return sheets.length ? sheets : [{ name: 'Sheet 1', rows: [] }];
  }

  // ---- 3. PowerPoint (.pptx) Parser ----
  async function parsePptxSlides(arrayBuffer) {
    const entries = await unzipOffice(arrayBuffer, n => /^ppt\/slides\/slide\d+\.xml$/.test(n) || /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(n) || n.startsWith('ppt/media/'));
    const dec = new TextDecoder('utf-8');
    const parser = new DOMParser();
    const slideKeys = Array.from(entries.keys()).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

    return slideKeys.map((key, idx) => {
      const sXml = parser.parseFromString(dec.decode(entries.get(key)), 'application/xml');
      const paragraphs = [];
      for (const p of sXml.getElementsByTagName('*')) {
        if (localName(p) !== 'p') continue;
        let line = '';
        for (const t of p.getElementsByTagName('*')) if (localName(t) === 't') line += t.textContent || '';
        if (line.trim()) paragraphs.push(line.trim());
      }
      const images = [];
      const relKey = key.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
      const relBytes = entries.get(relKey);
      if (relBytes) {
        const rXml = parser.parseFromString(dec.decode(relBytes), 'application/xml');
        for (const rel of rXml.getElementsByTagName('*')) {
          if (localName(rel) === 'Relationship') {
            const target = rel.getAttribute('Target') || '';
            if (target.includes('../media/')) {
              const mPath = `ppt/${target.replace(/^\.\.\//, '')}`;
              const bytes = entries.get(mPath);
              if (bytes) images.push(URL.createObjectURL(new Blob([bytes], { type: guessImageMime(mPath) })));
            }
          }
        }
      }
      return { index: idx + 1, title: paragraphs[0] || `第 ${idx + 1} 页`, body: paragraphs.slice(1), images };
    });
  }

  // ---- 4. Multi-Page Geometric Split Whiteboard ----
  function mountSplitWhiteboard(wbEl, onSaved) {
    const canvas = wbEl.querySelector('.cn-split-wb-canvas');
    const ctx = canvas.getContext('2d');
    const pageLabel = wbEl.querySelector('[data-wb-page-label]');
    let pages = [null];
    let pageIdx = 0;
    let tool = 'pen'; // pen | line | rect | circle | axis | eraser
    let color = '#17171a';
    let drawing = false;
    let startX = 0, startY = 0;
    let snapshotBeforeShape = null;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const saved = canvas.width ? canvas.toDataURL('image/png') : null;
      canvas.width = Math.round(rect.width * (window.devicePixelRatio || 1));
      canvas.height = Math.round(rect.height * (window.devicePixelRatio || 1));
      ctx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rect.width, rect.height);
      if (saved && saved !== 'data:,') {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
        img.src = saved;
      }
    }

    function saveCurrentPage() {
      pages[pageIdx] = canvas.toDataURL('image/png');
    }

    function loadPage(idx) {
      pageIdx = idx;
      if (pageLabel) pageLabel.textContent = `${pageIdx + 1}/${pages.length}`;
      const rect = canvas.parentElement.getBoundingClientRect();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, rect.width, rect.height);
      if (pages[pageIdx]) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
        img.src = pages[pageIdx];
      }
    }

    function getPt(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointerdown', (e) => {
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      const pt = getPt(e);
      startX = pt.x; startY = pt.y;
      if (tool === 'pen' || tool === 'eraser') {
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
      } else {
        snapshotBeforeShape = ctx.getImageData(0, 0, canvas.width, canvas.height);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const pt = getPt(e);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (tool === 'pen' || tool === 'eraser') {
        ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
        ctx.lineWidth = tool === 'eraser' ? 18 : 3;
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else if (snapshotBeforeShape) {
        ctx.putImageData(snapshotBeforeShape, 0, 0);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (tool === 'line') {
          ctx.moveTo(startX, startY); ctx.lineTo(pt.x, pt.y);
        } else if (tool === 'rect') {
          ctx.rect(startX, startY, pt.x - startX, pt.y - startY);
        } else if (tool === 'circle') {
          const r = Math.hypot(pt.x - startX, pt.y - startY);
          ctx.arc(startX, startY, r, 0, Math.PI * 2);
        } else if (tool === 'axis') {
          const cx = (startX + pt.x) / 2, cy = (startY + pt.y) / 2;
          ctx.moveTo(startX, cy); ctx.lineTo(pt.x, cy);
          ctx.moveTo(cx, startY); ctx.lineTo(cx, pt.y);
        }
        ctx.stroke();
      }
    });

    canvas.addEventListener('pointerup', () => {
      if (!drawing) return;
      drawing = false;
      snapshotBeforeShape = null;
      saveCurrentPage();
    });

    wbEl.querySelector('.cn-split-wb-bar')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-wb-act]');
      if (!btn) return;
      const act = btn.dataset.wbAct;
      if (['pen', 'line', 'rect', 'circle', 'axis', 'eraser'].includes(act)) {
        tool = act;
        wbEl.querySelectorAll('[data-wb-tool]').forEach(b => b.classList.toggle('is-active', b.dataset.wbAct === tool));
      } else if (act === 'clear') {
        const rect = canvas.parentElement.getBoundingClientRect();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, rect.width, rect.height);
        saveCurrentPage();
      } else if (act === 'prev-page' && pageIdx > 0) {
        saveCurrentPage(); loadPage(pageIdx - 1);
      } else if (act === 'next-page') {
        saveCurrentPage();
        if (pageIdx + 1 >= pages.length) pages.push(null);
        loadPage(pageIdx + 1);
      } else if (act === 'save') {
        saveCurrentPage();
        btn.disabled = true;
        try {
          const res = await fetch('/api/display/whiteboard/save-snapshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data_url: canvas.toDataURL('image/png'), filename: `分屏板书_第${pageIdx + 1}页.png` })
          });
          if (res.ok && onSaved) onSaved('板书已保存至媒体库与文件传输助手');
        } finally { btn.disabled = false; }
      }
    });

    return { resize };
  }

  // ---- Main Renderer ----
  async function renderInlinePreview(container, item, opts = {}) {
    if (!container) return;
    if (!item) {
      container.innerHTML = `<div class="cn-viewer-shell"><div class="cn-viewer-stage"><div class="cn-viewer-empty">${ic('eye', 28)}<strong>点击左侧任意消息或文件</strong><span>支持图片、Word、Excel、PPTX、PDF、视频与文本即时预览</span></div></div></div>`;
      return;
    }

    const meta = badgeMeta(item.item_type);
    const title = item.title || (item.item_type === 'text' ? '文本消息' : '课堂文件');
    const canZoom = ['image', 'word', 'text'].includes(item.item_type);
    const canAnnotate = ['image', 'word', 'pdf', 'excel', 'ppt', 'text'].includes(item.item_type);

    const btns = [];
    if (canZoom) {
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="zoom-out" title="缩小">${ic('zoom-out', 15)}</button>`);
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="zoom-in" title="放大">${ic('zoom-in', 15)}</button>`);
    }
    if (canAnnotate) {
      btns.push(`<button type="button" class="cn-viewer-btn" data-v-act="toggle-annot" title="透明画笔批注">${ic('pen-tool', 14)}<span>批注</span></button>`);
      btns.push(`<button type="button" class="cn-viewer-btn" data-v-act="toggle-split" title="双栏分屏白板">${ic('columns', 14)}<span>分屏白板</span></button>`);
    }
    if (item.item_type === 'text') {
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="copy-text" title="复制文字">${ic('copy', 15)}</button>`);
    }
    if (opts.onArchive) {
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="archive" title="归档至知识库">${ic('book-open', 15)}</button>`);
    }
    if (opts.onPromote && ['image', 'pdf', 'video'].includes(item.item_type) && !item.promoted_media_id) {
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="promote" title="转存永久媒体库">${ic('bookmark', 15)}</button>`);
    }
    if (item.file_url) {
      btns.push(`<a class="cn-viewer-btn is-icon" href="${esc(item.file_url)}" download="${esc(title)}" title="下载原文件">${ic('download', 15)}</a>`);
    }
    if (opts.onFullscreen) {
      btns.push(`<button type="button" class="cn-viewer-btn is-icon" data-v-act="fullscreen" title="全屏查看">${ic('maximize-2', 15)}</button>`);
    }
    if (opts.onPresent) {
      btns.push(`<button type="button" class="cn-viewer-btn is-primary" data-v-act="present">${ic('cast', 14)}<span>${opts.isPresenting ? '展示中' : '一键投屏'}</span></button>`);
    }
    if (opts.onClosePresent && opts.isPresenting) {
      btns.push(`<button type="button" class="cn-viewer-btn is-danger" data-v-act="close-present">${ic('x', 14)}<span>停止投屏</span></button>`);
    }
    if (opts.onClose) {
      btns.push(`<button type="button" class="cn-viewer-btn is-danger" data-v-act="close">${ic('x', 14)}<span>${esc(opts.closeLabel || '关闭')}</span></button>`);
    }

    const stageClass = ['word', 'excel', 'ppt'].includes(item.item_type) ? 'is-doc'
      : item.item_type === 'pdf' ? 'is-pdf'
      : item.item_type === 'video' ? 'is-video'
      : item.item_type === 'text' ? 'is-text'
      : '';

    container.innerHTML = `
      <div class="cn-viewer-shell">
        <div class="cn-viewer-toolbar">
          <div class="cn-viewer-title-group">
            <span class="cn-viewer-badge ${meta.cls}">${ic(meta.icon, 12)}${meta.label}</span>
            <span class="cn-viewer-title" title="${esc(title)}">${esc(title)}</span>
          </div>
          <div class="cn-viewer-actions">${btns.join('')}</div>
        </div>
        <div class="cn-viewer-body">
          <div class="cn-viewer-stage-wrap">
            <div class="cn-viewer-stage ${stageClass}" data-v-stage></div>
            <div class="cn-annot-layer" data-annot-layer><canvas class="cn-annot-canvas"></canvas></div>
            <div class="cn-annot-bar" data-annot-bar hidden>
              <button type="button" class="cn-color-dot is-active" data-annot-color="#d70015" style="background:#d70015" aria-label="红笔"></button>
              <button type="button" class="cn-color-dot" data-annot-color="#0878db" style="background:#0878db" aria-label="蓝笔"></button>
              <button type="button" class="cn-color-dot" data-annot-color="#248a3d" style="background:#248a3d" aria-label="绿笔"></button>
              <button type="button" class="cn-color-dot" data-annot-color="#17171a" style="background:#17171a" aria-label="黑笔"></button>
              <button type="button" class="cn-ab" data-annot-act="clear">${ic('eraser', 13)}清空</button>
              <button type="button" class="cn-ab" data-annot-act="save">${ic('save', 13)}保存批注</button>
              <button type="button" class="cn-ab" data-annot-act="exit">${ic('x', 13)}退出</button>
            </div>
          </div>
          <aside class="cn-split-wb" data-split-wb hidden>
            <div class="cn-split-wb-bar">
              <div class="cn-split-wb-tools">
                <button type="button" class="cn-viewer-btn is-icon is-active" data-wb-tool data-wb-act="pen" title="自由画笔">${ic('pen-tool', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-tool data-wb-act="line" title="直线">${ic('minus', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-tool data-wb-act="rect" title="矩形">${ic('square', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-tool data-wb-act="circle" title="圆形">${ic('circle', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-tool data-wb-act="axis" title="坐标轴">${ic('plus', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-tool data-wb-act="eraser" title="橡皮擦">${ic('eraser', 14)}</button>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-act="clear" title="清空白板">${ic('trash-2', 14)}</button>
              </div>
              <div class="cn-split-wb-tools">
                <button type="button" class="cn-viewer-btn is-icon" data-wb-act="prev-page" title="上一页">${ic('chevron-left', 14)}</button>
                <span class="cn-ppt-counter" data-wb-page-label>1/1</span>
                <button type="button" class="cn-viewer-btn is-icon" data-wb-act="next-page" title="下一页 / 新建页">${ic('chevron-right', 14)}</button>
                <button type="button" class="cn-viewer-btn is-primary" data-wb-act="save">${ic('save', 14)}<span>保存板书</span></button>
              </div>
            </div>
            <div class="cn-split-wb-stage"><canvas class="cn-split-wb-canvas"></canvas></div>
          </aside>
        </div>
      </div>
    `;

    const stage = container.querySelector('[data-v-stage]');
    const annotLayer = container.querySelector('[data-annot-layer]');
    const annotCanvas = annotLayer.querySelector('.cn-annot-canvas');
    const annotBar = container.querySelector('[data-annot-bar]');
    const splitWbEl = container.querySelector('[data-split-wb]');
    const wbCtrl = mountSplitWhiteboard(splitWbEl, (msg) => { if (opts.onNotify) opts.onNotify(msg); });

    // Transparent Annotation Layer wiring
    let annotActive = false;
    let annotColor = '#d70015';
    let annotDrawing = false;
    const actx = annotCanvas.getContext('2d');
    function resizeAnnot() {
      const r = annotLayer.getBoundingClientRect();
      if (!r.width || !r.height) return;
      annotCanvas.width = Math.round(r.width * (window.devicePixelRatio || 1));
      annotCanvas.height = Math.round(r.height * (window.devicePixelRatio || 1));
      actx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    }
    annotCanvas.addEventListener('pointerdown', (e) => {
      if (!annotActive) return;
      annotDrawing = true;
      annotCanvas.setPointerCapture(e.pointerId);
      const r = annotCanvas.getBoundingClientRect();
      actx.beginPath();
      actx.moveTo(e.clientX - r.left, e.clientY - r.top);
    });
    annotCanvas.addEventListener('pointermove', (e) => {
      if (!annotDrawing) return;
      const r = annotCanvas.getBoundingClientRect();
      actx.strokeStyle = annotColor;
      actx.lineWidth = 3.5;
      actx.lineCap = 'round';
      actx.lineJoin = 'round';
      actx.lineTo(e.clientX - r.left, e.clientY - r.top);
      actx.stroke();
    });
    annotCanvas.addEventListener('pointerup', () => { annotDrawing = false; });

    annotBar.addEventListener('click', async (e) => {
      const colBtn = e.target.closest('[data-annot-color]');
      if (colBtn) {
        annotColor = colBtn.dataset.annotColor;
        annotBar.querySelectorAll('[data-annot-color]').forEach(b => b.classList.toggle('is-active', b === colBtn));
        return;
      }
      const actBtn = e.target.closest('[data-annot-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.annotAct;
      if (act === 'clear') actx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
      else if (act === 'exit') {
        annotActive = false;
        annotLayer.classList.remove('is-active');
        annotBar.hidden = true;
        container.querySelector('[data-v-act="toggle-annot"]')?.classList.remove('is-active');
      } else if (act === 'save') {
        const res = await fetch('/api/display/whiteboard/save-snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data_url: annotCanvas.toDataURL('image/png'), filename: `${title}_批注.png` })
        });
        if (res.ok && opts.onNotify) opts.onNotify('批注图层已保存至传输库');
      }
    });

    let zoom = 1;
    let fontSize = opts.isDisplayPresent ? 30 : 16;

    // Render content by type
    if (item.item_type === 'text') {
      stage.innerHTML = `<div class="cn-viewer-text-paper" style="--cn-viewer-font:${fontSize}px">${linkify(item.text_content || item.title || '')}</div>`;
    } else if (item.item_type === 'image') {
      stage.innerHTML = `<img class="cn-viewer-img" src="${esc(item.file_url)}" alt="${esc(title)}">`;
    } else if (item.item_type === 'pdf') {
      stage.innerHTML = `<iframe class="cn-viewer-pdf-frame" src="${esc(item.file_url)}" title="${esc(title)}"></iframe>`;
    } else if (item.item_type === 'video') {
      stage.innerHTML = `<video class="cn-viewer-video" src="${esc(item.file_url)}" controls playsinline preload="metadata"></video>`;
    } else if (item.item_type === 'word') {
      const isDocx = /\.docx$/i.test(title) || (item.content_type || '').includes('wordprocessingml');
      if (!isDocx) {
        stage.innerHTML = `<div class="cn-viewer-empty"><strong>旧版 Word (.doc) 文档</strong><span>${esc(title)}（${formatBytes(item.bytes)}），请点击上方下载查看。</span></div>`;
      } else {
        stage.innerHTML = `<div class="cn-viewer-empty"><strong>正在解析 Word 文档…</strong></div>`;
        try {
          const buf = await (await fetch(item.file_url)).arrayBuffer();
          stage.innerHTML = `<article class="cn-docx-paper">${await renderDocxToHtml(buf)}</article>`;
        } catch (err) {
          stage.innerHTML = `<div class="cn-viewer-empty"><strong>Word 解析失败</strong><span>${esc(err?.message)}</span></div>`;
        }
      }
    } else if (item.item_type === 'excel') {
      stage.innerHTML = `<div class="cn-viewer-empty"><strong>正在解析表格…</strong></div>`;
      try {
        const res = await fetch(item.file_url);
        const isCsv = /\.csv$/i.test(title) || (item.content_type || '').includes('csv');
        const sheets = isCsv ? parseCsv(await res.text()) : await parseXlsxSheets(await res.arrayBuffer());
        let activeSheet = 0;
        const drawSheet = () => {
          const sh = sheets[activeSheet] || { name: 'Sheet 1', rows: [] };
          const head = sh.rows[0] || [];
          const bodyRows = sh.rows.slice(1);
          stage.innerHTML = `
            <div class="cn-excel-wrap">
              <div class="cn-excel-tabs">${sheets.map((s, i) => `<button type="button" class="cn-excel-tab ${i === activeSheet ? 'is-active' : ''}" data-sheet-idx="${i}">${esc(s.name)}</button>`).join('')}</div>
              <div class="cn-excel-scroll">
                <table class="cn-excel-table">
                  ${head.length ? `<thead><tr>${head.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''}
                  <tbody>${bodyRows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
                </table>
              </div>
            </div>`;
          stage.querySelector('.cn-excel-tabs')?.addEventListener('click', (ev) => {
            const tab = ev.target.closest('[data-sheet-idx]');
            if (tab) { activeSheet = Number(tab.dataset.sheetIdx); drawSheet(); }
          });
        };
        drawSheet();
      } catch (err) {
        stage.innerHTML = `<div class="cn-viewer-empty"><strong>表格解析失败</strong><span>${esc(err?.message)}</span></div>`;
      }
    } else if (item.item_type === 'ppt') {
      stage.innerHTML = `<div class="cn-viewer-empty"><strong>正在解析演示文稿…</strong></div>`;
      try {
        const slides = await parsePptxSlides(await (await fetch(item.file_url)).arrayBuffer());
        let idx = 0;
        const drawSlide = () => {
          const s = slides[idx] || { index: 1, title: '空白幻灯片', body: [], images: [] };
          stage.innerHTML = `
            <div class="cn-ppt-wrap">
              <article class="cn-ppt-slide">
                <h2>${esc(s.title)}</h2>
                ${s.body.map(line => `<p>${esc(line)}</p>`).join('')}
                ${s.images.map(src => `<img src="${esc(src)}" alt="幻灯片插图">`).join('')}
              </article>
              <div class="cn-ppt-nav">
                <button type="button" class="cn-viewer-btn" data-ppt-step="-1" ${idx === 0 ? 'disabled' : ''}>${ic('chevron-left', 15)}<span>上一页</span></button>
                <span class="cn-ppt-counter">${idx + 1} / ${slides.length || 1}</span>
                <button type="button" class="cn-viewer-btn" data-ppt-step="1" ${idx >= slides.length - 1 ? 'disabled' : ''}><span>下一页</span>${ic('chevron-right', 15)}</button>
              </div>
            </div>`;
          stage.querySelector('.cn-ppt-nav')?.addEventListener('click', (ev) => {
            const b = ev.target.closest('[data-ppt-step]');
            if (b) { idx = Math.max(0, Math.min(slides.length - 1, idx + Number(b.dataset.pptStep))); drawSlide(); }
          });
        };
        drawSlide();
      } catch (err) {
        stage.innerHTML = `<div class="cn-viewer-empty"><strong>PPTX 解析失败</strong><span>${esc(err?.message)}</span></div>`;
      }
    }

    container.querySelector('.cn-viewer-toolbar')?.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-v-act]');
      if (!btn) return;
      const act = btn.dataset.vAct;
      if (act === 'zoom-in' || act === 'zoom-out') {
        const delta = act === 'zoom-in' ? 1 : -1;
        if (item.item_type === 'text') {
          fontSize = Math.max(13, Math.min(64, fontSize + delta * 3));
          stage.querySelector('.cn-viewer-text-paper')?.style.setProperty('--cn-viewer-font', `${fontSize}px`);
        } else {
          zoom = Math.max(0.6, Math.min(2.2, Number((zoom + delta * 0.15).toFixed(2))));
          const target = stage.querySelector('.cn-viewer-img, .cn-docx-paper');
          if (target) target.style.transform = `scale(${zoom})`;
        }
      } else if (act === 'toggle-annot') {
        annotActive = !annotActive;
        annotLayer.classList.toggle('is-active', annotActive);
        annotBar.hidden = !annotActive;
        btn.classList.toggle('is-active', annotActive);
        if (annotActive) resizeAnnot();
      } else if (act === 'toggle-split') {
        const show = splitWbEl.hidden;
        splitWbEl.hidden = !show;
        btn.classList.toggle('is-active', show);
        if (show) setTimeout(() => wbCtrl.resize(), 40);
      } else if (act === 'copy-text') {
        try { await navigator.clipboard.writeText(item.text_content || item.title || ''); if (opts.onNotify) opts.onNotify('文字已复制'); } catch {}
      } else if (act === 'present' && opts.onPresent) opts.onPresent(item);
      else if (act === 'close-present' && opts.onClosePresent) opts.onClosePresent(item);
      else if (act === 'archive' && opts.onArchive) opts.onArchive(item);
      else if (act === 'promote' && opts.onPromote) opts.onPromote(item);
      else if (act === 'fullscreen' && opts.onFullscreen) opts.onFullscreen(item);
      else if (act === 'close' && opts.onClose) opts.onClose(item);
    });
  }

  let activeModalEl = null;
  function closeFullscreenViewer() {
    if (activeModalEl) { activeModalEl.remove(); activeModalEl = null; }
  }
  function openFullscreenViewer(item, opts = {}) {
    closeFullscreenViewer();
    const el = document.createElement('div');
    el.className = `cn-viewer-fullscreen${opts.isDisplayPresent ? ' is-display-present' : ''}`;
    el.dataset.itemId = String(item?.id || '');
    el.addEventListener('click', (ev) => {
      if (ev.target === el) {
        if (opts.onClose) opts.onClose(item);
        closeFullscreenViewer();
      }
    });
    document.body.appendChild(el);
    activeModalEl = el;
    renderInlinePreview(el, item, {
      ...opts,
      onFullscreen: null,
      onClose: (it) => {
        if (opts.onClose) opts.onClose(it);
        closeFullscreenViewer();
      }
    });
    return el;
  }

  // Helpers for remote control from phone
  function stepSlide(delta) {
    const btn = activeModalEl?.querySelector(`[data-ppt-step="${delta > 0 ? '1' : '-1'}"]`);
    if (btn && !btn.disabled) { btn.click(); return true; }
    return false;
  }
  function scrollStage(deltaPx) {
    const st = activeModalEl?.querySelector('[data-v-stage]');
    if (st) { st.scrollBy({ top: deltaPx, behavior: 'smooth' }); return true; }
    return false;
  }
  function toggleSplitWhiteboard() {
    const btn = activeModalEl?.querySelector('[data-v-act="toggle-split"]');
    if (btn) { btn.click(); return true; }
    return false;
  }

  window.ClassNoteViewer = {
    renderDocxToHtml,
    parseXlsxSheets,
    parsePptxSlides,
    renderInlinePreview,
    openFullscreenViewer,
    closeFullscreenViewer,
    stepSlide,
    scrollStage,
    toggleSplitWhiteboard,
    formatBytes,
    badgeMeta
  };
})();
