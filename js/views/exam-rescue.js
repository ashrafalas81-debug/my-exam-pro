// Module 8: إنقاذ ليلة الامتحان — الزتونة وسؤالها (v60)
// Single & Multi-Lecture (5-6+ lectures) High-Yield Info + Doctor's Trap + Immediate MCQ

const RESCUE_CACHE_KEY = 'rescue_cache_v60';
const RESCUE_PROG_KEY = 'rescue_prog_v60';
const RESCUE_BATCH_SIZE = 10;

let rescueCache = {};       // cacheKey -> { updatedAt, items: [] }
let rescueProg = {};        // wsId -> { lecStats: { [lecId]: { ok, total, at } }, savedSession }
let activeRescue = null;    // active session state
let _rescueToken = 0;       // cancels stale background fetches on exit/switch

async function loadRescueFromDB() {
  const [c, p] = await Promise.all([DB.get(RESCUE_CACHE_KEY), DB.get(RESCUE_PROG_KEY)]);
  if (c && typeof c === 'object') rescueCache = c;
  if (p && typeof p === 'object') rescueProg = p;
}

function saveRescueCache() {
  const keys = Object.keys(rescueCache);
  if (keys.length > 60) {
    keys.sort((a, b) => (rescueCache[a]?.updatedAt || 0) - (rescueCache[b]?.updatedAt || 0))
      .slice(0, keys.length - 60)
      .forEach(k => delete rescueCache[k]);
  }
  DB.set(RESCUE_CACHE_KEY, rescueCache);
}

function saveRescueProg() {
  DB.set(RESCUE_PROG_KEY, rescueProg);
}

function getWsRescueProg() {
  const ws = currentWsId || 'def';
  if (!rescueProg[ws]) rescueProg[ws] = { lecStats: {}, savedSession: null };
  if (!rescueProg[ws].lecStats) rescueProg[ws].lecStats = {};
  return rescueProg[ws];
}

function getLecCards(lecId) {
  return (S.cards || []).filter(c => c.lec === lecId);
}

function getLecShortLabel(lec, idx) {
  const cleanName = String(lec?.name || `محاضرة ${idx + 1}`).replace(/\s*\(\d+[–-]\d+\)\s*$/, '').trim();
  return { code: lec?.id || `L${idx + 1}`, name: cleanName || `محاضرة ${idx + 1}` };
}

function getLecRescueCacheKey(lecId) {
  const ws = currentWsId || 'def';
  const cards = getLecCards(lecId);
  const sig = cards.map(c => `${c.id}:${(c.en || '').length}`).join('|');
  const h = fastHash(`rsc_${lecId}`, new TextEncoder().encode(sig).buffer);
  return `${ws}::${lecId}::${h}`;
}

function getCachedRescueCount(lecId) {
  const k = getLecRescueCacheKey(lecId);
  return Array.isArray(rescueCache[k]?.items) ? rescueCache[k].items.length : 0;
}

function resetRescueRuntime() {
  _rescueToken++;
  activeRescue = null;
}

/* Fair quota distribution across multiple lectures so late lectures (L5, L6) are never ignored */
function computeRescueQuotas(mode) {
  const lecs = (S.lectures || [])
    .map((l, idx) => ({ lec: l, idx, cards: getLecCards(l.id) }))
    .filter(x => x.cards.length > 0);
  if (!lecs.length) return [];

  if (mode === 'per_lec_5') {
    return lecs.map(x => ({ ...x, count: Math.min(5, x.cards.length) }));
  }

  const targetTotal = parseInt(String(mode).replace('total_', ''), 10) || 20;
  const totalAvail = lecs.reduce((sum, x) => sum + x.cards.length, 0);
  const realTotal = Math.min(targetTotal, totalAvail);

  const alloc = lecs.map(x => ({ ...x, count: 0, rem: 0 }));
  // Guarantee a fair floor per lecture first
  const floor = realTotal >= lecs.length * 2 ? 2 : 1;
  let assigned = 0;
  for (const a of alloc) {
    if (assigned >= realTotal) break;
    const give = Math.min(floor, a.cards.length, realTotal - assigned);
    a.count = give;
    assigned += give;
  }

  // Distribute remaining slots proportionally by lecture size (Largest Remainder Method)
  let remaining = realTotal - assigned;
  if (remaining > 0) {
    const capSum = alloc.reduce((s, a) => s + Math.max(0, a.cards.length - a.count), 0);
    if (capSum > 0) {
      alloc.forEach(a => {
        const cap = Math.max(0, a.cards.length - a.count);
        const raw = (cap / capSum) * remaining;
        const add = Math.min(cap, Math.floor(raw));
        a.rem = raw - add;
        a.count += add;
        return add;
      });
      assigned = alloc.reduce((s, a) => s + a.count, 0);
      remaining = realTotal - assigned;
      const byRem = [...alloc].sort((a, b) => b.rem - a.rem);
      let guard = 0;
      while (remaining > 0 && guard < 100) {
        let progressed = false;
        for (const a of byRem) {
          if (remaining <= 0) break;
          if (a.count < a.cards.length) { a.count++; remaining--; progressed = true; }
        }
        if (!progressed) break;
        guard++;
      }
    }
  }
  return alloc.filter(a => a.count > 0);
}

/* Score & stratify cards so huge lectures still cover beginning, middle, and end evenly */
function selectHighYieldCards(lecCards, excludeSet = new Set(), maxSend = 55) {
  const pool = lecCards.filter(c => !excludeSet.has(c.id));
  const working = pool.length ? pool : [...lecCards];
  if (working.length <= maxSend) return working;

  const hyRegex = /\b(most common|gold standard|first[- ]line|except|contraindicat|normal|range|percent|stage|phase|type|grade|class|cause|mechanism|nerve|innervat|origin|insertion|artery|syndrome|deformity|fracture|deficienc|diagnostic|clinical|treatment|management|sign|symptom|vs|difference)\b/i;
  const scored = working.map((c, idx) => {
    const txt = `${c.title || ''} ${c.en || ''}`;
    let sc = 0;
    if (c.hi) sc += 3;
    if (c.cat === 'tech') sc += 3;
    if (c.cat === 'list' || c.cat === 'cause') sc += 2;
    if (/\d+(?:\.\d+)?%?/.test(txt)) sc += 2;
    if (hyRegex.test(txt)) sc += 2;
    return { c, idx, sc };
  });

  // Stratified 5 buckets across the lecture timeline
  const buckets = 5;
  const perBucket = Math.ceil(maxSend / buckets);
  const picked = [];
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * working.length) / buckets);
    const end = Math.floor(((b + 1) * working.length) / buckets);
    const slice = scored.slice(start, end).sort((a, b2) => b2.sc - a.sc || a.idx - b2.idx);
    picked.push(...slice.slice(0, perBucket));
  }
  const seen = new Set();
  const unique = picked.filter(x => { if (seen.has(x.c.id)) return false; seen.add(x.c.id); return true; });
  unique.sort((a, b) => a.idx - b.idx);
  return unique.slice(0, maxSend).map(x => x.c);
}

const PROMPT_RESCUE_BATCH = (lecName, cards, needCount, excludeCount = 0) => `You are a brilliant Egyptian medical & physiotherapy exam coach preparing a stressed student the NIGHT BEFORE THE EXAM for "${lecName}".
From the reference notes below, pick the ${needCount} HIGHEST-YIELD EXAM CONCEPTS (spread across the BEGINNING, MIDDLE, and END of these notes — prioritize numbers, normal values, "most common", gold standards, mechanisms, causes, clinical cases, and easily confused distinctions).
${excludeCount > 0 ? `Note: ${excludeCount} concepts from this lecture were already covered — choose DISTINCT new high-yield concepts from the notes below.` : ''}

FOR EACH SELECTED CONCEPT, BUILD A COMPLETE "الزتونة وسؤالها" UNIT:
1. "cardId": EXACT ID from the note below.
2. "concept": Clear short English concept name (max 6 words).
3. "zatoona": Beginner-friendly Egyptian Arabic explanation (2 to 4 crisp lines — start directly with the core idea simply so a 1st-year student truly gets it! Do NOT start with "الفكرة ببساطة:" or "الزتونة:". Use clean line breaks or "• " bullets if multi-part. Leave a space between Arabic articles/words and English terms, and keep stat expressions like "p < 0.05" clean).
4. "trap": ONE sharp Egyptian Arabic line revealing the doctor's exam trap. Start directly with the substance (do NOT start with "خد بالك:" or "تريكة:").
5. "q": ONE university-level English MCQ testing this EXACT concept (realistic single-best-answer, short clinical vignette, or subtle misconception — NEVER ask about slide numbers, lecture titles, or trivial tautologies).
6. "o": Array of EXACTLY 4 plausible English options of similar length and tone. NO "A)", "B)", "C)", "D)" prefixes!
7. "a": Exact 0-based index (0, 1, 2, or 3) of the correct option in "o".
8. "why": Crisp Egyptian Arabic explanation (1 to 2 lines) of why this option is right and why the closest wrong option fails.
9. "qMeaning": Short Egyptian Arabic meaning of the question stem WITHOUT spoiling the correct answer.

Keep ALL English scientific terms in English letters inside Arabic text. NEVER output # or backticks.
Return strictly valid JSON ONLY:
{"items":[{
  "cardId":"exact ID",
  "concept":"Short English Title",
  "zatoona":"...شرح الفكرة مباشرة...\\n• نقطة سريعة",
  "trap":"الدكتور بيلعب هنا في...",
  "q":"English MCQ question stem?",
  "o":["opt1","opt2","opt3","opt4"],
  "a":0,
  "why":"الصح هو ... لأن ... (مش ... لأن ...)",
  "qMeaning":"السؤال بيسألك عن..."
}]}

REFERENCE NOTES (${cards.length} items):
${cards.map(c => {
  const extra = c.steps ? ' | Steps: ' + c.steps.slice(0, 4).join(' -> ') : (c.items ? ' | Items: ' + c.items.slice(0, 5).join(', ') : '');
  const snippet = (c.en || '').replace(/\s+/g, ' ').slice(0, 260);
  return `ID:${c.id} | S${c.slide}${c.hi ? ' [HIGH]' : ''}${c.cat === 'tech' ? ' [TECH]' : ''} | ${c.title}: ${snippet}${extra}`;
}).join('\n')}`;

/* Validate, normalize & shuffle MCQ options of returned rescue items */
function normalizeRescueItems(rawItems, lec, allowedCards, existingCardIds = new Set(), existingQStems = new Set()) {
  const byId = new Map(allowedCards.map(c => [c.id, c]));
  const lecAllById = new Map(getLecCards(lec.id).map(c => [c.id, c]));
  const out = [];

  for (const it of (Array.isArray(rawItems) ? rawItems : [])) {
    if (!it || !it.q || !Array.isArray(it.o) || it.o.length < 2) continue;
    const opts = stripUniformPrefix(it.o).filter(Boolean);
    if (opts.length < 2) continue;
    const ansIdx = Number(it.a);
    if (!Number.isInteger(ansIdx) || ansIdx < 0 || ansIdx >= opts.length) continue;

    const qStemNorm = cleanTxt(it.q).toLowerCase().slice(0, 120);
    if (qStemNorm.length < 8 || existingQStems.has(qStemNorm)) continue;

    // Resolve card reference strictly inside this lecture
    let refCard = byId.get(it.cardId) || lecAllById.get(it.cardId);
    if (!refCard) {
      const cTitle = String(it.concept || '').toLowerCase();
      refCard = allowedCards.find(c => !existingCardIds.has(c.id) && cTitle && (c.title || '').toLowerCase().includes(cTitle.split(' ')[0]))
        || allowedCards.find(c => !existingCardIds.has(c.id))
        || allowedCards[0];
    }
    if (!refCard) continue;

    const zatoona = String(it.zatoona || refCard.ar || '').trim();
    if (zatoona.length < 6) continue;

    const sh = shuffleQuestion({ k: 'mcq', q: cleanTxt(it.q), o: opts, a: ansIdx });
    existingQStems.add(qStemNorm);
    existingCardIds.add(refCard.id);

    out.push({
      uid: `${lec.id}_${refCard.id}_${Date.now().toString(36)}_${out.length}`,
      lec: lec.id,
      lecName: String(lec.name || '').replace(/\s*\(\d+[–-]\d+\)\s*$/, '').trim() || lec.id,
      cardId: refCard.id,
      slide: refCard.slide || 1,
      concept: cleanTxt(it.concept || refCard.title || ''),
      zatoona,
      trap: cleanTxt(it.trap || ''),
      q: sh.q,
      o: sh.o,
      a: sh.a,
      why: cleanTxt(it.why || ''),
      qMeaning: cleanTxt(it.qMeaning || '')
    });
  }
  return out;
}

/* Dedicated high-quality model chain for Rescue (uses smarter Flash/4o-mini first for reliable JSON + great teaching) */
async function callRescueAI(prompt, maxTok = 3800, timeoutMs = 34000) {
  const routes = (typeof getTutorRouteChain === 'function') ? getTutorRouteChain() : getTextRouteChain();
  if (!routes.length) throw new Error('أضف مفتاح API واحد على الأقل في الإعدادات');
  const sysText = SYSTEM_PROMPT + '\nReturn strictly valid JSON only. NEVER wrap output in markdown fences.';

  let lastErr = null;
  for (let pass = 0; pass < 2; pass++) {
    const now = Date.now();
    const candidates = pass === 0 ? routes.filter(r => isRouteAvailable(r, now)) : routes;
    const runList = candidates.length ? candidates : routes;
    for (const route of runList) {
      try {
        return await callRoute(route, sysText, prompt, true, maxTok, timeoutMs);
      } catch (err) {
        if (err.fatal) throw err;
        lastErr = err;
      }
    }
    if (pass === 0) await sleep(350);
  }
  throw new Error(lastErr ? lastErr.message : 'تعذر الاتصال — حاول مرة أخرى');
}

/* Fetch/extend cached rescue items for ONE lecture incrementally (0ms cache reuse!) */
async function ensureRescueItemsForLecture(lec, neededCount, { forceFresh = false, onChunk = null } = {}) {
  const allCards = getLecCards(lec.id);
  if (!allCards.length) return [];
  const realNeed = Math.min(neededCount, allCards.length);
  const cKey = getLecRescueCacheKey(lec.id);

  let cachedItems = (!forceFresh && Array.isArray(rescueCache[cKey]?.items)) ? [...rescueCache[cKey].items] : [];
  if (cachedItems.length >= realNeed) {
    return cachedItems.slice(0, realNeed);
  }

  const existingCardIds = new Set(cachedItems.map(x => x.cardId));
  const existingQStems = new Set(cachedItems.map(x => cleanTxt(x.q).toLowerCase().slice(0, 120)));
  const cleanName = String(lec.name || '').replace(/\s*\(\d+[–-]\d+\)\s*$/, '').trim() || lec.id;

  let attempts = 0;
  while (cachedItems.length < realNeed && attempts < 4) {
    attempts++;
    const deficit = realNeed - cachedItems.length;
    const batchNeed = Math.min(RESCUE_BATCH_SIZE, deficit);
    const chosenCards = selectHighYieldCards(allCards, existingCardIds, 55);
    if (!chosenCards.length) break;

    const maxTok = Math.min(6200, Math.max(2400, batchNeed * 480));
    const res = await callRescueAI(PROMPT_RESCUE_BATCH(cleanName, chosenCards, batchNeed, existingCardIds.size), maxTok, 38000);
    const fresh = normalizeRescueItems(res?.items, lec, chosenCards, existingCardIds, existingQStems);
    if (!fresh.length) {
      if (attempts >= 2) break;
      continue;
    }
    // Keep sequential slide flow within each lecture batch
    fresh.sort((a, b) => (a.slide || 0) - (b.slide || 0));
    cachedItems.push(...fresh);
    rescueCache[cKey] = { updatedAt: Date.now(), items: cachedItems };
    saveRescueCache();
    if (onChunk) onChunk(fresh, cachedItems.length, realNeed, [...cachedItems]);
  }

  return cachedItems.slice(0, realNeed);
}

/* ==================== PICKER VIEW: SINGLE & MULTI-LECTURE ==================== */
let _rescuePickerPrefs = {
  multiMode: 'per_lec_5',   // 'per_lec_5' | 'total_20' | 'total_30' | 'total_40'
  singleCount: 20,          // 10 | 15 | 20 | 30
  quizStyle: 'learn_first'  // 'learn_first' | 'test_only'
};

function viewExamRescue() {
  const lecs = (S.lectures || []).filter(l => getLecCards(l.id).length > 0);
  if (!lecs.length) {
    $('#app').innerHTML = `<div class="card" style="text-align:center"><h2>لا توجد محاضرات مرفوعة</h2><p class="mut">ارفع محاضرة الأول عشان نجهزلك أهم الأسئلة ومعلوماتها.</p><button class="btn sm" id="rscGoUp">رفع محاضرة</button></div>`;
    $('#rscGoUp').onclick = () => goView('upload');
    return;
  }

  const wsProg = getWsRescueProg();
  const saved = wsProg.savedSession && Array.isArray(wsProg.savedSession.items) && wsProg.savedSession.items.length && !wsProg.savedSession.done
    ? wsProg.savedSession : null;
  const isMulti = lecs.length > 1;
  const totalCards = S.cards.length;

  // Compute safe default single count for 1-lecture workspace
  const onlyLec = lecs[0];
  const onlyCnt = isMulti ? 0 : getLecCards(onlyLec.id).length;
  if (!isMulti && _rescuePickerPrefs.singleCount > onlyCnt) {
    _rescuePickerPrefs.singleCount = onlyCnt >= 20 ? 20 : (onlyCnt >= 10 ? 10 : onlyCnt);
  }

  const quotas = isMulti ? computeRescueQuotas(_rescuePickerPrefs.multiMode) : [];
  const totalPlanned = isMulti ? quotas.reduce((s, q) => s + q.count, 0) : Math.min(_rescuePickerPrefs.singleCount, onlyCnt);

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div>
        <h1 style="margin:0;display:flex;align-items:center;gap:8px">${IC.bolt('sm')} <span>إنقاذ ليلة الامتحان</span></h1>
        <div class="mut">معلومة وتريكتها، ثم سؤال MCQ مباشر</div>
      </div>
    </div>

    ${saved ? `
      <div class="resume-banner" style="border-color:var(--yel-b);background:var(--yel-s)">
        <div class="flex">${IC.clock('sm')}
          <div>
            <b>عندك جلسة إنقاذ غير مكتملة</b>
            <div class="mut">${esc(saved.title || 'جلسة مراجعة')} · واقف عند ${saved.idx + 1} / ${saved.items.length}</div>
          </div>
        </div>
        <div class="flex">
          <button type="button" class="btn sm" id="btnResumeRescue">استكمال</button>
          <button type="button" class="btn sm sec" id="btnDropRescue">إلغاء</button>
        </div>
      </div>` : ''}

    <!-- Mode Switcher (Applies to both single & multi) -->
    <div class="rsc-style-bar">
      <button type="button" class="rsc-style-btn ${_rescuePickerPrefs.quizStyle === 'learn_first' ? 'on' : ''}" data-rstyle="learn_first">
        <b>معلومة ثم سؤال</b>
        <small>تفهم الفكرة والتريكة الأول وبعدين تحل</small>
      </button>
      <button type="button" class="rsc-style-btn ${_rescuePickerPrefs.quizStyle === 'test_only' ? 'on' : ''}" data-rstyle="test_only">
        <b>اختبرني بس</b>
        <small>تبدأ بالسؤال فوراً والشرح مخفي</small>
      </button>
    </div>

    ${isMulti ? `
      <!-- MULTI-LECTURE: Option 1 — Balanced Full Revision -->
      <div class="card rsc-hero-card">
        <div class="between" style="margin-bottom:10px">
          <div>
            <h2 style="margin:0">شامل متوازن (${fmtArCount(lecs.length, 'محاضرة', 'محاضرتان', 'محاضرات', 'محاضرة')})</h2>
            <p class="mut">توزيع متوازن يغطي كل المحاضرات.</p>
          </div>
          <span class="badge pri">${totalPlanned} سؤال</span>
        </div>

        <label style="margin-top:4px">عدد الأسئلة الإجمالي</label>
        <div class="rsc-count-row">
          <button type="button" class="rsc-pill ${_rescuePickerPrefs.multiMode === 'per_lec_5' ? 'on' : ''}" data-mmode="per_lec_5">5 من كل محاضرة (${lecs.reduce((s,l)=>s+Math.min(5,getLecCards(l.id).length),0)})</button>
          ${totalCards >= 20 ? `<button type="button" class="rsc-pill ${_rescuePickerPrefs.multiMode === 'total_20' ? 'on' : ''}" data-mmode="total_20">أهم 20</button>` : ''}
          ${totalCards >= 30 ? `<button type="button" class="rsc-pill ${_rescuePickerPrefs.multiMode === 'total_30' ? 'on' : ''}" data-mmode="total_30">أهم 30</button>` : ''}
          ${totalCards >= 40 ? `<button type="button" class="rsc-pill ${_rescuePickerPrefs.multiMode === 'total_40' ? 'on' : ''}" data-mmode="total_40">أهم 40</button>` : ''}
        </div>

        <div class="rsc-quota-chips">
          ${quotas.map(q => {
            const meta = getLecShortLabel(q.lec, q.idx);
            const cachedN = getCachedRescueCount(q.lec.id);
            return `<span class="rsc-qchip ${cachedN >= q.count ? 'cached' : ''}" title="${esc(meta.name)}"><b>${esc(meta.code)}</b>: ${q.count}${cachedN >= q.count ? ' ✓' : ''}</span>`;
          }).join('')}
        </div>

        <button type="button" class="btn" id="btnStartMultiRescue" style="margin-top:14px">
          ${IC.bolt('sm')} <span>ابدأ الإنقاذ الشامل (${totalPlanned} سؤال)</span>
        </button>
        <div id="rscMsg" class="mut" style="margin-top:8px;text-align:center"></div>
      </div>

      <!-- MULTI-LECTURE: Option 2 — Single Lecture Picker -->
      <div class="between" style="margin:18px 2px 10px">
        <b style="font-size:15.5px">أو اختار محاضرة بعينها</b>
        <div class="rsc-mini-cnt">
          <span class="mut" style="font-size:12px">العدد:</span>
          ${[10, 15, 20].map(n => `<button type="button" class="rsc-mini-btn ${_rescuePickerPrefs.singleCount === n ? 'on' : ''}" data-scnt="${n}">${n}</button>`).join('')}
        </div>
      </div>

      <div class="rsc-lec-list">
        ${lecs.map((lec, idx) => {
          const meta = getLecShortLabel(lec, idx);
          const lCards = getLecCards(lec.id);
          const cachedN = getCachedRescueCount(lec.id);
          const st = wsProg.lecStats[lec.id];
          const realN = Math.min(_rescuePickerPrefs.singleCount, lCards.length);
          return `
          <div class="rsc-lec-card">
            <div style="flex:1;min-width:170px">
              <div class="flex" style="gap:6px;margin-bottom:3px">
                <span class="badge pri">${esc(meta.code)}</span>
                <b style="font-size:14.5px">${esc(meta.name)}</b>
                ${cachedN > 0 ? `<span class="badge grn">جاهز ${cachedN}</span>` : ''}
                ${st ? `<span class="badge ${st.pct >= 75 ? 'grn' : 'hi'}">آخر نتيجة ${st.pct}%</span>` : ''}
              </div>
              <div class="mut" style="font-size:12px">${fmtArCount(lCards.length, 'نقطة', 'نقطتان', 'نقاط', 'نقطة')} · ${lec.totalSlides || 0} سلايد${lCards.length < _rescuePickerPrefs.singleCount ? ` · <span style="color:var(--yel);font-weight:700">المتاح ${lCards.length} فقط من ${_rescuePickerPrefs.singleCount}</span>` : ''}</div>
            </div>
            <div class="flex" style="gap:6px">
              ${cachedN > 0 ? `<button type="button" class="ibtn icon-only" data-rrefresh="${esc(lec.id)}" title="توليد أسئلة جديدة" style="width:36px;height:36px">${IC.refresh('sm')}</button>` : ''}
              <button type="button" class="btn sm" data-rstart-lec="${esc(lec.id)}">${lCards.length < _rescuePickerPrefs.singleCount ? `كل المتاح (${realN})` : `ابدأ (${realN})`} ${IC.arrowL('sm')}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    ` : `
      <!-- SINGLE LECTURE CLEAN PICKER -->
      <div class="card rsc-hero-card">
        <div class="between" style="margin-bottom:10px">
          <div>
            <h2 style="margin:0">${esc(getLecShortLabel(onlyLec, 0).name)}</h2>
            <p class="mut">${onlyCnt} كارت شرح${onlyLec.totalSlides ? ` · ${onlyLec.totalSlides} سلايد` : ''}${getCachedRescueCount(onlyLec.id) ? ` · جاهز ${getCachedRescueCount(onlyLec.id)} سؤال محفوظ` : ''}</p>
          </div>
          ${wsProg.lecStats[onlyLec.id] ? `<span class="badge ${wsProg.lecStats[onlyLec.id].pct >= 75 ? 'grn' : 'hi'}">آخر نتيجة ${wsProg.lecStats[onlyLec.id].pct}%</span>` : ''}
        </div>

        <label style="margin-top:4px">عايز تراجع كام سؤال؟</label>
        <div class="rsc-count-row">
          ${(() => {
            const maxCap = Math.min(30, onlyCnt);
            const set = new Set([10, 20, 30].filter(n => n < maxCap));
            set.add(maxCap);
            const list = [...set].sort((a, b) => a - b);
            return list.map(actual => {
              const active = _rescuePickerPrefs.singleCount === actual;
              const label = actual === onlyCnt && onlyCnt < 30 ? `كل المحاضرة (${actual})` : `أهم ${actual}${actual === 20 ? ' (موصى به)' : ''}`;
              return `<button type="button" class="rsc-pill ${active ? 'on' : ''}" data-scnt="${actual}">${label}</button>`;
            }).join('');
          })()}
        </div>

        <div class="flex" style="margin-top:14px;gap:8px">
          <button type="button" class="btn" id="btnStartSingleRescue" style="flex:1;margin-top:0">
            ${IC.bolt('sm')} <span>ابدأ الإنقاذ الآن (${totalPlanned} سؤال)</span>
          </button>
          ${getCachedRescueCount(onlyLec.id) > 0 ? `<button type="button" class="ibtn icon-only" id="btnRefreshSingle" title="توليد أسئلة جديدة" style="height:44px;width:44px">${IC.refresh('sm')}</button>` : ''}
        </div>
        <div id="rscMsg" class="mut" style="margin-top:8px;text-align:center"></div>
      </div>
    `}
  </div>`;

  // Wire style toggle
  document.querySelectorAll('[data-rstyle]').forEach(b => b.onclick = () => {
    _rescuePickerPrefs.quizStyle = b.dataset.rstyle;
    viewExamRescue();
  });

  // Wire resume/drop
  if ($('#btnResumeRescue')) {
    $('#btnResumeRescue').onclick = () => {
      activeRescue = { ...saved, bgLoading: false, bgDone: 0, bgTotal: 0 };
      renderActiveRescue();
    };
  }
  if ($('#btnDropRescue')) {
    $('#btnDropRescue').onclick = () => {
      wsProg.savedSession = null;
      saveRescueProg();
      viewExamRescue();
    };
  }

  // Multi mode pills
  document.querySelectorAll('[data-mmode]').forEach(b => b.onclick = () => {
    _rescuePickerPrefs.multiMode = b.dataset.mmode;
    viewExamRescue();
  });

  // Single count pills
  document.querySelectorAll('[data-scnt]').forEach(b => b.onclick = () => {
    _rescuePickerPrefs.singleCount = +b.dataset.scnt;
    viewExamRescue();
  });

  // Refresh cache buttons
  document.querySelectorAll('[data-rrefresh]').forEach(b => b.onclick = () => {
    const k = getLecRescueCacheKey(b.dataset.rrefresh);
    delete rescueCache[k];
    saveRescueCache();
    showToast('تم مسح الكاش — هنولّد أسئلة جديدة عند البدء', 'ok');
    viewExamRescue();
  });
  if ($('#btnRefreshSingle')) {
    $('#btnRefreshSingle').onclick = () => {
      const k = getLecRescueCacheKey(onlyLec.id);
      delete rescueCache[k];
      saveRescueCache();
      showToast('تم مسح الكاش — هنولّد أسئلة جديدة عند البدء', 'ok');
      viewExamRescue();
    };
  }

  // Start Single Lecture Rescue
  const launchSingle = async (lecId, countReq, triggerBtn = null) => {
    const lec = lecs.find(l => l.id === lecId);
    if (!lec) return;
    const allCards = getLecCards(lec.id);
    const realCount = Math.min(countReq, allCards.length);
    if (!realCount) return;

    const myToken = ++_rescueToken;
    const meta = getLecShortLabel(lec, lecs.indexOf(lec));
    const msgEl = $('#rscMsg');
    const origBtnHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) triggerBtn.innerHTML = `<span class="gen-spinner" style="width:14px;height:14px;border-width:2px"></span><span>جاري التجهيز...</span>`;
    const clampedNote = realCount < countReq ? ` (كل المتاح من أصل ${countReq})` : '';
    if (msgEl) msgEl.innerHTML = `<div class="gen-loader"><span class="gen-spinner"></span><span>جاري اختيار أهم ${realCount} سؤال${clampedNote} من ${esc(meta.name)}...</span></div>`;
    document.querySelectorAll('#btnStartSingleRescue, [data-rstart-lec], #btnStartMultiRescue').forEach(x => x.disabled = true);

    try {
      const cKey = getLecRescueCacheKey(lec.id);
      const cached = Array.isArray(rescueCache[cKey]?.items) ? rescueCache[cKey].items : [];

      let opened = false;
      const openSession = (initialItems, isMoreLoading) => {
        if (myToken !== _rescueToken) return;
        opened = true;
        activeRescue = {
          title: meta.name,
          scope: lec.id,
          isRetry: false,
          items: initialItems.slice(0, realCount),
          expectedTotal: realCount,
          idx: 0,
          step: _rescuePickerPrefs.quizStyle === 'test_only' ? 'quiz' : 'learn',
          style: _rescuePickerPrefs.quizStyle,
          showMeaning: false,
          showJump: false,
          showPeek: false,
          done: false,
          resultFilter: 'wrong',
          bgLoading: isMoreLoading,
          bgDone: initialItems.length,
          bgTotal: realCount
        };
        persistActiveRescue();
        renderActiveRescue();
      };

      if (cached.length >= realCount) {
        openSession(cached.slice(0, realCount), false);
        return;
      }

      if (cached.length >= 4) {
        openSession([...cached], true);
        const full = await ensureRescueItemsForLecture(lec, realCount, {
          onChunk: (fresh) => {
            if (myToken !== _rescueToken || !activeRescue) return;
            appendRescueItemsSurgical(fresh);
          }
        });
        if (myToken === _rescueToken && activeRescue) {
          activeRescue.bgLoading = false;
          activeRescue.expectedTotal = activeRescue.items.length;
          updateRescueBgStatus();
          persistActiveRescue();
        }
        return;
      }

      // Need fresh generation: open on FIRST chunk (~4s), continue remaining silently in background!
      await ensureRescueItemsForLecture(lec, realCount, {
        onChunk: (fresh, curLen, _need, allSoFar) => {
          if (myToken !== _rescueToken) return;
          if (!opened) {
            openSession(allSoFar || fresh, curLen < realCount);
          } else {
            appendRescueItemsSurgical(fresh);
          }
        }
      });

      if (myToken !== _rescueToken) return;
      if (!opened) throw new Error('تعذر تجهيز الأسئلة — حاول مرة أخرى');
      if (activeRescue) {
        activeRescue.bgLoading = false;
        activeRescue.expectedTotal = activeRescue.items.length;
        updateRescueBgStatus();
        persistActiveRescue();
      }
    } catch (e) {
      if (myToken !== _rescueToken) return;
      if (triggerBtn) triggerBtn.innerHTML = origBtnHtml;
      if (msgEl) msgEl.textContent = e.message || 'تعذر الاتصال — حاول مرة أخرى';
      document.querySelectorAll('#btnStartSingleRescue, [data-rstart-lec], #btnStartMultiRescue').forEach(x => x.disabled = false);
    }
  };

  if ($('#btnStartSingleRescue')) {
    $('#btnStartSingleRescue').onclick = () => launchSingle(onlyLec.id, _rescuePickerPrefs.singleCount, $('#btnStartSingleRescue'));
  }
  document.querySelectorAll('[data-rstart-lec]').forEach(b => b.onclick = () => {
    launchSingle(b.dataset.rstartLec, _rescuePickerPrefs.singleCount, b);
  });

  // Start Balanced Multi-Lecture Rescue (progressive per-lecture parallel loader!)
  if ($('#btnStartMultiRescue')) {
    $('#btnStartMultiRescue').onclick = async () => {
      const plan = computeRescueQuotas(_rescuePickerPrefs.multiMode);
      if (!plan.length) return;

      const myToken = ++_rescueToken;
      const totalNeed = plan.reduce((s, p) => s + p.count, 0);
      const msgEl = $('#rscMsg');
      if (msgEl) msgEl.innerHTML = `<div class="gen-loader"><span class="gen-spinner"></span><span>جاري تجهيز أهم النقط من ${plan.length} محاضرات (توزيع متوازن)...</span></div>`;
      document.querySelectorAll('#btnStartMultiRescue, [data-rstart-lec]').forEach(x => x.disabled = true);

      try {
        const collected = new Array(plan.length).fill(null);
        let opened = false;
        let doneLecs = 0;

        // First grab all already-cached lectures instantly!
        for (let i = 0; i < plan.length; i++) {
          const p = plan[i];
          const cKey = getLecRescueCacheKey(p.lec.id);
          const cached = Array.isArray(rescueCache[cKey]?.items) ? rescueCache[cKey].items : [];
          if (cached.length >= p.count) {
            collected[i] = cached.slice(0, p.count);
            doneLecs++;
          }
        }

        const openNow = (firstItems, stillLoading) => {
          if (myToken !== _rescueToken) return;
          opened = true;
          activeRescue = {
            title: `إنقاذ شامل (${plan.length} محاضرات)`,
            scope: 'all',
            isRetry: false,
            items: [...firstItems],
            expectedTotal: totalNeed,
            idx: 0,
            step: _rescuePickerPrefs.quizStyle === 'test_only' ? 'quiz' : 'learn',
            style: _rescuePickerPrefs.quizStyle,
            showMeaning: false,
            showJump: false,
            showPeek: false,
            done: false,
            resultFilter: 'wrong',
            bgLoading: stillLoading,
            bgDone: doneLecs,
            bgTotal: plan.length
          };
          persistActiveRescue();
          renderActiveRescue();
        };

        const alreadyReady = collected.flat().filter(Boolean);
        if (alreadyReady.length > 0) {
          openNow(alreadyReady, doneLecs < plan.length);
        }

        // Fetch remaining uncached lectures (2 parallel workers for speed & rate-limit safety)
        const pendingIndices = plan.map((_, i) => i).filter(i => !collected[i]);
        let nextP = 0;
        const worker = async () => {
          while (nextP < pendingIndices.length && myToken === _rescueToken) {
            const pIdx = pendingIndices[nextP++];
            const p = plan[pIdx];
            try {
              const items = await ensureRescueItemsForLecture(p.lec, p.count);
              if (myToken !== _rescueToken) return;
              collected[pIdx] = items;
              doneLecs++;
              if (!opened && items.length > 0) {
                openNow(items, doneLecs < plan.length);
              } else if (opened && items.length > 0) {
                activeRescue.bgDone = doneLecs;
                appendRescueItemsSurgical(items);
              }
            } catch {
              doneLecs++;
              if (activeRescue && myToken === _rescueToken) {
                activeRescue.bgDone = doneLecs;
                updateRescueBgStatus();
              }
            }
          }
        };

        await Promise.all(Array.from({ length: Math.min(2, pendingIndices.length) }, () => worker()));
        if (myToken !== _rescueToken) return;
        if (!opened) throw new Error('تعذر تجهيز الأسئلة — تأكد من الإنترنت أو مفتاح الـ API');
        if (activeRescue) {
          activeRescue.bgLoading = false;
          activeRescue.expectedTotal = activeRescue.items.length;
          updateRescueBgStatus();
          persistActiveRescue();
        }
      } catch (e) {
        if (myToken !== _rescueToken) return;
        if (msgEl) msgEl.textContent = e.message || 'تعذر تجهيز الأسئلة';
        document.querySelectorAll('#btnStartMultiRescue, [data-rstart-lec]').forEach(x => x.disabled = false);
      }
    };
  }
}

/* Surgical DOM update when background lecture finishes (zero flicker, never resets user selection!) */
function appendRescueItemsSurgical(newItems) {
  if (!activeRescue || !Array.isArray(newItems) || !newItems.length) return;
  const seen = new Set(activeRescue.items.map(x => cleanTxt(x.q).toLowerCase().slice(0, 120)));
  for (const it of newItems) {
    const key = cleanTxt(it.q).toLowerCase().slice(0, 120);
    if (!seen.has(key)) {
      seen.add(key);
      activeRescue.items.push(it);
    }
  }
  updateRescueBgStatus();
  persistActiveRescue();
}

function updateRescueBgStatus() {
  if (!activeRescue) return;
  const jBtn = $('#btnJumpRescue');
  const totalDisp = Math.max(activeRescue.items.length, activeRescue.bgLoading ? activeRescue.expectedTotal : activeRescue.items.length);
  if (jBtn) jBtn.innerHTML = `<b>${activeRescue.idx + 1}</b> / ${totalDisp} ▾`;
  const pill = $('#rscBgPill');
  if (pill) {
    if (activeRescue.bgLoading) {
      pill.classList.remove('hide');
      pill.innerHTML = `<span class="gen-spinner" style="width:12px;height:12px;border-width:2px"></span><span>جاهز ${activeRescue.items.length} من ~${activeRescue.expectedTotal} — بنكمل تحميل الباقي</span>`;
    } else {
      pill.classList.add('hide');
    }
  }
  const nx = $('#rNext');
  if (nx) {
    if (activeRescue.idx + 1 < activeRescue.items.length) {
      nx.innerHTML = `<span>المعلومة التالية</span> ${IC.arrowL('sm')}`;
      nx.className = 'btn sm';
    } else if (!activeRescue.bgLoading) {
      nx.innerHTML = `${IC.checkCircle('sm')} <span>إنهاء وعرض النتيجة</span>`;
      nx.className = 'btn sm grn';
      nx.id = 'rFinish';
      nx.onclick = finishRescueSession;
    }
  }
}

function persistActiveRescue() {
  const wp = getWsRescueProg();
  if (!activeRescue || activeRescue.done || activeRescue.isRetry) {
    wp.savedSession = null;
  } else {
    wp.savedSession = {
      title: activeRescue.title,
      scope: activeRescue.scope,
      items: activeRescue.items,
      expectedTotal: activeRescue.expectedTotal,
      idx: activeRescue.idx,
      step: activeRescue.step,
      style: activeRescue.style
    };
  }
  saveRescueProg();
}

function exitRescueToPicker() {
  promptLeave(
    'هل تريد الخروج من جلسة الإنقاذ؟',
    'تقدمك محفوظ وتقدر تكمل من نفس النقطة في أي وقت.',
    () => {
      _rescueToken++;
      persistActiveRescue();
      activeRescue = null;
      document.body.classList.remove('fs-mode');
      render();
    }
  );
}

/* ==================== ACTIVE RESCUE RUNNER (INFO -> TRAP -> MCQ LOOP) ==================== */
function renderActiveRescue() {
  const ar = activeRescue;
  if (!ar || !Array.isArray(ar.items) || !ar.items.length) {
    activeRescue = null;
    document.body.classList.remove('fs-mode');
    render();
    return;
  }

  if (ar.done) {
    renderRescueSummary();
    return;
  }

  document.body.classList.add('fs-mode');
  const item = ar.items[ar.idx];
  const refCard = S.cards.find(c => c.id === item.cardId) || null;
  const totalDisp = Math.max(ar.items.length, ar.bgLoading ? ar.expectedTotal : ar.items.length);
  const pct = Math.min(100, Math.round(((ar.idx + 1) / totalDisp) * 100));
  const hasSlidePdf = !!(item.lec && S.pdfBinKeys && S.pdfBinKeys[item.lec]);
  const hasSlideThumb = !!(item.lec && S.slideImgs && S.slideImgs[`${item.lec}_${item.slide}`]);
  const canViewSlide = hasSlidePdf || hasSlideThumb;
  const isAnswered = Number.isInteger(item.pick);
  const isRight = isAnswered && item.pick === item.a;
  const ltrs = ['A', 'B', 'C', 'D'];
  const isLastLoaded = ar.idx + 1 >= ar.items.length;

  $('#app').innerHTML = `
  <div class="fs-shell">
    <div class="fs-bar">
      <button type="button" class="btn sm sec" id="btnRExit">${IC.arrowR('sm')} <span>خروج</span></button>
      <div class="flex" style="gap:6px">
        ${ar.isRetry ? `<span class="badge red">مراجعة الأخطاء</span>` : `<span class="badge pri">${esc(item.lec)} · S${item.slide}</span>`}
        <button type="button" class="jump-pill" id="btnJumpRescue" title="انتقال سريع"><b>${ar.idx + 1}</b> / ${totalDisp} ▾</button>
      </div>
      <button type="button" class="btn sm ${ar.style === 'test_only' ? 'soft' : 'sec'}" id="btnToggleRStyle" style="font-size:12px">
        ${ar.style === 'test_only' ? 'أظهر الشرح' : 'اختبرني بس'}
      </button>
    </div>

    <div class="bar"><i style="width:${pct}%"></i></div>
    <div id="rscBgPill" class="rsc-bg-pill ${ar.bgLoading ? '' : 'hide'}">
      <span class="gen-spinner" style="width:12px;height:12px;border-width:2px"></span>
      <span>جاهز ${ar.items.length} من ~${ar.expectedTotal} — بنكمل تحميل الباقي</span>
    </div>

    <div class="fs-body">
      <div class="ccard rsc-card anim-in" data-card-id="${esc(item.cardId)}">
        <div>
          <!-- Card Header: Lecture/Slide + Concept + View Original Slide -->
          <div class="between" style="margin-bottom:10px;gap:8px">
            <span class="mut" style="font-size:12px;font-weight:700">${esc(item.lecName)}</span>
            <div class="flex" style="gap:6px">
              ${canViewSlide ? `<button type="button" class="btn sm soft" id="btnRViewSlide" style="padding:4px 10px;min-height:30px;font-size:11.5px">${IC.image('sm')} <span>السلايد</span></button>` : ''}
              ${refCard ? `<button type="button" class="btn sm sec" data-ask-card="${esc(refCard.id)}" style="padding:4px 10px;min-height:30px;font-size:11.5px">${IC.msg('sm')} <span>اسأل</span></button>` : ''}
            </div>
          </div>

          ${ar.style === 'learn_first' ? `
            <div class="rsc-step-track">
              <span class="rsc-step-dot ${ar.step === 'learn' ? 'on' : 'done'}">1 المعلومة</span>
              <span class="rsc-step-dot ${ar.step === 'quiz' ? 'on' : ''}">2 السؤال</span>
            </div>` : ''}
          <div class="k-term" style="margin:2px 0 14px">${esc(item.concept)}</div>

          ${ar.step === 'learn' ? `
            <!-- STEP 1: المعلومة + تريكة الدكتور -->
            <div class="rsc-info-box">
              <div class="rsc-info-lbl">${IC.bulb('sm')} <span>الزتونة</span></div>
              <div class="ar-explain" style="padding:0">${fmtArRich(item.zatoona, { stripLeadingLabel: true })}</div>
            </div>

            ${item.trap ? `
              <div class="rsc-trap-box">
                <span class="rsc-trap-lbl">${IC.alert('sm')} تريكة الامتحان</span>
                <div>${fmtAr(stripTrapPrefix(item.trap))}</div>
              </div>` : ''}

            <button type="button" class="btn rsc-go-q-btn" id="btnRToQuiz">
              <span>اختبرني في السؤال</span> ${IC.arrowL('sm')}
            </button>
          ` : `
            <!-- STEP 2: سؤال MCQ الحقيقي -->
            <div class="flex" style="margin-bottom:10px;gap:6px">
              <button type="button" class="btn sm ${ar.showPeek ? '' : 'soft'}" id="btnRPeek" style="padding:5px 11px;min-height:32px;font-size:12px">
                ${IC.book('sm')} <span>${ar.showPeek ? 'إخفاء المعلومة' : 'راجع المعلومة'}</span>
              </button>
              ${item.qMeaning ? `
                <button type="button" class="btn sm ${ar.showMeaning ? '' : 'sec'}" id="btnRMean" style="padding:5px 11px;min-height:32px;font-size:12px">
                  ${IC.help('sm')} <span>فهمني السؤال</span>
                </button>` : ''}
            </div>

            ${ar.showPeek ? `
              <div class="rsc-peek-panel anim-in">
                <div class="ar-explain" style="padding:0;font-size:14.5px">${fmtArRich(item.zatoona, { stripLeadingLabel: true })}</div>
                ${item.trap ? `<div class="rsc-trap-inline"><b>تريكة:</b> ${fmtAr(stripTrapPrefix(item.trap))}</div>` : ''}
              </div>` : ''}

            <div class="q-text" style="margin:10px 0 14px">${esc(item.q)}</div>

            ${ar.showMeaning && item.qMeaning ? `
              <div class="slide-panel" style="margin-bottom:12px">
                <b>معنى السؤال:</b> ${fmtAr(item.qMeaning)}
              </div>` : ''}

            <div>
              ${item.o.map((optTxt, oIdx) => {
                let cls = '';
                if (isAnswered) {
                  if (oIdx === item.a) cls = 'ok';
                  else if (oIdx === item.pick) cls = 'no';
                }
                return `<button type="button" class="opt ${cls}" data-ropt="${oIdx}" ${isAnswered ? 'disabled' : ''}>
                  <span class="opt-ltr">${ltrs[oIdx] || oIdx + 1}</span>
                  <span>${esc(optTxt)}</span>
                </button>`;
              }).join('')}
            </div>

            ${isAnswered ? `
              <div class="fb ${isRight ? 'ok' : 'no'} anim-in">
                <b>${isRight ? 'إجابة صح' : 'الإجابة الصح:'}</b>
                ${item.why ? `<div style="margin-top:5px">${fmtAr(item.why)}</div>` : ''}
                ${item.trap ? `<div class="rsc-trap-inline" style="margin-top:8px"><b>تريكة الامتحان:</b> ${fmtAr(stripTrapPrefix(item.trap))}</div>` : ''}
                ${!isRight ? `<div class="mut" style="margin-top:6px;font-size:12px">اتحفظت تلقائياً عشان تعيدها في نهاية الجلسة.</div>` : ''}
              </div>` : ''}
          `}
        </div>
      </div>
    </div>

    <div class="fs-foot">
      <button type="button" class="btn sm sec" id="rPrev" ${ar.idx === 0 && (ar.style === 'test_only' || ar.step === 'learn') ? 'disabled' : ''}>
        ${IC.arrowR('sm')} <span>السابق</span>
      </button>
      ${ar.step === 'learn'
        ? `<button type="button" class="btn sm" id="rFootGoQ"><span>السؤال</span> ${IC.arrowL('sm')}</button>`
        : (isLastLoaded && !ar.bgLoading
          ? `<button type="button" class="btn sm grn" id="rFinish">${IC.checkCircle('sm')} <span>إنهاء وعرض النتيجة</span></button>`
          : `<button type="button" class="btn sm" id="rNext"><span>${isLastLoaded && ar.bgLoading ? 'تحميل السؤال التالي...' : 'المعلومة التالية'}</span> ${IC.arrowL('sm')}</button>`)}
    </div>
  </div>

  ${ar.showJump ? `
    <div class="modal-bg" id="jumpRescueBg">
      <div class="modal-box anim-in" style="max-width:460px">
        <div class="between" style="margin-bottom:12px">
          <h2 style="margin:0">انتقال سريع (${ar.items.length} جاهز)</h2>
          <button type="button" class="ibtn icon-only" id="btnCloseRJump">${IC.x('sm')}</button>
        </div>
        <div class="jump-grid">
          ${ar.items.map((it, j) => {
            let stCls = '';
            if (j === ar.idx) stCls = 'cur';
            else if (Number.isInteger(it.pick)) stCls = it.pick === it.a ? 'rsc-j-ok' : 'rsc-j-no';
            return `<button type="button" class="jump-item ${stCls}" data-rjump="${j}">
              <b>${j + 1}</b>
              <small>${esc(it.lec)}·S${it.slide}</small>
            </button>`;
          }).join('')}
        </div>
      </div>
    </div>` : ''}`;

  // Bind controls
  $('#btnRExit').onclick = exitRescueToPicker;
  $('#btnToggleRStyle').onclick = () => {
    ar.style = ar.style === 'test_only' ? 'learn_first' : 'test_only';
    _rescuePickerPrefs.quizStyle = ar.style;
    ar.step = ar.style === 'test_only' ? 'quiz' : (Number.isInteger(item.pick) ? 'quiz' : 'learn');
    ar.showPeek = false;
    persistActiveRescue();
    renderActiveRescue();
  };

  if ($('#btnRViewSlide')) {
    $('#btnRViewSlide').onclick = async () => {
      let url = '';
      if (hasSlidePdf && typeof SlideRenderer !== 'undefined') {
        url = await SlideRenderer.getSlideUrl(item.lec, item.slide, 1.45);
      }
      if (!url && hasSlideThumb) {
        const im = S.slideImgs[`${item.lec}_${item.slide}`];
        url = im?.full || im?.crop || '';
      }
      if (url) openImageLightbox(url, { lec: item.lec, slide: item.slide, cardId: item.cardId });
      else showToast('السلايد غير متاحة لهذا العنصر', 'err');
    };
  }

  const goQuiz = () => { ar.step = 'quiz'; ar.showPeek = false; ar.showMeaning = false; persistActiveRescue(); renderActiveRescue(); };
  if ($('#btnRToQuiz')) $('#btnRToQuiz').onclick = goQuiz;
  if ($('#rFootGoQ')) $('#rFootGoQ').onclick = goQuiz;

  if ($('#btnRPeek')) $('#btnRPeek').onclick = () => { ar.showPeek = !ar.showPeek; renderActiveRescue(); };
  if ($('#btnRMean')) $('#btnRMean').onclick = () => { ar.showMeaning = !ar.showMeaning; renderActiveRescue(); };

  // Option selection
  document.querySelectorAll('[data-ropt]').forEach(b => b.onclick = () => {
    if (Number.isInteger(item.pick)) return;
    const pick = +b.dataset.ropt;
    item.pick = pick;
    if (pick !== item.a && item.cardId && !S.wrongIds.includes(item.cardId)) {
      S.wrongIds.push(item.cardId);
      saveState();
    }
    persistActiveRescue();
    renderActiveRescue();
  });

  // Jump modal
  $('#btnJumpRescue').onclick = () => { ar.showJump = !ar.showJump; renderActiveRescue(); };
  if ($('#btnCloseRJump')) $('#btnCloseRJump').onclick = () => { ar.showJump = false; renderActiveRescue(); };
  if ($('#jumpRescueBg')) $('#jumpRescueBg').onclick = e => { if (e.target === $('#jumpRescueBg')) { ar.showJump = false; renderActiveRescue(); } };
  document.querySelectorAll('[data-rjump]').forEach(b => b.onclick = () => {
    ar.idx = +b.dataset.rjump;
    ar.showJump = false; ar.showPeek = false; ar.showMeaning = false;
    ar.step = (ar.style === 'test_only' || Number.isInteger(ar.items[ar.idx].pick)) ? 'quiz' : 'learn';
    persistActiveRescue();
    renderActiveRescue();
  });

  // Navigation
  $('#rPrev').onclick = () => {
    if (ar.step === 'quiz' && ar.style === 'learn_first') {
      ar.step = 'learn'; ar.showPeek = false; ar.showMeaning = false;
      persistActiveRescue(); renderActiveRescue(); return;
    }
    if (ar.idx > 0) {
      ar.idx--;
      ar.showPeek = false; ar.showMeaning = false;
      ar.step = (ar.style === 'test_only' || Number.isInteger(ar.items[ar.idx].pick)) ? 'quiz' : 'learn';
      persistActiveRescue(); renderActiveRescue();
    }
  };

  if ($('#rNext')) {
    $('#rNext').onclick = () => {
      if (ar.idx + 1 < ar.items.length) {
        ar.idx++;
        ar.showPeek = false; ar.showMeaning = false;
        ar.step = (ar.style === 'test_only' || Number.isInteger(ar.items[ar.idx].pick)) ? 'quiz' : 'learn';
        persistActiveRescue(); renderActiveRescue();
      } else if (ar.bgLoading) {
        showToast('ثواني — بنجهز السؤال التالي من المحاضرة...', 'ok');
      } else {
        finishRescueSession();
      }
    };
  }
  if ($('#rFinish')) $('#rFinish').onclick = finishRescueSession;
}

function finishRescueSession() {
  if (!activeRescue) return;
  activeRescue.done = true;
  activeRescue.bgLoading = false;

  // Record per-lecture accuracy stats
  const wp = getWsRescueProg();
  const byLec = {};
  for (const it of activeRescue.items) {
    if (!byLec[it.lec]) byLec[it.lec] = { ok: 0, total: 0 };
    byLec[it.lec].total++;
    if (it.pick === it.a) byLec[it.lec].ok++;
  }
  for (const [lid, st] of Object.entries(byLec)) {
    wp.lecStats[lid] = { ok: st.ok, total: st.total, pct: Math.round((st.ok / (st.total || 1)) * 100), at: Date.now() };
  }
  wp.savedSession = null;
  saveRescueProg();
  renderRescueSummary();
}

function renderRescueSummary() {
  document.body.classList.remove('fs-mode');
  const ar = activeRescue;
  const total = ar.items.length;
  const okN = ar.items.filter(x => x.pick === x.a).length;
  const wrong = ar.items.filter(x => x.pick !== x.a);
  const pct = total ? Math.round((okN / total) * 100) : 0;
  const grade = pct >= 85 ? 'ممتاز — جاهز للجنة!' : (pct >= 75 ? 'جيد جداً' : (pct >= 60 ? 'كويس — راجع غلطاتك' : 'محتاج لفة كمان على الأخطاء'));
  const ringColor = pct >= 75 ? 'var(--grn)' : (pct >= 50 ? 'var(--yel)' : 'var(--red)');
  const circ = 2 * Math.PI * 52;

  // Per-lecture breakdown
  const lecMap = {};
  for (const it of ar.items) {
    if (!lecMap[it.lec]) lecMap[it.lec] = { name: it.lecName, ok: 0, total: 0 };
    lecMap[it.lec].total++;
    if (it.pick === it.a) lecMap[it.lec].ok++;
  }
  const lecRows = Object.entries(lecMap);
  const filterMode = ar.resultFilter || (wrong.length ? 'wrong' : 'all');
  const shown = filterMode === 'wrong' ? wrong : ar.items;
  const ltrs = ['A', 'B', 'C', 'D'];

  $('#app').innerHTML = `
  <div class="card anim-in" style="text-align:center">
    <h1>${ar.isRetry ? 'نتيجة إعادة الأخطاء' : `ملخص ${esc(ar.title)}`}</h1>
    <div class="score-ring-wrap">
      <svg viewBox="0 0 126 126">
        <circle cx="63" cy="63" r="52" fill="none" stroke="var(--surface2)" stroke-width="10"/>
        <circle cx="63" cy="63" r="52" fill="none" stroke="${ringColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ - (pct / 100) * circ}"/>
      </svg>
      <div class="score-ring-val"><b style="color:${ringColor}">${pct}%</b><span>${okN} / ${total}</span></div>
    </div>
    <span class="grade-pill" style="background:${pct>=75?'var(--grn-s)':(pct>=50?'var(--yel-s)':'var(--red-s)')};color:${ringColor}">${grade}</span>

    ${lecRows.length > 1 ? `
      <div class="weak-map">
        <b style="font-size:13.5px">أداؤك في كل محاضرة:</b>
        ${lecRows.map(([lid, st]) => {
          const lp = Math.round((st.ok / (st.total || 1)) * 100);
          const low = lp < 65;
          return `<div class="weak-row ${low ? 'low' : ''}">
            <div class="between" style="font-size:13px">
              <b>${esc(lid)} · ${esc(st.name)}</b>
              <span class="flex">${low ? '<span class="badge red">محتاج مراجعة</span>' : ''}<b>${lp}% (${st.ok}/${st.total})</b></span>
            </div>
            <div class="weak-bar"><i style="width:${lp}%;background:${low ? 'var(--red)' : 'var(--grn)'}"></i></div>
          </div>`;
        }).join('')}
      </div>` : ''}

    <div class="grid2" style="margin-top:16px">
      ${wrong.length ? `<button type="button" class="btn grn" id="btnRRetryWrong">${IC.refresh('sm')} <span>إعادة الأخطاء (${wrong.length})</span></button>` : ''}
      <button type="button" class="btn ${wrong.length ? 'sec' : ''}" id="btnRBackPicker">${IC.arrowR('sm')} <span>اختيار محاضرة تانية</span></button>
    </div>
  </div>

  <div class="exam-filter-tabs">
    <button type="button" class="btn sm ${filterMode === 'wrong' ? '' : 'sec'}" id="rFltWrong">أخطائي فقط (${wrong.length})</button>
    <button type="button" class="btn sm ${filterMode === 'all' ? '' : 'sec'}" id="rFltAll">كل الأسئلة (${total})</button>
  </div>

  ${shown.length ? shown.map(it => {
    const ok = it.pick === it.a;
    const userTxt = Number.isInteger(it.pick) ? `${ltrs[it.pick]} — ${it.o[it.pick]}` : 'لم يُجاب';
    const rightTxt = `${ltrs[it.a]} — ${it.o[it.a]}`;
    const refCard = S.cards.find(c => c.id === it.cardId);
    return `
    <div class="ccard" style="margin-bottom:12px;border-right:4px solid ${ok ? 'var(--grn)' : 'var(--red)'}" data-card-id="${esc(it.cardId)}">
      <div class="between">
        <span class="badge ${ok ? 'grn' : 'red'}">${ok ? 'صح' : 'خطأ للمراجعة'}</span>
        <span class="mut" style="font-size:11.5px">${esc(it.lec)} · Slide ${it.slide}</span>
      </div>
      <div class="k-term" style="font-size:16px;margin:8px 0 6px">${esc(it.concept)}</div>
      <div class="rsc-peek-panel" style="margin-bottom:8px">
        <div class="ar-explain" style="padding:0;font-size:14px">${fmtArRich(it.zatoona, { stripLeadingLabel: true })}</div>
        ${it.trap ? `<div class="rsc-trap-inline"><b>تريكة:</b> ${fmtAr(stripTrapPrefix(it.trap))}</div>` : ''}
      </div>
      <div class="q-text" style="font-size:14.5px;margin:8px 0">${esc(it.q)}</div>
      ${!ok ? `<div class="mut" style="margin-bottom:4px">إجابتك: <b style="color:var(--red)">${esc(userTxt)}</b></div>` : ''}
      <div class="fb ok"><b>الصح:</b> <bdi class="en-inline">${esc(rightTxt)}</bdi>${it.why ? `<div style="margin-top:4px">${fmtAr(it.why)}</div>` : ''}</div>
      ${refCard ? `<div class="flex" style="margin-top:8px"><button type="button" class="btn sm soft" data-ask-card="${esc(refCard.id)}">${IC.msg('sm')} <span>اسأل الـ Tutor</span></button></div>` : ''}
    </div>`;
  }).join('') : '<div class="card mut" style="text-align:center">عاش يا بطل! مفيش أي غلطات في الجلسة دي.</div>'}`;

  $('#rFltWrong').onclick = () => { ar.resultFilter = 'wrong'; renderRescueSummary(); };
  $('#rFltAll').onclick = () => { ar.resultFilter = 'all'; renderRescueSummary(); };
  $('#btnRBackPicker').onclick = () => { activeRescue = null; viewExamRescue(); };
  if ($('#btnRRetryWrong')) {
    $('#btnRRetryWrong').onclick = () => {
      const retryItems = wrong.map(w => {
        const sh = shuffleQuestion({ k: 'mcq', q: w.q, o: w.o, a: w.a });
        return { ...w, q: sh.q, o: sh.o, a: sh.a, pick: null };
      });
      activeRescue = {
        title: 'مراجعة أخطائي',
        scope: ar.scope,
        isRetry: true,
        items: retryItems,
        expectedTotal: retryItems.length,
        idx: 0,
        step: 'learn',
        style: 'learn_first',
        showMeaning: false,
        showJump: false,
        showPeek: false,
        done: false,
        resultFilter: 'wrong',
        bgLoading: false,
        bgDone: 0,
        bgTotal: 0
      };
      renderActiveRescue();
    };
  }
}
