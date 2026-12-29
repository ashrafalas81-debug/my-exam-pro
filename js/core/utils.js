const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanTxt = s => String(s ?? '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim();
const esc = s => cleanTxt(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const escKeepMd = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function showToast(msg, type = '') {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('show'), 2500);
}

/* Accurate Arabic count formatting (1 مصدر، مصدرين، 3 مصادر، 11 مصدر) */
function fmtArCount(n, one, two, few, many = one) {
  const num = Math.abs(parseInt(n, 10) || 0);
  if (num === 0) return `لا يوجد ${many}`;
  if (num === 1) return `${one} واحد`.replace('محاضرة واحد', 'محاضرة واحدة').replace('نقطة واحد', 'نقطة واحدة').replace('معلومة واحد', 'معلومة واحدة').replace('صفحة واحد', 'صفحة واحدة');
  if (num === 2) return two;
  if (num <= 10) return `${num} ${few}`;
  return `${num} ${many}`;
}

function stripUniformPrefix(opts) {
  if (!Array.isArray(opts) || opts.length < 2) return opts || [];
  const cleaned = opts.map(cleanTxt);
  const allPrefixed = cleaned.every(o => /^[A-Da-d][\)\.\:]\s+/.test(o));
  return allPrefixed ? cleaned.map(o => o.replace(/^[A-Da-d][\)\.\:]\s+/, '').trim()) : cleaned;
}

function shuffleQuestion(q) {
  if (!q || q.k === 'tf') return q;
  if (q.k === 'match') {
    if (!Array.isArray(q.colA) || !Array.isArray(q.colB) || !Array.isArray(q.a)) return q;
    const bOpts = stripUniformPrefix(q.colB);
    const indexed = bOpts.map((o, i) => ({ o, i }));
    for (let i = indexed.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
    }
    const oldToNew = {};
    indexed.forEach((x, newIdx) => { oldToNew[x.i] = newIdx; });
    const newA = q.a.map(oldIdx => (oldToNew[oldIdx] !== undefined ? oldToNew[oldIdx] : oldIdx));
    return { ...q, colA: q.colA.map(cleanTxt), colB: indexed.map(x => x.o), a: newA };
  }
  if (!Array.isArray(q.o) || q.o.length < 2) return q;
  const opts = stripUniformPrefix(q.o);
  const indexed = opts.map((o, i) => ({ o, i }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  const newA = indexed.findIndex(x => x.i === q.a);
  return { ...q, o: indexed.map(x => x.o), a: newA >= 0 ? newA : q.a };
}

/* Bulletproof Arabic/English bidi isolation:
   - Separates Arabic prefix glued directly onto English (e.g. الـClavicle -> الـ Clavicle)
   - Isolates single-letter math/stat expressions (r = 0.3, p < 0.05, SD = 20, df = n - 1, α = 0.05)
   - Isolates compound English phrases (Atlanto-occipital joint, Type I error, L4/L5)
   - Isolates numeric ranges & percentages (60–100, 68%) so RTL never flips them!
*/
function fmtAr(s) {
  let raw = cleanTxt(s);
  if (!raw) return '';
  // Give breathing room when Arabic connector/article touches an English word directly
  raw = raw.replace(/(الـ)([A-Za-z])/g, '$1 $2');

  const slots = [];
  const stash = (txt, cls) => {
    const idx = slots.length;
    slots.push({ txt: txt.trim(), cls });
    return '\u0001' + idx + '\u0002';
  };

  // 1) Tokenize LTR math/stat expressions (NO lookbehind — safe on iOS < 16.4!)
  raw = raw.replace(/(^|[^A-Za-z0-9\u0001])((?:[A-Za-z][A-Za-z0-9_\-']*|[αμσχ²])(?:\s+(?:of|is|value|error|score))?\s*(?:[=<>≤≥≈≠±])\s*(?:[+\-−]?(?:\d+(?:\.\d+)?%?|\([^)]*\)|[A-Za-zαμσχ√]+)(?:\s*[+\-−*/÷×]\s*(?:\d+(?:\.\d+)?%?|\([^)]*\)|[A-Za-zαμσχ√]+))*))(?=[،,؛:\!\?\n\)]|\.(?!\d)|\s+[\u0600-\u06FF]|$)/g, (full, pre, expr) => {
    return pre + stash(expr, 'en-inline');
  });

  // 2) Tokenize English terms/phrases (loop avoids lookbehind completely, handles adjacent matches cleanly)
  raw = raw.replace(/(^|[^\u0001A-Za-z0-9])([A-Za-z][A-Za-z0-9\-/'’]*(?:\s+[A-Za-z0-9][A-Za-z0-9\-/'’]*)*)/g, (full, pre, term) => {
    const trimmed = term.trim();
    if (trimmed.length === 1 && !/[prtzndfα]/i.test(trimmed)) return full;
    return pre + stash(trimmed, 'en-inline');
  });

  // 3) Isolate numeric ranges (60–100, 60-100) and percentages (68%, 0.05%) — NO lookbehind!
  raw = raw.replace(/(^|[^\u0001A-Za-z0-9_])(\d+(?:\.\d+)?\s*[–\-]\s*\d+(?:\.\d+)?%?|\d+(?:\.\d+)?%)(?![\u0002A-Za-z0-9_])/g, (full, pre, num) => {
    return pre + stash(num.replace(/\s*([–\-])\s*/, '–'), 'num-inline');
  });

  // Escape the Arabic text cleanly and restore isolated <bdi> spans
  const escaped = escKeepMd(raw);
  return escaped.replace(/\u0001(\d+)\u0002/g, (_, idx) => {
    const item = slots[Number(idx)];
    if (!item) return '';
    return `<bdi class="${item.cls}">${escKeepMd(item.txt)}</bdi>`;
  });
}

function fastHash(name, buf) {
  const bytes = new Uint8Array(buf);
  let h = 2166136261;
  const step = Math.max(1, Math.floor(bytes.length / 4000));
  for (let i = 0; i < bytes.length; i += step) { h ^= bytes[i]; h = Math.imul(h, 16777619); }
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'h' + (h >>> 0).toString(16) + '_' + bytes.length;
}

/* Interactive English word wrapper for .en-block (tap any word to translate, drag to select full phrase) */
function fmtEnInteractive(s) {
  const raw = cleanTxt(s);
  if (!raw) return '';
  const marked = raw.replace(/([A-Za-z][A-Za-z0-9\-']{1,})/g, m => `\u0003${m}\u0004`);
  return escKeepMd(marked).replace(/\u0003(.+?)\u0004/g, (_, t) => `<span class="en-word">${t}</span>`);
}

/* Strip redundant leading label prefixes when already inside a labeled box */
function stripTrapPrefix(s) {
  return String(s ?? '').trim().replace(/^(?:تريكة الدكتور(?:\s+في\s+الامتحان)?|تريكة الامتحان|تريكة|خد بالك|انتبه|فخ الامتحان)\s*[:：\-–]?\s*/i, '').trim();
}
function stripInfoPrefix(s) {
  return String(s ?? '').trim().replace(/^(?:الفكرة ببساطة|الزتونة ببساطة|الزتونة|الخلاصة ببساطة|الخلاصة|الفكرة)\s*[:：]\s*/i, '').trim();
}

/* Rich structured Arabic explanation formatter (sections, bullets, numbered lines & **bold**) */
function fmtArRich(s, opts = {}) {
  let raw = String(s ?? '').replace(/\r/g, '').replace(/`/g, '').trim();
  if (!raw) return '';
  if (opts.stripLeadingLabel) raw = stripInfoPrefix(raw);
  const lines = raw.split('\n').map(l => l.trim()).filter(l => l && !/^[-*_]{3,}$/.test(l));
  const renderInline = (line) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map(p => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return `<strong class="ar-bold">${fmtAr(p.slice(2, -2))}</strong>`;
      }
      return fmtAr(p);
    }).join('');
  };
  return lines.map((line, idx) => {
    if (/^(?:الفكرة ببساطة|الزتونة|الخلاصة|مثال|تشبيه|في الامتحان|تريكة)\s*[:：]/.test(line)) {
      const cIdx = line.search(/[:：]/);
      const lbl = line.slice(0, cIdx).trim();
      const rest = line.slice(cIdx + 1).trim();
      if (opts.stripLeadingLabel && idx === 0 && /^(?:الفكرة ببساطة|الزتونة|الخلاصة)$/.test(lbl)) {
        return `<p class="ar-p">${renderInline(rest)}</p>`;
      }
      return `<div class="ar-sec-line"><span class="ar-sec-tag">${esc(lbl)}</span>${renderInline(rest)}</div>`;
    }
    if (/^[•\-–*]\s+/.test(line)) {
      return `<div class="ar-bullet"><span>•</span><div>${renderInline(line.replace(/^[•\-–*]\s+/, ''))}</div></div>`;
    }
    const numM = line.match(/^(\d+)[\.\-\)]\s+(.*)$/);
    if (numM) {
      return `<div class="ar-bullet num"><span>${numM[1]}.</span><div>${renderInline(numM[2])}</div></div>`;
    }
    return `<p class="ar-p">${renderInline(line)}</p>`;
  }).join('');
}
