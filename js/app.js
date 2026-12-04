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

/* ==================== BOOT & GLOBAL EVENTS ==================== */
document.addEventListener('click', e => {
  const askBtn = e.target.closest('[data-ask-card]');
  if (askBtn) { openTutorForCard(askBtn.dataset.askCard); return; }
  const delBtn = e.target.closest('[data-del-card]');
  if (!delBtn) return;
  const id = delBtn.dataset.delCard;
  if (!confirm('حذف هذا الكارت؟')) return;
  S.cards = S.cards.filter(c => c.id !== id);
  S.flaggedIds = S.flaggedIds.filter(x => x !== id);
  S.wrongIds = S.wrongIds.filter(x => x !== id);
  for (const k of ['defs', 'comps', 'causes', 'funcs', 'lists']) if (Array.isArray(S.kb[k])) S.kb[k] = S.kb[k].filter(x => x.id !== id);
  if (activeGroup) {
    activeGroup.cards = activeGroup.cards.filter(c => c.id !== id);
    if (!activeGroup.cards.length) { activeGroup = null; S.savedGroup = null; saveState(true); document.body.classList.remove('fs-mode'); render(); return; }
    if (activeGroup.idx >= activeGroup.cards.length) activeGroup.idx = activeGroup.cards.length - 1;
    saveState(true); renderActiveGroup();
  } else { saveState(true); render(); }
});

document.addEventListener('keydown', e => {
  if (!activeQuiz || activeQuiz.done || ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) return;
  if (['1','2','3','4'].includes(e.key)) { const b = document.querySelector(`[data-qi="${+e.key - 1}"]`); if (b && !b.disabled) b.click(); }
  else if (e.key === 'Enter') { const nx = $('#qNext') || $('#qSub'); if (nx && !nx.disabled) nx.click(); }
});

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

(async () => {
  const sc = await DB.get('cfg_v31_dual'); if (sc && (sc.orKey || sc.gemKey)) cfg = { ...DEFAULT_CFG, ...sc };
  const au = await DB.get('admin_usage_v25'); if (au) adminUsage = { ...adminUsage, ...au };
  const ws = await DB.get('workspaces_v25'); if (Array.isArray(ws)) workspaces = ws;
  const cws = await DB.get('current_ws_v25'); if (cws) currentWsId = cws;
  const ss = await DB.get('state_v25'); if (ss && Array.isArray(ss.cards)) S = { ...S, ...ss };
  S.view = 'upload';
  render();
})();
