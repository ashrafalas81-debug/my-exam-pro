// Module 5: Smart Training, 5 Real Exams & Fullscreen Exam Runner
/* ==================== VIEW 6: ISOLATED TRAINING SETUP (ALL 5 OR SINGLE GROUP + OPTIONS) ==================== */
const SEQ_BATCH_SIZE = 10;

function markFigureCards(cards) {
  return cards.map(c => {
    const img = S.slideImgs?.[`${c.lec}_${c.slide}`];
    return { ...c, _hasFig: !!(img && img.isRealSpotter && img.crop) };
  });
}

async function attachAndVerifyFigures(qs, markedCards, qType = 'mix') {
  const maxFigs = Math.max(0, Math.floor(qs.length * 0.30));
  if (!maxFigs) return qs;
  const byId = new Map(markedCards.map(c => [c.id, c]));
  let count = 0;
  const checks = [];
  qs.forEach((q, idx) => {
    const c = byId.get(q.cardId);
    if (!c || !c._hasFig || count >= maxFigs || q.k === 'match') return;
    const crop = S.slideImgs[`${c.lec}_${c.slide}`].crop;
    const b64 = crop.includes(',') ? crop.split(',')[1] : '';
    if (!b64) return;
    q.fig = { lec: c.lec, slide: c.slide, idx: 0 };
    count++;
    const ansTxt = q.k === 'tf' ? (q.a ? 'True' : 'False') : (q.o?.[q.a] || '');
    checks.push({ idx, q, c, b64, ansTxt });
  });
  await Promise.all(checks.map(async ({ idx, q, c, b64, ansTxt }) => {
    const ok = await checkAnswerNotVisible(b64, q.q, ansTxt).catch(() => false);
    if (ok) return;
    try {
      const r = await callAI(PROMPT_GEN_SEQ_QS([{ ...c, _hasFig: false }], qType === 'cases' ? 'mcq' : qType, false), true, 1200, null, 18000);
      const nq = r?.qs?.[0];
      if (nq && nq.q && (nq.k === 'tf' ? typeof nq.a === 'boolean' : Array.isArray(nq.o) && nq.o.length >= 2 && Number.isInteger(nq.a))) {
        qs[idx] = { ...shuffleQuestion(nq), cardId: c.id, diff: q.diff, pick: null, flagged: false };
        return;
      }
    } catch {}
    delete qs[idx].fig;
  }));
  return qs;
}

async function generateSeqBatch(cardsBatch, qType, onWait = null) {
  const marked = markFigureCards(cardsBatch);
  const allowFigs = marked.some(c => c._hasFig);
  const res = await callAI(PROMPT_GEN_SEQ_QS(marked, qType, allowFigs), true, 5200, onWait, 28000);
  const rawQs = Array.isArray(res?.qs) ? res.qs : [];
  const validQs = rawQs
    .filter(q => q && q.q && (q.k === 'tf' ? typeof q.a === 'boolean' : Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.a)))
    .map((q, idx) => {
      const matched = marked.find(c => c.id === q.cardId) || marked[Math.min(idx, marked.length - 1)];
      return { ...shuffleQuestion(q), cardId: matched ? matched.id : q.cardId, pick: null };
    });
  return allowFigs ? await attachAndVerifyFigures(validQs, marked, qType) : validQs;
}

let seqPrefetchPromise = null;
function prefetchNextSeqBatch() {
  if (!activeQuiz || activeQuiz.done || activeQuiz.type !== 'custom' || !Array.isArray(activeQuiz.seqPool)) return;
  if (activeQuiz.seqFetching || activeQuiz.seqLoadedCount >= activeQuiz.seqPool.length) return;

  const nextIds = activeQuiz.seqPool.slice(activeQuiz.seqLoadedCount, activeQuiz.seqLoadedCount + SEQ_BATCH_SIZE);
  const nextCards = nextIds.map(id => S.cards.find(c => c.id === id)).filter(Boolean);
  if (!nextCards.length) return;

  activeQuiz.seqFetching = true;
  const targetQuiz = activeQuiz;
  seqPrefetchPromise = generateSeqBatch(nextCards, targetQuiz.seqQType || 'mix')
    .then(qs => {
      if (activeQuiz !== targetQuiz || targetQuiz.done) return;
      if (qs.length) {
        targetQuiz.qs.push(...qs);
        qs.forEach(q => { if (q.cardId && !S.coveredIds.includes(q.cardId)) S.coveredIds.push(q.cardId); });
      }
      targetQuiz.seqLoadedCount += nextIds.length;
      targetQuiz.seqFetching = false;
      saveState();
      if (activeQuiz === targetQuiz && !targetQuiz.done) renderActiveQuiz();
    })
    .catch(() => {
      if (activeQuiz === targetQuiz) targetQuiz.seqFetching = false;
    });
}

function viewTrainSetup() {
  const covPct = S.cards.length ? Math.round((S.coveredIds.length / S.cards.length) * 100) : 0;
  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.target('sm')} <span>التدريب الذكي المتسلسل</span></div>
    </div>

    <div class="card">
      <div class="between">
        <div>
          <h2>مراجعة معلومة بمعلومة بالأسئلة</h2>
          <p class="mut">كل كارت شرح يتحول لسؤال بنفس تسلسل المحاضرة بالظبط — ومع أي سؤال تقدر تفتح <b>كارت الشرح الكامل</b> بتاعه فوراً.</p>
        </div>
        <span class="badge pri">تغطية ${covPct}%</span>
      </div>

      <div class="grid2" style="margin-top:12px">
        <div style="grid-column:1/-1">
          <label>نطاق المراجعة المتسلسلة</label>
          <select id="qScope">
            <option value="all" selected>شامل كل الأجزاء بالترتيب (${S.cards.length} معلومة = ${S.cards.length} سؤال)</option>
            ${Array.from({ length: getGroupCount(S.cards.length) }, (_, idx) => {
              const cnt = getSliceDynamic(S.cards, idx, getGroupCount(S.cards.length)).length;
              return `<option value="g${idx}">الجزء ${idx + 1} بالترتيب (${cnt} معلومة = ${cnt} سؤال)</option>`;
            }).join('')}
            ${S.lectures.map(l => {
              const lCnt = S.cards.filter(c => c.lec === l.id).length;
              return `<option value="lec:${l.id}">${esc(l.name)} (${lCnt} معلومة)</option>`;
            }).join('')}
          </select>
        </div>

        <div>
          <label>نوع الأسئلة</label>
          <select id="qType">
            <option value="mix" selected>متنوع (MCQ + صح وغلط)</option>
            <option value="mcq">اختيارات (MCQ) فقط</option>
            <option value="tf">صح وغلط (True / False) فقط</option>
          </select>
        </div>

        <div>
          <label>ظهور التصحيح</label>
          <select id="qFb">
            <option value="now" selected>فوري بعد كل سؤال (موصى به)</option>
            <option value="end">في النهاية بعد الانتهاء</option>
          </select>
        </div>
      </div>

      <div id="covHint" class="slide-panel" style="margin-top:12px;font-size:13px"></div>

      <button class="btn" id="btnStartCustom" style="margin-top:14px">${IC.bolt('sm')} <span>ابدأ التدريب المتسلسل الآن</span></button>
      <div id="cMsg" class="mut" style="margin-top:8px;text-align:center"></div>
    </div>
  </div>`;

  const getPool = () => {
    const scope = $('#qScope').value;
    if (scope === 'all') return [...S.cards];
    if (scope.startsWith('g')) return getSliceOf5(S.cards, +scope.slice(1));
    if (scope.startsWith('lec:')) return S.cards.filter(c => c.lec === scope.slice(4));
    return [...S.cards];
  };

  const upd = () => {
    const pool = getPool();
    const firstBatch = Math.min(SEQ_BATCH_SIZE, pool.length);
    $('#covHint').innerHTML = `<b>خطة التدريب:</b> سيتم طرح <b>${pool.length} سؤال</b> بنفس ترتيب الكروت من Slide ${pool[0]?.slide || 1} حتى Slide ${pool[pool.length - 1]?.slide || 1}.${pool.length > SEQ_BATCH_SIZE ? ` سنجهز أول <b>${firstBatch} أسئلة</b> فوراً لتبدأ خلال ثوانٍ، وتُجهّز باقي الدفعات تلقائياً في الخلفية.` : ''}`;
  };
  $('#qScope').onchange = upd;
  upd();

  $('#btnStartCustom').onclick = async () => {
    const qType = $('#qType').value;
    const immediate = $('#qFb').value === 'now';
    const pool = getPool();
    if (!pool.length) { showToast('لا توجد نقاط كافية في هذا النطاق', 'err'); return; }

    // STRICT SEQUENTIAL ORDER (NO SHUFFLING!)
    const firstBatch = pool.slice(0, SEQ_BATCH_SIZE);
    $('#btnStartCustom').disabled = true;
    $('#cMsg').innerHTML = `<div class="gen-loader"><span class="gen-spinner"></span><span>جاري تجهيز أول ${firstBatch.length} أسئلة بالترتيب...</span></div>`;
    try {
      const qs = await generateSeqBatch(firstBatch, qType, w => $('#cMsg').textContent = w);
      if (!qs.length) throw new Error('تعذر تجهيز الأسئلة، حاول مرة أخرى');
      qs.forEach(q => { if (q.cardId && !S.coveredIds.includes(q.cardId)) S.coveredIds.push(q.cardId); });
      startQuizSession({
        type: 'custom',
        masterIdx: -1,
        qs,
        useTimer: false,
        immediate,
        seqPool: pool.map(c => c.id),
        seqLoadedCount: firstBatch.length,
        seqQType: qType
      });
      if (pool.length > firstBatch.length) prefetchNextSeqBatch();
    } catch (e) {
      $('#cMsg').textContent = e.message;
      $('#btnStartCustom').disabled = false;
    }
  };
}

/* ==================== VIEW 7: ISOLATED 5 COMPREHENSIVE EXAMS ==================== */
function pickBalancedExamCards(scope, count) {
  let pool = [];
  const gCount = getGroupCount(S.cards.length);

  if (scope === 'all') {
    // Stratified balanced sampling across ALL parts so Parts 4 & 5 are represented equally!
    const perPart = Math.max(2, Math.ceil((count + 6) / gCount));
    for (let g = 0; g < gCount; g++) {
      const slice = getSliceDynamic(S.cards, g, gCount);
      const sorted = [...slice].sort((a, b) => {
        const aVis = (S.slideImgs && S.slideImgs[`${a.lec}_${a.slide}`]) ? 0 : 1;
        const bVis = (S.slideImgs && S.slideImgs[`${b.lec}_${b.slide}`]) ? 0 : 1;
        const aCov = S.coveredIds.includes(a.id) ? 1 : 0;
        const bCov = S.coveredIds.includes(b.id) ? 1 : 0;
        return (aCov - bCov) || (aVis - bVis) || (Math.random() - 0.5);
      });
      pool.push(...sorted.slice(0, perPart));
    }
  } else if (scope.startsWith('g')) {
    pool = [...getSliceDynamic(S.cards, +scope.slice(1), gCount)];
  } else if (scope.startsWith('lec:')) {
    pool = S.cards.filter(c => c.lec === scope.slice(4));
  } else {
    pool = [...S.cards];
  }

  // Deduplicate and shuffle for real exam unpredictability
  const seen = new Set();
  const unique = pool.filter(c => { if (seen.has(c.id)) return false; seen.add(c.id); return true; });
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, Math.min(unique.length, count + 6));
}

function getCardPartIndex(cardId) {
  const idx = S.cards.findIndex(c => c.id === cardId);
  if (idx < 0) return -1;
  const gCount = getGroupCount(S.cards.length);
  for (let g = 0; g < gCount; g++) {
    const start = Math.floor((g * S.cards.length) / gCount);
    const end = Math.floor(((g + 1) * S.cards.length) / gCount);
    if (idx >= start && idx < end) return g;
  }
  return 0;
}

function viewExamsList() {
  const gCount = getGroupCount(S.cards.length);
  const visualCount = S.cards.filter(c => S.slideImgs && S.slideImgs[`${c.lec}_${c.slide}`]).length;
  const pastHistory = Array.isArray(S.examHistory) ? S.examHistory : [];

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.trophy('sm')} <span>لجنة الامتحان الحقيقي</span></div>
    </div>

    <div class="card">
      <div class="between" style="margin-bottom:8px">
        <div>
          <h2>تجهيز ورقة الامتحان</h2>
          <p class="mut">ترتيب مخلوط، عد تنازلي حقيقي، بدون تلميحات أو أرقام سلايدات، وتقرير تشخيصي لنقاط الضعف بعد التسليم.</p>
        </div>
        
      </div>

      <div class="grid2" style="margin-top:10px">
        <div style="grid-column:1/-1">
          <label>نطاق الامتحان</label>
          <select id="exScope">
            <option value="all" selected>امتحان شامل متوازن على كل المنهج (${S.cards.length} نقطة)</option>
            ${Array.from({ length: gCount }, (_, idx) => {
              const cnt = getSliceDynamic(S.cards, idx, gCount).length;
              return `<option value="g${idx}">الجزء ${idx + 1} فقط (${cnt} نقطة)</option>`;
            }).join('')}
            ${S.lectures.map(l => `<option value="lec:${l.id}">${esc(l.name)}</option>`).join('')}
          </select>
        </div>

        <div>
          <label>منهجية وتدرج الصعوبة</label>
          <select id="exDiff">
            <option value="mix" selected>ميكس متدرج (فاينل حقيقي: 25% سهل · 45% متوسط · 30% صعب)</option>
            <option value="easy">سهل (تثبيت التعريفات والأساسيات المباشرة)</option>
            <option value="medium">متوسط (فهم الآليات والمقارنات والتطبيق)</option>
            <option value="hard">صعب (مستوى دكاترة · Cases · EXCEPT · ربط عميق)</option>
          </select>
        </div>

        <div>
          <label>عدد الأسئلة والوقت</label>
          <select id="exCnt">
            <option value="15" ${S.masterExamCount===15?'selected':''}>15 سؤال (~13 دقيقة)</option>
            <option value="25" ${S.masterExamCount===25?'selected':''}>25 سؤال (~21 دقيقة)</option>
            <option value="35" ${S.masterExamCount===35?'selected':''}>35 سؤال (~30 دقيقة)</option>
          </select>
        </div>

        <div style="grid-column:1/-1">
          <label>تشكيلة أنواع الأسئلة</label>
          <select id="exType">
            <option value="mix" selected>فاينل شامل (MCQ + توصيل Matching + صح وغلط)</option>
            <option value="mcq">اختيارات (MCQ) فقط</option>
            <option value="cases">حالات سريرية وتطبيقية (Clinical Cases)</option>
            <option value="match_only">توصيل (Matching: A with B) فقط</option>
          </select>
        </div>
      </div>

      <div id="exBlueprintBox" class="bp-preview"></div>

      <button class="btn" id="btnStartRealExam" style="margin-top:14px;background:var(--ink);color:var(--bg)">${IC.trophy('sm')} <span>دخول لجنة الامتحان الآن</span></button>
      <div id="exMsg" class="mut" style="margin-top:8px;text-align:center"></div>
    </div>

    ${pastHistory.length ? `
      <div class="card">
        <h2 style="margin-bottom:10px">سجل امتحاناتك السابقة</h2>
        ${pastHistory.slice(0, 5).map(h => `
          <div class="between" style="padding:8px 0;border-bottom:1px solid var(--line);font-size:13.5px">
            <div><b>${esc(h.title)}</b> <span class="mut">(${h.diff === 'hard' ? 'صعب' : (h.diff === 'easy' ? 'سهل' : (h.diff === 'mix' ? 'ميكس فاينل' : 'متوسط'))} · ${h.total} سؤال)</span></div>
            <span class="badge ${h.pct >= 75 ? 'grn' : (h.pct >= 50 ? 'hi' : 'red')}">${h.pct}% · ${esc(h.grade)}</span>
          </div>`).join('')}
      </div>` : ''}
  </div>`;

  const paintBlueprint = () => {
    const bp = buildExamBlueprint(+$('#exCnt').value, $('#exDiff').value, $('#exType').value);
    const el = $('#exBlueprintBox');
    if (!el) return;
    el.innerHTML = `
      <div class="bp-row">
        <b>توزيع الصعوبة:</b>
        ${bp.easyN ? `<span class="badge grn">سهل: ${bp.easyN}</span>` : ''}
        ${bp.medN ? `<span class="badge hi">متوسط: ${bp.medN}</span>` : ''}
        ${bp.hardN ? `<span class="badge red">صعب: ${bp.hardN}</span>` : ''}
      </div>
      <div class="bp-row">
        <b>أنواع الأسئلة:</b>
        ${bp.mcqN ? `<span class="badge pri">MCQ: ${bp.mcqN}</span>` : ''}
        ${bp.matchN ? `<span class="badge pri">توصيل (Matching): ${bp.matchN}</span>` : ''}
        ${bp.tfN ? `<span class="badge">صح/غلط: ${bp.tfN}</span>` : ''}
      </div>`;
  };
  $('#exDiff').onchange = paintBlueprint;
  $('#exType').onchange = paintBlueprint;
  $('#exCnt').onchange = e => { S.masterExamCount = +e.target.value; saveState(); paintBlueprint(); };
  paintBlueprint();

  $('#btnStartRealExam').onclick = async () => {
    const scope = $('#exScope').value;
    const diff = $('#exDiff').value;
    const count = +$('#exCnt').value;
    const qType = $('#exType').value;

    const subset = pickBalancedExamCards(scope, count);
    if (!subset.length) { showToast('لا توجد نقاط كافية لهذا النطاق', 'err'); return; }
    const realCount = Math.min(count, Math.max(5, subset.length));

    const btn = $('#btnStartRealExam');
    btn.disabled = true;
    $('#exMsg').innerHTML = `<div class="gen-loader"><span class="gen-spinner"></span><span>جاري طباعة ورقة الامتحان (${realCount} سؤال)...</span></div>`;

    try {
      const markedSub = markFigureCards(subset);
      const allowFigs = markedSub.some(c => c._hasFig);
      const res = await callAI(PROMPT_GEN_QS(markedSub, realCount, qType, true, diff, allowFigs), true, 6800, w => $('#exMsg').textContent = w, 32000);
      const qs = (res.qs || [])
        .filter(q => {
          if (!q || !q.q) return false;
          if (q.k === 'tf') return typeof q.a === 'boolean';
          if (q.k === 'match') return Array.isArray(q.colA) && q.colA.length >= 2 && Array.isArray(q.colB) && q.colB.length >= q.colA.length && Array.isArray(q.a) && q.a.length === q.colA.length;
          return Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.a);
        })
        .map(q => {
          const sh = shuffleQuestion(q);
          const dVal = ['easy', 'medium', 'hard'].includes(sh.diff) ? sh.diff : (diff === 'mix' ? 'medium' : diff);
          return { ...sh, diff: dVal, pick: sh.k === 'match' ? sh.colA.map(() => null) : null, flagged: false };
        });
      if (!qs.length) throw new Error('تعذر تجهيز الامتحان، حاول مرة أخرى');
      if (allowFigs) await attachAndVerifyFigures(qs, markedSub, qType);

      // Progressive ordering for Final Mix (Easy -> Medium -> Hard), shuffled within each tier!
      for (let i = qs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [qs[i], qs[j]] = [qs[j], qs[i]];
      }
      if (diff === 'mix') {
        const rank = { easy: 0, medium: 1, hard: 2 };
        qs.sort((a, b) => (rank[a.diff] ?? 1) - (rank[b.diff] ?? 1));
      }
      qs.forEach(q => { if (q.cardId && !S.coveredIds.includes(q.cardId)) S.coveredIds.push(q.cardId); });

      const scopeLabel = $('#exScope').options[$('#exScope').selectedIndex]?.textContent?.split('(')[0]?.trim() || 'امتحان شامل';
      startQuizSession({
        type: 'master',
        masterIdx: 0,
        qs,
        useTimer: true,
        immediate: false,
        examMeta: { title: scopeLabel, diff, qType }
      });
    } catch (e) {
      $('#exMsg').textContent = e.message;
      btn.disabled = false;
    }
  };
}

/* ==================== FULLSCREEN QUIZ RUNNER ==================== */
const isQAnswered = q => q && (q.k === 'match' ? (Array.isArray(q.pick) && q.pick.every(v => v !== null)) : q.pick !== null);
const diffBadgeHtml = d => {
  if (d === 'easy') return '<span class="badge grn">سهل</span>';
  if (d === 'hard') return '<span class="badge red">صعب</span>';
  if (d === 'medium') return '<span class="badge hi">متوسط</span>';
  return '';
};
const fmtSec = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
function syncQuizSec() {
  if (!activeQuiz || !activeQuiz.useTimer) return;
  if (!activeQuiz.startedAt) activeQuiz.startedAt = Date.now();
  if (!activeQuiz.totalSec) activeQuiz.totalSec = activeQuiz.qs.length * 50;
  activeQuiz.sec = Math.max(0, activeQuiz.totalSec - Math.floor((Date.now() - activeQuiz.startedAt) / 1000));
}
function startQuizTimer() {
  if (quizTimerId) clearInterval(quizTimerId);
  syncQuizSec();
  if (activeQuiz.sec === 0) { finishQuiz(); return; }
  quizTimerId = setInterval(() => {
    if (!activeQuiz || activeQuiz.done) { clearInterval(quizTimerId); return; }
    syncQuizSec();
    const el = $('#qTimerEl'); if (el) el.innerHTML = `${IC.clock('sm')} <span>${fmtSec(activeQuiz.sec)}</span>`;
    if (activeQuiz.sec === 0) finishQuiz();
  }, 1000);
}
function startQuizSession({ type, masterIdx, qs, useTimer, immediate, seqPool = null, seqLoadedCount = 0, seqQType = 'mix', examMeta = null }) {
  const totalSec = qs.length * 50;
  activeQuiz = { type, masterIdx, qs, i: 0, done: false, immediate, useTimer, sec: totalSec, totalSec, usedSec: 0, startedAt: Date.now(), showInfo: false, showMeaning: false, showSubmitConfirm: false, resultFilter: 'wrong', seqPool, seqLoadedCount, seqQType, seqFetching: false, examMeta };
  saveState(true); if (useTimer) startQuizTimer(); render();
}
function exitQuizToView() {
  promptLeave(
    'هل تريد الخروج من الاختبار؟',
    'سيتم حفظ إجاباتك الحالية لتتمكن من الاستكمال لاحقاً.',
    () => {
      if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
      saveState(true); activeQuiz = null; document.body.classList.remove('fs-mode'); render();
    }
  );
}

function renderActiveQuiz() {
  const az = activeQuiz;
  if (az.done) {
    document.body.classList.remove('fs-mode');
    const okN = az.qs.filter(q => q.ok).length;
    const pct = Math.round((okN / az.qs.length) * 100);
    const wrong = az.qs.filter(q => !q.ok);
    const isMaster = az.type === 'master';
    const grade = pct >= 85 ? 'امتياز' : (pct >= 75 ? 'جيد جداً' : (pct >= 65 ? 'جيد' : (pct >= 50 ? 'مقبول' : 'راسب')));
    const ringColor = pct >= 75 ? 'var(--grn)' : pct >= 50 ? 'var(--yel)' : 'var(--red)';
    const circ = 2 * Math.PI * 52;

    // Build Weakness Map per Part
    const partStats = {};
    az.qs.forEach(item => {
      const pIdx = getCardPartIndex(item.cardId);
      if (pIdx < 0) return;
      if (!partStats[pIdx]) partStats[pIdx] = { ok: 0, total: 0 };
      partStats[pIdx].total++;
      if (item.ok) partStats[pIdx].ok++;
    });
    const partEntries = Object.entries(partStats).sort((a, b) => (+a[0]) - (+b[0]));

    const filterMode = az.resultFilter || (wrong.length ? 'wrong' : 'all');
    const shownList = filterMode === 'wrong' ? wrong : az.qs;

    $('#app').innerHTML = `
    <div class="card anim-in" style="text-align:center">
      <h1>${isMaster ? (az.examMeta?.title ? `تقرير: ${esc(az.examMeta.title)}` : 'تقرير الامتحان الحقيقي') : 'نتيجة التدريب المتسلسل'}</h1>
      <div class="score-ring-wrap">
        <svg viewBox="0 0 126 126">
          <circle cx="63" cy="63" r="52" fill="none" stroke="var(--surface2)" stroke-width="10"/>
          <circle cx="63" cy="63" r="52" fill="none" stroke="${ringColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ - (pct / 100) * circ}"/>
        </svg>
        <div class="score-ring-val"><b style="color:${ringColor}">${pct}%</b><span>${okN} / ${az.qs.length}</span></div>
      </div>
      <div class="flex" style="justify-content:center;margin-top:4px">
        <span class="grade-pill" style="background:${pct>=75?'var(--grn-s)':(pct>=50?'var(--yel-s)':'var(--red-s)')};color:${ringColor}">${grade}</span>
        ${az.usedSec ? `<span class="badge">${IC.clock('sm')} <span>الوقت: ${fmtSec(az.usedSec)}</span></span>` : ''}
        ${az.examMeta?.diff === 'hard' ? '<span class="badge red">مستوى صعب</span>' : ''}
      </div>

      ${isMaster && partEntries.length > 1 ? `
        <div class="weak-map">
          <b style="font-size:13.5px">خريطة أدائك في أجزاء المنهج:</b>
          ${partEntries.map(([pIdx, st]) => {
            const pPct = Math.round((st.ok / st.total) * 100);
            const isLow = pPct < 65;
            return `
            <div class="weak-row ${isLow ? 'low' : ''}">
              <div class="between" style="font-size:13px">
                <b>الجزء ${+pIdx + 1}</b>
                <span class="flex">${isLow ? '<span class="badge red">محتاج مراجعة</span>' : ''} <b>${pPct}% (${st.ok}/${st.total})</b></span>
              </div>
              <div class="weak-bar"><i style="width:${pPct}%;background:${isLow ? 'var(--red)' : 'var(--grn)'}"></i></div>
            </div>`;
          }).join('')}
        </div>` : ''}

      <div class="grid2" style="margin-top:16px">
        ${wrong.length ? `<button class="btn grn" id="qRetryWrong">${IC.refresh('sm')} <span>اختبرني في أخطائي (${wrong.length})</span></button>` : ''}
        <button class="btn ${wrong.length ? 'sec' : ''}" id="qExitDone">${IC.arrowR('sm')} <span>رجوع</span></button>
      </div>
    </div>

    <div class="exam-filter-tabs">
      <button class="btn sm ${filterMode === 'wrong' ? '' : 'sec'}" id="fltWrong">أخطائي فقط (${wrong.length})</button>
      <button class="btn sm ${filterMode === 'all' ? '' : 'sec'}" id="fltAll">كل الأسئلة (${az.qs.length})</button>
    </div>

    ${shownList.length ? shownList.map((w, idx) => {
      const ref = S.cards.find(c => c.id === w.cardId);
      const bLtrs = ['A', 'B', 'C', 'D', 'E', 'F'];
      const rightTxt = w.k === 'match'
        ? w.colA.map((aT, rI) => `${rI + 1}→${bLtrs[w.a[rI]]} (${w.colB[w.a[rI]]})`).join(' | ')
        : (w.k === 'tf' ? (w.a ? 'True' : 'False') : w.o[w.a]);
      const userTxt = w.k === 'match'
        ? (!Array.isArray(w.pick) || w.pick.every(v => v === null) ? 'لم يُجاب' : w.colA.map((_, rI) => `${rI + 1}→${w.pick[rI] !== null ? bLtrs[w.pick[rI]] : '—'}`).join(' · '))
        : (w.pick === null ? 'لم يُجاب' : (w.k === 'tf' ? (w.pick === 0 ? 'True' : 'False') : w.o[w.pick]));
      return `
      <div class="ccard" style="margin-bottom:12px;border-right:4px solid ${w.ok ? 'var(--grn)' : 'var(--red)'}">
        <div class="between">
          <div class="flex" style="gap:6px"><span class="badge ${w.ok ? 'grn' : 'red'}">${w.ok ? 'إجابة صحيحة' : 'خطأ للمراجعة'}</span>${diffBadgeHtml(w.diff)}</div>
          ${ref ? `<span class="mut" style="font-size:11.5px">${esc(ref.lecName)} · Slide ${ref.slide}</span>` : ''}
        </div>
        ${(() => {
          const key = w.fig ? `${w.fig.lec}_${w.fig.slide}` : (ref ? `${ref.lec}_${ref.slide}` : '');
          const imgObj = key && S.slideImgs ? S.slideImgs[key] : null;
          const src = imgObj ? (imgObj.crop || imgObj.full || '') : '';
          return src ? `<div class="slide-img-wrap"><img src="${src}" alt="${w.fig ? 'Figure' : 'Slide'}" loading="lazy"></div>` : '';
        })()}
        <div class="q-text" style="font-size:15.5px;margin-top:8px">${esc(w.q)}</div>
        ${!w.ok ? `<div class="mut" style="margin-bottom:6px">إجابتك: <b style="color:var(--red)">${esc(userTxt)}</b></div>` : ''}
        <div class="fb ok"><b>الإجابة الصحيحة:</b> <bdi class="en-inline">${esc(rightTxt)}</bdi><div style="margin-top:4px">${fmtAr(w.why)}</div></div>
        ${ref ? `<div class="flex" style="margin-top:10px"><button class="btn sm soft" data-ask-card="${ref.id}">${IC.msg('sm')} <span>اسأل الـ Tutor عن النقطة دي</span></button></div>` : ''}
      </div>`;
    }).join('') : '<div class="card mut" style="text-align:center">ممتاز! لا توجد أخطاء في هذا الاختبار.</div>'}`;

    $('#fltWrong').onclick = () => { az.resultFilter = 'wrong'; renderActiveQuiz(); };
    $('#fltAll').onclick = () => { az.resultFilter = 'all'; renderActiveQuiz(); };
    const rw = $('#qRetryWrong');
    if (rw) rw.onclick = () => startQuizSession({ type: 'custom', masterIdx: -1, qs: wrong.map(w => { const sh = shuffleQuestion(w); return { ...sh, pick: sh.k === 'match' ? sh.colA.map(() => null) : null, ok: undefined }; }), useTimer: false, immediate: true });
    $('#qExitDone').onclick = () => { activeQuiz = null; S.savedQuiz = null; saveState(true); render(); };
    return;
  }

  document.body.classList.add('fs-mode');
  const q = az.qs[az.i], opts = q.k === 'tf' ? ['True', 'False'] : q.o, ltrs = ['A','B','C','D'];
  const answered = q.pick !== null, locked = az.immediate && answered, right = q.k === 'tf' ? (q.a ? 0 : 1) : q.a;
  const ref = S.cards.find(c => c.id === q.cardId);

  const isRealExam = az.type === 'master';
  const hasMoreSeq = !isRealExam && Array.isArray(az.seqPool) && az.seqLoadedCount < az.seqPool.length;
  const totalExpected = (!isRealExam && Array.isArray(az.seqPool)) ? Math.max(az.qs.length, az.seqPool.length) : az.qs.length;

  // Auto-prefetch next sequential batch when within 4 questions of the end
  if (hasMoreSeq && !az.seqFetching && (az.qs.length - (az.i + 1)) <= 5) {
    prefetchNextSeqBatch();
  }

  $('#app').innerHTML = `
  <div class="fs-shell">
    <div class="fs-bar">
      <button class="btn sm sec" id="btnQExit">${IC.arrowR('sm')} <span>خروج</span></button>
      <div class="flex">
        <span class="badge ${isRealExam ? 'red' : 'pri'}">${isRealExam ? `امتحان حقيقي · Exam ${az.masterIdx + 1}` : 'تدريب متسلسل'}</span>
        <button type="button" class="jump-pill" id="btnJumpQuiz" title="انتقال لأي سؤال جاهز"><b>${az.i + 1}</b> / ${totalExpected} ▾</button>
      </div>
      ${az.useTimer ? `<span class="timer ${isRealExam ? 'exam-mode' : ''}" id="qTimerEl">${IC.clock('sm')} <span>${fmtSec(az.sec)}</span></span>` : `<span class="badge">${ref ? `Slide ${ref.slide}` : (q.k==='tf'?'T/F':'MCQ')}</span>`}
    </div>
    <div class="bar"><i style="width:${Math.min(100, ((az.i+1)/totalExpected)*100)}%"></i></div>
    ${isRealExam ? `<div class="q-nav">${az.qs.map((item, idx) => `<button class="q-dot ${idx===az.i?'cur':''} ${item.flagged?'flg':(isQAnswered(item)?'ans':'')}" data-qjump="${idx}">${idx+1}</button>`).join('')}</div>` : ''}



    <div class="fs-body">
      <div class="ccard">
        <div>
          ${!isRealExam ? `
            <div class="between" style="margin-bottom:10px">
              <div class="flex">
                <button class="btn sm ${az.showInfo ? '' : 'soft'}" id="btnHelpInfo">${IC.book('sm')} <span>${az.showInfo ? 'إخفاء كارت الشرح' : 'كارت المعلومة الكامل'}</span></button>
                <button class="btn sm sec" id="btnHelpMean">${IC.msg('sm')} <span>فهمني السؤال</span></button>
              </div>
              ${ref ? `<span class="mut" style="font-size:11.5px">${esc(ref.lecName)} · Slide ${ref.slide}</span>` : ''}
            </div>` : `
            <div class="between" style="margin-bottom:10px">
              <div class="flex" style="gap:6px">
                <span class="mut" style="font-size:12px;font-weight:700">السؤال ${az.i + 1}</span>
                ${diffBadgeHtml(q.diff)}
                ${q.k === 'match' ? '<span class="badge pri">توصيل (Matching)</span>' : ''}
              </div>
              <button class="btn sm ${q.flagged ? 'soft' : 'sec'}" id="btnFlagQ" style="${q.flagged ? 'border-color:var(--yel);color:var(--yel);background:var(--yel-s)' : ''}">${IC.flag('sm')} <span>${q.flagged ? 'معلّم للمراجعة' : 'علّم للمراجعة'}</span></button>
            </div>`}

          ${(() => {
            const imgObj = q.fig && S.slideImgs ? S.slideImgs[`${q.fig.lec}_${q.fig.slide}`] : null;
            const src = imgObj ? (imgObj.crop || imgObj.full || '') : '';
            return src ? `<div class="slide-img-wrap"><img src="${src}" alt="Figure" loading="lazy"></div>` : '';
          })()}
          <div class="q-text">${esc(q.q)}</div>
          ${!isRealExam && az.showMeaning ? `<div class="slide-panel"><b class="flex" style="color:var(--pri)">${IC.msg('sm')} <span>معنى السؤال:</span></b><div style="margin-top:4px">${fmtAr(q.qMeaning || 'اقرأ السؤال بهدوء وركز على المطلوب.')}</div></div>` : ''}
          ${q.k === 'match' ? (() => {
            const bLtrs = ['A', 'B', 'C', 'D', 'E', 'F'];
            const picks = Array.isArray(q.pick) ? q.pick : q.colA.map(() => null);
            return `
            <div class="match-box">
              <div class="match-col-b">
                <div class="match-col-lbl">العمود B (الاختيارات):</div>
                ${q.colB.map((bTxt, bIdx) => `<div class="match-b-item"><span class="opt-ltr">${bLtrs[bIdx]}</span><span class="en">${esc(bTxt)}</span></div>`).join('')}
              </div>
              <div class="match-col-a">
                <div class="match-col-lbl">العمود A (اختر الحرف المناسب لكل بند):</div>
                ${q.colA.map((aTxt, aIdx) => `
                  <div class="match-a-row">
                    <div class="match-a-txt en"><b>${aIdx + 1}.</b> ${esc(aTxt)}</div>
                    <div class="match-pills">
                      ${q.colB.map((_, bIdx) => {
                        const sel = picks[aIdx] === bIdx;
                        return `<button type="button" class="m-pill ${sel ? 'sel' : ''}" data-m-row="${aIdx}" data-m-col="${bIdx}">${bLtrs[bIdx]}</button>`;
                      }).join('')}
                    </div>
                  </div>`).join('')}
              </div>
            </div>`;
          })() : `
          <div>${opts.map((o, idx) => {
            let cls = locked ? (idx === right ? 'ok' : (idx === q.pick ? 'no' : '')) : (q.pick === idx ? 'sel' : '');
            return `<button class="opt ${cls}" data-qi="${idx}" ${locked?'disabled':''}><span class="opt-ltr">${q.k==='tf'?(idx===0?'T':'F'):ltrs[idx]}</span><span>${esc(o)}</span></button>`;
          }).join('')}</div>
          ${locked ? `<div class="fb ${q.pick===right?'ok':'no'}"><b>${q.pick===right?'إجابة صحيحة':'إجابة غير صحيحة'}</b><div style="margin-top:4px">${fmtAr(q.why)}</div></div>` : ''}`}
        </div>
      </div>
    </div>

    <div class="fs-foot">
      <button class="btn sm sec" id="qPrev" ${az.i===0?'disabled':''}>${IC.arrowR('sm')} <span>السابق</span></button>
      ${(az.i + 1 < az.qs.length || hasMoreSeq)
        ? `<button class="btn sm" id="qNext"><span>${(az.i + 1 >= az.qs.length && hasMoreSeq) ? 'جاري تجهيز السؤال التالي...' : 'التالي'}</span> ${IC.arrowL('sm')}</button>`
        : `<button class="btn sm ${isRealExam ? 'red' : 'grn'}" id="qSub">${IC.flag('sm')} <span>${isRealExam ? 'تسليم الامتحان' : 'إنهاء التدريب وعرض النتيجة'}</span></button>`}
    </div>
  </div>
  ${!isRealExam && az.showInfo ? `
    <div class="ref-sheet-bg" id="refSheetBg">
      <div class="ref-sheet-box anim-in">
        <div class="ref-sheet-head">
          <b class="flex" style="font-size:14.5px">${IC.book('sm')} <span>كارت المعلومة الكامل</span></b>
          <button class="btn sm sec" id="btnCloseRefSheet">${IC.x('sm')} <span>العودة للسؤال</span></button>
        </div>
        ${ref ? renderColorCard(ref) : '<div class="card mut">موضحة في التفسير.</div>'}
      </div>
    </div>` : ''}
  ${isRealExam && az.showSubmitConfirm ? (() => {
    const ansC = az.qs.filter(x => isQAnswered(x)).length;
    const unansC = az.qs.length - ansC;
    const flgC = az.qs.filter(x => x.flagged).length;
    return `
    <div class="modal-bg" id="subConfirmBg">
      <div class="modal-box anim-in" style="text-align:center;max-width:400px">
        <div class="exit-ic">${IC.flag('lg')}</div>
        <h2>تأكيد تسليم ورقة الامتحان</h2>
        <p class="mut">راجع ملخص إجاباتك قبل إنهاء اللجنة نهائياً:</p>
        <div class="submit-stats">
          <div class="submit-stat"><b style="color:var(--grn)">${ansC}</b><small>تمت الإجابة</small></div>
          <div class="submit-stat"><b style="color:${unansC ? 'var(--red)' : 'var(--mut)'}">${unansC}</b><small>بدون إجابة</small></div>
          <div class="submit-stat"><b style="color:${flgC ? 'var(--yel)' : 'var(--mut)'}">${flgC}</b><small>للمراجعة</small></div>
        </div>
        <div class="grid2" style="margin-top:12px">
          <button class="btn sec" id="btnCancelSub">العودة للمراجعة</button>
          <button class="btn red" id="btnConfirmSub">تأكيد التسليم</button>
        </div>
      </div>
    </div>`;
  })() : ''}
  ${az.showQuizJump ? `
    <div class="modal-bg" id="jumpQuizBg">
      <div class="modal-box anim-in" style="max-width:460px">
        <div class="between" style="margin-bottom:12px">
          <h2 style="margin:0">انتقال سريع للأسئلة (${az.qs.length} جاهز)</h2>
          <button class="ibtn icon-only" id="btnCloseQJump">${IC.x('sm')}</button>
        </div>
        <div class="jump-grid">
          ${az.qs.map((item, jIdx) => `
            <button type="button" class="jump-item ${jIdx === az.i ? 'cur' : (isQAnswered(item) ? 'ans' : '')}" data-qjump="${jIdx}">
              <b>${jIdx + 1}</b>
              <small>${isQAnswered(item) ? '✓' : '•'}</small>
            </button>`).join('')}
        </div>
      </div>
    </div>` : ''}`;

  $('#btnQExit').onclick = exitQuizToView;
  if (!isRealExam && az.showInfo) SlideRenderer.hydrateVisibleSlides();
  const hi = $('#btnHelpInfo'); if (hi) hi.onclick = () => { az.showInfo = !az.showInfo; renderActiveQuiz(); };
  const crs = $('#btnCloseRefSheet'); if (crs) crs.onclick = () => { az.showInfo = false; renderActiveQuiz(); };
  const rbg = $('#refSheetBg'); if (rbg) rbg.onclick = e => { if (e.target === rbg) { az.showInfo = false; renderActiveQuiz(); } };
  const hm = $('#btnHelpMean'); if (hm) hm.onclick = () => { az.showMeaning = !az.showMeaning; renderActiveQuiz(); };
  document.querySelectorAll('[data-qi]').forEach(b => b.onclick = () => { q.pick = +b.dataset.qi; saveState(); renderActiveQuiz(); });
  document.querySelectorAll('[data-m-row]').forEach(b => b.onclick = () => {
    if (!Array.isArray(q.pick)) q.pick = q.colA.map(() => null);
    q.pick[+b.dataset.mRow] = +b.dataset.mCol;
    saveState(); renderActiveQuiz();
  });
  const jqBtn = $('#btnJumpQuiz'); if (jqBtn) jqBtn.onclick = () => { az.showQuizJump = !az.showQuizJump; renderActiveQuiz(); };
  const cjq = $('#btnCloseQJump'); if (cjq) cjq.onclick = () => { az.showQuizJump = false; renderActiveQuiz(); };
  const jqbg = $('#jumpQuizBg'); if (jqbg) jqbg.onclick = e => { if (e.target === jqbg) { az.showQuizJump = false; renderActiveQuiz(); } };
  document.querySelectorAll('[data-qjump]').forEach(b => b.onclick = () => { az.i = +b.dataset.qjump; az.showQuizJump = false; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz(); });
  $('#qPrev').onclick = () => { if (az.i > 0) { az.i--; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz(); } };
  const nx = $('#qNext');
  if (nx) nx.onclick = async () => {
    if (az.i + 1 < az.qs.length) {
      az.i++; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz();
      return;
    }
    if (hasMoreSeq) {
      nx.disabled = true;
      if (!az.seqFetching) prefetchNextSeqBatch();
      if (seqPrefetchPromise) await seqPrefetchPromise;
      if (az.i + 1 < az.qs.length) {
        az.i++; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz();
      } else {
        finishQuiz();
      }
    }
  };
  const fq = $('#btnFlagQ'); if (fq) fq.onclick = () => { q.flagged = !q.flagged; saveState(); renderActiveQuiz(); };
  const sb = $('#qSub');
  if (sb) sb.onclick = () => {
    if (isRealExam) { az.showSubmitConfirm = true; renderActiveQuiz(); }
    else finishQuiz();
  };
  const cSub = $('#btnCancelSub'); if (cSub) cSub.onclick = () => { az.showSubmitConfirm = false; renderActiveQuiz(); };
  const okSub = $('#btnConfirmSub'); if (okSub) okSub.onclick = () => { az.showSubmitConfirm = false; finishQuiz(); };
}

function finishQuiz() {
  if (!activeQuiz || activeQuiz.done) return;
  if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
  activeQuiz.done = true;
  activeQuiz.qs.forEach(q => {
    if (q.k === 'match') {
      q.ok = Array.isArray(q.pick) && Array.isArray(q.a) && q.a.every((ansIdx, rIdx) => q.pick[rIdx] === ansIdx);
    } else {
      q.ok = q.pick === (q.k === 'tf' ? (q.a ? 0 : 1) : q.a);
    }
    if (!q.ok && q.cardId && !S.wrongIds.includes(q.cardId)) S.wrongIds.push(q.cardId);
  });
  if (activeQuiz.startedAt) {
    activeQuiz.usedSec = Math.max(1, Math.floor((Date.now() - activeQuiz.startedAt) / 1000));
  }
  if (activeQuiz.type === 'master') {
    const pct = Math.round((activeQuiz.qs.filter(q => q.ok).length / activeQuiz.qs.length) * 100);
    const grade = pct >= 85 ? 'امتياز' : (pct >= 75 ? 'جيد جداً' : (pct >= 65 ? 'جيد' : (pct >= 50 ? 'مقبول' : 'راسب')));
    if (!Array.isArray(S.examHistory)) S.examHistory = [];
    S.examHistory.unshift({
      title: activeQuiz.examMeta?.title || 'امتحان شامل',
      diff: activeQuiz.examMeta?.diff || 'medium',
      total: activeQuiz.qs.length,
      pct,
      grade,
      at: Date.now()
    });
    S.examHistory = S.examHistory.slice(0, 12);
  }
  S.savedQuiz = null; saveState(true); renderActiveQuiz();
}
