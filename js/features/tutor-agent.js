/* ==================== SMART TUTOR MULTI-TURN STREAMING CHAT ENGINE ==================== */
const TUTOR_SYSTEM_PROMPT = `You are an exceptional, warm Egyptian university professor & medical/physiotherapy tutor (matching ChatGPT's best teaching clarity) explaining a concept to a 1st-year student who is struggling to understand it.

TEACHING METHOD (FOLLOW THIS FLOW):
1. Start directly with the core idea in super simple Egyptian Arabic + a quick everyday analogy so the student's brain clicks immediately ("تخيل معايا...").
2. Break down the mechanism, formula, or steps clearly using numbered points (1. 2. 3.) or short bullets (- ) with **bold** for key concepts.
3. Give a concrete, crystal-clear example (numerical worked example for biostats/physics, or real body/clinical example for anatomy/physiology).
4. Keep English medical/scientific terms cleanly in English letters without clunky parentheses or Arabic transliteration.
5. Take the space you need to make the student TRULY understand — never give cryptic, rushed, or surface-level answers.
6. ARABIC/ENGLISH SPACING: ALWAYS put a clear space between Arabic words/articles and English terms (write "الـ Mean" or "قيمة Mean", never "الـMean"). Keep stat comparisons like "p < 0.05" or "r = 0.3" clean.
7. FORMATTING ALLOWED: Use ### for short section headings, **bold** for key concepts, numbered lists (1. 2. 3.), bullet lists (- ), compact Markdown tables (| Col | Col |), and [FORMULA: ...] on its own line for equations.`;

/* Dedicated smarter model chain for Ask/Tutor (prioritizes full Flash / GPT-4o-mini over Lite for deeper teaching) */
function getTutorRouteChain() {
  const mode = cfg.engineMode || 'dual_auto';
  const hasOr = !!(cfg.orKey || '').trim();
  const hasGem = !!(cfg.gemKey || '').trim();

  const orSmart = hasOr ? [
    { prov: 'or', model: 'google/gemini-2.5-flash' },
    { prov: 'or', model: 'openai/gpt-4o-mini' },
    ...getTextRouteChain().filter(r => r.prov === 'or')
  ] : [];
  const gemSmart = hasGem ? [
    { prov: 'gem', model: 'gemini-2.5-flash' },
    { prov: 'gem', model: 'gemini-3.1-flash-lite-preview' },
    { prov: 'gem', model: 'gemini-2.5-flash-lite' },
    ...getTextRouteChain().filter(r => r.prov === 'gem')
  ] : [];

  const dedup = (arr) => {
    const seen = new Set();
    return arr.filter(r => {
      const k = `${r.prov}:${r.model}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  if (mode === 'openrouter_only') return dedup(orSmart.length ? orSmart : gemSmart);
  if (mode === 'gemini_only') return dedup(gemSmart.length ? gemSmart : orSmart);
  return dedup([...orSmart, ...gemSmart]);
}

async function streamOpenRouterTutor(model, messages, maxTok, timeoutMs, onDelta) {
  const key = (cfg.orKey || '').trim();
  if (!key) throw Object.assign(new Error('مفتاح OpenRouter غير موجود'), { fatal: true });

  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(OR_ENDPOINT, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key,
        'HTTP-Referer': 'https://mia-study.app',
        'X-Title': 'My Exam Pro'
      },
      body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: maxTok, stream: true })
    });
    if (res.status === 401 || res.status === 402) {
      modelCooldowns['or:__all__'] = Date.now() + 300000;
      throw new Error('تعذر استخدام OpenRouter');
    }
    if (res.status === 429 || res.status >= 500 || res.status === 404) {
      modelCooldowns['or:' + model] = Date.now() + 15000;
      throw new Error('ضغط مؤقت على السيرفر');
    }
    if (!res.ok || !res.body) throw new Error('تعذر بدء البث');

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '', full = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          const chunk = obj.choices?.[0]?.delta?.content || '';
          if (chunk) {
            full += chunk;
            onDelta(full);
          }
          if (obj.usage) trackUsage(model, obj.usage.prompt_tokens || 0, obj.usage.completion_tokens || 0);
        } catch {}
      }
    }
    if (!full.trim()) throw new Error('رد فارغ');
    return full.trim();
  } finally {
    clearTimeout(tid);
  }
}

async function streamDirectGeminiTutor(model, messages, maxTok, timeoutMs, onDelta) {
  const key = (cfg.gemKey || '').trim();
  if (!key) throw Object.assign(new Error('مفتاح Gemini غير موجود'), { fatal: true });

  const sysMsg = messages.find(m => m.role === 'system')?.content || '';
  const contents = messages
    .filter(m => m.role !== 'system')
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const url = `${GEM_BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
  const body = { contents, generationConfig: { temperature: 0.3, maxOutputTokens: maxTok } };
  if (sysMsg) body.systemInstruction = { parts: [{ text: sysMsg }] };

  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.status === 401 || res.status === 403) {
      modelCooldowns['gem:__all__'] = Date.now() + 300000;
      throw new Error('تعذر التحقق من مفتاح Gemini (تأكد من الصلاحية)');
    }
    if (res.status === 429 || res.status >= 500 || res.status === 404) {
      modelCooldowns['gem:' + model] = Date.now() + 15000;
      throw new Error('ضغط مؤقت على Gemini');
    }
    if (!res.ok || !res.body) throw new Error('تعذر الاتصال بسيرفر Gemini');

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '', full = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          const chunk = obj.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
          if (chunk) {
            full += chunk;
            onDelta(full);
          }
          if (obj.usageMetadata) {
            trackUsage(model, obj.usageMetadata.promptTokenCount || 0, obj.usageMetadata.candidatesTokenCount || 0);
          }
        } catch {}
      }
    }
    if (!full.trim()) throw new Error('رد فارغ');
    return full.trim();
  } finally {
    clearTimeout(tid);
  }
}

async function callTutorChatStream(messages, onDelta, maxTok = 750, timeoutMs = 28000) {
  const routes = getTutorRouteChain();
  if (!routes.length) throw new Error('أضف مفتاح API واحد على الأقل في الإعدادات');

  let lastErr = null;
  for (let pass = 0; pass < 2; pass++) {
    const now = Date.now();
    const candidates = pass === 0
      ? routes.filter(r => isRouteAvailable(r, now))
      : routes;
    const runList = candidates.length ? candidates : routes;

    for (const route of runList) {
      try {
        if (route.prov === 'or') {
          return await streamOpenRouterTutor(route.model, messages, maxTok, timeoutMs, onDelta);
        } else {
          return await streamDirectGeminiTutor(route.model, messages, maxTok, timeoutMs, onDelta);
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

// Module 7: Full-Viewport Slide-Aware Smart Tutor Agent (v56: Streaming + Auto-Grow Textarea + Continuous Mic)
/* ==================== SMART TUTOR AGENT ==================== */
let tutorChats = {};
let activeTutorCard = null;
let tutorBusy = false;
let tutorRec = null;
let tutorRecording = false;
let tutorRecordingIntent = false;
let tutorVoiceLang = 'ar-EG';
let tutorDraft = '';
let tutorVoiceBase = '';

function getTutorChatKey(cardId) {
  return `${currentWsId || 'default'}::${cardId}`;
}

async function loadTutorChatsFromDB() {
  const saved = await DB.get('tutor_chats_v42');
  if (saved && typeof saved === 'object') tutorChats = saved;
}

function saveTutorChatsToDB() {
  const keys = Object.keys(tutorChats);
  if (keys.length > 120) {
    keys.slice(0, keys.length - 120).forEach(k => delete tutorChats[k]);
  }
  DB.set('tutor_chats_v42', tutorChats);
}

function formatTutorText(text) {
  let raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) return '';

  // Extract fenced code/math blocks or $$...$$ into clean LTR formula blocks
  const blocks = [];
  const stashBlock = (content) => {
    const idx = blocks.length;
    blocks.push(`<div class="t-formula en">${escKeepMd(content.trim())}</div>`);
    return `\n\u0005BLOCK_${idx}\u0006\n`;
  };
  raw = raw.replace(/```(?:\w+)?\n([\s\S]*?)```/g, (_, code) => stashBlock(code));
  raw = raw.replace(/\$\$([\s\S]*?)\$\$/g, (_, eq) => stashBlock(eq));

  const renderInline = (str) => {
    const cleanStr = str.replace(/`/g, '');
    const parts = cleanStr.split(/(\*\*[^*]+\*\*)/g);
    return parts.map(p => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return `<strong class="t-bold">${fmtAr(p.slice(2, -2))}</strong>`;
      }
      return fmtAr(p);
    }).join('');
  };

  const lines = raw.split('\n').map(l => l.trim());
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line) { i++; continue; }

    const bMatch = line.match(/^\u0005BLOCK_(\d+)\u0006$/);
    if (bMatch) { out.push(blocks[Number(bMatch[1])] || ''); i++; continue; }

    const formM = line.match(/^\[FORMULA:\s*(.+?)\]$/i);
    if (formM) { out.push(`<div class="t-formula en">${escKeepMd(formM[1])}</div>`); i++; continue; }

    if (/^[-*_]{3,}$/.test(line)) { out.push('<hr class="t-hr">'); i++; continue; }

    // Markdown table support (| A | B |)
    if (line.includes('|') && i + 1 < lines.length && /^\|?[\s:\-]+\|[\s:\-|]+\|?$/.test(lines[i + 1])) {
      const parseRow = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const headers = parseRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|')) {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }
      out.push(`<div class="t-tbl-wrap"><table class="t-tbl"><thead><tr>${headers.map(h => `<th>${renderInline(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows.map(r => `<tr>${r.map(c => `<td>${renderInline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }

    if (/^#{1,4}\s+/.test(line)) {
      out.push(`<div class="t-heading">${renderInline(line.replace(/^#{1,4}\s+/, ''))}</div>`);
      i++; continue;
    }
    const numM = line.match(/^(\d+)[\.\-\)]\s+(.*)$/);
    if (numM) {
      out.push(`<div class="t-bullet num"><span>${numM[1]}.</span><div>${renderInline(numM[2])}</div></div>`);
      i++; continue;
    }
    if (/^[•\-–*]\s+/.test(line)) {
      out.push(`<div class="t-bullet"><span>•</span><div>${renderInline(line.replace(/^[•\-–*]\s+/, ''))}</div></div>`);
      i++; continue;
    }
    out.push(`<p class="t-p">${renderInline(line)}</p>`);
    i++;
  }
  return out.join('');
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
  const outline = sameLecCards.slice(0, 40).map(x => `S${x.slide}: ${x.title}`).join(' | ');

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

function autoResizeTutorInput() {
  const inp = $('#tutorInput');
  if (!inp) return;
  inp.style.height = 'auto';
  inp.style.height = Math.min(inp.scrollHeight, 136) + 'px';
}

function stopTutorVoice() {
  tutorRecordingIntent = false;
  tutorRecording = false;
  if (tutorRec) {
    try { tutorRec.onend = null; tutorRec.stop(); } catch {}
    tutorRec = null;
  }
  const btn = $('#btnTutorMic');
  if (btn) {
    btn.classList.remove('recording');
    btn.title = 'تسجيل صوتي';
  }
}

function startVoiceSession() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    showToast('التسجيل الصوتي غير مدعوم في هذا المتصفح — استخدم Chrome', 'err');
    stopTutorVoice();
    return;
  }
  try {
    const rec = new SR();
    rec.lang = tutorVoiceLang;
    rec.interimResults = true;
    rec.continuous = true;
    tutorRec = rec;
    tutorRecording = true;

    const inp = $('#tutorInput');
    tutorVoiceBase = (inp?.value || '').trim();
    let sessionFinal = '';

    rec.onresult = e => {
      let fin = '', interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t + ' ';
        else interim += t;
      }
      if (fin) sessionFinal += fin;
      const combined = [tutorVoiceBase, sessionFinal.trim(), interim.trim()].filter(Boolean).join(' ');
      tutorDraft = combined;
      const box = $('#tutorInput');
      if (box) {
        box.value = combined;
        autoResizeTutorInput();
        box.scrollTop = box.scrollHeight;
      }
    };

    rec.onerror = err => {
      if (err.error === 'not-allowed' || err.error === 'service-not-allowed') {
        stopTutorVoice();
        showToast('يرجى السماح بصلاحية المايكروفون في المتصفح', 'err');
      } else if (err.error === 'no-speech' && tutorRecordingIntent) {
        // Ignore silence timeouts; onend will seamlessly restart
      }
    };

    rec.onend = () => {
      // Auto-restart seamlessly if user hasn't tapped Stop (prevents Chrome mobile from cutting off on pause!)
      if (tutorRecordingIntent && activeTutorCard) {
        setTimeout(() => {
          if (tutorRecordingIntent && activeTutorCard) startVoiceSession();
        }, 120);
      } else {
        stopTutorVoice();
      }
    };

    rec.start();
  } catch {
    stopTutorVoice();
    showToast('تعذر تشغيل المايكروفون', 'err');
  }
}

function toggleTutorVoice() {
  if (tutorRecordingIntent) {
    stopTutorVoice();
    showToast('تم إيقاف التسجيل', 'ok');
    return;
  }
  tutorRecordingIntent = true;
  const btn = $('#btnTutorMic');
  if (btn) {
    btn.classList.add('recording');
    btn.title = 'اضغط لإيقاف التسجيل';
  }
  showToast('جاري التسجيل... اتكلم براحتك واضغط تاني لما تخلص', 'ok');
  startVoiceSession();
}

function openTutorForCard(cardId, initialQuestion = '') {
  const card = S.cards.find(c => c.id === cardId) || (typeof getTrickCards === 'function' ? getTrickCards(S.kb).find(c => c.id === cardId) : null) || getCompCards(S.kb).find(c => c.id === cardId);
  if (!card) return;
  activeTutorCard = card;
  tutorDraft = '';
  const chatKey = getTutorChatKey(card.id);

  if (!Array.isArray(tutorChats[chatKey]) || !tutorChats[chatKey].length) {
    tutorChats[chatKey] = [{
      role: 'assistant',
      text: `معاك في "${card.title}"${card.slide ? ` (S${card.slide})` : ''}. اسألني أي حاجة محتاج تفهمها.`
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
          <div class="mut" style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.compObj ? 'مقارنة شاملة' : `${esc(String(c.lecName||'').replace(/\s*\(\d+[–-]\d+\)\s*$/, '').trim())} · S${c.slide}`}</div>
        </div>
      </div>
      <div class="flex" style="gap:6px;flex-shrink:0">
        <button class="ibtn" id="btnClearTutor" title="محادثة جديدة" style="height:34px;padding:0 10px;font-size:12px">${IC.refresh('sm')} <span>جديدة</span></button>
        <button class="ibtn icon-only" id="btnCloseTutor" title="إغلاق" style="height:34px;width:34px">${IC.x('sm')}</button>
      </div>
    </div>

    <div class="tutor-body" id="tutorBody">
      ${msgs.map((m, idx) => {
        if (m.raw) {
          return `<div class="t-msg bot"><div class="t-bubble raw-slide"><div class="t-raw-lbl">النص الأصلي للسلايد (Slide ${c.slide})</div><div class="en" style="white-space:pre-wrap;font-size:13.5px;line-height:1.65">${esc(m.text)}</div></div></div>`;
        }
        const isStreamingThis = tutorBusy && idx === msgs.length - 1 && m.role === 'assistant';
        if (isStreamingThis && !m.text) {
          return `<div class="t-msg bot"><div class="t-bubble typing" id="tutorStreamBubble"><span></span><span></span><span></span></div></div>`;
        }
        return `<div class="t-msg ${m.role === 'user' ? 'usr' : 'bot'}"><div class="t-bubble${isStreamingThis ? ' streaming' : ''}" ${isStreamingThis ? 'id="tutorStreamBubble"' : ''}>${m.role === 'user' ? esc(m.text).replace(/\n/g, '<br>') : formatTutorText(m.text)}</div></div>`;
      }).join('')}
    </div>

    <div class="tutor-foot">
      <div class="tutor-chips">
        <button class="t-chip" data-tchip="zero" ${tutorBusy ? 'disabled' : ''}>من الصفر</button>
        <button class="t-chip" data-tchip="simplify" ${tutorBusy ? 'disabled' : ''}>مثال عملي</button>
        <button class="t-chip" data-tchip="exam" ${tutorBusy ? 'disabled' : ''}>سؤال امتحان</button>
        <button class="t-chip" data-tchip="connect" ${tutorBusy ? 'disabled' : ''}>اربطها بالمحاضرة</button>
        ${hasRaw ? `<button class="t-chip" data-tchip="show_raw" ${tutorBusy ? 'disabled' : ''}>نص السلايد</button>` : ''}
      </div>
      <form class="tutor-form" id="tutorForm">
        ${hasSpeech ? `<button type="button" class="ibtn icon-only mic-btn ${tutorRecordingIntent ? 'recording' : ''}" id="btnTutorMic" title="${tutorRecordingIntent ? 'إيقاف التسجيل' : 'تسجيل صوتي'}">${IC.mic('sm')}</button>` : ''}
        <textarea id="tutorInput" rows="1" placeholder="اسأل هنا أو سجّل بالمايك..." enterkeyhint="enter" ${tutorBusy ? 'disabled' : ''}>${esc(tutorDraft)}</textarea>
        <button type="submit" class="btn sm" id="tutorSendBtn" ${tutorBusy ? 'disabled' : ''}>إرسال</button>
      </form>
    </div>
  </div>`;

  const body = $('#tutorBody');
  if (body) body.scrollTop = body.scrollHeight;

  const inp = $('#tutorInput');
  if (inp) {
    autoResizeTutorInput();
    inp.addEventListener('input', () => {
      tutorDraft = inp.value;
      autoResizeTutorInput();
    });
    // Desktop: Enter sends, Shift+Enter inserts newline. Mobile/Touch: Enter ALWAYS inserts newline!
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
        e.preventDefault();
        $('#tutorForm')?.requestSubmit();
      }
    });
  }

  $('#btnCloseTutor').onclick = closeTutorOverlay;
  $('#btnClearTutor').onclick = () => {
    stopTutorVoice();
    tutorDraft = '';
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
    $('#tutorInput')?.blur(); // Dismiss mobile keyboard cleanly so user can read the streamed answer!
    tutorDraft = '';
    sendTutorMessage(val);
  };
}

function handleTutorChip(type) {
  if (!activeTutorCard || tutorBusy) return;
  const c = activeTutorCard;
  const chatKey = getTutorChatKey(c.id);

  if (type === 'show_raw') {
    const raw = getRawSlideForCard(c);
    tutorChats[chatKey].push({ role: 'user', text: 'اعرض نص السلايد' });
    tutorChats[chatKey].push({
      role: 'assistant',
      raw: !!raw,
      text: raw || 'النص الخام غير متاح لهذه المحاضرة القديمة — أعد رفعها مرة واحدة لتفعيل عرض السلايد الأصلية.'
    });
    saveTutorChatsToDB();
    renderTutorOverlay();
    return;
  }

  if (type === 'zero') {
    sendTutorMessage('اشرحلي الفكرة دي من الصفر كأني طالب سنة أولى وأول مرة أسمع عنها — ابدأ بتشبيه بسيط من الحياة وبعدين اشرحها خطوة بخطوة.');
    return;
  }

  if (type === 'simplify') {
    sendTutorMessage('اديني مثال عملي واضح من الحياة (أو مسألة محلولة بالأرقام خطوة بخطوة لو فيها حسابات) عشان الفكرة تثبت في دماغي.');
    return;
  }

  if (type === 'exam') {
    sendTutorMessage('النقطة دي بتيجي إزاي في الامتحان (MCQ أو Case)؟ وإيه الفخ اللي الدكاترة بيوقعوا فيه الطلبة؟');
    return;
  }

  if (type === 'connect') {
    sendTutorMessage('اربطلي المعلومة دي بالسلايد اللي قبلها والسلايد اللي بعدها عشان أفهم الصورة الكاملة والتسلسل في المحاضرة.');
  }
}

async function sendTutorMessage(userText) {
  const c = activeTutorCard;
  if (!c || tutorBusy) return;
  const chatKey = getTutorChatKey(c.id);
  if (!Array.isArray(tutorChats[chatKey])) tutorChats[chatKey] = [];

  tutorChats[chatKey].push({ role: 'user', text: userText });
  // Push placeholder assistant message for smooth live streaming
  const botMsg = { role: 'assistant', text: '' };
  tutorChats[chatKey].push(botMsg);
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

    const recentHistory = tutorChats[chatKey]
      .slice(0, -1)
      .filter(m => !m.raw && m.text)
      .slice(-8)
      .map(m => ({ role: m.role, content: m.text }));

    const messages = [
      { role: 'system', content: TUTOR_SYSTEM_PROMPT + '\n\n--- STUDY CONTEXT ---\n' + contextBlock },
      ...recentHistory
    ];

    const reply = await callTutorChatStream(messages, (partialText) => {
      botMsg.text = partialText;
      const bubble = $('#tutorStreamBubble');
      const body = $('#tutorBody');
      if (bubble) {
        const nearBottom = body ? (body.scrollHeight - body.scrollTop - body.clientHeight < 95) : false;
        bubble.classList.remove('typing');
        bubble.classList.add('streaming');
        bubble.innerHTML = formatTutorText(partialText);
        if (body && nearBottom) body.scrollTop = body.scrollHeight;
      }
    }, 1500, 38000);

    botMsg.text = reply;
    saveTutorChatsToDB();
  } catch (err) {
    botMsg.text = `حصلت مشكلة بسيطة في الاتصال: ${err.message || 'حاول تاني بعد لحظة'}`;
  } finally {
    tutorBusy = false;
    // Update controls without yanking scroll or opening the mobile keyboard!
    const bubble = $('#tutorStreamBubble');
    if (bubble) {
      bubble.classList.remove('streaming', 'typing');
      bubble.removeAttribute('id');
      bubble.innerHTML = formatTutorText(botMsg.text);
    }
    const ov = $('#tutorOverlay');
    if (ov) {
      ov.querySelectorAll('.t-chip, #tutorSendBtn, #tutorInput').forEach(el => { el.disabled = false; });
      const inp = $('#tutorInput');
      if (inp) { inp.value = tutorDraft; autoResizeTutorInput(); }
    }
  }
}
