// Module 5: Smart Training, 5 Real Exams & Fullscreen Exam Runner
/* ==================== VIEW 6: ISOLATED TRAINING SETUP (ALL 5 OR SINGLE GROUP + OPTIONS) ==================== */
function viewTrainSetup() {
  const covPct = S.cards.length ? Math.round((S.coveredIds.length / S.cards.length) * 100) : 0;
  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.target('sm')} <span>الأسئلة التدريبية</span></div>
      
    </div>

    <div class="card">
      <div class="between">
        <div><h2>إعدادات التدريب التجريبي</h2><p class="mut">تدرّب مع ميزتي <b>معلومة السؤال</b> و <b>اشرح السؤال</b>.</p></div>
        <span class="badge def">تغطية ${covPct}%</span>
      </div>

      <div class="grid2" style="margin-top:10px">
        <div>
          <label>نطاق الأسئلة</label>
          <select id="qScope">
            <option value="all" selected>شامل الـ 5 مجموعات (${S.cards.length} نقطة)</option>
            <option value="g0">المجموعة 1 (${getSliceOf5(S.cards,0).length} نقطة)</option>
            <option value="g1">المجموعة 2 (${getSliceOf5(S.cards,1).length} نقطة)</option>
            <option value="g2">المجموعة 3 (${getSliceOf5(S.cards,2).length} نقطة)</option>
            <option value="g3">المجموعة 4 (${getSliceOf5(S.cards,3).length} نقطة)</option>
            <option value="g4">المجموعة 5 (${getSliceOf5(S.cards,4).length} نقطة)</option>
            ${S.lectures.map(l => `<option value="lec:${l.id}">${esc(l.name)}</option>`).join('')}
          </select>
        </div>

        <div>
          <label>عدد الأسئلة</label>
          <select id="qCnt">
            <option value="10">10 أسئلة</option>
            <option value="15" selected>15 سؤال</option>
            <option value="25">25 سؤال</option>
            <option value="35">35 سؤال</option>
          </select>
        </div>

        <div>
          <label>نظام الوقت</label>
          <select id="qTimer">
            <option value="none" selected>بدون تايمر (مذاكرة هادئة)</option>
            <option value="on">بتايمر (محاكاة الوقت)</option>
          </select>
        </div>

        <div>
          <label>ظهور التصحيح</label>
          <select id="qFb">
            <option value="now" selected>فوري بعد كل سؤال</option>
            <option value="end">في النهاية بعد التسليم</option>
          </select>
        </div>

        <div style="grid-column:1/-1">
          <label>نوع الأسئلة</label>
          <select id="qType">
            <option value="mix" selected>متنوع (اختيارات MCQ + صح وغلط T/F)</option>
            <option value="mcq">اختيارات (MCQ) فقط</option>
            <option value="tf">صح وغلط (True / False) فقط</option>
          </select>
        </div>
      </div>

      <div id="covHint" class="mut" style="margin-top:8px;color:var(--pri);font-weight:700"></div>

      <button class="btn" id="btnStartCustom" style="margin-top:16px">${IC.bolt('sm')} <span>ابدأ التدريب الآن</span></button>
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
    const pool = getPool(), n = +$('#qCnt').value;
    $('#covHint').textContent = `سيغطي هذا التدريب حوالي ${pool.length ? Math.min(100, Math.round((n / pool.length) * 100)) : 0}% من نقاط هذا النطاق (${pool.length} نقطة).`;
  };
  $('#qScope').onchange = upd; $('#qCnt').onchange = upd; upd();

  $('#btnStartCustom').onclick = async () => {
    const qType = $('#qType').value, useTimer = $('#qTimer').value === 'on', immediate = $('#qFb').value === 'now', count = +$('#qCnt').value;
    const pool = getPool();
    if (!pool.length) { showToast('لا توجد نقاط كافية في هذا النطاق', 'err'); return; }

    pool.sort((a, b) => (S.coveredIds.includes(a.id) ? 1 : 0) - (S.coveredIds.includes(b.id) ? 1 : 0) || (Math.random() - 0.5));
    const subset = pool.slice(0, Math.min(pool.length, Math.max(count, 15)));
    $('#btnStartCustom').disabled = true; $('#cMsg').textContent = 'جاري تجهيز الأسئلة...';
    try {
      const res = await callAI(PROMPT_GEN_QS(subset, count, qType, false), true, 5500, w => $('#cMsg').textContent = w, 28000);
      const qs = (res.qs || []).filter(q => q.q && (q.k === 'tf' ? typeof q.a === 'boolean' : Array.isArray(q.o) && Number.isInteger(q.a))).map(q => ({ ...shuffleQuestion(q), pick: null }));
      if (!qs.length) throw new Error('تعذر تجهيز الأسئلة، حاول مرة أخرى');
      qs.forEach(q => { if (q.cardId && !S.coveredIds.includes(q.cardId)) S.coveredIds.push(q.cardId); });
      startQuizSession({ type: 'custom', masterIdx: -1, qs, useTimer, immediate });
    } catch (e) { $('#cMsg').textContent = e.message; $('#btnStartCustom').disabled = false; }
  };
}

/* ==================== VIEW 7: ISOLATED 5 COMPREHENSIVE EXAMS ==================== */
function viewExamsList() {
  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.trophy('sm')} <span>الامتحانات الشاملة</span></div>
      
    </div>

    <div class="card">
      <div class="between">
        <div><h2>الـ 5 امتحانات التقييمية</h2><p class="mut">امتحانات شاملة بمؤقت وتصحيح نهائي — كل امتحان يغطي 20% مختلفة من المنهج.</p></div>
        <select id="m5CountSel" style="width:auto;min-width:135px">
          <option value="15" ${S.masterExamCount===15?'selected':''}>15 سؤال / امتحان</option>
          <option value="25" ${S.masterExamCount===25?'selected':''}>25 سؤال / امتحان</option>
          <option value="35" ${S.masterExamCount===35?'selected':''}>35 سؤال / امتحان</option>
        </select>
      </div>
    </div>

    ${[0,1,2,3,4].map(idx => {
      const slice = getSliceOf5(S.cards, idx), saved = S.masterExams[idx];
      const hasScore = saved && saved.score !== null && saved.score !== undefined;
      const targetN = Math.min(S.masterExamCount || 25, Math.max(6, slice.length));
      const cov = slice.length ? Math.min(100, Math.round((targetN / slice.length) * 100)) : 0;
      return `
      <div class="group-card ${hasScore && saved.score >= 70 ? 'done' : ''}">
        <div>
          <div class="flex"><b>Exam ${idx + 1}</b> <span class="badge def">تغطية ~${cov}% من الجزء</span></div>
          <div class="mut">${targetN} سؤال من ${slice.length} نقطة ${hasScore ? `· آخر نتيجة: <b>${saved.score}%</b>` : ''}</div>
        </div>
        <div class="flex">
          ${saved?.qs?.length ? `<button class="btn sm sec" data-m5-new="${idx}" title="أسئلة جديدة">${IC.refresh('sm')}</button>` : ''}
          <button class="btn sm" data-m5="${idx}" ${!slice.length?'disabled':''}>${saved?.qs?.length ? 'فتح فوري' : `بدء Exam ${idx + 1}`}</button>
        </div>
      </div>`;
    }).join('')}
    <div id="m5Msg" class="mut" style="text-align:center;margin-top:8px"></div>
  </div>`;

  
  $('#m5CountSel').onchange = e => { S.masterExamCount = +e.target.value; saveState(); viewExamsList(); };

  async function generateMasterExam(idx, btn, forceNew = false) {
    const saved = S.masterExams[idx];
    if (!forceNew && saved?.qs?.length) {
      startQuizSession({ type: 'master', masterIdx: idx, qs: saved.qs.map(q => ({ ...shuffleQuestion(q), pick: null })), useTimer: true, immediate: false });
      return;
    }
    const slice = getSliceOf5(S.cards, idx);
    const count = Math.min(S.masterExamCount || 25, Math.max(6, slice.length));
    const ordered = [...slice].sort((a, b) => (S.coveredIds.includes(a.id) ? 1 : 0) - (S.coveredIds.includes(b.id) ? 1 : 0) || (Math.random() - 0.5));
    btn.disabled = true; $('#m5Msg').textContent = `جاري تجهيز Exam ${idx + 1} (${count} سؤال)...`;
    try {
      const res = await callAI(PROMPT_GEN_QS(ordered.slice(0, Math.min(ordered.length, count + 8)), count, 'mix', true), true, 6500, w => $('#m5Msg').textContent = w, 30000);
      const qs = (res.qs || []).filter(q => q.q && (q.k === 'tf' ? typeof q.a === 'boolean' : Array.isArray(q.o) && Number.isInteger(q.a))).map(q => ({ ...shuffleQuestion(q), pick: null }));
      if (!qs.length) throw new Error('تعذر تجهيز الامتحان، حاول مرة أخرى');
      qs.forEach(q => { if (q.cardId && !S.coveredIds.includes(q.cardId)) S.coveredIds.push(q.cardId); });
      S.masterExams[idx] = { qs, score: null }; saveState(true);
      startQuizSession({ type: 'master', masterIdx: idx, qs: qs.map(q => ({ ...q, pick: null })), useTimer: true, immediate: false });
    } catch (e) { $('#m5Msg').textContent = e.message; btn.disabled = false; }
  }

  document.querySelectorAll('[data-m5]').forEach(b => b.onclick = () => generateMasterExam(+b.dataset.m5, b, false));
  document.querySelectorAll('[data-m5-new]').forEach(b => b.onclick = () => generateMasterExam(+b.dataset.m5New, b, true));
}

/* ==================== FULLSCREEN QUIZ RUNNER ==================== */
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
function startQuizSession({ type, masterIdx, qs, useTimer, immediate }) {
  const totalSec = qs.length * 50;
  activeQuiz = { type, masterIdx, qs, i: 0, done: false, immediate, useTimer, sec: totalSec, totalSec, startedAt: Date.now(), showInfo: false, showMeaning: false };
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
    const okN = az.qs.filter(q => q.ok).length, pct = Math.round((okN / az.qs.length) * 100), wrong = az.qs.filter(q => !q.ok);
    const ringColor = pct >= 75 ? 'var(--grn)' : pct >= 50 ? 'var(--yel)' : 'var(--red)', circ = 2 * Math.PI * 52;
    $('#app').innerHTML = `
    <div class="card anim-in" style="text-align:center">
      <h1>${az.type === 'master' ? `نتيجة Exam ${az.masterIdx + 1}` : 'نتيجة التدريب'}</h1>
      <div class="score-ring-wrap">
        <svg viewBox="0 0 126 126">
          <circle cx="63" cy="63" r="52" fill="none" stroke="var(--surface2)" stroke-width="10"/>
          <circle cx="63" cy="63" r="52" fill="none" stroke="${ringColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ - (pct / 100) * circ}"/>
        </svg>
        <div class="score-ring-val"><b style="color:${ringColor}">${pct}%</b><span>${okN} / ${az.qs.length}</span></div>
      </div>
      <div class="grid2" style="margin-top:14px">
        ${wrong.length ? `<button class="btn grn" id="qRetryWrong">${IC.refresh('sm')} <span>اختبرني في أخطائي (${wrong.length})</span></button>` : ''}
        <button class="btn ${wrong.length ? 'sec' : ''}" id="qExitDone">${IC.arrowR('sm')} <span>رجوع</span></button>
      </div>
    </div>
    ${wrong.map(w => {
      const ref = S.cards.find(c => c.id === w.cardId);
      return `
      <div class="ccard" style="border-top-color:var(--red)">
        <span class="badge hi">خطأ للمراجعة</span>
        <div class="q-text" style="font-size:15.5px">${esc(w.q)}</div>
        <div class="fb ok"><b>الإجابة الصح:</b> <bdi class="en-inline">${esc(w.k==='tf'?(w.a?'True':'False'):w.o[w.a])}</bdi><div style="margin-top:4px">${fmtAr(w.why)}</div></div>
        ${ref ? `<div class="slide-panel info"><b class="flex">${IC.book('sm')} <span>أصل المعلومة (${esc(ref.lecName)} S${ref.slide}):</span></b><div style="margin-top:4px">${fmtAr(ref.ar)}</div></div>` : ''}
      </div>`;
    }).join('')}`;

    const rw = $('#qRetryWrong');
    if (rw) rw.onclick = () => startQuizSession({ type: 'custom', masterIdx: -1, qs: wrong.map(w => ({ ...shuffleQuestion(w), pick: null, ok: undefined })), useTimer: false, immediate: true });
    $('#qExitDone').onclick = () => { activeQuiz = null; S.savedQuiz = null; saveState(true); render(); };
    return;
  }

  document.body.classList.add('fs-mode');
  const q = az.qs[az.i], opts = q.k === 'tf' ? ['True', 'False'] : q.o, ltrs = ['A','B','C','D'];
  const answered = q.pick !== null, locked = az.immediate && answered, right = q.k === 'tf' ? (q.a ? 0 : 1) : q.a;
  const ref = S.cards.find(c => c.id === q.cardId);

  const isRealExam = az.type === 'master';
  $('#app').innerHTML = `
  <div class="fs-shell">
    <div class="fs-bar">
      <button class="btn sm sec" id="btnQExit">${IC.arrowR('sm')} <span>خروج</span></button>
      <div class="flex">
        <span class="badge ${isRealExam ? 'red' : 'pri'}">${isRealExam ? `امتحان حقيقي · Exam ${az.masterIdx + 1}` : 'تدريب ذكي'}</span>
        <span class="mut"><b>${az.i + 1}</b> / ${az.qs.length}</span>
      </div>
      ${az.useTimer ? `<span class="timer ${isRealExam ? 'exam-mode' : ''}" id="qTimerEl">${IC.clock('sm')} <span>${fmtSec(az.sec)}</span></span>` : `<span class="badge">${q.k==='tf'?'T/F':'MCQ'}</span>`}
    </div>
    <div class="bar"><i style="width:${((az.i+1)/az.qs.length)*100}%"></i></div>
    ${isRealExam ? `<div class="q-nav">${az.qs.map((item, idx) => `<button class="q-dot ${idx===az.i?'cur':(item.pick!==null?'ans':'')}" data-qjump="${idx}">${idx+1}</button>`).join('')}</div>` : ''}

    ${!isRealExam && az.showInfo ? `<div class="slide-panel"><b class="flex" style="color:var(--pri)">${IC.book('sm')} <span>أصل المعلومة</span></b>${ref ? `<div style="margin-top:4px">${fmtAr(ref.ar)}</div>` : '<div class="mut">موضحة في التفسير.</div>'}</div>` : ''}

    <div class="fs-body">
      <div class="ccard anim-in">
        <div>
          ${!isRealExam ? `<div class="flex" style="margin-bottom:10px"><button class="btn sm soft" id="btnHelpInfo">${IC.book('sm')} <span>أصل المعلومة</span></button><button class="btn sm sec" id="btnHelpMean">${IC.msg('sm')} <span>فهمني السؤال</span></button></div>` : ''}
          <div class="q-text">${esc(q.q)}</div>
          ${!isRealExam && az.showMeaning ? `<div class="slide-panel"><b class="flex" style="color:var(--pri)">${IC.msg('sm')} <span>معنى السؤال:</span></b><div style="margin-top:4px">${fmtAr(q.qMeaning || 'اقرأ السؤال بهدوء وركز على المطلوب.')}</div></div>` : ''}
          <div>${opts.map((o, idx) => {
            let cls = locked ? (idx === right ? 'ok' : (idx === q.pick ? 'no' : '')) : (q.pick === idx ? 'sel' : '');
            return `<button class="opt ${cls}" data-qi="${idx}" ${locked?'disabled':''}><span class="opt-ltr">${q.k==='tf'?(idx===0?'T':'F'):ltrs[idx]}</span><span>${esc(o)}</span></button>`;
          }).join('')}</div>
          ${locked ? `<div class="fb ${q.pick===right?'ok':'no'}"><b>${q.pick===right?'إجابة صحيحة':'إجابة غير صحيحة'}</b><div style="margin-top:4px">${fmtAr(q.why)}</div></div>` : ''}
        </div>
      </div>
    </div>

    <div class="fs-foot">
      <button class="btn sm sec" id="qPrev" ${az.i===0?'disabled':''}>${IC.arrowR('sm')} <span>السابق</span></button>
      ${az.i + 1 < az.qs.length ? `<button class="btn sm" id="qNext"><span>التالي</span> ${IC.arrowL('sm')}</button>` : `<button class="btn sm red" id="qSub">${IC.flag('sm')} <span>تسليم الامتحان</span></button>`}
    </div>
  </div>`;

  $('#btnQExit').onclick = exitQuizToView;
  const hi = $('#btnHelpInfo'); if (hi) hi.onclick = () => { az.showInfo = !az.showInfo; renderActiveQuiz(); };
  const hm = $('#btnHelpMean'); if (hm) hm.onclick = () => { az.showMeaning = !az.showMeaning; renderActiveQuiz(); };
  document.querySelectorAll('[data-qi]').forEach(b => b.onclick = () => { q.pick = +b.dataset.qi; saveState(); renderActiveQuiz(); });
  document.querySelectorAll('[data-qjump]').forEach(b => b.onclick = () => { az.i = +b.dataset.qjump; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz(); });
  $('#qPrev').onclick = () => { if (az.i > 0) { az.i--; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz(); } };
  const nx = $('#qNext'); if (nx) nx.onclick = () => { az.i++; az.showInfo = false; az.showMeaning = false; saveState(); renderActiveQuiz(); };
  const sb = $('#qSub'); if (sb) sb.onclick = finishQuiz;
}

function finishQuiz() {
  if (!activeQuiz || activeQuiz.done) return;
  if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
  activeQuiz.done = true;
  activeQuiz.qs.forEach(q => {
    q.ok = q.pick === (q.k === 'tf' ? (q.a ? 0 : 1) : q.a);
    if (!q.ok && q.cardId && !S.wrongIds.includes(q.cardId)) S.wrongIds.push(q.cardId);
  });
  if (activeQuiz.type === 'master' && activeQuiz.masterIdx >= 0) {
    S.masterExams[activeQuiz.masterIdx].score = Math.round((activeQuiz.qs.filter(q => q.ok).length / activeQuiz.qs.length) * 100);
  }
  S.savedQuiz = null; saveState(true); renderActiveQuiz();
}
