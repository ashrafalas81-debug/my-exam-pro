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
