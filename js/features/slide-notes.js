/* ==================== v57 SLIDE NOTES & VECTOR INK ANNOTATIONS ==================== */
let slideNotesMap = {}; // key -> { text: '', strokes: [ { tool:'pen'|'hl', color, size, pts:[[x,y,p],...] } ], updatedAt }

function getSlideNoteKey(lec, slide, cardId = '') {
  const ws = currentWsId || 'def';
  if (lec && slide) return `${ws}::${lec}_${slide}`;
  return `${ws}::card_${cardId || 'x'}`;
}

async function loadSlideNotesFromDB() {
  const saved = await DB.get('slide_notes_v57');
  if (saved && typeof saved === 'object') slideNotesMap = saved;
}

function saveSlideNotesToDB() {
  DB.set('slide_notes_v57', slideNotesMap);
}

function getSlideNote(lec, slide, cardId = '') {
  const k = getSlideNoteKey(lec, slide, cardId);
  if (!slideNotesMap[k]) slideNotesMap[k] = { text: '', strokes: [], updatedAt: 0 };
  return slideNotesMap[k];
}

function hasAnySlideNote(c) {
  if (!c) return false;
  const k = getSlideNoteKey(c.lec, c.slide, c.id);
  const n = slideNotesMap[k];
  return !!(n && ((n.text && n.text.trim()) || (Array.isArray(n.strokes) && n.strokes.length)));
}

function getAnnotatedCards() {
  return (S.cards || []).filter(c => hasAnySlideNote(c));
}

function setSlideNoteText(lec, slide, cardId, text) {
  const k = getSlideNoteKey(lec, slide, cardId);
  if (!slideNotesMap[k]) slideNotesMap[k] = { text: '', strokes: [], updatedAt: 0 };
  slideNotesMap[k].text = String(text || '');
  slideNotesMap[k].updatedAt = Date.now();
  saveSlideNotesToDB();
}

function setSlideNoteStrokes(lec, slide, cardId, strokes) {
  const k = getSlideNoteKey(lec, slide, cardId);
  if (!slideNotesMap[k]) slideNotesMap[k] = { text: '', strokes: [], updatedAt: 0 };
  slideNotesMap[k].strokes = Array.isArray(strokes) ? strokes : [];
  slideNotesMap[k].updatedAt = Date.now();
  saveSlideNotesToDB();
}

/* Smooth SVG path generator from normalized [x,y] points (0..1 -> 0..1000) */
function strokeToSvgPath(pts) {
  if (!pts || !pts.length) return '';
  if (pts.length === 1) {
    const x = (pts[0][0] * 1000).toFixed(1), y = (pts[0][1] * 1000).toFixed(1);
    return `M ${x} ${y} L ${(+x + 0.5).toFixed(1)} ${(+y + 0.5).toFixed(1)}`;
  }
  let d = `M ${(pts[0][0] * 1000).toFixed(1)} ${(pts[0][1] * 1000).toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i][0] + pts[i + 1][0]) * 500).toFixed(1);
    const my = ((pts[i][1] + pts[i + 1][1]) * 500).toFixed(1);
    d += ` Q ${(pts[i][0] * 1000).toFixed(1)} ${(pts[i][1] * 1000).toFixed(1)} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${(last[0] * 1000).toFixed(1)} ${(last[1] * 1000).toFixed(1)}`;
  return d;
}

function renderInkSvgOverlay(lec, slide, cardId = '') {
  const note = slideNotesMap[getSlideNoteKey(lec, slide, cardId)];
  if (!note || !Array.isArray(note.strokes) || !note.strokes.length) return '';
  const paths = note.strokes.map(st => {
    const d = strokeToSvgPath(st.pts);
    if (!d) return '';
    const isHl = st.tool === 'hl';
    const w = isHl ? (st.size === 'md' ? 34 : 24) : (st.size === 'md' ? 9 : 5);
    const op = isHl ? 0.34 : 0.92;
    return `<path d="${d}" fill="none" stroke="${esc(st.color || '#EF4444')}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }).join('');
  return `<svg class="slide-ink-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
}

/* Smooth Canvas renderer for Lightbox interactive drawing */
function drawStrokesOnCanvas(ctx, w, h, strokes) {
  ctx.clearRect(0, 0, w, h);
  const scaleRef = Math.min(w, h) / 1000;
  for (const st of (strokes || [])) {
    const pts = st.pts || [];
    if (!pts.length) continue;
    const isHl = st.tool === 'hl';
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = st.color || '#EF4444';
    ctx.globalAlpha = isHl ? 0.34 : 0.92;
    const baseW = isHl ? (st.size === 'md' ? 34 : 24) : (st.size === 'md' ? 9 : 5);
    ctx.lineWidth = Math.max(2, baseW * scaleRef);
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
    if (pts.length === 1) {
      ctx.lineTo(pts[0][0] * w + 0.5, pts[0][1] * h + 0.5);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5 * w;
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5 * h;
        ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0] * w, last[1] * h);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/* Magic Ink -> Text: Render strokes cleanly on white canvas and convert via Vision AI */
async function convertStrokesToText(strokes) {
  const penStrokes = (strokes || []).filter(s => s.pts && s.pts.length);
  if (!penStrokes.length) throw new Error('ارسم أو اكتب ملحوظة أولاً');

  const cw = 900, ch = 650;
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);

  // Compute bounding box so handwriting fills the canvas clearly
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const st of penStrokes) {
    for (const p of st.pts) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  const pad = 0.04;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(1, maxX + pad); maxY = Math.min(1, maxY + pad);
  const bw = Math.max(0.12, maxX - minX), bh = Math.max(0.12, maxY - minY);

  const normalized = penStrokes.map(st => ({
    ...st,
    color: st.tool === 'hl' ? '#CBD5E1' : '#111827',
    pts: st.pts.map(p => [(p[0] - minX) / bw, (p[1] - minY) / bh, p[2] || 0.5])
  }));
  drawStrokesOnCanvas(ctx, cw, ch, normalized);
  const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
  c.width = 0; c.height = 0;

  const routes = getVisionRouteChain();
  if (!routes.length) throw new Error('لا يوجد مفتاح API مفعل لتحويل خط اليد');
  const promptTxt = `Read the handwritten student note in this image (may be Arabic, English, or mixed medical terms). Return ONLY the clean, properly spelled, organized text of the note. No markdown, no extra commentary. If it's only shapes/circles with no readable words, reply "NONE".`;

  for (const route of routes) {
    if (modelCooldowns[`${route.prov}:${route.model}`] && Date.now() < modelCooldowns[`${route.prov}:${route.model}`]) continue;
    try {
      const txt = route.prov === 'or'
        ? await callOpenRouterModel(route.model, [{ role: 'user', content: [{ type: 'text', text: promptTxt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }] }], false, 300, 14000)
        : await callDirectGeminiModel(route.model, '', [{ text: promptTxt }, { inlineData: { mimeType: 'image/jpeg', data: b64 } }], false, 300, 14000);
      const clean = cleanTxt(txt);
      if (!clean || clean === 'NONE') throw new Error('لم نجد كلمات واضحة في الرسم — اكتب بحروف أوضح');
      return clean;
    } catch (err) {
      if (err.message && err.message.includes('لم نجد كلمات')) throw err;
    }
  }
  throw new Error('تعذر قراءة خط اليد الآن — حاول مرة أخرى');
}

/* Refresh mini SVG overlays & note badges in current view after closing Lightbox */
function refreshVisibleSlideAnnotations() {
  document.querySelectorAll('.live-slide-slot[data-lec][data-slide]').forEach(slot => {
    const lec = slot.dataset.lec;
    const slide = parseInt(slot.dataset.slide, 10);
    const cardEl = slot.closest('.ccard[data-card-id]');
    const cardId = cardEl?.dataset.cardId || '';
    const mediaBox = slot.querySelector('.live-slide-media');
    if (mediaBox) {
      mediaBox.querySelector('.slide-ink-overlay')?.remove();
      const svgHtml = renderInkSvgOverlay(lec, slide, cardId);
      if (svgHtml) mediaBox.insertAdjacentHTML('beforeend', svgHtml);
    }
  });
  document.querySelectorAll('.card-note-box[data-note-lec]').forEach(box => {
    const lec = box.dataset.noteLec, slide = parseInt(box.dataset.noteSlide, 10), cardId = box.dataset.noteCard || '';
    const note = getSlideNote(lec, slide, cardId);
    const ta = box.querySelector('textarea');
    if (ta && ta.value !== note.text) ta.value = note.text;
    const badge = box.querySelector('.note-has-dot');
    const has = !!(note.text.trim() || (note.strokes && note.strokes.length));
    if (badge) badge.classList.toggle('hide', !has);
  });
}

/* Global auto-save listener for per-card notes textarea */
document.addEventListener('input', e => {
  const ta = e.target.closest('.card-note-box textarea');
  if (!ta) return;
  const box = ta.closest('.card-note-box');
  if (!box) return;
  setSlideNoteText(box.dataset.noteLec, parseInt(box.dataset.noteSlide, 10), box.dataset.noteCard || '', ta.value);
  const badge = box.querySelector('.note-has-dot');
  if (badge) badge.classList.toggle('hide', !ta.value.trim());
});
