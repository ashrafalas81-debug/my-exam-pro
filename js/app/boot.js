// Single consolidated global click listener
document.addEventListener('click', e => {
  if (popEl && !e.target.closest('.term-popover') && !e.target.closest('.en-inline') && !e.target.closest('.en-word') && !e.target.closest('.lb-txt-span')) {
    closeTermPopover();
  }
  const enTerm = e.target.closest('.ccard[data-card-id] .en-inline, .ccard[data-card-id] .en-word');
  if (enTerm && (!window.getSelection || window.getSelection().isCollapsed)) {
    const cardEl = enTerm.closest('.ccard[data-card-id]');
    showTermPopover(enTerm.textContent.trim(), cardEl?.dataset.cardId, enTerm.getBoundingClientRect());
    return;
  }
  const img = e.target.closest('.slide-img-wrap img, .spotter-img-wrap img, .live-slide-slot img');
  if (img && img.src) {
    const slot = img.closest('.live-slide-slot');
    const cardEl = img.closest('.ccard[data-card-id]');
    openImageLightbox(img.src, {
      lec: slot?.dataset.lec || '',
      slide: slot?.dataset.slide ? parseInt(slot.dataset.slide, 10) : 0,
      cardId: cardEl?.dataset.cardId || ''
    });
    return;
  }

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
    if ($('#imgLightbox')) { closeImageLightbox(); return; }
    if (popEl) { closeTermPopover(); return; }
    if (activeTutorCard) { closeTutorOverlay(); return; }
    if (activeQuiz && activeQuiz.showInfo) { activeQuiz.showInfo = false; renderActiveQuiz(); return; }
    if (activeQuiz && activeQuiz.showSubmitConfirm) { activeQuiz.showSubmitConfirm = false; renderActiveQuiz(); return; }
    if (activeQuiz && activeQuiz.showQuizJump) { activeQuiz.showQuizJump = false; renderActiveQuiz(); return; }
    if (typeof activeRescue !== 'undefined' && activeRescue && activeRescue.showJump) { activeRescue.showJump = false; renderActiveRescue(); return; }
    if (activeGroup && activeGroup.showJump) { activeGroup.showJump = false; renderActiveGroup(); return; }
    $('#settingsModal')?.classList.add('hide');
    $('#exitModal')?.classList.add('hide');
    return;
  }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (typeof activeRescue !== 'undefined' && activeRescue && !activeRescue.done) {
    if (activeRescue.step === 'quiz' && ['1', '2', '3', '4'].includes(e.key)) {
      const b = document.querySelector(`[data-ropt="${+e.key - 1}"]`);
      if (b && !b.disabled) b.click();
    } else if (e.key === 'Enter' || e.key === 'ArrowLeft') {
      const nx = $('#btnRToQuiz') || $('#rNext') || $('#rFinish');
      if (nx && !nx.disabled) nx.click();
    } else if (e.key === 'ArrowRight') {
      const pv = $('#rPrev');
      if (pv && !pv.disabled) pv.click();
    }
  } else if (activeGroup && activeGroup.mode === 'card') {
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
  if (!activeGroup && (!activeQuiz || activeQuiz.done) && (typeof activeRescue === 'undefined' || !activeRescue || activeRescue.done)) return;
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

  if (typeof activeRescue !== 'undefined' && activeRescue && !activeRescue.done && !activeRescue.showJump) {
    const btn = dx > 0 ? ($('#btnRToQuiz') || $('#rNext') || $('#rFinish')) : $('#rPrev');
    if (btn && !btn.disabled) btn.click();
  } else if (activeGroup && activeGroup.mode === 'card' && !activeGroup.showJump) {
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
  saveState(true); activeGroup = null; activeQuiz = null; if (typeof resetRescueRuntime === 'function') resetRescueRuntime();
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
  if ($('#imgLightbox')) { closeImageLightbox(); pushAppGuardState(); return; }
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
  if (typeof activeRescue !== 'undefined' && activeRescue) {
    pushAppGuardState();
    if (activeRescue.showJump) { activeRescue.showJump = false; renderActiveRescue(); return; }
    if (activeRescue.done) { activeRescue = null; render(); return; }
    exitRescueToPicker();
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
  const sc = await DB.get('cfg_v62_gem'); if (sc && (sc.orKey || sc.gemKey)) cfg = { ...DEFAULT_CFG, ...sc };
  const au = await DB.get('admin_usage_v25'); if (au) adminUsage = { ...adminUsage, ...au };
  const ws = await DB.get('workspaces_v25'); if (Array.isArray(ws)) workspaces = ws;
  const cws = await DB.get('current_ws_v25'); if (cws) currentWsId = cws;
  const ss = await DB.get('state_v25'); if (ss && Array.isArray(ss.cards)) S = { ...S, ...ss };
  await Promise.all([loadTutorChatsFromDB(), loadTermCache(), (typeof loadRescueFromDB === 'function' ? loadRescueFromDB() : Promise.resolve())]);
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

window.addEventListener('offline', () => showToast('أنت غير متصل بالإنترنت — يمكنك مراجعة محاضراتك المحفوظة', 'err'));
window.addEventListener('online', () => showToast('عاد الاتصال بالإنترنت', 'ok'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && activeQuiz && !activeQuiz.done) saveState(true);
});
window.addEventListener('pagehide', () => {
  if (activeQuiz && !activeQuiz.done) saveState(true);
});
