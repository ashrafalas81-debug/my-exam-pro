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

    ${(() => {
      const annCards = (typeof getAnnotatedCards === 'function') ? getAnnotatedCards() : [];
      return annCards.length ? `<div class="card" style="border-color:var(--pri-b)"><div class="between"><b class="flex" style="color:var(--pri)">${IC.bookmark('sm')} <span>كراسة ملاحظاتي (${annCards.length} سلايد)</span></b><button class="btn sm soft" id="openMyNotes">افتح كراستي</button></div></div>` : '';
    })()}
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
  const omn = $('#openMyNotes');
  if (omn) omn.onclick = () => {
    activeGroup = { gIdx: -4, cards: getAnnotatedCards(), idx: 0, mode: 'card', checkQ: null, sec: 0 }; startStudyTimer();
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
      : `<div class="live-slide-slot" data-lec="${esc(c.lec)}" data-slide="${c.slide}">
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
              ${c.en ? `<div>${fmtEnInteractive(c.en)}</div>` : ''}
              ${c.steps ? `<ol style="margin:${c.en ? '8px' : '0'} 0 0;padding-inline-start:20px">${c.steps.map(x=>`<li style="margin:5px 0">${fmtEnInteractive(x)}</li>`).join('')}</ol>` : ''}
              ${c.items ? `<ul style="margin:${c.en ? '8px' : '0'} 0 0;padding-inline-start:18px">${c.items.map(x=>`<li style="margin:4px 0">${fmtEnInteractive(x)}</li>`).join('')}</ul>` : ''}
            </div>
            <div class="ar-explain">${fmtAr(c.ar)}</div>
            ${(c.example || c.exampleAr) ? `
              <div class="key-line" style="margin-top:8px">
                ${IC.bulb('sm')}
                <div>
                  ${c.example ? `<div class="en" style="margin-bottom:4px;font-weight:700">${fmtEnInteractive(c.example)}</div>` : ''}
                  ${c.exampleAr ? `<div>${fmtAr(c.exampleAr)}</div>` : ''}
                </div>
              </div>` : ''}
          </div>
        </div>
      `}
    </div>
    ${!isSpecial ? (() => {
      const sn = (typeof getSlideNote === 'function') ? getSlideNote(c.lec, c.slide, c.id) : { text: '', strokes: [] };
      const hasN = !!(sn.text.trim() || (sn.strokes && sn.strokes.length));
      return `
      <details class="card-note-box" data-note-lec="${esc(c.lec)}" data-note-slide="${c.slide}" data-note-card="${c.id}" ${sn.text.trim() ? 'open' : ''}>
        <summary><span>ملاحظاتي على السلايد</span><span class="note-has-dot ${hasN ? '' : 'hide'}">● محفوظ</span></summary>
        <textarea rows="2" placeholder="اكتب ملحوظتك هنا، أو افتح السلايد وارسم بالقلم واضغط «رتّب خطي»...">${esc(sn.text)}</textarea>
      </details>`;
    })() : ''}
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
