function openImageLightbox(src) {
  if (!src) return;
  let lb = $('#imgLightbox');
  if (lb) lb.remove();
  lb = document.createElement('div');
  lb.id = 'imgLightbox';
  lb.className = 'img-lightbox';
  lb.innerHTML = `
    <div class="lb-toolbar">
      <button type="button" class="lb-btn" id="lbZoomOut" title="تصغير">−</button>
      <span class="lb-pct" id="lbPct">100%</span>
      <button type="button" class="lb-btn" id="lbZoomIn" title="تكبير">+</button>
      <button type="button" class="lb-btn" id="lbReset" title="إعادة ضبط">1:1</button>
      <button type="button" class="lb-btn lb-close" id="btnCloseLb">${IC.x('sm')} <span>إغلاق</span></button>
    </div>
    <div class="lb-stage" id="lbStage">
      <img src="${src}" alt="Zoomed Slide" id="lbImg" draggable="false">
    </div>`;
  document.body.appendChild(lb);

  const stage = $('#lbStage');
  const imgEl = $('#lbImg');
  const pctEl = $('#lbPct');
  let scale = 1, tx = 0, ty = 0;

  const applyTransform = () => {
    scale = Math.max(1, Math.min(4.5, scale));
    if (scale === 1) { tx = 0; ty = 0; }
    imgEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    pctEl.textContent = Math.round(scale * 100) + '%';
  };

  $('#lbZoomIn').onclick = () => { scale += 0.5; applyTransform(); };
  $('#lbZoomOut').onclick = () => { scale -= 0.5; applyTransform(); };
  $('#lbReset').onclick = () => { scale = 1; tx = 0; ty = 0; applyTransform(); };
  $('#btnCloseLb').onclick = () => lb.remove();
  stage.onclick = e => { if (e.target === stage && scale === 1) lb.remove(); };

  // Mouse wheel zoom (Laptop / Desktop)
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    scale += e.deltaY < 0 ? 0.3 : -0.3;
    applyTransform();
  }, { passive: false });

  // Double-tap / Double-click zoom toggle
  let lastTap = 0;
  stage.addEventListener('dblclick', () => {
    scale = scale > 1.2 ? 1 : 2.3;
    applyTransform();
  });

  // Real 2-Finger Pinch-to-Zoom + 1-Finger Pan (Mobile & iPad)
  let pinchDist0 = 0, pinchScale0 = 1;
  let dragOn = false, dragX0 = 0, dragY0 = 0, startTx = 0, startTy = 0;

  stage.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      dragOn = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDist0 = Math.hypot(dx, dy) || 1;
      pinchScale0 = scale;
    } else if (e.touches.length === 1) {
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
    if (e.touches.length === 2 && pinchDist0 > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      scale = pinchScale0 * (dist / pinchDist0);
      applyTransform();
    } else if (e.touches.length === 1 && dragOn && scale > 1) {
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
