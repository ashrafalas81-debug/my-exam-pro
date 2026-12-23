// Module 6: App Shell, Chrome, Settings Modal, Router & Boot
/* ==================== INIT CHROME ==================== */
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('mia_exam_theme', t);
  $('#btnTheme').innerHTML = t === 'dark' ? IC.sun('sm') : IC.moon('sm');
}
applyTheme(localStorage.getItem('mia_exam_theme') || 'light');
$('#btnTheme').onclick = () => applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');

$('#brandLogo').innerHTML = IC.logo('sm');
$('#btnSettings').innerHTML = IC.sliders('sm');
$('#btnToggleSb').innerHTML = `${IC.folder('sm')} <span>محاضراتي</span>`;
$('#sbTitle').innerHTML = `${IC.folder('sm')} <span>محاضراتي</span>`;
$('#sbNewBtn').innerHTML = IC.plus('sm');
$('#sbCloseBtn').innerHTML = IC.x('sm');
$('#closeSettings').innerHTML = IC.x('sm');
$('#exitModalIcon').innerHTML = IC.logOut('lg');

function toggleSidebar(force) {
  const sb = $('#sidebar'), ov = $('#sbOverlay');
  const open = typeof force === 'boolean' ? force : !sb.classList.contains('open');
  sb.classList.toggle('open', open);
  ov.classList.toggle('open', open);
}
$('#btnToggleSb').onclick = () => toggleSidebar();
$('#sbOverlay').onclick = () => toggleSidebar(false);
$('#sbCloseBtn').onclick = () => toggleSidebar(false);

/* ==================== EXIT WARNING POPUP ==================== */
let pendingExitAction = null;
function promptLeave(title, desc, onConfirm) {
  $('#exitModalTitle').textContent = title;
  $('#exitModalDesc').textContent = desc;
  pendingExitAction = onConfirm;
  $('#exitModal').classList.remove('hide');
}
$('#exitCancelBtn').onclick = () => { $('#exitModal').classList.add('hide'); pendingExitAction = null; };
$('#exitConfirmBtn').onclick = () => {
  $('#exitModal').classList.add('hide');
  const fn = pendingExitAction; pendingExitAction = null;
  if (fn) fn();
};
$('#exitModal').onclick = e => { if (e.target === $('#exitModal')) $('#exitCancelBtn').click(); };

let isEngineeringBusy = false;
window.addEventListener('beforeunload', e => {
  if (isEngineeringBusy || (activeQuiz && !activeQuiz.done)) {
    e.preventDefault();
    e.returnValue = '';
  }
});

/* ==================== SETTINGS & ADMIN COST MODAL ==================== */
function renderAdminCost() {
  const egp = (adminUsage.usd * 50).toFixed(2);
  $('#adminCostGrid').innerHTML = `
    <div class="admin-stat"><small>إجمالي التوكنز</small><b>${(adminUsage.promptTokens + adminUsage.completionTokens).toLocaleString()}</b></div>
    <div class="admin-stat"><small>عدد الطلبات</small><b>${adminUsage.calls}</b></div>
    <div class="admin-stat"><small>التكلفة التقريبية (USD)</small><b>$${adminUsage.usd.toFixed(4)}</b></div>
    <div class="admin-stat"><small>بالمصري (تقريبياً)</small><b>${egp} ج.م</b></div>`;
}

$('#btnSettings').onclick = () => {
  $('#mEngineMode').value = cfg.engineMode || 'dual_auto';
  $('#mOrKey').value = cfg.orKey || '';
  $('#mGemKey').value = cfg.gemKey || '';
  $('#mOrPrimary').value = cfg.orPrimary || 'google/gemini-3.1-flash-lite-preview';
  $('#mOrFallback1').value = cfg.orFallback1 || 'google/gemini-2.5-flash-lite';
  $('#mGemPrimary').value = cfg.gemPrimary || 'gemini-flash-lite-latest';
  $('#mOrVis').value = cfg.orVisionPrimary || 'google/gemini-3.1-flash-lite-preview';
  renderAdminCost();
  $('#settingsModal').classList.remove('hide');
};
$('#closeSettings').onclick = () => $('#settingsModal').classList.add('hide');
$('#settingsModal').onclick = e => { if (e.target === $('#settingsModal')) $('#settingsModal').classList.add('hide'); };
$('#btnResetCost').onclick = () => {
  adminUsage = { promptTokens: 0, completionTokens: 0, calls: 0, usd: 0 };
  saveAdminUsage(); renderAdminCost();
};
$('#saveSettingsBtn').onclick = async () => {
  cfg.engineMode = $('#mEngineMode').value || 'dual_auto';
  cfg.orKey = $('#mOrKey').value.trim();
  cfg.gemKey = $('#mGemKey').value.trim();
  cfg.orPrimary = $('#mOrPrimary').value;
  cfg.orFallback1 = $('#mOrFallback1').value;
  cfg.gemPrimary = $('#mGemPrimary').value;
  cfg.orVisionPrimary = $('#mOrVis').value.trim() || 'google/gemini-3.1-flash-lite-preview';
  for (const k in modelCooldowns) delete modelCooldowns[k];
  await saveCfg();
  $('#settingsModal').classList.add('hide');
  showToast('تم حفظ الإعدادات والمفاتيح', 'ok');
};

/* ==================== TOPBAR BACK BUTTON & ISOLATED ROUTER ==================== */
function getParentView(v) {
  if (v === 'upload' && S.lectures.length > 0) return 'hub';
  if (v === 'rev_groups' || v === 'train_setup' || v === 'exams_list' || v === 'exam_points') return 'hub';
  if (v === 'rev_shelves') return 'rev_groups';
  return null;
}

function updateTopBackButton() {
  const btn = $('#btnTopBack');
  if (!btn) return;
  const parent = getParentView(S.view);
  if (parent) {
    btn.classList.remove('hide');
    btn.innerHTML = `${IC.arrowR('sm')} <span>رجوع</span>`;
    btn.onclick = () => {
      if (isEngineeringBusy) {
        promptLeave('جاري تجهيز المحاضرة', 'هل تريد إيقاف التجهيز والعودة؟', () => {
          isEngineeringBusy = false; goView(parent);
        });
      } else {
        goView(parent);
      }
    };
  } else {
    btn.classList.add('hide');
  }
}

function render() {
  clearTransientOverlays();
  renderSidebar();
  updateTopBackButton();

  if (activeQuiz && Array.isArray(activeQuiz.qs) && activeQuiz.qs.length) { renderActiveQuiz(); return; }
  if (activeGroup && Array.isArray(activeGroup.cards) && activeGroup.cards.length) { renderActiveGroup(); return; }
  activeQuiz = null;
  activeGroup = null;
  document.body.classList.remove('fs-mode');

  if (S.view === 'upload' || !S.lectures.length) {
    viewUpload();
  } else if (S.view === 'hub') {
    viewHub();
  } else if (S.view === 'rev_groups') {
    viewRevGroups();
  } else if (S.view === 'rev_shelves') {
    viewRevShelves();
  } else if (S.view === 'train_setup') {
    viewTrainSetup();
  } else if (S.view === 'exams_list') {
    viewExamsList();
  } else if (S.view === 'exam_points') {
    viewExamPoints();
  } else {
    viewHub();
  }
  window.scrollTo(0, 0);
}

/* ==================== BOOT, PWA & GLOBAL INTERACTIONS ==================== */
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


/* ==================== v42 INSTANT TAP-TO-TRANSLATE & SELECTION POPOVER ==================== */
let termTransCache = {};
let selBarEl = null;
let popEl = null;

async function loadTermCache() {
  const saved = await DB.get('term_trans_v43');
  if (saved && typeof saved === 'object') termTransCache = saved;
}

function speakEnglishTerm(text) {
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  } catch {}
}

function closeTermPopover() {
  if (popEl) { popEl.remove(); popEl = null; }
}

function closeSelectionBar() {
  if (selBarEl) { selBarEl.remove(); selBarEl = null; }
}

async function showTermPopover(text, cardId, anchorRect) {
  closeSelectionBar();
  closeTermPopover();
  const clean = String(text || '').trim().slice(0, 220);
  if (!clean) return;

  const card = cardId ? (S.cards.find(c => c.id === cardId) || getTrickCards(S.kb).find(c => c.id === cardId) || getCompCards(S.kb).find(c => c.id === cardId)) : null;
  const cacheKey = `${clean.toLowerCase()}::${card?.title || ''}`;

  popEl = document.createElement('div');
  popEl.className = 'term-popover anim-in';
  popEl.innerHTML = `
    <div class="tp-head">
      <b class="en" style="font-size:13.5px;color:var(--pri)">${esc(clean.length > 52 ? clean.slice(0, 52) + '…' : clean)}</b>
      <div class="flex" style="gap:4px">
        <button type="button" class="tp-ic-btn" id="tpSpeakBtn" title="نطق">${IC.vol('sm')}</button>
        <button type="button" class="tp-ic-btn" id="tpCloseBtn" title="إغلاق">${IC.x('sm')}</button>
      </div>
    </div>
    <div class="tp-body" id="tpBody">
      <div class="flex" style="gap:8px;color:var(--mut);font-size:13px"><span class="gen-spinner"></span><span>جاري الشرح والترجمة...</span></div>
    </div>
    ${card ? `<div class="tp-foot"><button type="button" class="btn sm soft" id="tpAskTutor" style="width:100%;min-height:34px;font-size:12.5px">${IC.msg('sm')} <span>اسأل الـ Tutor بالتفصيل</span></button></div>` : ''}`;

  document.body.appendChild(popEl);

  // Position cleanly near anchorRect while staying inside viewport
  const vw = window.innerWidth, vh = window.innerHeight;
  const pw = Math.min(340, vw - 24);
  popEl.style.width = pw + 'px';
  let left = anchorRect ? (anchorRect.left + anchorRect.width / 2 - pw / 2) : (vw - pw) / 2;
  left = Math.max(12, Math.min(vw - pw - 12, left));
  let top = anchorRect ? (anchorRect.bottom + 10) : (vh * 0.25);
  if (top + 190 > vh) top = Math.max(16, (anchorRect ? anchorRect.top - 175 : vh * 0.2));
  popEl.style.left = left + 'px';
  popEl.style.top = top + 'px';

  $('#tpSpeakBtn').onclick = () => speakEnglishTerm(clean);
  $('#tpCloseBtn').onclick = closeTermPopover;
  if ($('#tpAskTutor') && card) {
    $('#tpAskTutor').onclick = () => {
      closeTermPopover();
      openTutorForCard(card.id, `ممكن تشرحلي الجزء ده بالتفصيل وبمثال بسيط: "${clean}"`);
    };
  }

  const renderMeaning = (obj) => {
    const b = $('#tpBody');
    if (!b || !popEl) return;
    if (typeof obj === 'string') {
      b.innerHTML = `<div style="font-size:13.5px;line-height:1.65">${fmtAr(obj)}</div>`;
      return;
    }
    b.innerHTML = `
      <div class="tp-direct">${esc(obj.meaning || '')}</div>
      ${obj.note ? `<div class="tp-note">${fmtAr(obj.note)}</div>` : ''}`;
  };

  if (termTransCache[cacheKey]) {
    renderMeaning(termTransCache[cacheKey]);
    return;
  }

  try {
    const prompt = `Give the EXACT, direct Arabic medical meaning of the term/phrase below, PLUS one ultra-short Egyptian Arabic clarification (max 14 words) tied to the lecture context.
Example for "Healing": {"meaning":"الاستشفاء / التئام الجروح","note":"عملية تعويض الأنسجة التالفة بعد الإصابة."}
Return JSON ONLY: {"meaning":"المعنى العربي المباشر (1 إلى 4 كلمات)","note":"توضيح مصري قصير جداً في سطر واحد"}
TERM: "${clean}"
${card ? `CONTEXT: ${card.title} — ${card.en.slice(0, 220)}` : ''}`;
    const res = await callAI(prompt, true, 130, null, 14000);
    const entry = (res && res.meaning) ? { meaning: cleanTxt(res.meaning), note: cleanTxt(res.note || '') } : { meaning: cleanTxt(String(res || '')), note: '' };
    termTransCache[cacheKey] = entry;
    const keys = Object.keys(termTransCache);
    if (keys.length > 250) keys.slice(0, keys.length - 250).forEach(k => delete termTransCache[k]);
    DB.set('term_trans_v43', termTransCache);
    renderMeaning(entry);
  } catch {
    const b = $('#tpBody');
    if (b && popEl) b.innerHTML = `<div class="mut">تعذر الترجمة الآن — حاول مرة أخرى.</div>`;
  }
}

// Show floating action bar when user highlights a phrase/sentence inside any study card
function handleTextSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) { closeSelectionBar(); return; }
  const txt = sel.toString().trim();
  if (txt.length < 3 || txt.length > 240) { closeSelectionBar(); return; }

  const anchorNode = sel.anchorNode;
  const el = anchorNode && anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
  const cardEl = el ? el.closest('.ccard[data-card-id]') : null;
  if (!cardEl || el.closest('.tutor-overlay, .term-popover, .modal-bg')) { closeSelectionBar(); return; }

  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return;

  const cardId = cardEl.dataset.cardId;
  closeSelectionBar();
  selBarEl = document.createElement('div');
  selBarEl.className = 'sel-float-bar anim-in';
  selBarEl.innerHTML = `
    <button type="button" class="sel-btn pri" id="selTransBtn">${IC.translate('sm')} <span>ترجمة سريعة</span></button>
    <button type="button" class="sel-btn" id="selAskBtn">${IC.msg('sm')} <span>اسأل الـ Tutor</span></button>`;
  document.body.appendChild(selBarEl);

  const vw = window.innerWidth;
  const bw = 248;
  const left = Math.max(10, Math.min(vw - bw - 10, rect.left + rect.width / 2 - bw / 2));
  const top = Math.max(12, rect.top - 48);
  selBarEl.style.left = left + 'px';
  selBarEl.style.top = top + 'px';

  $('#selTransBtn').onmousedown = e => e.preventDefault();
  $('#selAskBtn').onmousedown = e => e.preventDefault();
  $('#selTransBtn').onclick = () => {
    window.getSelection()?.removeAllRanges();
    showTermPopover(txt, cardId, rect);
  };
  $('#selAskBtn').onclick = () => {
    window.getSelection()?.removeAllRanges();
    closeSelectionBar();
    openTutorForCard(cardId, `مش فاهم السطر ده، ممكن تشرحهولي ببساطة: "${txt}"`);
  };
}

let selTimer = null;
document.addEventListener('selectionchange', () => {
  clearTimeout(selTimer);
  selTimer = setTimeout(handleTextSelection, 260);
});

// Single consolidated global click listener
document.addEventListener('click', e => {
  if (popEl && !e.target.closest('.term-popover') && !e.target.closest('.en-inline')) {
    closeTermPopover();
  }
  const enTerm = e.target.closest('.ccard[data-card-id] .en-inline');
  if (enTerm && (!window.getSelection || window.getSelection().isCollapsed)) {
    const cardEl = enTerm.closest('.ccard[data-card-id]');
    showTermPopover(enTerm.textContent.trim(), cardEl?.dataset.cardId, enTerm.getBoundingClientRect());
    return;
  }
  const img = e.target.closest('.slide-img-wrap img, .spotter-img-wrap img, .live-slide-slot img');
  if (img && img.src) { openImageLightbox(img.src); return; }

  const askBtn = e.target.closest('[data-ask-card]');
  if (askBtn) { openTutorForCard(askBtn.dataset.askCard); return; }

  const delBtn = e.target.closest('[data-del-card]');
  if (!delBtn) return;
  const id = delBtn.dataset.delCard;
  if (!confirm('حذف هذا الكارت؟')) return;
  S.cards = S.cards.filter(c => c.id !== id);
  S.flaggedIds = S.flaggedIds.filter(x => x !== id);
  S.wrongIds = S.wrongIds.filter(x => x !== id);
  for (const k of ['defs', 'comps', 'tricks', 'causes', 'funcs', 'lists']) {
    if (Array.isArray(S.kb[k])) S.kb[k] = S.kb[k].filter(x => x.id !== id);
  }
  if (activeGroup) {
    activeGroup.cards = activeGroup.cards.filter(c => c.id !== id);
    if (!activeGroup.cards.length) {
      activeGroup = null; S.savedGroup = null; saveState(true);
      document.body.classList.remove('fs-mode'); render(); return;
    }
    if (activeGroup.idx >= activeGroup.cards.length) activeGroup.idx = activeGroup.cards.length - 1;
    saveState(true); renderActiveGroup();
  } else {
    saveState(true); render();
  }
});

// Single consolidated global keyboard shortcut listener
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if ($('#imgLightbox')) { $('#imgLightbox').remove(); return; }
    if (popEl) { closeTermPopover(); return; }
    if (activeTutorCard) { closeTutorOverlay(); return; }
    if (activeQuiz && activeQuiz.showInfo) { activeQuiz.showInfo = false; renderActiveQuiz(); return; }
    if (activeQuiz && activeQuiz.showSubmitConfirm) { activeQuiz.showSubmitConfirm = false; renderActiveQuiz(); return; }
    if (activeQuiz && activeQuiz.showQuizJump) { activeQuiz.showQuizJump = false; renderActiveQuiz(); return; }
    if (activeGroup && activeGroup.showJump) { activeGroup.showJump = false; renderActiveGroup(); return; }
    $('#settingsModal')?.classList.add('hide');
    $('#exitModal')?.classList.add('hide');
    return;
  }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (activeGroup && activeGroup.mode === 'card') {
    if (e.key === 'ArrowLeft') { const nx = $('#gNext'); if (nx && !nx.disabled) nx.click(); }
    else if (e.key === 'ArrowRight') { const pv = $('#gPrev'); if (pv && !pv.disabled) pv.click(); }
    else if (e.key.toLowerCase() === 'f') { $('#btnFlag')?.click(); }
  } else if (activeQuiz && !activeQuiz.done) {
    if (['1', '2', '3', '4'].includes(e.key)) {
      const b = document.querySelector(`[data-qi="${+e.key - 1}"]`);
      if (b && !b.disabled) b.click();
    } else if (e.key === 'Enter' || e.key === 'ArrowLeft') {
      const nx = $('#qNext') || $('#qSub');
      if (nx && !nx.disabled) nx.click();
    } else if (e.key === 'ArrowRight') {
      const pv = $('#qPrev');
      if (pv && !pv.disabled) pv.click();
    } else if (e.key.toLowerCase() === 'f') {
      $('#btnFlagQ')?.click();
    }
  }
});

// Touch Swipe Gestures (Only deliberate quick flicks — NEVER triggers while selecting text!)
let swipeX0 = 0, swipeY0 = 0, swipeT0 = 0, swipeActive = false;
document.addEventListener('touchstart', e => {
  if (!activeGroup && (!activeQuiz || activeQuiz.done)) return;
  if (e.target.closest('.q-nav, .tbl, .shelves, .tutor-overlay, .ref-sheet-bg, .modal-bg, .img-lightbox, .term-popover, .sel-float-bar, .en-block, .ar-explain, .q-text, .opt')) return;
  if (window.getSelection && !window.getSelection().isCollapsed) return;
  if (e.touches.length !== 1) return;
  swipeX0 = e.touches[0].clientX;
  swipeY0 = e.touches[0].clientY;
  swipeT0 = Date.now();
  swipeActive = true;
}, { passive: true });

document.addEventListener('touchend', e => {
  if (!swipeActive) return;
  swipeActive = false;
  if (window.getSelection && !window.getSelection().isCollapsed) return;
  if (!e.changedTouches.length) return;
  const dt = Date.now() - swipeT0;
  const dx = e.changedTouches[0].clientX - swipeX0;
  const dy = e.changedTouches[0].clientY - swipeY0;
  if (dt > 420 || Math.abs(dx) < 88 || Math.abs(dx) < Math.abs(dy) * 1.7) return;

  if (activeGroup && activeGroup.mode === 'card' && !activeGroup.showJump) {
    const btn = dx > 0 ? $('#gNext') : $('#gPrev');
    if (btn && !btn.disabled) btn.click();
  } else if (activeQuiz && !activeQuiz.done && !activeQuiz.showInfo && !activeQuiz.showSubmitConfirm && !activeQuiz.showQuizJump) {
    const btn = dx > 0 ? $('#qNext') : $('#qPrev');
    if (btn && !btn.disabled) btn.click();
  }
}, { passive: true });

$('#brandBtn').onclick = () => {
  if (isEngineeringBusy) {
    promptLeave('جاري تجهيز المحاضرة', 'هل تريد إيقاف التجهيز والعودة للبداية؟', () => {
      isEngineeringBusy = false; goView('upload');
    });
    return;
  }
  if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
  saveState(true); activeGroup = null; activeQuiz = null;
  document.body.classList.remove('fs-mode');
  goView('upload');
};

// PWA Service Worker registration (activates Install App on GitHub Pages / HTTPS)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

/* ==================== ANDROID BACK BUTTON (HISTORY API) & EXACT STATE RESTORE ==================== */
let _exitBackArmedAt = 0;
function pushAppGuardState() {
  try { history.pushState({ miaApp: 1 }, '', location.href); } catch {}
}

window.addEventListener('popstate', () => {
  // 1. Close any open overlay/modal first
  if ($('#imgLightbox')) { $('#imgLightbox').remove(); pushAppGuardState(); return; }
  if (popEl) { closeTermPopover(); pushAppGuardState(); return; }
  if (activeTutorCard) { closeTutorOverlay(); pushAppGuardState(); return; }
  if ($('#settingsModal') && !$('#settingsModal').classList.contains('hide')) { $('#settingsModal').classList.add('hide'); pushAppGuardState(); return; }
  if ($('#exitModal') && !$('#exitModal').classList.contains('hide')) { $('#exitModal').classList.add('hide'); pendingExitAction = null; pushAppGuardState(); return; }
  if ($('#sidebar') && $('#sidebar').classList.contains('open')) { toggleSidebar(false); pushAppGuardState(); return; }

  // 2. Inside active quiz or study deck -> navigate back cleanly instead of exiting app
  if (activeQuiz) {
    pushAppGuardState();
    if (activeQuiz.showInfo) { activeQuiz.showInfo = false; renderActiveQuiz(); return; }
    if (activeQuiz.showSubmitConfirm) { activeQuiz.showSubmitConfirm = false; renderActiveQuiz(); return; }
    if (activeQuiz.showQuizJump) { activeQuiz.showQuizJump = false; renderActiveQuiz(); return; }
    if (activeQuiz.done) { activeQuiz = null; S.savedQuiz = null; saveState(true); render(); return; }
    exitQuizToView();
    return;
  }
  if (activeGroup) {
    pushAppGuardState();
    if (activeGroup.showJump) { activeGroup.showJump = false; renderActiveGroup(); return; }
    exitGroupToList();
    return;
  }

  // 3. Sub-views -> go to parent view
  const parent = getParentView(S.view);
  if (parent) {
    pushAppGuardState();
    if (isEngineeringBusy) {
      promptLeave('جاري تجهيز المحاضرة', 'هل تريد إيقاف التجهيز والعودة؟', () => {
        isEngineeringBusy = false; goView(parent);
      });
    } else {
      goView(parent);
    }
    return;
  }

  // 4. Root screen -> require double-back confirmation before final exit
  const now = Date.now();
  if (now - _exitBackArmedAt < 2500) {
    return; // Allow final exit on second press within 2.5s
  }
  _exitBackArmedAt = now;
  pushAppGuardState();
  showToast('اضغط رجوع مرة أخرى للخروج النهائي من التطبيق');
});

(async () => {
  const sc = await DB.get('cfg_v31_dual'); if (sc && (sc.orKey || sc.gemKey)) cfg = { ...DEFAULT_CFG, ...sc };
  const au = await DB.get('admin_usage_v25'); if (au) adminUsage = { ...adminUsage, ...au };
  const ws = await DB.get('workspaces_v25'); if (Array.isArray(ws)) workspaces = ws;
  const cws = await DB.get('current_ws_v25'); if (cws) currentWsId = cws;
  const ss = await DB.get('state_v25'); if (ss && Array.isArray(ss.cards)) S = { ...S, ...ss };
  await Promise.all([loadTutorChatsFromDB(), loadTermCache()]);
  if (!Array.isArray(S.examHistory)) S.examHistory = [];

  // Restore exact last screen / active study card / active quiz automatically
  if (S.lectures.length && S.cards.length) {
    if (S.savedQuiz && !S.savedQuiz.done && Array.isArray(S.savedQuiz.qs) && S.savedQuiz.qs.length) {
      activeQuiz = { ...S.savedQuiz };
      if (activeQuiz.useTimer) startQuizTimer();
    } else if (S.savedGroup && Array.isArray(S.savedGroup.cardIds) && S.savedGroup.cardIds.length) {
      const cards = S.savedGroup.cardIds.map(id => S.cards.find(c => c.id === id)).filter(Boolean);
      if (cards.length) {
        activeGroup = {
          gIdx: S.savedGroup.gIdx,
          cards,
          idx: Math.min(S.savedGroup.idx || 0, cards.length - 1),
          mode: S.savedGroup.mode || 'card',
          checkQ: S.savedGroup.checkQ || null,
          sec: 0
        };
        startStudyTimer();
      }
    }
    if (!S.view || S.view === 'upload') S.view = 'hub';
  } else {
    S.view = 'upload';
  }

  pushAppGuardState();
  render();
})();
