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
