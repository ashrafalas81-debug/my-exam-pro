// Module 2: Dual AI Engine (OpenRouter + Direct Gemini) & Prompts
/* ==================== FETCH + JSON REPAIR ==================== */
async function fetchTimeout(url, opts = {}, ms = 22000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  catch (e) { if (e.name === 'AbortError') throw new Error('انتهى وقت الانتظار — حاول مرة أخرى'); throw e; }
  finally { clearTimeout(id); }
}

function parseJsonSafe(raw) {
  let t = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(t); } catch {}
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch {} }
  if (s >= 0) {
    let sub = t.slice(s).replace(/,\s*$/, '');
    const stack = []; let inStr = false, escN = false;
    for (let i = 0; i < sub.length; i++) {
      const ch = sub[i];
      if (escN) { escN = false; continue; }
      if (ch === '\\') { escN = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if (ch === '}' || ch === ']') stack.pop();
      }
    }
    if (inStr) sub += '"';
    sub = sub.replace(/,\s*$/, '');
    while (stack.length) sub += stack.pop();
    try { return JSON.parse(sub); } catch {}
  }
  throw new Error('تعذر قراءة البيانات — حاول مرة أخرى');
}

/* ==================== ENGINE (EQUAL QUALITY FOR EVERY SLIDE) ==================== */
const SYSTEM_PROMPT = `You are a brilliant, friendly Egyptian medical & physiotherapy tutor (like ChatGPT at its very best) explaining a lecture to a student studying it for the VERY FIRST TIME.

TEACHING PHILOSOPHY (NON-NEGOTIABLE):
1. NEVER write robotic, dry, or literal translations of English sentences.
2. Explain EVERY concept in warm, natural, crystal-clear Egyptian Arabic so a first-time student truly understands WHAT it is, HOW/WHY it works, and can picture it easily (give a quick real-body or everyday example whenever helpful).
3. Keep ALL English medical/scientific terms cleanly in English letters inside the Arabic explanation WITHOUT wrapping them in unnecessary parentheses, and never transliterate them into Arabic letters.
4. Merge closely related sub-points on the same slide into ONE rich, coherent study note instead of splitting one idea into 4 tiny fragmented cards.
5. NEVER output markdown symbols (*, #, backticks).
6. For MCQ options: NEVER add "A)", "B)", "C)", "D)" prefixes.`;

const OR_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const GEM_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const modelCooldowns = {};

function getTextRouteChain() {
  const mode = cfg.engineMode || 'dual_auto';
  const hasOr = !!(cfg.orKey || '').trim();
  const hasGem = !!(cfg.gemKey || '').trim();

  const orRoutes = hasOr
    ? [...new Set([cfg.orPrimary, cfg.orFallback1, cfg.orFallback2, cfg.orFallback3].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'or', model: m }))
    : [];
  const gemRoutes = hasGem
    ? [...new Set([cfg.gemPrimary, cfg.gemFallback1, cfg.gemFallback2].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'gem', model: m }))
    : [];

  if (mode === 'openrouter_only') return orRoutes.length ? orRoutes : gemRoutes;
  if (mode === 'gemini_only') return gemRoutes.length ? gemRoutes : orRoutes;
  // dual_auto: Fastest OpenRouter models first (1.23s-1.43s) + Direct Gemini Paid Key as immediate parallel/failover backup
  return [...orRoutes, ...gemRoutes];
}

function getVisionRouteChain() {
  const mode = cfg.engineMode || 'dual_auto';
  const hasOr = !!(cfg.orKey || '').trim();
  const hasGem = !!(cfg.gemKey || '').trim();

  const orVis = hasOr
    ? [...new Set([cfg.orVisionPrimary, cfg.orVisionFallback1, cfg.orVisionFallback2].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'or', model: m }))
    : [];
  const gemVis = hasGem
    ? [...new Set([cfg.gemPrimary, cfg.gemFallback1].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'gem', model: m }))
    : [];

  if (mode === 'openrouter_only') return orVis.length ? orVis : gemVis;
  if (mode === 'gemini_only') return gemVis.length ? gemVis : orVis;
  return [...orVis, ...gemVis];
}

function trackUsage(model, pt, ct) {
  if (!pt && !ct) return;
  const p = MODEL_PRICING[model] || { in: 0.15, out: 0.60 };
  adminUsage.promptTokens += pt;
  adminUsage.completionTokens += ct;
  adminUsage.calls += 1;
  adminUsage.usd += (pt / 1e6) * p.in + (ct / 1e6) * p.out;
  saveAdminUsage();
}

async function callOpenRouterModel(model, messages, json, maxTok, timeoutMs = 18000) {
  const key = (cfg.orKey || '').trim();
  if (!key) throw Object.assign(new Error('يرجى مراجعة مفتاح OpenRouter'), { fatal: true });

  const body = { model, messages, temperature: 0.15, max_tokens: maxTok };
  if (json) body.response_format = { type: 'json_object' };
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + key,
    'HTTP-Referer': 'https://mia-study.app',
    'X-Title': 'My Exam Pro'
  };

  let res = await fetchTimeout(OR_ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body) }, timeoutMs);
  if (res.status === 400 && json) {
    delete body.response_format;
    res = await fetchTimeout(OR_ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body) }, timeoutMs);
  }
  if (res.status === 401 || res.status === 402) {
    modelCooldowns['or:' + model] = Date.now() + 300000;
    throw new Error('تعذر استخدام OpenRouter — جاري التحويل للمفتاح البديل');
  }
  if (res.status === 429 || res.status >= 500 || res.status === 404) {
    modelCooldowns['or:' + model] = Date.now() + (res.status === 404 ? 120000 : 12000);
    throw new Error('ضغط مؤقت على السيرفر');
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('تعذر الاتصال بالسيرفر');
  trackUsage(model, d.usage?.prompt_tokens || 0, d.usage?.completion_tokens || 0);
  const txt = d.choices?.[0]?.message?.content || '';
  if (!txt.trim()) throw new Error('بيانات غير مكتملة');
  return json ? parseJsonSafe(txt) : cleanTxt(txt);
}

async function callDirectGeminiModel(model, sysText, userParts, json, maxTok, timeoutMs = 18000) {
  const key = (cfg.gemKey || '').trim();
  if (!key) throw Object.assign(new Error('يرجى مراجعة مفتاح Gemini المباشر'), { fatal: true });

  const url = `${GEM_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const body = {
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: maxTok
    }
  };
  if (sysText) body.systemInstruction = { parts: [{ text: sysText }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';

  const res = await fetchTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, timeoutMs);

  if (res.status === 401 || res.status === 403) {
    modelCooldowns['gem:' + model] = Date.now() + 300000;
    throw new Error('مفتاح Gemini المباشر غير صالح — جاري التحويل');
  }
  if (res.status === 429 || res.status >= 500 || res.status === 404) {
    modelCooldowns['gem:' + model] = Date.now() + (res.status === 404 ? 120000 : 12000);
    throw new Error('ضغط مؤقت على Gemini المباشر');
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('تعذر الاتصال بسيرفر Gemini');
  trackUsage(model, d.usageMetadata?.promptTokenCount || 0, d.usageMetadata?.candidatesTokenCount || 0);
  const txt = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if (!txt.trim()) throw new Error('بيانات غير مكتملة');
  return json ? parseJsonSafe(txt) : cleanTxt(txt);
}

async function callRoute(route, sysText, promptText, json, maxTok, timeoutMs) {
  if (route.prov === 'or') {
    const messages = [
      { role: 'system', content: sysText },
      { role: 'user', content: promptText }
    ];
    return await callOpenRouterModel(route.model, messages, json, maxTok, timeoutMs);
  }
  return await callDirectGeminiModel(route.model, sysText, [{ text: promptText }], json, maxTok, timeoutMs);
}

async function callAI(prompt, json = true, maxTok = 3800, onWait = null, timeoutMs = 18000) {
  const routes = getTextRouteChain();
  if (!routes.length) throw new Error('أضف مفتاح API واحد على الأقل في الإعدادات');
  const sysText = SYSTEM_PROMPT + (json ? '\nReturn strictly valid JSON only.' : '');

  let lastErr = null;
  for (let pass = 0; pass < 2; pass++) {
    const now = Date.now();
    const candidates = pass === 0
      ? routes.filter(r => !modelCooldowns[`${r.prov}:${r.model}`] || now >= modelCooldowns[`${r.prov}:${r.model}`])
      : routes;
    const runList = candidates.length ? candidates : routes;
    for (let i = 0; i < runList.length; i++) {
      const route = runList[i];
      try {
        return await callRoute(route, sysText, prompt, json, maxTok, timeoutMs);
      } catch (err) {
        if (err.fatal) throw err;
        lastErr = err;
        if (i + 1 < runList.length && onWait) onWait('جاري تسريع التجهيز...');
      }
    }
    if (pass === 0) await sleep(350);
  }
  throw new Error(lastErr ? lastErr.message : 'تعذر الاتصال — حاول مرة أخرى');
}

async function ocrSlideSmart(b64, slideNum, lecName) {
  const routes = getVisionRouteChain();
  const promptTxt = `Extract ALL examinable text, diagram labels, tables, and anatomical terms from Slide ${slideNum} of "${lecName}". Plain English only. If blank/logo, reply "NONE".`;
  for (const route of routes) {
    if (modelCooldowns[`${route.prov}:${route.model}`] && Date.now() < modelCooldowns[`${route.prov}:${route.model}`]) continue;
    try {
      let txt = '';
      if (route.prov === 'or') {
        const messages = [{
          role: 'user',
          content: [
            { type: 'text', text: promptTxt },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }
          ]
        }];
        txt = await callOpenRouterModel(route.model, messages, false, 900, 18000);
      } else {
        txt = await callDirectGeminiModel(route.model, '', [
          { text: promptTxt },
          { inlineData: { mimeType: 'image/jpeg', data: b64 } }
        ], false, 900, 18000);
      }
      return txt === 'NONE' ? '' : txt;
    } catch (err) { if (err.fatal) continue; }
  }
  return '';
}


/* ==================== SMART TUTOR MULTI-TURN CHAT ENGINE ==================== */
const TUTOR_SYSTEM_PROMPT = `You are a brilliant, friendly Egyptian medical & physiotherapy tutor (matching ChatGPT's exact warmth, clarity, and intelligence).
A student is currently studying a specific slide/card and clicked "Ask / Simplify" to talk to you.

STYLE & BALANCE RULES (CRITICAL):
1. NEITHER rambly NOR overly brief: Give a clear, complete, well-paced explanation (typically 3 to 6 short lines or clean bullet points) that actually makes the student say "آه فهمت!".
2. Speak in natural, smooth Egyptian Arabic — friendly and respectful like a favorite professor or smart senior colleague.
3. Keep English medical/scientific terms cleanly in English letters inside the Arabic sentences (NO awkward parentheses around every term, NO Arabic transliteration of English terms).
4. Include 1 quick, relatable real-body or everyday example whenever it helps the concept click.
5. Stay grounded in the provided slide & card context, and connect smoothly to broader medical understanding if the student asks a follow-up question.
6. NEVER use markdown symbols like **, *, #, or backticks. Use simple line breaks and "• " for bullet points.`;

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

/* ==================== PROMPTS ==================== */
const PROMPT_EXTRACT_CHUNK = (slides, lecName, prevContext = '', isPastExam = false) => `Convert these ${isPastExam ? "PAST EXAM pages" : "lecture slides"} of "${lecName}" into sequential, first-time-friendly study notes in STRICT SLIDE ORDER.
${isPastExam ? "PAST EXAM MODE: For each question, capture the core concept, exact right answer, and clear Egyptian Arabic explanation of WHY it is right." : ""}
${prevContext ? `PREVIOUS SLIDE CONTEXT (for continuity only):\n${prevContext}\n` : ''}
CRITICAL RULES:
- Follow the EXACT slide order from first slide to last slide in this batch.
- Create 1 to 2 rich, complete notes per slide (combine tightly related bullets on the same topic into ONE clear note instead of fragmenting them into 5 tiny cards, while NEVER skipping any examinable fact, number, or exception).
- "topic": The parent heading/section name so the student always knows where this concept belongs.
- "cat": Choose the best category: "def" (definition/concept), "cause" (cause/mechanism/pathology), "func" (function/clinical application), or "list" (classification/steps/numbers).
- "en": The clean, accurate English statement from the slide. If it's a multi-point list/steps, put the items in "items" array as well.
- "ar": A genuinely helpful, natural Egyptian Arabic explanation (like ChatGPT teaching a student for the first time — explain the idea smoothly, clarify tricky words, and add a quick real-life or body example when helpful).
- Return JSON ONLY:
{
  "notes": [
    {
      "slide": 1,
      "topic": "Parent Heading",
      "cat": "def"|"cause"|"func"|"list",
      "title": "Clear English Concept Title",
      "en": "Clean standalone English statement",
      "items": ["Optional bullet 1", "Optional bullet 2"],
      "ar": "شرح مصري سلس وواضح كأنك بتشرح لطالب أول مرة يفتح المادة + مثال بسيط لو محتاج",
      "hi": true|false
    }
  ]
}

SLIDES:
${slides.map(s => `--- Slide ${s.n} ---\n${s.t}`).join('\n')}`;

const PROMPT_SMART_COMPS = (allSummaries) => `Create 3 to 6 HIGH-VALUE comparisons between major concepts in the uploaded lecture(s).
CRITICAL RULES:
- "purpose": Write 1-2 clear Egyptian Arabic sentences explaining WHY we compare these two topics and what the student should notice.
- Every cell in "rows" MUST include the English medical point PLUS a short clear Egyptian Arabic explanation in parentheses so the student understands every row without translating!
- "tip": A clear Egyptian Arabic takeaway to distinguish them easily in exams.
- Return JSON ONLY:
{
  "comps": [{
    "lec": "COMP", "slide": 9999, "title": "Topic A vs Topic B", "colA": "Topic A", "colB": "Topic B",
    "purpose": "ليه بنقارن بينهم وإيه الفرق الجوهري بالمصري",
    "rows": [{"f":"وجه المقارنة","a":"English point (شرح عربي سريع)","b":"English point (شرح عربي سريع)"}],
    "tip": "الفرق السريع اللي يثبّت المقارنة في الامتحان"
  }]
}

SYLLABUS:
${allSummaries.slice(0, 110).join('\n')}`;

const PROMPT_GEN_QS = (cardsSubset, count, qType = 'mix', isMaster = false) => `Generate ${count} high-quality English medical exam questions strictly from the reference notes below.
Allowed types: ${qType === 'mcq' ? 'MCQ ONLY (4 options)' : qType === 'tf' ? 'True/False ONLY' : '75% MCQ (4 options) and 25% True/False'}.
${isMaster ? 'Make this a realistic, challenging university exam covering as many DIFFERENT notes as possible.' : 'Test real understanding and clinical/conceptual reasoning, NOT naive copy-paste matching.'}

STRICT ANTI-GUESSING RULES (CRITICAL):
- OPTION LENGTH PARITY: All 4 MCQ options MUST be roughly the SAME length and same grammatical structure! NEVER make the correct answer noticeably longer or more detailed than the 3 distractors.
- Distractors MUST be medically plausible concepts from the same domain (no silly or obviously fake options).
- Do NOT put "A)", "B)", "C)", "D)" prefixes inside the "o" array.
- Keep ALL English medical terms in English inside "why" and "qMeaning".

Return JSON ONLY:
{"qs":[{"cardId":"exact ID","k":"mcq"|"tf","q":"English question","o":["opt1","opt2","opt3","opt4"],"a":0,"why":"شرح مصري واضح ليه الإجابة دي صح والباقي غلط","qMeaning":"شرح معنى السؤال بالمصري من غير حرق الإجابة"}]}

REFERENCE NOTES:
${cardsSubset.map(c => `ID:${c.id} | [${c.lecName} S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;
