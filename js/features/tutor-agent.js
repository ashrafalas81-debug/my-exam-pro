/* ==================== SMART TUTOR MULTI-TURN CHAT ENGINE ==================== */
const TUTOR_SYSTEM_PROMPT = `You are a sharp, friendly Egyptian medical & physiotherapy tutor (like ChatGPT when asked directly — clear, helpful, zero fluff).
A student is looking at a card/slide and wants quick, real understanding.

STRICT STYLE RULES:
1. NO CHATTINESS & NO FLUFF: Skip long greetings or repetitive filler. Go straight to the point in 3 to 5 crisp lines or short bullets.
2. For math/biostats/formulas/numbers: show the formula/rule, given values/steps, and a clear worked example in plain text (no markdown backticks or asterisks).
3. For anatomy/physiology pathways: show the clear sequence/chain step-by-step and what happens when disrupted.
4. Speak natural Egyptian Arabic with clean English medical/math terms (no Arabic transliteration of English terms, no clutter parentheses).
5. NEVER use **, *, #, or backticks.`;

async function callTutorChat(messages, maxTok = 750, timeoutMs = 18000) {
  const routes = getTextRouteChain();
  if (!routes.length) throw new Error('أضف مفتاح API واحد على الأقل في الإعدادات');

  let lastErr = null;
  for (let pass = 0; pass < 2; pass++) {
    const now = Date.now();
    const candidates = pass === 0
      ? routes.filter(r => !modelCooldowns[`${r.prov}:${r.model}`] || now >= modelCooldowns[`${r.prov}:${r.model}`])
      : routes;
    const runList = candidates.length ? candidates : routes;

    for (const route of runList) {
      try {
        if (route.prov === 'or') {
          return await callOpenRouterModel(route.model, messages, false, maxTok, timeoutMs);
        } else {
          // Direct Gemini multi-turn conversion
          const sysMsg = messages.find(m => m.role === 'system')?.content || '';
          const key = (cfg.gemKey || '').trim();
          if (!key) throw Object.assign(new Error('مفتاح Gemini غير موجود'), { fatal: true });
          const contents = messages
            .filter(m => m.role !== 'system')
            .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
          const url = `${GEM_BASE}/${encodeURIComponent(route.model)}:generateContent?key=${encodeURIComponent(key)}`;
          const body = {
            contents,
            generationConfig: { temperature: 0.3, maxOutputTokens: maxTok }
          };
          if (sysMsg) body.systemInstruction = { parts: [{ text: sysMsg }] };
          const res = await fetchTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          }, timeoutMs);
          if (res.status === 401 || res.status === 403) {
            modelCooldowns['gem:' + route.model] = Date.now() + 300000;
            throw new Error('مفتاح Gemini المباشر غير صالح');
          }
          if (res.status === 429 || res.status >= 500 || res.status === 404) {
            modelCooldowns['gem:' + route.model] = Date.now() + 15000;
            throw new Error('ضغط مؤقت على Gemini');
          }
          const d = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error('تعذر الاتصال بسيرفر Gemini');
          trackUsage(route.model, d.usageMetadata?.promptTokenCount || 0, d.usageMetadata?.candidatesTokenCount || 0);
          const txt = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
          if (!txt.trim()) throw new Error('رد فارغ');
          return cleanTxt(txt);
        }
      } catch (err) {
        if (err.fatal) throw err;
        lastErr = err;
      }
    }
    if (pass === 0) await sleep(300);
  }
  throw new Error(lastErr ? lastErr.message : 'تعذر الاتصال — حاول مرة أخرى');
}



// Module 7: Full-Viewport Slide-Aware Smart Tutor Agent (v42: Persistent Memory + Full Lecture Context + Voice Mic)
/* ==================== SMART TUTOR AGENT ==================== */
let tutorChats = {}; // Persisted in IndexedDB under 'tutor_chats_v42'
let activeTutorCard = null;
let tutorBusy = false;
let tutorRec = null;
let tutorRecording = false;
let tutorVoiceLang = 'ar-EG';

function getTutorChatKey(cardId) {
  return `${currentWsId || 'default'}::${cardId}`;
}

async function loadTutorChatsFromDB() {
  const saved = await DB.get('tutor_chats_v42');
  if (saved && typeof saved === 'object') tutorChats = saved;
}

function saveTutorChatsToDB() {
  // Keep storage lean: cap at 120 most recent card chats
  const keys = Object.keys(tutorChats);
  if (keys.length > 120) {
    keys.slice(0, keys.length - 120).forEach(k => delete tutorChats[k]);
  }
  DB.set('tutor_chats_v42', tutorChats);
}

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

function getLectureContextForCard(c) {
  if (!c || c.compObj || c.trickObj) return '';
  const sameLecCards = S.cards.filter(x => x.lec === c.lec);
  const curIdx = sameLecCards.findIndex(x => x.id === c.id);

  // Compact lecture outline (up to 35 titles) so Tutor can connect any part of the lecture
  const outline = sameLecCards
    .slice(0, 40)
    .map(x => `S${x.slide}: ${x.title}`)
    .join(' | ');

  // Previous & Next slide raw text (or card summary) for seamless continuity
  const prevSlideNum = c.slide > 1 ? c.slide - 1 : null;
  const nextSlideNum = c.slide ? c.slide + 1 : null;
  const prevRaw = prevSlideNum && S.rawSlides ? (S.rawSlides[`${c.lec}_${prevSlideNum}`] || '') : '';
  const nextRaw = nextSlideNum && S.rawSlides ? (S.rawSlides[`${c.lec}_${nextSlideNum}`] || '') : '';

  const prevCard = curIdx > 0 ? sameLecCards[curIdx - 1] : null;
  const nextCard = (curIdx >= 0 && curIdx + 1 < sameLecCards.length) ? sameLecCards[curIdx + 1] : null;

  const parts = [];
  if (outline) parts.push(`LECTURE OUTLINE (${c.lecName}): ${outline}`);
  if (prevRaw) parts.push(`PREVIOUS SLIDE (Slide ${prevSlideNum}): ${prevRaw.slice(0, 650)}`);
  else if (prevCard) parts.push(`PREVIOUS TOPIC (S${prevCard.slide} - ${prevCard.title}): ${prevCard.en.slice(0, 350)}`);
  if (nextRaw) parts.push(`NEXT SLIDE (Slide ${nextSlideNum}): ${nextRaw.slice(0, 650)}`);
  else if (nextCard) parts.push(`NEXT TOPIC (S${nextCard.slide} - ${nextCard.title}): ${nextCard.en.slice(0, 350)}`);

  return parts.join('\n');
}

function stopTutorVoice() {
  tutorRecording = false;
  if (tutorRec) {
    try { tutorRec.stop(); } catch {}
    tutorRec = null;
  }
  const btn = $('#btnTutorMic');
  if (btn) btn.classList.remove('recording');
}

function toggleTutorVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    showToast('التسجيل الصوتي غير مدعوم في هذا المتصفح — استخدم Chrome', 'err');
    return;
  }
  if (tutorRecording) {
    stopTutorVoice();
    return;
  }
  try {
    const rec = new SR();
    rec.lang = tutorVoiceLang;
    rec.interimResults = true;
    rec.continuous = false;
    tutorRec = rec;
    tutorRecording = true;
    const btn = $('#btnTutorMic');
    if (btn) btn.classList.add('recording');
    showToast('اتكلم دلوقتي... جاري الاستماع', 'ok');

    const inp = $('#tutorInput');
    const baseVal = (inp?.value || '').trim();

    rec.onresult = e => {
      let transcript = '';
      for (let i = 0; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      if (inp) inp.value = (baseVal ? baseVal + ' ' : '') + transcript.trim();
    };
    rec.onerror = err => {
      stopTutorVoice();
      if (err.error === 'not-allowed') showToast('يرجى السماح بصلاحية المايكروفون في المتصفح', 'err');
    };
    rec.onend = () => {
      stopTutorVoice();
      if (inp && inp.value.trim()) inp.focus();
    };
    rec.start();
  } catch {
    stopTutorVoice();
    showToast('تعذر تشغيل المايكروفون', 'err');
  }
}

function openTutorForCard(cardId, initialQuestion = '') {
  const card = S.cards.find(c => c.id === cardId) || getTrickCards(S.kb).find(c => c.id === cardId) || getCompCards(S.kb).find(c => c.id === cardId);
  if (!card) return;
  activeTutorCard = card;
  const chatKey = getTutorChatKey(card.id);

  if (!Array.isArray(tutorChats[chatKey]) || !tutorChats[chatKey].length) {
    tutorChats[chatKey] = [{
      role: 'assistant',
      text: `أهلاً بيك! أنا معاك في "${card.title}"${card.slide ? ` (Slide ${card.slide})` : ''} وشايف السلايد اللي قبلها واللي بعدها وفهرس المحاضرة.\nاكتب أو سجّل سؤالك بالمايك وهرد عليك فوراً.`
    }];
    saveTutorChatsToDB();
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

  if (initialQuestion && initialQuestion.trim()) {
    sendTutorMessage(initialQuestion.trim());
  }
}

function closeTutorOverlay() {
  stopTutorVoice();
  const ov = $('#tutorOverlay');
  if (ov) ov.classList.add('hide');
  activeTutorCard = null;
}

function renderTutorOverlay() {
  const ov = $('#tutorOverlay');
  const c = activeTutorCard;
  if (!ov || !c) return;

  const chatKey = getTutorChatKey(c.id);
  const msgs = tutorChats[chatKey] || [];
  const hasRaw = !!getRawSlideForCard(c);
  const hasSpeech = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  ov.innerHTML = `
  <div class="tutor-shell anim-in">
    <div class="tutor-head">
      <div class="tutor-head-info">
        <div class="tutor-avatar">${IC.msg('sm')}</div>
        <div style="overflow:hidden">
          <div class="tutor-title">${esc(c.title)}</div>
          <div class="mut" style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.trickObj ? 'تريكة امتحان · ذاكرة محفوظة' : (c.compObj ? 'مقارنة شاملة' : `${esc(c.lecName)} · Slide ${c.slide} · ذاكرة محفوظة`)}</div>
        </div>
      </div>
      <div class="flex" style="gap:6px;flex-shrink:0">
        <button class="ibtn" id="btnClearTutor" title="محادثة جديدة" style="height:34px;padding:0 10px;font-size:12px">${IC.refresh('sm')} <span>جديدة</span></button>
        <button class="ibtn icon-only" id="btnCloseTutor" title="إغلاق" style="height:34px;width:34px">${IC.x('sm')}</button>
      </div>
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
        <button class="t-chip" data-tchip="simplify" ${tutorBusy ? 'disabled' : ''}>بسّطهالي بمثال</button>
        <button class="t-chip" data-tchip="connect" ${tutorBusy ? 'disabled' : ''}>اربطها باللي قبلها واللي بعدها</button>
        <button class="t-chip" data-tchip="full_slide" ${tutorBusy ? 'disabled' : ''}>لخّص السلايد كاملة</button>
        ${hasRaw ? `<button class="t-chip" data-tchip="show_raw" ${tutorBusy ? 'disabled' : ''}>نص السلايد الأصلي</button>` : ''}
      </div>
      <form class="tutor-form" id="tutorForm">
        ${hasSpeech ? `<button type="button" class="ibtn icon-only mic-btn ${tutorRecording ? 'recording' : ''}" id="btnTutorMic" title="تسجيل صوتي">${IC.mic('sm')}</button>` : ''}
        <input id="tutorInput" type="text" placeholder="اكتب أو سجّل سؤالك بالمايك..." autocomplete="off" ${tutorBusy ? 'disabled' : ''}>
        <button type="submit" class="btn sm" id="tutorSendBtn" ${tutorBusy ? 'disabled' : ''}>إرسال</button>
      </form>
    </div>
  </div>`;

  const body = $('#tutorBody');
  if (body) body.scrollTop = body.scrollHeight;

  $('#btnCloseTutor').onclick = closeTutorOverlay;
  $('#btnClearTutor').onclick = () => {
    stopTutorVoice();
    tutorChats[chatKey] = [{
      role: 'assistant',
      text: `بدأنا محادثة جديدة في "${c.title}". اسألني أي حاجة محتاج تفهمها.`
    }];
    saveTutorChatsToDB();
    renderTutorOverlay();
  };

  const micBtn = $('#btnTutorMic');
  if (micBtn) micBtn.onclick = toggleTutorVoice;

  ov.querySelectorAll('[data-tchip]').forEach(btn => {
    btn.onclick = () => handleTutorChip(btn.dataset.tchip);
  });

  $('#tutorForm').onsubmit = e => {
    e.preventDefault();
    stopTutorVoice();
    const val = ($('#tutorInput')?.value || '').trim();
    if (!val || tutorBusy) return;
    sendTutorMessage(val);
  };
}

function handleTutorChip(type) {
  if (!activeTutorCard || tutorBusy) return;
  const c = activeTutorCard;
  const chatKey = getTutorChatKey(c.id);

  if (type === 'show_raw') {
    const raw = getRawSlideForCard(c);
    tutorChats[chatKey].push({ role: 'user', text: 'اعرض نص السلايد الأصلي' });
    tutorChats[chatKey].push({
      role: 'assistant',
      raw: !!raw,
      text: raw || 'النص الخام غير متاح لهذه المحاضرة القديمة — أعد رفعها مرة واحدة لتفعيل عرض السلايد الأصلية.'
    });
    saveTutorChatsToDB();
    renderTutorOverlay();
    return;
  }

  if (type === 'simplify') {
    sendTutorMessage('اديني مثال عملي أو رقمي واضح يثبّت الفكرة دي في 4 سطور من غير تطويل.');
    return;
  }

  if (type === 'connect') {
    sendTutorMessage('اربطلي المعلومة دي بالسلايد اللي قبلها والسلايد اللي بعدها عشان أفهم التسلسل في المحاضرة.');
    return;
  }

  if (type === 'full_slide') {
    sendTutorMessage('لخّصلي السلايد دي بالتسلسل (القانون أو الفكرة ← الخطوات/المسار ← النقطة المهمة في الامتحان) باختصار واضح.');
  }
}

async function sendTutorMessage(userText) {
  const c = activeTutorCard;
  if (!c || tutorBusy) return;
  const chatKey = getTutorChatKey(c.id);
  if (!Array.isArray(tutorChats[chatKey])) tutorChats[chatKey] = [];

  tutorChats[chatKey].push({ role: 'user', text: userText });
  saveTutorChatsToDB();
  tutorBusy = true;
  renderTutorOverlay();

  try {
    const rawSlide = getRawSlideForCard(c);
    const lectureCtx = getLectureContextForCard(c);
    const contextBlock = [
      `CURRENT CARD TITLE: ${c.title}`,
      `LECTURE / SLIDE: ${c.lecName}${c.slide ? ` (Slide ${c.slide})` : ''}`,
      `CARD ENGLISH CONTENT: ${c.en}`,
      `CARD ARABIC EXPLANATION ALREADY SHOWN: ${c.ar}`,
      rawSlide ? `FULL RAW SLIDE TEXT:\n${rawSlide.slice(0, 1800)}` : '',
      lectureCtx ? `\n--- SURROUNDING LECTURE CONTEXT ---\n${lectureCtx}` : ''
    ].filter(Boolean).join('\n');

    // Keep last 8 turns for continuity + lean token cost
    const recentHistory = tutorChats[chatKey]
      .filter(m => !m.raw)
      .slice(-8)
      .map(m => ({ role: m.role, content: m.text }));

    const messages = [
      { role: 'system', content: TUTOR_SYSTEM_PROMPT + '\n\n--- STUDY CONTEXT ---\n' + contextBlock },
      ...recentHistory
    ];

    const reply = await callTutorChat(messages, 560, 20000);
    tutorChats[chatKey].push({ role: 'assistant', text: reply });
    saveTutorChatsToDB();
  } catch (err) {
    tutorChats[chatKey].push({ role: 'assistant', text: `حصلت مشكلة بسيطة في الاتصال: ${err.message || 'حاول تاني بعد لحظة'}` });
  } finally {
    tutorBusy = false;
    renderTutorOverlay();
    setTimeout(() => $('#tutorInput')?.focus(), 60);
  }
}
