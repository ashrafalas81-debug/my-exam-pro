/* ==================== REVISION GROUPS & CATEGORY SHELVES ==================== */
function viewRevGroups() {
  const gCount = getGroupCount(S.cards.length);
  const doneCount = Object.keys(S.groupDone).filter(k => +k < gCount).length;

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <div>
        <h1>المذاكرة بالتسلسل</h1>
        <div class="mut">مرتبة حسب السلايدات مع سؤال سريع كل 4 كروت</div>
      </div>
      <div class="flex">
        <span class="badge grn">${IC.checkCircle('sm')} <span>${doneCount}/${gCount} مكتمل</span></span>
        <button class="btn sm soft" id="goShelves">${IC.grid('sm')} <span>التصنيفات</span></button>
      </div>
    </div>

    ${Array.from({ length: gCount }, (_, gIdx) => {
      const gCards = getSliceDynamic(S.cards, gIdx, gCount), isDone = !!S.groupDone[gIdx];
      return `
      <div class="group-card ${isDone ? 'done' : ''}">
        <div>
          <div class="flex"><b>الجزء ${gIdx + 1}</b> ${isDone ? `<span class="badge grn">${IC.check('sm')} <span>مكتمل</span></span>` : ''}</div>
          <div class="mut">${fmtArCount(gCards.length, 'نقطة', 'نقطتان', 'نقاط', 'نقطة')}${gCards.length ? ` · S${gCards[0].slide}–S${gCards[gCards.length-1].slide}` : ''}</div>
        </div>
        <button class="btn sm ${isDone ? 'sec' : ''}" data-open-g="${gIdx}" ${!gCards.length ? 'disabled' : ''}><span>${isDone ? 'مراجعة' : 'ابدأ'}</span> ${IC.arrowL('sm')}</button>
      </div>`;
    }).join('')}

    ${S.wrongIds.length ? `<div class="group-card" style="border-color:var(--red-b)"><div class="flex" style="color:var(--red)"><b>${IC.alert('sm')}</b> <b>نقاط أخطأت فيها (${S.wrongIds.length})</b></div><button class="btn sm red" id="openWrong">راجع أخطائي</button></div>` : ''}
    ${S.flaggedIds.length ? `<div class="group-card"><div class="flex">${IC.star('sm')} <b>كروت محفوظة (${S.flaggedIds.length})</b></div><button class="btn sm soft" id="openFlagged">مراجعة</button></div>` : ''}

    <div class="group-card">
      <div>
        <b>تصدير ملزمة PDF</b>
        <div class="mut">كل الكروت والشرح مرتبة وجاهزة للطباعة</div>
      </div>
      <button class="btn sm sec" id="btnRevExportPdf">${IC.pdf('sm')} <span>تصدير</span></button>
    </div>
  </div>`;

  $('#goShelves').onclick = () => goView('rev_shelves');
  document.querySelectorAll('[data-open-g]').forEach(b => b.onclick = () => {
    const gIdx = +b.dataset.openG;
    activeGroup = { gIdx, cards: getSliceDynamic(S.cards, gIdx, gCount), idx: 0, mode: 'card', checkQ: null, sec: 0 };
    startStudyTimer(); saveState(true); render();
  });
  const rep = $('#btnRevExportPdf'); if (rep) rep.onclick = exportPDF;
  const ow = $('#openWrong'); if (ow) ow.onclick = () => {
    activeGroup = { gIdx: -2, cards: S.cards.filter(c => S.wrongIds.includes(c.id)), idx: 0, mode: 'card', checkQ: null, sec: 0 };
    startStudyTimer(); saveState(true); render();
  };
  const of = $('#openFlagged'); if (of) of.onclick = () => {
    activeGroup = { gIdx: -1, cards: S.cards.filter(c => S.flaggedIds.includes(c.id)), idx: 0, mode: 'card', checkQ: null, sec: 0 };
    startStudyTimer(); saveState(true); render();
  };
}

function renderColorCard(c, animate = false) {
  const isComp = !!c.compObj;
  const shortLec = String(c.lecName || '').replace(/\s*\(\d+[–-]\d+\)\s*$/, '').trim();
  const breadcrumb = isComp
    ? 'مقارنة شاملة'
    : `${c.lec ? esc(c.lec) + ' · ' : ''}S${c.slide}${c.topic && c.topic !== shortLec ? ' · ' + esc(c.topic) : (shortLec ? ' · ' + esc(shortLec) : '')}`;

  const hasPdfBin = !isComp && S.pdfBinKeys && S.pdfBinKeys[c.lec];
  const fallbackImg = (!isComp && S.slideImgs && S.slideImgs[`${c.lec}_${c.slide}`])
    ? (S.slideImgs[`${c.lec}_${c.slide}`].full || S.slideImgs[`${c.lec}_${c.slide}`].crop || '')
    : '';
  const hasVisualHeader = !isComp && (hasPdfBin || !!fallbackImg);

  const slideMediaHtml = hasVisualHeader ? (
    hasPdfBin
      ? `<div class="live-slide-slot loading" data-lec="${esc(c.lec)}" data-slide="${c.slide}" data-fallback="${esc(fallbackImg)}">
           <div class="live-slide-bar"><span>السلايد الأصلية</span><span class="live-slide-zoom-hint">تحميل...</span></div>
           <div class="live-slide-skel"></div>
         </div>`
      : `<div class="live-slide-slot" data-lec="${esc(c.lec)}" data-slide="${c.slide}">
           <div class="live-slide-bar"><span>السلايد الأصلية</span><span class="live-slide-zoom-hint">اضغط للتكبير</span></div>
           <img src="${fallbackImg}" alt="Slide ${c.slide}" loading="lazy">
         </div>`
  ) : '';

  return `
  <div class="ccard${animate ? ' anim-in' : ''}" data-card-id="${c.id}">
    <div>
      <div class="between" style="margin-bottom:6px">
        <span class="mut" style="font-size:12px;font-weight:700">${breadcrumb}</span>
        ${c.hi ? '<span class="badge hi">مهم</span>' : `<span class="badge">${esc(c.type)}</span>`}
      </div>
      <div class="k-term">${esc(c.title)}</div>
      ${isComp ? `
        ${c.compObj.purpose ? `<div class="ar-explain">${fmtArRich(c.compObj.purpose)}</div>` : ''}
        <table class="tbl"><thead><tr><th>وجه المقارنة</th><th class="en">${esc(c.compObj.colA)}</th><th class="en">${esc(c.compObj.colB)}</th></tr></thead>
        <tbody>${(c.compObj.rows || []).map(r => `<tr><td><b>${esc(r.f)}</b></td><td>${fmtAr(r.a)}</td><td>${fmtAr(r.b)}</td></tr>`).join('')}</tbody></table>
        ${c.compObj.tip ? `<div class="key-line">${IC.bulb('sm')}<div>${fmtAr(c.compObj.tip)}</div></div>` : ''}
      ` : `
        <div class="card-tri-layout ${hasVisualHeader ? 'has-slide' : ''}">
          ${slideMediaHtml ? `<div class="card-slide-col">${slideMediaHtml}</div>` : ''}
          <div class="card-text-col">
            ${(c.en || c.steps || c.items) ? `
              <div class="en-block">
                ${c.en ? `<div>${fmtEnInteractive(c.en)}</div>` : ''}
                ${c.steps ? `<ol style="margin:${c.en ? '8px' : '0'} 0 0">${c.steps.map(x => `<li>${fmtEnInteractive(x)}</li>`).join('')}</ol>` : ''}
                ${c.items ? `<ul style="margin:${c.en ? '8px' : '0'} 0 0">${c.items.map(x => `<li>${fmtEnInteractive(x)}</li>`).join('')}</ul>` : ''}
              </div>` : ''}
            <div class="ar-explain ${(c.en || c.steps || c.items) ? 'card-ar-divider' : ''}">${fmtArRich(c.ar)}</div>
            ${(c.example || c.exampleAr) ? `
              <div class="key-line">
                ${IC.bulb('sm')}
                <div style="flex:1;min-width:0">
                  ${c.example ? `<div class="en" style="margin-bottom:${c.exampleAr ? '6px' : '0'};font-weight:700">${fmtEnInteractive(c.example)}</div>` : ''}
                  ${c.exampleAr ? `<div>${fmtAr(c.exampleAr)}</div>` : ''}
                </div>
              </div>` : ''}
          </div>
        </div>
      `}
    </div>
    <div class="card-foot">
      <button class="btn sm soft" data-ask-card="${c.id}" style="min-height:34px;font-size:12.5px;padding:5px 13px">${IC.msg('sm')} <span>اسأل</span></button>
      <button class="sb-del" data-del-card="${c.id}" title="حذف الكارت" aria-label="حذف الكارت">${IC.trash('sm')}</button>
    </div>
  </div>`;
}

function viewRevShelves() {
  const cnt = cat => S.cards.filter(c => c.cat === cat).length;
  const pills = [
    ['defs', `التعريفات (${cnt('def')})`],
    ['tech', `القوانين والمسارات (${cnt('tech')})`],
    ['causes', `الأسباب (${cnt('cause')})`],
    ['funcs', `الوظائف (${cnt('func')})`],
    ['lists', `القوائم (${cnt('list')})`]
  ].filter(([k]) => k !== 'tech' || cnt('tech') > 0);
  if (!pills.some(([k]) => k === S.shelf)) S.shelf = pills[0][0];

  $('#app').innerHTML = `
  <div class="anim-in">
    <div class="view-head">
      <h1>التصنيفات</h1>
    </div>
    <div class="shelves">${pills.map(([k, l]) => `<button class="shelf ${S.shelf === k ? 'on' : ''}" data-sh="${k}">${l}</button>`).join('')}</div>
    <div class="search-wrap"><span class="s-ic">${IC.search('sm')}</span><input id="shelfSearch" type="search" placeholder="ابحث عن مصطلح أو شرح..." value="${esc(shelfSearchQ)}"></div>
    <div id="shelfCards"></div>
  </div>`;

  const paint = () => {
    const map = { defs: 'def', tech: 'tech', causes: 'cause', funcs: 'func', lists: 'list' };
    const q = shelfSearchQ.trim().toLowerCase();
    const list = S.cards
      .filter(c => c.cat === map[S.shelf])
      .filter(c => !q || (c.title || '').toLowerCase().includes(q) || (c.ar || '').toLowerCase().includes(q) || (c.en || '').toLowerCase().includes(q));
    $('#shelfCards').innerHTML = list.length
      ? list.map(c => renderColorCard(c, false)).join('')
      : '<div class="card mut" style="text-align:center">لا توجد نتائج.</div>';
    SlideRenderer.hydrateVisibleSlides();
  };
  paint();
  $('#shelfSearch').oninput = e => { shelfSearchQ = e.target.value; paint(); };
  document.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { S.shelf = b.dataset.sh; saveState(); viewRevShelves(); });
}
