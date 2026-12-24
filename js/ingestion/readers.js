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

    if (hasFigure && slideImgs && Object.keys(slideImgs).length < 180) {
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
