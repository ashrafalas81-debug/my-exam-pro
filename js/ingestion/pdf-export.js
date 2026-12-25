/* ==================== PDF EXPORT ==================== */
function exportPDF() {
  if (!S.lectures.length) return;
  const today = new Date().toLocaleDateString('ar-EG', { year:'numeric', month:'long', day:'numeric' });
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملزمة المراجعة</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap">
  <style>@page{size:A4;margin:13mm 14mm}*{box-sizing:border-box}body{margin:0;font:12.5px/1.65 'Cairo',sans-serif;color:#111}.en{direction:ltr;text-align:left;font-family:'Plus Jakarta Sans',sans-serif}.hdr{background:#0F62FE;color:#fff;padding:16px 20px;border-radius:10px;margin-bottom:14px}h2{font-size:15px;color:#0F62FE;border-bottom:2px solid #0F62FE;padding-bottom:4px;margin:14px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11.5px}th,td{border:1px solid #D1D5DB;padding:7px;text-align:right;vertical-align:top}th{background:#F3F4F6}.box{border:1px solid #D1D5DB;border-radius:8px;padding:8px 10px;margin-bottom:8px}</style></head><body>
  <div class="hdr"><h1 style="margin:0;font-size:19px">ملزمة المراجعة الشاملة</h1><p style="margin:2px 0 0;font-size:12px">${today} · ${S.cards.length} نقطة</p></div>
  ${S.kb.defs.length ? `<h2>1. التعريفات</h2><table><thead><tr><th>المصطلح</th><th>النص</th><th>الشرح</th></tr></thead><tbody>${S.kb.defs.map(d=>`<tr><td class="en"><b>${esc(d.term)}</b></td><td class="en">${esc(d.en)}</td><td>${fmtAr(d.ar)}</td></tr>`).join('')}</tbody></table>`:''}
  ${(S.kb.tricks && S.kb.tricks.length) ? `<h2>2. تريكات وفخاخ الامتحان</h2>${S.kb.tricks.map(t=>`<div class="box"><b class="en">${esc(t.title)}</b><div><b>الفخ:</b> ${fmtAr(t.cue)}</div><div><b>الصح:</b> ${fmtAr(t.answer)}</div>${t.dontConfuse ? `<div><b>انتبه:</b> ${fmtAr(t.dontConfuse)}</div>` : ''}</div>`).join('')}`:''}
  ${S.kb.causes.length ? `<h2>3. الأسباب والآليات</h2>${S.kb.causes.map(c=>`<div class="box"><b class="en">${esc(c.title)}</b><div>${fmtAr(c.ar)}</div></div>`).join('')}`:''}
  ${S.kb.funcs.length ? `<h2>4. الوظائف والأمثلة</h2>${S.kb.funcs.map(f=>`<div class="box"><b class="en">${esc(f.title)}</b><div>${fmtAr(f.ar)}</div></div>`).join('')}`:''}
  ${S.kb.lists.length ? `<h2>5. القوائم والأرقام</h2>${S.kb.lists.map(l=>`<div class="box"><b class="en">${esc(l.title)}</b><ul>${(l.items||[]).map(x=>`<li class="en">${esc(x)}</li>`).join('')}</ul><div>${fmtAr(l.ar)}</div></div>`).join('')}`:''}
  ${(() => {
    const ann = (typeof getAnnotatedCards === 'function') ? getAnnotatedCards().filter(c => getSlideNote(c.lec, c.slide, c.id).text.trim()) : [];
    if (!ann.length) return '';
    return `<h2>ملاحظاتي الشخصية على السلايدات</h2>${ann.map(c => `<div class="box" style="border-right:3px solid #0D7A6F;background:#F0FDFA"><b>${esc(c.title)} (Slide ${c.slide})</b><div style="white-space:pre-wrap;margin-top:4px">${esc(getSlideNote(c.lec, c.slide, c.id).text)}</div></div>`).join('')}`;
  })()}
  </body></html>`;
  let fr = document.getElementById('pdfFr'); if (fr) fr.remove();
  fr = document.createElement('iframe'); fr.id = 'pdfFr'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(fr);
  const d = fr.contentDocument || fr.contentWindow.document; d.open(); d.write(html); d.close();
  fr.onload = () => setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); }, 350);
}
