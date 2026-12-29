// Module 6: App Shell, Chrome, Settings Modal, Router & Boot
/* ==================== INIT CHROME ==================== */
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('mia_exam_theme', t);
  $('#btnTheme').innerHTML = t === 'dark' ? IC.sun('sm') : IC.moon('sm');
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.setAttribute('content', t === 'dark' ? '#0D1211' : '#0E5C52');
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

let _devTapCount = 0;
let _devTapTimer = null;
let _devPanelUnlocked = false;

$('#btnSettings').onclick = () => {
  $('#mEngineMode').value = cfg.engineMode || 'gemini_only';
  // NEVER pre-populate default hardcoded secret keys into visible DOM inputs!
  const defGem = (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.gemKey) || '';
  const defOr = (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.orKey) || '';
  $('#mGemKey').value = (cfg.gemKey && cfg.gemKey !== defGem) ? cfg.gemKey : '';
  $('#mOrKey').value = (cfg.orKey && cfg.orKey !== defOr) ? cfg.orKey : '';
  $('#mGemPrimary').value = cfg.gemPrimary || 'gemini-3.1-flash-lite-preview';
  $('#mOrPrimary').value = cfg.orPrimary || 'google/gemini-3.1-flash-lite-preview';
  $('#mOrFallback1').value = cfg.orFallback1 || 'google/gemini-2.5-flash-lite';
  $('#mOrVis').value = cfg.orVisionPrimary || 'google/gemini-3.1-flash-lite-preview';
  $('#devAdminPanel')?.classList.toggle('hide', !_devPanelUnlocked);
  if (_devPanelUnlocked) renderAdminCost();
  $('#settingsModal').classList.remove('hide');
};
$('#appVersionTap').onclick = () => {
  _devTapCount++;
  clearTimeout(_devTapTimer);
  _devTapTimer = setTimeout(() => { _devTapCount = 0; }, 1600);
  if (_devTapCount >= 5) {
    _devTapCount = 0;
    _devPanelUnlocked = !_devPanelUnlocked;
    $('#devAdminPanel')?.classList.toggle('hide', !_devPanelUnlocked);
    if (_devPanelUnlocked) { renderAdminCost(); showToast('تم فتح وضع المطوّر', 'ok'); }
  }
};
$('#btnToggleThemeModal').onclick = () => {
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
};
$('#closeSettings').onclick = () => $('#settingsModal').classList.add('hide');
$('#settingsModal').onclick = e => { if (e.target === $('#settingsModal')) $('#settingsModal').classList.add('hide'); };
$('#btnResetCost').onclick = () => {
  adminUsage = { promptTokens: 0, completionTokens: 0, calls: 0, usd: 0 };
  saveAdminUsage(); renderAdminCost();
};
$('#saveSettingsBtn').onclick = async () => {
  const defGem = (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.gemKey) || '';
  const defOr = (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.orKey) || '';
  const typedGem = $('#mGemKey').value.trim();
  const typedOr = $('#mOrKey').value.trim();
  cfg.engineMode = $('#mEngineMode').value || 'gemini_only';
  cfg.gemKey = typedGem || defGem;
  cfg.orKey = typedOr || defOr;
  cfg.gemPrimary = $('#mGemPrimary').value;
  cfg.orPrimary = $('#mOrPrimary').value;
  cfg.orFallback1 = $('#mOrFallback1').value;
  cfg.orVisionPrimary = $('#mOrVis').value.trim() || 'google/gemini-3.1-flash-lite-preview';
  for (const k in modelCooldowns) delete modelCooldowns[k];
  await saveCfg();
  $('#settingsModal').classList.add('hide');
  showToast('تم حفظ إعدادات المطوّر', 'ok');
};

/* ==================== TOPBAR BACK BUTTON & ISOLATED ROUTER ==================== */
function getParentView(v) {
  if (v === 'upload' && S.lectures.length > 0) return 'hub';
  if (v === 'rev_groups' || v === 'train_setup' || v === 'exams_list' || v === 'rescue') return 'hub';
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

function showCrashFallback(errMsg) {
  document.body.classList.remove('fs-mode');
  const appEl = $('#app');
  if (!appEl) return;
  appEl.innerHTML = `
  <div class="card anim-in" style="text-align:center;max-width:440px;margin:28px auto">
    <div class="exit-ic">${IC.alert('lg')}</div>
    <h2>حدث خطأ غير متوقع</h2>
    <p class="mut">${esc(errMsg || 'تعذر عرض هذه الشاشة حالياً.')}</p>
    <div class="grid2" style="margin-top:14px">
      <button class="btn sec" id="btnErrHome">العودة للرئيسية</button>
      <button class="btn" id="btnErrReload">إعادة التحميل</button>
    </div>
  </div>`;
  const bh = $('#btnErrHome');
  if (bh) bh.onclick = () => { activeQuiz = null; activeGroup = null; if (typeof resetRescueRuntime === 'function') resetRescueRuntime(); S.view = S.lectures.length ? 'hub' : 'upload'; saveState(true); render(); };
  const br = $('#btnErrReload');
  if (br) br.onclick = () => location.reload();
}

function render() {
  try {
    clearTransientOverlays();
    renderSidebar();
    updateTopBackButton();

    if (typeof activeRescue !== 'undefined' && activeRescue && Array.isArray(activeRescue.items) && activeRescue.items.length) { renderActiveRescue(); return; }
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
    } else if (S.view === 'rescue' || S.view === 'exam_points') {
      S.view = 'rescue'; viewExamRescue();
    } else {
      viewHub();
    }
    window.scrollTo(0, 0);
  } catch (err) {
    console.error('Render Error:', err);
    showCrashFallback(err?.message);
  }
}
