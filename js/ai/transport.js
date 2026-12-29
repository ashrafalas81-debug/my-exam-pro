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
3. Keep ALL English medical/scientific terms cleanly in English letters inside the Arabic explanation WITHOUT wrapping them in unnecessary parentheses, never transliterate them into Arabic letters, and ALWAYS leave a space between Arabic prefixes/words and English terms (e.g. "الـ Clavicle" not "الـClavicle").
4. Merge closely related sub-points on the same slide into ONE rich, coherent study note instead of splitting one idea into 4 tiny fragmented cards.
5. NEVER output markdown symbols (*, #, backticks).
6. For MCQ options: NEVER add "A)", "B)", "C)", "D)" prefixes.`;

const OR_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const GEM_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const modelCooldowns = {};
function isRouteAvailable(route, now = Date.now()) {
  if (!route) return false;
  const provKey = `${route.prov}:__all__`;
  if (modelCooldowns[provKey] && now < modelCooldowns[provKey]) return false;
  const modKey = `${route.prov}:${route.model}`;
  if (modelCooldowns[modKey] && now < modelCooldowns[modKey]) return false;
  return true;
}

function getTextRouteChain() {
  const mode = cfg.engineMode || 'dual_auto';
  const hasOr = !!(cfg.orKey || '').trim();
  const hasGem = !!(cfg.gemKey || '').trim();

  const orRoutes = hasOr
    ? [...new Set([cfg.orPrimary, cfg.orFallback1, cfg.orFallback2, cfg.orFallback3].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'or', model: m }))
    : [];
  const gemRoutes = hasGem
    ? [...new Set([cfg.gemPrimary, cfg.gemFallback1, cfg.gemFallback2, cfg.gemFallback3].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'gem', model: m }))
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
    ? [...new Set([cfg.gemPrimary, cfg.gemFallback1, cfg.gemFallback2].map(m => (m || '').trim()).filter(Boolean))].map(m => ({ prov: 'gem', model: m }))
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
    modelCooldowns['or:__all__'] = Date.now() + 300000;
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
    modelCooldowns['gem:__all__'] = Date.now() + 300000;
    throw new Error('تعذر التحقق من مفتاح Gemini (تأكد من الصلاحية أو الرصيد)');
  }
  if (res.status === 429) {
    modelCooldowns['gem:' + model] = Date.now() + 18000;
    throw new Error('تجاوز حد الطلبات أو الرصيد مؤقتاً — حاول بعد قليل');
  }
  if (res.status >= 500 || res.status === 404) {
    modelCooldowns['gem:' + model] = Date.now() + (res.status === 404 ? 120000 : 12000);
    throw new Error('ضغط مؤقت على سيرفر الذكاء الاصطناعي');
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
      ? routes.filter(r => isRouteAvailable(r, now))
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
