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
        txt = await callOpenRouterModel(route.model, messages, false, 900, 8500);
      } else {
        txt = await callDirectGeminiModel(route.model, '', [
          { text: promptTxt },
          { inlineData: { mimeType: 'image/jpeg', data: b64 } }
        ], false, 900, 8500);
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
