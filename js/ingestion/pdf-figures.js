/* ==================== REAL EMBEDDED IMAGE EXTRACTOR (PDF.JS OPERATOR LIST) ==================== */
function mulMat(m1, m2) {
  return [
    m1[0]*m2[0] + m1[2]*m2[1],
    m1[1]*m2[0] + m1[3]*m2[1],
    m1[0]*m2[2] + m1[2]*m2[3],
    m1[1]*m2[2] + m1[3]*m2[3],
    m1[0]*m2[4] + m1[2]*m2[5] + m1[4],
    m1[1]*m2[4] + m1[3]*m2[5] + m1[5]
  ];
}

function applyMat(m, x, y) {
  return [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]];
}

function isRegionVisuallyRich(ctx, x, y, w, h) {
  try {
    const sx = Math.max(0, Math.floor(x + w * 0.1));
    const sy = Math.max(0, Math.floor(y + h * 0.1));
    const sw = Math.max(10, Math.floor(w * 0.8));
    const sh = Math.max(10, Math.floor(h * 0.8));
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    const step = Math.max(4, Math.floor(data.length / 4 / 300)) * 4;
    let sum = 0, sumSq = 0, n = 0;
    for (let i = 0; i < data.length; i += step) {
      const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
      sum += lum; sumSq += lum * lum; n++;
    }
    if (!n) return false;
    const mean = sum / n;
    const variance = (sumSq / n) - (mean * mean);
    // Reject nearly solid white/black backgrounds
    return variance > 160;
  } catch { return true; }
}

function extractPdfPageText(tc) {
  const items = (tc?.items || []).filter(it => it && typeof it.str === 'string' && it.str.trim());
  if (!items.length) return '';
  const rows = [];
  for (const it of items) {
    const x = it.transform ? it.transform[4] : 0;
    const y = it.transform ? it.transform[5] : 0;
    const h = Math.abs(it.transform ? it.transform[3] : (it.height || 10)) || 10;
    const w = it.width || (it.str.length * h * 0.5);
    let row = rows.find(r => Math.abs(r.y - y) <= Math.max(3, Math.min(r.h, h) * 0.55));
    if (!row) { row = { y, h, cells: [] }; rows.push(row); }
    row.cells.push({ x, w, h, str: it.str.trim() });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map(r => {
    r.cells.sort((a, b) => a.x - b.x);
    let line = r.cells[0].str;
    for (let i = 1; i < r.cells.length; i++) {
      const prev = r.cells[i - 1], cur = r.cells[i];
      const gap = cur.x - (prev.x + prev.w);
      line += (gap > Math.max(12, prev.h * 1.4) ? ' | ' : ' ') + cur.str;
    }
    return line.trim();
  }).filter(Boolean).join('\n');
}

async function detectPdfFigureBoxes(page) {
  try {
    if (!window.pdfjsLib || !pdfjsLib.OPS) return { hasFigure: false, boxes: [] };
    const OPS = pdfjsLib.OPS;
    const opList = await page.getOperatorList();
    const vp = page.getViewport({ scale: 1.25 });
    const pageArea = vp.width * vp.height;
    const stack = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const boxes = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];
      if (fn === OPS.save) {
        stack.push(ctm.slice());
      } else if (fn === OPS.restore) {
        if (stack.length) ctm = stack.pop();
      } else if (fn === OPS.transform) {
        ctm = mulMat(ctm, args);
      } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintJpegXObject) {
        const m = mulMat(vp.transform, ctm);
        const pts = [applyMat(m, 0, 0), applyMat(m, 1, 0), applyMat(m, 0, 1), applyMat(m, 1, 1)];
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const x1 = Math.max(0, Math.min(...xs));
        const y1 = Math.max(0, Math.min(...ys));
        const x2 = Math.min(vp.width, Math.max(...xs));
        const y2 = Math.min(vp.height, Math.max(...ys));
        const w = x2 - x1, h = y2 - y1;
        const wRatio = w / vp.width, hRatio = h / vp.height;
        const areaRatio = (w * h) / pageArea;
        const isFullBg = wRatio > 0.94 && hRatio > 0.94;
        if (!isFullBg && areaRatio >= 0.08 && w >= 80 && h >= 60) {
          boxes.push({ x: x1, y: y1, w, h, area: w * h });
        }
      }
    }

    boxes.sort((a, b) => b.area - a.area);
    return { hasFigure: boxes.length > 0, boxes };
  } catch {
    return { hasFigure: false, boxes: [] };
  }
}

async function extractRealSpotterImage(page, precomputedBoxes = null) {
  try {
    let boxes = Array.isArray(precomputedBoxes) ? precomputedBoxes : null;
    if (!boxes) {
      const det = await detectPdfFigureBoxes(page);
      boxes = det.boxes;
    }
    if (!boxes || !boxes.length) return { hasFigure: false, crops: [] };

    const vp = page.getViewport({ scale: 1.25 });
    const c = document.createElement('canvas');
    c.width = vp.width;
    c.height = vp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    const crops = [];
    for (const b of boxes) {
      if (crops.length >= 3) break;
      if (!isRegionVisuallyRich(ctx, b.x, b.y, b.w, b.h)) continue;
      const pad = 2;
      const cx = Math.max(0, Math.floor(b.x + pad));
      const cy = Math.max(0, Math.floor(b.y + pad));
      const cw = Math.max(40, Math.floor(b.w - pad * 2));
      const ch = Math.max(40, Math.floor(b.h - pad * 2));

      const outC = document.createElement('canvas');
      const maxDim = 760;
      const scaleOut = Math.min(1, maxDim / Math.max(cw, ch));
      outC.width = Math.round(cw * scaleOut);
      outC.height = Math.round(ch * scaleOut);
      outC.getContext('2d').drawImage(c, cx, cy, cw, ch, 0, 0, outC.width, outC.height);
      const cropUrl = outC.toDataURL('image/jpeg', 0.72);
      outC.width = 0; outC.height = 0;
      crops.push({ crop: cropUrl, b64: cropUrl.split(',')[1] });
    }
    c.width = 0; c.height = 0;
    return { hasFigure: crops.length > 0, crops };
  } catch {
    return { hasFigure: false, crops: [] };
  }
}

async function renderPageThumb(page, cropBottomRatio = 0) {
  const vp = page.getViewport({ scale: 0.72 });
  const c = document.createElement('canvas');
  c.width = vp.width;
  c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  let out;
  if (cropBottomRatio > 0) {
    const c2 = document.createElement('canvas');
    c2.width = vp.width;
    c2.height = Math.max(80, Math.round(vp.height * (1 - cropBottomRatio)));
    c2.getContext('2d').drawImage(c, 0, 0, vp.width, c2.height, 0, 0, vp.width, c2.height);
    out = c2.toDataURL('image/jpeg', 0.62);
    c2.width = 0; c2.height = 0;
  } else {
    out = c.toDataURL('image/jpeg', 0.62);
  }
  c.width = 0; c.height = 0;
  return out;
}

function fileToThumbDataUrl(file, maxDim = 680, quality = 0.62) {
  return new Promise((res) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const r = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * r); height = Math.round(height * r);
      }
      const c = document.createElement('canvas'); c.width = width; c.height = height;
      c.getContext('2d').drawImage(img, 0, 0, width, height);
      const out = c.toDataURL('image/jpeg', quality);
      c.width = 0; c.height = 0;
      URL.revokeObjectURL(url);
      res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(''); };
    img.src = url;
  });
}

async function renderPageJpeg(page) {
  const vp = page.getViewport({ scale: 1.15 }), c = document.createElement('canvas');
  c.width = vp.width; c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const out = c.toDataURL('image/jpeg', 0.72).split(',')[1];
  c.width = 0; c.height = 0;
  return out;
}
