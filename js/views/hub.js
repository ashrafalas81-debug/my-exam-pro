/* ==================== MAIN HUB (4 CLEAR, BALANCED MODES) ==================== */
function viewHub() {
  const resumeHtml = (S.savedQuiz ? `
    <div class="resume-banner">
      <div class="flex">${IC.clock('sm')} <div><b>${S.savedQuiz.type === 'master' ? 'امتحان' : 'تدريب'} غير مكتمل</b><div class="mut">السؤال ${S.savedQuiz.i + 1} من ${S.savedQuiz.qs.length}</div></div></div>
      <div class="flex"><button class="btn sm" id="btnResQ">استكمال</button><button class="btn sm sec" id="btnDropQ">إلغاء</button></div>
    </div>` : '') + (S.savedGroup ? `
    <div class="resume-banner">
      <div class="flex">${IC.book('sm')} <div><b>جلسة مذاكرة مفتوحة</b><div class="mut">الكارت ${S.savedGroup.idx + 1}</div></div></div>
      <div class="flex"><button class="btn sm" id="btnResG">استكمال</button><button class="btn sm sec" id="btnDropG">إلغاء</button></div>
    </div>` : '');

  const gCnt = getGroupCount(S.cards.length);
  const doneG = Object.keys(S.groupDone).filter(k => +k < gCnt).length;
  const donePct = gCnt ? Math.round((doneG / gCnt) * 100) : 0;
  const lecCnt = S.lectures.length;

  $('#app').innerHTML = `
  <div class="anim-in">
    ${resumeHtml}
    <div class="view-head">
      <div>
        <h1>مساحة المذاكرة</h1>
        <div class="mut">${fmtArCount(lecCnt, 'مصدر', 'مصدران', 'مصادر', 'مصدر')} · ${fmtArCount(S.cards.length, 'نقطة', 'نقطتان', 'نقاط', 'نقطة')}</div>
      </div>
      <div class="flex">
        <button class="btn sm soft" id="btnExportPdf">${IC.pdf('sm')} <span>ملزمة PDF</span></button>
        <button class="btn sm sec" id="btnNewLec">${IC.plus('sm')} <span>رفع جديد</span></button>
      </div>
    </div>

    <div class="hub-stats">
      <div class="hub-stat accent"><small>النقاط</small><b>${S.cards.length}</b></div>
      <div class="hub-stat"><small>الإنجاز</small><b>${donePct}%</b></div>
      <div class="hub-stat"><small>المحاضرات</small><b>${lecCnt}</b></div>
      <div class="hub-stat ${S.wrongIds.length ? 'warn' : ''}"><small>أخطاء للمراجعة</small><b>${S.wrongIds.length}</b></div>
    </div>

    <div class="mode-grid">
      <button class="mode-tile rescue" id="goRescue">
        <div class="mode-tile-top">
          <div class="mode-ic">${IC.bolt('xl')}</div>
          <span class="mode-tag">${lecCnt > 1 ? 'متوازن' : `أهم ${Math.min(20, S.cards.length)}`}</span>
        </div>
        <b>إنقاذ ليلة الامتحان</b>
        <small>معلومة وتريكتها مع سؤال MCQ مباشر عليها</small>
      </button>

      <button class="mode-tile" id="goStudy">
        <div class="mode-tile-top">
          <div class="mode-ic">${IC.book('xl')}</div>
          <span class="mode-tag">${fmtArCount(gCnt, 'جزء', 'جزآن', 'أجزاء', 'جزء')}</span>
        </div>
        <b>المذاكرة بالتسلسل</b>
        <small>كروت شرح مرتبة حسب السلايدات مع تصنيفات وبحث</small>
      </button>

      <button class="mode-tile" id="goTrain">
        <div class="mode-tile-top">
          <div class="mode-ic">${IC.target('xl')}</div>
          <span class="mode-tag">شرح فوري</span>
        </div>
        <b>التدريب الذكي</b>
        <small>أسئلة بالترتيب مع كارت الشرح وترجمة السؤال</small>
      </button>

      <button class="mode-tile serious" id="goExams">
        <div class="mode-tile-top">
          <div class="mode-ic">${IC.trophy('xl')}</div>
          <span class="mode-tag">بتايمر</span>
        </div>
        <b>الامتحان الحقيقي</b>
        <small>تقييم شامل متدرج الصعوبة مع تقرير نقاط الضعف</small>
      </button>
    </div>
  </div>`;

  $('#btnExportPdf').onclick = exportPDF;
  $('#btnNewLec').onclick = () => goView('upload');
  $('#goStudy').onclick = () => goView('rev_groups');
  $('#goTrain').onclick = () => goView('train_setup');
  $('#goExams').onclick = () => goView('exams_list');
  $('#goRescue').onclick = () => goView('rescue');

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
