function openImageLightbox(src, meta = {}) {
  if (!src) return;
  let lb = $('#imgLightbox');
  if (lb) lb.remove();
  lb = document.createElement('div');
  lb.id = 'imgLightbox';
  lb.className = 'img-lightbox';
  lb.dataset.cardId = meta.cardId || '';
  lb.innerHTML = `
    <div class="lb-toolbar">
      <button type="button" class="lb-btn" id="lbZoomOut" title="تصغير">−</button>
      <span class="lb-pct" id="lbPct">100%</span>
      <button type="button" class="lb-btn" id="lbZoomIn" title="تكبير">+</button>
      <button type="button" class="lb-btn" id="lbReset" title="إعادة ضبط">1:1</button>
      <button type="button" class="lb-btn lb-mode" id="lbSelectMode" title="تحديد نص من السلايد للشرح">تحديد نص</button>
      <button type="button" class="lb-btn lb-mode" id="lbCropMode" title="قص جزء من السلايد للشرح">قص للشرح</button>
      <button type="button" class="lb-btn lb-mode" id="lbDrawMode" title="ارسم أو اكتب نوتس على السلايد">قلم / نوتس</button>
      <button type="button" class="lb-btn lb-close" id="btnCloseLb">${IC.x('sm')} <span>إغلاق</span></button>
    </div>
    <div class="lb-hint-bar hide" id="lbHintBar"></div>
    <div class="lb-draw-bar hide" id="lbDrawBar">
      <button type="button" class="lb-d-btn active" data-dtool="pen" title="قلم">قلم</button>
      <button type="button" class="lb-d-btn" data-dtool="hl" title="هايلايتر">تظليل</button>
      <span class="lb-d-sep"></span>
      <button type="button" class="lb-color active" data-dcol="#EF4444" style="background:#EF4444" title="أحمر"></button>
      <button type="button" class="lb-color" data-dcol="#2563EB" style="background:#2563EB" title="أزرق"></button>
      <button type="button" class="lb-color" data-dcol="#F59E0B" style="background:#F59E0B" title="أصفر"></button>
      <span class="lb-d-sep"></span>
      <button type="button" class="lb-d-btn" id="lbDrawUndo" title="تراجع">↶</button>
      <button type="button" class="lb-d-btn" id="lbDrawClear" title="مسح الكل">مسح</button>
      <button type="button" class="lb-d-btn lb-magic" id="lbDrawMagic" title="حوّل خط يدك لنص مرتب في ملاحظات السلايد">رتّب خطي ✨</button>
    </div>
    <div class="lb-stage" id="lbStage">
      <div class="lb-media-wrap" id="lbMediaWrap">
        <img src="${src}" alt="Zoomed Slide" id="lbImg" draggable="false">
        <div class="lb-text-layer" id="lbTextLayer"></div>
        <canvas class="lb-draw-canvas" id="lbDrawCanvas"></canvas>
        <div class="lb-crop-layer hide" id="lbCropLayer">
          <div class="lb-crop-box hide" id="lbCropBox"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(lb);

  const stage = $('#lbStage');
  const wrap = $('#lbMediaWrap');
  const imgEl = $('#lbImg');
  const pctEl = $('#lbPct');
  const textLayer = $('#lbTextLayer');
  const cropLayer = $('#lbCropLayer');
  const cropBox = $('#lbCropBox');
  const hintBar = $('#lbHintBar');
  const btnSelect = $('#lbSelectMode');
  const btnCrop = $('#lbCropMode');
  const btnDraw = $('#lbDrawMode');
  const drawCanvas = $('#lbDrawCanvas');
  const drawBar = $('#lbDrawBar');
  const drawCtx = drawCanvas.getContext('2d');
  const noteObj = (typeof getSlideNote === 'function') ? getSlideNote(meta.lec, meta.slide, meta.cardId) : { text: '', strokes: [] };
  let strokes = Array.isArray(noteObj.strokes) ? noteObj.strokes.map(s => ({ ...s, pts: s.pts.map(p => [...p]) })) : [];
  let drawTool = 'pen', drawColor = '#EF4444', drawSize = 'sm';

  const syncDrawCanvas = () => {
    const w = imgEl.clientWidth || 320;
    const h = imgEl.clientHeight || 240;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (drawCanvas.width !== Math.round(w * dpr) || drawCanvas.height !== Math.round(h * dpr)) {
      drawCanvas.width = Math.round(w * dpr);
      drawCanvas.height = Math.round(h * dpr);
    }
    if (typeof drawStrokesOnCanvas === 'function') {
      drawStrokesOnCanvas(drawCtx, drawCanvas.width, drawCanvas.height, strokes);
    }
  };
  if (imgEl.complete) setTimeout(syncDrawCanvas, 30);
  else imgEl.addEventListener('load', syncDrawCanvas, { once: true });

  let scale = 1, tx = 0, ty = 0;
  let mode = 'pan'; // 'pan' | 'select' | 'crop'
  let hasTextItems = false;

  const setMode = (nextMode) => {
    mode = (mode === nextMode) ? 'pan' : nextMode;
    lb.classList.toggle('lb-select-on', mode === 'select');
    lb.classList.toggle('lb-crop-on', mode === 'crop');
    lb.classList.toggle('lb-draw-on', mode === 'draw');
    btnSelect.classList.toggle('active', mode === 'select');
    btnCrop.classList.toggle('active', mode === 'crop');
    btnDraw.classList.toggle('active', mode === 'draw');
    cropLayer.classList.toggle('hide', mode !== 'crop');
    drawBar.classList.toggle('hide', mode !== 'draw');
    cropBox.classList.add('hide');

    if (mode === 'select') {
      hintBar.textContent = hasTextItems
        ? 'اسحب على أي كلمة أو جملة في السلايد عشان تترجمها أو تسأل الـ Tutor فوراً'
        : 'السلايد دي صورة (بدون نص قابل للتحديد) — اضغط «قص للشرح» وحدد أي جزء منها';
      hintBar.classList.remove('hide');
    } else if (mode === 'crop') {
      hintBar.textContent = 'اسحب مربع على الجزء اللي عايز تفهمه من السلايد وهنشرحهولك فوراً';
      hintBar.classList.remove('hide');
    } else if (mode === 'draw') {
      syncDrawCanvas();
      hintBar.classList.add('hide');
    } else {
      hintBar.classList.add('hide');
      window.getSelection?.()?.removeAllRanges();
      closeSelectionBar();
    }
  };

  // Load PDF Text Layer if this is a PDF slide
  if (meta.lec && meta.slide && window.SlideRenderer && SlideRenderer.getSlideTextItems) {
    SlideRenderer.getSlideTextItems(meta.lec, meta.slide).then(items => {
      if (!lb.isConnected) return;
      if (Array.isArray(items) && items.length) {
        hasTextItems = true;
        textLayer.innerHTML = items.map(it =>
          `<span class="lb-txt-span" style="left:${it.leftPct.toFixed(2)}%;top:${it.topPct.toFixed(2)}%;width:${it.widthPct.toFixed(2)}%;height:${it.heightPct.toFixed(2)}%">${esc(it.str)}</span>`
        ).join('');
        // Scale font-size dynamically to fit box height once image renders
        const fitSpans = () => {
          const h = imgEl.clientHeight || 300;
          textLayer.querySelectorAll('.lb-txt-span').forEach((sp, i) => {
            const px = Math.max(8, (items[i].heightPct / 100) * h * 0.88);
            sp.style.fontSize = px.toFixed(1) + 'px';
          });
        };
        if (imgEl.complete) fitSpans();
        else imgEl.addEventListener('load', fitSpans, { once: true });
      }
    }).catch(() => {});
  }

  const applyTransform = () => {
    scale = Math.max(1, Math.min(4.5, scale));
    if (scale === 1) { tx = 0; ty = 0; }
    wrap.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    pctEl.textContent = Math.round(scale * 100) + '%';
  };

  $('#lbZoomIn').onclick = () => { scale += 0.5; applyTransform(); };
  $('#lbZoomOut').onclick = () => { scale -= 0.5; applyTransform(); };
  $('#lbReset').onclick = () => { scale = 1; tx = 0; ty = 0; applyTransform(); };
  btnSelect.onclick = () => setMode('select');
  btnCrop.onclick = () => setMode('crop');
  btnDraw.onclick = () => setMode('draw');
  const closeLb = () => {
    closeSelectionBar();
    closeTermPopover();
    lb.remove();
    if (typeof refreshVisibleSlideAnnotations === 'function') refreshVisibleSlideAnnotations();
  };
  $('#btnCloseLb').onclick = closeLb;

  // Draw toolbar controls
  drawBar.querySelectorAll('[data-dtool]').forEach(b => b.onclick = () => {
    drawTool = b.dataset.dtool;
    drawBar.querySelectorAll('[data-dtool]').forEach(x => x.classList.toggle('active', x === b));
  });
  drawBar.querySelectorAll('[data-dcol]').forEach(b => b.onclick = () => {
    drawColor = b.dataset.dcol;
    drawBar.querySelectorAll('[data-dcol]').forEach(x => x.classList.toggle('active', x === b));
  });
  $('#lbDrawUndo').onclick = () => {
    if (!strokes.length) return;
    strokes.pop();
    if (typeof setSlideNoteStrokes === 'function') setSlideNoteStrokes(meta.lec, meta.slide, meta.cardId, strokes);
    syncDrawCanvas();
  };
  $('#lbDrawClear').onclick = () => {
    if (!strokes.length) return;
    strokes = [];
    if (typeof setSlideNoteStrokes === 'function') setSlideNoteStrokes(meta.lec, meta.slide, meta.cardId, strokes);
    syncDrawCanvas();
    showToast('تم مسح الرسم من السلايد');
  };
  $('#lbDrawMagic').onclick = async () => {
    const btn = $('#lbDrawMagic');
    if (!strokes.length) { showToast('اكتب ملحوظة بالقلم الأول عشان نرتبها', 'err'); return; }
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'جاري الترتيب...';
    try {
      const txt = await convertStrokesToText(strokes);
      const curNote = getSlideNote(meta.lec, meta.slide, meta.cardId);
      const merged = curNote.text ? (curNote.text.trim() + '\n' + txt) : txt;
      setSlideNoteText(meta.lec, meta.slide, meta.cardId, merged);
      showToast('تم ترتيب خط يدك وحفظه في «ملاحظاتي على السلايد» ✓', 'ok');
    } catch (err) {
      showToast(err?.message || 'تعذر قراءة خط اليد', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  };

  // Pointer Events Freehand Drawing (Stylus + Touch + Mouse, normalized 0..1)
  let activeStroke = null;
  let activePointerId = null;
  drawCanvas.addEventListener('pointerdown', e => {
    if (mode !== 'draw') return;
    if (activePointerId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    drawCanvas.setPointerCapture(e.pointerId);
    activePointerId = e.pointerId;
    const rect = drawCanvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    activeStroke = { tool: drawTool, color: drawColor, size: drawSize, pts: [[+nx.toFixed(4), +ny.toFixed(4), +(e.pressure || 0.5).toFixed(2)]] };
    strokes.push(activeStroke);
    syncDrawCanvas();
  });
  drawCanvas.addEventListener('pointermove', e => {
    if (!activeStroke || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const rect = drawCanvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const last = activeStroke.pts[activeStroke.pts.length - 1];
    if (Math.hypot(nx - last[0], ny - last[1]) < 0.0025) return;
    activeStroke.pts.push([+nx.toFixed(4), +ny.toFixed(4), +(e.pressure || 0.5).toFixed(2)]);
    syncDrawCanvas();
  });
  const finishStroke = e => {
    if (!activeStroke || e.pointerId !== activePointerId) return;
    activeStroke = null;
    activePointerId = null;
    if (typeof setSlideNoteStrokes === 'function') setSlideNoteStrokes(meta.lec, meta.slide, meta.cardId, strokes);
  };
  drawCanvas.addEventListener('pointerup', finishStroke);
  drawCanvas.addEventListener('pointercancel', finishStroke);
  stage.onclick = e => { if (e.target === stage && scale === 1 && mode === 'pan') lb.remove(); };

  // Tap a word in Select Mode -> Instant Translation Popover
  textLayer.addEventListener('click', e => {
    if (mode !== 'select') return;
    if (window.getSelection && !window.getSelection().isCollapsed) return;
    const sp = e.target.closest('.lb-txt-span');
    if (sp && sp.textContent.trim().length >= 2) {
      showTermPopover(sp.textContent.trim(), meta.cardId || '', sp.getBoundingClientRect());
    }
  });

  // Crop-to-Ask Region Selection (works on scanned slides, diagrams & equations!)
  let cropStart = null;
  const getCropPt = (ev) => {
    const rect = cropLayer.getBoundingClientRect();
    const p = ev.touches ? ev.touches[0] : (ev.changedTouches ? ev.changedTouches[0] : ev);
    return {
      x: Math.max(0, Math.min(rect.width, p.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, p.clientY - rect.top)),
      w: rect.width,
      h: rect.height
    };
  };

  const onCropStart = (ev) => {
    if (mode !== 'crop') return;
    ev.preventDefault();
    cropStart = getCropPt(ev);
    cropBox.style.left = cropStart.x + 'px';
    cropBox.style.top = cropStart.y + 'px';
    cropBox.style.width = '0px';
    cropBox.style.height = '0px';
    cropBox.classList.remove('hide');
  };

  const onCropMove = (ev) => {
    if (!cropStart || mode !== 'crop') return;
    ev.preventDefault();
    const cur = getCropPt(ev);
    const x = Math.min(cropStart.x, cur.x);
    const y = Math.min(cropStart.y, cur.y);
    const w = Math.abs(cur.x - cropStart.x);
    const h = Math.abs(cur.y - cropStart.y);
    cropBox.style.left = x + 'px';
    cropBox.style.top = y + 'px';
    cropBox.style.width = w + 'px';
    cropBox.style.height = h + 'px';
  };

  const onCropEnd = async (ev) => {
    if (!cropStart || mode !== 'crop') return;
    const cur = getCropPt(ev);
    const x = Math.min(cropStart.x, cur.x);
    const y = Math.min(cropStart.y, cur.y);
    const w = Math.abs(cur.x - cropStart.x);
    const h = Math.abs(cur.y - cropStart.y);
    const boxW = cropStart.w, boxH = cropStart.h;
    cropStart = null;
    if (w < 18 || h < 14) { cropBox.classList.add('hide'); return; }

    try {
      hintBar.textContent = 'جاري قراءة الجزء المحدد وإرساله للـ Tutor...';
      const natW = imgEl.naturalWidth || imgEl.width;
      const natH = imgEl.naturalHeight || imgEl.height;
      const sx = Math.max(0, Math.floor((x / boxW) * natW));
      const sy = Math.max(0, Math.floor((y / boxH) * natH));
      const sw = Math.max(20, Math.floor((w / boxW) * natW));
      const sh = Math.max(20, Math.floor((h / boxH) * natH));
      const c = document.createElement('canvas');
      const maxD = 1000;
      const r = Math.min(1, maxD / Math.max(sw, sh));
      c.width = Math.round(sw * r);
      c.height = Math.round(sh * r);
      c.getContext('2d').drawImage(imgEl, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const b64 = c.toDataURL('image/jpeg', 0.82).split(',')[1];
      c.width = 0; c.height = 0;

      const ocrTxt = await ocrSlideSmart(b64, meta.slide || 1, 'Selected Region');
      if (!ocrTxt || ocrTxt.length < 2) {
        showToast('لم نجد نصاً واضحاً في الجزء المحدد — جرّب تحديد مساحة أكبر', 'err');
        setMode('crop');
        return;
      }
      lb.remove();
      if (meta.cardId) {
        openTutorForCard(meta.cardId, `اشرحلي الجزء ده من السلايد ببساطة وبالتفصيل:
"${ocrTxt}"`);
      } else {
        showTermPopover(ocrTxt, '', null);
      }
    } catch (err) {
      showToast(err?.message || 'تعذر قراءة الجزء المحدد', 'err');
      cropBox.classList.add('hide');
    }
  };

  cropLayer.addEventListener('mousedown', onCropStart);
  cropLayer.addEventListener('mousemove', onCropMove);
  cropLayer.addEventListener('mouseup', onCropEnd);
  cropLayer.addEventListener('touchstart', onCropStart, { passive: false });
  cropLayer.addEventListener('touchmove', onCropMove, { passive: false });
  cropLayer.addEventListener('touchend', onCropEnd, { passive: false });

  // Mouse wheel zoom (Laptop / Desktop)
  stage.addEventListener('wheel', e => {
    if (mode === 'crop' || mode === 'draw') return;
    e.preventDefault();
    scale += e.deltaY < 0 ? 0.3 : -0.3;
    applyTransform();
  }, { passive: false });

  // Double-tap / Double-click zoom toggle
  let lastTap = 0;
  stage.addEventListener('dblclick', () => {
    if (mode !== 'pan') return;
    scale = scale > 1.2 ? 1 : 2.3;
    applyTransform();
  });

  // Real 2-Finger Pinch-to-Zoom + 1-Finger Pan (Mobile & iPad)
  let pinchDist0 = 0, pinchScale0 = 1;
  let dragOn = false, dragX0 = 0, dragY0 = 0, startTx = 0, startTy = 0;

  stage.addEventListener('touchstart', e => {
    if (mode === 'crop' || mode === 'draw') return;
    if (e.touches.length === 2) {
      dragOn = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist0 = Math.hypot(dx, dy) || 1;
      pinchScale0 = scale;
    } else if (e.touches.length === 1 && mode === 'pan') {
      const now = Date.now();
      if (now - lastTap < 280) {
        scale = scale > 1.2 ? 1 : 2.3;
        applyTransform();
        lastTap = 0;
        return;
      }
      lastTap = now;
      if (scale > 1) {
        dragOn = true;
        dragX0 = e.touches[0].clientX;
        dragY0 = e.touches[0].clientY;
        startTx = tx; startTy = ty;
      }
    }
  }, { passive: true });

  stage.addEventListener('touchmove', e => {
    if (mode === 'crop' || mode === 'draw') return;
    if (e.touches.length === 2 && pinchDist0 > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      scale = pinchScale0 * (dist / pinchDist0);
      applyTransform();
    } else if (e.touches.length === 1 && dragOn && scale > 1 && mode === 'pan') {
      e.preventDefault();
      tx = startTx + (e.touches[0].clientX - dragX0);
      ty = startTy + (e.touches[0].clientY - dragY0);
      applyTransform();
    }
  }, { passive: false });

  stage.addEventListener('touchend', () => {
    dragOn = false;
    pinchDist0 = 0;
  }, { passive: true });
}
