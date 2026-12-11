// Module 1: Core Config, Icons, Helpers, IndexedDB & Workspace State
/* ==================== UNIFIED CRISP SVG ICONS ==================== */
const svg = (p, c='') => `<svg class="svg-ic ${c}" viewBox="0 0 24 24">${p}</svg>`;
const IC = {
  logo: (c='') => svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>', c),
  folder: (c='') => svg('<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>', c),
  archive: (c='') => svg('<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>', c),
  book: (c='') => svg('<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>', c),
  help: (c='') => svg('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>', c),
  pdf: (c='') => svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>', c),
  upload: (c='') => svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>', c),
  plus: (c='') => svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', c),
  bolt: (c='') => svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>', c),
  layers: (c='') => svg('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>', c),
  grid: (c='') => svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>', c),
  check: (c='') => svg('<polyline points="20 6 9 17 4 12"/>', c),
  checkCircle: (c='') => svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>', c),
  x: (c='') => svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', c),
  trash: (c='') => svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', c),
  star: (c='') => svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>', c),
  clock: (c='') => svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', c),
  trophy: (c='') => svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>', c),
  target: (c='') => svg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>', c),
  sliders: (c='') => svg('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>', c),
  refresh: (c='') => svg('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>', c),
  bulb: (c='') => svg('<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>', c),
  msg: (c='') => svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', c),
  bookmark: (c='') => svg('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>', c),
  file: (c='') => svg('<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>', c),
  image: (c='') => svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>', c),
  search: (c='') => svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>', c),
  arrowR: (c='') => svg('<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>', c),
  arrowL: (c='') => svg('<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>', c),
  flag: (c='') => svg('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>', c),
  sun: (c='') => svg('<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>', c),
  moon: (c='') => svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', c),
  alert: (c='') => svg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>', c),
  logOut: (c='') => svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>', c),
  home: (c='') => svg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>', c)
};

const $ = s => document.querySelector(s);

/* ==================== ADAPTIVE SPEED & STABILITY CONFIG ==================== */
const MAX_SLIDES_TOTAL = 200;
const MAX_OCR_PER_FILE = 40;
const MAX_IMAGES_DIRECT = 50;
const CHUNK_SIZE = 6;          // Fast, high-detail chunks (zero rushing on any slide)
const MAX_CHUNK_CHARS = 4400;  // Crisp char ceiling for ~5-8s response times
const IMG_THRESHOLD = 45;
const ARCHIVE_LIMIT = 15;
const ALLOWED_EXTS = ['pdf', 'pptx', 'docx', 'txt', 'md', 'jpg', 'jpeg', 'png', 'webp'];

const DEFAULT_CFG = {
  engineMode: 'dual_auto',
  orKey: (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.orKey) || '',
  gemKey: (window.__MIA_SECRETS__ && window.__MIA_SECRETS__.gemKey) || '',
  orPrimary: 'google/gemini-3.1-flash-lite-preview',
  orFallback1: 'google/gemini-2.5-flash-lite',
  orFallback2: 'openai/gpt-oss-120b',
  orFallback3: 'openai/gpt-4o-mini',
  gemPrimary: 'gemini-flash-lite-latest',
  gemFallback1: 'gemini-3.1-flash-lite-preview',
  gemFallback2: 'gemini-3.5-flash',
  orVisionPrimary: 'google/gemini-3.1-flash-lite-preview',
  orVisionFallback1: 'google/gemini-2.5-flash-lite',
  orVisionFallback2: 'openai/gpt-4o-mini'
};

const MODEL_PRICING = {
  'google/gemini-3.1-flash-lite-preview': { in: 0.25, out: 1.50 },
  'google/gemini-2.5-flash-lite': { in: 0.10, out: 0.40 },
  'google/gemini-3.5-flash-lite': { in: 0.30, out: 2.50 },
  'google/gemini-2.5-flash': { in: 0.15, out: 0.60 },
  'openai/gpt-4o-mini': { in: 0.15, out: 0.60 },
  'openai/gpt-oss-120b': { in: 0.03, out: 0.19 },
  'gemini-flash-lite-latest': { in: 0.075, out: 0.30 },
  'gemini-3.1-flash-lite-preview': { in: 0.25, out: 1.50 },
  'gemini-3.5-flash': { in: 0.15, out: 0.60 }
};

let adminUsage = { promptTokens: 0, completionTokens: 0, calls: 0, usd: 0 };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanTxt = s => String(s ?? '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim();
const esc = s => cleanTxt(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function showToast(msg, type = '') {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('show'), 2500);
}

function stripUniformPrefix(opts) {
  if (!Array.isArray(opts) || opts.length < 2) return opts || [];
  const cleaned = opts.map(cleanTxt);
  const allPrefixed = cleaned.every(o => /^[A-Da-d][\)\.\:]\s+/.test(o));
  return allPrefixed ? cleaned.map(o => o.replace(/^[A-Da-d][\)\.\:]\s+/, '').trim()) : cleaned;
}

function shuffleQuestion(q) {
  if (!q || q.k === 'tf' || !Array.isArray(q.o) || q.o.length < 2) return q;
  const opts = stripUniformPrefix(q.o);
  const indexed = opts.map((o, i) => ({ o, i }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  const newA = indexed.findIndex(x => x.i === q.a);
  return { ...q, o: indexed.map(x => x.o), a: newA >= 0 ? newA : q.a };
}

/* Safe <bdi> formatting so compound terms like Atlanto-occipital NEVER split or break */
function fmtAr(s) {
  const raw = cleanTxt(s);
  const marked = raw.replace(/([A-Za-z][A-Za-z0-9\-\/]{1,}(?:\s+[A-Za-z0-9][A-Za-z0-9\-\/]*)*)/g, m => {
    const trimmed = m.trim();
    if (trimmed.length < 2) return m;
    return `\u0001${trimmed}\u0002`;
  });
  return esc(marked).replace(/\u0001(.+?)\u0002/g, (_, t) => `<bdi class="en-inline">${t}</bdi>`);
}

function fastHash(name, buf) {
  const bytes = new Uint8Array(buf);
  let h = 2166136261;
  const step = Math.max(1, Math.floor(bytes.length / 4000));
  for (let i = 0; i < bytes.length; i += step) { h ^= bytes[i]; h = Math.imul(h, 16777619); }
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'h' + (h >>> 0).toString(16) + '_' + bytes.length;
}

/* ==================== INDEXEDDB ==================== */
const DB = {
  db: null,
  async open() {
    if (this.db) return this.db;
    return new Promise((res, rej) => {
      const req = indexedDB.open('mia_exam_v25_pro', 1);
      req.onupgradeneeded = e => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      req.onsuccess = e => { this.db = e.target.result; res(this.db); };
      req.onerror = e => rej(e.target.error);
    });
  },
  async get(k) {
    try {
      const d = await this.open();
      return await new Promise((res, rej) => {
        const tx = d.transaction('kv', 'readonly').objectStore('kv').get(k);
        tx.onsuccess = () => res(tx.result ?? null);
        tx.onerror = () => rej(tx.error);
      });
    } catch { return null; }
  },
  async set(k, v) {
    try {
      const d = await this.open();
      return await new Promise((res, rej) => {
        const tx = d.transaction('kv', 'readwrite').objectStore('kv').put(v, k);
        tx.onsuccess = () => res(true);
        tx.onerror = () => rej(tx.error);
      });
    } catch { return false; }
  }
};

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
  kb: { defs: [], comps: [], causes: [], funcs: [], lists: [] },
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
      lectures: S.lectures, rawSlides: S.rawSlides || {}, slideImgs: S.slideImgs || {}, studyPref: S.studyPref || { pace: 'normal', status: 'fresh', focusLec: 'all' }, kb: S.kb, cards: S.cards,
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
const saveCfg = () => DB.set('cfg_v31_dual', cfg);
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
  activeGroup = null; activeQuiz = null; prefetchedChecks = {};
  S.lectures = Array.isArray(ws.data?.lectures) ? ws.data.lectures : [];
  S.studyPref = ws.data?.studyPref || { pace: 'normal', status: 'fresh', focusLec: 'all' };
  S.rawSlides = ws.data?.rawSlides || {};
  S.slideImgs = ws.data?.slideImgs || {};
  S.kb = ws.data?.kb || { defs:[], comps:[], causes:[], funcs:[], lists:[] };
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
    activeGroup = null; activeQuiz = null;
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
  activeGroup = null; activeQuiz = null;
  toggleSidebar(false); goView('upload');
};
