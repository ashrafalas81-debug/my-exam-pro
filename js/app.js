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
  if (v === 'rev_groups' || v === 'train_setup' || v === 'exams_list') return 'hub';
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
  lb.innerHTML = `<button class="img-lightbox-close" id="btnCloseLb">${IC.x('sm')} <span>إغلاق</span></button><img src="${src}" alt="Zoomed Slide">`;
  document.body.appendChild(lb);
  lb.onclick = e => { if (e.target === lb || e.target.closest('#btnCloseLb')) lb.remove(); };
}

// Single consolidated global click listener
document.addEventListener('click', e => {
  const img = e.target.closest('.slide-img-wrap img, .spotter-img-wrap img');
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
  for (const k of ['defs', 'comps', 'causes', 'funcs', 'lists']) {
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
    if (activeTutorCard) { closeTutorOverlay(); return; }
    if (activeQuiz && activeQuiz.showInfo) { activeQuiz.showInfo = false; renderActiveQuiz(); return; }
    if (activeQuiz && activeQuiz.showSubmitConfirm) { activeQuiz.showSubmitConfirm = false; renderActiveQuiz(); return; }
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

// Touch Swipe Gestures for Study Cards & Quiz Questions (Mobile & iPad)
let swipeX0 = 0, swipeY0 = 0, swipeActive = false;
document.addEventListener('touchstart', e => {
  if (!activeGroup && (!activeQuiz || activeQuiz.done)) return;
  if (e.target.closest('.q-nav, .tbl, .shelves, .tutor-overlay, .ref-sheet-bg, .modal-bg, .img-lightbox')) return;
  if (e.touches.length !== 1) return;
  swipeX0 = e.touches[0].clientX;
  swipeY0 = e.touches[0].clientY;
  swipeActive = true;
}, { passive: true });

document.addEventListener('touchend', e => {
  if (!swipeActive) return;
  swipeActive = false;
  if (!e.changedTouches.length) return;
  const dx = e.changedTouches[0].clientX - swipeX0;
  const dy = e.changedTouches[0].clientY - swipeY0;
  if (Math.abs(dx) < 62 || Math.abs(dx) < Math.abs(dy) * 1.45) return;

  if (activeGroup && activeGroup.mode === 'card') {
    const btn = dx > 0 ? $('#gNext') : $('#gPrev');
    if (btn && !btn.disabled) btn.click();
  } else if (activeQuiz && !activeQuiz.done && !activeQuiz.showInfo && !activeQuiz.showSubmitConfirm) {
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

(async () => {
  const sc = await DB.get('cfg_v31_dual'); if (sc && (sc.orKey || sc.gemKey)) cfg = { ...DEFAULT_CFG, ...sc };
  const au = await DB.get('admin_usage_v25'); if (au) adminUsage = { ...adminUsage, ...au };
  const ws = await DB.get('workspaces_v25'); if (Array.isArray(ws)) workspaces = ws;
  const cws = await DB.get('current_ws_v25'); if (cws) currentWsId = cws;
  const ss = await DB.get('state_v25'); if (ss && Array.isArray(ss.cards)) S = { ...S, ...ss };
  if (!Array.isArray(S.examHistory)) S.examHistory = [];
  S.view = 'upload';
  render();
})();
