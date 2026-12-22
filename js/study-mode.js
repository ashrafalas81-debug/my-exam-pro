// Module 4: Upload, Main Hub, Revision Groups, Shelves & Fullscreen Study Deck
/* ==================== VIEW 1: UPLOAD (CLEAN, NO DEMO CLUTTER) ==================== */
function viewUpload() {
  $('#app').innerHTML = `
  <div id="uploadCard" class="card anim-in">
    <div style="margin-bottom:16px">
      <h1>ارفع مذكرتك أو امتحاناتك</h1>
      <p class="mut">أضف ملفات PDF أو PowerPoint أو صور المحاضرات لتجهيز خطة المراجعة والاختبارات.</p>
    </div>

    <div class="dropzone" id="dz">
      <div class="dz-ic">${IC.upload('lg')}</div>
      <div style="font-weight:800;font-size:15.5px">اضغط لاختيار الملفات أو الصور</div>
      <div class="mut" style="margin-top:3px">PDF · PPTX · DOCX · صور</div>
      <input id="fi" type="file" accept=".pdf,.pptx,.docx,.txt,.md,image/*" multiple>
    </div>

    <div id="srcList" class="src-list"></div>
    <div id="budgetWrap"></div>

    <label class="chk-row" style="margin-top:10px"><input type="checkbox" id="chkOcr" checked><span>اقرأ الصور والرسومات في السلايدات (أبطأ وأغلى)</span></label>

    <details style="margin-top:8px">
      <summary>${IC.plus('sm')} <span>لصق نص مباشر أو خيارات إضافية</span></summary>
      <div style="margin-top:8px">
        <textarea id="pasteTxt" placeholder="الصق هنا أي ملخص أو أسئلة امتحان سابق..."></textarea>
        <label class="chk-row"><input type="checkbox" id="chkExam"><span><b>وضع الامتحان السابق:</b> تحويل الأسئلة لكروت شرح وإجابة</span></label>
        <label class="chk-row"><input type="checkbox" id="chkFresh"><span>إعادة التجهيز من البداية</span></label>
      </div>
    </details>

    <button class="btn" id="btnRun" style="margin-top:16px">${IC.bolt('sm')} <span>ابدأ المذاكرة الآن</span></button>
  </div>

  <div id="procCard" class="card proc-screen anim-in hide">
    <div class="proc-icon">${IC.bolt('lg')}</div>
    <div class="proc-pct" id="pPct">0%</div>
    <div class="proc-bar-wrap"><i id="pBar" style="width:0%"></i></div>
    <div class="proc-msg" id="pMsg">جاري قراءة المحاضرة وتجهيز خطة المذاكرة...</div>
    <div class="proc-steps" id="procSteps">
      <div class="proc-step active" data-pstep="1"><i>1</i><span>قراءة الملف</span></div>
      <div class="proc-step" data-pstep="2"><i>2</i><span>تحليل الشرائح</span></div>
      <div class="proc-step" data-pstep="3"><i>3</i><span>صور ومقارنات</span></div>
      <div class="proc-step" data-pstep="4"><i>4</i><span>جاهز للبدء</span></div>
    </div>
    <div class="proc-timer-pill" id="procTimerPill">${IC.clock('sm')} <span id="procElapsed">00:00</span></div>
  </div>`;

  function renderBasket() {
    const listEl = $('#srcList'), bWrap = $('#budgetWrap');
    if (!pendingSources.length) { listEl.innerHTML = ''; bWrap.innerHTML = ''; $('#btnRun').disabled = false; return; }
    let totalSelected = 0;

    listEl.innerHTML = pendingSources.map(s => {
      const cnt = Math.max(1, s.to - s.from + 1);
      totalSelected += cnt;
      return `
      <div class="src-item">
        <div class="src-item-top">
          <div class="src-name">${s.kind==='images'?IC.image('sm'):IC.file('sm')} <span class="nm">${esc(s.name)}</span> <span class="badge">${s.total} صفحة</span></div>
          <button class="ibtn icon-only" data-rm-src="${s.id}" style="width:32px;height:32px">${IC.x('sm')}</button>
        </div>
        <div class="src-range-clean">
          <div class="rng-field">
            <span>من</span>
            <button type="button" class="rng-step" data-step="${s.id}:from:-1">−</button>
            <input type="number" min="1" max="${s.total}" value="${s.from}" data-src-from="${s.id}" inputmode="numeric">
            <button type="button" class="rng-step" data-step="${s.id}:from:1">+</button>
          </div>
          <div class="rng-field">
            <span>إلى</span>
            <button type="button" class="rng-step" data-step="${s.id}:to:-1">−</button>
            <input type="number" min="1" max="${s.total}" value="${s.to}" data-src-to="${s.id}" inputmode="numeric">
            <button type="button" class="rng-step" data-step="${s.id}:to:1">+</button>
          </div>
          <div class="rng-pill">${cnt} ص</div>
        </div>
      </div>`;
    }).join('');

    const over = totalSelected > MAX_SLIDES_TOTAL;
    const pct = Math.min(100, Math.round((totalSelected / MAX_SLIDES_TOTAL) * 100));
    bWrap.innerHTML = `
      <div class="budget-box ${over ? 'over' : ''}">
        <div class="between" style="font-size:13px"><b>${over ? 'تجاوزت الحد الأقصى — قلّل الصفحات' : 'إجمالي الصفحات المختارة'}</b><b class="en">${totalSelected} / ${MAX_SLIDES_TOTAL}</b></div>
        <div class="bar" style="margin-bottom:0"><i style="width:${pct}%"></i></div>
      </div>`;
    $('#btnRun').disabled = over;

    listEl.querySelectorAll('[data-rm-src]').forEach(b => b.onclick = () => {
      pendingSources = pendingSources.filter(x => x.id !== b.dataset.rmSrc); renderBasket();
    });
    listEl.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
      const [id, field, delta] = b.dataset.step.split(':');
      const s = pendingSources.find(x => x.id === id);
      if (!s) return;
      if (field === 'from') {
        s.from = Math.max(1, Math.min(s.total, s.from + (+delta)));
        if (s.to < s.from) s.to = s.from;
      } else {
        s.to = Math.max(s.from, Math.min(s.total, s.to + (+delta)));
      }
      renderBasket();
    });
    listEl.querySelectorAll('[data-src-from]').forEach(inp => inp.onchange = () => {
      const s = pendingSources.find(x => x.id === inp.dataset.srcFrom);
      if (!s) return;
      s.from = Math.max(1, Math.min(s.total, parseInt(inp.value, 10) || 1));
      if (s.to < s.from) s.to = s.from;
      renderBasket();
    });
    listEl.querySelectorAll('[data-src-to]').forEach(inp => inp.onchange = () => {
      const s = pendingSources.find(x => x.id === inp.dataset.srcTo);
      if (!s) return;
      s.to = Math.max(s.from, Math.min(s.total, parseInt(inp.value, 10) || s.total));
      renderBasket();
    });
  }

  renderBasket();
  $('#dz').onclick = e => { if (e.target !== $('#fi')) $('#fi').click(); };
  $('#fi').onclick = e => e.stopPropagation();
  $('#fi').onchange = async () => {
    if (!$('#fi').files.length) return;
    await inspectAndAddFiles($('#fi').files);
    $('#fi').value = '';
    renderBasket();
  };

  $('#btnRun').onclick = async () => {
    const pastedVal = ($('#pasteTxt')?.value || '').trim();
    if (!pendingSources.length && pastedVal.length < 30) { showToast('أضف ملفاً أو صوراً أولاً', 'err'); return; }
    isEngineeringBusy = true;
    $('#uploadCard').classList.add('hide');
    $('#procCard').classList.remove('hide');
    window.scrollTo(0, 0);

    let procSec = 0;
    const procTid = setInterval(() => {
      procSec++;
      const el = $('#procElapsed');
      if (el) el.textContent = fmtSec(procSec);
    }, 1000);
    const onProg = (pct, msg) => {
      $('#pMsg').textContent = msg;
      $('#pPct').textContent = `${pct}%`;
      $('#pBar').style.width = pct + '%';
      const curStep = pct >= 99 ? 4 : (pct >= 88 ? 3 : (pct >= 36 ? 2 : 1));
      document.querySelectorAll('[data-pstep]').forEach(st => {
        const n = +st.dataset.pstep;
        st.classList.toggle('done', n < curStep || pct >= 100);
        st.classList.toggle('active', n === curStep && pct < 100);
      });
    };
    try {
      const studyPref = { pace: 'normal', status: 'fresh', focusLec: 'all' };
      S.studyPref = studyPref;
      const enableOcr = $('#chkOcr') ? $('#chkOcr').checked : true;
      const res = await runEngineering(pendingSources, pastedVal, enableOcr, $('#chkFresh')?.checked, $('#chkExam')?.checked, onProg, studyPref);
      S.lectures = res.lectures; S.rawSlides = res.rawSlides || {}; S.slideImgs = res.slideImgs || {}; S.pdfBinKeys = res.pdfBinKeys || {}; S.kb = res.kb; S.cards = res.cards;
      S.groupDone = {}; S.flaggedIds = []; S.wrongIds = []; S.examHistory = []; S.coveredIds = [];
      S.savedGroup = null; S.savedQuiz = null; S.view = 'hub';
      pendingSources = []; activeGroup = null; activeQuiz = null; prefetchedChecks = {};
      addWorkspace(res.title, { lectures: S.lectures, rawSlides: S.rawSlides, slideImgs: S.slideImgs, pdfBinKeys: S.pdfBinKeys, studyPref: S.studyPref, kb: S.kb, cards: S.cards, groupDone: {}, flaggedIds: [], wrongIds: [], examHistory: [], coveredIds: [] });
      if (res.ocrStats && res.ocrStats.figureSlides > 0) {
        const { ocrRead, figureSlides, ocrSkipped, ocrFailed } = res.ocrStats;
        const extra = [ocrSkipped ? `تخطي ${ocrSkipped}` : '', ocrFailed ? `تعذر ${ocrFailed}` : ''].filter(Boolean).join(' · ');
        showToast(`قرأنا الرسومات في ${ocrRead} من ${figureSlides} سلايد${extra ? ` (${extra})` : ''}`, ocrFailed ? 'err' : 'ok');
      }
      setTimeout(render, 350);
    } catch (e) {
      $('#procCard').classList.add('hide');
      $('#uploadCard').classList.remove('hide');
      showToast(e.message, 'err');
    } finally {
      clearInterval(procTid);
      isEngineeringBusy = false;
    }
  };
}

/* ==================== VIEW 2: CLEAN 3-MODE MAIN HUB ==================== */
function viewHub() {
  const resumeHtml = (S.savedQuiz ? `
    <div class="resume-banner">
      <div class="flex">${IC.clock('sm')} <div><b>لديك ${S.savedQuiz.type === 'master' ? 'امتحان حقيقي' : 'تدريب ذكي'} غير مكتمل</b><div class="mut">السؤال ${S.savedQuiz.i + 1} من ${S.savedQuiz.qs.length}</div></div></div>
      <div class="flex"><button class="btn sm" id="btnResQ">استكمال</button><button class="btn sm sec" id="btnDropQ">إلغاء</button></div>
    </div>` : '') + (S.savedGroup ? `
    <div class="resume-banner">
      <div class="flex">${IC.book('sm')} <div><b>لديك جلسة مذاكرة مفتوحة</b><div class="mut">الكارت ${S.savedGroup.idx + 1}</div></div></div>
      <div class="flex"><button class="btn sm" id="btnResG">استكمال</button><button class="btn sm sec" id="btnDropG">إلغاء</button></div>
    </div>` : '');

  $('#app').innerHTML = `
  <div class="anim-in">
    ${resumeHtml}
    <div class="view-head">
      <div>
        <h1>مساحة المذاكرة</h1>
        <div class="mut">${S.lectures.length} مصادر مرفوعة · جاهز للمذاكرة والاختبار</div>
      </div>
      <div class="flex">
        <button class="btn sm soft" id="btnExportPdf">${IC.pdf('sm')} <span>ملزمة PDF</span></button>
        <button class="btn sm sec" id="btnNewLec">${IC.plus('sm')} <span>رفع جديد</span></button>
      </div>
    </div>

    ${(() => {
      const gCnt = getGroupCount(S.cards.length);
      const doneG = Object.keys(S.groupDone).filter(k => +k < gCnt).length;
      const donePct = gCnt ? Math.round((doneG / gCnt) * 100) : 0;
      const lecCnt = S.lectures.length;
      return `
      <div class="hub-stats">
        <div class="hub-stat accent"><small>إجمالي النقاط</small><b>${S.cards.length}</b></div>
        <div class="hub-stat"><small>إنجاز المذاكرة</small><b>${donePct}%</b></div>
        <div class="hub-stat"><small>المصادر</small><b>${lecCnt}</b></div>
        <div class="hub-stat ${S.wrongIds.length ? 'warn' : ''}"><small>نقاط للمراجعة</small><b>${S.wrongIds.length}</b></div>
      </div>`;
    })()}

    <div class="mode-grid">
      <button class="mode-tile" id="goStudy">
        <div class="mode-ic">${IC.book('xl')}</div>
        <b>المذاكرة</b>
        <small>كروت بملء الشاشة مع تايمر جلسة وتصنيفات منظمة</small>
        <span class="mode-tag">${getGroupCount(S.cards.length)} مجموعات · ${S.cards.length} نقطة</span>
      </button>

      <button class="mode-tile" id="goTrain">
        <div class="mode-ic">${IC.target('xl')}</div>
        <b>التدريب الذكي</b>
        <small>أسئلة تعليمية مع شرح فوري ومساعدات فهم السؤال</small>
        <span class="mode-tag">تعليمي · بدون ضغط</span>
      </button>

      <button class="mode-tile serious" id="goExams">
        <div class="mode-ic">${IC.trophy('xl')}</div>
        <b>الامتحان الحقيقي</b>
        <small>اختبار تقييمي جاد بتايمر عد تنازلي بدون تلميحات</small>
        <span class="mode-tag">مستوى صعوبة · تايمر · تقرير ضعف</span>
      </button>

      <button class="mode-tile exam-pts" id="goExamPoints">
        <div class="mode-ic">${IC.bolt('xl')}</div>
        <b>نقاط الامتحان</b>
        <small>شفرة السؤال + تريكات الدكاترة + افصل المتشابهات بفهم سريع</small>
        <span class="mode-tag">موزعة على ${getGroupCount(S.cards.length)} أجزاء</span>
      </button>
    </div>
  </div>`;

  $('#btnExportPdf').onclick = exportPDF;
  $('#btnNewLec').onclick = () => goView('upload');
  $('#goStudy').onclick = () => goView('rev_groups');
  $('#goTrain').onclick = () => goView('train_setup');
  $('#goExams').onclick = () => goView('exams_list');
  $('#goExamPoints').onclick = () => goView('exam_points');


  if ($('#btnResQ')) {
    $('#btnResQ').onclick = () => {
      activeQuiz = { ...S.savedQuiz };
      if (activeQuiz.useTimer) { startQuizTimer(); if (activeQuiz.done) return; }
      render();
    };
    $('#btnDropQ').onclick = () => { S.savedQuiz = null; saveState(true); render(); };
  }
  if ($('#btnResG')) {
    $('#btnResG').onclick = () => {
      const cards = S.savedGroup.cardIds.map(id => S.cards.find(c => c.id === id)).filter(Boolean);
      if (!cards.length) { S.savedGroup = null; saveState(true); render(); return; }
      activeGroup = { gIdx: S.savedGroup.gIdx, cards, idx: Math.min(S.savedGroup.idx, cards.length - 1), mode: S.savedGroup.mode || 'card', checkQ: S.savedGroup.checkQ || null, sec: 0 };
      startStudyTimer();
      render();
    };
    $('#btnDropG').onclick = () => { S.savedGroup = null; saveState(true); render(); };
  }
}

/* ==================== VIEW 4: ISOLATED 5 REVISION GROUPS ==================== */
function viewRevGroups() {
  const gCount = getGroupCount(S.cards.length);
  const doneCount = Object.keys(S.groupDone).filter(k => +k < gCount).length;
  const trickCards = getTrickCards(S.kb);

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.layers('sm')} <span>المذاكرة بالتسلسل</span></div>
      <div class="flex">
        <button class="btn sm soft" id="goShelves">${IC.grid('sm')} <span>التصنيفات</span></button>
      </div>
    </div>

    <div class="card">
      <div class="between">
        <div><h2>مجموعات المذاكرة (${gCount})</h2><p class="mut">مرتبة بالتسلسل الفعلي للسلايدات من البداية للنهاية مع سؤال تثبيت سريع كل 4 كروت.</p></div>
        <span class="badge grn">${IC.checkCircle('sm')} <span>أنجزت ${doneCount}/${gCount}</span></span>
      </div>
    </div>

    ${Array.from({ length: gCount }, (_, gIdx) => {
      const gCards = getSliceDynamic(S.cards, gIdx, gCount), isDone = !!S.groupDone[gIdx];
      return `
      <div class="group-card ${isDone?'done':''}">
        <div>
          <div class="flex"><b>الجزء ${gIdx + 1}</b> ${isDone ? `<span class="badge grn">${IC.check('sm')} <span>مكتمل</span></span>` : ''}</div>
          <div class="mut">${gCards.length} نقطة${gCards.length ? ` · شرائح S${gCards[0].slide}–S${gCards[gCards.length-1].slide}` : ''}</div>
        </div>
        <button class="btn sm ${isDone?'sec':''}" data-open-g="${gIdx}" ${!gCards.length?'disabled':''}><span>${isDone ? 'مراجعة' : 'ابدأ الآن'}</span> ${IC.arrowL('sm')}</button>
      </div>`;
    }).join('')}

    ${trickCards.length ? `
      <div class="group-card" style="border-color:var(--yel-b);background:var(--yel-s)">
        <div>
          <div class="flex"><b>تريكات وفخاخ الامتحان</b> <span class="badge hi">${trickCards.length} تريكات</span></div>
          <div class="mut">أهم النقط اللي الدكاترة بيلعبوا عليها في الامتحان — خد بالك لو قالك كذا!</div>
        </div>
        <button class="btn sm" id="openTricks" style="background:var(--yel);color:#fff"><span>افتح التريكات</span> ${IC.arrowL('sm')}</button>
      </div>` : ''}

    <div class="group-card">
      <div>
        <div class="flex"><b>ملزمة المراجعة الكاملة (PDF)</b></div>
        <div class="mut">تصدير الشرح بالكامل + تريكات الامتحان في ملف PDF مرتب للطباعة</div>
      </div>
      <button class="btn sm soft" id="btnRevExportPdf">${IC.pdf('sm')} <span>تصدير PDF</span></button>
    </div>

    ${S.wrongIds.length ? `<div class="card" style="border-color:var(--red-b)"><div class="between"><b class="flex" style="color:var(--red)">${IC.alert('sm')} <span>نقاط أخطأت فيها (${S.wrongIds.length})</span></b><button class="btn sm red" id="openWrong">راجع أخطائي</button></div></div>` : ''}
    ${S.flaggedIds.length ? `<div class="card"><div class="between"><b class="flex">${IC.star('sm')} <span>كروت معلّمة (${S.flaggedIds.length})</span></b><button class="btn sm soft" id="openFlagged">مراجعة الآن</button></div></div>` : ''}
  </div>`;

  $('#goShelves').onclick = () => goView('rev_shelves');

  document.querySelectorAll('[data-open-g]').forEach(b => b.onclick = () => {
    const gIdx = +b.dataset.openG;
    activeGroup = { gIdx, cards: getSliceDynamic(S.cards, gIdx, gCount), idx: 0, mode: 'card', checkQ: null, sec: 0 }; startStudyTimer();
    saveState(true); render();
  });
  const ot = $('#openTricks');
  if (ot) ot.onclick = () => {
    activeGroup = { gIdx: -3, cards: trickCards, idx: 0, mode: 'card', checkQ: null, sec: 0 }; startStudyTimer();
    saveState(true); render();
  };
  const rep = $('#btnRevExportPdf');
  if (rep) rep.onclick = exportPDF;
  const ow = $('#openWrong');
  if (ow) ow.onclick = () => {
    activeGroup = { gIdx: -2, cards: S.cards.filter(c => S.wrongIds.includes(c.id)), idx: 0, mode: 'card', checkQ: null, sec: 0 }; startStudyTimer();
    saveState(true); render();
  };
  const of = $('#openFlagged');
  if (of) of.onclick = () => {
    activeGroup = { gIdx: -1, cards: S.cards.filter(c => S.flaggedIds.includes(c.id)), idx: 0, mode: 'card', checkQ: null, sec: 0 }; startStudyTimer();
    saveState(true); render();
  };
}

/* ==================== VIEW 5: ISOLATED CATEGORY SHELVES ==================== */
function renderColorCard(c, animate = false) {
  const isSpecial = !!(c.compObj || c.trickObj);
  const breadcrumb = c.trickObj
    ? 'تريكات وفخاخ الامتحان'
    : (c.compObj ? 'مراجعة المقارنات الشاملة' : `${esc(c.lecName)}${c.topic ? ' ← ' + esc(c.topic) : ''}${c.slide ? ' · Slide ' + c.slide : ''}`);

  const hasPdfBin = !isSpecial && S.pdfBinKeys && S.pdfBinKeys[c.lec];
  const fallbackImg = (!isSpecial && S.slideImgs && S.slideImgs[`${c.lec}_${c.slide}`])
    ? (S.slideImgs[`${c.lec}_${c.slide}`].full || S.slideImgs[`${c.lec}_${c.slide}`].crop || '')
    : '';
  const hasVisualHeader = !isSpecial && (hasPdfBin || !!fallbackImg);

  const slideMediaHtml = hasVisualHeader ? (
    hasPdfBin
      ? `<div class="live-slide-slot loading" data-lec="${esc(c.lec)}" data-slide="${c.slide}" data-fallback="${esc(fallbackImg)}">
           <div class="live-slide-bar"><span>السلايد الأصلية · Slide ${c.slide}</span><span class="live-slide-zoom-hint">جاري التحميل...</span></div>
           <div class="live-slide-skel"></div>
         </div>`
      : `<div class="live-slide-slot">
           <div class="live-slide-bar"><span>صورة السلايد · Slide ${c.slide}</span><span class="live-slide-zoom-hint">اضغط للتكبير 🔍</span></div>
           <img src="${fallbackImg}" alt="Slide ${c.slide}" loading="lazy">
         </div>`
  ) : '';

  return `
  <div class="ccard t-${c.cat}${animate ? ' anim-in' : ''}" data-card-id="${c.id}">
    <div>
      <div class="between" style="margin-bottom:8px">
        <span class="mut" style="font-size:12px;font-weight:700">${breadcrumb}</span>
        ${c.hi ? '<span class="badge hi">مهم للامتحان</span>' : `<span class="badge pri">${esc(c.type)}</span>`}
      </div>
      <div class="k-term">${esc(c.title)}</div>
      ${c.trickObj ? `
        <div class="trick-card-box">
          <div class="trick-row cue"><span class="trick-lbl">خد بالك لو السؤال قالك:</span><div>${fmtAr(c.trickObj.cue)}</div></div>
          <div class="trick-row ans"><span class="trick-lbl">الإجابة الصح:</span><div>${fmtAr(c.trickObj.answer)}</div></div>
          ${c.trickObj.dontConfuse ? `<div class="trick-row warn"><span class="trick-lbl">متتلخبطش:</span><div>${fmtAr(c.trickObj.dontConfuse)}</div></div>` : ''}
        </div>
      ` : c.compObj ? `
        ${c.compObj.purpose ? `<div class="ar-explain" style="padding-bottom:10px">${fmtAr(c.compObj.purpose)}</div>` : ''}
        <table class="tbl"><thead><tr><th>وجه المقارنة</th><th class="en">${esc(c.compObj.colA)}</th><th class="en">${esc(c.compObj.colB)}</th></tr></thead>
        <tbody>${(c.compObj.rows||[]).map(r=>`<tr><td><b>${esc(r.f)}</b></td><td>${fmtAr(r.a)}</td><td>${fmtAr(r.b)}</td></tr>`).join('')}</tbody></table>
        ${c.compObj.tip ? `<div class="key-line" style="margin-top:14px">${IC.bulb('sm')} <div>${fmtAr(c.compObj.tip)}</div></div>` : ''}
      ` : `
        <div class="card-tri-layout ${hasVisualHeader ? 'has-slide' : ''}">
          ${slideMediaHtml ? `<div class="card-slide-col">${slideMediaHtml}</div>` : ''}
          <div class="card-text-col">
            <div class="en-block">
              ${c.en ? `<div>${esc(c.en)}</div>` : ''}
              ${c.steps ? `<ol style="margin:${c.en ? '8px' : '0'} 0 0;padding-inline-start:20px">${c.steps.map(x=>`<li style="margin:5px 0">${esc(x)}</li>`).join('')}</ol>` : ''}
              ${c.items ? `<ul style="margin:${c.en ? '8px' : '0'} 0 0;padding-inline-start:18px">${c.items.map(x=>`<li style="margin:4px 0">${esc(x)}</li>`).join('')}</ul>` : ''}
            </div>
            <div class="ar-explain">${fmtAr(c.ar)}</div>
            ${(c.example || c.exampleAr) ? `
              <div class="key-line" style="margin-top:8px">
                ${IC.bulb('sm')}
                <div>
                  ${c.example ? `<div class="en" style="margin-bottom:4px;font-weight:700">${esc(c.example)}</div>` : ''}
                  ${c.exampleAr ? `<div>${fmtAr(c.exampleAr)}</div>` : ''}
                </div>
              </div>` : ''}
          </div>
        </div>
      `}
    </div>
    <div class="card-foot">
      <button class="btn sm soft" data-ask-card="${c.id}" style="padding:6px 13px;min-height:34px;font-size:12.5px">${IC.msg('sm')} <span>اسأل / بسّطهالي</span></button>
      <div class="flex" style="gap:6px">
        <span class="mut" dir="ltr" style="font-size:11.5px">${c.trickObj ? 'Exam Trick' : (c.compObj ? 'Comparison' : `Slide ${c.slide}`)}</span>
        <button class="sb-del" data-del-card="${c.id}" title="حذف الكارت">${IC.trash('sm')}</button>
      </div>
    </div>
  </div>`;
}

function viewRevShelves() {
  const pills = [
    ['defs', `التعريفات (${S.kb.defs.length})`],
    ['tricks', `تريكات الامتحان (${(S.kb.tricks||[]).length})`],
    ['causes', `الأسباب (${S.kb.causes.length})`],
    ['funcs', `الوظائف (${S.kb.funcs.length})`],
    ['lists', `القوائم (${S.kb.lists.length})`]
  ];
  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div class="flex" style="font-size:20px;font-weight:900">${IC.grid('sm')} <span>التصنيفات</span></div>
      
    </div>
    <div class="shelves">${pills.map(([k,l])=>`<button class="shelf ${S.shelf===k?'on':''}" data-sh="${k}">${l}</button>`).join('')}</div>
    <div class="search-wrap"><span class="s-ic">${IC.search('sm')}</span><input id="shelfSearch" type="search" placeholder="ابحث عن أي مصطلح..." value="${esc(shelfSearchQ)}"></div>
    <div id="shelfCards"></div>
  </div>`;

  
  const paint = () => {
    const map = { defs:'def', comps:'comp', causes:'cause', funcs:'func', lists:'list' };
    const q = shelfSearchQ.trim().toLowerCase();
    const sourceList = S.shelf === 'tricks' ? getTrickCards(S.kb) : S.cards.filter(c => c.cat === map[S.shelf]);
    const list = sourceList.filter(c => !q || (c.title||'').toLowerCase().includes(q) || (c.ar||'').toLowerCase().includes(q) || (c.en||'').toLowerCase().includes(q));
    $('#shelfCards').innerHTML = list.length ? list.map(c => renderColorCard(c, false)).join('') : '<div class="card mut" style="text-align:center">لا توجد نتائج.</div>';
    SlideRenderer.hydrateVisibleSlides();
  };
  paint();
  $('#shelfSearch').oninput = e => { shelfSearchQ = e.target.value; paint(); };
  document.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { S.shelf = b.dataset.sh; saveState(); viewRevShelves(); });
}

/* ==================== FULLSCREEN REVISION DECK ==================== */
function prefetchQuickCheck(g, nextIdx) {
  const key = `${g.gIdx}_${nextIdx}`;
  if (prefetchedChecks[key] && prefetchedChecks[key].ok !== false) return;
  const last4 = g.cards.slice(Math.max(0, nextIdx - 4), nextIdx);
  if (!last4.length) return;
  const entry = { ok: null, promise: null };
  entry.promise = callAI(PROMPT_GEN_QS(last4, 1, 'mcq', false), true, 750)
    .then(res => {
      const cq = res?.qs?.[0];
      const valid = cq && cq.q && (cq.k === 'tf' ? typeof cq.a === 'boolean' : Array.isArray(cq.o) && cq.o.length >= 2 && Number.isInteger(cq.a));
      entry.ok = !!valid;
      return valid ? shuffleQuestion(cq) : null;
    })
    .catch(() => { entry.ok = false; return null; });
  prefetchedChecks[key] = entry;
}

function startStudyTimer() {
  if (studyTimerId) clearInterval(studyTimerId);
  studyTimerId = setInterval(() => {
    if (!activeGroup) { clearInterval(studyTimerId); studyTimerId = null; return; }
    activeGroup.sec = (activeGroup.sec || 0) + 1;
    const el = $('#studyTimerEl');
    if (el) el.innerHTML = `${IC.clock('sm')} <span>${fmtSec(activeGroup.sec)}</span>`;
  }, 1000);
}
function exitGroupToList() {
  if (studyTimerId) { clearInterval(studyTimerId); studyTimerId = null; }
  saveState(true); activeGroup = null; document.body.classList.remove('fs-mode'); render();
}

function renderActiveGroup() {
  document.body.classList.add('fs-mode');
  const g = activeGroup;
  if (!g.cards.length) { activeGroup = null; S.savedGroup = null; saveState(true); document.body.classList.remove('fs-mode'); render(); return; }

  const upcomingCheckIdx = Math.ceil((g.idx + 1) / 4) * 4;
  if (upcomingCheckIdx < g.cards.length && (upcomingCheckIdx - (g.idx + 1)) <= 1) {
    prefetchQuickCheck(g, upcomingCheckIdx);
  }

  if (g.idx >= g.cards.length) {
    if (g.gIdx >= 0) S.groupDone[g.gIdx] = true;
    activeGroup = null; S.savedGroup = null; saveState(true);
    document.body.classList.remove('fs-mode');
    $('#app').innerHTML = `
    <div class="card anim-in" style="text-align:center">
      <div class="dz-ic" style="background:var(--grn)">${IC.checkCircle('lg')}</div>
      <h1>أنهيت ${g.gIdx >= 0 ? `المجموعة ${g.gIdx + 1}` : 'المراجعة'} بنجاح!</h1>
      <p class="mut">تمت مراجعة ${g.cards.length} نقطة.</p>
      <button class="btn" id="gBack" style="margin-top:14px">${IC.arrowR('sm')} <span>العودة للمجموعات</span></button>
    </div>`;
    $('#gBack').onclick = () => render();
    return;
  }

  if (g.mode === 'check') {
    const q = g.checkQ, opts = q.k === 'tf' ? ['True', 'False'] : stripUniformPrefix(q.o), ltrs = ['A','B','C','D'];
    $('#app').innerHTML = `
    <div class="fs-bar">
      <button class="btn sm sec" id="gExit">${IC.arrowR('sm')} <span>رجوع</span></button>
      <span class="badge pri">${IC.bolt('sm')} <span>سؤال تثبيت سريع</span></span>
      <button class="btn sm soft" id="ckSkip"><span>تخطي</span> ${IC.arrowL('sm')}</button>
    </div>
    <div class="ccard t-comp anim-in">
      <div class="q-text">${esc(q.q)}</div>
      ${opts.map((o, idx) => `<button class="opt" data-cki="${idx}"><span class="opt-ltr">${q.k==='tf'?(idx===0?'T':'F'):ltrs[idx]}</span><span>${esc(o)}</span></button>`).join('')}
      <div id="ckFb"></div>
    </div>`;
    $('#gExit').onclick = exitGroupToList;
    $('#ckSkip').onclick = () => { g.mode = 'card'; g.checkQ = null; saveState(); renderActiveGroup(); };
    document.querySelectorAll('[data-cki]').forEach(b => b.onclick = () => {
      const pick = +b.dataset.cki, right = q.k === 'tf' ? (q.a ? 0 : 1) : q.a, ok = pick === right;
      if (!ok && q.cardId && !S.wrongIds.includes(q.cardId)) S.wrongIds.push(q.cardId);
      document.querySelectorAll('[data-cki]').forEach((btn, j) => {
        btn.disabled = true;
        if (j === right) btn.classList.add('ok'); else if (j === pick) btn.classList.add('no');
      });
      $('#ckFb').innerHTML = `<div class="fb ${ok?'ok':'no'}"><b>${ok?'إجابة صحيحة!':'إجابة غير صحيحة:'}</b><p>${fmtAr(q.why)}</p></div>
      <button class="btn" id="ckCont"><span>متابعة الكروت</span> ${IC.arrowL('sm')}</button>`;
      $('#ckCont').onclick = () => { g.mode = 'card'; g.checkQ = null; saveState(); renderActiveGroup(); };
    });
    return;
  }

  const c = g.cards[g.idx], isFlagged = S.flaggedIds.includes(c.id);
  const titleLabel = g.gIdx >= 0 ? `الجزء ${g.gIdx + 1}` : (g.gIdx === -3 ? 'تريكات الامتحان' : (g.gIdx === -2 ? 'نقاط الأخطاء' : 'المعلّمة'));
  $('#app').innerHTML = `
  <div class="fs-shell">
    <div class="fs-bar">
      <button class="btn sm sec" id="gExit">${IC.arrowR('sm')} <span>خروج</span></button>
      <div class="flex">
        <button type="button" class="jump-pill" id="btnJumpDeck" title="انتقال سريع لأي كارت">
          <b>${titleLabel}</b> · ${g.idx + 1} / ${g.cards.length} ▾
        </button>
        <span class="timer" id="studyTimerEl">${IC.clock('sm')} <span>${fmtSec(g.sec || 0)}</span></span>
      </div>
      <button class="btn sm ${isFlagged?'soft':'sec'}" id="btnFlag">${IC.star('sm')} <span>${isFlagged ? 'معلّمة' : 'حفظ'}</span></button>
    </div>
    <div class="bar"><i style="width:${((g.idx+1)/g.cards.length)*100}%"></i></div>
    <div class="fs-body">${renderColorCard(c, false)}</div>
    <div class="fs-foot">
      <button class="btn sm sec" id="gPrev" ${g.idx===0?'disabled':''}>${IC.arrowR('sm')} <span>السابق</span></button>
      <button class="btn sm" id="gNext">${(g.idx + 1) % 4 === 0 && g.idx + 1 < g.cards.length ? `<span>سؤال تثبيت سريع</span> ${IC.bolt('sm')}` : `<span>التالي</span> ${IC.arrowL('sm')}`}</button>
    </div>
    <div class="kbd-hint">اختصارات: الأسهم للتنقل · F للحفظ · اضغط على أي صورة للتكبير</div>
  </div>
  ${g.showJump ? `
    <div class="modal-bg" id="jumpDeckBg">
      <div class="modal-box anim-in" style="max-width:460px">
        <div class="between" style="margin-bottom:12px">
          <h2 style="margin:0">انتقال سريع (${titleLabel})</h2>
          <button class="ibtn icon-only" id="btnCloseJump">${IC.x('sm')}</button>
        </div>
        <div class="jump-grid">
          ${g.cards.map((item, jIdx) => `
            <button type="button" class="jump-item ${jIdx === g.idx ? 'cur' : ''}" data-jcard="${jIdx}">
              <b>${jIdx + 1}</b>
              <small>${item.slide ? `S${item.slide}` : '★'}</small>
            </button>`).join('')}
        </div>
      </div>
    </div>` : ''}`;

  // Hydrate current card's original PDF slide immediately + prefetch next slide for 0ms lag!
  SlideRenderer.hydrateVisibleSlides();
  const nextCard = g.cards[g.idx + 1];
  if (nextCard && nextCard.lec && nextCard.slide) SlideRenderer.prefetchSlide(nextCard.lec, nextCard.slide);

  $('#btnJumpDeck').onclick = () => { g.showJump = !g.showJump; renderActiveGroup(); };
  const cj = $('#btnCloseJump'); if (cj) cj.onclick = () => { g.showJump = false; renderActiveGroup(); };
  const jbg = $('#jumpDeckBg'); if (jbg) jbg.onclick = e => { if (e.target === jbg) { g.showJump = false; renderActiveGroup(); } };
  document.querySelectorAll('[data-jcard]').forEach(b => b.onclick = () => {
    g.idx = +b.dataset.jcard; g.showJump = false; g.mode = 'card'; g.checkQ = null; saveState(); renderActiveGroup();
  });

  $('#gExit').onclick = exitGroupToList;
  $('#btnFlag').onclick = () => {
    if (isFlagged) S.flaggedIds = S.flaggedIds.filter(id => id !== c.id); else S.flaggedIds.push(c.id);
    saveState(); renderActiveGroup();
  };
  $('#gPrev').onclick = () => { if (g.idx > 0) { g.idx--; saveState(); renderActiveGroup(); } };
  $('#gNext').onclick = async () => {
    const nextIdx = g.idx + 1;
    if (nextIdx % 4 === 0 && nextIdx < g.cards.length) {
      $('#gNext').disabled = true;
      const key = `${g.gIdx}_${nextIdx}`;
      if (!prefetchedChecks[key] || prefetchedChecks[key].ok === false) prefetchQuickCheck(g, nextIdx);
      const cq = await prefetchedChecks[key].promise;
      if (cq) { g.idx = nextIdx; g.mode = 'check'; g.checkQ = cq; saveState(); renderActiveGroup(); return; }
    }
    g.idx = nextIdx; saveState(); renderActiveGroup();
  };
}
