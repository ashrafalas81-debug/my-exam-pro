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
  if (!routes.length) throw new Error('لا يوجد مفتاح API مفعل لقراءة الصور');
  const promptTxt = `Extract ALL examinable text, diagram labels, and anatomical terms from Slide ${slideNum} of "${lecName}". If there is any table, format it as rows with cells separated by " | " (one row per line) instead of prose. Plain English only. If blank or decorative logo only, reply "NONE".`;
  let lastErr = null;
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
    } catch (err) {
      lastErr = err;
      if (err.fatal) continue;
    }
  }
  throw new Error(lastErr ? lastErr.message : 'تعذر قراءة الصورة');
}

async function checkAnswerNotVisible(figCropB64, questionText, correctAnswerText) {
  const routes = getVisionRouteChain();
  if (!routes.length || !figCropB64) return false;
  const promptTxt = `Look at this diagram crop. Question: "${questionText}". Correct answer: "${correctAnswerText}". Is the correct answer written, labeled, or directly readable in the image? Reply ONLY "YES" or "NO".`;
  for (const route of routes) {
    if (modelCooldowns[`${route.prov}:${route.model}`] && Date.now() < modelCooldowns[`${route.prov}:${route.model}`]) continue;
    try {
      const txt = route.prov === 'or'
        ? await callOpenRouterModel(route.model, [{ role: 'user', content: [{ type: 'text', text: promptTxt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + figCropB64 } }] }], false, 10, 12000)
        : await callDirectGeminiModel(route.model, '', [{ text: promptTxt }, { inlineData: { mimeType: 'image/jpeg', data: figCropB64 } }], false, 10, 12000);
      return /^no\b/i.test(String(txt || '').trim());
    } catch (err) { if (err.fatal) continue; }
  }
  return false;
}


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

/* ==================== PROMPTS ==================== */

/* ==================== TECHNICAL / MATH / PATHWAY DETECTOR ==================== */
function detectTechnicalSlide(slideObj) {
  const txt = String(slideObj?.t || '');
  if (!txt) return false;
  let score = 0;
  if (/(?:=|≈|≠|≤|≥|mean|median|mode|variance|std|standard deviation|p-?value|confidence interval|chi-?square|ANOVA|correlation|probability|odds ratio|risk ratio|sensitivity|specificity)/i.test(txt)) score += 2;
  if (/(?:pathway|cascade|mechanism|innervat|origin|insertion|action potential|depolariz|repolariz|feedback|reflex|filtration|reabsorption|secretion|stroke volume|cardiac output)/i.test(txt)) score += 2;
  if (/(?:\[Diagram\]:|\[Notes\]:|step\s*\d|formula|equation|sample|calculate|given|solution)/i.test(txt)) score += 1;
  const numMatches = txt.match(/\d+(?:\.\d+)?%?/g) || [];
  if (numMatches.length >= 3) score += 1;
  return score >= 2;
}

const PROMPT_EXTRACT_CHUNK = (slides, lecName, prevContext = '', isPastExam = false, pace = 'normal') => `Convert these ${isPastExam ? "PAST EXAM pages" : "lecture slides"} of "${lecName}" into clear, sequential study notes in STRICT SLIDE ORDER.
${isPastExam ? "PAST EXAM MODE: Capture the exact question concept, right answer, and clear Egyptian Arabic explanation of why it is right." : ""}
${pace === 'crunch' ? "EXAM CRUNCH MODE (NIGHT BEFORE EXAM): Be extra sharp and focused! Merge minor details on the same idea so the student isn't overwhelmed, while keeping EVERY core fact, formula, and exam high-yield point." : "STANDARD MODE: Create 1 to 2 rich, complete notes per slide (combine tightly related sub-points on the same idea into ONE clear note instead of splitting one idea into tiny fragmented cards, without skipping any key fact)."}
${prevContext ? `CONTEXT:
${prevContext}
` : ''}
RULES:
- Keep STRICT slide order from first to last slide in this batch.
- TABLE PRESERVATION: If a slide contains a structured comparison or classification table, preserve ALL key rows/categories concisely so no important classification, muscle group, or numerical range is dropped.
- Keep English medical/scientific terms cleanly in English letters inside Arabic explanations (NO awkward parentheses around every term, NO Arabic transliteration of English words).
- NEVER output markdown symbols (*, #, backticks).
- Return JSON ONLY:
{
  "notes": [
    {
      "slide": 1,
      "topic": "Section / Heading",
      "cat": "def"|"cause"|"func"|"list",
      "title": "Clear English Concept Title",
      "en": "Accurate English statement from the slide",
      "items": ["Optional clean bullet"],
      "ar": "شرح مصري واضح ومباشر يفهم طالب أول مرة الفكرة بسرعة + مثال بسيط لو محتاج",
      "hi": true|false
    }
  ]
}

SLIDES:
${slides.map(s => `--- Slide ${s.n} ---
${s.t}`).join('\n')}`;

const PROMPT_EXTRACT_TECH_CHUNK = (slides, lecName, prevContext = '', pace = 'normal') => `You are a technical tutor specializing in BIOSTATISTICS, FORMULAS, NUMERICAL EXAMPLES, ANATOMY (attachments/innervation/relations), and PHYSIOLOGY PATHWAYS/MECHANISMS for "${lecName}".
${pace === 'crunch' ? "EXAM CRUNCH MODE: Highlight the exact formula/pathway, essential steps, and exam trap concisely." : "DETAILED TECHNICAL MODE: Do NOT drop formulas, symbols, numbers, steps, anatomical relationships, or physiological sequences."}
${prevContext ? `CONTEXT:
${prevContext}
` : ''}
CRITICAL TECHNICAL RULES:
1. NEVER omit formulas, equations, numbers, units, anatomical origins/insertions/innervations, or physiological step sequences (e.g., Stimulus -> Receptor -> Afferent -> Integration -> Efferent -> Effector).
2. If a slide/diagram contains a calculation, numerical example, or data values, extract the exact numbers and show how they connect in "steps" and "example".
3. Keep English terms, formulas, and steps in clean English; write clear, direct Egyptian Arabic in "ar" and "exampleAr" (NO fluff, NO robotic phrasing, NO unnecessary parentheses around every word).
4. NEVER output markdown symbols (*, #, backticks).
5. Return JSON ONLY:
{
  "notes": [
    {
      "slide": 1,
      "topic": "Biostats / Anatomy / Physiology Topic",
      "cat": "tech",
      "title": "Exact Topic / Formula / Pathway Name",
      "en": "Core formula, rule, anatomical structure, or pathway summary",
      "steps": ["Step 1 / Given / Input", "Step 2 / Formula or Pathway link", "Step 3 / Result or Output"],
      "example": "Concrete worked numerical calculation, clinical case, or physiological pathway example",
      "ar": "شرح مصري مباشر وواضح للفكرة والقانون أو المسار من غير رغي",
      "exampleAr": "توضيح المثال أو المسألة بالمصري خطوة بخطوة عشان تبان في دماغ الطالب",
      "hi": true
    }
  ]
}

TECHNICAL SLIDES:
${slides.map(s => `--- Slide ${s.n} ---
${s.t}`).join('\n')}`;

const PROMPT_EXAM_TRICKS = (allSummaries) => `Generate 6 to 10 HIGH-YIELD EXAM TRICKS & TRAPS (تريكات الامتحان) from the syllabus below for a medical/physiotherapy student preparing for exams.
CRITICAL RULES:
- Focus on the most common exam traps, easily confused concepts, key numbers/timelines, or "if the question says X -> answer is Y, do NOT confuse with Z".
- Keep each trick crisp, punchy, and scannable on mobile.
- Keep ALL English medical/scientific terms cleanly in English letters without unnecessary parentheses.
- NEVER output markdown symbols (*, #, backticks).
- Return JSON ONLY:
{
  "tricks": [{
    "title": "Short English Trap / Concept Name",
    "cue": "لو السؤال قالك كذا... (صياغة الفخ في الامتحان)",
    "answer": "الإجابة الصح والسبب في سطر واضح",
    "dontConfuse": "متتلخبطش بينها وبين كذا لأن الفرق هو..."
  }]
}

SYLLABUS:
${allSummaries.slice(0, 120).join('\n')}`;

function buildExamBlueprint(count, difficulty = 'mix', qType = 'mix') {
  // 1. Exact Difficulty Quotas
  let easyN = 0, medN = 0, hardN = 0;
  if (difficulty === 'easy') { easyN = count; }
  else if (difficulty === 'medium') { medN = count; }
  else if (difficulty === 'hard') { hardN = count; }
  else {
    // 'mix' = Real University Final Exam Curve (25% Easy, 45% Medium, 30% Hard)
    easyN = Math.max(1, Math.round(count * 0.25));
    hardN = Math.max(1, Math.round(count * 0.30));
    medN = Math.max(1, count - easyN - hardN);
  }

  // 2. Exact Format Quotas
  let matchN = 0, tfN = 0, mcqN = count;
  if (qType === 'match_mix' || qType === 'mix') {
    matchN = count >= 10 ? Math.min(4, Math.max(2, Math.round(count * 0.15))) : (count >= 6 ? 1 : 0);
    tfN = Math.max(1, Math.round(count * 0.18));
    mcqN = Math.max(1, count - matchN - tfN);
  } else if (qType === 'match_only') {
    matchN = count; mcqN = 0; tfN = 0;
  } else if (qType === 'tf') {
    tfN = count; mcqN = 0; matchN = 0;
  } else if (qType === 'mcq' || qType === 'cases') {
    mcqN = count; tfN = 0; matchN = 0;
  }

  return { easyN, medN, hardN, mcqN, tfN, matchN };
}

const PROMPT_GEN_QS = (cardsSubset, count, qType = 'mix', isMaster = false, difficulty = 'mix', allowFigures = false) => {
  const bp = buildExamBlueprint(count, difficulty, qType);
  const figRule = allowFigures
    ? '- FIGURES: Only for notes marked [HAS FIGURE], you may refer to the attached figure (which is cropped to the diagram alone, without slide text). Do not test details only legible at full resolution, and NEVER refer to slides or slide numbers. For all other notes, NEVER refer to any image, figure, or slide.'
    : '- SELF-CONTAINED TEXT ONLY: NEVER write "According to the shown image", "Based on this figure", or refer to any picture or slide.';
  return `You are a senior university professor writing a high-standard, methodologically structured Medical/Physiotherapy Final Exam.
Generate EXACTLY ${count} questions strictly from the reference notes below.

=== 1. MANDATORY DIFFICULTY BLUEPRINT (FOLLOW EXACT COUNTS) ===
Tag EVERY question with "diff": "easy" | "medium" | "hard" matching these exact cognitive criteria:
- EASY (${bp.easyN} questions, "diff":"easy"): Direct recall of core definitions, primary anatomical structures, normal values, or fundamental facts. Still smart & clinically relevant (NEVER trivial).
- MEDIUM (${bp.medN} questions, "diff":"medium"): Conceptual understanding, mechanism/cause-effect reasoning, comparing two conditions, or direct clinical application.
- HARD (${bp.hardN} questions, "diff":"hard"): Professor-level multi-step clinical vignettes, subtle differential diagnosis, "All of the following EXCEPT..." / "LEAST likely", or linking two mechanisms together.

=== 2. MANDATORY QUESTION FORMAT QUOTAS ===
- MCQ (${bp.mcqN} questions, "k":"mcq"): 4 options in "o", 0-based index in "a". ${qType === 'cases' ? 'Frame ALL MCQs as realistic short clinical case vignettes.' : 'Include a smart mix of single-best-answer, clinical scenarios, and EXCEPT questions.'}
- True/False (${bp.tfN} questions, "k":"tf"): Conceptual medical statements testing common misconceptions ("a": true or false).
- Matching (${bp.matchN} questions, "k":"match"): Real university-style matching!
  - "q": Short English instruction (e.g., "Match each burn depth with its characteristic clinical finding:").
  - "colA": Array of 3 short English items/prompts (numbered 1, 2, 3).
  - "colB": Array of 4 short English choices (lettered A, B, C, D — 3 correct matches + 1 plausible distractor!).
  - "a": Array of 3 exact 0-based indices into "colB" corresponding to colA[0], colA[1], colA[2] (all 3 indices must be distinct!).

=== 3. STRICT ANTI-DUMB-QUESTION & ANTI-GUESSING RULES ===
- NO STUPID QUESTIONS: NEVER ask about lecture titles, slide numbers, author names, or obvious tautologies where the answer word is already inside the question stem.
- OPTION LENGTH PARITY: All 4 MCQ options MUST be roughly the SAME length and grammatical form. NEVER make the correct answer noticeably longer than distractors.
- PLAUSIBLE DISTRACTORS: Every wrong option must be a real, serious medical term/concept from the syllabus — never silly or obviously weak words.
- NO PREFIXES: Never put "A)", "B)", "1.", etc. inside "o", "colA", or "colB".
${figRule}
- Keep ALL English medical terms in English letters inside "why" and "qMeaning".

Return JSON ONLY:
{"qs":[
  {"cardId":"exact ID","diff":"easy"|"medium"|"hard","k":"mcq","q":"English question","o":["opt1","opt2","opt3","opt4"],"a":0,"why":"شرح مصري واضح ليه الإجابة دي صح والباقي غلط","qMeaning":"معنى السؤال بالمصري"},
  {"cardId":"exact ID","diff":"medium","k":"match","q":"Match each item in Column A with the correct option in Column B:","colA":["Item 1","Item 2","Item 3"],"colB":["Choice A","Choice B","Choice C","Choice D"],"a":[2,0,1],"why":"شرح مصري سريع لكل توصيلة صح"}
]}

REFERENCE NOTES:
${cardsSubset.map(c => `ID:${c.id}${allowFigures && c._hasFig ? ' [HAS FIGURE]' : ''} | [${c.lecName} S${c.slide}] ${c.title}: ${c.en}`).join('\n')}`;
};

const PROMPT_GEN_SEQ_QS = (cardsBatch, qType = 'mix', allowFigures = false) => `Generate EXACTLY ${cardsBatch.length} high-quality English medical exam questions — ONE question for EACH reference note below, in the EXACT SAME ORDER (Note 1 -> Question 1, Note 2 -> Question 2, ..., Note ${cardsBatch.length} -> Question ${cardsBatch.length}).
Allowed types: ${qType === 'mcq' ? 'MCQ ONLY (4 options)' : qType === 'tf' ? 'True/False ONLY' : '80% MCQ (4 options) and 20% True/False'}.

CRITICAL SEQUENTIAL RULES:
- STRICT 1-TO-1 ORDER: Do NOT skip any note, do NOT merge two notes into one question, and do NOT change the order.
- Use the EXACT "cardId" from each note.
- If a note is technical (formula, biostatistics calculation, anatomy attachment/innervation, or physiology pathway), test understanding/application of that exact formula, step, or pathway.
- OPTION LENGTH PARITY: All 4 MCQ options MUST be roughly the SAME length and grammatical structure! NEVER make the correct answer noticeably longer than the distractors.
- ANTI-OBVIOUS DISTRACTORS (CRITICAL): NEVER use giveaway qualifiers like "Minor", "Mild", "Superficial", "Simple", or "Rare" in wrong options when the question asks for "most complex", "severe", or "deep". All 4 options MUST sound equally serious, technical, and medically plausible so the student must genuinely know the fact.
- Do NOT put "A)", "B)", "C)", "D)" prefixes inside the "o" array.
- Keep ALL English medical terms in English inside "why" and "qMeaning".

Return JSON ONLY:
{"qs":[{"cardId":"exact ID","k":"mcq"|"tf","q":"English question","o":["opt1","opt2","opt3","opt4"],"a":0,"why":"شرح مصري واضح ليه الإجابة دي صح والباقي غلط","qMeaning":"شرح معنى السؤال بالمصري من غير حرق الإجابة"}]}

IMPORTANT RULE:
${allowFigures
  ? '- Only for notes marked [HAS FIGURE], you may refer to the attached figure (cropped to the diagram alone, without slide text). Do not test details only legible at full resolution, and NEVER refer to slides or slide numbers. For all other notes, NEVER refer to any image, figure, or slide.'
  : '- NEVER write "Based on the shown image", "According to this image", "depicted above", or refer to any picture or slide number. Every question must be 100% self-contained text.'}

ORDERED REFERENCE NOTES (${cardsBatch.length} items):
${cardsBatch.map((c, idx) => `${idx + 1}. ID:${c.id}${allowFigures && c._hasFig ? ' [HAS FIGURE]' : ''} | [${c.lecName} S${c.slide}] ${c.title}: ${c.en}${c.steps ? ' | Steps: ' + c.steps.join(' -> ') : ''}`).join('\n')}`;
