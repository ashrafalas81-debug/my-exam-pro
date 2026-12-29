/* ==================== v42 INSTANT TAP-TO-TRANSLATE & SELECTION POPOVER ==================== */
let termTransCache = {};
let selBarEl = null;
let popEl = null;

async function loadTermCache() {
  const saved = await DB.get('term_trans_v43');
  if (saved && typeof saved === 'object') termTransCache = saved;
}

function speakEnglishTerm(text) {
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  } catch {}
}

function closeTermPopover() {
  if (popEl) { popEl.remove(); popEl = null; }
}

function closeSelectionBar() {
  if (selBarEl) { selBarEl.remove(); selBarEl = null; }
}

async function showTermPopover(text, cardId, anchorRect) {
  closeSelectionBar();
  closeTermPopover();
  const clean = String(text || '').trim().slice(0, 220);
  if (!clean) return;

  const card = cardId ? (S.cards.find(c => c.id === cardId) || getTrickCards(S.kb).find(c => c.id === cardId) || getCompCards(S.kb).find(c => c.id === cardId)) : null;
  const cacheKey = `${clean.toLowerCase()}::${card?.title || ''}`;

  popEl = document.createElement('div');
  popEl.className = 'term-popover anim-in';
  popEl.innerHTML = `
    <div class="tp-head">
      <b class="en" style="font-size:13.5px;color:var(--pri)">${esc(clean.length > 52 ? clean.slice(0, 52) + '…' : clean)}</b>
      <div class="flex" style="gap:4px">
        <button type="button" class="tp-ic-btn" id="tpSpeakBtn" title="نطق">${IC.vol('sm')}</button>
        <button type="button" class="tp-ic-btn" id="tpCloseBtn" title="إغلاق">${IC.x('sm')}</button>
      </div>
    </div>
    <div class="tp-body" id="tpBody">
      <div class="flex" style="gap:8px;color:var(--mut);font-size:13px"><span class="gen-spinner"></span><span>جاري الشرح والترجمة...</span></div>
    </div>
    ${card ? `<div class="tp-foot"><button type="button" class="btn sm soft" id="tpAskTutor" style="width:100%;min-height:34px;font-size:12.5px">${IC.msg('sm')} <span>اسأل الـ Tutor بالتفصيل</span></button></div>` : ''}`;

  document.body.appendChild(popEl);

  // Position cleanly near anchorRect while staying inside viewport
  const vw = window.innerWidth, vh = window.innerHeight;
  const pw = Math.min(340, vw - 24);
  popEl.style.width = pw + 'px';
  let left = anchorRect ? (anchorRect.left + anchorRect.width / 2 - pw / 2) : (vw - pw) / 2;
  left = Math.max(12, Math.min(vw - pw - 12, left));
  let top = anchorRect ? (anchorRect.bottom + 10) : (vh * 0.25);
  if (top + 190 > vh) top = Math.max(16, (anchorRect ? anchorRect.top - 175 : vh * 0.2));
  popEl.style.left = left + 'px';
  popEl.style.top = top + 'px';

  $('#tpSpeakBtn').onclick = () => speakEnglishTerm(clean);
  $('#tpCloseBtn').onclick = closeTermPopover;
  if ($('#tpAskTutor') && card) {
    $('#tpAskTutor').onclick = () => {
      closeTermPopover();
      if (typeof closeImageLightbox === 'function') closeImageLightbox();
      openTutorForCard(card.id, `ممكن تشرحلي الجزء ده بالتفصيل وبمثال بسيط: "${clean}"`);
    };
  }

  const renderMeaning = (obj) => {
    const b = $('#tpBody');
    if (!b || !popEl) return;
    if (typeof obj === 'string') {
      b.innerHTML = `<div style="font-size:13.5px;line-height:1.65">${fmtAr(obj)}</div>`;
      return;
    }
    b.innerHTML = `
      <div class="tp-direct">${esc(obj.meaning || '')}</div>
      ${obj.note ? `<div class="tp-note">${fmtAr(obj.note)}</div>` : ''}`;
  };

  if (termTransCache[cacheKey]) {
    renderMeaning(termTransCache[cacheKey]);
    return;
  }

  try {
    const prompt = `Give the EXACT, direct Arabic medical meaning of the term/phrase below, PLUS one ultra-short Egyptian Arabic clarification (max 14 words) tied to the lecture context.
Example for "Healing": {"meaning":"الاستشفاء / التئام الجروح","note":"عملية تعويض الأنسجة التالفة بعد الإصابة."}
Return JSON ONLY: {"meaning":"المعنى العربي المباشر (1 إلى 4 كلمات)","note":"توضيح مصري قصير جداً في سطر واحد"}
TERM: "${clean}"
${card ? `CONTEXT: ${card.title} — ${card.en.slice(0, 220)}` : ''}`;
    const res = await callAI(prompt, true, 130, null, 14000);
    const entry = (res && res.meaning) ? { meaning: cleanTxt(res.meaning), note: cleanTxt(res.note || '') } : { meaning: cleanTxt(String(res || '')), note: '' };
    termTransCache[cacheKey] = entry;
    const keys = Object.keys(termTransCache);
    if (keys.length > 250) keys.slice(0, keys.length - 250).forEach(k => delete termTransCache[k]);
    DB.set('term_trans_v43', termTransCache);
    renderMeaning(entry);
  } catch {
    const b = $('#tpBody');
    if (b && popEl) b.innerHTML = `<div class="mut">تعذر الترجمة الآن — حاول مرة أخرى.</div>`;
  }
}

// Show floating action bar when user highlights a phrase/sentence inside any study card
function handleTextSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) { closeSelectionBar(); return; }
  const txt = sel.toString().trim();
  if (txt.length < 3 || txt.length > 240) { closeSelectionBar(); return; }

  const anchorNode = sel.anchorNode;
  const el = anchorNode && anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
  const cardEl = el ? el.closest('.ccard[data-card-id], #imgLightbox[data-card-id]') : null;
  if (!cardEl || el.closest('.tutor-overlay, .term-popover, .modal-bg')) { closeSelectionBar(); return; }

  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return;

  const cardId = cardEl.dataset.cardId;
  closeSelectionBar();
  selBarEl = document.createElement('div');
  selBarEl.className = 'sel-float-bar anim-in';
  selBarEl.innerHTML = `
    <button type="button" class="sel-btn pri" id="selTransBtn">${IC.translate('sm')} <span>ترجمة سريعة</span></button>
    ${cardId ? `<button type="button" class="sel-btn" id="selAskBtn">${IC.msg('sm')} <span>اسأل الـ Tutor</span></button>` : ''}`;
  document.body.appendChild(selBarEl);

  const vw = window.innerWidth;
  const bw = 248;
  const left = Math.max(10, Math.min(vw - bw - 10, rect.left + rect.width / 2 - bw / 2));
  const top = Math.max(12, rect.top - 48);
  selBarEl.style.left = left + 'px';
  selBarEl.style.top = top + 'px';

  $('#selTransBtn').onmousedown = e => e.preventDefault();
  if ($('#selAskBtn')) $('#selAskBtn').onmousedown = e => e.preventDefault();
  $('#selTransBtn').onclick = () => {
    window.getSelection()?.removeAllRanges();
    showTermPopover(txt, cardId, rect);
  };
  if ($('#selAskBtn')) $('#selAskBtn').onclick = () => {
    window.getSelection()?.removeAllRanges();
    closeSelectionBar();
    if (typeof closeImageLightbox === 'function') closeImageLightbox();
    openTutorForCard(cardId, `مش فاهم السطر ده، ممكن تشرحهولي ببساطة: "${txt}"`);
  };
}

let selTimer = null;
document.addEventListener('selectionchange', () => {
  clearTimeout(selTimer);
  selTimer = setTimeout(handleTextSelection, 260);
});
