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
${(() => {
  if (allSummaries.length <= 120) return allSummaries.join('\n');
  const step = allSummaries.length / 120;
  const sampled = [];
  for (let i = 0; i < 120; i++) sampled.push(allSummaries[Math.floor(i * step)]);
  return sampled.join('\n');
})()}`;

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
${cardsSubset.map(c => `ID:${c.id}${allowFigures && c._hasFig ? ' [HAS FIGURE]' : ''} | [${c.lecName} S${c.slide}] ${c.title}: ${c.en}${c.steps ? ' | Steps: ' + c.steps.join(' -> ') : ''}${c.example ? ' | Example: ' + c.example.slice(0, 180) : ''}`).join('\n')}`;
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
