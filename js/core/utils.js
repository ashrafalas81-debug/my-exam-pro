const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanTxt = s => String(s ?? '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim();
const esc = s => cleanTxt(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function showToast(msg, type = '') {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('show'), 2500);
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

/* Safe <bdi> formatting so compound terms like Atlanto-occipital NEVER split or break */
function fmtAr(s) {
  const raw = cleanTxt(s);
  const marked = raw.replace(/([A-Za-z][A-Za-z0-9\-\/]{1,}(?:\s+[A-Za-z0-9][A-Za-z0-9\-\/]*)*)/g, m => {
    const trimmed = m.trim();
    if (trimmed.length < 2) return m;
    return `\u0001${trimmed}\u0002`;
  });
  return esc(marked).replace(/\u0001(.+?)\u0002/g, (_, t) => `<bdi class="en-inline">${t}</bdi>`);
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
  return esc(marked).replace(/\u0003(.+?)\u0004/g, (_, t) => `<span class="en-word">${t}</span>`);
}
