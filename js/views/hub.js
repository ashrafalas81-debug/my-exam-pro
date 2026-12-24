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
