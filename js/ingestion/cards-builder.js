// Module 3: File Ingestion (PDF/PPTX/DOCX/Images), Card Builder & PDF Export
/* ==================== BUILD CARDS & TOPIC-AWARE SLICES ==================== */
function fixVagueAr(title, ar) {
  let t = cleanTxt(ar);
  if (!t) return '';
  if (/^(هو ده|هي دي|ده اللي|دي اللي|ده بيكون|دي بتكون)/i.test(t) && title) t = `${cleanTxt(title)}: ${t}`;
  return t;
}

function buildUnifiedCards(kb) {
  const cards = [];
  const typeMap = { def: 'مفهوم / تعريف', cause: 'سبب / آلية', func: 'وظيفة / تطبيق', list: 'قائمة / خطوات', tech: 'مسألة / قانون / مسار' };

  if (Array.isArray(kb.notes) && kb.notes.length) {
    kb.notes.forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      const cat = ['def', 'cause', 'func', 'list', 'tech'].includes(x.cat) ? x.cat : 'def';
      const items = Array.isArray(x.items) && x.items.length ? x.items : null;
      const steps = Array.isArray(x.steps) && x.steps.length ? x.steps : null;
      cards.push({
        id: x.id,
        cat,
        type: typeMap[cat] || 'مفهوم',
        topic: x.topic || '',
        lec: x.lec,
        lecIdx: x.lecIdx || 1,
        lecName: x.lecName,
        slide: Number(x.slide) || 1,
        seq: x.seq ?? idx,
        title: x.title,
        en: x.en || (steps ? steps.join(' → ') : (items ? items.join(' • ') : '')),
        items,
        steps,
        example: x.example || '',
        exampleAr: x.exampleAr || '',
        ar: fixVagueAr(x.title, x.ar),
        hi: cat === 'tech' ? true : !!x.hi
      });
    });
  } else {
    // Backward compatibility for previously saved workspaces
    (kb.defs || []).forEach((x, idx) => {
      if (!x.term || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'def', type: 'مفهوم / تعريف', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx, title: x.term, en: x.en, ar: fixVagueAr(x.term, x.ar), hi: !!x.hi });
    });
    (kb.causes || []).forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'cause', type: 'سبب / آلية', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 1000, title: x.title, en: x.en, ar: fixVagueAr(x.title, x.ar), hi: !!x.hi });
    });
    (kb.funcs || []).forEach((x, idx) => {
      if (!x.title || (!x.en && !x.ar)) return;
      cards.push({ id: x.id, cat: 'func', type: 'وظيفة / تطبيق', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 2000, title: x.title, en: x.en, ar: fixVagueAr(x.title, x.ar), hi: !!x.hi });
    });
    (kb.lists || []).forEach((x, idx) => {
      if (!x.title || !Array.isArray(x.items) || !x.items.length) return;
      cards.push({ id: x.id, cat: 'list', type: 'قائمة / خطوات', topic: x.topic || '', lec: x.lec, lecIdx: 1, lecName: x.lecName, slide: Number(x.slide) || 1, seq: idx + 3000, title: x.title, en: x.items.join(' • '), items: x.items, ar: fixVagueAr(x.title, x.ar), hi: true });
    });
  }

  // Strict sequential story flow: Lecture 1 Slide 1 -> Last Slide (Comparisons NEVER interrupt Slide 1!)
  cards.sort((a, b) => (a.lecIdx - b.lecIdx) || (a.slide - b.slide) || (a.seq - b.seq));
  return cards;
}

function getCompCards(kb) {
  return (kb.comps || []).filter(x => x && x.title).map(x => ({
    id: x.id,
    cat: 'comp',
    type: 'مقارنة شاملة',
    topic: 'مراجعة المقارنات',
    lec: 'COMP',
    lecName: 'مقارنة شاملة',
    slide: 0,
    title: x.title,
    en: (x.rows || []).map(r => `${r.f}: ${x.colA} (${r.a}) vs ${x.colB} (${r.b})`).join(' | '),
    ar: x.purpose || x.tip || 'مقارنة شاملة بين موضوعين مهمين.',
    compObj: x,
    hi: true
  }));
}

function getTrickCards(kb) {
  return (kb.tricks || []).filter(x => x && x.title).map((x, idx) => ({
    id: x.id || `ALL-trick-${idx}`,
    cat: 'trick',
    type: 'تريكة امتحان',
    topic: 'تريكات الامتحان',
    lec: 'TRICK',
    lecName: 'تريكات الامتحان',
    slide: 0,
    title: x.title,
    en: x.title,
    ar: x.answer || '',
    trickObj: x,
    hi: true
  }));
}

function getGroupCount(totalCards) {
  if (totalCards <= 14) return 2;
  if (totalCards <= 24) return 3;
  if (totalCards <= 38) return 4;
  if (totalCards <= 175) return 5;
  return Math.min(16, Math.ceil(totalCards / 35));
}

function getSliceDynamic(arr, idx, totalGroups) {
  const n = arr.length;
  const g = Math.max(1, totalGroups || getGroupCount(n));
  if (!n) return [];
  return arr.slice(Math.floor((idx * n) / g), Math.floor(((idx + 1) * n) / g));
}

function getSliceOf5(arr, idx) {
  return getSliceDynamic(arr, idx, getGroupCount(arr.length));
}
