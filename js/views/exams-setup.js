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
