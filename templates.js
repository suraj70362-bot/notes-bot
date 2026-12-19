(function (global) {
  'use strict';

  var NOTE_COLORS = [
    { id: 'none', label: 'Default' },
    { id: 'indigo', label: 'Soft Indigo' },
    { id: 'sage', label: 'Calm Sage' },
    { id: 'amber', label: 'Warm Sand' },
    { id: 'rose', label: 'Muted Rose' },
    { id: 'sky', label: 'Pale Sky' },
    { id: 'violet', label: 'Soft Lavender' }
  ];

  var NOTE_STATUSES = [
    { id: 'to-study', label: 'To Study' },
    { id: 'studying', label: 'Studying' },
    { id: 'mastered', label: 'Mastered' }
  ];

  var NOTE_TEMPLATES = [
    {
      id: 'exam-revision',
      name: 'Exam Revision Notes',
      category: 'Study',
      color: 'indigo',
      tags: ['exam', 'revision'],
      title: 'Exam Revision: [Topic Name]',
      body:
        'Summary:\n' +
        '• Core concept in 2 clear sentences\n\n' +
        'Key Definitions & Formulas:\n' +
        '• Term 1: Definition or formula\n' +
        '• Term 2: Definition or formula\n\n' +
        'High-Yield Facts:\n' +
        '• Important date, exception, or comparison\n\n' +
        'Action Items:\n' +
        '- [ ] Solve 5 practice questions\n' +
        '- [ ] Review weak points tomorrow'
    },
    {
      id: 'meeting-notes',
      name: 'Meeting Notes',
      category: 'Work',
      color: 'sky',
      tags: ['meeting', 'work'],
      title: 'Meeting: [Topic / Team]',
      body:
        'Overview:\n' +
        '• Date & Attendees: [Today, Team]\n' +
        '• Goal: Main agenda item\n\n' +
        'Key Decisions:\n' +
        '• Decision 1\n' +
        '• Decision 2\n\n' +
        'Action Items:\n' +
        '- [ ] Owner — Follow-up task 1\n' +
        '- [ ] Owner — Share summary notes'
    },
    {
      id: 'daily-planner',
      name: 'Daily Planner',
      category: 'Personal',
      color: 'sage',
      tags: ['planner', 'daily'],
      title: 'Daily Plan — ' + new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      body:
        'Top 3 Priorities:\n' +
        '- [ ] Priority 1 (Most important)\n' +
        '- [ ] Priority 2\n' +
        '- [ ] Priority 3\n\n' +
        'Schedule & Errands:\n' +
        '• Morning: Focus block\n' +
        '• Afternoon: Meetings / calls\n' +
        '• Evening: Review & wind down\n\n' +
        'Quick Wins / Gratitude:\n' +
        '• One good thing today'
    },
    {
      id: 'cornell-study',
      name: 'Cornell Study Notes',
      category: 'Study',
      color: 'amber',
      tags: ['cornell', 'study'],
      title: 'Cornell Notes: [Chapter / Lecture]',
      body:
        'Cue Questions:\n' +
        '• Why does this concept matter?\n' +
        '• How does A differ from B?\n\n' +
        'Detailed Notes:\n' +
        '• Main idea 1 with brief explanation\n' +
        '• Main idea 2 with supporting example\n\n' +
        'Bottom Summary:\n' +
        '• 2-line takeaway in your own words'
    },
    {
      id: 'project-tracker',
      name: 'Project Tracker',
      category: 'Work',
      color: 'violet',
      tags: ['project', 'tracker'],
      title: 'Project: [Project Name]',
      body:
        'Objective:\n' +
        '• Clear target outcome & deadline\n\n' +
        'Milestones:\n' +
        '- [x] Phase 1: Initial plan\n' +
        '- [ ] Phase 2: Build & test\n' +
        '- [ ] Phase 3: Review & launch\n\n' +
        'Notes & Risks:\n' +
        '• Key dependency or blocker to watch'
    },
    {
      id: 'hindi-topic',
      name: 'Simple Hindi Topic Notes',
      category: 'Study',
      color: 'rose',
      tags: ['hindi', 'notes'],
      title: 'विषय: [टॉपिक का नाम]',
      body:
        'सारांश:\n' +
        '• मुख्य विषय को 2 सरल वाक्यों में समझें\n\n' +
        'मुख्य बिंदु:\n' +
        '• बिंदु 1: सरल व्याख्या और उदाहरण\n' +
        '• बिंदु 2: महत्वपूर्ण तथ्य या नियम\n\n' +
        'ज़रूरी काम:\n' +
        '- [ ] मुख्य बिंदुओं का दोहराव करें\n' +
        '- [ ] अभ्यास प्रश्न हल करें'
    }
  ];

  function extractWikiLinks(text) {
    if (!text) return [];
    var matches = String(text).match(/\[\[([^[\]\n]+?)\]\]/g) || [];
    var seen = {};
    var result = [];
    for (var i = 0; i < matches.length; i++) {
      var target = matches[i].slice(2, -2).trim();
      var key = target.toLowerCase();
      if (target && !seen[key]) {
        seen[key] = true;
        result.push(target);
      }
    }
    return result;
  }

  function findBacklinks(notes, targetNote) {
    if (!Array.isArray(notes) || !targetNote || !targetNote.title) return [];
    var targetTitle = String(targetNote.title).trim().toLowerCase();
    if (!targetTitle) return [];
    return notes.filter(function (n) {
      if (!n || n.id === targetNote.id) return false;
      var links = extractWikiLinks(n.body);
      return links.some(function (l) {
        return l.toLowerCase() === targetTitle;
      });
    });
  }

  function stripFormattingTokens(line) {
    return String(line || '')
      .replace(/^-\s*\[\s*[xX ]?\s*\]\s*/, '')
      .replace(/^[•*\-]\s+/, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\[\[([^[\]]+)\]\]/g, '$1')
      .trim();
  }

  function tokenizeQuery(text) {
    var stopwords = {
      the: 1, is: 1, a: 1, an: 1, of: 1, to: 1, in: 1, on: 1, for: 1, and: 1, or: 1,
      what: 1, how: 1, why: 1, when: 1, where: 1, who: 1, which: 1, from: 1, with: 1,
      are: 1, was: 1, were: 1, about: 1, this: 1, that: 1, kya: 1, kaise: 1, hai: 1,
      mein: 1, me: 1, ko: 1, ka: 1, ki: 1, ke: 1, क्या: 1, कैसे: 1, है: 1, में: 1, से: 1, को: 1
    };
    var words = String(text || '')
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(function (w) {
        return w.length >= 2 && !stopwords[w];
      });
    return words;
  }

  function answerFromSourcesOffline(question, sourceNotes) {
    var sources = Array.isArray(sourceNotes) ? sourceNotes : [];
    if (!sources.length) {
      return {
        answer: 'No Active Sources selected. Pick 1 or more notes first to ask source-grounded questions.',
        citations: []
      };
    }

    var tokens = tokenizeQuery(question);
    var scoredSnippets = [];

    for (var s = 0; s < sources.length; s++) {
      var note = sources[s];
      var lines = String(note.body || '').split(/\r?\n/);
      var currentSection = 'Overview';

      for (var i = 0; i < lines.length; i++) {
        var raw = lines[i].trim();
        if (!raw) continue;
        if (/^(?:#{1,3}\s+.+|[^:]{2,40}:)$/.test(raw) && raw.length < 48) {
          currentSection = raw.replace(/^#{1,3}\s+/, '').replace(/:$/, '').trim();
          continue;
        }
        var cleanLine = stripFormattingTokens(raw);
        if (cleanLine.length < 4) continue;

        var lowerLine = (cleanLine + ' ' + note.title + ' ' + currentSection).toLowerCase();
        var score = 0;
        for (var t = 0; t < tokens.length; t++) {
          if (lowerLine.indexOf(tokens[t]) !== -1) {
            score += cleanLine.toLowerCase().indexOf(tokens[t]) !== -1 ? 3 : 1;
          }
        }
        if (score > 0 || tokens.length === 0) {
          scoredSnippets.push({
            score: score,
            title: note.title,
            section: currentSection,
            text: cleanLine,
            noteId: note.id
          });
        }
      }
    }

    scoredSnippets.sort(function (a, b) { return b.score - a.score; });

    if (!scoredSnippets.length || (tokens.length > 0 && scoredSnippets[0].score === 0)) {
      return {
        answer:
          'I could not find an exact answer to "' + question + '" inside the ' + sources.length +
          ' selected source note(s). Try rephrasing or adding another source note.',
        citations: []
      };
    }

    var top = scoredSnippets.slice(0, 4);
    var answerLines = ['Based strictly on your selected source(s):', ''];
    var citations = [];
    for (var k = 0; k < top.length; k++) {
      var item = top[k];
      var citeLabel = '[Source: ' + item.title + ', ' + item.section + ']';
      answerLines.push('• ' + item.text + ' ' + citeLabel);
      citations.push({ title: item.title, section: item.section, quote: item.text, noteId: item.noteId });
    }

    return {
      answer: answerLines.join('\n'),
      citations: citations
    };
  }

  function buildSourcesContextBlock(sourceNotes) {
    return (sourceNotes || [])
      .map(function (n, idx) {
        var block = '--- SOURCE ' + (idx + 1) + ': "' + n.title + '" (Category: ' + (n.category || 'General') + ') ---\n';
        block += String(n.body || '').slice(0, 5000);
        if (n.rawSource) {
          block += '\n[Raw Source Reference]:\n' + String(n.rawSource).slice(0, 3500);
        }
        return block;
      })
      .join('\n\n');
  }

  function buildGroundedChatGeminiBody(question, sourceNotes, outputLanguage) {
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Answer in ' + outputLanguage + '.'
        : 'Answer in the language of the user question (English, Hindi, or Hinglish).';

    var prompt = [
      'You are Notes Bot answering strictly from the user\'s provided Active Sources.',
      'RULES:',
      '1. Use ONLY facts present in the Active Sources below. Do NOT invent external facts.',
      '2. If the answer is not in the sources, state clearly that the selected sources do not cover it.',
      '3. Cite every claim inline using the exact format: [Source: Exact Note Title, Section/Topic].',
      '4. ' + langRule,
      '',
      'USER QUESTION:',
      String(question || ''),
      '',
      'ACTIVE SOURCES:',
      buildSourcesContextBlock(sourceNotes)
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2 }
    };
  }

  function extractPlainGeminiText(apiJson) {
    if (apiJson && apiJson.promptFeedback && apiJson.promptFeedback.blockReason) {
      throw new Error('Gemini blocked this request: ' + apiJson.promptFeedback.blockReason);
    }
    var cands = apiJson && apiJson.candidates;
    if (!Array.isArray(cands) || !cands.length) {
      throw new Error('Gemini returned no response.');
    }
    var parts = cands[0].content && Array.isArray(cands[0].content.parts) ? cands[0].content.parts : [];
    return parts.map(function (p) { return p && p.text ? String(p.text) : ''; }).join('\n').trim();
  }

  function synthesizeNotesOffline(sourceNotes) {
    var sources = Array.isArray(sourceNotes) ? sourceNotes : [];
    if (!sources.length) {
      return {
        title: 'Multi-Note Synthesis',
        category: 'Study',
        tags: ['synthesis'],
        body: '• Select at least 1 note to synthesize.'
      };
    }
    var titles = sources.map(function (n) { return n.title; });
    var bullets = [];
    var tasks = [];
    var tagsSeen = { synthesis: true };

    for (var s = 0; s < sources.length; s++) {
      var n = sources[s];
      (n.tags || []).forEach(function (t) { tagsSeen[t] = true; });
      var lines = String(n.body || '').split(/\r?\n/);
      var picked = 0;
      for (var i = 0; i < lines.length; i++) {
        var raw = lines[i].trim();
        if (!raw || (/^(?:Summary|Key Points|Overview|Action Items|Notes)\s*:$/i.test(raw))) continue;
        var clean = stripFormattingTokens(raw);
        if (clean.length < 4) continue;
        if (/^-\s*\[\s*[xX ]?\s*\]/.test(raw)) {
          tasks.push('- [ ] ' + clean + ' [Source: ' + n.title + ']');
        } else if (picked < 4) {
          bullets.push('• ' + clean + ' [Source: ' + n.title + ']');
          picked += 1;
        }
      }
    }

    var bodyLines = [
      'Overview:',
      '• Combined ' + sources.length + ' notes: ' + titles.join(', '),
      '',
      'Synthesized Key Points:'
    ].concat(bullets.length ? bullets : ['• Review the selected source notes for details.']);

    if (tasks.length) {
      bodyLines.push('');
      bodyLines.push('Combined Action Items:');
      bodyLines = bodyLines.concat(tasks.slice(0, 8));
    }

    return {
      title: 'Synthesis: ' + (titles.length <= 2 ? titles.join(' + ') : titles[0] + ' & ' + (titles.length - 1) + ' more'),
      category: sources[0].category || 'Study',
      tags: Object.keys(tagsSeen).slice(0, 8),
      body: bodyLines.join('\n')
    };
  }

  function buildSynthesisGeminiBody(sourceNotes, outputLanguage) {
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Write the synthesis in ' + outputLanguage + '.'
        : 'Match the language of the source notes.';
    var prompt = [
      'Synthesize the following notes into ONE crystal-clear structured overview note.',
      langRule,
      'Include sections Overview:, Synthesized Key Points: (with [Source: Note Title] citations), Key Connections:, and Combined Action Items: (- [ ] ).',
      'Return ONLY valid JSON: { "title": "...", "category": "General|Personal|Work|Study|Shopping|Ideas", "tags": ["synthesis"], "body": "..." }',
      '',
      buildSourcesContextBlock(sourceNotes)
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, responseMimeType: 'application/json' }
    };
  }

  function explainSimplyOffline(note) {
    var title = note && note.title ? note.title : 'Note';
    var isHindi = /[\u0900-\u097F]/.test(title + ' ' + (note && note.body ? note.body : ''));
    var lines = String((note && note.body) || '')
      .split(/\r?\n/)
      .map(stripFormattingTokens)
      .filter(function (l) {
        return l.length >= 4 && !/^(Summary|Key Points|Overview|Action Items|Notes):?$/i.test(l);
      });

    var topPoints = lines.slice(0, 5);
    if (isHindi) {
      var hiOut = [
        'सरल शब्दों में (' + title + '):',
        '• आसान मतलब: यह नोट मुख्य रूप से "' + (topPoints[0] || title) + '" के बारे में बताता है।',
        '',
        'ज़रूरी बातें:'
      ];
      topPoints.forEach(function (pt, idx) {
        hiOut.push('• स्टेप ' + (idx + 1) + ': ' + pt);
      });
      hiOut.push('');
      hiOut.push('याद रखने की ट्रिक:');
      hiOut.push('• इसे अपने रोज़मर्रा के काम या उदाहरण से जोड़कर 1 मिनट दोहराएं।');
      return hiOut.join('\n');
    }

    var enOut = [
      'In Simple Words (' + title + '):',
      '• Big picture: Think of this note as focusing on "' + (topPoints[0] || title) + '".',
      '',
      'Easy Breakdown:'
    ];
    topPoints.forEach(function (pt, idx) {
      enOut.push('• Point ' + (idx + 1) + ': ' + pt);
    });
    enOut.push('');
    enOut.push('Quick Everyday Tip:');
    enOut.push('• Connect these points to a real-life example and review the first two items first.');
    return enOut.join('\n');
  }

  function buildExplainSimplyGeminiBody(note, outputLanguage) {
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Explain in simple ' + outputLanguage + '.'
        : 'Match the language of the note (simple Hindi, Hinglish, or simple English).';
    var prompt = [
      'Explain the following note in ultra-simple, beginner-friendly language (ELI5 style) with a relatable everyday example or analogy.',
      langRule,
      'Format clearly with sections: In Simple Words:, Easy Breakdown: (• bullets), and Everyday Example / Takeaway:.',
      '',
      'Title: ' + (note.title || ''),
      'Content:\n' + (note.body || '')
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4 }
    };
  }

  function generatePodcastScriptOffline(notes) {
    var list = Array.isArray(notes) ? notes : (notes ? [notes] : []);
    if (!list.length) return [];
    var first = list[0];
    var isHindi = /[\u0900-\u097F]/.test(first.title + ' ' + first.body);
    var points = [];

    for (var n = 0; n < list.length; n++) {
      var lines = String(list[n].body || '').split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var clean = stripFormattingTokens(lines[i]);
        if (clean.length >= 6 && !/^(Summary|Key Points|Overview|Action Items|Notes):?$/i.test(clean)) {
          points.push({ title: list[n].title, text: clean });
          if (points.length >= 6) break;
        }
      }
      if (points.length >= 6) break;
    }

    if (isHindi) {
      var hiTurns = [
        { speaker: 'Host A', text: 'नमस्ते! आज के नोट्स पॉडकास्ट रीकैप में हम "' + first.title + '" पर बात कर रहे हैं।' },
        { speaker: 'Host B', text: 'बिल्कुल, चलिए इसे आसान और छोटे हिस्सों में समझते हैं।' }
      ];
      points.forEach(function (pt, idx) {
        hiTurns.push({
          speaker: idx % 2 === 0 ? 'Host A' : 'Host B',
          text: (idx === 0 ? 'सबसे पहली बात: ' : 'और आगे देखें तो ') + pt.text + '।'
        });
      });
      hiTurns.push({ speaker: 'Host B', text: 'बहुत बढ़िया रीकैप! एक बार मुख्य काम ज़रूर चेक कर लें।' });
      return hiTurns;
    }

    var enTurns = [
      {
        speaker: 'Host A',
        text: 'Welcome back! Today we are doing a quick audio recap of ' +
          (list.length === 1 ? '"' + first.title + '".' : list.length + ' notes starting with "' + first.title + '".')
      },
      {
        speaker: 'Host B',
        text: 'Awesome — let us break down the core takeaways clearly so they stick.'
      }
    ];
    points.forEach(function (pt, idx) {
      enTurns.push({
        speaker: idx % 2 === 0 ? 'Host A' : 'Host B',
        text: (idx === 0 ? 'First up, ' : idx % 2 === 1 ? 'And building on that, ' : 'Another key point: ') + pt.text
      });
    });
    enTurns.push({
      speaker: 'Host B',
      text: 'That wraps up the key highlights. Great job reviewing your notes!'
    });
    return enTurns;
  }

  function buildPodcastGeminiBody(notes, outputLanguage) {
    var list = Array.isArray(notes) ? notes : [notes];
    var langRule =
      outputLanguage && outputLanguage !== 'auto'
        ? 'Write the dialogue in ' + outputLanguage + '.'
        : 'Match the language of the notes (English, Hindi, or Hinglish).';
    var prompt = [
      'Turn the following note(s) into a natural, engaging 2-speaker Audio Overview podcast script between Host A and Host B (6 to 10 short turns total).',
      langRule,
      'Format EVERY line strictly as:',
      'Host A: <spoken sentence>',
      'Host B: <spoken sentence>',
      '',
      buildSourcesContextBlock(list)
    ].join('\n');

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.5 }
    };
  }

  function parsePodcastTurns(rawText) {
    var lines = String(rawText || '').split(/\r?\n/);
    var turns = [];
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].trim().match(/^(Host\s*[AB]|Speaker\s*[12])\s*:\s*(.+)$/i);
      if (m) {
        var sp = /b|2/i.test(m[1]) ? 'Host B' : 'Host A';
        turns.push({ speaker: sp, text: stripFormattingTokens(m[2]) });
      }
    }
    if (!turns.length && String(rawText || '').trim()) {
      turns.push({ speaker: 'Host A', text: stripFormattingTokens(rawText) });
    }
    return turns;
  }

  var api = {
    NOTE_COLORS: NOTE_COLORS,
    NOTE_STATUSES: NOTE_STATUSES,
    NOTE_TEMPLATES: NOTE_TEMPLATES,
    extractWikiLinks: extractWikiLinks,
    findBacklinks: findBacklinks,
    answerFromSourcesOffline: answerFromSourcesOffline,
    buildGroundedChatGeminiBody: buildGroundedChatGeminiBody,
    extractPlainGeminiText: extractPlainGeminiText,
    synthesizeNotesOffline: synthesizeNotesOffline,
    buildSynthesisGeminiBody: buildSynthesisGeminiBody,
    explainSimplyOffline: explainSimplyOffline,
    buildExplainSimplyGeminiBody: buildExplainSimplyGeminiBody,
    generatePodcastScriptOffline: generatePodcastScriptOffline,
    buildPodcastGeminiBody: buildPodcastGeminiBody,
    parsePodcastTurns: parsePodcastTurns
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.NotesBotTemplates = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
