(function () {
  'use strict';

  var STORAGE_KEY = 'notes_bot_state_v1';
  var GEMINI_KEY_STORAGE = 'notes_bot_gemini_key_v1';
  var DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
  var MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
  var MAX_CHAT_HISTORY = 60;
  var CATEGORIES = ['General', 'Personal', 'Work', 'Study', 'Shopping', 'Ideas'];
  var PRESET_CONFIG = {
    'crystal-bullets': {
      label: 'Crystal Bullets',
      instruction:
        'Organize the content into crystal-clear structured notes with a concise Summary line, clean Key Points bullets (• ), Key Takeaways (• ), and Action Items (- [ ] ) where applicable.'
    },
    'quick-summary': {
      label: 'Quick Summary',
      instruction:
        'Create a crisp Quick Summary (2-3 sentences) followed by the top 3 to 6 concise Key Takeaways as bullet points (• ).'
    },
    'exam-qa': {
      label: 'Exam Q&A / Key Points',
      instruction:
        'Extract essential Exam Key Concepts & Definitions (• ) and create concise Exam Q&A revision pairs (• Q: ... / A: ...) covering the most testable facts.'
    },
    'detailed-study': {
      label: 'Detailed Study Notes',
      instruction:
        'Generate comprehensive Detailed Study Notes with clear section headings (Overview:, Core Concepts:, Examples & Details:, Key Takeaways:, Action Items:) and crisp indented-style bullet points (• ).'
    }
  };

  var memoryFallbackStorage = {};

  function safeStorageGet(key) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch (err) {
      return memoryFallbackStorage[key] || null;
    }
    return memoryFallbackStorage[key] || null;
  }

  function safeStorageSet(key, value) {
    memoryFallbackStorage[key] = value;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function safeStorageRemove(key) {
    delete memoryFallbackStorage[key];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
        return true;
      }
    } catch (err) {
      return false;
    }
    return false;
  }

  function getStoredGeminiKey() {
    var val = safeStorageGet(GEMINI_KEY_STORAGE);
    return val ? String(val).trim() : '';
  }

  function setStoredGeminiKey(key) {
    var trimmed = String(key || '').trim();
    if (!trimmed) {
      return safeStorageRemove(GEMINI_KEY_STORAGE);
    }
    return safeStorageSet(GEMINI_KEY_STORAGE, trimmed);
  }

  function clearStoredGeminiKey() {
    return safeStorageRemove(GEMINI_KEY_STORAGE);
  }

  function getSampleNotes() {
    var now = Date.now();
    return [
      {
        id: 'sample-en-1',
        title: 'Example: Weekend Grocery & Errands',
        body:
          '- [ ] Fresh vegetables, milk, and brown bread\n' +
          '- [ ] Pick up dry cleaning before 6:00 PM\n' +
          '- [ ] Call plumber regarding kitchen tap\n' +
          '• Carry reusable cloth bags near the door',
        category: 'Shopping',
        tags: ['example', 'groceries', 'errands'],
        color: 'sage',
        studyStatus: 'to-study',
        rawSource: '',
        pinned: true,
        isExample: true,
        createdAt: now - 3600000,
        updatedAt: now - 3600000
      },
      {
        id: 'sample-hi-1',
        title: 'उदाहरण: सुबह की दिनचर्या (Example)',
        body:
          '• सुबह 6:30 बजे उठना और 15 मिनट हल्का व्यायाम करना\n' +
          '• चाय के साथ 20 मिनट किताब पढ़ना\n' +
          '- [ ] आज के तीन ज़रूरी काम डायरी में लिखना\n' +
          '- [ ] रात 10:30 बजे से पहले फोन बंद करना\n' +
          '• देखें: [[Example: Weekend Grocery & Errands]]',
        category: 'Personal',
        tags: ['example', 'hindi', 'routine'],
        color: 'indigo',
        studyStatus: 'studying',
        rawSource: '',
        pinned: false,
        isExample: true,
        createdAt: now - 7200000,
        updatedAt: now - 7200000
      }
    ];
  }

  function createId(prefix) {
    return (prefix || 'n') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function containsDevanagari(text) {
    if (!text) return false;
    var matches = String(text).match(/[\u0900-\u097F]/g);
    if (!matches) return false;
    if (matches.length >= 2) return true;
    var letters = String(text).match(/[\p{L}]/gu);
    if (!letters || letters.length === 0) return matches.length > 0;
    return matches.length / letters.length >= 0.15;
  }

  function detectSpeechLang(text, availableVoices) {
    if (containsDevanagari(text)) {
      return 'hi-IN';
    }
    var voices = Array.isArray(availableVoices) ? availableVoices : [];
    var navLang =
      typeof navigator !== 'undefined' && navigator.language
        ? navigator.language.toLowerCase()
        : '';
    var hasEnIn = voices.some(function (v) {
      return v.lang && v.lang.toLowerCase() === 'en-in';
    });
    var hasEnUs = voices.some(function (v) {
      return v.lang && v.lang.toLowerCase() === 'en-us';
    });

    if (navLang === 'en-in' && hasEnIn) return 'en-IN';
    if (hasEnUs) return 'en-US';
    if (hasEnIn) return 'en-IN';
    return navLang === 'en-in' ? 'en-IN' : 'en-US';
  }

  function extractTags(text) {
    if (!text) return [];
    var matches = String(text).match(/#([\p{L}\p{M}\p{N}_-]+)/gu) || [];
    var seen = {};
    var result = [];
    for (var i = 0; i < matches.length; i++) {
      var tag = matches[i].slice(1).trim().toLowerCase();
      if (tag && !seen[tag]) {
        seen[tag] = true;
        result.push(tag);
      }
    }
    return result;
  }

  function parseTagInput(raw) {
    if (!raw) return [];
    var parts = String(raw).split(/[\s,]+/);
    var seen = {};
    var tags = [];
    for (var i = 0; i < parts.length; i++) {
      var clean = parts[i].replace(/^#+/, '').trim().toLowerCase();
      if (clean && !seen[clean]) {
        seen[clean] = true;
        tags.push(clean);
      }
    }
    return tags;
  }

  function inferCategory(text, explicitCategory) {
    if (explicitCategory && CATEGORIES.indexOf(explicitCategory) !== -1) {
      return explicitCategory;
    }
    var lower = String(text || '').toLowerCase();
    var tagMatch = lower.match(/#(shopping|work|study|ideas|personal|general)\b/);
    if (tagMatch) {
      return tagMatch[1].charAt(0).toUpperCase() + tagMatch[1].slice(1);
    }

    var rules = [
      { cat: 'Work', re: /(meeting|client|office|project|deadline|email|report|budget|team|sync|presentation|slides|work|मीटिंग|ऑफिस|ऑफ़िस|प्रोजेक्ट|ईमेल|रिपोर्ट|काम)/g },
      { cat: 'Shopping', re: /(grocery|groceries|buy|milk|bread|vegetable|sabzi|shop|shopping|market|store|दुकान|सब्ज़ी|सब्जी|दूध|खरीद|बाज़ार|बाजार)/g },
      { cat: 'Study', re: /(study|exam|homework|chapter|book|lecture|revision|syllabus|learn|course|पढ़ाई|परीक्षा|किताब|अध्याय|नोट्स|अभ्यास)/g },
      { cat: 'Ideas', re: /(idea|brainstorm|concept|startup|app|design|feature|plan|आइडिया|विचार|योजना)/g },
      { cat: 'Personal', re: /(home|mom|dad|family|doctor|gym|medicine|dawai|health|routine|morning|घर|परिवार|डॉक्टर|दवाई|व्यायाम|सुबह|सेहत)/g }
    ];

    var bestCat = 'General';
    var bestScore = 0;
    for (var i = 0; i < rules.length; i++) {
      var hits = lower.match(rules[i].re);
      var score = hits ? hits.length : 0;
      if (score > bestScore) {
        bestScore = score;
        bestCat = rules[i].cat;
      }
    }
    return bestCat;
  }

  function generateTitleFromText(text) {
    var cleaned = String(text || '')
      .replace(/#[\p{L}\p{M}\p{N}_-]+/gu, '')
      .replace(/^[\s•*\-]+(\[\s*[xX ]?\s*\])?\s*/gm, '')
      .trim();
    if (!cleaned) return 'Untitled Note';
    var firstLine = cleaned.split(/\r?\n/)[0].trim();
    firstLine = firstLine.replace(/^(key points|action items|summary|notes)\s*:\s*/i, '').trim();
    if (!firstLine) {
      var lines = cleaned.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
      firstLine = lines[1] || lines[0] || 'Untitled Note';
    }
    var words = firstLine.split(/\s+/);
    var title = words.slice(0, 7).join(' ');
    if (title.length > 54) {
      title = title.slice(0, 51).trim() + '...';
    } else if (words.length > 7) {
      title += '...';
    }
    return title || 'Untitled Note';
  }

  function stripMarkdownBold(str) {
    return String(str || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  }

  function cleanFillerPrefix(segment) {
    var s = stripMarkdownBold(segment).trim();
    s = s.replace(/^(\d+[.)]|\(\d+\)|[-•*+]+|\[\s*[xX ]?\s*\])\s*/, '').trim();
    var fillerRe = /^(basically|actually|so|well|uh+|umm+|like|also|then|and then|don't forget to|do not forget to|remember to|please|toh|phir|aur|matlab|yaani|यानी|मतलब|फिर|और|तो)\b[\s,:-]*/i;
    for (var i = 0; i < 3; i++) {
      var next = s.replace(fillerRe, '').trim();
      if (next === s) break;
      s = next;
    }
    return s.replace(/[,;]+$/, '').trim();
  }

  function isActionPoint(point) {
    var lower = point.toLowerCase();
    return /\b(need to|have to|must|should|call|email|send|buy|book|pay|finish|submit|check|schedule|remind|meet|review|bring|pick up|order|fix|clean|complete|write|prepare|karna|karni|karne|lena|leni|bhejna|bhejni|lana|lani|bharna|milna|padhna|likhna|jana|dena)\b/.test(lower) ||
      /(करना|करनी|करने|लेना|लेनी|भेजना|भेजनी|लाना|लानी|खरीदना|मिलना|भरना|पढ़ना|लिखना|बनाना|तैयार|जाना|देना|बताना|पूछना)/.test(point);
  }

  function capitalizePoint(str) {
    if (!str) return '';
    if (/^[a-z]/.test(str)) {
      return str.charAt(0).toUpperCase() + str.slice(1);
    }
    return str;
  }

  function structureRoughText(rawText, options) {
    var opts = options || {};
    var preset = opts.preset && PRESET_CONFIG[opts.preset] ? opts.preset : 'crystal-bullets';
    var normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
    var tags = extractTags(normalized);
    var withoutTags = normalized.replace(/#[\p{L}\p{M}\p{N}_-]+/gu, '').replace(/[ \t]+/g, ' ').trim();

    var explicitTitle = opts.titleHint ? String(opts.titleHint).trim() : '';
    var lines = withoutTags.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);

    if (!explicitTitle && lines.length >= 2 && lines[0].length <= 58 && /[:\-]$/.test(lines[0])) {
      explicitTitle = lines[0].replace(/[:\-]+$/, '').trim();
      lines = lines.slice(1);
    } else if (!explicitTitle && lines.length === 1) {
      var colonHeader = lines[0].match(/^([^:।.\n]{3,42}):\s+(.{16,})$/);
      if (colonHeader && !/^\d{1,2}$/.test(colonHeader[1].trim())) {
        explicitTitle = colonHeader[1].trim();
        lines = [colonHeader[2].trim()];
      }
    }

    var rawSegments = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      // Split numbered items embedded inside one line
      var preSplit = line.replace(/\s+(?=\d+[.)]\s+)/g, '\n');
      var subLines = preSplit.split('\n');
      for (var j = 0; j < subLines.length; j++) {
        var sub = subLines[j].trim();
        if (!sub) continue;

        // Split on sentence boundaries, semicolons, Hindi purna viram
        var sentParts = sub.split(/(?<=[.!?।;])\s+|\s*\|\|\s*/);
        for (var k = 0; k < sentParts.length; k++) {
          var part = sentParts[k].trim();
          if (!part) continue;

          // Further split dense clauses on connectors, action conjunctions, or comma-separated clauses/lists
          var connectorSplit = part.split(
            /\s*(?:,\s*(?:and|also|then|aur|phir|और|फिर)\s+|\s+(?:and then|aur phir|और फिर)\s+|\s+(?:and|aur|और)\s+(?=(?:buy|call|send|email|pay|book|review|check|finish|submit|bring|make|get|prepare|write|schedule|contact|meet|pick|order|fix|clean|complete|remind|need\s+to|have\s+to|must)\b)|(?<=.{12})\s+(?=(?:need\s+to|have\s+to)\b))\s*/i
          );
          for (var c = 0; c < connectorSplit.length; c++) {
            var piece = connectorSplit[c].trim();
            if (!piece) continue;
            var commaParts = piece.split(/\s*,\s*/).filter(Boolean);
            var shouldSplitCommas =
              (commaParts.length >= 3 && piece.length > 24) ||
              (commaParts.length === 2 &&
                commaParts[0].length >= 14 &&
                commaParts[1].length >= 14 &&
                commaParts[0].split(/\s+/).length >= 2 &&
                commaParts[1].split(/\s+/).length >= 2);
            var candidates = shouldSplitCommas ? commaParts : [piece];
            for (var m = 0; m < candidates.length; m++) {
              var cand = candidates[m].trim();
              if (!cand) continue;
              // Split Hindi/Hinglish/English compound tasks joined by "aur / और / and / फिर"
              var conjParts = cand.split(/\s+(?:aur|phir|और|फिर)\s+/i);
              if (
                conjParts.length > 1 &&
                conjParts.every(function (cp) { return cp.trim().length >= 12 && isActionPoint(cp); })
              ) {
                for (var cpIdx = 0; cpIdx < conjParts.length; cpIdx++) {
                  rawSegments.push(conjParts[cpIdx].trim());
                }
              } else {
                rawSegments.push(cand);
              }
            }
          }
        }
      }
    }

    var seen = {};
    var keyPoints = [];
    var actionItems = [];

    for (var sIdx = 0; sIdx < rawSegments.length; sIdx++) {
      var cleaned = cleanFillerPrefix(rawSegments[sIdx]);
      if (!cleaned || cleaned.length < 2) continue;
      // Remove trailing full stop on short bullets for crisp formatting
      if (cleaned.length < 90) {
        cleaned = cleaned.replace(/[.।]+$/, '').trim();
      }
      cleaned = capitalizePoint(cleaned);
      var dedupKey = cleaned.toLowerCase();
      if (seen[dedupKey]) continue;
      seen[dedupKey] = true;

      if (isActionPoint(cleaned)) {
        actionItems.push(cleaned);
      } else {
        keyPoints.push(cleaned);
      }
    }

    // Fallback if nothing parsed cleanly
    if (keyPoints.length === 0 && actionItems.length === 0 && withoutTags) {
      keyPoints.push(capitalizePoint(withoutTags));
    }

    var formattedLines = [];
    if (preset === 'quick-summary') {
      var allPoints = keyPoints.concat(actionItems);
      var topSummary = allPoints.slice(0, 2).join('; ');
      if (topSummary) {
        formattedLines.push('Quick Summary:');
        formattedLines.push('• ' + topSummary);
      }
      if (allPoints.length > 2) {
        formattedLines.push('');
        formattedLines.push('Key Takeaways:');
        for (var qs = 0; qs < Math.min(allPoints.length, 5); qs++) {
          formattedLines.push('• ' + allPoints[qs]);
        }
      }
    } else if (preset === 'exam-qa') {
      if (keyPoints.length > 0) {
        formattedLines.push('Key Concepts:');
        for (var ec = 0; ec < keyPoints.length; ec++) {
          formattedLines.push('• ' + keyPoints[ec]);
        }
      }
      var qaSource = keyPoints.length ? keyPoints : actionItems;
      if (qaSource.length > 0) {
        if (formattedLines.length) formattedLines.push('');
        formattedLines.push('Quick Revision Prompts:');
        for (var eq = 0; eq < Math.min(qaSource.length, 5); eq++) {
          formattedLines.push('• Review: ' + qaSource[eq]);
        }
      }
      if (actionItems.length > 0) {
        formattedLines.push('');
        formattedLines.push('Action Items:');
        for (var eai = 0; eai < actionItems.length; eai++) {
          formattedLines.push('- [ ] ' + actionItems[eai]);
        }
      }
    } else if (preset === 'detailed-study') {
      var lead = (keyPoints[0] || actionItems[0] || '').trim();
      if (lead) {
        formattedLines.push('Overview:');
        formattedLines.push('• ' + lead);
        formattedLines.push('');
      }
      if (keyPoints.length > 0) {
        formattedLines.push('Core Study Points:');
        for (var ds = 0; ds < keyPoints.length; ds++) {
          formattedLines.push('• ' + keyPoints[ds]);
        }
      }
      if (actionItems.length > 0) {
        if (formattedLines.length) formattedLines.push('');
        formattedLines.push('Action Items:');
        for (var dai = 0; dai < actionItems.length; dai++) {
          formattedLines.push('- [ ] ' + actionItems[dai]);
        }
      }
    } else {
      if (keyPoints.length > 0 && actionItems.length > 0) {
        formattedLines.push('Key Points:');
        for (var kp = 0; kp < keyPoints.length; kp++) {
          formattedLines.push('• ' + keyPoints[kp]);
        }
        formattedLines.push('');
        formattedLines.push('Action Items:');
        for (var ai = 0; ai < actionItems.length; ai++) {
          formattedLines.push('- [ ] ' + actionItems[ai]);
        }
      } else if (actionItems.length > 0) {
        for (var a = 0; a < actionItems.length; a++) {
          formattedLines.push('- [ ] ' + actionItems[a]);
        }
      } else {
        for (var p = 0; p < keyPoints.length; p++) {
          formattedLines.push('• ' + keyPoints[p]);
        }
      }
    }

    var body = formattedLines.join('\n').trim();
    var title = explicitTitle || generateTitleFromText(keyPoints[0] || actionItems[0] || withoutTags);
    var category = inferCategory(normalized, opts.category);

    return {
      title: title,
      body: body,
      tags: tags,
      category: category,
      bulletCount: keyPoints.length + actionItems.length
    };
  }

  function looksLikeRoughText(text) {
    var t = String(text || '').trim();
    if (!t) return false;
    var lines = t.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    if (lines.length >= 2) return true;
    if (t.length >= 90) {
      var delimiters = t.match(/[.!?;।,]/g) || [];
      var endsLikeQuestion = /\?$/.test(t) && delimiters.length <= 1;
      if (!endsLikeQuestion && delimiters.length >= 2) return true;
      if (t.length >= 130 && !endsLikeQuestion) return true;
    }
    return false;
  }

  function parseBotCommand(rawInput) {
    var text = String(rawInput || '').trim();
    if (!text) return { intent: 'empty' };
    var lower = text.toLowerCase();

    // 1. Audio control commands
    if (/^(stop|stop reading|stop audio|band karo|roko|chup|चुप|रोको|बंद करो|आवाज़ बंद)$/i.test(text)) {
      return { intent: 'audio_stop' };
    }
    if (/^(pause|pause audio|ruko|रुको)$/i.test(text)) {
      return { intent: 'audio_pause' };
    }
    if (/^(resume|continue|aage padho|आगे पढ़ो)$/i.test(text)) {
      return { intent: 'audio_resume' };
    }

    // 2. Help commands
    if (/^(\?|help|commands|menu|what can you do|madad|sahayata|kaise use kare|kya kar sakte ho|hindi madad|मदद|सहायता|हिंदी मदद|कमांड्स|क्या कर सकते हो)$/i.test(text)) {
      var isHindiHelp = /(मदद|सहायता|कमांड्स|क्या कर सकते|hindi madad)/i.test(text);
      return { intent: 'help', lang: isHindiHelp ? 'hi' : 'en' };
    }

    // 3. Explicit format / rough text structuring commands (longest prefixes first)
    var formatMatch = text.match(
      /^(?:isko\s+format\s+karo|format\s+karo|format\s+text|structure\s+this|clean\s+karo|clean\s*up|make\s+bullet\s+points|make\s+notes|turn\s+into\s+notes|bullet\s+points?|bullets?\s+banao|points\s+me(?:in)?\s+likho|notes\s+banao|summary\s+banao|sahi\s+se\s+likho|(?:बुलेट्स|बुलेट)\s*बनाओ|पॉइंट्स\s*(?:में\s*लिखो|बनाओ)|साफ\s*नोट\s*बनाओ|साफ\s*करो|सारांश\s*बनाओ|नोट्स\s*बनाओ|व्यवस्थित\s*करो|format|structure|clean|summarize|summary|bullets?|organize)(?:\s*[:\-]\s*|\s+)([\s\S]*)$/i
    );
    if (formatMatch) {
      return { intent: 'format', payload: formatMatch[1].trim() };
    }
    if (/^(?:format|format\s+karo|structure|clean\s*up|clean\s+karo|summarize|bullets?|bullet\s+points?|bullets?\s+banao|notes\s+banao|(?:बुलेट्स|बुलेट)\s*बनाओ|साफ\s*नोट\s*बनाओ)$/i.test(text)) {
      return { intent: 'format', payload: '' };
    }

    // 4. Delete commands (longest prefixes first)
    var delPrefix = text.match(
      /^(?:note\s+delete\s+karo|note\s+hatao|delete\s+karo|delete\s+note|remove\s+note|mita\s*do|नोट\s*डिलीट\s*करो|नोट\s*हटाओ|डिलीट\s*करो|हटाओ|मिटाओ|delete|remove|del|hatao)(?:\s*[:\-]\s*|\s+)([\s\S]+)$/i
    );
    if (delPrefix) {
      return { intent: 'delete', query: delPrefix[1].trim() };
    }
    var delSuffix = text.match(/^(.+?)\s+(?:delete\s+karo|hatao|mita\s*do|हटाओ|डिलीट\s*करो|मिटाओ)$/i);
    if (delSuffix) {
      return { intent: 'delete', query: delSuffix[1].trim() };
    }
    if (/^(?:delete|remove|delete\s+karo|hatao|हटाओ|डिलीट\s*करो)$/i.test(text)) {
      return { intent: 'delete', query: '' };
    }

    // 5. Read Aloud commands
    if (/^(?:read(?:\s+(?:latest|last|aloud))?(?:\s+note)?|speak\s+latest|play\s+latest|padho|sunao|latest\s+(?:note\s+)?(?:padho|sunao)|last\s+note\s+(?:padho|sunao)|aakhri\s+note\s+(?:padho|sunao)|padh\s*ke\s*sunao|bol\s*ke\s*sunao|पढ़ो|सुनाओ|ताज़ा\s*नोट\s*(?:पढ़ो|सुनाओ)|आखिरी\s*नोट\s*(?:पढ़ो|सुनाओ)|नया\s*नोट\s*(?:पढ़ो|सुनाओ)|पढ़कर\s*सुनाओ)$/i.test(text)) {
      return { intent: 'read', query: '' };
    }
    var readPrefix = text.match(
      /^(?:read\s+note|read|speak|play|padho|sunao|पढ़ो|सुनाओ)(?:\s*[:\-]\s*|\s+)([\s\S]+)$/i
    );
    if (readPrefix) {
      var rQuery = readPrefix[1].trim();
      if (/^(?:latest|last|latest note|last note|aakhri|taaza|ताज़ा|आखिरी)$/i.test(rQuery)) {
        rQuery = '';
      }
      return { intent: 'read', query: rQuery };
    }
    var readSuffix = text.match(/^(.+?)\s+(?:padh\s*ke\s*sunao|padho|sunao|पढ़कर\s*सुनाओ|पढ़ो|सुनाओ)$/i);
    if (readSuffix) {
      return { intent: 'read', query: readSuffix[1].trim() };
    }

    // 6. Search commands (longest prefixes first)
    var searchPrefix = text.match(
      /^(?:search\s+karo|search\s+notes?|find\s+karo|find\s+notes?|show\s+notes\s+(?:about|for)|notes\s+about|look\s*up|सर्च\s*करो|खोजो|ढूंढो|search|find|filter|dhundo|khojo)(?:\s*[:\-]\s*|\s+)([\s\S]+)$/i
    );
    if (searchPrefix) {
      return { intent: 'search', query: searchPrefix[1].trim() };
    }
    var searchSuffix = text.match(/^(.+?)\s+(?:wale\s+notes|ke\s+notes|वाले\s+(?:नोट्स|नोट)|के\s+(?:नोट्स|नोट))$/i);
    if (searchSuffix) {
      return { intent: 'search', query: searchSuffix[1].trim() };
    }
    if (/^#[\p{L}\p{M}\p{N}_-]+$/u.test(text)) {
      return { intent: 'search', query: text };
    }
    if (/^(?:search|find|dhundo|khojo|खोजो|ढूंढो)$/i.test(text)) {
      return { intent: 'search', query: '' };
    }

    // 7. List notes commands
    if (/^(?:list(?:\s+notes)?|show(?:\s+all)?\s+notes|all\s+notes|my\s+notes|notes|pinned(?:\s+notes)?|recent(?:\s+notes)?|saare\s+notes(?:\s+dikhao)?|sab(?:hi)?\s+notes(?:\s+dikhao)?|mere\s+notes(?:\s+dikhao)?|notes\s+dikhao|list\s+dikhao|pinned(?:\s+notes)?\s+dikhao|सभी\s+(?:नोट्स|नोट)(?:\s+दिखाओ)?|सारे\s+(?:नोट्स|नोट)(?:\s+दिखाओ)?|मेरे\s+(?:नोट्स|नोट)(?:\s+दिखाओ)?|(?:नोट्स|नोट)\s+दिखाओ|लिस्ट\s+दिखाओ|पिन\s+(?:किए\s+)?(?:नोट्स|नोट)(?:\s+दिखाओ)?)$/i.test(text)) {
      var listFilter = /pinned|पिन/i.test(text) ? 'pinned' : '';
      return { intent: 'list', filter: listFilter };
    }
    var listPrefix = text.match(/^(?:list|show)\s+(#[\p{L}\p{M}\p{N}_-]+|[a-z]+)\s+notes?$/iu);
    if (listPrefix) {
      return { intent: 'list', filter: listPrefix[1].toLowerCase() };
    }

    // 8. Save / Create note commands (longest prefixes first)
    var savePrefix = text.match(
      /^(?:note\s+save\s+karo|save\s+karo|save\s+note|create\s+note|new\s+note|add\s+note|add\s+karo|note\s+likho|naya\s+note|note\s+banao|yaad\s+rakhna|yaad\s+dilana|remember\s+to|नोट\s+सेव\s+करो|सेव\s+करो|नोट\s+लिखो|नया\s+नोट|नोट\s+बनाओ|याद\s+रखना|याद\s+दिलाना|लिखो|save|create|add|note|remember|likho)(?:\s*[:\-]\s*|\s+)([\s\S]+)$/i
    );
    if (savePrefix) {
      return { intent: 'save', payload: savePrefix[1].trim() };
    }
    if (/^(?:save|save\s+note|create\s+note|new\s+note|add\s+note|save\s+karo|likho|नोट\s+सेव\s+करो|सेव\s+करो|नोट\s+लिखो)$/i.test(text)) {
      return { intent: 'save', payload: '' };
    }

    // 9. Greetings / polite chat
    if (/^(hi+|hello+|hey+|namaste|namaskar|hii+|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|shukriya|dhanyawad|नमस्ते|धन्यवाद|शुक्रिया)[!.\s]*$/i.test(lower)) {
      return { intent: 'greeting' };
    }

    // 10. Direct rough text paste auto-detection
    if (looksLikeRoughText(text)) {
      return { intent: 'format_auto', payload: text };
    }

    return { intent: 'unknown', payload: text };
  }

  function cleanTextForSpeech(text) {
    return String(text || '')
      .replace(/^-\s*\[\s*[xX]?\s*\]\s*/gm, '')
      .replace(/^[•*\-]\s+/gm, '')
      .replace(/#([\p{L}\p{M}\p{N}_-]+)/gu, '$1')
      .replace(/[*_`~]/g, '')
      .replace(/\n{2,}/g, '. ')
      .replace(/\n/g, '. ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function splitIntoSpeechChunks(text, maxLen) {
    var limit = maxLen || 190;
    var clean = cleanTextForSpeech(text);
    if (!clean) return [];
    var sentences = clean.split(/(?<=[.!?।])\s+/);
    var chunks = [];
    var current = '';

    for (var i = 0; i < sentences.length; i++) {
      var s = sentences[i].trim();
      if (!s) continue;
      if (s.length > limit) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        var words = s.split(/\s+/);
        var buf = '';
        for (var w = 0; w < words.length; w++) {
          if ((buf + ' ' + words[w]).trim().length > limit && buf) {
            chunks.push(buf.trim());
            buf = words[w];
          } else {
            buf = (buf + ' ' + words[w]).trim();
          }
        }
        if (buf) chunks.push(buf.trim());
      } else if ((current + ' ' + s).trim().length > limit && current) {
        chunks.push(current.trim());
        current = s;
      } else {
        current = (current + ' ' + s).trim();
      }
    }
    if (current) chunks.push(current.trim());
    return chunks;
  }

  function formatNoteAsMarkdown(note) {
    var lines = ['# ' + note.title];
    var meta = ['Category: ' + (note.category || 'General')];
    if (note.pinned) meta.push('Pinned: Yes');
    if (note.tags && note.tags.length) {
      meta.push('Tags: ' + note.tags.map(function (t) { return '#' + t; }).join(' '));
    }
    meta.push('Updated: ' + new Date(note.updatedAt).toLocaleString());
    lines.push('_' + meta.join(' | ') + '_');
    lines.push('');
    lines.push(note.body);
    return lines.join('\n');
  }

  function formatNoteAsText(note) {
    var lines = [note.title, new Array(Math.min(note.title.length, 40) + 1).join('=')];
    lines.push('Category: ' + (note.category || 'General') + (note.pinned ? ' [PINNED]' : ''));
    if (note.tags && note.tags.length) {
      lines.push('Tags: ' + note.tags.map(function (t) { return '#' + t; }).join(', '));
    }
    lines.push('Updated: ' + new Date(note.updatedAt).toLocaleString());
    lines.push('');
    lines.push(note.body);
    return lines.join('\n');
  }

  function searchNotesList(notes, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return notes.slice();
    var cleanTag = q.startsWith('#') ? q.slice(1) : q;
    return notes.filter(function (n) {
      var inTitle = n.title.toLowerCase().indexOf(q) !== -1;
      var inBody = n.body.toLowerCase().indexOf(q) !== -1;
      var inCat = (n.category || '').toLowerCase().indexOf(q) !== -1;
      var inTags = (n.tags || []).some(function (t) {
        return t.toLowerCase().indexOf(cleanTag) !== -1;
      });
      return inTitle || inBody || inCat || inTags;
    });
  }

  function sortNotesList(notes, mode) {
    var copy = notes.slice();
    copy.sort(function (a, b) {
      if (mode === 'pinned-newest') {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      }
      if (mode === 'oldest') return a.createdAt - b.createdAt;
      if (mode === 'title') return a.title.localeCompare(b.title);
      return b.updatedAt - a.updatedAt;
    });
    return copy;
  }

  function sanitizeFilename(name) {
    var clean = String(name || 'notes-export')
      .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase();
    return clean.slice(0, 48) || 'notes-export';
  }

  function formatFileSize(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(/\.0$/, '') + ' KB';
    return (n / (1024 * 1024)).toFixed(2).replace(/0$/, '').replace(/\.0$/, '') + ' MB';
  }

  function getFileExtension(filename) {
    var m = String(filename || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function validateUploadFile(file) {
    if (!file || !file.name) {
      return { ok: false, reason: 'No file selected.' };
    }
    if (typeof file.size === 'number' && file.size > MAX_UPLOAD_BYTES) {
      return {
        ok: false,
        reason: 'File is too large (' + formatFileSize(file.size) + '). Maximum supported size is 10 MB.'
      };
    }
    var ext = getFileExtension(file.name);
    var mime = String(file.type || '').toLowerCase();
    var textExts = ['txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm', 'log', 'xml', 'yaml', 'yml'];

    if (ext === 'pdf' || mime === 'application/pdf') {
      return {
        ok: true,
        kind: 'pdf',
        ext: 'pdf',
        badge: 'PDF',
        sizeLabel: formatFileSize(file.size)
      };
    }
    if (
      textExts.indexOf(ext) !== -1 ||
      mime.indexOf('text/') === 0 ||
      mime === 'application/json' ||
      mime === 'application/csv' ||
      mime === 'application/xml'
    ) {
      var badge = (ext || 'txt').toUpperCase().slice(0, 4);
      return {
        ok: true,
        kind: 'text',
        ext: ext || 'txt',
        badge: badge,
        sizeLabel: formatFileSize(file.size)
      };
    }
    return {
      ok: false,
      reason: 'Unsupported file type "' + (ext ? '.' + ext : mime || 'binary') + '". Please upload .pdf, .txt, .md, .csv, .json, or .html.'
    };
  }

  function makeSourceTags(filename, ext) {
    var base = String(filename || 'file')
      .replace(/\.[^.]+$/, '')
      .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 32);
    var tags = [];
    if (ext) tags.push(ext.toLowerCase());
    if (base) tags.push(base + (ext ? '-' + ext.toLowerCase() : ''));
    return tags;
  }

  function preprocessTextFileContent(rawText, ext) {
    var text = String(rawText || '').replace(/\r\n/g, '\n');
    if (ext === 'html' || ext === 'htm') {
      text = text
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
    } else if (ext === 'json') {
      try {
        var parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          text = parsed
            .map(function (item) {
              return typeof item === 'string' ? item : JSON.stringify(item);
            })
            .join('\n');
        } else if (parsed && typeof parsed === 'object') {
          text = Object.keys(parsed)
            .map(function (k) {
              var val = parsed[k];
              return k + ': ' + (typeof val === 'string' ? val : JSON.stringify(val));
            })
            .join('\n');
        }
      } catch (e) {
        // Keep raw text if invalid JSON
      }
    } else if (ext === 'csv') {
      var rows = text.split('\n').map(function (r) { return r.trim(); }).filter(Boolean);
      if (rows.length >= 2) {
        var headers = rows[0].split(',').map(function (h) { return h.trim().replace(/^"|"$/g, ''); });
        text = rows
          .slice(1)
          .map(function (row) {
            var cols = row.split(',').map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
            return cols
              .map(function (val, idx) {
                return headers[idx] ? headers[idx] + ': ' + val : val;
              })
              .filter(Boolean)
              .join(' | ');
          })
          .join('\n');
      }
    }
    return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function buildGeminiEndpoint(model) {
    var cleanModel = String(model || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    return 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cleanModel) + ':generateContent';
  }

  function buildGeminiPromptInstruction(options) {
    var opts = options || {};
    var presetKey = opts.preset && PRESET_CONFIG[opts.preset] ? opts.preset : 'crystal-bullets';
    var presetInfo = PRESET_CONFIG[presetKey];
    var lang = opts.outputLanguage && opts.outputLanguage !== 'auto' ? opts.outputLanguage : '';

    var lines = [
      'You are Notes Bot, a crystal-clear note-taking assistant.',
      'Style Preset: ' + presetInfo.label + '.',
      presetInfo.instruction,
      lang
        ? 'Write the entire note (title and body) in ' + lang + '.'
        : 'Match the primary language of the user input or document (English, Hindi in Devanagari, or Hinglish).',
      'Formatting rules for the "body" string:',
      '- Use clean section headings ending with a colon, e.g. Summary:, Key Points:, Key Takeaways:, Action Items:, or Exam Q&A:.',
      '- Use "• " for bullet points and "- [ ] " for actionable tasks/to-dos.',
      '- Keep bullets concise, factual, easy to scan on mobile, and free of noisy **bold** markdown wrappers.',
      'Return ONLY valid JSON with this exact shape:',
      '{ "title": "Short descriptive title", "category": "General|Personal|Work|Study|Shopping|Ideas", "tags": ["tag1", "tag2"], "body": "Formatted sections and bullets" }'
    ];
    if (opts.sourceFilename) {
      lines.push('Source file name: ' + opts.sourceFilename);
    }
    if (opts.userInstruction) {
      lines.push('Additional user request: ' + opts.userInstruction);
    }
    return lines.join('\n');
  }

  function buildGeminiRequestBody(options) {
    var opts = options || {};
    var instruction = buildGeminiPromptInstruction(opts);
    var parts = [];

    if (opts.filePayload && opts.filePayload.kind === 'pdf' && opts.filePayload.base64) {
      parts.push({ text: instruction });
      parts.push({
        inline_data: {
          mime_type: 'application/pdf',
          data: opts.filePayload.base64
        }
      });
    } else {
      var combined = instruction + '\n\nContent to convert into notes:\n' + String(opts.promptText || '');
      parts.push({ text: combined });
    }

    return {
      contents: [{ role: 'user', parts: parts }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json'
      }
    };
  }

  function normalizeBulletLines(bodyText) {
    return String(bodyText || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(function (line) {
        var t = line.trimRight();
        if (/^\s*[-*+]\s+\[\s*[xX ]?\s*\]\s+/.test(t)) {
          return t.replace(/^\s*[-*+]\s+\[\s*([xX ]?)\s*\]\s+/, function (_, mark) {
            return (mark && mark.toLowerCase() === 'x' ? '- [x] ' : '- [ ] ');
          });
        }
        if (/^\s*[-*]\s+/.test(t)) {
          return t.replace(/^\s*[-*]\s+/, '• ');
        }
        return stripMarkdownBold(t);
      })
      .join('\n')
      .trim();
  }

  function parseGeminiNoteResponse(apiResponseJson, fallbackTitle, sourceTags) {
    if (apiResponseJson && apiResponseJson.promptFeedback && apiResponseJson.promptFeedback.blockReason) {
      throw new Error('Gemini blocked this request: ' + apiResponseJson.promptFeedback.blockReason);
    }
    var candidates = apiResponseJson && apiResponseJson.candidates;
    if (!Array.isArray(candidates) || !candidates.length) {
      throw new Error('Gemini returned no candidates.');
    }
    var content = candidates[0].content;
    var parts = content && Array.isArray(content.parts) ? content.parts : [];
    var rawText = parts
      .map(function (p) { return p && p.text ? String(p.text) : ''; })
      .join('\n')
      .trim();

    if (!rawText) {
      throw new Error('Gemini returned an empty response.');
    }

    var cleanedJsonText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    var parsed = null;
    try {
      parsed = JSON.parse(cleanedJsonText);
    } catch (e) {
      var braceMatch = cleanedJsonText.match(/\{[\s\S]*\}/);
      if (braceMatch) {
        try {
          parsed = JSON.parse(braceMatch[0]);
        } catch (innerErr) {
          parsed = null;
        }
      }
    }

    var extraTags = Array.isArray(sourceTags) ? sourceTags : [];
    var mergeTags = function (list) {
      var seen = {};
      var merged = [];
      var combined = (Array.isArray(list) ? list : []).concat(extraTags);
      for (var i = 0; i < combined.length; i++) {
        var tag = String(combined[i] || '').replace(/^#+/, '').trim().toLowerCase();
        if (tag && !seen[tag]) {
          seen[tag] = true;
          merged.push(tag);
        }
      }
      return merged;
    };

    if (parsed && typeof parsed === 'object' && parsed.body) {
      var title = stripMarkdownBold(parsed.title || '').trim() || fallbackTitle || generateTitleFromText(parsed.body);
      var body = normalizeBulletLines(parsed.body);
      var category = CATEGORIES.indexOf(parsed.category) !== -1
        ? parsed.category
        : inferCategory(title + ' ' + body);
      return {
        title: title,
        body: body,
        category: category,
        tags: mergeTags(parsed.tags)
      };
    }

    // Fallback when Gemini returns plain markdown text instead of JSON
    var mdLines = rawText.split(/\r?\n/);
    var extractedTitle = fallbackTitle || '';
    if (mdLines.length && /^#{1,3}\s+/.test(mdLines[0])) {
      extractedTitle = stripMarkdownBold(mdLines[0].replace(/^#{1,3}\s+/, '')).trim();
      mdLines = mdLines.slice(1);
    }
    var fallbackBody = normalizeBulletLines(mdLines.join('\n'));
    return {
      title: extractedTitle || generateTitleFromText(fallbackBody),
      body: fallbackBody || normalizeBulletLines(rawText),
      category: inferCategory((extractedTitle || '') + ' ' + fallbackBody),
      tags: mergeTags([])
    };
  }

  function classifyGeminiError(status, errBodyText, errObj) {
    var apiMsg = '';
    if (errBodyText) {
      try {
        var parsedErr = JSON.parse(errBodyText);
        if (parsedErr && parsedErr.error && parsedErr.error.message) {
          apiMsg = String(parsedErr.error.message);
        }
      } catch (e) {
        apiMsg = String(errBodyText).slice(0, 160);
      }
    }

    if (!status && errObj) {
      return 'Network error while reaching Gemini API. Check internet connectivity or clear the key to use offline mode.';
    }
    if (status === 400) {
      return 'Bad request (400): ' + (apiMsg || 'Check the selected model name or uploaded file format.');
    }
    if (status === 401 || status === 403) {
      return 'Invalid or unauthorized Gemini API key (' + status + '). Please verify your key in AI Settings.';
    }
    if (status === 404) {
      return 'Model not found (404): ' + (apiMsg || 'Select gemini-2.5-flash or check your custom model name.');
    }
    if (status === 429) {
      return 'Rate limit or quota exceeded (429). Wait a moment and retry, or switch to gemini-2.5-flash.';
    }
    return 'Gemini API error (' + status + '): ' + (apiMsg || 'Unexpected response.');
  }

  function callGeminiGenerate(params) {
    var apiKey = String(params.apiKey || '').trim();
    if (!apiKey) {
      return Promise.reject(new Error('Gemini API key is not configured.'));
    }
    var fetchImpl = params.fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!fetchImpl) {
      return Promise.reject(new Error('Fetch API is unavailable in this environment.'));
    }
    var endpoint = buildGeminiEndpoint(params.model);
    return fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(params.requestBody)
    }).then(
      function (response) {
        if (!response.ok) {
          return response.text().then(function (txt) {
            var err = new Error(classifyGeminiError(response.status, txt));
            err.status = response.status;
            err.isApiError = true;
            throw err;
          });
        }
        return response.json();
      },
      function (networkErr) {
        if (networkErr && networkErr.isApiError) throw networkErr;
        var wrapped = new Error(classifyGeminiError(0, '', networkErr));
        wrapped.isNetworkError = true;
        throw wrapped;
      }
    );
  }

  function dedupeAttachmentQueue(queue, candidate) {
    var list = Array.isArray(queue) ? queue.slice() : [];
    if (!candidate || !candidate.name) return { added: false, queue: list };
    var key = String(candidate.name).toLowerCase() + ':' + Number(candidate.size || 0);
    var exists = list.some(function (item) {
      return (String(item.name).toLowerCase() + ':' + Number(item.size || 0)) === key;
    });
    if (exists) return { added: false, queue: list };
    list.push(candidate);
    return { added: true, queue: list };
  }

  function isCombinedPayloadSafe(attachments) {
    var list = Array.isArray(attachments) ? attachments : [];
    var totalBytes = 0;
    var pdfCount = 0;
    for (var i = 0; i < list.length; i++) {
      totalBytes += Number(list[i].size) || 0;
      if (list[i].kind === 'pdf') pdfCount += 1;
    }
    return pdfCount <= 4 && totalBytes <= 4 * 1024 * 1024;
  }

  function buildCombinedGeminiRequestBody(opts) {
    var options = opts || {};
    var attachments = Array.isArray(options.attachments) ? options.attachments : [];
    var fileNames = attachments.map(function (a) { return a.name; });
    var instruction = buildGeminiPromptInstruction({
      preset: options.preset,
      outputLanguage: options.outputLanguage,
      userInstruction:
        (options.userInstruction ? options.userInstruction + ' ' : '') +
        'Synthesize ALL ' + attachments.length + ' attached files (' + fileNames.join(', ') +
        ') into ONE cohesive, well-structured note citing source filenames where helpful.'
    });

    var parts = [{ text: instruction }];
    for (var i = 0; i < attachments.length; i++) {
      var att = attachments[i];
      if (att.kind === 'pdf' && att.base64) {
        parts.push({ text: '\n--- Attached PDF File: ' + att.name + ' ---' });
        parts.push({
          inline_data: {
            mime_type: 'application/pdf',
            data: att.base64
          }
        });
      } else if (att.text) {
        parts.push({ text: '\n--- Attached File: ' + att.name + ' ---\n' + String(att.text).slice(0, 28000) });
      }
    }

    return {
      contents: [{ role: 'user', parts: parts }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json'
      }
    };
  }

  function combineTextAttachmentsOffline(textAttachments, preset) {
    var items = Array.isArray(textAttachments) ? textAttachments : [];
    var perFileNotes = [];
    var combinedTags = { combined: true };
    var rawSections = [];

    for (var i = 0; i < items.length; i++) {
      var att = items[i];
      var titleHint = att.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      var structured = structureRoughText(att.text, { preset: preset || 'crystal-bullets', titleHint: titleHint });
      structured.title = titleHint || structured.title;
      perFileNotes.push(structured);
      rawSections.push('=== ' + att.name + ' ===\n' + String(att.text || '').slice(0, 6000));
      makeSourceTags(att.name, att.ext).forEach(function (t) { combinedTags[t] = true; });
      (structured.tags || []).forEach(function (t) { combinedTags[t] = true; });
    }

    var bodyLines = [
      'Overview:',
      '• Combined ' + items.length + ' files: ' + items.map(function (a) { return a.name; }).join(', ')
    ];
    for (var j = 0; j < perFileNotes.length; j++) {
      bodyLines.push('');
      bodyLines.push(perFileNotes[j].title + ':');
      bodyLines.push(perFileNotes[j].body);
    }

    return {
      title: 'Combined Notes (' + items.length + ' files)',
      body: bodyLines.join('\n').trim(),
      category: (perFileNotes[0] && perFileNotes[0].category) || 'General',
      tags: Object.keys(combinedTags).slice(0, 10),
      rawSource: rawSections.join('\n\n').slice(0, 24000)
    };
  }

  var VALID_FOLDER_COLORS = ['none', 'indigo', 'sage', 'amber', 'rose', 'sky', 'violet'];

  function normalizeFolderName(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  function sanitizeFolders(list) {
    if (!Array.isArray(list)) return [];
    var seenIds = {};
    var seenNames = {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      var name = normalizeFolderName(item.name);
      if (!name) continue;
      var lower = name.toLowerCase();
      if (seenNames[lower]) continue;
      var id = String(item.id || createId('fld'));
      if (seenIds[id]) id = createId('fld');
      seenIds[id] = true;
      seenNames[lower] = true;
      var color = VALID_FOLDER_COLORS.indexOf(item.color) !== -1 ? item.color : 'none';
      out.push({
        id: id,
        name: name,
        color: color,
        createdAt: Number(item.createdAt) || Date.now()
      });
    }
    return out;
  }

  function createFolderInList(folders, rawName, color) {
    var list = Array.isArray(folders) ? folders.slice() : [];
    var cleanName = normalizeFolderName(rawName);
    if (!cleanName) {
      return { ok: false, error: 'Please enter a folder name.' };
    }
    var lower = cleanName.toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].name || '').toLowerCase() === lower) {
        return { ok: false, error: 'A folder named "' + list[i].name + '" already exists.' };
      }
    }
    var validColor = VALID_FOLDER_COLORS.indexOf(color) !== -1 ? color : 'none';
    var folder = {
      id: createId('fld'),
      name: cleanName,
      color: validColor,
      createdAt: Date.now()
    };
    list.push(folder);
    return { ok: true, folder: folder, folders: list };
  }

  function deleteFolderFromState(stateObj, folderId, mode) {
    var st = stateObj || {};
    var folders = Array.isArray(st.folders) ? st.folders : [];
    var idx = -1;
    for (var i = 0; i < folders.length; i++) {
      if (folders[i].id === folderId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      return { ok: false, removedFolder: null, removedNoteIds: [], movedNoteIds: [] };
    }
    var removedFolder = folders.splice(idx, 1)[0];
    var actionMode = mode === 'delete-notes' ? 'delete-notes' : 'unfile';
    var removedNoteIds = [];
    var movedNoteIds = [];
    var notes = Array.isArray(st.notes) ? st.notes : [];

    if (actionMode === 'delete-notes') {
      var remainingNotes = [];
      var removedLookup = {};
      for (var n = 0; n < notes.length; n++) {
        if (notes[n].folderId === folderId) {
          removedNoteIds.push(notes[n].id);
          removedLookup[notes[n].id] = true;
        } else {
          remainingNotes.push(notes[n]);
        }
      }
      st.notes = remainingNotes;

      if (Array.isArray(st.activeSourceIds)) {
        st.activeSourceIds = st.activeSourceIds.filter(function (sid) { return !removedLookup[sid]; });
      }
      if (Array.isArray(st.flashcards)) {
        st.flashcards = st.flashcards.filter(function (fc) { return !removedLookup[fc.noteId]; });
      }
      if (Array.isArray(st.chatHistory)) {
        for (var c = 0; c < st.chatHistory.length; c++) {
          var entry = st.chatHistory[c];
          if (entry && Array.isArray(entry.noteIds)) {
            var nextIds = [];
            var nextSnaps = [];
            for (var k = 0; k < entry.noteIds.length; k++) {
              if (!removedLookup[entry.noteIds[k]]) {
                nextIds.push(entry.noteIds[k]);
                if (entry.snapshots && entry.snapshots[k]) {
                  nextSnaps.push(entry.snapshots[k]);
                }
              }
            }
            entry.noteIds = nextIds;
            entry.snapshots = nextSnaps;
          }
        }
      }
    } else {
      for (var u = 0; u < notes.length; u++) {
        if (notes[u].folderId === folderId) {
          notes[u].folderId = null;
          movedNoteIds.push(notes[u].id);
        }
      }
    }

    if (st.activeFolderId === folderId) {
      st.activeFolderId = 'all';
    }

    return {
      ok: true,
      mode: actionMode,
      removedFolder: removedFolder,
      removedNoteIds: removedNoteIds,
      movedNoteIds: movedNoteIds
    };
  }

  // Browser UI Bootstrap
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    var state = loadInitialState();

    var ui = {
      activeTab: 'bot',
      libFilter: 'all',
      libSearch: '',
      libSort: 'pinned-newest',
      activePreset: 'crystal-bullets',
      pendingAttachments: [],
      batchMode: 'separate', // 'separate' | 'combine'
      aiBusy: false,
      lastBotResultIds: [],
      confirmAction: null,
      lastExport: null,
      tts: {
        available:
          'speechSynthesis' in window &&
          typeof SpeechSynthesisUtterance !== 'undefined',
        status: 'idle', // idle | playing | paused
        noteId: null,
        noteTitle: '',
        detectedLang: 'en-US',
        chunks: [],
        chunkIndex: 0,
        sessionId: 0,
        voices: []
      },
      mic: {
        SpeechRec: window.SpeechRecognition || window.webkitSpeechRecognition || null,
        recognition: null,
        listening: false
      }
    };

    var dom = {
      html: document.documentElement,
      themeMeta: document.querySelector('meta[name="theme-color"]'),
      headerStatusPill: document.getElementById('headerStatusPill'),
      headerStatusText: document.getElementById('headerStatusText'),
      btnAiSettings: document.getElementById('btnAiSettings'),
      btnAiSettingsLabel: document.getElementById('btnAiSettingsLabel'),
      btnThemeToggle: document.getElementById('btnThemeToggle'),
      btnHelpModal: document.getElementById('btnHelpModal'),

      tabBot: document.getElementById('tabBot'),
      tabLibrary: document.getElementById('tabLibrary'),
      tabStudy: document.getElementById('tabStudy'),
      tabMap: document.getElementById('tabMap'),
      panelBot: document.getElementById('panelBot'),
      panelLibrary: document.getElementById('panelLibrary'),
      panelStudy: document.getElementById('panelStudy'),
      panelMap: document.getElementById('panelMap'),
      notesCountBadge: document.getElementById('notesCountBadge'),

      audioPlayer: document.getElementById('audioPlayer'),
      audioTrackTitle: document.getElementById('audioTrackTitle'),
      audioLangBadge: document.getElementById('audioLangBadge'),
      audioProgressText: document.getElementById('audioProgressText'),
      btnTogglePlayerOptions: document.getElementById('btnTogglePlayerOptions'),
      audioSpeedCompactLabel: document.getElementById('audioSpeedCompactLabel'),
      ttsFallbackNotice: document.getElementById('ttsFallbackNotice'),
      btnPlay: document.getElementById('btnPlay'),
      btnPauseResume: document.getElementById('btnPauseResume'),
      btnPauseResumeLabel: document.getElementById('btnPauseResumeLabel'),
      btnStop: document.getElementById('btnStop'),
      speedBtns: document.querySelectorAll('.speed-btn'),
      voiceSelect: document.getElementById('voiceSelect'),

      btnClearChat: document.getElementById('btnClearChat'),
      chatMessages: document.getElementById('chatMessages'),
      composerDock: document.getElementById('composerDock'),
      quickChips: document.getElementById('quickChips'),
      presetChips: document.getElementById('presetChips'),
      attachmentBar: document.getElementById('attachmentBar'),
      attachmentSummary: document.getElementById('attachmentSummary'),
      batchModeToggle: document.getElementById('batchModeToggle'),
      btnBatchSeparate: document.getElementById('btnBatchSeparate'),
      btnBatchCombine: document.getElementById('btnBatchCombine'),
      btnClearAttachments: document.getElementById('btnClearAttachments'),
      attachmentQueueList: document.getElementById('attachmentQueueList'),
      btnAttachmentAiSetup: document.getElementById('btnAttachmentAiSetup'),
      btnConvertAttachment: document.getElementById('btnConvertAttachment'),
      chatForm: document.getElementById('chatForm'),
      fileUploadInput: document.getElementById('fileUploadInput'),
      btnAttachFile: document.getElementById('btnAttachFile'),
      btnMicLang: document.getElementById('btnMicLang'),
      btnMic: document.getElementById('btnMic'),
      chatInput: document.getElementById('chatInput'),

      libSearchInput: document.getElementById('libSearchInput'),
      btnClearSearch: document.getElementById('btnClearSearch'),
      btnNewNote: document.getElementById('btnNewNote'),
      btnLibraryUpload: document.getElementById('btnLibraryUpload'),
      btnExportAllMd: document.getElementById('btnExportAllMd'),
      btnExportAllTxt: document.getElementById('btnExportAllTxt'),
      libFilterChips: document.getElementById('libFilterChips'),
      libSortSelect: document.getElementById('libSortSelect'),
      notesGrid: document.getElementById('notesGrid'),
      libEmptyState: document.getElementById('libEmptyState'),
      emptyStateTitle: document.getElementById('emptyStateTitle'),
      emptyStateDesc: document.getElementById('emptyStateDesc'),
      btnEmptyCreate: document.getElementById('btnEmptyCreate'),
      btnRestoreSamples: document.getElementById('btnRestoreSamples'),

      noteModalBackdrop: document.getElementById('noteModalBackdrop'),
      noteModalTitle: document.getElementById('noteModalTitle'),
      btnCloseNoteModal: document.getElementById('btnCloseNoteModal'),
      noteEditorForm: document.getElementById('noteEditorForm'),
      editNoteId: document.getElementById('editNoteId'),
      noteTitleInput: document.getElementById('noteTitleInput'),
      noteCategorySelect: document.getElementById('noteCategorySelect'),
      noteFolderSelect: document.getElementById('noteFolderSelect'),
      noteTagsInput: document.getElementById('noteTagsInput'),
      btnFormatInModal: document.getElementById('btnFormatInModal'),
      noteBodyInput: document.getElementById('noteBodyInput'),
      notePinnedCheckbox: document.getElementById('notePinnedCheckbox'),
      editModalExtraActions: document.getElementById('editModalExtraActions'),
      btnModalReadAloud: document.getElementById('btnModalReadAloud'),
      btnModalDeleteNote: document.getElementById('btnModalDeleteNote'),
      btnCancelNoteModal: document.getElementById('btnCancelNoteModal'),

      confirmModalBackdrop: document.getElementById('confirmModalBackdrop'),
      confirmModalTitle: document.getElementById('confirmModalTitle'),
      btnCloseConfirmModal: document.getElementById('btnCloseConfirmModal'),
      confirmModalMessage: document.getElementById('confirmModalMessage'),
      confirmNotePreview: document.getElementById('confirmNotePreview'),
      btnConfirmCancel: document.getElementById('btnConfirmCancel'),
      btnConfirmOk: document.getElementById('btnConfirmOk'),

      exportModalBackdrop: document.getElementById('exportModalBackdrop'),
      btnCloseExportModal: document.getElementById('btnCloseExportModal'),
      exportFilenameLabel: document.getElementById('exportFilenameLabel'),
      exportPreviewTextarea: document.getElementById('exportPreviewTextarea'),
      btnCopyExportText: document.getElementById('btnCopyExportText'),
      btnDownloadExportAgain: document.getElementById('btnDownloadExportAgain'),

      helpModalBackdrop: document.getElementById('helpModalBackdrop'),
      btnCloseHelpModal: document.getElementById('btnCloseHelpModal'),
      btnDoneHelpModal: document.getElementById('btnDoneHelpModal'),

      aiSettingsModalBackdrop: document.getElementById('aiSettingsModalBackdrop'),
      btnCloseAiSettings: document.getElementById('btnCloseAiSettings'),
      aiSettingsForm: document.getElementById('aiSettingsForm'),
      geminiKeyInput: document.getElementById('geminiKeyInput'),
      btnToggleKeyVisibility: document.getElementById('btnToggleKeyVisibility'),
      geminiModelSelect: document.getElementById('geminiModelSelect'),
      geminiLangSelect: document.getElementById('geminiLangSelect'),
      geminiCustomModelGroup: document.getElementById('geminiCustomModelGroup'),
      geminiCustomModelInput: document.getElementById('geminiCustomModelInput'),
      aiTestStatus: document.getElementById('aiTestStatus'),
      btnTestGemini: document.getElementById('btnTestGemini'),
      btnClearGeminiKey: document.getElementById('btnClearGeminiKey'),
      btnCancelAiSettings: document.getElementById('btnCancelAiSettings'),
      btnSaveAiSettings: document.getElementById('btnSaveAiSettings'),

      toastContainer: document.getElementById('toastContainer')
    };

    var featuresCtrl = null;

    function loadInitialState() {
      var raw = safeStorageGet(STORAGE_KEY);
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.notes)) {
            var folders = sanitizeFolders(parsed.folders);
            var folderMap = {};
            for (var f = 0; f < folders.length; f++) {
              folderMap[folders[f].id] = true;
            }
            var migratedNotes = parsed.notes.map(function (n) {
              if (!n || typeof n !== 'object') return n;
              n.folderId = n.folderId && folderMap[n.folderId] ? String(n.folderId) : null;
              return n;
            });
            var activeFld = parsed.activeFolderId === 'unfiled' || (parsed.activeFolderId && folderMap[parsed.activeFolderId])
              ? parsed.activeFolderId
              : 'all';
            return {
              initialized: true,
              theme: parsed.theme === 'dark' ? 'dark' : 'light',
              speechRate: Number(parsed.speechRate) >= 0.75 && Number(parsed.speechRate) <= 1.5 ? Number(parsed.speechRate) : 1,
              voiceURI: parsed.voiceURI || 'auto',
              micLang: parsed.micLang === 'hi-IN' ? 'hi-IN' : 'en-IN',
              geminiModel: parsed.geminiModel || DEFAULT_GEMINI_MODEL,
              geminiLanguage: parsed.geminiLanguage || 'auto',
              libraryView: ['cards', 'table', 'kanban'].indexOf(parsed.libraryView) !== -1 ? parsed.libraryView : 'cards',
              folders: folders,
              activeFolderId: activeFld,
              activeSourceIds: Array.isArray(parsed.activeSourceIds) ? parsed.activeSourceIds : [],
              flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
              notes: migratedNotes,
              chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory.slice(-MAX_CHAT_HISTORY) : []
            };
          }
        } catch (err) {
          // Fall through to clean defaults
        }
      }

      var initial = {
        initialized: true,
        theme: 'light',
        speechRate: 1,
        voiceURI: 'auto',
        micLang: 'en-IN',
        geminiModel: DEFAULT_GEMINI_MODEL,
        geminiLanguage: 'auto',
        libraryView: 'cards',
        folders: [],
        activeFolderId: 'all',
        activeSourceIds: [],
        flashcards: [],
        notes: getSampleNotes().map(function (n) { n.folderId = null; return n; }),
        chatHistory: []
      };
      safeStorageSet(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }

    function persistState() {
      var payload = {
        initialized: true,
        theme: state.theme,
        speechRate: state.speechRate,
        voiceURI: state.voiceURI,
        micLang: state.micLang,
        geminiModel: state.geminiModel,
        geminiLanguage: state.geminiLanguage,
        libraryView: state.libraryView || 'cards',
        folders: Array.isArray(state.folders) ? state.folders : [],
        activeFolderId: state.activeFolderId || 'all',
        activeSourceIds: Array.isArray(state.activeSourceIds) ? state.activeSourceIds : [],
        flashcards: Array.isArray(state.flashcards) ? state.flashcards : [],
        notes: state.notes,
        chatHistory: state.chatHistory.slice(-MAX_CHAT_HISTORY)
      };
      safeStorageSet(STORAGE_KEY, JSON.stringify(payload));
    }

    function applyTheme(theme) {
      state.theme = theme === 'dark' ? 'dark' : 'light';
      dom.html.setAttribute('data-theme', state.theme);
      if (dom.themeMeta) {
        dom.themeMeta.setAttribute('content', state.theme === 'dark' ? '#12151c' : '#fafaf7');
      }
      persistState();
      if (featuresCtrl && ui.activeTab === 'map') {
        featuresCtrl.onTabChanged('map');
      }
    }

    function showToast(message, variant, actionLabel, onAction) {
      var toast = document.createElement('div');
      toast.className = 'toast ' + (variant || 'info');

      var msgSpan = document.createElement('span');
      msgSpan.textContent = message;
      toast.appendChild(msgSpan);

      if (actionLabel && typeof onAction === 'function') {
        var actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = 'toast-action';
        actionBtn.textContent = actionLabel;
        actionBtn.addEventListener('click', function () {
          onAction();
          if (toast.parentNode) toast.parentNode.removeChild(toast);
        });
        toast.appendChild(actionBtn);
      }

      dom.toastContainer.appendChild(toast);
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, actionLabel ? 5500 : 3200);
    }

    function switchTab(tabName) {
      var valid = ['bot', 'library', 'study', 'map'];
      ui.activeTab = valid.indexOf(tabName) !== -1 ? tabName : 'bot';

      var mapTabs = [
        { name: 'bot', btn: dom.tabBot, panel: dom.panelBot },
        { name: 'library', btn: dom.tabLibrary, panel: dom.panelLibrary },
        { name: 'study', btn: dom.tabStudy, panel: dom.panelStudy },
        { name: 'map', btn: dom.tabMap, panel: dom.panelMap }
      ];
      for (var i = 0; i < mapTabs.length; i++) {
        var t = mapTabs[i];
        var active = ui.activeTab === t.name;
        if (t.btn) {
          t.btn.classList.toggle('active', active);
          t.btn.setAttribute('aria-selected', String(active));
        }
        if (t.panel) {
          t.panel.hidden = !active;
        }
      }

      if (ui.activeTab === 'library') {
        renderLibrary();
      }
      if (featuresCtrl) {
        featuresCtrl.onTabChanged(ui.activeTab);
      }
    }

    function getNoteById(id) {
      for (var i = 0; i < state.notes.length; i++) {
        if (state.notes[i].id === id) return state.notes[i];
      }
      return null;
    }

    function getLatestNote() {
      if (!state.notes.length) return null;
      var sorted = sortNotesList(state.notes, 'newest');
      return sorted[0] || null;
    }

    function getFolderById(folderId) {
      if (!folderId || !Array.isArray(state.folders)) return null;
      for (var i = 0; i < state.folders.length; i++) {
        if (state.folders[i].id === folderId) return state.folders[i];
      }
      return null;
    }

    function resolveDefaultFolderId(explicitFolderId) {
      if (explicitFolderId !== undefined) {
        return explicitFolderId && getFolderById(explicitFolderId) ? explicitFolderId : null;
      }
      if (
        state.activeFolderId &&
        state.activeFolderId !== 'all' &&
        state.activeFolderId !== 'unfiled' &&
        getFolderById(state.activeFolderId)
      ) {
        return state.activeFolderId;
      }
      return null;
    }

    function setActiveFolder(folderId) {
      if (folderId === 'unfiled') {
        state.activeFolderId = 'unfiled';
      } else if (folderId && folderId !== 'all' && getFolderById(folderId)) {
        state.activeFolderId = folderId;
      } else {
        state.activeFolderId = 'all';
      }
      persistState();
      refreshCountsAndViews();
    }

    function createFolder(name, color) {
      var res = createFolderInList(state.folders, name, color);
      if (!res.ok) return res;
      state.folders = res.folders;
      state.activeFolderId = res.folder.id;
      persistState();
      refreshCountsAndViews();
      if (dom.noteModalBackdrop && !dom.noteModalBackdrop.classList.contains('hidden')) {
        populateNoteFolderSelect(dom.noteFolderSelect ? dom.noteFolderSelect.value : '');
      }
      return res;
    }

    function deleteFolder(folderId, mode) {
      var res = deleteFolderFromState(state, folderId, mode);
      if (!res.ok) return res;
      if (res.mode === 'delete-notes' && res.removedNoteIds.length) {
        var removedSet = {};
        for (var i = 0; i < res.removedNoteIds.length; i++) {
          removedSet[res.removedNoteIds[i]] = true;
        }
        ui.lastBotResultIds = (ui.lastBotResultIds || []).filter(function (rid) {
          return !removedSet[rid];
        });
        if (ui.tts.noteId && removedSet[ui.tts.noteId]) {
          stopSpeech();
          ui.tts.noteId = null;
          ui.tts.noteTitle = '';
        }
        if (dom.noteModalBackdrop && !dom.noteModalBackdrop.classList.contains('hidden') && removedSet[dom.editNoteId.value]) {
          closeNoteModal();
        }
      }
      if (dom.noteModalBackdrop && !dom.noteModalBackdrop.classList.contains('hidden')) {
        var currentVal = dom.noteFolderSelect ? dom.noteFolderSelect.value : '';
        populateNoteFolderSelect(currentVal === folderId ? '' : currentVal);
      }
      persistState();
      refreshAllViews({
        deletedNoteIds: res.removedNoteIds,
        refreshChat: res.mode === 'delete-notes'
      });
      return res;
    }

    function populateNoteFolderSelect(selectedId) {
      if (!dom.noteFolderSelect) return;
      dom.noteFolderSelect.innerHTML = '';
      var noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Unfiled';
      dom.noteFolderSelect.appendChild(noneOpt);
      var folders = Array.isArray(state.folders) ? state.folders : [];
      for (var i = 0; i < folders.length; i++) {
        var opt = document.createElement('option');
        opt.value = folders[i].id;
        opt.textContent = folders[i].name;
        dom.noteFolderSelect.appendChild(opt);
      }
      dom.noteFolderSelect.value = selectedId && getFolderById(selectedId) ? selectedId : '';
    }

    function createFolderQuickPicker(note) {
      var wrap = document.createElement('span');
      wrap.className = 'badge-folder-wrap';
      var folder = note.folderId ? getFolderById(note.folderId) : null;
      if (folder && folder.color && folder.color !== 'none') {
        var dot = document.createElement('span');
        dot.className = 'folder-dot swatch-' + folder.color;
        dot.setAttribute('aria-hidden', 'true');
        wrap.appendChild(dot);
      } else {
        var icon = document.createElement('span');
        icon.textContent = '📁';
        icon.setAttribute('aria-hidden', 'true');
        wrap.appendChild(icon);
      }

      var sel = document.createElement('select');
      sel.className = 'folder-quick-select';
      sel.setAttribute('aria-label', 'Folder for ' + (note.title || 'note'));
      sel.title = 'Assign or move folder';

      var unfiledOpt = document.createElement('option');
      unfiledOpt.value = '';
      unfiledOpt.textContent = 'Unfiled';
      sel.appendChild(unfiledOpt);

      var folders = Array.isArray(state.folders) ? state.folders : [];
      for (var i = 0; i < folders.length; i++) {
        var opt = document.createElement('option');
        opt.value = folders[i].id;
        opt.textContent = folders[i].name;
        sel.appendChild(opt);
      }

      sel.value = folder ? folder.id : '';
      sel.addEventListener('click', function (e) {
        e.stopPropagation();
      });
      sel.addEventListener('change', function (e) {
        e.stopPropagation();
        var nextId = sel.value || null;
        updateNote(note.id, { folderId: nextId });
        var targetFolder = nextId ? getFolderById(nextId) : null;
        showToast(targetFolder ? 'Moved to folder "' + targetFolder.name + '"' : 'Moved to Unfiled', 'info');
      });

      wrap.appendChild(sel);
      return wrap;
    }

    function createNote(fields) {
      var now = Date.now();
      var title = (fields.title || '').trim() || generateTitleFromText(fields.body);
      var tags = Array.isArray(fields.tags) && fields.tags.length ? fields.tags : extractTags(fields.body);
      var category = inferCategory(title + ' ' + fields.body, fields.category);
      var note = {
        id: createId('note'),
        title: title,
        body: String(fields.body || '').trim(),
        category: category,
        folderId: resolveDefaultFolderId(fields.folderId),
        tags: tags,
        color: fields.color || 'none',
        studyStatus: fields.studyStatus || 'to-study',
        rawSource: fields.rawSource ? String(fields.rawSource).slice(0, 24000) : '',
        pinned: Boolean(fields.pinned),
        isExample: Boolean(fields.isExample),
        createdAt: now,
        updatedAt: now
      };
      state.notes.unshift(note);
      persistState();
      refreshCountsAndViews();
      return note;
    }

    function updateNote(id, fields) {
      var note = getNoteById(id);
      if (!note) return null;
      if (typeof fields.title === 'string') {
        note.title = fields.title.trim() || generateTitleFromText(fields.body || note.body);
      }
      if (typeof fields.body === 'string') {
        note.body = fields.body.trim();
      }
      if (typeof fields.category === 'string') {
        note.category = fields.category;
      }
      if (fields.folderId !== undefined) {
        note.folderId = fields.folderId && getFolderById(fields.folderId) ? fields.folderId : null;
      }
      if (Array.isArray(fields.tags)) {
        note.tags = fields.tags;
      }
      if (typeof fields.color === 'string') {
        note.color = fields.color;
      }
      if (typeof fields.studyStatus === 'string') {
        note.studyStatus = fields.studyStatus;
      }
      if (typeof fields.pinned === 'boolean') {
        note.pinned = fields.pinned;
      }
      note.isExample = false;
      note.updatedAt = Date.now();
      persistState();
      refreshCountsAndViews();
      return note;
    }

    function deleteNoteById(id) {
      var idx = -1;
      for (var i = 0; i < state.notes.length; i++) {
        if (state.notes[i].id === id) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return null;
      var removed = state.notes.splice(idx, 1)[0];

      if (Array.isArray(state.activeSourceIds)) {
        state.activeSourceIds = state.activeSourceIds.filter(function (sid) { return sid !== id; });
      }
      if (Array.isArray(state.flashcards)) {
        state.flashcards = state.flashcards.filter(function (fc) { return fc.noteId !== id; });
      }
      ui.lastBotResultIds = (ui.lastBotResultIds || []).filter(function (rid) { return rid !== id; });

      // Purge deleted note references/cards from chatHistory so no stale cards remain
      if (Array.isArray(state.chatHistory)) {
        for (var c = 0; c < state.chatHistory.length; c++) {
          var entry = state.chatHistory[c];
          if (entry && Array.isArray(entry.noteIds) && entry.noteIds.indexOf(id) !== -1) {
            var nextIds = [];
            var nextSnaps = [];
            for (var nIdx = 0; nIdx < entry.noteIds.length; nIdx++) {
              if (entry.noteIds[nIdx] !== id) {
                nextIds.push(entry.noteIds[nIdx]);
                if (entry.snapshots && entry.snapshots[nIdx]) {
                  nextSnaps.push(entry.snapshots[nIdx]);
                }
              }
            }
            entry.noteIds = nextIds;
            entry.snapshots = nextSnaps;
          }
        }
      }

      if (ui.tts.noteId === id) {
        stopSpeech();
        ui.tts.noteId = null;
        ui.tts.noteTitle = '';
      }

      if (dom.noteModalBackdrop && !dom.noteModalBackdrop.classList.contains('hidden') && dom.editNoteId.value === id) {
        closeNoteModal();
      }

      persistState();
      refreshAllViews({ deletedNoteId: id, refreshChat: true });
      return removed;
    }

    function refreshAllViews(options) {
      var opts = options || {};
      dom.notesCountBadge.textContent = String(state.notes.length);
      renderLibrary();
      if (opts.refreshChat) {
        renderInitialChat();
      }
      updateAudioIdlePreview();
      if (featuresCtrl) {
        featuresCtrl.refreshAll(opts);
      }
    }

    function refreshCountsAndViews() {
      refreshAllViews({ refreshChat: false });
    }

    // Read-Aloud Audio Player
    function populateVoices() {
      if (!ui.tts.available) return;
      var voices = window.speechSynthesis.getVoices() || [];
      ui.tts.voices = voices;

      var prevValue = state.voiceURI || 'auto';
      dom.voiceSelect.innerHTML = '';

      var autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = 'Auto (hi-IN for हिंदी / en-US or en-IN)';
      dom.voiceSelect.appendChild(autoOpt);

      var sorted = voices.slice().sort(function (a, b) {
        var score = function (v) {
          var l = (v.lang || '').toLowerCase();
          if (l.startsWith('hi')) return 0;
          if (l === 'en-in' || l === 'en-us') return 1;
          if (l.startsWith('en')) return 2;
          return 3;
        };
        var diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return (a.name || '').localeCompare(b.name || '');
      });

      for (var i = 0; i < sorted.length; i++) {
        var v = sorted[i];
        var opt = document.createElement('option');
        opt.value = v.voiceURI;
        opt.textContent = v.name + ' (' + v.lang + ')';
        dom.voiceSelect.appendChild(opt);
      }

      var hasPrev = prevValue === 'auto' || sorted.some(function (v) { return v.voiceURI === prevValue; });
      dom.voiceSelect.value = hasPrev ? prevValue : 'auto';
      if (!hasPrev) state.voiceURI = 'auto';
      updateAudioIdlePreview();
    }

    function pickBestVoice(lang) {
      var voices = ui.tts.voices;
      if (!voices || !voices.length) return null;
      if (state.voiceURI && state.voiceURI !== 'auto') {
        for (var i = 0; i < voices.length; i++) {
          if (voices[i].voiceURI === state.voiceURI) return voices[i];
        }
      }
      var lower = lang.toLowerCase();
      var prefix = lower.split('-')[0];
      var exact = voices.find(function (v) {
        return v.lang && v.lang.toLowerCase() === lower;
      });
      if (exact) return exact;
      var partial = voices.find(function (v) {
        return v.lang && v.lang.toLowerCase().startsWith(prefix);
      });
      return partial || null;
    }

    function updateAudioIdlePreview() {
      if (ui.tts.status !== 'idle') return;
      var target = (ui.tts.noteId && getNoteById(ui.tts.noteId)) || getLatestNote();
      if (!target) {
        dom.audioTrackTitle.textContent = 'No notes yet to read';
        dom.audioLangBadge.textContent = 'Auto: en-US';
        dom.audioProgressText.textContent = 'Idle';
        dom.btnPlay.disabled = true;
        return;
      }
      var detected = detectSpeechLang(target.title + ' ' + target.body, ui.tts.voices);
      dom.audioTrackTitle.textContent = 'Ready: ' + target.title;
      dom.audioLangBadge.textContent = state.voiceURI === 'auto' ? 'Auto: ' + detected : 'Custom Voice';
      dom.audioProgressText.textContent = ui.tts.available ? 'Idle' : 'Unavailable';
      dom.btnPlay.disabled = !ui.tts.available;
    }

    function updateAudioPlayerUI() {
      var isPlaying = ui.tts.status === 'playing';
      var isPaused = ui.tts.status === 'paused';
      var isIdle = ui.tts.status === 'idle';

      dom.audioPlayer.classList.toggle('is-playing', isPlaying);
      dom.audioPlayer.classList.toggle('is-paused', isPaused);

      dom.btnPlay.disabled = !ui.tts.available || (!state.notes.length && isIdle);
      dom.btnPauseResume.disabled = !ui.tts.available || isIdle;
      dom.btnStop.disabled = !ui.tts.available || isIdle;
      dom.btnPauseResumeLabel.textContent = isPaused ? 'Resume' : 'Pause';

      for (var i = 0; i < dom.speedBtns.length; i++) {
        var btn = dom.speedBtns[i];
        var rate = Number(btn.getAttribute('data-rate'));
        btn.classList.toggle('active', Math.abs(rate - state.speechRate) < 0.01);
        btn.disabled = !ui.tts.available;
      }
      dom.audioSpeedCompactLabel.textContent = state.speechRate.toFixed(2).replace(/\.00$/, '.0').replace(/0$/, '') + 'x';
      if (state.speechRate === 1) dom.audioSpeedCompactLabel.textContent = '1.0x';

      if (!isIdle) {
        dom.audioTrackTitle.textContent = ui.tts.noteTitle || 'Reading note';
        dom.audioLangBadge.textContent = state.voiceURI === 'auto' ? 'Auto: ' + ui.tts.detectedLang : 'Custom Voice';
        dom.audioProgressText.textContent =
          (isPaused ? 'Paused • ' : 'Speaking • ') +
          Math.min(ui.tts.chunkIndex + 1, ui.tts.chunks.length) +
          '/' +
          ui.tts.chunks.length;
      } else {
        updateAudioIdlePreview();
      }
    }

    function speakCurrentChunk() {
      if (!ui.tts.available) return;
      if (ui.tts.chunkIndex >= ui.tts.chunks.length) {
        ui.tts.status = 'idle';
        ui.tts.chunkIndex = 0;
        updateAudioPlayerUI();
        return;
      }

      var mySession = ui.tts.sessionId;
      var text = ui.tts.chunks[ui.tts.chunkIndex];
      var utter = new SpeechSynthesisUtterance(text);

      var voice = pickBestVoice(ui.tts.detectedLang);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang || ui.tts.detectedLang;
      } else {
        utter.lang = ui.tts.detectedLang;
      }
      utter.rate = state.speechRate;
      utter.pitch = 1;

      utter.onend = function () {
        if (ui.tts.sessionId !== mySession) return;
        if (ui.tts.status !== 'playing') return;
        ui.tts.chunkIndex += 1;
        if (ui.tts.chunkIndex < ui.tts.chunks.length) {
          speakCurrentChunk();
        } else {
          ui.tts.status = 'idle';
          ui.tts.chunkIndex = 0;
          updateAudioPlayerUI();
        }
      };

      utter.onerror = function (ev) {
        if (ui.tts.sessionId !== mySession) return;
        if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) return;
        ui.tts.status = 'idle';
        updateAudioPlayerUI();
        showToast('Speech playback error: ' + ((ev && ev.error) || 'unavailable'), 'warning');
      };

      ui.tts.status = 'playing';
      updateAudioPlayerUI();
      try {
        window.speechSynthesis.speak(utter);
      } catch (err) {
        ui.tts.status = 'idle';
        updateAudioPlayerUI();
        showToast('Unable to start speech synthesis.', 'warning');
      }
    }

    function playNoteAloud(note) {
      if (!ui.tts.available) {
        showToast('Read-Aloud (speechSynthesis) is not supported in this browser.', 'warning');
        return false;
      }
      if (!note) {
        showToast('No note available to read aloud.', 'warning');
        return false;
      }

      ui.tts.sessionId += 1;
      try {
        window.speechSynthesis.cancel();
      } catch (err) {
        // Ignore cancel errors
      }

      var fullText = note.title + '. ' + note.body;
      var chunks = splitIntoSpeechChunks(fullText, 190);
      if (!chunks.length) {
        showToast('Note has no readable text.', 'warning');
        return false;
      }

      ui.tts.noteId = note.id;
      ui.tts.noteTitle = note.title;
      ui.tts.detectedLang = detectSpeechLang(fullText, ui.tts.voices);
      ui.tts.chunks = chunks;
      ui.tts.chunkIndex = 0;

      speakCurrentChunk();
      return true;
    }

    function pauseOrResumeSpeech() {
      if (!ui.tts.available || ui.tts.status === 'idle') return;
      if (ui.tts.status === 'playing') {
        ui.tts.status = 'paused';
        try {
          window.speechSynthesis.pause();
        } catch (err) {
          // Ignore
        }
        updateAudioPlayerUI();
      } else if (ui.tts.status === 'paused') {
        ui.tts.status = 'playing';
        updateAudioPlayerUI();
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
            return;
          }
        } catch (err) {
          // Fallback to re-speaking current chunk
        }
        ui.tts.sessionId += 1;
        try {
          window.speechSynthesis.cancel();
        } catch (e) {}
        speakCurrentChunk();
      }
    }

    function stopSpeech() {
      if (!ui.tts.available) return;
      ui.tts.sessionId += 1;
      ui.tts.status = 'idle';
      ui.tts.chunkIndex = 0;
      try {
        window.speechSynthesis.cancel();
      } catch (err) {
        // Ignore
      }
      updateAudioPlayerUI();
    }

    function setSpeechRate(rate) {
      state.speechRate = rate;
      persistState();
      if (ui.tts.status === 'playing') {
        ui.tts.sessionId += 1;
        try {
          window.speechSynthesis.cancel();
        } catch (e) {}
        speakCurrentChunk();
      } else {
        updateAudioPlayerUI();
      }
    }

    function initAudioPlayer() {
      if (!ui.tts.available) {
        dom.ttsFallbackNotice.classList.remove('hidden');
        dom.voiceSelect.disabled = true;
        updateAudioPlayerUI();
        return;
      }

      populateVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', populateVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = populateVoices;
      }
      setTimeout(populateVoices, 350);
      setTimeout(populateVoices, 1200);
      updateAudioPlayerUI();
    }

    // In-page Modals
    function openConfirmModal(options) {
      dom.confirmModalTitle.textContent = options.title || 'Confirm';
      dom.confirmModalMessage.textContent = options.message || 'Are you sure?';
      if (options.preview) {
        dom.confirmNotePreview.textContent = options.preview;
        dom.confirmNotePreview.classList.remove('hidden');
      } else {
        dom.confirmNotePreview.classList.add('hidden');
      }
      dom.btnConfirmOk.textContent = options.confirmText || 'Delete';
      ui.confirmAction = options.onConfirm || null;
      dom.confirmModalBackdrop.classList.remove('hidden');
      dom.btnConfirmOk.focus();
    }

    function closeConfirmModal() {
      dom.confirmModalBackdrop.classList.add('hidden');
      ui.confirmAction = null;
    }

    function openNoteModal(note) {
      var isEdit = Boolean(note);
      dom.noteModalTitle.textContent = isEdit ? 'Edit Note' : 'New Note';
      dom.editNoteId.value = isEdit ? note.id : '';
      dom.noteTitleInput.value = isEdit ? note.title : '';
      dom.noteCategorySelect.value = isEdit && CATEGORIES.indexOf(note.category) !== -1 ? note.category : 'General';
      var defaultFld = isEdit
        ? (note.folderId && getFolderById(note.folderId) ? note.folderId : '')
        : (state.activeFolderId && state.activeFolderId !== 'all' && state.activeFolderId !== 'unfiled' && getFolderById(state.activeFolderId)
            ? state.activeFolderId
            : '');
      populateNoteFolderSelect(defaultFld);
      dom.noteTagsInput.value = isEdit && note.tags ? note.tags.join(', ') : '';
      dom.noteBodyInput.value = isEdit ? note.body : '';
      dom.notePinnedCheckbox.checked = isEdit ? Boolean(note.pinned) : false;
      dom.btnModalReadAloud.classList.toggle('hidden', !isEdit);
      if (dom.btnModalDeleteNote) {
        dom.btnModalDeleteNote.classList.toggle('hidden', !isEdit);
      }
      if (featuresCtrl) {
        featuresCtrl.onOpenNoteModal(note);
      }
      dom.noteModalBackdrop.classList.remove('hidden');
      setTimeout(function () {
        dom.noteTitleInput.focus();
      }, 30);
    }

    function closeNoteModal() {
      dom.noteModalBackdrop.classList.add('hidden');
    }

    function requestDeleteNote(note, onDone) {
      if (!note) return;
      openConfirmModal({
        title: 'Delete Note',
        message: 'This note will be permanently removed from your offline library.',
        preview: note.title + '\n' + note.body.slice(0, 120) + (note.body.length > 120 ? '...' : ''),
        confirmText: 'Delete Note',
        onConfirm: function () {
          var deleted = deleteNoteById(note.id);
          if (deleted) {
            showToast('Deleted "' + deleted.title + '"', 'success');
            if (typeof onDone === 'function') onDone(deleted);
          }
        }
      });
    }

    // Export Helpers (.txt / .md)
    function triggerDownload(filename, content, mimeType) {
      ui.lastExport = { filename: filename, content: content, mime: mimeType };
      try {
        var blob = new Blob([content], { type: mimeType + ';charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          if (a.parentNode) a.parentNode.removeChild(a);
          URL.revokeObjectURL(url);
        }, 500);
        showToast('Exported ' + filename, 'success', 'Copy / View', function () {
          openExportModal(filename, content);
        });
      } catch (err) {
        openExportModal(filename, content);
      }
    }

    function openExportModal(filename, content) {
      dom.exportFilenameLabel.textContent = 'File: ' + filename;
      dom.exportPreviewTextarea.value = content;
      dom.exportModalBackdrop.classList.remove('hidden');
    }

    function exportSingleNote(note, format) {
      if (!note) return;
      var ext = format === 'md' ? 'md' : 'txt';
      var content = ext === 'md' ? formatNoteAsMarkdown(note) : formatNoteAsText(note);
      var filename = sanitizeFilename(note.title) + '.' + ext;
      triggerDownload(filename, content, ext === 'md' ? 'text/markdown' : 'text/plain');
    }

    function exportFilteredNotes(format) {
      var list = getFilteredLibraryNotes();
      if (!list.length) {
        showToast('No notes to export in current view.', 'warning');
        return;
      }
      var ext = format === 'md' ? 'md' : 'txt';
      var separator = ext === 'md' ? '\n\n---\n\n' : '\n\n' + new Array(45).join('-') + '\n\n';
      var content = list
        .map(function (n) {
          return ext === 'md' ? formatNoteAsMarkdown(n) : formatNoteAsText(n);
        })
        .join(separator);
      var filename = 'notes-bot-export-' + new Date().toISOString().slice(0, 10) + '.' + ext;
      triggerDownload(filename, content, ext === 'md' ? 'text/markdown' : 'text/plain');
    }

    // Library Rendering
    function getFilteredLibraryNotes() {
      var list = searchNotesList(state.notes, ui.libSearch);
      if (state.activeFolderId === 'unfiled') {
        list = list.filter(function (n) { return !n.folderId || !getFolderById(n.folderId); });
      } else if (state.activeFolderId && state.activeFolderId !== 'all') {
        list = list.filter(function (n) { return n.folderId === state.activeFolderId; });
      }
      if (ui.libFilter === 'pinned') {
        list = list.filter(function (n) { return Boolean(n.pinned); });
      } else if (ui.libFilter === 'examples') {
        list = list.filter(function (n) { return Boolean(n.isExample); });
      } else if (ui.libFilter.indexOf('cat:') === 0) {
        var cat = ui.libFilter.slice(4);
        list = list.filter(function (n) { return (n.category || 'General') === cat; });
      }
      return sortNotesList(list, ui.libSort);
    }

    function renderFilterChips() {
      var chips = [
        { id: 'all', label: 'All (' + state.notes.length + ')' },
        {
          id: 'pinned',
          label: '📌 Pinned (' + state.notes.filter(function (n) { return n.pinned; }).length + ')'
        }
      ];

      var exampleCount = state.notes.filter(function (n) { return n.isExample; }).length;
      if (exampleCount > 0) {
        chips.push({ id: 'examples', label: 'Examples (' + exampleCount + ')' });
      }

      var catCounts = {};
      for (var i = 0; i < state.notes.length; i++) {
        var c = state.notes[i].category || 'General';
        catCounts[c] = (catCounts[c] || 0) + 1;
      }
      for (var j = 0; j < CATEGORIES.length; j++) {
        var catName = CATEGORIES[j];
        if (catCounts[catName]) {
          chips.push({ id: 'cat:' + catName, label: catName + ' (' + catCounts[catName] + ')' });
        }
      }

      if (ui.libFilter !== 'all' && !chips.some(function (c) { return c.id === ui.libFilter; })) {
        ui.libFilter = 'all';
      }

      dom.libFilterChips.innerHTML = '';
      for (var k = 0; k < chips.length; k++) {
        (function (chip) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'filter-chip' + (ui.libFilter === chip.id ? ' active' : '');
          btn.textContent = chip.label;
          btn.addEventListener('click', function () {
            ui.libFilter = chip.id;
            renderLibrary();
          });
          dom.libFilterChips.appendChild(btn);
        })(chips[k]);
      }
    }

    function appendInlineTextWithWikiLinks(targetEl, rawText) {
      var cleaned = stripMarkdownBold(rawText);
      var re = /\[\[([^[\]\n]+?)\]\]/g;
      var lastIdx = 0;
      var match;
      while ((match = re.exec(cleaned)) !== null) {
        if (match.index > lastIdx) {
          targetEl.appendChild(document.createTextNode(cleaned.slice(lastIdx, match.index)));
        }
        (function (linkTitle) {
          var linkBtn = document.createElement('button');
          linkBtn.type = 'button';
          linkBtn.className = 'wiki-link-btn';
          linkBtn.textContent = '[[' + linkTitle + ']]';
          linkBtn.addEventListener('click', function () {
            if (featuresCtrl) featuresCtrl.openWikiLinkTarget(linkTitle);
          });
          targetEl.appendChild(linkBtn);
        })(match[1].trim());
        lastIdx = re.lastIndex;
      }
      if (lastIdx < cleaned.length) {
        targetEl.appendChild(document.createTextNode(cleaned.slice(lastIdx)));
      }
    }

    function renderNoteBodyElement(note, customClass) {
      var container = document.createElement('div');
      container.className = customClass || 'note-card-body';
      var lines = String(note.body || '').split(/\r?\n/);

      for (var i = 0; i < lines.length; i++) {
        (function (lineIndex, rawLine) {
          var trimmed = rawLine.trim();
          if (!trimmed) {
            var spacer = document.createElement('div');
            spacer.className = 'note-line-spacer';
            container.appendChild(spacer);
            return;
          }

          var checkMatch = rawLine.match(/^-\s*\[([xX ])\]\s+(.*)$/);
          if (checkMatch) {
            var checked = checkMatch[1].toLowerCase() === 'x';
            var label = document.createElement('label');
            label.className = 'note-check-row' + (checked ? ' checked' : '');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = checked;
            cb.addEventListener('change', function () {
              var allLines = String(note.body || '').split(/\r?\n/);
              allLines[lineIndex] = (cb.checked ? '- [x] ' : '- [ ] ') + checkMatch[2];
              updateNote(note.id, { body: allLines.join('\n') });
            });
            var span = document.createElement('span');
            appendInlineTextWithWikiLinks(span, checkMatch[2]);
            label.appendChild(cb);
            label.appendChild(span);
            container.appendChild(label);
            return;
          }

          var headingMatch =
            trimmed.match(/^#{1,3}\s+(.+)$/) ||
            trimmed.match(/^((?:Summary|Quick Summary|Overview|Key Points|Core Notes|Core Study Points|Key Concepts(?: & Study Points)?|Key Takeaways|Quick Takeaways|Action Items(?: \/ Follow-ups)?|Quick Revision Prompts|Exam Q&A(?: \/ Key Points)?|Examples & Details|Notes|मुख्य बिंदु|सारांश|जरूरी काम|ज़रूरी काम))\s*:$/i);
          if (headingMatch) {
            var hDiv = document.createElement('div');
            hDiv.className = 'note-section-heading';
            hDiv.textContent = stripMarkdownBold(headingMatch[1]).replace(/:$/, '');
            container.appendChild(hDiv);
            return;
          }

          var bulletMatch = trimmed.match(/^(?:[•*\-]|\u2022)\s+(.+)$/);
          if (bulletMatch) {
            var bRow = document.createElement('div');
            bRow.className = 'note-bullet-row';
            var marker = document.createElement('span');
            marker.className = 'note-bullet-marker';
            marker.textContent = '•';
            var bText = document.createElement('span');
            bText.className = 'note-bullet-text';
            appendInlineTextWithWikiLinks(bText, bulletMatch[1]);
            bRow.appendChild(marker);
            bRow.appendChild(bText);
            container.appendChild(bRow);
            return;
          }

          var numMatch = trimmed.match(/^(\d+[.)])\s+(.+)$/);
          if (numMatch) {
            var nRow = document.createElement('div');
            nRow.className = 'note-bullet-row';
            var nMarker = document.createElement('span');
            nMarker.className = 'note-bullet-marker';
            nMarker.textContent = numMatch[1];
            var nText = document.createElement('span');
            nText.className = 'note-bullet-text';
            appendInlineTextWithWikiLinks(nText, numMatch[2]);
            nRow.appendChild(nMarker);
            nRow.appendChild(nText);
            container.appendChild(nRow);
            return;
          }

          var div = document.createElement('div');
          div.className = 'note-line';
          appendInlineTextWithWikiLinks(div, rawLine);
          container.appendChild(div);
        })(i, lines[i]);
      }
      return container;
    }

    function renderLibrary() {
      renderFilterChips();
      var notes = getFilteredLibraryNotes();
      dom.notesGrid.innerHTML = '';

      if (!notes.length) {
        dom.libEmptyState.classList.remove('hidden');
        if (state.notes.length === 0) {
          dom.emptyStateTitle.textContent = 'Your Notes Library is empty';
          dom.emptyStateDesc.textContent = 'Create a note, paste rough text into the Bot tab, or restore the Hindi & English sample notes.';
          dom.btnRestoreSamples.classList.remove('hidden');
        } else if (state.activeFolderId && state.activeFolderId !== 'all' && !ui.libSearch && ui.libFilter === 'all') {
          var activeFld = state.activeFolderId === 'unfiled' ? null : getFolderById(state.activeFolderId);
          dom.emptyStateTitle.textContent = activeFld ? ('No notes in "' + activeFld.name + '" yet') : 'No Unfiled notes';
          dom.emptyStateDesc.textContent = activeFld
            ? 'Click "+ Create Note" to add one directly here, or assign existing notes from another folder.'
            : 'All your notes are currently organized into folders.';
          dom.btnRestoreSamples.classList.add('hidden');
        } else {
          dom.emptyStateTitle.textContent = 'No matching notes';
          dom.emptyStateDesc.textContent = 'Try clearing your search or switching folder / filter chips.';
          dom.btnRestoreSamples.classList.add('hidden');
        }
        if (featuresCtrl) featuresCtrl.renderCustomLibraryView();
        return;
      }

      dom.libEmptyState.classList.add('hidden');

      for (var i = 0; i < notes.length; i++) {
        (function (note) {
          var card = document.createElement('article');
          var colorCls = note.color && note.color !== 'none' ? ' note-color-' + note.color : '';
          card.className = 'note-card' + (note.pinned ? ' is-pinned' : '') + colorCls;

          var head = document.createElement('div');
          head.className = 'note-card-head';

          var titleEl = document.createElement('h3');
          titleEl.className = 'note-card-title';
          titleEl.textContent = note.title;
          head.appendChild(titleEl);

          var pinBtn = document.createElement('button');
          pinBtn.type = 'button';
          pinBtn.className = 'pin-btn' + (note.pinned ? ' pinned' : '');
          pinBtn.setAttribute('aria-label', note.pinned ? 'Unpin note' : 'Pin note');
          pinBtn.title = note.pinned ? 'Unpin' : 'Pin';
          pinBtn.textContent = '📌';
          pinBtn.addEventListener('click', function () {
            updateNote(note.id, { pinned: !note.pinned });
            showToast(note.pinned ? 'Pinned note' : 'Unpinned note', 'info');
          });
          head.appendChild(pinBtn);
          card.appendChild(head);

          var metaRow = document.createElement('div');
          metaRow.className = 'note-meta-row';

          var catBadge = document.createElement('span');
          catBadge.className = 'badge badge-category';
          catBadge.textContent = note.category || 'General';
          metaRow.appendChild(catBadge);

          if ((state.folders && state.folders.length) || note.folderId) {
            metaRow.appendChild(createFolderQuickPicker(note));
          }

          var stVal = note.studyStatus || 'to-study';
          var statusBadge = document.createElement('span');
          statusBadge.className = 'badge badge-status status-' + stVal;
          statusBadge.textContent = stVal === 'mastered' ? 'Mastered' : (stVal === 'studying' ? 'Studying' : 'To Study');
          metaRow.appendChild(statusBadge);

          if (note.isExample) {
            var exBadge = document.createElement('span');
            exBadge.className = 'badge badge-example';
            exBadge.textContent = 'Example';
            metaRow.appendChild(exBadge);
          }

          var langBadge = document.createElement('span');
          langBadge.className = 'badge badge-lang';
          langBadge.textContent = containsDevanagari(note.title + ' ' + note.body) ? 'HI' : 'EN';
          metaRow.appendChild(langBadge);

          var dateSpan = document.createElement('span');
          dateSpan.className = 'note-date';
          dateSpan.textContent = new Date(note.updatedAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric'
          });
          metaRow.appendChild(dateSpan);
          card.appendChild(metaRow);

          card.appendChild(renderNoteBodyElement(note));

          if (note.tags && note.tags.length) {
            var tagsRow = document.createElement('div');
            tagsRow.className = 'note-tags-row';
            for (var t = 0; t < note.tags.length; t++) {
              var pill = document.createElement('span');
              pill.className = 'tag-pill';
              pill.textContent = '#' + note.tags[t];
              tagsRow.appendChild(pill);
            }
            card.appendChild(tagsRow);
          }

          var actions = document.createElement('div');
          actions.className = 'note-card-actions';

          var readBtn = document.createElement('button');
          readBtn.type = 'button';
          readBtn.className = 'note-action-btn';
          readBtn.textContent = '🔊 Read';
          readBtn.addEventListener('click', function () {
            playNoteAloud(note);
          });
          actions.appendChild(readBtn);

          var editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'note-action-btn';
          editBtn.textContent = '✏️ Edit';
          editBtn.addEventListener('click', function () {
            openNoteModal(note);
          });
          actions.appendChild(editBtn);

          var txtBtn = document.createElement('button');
          txtBtn.type = 'button';
          txtBtn.className = 'note-action-btn';
          txtBtn.textContent = '⬇ .txt';
          txtBtn.addEventListener('click', function () {
            exportSingleNote(note, 'txt');
          });
          actions.appendChild(txtBtn);

          var mdBtn = document.createElement('button');
          mdBtn.type = 'button';
          mdBtn.className = 'note-action-btn';
          mdBtn.textContent = '⬇ .md';
          mdBtn.addEventListener('click', function () {
            exportSingleNote(note, 'md');
          });
          actions.appendChild(mdBtn);

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'note-action-btn danger';
          delBtn.textContent = '🗑️ Delete';
          delBtn.addEventListener('click', function () {
            requestDeleteNote(note);
          });
          actions.appendChild(delBtn);

          card.appendChild(actions);
          dom.notesGrid.appendChild(card);
        })(notes[i]);
      }

      if (featuresCtrl) {
        featuresCtrl.renderCustomLibraryView();
      }
    }

    // Chat Rendering & Bot Logic
    function createBotCardElement(noteId, fallbackSnapshot) {
      var note = getNoteById(noteId) || fallbackSnapshot;
      if (!note) return null;

      var card = document.createElement('div');
      card.className = 'bot-note-card';

      var header = document.createElement('div');
      header.className = 'bot-note-header';

      var titleEl = document.createElement('div');
      titleEl.className = 'bot-note-title';
      titleEl.textContent = (note.pinned ? '📌 ' : '') + note.title;
      header.appendChild(titleEl);

      var badges = document.createElement('div');
      badges.className = 'bot-note-badges';
      var cat = document.createElement('span');
      cat.className = 'badge badge-category';
      cat.textContent = note.category || 'General';
      badges.appendChild(cat);

      if (note.isExample) {
        var ex = document.createElement('span');
        ex.className = 'badge badge-example';
        ex.textContent = 'Example';
        badges.appendChild(ex);
      }
      header.appendChild(badges);
      card.appendChild(header);

      card.appendChild(renderNoteBodyElement(note, 'bot-note-body'));

      if (note.tags && note.tags.length) {
        var botTagsRow = document.createElement('div');
        botTagsRow.className = 'note-tags-row';
        for (var bt = 0; bt < note.tags.length; bt++) {
          var bPill = document.createElement('span');
          bPill.className = 'tag-pill';
          bPill.textContent = '#' + note.tags[bt];
          botTagsRow.appendChild(bPill);
        }
        card.appendChild(botTagsRow);
      }

      if (getNoteById(note.id)) {
        var actions = document.createElement('div');
        actions.className = 'bot-card-actions';

        var readBtn = document.createElement('button');
        readBtn.type = 'button';
        readBtn.className = 'mini-action-btn';
        readBtn.textContent = '🔊 Read Aloud';
        readBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live) playNoteAloud(live);
        });
        actions.appendChild(readBtn);

        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'mini-action-btn';
        editBtn.textContent = '✏️ Edit';
        editBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live) openNoteModal(live);
        });
        actions.appendChild(editBtn);

        var explainBtn = document.createElement('button');
        explainBtn.type = 'button';
        explainBtn.className = 'mini-action-btn';
        explainBtn.textContent = '💡 Explain';
        explainBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live && featuresCtrl) featuresCtrl.explainNoteSimply(live);
        });
        actions.appendChild(explainBtn);

        var podcastBtn = document.createElement('button');
        podcastBtn.type = 'button';
        podcastBtn.className = 'mini-action-btn';
        podcastBtn.textContent = '🎙️ Podcast';
        podcastBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live && featuresCtrl) featuresCtrl.openPodcastRecap([live]);
        });
        actions.appendChild(podcastBtn);

        var txtBtn = document.createElement('button');
        txtBtn.type = 'button';
        txtBtn.className = 'mini-action-btn';
        txtBtn.textContent = '⬇ .txt';
        txtBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live) exportSingleNote(live, 'txt');
        });
        actions.appendChild(txtBtn);

        var mdBtn = document.createElement('button');
        mdBtn.type = 'button';
        mdBtn.className = 'mini-action-btn';
        mdBtn.textContent = '⬇ .md';
        mdBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live) exportSingleNote(live, 'md');
        });
        actions.appendChild(mdBtn);

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-action-btn danger';
        delBtn.textContent = '🗑️ Delete';
        delBtn.addEventListener('click', function () {
          var live = getNoteById(note.id);
          if (live) {
            requestDeleteNote(live, function (removed) {
              appendBotMessage('🗑️ Deleted note: "' + removed.title + '"');
            });
          } else {
            showToast('This note was already deleted.', 'info');
          }
        });
        actions.appendChild(delBtn);

        card.appendChild(actions);
      }

      return card;
    }

    function renderChatMessageDOM(entry) {
      var wrapper = document.createElement('div');
      wrapper.className = 'chat-msg ' + (entry.role === 'user' ? 'user' : 'bot');

      var bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      bubble.textContent = entry.text;
      wrapper.appendChild(bubble);

      if (entry.noteIds && entry.noteIds.length) {
        var cardsWrap = document.createElement('div');
        cardsWrap.className = 'bot-cards';
        for (var i = 0; i < entry.noteIds.length; i++) {
          var snap = entry.snapshots && entry.snapshots[i] ? entry.snapshots[i] : null;
          var card = createBotCardElement(entry.noteIds[i], snap);
          if (card) cardsWrap.appendChild(card);
        }
        if (cardsWrap.children.length) wrapper.appendChild(cardsWrap);
      }

      if (entry.suggestions && entry.suggestions.length) {
        var sugRow = document.createElement('div');
        sugRow.className = 'bot-card-actions';
        for (var s = 0; s < entry.suggestions.length; s++) {
          (function (sug) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mini-action-btn' + (sug.primary ? ' primary' : '');
            btn.textContent = sug.label;
            btn.addEventListener('click', function () {
              handleSuggestionClick(sug);
            });
            sugRow.appendChild(btn);
          })(entry.suggestions[s]);
        }
        wrapper.appendChild(sugRow);
      }

      var meta = document.createElement('div');
      meta.className = 'chat-meta';
      meta.textContent =
        (entry.role === 'user' ? 'You' : 'Notes Bot') +
        ' • ' +
        new Date(entry.ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      wrapper.appendChild(meta);

      dom.chatMessages.appendChild(wrapper);
    }

    function appendMessage(entry, skipPersist) {
      renderChatMessageDOM(entry);
      if (!skipPersist) {
        state.chatHistory.push(entry);
        if (state.chatHistory.length > MAX_CHAT_HISTORY) {
          state.chatHistory = state.chatHistory.slice(-MAX_CHAT_HISTORY);
        }
        persistState();
      }
      dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
    }

    function appendUserMessage(text) {
      appendMessage({ role: 'user', text: text, ts: Date.now() });
    }

    function appendBotMessage(text, options) {
      var opts = options || {};
      var snapshots = (opts.notes || []).map(function (n) {
        return { id: n.id, title: n.title, body: n.body, category: n.category, tags: n.tags || [], pinned: n.pinned, isExample: n.isExample };
      });
      var noteIds = (opts.notes || []).map(function (n) { return n.id; });
      if (noteIds.length) ui.lastBotResultIds = noteIds.slice();
      appendMessage({
        role: 'bot',
        text: text,
        noteIds: noteIds,
        snapshots: snapshots,
        suggestions: opts.suggestions || [],
        ts: Date.now()
      });
    }

    function handleSuggestionClick(sug) {
      if (sug.action === 'save_raw') {
        var note = createNote({ body: sug.payload });
        appendBotMessage('✅ Saved note!', { notes: [note] });
      } else if (sug.action === 'format_raw') {
        formatTextWithAiOrOffline({
          rawText: sug.payload,
          preset: ui.activePreset
        });
      } else if (sug.action === 'search_raw') {
        executeBotCommand('search ' + sug.payload, true);
      } else if (sug.action === 'read_id') {
        var target = getNoteById(sug.noteId);
        if (target) {
          playNoteAloud(target);
        } else {
          showToast('Note no longer exists.', 'warning');
        }
      } else if (sug.action === 'delete_id') {
        var delTarget = getNoteById(sug.noteId);
        if (delTarget) {
          requestDeleteNote(delTarget, function (removed) {
            appendBotMessage('🗑️ Deleted note: "' + removed.title + '"');
          });
        }
      } else if (sug.action === 'open_ai_settings') {
        openAiSettingsModal();
      } else if (sug.action === 'run_cmd') {
        executeBotCommand(sug.command, false);
      }
    }

    function resolveTargetNotes(query) {
      var ordered = sortNotesList(state.notes, 'pinned-newest');
      if (!ordered.length) return [];

      var q = String(query || '').trim();
      if (!q) return [getLatestNote()];

      // Index reference (#1, 1, note 2, first, पहला)
      var numMatch = q.match(/^(?:#|note\s*)?(\d+)$/i);
      if (numMatch) {
        var idx = parseInt(numMatch[1], 10) - 1;
        if (ui.lastBotResultIds.length > idx && idx >= 0) {
          var fromLast = getNoteById(ui.lastBotResultIds[idx]);
          if (fromLast) return [fromLast];
        }
        if (idx >= 0 && idx < ordered.length) return [ordered[idx]];
        return [];
      }

      if (/^(?:latest|last|newest|aakhri|taaza|आखिरी|ताज़ा|नया)$/i.test(q)) {
        return [getLatestNote()];
      }
      if (/^(?:first|1st|पहला)$/i.test(q)) {
        var firstRef = ui.lastBotResultIds[0] ? getNoteById(ui.lastBotResultIds[0]) : ordered[0];
        return firstRef ? [firstRef] : [];
      }

      // Title exact / prefix match first, then general search
      var lower = q.toLowerCase();
      var exact = ordered.filter(function (n) {
        return n.title.toLowerCase() === lower;
      });
      if (exact.length) return exact;

      return searchNotesList(ordered, q);
    }

    function buildHelpText(lang) {
      if (lang === 'hi') {
        return (
          '🤖 नोट्स बॉट कमांड्स (हिंदी / Hinglish / English):\n\n' +
          '📝 नोट सेव करें:\n' +
          '• नोट सेव करो: शाम को दूध लाना है #shopping\n' +
          '• save karo: kal 10am meeting hai\n\n' +
          '✨ अव्यवस्थित पाठ को बुलेट पॉइंट्स में बदलें:\n' +
          '• बुलेट बनाओ: <लंबा पाठ पेस्ट करें>\n' +
          '• format: <rough text>\n\n' +
          '🔍 खोजें व देखें:\n' +
          '• सभी नोट दिखाओ / list notes\n' +
          '• खोजो सुबह / search grocery\n\n' +
          '🔊 पढ़कर सुनाएं:\n' +
          '• आखिरी नोट पढ़ो / read latest\n' +
          '• पढ़ो सुबह (या किसी नोट का नाम)\n\n' +
          '🗑️ हटाएं (कन्फर्मेशन के साथ):\n' +
          '• हटाओ grocery / delete 1'
        );
      }
      return (
        '🤖 Notes Bot Commands (English / Hinglish / हिंदी):\n\n' +
        '📝 Save a note:\n' +
        '• save: Buy milk and coffee #shopping\n' +
        '• save karo: kal subah 9am dentist hai\n' +
        '• नोट सेव करो: आज शाम मीटिंग है\n\n' +
        '✨ Turn rough text into bullet-point notes:\n' +
        '• format: <paste messy paragraph>\n' +
        '• bullet banao: ...  |  बुलेट बनाओ: ...\n\n' +
        '📋 List & 🔍 Search:\n' +
        '• list notes  |  saare notes  |  सभी नोट दिखाओ\n' +
        '• search grocery  |  dhundo meeting  |  खोजो सुबह\n\n' +
        '🔊 Read Aloud (auto hi-IN / en-US):\n' +
        '• read latest  |  read grocery  |  आखिरी नोट पढ़ो\n\n' +
        '🗑️ Delete (with confirmation):\n' +
        '• delete grocery  |  hatao 1  |  हटाओ 1'
      );
    }

    function executeBotCommand(rawInput, skipUserEcho) {
      var trimmed = String(rawInput || '').trim();
      if (!trimmed) return;

      if (!skipUserEcho) {
        appendUserMessage(trimmed);
      }

      var cmd = parseBotCommand(trimmed);

      if (cmd.intent === 'audio_stop') {
        stopSpeech();
        appendBotMessage('⏹️ Stopped audio playback.');
        return;
      }
      if (cmd.intent === 'audio_pause') {
        if (ui.tts.status === 'playing') {
          pauseOrResumeSpeech();
          appendBotMessage('⏸️ Paused Read-Aloud.');
        } else {
          appendBotMessage('Audio is not currently playing.');
        }
        return;
      }
      if (cmd.intent === 'audio_resume') {
        if (ui.tts.status === 'paused') {
          pauseOrResumeSpeech();
          appendBotMessage('▶️ Resumed Read-Aloud.');
        } else {
          var latest = getLatestNote();
          if (latest && playNoteAloud(latest)) {
            appendBotMessage('🔊 Reading "' + latest.title + '" aloud.');
          } else {
            appendBotMessage('Nothing paused to resume.');
          }
        }
        return;
      }

      if (cmd.intent === 'help') {
        appendBotMessage(buildHelpText(cmd.lang));
        return;
      }

      if (cmd.intent === 'greeting') {
        appendBotMessage(
          'Namaste! 👋 Main Notes Bot hoon. You can save notes, paste rough text to turn it into clean bullet points, search, read aloud, or delete notes in English, Hinglish, or हिंदी.',
          {
            suggestions: [
              { label: '📋 List Notes', action: 'run_cmd', command: 'list notes' },
              { label: '🔊 Read Latest', action: 'run_cmd', command: 'read latest' },
              { label: '❓ Help', action: 'run_cmd', command: 'help' }
            ]
          }
        );
        return;
      }

      if (cmd.intent === 'save') {
        if (!cmd.payload) {
          appendBotMessage('Please include the note text after "save:", e.g. save: Call Mom at 6pm #personal');
          return;
        }
        var payload = cmd.payload;
        var title = '';
        var body = payload;
        var pipeMatch = payload.match(/^([^|\n]{2,60})\s*\|\s*([\s\S]+)$/);
        if (pipeMatch) {
          title = pipeMatch[1].trim();
          body = pipeMatch[2].trim();
        } else if (payload.indexOf('\n') !== -1) {
          var splitLines = payload.split(/\r?\n/);
          if (splitLines[0].trim().length <= 60 && splitLines.slice(1).join('\n').trim()) {
            title = splitLines[0].trim();
            body = splitLines.slice(1).join('\n').trim();
          }
        }
        var saved = createNote({ title: title, body: body });
        appendBotMessage('✅ Note saved to your offline library!', { notes: [saved] });
        return;
      }

      if (cmd.intent === 'format' || cmd.intent === 'format_auto') {
        if (!cmd.payload) {
          appendBotMessage('Paste your rough text after "format:", e.g.\nformat: team meeting at 10am review slides, buy markers, email Priya before 5pm');
          return;
        }
        formatTextWithAiOrOffline({
          rawText: cmd.payload,
          preset: ui.activePreset,
          autoDetected: cmd.intent === 'format_auto'
        });
        return;
      }

      if (cmd.intent === 'list') {
        var ordered = sortNotesList(state.notes, 'pinned-newest');
        if (cmd.filter === 'pinned') {
          ordered = ordered.filter(function (n) { return Boolean(n.pinned); });
        } else if (cmd.filter) {
          ordered = searchNotesList(ordered, cmd.filter);
        }
        if (!ordered.length) {
          appendBotMessage('No notes found' + (cmd.filter ? ' matching "' + cmd.filter + '"' : '') + '. Try creating one with "save: ..."!');
          return;
        }
        var shown = ordered.slice(0, 6);
        var extra = ordered.length > 6 ? ' (showing top 6 of ' + ordered.length + ' — see Notes Library for all)' : '';
        appendBotMessage('📒 Found ' + ordered.length + ' note' + (ordered.length === 1 ? '' : 's') + extra + ':', {
          notes: shown
        });
        return;
      }

      if (cmd.intent === 'search') {
        if (!cmd.query) {
          appendBotMessage('What should I search for? Try "search grocery" or "खोजो सुबह".');
          return;
        }
        var matches = sortNotesList(searchNotesList(state.notes, cmd.query), 'pinned-newest');
        if (!matches.length) {
          appendBotMessage('🔍 No notes matched "' + cmd.query + '".');
          return;
        }
        appendBotMessage('🔍 Found ' + matches.length + ' matching note' + (matches.length === 1 ? '' : 's') + ' for "' + cmd.query + '":', {
          notes: matches.slice(0, 6)
        });
        return;
      }

      if (cmd.intent === 'read') {
        var targets = resolveTargetNotes(cmd.query);
        if (!targets.length) {
          appendBotMessage('🔊 Could not find a matching note to read' + (cmd.query ? ' for "' + cmd.query + '"' : '') + '.');
          return;
        }
        var chosen = targets[0];
        var ok = playNoteAloud(chosen);
        if (ok) {
          var lang = detectSpeechLang(chosen.title + ' ' + chosen.body, ui.tts.voices);
          appendBotMessage('🔊 Reading aloud (' + lang + '): "' + chosen.title + '"', { notes: [chosen] });
        } else {
          appendBotMessage('⚠️ Read-Aloud (speechSynthesis) is not available in this browser/WebView. Here is the note text:', {
            notes: [chosen]
          });
        }
        return;
      }

      if (cmd.intent === 'delete') {
        if (!cmd.query) {
          appendBotMessage('Which note should I delete? Try "delete latest" or "delete grocery".');
          return;
        }
        var delMatches = resolveTargetNotes(cmd.query);
        if (!delMatches.length) {
          appendBotMessage('🗑️ No note matched "' + cmd.query + '" to delete.');
          return;
        }
        if (delMatches.length === 1) {
          var single = delMatches[0];
          appendBotMessage('Confirm deletion for "' + single.title + '" in the dialog.', { notes: [single] });
          requestDeleteNote(single, function (removed) {
            appendBotMessage('🗑️ Deleted "' + removed.title + '".');
          });
          return;
        }
        var suggestions = delMatches.slice(0, 4).map(function (n) {
          return {
            label: '🗑️ Delete "' + (n.title.length > 26 ? n.title.slice(0, 24) + '…' : n.title) + '"',
            action: 'delete_id',
            noteId: n.id
          };
        });
        appendBotMessage('Multiple notes matched "' + cmd.query + '". Tap the one you want to delete:', {
          notes: delMatches.slice(0, 4),
          suggestions: suggestions
        });
        return;
      }

      // Source-grounded Q&A when Active Sources are selected
      if (featuresCtrl && featuresCtrl.getActiveSourcesCount() > 0 && (cmd.intent === 'unknown' || cmd.intent === 'format_auto')) {
        featuresCtrl.answerActiveSourcesQuestion(trimmed);
        return;
      }

      // Short unprefixed message -> offer 1-tap Save, Format, or Search
      appendBotMessage('Would you like to save "' + trimmed + '" as a note or search for it?', {
        suggestions: [
          { label: '💾 Save as Note', action: 'save_raw', payload: trimmed, primary: true },
          { label: '✨ Format as Bullets', action: 'format_raw', payload: trimmed },
          { label: '🔍 Search Notes', action: 'search_raw', payload: trimmed }
        ]
      });
    }

    function renderInitialChat() {
      dom.chatMessages.innerHTML = '';
      if (!state.chatHistory.length) {
        appendBotMessage(
          'Welcome to Notes Bot! 🤖\nI work 100% offline in English, Hinglish, and हिंदी.\n\n• Save notes: "save: Buy milk" or "नोट सेव करो: शाम को दवा लाना"\n• Clean rough text: paste messy text or type "format: ..."\n• Search, List, Read Aloud (auto EN / HI), or Delete with confirmation.\n\n2 labeled sample notes (English & हिंदी) are already loaded for you to test!',
          {
            suggestions: [
              { label: '📋 Show Sample Notes', action: 'run_cmd', command: 'list notes', primary: true },
              { label: '🔊 Read Latest Aloud', action: 'run_cmd', command: 'read latest' },
              { label: '🇮🇳 हिंदी कमांड्स', action: 'run_cmd', command: 'हिंदी मदद' }
            ]
          }
        );
      } else {
        for (var i = 0; i < state.chatHistory.length; i++) {
          renderChatMessageDOM(state.chatHistory[i]);
        }
        dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
      }
    }

    // AI Status, Settings Modal, Presets & File Upload Workflow
    function updateAiStatusUI() {
      var hasKey = Boolean(getStoredGeminiKey());
      dom.headerStatusPill.classList.toggle('ai-active', hasKey);
      dom.headerStatusText.textContent = hasKey ? 'Gemini AI' : 'Offline';
      dom.btnAiSettings.classList.toggle('configured', hasKey);
      dom.btnAiSettingsLabel.textContent = hasKey ? 'AI ✓' : 'AI';
      renderAttachmentBar();
    }

    function updatePresetUI() {
      var btns = dom.presetChips ? dom.presetChips.querySelectorAll('.preset-btn') : [];
      for (var i = 0; i < btns.length; i++) {
        var preset = btns[i].getAttribute('data-preset');
        btns[i].classList.toggle('active', preset === ui.activePreset);
      }
      if (dom.btnConvertAttachment) {
        var info = PRESET_CONFIG[ui.activePreset] || PRESET_CONFIG['crystal-bullets'];
        dom.btnConvertAttachment.textContent = '✨ ' + info.label;
      }
    }

    function renderAttachmentBar() {
      var queue = Array.isArray(ui.pendingAttachments) ? ui.pendingAttachments : [];
      if (!queue.length) {
        dom.attachmentBar.classList.add('hidden');
        dom.btnAttachFile.classList.remove('has-file');
        dom.attachmentQueueList.innerHTML = '';
        return;
      }

      dom.attachmentBar.classList.remove('hidden');
      dom.btnAttachFile.classList.add('has-file');

      var totalBytes = 0;
      var hasPdf = false;
      for (var i = 0; i < queue.length; i++) {
        totalBytes += Number(queue[i].size) || 0;
        if (queue[i].kind === 'pdf') hasPdf = true;
      }

      dom.attachmentSummary.textContent =
        queue.length === 1
          ? '1 file attached (' + formatFileSize(totalBytes) + ')'
          : queue.length + ' files attached (' + formatFileSize(totalBytes) + ' total)';

      var isMulti = queue.length >= 2;
      dom.batchModeToggle.classList.toggle('hidden', !isMulti);
      dom.btnClearAttachments.classList.toggle('hidden', !isMulti);
      dom.btnBatchSeparate.classList.toggle('active', ui.batchMode === 'separate');
      dom.btnBatchCombine.classList.toggle('active', ui.batchMode === 'combine');

      dom.attachmentQueueList.innerHTML = '';
      for (var q = 0; q < queue.length; q++) {
        (function (item) {
          var chip = document.createElement('div');
          chip.className = 'attachment-chip';

          var badge = document.createElement('span');
          badge.className = 'attachment-type-badge';
          badge.textContent = item.badge;

          var nameEl = document.createElement('span');
          nameEl.className = 'attachment-name';
          nameEl.textContent = item.name;
          nameEl.title = item.name;

          var sizeEl = document.createElement('span');
          sizeEl.className = 'attachment-size';
          sizeEl.textContent = item.sizeLabel;

          var rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'attachment-remove-btn';
          rmBtn.setAttribute('aria-label', 'Remove ' + item.name);
          rmBtn.title = 'Remove';
          rmBtn.textContent = '×';
          rmBtn.addEventListener('click', function () {
            removePendingAttachment(item.id);
          });

          chip.appendChild(badge);
          chip.appendChild(nameEl);
          chip.appendChild(sizeEl);
          chip.appendChild(rmBtn);
          dom.attachmentQueueList.appendChild(chip);
        })(queue[q]);
      }

      var needsKeyForPdf = hasPdf && !getStoredGeminiKey();
      dom.btnAttachmentAiSetup.classList.toggle('hidden', !needsKeyForPdf);

      var info = PRESET_CONFIG[ui.activePreset] || PRESET_CONFIG['crystal-bullets'];
      if (queue.length === 1) {
        dom.btnConvertAttachment.textContent = '✨ ' + info.label;
      } else if (ui.batchMode === 'combine') {
        dom.btnConvertAttachment.textContent = '✨ Combine ' + queue.length + ' Files';
      } else {
        dom.btnConvertAttachment.textContent = '✨ Convert ' + queue.length + ' Files';
      }
    }

    function removePendingAttachment(attId) {
      ui.pendingAttachments = (ui.pendingAttachments || []).filter(function (a) { return a.id !== attId; });
      if (dom.fileUploadInput && !ui.pendingAttachments.length) {
        dom.fileUploadInput.value = '';
      }
      renderAttachmentBar();
    }

    function clearPendingAttachments() {
      ui.pendingAttachments = [];
      if (dom.fileUploadInput) dom.fileUploadInput.value = '';
      renderAttachmentBar();
    }

    function appendLoadingBubble(text) {
      var el = document.createElement('div');
      el.className = 'chat-msg bot';
      var bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      bubble.textContent = text;
      el.appendChild(bubble);
      dom.chatMessages.appendChild(el);
      dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
      return el;
    }

    function removeLoadingBubble(el) {
      if (el && el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }

    function saveAndDisplayOfflineStructured(rawText, options) {
      var opts = options || {};
      var structured = structureRoughText(rawText, {
        preset: opts.preset || ui.activePreset,
        titleHint: opts.titleHint || ''
      });
      if (opts.sourceFilename) {
        structured.rawSource = String(rawText || '').slice(0, 24000);
      }
      if (opts.sourceTags && opts.sourceTags.length) {
        var seen = {};
        var merged = [];
        var allTags = (structured.tags || []).concat(opts.sourceTags);
        for (var i = 0; i < allTags.length; i++) {
          var t = String(allTags[i] || '').toLowerCase();
          if (t && !seen[t]) {
            seen[t] = true;
            merged.push(t);
          }
        }
        structured.tags = merged;
      }
      var created = createNote(structured);
      var presetLabel = (PRESET_CONFIG[opts.preset || ui.activePreset] || PRESET_CONFIG['crystal-bullets']).label;
      var msg = opts.sourceFilename
        ? '📄 Converted "' + opts.sourceFilename + '" offline (' + presetLabel + ') & saved to Notes Library!'
        : (opts.autoDetected
          ? '✨ Detected rough text — cleaned into ' + structured.bulletCount + ' structured bullets (' + presetLabel + ') & saved!'
          : '✨ Formatted into ' + structured.bulletCount + ' clean bullet points (' + presetLabel + ') & saved!');
      appendBotMessage(msg, { notes: [created] });
    }

    function formatTextWithAiOrOffline(opts) {
      var apiKey = getStoredGeminiKey();
      var preset = opts.preset || ui.activePreset;
      if (!apiKey) {
        saveAndDisplayOfflineStructured(opts.rawText, opts);
        return;
      }

      if (ui.aiBusy) {
        showToast('Please wait for the current AI request to finish.', 'info');
        return;
      }
      ui.aiBusy = true;
      var loadingEl = appendLoadingBubble('🤖 Generating ' + PRESET_CONFIG[preset].label + ' notes with Gemini...');
      var model = state.geminiModel || DEFAULT_GEMINI_MODEL;
      var requestBody = buildGeminiRequestBody({
        promptText: opts.rawText,
        preset: preset,
        outputLanguage: state.geminiLanguage || 'auto',
        userInstruction: opts.userInstruction || '',
        sourceFilename: opts.sourceFilename || ''
      });

      callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: requestBody })
        .then(function (json) {
          removeLoadingBubble(loadingEl);
          ui.aiBusy = false;
          var parsedNote = parseGeminiNoteResponse(json, opts.titleHint || '', opts.sourceTags || []);
          if (opts.sourceFilename) {
            parsedNote.rawSource = String(opts.rawText || '').slice(0, 24000);
          }
          var created = createNote(parsedNote);
          var prefix = opts.sourceFilename
            ? '✨ Gemini converted "' + opts.sourceFilename + '" (' + PRESET_CONFIG[preset].label + ') & saved!'
            : '✨ Gemini formatted your notes (' + PRESET_CONFIG[preset].label + ') & saved!';
          appendBotMessage(prefix, { notes: [created] });
        })
        .catch(function (err) {
          removeLoadingBubble(loadingEl);
          ui.aiBusy = false;
          if (err && err.isNetworkError) {
            showToast('Network unavailable — used offline formatter instead.', 'warning');
            saveAndDisplayOfflineStructured(opts.rawText, opts);
          } else {
            appendBotMessage(
              '⚠️ ' + (err && err.message ? err.message : 'Gemini request failed.') + '\nFalling back to offline formatter...',
              {
                suggestions: [{ label: '⚙️ Open AI Settings', action: 'open_ai_settings' }]
              }
            );
            saveAndDisplayOfflineStructured(opts.rawText, opts);
          }
        });
    }

    function readSingleUploadFile(file) {
      return new Promise(function (resolve) {
        var check = validateUploadFile(file);
        if (!check.ok) {
          resolve({ ok: false, reason: check.reason });
          return;
        }
        if (typeof FileReader === 'undefined') {
          resolve({ ok: false, reason: 'FileReader API is unavailable in this environment.' });
          return;
        }

        var reader = new FileReader();
        reader.onerror = function () {
          resolve({ ok: false, reason: 'Failed to read "' + file.name + '".' });
        };

        if (check.kind === 'pdf') {
          reader.onload = function () {
            var dataUrl = String(reader.result || '');
            var commaIdx = dataUrl.indexOf(',');
            var base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
            if (!base64) {
              resolve({ ok: false, reason: 'Could not read PDF bytes for "' + file.name + '".' });
              return;
            }
            resolve({
              ok: true,
              item: {
                id: createId('att'),
                name: file.name,
                ext: check.ext,
                badge: check.badge,
                kind: 'pdf',
                size: file.size,
                sizeLabel: check.sizeLabel,
                base64: base64
              }
            });
          };
          reader.readAsDataURL(file);
        } else {
          reader.onload = function () {
            var cleanText = preprocessTextFileContent(String(reader.result || ''), check.ext);
            if (!cleanText) {
              resolve({ ok: false, reason: '"' + file.name + '" appears to be empty.' });
              return;
            }
            resolve({
              ok: true,
              item: {
                id: createId('att'),
                name: file.name,
                ext: check.ext,
                badge: check.badge,
                kind: 'text',
                size: file.size,
                sizeLabel: check.sizeLabel,
                text: cleanText
              }
            });
          };
          reader.readAsText(file);
        }
      });
    }

    function handleSelectedFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;

      Promise.all(files.map(readSingleUploadFile)).then(function (results) {
        var addedCount = 0;
        var dupCount = 0;
        var errorMsgs = [];
        var pdfAdded = false;

        for (var i = 0; i < results.length; i++) {
          var res = results[i];
          if (!res.ok) {
            errorMsgs.push(res.reason);
            continue;
          }
          var dedup = dedupeAttachmentQueue(ui.pendingAttachments, res.item);
          if (dedup.added) {
            ui.pendingAttachments = dedup.queue;
            addedCount += 1;
            if (res.item.kind === 'pdf') pdfAdded = true;
          } else {
            dupCount += 1;
          }
        }

        if (dom.fileUploadInput) dom.fileUploadInput.value = '';
        renderAttachmentBar();

        if (errorMsgs.length) {
          showToast(errorMsgs[0] + (errorMsgs.length > 1 ? ' (+' + (errorMsgs.length - 1) + ' more skipped)' : ''), 'warning');
        }
        if (addedCount > 0) {
          if (ui.activeTab !== 'bot') switchTab('bot');
          if (pdfAdded && !getStoredGeminiKey()) {
            showToast(
              'Queued ' + addedCount + ' file(s). Add a Gemini API key in AI Settings to analyze PDFs.',
              'info',
              'AI Settings',
              openAiSettingsModal
            );
          } else {
            showToast('Added ' + addedCount + ' file' + (addedCount === 1 ? '' : 's') + ' to queue', 'success');
          }
          dom.chatInput.focus();
        } else if (dupCount > 0 && !errorMsgs.length) {
          showToast('Selected file(s) already in queue.', 'info');
        }
      });
    }

    function convertSingleAttachmentWithGeminiOrOffline(att, preset, userInstruction) {
      var apiKey = getStoredGeminiKey();
      var model = state.geminiModel || DEFAULT_GEMINI_MODEL;
      var sourceTags = makeSourceTags(att.name, att.ext);
      var titleHint = att.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

      if (att.kind === 'pdf') {
        if (!apiKey) {
          return Promise.resolve({ skippedPdf: att.name });
        }
        var pdfReq = buildGeminiRequestBody({
          preset: preset,
          outputLanguage: state.geminiLanguage || 'auto',
          userInstruction: userInstruction,
          sourceFilename: att.name,
          filePayload: { kind: 'pdf', base64: att.base64 }
        });
        return callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: pdfReq }).then(
          function (json) {
            var parsed = parseGeminiNoteResponse(json, titleHint || att.name, sourceTags);
            parsed.rawSource = 'PDF File: ' + att.name + ' (' + att.sizeLabel + ')';
            var created = createNote(parsed);
            return { note: created, usedAi: true };
          },
          function (err) {
            return { error: att.name + ': ' + (err && err.message ? err.message : 'PDF conversion failed') };
          }
        );
      }

      // Text file (.txt, .md, .csv, .json, .html)
      var offlineMake = function () {
        var structured = structureRoughText(att.text, { preset: preset, titleHint: titleHint });
        structured.rawSource = String(att.text || '').slice(0, 24000);
        var mergedTags = (structured.tags || []).concat(sourceTags);
        var seen = {};
        structured.tags = mergedTags.filter(function (t) {
          var low = String(t || '').toLowerCase();
          if (!low || seen[low]) return false;
          seen[low] = true;
          return true;
        });
        return { note: createNote(structured), usedAi: false };
      };

      if (!apiKey) {
        return Promise.resolve(offlineMake());
      }

      var textReq = buildGeminiRequestBody({
        promptText: att.text,
        preset: preset,
        outputLanguage: state.geminiLanguage || 'auto',
        userInstruction: userInstruction,
        sourceFilename: att.name
      });
      return callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: textReq }).then(
        function (json) {
          var parsed = parseGeminiNoteResponse(json, titleHint || att.name, sourceTags);
          parsed.rawSource = String(att.text || '').slice(0, 24000);
          return { note: createNote(parsed), usedAi: true };
        },
        function (err) {
          var fallback = offlineMake();
          fallback.fallbackReason = att.name + ': ' + (err && err.message ? err.message : 'Gemini unavailable');
          return fallback;
        }
      );
    }

    function processPendingAttachments(userInstruction) {
      var queue = (ui.pendingAttachments || []).slice();
      if (!queue.length) return;

      var preset = ui.activePreset || 'crystal-bullets';
      var presetLabel = PRESET_CONFIG[preset].label;
      var apiKey = getStoredGeminiKey();

      // If ONLY PDFs are queued and no Gemini API key is set, keep them queued & prompt AI Settings
      var hasAnyText = queue.some(function (a) { return a.kind === 'text'; });
      if (!hasAnyText && !apiKey) {
        var pdfNames = queue.map(function (a) { return '"' + a.name + '"'; }).join(', ');
        appendBotMessage(
          '🔑 A Gemini API key is required to analyze PDF file(s): ' + pdfNames +
          '.\nOpen AI Settings to add your key (saved only in browser localStorage). Text files (.txt, .md, .csv, .json, .html) work 100% offline without a key!',
          {
            suggestions: [{ label: '🔑 Open AI Settings', action: 'open_ai_settings', primary: true }]
          }
        );
        return;
      }

      if (ui.aiBusy) {
        showToast('Please wait for the current AI conversion to finish.', 'info');
        return;
      }

      // Single-file fast path
      if (queue.length === 1) {
        var single = queue[0];
        clearPendingAttachments();
        appendUserMessage(
          '📎 Uploaded ' + single.badge + ': ' + single.name + ' (' + single.sizeLabel + ') • Style: ' + presetLabel +
          (userInstruction ? '\nInstruction: ' + userInstruction : '')
        );
        ui.aiBusy = Boolean(apiKey);
        var singleLoad = apiKey
          ? appendLoadingBubble('🤖 Converting "' + single.name + '" with Gemini (' + presetLabel + ')...')
          : null;

        convertSingleAttachmentWithGeminiOrOffline(single, preset, userInstruction).then(function (res) {
          removeLoadingBubble(singleLoad);
          ui.aiBusy = false;
          if (res.note) {
            var prefix = res.usedAi
              ? '✨ Gemini converted "' + single.name + '" (' + presetLabel + ') & saved!'
              : '📄 Converted "' + single.name + '" offline (' + presetLabel + ') & saved!';
            appendBotMessage(prefix, { notes: [res.note] });
          } else {
            appendBotMessage('⚠️ ' + (res.error || 'Could not process file.'), {
              suggestions: [{ label: '⚙️ Open AI Settings', action: 'open_ai_settings' }]
            });
          }
        });
        return;
      }

      // Multi-file Batch or Combine
      var mode = ui.batchMode === 'combine' ? 'combine' : 'separate';
      clearPendingAttachments();
      appendUserMessage(
        '📎 Uploaded ' + queue.length + ' files (' +
        (mode === 'combine' ? 'Combine into 1 Note' : 'Separate Notes') +
        ' • ' + presetLabel + '):\n' +
        queue.map(function (q) { return '• ' + q.name + ' (' + q.sizeLabel + ')'; }).join('\n') +
        (userInstruction ? '\nInstruction: ' + userInstruction : '')
      );

      if (mode === 'combine') {
        var textItems = queue.filter(function (a) { return a.kind === 'text'; });
        var pdfItems = queue.filter(function (a) { return a.kind === 'pdf'; });

        if (!apiKey) {
          var combinedOffline = combineTextAttachmentsOffline(textItems, preset);
          var savedOffline = createNote(combinedOffline);
          var notice = '📚 Combined ' + textItems.length + ' text file(s) offline into 1 note!';
          var sugs = [];
          if (pdfItems.length) {
            notice += '\n\n🔑 Skipped ' + pdfItems.length + ' PDF(s) requiring a Gemini API key: ' +
              pdfItems.map(function (p) { return p.name; }).join(', ');
            sugs.push({ label: '🔑 Open AI Settings', action: 'open_ai_settings', primary: true });
          }
          appendBotMessage(notice, { notes: [savedOffline], suggestions: sugs });
          return;
        }

        ui.aiBusy = true;
        var combLoad = appendLoadingBubble('🤖 Combining ' + queue.length + ' files into 1 note with Gemini...');
        var model = state.geminiModel || DEFAULT_GEMINI_MODEL;

        var runSequentialThenSynthesize = function () {
          var extracted = [];
          var skippedErrors = [];
          var idx = 0;

          function step() {
            if (idx >= queue.length) {
              if (!extracted.length) {
                removeLoadingBubble(combLoad);
                ui.aiBusy = false;
                appendBotMessage('⚠️ Could not extract content from the uploaded files.\n' + skippedErrors.join('\n'), {
                  suggestions: [{ label: '⚙️ Open AI Settings', action: 'open_ai_settings' }]
                });
                return;
              }
              if (combLoad && combLoad.firstChild) {
                combLoad.firstChild.textContent = '🤖 Synthesizing ' + extracted.length + ' extracted files into 1 note...';
              }
              var T = window.NotesBotTemplates;
              var synReq = T ? T.buildSynthesisGeminiBody(extracted, state.geminiLanguage || 'auto') : null;
              if (!synReq) {
                removeLoadingBubble(combLoad);
                ui.aiBusy = false;
                var offCombined = combineTextAttachmentsOffline(textItems, preset);
                var createdFallback = createNote(offCombined);
                appendBotMessage('📄 Combined files into 1 note:', { notes: [createdFallback] });
                return;
              }
              callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: synReq }).then(
                function (synJson) {
                  removeLoadingBubble(combLoad);
                  ui.aiBusy = false;
                  var tagsAll = { combined: true };
                  queue.forEach(function (a) {
                    makeSourceTags(a.name, a.ext).forEach(function (t) { tagsAll[t] = true; });
                  });
                  var parsedSyn = parseGeminiNoteResponse(synJson, 'Combined Notes (' + queue.length + ' files)', Object.keys(tagsAll));
                  parsedSyn.rawSource = extracted.map(function (e) { return '=== ' + e.title + ' ===\n' + e.body; }).join('\n\n').slice(0, 24000);
                  var finalNote = createNote(parsedSyn);
                  var extraErr = skippedErrors.length ? '\n\n⚠️ Skipped:\n' + skippedErrors.join('\n') : '';
                  appendBotMessage('✨ Combined ' + extracted.length + ' files into 1 structured note!' + extraErr, {
                    notes: [finalNote]
                  });
                },
                function () {
                  removeLoadingBubble(combLoad);
                  ui.aiBusy = false;
                  var offSynth = T.synthesizeNotesOffline(extracted);
                  var createdOffSyn = createNote(offSynth);
                  appendBotMessage('📄 Synthesized extracted files into 1 note:', { notes: [createdOffSyn] });
                }
              );
              return;
            }

            var f = queue[idx];
            idx += 1;
            if (combLoad && combLoad.firstChild) {
              combLoad.firstChild.textContent = '⏳ Extracting ' + idx + ' of ' + queue.length + ': ' + f.name + '...';
            }
            if (f.kind === 'text') {
              extracted.push({ id: 'tmp-' + idx, title: f.name, body: f.text, category: 'General', tags: makeSourceTags(f.name, f.ext) });
              step();
            } else {
              var pReq = buildGeminiRequestBody({
                preset: preset,
                outputLanguage: state.geminiLanguage || 'auto',
                sourceFilename: f.name,
                filePayload: { kind: 'pdf', base64: f.base64 }
              });
              callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: pReq }).then(
                function (pJson) {
                  var pParsed = parseGeminiNoteResponse(pJson, f.name, makeSourceTags(f.name, f.ext));
                  extracted.push({ id: 'tmp-' + idx, title: pParsed.title, body: pParsed.body, category: pParsed.category, tags: pParsed.tags });
                  step();
                },
                function (err) {
                  skippedErrors.push('• ' + f.name + ': ' + (err && err.message ? err.message : 'failed'));
                  step();
                }
              );
            }
          }
          step();
        };

        if (isCombinedPayloadSafe(queue)) {
          var combReq = buildCombinedGeminiRequestBody({
            attachments: queue,
            preset: preset,
            outputLanguage: state.geminiLanguage || 'auto',
            userInstruction: userInstruction
          });
          callGeminiGenerate({ apiKey: apiKey, model: model, requestBody: combReq }).then(
            function (json) {
              removeLoadingBubble(combLoad);
              ui.aiBusy = false;
              var allTags = { combined: true };
              queue.forEach(function (a) {
                makeSourceTags(a.name, a.ext).forEach(function (t) { allTags[t] = true; });
              });
              var parsed = parseGeminiNoteResponse(json, 'Combined Notes (' + queue.length + ' files)', Object.keys(allTags));
              parsed.rawSource = queue.map(function (a) {
                return a.kind === 'text' ? '=== ' + a.name + ' ===\n' + a.text : '=== PDF: ' + a.name + ' (' + a.sizeLabel + ') ===';
              }).join('\n\n').slice(0, 24000);
              var created = createNote(parsed);
              appendBotMessage('✨ Gemini combined ' + queue.length + ' files into 1 structured note!', { notes: [created] });
            },
            function (err) {
              if (err && (err.status === 400 || err.status === 413)) {
                runSequentialThenSynthesize();
              } else {
                removeLoadingBubble(combLoad);
                ui.aiBusy = false;
                if (textItems.length) {
                  var offFallback = combineTextAttachmentsOffline(textItems, preset);
                  var createdOff = createNote(offFallback);
                  appendBotMessage(
                    '⚠️ ' + (err && err.message ? err.message : 'Gemini unavailable.') + '\nCombined readable text files offline instead:',
                    {
                      notes: [createdOff],
                      suggestions: [{ label: '⚙️ Open AI Settings', action: 'open_ai_settings' }]
                    }
                  );
                } else {
                  appendBotMessage('⚠️ ' + (err && err.message ? err.message : 'Combined Gemini request failed.'), {
                    suggestions: [{ label: '⚙️ Open AI Settings', action: 'open_ai_settings' }]
                  });
                }
              }
            }
          );
        } else {
          runSequentialThenSynthesize();
        }
        return;
      }

      // Separate Notes (Batch) mode
      ui.aiBusy = Boolean(apiKey);
      var batchLoad = appendLoadingBubble('⏳ Processing 1 of ' + queue.length + ': ' + queue[0].name + '...');
      var createdNotes = [];
      var skippedPdfs = [];
      var errors = [];
      var pos = 0;

      function nextBatchItem() {
        if (pos >= queue.length) {
          removeLoadingBubble(batchLoad);
          ui.aiBusy = false;
          var lines = ['✅ Batch complete: created ' + createdNotes.length + ' of ' + queue.length + ' note(s).'];
          var sugs = [];
          if (skippedPdfs.length) {
            lines.push('🔑 Skipped ' + skippedPdfs.length + ' PDF(s) needing a Gemini API key: ' + skippedPdfs.join(', '));
            sugs.push({ label: '🔑 Open AI Settings', action: 'open_ai_settings', primary: true });
          }
          if (errors.length) {
            lines.push('⚠️ Failed files:\n' + errors.join('\n'));
          }
          appendBotMessage(lines.join('\n\n'), {
            notes: createdNotes,
            suggestions: sugs
          });
          return;
        }

        var item = queue[pos];
        pos += 1;
        if (batchLoad && batchLoad.firstChild) {
          batchLoad.firstChild.textContent = '⏳ Processing ' + pos + ' of ' + queue.length + ': ' + item.name + '...';
        }
        convertSingleAttachmentWithGeminiOrOffline(item, preset, userInstruction).then(function (res) {
          if (res.note) createdNotes.push(res.note);
          if (res.skippedPdf) skippedPdfs.push(res.skippedPdf);
          if (res.error) errors.push('• ' + res.error);
          if (res.fallbackReason) errors.push('• ' + res.fallbackReason + ' (saved offline)');
          nextBatchItem();
        });
      }

      nextBatchItem();
    }

    function openAiSettingsModal() {
      var existingKey = getStoredGeminiKey();
      dom.geminiKeyInput.value = existingKey;
      dom.geminiKeyInput.type = 'password';
      dom.btnToggleKeyVisibility.textContent = 'Show';

      var savedModel = state.geminiModel || DEFAULT_GEMINI_MODEL;
      var presetModels = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
      if (presetModels.indexOf(savedModel) !== -1) {
        dom.geminiModelSelect.value = savedModel;
        dom.geminiCustomModelGroup.classList.add('hidden');
        dom.geminiCustomModelInput.value = '';
      } else {
        dom.geminiModelSelect.value = 'custom';
        dom.geminiCustomModelGroup.classList.remove('hidden');
        dom.geminiCustomModelInput.value = savedModel;
      }

      dom.geminiLangSelect.value = state.geminiLanguage || 'auto';
      dom.aiTestStatus.classList.add('hidden');
      dom.aiTestStatus.className = 'ai-test-status hidden';
      dom.aiTestStatus.textContent = '';

      dom.aiSettingsModalBackdrop.classList.remove('hidden');
      setTimeout(function () {
        dom.geminiKeyInput.focus();
      }, 30);
    }

    function closeAiSettingsModal() {
      dom.aiSettingsModalBackdrop.classList.add('hidden');
    }

    function getSelectedModalModel() {
      if (dom.geminiModelSelect.value === 'custom') {
        return dom.geminiCustomModelInput.value.trim() || DEFAULT_GEMINI_MODEL;
      }
      return dom.geminiModelSelect.value || DEFAULT_GEMINI_MODEL;
    }

    function showAiTestStatus(message, statusType) {
      dom.aiTestStatus.textContent = message;
      dom.aiTestStatus.className = 'ai-test-status' + (statusType ? ' ' + statusType : '');
      dom.aiTestStatus.classList.remove('hidden');
    }

    function testGeminiConnection() {
      var key = dom.geminiKeyInput.value.trim();
      var model = getSelectedModalModel();
      if (!key) {
        showAiTestStatus('Enter a Gemini API key first to test the connection.', 'error');
        return;
      }
      dom.btnTestGemini.disabled = true;
      showAiTestStatus('Testing connection to ' + model + '...', '');

      callGeminiGenerate({
        apiKey: key,
        model: model,
        requestBody: {
          contents: [{ role: 'user', parts: [{ text: 'Reply with the word OK.' }] }],
          generationConfig: { maxOutputTokens: 16 }
        }
      })
        .then(function () {
          dom.btnTestGemini.disabled = false;
          showAiTestStatus('✅ Connected successfully to ' + model + '!', 'success');
        })
        .catch(function (err) {
          dom.btnTestGemini.disabled = false;
          showAiTestStatus('❌ ' + (err && err.message ? err.message : 'Connection failed.'), 'error');
        });
    }

    // Mic Dictation (Web Speech API)
    function updateMicUI() {
      dom.btnMicLang.textContent = state.micLang === 'hi-IN' ? 'HI' : 'EN';
      dom.btnMic.classList.toggle('listening', ui.mic.listening);
      dom.btnMic.classList.toggle('unavailable', !ui.mic.SpeechRec);
      dom.btnMic.setAttribute('aria-label', ui.mic.listening ? 'Stop voice dictation' : 'Start voice dictation');
    }

    function toggleMicDictation() {
      if (!ui.mic.SpeechRec) {
        showToast(
          'Voice dictation (SpeechRecognition) is unavailable in this browser/WebView. Use your keyboard mic instead.',
          'warning'
        );
        return;
      }

      if (ui.mic.listening && ui.mic.recognition) {
        try {
          ui.mic.recognition.stop();
        } catch (e) {}
        ui.mic.listening = false;
        updateMicUI();
        return;
      }

      var baseText = dom.chatInput.value ? dom.chatInput.value.trimEnd() + ' ' : '';
      var recognition = new ui.mic.SpeechRec();
      recognition.lang = state.micLang;
      recognition.interimResults = true;
      recognition.continuous = false;

      recognition.onstart = function () {
        ui.mic.listening = true;
        updateMicUI();
        showToast('Listening (' + state.micLang + ')...', 'info');
      };

      recognition.onresult = function (event) {
        var transcript = '';
        for (var i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        dom.chatInput.value = baseText + transcript.trim();
        autoResizeTextarea(dom.chatInput);
      };

      recognition.onerror = function (event) {
        ui.mic.listening = false;
        updateMicUI();
        var err = event && event.error ? event.error : 'unknown';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          showToast('Microphone permission denied or unavailable here.', 'warning');
        } else if (err === 'no-speech') {
          showToast('No speech detected. Try speaking again.', 'info');
        } else if (err !== 'aborted') {
          showToast('Dictation error (' + err + '). Check offline speech support or use keyboard mic.', 'warning');
        }
      };

      recognition.onend = function () {
        ui.mic.listening = false;
        ui.mic.recognition = null;
        updateMicUI();
      };

      ui.mic.recognition = recognition;
      try {
        recognition.start();
      } catch (err) {
        ui.mic.listening = false;
        updateMicUI();
        showToast('Could not start voice dictation in this WebView.', 'warning');
      }
    }

    function autoResizeTextarea(el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 140) + 'px';
    }

    // Event Wiring
    function bindEvents() {
      dom.btnAiSettings.addEventListener('click', openAiSettingsModal);
      dom.btnAttachmentAiSetup.addEventListener('click', openAiSettingsModal);
      dom.btnCloseAiSettings.addEventListener('click', closeAiSettingsModal);
      dom.btnCancelAiSettings.addEventListener('click', closeAiSettingsModal);

      dom.btnToggleKeyVisibility.addEventListener('click', function () {
        var isHidden = dom.geminiKeyInput.type === 'password';
        dom.geminiKeyInput.type = isHidden ? 'text' : 'password';
        dom.btnToggleKeyVisibility.textContent = isHidden ? 'Hide' : 'Show';
      });

      dom.geminiModelSelect.addEventListener('change', function () {
        var isCustom = dom.geminiModelSelect.value === 'custom';
        dom.geminiCustomModelGroup.classList.toggle('hidden', !isCustom);
        if (isCustom) dom.geminiCustomModelInput.focus();
      });

      dom.btnTestGemini.addEventListener('click', testGeminiConnection);

      dom.btnClearGeminiKey.addEventListener('click', function () {
        clearStoredGeminiKey();
        dom.geminiKeyInput.value = '';
        updateAiStatusUI();
        showAiTestStatus('Cleared saved API key from localStorage. Offline mode active.', '');
        showToast('Gemini API key cleared', 'info');
      });

      dom.aiSettingsForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var keyVal = dom.geminiKeyInput.value.trim();
        var modelVal = getSelectedModalModel();
        var langVal = dom.geminiLangSelect.value || 'auto';

        setStoredGeminiKey(keyVal);
        state.geminiModel = modelVal;
        state.geminiLanguage = langVal;
        persistState();
        updateAiStatusUI();
        closeAiSettingsModal();
        showToast(
          keyVal ? 'AI Settings saved (' + modelVal + ')' : 'AI Settings saved (Offline mode)',
          'success'
        );
      });

      dom.btnThemeToggle.addEventListener('click', function () {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      });

      dom.btnHelpModal.addEventListener('click', function () {
        dom.helpModalBackdrop.classList.remove('hidden');
      });
      dom.btnCloseHelpModal.addEventListener('click', function () {
        dom.helpModalBackdrop.classList.add('hidden');
      });
      dom.btnDoneHelpModal.addEventListener('click', function () {
        dom.helpModalBackdrop.classList.add('hidden');
      });

      dom.tabBot.addEventListener('click', function () { switchTab('bot'); });
      dom.tabLibrary.addEventListener('click', function () { switchTab('library'); });

      // Audio Player Controls
      dom.btnTogglePlayerOptions.addEventListener('click', function () {
        var collapsed = dom.audioPlayer.classList.toggle('collapsed');
        dom.btnTogglePlayerOptions.setAttribute('aria-expanded', String(!collapsed));
      });

      dom.btnPlay.addEventListener('click', function () {
        if (ui.tts.status === 'paused') {
          pauseOrResumeSpeech();
          return;
        }
        var target = (ui.tts.noteId && getNoteById(ui.tts.noteId)) || getLatestNote();
        playNoteAloud(target);
      });

      dom.btnPauseResume.addEventListener('click', pauseOrResumeSpeech);
      dom.btnStop.addEventListener('click', stopSpeech);

      for (var i = 0; i < dom.speedBtns.length; i++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            var rate = Number(btn.getAttribute('data-rate'));
            setSpeechRate(rate);
          });
        })(dom.speedBtns[i]);
      }

      dom.voiceSelect.addEventListener('change', function () {
        state.voiceURI = dom.voiceSelect.value || 'auto';
        persistState();
        if (ui.tts.status === 'playing') {
          ui.tts.sessionId += 1;
          try { window.speechSynthesis.cancel(); } catch (e) {}
          speakCurrentChunk();
        } else {
          updateAudioPlayerUI();
        }
      });

      // Bot Chat Events & Multi-File Upload
      dom.btnAttachFile.addEventListener('click', function () {
        dom.fileUploadInput.click();
      });
      dom.btnLibraryUpload.addEventListener('click', function () {
        dom.fileUploadInput.click();
      });
      dom.fileUploadInput.addEventListener('change', function () {
        if (dom.fileUploadInput.files && dom.fileUploadInput.files.length) {
          handleSelectedFiles(dom.fileUploadInput.files);
        }
      });
      dom.btnClearAttachments.addEventListener('click', clearPendingAttachments);
      dom.btnBatchSeparate.addEventListener('click', function () {
        ui.batchMode = 'separate';
        renderAttachmentBar();
      });
      dom.btnBatchCombine.addEventListener('click', function () {
        ui.batchMode = 'combine';
        renderAttachmentBar();
      });
      dom.btnConvertAttachment.addEventListener('click', function () {
        var extra = dom.chatInput.value.trim();
        dom.chatInput.value = '';
        autoResizeTextarea(dom.chatInput);
        processPendingAttachments(extra);
      });

      if (dom.composerDock) {
        dom.composerDock.addEventListener('dragenter', function (e) {
          e.preventDefault();
          dom.composerDock.classList.add('drag-active');
        });
        dom.composerDock.addEventListener('dragover', function (e) {
          e.preventDefault();
          dom.composerDock.classList.add('drag-active');
        });
        dom.composerDock.addEventListener('dragleave', function (e) {
          if (e.target === dom.composerDock) {
            dom.composerDock.classList.remove('drag-active');
          }
        });
        dom.composerDock.addEventListener('drop', function (e) {
          e.preventDefault();
          dom.composerDock.classList.remove('drag-active');
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            handleSelectedFiles(e.dataTransfer.files);
          }
        });
      }

      dom.presetChips.addEventListener('click', function (e) {
        var btn = e.target.closest('.preset-btn');
        if (!btn) return;
        var preset = btn.getAttribute('data-preset');
        if (preset && PRESET_CONFIG[preset]) {
          ui.activePreset = preset;
          updatePresetUI();
          renderAttachmentBar();
          showToast('Style preset: ' + PRESET_CONFIG[preset].label, 'info');
        }
      });

      dom.chatForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var val = dom.chatInput.value.trim();
        if (ui.pendingAttachments && ui.pendingAttachments.length) {
          dom.chatInput.value = '';
          autoResizeTextarea(dom.chatInput);
          processPendingAttachments(val);
          return;
        }
        if (!val) return;
        dom.chatInput.value = '';
        autoResizeTextarea(dom.chatInput);
        executeBotCommand(val, false);
      });

      dom.chatInput.addEventListener('input', function () {
        autoResizeTextarea(dom.chatInput);
      });

      dom.chatInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          dom.chatForm.dispatchEvent(new Event('submit', { cancelable: true }));
        }
      });

      dom.quickChips.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip-btn');
        if (!chip) return;
        var action = chip.getAttribute('data-action');
        if (action === 'run') {
          executeBotCommand(chip.getAttribute('data-command'), false);
        } else if (action === 'template') {
          var tpl = chip.getAttribute('data-template') || '';
          dom.chatInput.value = tpl;
          autoResizeTextarea(dom.chatInput);
          dom.chatInput.focus();
        }
      });

      dom.btnClearChat.addEventListener('click', function () {
        openConfirmModal({
          title: 'Clear Chat History',
          message: 'Clear chat messages? Your saved notes in Notes Library will not be deleted.',
          confirmText: 'Clear Chat',
          onConfirm: function () {
            state.chatHistory = [];
            persistState();
            renderInitialChat();
            showToast('Chat cleared', 'info');
          }
        });
      });

      dom.btnMicLang.addEventListener('click', function () {
        state.micLang = state.micLang === 'hi-IN' ? 'en-IN' : 'hi-IN';
        persistState();
        updateMicUI();
        showToast('Dictation language: ' + (state.micLang === 'hi-IN' ? 'Hindi (hi-IN)' : 'English/Hinglish (en-IN)'), 'info');
      });

      dom.btnMic.addEventListener('click', toggleMicDictation);

      // Library Events
      dom.libSearchInput.addEventListener('input', function () {
        ui.libSearch = dom.libSearchInput.value;
        dom.btnClearSearch.classList.toggle('hidden', !ui.libSearch);
        renderLibrary();
      });

      dom.btnClearSearch.addEventListener('click', function () {
        ui.libSearch = '';
        dom.libSearchInput.value = '';
        dom.btnClearSearch.classList.add('hidden');
        renderLibrary();
      });

      dom.libSortSelect.addEventListener('change', function () {
        ui.libSort = dom.libSortSelect.value;
        renderLibrary();
      });

      dom.btnNewNote.addEventListener('click', function () { openNoteModal(null); });
      dom.btnEmptyCreate.addEventListener('click', function () { openNoteModal(null); });

      dom.btnRestoreSamples.addEventListener('click', function () {
        var samples = getSampleNotes();
        for (var s = samples.length - 1; s >= 0; s--) {
          state.notes.unshift(samples[s]);
        }
        persistState();
        refreshCountsAndViews();
        showToast('Restored Hindi & English sample notes', 'success');
      });

      dom.btnExportAllMd.addEventListener('click', function () { exportFilteredNotes('md'); });
      dom.btnExportAllTxt.addEventListener('click', function () { exportFilteredNotes('txt'); });

      // Note Editor Modal
      dom.btnCloseNoteModal.addEventListener('click', closeNoteModal);
      dom.btnCancelNoteModal.addEventListener('click', closeNoteModal);

      dom.btnFormatInModal.addEventListener('click', function () {
        var rawBody = dom.noteBodyInput.value.trim();
        if (!rawBody) {
          showToast('Paste or type some text first to structure it.', 'warning');
          return;
        }
        var structured = structureRoughText(rawBody, { preset: ui.activePreset });
        dom.noteBodyInput.value = structured.body;
        if (!dom.noteTitleInput.value.trim()) {
          dom.noteTitleInput.value = structured.title;
        }
        if (!dom.noteTagsInput.value.trim() && structured.tags.length) {
          dom.noteTagsInput.value = structured.tags.join(', ');
        }
        if (dom.noteCategorySelect.value === 'General' && structured.category !== 'General') {
          dom.noteCategorySelect.value = structured.category;
        }
        showToast('Structured into ' + structured.bulletCount + ' bullet points!', 'success');
      });

      dom.btnModalReadAloud.addEventListener('click', function () {
        var id = dom.editNoteId.value;
        var note = id ? getNoteById(id) : null;
        if (note) playNoteAloud(note);
      });

      if (dom.btnModalDeleteNote) {
        dom.btnModalDeleteNote.addEventListener('click', function () {
          var id = dom.editNoteId.value;
          var note = id ? getNoteById(id) : null;
          if (note) requestDeleteNote(note);
        });
      }

      dom.noteEditorForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var id = dom.editNoteId.value;
        var title = dom.noteTitleInput.value.trim();
        var body = dom.noteBodyInput.value.trim();
        if (!body) {
          showToast('Note content cannot be empty.', 'warning');
          return;
        }
        var category = dom.noteCategorySelect.value || 'General';
        var folderId = dom.noteFolderSelect ? (dom.noteFolderSelect.value || null) : null;
        var tags = parseTagInput(dom.noteTagsInput.value);
        var pinned = dom.notePinnedCheckbox.checked;
        var extra = featuresCtrl ? featuresCtrl.getEditorFields() : {};

        if (id) {
          updateNote(id, {
            title: title,
            body: body,
            category: category,
            folderId: folderId,
            tags: tags,
            pinned: pinned,
            color: extra.color,
            studyStatus: extra.studyStatus
          });
          showToast('Note updated', 'success');
        } else {
          createNote({
            title: title,
            body: body,
            category: category,
            folderId: folderId,
            tags: tags,
            pinned: pinned,
            color: extra.color,
            studyStatus: extra.studyStatus
          });
          showToast('Note created', 'success');
        }
        closeNoteModal();
      });

      // Confirm Modal
      dom.btnCloseConfirmModal.addEventListener('click', closeConfirmModal);
      dom.btnConfirmCancel.addEventListener('click', closeConfirmModal);
      dom.btnConfirmOk.addEventListener('click', function () {
        var cb = ui.confirmAction;
        closeConfirmModal();
        if (typeof cb === 'function') cb();
      });

      // Export Modal
      dom.btnCloseExportModal.addEventListener('click', function () {
        dom.exportModalBackdrop.classList.add('hidden');
      });
      dom.btnCopyExportText.addEventListener('click', function () {
        var text = dom.exportPreviewTextarea.value;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () { showToast('Copied exported text!', 'success'); },
            function () {
              dom.exportPreviewTextarea.select();
              showToast('Select and copy text from preview box.', 'info');
            }
          );
        } else {
          dom.exportPreviewTextarea.select();
          try {
            document.execCommand('copy');
            showToast('Copied exported text!', 'success');
          } catch (err) {
            showToast('Text selected — press Copy.', 'info');
          }
        }
      });
      dom.btnDownloadExportAgain.addEventListener('click', function () {
        if (ui.lastExport) {
          triggerDownload(ui.lastExport.filename, ui.lastExport.content, ui.lastExport.mime);
        }
      });

      // Backdrop click & Escape key closes open modal
      var backdrops = [
        { el: dom.noteModalBackdrop, close: closeNoteModal },
        { el: dom.confirmModalBackdrop, close: closeConfirmModal },
        { el: dom.exportModalBackdrop, close: function () { dom.exportModalBackdrop.classList.add('hidden'); } },
        { el: dom.helpModalBackdrop, close: function () { dom.helpModalBackdrop.classList.add('hidden'); } },
        { el: dom.aiSettingsModalBackdrop, close: closeAiSettingsModal }
      ];
      for (var b = 0; b < backdrops.length; b++) {
        (function (item) {
          item.el.addEventListener('click', function (ev) {
            if (ev.target === item.el) item.close();
          });
        })(backdrops[b]);
      }

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          if (featuresCtrl && featuresCtrl.closeExtraModalsOnEscape()) return;
          if (!dom.confirmModalBackdrop.classList.contains('hidden')) closeConfirmModal();
          else if (!dom.noteModalBackdrop.classList.contains('hidden')) closeNoteModal();
          else if (!dom.exportModalBackdrop.classList.contains('hidden')) dom.exportModalBackdrop.classList.add('hidden');
          else if (!dom.helpModalBackdrop.classList.contains('hidden')) dom.helpModalBackdrop.classList.add('hidden');
          else if (!dom.aiSettingsModalBackdrop.classList.contains('hidden')) closeAiSettingsModal();
        }
      });
    }

    // Boot App
    applyTheme(state.theme);
    updateAiStatusUI();
    updatePresetUI();
    initAudioPlayer();
    updateMicUI();
    bindEvents();

    if (typeof window !== 'undefined' && window.NotesBotFeatures) {
      featuresCtrl = window.NotesBotFeatures.init({
        getState: function () { return state; },
        getActiveTab: function () { return ui.activeTab; },
        persistState: persistState,
        applyTheme: applyTheme,
        getFolders: function () { return Array.isArray(state.folders) ? state.folders : []; },
        getFolderById: getFolderById,
        setActiveFolder: setActiveFolder,
        createFolder: createFolder,
        deleteFolder: deleteFolder,
        createFolderQuickPicker: createFolderQuickPicker,
        getNoteById: getNoteById,
        createNote: createNote,
        updateNote: updateNote,
        deleteNoteById: deleteNoteById,
        getFilteredLibraryNotes: getFilteredLibraryNotes,
        renderLibrary: renderLibrary,
        refreshCountsAndViews: refreshCountsAndViews,
        refreshAllViews: refreshAllViews,
        openNoteModal: openNoteModal,
        closeNoteModal: closeNoteModal,
        requestDeleteNote: requestDeleteNote,
        openConfirmModal: openConfirmModal,
        triggerDownload: triggerDownload,
        playNoteAloud: playNoteAloud,
        stopSpeech: stopSpeech,
        appendUserMessage: appendUserMessage,
        appendBotMessage: appendBotMessage,
        appendLoadingBubble: appendLoadingBubble,
        removeLoadingBubble: removeLoadingBubble,
        showToast: showToast,
        switchTab: switchTab,
        containsDevanagari: containsDevanagari,
        parseGeminiNoteResponse: parseGeminiNoteResponse,
        callGemini: callGeminiGenerate,
        getGeminiConfig: function () {
          return {
            apiKey: getStoredGeminiKey(),
            model: state.geminiModel || DEFAULT_GEMINI_MODEL,
            language: state.geminiLanguage || 'auto'
          };
        }
      });
    }

    refreshCountsAndViews();
    renderInitialChat();
  }

  // Export pure helpers for Node verification if loaded via require()
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      GEMINI_KEY_STORAGE: GEMINI_KEY_STORAGE,
      DEFAULT_GEMINI_MODEL: DEFAULT_GEMINI_MODEL,
      MAX_UPLOAD_BYTES: MAX_UPLOAD_BYTES,
      PRESET_CONFIG: PRESET_CONFIG,
      getSampleNotes: getSampleNotes,
      containsDevanagari: containsDevanagari,
      detectSpeechLang: detectSpeechLang,
      extractTags: extractTags,
      parseTagInput: parseTagInput,
      inferCategory: inferCategory,
      structureRoughText: structureRoughText,
      looksLikeRoughText: looksLikeRoughText,
      parseBotCommand: parseBotCommand,
      cleanTextForSpeech: cleanTextForSpeech,
      splitIntoSpeechChunks: splitIntoSpeechChunks,
      formatNoteAsMarkdown: formatNoteAsMarkdown,
      formatNoteAsText: formatNoteAsText,
      searchNotesList: searchNotesList,
      sortNotesList: sortNotesList,
      formatFileSize: formatFileSize,
      validateUploadFile: validateUploadFile,
      makeSourceTags: makeSourceTags,
      preprocessTextFileContent: preprocessTextFileContent,
      buildGeminiEndpoint: buildGeminiEndpoint,
      buildGeminiPromptInstruction: buildGeminiPromptInstruction,
      buildGeminiRequestBody: buildGeminiRequestBody,
      parseGeminiNoteResponse: parseGeminiNoteResponse,
      classifyGeminiError: classifyGeminiError,
      callGeminiGenerate: callGeminiGenerate,
      dedupeAttachmentQueue: dedupeAttachmentQueue,
      isCombinedPayloadSafe: isCombinedPayloadSafe,
      buildCombinedGeminiRequestBody: buildCombinedGeminiRequestBody,
      combineTextAttachmentsOffline: combineTextAttachmentsOffline,
      normalizeFolderName: normalizeFolderName,
      sanitizeFolders: sanitizeFolders,
      createFolderInList: createFolderInList,
      deleteFolderFromState: deleteFolderFromState
    };
  }
})();
