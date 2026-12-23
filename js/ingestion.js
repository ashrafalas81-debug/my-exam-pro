// Module 3: File Ingestion (PDF/PPTX/DOCX/Images), Card Builder & PDF Export
/* ==================== BUILD CARDS & TOPIC-AWARE SLICES ==================== */
function fixVagueAr(title, ar) {
  let t = cleanTxt(ar);
  if (!t) return '';
  if (/^(هو ده|هي دي|ده اللي|دي اللي|ده بيكون|دي بتكون)/i.test(t) && title) t = `${cleanTxt(title)}: ${t}`;
  return t;
}

function buildUnifiedCards(kb) {
  const cards = [];
  const typeMap = { def: 'مفهوم / تعريف', cause: 'سبب / آلية', func: 'وظيفة / تطبيق', list: 'قائمة / خطوات', tech: 'مسألة / قانون / مسار' };

  if (Array.isArray(kb.notes) && kb.notes.length) {
    kb.notes.forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      const cat = ['def', 'cause', 'func', 'list', 'tech'].includes(x.cat) ? x.cat : 'def';
      const items = Array.isArray(x.items) && x.items.length ? x.items : null;
      const steps = Array.isArray(x.steps) && x.steps.length ? x.steps : null;
      cards.push({
        id: x.id,
        cat,
        type: typeMap[cat] || 'مفهوم',
        topic: x.topic || '',
        lec: x.lec,
        lecIdx: x.lecIdx || 1,
        lecName: x.lecName,
        slide: Number(x.slide) || 1,
        seq: x.seq ?? idx,
        title: x.title,
        en: x.en || (steps ? steps.join(' → ') : (items ? items.join(' • ') : '')),
        items,
        steps,
        example: x.example || '',
        exampleAr: x.exampleAr || '',
        ar: fixVagueAr(x.title, x.ar),
        hi: cat === 'tech' ? true : !!x.hi
      });
    });
  } else {
    // Backward compatibility for previously saved workspaces
    (kb.defs || []).forEach((x, idx) => {
      if (!x.term || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'def', type: 'مفهوم / تعريف', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx, title: x.term, en: x.en, ar: fixVagueAr(x.term, x.ar), hi: !!x.hi });
    });
    (kb.causes || []).forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'cause', type: 'سبب / آلية', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 1000, title: x.title, en: x.en, ar: fixVagueAr(x.title, x.ar), hi: !!x.hi });
    });
    (kb.funcs || []).forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'func', type: 'وظيفة / تطبيق', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 2000, title: x.title, en: x.en, ar: fixVagueAr(x.title, x.ar), hi: !!x.hi });
    });
    (kb.lists || []).forEach((x, idx) => {
      if (!x.title || !Array.isArray(x.items) || !x.items.length) return;
      cards.push({ id: x.id, cat: 'list', type: 'قائمة / خطوات', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 3000, title: x.title, en: x.items.join(' • '), items: x.items, ar: fixVagueAr(x.title, x.ar), hi: true });
    });
  }

  // Strict sequential story flow: Lecture 1 Slide 1 -> Last Slide (Comparisons NEVER interrupt Slide 1!)
  cards.sort((a, b) => (a.lecIdx - b.lecIdx) || (a.slide - b.slide) || (a.seq - b.seq));
  return cards;
}

function getCompCards(kb) {
  return (kb.comps || []).filter(x => x && x.title).map(x => ({
    id: x.id,
    cat: 'comp',
    type: 'مقارنة شاملة',
    topic: 'مراجعة المقارنات',
    lec: 'COMP',
    lecName: 'مقارنة شاملة',
    slide: 0,
    title: x.title,
    en: (x.rows || []).map(r => `${r.f}: ${x.colA} (${r.a}) vs ${x.colB} (${r.b})`).join(' | '),
    ar: x.purpose || x.tip || 'مقارنة شاملة بين موضوعين مهمين.',
    compObj: x,
    hi: true
  }));
}

function getTrickCards(kb) {
  return (kb.tricks || []).filter(x => x && x.title).map((x, idx) => ({
    id: x.id || `ALL-trick-${idx}`,
    cat: 'trick',
    type: 'تريكة امتحان',
    topic: 'تريكات الامتحان',
    lec: 'TRICK',
    lecName: 'تريكات الامتحان',
    slide: 0,
    title: x.title,
    en: x.title,
    ar: x.answer || '',
    trickObj: x,
    hi: true
  }));
}

function getGroupCount(totalCards) {
  if (totalCards <= 14) return 2;
  if (totalCards <= 24) return 3;
  if (totalCards <= 38) return 4;
  return 5;
}

function getSliceDynamic(arr, idx, totalGroups) {
  const n = arr.length;
  const g = Math.max(1, totalGroups || getGroupCount(n));
  if (!n) return [];
  return arr.slice(Math.floor((idx * n) / g), Math.floor(((idx + 1) * n) / g));
}

function getSliceOf5(arr, idx) {
  return getSliceDynamic(arr, idx, getGroupCount(arr.length));
}

/* ==================== FILE READERS (WITH MEMORY CLEANUP) ==================== */
function fileToJpegBase64(file, maxDim = 1400, quality = 0.76) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const r = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * r); height = Math.round(height * r);
      }
      const c = document.createElement('canvas'); c.width = width; c.height = height;
      c.getContext('2d').drawImage(img, 0, 0, width, height);
      const out = c.toDataURL('image/jpeg', quality).split(',')[1];
      c.width = 0; c.height = 0; // Release mobile RAM immediately
      URL.revokeObjectURL(url);
      res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('تعذر قراءة الصورة')); };
    img.src = url;
  });
}

async function readDocxFile(buf) {
  if (!window.JSZip) throw new Error('تأكد من اتصالك بالإنترنت');
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('ملف Word غير صالح');
  const xml = new DOMParser().parseFromString(docXml, 'application/xml');
  const paras = [...xml.getElementsByTagName('w:p')].map(p => [...p.getElementsByTagName('w:t')].map(t => t.textContent).join('').trim()).filter(Boolean);
  const slides = []; let cur = '', pNum = 1;
  for (const p of paras) {
    if (cur.length + p.length > 1200 && cur) { slides.push({ n: pNum++, t: cur.trim() }); cur = ''; }
    cur += p + '\n';
  }
  if (cur.trim()) slides.push({ n: pNum, t: cur.trim() });
  return slides;
}

async function readPptxFile(buf, lecName, fromP, toP, enableOcr, onProg, basePct, slideImgs = null, lecId = 'L1') {
  if (!window.JSZip) throw new Error('تأكد من اتصالك بالإنترنت');
  const zip = await JSZip.loadAsync(buf);
  const slideFiles = Object.keys(zip.files).filter(k => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (!slideFiles.length) throw new Error('ملف PowerPoint غير مدعوم');

  const parser = new DOMParser(), slides = [], candidateSlides = [];
  for (const sf of slideFiles) {
    const num = parseInt(sf.match(/\d+/)[0], 10);
    if (num < fromP || num > toP) continue;
    const xml = parser.parseFromString(await zip.file(sf).async('string'), 'application/xml');
    let txt = [...xml.getElementsByTagName('a:t')].map(t => t.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const noteFile = zip.file(`ppt/notesSlides/notesSlide${num}.xml`);
    if (noteFile) {
      const nXml = parser.parseFromString(await noteFile.async('string'), 'application/xml');
      const nTxt = [...nXml.getElementsByTagName('a:t')].map(t => t.textContent).join(' ').replace(/\s+/g, ' ').trim();
      if (nTxt.length > 5) txt += (txt ? '\n[Notes]: ' : '') + nTxt;
    }

    const mediaPaths = [];
    const relFile = zip.file(`ppt/slides/_rels/slide${num}.xml.rels`);
    if (relFile) {
      const relStr = await relFile.async('string');
      const matches = [...relStr.matchAll(/Target="\.\.\/media\/([^"]+\.(?:png|jpg|jpeg|webp))"/gi)];
      const seen = new Set();
      for (const m of matches) {
        const mp = 'ppt/media/' + m[1];
        if (!seen.has(mp) && zip.file(mp)) {
          seen.add(mp);
          mediaPaths.push(mp);
        }
      }
    }

    const hasFigure = mediaPaths.length > 0;
    slides.push({ n: num, t: txt, hasFigure });

    if (hasFigure && slideImgs && Object.keys(slideImgs).length < 80) {
      try {
        const firstBlob = await zip.file(mediaPaths[0]).async('blob');
        const thumb = await fileToThumbDataUrl(firstBlob).catch(() => '');
        if (thumb) slideImgs[`${lecId}_${num}`] = { full: thumb, crop: thumb, isRealSpotter: true };
      } catch {}
    }

    if (hasFigure && (enableOcr || txt.length < IMG_THRESHOLD)) {
      candidateSlides.push({ num, mediaPaths: mediaPaths.slice(0, 3) });
    }
  }

  const figureSlides = slides.filter(s => s.hasFigure).length;
  const toRead = candidateSlides.slice(0, MAX_OCR_PER_FILE);
  const ocrSkipped = Math.max(0, figureSlides - toRead.length);
  let ocrCount = 0, ocrFailed = 0, doneSlides = 0;

  for (let k = 0; k < toRead.length; k += 3) {
    const batch = toRead.slice(k, k + 3);
    await Promise.all(batch.map(async job => {
      const target = slides.find(s => s.n === job.num);
      const figRes = await Promise.all(job.mediaPaths.map(async (mp, idx) => {
        try {
          const mediaBlob = await zip.file(mp).async('blob');
          const b64 = await fileToJpegBase64(mediaBlob, 1400, 0.75);
          const ocrTxt = await ocrSlideSmart(b64, job.num, lecName);
          return (ocrTxt && ocrTxt.length > 8) ? `[Figure ${idx + 1}]: ${ocrTxt}` : '';
        } catch {
          ocrFailed++;
          return '';
        }
      }));
      const joined = figRes.filter(Boolean).join('\n');
      if (joined && target) { target.t = (target.t ? target.t + '\n' : '') + joined; ocrCount++; }
      doneSlides++;
      const pct = Math.min(34, basePct + 5 + Math.round((doneSlides / Math.max(1, toRead.length)) * 26));
      onProg(pct, `قراءة الرسومات (${doneSlides}/${toRead.length} · إجمالي ${figureSlides}${ocrSkipped ? ` · تخطي ${ocrSkipped}` : ''})...`);
    }));
  }
  return { slides, ocrCount, figureSlides, ocrSkipped, ocrFailed };
}

function splitPlainText(rawText) {
  const clean = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const blocks = clean.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  const slides = []; let cur = '', n = 1;
  for (const b of blocks) {
    if (cur.length + b.length > 1300 && cur) { slides.push({ n: n++, t: cur.trim() }); cur = ''; }
    cur += b + '\n\n';
  }
  if (cur.trim()) slides.push({ n, t: cur.trim() });
  return slides;
}

async function inspectAndAddFiles(fileList) {
  const arr = [...fileList], newImgs = [], rejected = [];
  for (const file of arr) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isImg = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) || (file.type || '').startsWith('image/');
    if (!isImg && !ALLOWED_EXTS.includes(ext)) { rejected.push(file.name); continue; }
    if (isImg) { newImgs.push(file); continue; }
    const baseName = file.name.replace(/\.[^.]+$/, '');
    let total = 1;
    try {
      if (ext === 'pdf' && window.pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        total = (await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise).numPages || 1;
      } else if (ext === 'pptx' && window.JSZip) {
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        total = Object.keys(zip.files).filter(k => /^ppt\/slides\/slide\d+\.xml$/i.test(k)).length || 1;
      } else if (ext === 'docx' && window.JSZip) {
        total = (await readDocxFile(await file.arrayBuffer())).length || 1;
      } else if (ext === 'txt' || ext === 'md') {
        total = splitPlainText(await file.text()).length || 1;
      }
    } catch {}
    pendingSources.push({
      id: 'src_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      kind: ext, file, name: baseName, total, from: 1, to: total > 100 ? 40 : total
    });
  }
  if (newImgs.length) {
    let ex = pendingSources.find(s => s.kind === 'images');
    if (ex) {
      ex.files = [...ex.files, ...newImgs].slice(0, MAX_IMAGES_DIRECT);
      ex.total = ex.files.length; ex.to = ex.total; ex.name = `صور مباشرة (${ex.total})`;
    } else {
      const sliced = newImgs.slice(0, MAX_IMAGES_DIRECT);
      pendingSources.push({ id: 'src_imgs_' + Date.now(), kind: 'images', files: sliced, name: `صور مباشرة (${sliced.length})`, total: sliced.length, from: 1, to: sliced.length });
    }
  }
  if (rejected.length) showToast(`صيغة غير مدعومة: ${rejected[0]}`, 'err');
}

/* ==================== ADAPTIVE PIPELINE (FAST + NO HANGING) ==================== */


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

async function runEngineering(sourceBasket, pastedText, enableOcr, forceFresh, isPastExam, onProg, studyPref = {}) {
  const pace = studyPref.pace || 'normal';
  const STAGE_SIZE = 50; // 4 stages of 50 slides = 200 slides max
  let budget = MAX_SLIDES_TOTAL;
  const lectures = [], rawSlides = {}, slideImgs = {}, pdfBinKeys = {}, kb = { notes: [], defs: [], comps: [], tricks: [], causes: [], funcs: [], lists: [] };
  const sources = [...sourceBasket];
  if (pastedText && pastedText.trim().length >= 30) {
    const pSlides = splitPlainText(pastedText.trim());
    sources.push({ kind: 'pasted', text: pastedText.trim(), name: isPastExam ? 'امتحان سابق' : 'نص مضاف', total: pSlides.length, from: 1, to: pSlides.length });
  }
  if (!sources.length) throw new Error('أضف ملفاً أو صوراً أو الصق نصاً للبدء.');

  // Step 1: Collect slides across all sources (up to 200) while preserving exact lecture & slide identity
  const unifiedSlides = [];
  const figureOnlyFallbackNotes = [];
  const ocrStats = { figureSlides: 0, ocrRead: 0, ocrSkipped: 0, ocrFailed: 0 };

  for (let f = 0; f < sources.length; f++) {
    if (budget <= 0) break;
    const src = sources[f], lecId = 'L' + (f + 1), lecName = src.name, lecIdx = f + 1;
    const fromP = Math.max(1, parseInt(src.from, 10) || 1);
    const toP = Math.max(fromP, Math.min(src.total || 9999, parseInt(src.to, 10) || src.total || 1));
    const basePct = Math.round((f / sources.length) * 35);
    onProg(basePct + 2, `قراءة ${lecName} (${fromP}–${toP})...`);

    let slides = [], ocrCount = 0, take = 0, hash = '';
    if (src.kind === 'pdf') {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      const pdfBinKey = 'pdf_bin_' + hash;
      pdfBinKeys[lecId] = pdfBinKey;
      await DB.set(pdfBinKey, buf.slice(0));
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const realFrom = Math.min(fromP, pdf.numPages), realTo = Math.min(toP, pdf.numPages, realFrom + budget - 1);
      take = Math.max(0, realTo - realFrom + 1); budget -= take;

      const ocrJobs = [];
      let lecFigureSlides = 0;
      for (let i = realFrom; i <= realTo; i += 8) {
        const batchNums = [];
        for (let j = i; j < i + 8 && j <= realTo; j++) batchNums.push(j);
        const batchRes = await Promise.all(batchNums.map(async pNum => {
          const page = await pdf.getPage(pNum);
          const [tc, det] = await Promise.all([page.getTextContent(), detectPdfFigureBoxes(page)]);
          return { n: pNum, t: extractPdfPageText(tc), page, hasFigure: det.hasFigure, boxes: det.boxes };
        }));
        for (const item of batchRes) {
          slides.push({ n: item.n, t: item.t, hasFigure: item.hasFigure });
          if (item.hasFigure) {
            lecFigureSlides++;
            if (enableOcr || item.t.length < IMG_THRESHOLD) {
              ocrJobs.push({ n: item.n, page: item.page, boxes: item.boxes, fullPageFallback: false });
            }
          } else if (item.t.length < IMG_THRESHOLD) {
            ocrJobs.push({ n: item.n, page: item.page, boxes: [], fullPageFallback: true });
          }
        }
      }

      const toRead = ocrJobs.slice(0, MAX_OCR_PER_FILE);
      const lecSkipped = Math.max(0, ocrJobs.length - toRead.length) + (!enableOcr ? Math.max(0, lecFigureSlides - ocrJobs.filter(j => !j.fullPageFallback).length) : 0);
      ocrStats.figureSlides += lecFigureSlides;
      ocrStats.ocrSkipped += lecSkipped;

      let doneOcr = 0;
      for (let k = 0; k < toRead.length; k += 3) {
        const batch = toRead.slice(k, k + 3);
        await Promise.all(batch.map(async job => {
          const target = slides.find(s => s.n === job.n);
          let gotText = false;
          if (job.fullPageFallback) {
            try {
              const ocrTxt = await ocrSlideSmart(await renderPageJpeg(job.page), job.n, lecName);
              if (ocrTxt && ocrTxt.length > 8 && target) { target.t = (target.t ? target.t + '\n' : '') + ocrTxt; gotText = true; }
            } catch { ocrStats.ocrFailed++; }
          } else {
            const { crops } = await extractRealSpotterImage(job.page, job.boxes);
            if (crops[0]?.crop && Object.keys(slideImgs).length < 80) {
              slideImgs[`${lecId}_${job.n}`] = { full: crops[0].crop, crop: crops[0].crop, isRealSpotter: true };
            }
            const figRes = await Promise.all(crops.map(async (cr, cIdx) => {
              try {
                const ocrTxt = await ocrSlideSmart(cr.b64, job.n, lecName);
                return (ocrTxt && ocrTxt.length > 8) ? `[Figure ${cIdx + 1}]: ${ocrTxt}` : '';
              } catch {
                ocrStats.ocrFailed++;
                return '';
              }
            }));
            const joined = figRes.filter(Boolean).join('\n');
            if (joined && target) { target.t = (target.t ? target.t + '\n' : '') + joined; gotText = true; }
          }
          if (gotText) { ocrCount++; ocrStats.ocrRead++; }
          doneOcr++;
          const pct = Math.min(34, basePct + 5 + Math.round((doneOcr / Math.max(1, toRead.length)) * 26));
          onProg(pct, `قراءة الرسومات (${doneOcr}/${toRead.length} · إجمالي ${lecFigureSlides}${lecSkipped ? ` · تخطي ${lecSkipped}` : ''})...`);
        }));
      }
    } else if (src.kind === 'pptx') {
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      const res = await readPptxFile(buf, lecName, fromP, Math.min(toP, fromP + budget - 1), enableOcr, onProg, basePct, slideImgs, lecId);
      slides = res.slides; take = slides.length; budget -= take; ocrCount = res.ocrCount;
      ocrStats.figureSlides += res.figureSlides;
      ocrStats.ocrRead += res.ocrCount;
      ocrStats.ocrSkipped += res.ocrSkipped;
      ocrStats.ocrFailed += res.ocrFailed;
    } else if (src.kind === 'docx') {
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      slides = (await readDocxFile(buf)).slice(fromP - 1, toP).slice(0, budget); take = slides.length; budget -= take;
    } else if (src.kind === 'txt' || src.kind === 'md') {
      const txt = await src.file.text(); hash = fastHash(src.file.name, new TextEncoder().encode(txt).buffer);
      slides = splitPlainText(txt).slice(fromP - 1, toP).slice(0, budget); take = slides.length; budget -= take;
    } else if (src.kind === 'images') {
      const imgs = src.files.slice(fromP - 1, toP).slice(0, budget); take = imgs.length; budget -= take;
      hash = 'imgs_' + imgs.map(x => x.name + x.size).join('_').slice(0, 60);
      ocrStats.figureSlides += take;
      for (let k = 0; k < take; k += 3) {
        const batch = imgs.slice(k, Math.min(take, k + 3));
        onProg(basePct + 5, `قراءة الصور (${k + 1}/${take})...`);
        const resBatch = await Promise.all(batch.map(async (imgFile, idx) => {
          const pNum = fromP + k + idx;
          let ocrTxt = '';
          const thumb = Object.keys(slideImgs).length < 80 ? await fileToThumbDataUrl(imgFile) : '';
          if (thumb) slideImgs[`${lecId}_${pNum}`] = { full: thumb, crop: thumb, isRealSpotter: true };
          try {
            ocrTxt = await ocrSlideSmart(await fileToJpegBase64(imgFile), pNum, lecName);
          } catch {
            ocrStats.ocrFailed++;
          }
          return { n: pNum, t: ocrTxt || '', hasFigure: true };
        }));
        resBatch.forEach(s => { slides.push(s); if (s.t.length > 8) { ocrCount++; ocrStats.ocrRead++; } });
      }
    } else if (src.kind === 'pasted') {
      hash = 'paste_' + fastHash('pasted', new TextEncoder().encode(src.text).buffer);
      slides = splitPlainText(src.text).slice(0, budget); take = slides.length; budget -= take;
    }

    const valid = slides.filter(s => s.t.length >= 18).map(s => ({ n: s.n, t: s.t.slice(0, 2800) }));
    const figureOnly = slides.filter(s => s.t.length < 18 && s.hasFigure);
    figureOnly.forEach(s => {
      figureOnlyFallbackNotes.push({
        slide: s.n,
        topic: lecName,
        cat: 'def',
        title: 'شكل توضيحي — افتح السلايد',
        en: s.t || 'Visual figure slide',
        ar: 'شكل توضيحي — افتح السلايد لمراجعة التفاصيل البصرية.',
        hi: false,
        lecId,
        lecName,
        lecIdx
      });
    });

    if (!valid.length && !figureOnly.length) throw new Error(`لم نجد نصاً مقروءاً في "${lecName}".`);

    valid.forEach(s => {
      rawSlides[`${lecId}_${s.n}`] = s.t;
      unifiedSlides.push({
        lecId, lecName, lecIdx, hash,
        n: s.n,
        t: s.t,
        isTech: detectTechnicalSlide(s)
      });
    });

    lectures.push({ id: lecId, name: `${lecName} (${fromP}–${toP})`, totalSlides: take, ocrCount });
  }

  // Step 2: Process in 4 clear stages of 50 slides (50 x 4) across the unified slide stream
  const stages = [];
  for (let i = 0; i < unifiedSlides.length; i += STAGE_SIZE) {
    stages.push(unifiedSlides.slice(i, i + STAGE_SIZE));
  }

  let globalNoteIdx = 0;
  for (let stIdx = 0; stIdx < stages.length; stIdx++) {
    const stageSlides = stages[stIdx];
    const stStart = stIdx * STAGE_SIZE + 1;
    const stEnd = stIdx * STAGE_SIZE + stageSlides.length;
    const stBasePct = 36 + Math.round((stIdx / Math.max(1, stages.length)) * 52);
    const stSpanPct = Math.max(8, Math.round(52 / Math.max(1, stages.length)));

    const stageSig = stageSlides.map(x => `${x.lecId}:${x.n}:${x.t.length}`).join('|');
    const stageHash = fastHash(`st_${stIdx}_${pace}`, new TextEncoder().encode(stageSig).buffer);
    const cacheKey = `eng_v44_${isPastExam ? 'ex_' : ''}${pace}_${stageHash}`;
    let stageData = forceFresh ? null : await DB.get(cacheKey);

    if (stageData && Array.isArray(stageData.notes) && stageData.notes.length) {
      onProg(stBasePct + stSpanPct, `المرحلة ${stIdx + 1}/${stages.length} (${stStart}–${stEnd}): جاهزة!`);
    } else {
      stageData = { notes: [] };
      // Group consecutive slides from the same lecture & same track (technical vs standard)
      const miniGroups = [];
      let cur = null;
      for (const sl of stageSlides) {
        if (!cur || cur.lecId !== sl.lecId || cur.isTech !== sl.isTech || cur.items.length >= CHUNK_SIZE || cur.chars + sl.t.length > MAX_CHUNK_CHARS) {
          cur = { lecId: sl.lecId, lecName: sl.lecName, lecIdx: sl.lecIdx, isTech: sl.isTech, items: [sl], chars: sl.t.length };
          miniGroups.push(cur);
        } else {
          cur.items.push(sl);
          cur.chars += sl.t.length;
        }
      }

      const WORKERS = Math.min(miniGroups.length, 6);
      const grpResults = new Array(miniGroups.length).fill(null);
      let nextG = 0, doneG = 0;

      const worker = async () => {
        while (nextG < miniGroups.length) {
          const myG = nextG++;
          const grp = miniGroups[myG];
          const prevSl = myG > 0 ? miniGroups[myG - 1].items[miniGroups[myG - 1].items.length - 1] : null;
          const pct = Math.min(88, stBasePct + Math.round((doneG / Math.max(1, miniGroups.length)) * stSpanPct));
          onProg(pct, `المرحلة ${stIdx + 1}/${stages.length} · ${grp.lecName} (S${grp.items[0].n}–S${grp.items[grp.items.length-1].n})...`);

          const prompt = grp.isTech
            ? PROMPT_EXTRACT_TECH_CHUNK(grp.items, grp.lecName, prevSl ? `Slide ${prevSl.n}: ${prevSl.t.slice(0, 180)}` : '', pace)
            : PROMPT_EXTRACT_CHUNK(grp.items, grp.lecName, prevSl ? `Slide ${prevSl.n}: ${prevSl.t.slice(0, 180)}` : '', isPastExam, pace);

          let res = await callAI(prompt, true, grp.isTech ? 4600 : 4000, null, 26000).catch(() => null);
          // Retry once if chunk failed/timed out (no silent drops!)
          if (!res || !Array.isArray(res.notes) || !res.notes.length) {
            await sleep(400);
            res = await callAI(prompt, true, grp.isTech ? 4600 : 4000, null, 28000).catch(() => null);
          }
          let chunkNotes = (res && Array.isArray(res.notes)) ? res.notes.map(n => ({
            ...n,
            cat: grp.isTech ? 'tech' : n.cat,
            lecId: grp.lecId,
            lecName: grp.lecName,
            lecIdx: grp.lecIdx
          })) : [];

          // Missing-Slide Guard: detect any meaningful slide in this batch that the model skipped
          const coveredSlides = new Set(chunkNotes.map(n => Number(n.slide)));
          const missingSlides = grp.items.filter(sl =>
            !coveredSlides.has(Number(sl.n)) &&
            sl.t.length >= 55 &&
            !/^(thank you|references|cited literature|contents|objectives|outline|learning outcomes)/i.test(sl.t)
          );
          if (missingSlides.length) {
            const rescuePrompt = grp.isTech
              ? PROMPT_EXTRACT_TECH_CHUNK(missingSlides, grp.lecName, '', pace)
              : PROMPT_EXTRACT_CHUNK(missingSlides, grp.lecName, '', isPastExam, pace);
            const rescueRes = await callAI(rescuePrompt, true, 3200, null, 24000).catch(() => null);
            if (rescueRes && Array.isArray(rescueRes.notes)) {
              const rescued = rescueRes.notes.map(n => ({
                ...n,
                cat: grp.isTech ? 'tech' : n.cat,
                lecId: grp.lecId,
                lecName: grp.lecName,
                lecIdx: grp.lecIdx
              }));
              chunkNotes = [...chunkNotes, ...rescued].sort((a, b) => (Number(a.slide) || 0) - (Number(b.slide) || 0));
            }
          }
          if (chunkNotes.length) grpResults[myG] = chunkNotes;
          doneG++;
        }
      };

      await Promise.all(Array.from({ length: WORKERS }, () => worker()));
      for (const arr of grpResults) if (Array.isArray(arr)) stageData.notes.push(...arr);
      if (stageData.notes.length > 0) await DB.set(cacheKey, stageData);
    }

    (stageData.notes || []).forEach(it => {
      const cat = ['def', 'cause', 'func', 'list', 'tech'].includes(it.cat) ? it.cat : 'def';
      const lecId = it.lecId || (lectures[0]?.id || 'L1');
      const lecName = it.lecName || (lectures[0]?.name || 'محاضرة');
      const lecIdx = it.lecIdx || 1;
      const noteObj = { ...it, cat, id: `${lecId}-n-${globalNoteIdx++}`, lec: lecId, lecIdx, lecName, seq: globalNoteIdx };
      kb.notes.push(noteObj);
      if (cat === 'def') kb.defs.push({ ...noteObj, term: noteObj.title });
      else if (cat === 'cause') kb.causes.push(noteObj);
      else if (cat === 'func') kb.funcs.push(noteObj);
      else if (cat === 'list') kb.lists.push(noteObj);
      else if (cat === 'tech') kb.funcs.push(noteObj);
    });
  }

  figureOnlyFallbackNotes.forEach(it => {
    const noteObj = { ...it, id: `${it.lecId}-n-${globalNoteIdx++}`, lec: it.lecId, seq: globalNoteIdx };
    kb.notes.push(noteObj);
    kb.defs.push({ ...noteObj, term: noteObj.title });
  });

  const summaries = [
    ...kb.defs.map(d => `[${d.lec} S${d.slide}] ${d.term}: ${d.en}`),
    ...kb.causes.map(c => `[${c.lec} S${c.slide}] ${c.title}: ${c.en}`),
    ...kb.funcs.map(f => `[${f.lec} S${f.slide}] ${f.title}: ${f.en}`)
  ];
  if (!summaries.length) throw new Error('لم يتم استخراج معلومات — حاول مرة أخرى.');

  if (summaries.length >= 4) {
    onProg(91, 'استخراج تريكات وفخاخ الامتحان...');
    try {
      const tRes = await callAI(PROMPT_EXAM_TRICKS(summaries), true, 2600, w => onProg(94, w), 22000);
      (tRes.tricks || []).forEach((t, idx) => kb.tricks.push({ ...t, id: `ALL-trick-${idx}`, lecName: 'تريكة امتحان' }));
    } catch {}
  }
  onProg(100, 'خطة المذاكرة جاهزة!');
  const title = sources.length === 1 ? sources[0].name : `${sources[0].name} (+${sources.length - 1})`;
  return { title, lectures, rawSlides, slideImgs, pdfBinKeys, kb, cards: buildUnifiedCards(kb), ocrStats };
}

/* ==================== PDF EXPORT ==================== */
function exportPDF() {
  if (!S.lectures.length) return;
  const today = new Date().toLocaleDateString('ar-EG', { year:'numeric', month:'long', day:'numeric' });
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملزمة المراجعة</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap">
  <style>@page{size:A4;margin:13mm 14mm}*{box-sizing:border-box}body{margin:0;font:12.5px/1.65 'Cairo',sans-serif;color:#111}.en{direction:ltr;text-align:left;font-family:'Plus Jakarta Sans',sans-serif}.hdr{background:#0F62FE;color:#fff;padding:16px 20px;border-radius:10px;margin-bottom:14px}h2{font-size:15px;color:#0F62FE;border-bottom:2px solid #0F62FE;padding-bottom:4px;margin:14px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11.5px}th,td{border:1px solid #D1D5DB;padding:7px;text-align:right;vertical-align:top}th{background:#F3F4F6}.box{border:1px solid #D1D5DB;border-radius:8px;padding:8px 10px;margin-bottom:8px}</style></head><body>
  <div class="hdr"><h1 style="margin:0;font-size:19px">ملزمة المراجعة الشاملة</h1><p style="margin:2px 0 0;font-size:12px">${today} · ${S.cards.length} نقطة</p></div>
  ${S.kb.defs.length ? `<h2>1. التعريفات</h2><table><thead><tr><th>المصطلح</th><th>النص</th><th>الشرح</th></tr></thead><tbody>${S.kb.defs.map(d=>`<tr><td class="en"><b>${esc(d.term)}</b></td><td class="en">${esc(d.en)}</td><td>${fmtAr(d.ar)}</td></tr>`).join('')}</tbody></table>`:''}
  ${(S.kb.tricks && S.kb.tricks.length) ? `<h2>2. تريكات وفخاخ الامتحان</h2>${S.kb.tricks.map(t=>`<div class="box"><b class="en">${esc(t.title)}</b><div><b>الفخ:</b> ${fmtAr(t.cue)}</div><div><b>الصح:</b> ${fmtAr(t.answer)}</div>${t.dontConfuse ? `<div><b>انتبه:</b> ${fmtAr(t.dontConfuse)}</div>` : ''}</div>`).join('')}`:''}
  ${S.kb.causes.length ? `<h2>3. الأسباب والآليات</h2>${S.kb.causes.map(c=>`<div class="box"><b class="en">${esc(c.title)}</b><div>${fmtAr(c.ar)}</div></div>`).join('')}`:''}
  ${S.kb.funcs.length ? `<h2>4. الوظائف والأمثلة</h2>${S.kb.funcs.map(f=>`<div class="box"><b class="en">${esc(f.title)}</b><div>${fmtAr(f.ar)}</div></div>`).join('')}`:''}
  ${S.kb.lists.length ? `<h2>5. القوائم والأرقام</h2>${S.kb.lists.map(l=>`<div class="box"><b class="en">${esc(l.title)}</b><ul>${(l.items||[]).map(x=>`<li class="en">${esc(x)}</li>`).join('')}</ul><div>${fmtAr(l.ar)}</div></div>`).join('')}`:''}
  </body></html>`;
  let fr = document.getElementById('pdfFr'); if (fr) fr.remove();
  fr = document.createElement('iframe'); fr.id = 'pdfFr'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(fr);
  const d = fr.contentDocument || fr.contentWindow.document; d.open(); d.write(html); d.close();
  fr.onload = () => setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); }, 350);
}
