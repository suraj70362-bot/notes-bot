(function (global) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;

  function makeCardId() {
    return 'fc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function cleanLineText(line) {
    return String(line || '')
      .replace(/^-\s*\[\s*[xX ]?\s*\]\s*/, '')
      .replace(/^[•*\-]\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\[\[([^[\]]+)\]\]/g, '$1')
      .trim();
  }

  function createFlashcard(fields) {
    var now = typeof fields.nowMs === 'number' ? fields.nowMs : Date.now();
    return {
      id: fields.id || makeCardId(),
      noteId: fields.noteId || '',
      noteTitle: String(fields.noteTitle || 'Note'),
      front: String(fields.front || '').trim(),
      back: String(fields.back || '').trim(),
      repetitions: Number(fields.repetitions) || 0,
      intervalDays: Number(fields.intervalDays) || 0,
      easeFactor: typeof fields.easeFactor === 'number' ? fields.easeFactor : 2.5,
      dueAt: typeof fields.dueAt === 'number' ? fields.dueAt : now,
      lastReviewedAt: fields.lastReviewedAt || null
    };
  }

  function applySm2Review(card, rating, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var qualityMap = { again: 1, hard: 3, good: 4, easy: 5 };
    var q = qualityMap[rating] !== undefined ? qualityMap[rating] : 4;

    var prevEf = typeof card.easeFactor === 'number' ? card.easeFactor : 2.5;
    var nextEf = prevEf + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (nextEf < 1.3) nextEf = 1.3;
    nextEf = Math.round(nextEf * 100) / 100;

    var reps = Number(card.repetitions) || 0;
    var prevInterval = Number(card.intervalDays) || 0;
    var nextReps;
    var nextInterval;
    var nextDue;

    if (q < 3) {
      nextReps = 0;
      nextInterval = 0;
      nextDue = now + 60 * 1000; // Re-queue in 1 minute (still due today)
    } else {
      nextReps = reps + 1;
      if (nextReps === 1) {
        nextInterval = rating === 'easy' ? 4 : 1;
      } else if (nextReps === 2) {
        nextInterval = rating === 'hard' ? 3 : (rating === 'easy' ? 8 : 6);
      } else {
        var mult = rating === 'hard' ? 0.8 : (rating === 'easy' ? 1.3 : 1);
        nextInterval = Math.max(1, Math.round(prevInterval * nextEf * mult));
      }
      nextDue = now + nextInterval * DAY_MS;
    }

    return {
      id: card.id,
      noteId: card.noteId,
      noteTitle: card.noteTitle,
      front: card.front,
      back: card.back,
      repetitions: nextReps,
      intervalDays: nextInterval,
      easeFactor: nextEf,
      dueAt: nextDue,
      lastReviewedAt: now
    };
  }

  function previewSm2Label(card, rating) {
    var simulated = applySm2Review(card, rating, 0);
    if (simulated.intervalDays === 0) return '1m';
    return simulated.intervalDays + 'd';
  }

  function isCardDue(card, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (!card || typeof card.dueAt !== 'number') return true;
    return card.dueAt <= now;
  }

  function getDueCards(cards, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    return (Array.isArray(cards) ? cards : []).filter(function (c) {
      return isCardDue(c, now);
    });
  }

  function generateFlashcardsOffline(note) {
    if (!note || !note.body) return [];
    var lines = String(note.body).split(/\r?\n/);
    var cards = [];
    var seenFront = {};
    var currentHeading = '';
    var pendingGroupBullets = [];

    function pushCard(front, back) {
      var f = String(front || '').trim();
      var b = String(back || '').trim();
      if (!f || !b || seenFront[f.toLowerCase()]) return;
      seenFront[f.toLowerCase()] = true;
      cards.push(createFlashcard({
        noteId: note.id,
        noteTitle: note.title,
        front: f,
        back: b
      }));
    }

    function flushGroup() {
      if (currentHeading && pendingGroupBullets.length >= 2 && cards.length < 10) {
        pushCard(
          note.title + ' — What are the ' + currentHeading + '?',
          pendingGroupBullets.slice(0, 5).map(function (x) { return '• ' + x; }).join('\n')
        );
      }
      pendingGroupBullets = [];
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) continue;

      // Heading line
      var headingMatch = raw.match(/^#{1,3}\s+(.+)$/) || (raw.length <= 44 && /:$/.test(raw) ? [raw, raw.slice(0, -1)] : null);
      if (headingMatch) {
        flushGroup();
        currentHeading = cleanLineText(headingMatch[1]);
        continue;
      }

      var clean = cleanLineText(raw);
      if (clean.length < 6) continue;

      // Explicit Q: ... / A: ... or Review: ...
      var qaMatch = clean.match(/^(?:Q|Question)\s*:\s*(.+?)\s*(?:\/|\|)?\s*(?:A|Answer)\s*:\s*(.+)$/i);
      if (qaMatch) {
        pushCard(qaMatch[1], qaMatch[2]);
        continue;
      }

      if (/^Q\s*:/i.test(clean) && i + 1 < lines.length) {
        var nextClean = cleanLineText(lines[i + 1]);
        if (/^A\s*:/i.test(nextClean)) {
          pushCard(clean.replace(/^Q\s*:\s*/i, ''), nextClean.replace(/^A\s*:\s*/i, ''));
          i += 1;
          continue;
        }
      }

      // Term: Definition pattern
      var defMatch = clean.match(/^([^:।]{3,42}):\s+(.{6,})$/);
      if (defMatch && !/^(Summary|Overview|Note|Review|Step \d+|Point \d+)$/i.test(defMatch[1].trim())) {
        pushCard('What is "' + defMatch[1].trim() + '"? (' + note.title + ')', defMatch[2].trim());
        pendingGroupBullets.push(clean);
        continue;
      }

      pendingGroupBullets.push(clean);

      // Build concise concept prompt from individual bullets
      var words = clean.split(/\s+/);
      if (words.length >= 4 && cards.length < 8) {
        var cue = words.slice(0, Math.min(4, Math.floor(words.length / 2))).join(' ');
        var prefix = currentHeading ? currentHeading + ': ' : '';
        pushCard(
          '[' + note.title + '] ' + prefix + 'Complete / explain: "' + cue + '..."',
          clean
        );
      }
    }
    flushGroup();

    if (!cards.length && cleanLineText(note.body)) {
      pushCard('Key takeaway from "' + note.title + '"?', cleanLineText(note.body).slice(0, 260));
    }

    return cards.slice(0, 10);
  }

  function extractJsonFromGemini(apiJson) {
    if (apiJson && apiJson.promptFeedback && apiJson.promptFeedback.blockReason) {
      throw new Error('Gemini blocked this request: ' + apiJson.promptFeedback.blockReason);
    }
    var cands = apiJson && apiJson.candidates;
    if (!Array.isArray(cands) || !cands.length) {
      throw new Error('Gemini returned no candidates.');
    }
    var parts = cands[0].content && Array.isArray(cands[0].content.parts) ? cands[0].content.parts : [];
    var raw = parts.map(function (p) { return p && p.text ? String(p.text) : ''; }).join('\n').trim();
    var cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
      return JSON.parse(cleaned);
    } catch (e) {
      var m = cleaned.match(/[\[{][\s\S]*[\]}]/);
      if (m) return JSON.parse(m[0]);
      throw new Error('Could not parse structured JSON from Gemini.');
    }
  }

  function buildFlashcardsGeminiBody(note, outputLanguage) {
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Write all flashcards in ' + outputLanguage + '.'
        : 'Match the language of the note.';
    var prompt = [
      'Generate 5 to 8 concise, high-retention study flashcards from the note below.',
      langRule,
      'Return ONLY valid JSON: { "cards": [ { "front": "Clear question or term", "back": "Concise accurate answer" } ] }',
      '',
      'Title: ' + (note.title || ''),
      'Content:\n' + (note.body || '')
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.35, responseMimeType: 'application/json' }
    };
  }

  function parseFlashcardsGeminiResponse(apiJson, note) {
    var data = extractJsonFromGemini(apiJson);
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.cards) ? data.cards : []);
    return list
      .filter(function (c) { return c && c.front && c.back; })
      .map(function (c) {
        return createFlashcard({
          noteId: note.id,
          noteTitle: note.title,
          front: c.front,
          back: c.back
        });
      });
  }

  function pickQuizTargetToken(sentence) {
    var tokens = sentence.split(/\s+/);
    var best = '';
    var bestIdx = -1;
    var stop = { about: 1, before: 1, after: 1, under: 1, should: 1, would: 1, could: 1, there: 1, these: 1, those: 1, their: 1 };
    for (var i = 0; i < tokens.length; i++) {
      var raw = tokens[i].replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
      if (raw.length >= 4 && !stop[raw.toLowerCase()]) {
        if (/\d/.test(raw) || raw.length > best.length) {
          best = raw;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) return null;
    var blanked = tokens.slice();
    blanked[bestIdx] = '_____';
    return { answer: best, masked: blanked.join(' ') };
  }

  function generateQuizOffline(note, allNotes) {
    if (!note || !note.body) return [];
    var lines = String(note.body)
      .split(/\r?\n/)
      .map(cleanLineText)
      .filter(function (l) {
        return l.length >= 10 && !/^(Summary|Key Points|Overview|Action Items|Notes):?$/i.test(l);
      });

    if (!lines.length) return [];

    // Pool candidate answers/words from current note and other notes
    var wordPool = [];
    var defPairs = [];
    var allSourceNotes = [note].concat(Array.isArray(allNotes) ? allNotes.filter(function (n) { return n.id !== note.id; }) : []);

    for (var nIdx = 0; nIdx < allSourceNotes.length; nIdx++) {
      var nLines = String(allSourceNotes[nIdx].body || '').split(/\r?\n/).map(cleanLineText);
      for (var lIdx = 0; lIdx < nLines.length; lIdx++) {
        var ln = nLines[lIdx];
        var dm = ln.match(/^([^:।]{3,36}):\s+(.{6,})$/);
        if (dm) defPairs.push({ term: dm[1].trim(), def: dm[2].trim(), full: ln });
        var ws = ln.split(/\s+/);
        for (var w = 0; w < ws.length; w++) {
          var cleanW = ws[w].replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
          if (cleanW.length >= 4 && wordPool.indexOf(cleanW) === -1) {
            wordPool.push(cleanW);
          }
        }
      }
    }

    var fallbackDistractors = ['None of the above', 'Unrelated process', 'Optional step only', 'Not mentioned in note'];
    var questions = [];

    for (var i = 0; i < lines.length && questions.length < 5; i++) {
      var line = lines[i];
      var defMatch = line.match(/^([^:।]{3,36}):\s+(.{6,})$/);

      var qText = '';
      var correct = '';
      var distractors = [];

      if (defMatch && defPairs.length >= 2) {
        qText = 'Which description best matches "' + defMatch[1].trim() + '"?';
        correct = defMatch[2].trim();
        for (var dp = 0; dp < defPairs.length && distractors.length < 3; dp++) {
          if (defPairs[dp].def !== correct && distractors.indexOf(defPairs[dp].def) === -1) {
            distractors.push(defPairs[dp].def);
          }
        }
      } else {
        var cloze = pickQuizTargetToken(line);
        if (!cloze) continue;
        qText = 'Fill in the blank (' + note.title + '):\n"' + cloze.masked + '"';
        correct = cloze.answer;
        for (var wp = 0; wp < wordPool.length && distractors.length < 3; wp++) {
          var candidate = wordPool[(wp + i * 3) % wordPool.length];
          if (candidate.toLowerCase() !== correct.toLowerCase() && distractors.indexOf(candidate) === -1) {
            distractors.push(candidate);
          }
        }
      }

      var fbIdx = 0;
      while (distractors.length < 3 && fbIdx < fallbackDistractors.length) {
        var fb = fallbackDistractors[fbIdx++];
        if (fb !== correct && distractors.indexOf(fb) === -1) distractors.push(fb);
      }

      var options = [correct].concat(distractors.slice(0, 3));
      // Deterministic rotation so correctIndex varies across questions
      var shift = (i + options.length) % options.length;
      var rotated = options.slice(shift).concat(options.slice(0, shift));
      var correctIndex = rotated.indexOf(correct);

      questions.push({
        id: 'mcq-' + i + '-' + Date.now().toString(36),
        question: qText,
        options: rotated,
        correctIndex: correctIndex,
        explanation: 'From "' + note.title + '": ' + line
      });
    }

    return questions;
  }

  function buildQuizGeminiBody(note, outputLanguage) {
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Write all questions, options, and explanations in ' + outputLanguage + '.'
        : 'Match the language of the note.';
    var prompt = [
      'Create 5 multiple-choice practice questions (4 options each) strictly based on the note below.',
      langRule,
      'Return ONLY valid JSON: { "questions": [ { "question": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "Brief explanation referencing the note" } ] }',
      '',
      'Title: ' + (note.title || ''),
      'Content:\n' + (note.body || '')
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.35, responseMimeType: 'application/json' }
    };
  }

  function parseQuizGeminiResponse(apiJson) {
    var data = extractJsonFromGemini(apiJson);
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.questions) ? data.questions : []);
    return list
      .filter(function (q) {
        return q && q.question && Array.isArray(q.options) && q.options.length >= 2;
      })
      .map(function (q, idx) {
        var opts = q.options.slice(0, 4).map(String);
        var correctIdx = Number(q.correctIndex);
        if (isNaN(correctIdx) || correctIdx < 0 || correctIdx >= opts.length) correctIdx = 0;
        return {
          id: 'mcq-ai-' + idx + '-' + Date.now().toString(36),
          question: String(q.question),
          options: opts,
          correctIndex: correctIdx,
          explanation: String(q.explanation || 'Grounded in your selected note.')
        };
      });
  }

  var api = {
    createFlashcard: createFlashcard,
    applySm2Review: applySm2Review,
    previewSm2Label: previewSm2Label,
    isCardDue: isCardDue,
    getDueCards: getDueCards,
    generateFlashcardsOffline: generateFlashcardsOffline,
    buildFlashcardsGeminiBody: buildFlashcardsGeminiBody,
    parseFlashcardsGeminiResponse: parseFlashcardsGeminiResponse,
    generateQuizOffline: generateQuizOffline,
    buildQuizGeminiBody: buildQuizGeminiBody,
    parseQuizGeminiResponse: parseQuizGeminiResponse
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.NotesBotStudy = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
