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
  home: (c='') => svg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>', c),
  mic: (c='') => svg('<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>', c),
  vol: (c='') => svg('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>', c),
  translate: (c='') => svg('<path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/>', c)
};

const $ = s => document.querySelector(s);

/* ==================== ADAPTIVE SPEED & STABILITY CONFIG ==================== */
const MAX_SLIDES_TOTAL = 500;
const MAX_OCR_PER_FILE = 250;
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
