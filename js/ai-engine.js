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
const SYSTEM_PROMPT = `You are an expert medical & physiotherapy exam tutor helping students study cleanly and fast.

STRICT RULES FOR EVERY SLIDE:
1. DO NOT drop or skip any examinable point, sub-item, exception, or number from the slide. If a slide has 4 points, cover all 4 cleanly without merging unrelated points into vague summaries.
2. Keep "ar" concise, focused, and natural (2-3 crisp sentences max — zero fluff or long introductions). Include a brief real-body example ONLY when it clarifies a tricky concept.
3. Keep every English medical term in English letters inside "ar".
4. "key" is a short 3-6 word memory cue only when genuinely helpful; otherwise keep it crisp and direct.
5. NEVER output markdown characters (*, #, backticks).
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

/* ==================== PROMPTS ==================== */
const PROMPT_EXTRACT_CHUNK = (slides, lecName, prevContext = '', isPastExam = false) => `Extract EVERY examinable point, definition, cause/mechanism, function/example, and list from these ${isPastExam ? "PAST EXAM pages" : "slides"} of "${lecName}".
${isPastExam ? "PAST EXAM MODE: Capture the exact question concept, right answer, and concise reason." : ""}
${prevContext ? `CONTEXT:\n${prevContext}\n` : ''}
EXHAUSTIVE COVERAGE RULE:
- Do NOT skip any item or sub-point on any slide in this batch.
- Keep "ar" brief, sharp, and practical (no filler sentences).
- Keep "key" concise (3-6 words).
- Return JSON ONLY:
{
  "defs": [{"slide":int,"topic":"Topic","term":"Exact English Term","en":"Accurate English definition","ar":"شرح مختصر وواضح","key":"نقطة ربط سريعة","hi":true|false}],
  "causes": [{"slide":int,"topic":"Topic","title":"Cause / Mechanism","en":"Accurate English explanation","ar":"شرح مختصر للسبب أو الآلية","key":"نقطة ربط سريعة","hi":true|false}],
  "funcs": [{"slide":int,"topic":"Topic","title":"Function / Clinical Point","en":"Accurate English explanation","ar":"شرح مختصر للوظيفة أو التطبيق","key":"نقطة ربط سريعة","hi":true|false}],
  "lists": [{"slide":int,"topic":"Topic","title":"List / Classification Title","items":["Point 1","Point 2"],"ar":"ملخص سريع للقائمة","key":"اختصار سريع"}]
}

SLIDES:
${slides.map(s => `--- Slide ${s.n} ---\n${s.t}`).join('\n')}`;

const PROMPT_SMART_COMPS = (allSummaries) => `Create 5 to 8 DEEP topic-level comparisons across the uploaded lectures.
Keep medical terms in English inside Egyptian Arabic. Return JSON ONLY:
{
  "comps": [{
    "lec": "ALL", "slide": 1, "title": "Topic A vs Topic B", "colA": "Topic A", "colB": "Topic B",
    "rows": [{"f":"وجه المقارنة","a":"concise point for A","b":"concise point for B"}],
    "tip": "بصمجة سريعة تفرق بينهم في ثانية"
  }]
}

SYLLABUS:
${allSummaries.slice(0, 110).join('\n')}`;

const PROMPT_GEN_QS = (cardsSubset, count, qType = 'mix', isMaster = false) => `Generate ${count} high-quality English exam questions strictly from the reference cards below.
Allowed types: ${qType === 'mcq' ? 'MCQ ONLY (4 options)' : qType === 'tf' ? 'True/False ONLY' : '75% MCQ (4 options) and 25% True/False'}.
${isMaster ? 'Make this a real challenging university exam covering as many DIFFERENT cards as possible.' : 'Make questions clear and educational.'}
IMPORTANT:
- Do NOT put "A ", "B ", "C ", "D " prefixes inside the "o" array strings.
- Keep ALL English medical terms in English inside "why" and "qMeaning".

Return JSON ONLY:
{"qs":[{"cardId":"exact ID","k":"mcq"|"tf","q":"English question","o":["opt1","opt2","opt3","opt4"],"a":0,"why":"شرح مصري واضح ليه دي الصح","qMeaning":"شرح معنى السؤال بالمصري من غير حرق الإجابة"}]}

REFERENCE CARDS:
${cardsSubset.map(c => `ID:${c.id} | [${c.lecName} S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;
