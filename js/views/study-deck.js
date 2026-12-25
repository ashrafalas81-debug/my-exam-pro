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
  const titleLabel = g.gIdx >= 0 ? `الجزء ${g.gIdx + 1}` : (g.gIdx === -4 ? 'كراسة ملاحظاتي' : (g.gIdx === -3 ? 'تريكات الامتحان' : (g.gIdx === -2 ? 'نقاط الأخطاء' : 'المعلّمة')));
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
