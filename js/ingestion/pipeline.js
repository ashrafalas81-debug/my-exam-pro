async function runEngineering(sourceBasket, pastedText, enableOcr, forceFresh, isPastExam, onProg, studyPref = {}) {
  const pace = studyPref.pace || 'normal';
  const STAGE_SIZE = 50; // 4 stages of 50 slides = 200 slides max
  let budget = MAX_SLIDES_TOTAL;
  const lectures = [], rawSlides = {}, slideImgs = {}, pdfBinKeys = {}, kb = { notes: [], defs: [], comps: [], tricks: [], causes: [], funcs: [], lists: [] };
  const sources = [...sourceBasket];
  if (pastedText && pastedText.trim().length >= 30) {
    const pSlides = splitPlainText(pastedText.trim());
    sources.push({ kind: 'pasted', text: pastedText.trim(), name: isPastExam ? 'امتحان سابق' : 'نص مضاف', total: pSlides.length, from: 1, to: pSlides.length });
  }
  if (!sources.length) throw new Error('أضف ملفاً أو صوراً أو الصق نصاً للبدء.');

  // Step 1: Collect slides across all sources (up to 200) while preserving exact lecture & slide identity
  const unifiedSlides = [];
  const figureOnlyFallbackNotes = [];
  const ocrStats = { figureSlides: 0, ocrRead: 0, ocrSkipped: 0, ocrFailed: 0 };

  for (let f = 0; f < sources.length; f++) {
    if (budget <= 0) break;
    const src = sources[f], lecId = 'L' + (f + 1), lecName = src.name, lecIdx = f + 1;
    const fromP = Math.max(1, parseInt(src.from, 10) || 1);
    const toP = Math.max(fromP, Math.min(src.total || 9999, parseInt(src.to, 10) || src.total || 1));
    const basePct = Math.round((f / sources.length) * 35);
    onProg(basePct + 2, `قراءة ${lecName} (${fromP}–${toP})...`);

    let slides = [], ocrCount = 0, take = 0, hash = '';
    if (src.kind === 'pdf') {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      const pdfBinKey = 'pdf_bin_' + hash;
      pdfBinKeys[lecId] = pdfBinKey;
      await DB.set(pdfBinKey, buf.slice(0));
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const realFrom = Math.min(fromP, pdf.numPages), realTo = Math.min(toP, pdf.numPages, realFrom + budget - 1);
      take = Math.max(0, realTo - realFrom + 1); budget -= take;

      const ocrJobs = [];
      let lecFigureSlides = 0;
      for (let i = realFrom; i <= realTo; i += 8) {
        const batchNums = [];
        for (let j = i; j < i + 8 && j <= realTo; j++) batchNums.push(j);
        const batchRes = await Promise.all(batchNums.map(async pNum => {
          const page = await pdf.getPage(pNum);
          const [tc, det] = await Promise.all([page.getTextContent(), detectPdfFigureBoxes(page)]);
          return { n: pNum, t: extractPdfPageText(tc), page, hasFigure: det.hasFigure, boxes: det.boxes };
        }));
        for (const item of batchRes) {
          slides.push({ n: item.n, t: item.t, hasFigure: item.hasFigure });
          if (item.hasFigure) {
            lecFigureSlides++;
            if (enableOcr || item.t.length < IMG_THRESHOLD) {
              ocrJobs.push({ n: item.n, page: item.page, boxes: item.boxes, fullPageFallback: false });
            }
          } else if (item.t.length < IMG_THRESHOLD) {
            ocrJobs.push({ n: item.n, page: item.page, boxes: [], fullPageFallback: true });
          }
        }
      }

      const toRead = ocrJobs.slice(0, MAX_OCR_PER_FILE);
      const lecSkipped = Math.max(0, ocrJobs.length - toRead.length) + (!enableOcr ? Math.max(0, lecFigureSlides - ocrJobs.filter(j => !j.fullPageFallback).length) : 0);
      ocrStats.figureSlides += lecFigureSlides;
      ocrStats.ocrSkipped += lecSkipped;

      let doneOcr = 0;
      for (let k = 0; k < toRead.length; k += 3) {
        const batch = toRead.slice(k, k + 3);
        await Promise.all(batch.map(async job => {
          const target = slides.find(s => s.n === job.n);
          let gotText = false;
          if (job.fullPageFallback) {
            try {
              const ocrTxt = await ocrSlideSmart(await renderPageJpeg(job.page), job.n, lecName);
              if (ocrTxt && ocrTxt.length > 8 && target) { target.t = (target.t ? target.t + '\n' : '') + ocrTxt; gotText = true; }
            } catch { ocrStats.ocrFailed++; }
          } else {
            const { crops } = await extractRealSpotterImage(job.page, job.boxes);
            if (crops[0]?.crop && Object.keys(slideImgs).length < 180) {
              slideImgs[`${lecId}_${job.n}`] = { full: crops[0].crop, crop: crops[0].crop, isRealSpotter: true };
            }
            const figRes = await Promise.all(crops.map(async (cr, cIdx) => {
              try {
                const ocrTxt = await ocrSlideSmart(cr.b64, job.n, lecName);
                return (ocrTxt && ocrTxt.length > 8) ? `[Figure ${cIdx + 1}]: ${ocrTxt}` : '';
              } catch {
                ocrStats.ocrFailed++;
                return '';
              }
            }));
            const joined = figRes.filter(Boolean).join('\n');
            if (joined && target) { target.t = (target.t ? target.t + '\n' : '') + joined; gotText = true; }
          }
          if (gotText) { ocrCount++; ocrStats.ocrRead++; }
          doneOcr++;
          const pct = Math.min(34, basePct + 5 + Math.round((doneOcr / Math.max(1, toRead.length)) * 26));
          onProg(pct, `قراءة الرسومات (${doneOcr}/${toRead.length} · إجمالي ${lecFigureSlides}${lecSkipped ? ` · تخطي ${lecSkipped}` : ''})...`);
        }));
      }
    } else if (src.kind === 'pptx') {
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      const res = await readPptxFile(buf, lecName, fromP, Math.min(toP, fromP + budget - 1), enableOcr, onProg, basePct, slideImgs, lecId);
      slides = res.slides; take = slides.length; budget -= take; ocrCount = res.ocrCount;
      ocrStats.figureSlides += res.figureSlides;
      ocrStats.ocrRead += res.ocrCount;
      ocrStats.ocrSkipped += res.ocrSkipped;
      ocrStats.ocrFailed += res.ocrFailed;
    } else if (src.kind === 'docx') {
      const buf = await src.file.arrayBuffer(); hash = fastHash(src.file.name, buf);
      slides = (await readDocxFile(buf)).slice(fromP - 1, toP).slice(0, budget); take = slides.length; budget -= take;
    } else if (src.kind === 'txt' || src.kind === 'md') {
      const txt = await src.file.text(); hash = fastHash(src.file.name, new TextEncoder().encode(txt).buffer);
      slides = splitPlainText(txt).slice(fromP - 1, toP).slice(0, budget); take = slides.length; budget -= take;
    } else if (src.kind === 'images') {
      const imgs = src.files.slice(fromP - 1, toP).slice(0, budget); take = imgs.length; budget -= take;
      hash = 'imgs_' + imgs.map(x => x.name + x.size).join('_').slice(0, 60);
      ocrStats.figureSlides += take;
      for (let k = 0; k < take; k += 3) {
        const batch = imgs.slice(k, Math.min(take, k + 3));
        onProg(basePct + 5, `قراءة الصور (${k + 1}/${take})...`);
        const resBatch = await Promise.all(batch.map(async (imgFile, idx) => {
          const pNum = fromP + k + idx;
          let ocrTxt = '';
          const thumb = Object.keys(slideImgs).length < 180 ? await fileToThumbDataUrl(imgFile) : '';
          if (thumb) slideImgs[`${lecId}_${pNum}`] = { full: thumb, crop: thumb, isRealSpotter: true };
          try {
            ocrTxt = await ocrSlideSmart(await fileToJpegBase64(imgFile), pNum, lecName);
          } catch {
            ocrStats.ocrFailed++;
          }
          return { n: pNum, t: ocrTxt || '', hasFigure: true };
        }));
        resBatch.forEach(s => { slides.push(s); if (s.t.length > 8) { ocrCount++; ocrStats.ocrRead++; } });
      }
    } else if (src.kind === 'pasted') {
      hash = 'paste_' + fastHash('pasted', new TextEncoder().encode(src.text).buffer);
      slides = splitPlainText(src.text).slice(0, budget); take = slides.length; budget -= take;
    }

    const valid = slides.filter(s => s.t.length >= 18).map(s => ({ n: s.n, t: s.t.slice(0, 2800) }));
    const figureOnly = slides.filter(s => s.t.length < 18 && s.hasFigure);
    figureOnly.forEach(s => {
      figureOnlyFallbackNotes.push({
        slide: s.n,
        topic: lecName,
        cat: 'def',
        title: 'شكل توضيحي — افتح السلايد',
        en: s.t || 'Visual figure slide',
        ar: 'شكل توضيحي — افتح السلايد لمراجعة التفاصيل البصرية.',
        hi: false,
        lecId,
        lecName,
        lecIdx
      });
    });

    if (!valid.length && !figureOnly.length) throw new Error(`لم نجد نصاً مقروءاً في "${lecName}".`);

    valid.forEach(s => {
      rawSlides[`${lecId}_${s.n}`] = s.t;
      unifiedSlides.push({
        lecId, lecName, lecIdx, hash,
        n: s.n,
        t: s.t,
        isTech: detectTechnicalSlide(s)
      });
    });

    lectures.push({ id: lecId, name: `${lecName} (${fromP}–${toP})`, totalSlides: take, ocrCount });
  }

  // Step 2: Process in 4 clear stages of 50 slides (50 x 4) across the unified slide stream
  const stages = [];
  for (let i = 0; i < unifiedSlides.length; i += STAGE_SIZE) {
    stages.push(unifiedSlides.slice(i, i + STAGE_SIZE));
  }

  let globalNoteIdx = 0;
  for (let stIdx = 0; stIdx < stages.length; stIdx++) {
    const stageSlides = stages[stIdx];
    const stStart = stIdx * STAGE_SIZE + 1;
    const stEnd = stIdx * STAGE_SIZE + stageSlides.length;
    const stBasePct = 36 + Math.round((stIdx / Math.max(1, stages.length)) * 52);
    const stSpanPct = Math.max(8, Math.round(52 / Math.max(1, stages.length)));

    const stageSig = stageSlides.map(x => `${x.lecId}:${x.n}:${x.t.length}`).join('|');
    const stageHash = fastHash(`st_${stIdx}_${pace}`, new TextEncoder().encode(stageSig).buffer);
    const cacheKey = `eng_v55_${isPastExam ? 'ex_' : ''}${pace}_${stageHash}`;
    let stageData = forceFresh ? null : await DB.get(cacheKey);

    if (stageData && Array.isArray(stageData.notes) && stageData.notes.length) {
      onProg(stBasePct + stSpanPct, `المرحلة ${stIdx + 1}/${stages.length} (${stStart}–${stEnd}): جاهزة!`);
    } else {
      stageData = { notes: [] };
      // Group consecutive slides from the same lecture & same track (technical vs standard)
      const miniGroups = [];
      let cur = null;
      for (const sl of stageSlides) {
        if (!cur || cur.lecId !== sl.lecId || cur.isTech !== sl.isTech || cur.items.length >= CHUNK_SIZE || cur.chars + sl.t.length > MAX_CHUNK_CHARS) {
          cur = { lecId: sl.lecId, lecName: sl.lecName, lecIdx: sl.lecIdx, isTech: sl.isTech, items: [sl], chars: sl.t.length };
          miniGroups.push(cur);
        } else {
          cur.items.push(sl);
          cur.chars += sl.t.length;
        }
      }

      const WORKERS = Math.min(miniGroups.length, 4);
      const grpResults = new Array(miniGroups.length).fill(null);
      let nextG = 0, doneG = 0, stageHadFallback = false;

      const worker = async () => {
        while (nextG < miniGroups.length) {
          const myG = nextG++;
          const grp = miniGroups[myG];
          const prevSl = myG > 0 ? miniGroups[myG - 1].items[miniGroups[myG - 1].items.length - 1] : null;
          const pct = Math.min(88, stBasePct + Math.round((doneG / Math.max(1, miniGroups.length)) * stSpanPct));
          onProg(pct, `المرحلة ${stIdx + 1}/${stages.length} · ${grp.lecName} (S${grp.items[0].n}–S${grp.items[grp.items.length-1].n})...`);

          const prompt = grp.isTech
            ? PROMPT_EXTRACT_TECH_CHUNK(grp.items, grp.lecName, prevSl ? `Slide ${prevSl.n}: ${prevSl.t.slice(0, 180)}` : '', pace)
            : PROMPT_EXTRACT_CHUNK(grp.items, grp.lecName, prevSl ? `Slide ${prevSl.n}: ${prevSl.t.slice(0, 180)}` : '', isPastExam, pace);

          let res = await callAI(prompt, true, grp.isTech ? 4600 : 4000, null, 26000).catch(() => null);
          // Retry once if chunk failed/timed out (no silent drops!)
          if (!res || !Array.isArray(res.notes) || !res.notes.length) {
            await sleep(400);
            res = await callAI(prompt, true, grp.isTech ? 4600 : 4000, null, 28000).catch(() => null);
          }
          let chunkNotes = (res && Array.isArray(res.notes)) ? res.notes.map(n => ({
            ...n,
            cat: grp.isTech ? 'tech' : n.cat,
            lecId: grp.lecId,
            lecName: grp.lecName,
            lecIdx: grp.lecIdx
          })) : [];

          // Missing-Slide Guard: detect any meaningful slide in this batch that the model skipped
          const coveredSlides = new Set(chunkNotes.map(n => Number(n.slide)));
          const missingSlides = grp.items.filter(sl =>
            !coveredSlides.has(Number(sl.n)) &&
            sl.t.length >= 55 &&
            !/^(thank you|references|cited literature|contents|objectives|outline|learning outcomes)/i.test(sl.t)
          );
          if (missingSlides.length) {
            const rescuePrompt = grp.isTech
              ? PROMPT_EXTRACT_TECH_CHUNK(missingSlides, grp.lecName, '', pace)
              : PROMPT_EXTRACT_CHUNK(missingSlides, grp.lecName, '', isPastExam, pace);
            const rescueRes = await callAI(rescuePrompt, true, 4000, null, 28000).catch(() => null);
            if (rescueRes && Array.isArray(rescueRes.notes)) {
              const rescued = rescueRes.notes.map(n => ({
                ...n,
                cat: grp.isTech ? 'tech' : n.cat,
                lecId: grp.lecId,
                lecName: grp.lecName,
                lecIdx: grp.lecIdx
              }));
              chunkNotes = [...chunkNotes, ...rescued];
            }

            // 1-by-1 Rescue Fallback for any slide still missing after batch rescue
            const coveredAfterBatch = new Set(chunkNotes.map(n => Number(n.slide)));
            const stillMissing = missingSlides.filter(sl => !coveredAfterBatch.has(Number(sl.n)));
            for (const sl of stillMissing) {
              const singlePrompt = grp.isTech
                ? PROMPT_EXTRACT_TECH_CHUNK([sl], grp.lecName, '', pace)
                : PROMPT_EXTRACT_CHUNK([sl], grp.lecName, '', isPastExam, pace);
              const singleRes = await callAI(singlePrompt, true, 4000, null, 26000).catch(() => null);
              if (singleRes && Array.isArray(singleRes.notes) && singleRes.notes.length) {
                chunkNotes.push(...singleRes.notes.map(n => ({
                  ...n,
                  slide: Number(n.slide) || sl.n,
                  cat: grp.isTech ? 'tech' : n.cat,
                  lecId: grp.lecId,
                  lecName: grp.lecName,
                  lecIdx: grp.lecIdx
                })));
              } else {
                // Hard Guarantee: never drop a slide silently — insert raw slide card
                stageHadFallback = true;
                const firstLine = sl.t.split('\n').map(x => x.trim()).find(Boolean) || `Slide ${sl.n}`;
                chunkNotes.push({
                  slide: sl.n,
                  topic: grp.lecName,
                  cat: grp.isTech ? 'tech' : 'def',
                  title: firstLine.slice(0, 90),
                  en: sl.t.slice(0, 900),
                  ar: 'تم حفظ نص السلايد الأصلي هنا لضمان عدم سقوط أي شريحة — يمكنك الضغط على «اسأل / بسّطهالي» لشرحها فوراً.',
                  hi: false,
                  lecId: grp.lecId,
                  lecName: grp.lecName,
                  lecIdx: grp.lecIdx
                });
              }
            }
            chunkNotes.sort((a, b) => (Number(a.slide) || 0) - (Number(b.slide) || 0));
          }
          if (chunkNotes.length) grpResults[myG] = chunkNotes;
          doneG++;
        }
      };

      await Promise.all(Array.from({ length: WORKERS }, () => worker()));
      for (const arr of grpResults) if (Array.isArray(arr)) stageData.notes.push(...arr);
      if (stageData.notes.length > 0 && !stageHadFallback) await DB.set(cacheKey, stageData);
    }

    (stageData.notes || []).forEach(it => {
      const cat = ['def', 'cause', 'func', 'list', 'tech'].includes(it.cat) ? it.cat : 'def';
      const lecId = it.lecId || (lectures[0]?.id || 'L1');
      const lecName = it.lecName || (lectures[0]?.name || 'محاضرة');
      const lecIdx = it.lecIdx || 1;
      const noteObj = { ...it, cat, id: `${lecId}-n-${globalNoteIdx++}`, lec: lecId, lecIdx, lecName, seq: globalNoteIdx };
      kb.notes.push(noteObj);
      if (cat === 'def') kb.defs.push({ ...noteObj, term: noteObj.title });
      else if (cat === 'cause') kb.causes.push(noteObj);
      else if (cat === 'func') kb.funcs.push(noteObj);
      else if (cat === 'list') kb.lists.push(noteObj);
      else if (cat === 'tech') kb.funcs.push(noteObj);
    });
  }

  figureOnlyFallbackNotes.forEach(it => {
    const noteObj = { ...it, id: `${it.lecId}-n-${globalNoteIdx++}`, lec: it.lecId, seq: globalNoteIdx };
    kb.notes.push(noteObj);
    kb.defs.push({ ...noteObj, term: noteObj.title });
  });

  const summaries = [
    ...kb.defs.map(d => `[${d.lec} S${d.slide}] ${d.term}: ${d.en}`),
    ...kb.causes.map(c => `[${c.lec} S${c.slide}] ${c.title}: ${c.en}`),
    ...kb.funcs.map(f => `[${f.lec} S${f.slide}] ${f.title}: ${f.en}`)
  ];
  if (!summaries.length) throw new Error('لم يتم استخراج معلومات — حاول مرة أخرى.');

  if (summaries.length >= 4) {
    onProg(91, 'استخراج تريكات وفخاخ الامتحان...');
    try {
      const tRes = await callAI(PROMPT_EXAM_TRICKS(summaries), true, 2600, w => onProg(94, w), 22000);
      (tRes.tricks || []).forEach((t, idx) => kb.tricks.push({ ...t, id: `ALL-trick-${idx}`, lecName: 'تريكة امتحان' }));
    } catch {}
  }
  onProg(100, 'خطة المذاكرة جاهزة!');
  const title = sources.length === 1 ? sources[0].name : `${sources[0].name} (+${sources.length - 1})`;
  return { title, lectures, rawSlides, slideImgs, pdfBinKeys, kb, cards: buildUnifiedCards(kb), ocrStats };
}
