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
  if (!activeQuiz.totalSec) activeQuiz.totalSec = activeQuiz.qs.length * 50;
  if (typeof activeQuiz.sec !== 'number' || Number.isNaN(activeQuiz.sec)) {
    activeQuiz.sec = activeQuiz.totalSec;
  }
  activeQuiz.sec = Math.max(0, Math.floor(activeQuiz.sec));
}
function startQuizTimer() {
  if (quizTimerId) clearInterval(quizTimerId);
  syncQuizSec();
  // Never auto-fail immediately on resume with 00:00 before student even sees the question!
  if (activeQuiz.sec <= 0) {
    activeQuiz.sec = Math.min(60, activeQuiz.qs.length * 5);
  }
  quizTimerId = setInterval(() => {
    if (!activeQuiz || activeQuiz.done || document.hidden) return;
    activeQuiz.sec = Math.max(0, (activeQuiz.sec || 0) - 1);
    activeQuiz.usedSec = (activeQuiz.usedSec || 0) + 1;
    const el = $('#qTimerEl');
    if (el) el.innerHTML = `${IC.clock('sm')} <span>${fmtSec(activeQuiz.sec)}</span>`;
    if (activeQuiz.usedSec % 5 === 0) saveState();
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
    const pct = az.qs.length ? Math.round((okN / az.qs.length) * 100) : 0;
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
        ${ref ? `<div class="flex" style="margin-top:10px"><button class="btn sm soft" data-ask-card="${ref.id}">${IC.msg('sm')} <span>اسأل</span></button></div>` : ''}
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
  const answered = isQAnswered(q), locked = az.immediate && answered, right = q.k === 'tf' ? (q.a ? 0 : 1) : q.a;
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
        <span class="badge ${isRealExam ? 'red' : 'pri'}">${isRealExam ? 'امتحان حقيقي' : 'تدريب ذكي'}</span>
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
                <button class="btn sm ${az.showInfo ? '' : 'soft'}" id="btnHelpInfo">${IC.book('sm')} <span>${az.showInfo ? 'إخفاء الشرح' : 'كارت الشرح'}</span></button>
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
        : `<button class="btn sm ${isRealExam ? 'red' : 'grn'}" id="qSub">${IC.flag('sm')} <span>${isRealExam ? 'تسليم الامتحان' : 'إنهاء وعرض النتيجة'}</span></button>`}
    </div>
  </div>
  ${!isRealExam && az.showInfo ? `
    <div class="ref-sheet-bg" id="refSheetBg">
      <div class="ref-sheet-box anim-in">
        <div class="ref-sheet-head">
          <b class="flex" style="font-size:14.5px">${IC.book('sm')} <span>كارت الشرح</span></b>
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
        <h2>تأكيد التسليم</h2>
        <p class="mut">ملخص إجاباتك قبل الإنهاء:</p>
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
  if (!activeQuiz.usedSec && activeQuiz.totalSec) {
    activeQuiz.usedSec = Math.max(1, activeQuiz.totalSec - (activeQuiz.sec || 0));
  }
  if (activeQuiz.type === 'master') {
    const pct = activeQuiz.qs.length ? Math.round((activeQuiz.qs.filter(q => q.ok).length / activeQuiz.qs.length) * 100) : 0;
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
