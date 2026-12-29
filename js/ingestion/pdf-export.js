/* ==================== PDF EXPORT ==================== */
function exportPDF() {
  if (!S.lectures.length) return;
  const today = new Date().toLocaleDateString('ar-EG', { year:'numeric', month:'long', day:'numeric' });
  const listByCat = cat => S.cards.filter(c => c.cat === cat);
  const defs = listByCat('def'), techs = listByCat('tech'), causes = listByCat('cause'), funcs = listByCat('func'), lists = listByCat('list');
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملزمة المراجعة</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap">
  <style>@page{size:A4;margin:13mm 14mm}*{box-sizing:border-box}body{margin:0;font:12.5px/1.8 'Cairo',sans-serif;color:#1B211E;background:#fff}.en{direction:ltr;text-align:left;font-family:'Plus Jakarta Sans',sans-serif}.en-inline,.num-inline{direction:ltr;unicode-bidi:isolate;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;color:#0E5C52;margin-inline:.12em}.hdr{background:#0E5C52;color:#FFFDF8;padding:16px 20px;border-radius:10px;margin-bottom:16px}h2{font-size:15px;color:#0E5C52;border-bottom:2px solid #0E5C52;padding-bottom:4px;margin:16px 0 9px}table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11.8px}th,td{border:1px solid #D8D1C0;padding:8px 10px;text-align:right;vertical-align:top}th{background:#F3EFE2}.box{border:1px solid #D8D1C0;border-radius:8px;padding:10px 12px;margin-bottom:8px;page-break-inside:avoid}.ar-sec-tag{display:inline-block;font-size:10.5px;font-weight:800;color:#0E5C52;background:#EBF4F1;padding:1px 6px;border-radius:4px;margin-inline-end:5px}.ar-bullet{display:flex;gap:6px;margin:3px 0}.ar-p{margin:0 0 4px}</style></head><body>
  <div class="hdr"><h1 style="margin:0;font-size:19px">ملزمة المراجعة</h1><p style="margin:3px 0 0;font-size:12px;opacity:.9">${today} · ${S.cards.length} نقطة</p></div>
  ${defs.length ? `<h2>التعريفات والمفاهيم</h2><table><thead><tr><th style="width:22%">المصطلح</th><th style="width:36%">النص</th><th>الشرح</th></tr></thead><tbody>${defs.map(d=>`<tr><td class="en"><b>${esc(d.title)}</b></td><td class="en">${esc(d.en)}</td><td>${fmtArRich(d.ar)}</td></tr>`).join('')}</tbody></table>`:''}
  ${techs.length ? `<h2>القوانين والمسارات</h2>${techs.map(t=>`<div class="box"><b class="en">${esc(t.title)}</b><div class="en" style="margin:4px 0;color:#3A423E">${esc(t.en)}</div><div>${fmtArRich(t.ar)}</div></div>`).join('')}`:''}
  ${causes.length ? `<h2>الأسباب والآليات</h2>${causes.map(c=>`<div class="box"><b class="en">${esc(c.title)}</b><div style="margin-top:4px">${fmtArRich(c.ar)}</div></div>`).join('')}`:''}
  ${funcs.length ? `<h2>الوظائف والتطبيقات</h2>${funcs.map(f=>`<div class="box"><b class="en">${esc(f.title)}</b><div style="margin-top:4px">${fmtArRich(f.ar)}</div></div>`).join('')}`:''}
  ${lists.length ? `<h2>القوائم والأرقام</h2>${lists.map(l=>`<div class="box"><b class="en">${esc(l.title)}</b><ul>${(l.items||[]).map(x=>`<li class="en">${esc(x)}</li>`).join('')}</ul><div>${fmtArRich(l.ar)}</div></div>`).join('')}`:''}
  </body></html>`;
  let fr = document.getElementById('pdfFr'); if (fr) fr.remove();
  fr = document.createElement('iframe'); fr.id = 'pdfFr'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(fr);
  const d = fr.contentDocument || fr.contentWindow.document; d.open(); d.write(html); d.close();
  fr.onload = () => setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); }, 350);
}
