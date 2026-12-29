/* ==================== ISOLATED NAVIGATION STATE MACHINE ==================== */
/* Views:
   'upload'         -> Main landing screen (Upload lectures)
   'hub'            -> Only 2 big icons: [المراجعة والأسئلة التدريبية] vs [الامتحانات الشاملة]
   'rev_menu'       -> Only 2 big icons: [المراجعة (5 مجموعات + التصنيفات)] vs [الأسئلة التدريبية]
   'rev_groups'     -> Only the 5 Groups + Wrong/Flagged + Shelves button
   'rev_shelves'    -> Only the 5 Category Shelves + Search
   'train_setup'    -> Only Training Options (Scope: All 5 / Group 1..5, Timer, Count, Feedback)
   'exams_list'     -> Only the 5 Comprehensive Master Exams
*/
let cfg = { ...DEFAULT_CFG };
let workspaces = [];
let currentWsId = null;

let S = {
  view: 'upload',
  shelf: 'defs',
  masterExamCount: 25,
  lectures: [],
  studyPref: { pace: 'normal', status: 'fresh', focusLec: 'all' },
  rawSlides: {},
  slideImgs: {},
  pdfBinKeys: {},
  kb: { defs: [], comps: [], tricks: [], causes: [], funcs: [], lists: [] },
  cards: [],
  groupDone: {},
  flaggedIds: [],
  wrongIds: [],
  examHistory: [],
  coveredIds: [],
  savedGroup: null,
  savedQuiz: null
};

let pendingSources = [];
let activeGroup = null;
let activeQuiz = null;
let quizTimerId = null;
let studyTimerId = null;
let shelfSearchQ = '';
let prefetchedChecks = {};

let saveDebounceId = null;
function syncCurrentWorkspace() {
  if (!currentWsId || !S.lectures.length) return;
  const idx = workspaces.findIndex(w => w.id === currentWsId);
  if (idx >= 0) {
    workspaces[idx].data = {
      lectures: S.lectures, rawSlides: S.rawSlides || {}, slideImgs: S.slideImgs || {}, pdfBinKeys: S.pdfBinKeys || {}, studyPref: S.studyPref || { pace: 'normal', status: 'fresh', focusLec: 'all' }, kb: S.kb, cards: S.cards,
      groupDone: S.groupDone, flaggedIds: S.flaggedIds,
      wrongIds: S.wrongIds, examHistory: S.examHistory || [], coveredIds: S.coveredIds
    };
  }
}

function saveState(immediate = false) {
  if (activeGroup) {
    S.savedGroup = {
      gIdx: activeGroup.gIdx,
      cardIds: activeGroup.cards.map(c => c.id),
      idx: activeGroup.idx,
      mode: activeGroup.mode || 'card',
      checkQ: activeGroup.checkQ || null
    };
  }
  if (activeQuiz && !activeQuiz.done) S.savedQuiz = { ...activeQuiz };
  syncCurrentWorkspace();
  clearTimeout(saveDebounceId);
  const persist = () => {
    DB.set('state_v25', S);
    DB.set('workspaces_v25', workspaces);
    DB.set('current_ws_v25', currentWsId);
  };
  if (immediate) persist();
  else saveDebounceId = setTimeout(persist, 350);
}
const saveCfg = () => DB.set('cfg_v62_gem', cfg);
const saveAdminUsage = () => DB.set('admin_usage_v25', adminUsage);

function goView(v) {
  S.view = v;
  saveState();
  render();
}

function addWorkspace(title, data) {
  const id = 'ws_' + Date.now();
  workspaces.unshift({ id, title, createdAt: Date.now(), archived: false, data });
  const activeWs = workspaces.filter(w => !w.archived);
  if (activeWs.length > ARCHIVE_LIMIT) activeWs.slice(ARCHIVE_LIMIT).forEach(w => { w.archived = true; });
  currentWsId = id;
  saveState(true);
  renderSidebar();
}

function clearTransientOverlays() {
  $('#exitModal')?.classList.add('hide');
  $('#settingsModal')?.classList.add('hide');
  pendingExitAction = null;
}

function loadWorkspace(id) {
  const ws = workspaces.find(w => w.id === id);
  if (!ws) return;
  if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
  clearTransientOverlays();
  currentWsId = id;
  activeGroup = null; activeQuiz = null; prefetchedChecks = {}; if (typeof resetRescueRuntime === 'function') resetRescueRuntime();
  S.lectures = Array.isArray(ws.data?.lectures) ? ws.data.lectures : [];
  S.studyPref = ws.data?.studyPref || { pace: 'normal', status: 'fresh', focusLec: 'all' };
  S.rawSlides = ws.data?.rawSlides || {};
  S.slideImgs = ws.data?.slideImgs || {};
  S.pdfBinKeys = ws.data?.pdfBinKeys || {};
  S.kb = ws.data?.kb || { defs:[], comps:[], tricks:[], causes:[], funcs:[], lists:[] };
  S.cards = Array.isArray(ws.data?.cards) ? ws.data.cards : [];
  S.groupDone = ws.data?.groupDone || {};
  S.flaggedIds = ws.data?.flaggedIds || [];
  S.wrongIds = ws.data?.wrongIds || [];
  S.examHistory = Array.isArray(ws.data?.examHistory) ? ws.data.examHistory : [];
  S.coveredIds = ws.data?.coveredIds || [];
  S.savedGroup = null; S.savedQuiz = null;
  S.view = S.cards.length ? 'hub' : 'upload';
  saveState(true);
  toggleSidebar(false);
  render();
}

function renderSidebar() {
  const body = $('#sbBody');
  if (!body) return;
  const activeList = workspaces.filter(w => !w.archived);
  const archivedList = workspaces.filter(w => w.archived);

  const renderItem = w => `
    <div class="sb-item ${w.id === currentWsId && S.view !== 'upload' ? 'active' : ''}" data-ws-open="${w.id}">
      <div class="sb-item-info">
        <div class="sb-item-title">${esc(w.title)}</div>
        <div class="sb-item-meta">${w.data?.cards?.length || 0} نقطة · ${new Date(w.createdAt).toLocaleDateString('ar-EG', { day:'numeric', month:'short' })}</div>
      </div>
      <button class="sb-del" data-ws-del="${w.id}" title="حذف">${IC.trash('sm')}</button>
    </div>`;

  body.innerHTML = `
    <button class="btn soft sm" id="sbUploadBtn" style="width:100%;margin-bottom:8px">${IC.upload('sm')} <span>رفع محاضرة جديدة</span></button>
    <div class="sb-sec-title"><span>المحاضرات الحالية (${activeList.length})</span></div>
    ${activeList.length ? activeList.map(renderItem).join('') : '<div class="mut" style="padding:10px 6px;font-size:12.5px">لا توجد محاضرات محفوظة بعد.</div>'}
    ${archivedList.length ? `
      <details style="margin-top:10px">
        <summary style="font-size:12.5px;color:var(--mut)">${IC.archive('sm')} <span>الأرشيف (${archivedList.length})</span></summary>
        <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">
          ${archivedList.map(renderItem).join('')}
        </div>
      </details>` : ''}`;

  $('#sbUploadBtn').onclick = () => {
    activeGroup = null; activeQuiz = null; if (typeof resetRescueRuntime === 'function') resetRescueRuntime();
    toggleSidebar(false); goView('upload');
  };
  body.querySelectorAll('[data-ws-open]').forEach(el => el.onclick = e => {
    if (e.target.closest('[data-ws-del]')) return;
    loadWorkspace(el.dataset.wsOpen);
  });
  body.querySelectorAll('[data-ws-del]').forEach(btn => btn.onclick = e => {
    e.stopPropagation();
    const id = btn.dataset.wsDel;
    if (!confirm('حذف هذه المحاضرة من القائمة؟')) return;
    workspaces = workspaces.filter(w => w.id !== id);
    if (currentWsId === id) { currentWsId = null; S.lectures = []; S.cards = []; S.view = 'upload'; }
    saveState(true); renderSidebar(); render();
  });
}

$('#sbNewBtn').onclick = () => {
  activeGroup = null; activeQuiz = null; if (typeof resetRescueRuntime === 'function') resetRescueRuntime();
  toggleSidebar(false); goView('upload');
};
