// Module 8: نقاط الامتحان (Clean, Self-Contained Fast-Understanding Exam Hub)
const PROMPT_EXAM_KEYWORDS = (cards, partLabel) => `Extract 10 to 15 HIGH-YIELD MCQ TRIGGER PHRASES (شفرة السؤال) from "${partLabel}" below.
CRITICAL TEACHING GOAL: A student in a hurry must genuinely UNDERSTAND the medical concept, NOT just memorize a blind keyword!
For each item:
- "cue": Short English MCQ trigger phrase (e.g., "Most common hand deformity after burn", "Gold standard for...", "Earliest sign of...").
- "ans": Exact English answer + short Arabic meaning.
- "explain": 1 to 2 crystal-clear sentences in natural Egyptian Arabic explaining WHY this is the answer and the underlying mechanism/concept so the student truly understands it.
- "slide": Exact slide number.
Keep English medical terms in English letters without unnecessary parentheses. NEVER output markdown (*, #, backticks).
Return JSON ONLY:
{"items":[{"cue":"Most common deformity in burned hand","ans":"Claw hand deformity (تشوه اليد المخلبية)","explain":"لأن جلد ظهر اليد رقيق جداً، فلما بيتحرق وينكمش بيشد مفاصل الـ MCP لورا ويثني الـ IP لقدام فتأخذ اليد شكل المخلب.","slide":1}]}

NOTES (${cards.length} items):
${cards.map(c => `[S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;

const PROMPT_EXAM_TRICKS_DEEP = (cards, partLabel) => `Extract 6 to 10 HIGH-YIELD EXAM TRICKS & CONCEPTS (تريكات الدكاترة) from "${partLabel}" below.
CRITICAL TEACHING GOAL: Do NOT write vague or cryptic tricks! Every card must make the student fully understand the core concept, why it is a trap in the exam, and how to never confuse it.
For each trick:
- "title": Clear English concept/trap title.
- "concept": 1 to 2 clear sentences in natural Egyptian Arabic explaining the actual medical concept simply first.
- "trap": What the doctor asks or tries to trick you with in the MCQ + the exact right answer.
- "vs": Short line ("متتلخبطش:") contrasting it with the closest look-alike concept if relevant (or empty string if not).
- "slide": Exact slide number.
Keep English medical terms in English letters without unnecessary parentheses. NEVER output markdown (*, #, backticks).
Return JSON ONLY:
{"tricks":[{"title":"Dorsal vs Volar Hand Burns","concept":"حروق ظهر اليد (Dorsal) بتأثر على الجلد الرقيق والأوتار الباسطة السطحية، أما باطن اليد (Volar) فجلده سميك لكن تحته أعصاب وأوعية مهمة.","trap":"لو السؤال سأل عن الـ Active motion نبدأ بيها في الـ Dorsal، لكن في الـ Volar خصوصاً الـ Electrical لازم نشك في إصابة عميقة (Full-thickness).","vs":"متتعاملش مع حرق باطن اليد كأنه سطحي أبداً.","slide":7}]}

NOTES (${cards.length} items):
${cards.map(c => `[S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;

const PROMPT_CONFUSION_KILLER = (cards, partLabel) => `Identify the 2 to 3 MOST EASILY CONFUSED groups of concepts/conditions/stages/structures specifically in "${partLabel}" below.
For each group, create a RAPID SORTING DRILL so the student NEVER mixes them up in MCQs:
- "groupTitle": Clear Arabic/English title of the confused group.
- "options": Array of 3 or 4 short English category names (the look-alike concepts).
- "drills": Array of 6 to 8 short distinguishing clues/features/symptoms. Each drill has:
  - "clue": A concise feature/symptom/fact in English (do NOT include the answer name in the clue!).
  - "ans": Exact 0-based index into "options".
  - "why": 1 clear Egyptian Arabic sentence explaining WHY it belongs to that option.
NEVER output markdown (*, #, backticks).
Return JSON ONLY:
{"sets":[{"groupTitle":"الفرق بين مراحل التئام الجروح","options":["Inflammatory Phase","Proliferative Phase","Maturation Phase"],"drills":[{"clue":"Dominated by neutrophils and macrophages cleaning debris","ans":0,"why":"دي المرحلة الالتهابية الأولى لتنظيف الجرح."}]}]}

NOTES (${cards.length} items):
${cards.map(c => `[S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;

let epState = {
  partIdx: 0,
  tab: 'keywords', // 'keywords' | 'tricks' | 'confuse'
  hideAns: false,
  revealed: new Set(),
  conf: null
};

async function viewExamPoints() {
  const gCount = getGroupCount(S.cards.length);
  if (epState.partIdx >= gCount) epState.partIdx = 0;

  const partCards = getSliceDynamic(S.cards, epState.partIdx, gCount);
  const sFirst = partCards[0]?.slide || 1;
  const sLast = partCards[partCards.length - 1]?.slide || sFirst;
  const partLabel = `الجزء ${epState.partIdx + 1} (S${sFirst}–S${sLast})`;

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="ep-top-header">
      <div>
        <h1>نقاط الامتحان</h1>
        <div class="mut">فهم سريع ومباشر لأهم نقط الامتحان — موزعة على ${gCount} أجزاء لتغطية كل السلايدات</div>
      </div>
      ${gCount > 1 ? `
        <select id="epPartSelect" class="ep-part-select" aria-label="اختر الجزء">
          ${Array.from({ length: gCount }, (_, idx) => {
            const sl = getSliceDynamic(S.cards, idx, gCount);
            const sf = sl[0]?.slide || 1, se = sl[sl.length - 1]?.slide || sf;
            return `<option value="${idx}" ${idx === epState.partIdx ? 'selected' : ''}>الجزء ${idx + 1} · شرائح S${sf}–S${se}</option>`;
          }).join('')}
        </select>` : ''}
    </div>

    <div class="ep-seg">
      <button type="button" class="ep-seg-btn ${epState.tab === 'keywords' ? 'on' : ''}" data-eptab="keywords">
        ${IC.bolt('sm')} <span>شفرة السؤال</span>
      </button>
      <button type="button" class="ep-seg-btn ${epState.tab === 'tricks' ? 'on' : ''}" data-eptab="tricks">
        ${IC.bulb('sm')} <span>تريكات الدكاترة</span>
      </button>
      <button type="button" class="ep-seg-btn ${epState.tab === 'confuse' ? 'on' : ''}" data-eptab="confuse">
        ${IC.layers('sm')} <span>افصل المتشابهات</span>
      </button>
    </div>

    <div id="epBody"></div>
  </div>`;

  const sel = $('#epPartSelect');
  if (sel) sel.onchange = e => {
    epState.partIdx = +e.target.value;
    epState.revealed.clear();
    epState.conf = null;
    viewExamPoints();
  };

  document.querySelectorAll('[data-eptab]').forEach(b => b.onclick = () => {
    epState.tab = b.dataset.eptab;
    viewExamPoints();
  });

  if (epState.tab === 'keywords') await renderEPKeywords(partCards, partLabel);
  else if (epState.tab === 'tricks') await renderEPTricks(partCards, partLabel);
  else await renderEPConfuse(partCards, partLabel);
}

/* -------------------- TAB 1: شفرة السؤال (Keywords + Deep Micro-Explanation) -------------------- */
async function renderEPKeywords(partCards, partLabel) {
  const body = $('#epBody');
  if (!body) return;
  const cacheKey = `ep_kw_v47_${currentWsId || 'def'}_p${epState.partIdx}_${partCards.length}`;
  let data = await DB.get(cacheKey);

  const paint = (items) => {
    const b = $('#epBody');
    if (!b || S.view !== 'exam_points' || epState.tab !== 'keywords') return;
    b.innerHTML = `
    <div class="ep-subbar">
      <span class="mut">${items.length} شفرة سؤال في ${esc(partLabel)}</span>
      <div class="flex" style="gap:6px">
        <button type="button" class="btn sm ${epState.hideAns ? '' : 'soft'}" id="btnEPHide">${epState.hideAns ? 'إظهار الإجابات' : 'اختبر نفسك'}</button>
        <button type="button" class="ibtn icon-only" id="btnEPRegenKw" title="تحديث" style="width:36px;height:36px">${IC.refresh('sm')}</button>
      </div>
    </div>

    <div class="ep-list">
      ${items.map((it, idx) => {
        const masked = epState.hideAns && !epState.revealed.has(idx);
        return `
        <div class="ep-card ${masked ? 'masked' : ''}" data-epkw="${idx}">
          <div class="ep-card-head">
            <b class="en ep-cue">${esc(it.cue)}</b>
            ${it.slide ? `<span class="ep-slide-tag">S${it.slide}</span>` : ''}
          </div>
          ${masked
            ? `<div class="ep-mask-btn">اضغط لكشف الإجابة والفهم 👁</div>`
            : `<div class="ep-ans-line">${fmtAr(it.ans)}</div>
               ${it.explain ? `<div class="ep-explain">${fmtAr(it.explain)}</div>` : ''}`}
        </div>`;
      }).join('')}
    </div>`;

    $('#btnEPHide').onclick = () => { epState.hideAns = !epState.hideAns; epState.revealed.clear(); paint(items); };
    $('#btnEPRegenKw').onclick = async () => { await DB.set(cacheKey, null); renderEPKeywords(partCards, partLabel); };
    b.querySelectorAll('.ep-card').forEach(el => el.onclick = () => {
      if (!epState.hideAns) return;
      const i = +el.dataset.epkw;
      if (epState.revealed.has(i)) epState.revealed.delete(i); else epState.revealed.add(i);
      paint(items);
    });
  };

  if (data && Array.isArray(data.items) && data.items.length) { paint(data.items); return; }

  body.innerHTML = `
  <div class="card proc-screen" style="min-height:34dvh">
    <div class="proc-icon">${IC.bolt('lg')}</div>
    <h2>جاري تجهيز شفرات ${esc(partLabel)}...</h2>
    <p class="mut">بنطلعلك أهم كلمات الـ MCQ مع شرح مبسّط ليه هي الإجابة الصح</p>
    <div class="gen-loader" style="max-width:290px"><span class="gen-spinner"></span><span>جاري التجهيز...</span></div>
  </div>`;

  try {
    const res = await callAI(PROMPT_EXAM_KEYWORDS(partCards, partLabel), true, 3000, null, 26000);
    const items = Array.isArray(res?.items) ? res.items.filter(x => x && x.cue && x.ans) : [];
    if (!items.length) throw new Error('تعذر التجهيز — حاول مرة أخرى');
    await DB.set(cacheKey, { items });
    paint(items);
  } catch (e) {
    if ($('#epBody')) $('#epBody').innerHTML = `<div class="card" style="text-align:center"><p class="mut">${esc(e.message || 'تعذر الاتصال')}</p><button class="btn sm" id="btnRetryEPKw">إعادة المحاولة</button></div>`;
    const r = $('#btnRetryEPKw'); if (r) r.onclick = () => renderEPKeywords(partCards, partLabel);
  }
}

/* -------------------- TAB 2: تريكات الدكاترة (Deep Concept + Exam Trap) -------------------- */
async function renderEPTricks(partCards, partLabel) {
  const body = $('#epBody');
  if (!body) return;
  const cacheKey = `ep_tr_v47_${currentWsId || 'def'}_p${epState.partIdx}_${partCards.length}`;
  let data = await DB.get(cacheKey);

  const paint = (tricks) => {
    const b = $('#epBody');
    if (!b || S.view !== 'exam_points' || epState.tab !== 'tricks') return;
    b.innerHTML = `
    <div class="ep-subbar">
      <span class="mut">${tricks.length} تريكة وفكرة أساسية في ${esc(partLabel)}</span>
      <button type="button" class="ibtn icon-only" id="btnEPRegenTr" title="تحديث" style="width:36px;height:36px">${IC.refresh('sm')}</button>
    </div>

    <div class="ep-list">
      ${tricks.map(t => `
        <div class="ep-card">
          <div class="ep-card-head">
            <b class="en ep-cue">${esc(t.title)}</b>
            ${t.slide ? `<span class="ep-slide-tag">S${t.slide}</span>` : ''}
          </div>
          ${t.concept ? `<div class="ep-explain" style="margin-top:0">${fmtAr(t.concept)}</div>` : ''}
          <div class="ep-trap-row"><b>تريكة الامتحان:</b> ${fmtAr(t.trap)}</div>
          ${t.vs ? `<div class="ep-vs-row"><b>متتلخبطش:</b> ${fmtAr(t.vs)}</div>` : ''}
        </div>`).join('')}
    </div>`;

    $('#btnEPRegenTr').onclick = async () => { await DB.set(cacheKey, null); renderEPTricks(partCards, partLabel); };
  };

  if (data && Array.isArray(data.tricks) && data.tricks.length) { paint(data.tricks); return; }

  body.innerHTML = `
  <div class="card proc-screen" style="min-height:34dvh">
    <div class="proc-icon">${IC.bulb('lg')}</div>
    <h2>جاري تجهيز تريكات ${esc(partLabel)}...</h2>
    <p class="mut">شرح الفكرة الأساسية + الفخ اللي بيجي في الامتحان بوضوح</p>
    <div class="gen-loader" style="max-width:290px"><span class="gen-spinner"></span><span>جاري التجهيز...</span></div>
  </div>`;

  try {
    const res = await callAI(PROMPT_EXAM_TRICKS_DEEP(partCards, partLabel), true, 3000, null, 26000);
    const tricks = Array.isArray(res?.tricks) ? res.tricks.filter(t => t && t.title && (t.trap || t.concept)) : [];
    if (!tricks.length) throw new Error('تعذر التجهيز — حاول مرة أخرى');
    await DB.set(cacheKey, { tricks });
    paint(tricks);
  } catch (e) {
    if ($('#epBody')) $('#epBody').innerHTML = `<div class="card" style="text-align:center"><p class="mut">${esc(e.message || 'تعذر الاتصال')}</p><button class="btn sm" id="btnRetryEPTr">إعادة المحاولة</button></div>`;
    const r = $('#btnRetryEPTr'); if (r) r.onclick = () => renderEPTricks(partCards, partLabel);
  }
}

/* -------------------- TAB 3: افصل المتشابهات (Rapid Confusion Killer) -------------------- */
async function renderEPConfuse(partCards, partLabel) {
  const body = $('#epBody');
  if (!body) return;
  const cacheKey = `ep_cf_v47_${currentWsId || 'def'}_p${epState.partIdx}_${partCards.length}`;
  let data = await DB.get(cacheKey);

  const paintGame = (sets) => {
    const b = $('#epBody');
    if (!b || S.view !== 'exam_points' || epState.tab !== 'confuse') return;

    if (!epState.conf || epState.conf.wsKey !== cacheKey) {
      epState.conf = { wsKey: cacheKey, setIdx: 0, queue: [], cur: null, okCount: 0, totalOrig: 0, fb: null, done: false };
    }
    const cs = epState.conf;
    const curSet = sets[cs.setIdx] || sets[0];
    if (!cs.queue.length && !cs.cur && !cs.done) {
      cs.queue = (curSet.drills || []).map((d, i) => ({ ...d, _id: i }));
      cs.totalOrig = cs.queue.length;
      cs.cur = cs.queue.shift() || null;
      cs.okCount = 0;
      cs.fb = null;
    }

    const done = !cs.cur;
    const pct = cs.totalOrig ? Math.round((cs.okCount / cs.totalOrig) * 100) : 100;

    b.innerHTML = `
    <div class="ep-subbar">
      <div class="shelves" style="margin:0;padding:0;flex:1">
        ${sets.map((st, idx) => `<button type="button" class="shelf ${idx === cs.setIdx ? 'on' : ''}" data-epcset="${idx}">${esc(st.groupTitle)}</button>`).join('')}
      </div>
      <button type="button" class="ibtn icon-only" id="btnEPRegenCf" title="تحديث" style="width:36px;height:36px">${IC.refresh('sm')}</button>
    </div>

    ${done ? `
      <div class="card anim-in" style="text-align:center">
        <div class="dz-ic" style="background:var(--grn)">${IC.checkCircle('lg')}</div>
        <h1>فصلت بينهم 100%!</h1>
        <p class="mut">أتممت فرز كل صفات «${esc(curSet.groupTitle)}» بدون أي لخبطة.</p>
        <div class="grid2" style="margin-top:14px">
          <button type="button" class="btn soft" id="btnEPReplayCf">${IC.refresh('sm')} <span>العبها تاني</span></button>
          ${cs.setIdx + 1 < sets.length
            ? `<button type="button" class="btn" id="btnEPNextCfSet"><span>المجموعة التالية</span> ${IC.arrowL('sm')}</button>`
            : `<button type="button" class="btn sec" id="btnEPToKw"><span>رجوع لشفرة السؤال</span></button>`}
        </div>
      </div>` : `
      <div class="card">
        <div class="between" style="margin-bottom:6px">
          <b style="font-size:14.5px">${esc(curSet.groupTitle)}</b>
          <span class="badge grn">متقن: ${cs.okCount} / ${cs.totalOrig}</span>
        </div>
        <div class="bar"><i style="width:${pct}%"></i></div>

        <div class="conf-clue-box">
          <span class="badge hi" style="margin-bottom:8px">الصفة دي تبع مين؟</span>
          <div class="q-text" style="margin:4px 0 0;font-size:16.5px">${esc(cs.cur.clue)}</div>
        </div>

        <div class="conf-opts-grid">
          ${(curSet.options || []).map((opt, oIdx) => {
            let cls = '';
            if (cs.fb) {
              if (oIdx === cs.cur.ans) cls = 'ok';
              else if (oIdx === cs.fb.pick) cls = 'no';
            }
            return `<button type="button" class="opt conf-opt ${cls}" data-epcopt="${oIdx}" ${cs.fb ? 'disabled' : ''}><span>${esc(opt)}</span></button>`;
          }).join('')}
        </div>

        ${cs.fb ? `
          <div class="fb ${cs.fb.ok ? 'ok' : 'no'}" style="margin-top:12px">
            <b>${cs.fb.ok ? 'ممتاز — صح!' : 'لخبطت! هنرجعهالك تاني في آخر الجولة:'}</b>
            <div style="margin-top:4px">${fmtAr(cs.cur.why)}</div>
          </div>
          ${!cs.fb.ok ? `<button type="button" class="btn" id="btnEPCfNext" style="margin-top:10px"><span>السؤال التالي</span> ${IC.arrowL('sm')}</button>` : ''}
        ` : ''}
      </div>`}`;

    $('#btnEPRegenCf').onclick = async () => { epState.conf = null; await DB.set(cacheKey, null); renderEPConfuse(partCards, partLabel); };
    b.querySelectorAll('[data-epcset]').forEach(btn => btn.onclick = () => {
      epState.conf = { wsKey: cacheKey, setIdx: +btn.dataset.epcset, queue: [], cur: null, okCount: 0, totalOrig: 0, fb: null, done: false };
      paintGame(sets);
    });
    if ($('#btnEPReplayCf')) $('#btnEPReplayCf').onclick = () => {
      cs.queue = []; cs.cur = null; cs.done = false; cs.fb = null; paintGame(sets);
    };
    if ($('#btnEPNextCfSet')) $('#btnEPNextCfSet').onclick = () => {
      epState.conf = { wsKey: cacheKey, setIdx: cs.setIdx + 1, queue: [], cur: null, okCount: 0, totalOrig: 0, fb: null, done: false };
      paintGame(sets);
    };
    if ($('#btnEPToKw')) $('#btnEPToKw').onclick = () => { epState.tab = 'keywords'; viewExamPoints(); };

    const advance = () => {
      cs.fb = null;
      cs.cur = cs.queue.shift() || null;
      if (!cs.cur) cs.done = true;
      paintGame(sets);
    };
    if ($('#btnEPCfNext')) $('#btnEPCfNext').onclick = advance;

    b.querySelectorAll('[data-epcopt]').forEach(btn => btn.onclick = () => {
      const pick = +btn.dataset.epcopt;
      const ok = pick === cs.cur.ans;
      cs.fb = { pick, ok };
      if (ok) {
        cs.okCount++;
        paintGame(sets);
        setTimeout(() => { if (S.view === 'exam_points' && epState.tab === 'confuse' && cs.fb?.ok) advance(); }, 650);
      } else {
        cs.queue.push(cs.cur);
        paintGame(sets);
      }
    });
  };

  if (data && Array.isArray(data.sets) && data.sets.length) { paintGame(data.sets); return; }

  body.innerHTML = `
  <div class="card proc-screen" style="min-height:34dvh">
    <div class="proc-icon">${IC.layers('lg')}</div>
    <h2>جاري اكتشاف المتشابهات في ${esc(partLabel)}...</h2>
    <p class="mut">بنجهزلك لعبة فرز سريعة تفصل بين المتشابهات 100%</p>
    <div class="gen-loader" style="max-width:290px"><span class="gen-spinner"></span><span>جاري التجهيز...</span></div>
  </div>`;

  try {
    const res = await callAI(PROMPT_CONFUSION_KILLER(partCards, partLabel), true, 2800, null, 25000);
    const sets = Array.isArray(res?.sets) ? res.sets.filter(s => s && Array.isArray(s.options) && s.options.length >= 2 && Array.isArray(s.drills) && s.drills.length) : [];
    if (!sets.length) throw new Error('تعذر التجهيز — حاول مرة أخرى');
    await DB.set(cacheKey, { sets });
    epState.conf = null;
    paintGame(sets);
  } catch (e) {
    if ($('#epBody')) $('#epBody').innerHTML = `<div class="card" style="text-align:center"><p class="mut">${esc(e.message || 'تعذر الاتصال')}</p><button class="btn sm" id="btnRetryEPCf">إعادة المحاولة</button></div>`;
    const r = $('#btnRetryEPCf'); if (r) r.onclick = () => renderEPConfuse(partCards, partLabel);
  }
}
