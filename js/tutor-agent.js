// Module 7: Full-Viewport Slide-Aware Smart Tutor Agent
/* ==================== SMART TUTOR AGENT ==================== */
const tutorChats = {}; // Session memory per cardId: { [cardId]: [{ role, text, raw? }] }
let activeTutorCard = null;
let tutorBusy = false;

function formatTutorText(text) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  return lines.map(line => {
    if (/^[•\-–]\s+/.test(line)) {
      return `<div class="t-bullet"><span>•</span><div>${fmtAr(line.replace(/^[•\-–]\s+/, ''))}</div></div>`;
    }
    return `<p style="margin:0 0 7px">${fmtAr(line)}</p>`;
  }).join('');
}

function getRawSlideForCard(c) {
  if (!c) return '';
  const key = `${c.lec}_${c.slide}`;
  return (S.rawSlides && S.rawSlides[key]) ? S.rawSlides[key] : '';
}

function openTutorForCard(cardId) {
  const card = S.cards.find(c => c.id === cardId) || getCompCards(S.kb).find(c => c.id === cardId);
  if (!card) return;
  activeTutorCard = card;

  if (!tutorChats[card.id]) {
    tutorChats[card.id] = [{
      role: 'assistant',
      text: `أهلاً بيك! أنا معاك في "${card.title}"${card.slide ? ` (Slide ${card.slide})` : ''}.\nاختار أي زرار سريع تحت أو اسألني أي حاجة مش واضحة وهبسّطهالك فوراً.`
    }];
  }

  let ov = $('#tutorOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'tutorOverlay';
    ov.className = 'tutor-overlay';
    document.body.appendChild(ov);
  }
  ov.classList.remove('hide');
  renderTutorOverlay();
}

function closeTutorOverlay() {
  const ov = $('#tutorOverlay');
  if (ov) ov.classList.add('hide');
  activeTutorCard = null;
}

function renderTutorOverlay() {
  const ov = $('#tutorOverlay');
  const c = activeTutorCard;
  if (!ov || !c) return;

  const msgs = tutorChats[c.id] || [];
  const hasRaw = !!getRawSlideForCard(c);

  ov.innerHTML = `
  <div class="tutor-shell anim-in">
    <div class="tutor-head">
      <div class="tutor-head-info">
        <div class="tutor-avatar">${IC.msg('sm')}</div>
        <div style="overflow:hidden">
          <div class="tutor-title">${esc(c.title)}</div>
          <div class="mut" style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.compObj ? 'مقارنة شاملة' : `${esc(c.lecName)} · Slide ${c.slide}`}</div>
        </div>
      </div>
      <button class="ibtn icon-only" id="btnCloseTutor" title="إغلاق">${IC.x('sm')}</button>
    </div>

    <div class="tutor-body" id="tutorBody">
      ${msgs.map(m => {
        if (m.raw) {
          return `<div class="t-msg bot"><div class="t-bubble raw-slide"><div class="t-raw-lbl">النص الأصلي للسلايد (Slide ${c.slide})</div><div class="en" style="white-space:pre-wrap;font-size:13.5px;line-height:1.65">${esc(m.text)}</div></div></div>`;
        }
        return `<div class="t-msg ${m.role === 'user' ? 'usr' : 'bot'}"><div class="t-bubble">${m.role === 'user' ? esc(m.text) : formatTutorText(m.text)}</div></div>`;
      }).join('')}
      ${tutorBusy ? `<div class="t-msg bot"><div class="t-bubble typing"><span></span><span></span><span></span></div></div>` : ''}
    </div>

    <div class="tutor-foot">
      <div class="tutor-chips">
        <button class="t-chip" data-tchip="simplify" ${tutorBusy ? 'disabled' : ''}>بسّطهالي أكتر بمثال</button>
        <button class="t-chip" data-tchip="full_slide" ${tutorBusy ? 'disabled' : ''}>اشرح السلايد كاملة</button>
        ${hasRaw ? `<button class="t-chip" data-tchip="show_raw" ${tutorBusy ? 'disabled' : ''}>اعرض نص السلايد الأصلي</button>` : ''}
      </div>
      <form class="tutor-form" id="tutorForm">
        <input id="tutorInput" type="text" placeholder="اسأل أي سؤال عن السلايد أو المعلومة..." autocomplete="off" ${tutorBusy ? 'disabled' : ''}>
        <button type="submit" class="btn sm" id="tutorSendBtn" ${tutorBusy ? 'disabled' : ''}>إرسال</button>
      </form>
    </div>
  </div>`;

  const body = $('#tutorBody');
  if (body) body.scrollTop = body.scrollHeight;

  $('#btnCloseTutor').onclick = closeTutorOverlay;

  ov.querySelectorAll('[data-tchip]').forEach(btn => {
    btn.onclick = () => handleTutorChip(btn.dataset.tchip);
  });

  $('#tutorForm').onsubmit = e => {
    e.preventDefault();
    const val = ($('#tutorInput')?.value || '').trim();
    if (!val || tutorBusy) return;
    sendTutorMessage(val);
  };
}

function handleTutorChip(type) {
  if (!activeTutorCard || tutorBusy) return;
  const c = activeTutorCard;

  if (type === 'show_raw') {
    const raw = getRawSlideForCard(c);
    tutorChats[c.id].push({ role: 'user', text: 'اعرض نص السلايد الأصلي' });
    tutorChats[c.id].push({
      role: 'assistant',
      raw: !!raw,
      text: raw || 'النص الخام غير متاح لهذه المحاضرة القديمة — أعد رفعها مرة واحدة لتفعيل عرض السلايد الأصلية.'
    });
    renderTutorOverlay();
    return;
  }

  if (type === 'simplify') {
    sendTutorMessage('اديني مثال عملي أو رقمي واضح يثبّت الفكرة دي في 4 سطور من غير تطويل.');
    return;
  }

  if (type === 'full_slide') {
    sendTutorMessage('لخّصلي السلايد دي بالتسلسل (القانون أو الفكرة ← الخطوات/المسار ← النقطة المهمة في الامتحان) باختصار واضح.');
  }
}

async function sendTutorMessage(userText) {
  const c = activeTutorCard;
  if (!c || tutorBusy) return;

  tutorChats[c.id].push({ role: 'user', text: userText });
  tutorBusy = true;
  renderTutorOverlay();

  try {
    const rawSlide = getRawSlideForCard(c);
    const contextBlock = [
      `CURRENT CARD TITLE: ${c.title}`,
      `LECTURE / SLIDE: ${c.lecName}${c.slide ? ` (Slide ${c.slide})` : ''}`,
      `CARD ENGLISH CONTENT: ${c.en}`,
      `CARD ARABIC EXPLANATION ALREADY SHOWN: ${c.ar}`,
      rawSlide ? `FULL RAW SLIDE TEXT:\n${rawSlide.slice(0, 2200)}` : ''
    ].filter(Boolean).join('\n');

    // Keep only last 6 turns for ultra-fast response & minimal token cost
    const recentHistory = tutorChats[c.id]
      .filter(m => !m.raw)
      .slice(-6)
      .map(m => ({ role: m.role, content: m.text }));

    const messages = [
      { role: 'system', content: TUTOR_SYSTEM_PROMPT + '\n\n--- STUDY CONTEXT ---\n' + contextBlock },
      ...recentHistory
    ];

    const reply = await callTutorChat(messages, 520, 20000);
    tutorChats[c.id].push({ role: 'assistant', text: reply });
  } catch (err) {
    tutorChats[c.id].push({ role: 'assistant', text: `حصلت مشكلة بسيطة في الاتصال: ${err.message || 'حاول تاني بعد لحظة'}` });
  } finally {
    tutorBusy = false;
    renderTutorOverlay();
    setTimeout(() => $('#tutorInput')?.focus(), 60);
  }
}
