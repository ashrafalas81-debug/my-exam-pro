/* ==================== ON-DEMAND PDF SLIDE RENDERER (ZERO RAM BLOAT, ALL GROUPS RELIABLE) ==================== */
const SlideRenderer = (() => {
  const docCache = new Map();     // pdfBinKey -> PDFDocumentProxy (max 3)
  const docInflight = new Map();  // pdfBinKey -> Promise<PDFDocumentProxy>
  const imgCache = new Map();     // `${binKey}_${pageNum}_${scale}` -> dataUrl (max 45)
  const inflight = new Map();

  async function getDoc(binKey) {
    if (!binKey || !window.pdfjsLib) return null;
    if (docCache.has(binKey)) return docCache.get(binKey);
    if (docInflight.has(binKey)) return docInflight.get(binKey);

    const job = (async () => {
      try {
        const buf = await DB.get(binKey);
        if (!buf) return null;
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const dataCopy = buf instanceof ArrayBuffer
          ? new Uint8Array(buf.slice(0))
          : (buf instanceof Uint8Array ? new Uint8Array(buf) : new Uint8Array(buf));
        const doc = await pdfjsLib.getDocument({ data: dataCopy }).promise;
        if (docCache.size >= 3) {
          const oldestKey = docCache.keys().next().value;
          try { docCache.get(oldestKey)?.destroy(); } catch {}
          docCache.delete(oldestKey);
        }
        docCache.set(binKey, doc);
        return doc;
      } catch {
        return null;
      } finally {
        docInflight.delete(binKey);
      }
    })();
    docInflight.set(binKey, job);
    return job;
  }

  function resolveBinKey(lecId) {
    if (!S.pdfBinKeys) return '';
    if (S.pdfBinKeys[lecId]) return S.pdfBinKeys[lecId];
    const keys = Object.values(S.pdfBinKeys).filter(Boolean);
    return keys.length === 1 ? keys[0] : '';
  }

  async function getSlideUrl(lecId, slideNum, scale = null) {
    const binKey = resolveBinKey(lecId);
    const pNum = parseInt(slideNum, 10);
    if (!binKey || !pNum || pNum < 1) return '';
    const realScale = scale || (window.innerWidth < 768 ? 1.1 : 1.3);
    const cacheKey = `${binKey}_${pNum}_${realScale}`;
    if (imgCache.has(cacheKey)) {
      const v = imgCache.get(cacheKey);
      imgCache.delete(cacheKey);
      imgCache.set(cacheKey, v);
      return v;
    }
    if (inflight.has(cacheKey)) return inflight.get(cacheKey);

    const job = (async () => {
      try {
        const doc = await getDoc(binKey);
        if (!doc || pNum > doc.numPages) return '';
        const page = await doc.getPage(pNum);
        const vp = page.getViewport({ scale: realScale });
        const c = document.createElement('canvas');
        c.width = vp.width;
        c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const url = c.toDataURL('image/jpeg', 0.80);
        c.width = 0; c.height = 0;
        if (imgCache.size >= 45) imgCache.delete(imgCache.keys().next().value);
        imgCache.set(cacheKey, url);
        return url;
      } catch {
        return '';
      } finally {
        inflight.delete(cacheKey);
      }
    })();
    inflight.set(cacheKey, job);
    return job;
  }

  function hydrateVisibleSlides() {
    const slots = document.querySelectorAll('.live-slide-slot[data-lec][data-slide]');
    slots.forEach(slot => {
      if (slot.dataset.hydrated === '1') return;
      slot.dataset.hydrated = '1';
      const lec = slot.dataset.lec;
      const slide = parseInt(slot.dataset.slide, 10);
      const fallbackUrl = slot.dataset.fallback || '';

      getSlideUrl(lec, slide).then(url => {
        const finalUrl = url || fallbackUrl;
        if (!slot.isConnected) return;
        if (!finalUrl) {
          slot.classList.add('hide');
          return;
        }
        const cardId = slot.closest('.ccard[data-card-id]')?.dataset.cardId || '';
        const inkSvg = (typeof renderInkSvgOverlay === 'function') ? renderInkSvgOverlay(lec, slide, cardId) : '';
        slot.innerHTML = `
          <div class="live-slide-bar">
            <span>السلايد الأصلية · Slide ${slide}</span>
            <span class="live-slide-zoom-hint">اضغط للتكبير أو الرسم ✏️</span>
          </div>
          <div class="live-slide-media">
            <img src="${finalUrl}" alt="Slide ${slide}" loading="lazy">
            ${inkSvg}
          </div>`;
        slot.classList.remove('loading');
      });
    });
  }

  function clear() {
    docCache.forEach(d => { try { d.destroy(); } catch {} });
    docCache.clear();
    docInflight.clear();
    imgCache.clear();
  }

  function prefetchSlide(lecId, slideNum) {
    if (!lecId || !slideNum) return;
    getSlideUrl(lecId, slideNum).catch(() => {});
  }

  const textCache = new Map();

  async function getSlideTextItems(lecId, slideNum) {
    const binKey = resolveBinKey(lecId);
    const pNum = parseInt(slideNum, 10);
    if (!binKey || !pNum || pNum < 1) return [];
    const tKey = `${binKey}_${pNum}`;
    if (textCache.has(tKey)) return textCache.get(tKey);
    try {
      const doc = await getDoc(binKey);
      if (!doc || pNum > doc.numPages) return [];
      const page = await doc.getPage(pNum);
      const vp = page.getViewport({ scale: 1.0 });
      const tc = await page.getTextContent();
      const out = [];
      for (const it of (tc.items || [])) {
        if (!it || !it.str || !it.str.trim()) continue;
        const tx = pdfjsLib.Util.transform(vp.transform, it.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(it.height) || 10;
        const x = tx[4];
        const y = tx[5] - fontHeight * 0.85;
        const w = (it.width || (it.str.length * fontHeight * 0.5));
        out.push({
          str: it.str,
          leftPct: Math.max(0, Math.min(99, (x / vp.width) * 100)),
          topPct: Math.max(0, Math.min(99, (y / vp.height) * 100)),
          widthPct: Math.max(1, Math.min(100, (w / vp.width) * 100)),
          heightPct: Math.max(1.2, Math.min(25, (fontHeight * 1.15 / vp.height) * 100))
        });
      }
      if (textCache.size >= 40) textCache.delete(textCache.keys().next().value);
      textCache.set(tKey, out);
      return out;
    } catch {
      return [];
    }
  }

  return { getSlideUrl, getSlideTextItems, prefetchSlide, hydrateVisibleSlides, clear };
})();
