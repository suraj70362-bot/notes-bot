(function (global) {
  'use strict';

  function sanitizeRestoredFolder(f) {
    var now = Date.now();
    var validColors = ['none', 'indigo', 'sage', 'amber', 'rose', 'sky', 'violet'];
    var name = String((f && f.name) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return null;
    var color = validColors.indexOf(f && f.color) !== -1 ? f.color : 'none';
    return {
      id: String((f && f.id) || ('fld-' + now + '-' + Math.random().toString(36).slice(2, 6))),
      name: name,
      color: color,
      createdAt: Number(f && f.createdAt) || now
    };
  }

  function sanitizeRestoredFolders(list) {
    if (!Array.isArray(list)) return [];
    var seenNames = {};
    var seenIds = {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var clean = sanitizeRestoredFolder(list[i]);
      if (!clean) continue;
      var lower = clean.name.toLowerCase();
      if (seenNames[lower]) continue;
      if (seenIds[clean.id]) clean.id = 'fld-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      seenNames[lower] = true;
      seenIds[clean.id] = true;
      out.push(clean);
    }
    return out;
  }

  function sanitizeRestoredNote(n) {
    var now = Date.now();
    var validColors = ['none', 'indigo', 'sage', 'amber', 'rose', 'sky', 'violet'];
    var validStatuses = ['to-study', 'studying', 'mastered'];
    var color = validColors.indexOf(n.color) !== -1 ? n.color : 'none';
    var status = validStatuses.indexOf(n.studyStatus) !== -1 ? n.studyStatus : 'to-study';
    return {
      id: String(n.id || ('note-' + now + '-' + Math.random().toString(36).slice(2, 6))),
      title: String(n.title || 'Untitled Note').slice(0, 140),
      body: String(n.body || ''),
      category: String(n.category || 'General'),
      folderId: n.folderId ? String(n.folderId) : null,
      tags: Array.isArray(n.tags) ? n.tags.map(String) : [],
      color: color,
      studyStatus: status,
      rawSource: n.rawSource ? String(n.rawSource).slice(0, 24000) : '',
      pinned: Boolean(n.pinned),
      isExample: Boolean(n.isExample),
      createdAt: Number(n.createdAt) || now,
      updatedAt: Number(n.updatedAt) || now
    };
  }

  function sanitizeRestoredCard(c) {
    var now = Date.now();
    return {
      id: String(c.id || ('fc-' + now + '-' + Math.random().toString(36).slice(2, 6))),
      noteId: String(c.noteId || ''),
      noteTitle: String(c.noteTitle || 'Note'),
      front: String(c.front || '').trim(),
      back: String(c.back || '').trim(),
      repetitions: Number(c.repetitions) || 0,
      intervalDays: Number(c.intervalDays) || 0,
      easeFactor: typeof c.easeFactor === 'number' && c.easeFactor >= 1.3 ? c.easeFactor : 2.5,
      dueAt: typeof c.dueAt === 'number' ? c.dueAt : now,
      lastReviewedAt: c.lastReviewedAt || null
    };
  }

  function buildWorkspaceBackup(state) {
    var st = state || {};
    var cleanFolders = sanitizeRestoredFolders(st.folders);
    var folderIds = {};
    for (var f = 0; f < cleanFolders.length; f++) {
      folderIds[cleanFolders[f].id] = true;
    }
    var cleanNotes = (Array.isArray(st.notes) ? st.notes : []).map(function (n) {
      var sn = sanitizeRestoredNote(n);
      if (sn.folderId && !folderIds[sn.folderId]) sn.folderId = null;
      return sn;
    });
    var cleanCards = (Array.isArray(st.flashcards) ? st.flashcards : []).map(sanitizeRestoredCard);
    return {
      app: 'NotesBot',
      version: 3,
      exportedAt: new Date().toISOString(),
      settings: {
        theme: st.theme === 'dark' ? 'dark' : 'light',
        speechRate: typeof st.speechRate === 'number' ? st.speechRate : 1,
        voiceURI: st.voiceURI || 'auto',
        micLang: st.micLang === 'hi-IN' ? 'hi-IN' : 'en-IN',
        geminiModel: st.geminiModel || 'gemini-2.5-flash',
        geminiLanguage: st.geminiLanguage || 'auto',
        libraryView: st.libraryView || 'cards'
      },
      folders: cleanFolders,
      notes: cleanNotes,
      flashcards: cleanCards
    };
  }

  function parseWorkspaceBackup(rawJson) {
    var parsed;
    try {
      parsed = JSON.parse(String(rawJson || ''));
    } catch (e) {
      throw new Error('Invalid JSON file. Please choose a valid Notes Bot backup.');
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notes)) {
      throw new Error('Backup JSON is missing the "notes" array.');
    }
    var folders = sanitizeRestoredFolders(parsed.folders);
    var folderMap = {};
    for (var f = 0; f < folders.length; f++) {
      folderMap[folders[f].id] = true;
    }

    var notes = parsed.notes
      .filter(function (n) { return n && (n.body !== undefined || n.title !== undefined); })
      .map(function (n) {
        var sn = sanitizeRestoredNote(n);
        sn.folderId = sn.folderId && folderMap[sn.folderId] ? sn.folderId : null;
        return sn;
      });

    var flashcards = Array.isArray(parsed.flashcards)
      ? parsed.flashcards
          .filter(function (c) { return c && c.front && c.back; })
          .map(sanitizeRestoredCard)
      : [];

    var s = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    return {
      folders: folders,
      notes: notes,
      flashcards: flashcards,
      settings: {
        theme: s.theme === 'dark' ? 'dark' : 'light',
        speechRate: Number(s.speechRate) >= 0.75 && Number(s.speechRate) <= 1.5 ? Number(s.speechRate) : 1,
        voiceURI: s.voiceURI || 'auto',
        micLang: s.micLang === 'hi-IN' ? 'hi-IN' : 'en-IN',
        geminiModel: s.geminiModel || 'gemini-2.5-flash',
        geminiLanguage: s.geminiLanguage || 'auto',
        libraryView: ['cards', 'table', 'kanban'].indexOf(s.libraryView) !== -1 ? s.libraryView : 'cards'
      }
    };
  }

  function init(appApi) {
    if (typeof document === 'undefined' || !appApi) return;

    var T = global.NotesBotTemplates;
    var S = global.NotesBotStudy;
    var G = global.NotesBotGraph;

    var localUi = {
      editorColor: 'none',
      splitOpen: false,
      tableSortCol: 'updated',
      tableSortAsc: false,
      studyMode: 'cards', // 'cards' | 'quiz'
      deckOrderIds: [],
      deckPos: 0,
      cardFlipped: false,
      quizQuestions: [],
      quizAnswers: {}, // qId -> chosenIdx
      podcastTurns: [],
      podcastTitle: 'Podcast Recap',
      podcastPlaying: false,
      podcastTurnIdx: 0,
      podcastSessionId: 0,
      graphState: null,
      graphPanX: 0,
      graphPanY: 0,
      graphSelectedId: null,
      draggedNoteId: null,
      folderModalColor: 'indigo',
      pendingDeleteFolderId: null
    };

    var el = {
      tabStudy: document.getElementById('tabStudy'),
      tabMap: document.getElementById('tabMap'),
      panelStudy: document.getElementById('panelStudy'),
      panelMap: document.getElementById('panelMap'),
      studyDueBadge: document.getElementById('studyDueBadge'),

      btnOpenSources: document.getElementById('btnOpenSources'),
      activeSourcesCount: document.getElementById('activeSourcesCount'),
      btnSynthesizeSources: document.getElementById('btnSynthesizeSources'),
      btnPodcastSources: document.getElementById('btnPodcastSources'),
      activeSourcesBar: document.getElementById('activeSourcesBar'),

      btnViewCards: document.getElementById('btnViewCards'),
      btnViewTable: document.getElementById('btnViewTable'),
      btnViewKanban: document.getElementById('btnViewKanban'),
      btnLibMoreMenu: document.getElementById('btnLibMoreMenu'),
      libMoreDrawer: document.getElementById('libMoreDrawer'),
      btnPrintLibrary: document.getElementById('btnPrintLibrary'),
      btnBackupJson: document.getElementById('btnBackupJson'),
      btnRestoreJson: document.getElementById('btnRestoreJson'),
      backupRestoreInput: document.getElementById('backupRestoreInput'),
      folderBar: document.getElementById('folderBar'),
      notesGrid: document.getElementById('notesGrid'),
      notesTableWrap: document.getElementById('notesTableWrap'),
      notesTable: document.getElementById('notesTable'),
      notesTableBody: document.getElementById('notesTableBody'),
      notesKanbanBoard: document.getElementById('notesKanbanBoard'),

      studyNoteSelect: document.getElementById('studyNoteSelect'),
      btnGenFlashcards: document.getElementById('btnGenFlashcards'),
      btnGenQuiz: document.getElementById('btnGenQuiz'),
      btnStudyModeCards: document.getElementById('btnStudyModeCards'),
      btnStudyModeQuiz: document.getElementById('btnStudyModeQuiz'),
      studyDueSummary: document.getElementById('studyDueSummary'),
      studyCardsPane: document.getElementById('studyCardsPane'),
      studyQuizPane: document.getElementById('studyQuizPane'),
      deckControlsBar: document.getElementById('deckControlsBar'),
      studyDeckProgress: document.getElementById('studyDeckProgress'),
      btnShuffleCards: document.getElementById('btnShuffleCards'),
      btnAddManualCard: document.getElementById('btnAddManualCard'),
      btnEditCard: document.getElementById('btnEditCard'),
      btnDeleteCard: document.getElementById('btnDeleteCard'),
      flashcardStage: document.getElementById('flashcardStage'),
      flashcardBox: document.getElementById('flashcardBox'),
      flashcardFaceLabel: document.getElementById('flashcardFaceLabel'),
      flashcardContent: document.getElementById('flashcardContent'),
      flashcardSourceMeta: document.getElementById('flashcardSourceMeta'),
      flashcardNavRow: document.getElementById('flashcardNavRow'),
      btnPrevCard: document.getElementById('btnPrevCard'),
      btnFlipCard: document.getElementById('btnFlipCard'),
      btnNextCard: document.getElementById('btnNextCard'),
      sm2RatingRow: document.getElementById('sm2RatingRow'),
      sm2PreviewAgain: document.getElementById('sm2PreviewAgain'),
      sm2PreviewHard: document.getElementById('sm2PreviewHard'),
      sm2PreviewGood: document.getElementById('sm2PreviewGood'),
      sm2PreviewEasy: document.getElementById('sm2PreviewEasy'),
      studyEmptyCards: document.getElementById('studyEmptyCards'),
      btnEmptyGenCards: document.getElementById('btnEmptyGenCards'),
      btnEmptyAddCard: document.getElementById('btnEmptyAddCard'),
      quizScoreText: document.getElementById('quizScoreText'),
      btnRetryWrong: document.getElementById('btnRetryWrong'),
      btnNewQuizSet: document.getElementById('btnNewQuizSet'),
      quizContainer: document.getElementById('quizContainer'),

      mapTagFilter: document.getElementById('mapTagFilter'),
      btnMapReset: document.getElementById('btnMapReset'),
      mapCanvasWrap: document.getElementById('mapCanvasWrap'),
      graphCanvas: document.getElementById('graphCanvas'),
      mapNodePreview: document.getElementById('mapNodePreview'),
      mapPreviewTitle: document.getElementById('mapPreviewTitle'),
      mapPreviewMeta: document.getElementById('mapPreviewMeta'),
      btnCloseMapPreview: document.getElementById('btnCloseMapPreview'),
      btnMapOpenNote: document.getElementById('btnMapOpenNote'),
      btnMapReadNote: document.getElementById('btnMapReadNote'),
      btnMapChatNote: document.getElementById('btnMapChatNote'),
      btnMapStudyNote: document.getElementById('btnMapStudyNote'),

      btnToggleTemplates: document.getElementById('btnToggleTemplates'),
      noteTemplatesRow: document.getElementById('noteTemplatesRow'),
      noteColorSwatches: document.getElementById('noteColorSwatches'),
      noteStatusSelect: document.getElementById('noteStatusSelect'),
      btnInsertWikiLink: document.getElementById('btnInsertWikiLink'),
      wikiPickerRow: document.getElementById('wikiPickerRow'),
      wikiLinkSelect: document.getElementById('wikiLinkSelect'),
      btnInsertSelectedLink: document.getElementById('btnInsertSelectedLink'),
      btnToggleSplitView: document.getElementById('btnToggleSplitView'),
      btnToggleNoteTools: document.getElementById('btnToggleNoteTools'),
      noteToolsDrawer: document.getElementById('noteToolsDrawer'),
      btnModalChatSource: document.getElementById('btnModalChatSource'),
      btnModalExplainSimply: document.getElementById('btnModalExplainSimply'),
      btnModalPodcast: document.getElementById('btnModalPodcast'),
      btnModalMakeCards: document.getElementById('btnModalMakeCards'),
      btnModalMakeQuiz: document.getElementById('btnModalMakeQuiz'),
      btnModalPrintPdf: document.getElementById('btnModalPrintPdf'),
      editorWorkspace: document.getElementById('editorWorkspace'),
      splitReferencePane: document.getElementById('splitReferencePane'),
      splitRefSelect: document.getElementById('splitRefSelect'),
      splitRefContent: document.getElementById('splitRefContent'),
      noteBacklinksSection: document.getElementById('noteBacklinksSection'),
      noteBacklinksChips: document.getElementById('noteBacklinksChips'),

      sourcesModalBackdrop: document.getElementById('sourcesModalBackdrop'),
      btnCloseSourcesModal: document.getElementById('btnCloseSourcesModal'),
      btnSourcesSelectAll: document.getElementById('btnSourcesSelectAll'),
      btnSourcesClearAll: document.getElementById('btnSourcesClearAll'),
      sourcesChecklist: document.getElementById('sourcesChecklist'),
      btnSourcesSynthesize: document.getElementById('btnSourcesSynthesize'),
      btnSourcesPodcast: document.getElementById('btnSourcesPodcast'),
      btnSourcesDone: document.getElementById('btnSourcesDone'),

      podcastModalBackdrop: document.getElementById('podcastModalBackdrop'),
      btnClosePodcastModal: document.getElementById('btnClosePodcastModal'),
      podcastTtsNotice: document.getElementById('podcastTtsNotice'),
      btnPodcastPlayPause: document.getElementById('btnPodcastPlayPause'),
      btnPodcastStop: document.getElementById('btnPodcastStop'),
      podcastStatusText: document.getElementById('podcastStatusText'),
      podcastTranscript: document.getElementById('podcastTranscript'),
      btnPodcastSaveNote: document.getElementById('btnPodcastSaveNote'),
      btnPodcastCloseFooter: document.getElementById('btnPodcastCloseFooter'),

      cardEditModalBackdrop: document.getElementById('cardEditModalBackdrop'),
      cardEditModalTitle: document.getElementById('cardEditModalTitle'),
      btnCloseCardModal: document.getElementById('btnCloseCardModal'),
      cardEditForm: document.getElementById('cardEditForm'),
      editCardId: document.getElementById('editCardId'),
      cardFrontInput: document.getElementById('cardFrontInput'),
      cardBackInput: document.getElementById('cardBackInput'),
      btnCancelCardModal: document.getElementById('btnCancelCardModal'),

      folderModalBackdrop: document.getElementById('folderModalBackdrop'),
      btnCloseFolderModal: document.getElementById('btnCloseFolderModal'),
      folderCreateForm: document.getElementById('folderCreateForm'),
      folderNameInput: document.getElementById('folderNameInput'),
      folderColorSwatches: document.getElementById('folderColorSwatches'),
      btnCancelFolderModal: document.getElementById('btnCancelFolderModal'),

      folderDeleteModalBackdrop: document.getElementById('folderDeleteModalBackdrop'),
      folderDeleteTitle: document.getElementById('folderDeleteTitle'),
      btnCloseFolderDeleteModal: document.getElementById('btnCloseFolderDeleteModal'),
      folderDeleteMessage: document.getElementById('folderDeleteMessage'),
      folderDeletePreview: document.getElementById('folderDeletePreview'),
      btnCancelFolderDelete: document.getElementById('btnCancelFolderDelete'),
      btnFolderDeleteKeepNotes: document.getElementById('btnFolderDeleteKeepNotes'),
      btnFolderDeleteWithNotes: document.getElementById('btnFolderDeleteWithNotes'),

      printArea: document.getElementById('printArea')
    };

    // ---------- Helper Utilities ----------
    function getState() {
      return appApi.getState();
    }

    function getStatusLabel(statusId) {
      var list = T.NOTE_STATUSES;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === statusId) return list[i].label;
      }
      return 'To Study';
    }

    function getDueCountForNote(noteId) {
      var st = getState();
      var due = S.getDueCards(st.flashcards || [], Date.now());
      if (!noteId) return due.length;
      return due.filter(function (c) { return c.noteId === noteId; }).length;
    }

    function refreshDueBadges() {
      var dueCount = getDueCountForNote(null);
      if (el.studyDueBadge) {
        el.studyDueBadge.textContent = String(dueCount);
        el.studyDueBadge.classList.toggle('hidden', dueCount === 0);
      }
      if (el.studyDueSummary) {
        el.studyDueSummary.textContent = dueCount + ' due today';
      }
    }

    // ---------- Active Sources & Source-Grounded Chat ----------
    function getActiveSources() {
      var st = getState();
      var ids = Array.isArray(st.activeSourceIds) ? st.activeSourceIds : [];
      var notes = [];
      for (var i = 0; i < ids.length; i++) {
        var n = appApi.getNoteById(ids[i]);
        if (n) notes.push(n);
      }
      return notes;
    }

    function setActiveSources(ids) {
      var st = getState();
      st.activeSourceIds = Array.isArray(ids) ? ids.slice() : [];
      appApi.persistState();
      renderActiveSourcesBar();
    }

    function addActiveSource(noteId) {
      var st = getState();
      var ids = Array.isArray(st.activeSourceIds) ? st.activeSourceIds.slice() : [];
      if (ids.indexOf(noteId) === -1) ids.push(noteId);
      setActiveSources(ids);
    }

    function renderActiveSourcesBar() {
      var sources = getActiveSources();
      el.activeSourcesCount.textContent = String(sources.length);
      el.btnSynthesizeSources.classList.toggle('hidden', sources.length === 0);
      el.btnPodcastSources.classList.toggle('hidden', sources.length === 0);

      if (!sources.length) {
        el.activeSourcesBar.classList.add('hidden');
        el.activeSourcesBar.innerHTML = '';
        return;
      }

      el.activeSourcesBar.classList.remove('hidden');
      el.activeSourcesBar.innerHTML = '';
      for (var i = 0; i < sources.length; i++) {
        (function (note) {
          var pill = document.createElement('span');
          pill.className = 'source-pill';
          var label = document.createElement('span');
          label.textContent = '📄 ' + (note.title.length > 24 ? note.title.slice(0, 22) + '…' : note.title);
          var rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'source-pill-remove';
          rm.setAttribute('aria-label', 'Remove source ' + note.title);
          rm.textContent = '×';
          rm.addEventListener('click', function () {
            var st = getState();
            setActiveSources((st.activeSourceIds || []).filter(function (id) { return id !== note.id; }));
          });
          pill.appendChild(label);
          pill.appendChild(rm);
          el.activeSourcesBar.appendChild(pill);
        })(sources[i]);
      }
    }

    function openSourcesModal() {
      var st = getState();
      var activeIds = Array.isArray(st.activeSourceIds) ? st.activeSourceIds : [];
      el.sourcesChecklist.innerHTML = '';
      for (var i = 0; i < st.notes.length; i++) {
        (function (note) {
          var row = document.createElement('label');
          row.className = 'source-check-item';
          var cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.value = note.id;
          cb.checked = activeIds.indexOf(note.id) !== -1;
          cb.addEventListener('change', function () {
            var current = Array.isArray(st.activeSourceIds) ? st.activeSourceIds.slice() : [];
            if (cb.checked && current.indexOf(note.id) === -1) current.push(note.id);
            else if (!cb.checked) current = current.filter(function (id) { return id !== note.id; });
            setActiveSources(current);
          });
          var info = document.createElement('span');
          info.textContent = note.title + ' (' + (note.category || 'General') + ')';
          row.appendChild(cb);
          row.appendChild(info);
          el.sourcesChecklist.appendChild(row);
        })(st.notes[i]);
      }
      el.sourcesModalBackdrop.classList.remove('hidden');
    }

    function closeSourcesModal() {
      el.sourcesModalBackdrop.classList.add('hidden');
    }

    function answerActiveSourcesQuestion(question) {
      var sources = getActiveSources();
      if (!sources.length) return false;
      var cfg = appApi.getGeminiConfig();

      if (!cfg.apiKey) {
        var offlineRes = T.answerFromSourcesOffline(question, sources);
        appApi.appendBotMessage(offlineRes.answer, { notes: sources.slice(0, 3) });
        return true;
      }

      var loading = appApi.appendLoadingBubble('🤖 Checking ' + sources.length + ' active source(s) with Gemini...');
      var body = T.buildGroundedChatGeminiBody(question, sources, cfg.language);
      appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: body })
        .then(function (json) {
          appApi.removeLoadingBubble(loading);
          var text = T.extractPlainGeminiText(json);
          appApi.appendBotMessage(text, { notes: sources.slice(0, 3) });
        })
        .catch(function (err) {
          appApi.removeLoadingBubble(loading);
          appApi.showToast((err && err.message) || 'Gemini unavailable — used offline source matcher.', 'warning');
          var fallback = T.answerFromSourcesOffline(question, sources);
          appApi.appendBotMessage(fallback.answer, { notes: sources.slice(0, 3) });
        });
      return true;
    }

    function runMultiNoteSynthesis() {
      var sources = getActiveSources();
      if (!sources.length) {
        appApi.showToast('Select at least 1 source note first.', 'warning');
        openSourcesModal();
        return;
      }
      closeSourcesModal();
      appApi.switchTab('bot');
      appApi.appendUserMessage('✨ Multi-Note Summary for ' + sources.length + ' selected source(s)');

      var cfg = appApi.getGeminiConfig();
      if (!cfg.apiKey) {
        var offSyn = T.synthesizeNotesOffline(sources);
        var createdOff = appApi.createNote(offSyn);
        appApi.appendBotMessage('📚 Synthesized ' + sources.length + ' notes offline & saved:', { notes: [createdOff] });
        return;
      }

      var loading = appApi.appendLoadingBubble('🤖 Synthesizing ' + sources.length + ' notes with Gemini...');
      var reqBody = T.buildSynthesisGeminiBody(sources, cfg.language);
      appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: reqBody })
        .then(function (json) {
          appApi.removeLoadingBubble(loading);
          var parsed = appApi.parseGeminiNoteResponse(json, 'Multi-Note Synthesis', ['synthesis']);
          var created = appApi.createNote(parsed);
          appApi.appendBotMessage('✨ Gemini synthesized ' + sources.length + ' notes & saved:', { notes: [created] });
        })
        .catch(function () {
          appApi.removeLoadingBubble(loading);
          var offSyn = T.synthesizeNotesOffline(sources);
          var createdOff = appApi.createNote(offSyn);
          appApi.appendBotMessage('📚 Used offline Multi-Note Synthesis & saved:', { notes: [createdOff] });
        });
    }

    // ---------- Explain Simply (ELI5) & Podcast Recap ----------
    function explainNoteSimply(note) {
      if (!note) return;
      appApi.switchTab('bot');
      appApi.appendUserMessage('💡 Explain simply: ' + note.title);
      var cfg = appApi.getGeminiConfig();

      if (!cfg.apiKey) {
        var simple = T.explainSimplyOffline(note);
        appApi.appendBotMessage(simple, {
          suggestions: [
            { label: '💾 Save Simple Version', action: 'save_raw', payload: 'Simple: ' + note.title + '\n' + simple, primary: true },
            { label: '🔊 Read Original', action: 'read_id', noteId: note.id }
          ]
        });
        return;
      }

      var loading = appApi.appendLoadingBubble('💡 Simplifying "' + note.title + '" with Gemini...');
      var body = T.buildExplainSimplyGeminiBody(note, cfg.language);
      appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: body })
        .then(function (json) {
          appApi.removeLoadingBubble(loading);
          var txt = T.extractPlainGeminiText(json);
          appApi.appendBotMessage(txt, {
            suggestions: [
              { label: '💾 Save Simple Version', action: 'save_raw', payload: 'Simple: ' + note.title + '\n' + txt, primary: true },
              { label: '🔊 Read Original', action: 'read_id', noteId: note.id }
            ]
          });
        })
        .catch(function () {
          appApi.removeLoadingBubble(loading);
          var simpleOff = T.explainSimplyOffline(note);
          appApi.appendBotMessage(simpleOff, {
            suggestions: [
              { label: '💾 Save Simple Version', action: 'save_raw', payload: 'Simple: ' + note.title + '\n' + simpleOff, primary: true }
            ]
          });
        });
    }

    function stopPodcastSpeech() {
      localUi.podcastSessionId += 1;
      localUi.podcastPlaying = false;
      localUi.podcastTurnIdx = 0;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      updatePodcastControlsUI();
    }

    function updatePodcastControlsUI() {
      var ttsOk = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
      el.podcastTtsNotice.classList.toggle('hidden', ttsOk);
      el.btnPodcastPlayPause.disabled = !ttsOk || !localUi.podcastTurns.length;
      el.btnPodcastStop.disabled = !ttsOk || !localUi.podcastPlaying;
      el.btnPodcastPlayPause.textContent = localUi.podcastPlaying ? '⏸ Pause / Stop' : '▶ Play Podcast';
      el.podcastStatusText.textContent = !ttsOk
        ? 'Script only (Speech unavailable)'
        : (localUi.podcastPlaying
            ? 'Speaking turn ' + (localUi.podcastTurnIdx + 1) + ' / ' + localUi.podcastTurns.length
            : 'Ready (' + localUi.podcastTurns.length + ' turns)');
    }

    function renderPodcastTranscript() {
      el.podcastTranscript.innerHTML = '';
      for (var i = 0; i < localUi.podcastTurns.length; i++) {
        var turn = localUi.podcastTurns[i];
        var box = document.createElement('div');
        box.className = 'podcast-turn ' + (turn.speaker === 'Host B' ? 'host-b' : 'host-a');
        var sp = document.createElement('div');
        sp.className = 'podcast-speaker';
        sp.textContent = turn.speaker;
        var txt = document.createElement('div');
        txt.textContent = turn.text;
        box.appendChild(sp);
        box.appendChild(txt);
        el.podcastTranscript.appendChild(box);
      }
      updatePodcastControlsUI();
    }

    function speakPodcastTurn() {
      if (!localUi.podcastPlaying || localUi.podcastTurnIdx >= localUi.podcastTurns.length) {
        localUi.podcastPlaying = false;
        localUi.podcastTurnIdx = 0;
        updatePodcastControlsUI();
        return;
      }
      var turn = localUi.podcastTurns[localUi.podcastTurnIdx];
      var mySession = localUi.podcastSessionId;
      var utter = new SpeechSynthesisUtterance(turn.text);
      var voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      var lang = appApi.containsDevanagari(turn.text) ? 'hi-IN' : 'en-US';
      utter.lang = lang;

      // Pick distinct voices for Host A & Host B when multiple matching voices exist
      var matching = voices.filter(function (v) {
        return v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2));
      });
      if (matching.length >= 2) {
        utter.voice = turn.speaker === 'Host B' ? matching[1] : matching[0];
      } else if (matching.length === 1) {
        utter.voice = matching[0];
      }
      utter.pitch = turn.speaker === 'Host B' ? 0.94 : 1.08;
      utter.rate = getState().speechRate || 1;

      utter.onend = function () {
        if (localUi.podcastSessionId !== mySession || !localUi.podcastPlaying) return;
        localUi.podcastTurnIdx += 1;
        speakPodcastTurn();
      };
      utter.onerror = function () {
        if (localUi.podcastSessionId !== mySession) return;
        stopPodcastSpeech();
      };

      updatePodcastControlsUI();
      try {
        window.speechSynthesis.speak(utter);
      } catch (e) {
        stopPodcastSpeech();
      }
    }

    function openPodcastRecap(notesList) {
      var list = Array.isArray(notesList) ? notesList : (notesList ? [notesList] : []);
      if (!list.length) {
        appApi.showToast('Select at least 1 note for Podcast Recap.', 'warning');
        return;
      }
      stopPodcastSpeech();
      appApi.stopSpeech();

      localUi.podcastTitle = 'Podcast Recap: ' + (list.length === 1 ? list[0].title : list.length + ' Notes');
      localUi.podcastTurns = T.generatePodcastScriptOffline(list);
      renderPodcastTranscript();
      el.podcastModalBackdrop.classList.remove('hidden');

      var cfg = appApi.getGeminiConfig();
      if (cfg.apiKey) {
        el.podcastStatusText.textContent = 'Generating AI podcast script...';
        var body = T.buildPodcastGeminiBody(list, cfg.language);
        appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: body })
          .then(function (json) {
            var raw = T.extractPlainGeminiText(json);
            var aiTurns = T.parsePodcastTurns(raw);
            if (aiTurns.length >= 2) {
              localUi.podcastTurns = aiTurns;
              renderPodcastTranscript();
            }
          })
          .catch(function () {
            updatePodcastControlsUI();
          });
      }
    }

    // ---------- Folder Bar & Modals ----------
    function renderFolderColorSwatches() {
      if (!el.folderColorSwatches) return;
      el.folderColorSwatches.innerHTML = '';
      for (var i = 0; i < T.NOTE_COLORS.length; i++) {
        (function (c) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'swatch-btn swatch-' + c.id + (localUi.folderModalColor === c.id ? ' active' : '');
          btn.setAttribute('data-color', c.id);
          btn.title = c.label;
          btn.setAttribute('aria-label', 'Folder color ' + c.label);
          btn.addEventListener('click', function () {
            localUi.folderModalColor = c.id;
            var allBtns = el.folderColorSwatches.querySelectorAll('.swatch-btn');
            for (var k = 0; k < allBtns.length; k++) {
              allBtns[k].classList.toggle('active', allBtns[k].getAttribute('data-color') === c.id);
            }
          });
          el.folderColorSwatches.appendChild(btn);
        })(T.NOTE_COLORS[i]);
      }
    }

    function openCreateFolderModal() {
      localUi.folderModalColor = 'indigo';
      el.folderNameInput.value = '';
      renderFolderColorSwatches();
      el.folderModalBackdrop.classList.remove('hidden');
      setTimeout(function () {
        el.folderNameInput.focus();
      }, 30);
    }

    function closeCreateFolderModal() {
      el.folderModalBackdrop.classList.add('hidden');
    }

    function openFolderDeleteModal(folderId) {
      var folder = appApi.getFolderById(folderId);
      if (!folder) return;
      localUi.pendingDeleteFolderId = folderId;
      var notes = (getState().notes || []).filter(function (n) { return n.folderId === folderId; });
      el.folderDeleteTitle.textContent = 'Remove Folder';

      if (!notes.length) {
        el.folderDeleteMessage.textContent = 'Remove empty folder "' + folder.name + '"?';
        el.folderDeletePreview.classList.add('hidden');
        el.folderDeletePreview.textContent = '';
        el.btnFolderDeleteKeepNotes.classList.add('hidden');
        el.btnFolderDeleteWithNotes.textContent = 'Remove Folder';
      } else {
        el.folderDeleteMessage.textContent =
          'Folder "' + folder.name + '" has ' + notes.length + ' note(s). Keep those notes as Unfiled or delete them together?';
        el.folderDeletePreview.textContent = notes.slice(0, 3).map(function (n) { return '• ' + n.title; }).join('\n') +
          (notes.length > 3 ? '\n…and ' + (notes.length - 3) + ' more' : '');
        el.folderDeletePreview.classList.remove('hidden');
        el.btnFolderDeleteKeepNotes.classList.remove('hidden');
        el.btnFolderDeleteKeepNotes.textContent = 'Keep Notes (Move to Unfiled)';
        el.btnFolderDeleteWithNotes.textContent = 'Delete Folder & ' + notes.length + ' Note' + (notes.length === 1 ? '' : 's');
      }

      el.folderDeleteModalBackdrop.classList.remove('hidden');
      setTimeout(function () {
        if (notes.length) el.btnFolderDeleteKeepNotes.focus();
        else el.btnFolderDeleteWithNotes.focus();
      }, 30);
    }

    function closeFolderDeleteModal() {
      el.folderDeleteModalBackdrop.classList.add('hidden');
      localUi.pendingDeleteFolderId = null;
    }

    function renderFolderBar() {
      if (!el.folderBar) return;
      var st = getState();
      var folders = Array.isArray(st.folders) ? st.folders : [];
      var notes = Array.isArray(st.notes) ? st.notes : [];
      var activeId = st.activeFolderId || 'all';

      var folderCounts = {};
      var unfiledCount = 0;
      for (var i = 0; i < notes.length; i++) {
        var fid = notes[i].folderId;
        if (fid && appApi.getFolderById(fid)) {
          folderCounts[fid] = (folderCounts[fid] || 0) + 1;
        } else {
          unfiledCount += 1;
        }
      }

      el.folderBar.innerHTML = '';

      function appendFolderPill(opts) {
        var wrap = document.createElement('div');
        wrap.className = 'folder-pill-item' + (opts.active ? ' active' : '');

        var mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'folder-pill-btn' + (opts.removable ? ' has-remove' : '');
        mainBtn.setAttribute('aria-pressed', String(Boolean(opts.active)));

        if (opts.color && opts.color !== 'none') {
          var dot = document.createElement('span');
          dot.className = 'folder-dot swatch-' + opts.color;
          dot.setAttribute('aria-hidden', 'true');
          mainBtn.appendChild(dot);
        }

        var nameSpan = document.createElement('span');
        nameSpan.textContent = opts.label;
        var countSpan = document.createElement('span');
        countSpan.className = 'folder-pill-count';
        countSpan.textContent = '(' + opts.count + ')';
        mainBtn.appendChild(nameSpan);
        mainBtn.appendChild(countSpan);

        mainBtn.addEventListener('click', function () {
          appApi.setActiveFolder(opts.id);
        });
        wrap.appendChild(mainBtn);

        if (opts.removable) {
          var rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'folder-remove-btn';
          rmBtn.textContent = '×';
          rmBtn.title = 'Remove folder ' + opts.label;
          rmBtn.setAttribute('aria-label', 'Remove folder ' + opts.label);
          rmBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            openFolderDeleteModal(opts.id);
          });
          wrap.appendChild(rmBtn);
        }

        el.folderBar.appendChild(wrap);
      }

      appendFolderPill({
        id: 'all',
        label: 'All',
        count: notes.length,
        active: activeId === 'all',
        removable: false
      });

      if (unfiledCount > 0 || activeId === 'unfiled') {
        appendFolderPill({
          id: 'unfiled',
          label: 'Unfiled',
          count: unfiledCount,
          active: activeId === 'unfiled',
          removable: false
        });
      }

      for (var f = 0; f < folders.length; f++) {
        var fld = folders[f];
        appendFolderPill({
          id: fld.id,
          label: fld.name,
          count: folderCounts[fld.id] || 0,
          color: fld.color,
          active: activeId === fld.id,
          removable: true
        });
      }

      var addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.id = 'btnNewFolder';
      addBtn.className = 'folder-add-btn';
      addBtn.textContent = '+ Folder';
      addBtn.title = 'Create a new folder';
      addBtn.addEventListener('click', openCreateFolderModal);
      el.folderBar.appendChild(addBtn);
    }

    // ---------- Library Views (Cards, Table, Kanban) ----------
    function setLibraryView(mode) {
      var st = getState();
      st.libraryView = ['cards', 'table', 'kanban'].indexOf(mode) !== -1 ? mode : 'cards';
      appApi.persistState();
      renderCustomLibraryView();
    }

    function renderCustomLibraryView() {
      renderFolderBar();
      var st = getState();
      var view = st.libraryView || 'cards';

      el.btnViewCards.classList.toggle('active', view === 'cards');
      el.btnViewTable.classList.toggle('active', view === 'table');
      el.btnViewKanban.classList.toggle('active', view === 'kanban');

      el.notesGrid.classList.toggle('hidden', view !== 'cards');
      el.notesTableWrap.classList.toggle('hidden', view !== 'table');
      el.notesKanbanBoard.classList.toggle('hidden', view !== 'kanban');

      var notes = appApi.getFilteredLibraryNotes();
      if (!notes.length) {
        el.notesTableWrap.classList.add('hidden');
        el.notesKanbanBoard.classList.add('hidden');
        return;
      }

      if (view === 'table') {
        renderTableView(notes);
      } else if (view === 'kanban') {
        renderKanbanView(notes);
      }
    }

    function renderTableView(notes) {
      function getFolderSortName(n) {
        var fld = n && n.folderId ? appApi.getFolderById(n.folderId) : null;
        return fld ? fld.name : 'Unfiled';
      }
      var sorted = notes.slice().sort(function (a, b) {
        var col = localUi.tableSortCol;
        var dir = localUi.tableSortAsc ? 1 : -1;
        if (col === 'title') return dir * a.title.localeCompare(b.title);
        if (col === 'folder') return dir * getFolderSortName(a).localeCompare(getFolderSortName(b));
        if (col === 'category') return dir * (a.category || '').localeCompare(b.category || '');
        if (col === 'status') return dir * (a.studyStatus || 'to-study').localeCompare(b.studyStatus || 'to-study');
        if (col === 'due') return dir * (getDueCountForNote(a.id) - getDueCountForNote(b.id));
        return dir * (a.updatedAt - b.updatedAt);
      });

      el.notesTableBody.innerHTML = '';
      for (var i = 0; i < sorted.length; i++) {
        (function (note) {
          var tr = document.createElement('tr');

          var tdTitle = document.createElement('td');
          var titleBtn = document.createElement('button');
          titleBtn.type = 'button';
          titleBtn.className = 'table-title-btn';
          titleBtn.textContent = (note.pinned ? '📌 ' : '') + note.title;
          titleBtn.addEventListener('click', function () { appApi.openNoteModal(note); });
          tdTitle.appendChild(titleBtn);

          var tdFolder = document.createElement('td');
          tdFolder.appendChild(appApi.createFolderQuickPicker(note));

          var tdCat = document.createElement('td');
          tdCat.textContent = note.category || 'General';

          var tdStatus = document.createElement('td');
          var stBadge = document.createElement('span');
          var stVal = note.studyStatus || 'to-study';
          stBadge.className = 'badge badge-status status-' + stVal;
          stBadge.textContent = getStatusLabel(stVal);
          tdStatus.appendChild(stBadge);

          var tdDue = document.createElement('td');
          tdDue.textContent = String(getDueCountForNote(note.id));

          var tdDate = document.createElement('td');
          tdDate.textContent = new Date(note.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

          var tdAct = document.createElement('td');
          var actWrap = document.createElement('div');
          actWrap.className = 'table-actions';
          var readBtn = document.createElement('button');
          readBtn.type = 'button';
          readBtn.className = 'mini-action-btn';
          readBtn.textContent = '🔊';
          readBtn.title = 'Read aloud';
          readBtn.addEventListener('click', function () { appApi.playNoteAloud(note); });

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'mini-action-btn danger';
          delBtn.textContent = '🗑️';
          delBtn.title = 'Delete';
          delBtn.addEventListener('click', function () { appApi.requestDeleteNote(note); });

          actWrap.appendChild(readBtn);
          actWrap.appendChild(delBtn);
          tdAct.appendChild(actWrap);

          tr.appendChild(tdTitle);
          tr.appendChild(tdFolder);
          tr.appendChild(tdCat);
          tr.appendChild(tdStatus);
          tr.appendChild(tdDue);
          tr.appendChild(tdDate);
          tr.appendChild(tdAct);
          el.notesTableBody.appendChild(tr);
        })(sorted[i]);
      }
    }

    function renderKanbanView(notes) {
      el.notesKanbanBoard.innerHTML = '';
      var statuses = T.NOTE_STATUSES;
      var hasFolders = appApi.getFolders().length > 0;

      for (var s = 0; s < statuses.length; s++) {
        (function (stObj) {
          var colNotes = notes.filter(function (n) {
            return (n.studyStatus || 'to-study') === stObj.id;
          });

          var col = document.createElement('div');
          col.className = 'kanban-col';
          col.setAttribute('data-status', stObj.id);

          col.addEventListener('dragover', function (e) {
            e.preventDefault();
            col.classList.add('drag-over');
          });
          col.addEventListener('dragleave', function () {
            col.classList.remove('drag-over');
          });
          col.addEventListener('drop', function (e) {
            e.preventDefault();
            col.classList.remove('drag-over');
            var droppedId = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || localUi.draggedNoteId;
            if (droppedId) {
              appApi.updateNote(droppedId, { studyStatus: stObj.id });
              appApi.showToast('Moved to ' + stObj.label, 'info');
            }
          });

          var head = document.createElement('div');
          head.className = 'kanban-col-head';
          var titleSpan = document.createElement('span');
          titleSpan.textContent = stObj.label;
          var countSpan = document.createElement('span');
          countSpan.className = 'tab-badge';
          countSpan.textContent = String(colNotes.length);
          head.appendChild(titleSpan);
          head.appendChild(countSpan);
          col.appendChild(head);

          for (var i = 0; i < colNotes.length; i++) {
            (function (note) {
              var card = document.createElement('div');
              card.className = 'kanban-card' + (note.color && note.color !== 'none' ? ' note-color-' + note.color : '');
              card.draggable = true;
              card.addEventListener('dragstart', function (e) {
                localUi.draggedNoteId = note.id;
                if (e.dataTransfer) e.dataTransfer.setData('text/plain', note.id);
              });

              var titleBtn = document.createElement('button');
              titleBtn.type = 'button';
              titleBtn.className = 'table-title-btn kanban-card-title';
              titleBtn.textContent = (note.pinned ? '📌 ' : '') + note.title;
              titleBtn.addEventListener('click', function () { appApi.openNoteModal(note); });
              card.appendChild(titleBtn);

              var snip = document.createElement('div');
              snip.className = 'kanban-card-snippet';
              snip.textContent = String(note.body || '').replace(/\s+/g, ' ').slice(0, 90) + (note.body.length > 90 ? '…' : '');
              card.appendChild(snip);

              if (hasFolders || note.folderId) {
                var kFolderRow = document.createElement('div');
                kFolderRow.className = 'kanban-folder-row';
                kFolderRow.appendChild(appApi.createFolderQuickPicker(note));
                card.appendChild(kFolderRow);
              }

              var moveRow = document.createElement('div');
              moveRow.className = 'kanban-move-row';
              for (var m = 0; m < statuses.length; m++) {
                if (statuses[m].id === stObj.id) continue;
                (function (targetSt) {
                  var mv = document.createElement('button');
                  mv.type = 'button';
                  mv.className = 'mini-action-btn';
                  mv.textContent = '→ ' + targetSt.label;
                  mv.addEventListener('click', function () {
                    appApi.updateNote(note.id, { studyStatus: targetSt.id });
                    appApi.showToast('Moved to ' + targetSt.label, 'info');
                  });
                  moveRow.appendChild(mv);
                })(statuses[m]);
              }
              var delK = document.createElement('button');
              delK.type = 'button';
              delK.className = 'mini-action-btn danger';
              delK.textContent = '🗑️';
              delK.title = 'Delete note';
              delK.setAttribute('aria-label', 'Delete ' + note.title);
              delK.addEventListener('click', function () {
                appApi.requestDeleteNote(note);
              });
              moveRow.appendChild(delK);
              card.appendChild(moveRow);
              col.appendChild(card);
            })(colNotes[i]);
          }

          el.notesKanbanBoard.appendChild(col);
        })(statuses[s]);
      }
    }

    // ---------- Study Tab (Flashcards SM-2 & MCQ Quiz) ----------
    function syncStudyNoteDropdown() {
      var st = getState();
      var prev = el.studyNoteSelect.value || 'due';
      el.studyNoteSelect.innerHTML = '';

      var dueOpt = document.createElement('option');
      dueOpt.value = 'due';
      dueOpt.textContent = 'All Due Flashcards (' + getDueCountForNote(null) + ')';
      el.studyNoteSelect.appendChild(dueOpt);

      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All Flashcards (' + (st.flashcards || []).length + ')';
      el.studyNoteSelect.appendChild(allOpt);

      for (var i = 0; i < st.notes.length; i++) {
        var n = st.notes[i];
        var opt = document.createElement('option');
        opt.value = n.id;
        opt.textContent = n.title;
        el.studyNoteSelect.appendChild(opt);
      }

      var exists = Array.prototype.some.call(el.studyNoteSelect.options, function (o) { return o.value === prev; });
      el.studyNoteSelect.value = exists ? prev : 'due';
    }

    function getFilteredDeckCards() {
      var st = getState();
      var all = Array.isArray(st.flashcards) ? st.flashcards : [];
      var sel = el.studyNoteSelect.value || 'due';
      if (sel === 'due') return S.getDueCards(all, Date.now());
      if (sel === 'all') return all.slice();
      return all.filter(function (c) { return c.noteId === sel; });
    }

    function rebuildDeckOrder(preserveCurrent) {
      var filtered = getFilteredDeckCards();
      var filteredIds = filtered.map(function (c) { return c.id; });
      if (preserveCurrent && localUi.deckOrderIds.length) {
        localUi.deckOrderIds = localUi.deckOrderIds.filter(function (id) { return filteredIds.indexOf(id) !== -1; });
        filteredIds.forEach(function (id) {
          if (localUi.deckOrderIds.indexOf(id) === -1) localUi.deckOrderIds.push(id);
        });
      } else {
        localUi.deckOrderIds = filteredIds;
        localUi.deckPos = 0;
        localUi.cardFlipped = false;
      }
      if (localUi.deckPos >= localUi.deckOrderIds.length) {
        localUi.deckPos = Math.max(0, localUi.deckOrderIds.length - 1);
      }
    }

    function getCurrentFlashcard() {
      var st = getState();
      var id = localUi.deckOrderIds[localUi.deckPos];
      if (!id) return null;
      return (st.flashcards || []).find(function (c) { return c.id === id; }) || null;
    }

    function renderStudyTab() {
      refreshDueBadges();
      syncStudyNoteDropdown();

      el.btnStudyModeCards.classList.toggle('active', localUi.studyMode === 'cards');
      el.btnStudyModeQuiz.classList.toggle('active', localUi.studyMode === 'quiz');
      el.studyCardsPane.classList.toggle('hidden', localUi.studyMode !== 'cards');
      el.studyQuizPane.classList.toggle('hidden', localUi.studyMode !== 'quiz');

      if (localUi.studyMode === 'cards') {
        rebuildDeckOrder(true);
        var card = getCurrentFlashcard();
        var total = localUi.deckOrderIds.length;

        var hasCards = Boolean(card && total > 0);
        el.flashcardStage.classList.toggle('hidden', !hasCards);
        el.flashcardNavRow.classList.toggle('hidden', !hasCards);
        el.sm2RatingRow.classList.toggle('hidden', !hasCards);
        el.studyEmptyCards.classList.toggle('hidden', hasCards);
        el.btnEditCard.disabled = !hasCards;
        el.btnDeleteCard.disabled = !hasCards;
        el.btnShuffleCards.disabled = total < 2;

        if (!hasCards) {
          el.studyDeckProgress.textContent = 'Card 0 / 0';
          return;
        }

        el.studyDeckProgress.textContent = 'Card ' + (localUi.deckPos + 1) + ' / ' + total;
        el.flashcardBox.classList.toggle('is-flipped', localUi.cardFlipped);
        el.flashcardFaceLabel.textContent = localUi.cardFlipped ? 'ANSWER • TAP TO FLIP BACK' : 'QUESTION • TAP TO FLIP';
        el.flashcardContent.textContent = localUi.cardFlipped ? card.back : card.front;
        el.flashcardSourceMeta.textContent = 'From: ' + card.noteTitle + ' • Interval: ' + (card.intervalDays ? card.intervalDays + 'd' : 'New');

        el.sm2PreviewAgain.textContent = S.previewSm2Label(card, 'again');
        el.sm2PreviewHard.textContent = S.previewSm2Label(card, 'hard');
        el.sm2PreviewGood.textContent = S.previewSm2Label(card, 'good');
        el.sm2PreviewEasy.textContent = S.previewSm2Label(card, 'easy');
      } else {
        renderQuizPane();
      }
    }

    function getTargetStudyNote() {
      var st = getState();
      var sel = el.studyNoteSelect.value;
      if (sel && sel !== 'due' && sel !== 'all') {
        var found = appApi.getNoteById(sel);
        if (found) return found;
      }
      return st.notes[0] || null;
    }

    function generateFlashcardsForSelectedNote(explicitNote) {
      var note = explicitNote || getTargetStudyNote();
      if (!note) {
        appApi.showToast('Create a note first to generate flashcards.', 'warning');
        return;
      }
      appApi.switchTab('study');
      localUi.studyMode = 'cards';
      el.studyNoteSelect.value = note.id;

      var cfg = appApi.getGeminiConfig();
      if (!cfg.apiKey) {
        var offCards = S.generateFlashcardsOffline(note);
        addGeneratedCards(offCards, note, 'offline');
        return;
      }

      appApi.showToast('Generating flashcards with Gemini...', 'info');
      var body = S.buildFlashcardsGeminiBody(note, cfg.language);
      appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: body })
        .then(function (json) {
          var aiCards = S.parseFlashcardsGeminiResponse(json, note);
          addGeneratedCards(aiCards.length ? aiCards : S.generateFlashcardsOffline(note), note, 'Gemini');
        })
        .catch(function () {
          addGeneratedCards(S.generateFlashcardsOffline(note), note, 'offline');
        });
    }

    function addGeneratedCards(newCards, note, sourceLabel) {
      var st = getState();
      if (!Array.isArray(st.flashcards)) st.flashcards = [];
      var existingFronts = {};
      st.flashcards.forEach(function (c) {
        existingFronts[c.noteId + '|' + c.front.toLowerCase()] = true;
      });
      var added = 0;
      for (var i = 0; i < newCards.length; i++) {
        var key = newCards[i].noteId + '|' + newCards[i].front.toLowerCase();
        if (!existingFronts[key]) {
          existingFronts[key] = true;
          st.flashcards.push(newCards[i]);
          added += 1;
        }
      }
      appApi.persistState();
      rebuildDeckOrder(false);
      renderStudyTab();
      appApi.showToast(
        added ? 'Added ' + added + ' flashcards (' + sourceLabel + ') for "' + note.title + '"' : 'Flashcards already up to date.',
        'success'
      );
    }

    function rateCurrentCard(rating) {
      var st = getState();
      var card = getCurrentFlashcard();
      if (!card) return;
      var updated = S.applySm2Review(card, rating, Date.now());
      for (var i = 0; i < st.flashcards.length; i++) {
        if (st.flashcards[i].id === updated.id) {
          st.flashcards[i] = updated;
          break;
        }
      }
      appApi.persistState();
      localUi.cardFlipped = false;
      if (localUi.deckPos + 1 < localUi.deckOrderIds.length) {
        localUi.deckPos += 1;
      } else {
        localUi.deckPos = 0;
      }
      renderStudyTab();
      appApi.showToast('Next review: ' + (updated.intervalDays ? updated.intervalDays + ' day(s)' : 'in 1 minute'), 'info');
    }

    function openCardEditor(card) {
      var isEdit = Boolean(card);
      el.cardEditModalTitle.textContent = isEdit ? 'Edit Flashcard' : 'New Flashcard';
      el.editCardId.value = isEdit ? card.id : '';
      el.cardFrontInput.value = isEdit ? card.front : '';
      el.cardBackInput.value = isEdit ? card.back : '';
      el.cardEditModalBackdrop.classList.remove('hidden');
      setTimeout(function () { el.cardFrontInput.focus(); }, 30);
    }

    // ---------- MCQ Practice Quiz ----------
    function generateQuizForSelectedNote(explicitNote) {
      var st = getState();
      var note = explicitNote || getTargetStudyNote();
      if (!note) {
        appApi.showToast('Create a note first to build a practice quiz.', 'warning');
        return;
      }
      appApi.switchTab('study');
      localUi.studyMode = 'quiz';
      el.studyNoteSelect.value = note.id;

      var cfg = appApi.getGeminiConfig();
      if (!cfg.apiKey) {
        localUi.quizQuestions = S.generateQuizOffline(note, st.notes);
        localUi.quizAnswers = {};
        renderQuizPane();
        return;
      }

      el.quizScoreText.textContent = 'Generating MCQs with Gemini...';
      el.quizContainer.innerHTML = '';
      var body = S.buildQuizGeminiBody(note, cfg.language);
      appApi.callGemini({ apiKey: cfg.apiKey, model: cfg.model, requestBody: body })
        .then(function (json) {
          var qs = S.parseQuizGeminiResponse(json);
          localUi.quizQuestions = qs.length ? qs : S.generateQuizOffline(note, st.notes);
          localUi.quizAnswers = {};
          renderQuizPane();
        })
        .catch(function () {
          localUi.quizQuestions = S.generateQuizOffline(note, st.notes);
          localUi.quizAnswers = {};
          renderQuizPane();
        });
    }

    function renderQuizPane() {
      var qs = localUi.quizQuestions;
      el.quizContainer.innerHTML = '';

      if (!qs.length) {
        el.quizScoreText.textContent = 'Pick a note and tap Make Quiz';
        el.btnRetryWrong.classList.add('hidden');
        var empty = document.createElement('div');
        empty.className = 'empty-state';
        var msg = document.createElement('p');
        msg.textContent = 'Generate 4-option MCQs from any note to test your recall.';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = '📝 Generate Practice Quiz';
        btn.addEventListener('click', function () { generateQuizForSelectedNote(null); });
        empty.appendChild(msg);
        empty.appendChild(btn);
        el.quizContainer.appendChild(empty);
        return;
      }

      var answeredCount = 0;
      var correctCount = 0;
      var wrongQuestions = [];

      for (var i = 0; i < qs.length; i++) {
        (function (q, qIdx) {
          var chosen = localUi.quizAnswers[q.id];
          var isAnswered = chosen !== undefined;
          if (isAnswered) {
            answeredCount += 1;
            if (chosen === q.correctIndex) correctCount += 1;
            else wrongQuestions.push(q);
          }

          var card = document.createElement('div');
          card.className = 'quiz-card';

          var qTitle = document.createElement('div');
          qTitle.className = 'quiz-q-title';
          qTitle.textContent = (qIdx + 1) + '. ' + q.question;
          card.appendChild(qTitle);

          var optsWrap = document.createElement('div');
          optsWrap.className = 'quiz-options';
          for (var o = 0; o < q.options.length; o++) {
            (function (optIdx, optText) {
              var optBtn = document.createElement('button');
              optBtn.type = 'button';
              optBtn.className = 'quiz-option-btn';
              optBtn.textContent = String.fromCharCode(65 + optIdx) + ') ' + optText;
              optBtn.disabled = isAnswered;

              if (isAnswered) {
                if (optIdx === q.correctIndex) optBtn.classList.add('correct');
                else if (optIdx === chosen) optBtn.classList.add('wrong');
              }

              optBtn.addEventListener('click', function () {
                localUi.quizAnswers[q.id] = optIdx;
                renderQuizPane();
              });
              optsWrap.appendChild(optBtn);
            })(o, q.options[o]);
          }
          card.appendChild(optsWrap);

          if (isAnswered) {
            var exp = document.createElement('div');
            exp.className = 'quiz-explanation';
            exp.textContent = (chosen === q.correctIndex ? '✅ Correct! ' : '❌ Incorrect. ') + q.explanation;
            card.appendChild(exp);
          }

          el.quizContainer.appendChild(card);
        })(qs[i], i);
      }

      el.quizScoreText.textContent = 'Score: ' + correctCount + ' / ' + qs.length + ' (' + answeredCount + ' answered)';
      el.btnRetryWrong.classList.toggle('hidden', wrongQuestions.length === 0);
    }

    // ---------- Map / Graph Tab ----------
    function populateMapTagFilter() {
      var st = getState();
      var prev = el.mapTagFilter.value || 'all';
      var seen = {};
      var tags = [];
      st.notes.forEach(function (n) {
        (n.tags || []).forEach(function (t) {
          var clean = String(t).toLowerCase();
          if (clean && !seen[clean]) {
            seen[clean] = true;
            tags.push(clean);
          }
        });
      });
      tags.sort();

      el.mapTagFilter.innerHTML = '';
      var allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All Tags & Links (' + st.notes.length + ')';
      el.mapTagFilter.appendChild(allOpt);

      for (var i = 0; i < tags.length; i++) {
        var opt = document.createElement('option');
        opt.value = tags[i];
        opt.textContent = '#' + tags[i];
        el.mapTagFilter.appendChild(opt);
      }
      el.mapTagFilter.value = seen[prev] ? prev : 'all';
    }

    function renderGraphMap() {
      populateMapTagFilter();
      var st = getState();
      var canvas = el.graphCanvas;
      var wrap = el.mapCanvasWrap;
      if (!canvas || !wrap) return;

      var width = Math.max(wrap.clientWidth || 340, 280);
      var height = Math.max(wrap.clientHeight || 340, 300);
      var dpr = typeof window !== 'undefined' && window.devicePixelRatio ? Math.min(window.devicePixelRatio, 2) : 1;

      canvas.width = width * dpr;
      canvas.height = height * dpr;

      localUi.graphState = G.computeGraphLayout(st.notes, el.mapTagFilter.value || 'all', width, height);
      drawGraphNow(dpr);
    }

    function drawGraphNow(dprOverride) {
      var canvas = el.graphCanvas;
      if (!canvas || !canvas.getContext || !localUi.graphState) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      var dpr = dprOverride || (typeof window !== 'undefined' && window.devicePixelRatio ? Math.min(window.devicePixelRatio, 2) : 1);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      G.drawGraphCanvas(ctx, localUi.graphState, {
        width: localUi.graphState.width,
        height: localUi.graphState.height,
        theme: getState().theme,
        panX: localUi.graphPanX,
        panY: localUi.graphPanY,
        selectedNodeId: localUi.graphSelectedId
      });
      ctx.restore();
    }

    function showMapPreview(noteId) {
      var note = appApi.getNoteById(noteId);
      if (!note) {
        el.mapNodePreview.classList.add('hidden');
        return;
      }
      localUi.graphSelectedId = note.id;
      el.mapPreviewTitle.textContent = note.title;
      var backlinks = T.findBacklinks(getState().notes, note).length;
      var outLinks = T.extractWikiLinks(note.body).length;
      el.mapPreviewMeta.textContent =
        (note.category || 'General') +
        ' • ' + getStatusLabel(note.studyStatus || 'to-study') +
        ' • ' + outLinks + ' outgoing link(s), ' + backlinks + ' backlink(s)';
      el.mapNodePreview.classList.remove('hidden');
      drawGraphNow();
    }

    function bindCanvasEvents() {
      var canvas = el.graphCanvas;
      if (!canvas) return;
      var dragging = false;
      var moved = false;
      var startX = 0;
      var startY = 0;
      var startPanX = 0;
      var startPanY = 0;

      function getLocalCoords(clientX, clientY) {
        var rect = canvas.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      }

      canvas.addEventListener('pointerdown', function (e) {
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        startPanX = localUi.graphPanX;
        startPanY = localUi.graphPanY;
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - startX;
        var dy = e.clientY - startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
        localUi.graphPanX = startPanX + dx;
        localUi.graphPanY = startPanY + dy;
        drawGraphNow();
      });

      canvas.addEventListener('pointerup', function (e) {
        if (!dragging) return;
        dragging = false;
        if (!moved && localUi.graphState) {
          var pt = getLocalCoords(e.clientX, e.clientY);
          var hit = G.findNodeAtPoint(
            localUi.graphState.nodes,
            pt.x - localUi.graphPanX,
            pt.y - localUi.graphPanY,
            26
          );
          if (hit) showMapPreview(hit.id);
        }
      });
    }

    // ---------- Note Editor Helpers (Templates, Colors, Wiki-Links, Backlinks, Split-View, Print/PDF) ----------
    function renderTemplatePills() {
      el.noteTemplatesRow.innerHTML = '';
      for (var i = 0; i < T.NOTE_TEMPLATES.length; i++) {
        (function (tpl) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-chip-compact';
          btn.textContent = tpl.name;
          btn.addEventListener('click', function () {
            document.getElementById('noteTitleInput').value = tpl.title;
            document.getElementById('noteBodyInput').value = tpl.body;
            document.getElementById('noteCategorySelect').value = tpl.category;
            document.getElementById('noteTagsInput').value = tpl.tags.join(', ');
            setEditorColor(tpl.color || 'none');
            el.noteTemplatesRow.classList.add('hidden');
            appApi.showToast('Applied template: ' + tpl.name, 'info');
          });
          el.noteTemplatesRow.appendChild(btn);
        })(T.NOTE_TEMPLATES[i]);
      }
    }

    function setEditorColor(colorId) {
      localUi.editorColor = colorId || 'none';
      var btns = el.noteColorSwatches.querySelectorAll('.swatch-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-color') === localUi.editorColor);
      }
    }

    function renderColorSwatches() {
      el.noteColorSwatches.innerHTML = '';
      for (var i = 0; i < T.NOTE_COLORS.length; i++) {
        (function (c) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'swatch-btn swatch-' + c.id + (localUi.editorColor === c.id ? ' active' : '');
          btn.setAttribute('data-color', c.id);
          btn.title = c.label;
          btn.setAttribute('aria-label', 'Color ' + c.label);
          btn.addEventListener('click', function () { setEditorColor(c.id); });
          el.noteColorSwatches.appendChild(btn);
        })(T.NOTE_COLORS[i]);
      }
    }

    function populateSplitRefSelect(currentNote) {
      var st = getState();
      el.splitRefSelect.innerHTML = '';
      if (currentNote && currentNote.rawSource) {
        var rawOpt = document.createElement('option');
        rawOpt.value = '__raw__';
        rawOpt.textContent = 'Uploaded Raw Source';
        el.splitRefSelect.appendChild(rawOpt);
      }
      for (var i = 0; i < st.notes.length; i++) {
        var n = st.notes[i];
        if (currentNote && n.id === currentNote.id) continue;
        var opt = document.createElement('option');
        opt.value = n.id;
        opt.textContent = n.title;
        el.splitRefSelect.appendChild(opt);
      }
      if (!el.splitRefSelect.options.length) {
        var noneOpt = document.createElement('option');
        noneOpt.value = '';
        noneOpt.textContent = 'No reference notes available';
        el.splitRefSelect.appendChild(noneOpt);
      }
      updateSplitRefContent(currentNote);
    }

    function updateSplitRefContent(currentNote) {
      var val = el.splitRefSelect.value;
      if (val === '__raw__' && currentNote && currentNote.rawSource) {
        el.splitRefContent.textContent = currentNote.rawSource;
        return;
      }
      var refNote = val ? appApi.getNoteById(val) : null;
      el.splitRefContent.textContent = refNote
        ? (refNote.title + '\n\n' + refNote.body)
        : 'Select another note or upload a source file to inspect it side-by-side.';
    }

    function onOpenNoteModal(note) {
      var isEdit = Boolean(note);
      setEditorColor(isEdit ? (note.color || 'none') : 'none');
      el.noteStatusSelect.value = isEdit ? (note.studyStatus || 'to-study') : 'to-study';

      el.noteTemplatesRow.classList.toggle('hidden', isEdit);
      el.wikiPickerRow.classList.add('hidden');
      el.noteToolsDrawer.classList.add('hidden');
      el.btnToggleNoteTools.setAttribute('aria-expanded', 'false');

      localUi.splitOpen = false;
      el.editorWorkspace.classList.remove('split-active');
      el.splitReferencePane.classList.add('hidden');
      populateSplitRefSelect(note);

      // Populate Wiki-Link picker
      var st = getState();
      el.wikiLinkSelect.innerHTML = '';
      var defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = 'Select a note to link with [[Title]]...';
      el.wikiLinkSelect.appendChild(defOpt);
      for (var i = 0; i < st.notes.length; i++) {
        if (note && st.notes[i].id === note.id) continue;
        var opt = document.createElement('option');
        opt.value = st.notes[i].title;
        opt.textContent = st.notes[i].title;
        el.wikiLinkSelect.appendChild(opt);
      }

      // Render Backlinks
      if (isEdit) {
        var backlinks = T.findBacklinks(st.notes, note);
        el.noteBacklinksSection.classList.toggle('hidden', backlinks.length === 0);
        el.noteBacklinksChips.innerHTML = '';
        for (var b = 0; b < backlinks.length; b++) {
          (function (blNote) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-chip-compact';
            btn.textContent = '↩ ' + blNote.title;
            btn.addEventListener('click', function () {
              appApi.openNoteModal(blNote);
            });
            el.noteBacklinksChips.appendChild(btn);
          })(backlinks[b]);
        }
      } else {
        el.noteBacklinksSection.classList.add('hidden');
      }
    }

    function openWikiLinkTarget(linkTitle) {
      var st = getState();
      var lower = String(linkTitle || '').trim().toLowerCase();
      if (!lower) return;
      var match = st.notes.find(function (n) {
        return n.title.trim().toLowerCase() === lower;
      });
      if (match) {
        appApi.openNoteModal(match);
      } else {
        appApi.openConfirmModal({
          title: 'Create Linked Note',
          message: 'No note titled "' + linkTitle + '" exists yet. Create it now?',
          confirmText: 'Create Note',
          onConfirm: function () {
            var created = appApi.createNote({
              title: linkTitle,
              body: '• Notes about ' + linkTitle
            });
            appApi.openNoteModal(created);
          }
        });
      }
    }

    function printNotesList(notes) {
      var list = Array.isArray(notes) ? notes : [];
      if (!list.length) {
        appApi.showToast('No notes to print.', 'warning');
        return;
      }
      el.printArea.innerHTML = '';
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        var article = document.createElement('article');
        article.className = 'print-note';
        var h1 = document.createElement('h1');
        h1.textContent = n.title;
        var meta = document.createElement('div');
        meta.className = 'print-meta';
        meta.textContent =
          (n.category || 'General') +
          ' | ' + getStatusLabel(n.studyStatus || 'to-study') +
          (n.tags && n.tags.length ? ' | #' + n.tags.join(' #') : '');
        var body = document.createElement('div');
        body.className = 'print-body';
        body.textContent = n.body;
        article.appendChild(h1);
        article.appendChild(meta);
        article.appendChild(body);
        el.printArea.appendChild(article);
      }
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        try {
          window.print();
        } catch (err) {
          appApi.showToast('Print dialog is unavailable in this WebView.', 'warning');
        }
      } else {
        appApi.showToast('Print / PDF is unavailable in this environment.', 'warning');
      }
    }

    // ---------- Event Bindings ----------
    function bindFeatureEvents() {
      el.tabStudy.addEventListener('click', function () { appApi.switchTab('study'); });
      el.tabMap.addEventListener('click', function () { appApi.switchTab('map'); });

      el.btnOpenSources.addEventListener('click', openSourcesModal);
      el.btnCloseSourcesModal.addEventListener('click', closeSourcesModal);
      el.btnSourcesDone.addEventListener('click', closeSourcesModal);
      el.btnSourcesSelectAll.addEventListener('click', function () {
        setActiveSources(getState().notes.map(function (n) { return n.id; }));
        openSourcesModal();
      });
      el.btnSourcesClearAll.addEventListener('click', function () {
        setActiveSources([]);
        openSourcesModal();
      });
      el.btnSourcesSynthesize.addEventListener('click', runMultiNoteSynthesis);
      el.btnSynthesizeSources.addEventListener('click', runMultiNoteSynthesis);
      el.btnSourcesPodcast.addEventListener('click', function () {
        closeSourcesModal();
        openPodcastRecap(getActiveSources());
      });
      el.btnPodcastSources.addEventListener('click', function () {
        openPodcastRecap(getActiveSources());
      });

      // Library view & drawer
      el.btnViewCards.addEventListener('click', function () { setLibraryView('cards'); });
      el.btnViewTable.addEventListener('click', function () { setLibraryView('table'); });
      el.btnViewKanban.addEventListener('click', function () { setLibraryView('kanban'); });
      el.btnLibMoreMenu.addEventListener('click', function () {
        var open = el.libMoreDrawer.classList.toggle('hidden');
        el.btnLibMoreMenu.setAttribute('aria-expanded', String(!open));
      });

      var sortHeaders = el.notesTable ? el.notesTable.querySelectorAll('.th-sort-btn') : [];
      for (var sh = 0; sh < sortHeaders.length; sh++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            var col = btn.getAttribute('data-sort');
            if (localUi.tableSortCol === col) localUi.tableSortAsc = !localUi.tableSortAsc;
            else { localUi.tableSortCol = col; localUi.tableSortAsc = true; }
            renderCustomLibraryView();
          });
        })(sortHeaders[sh]);
      }

      el.btnPrintLibrary.addEventListener('click', function () {
        printNotesList(appApi.getFilteredLibraryNotes());
      });

      el.btnBackupJson.addEventListener('click', function () {
        var backup = buildWorkspaceBackup(getState());
        var fname = 'notes-bot-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        appApi.triggerDownload(fname, JSON.stringify(backup, null, 2), 'application/json');
      });

      el.btnRestoreJson.addEventListener('click', function () {
        el.backupRestoreInput.click();
      });

      el.backupRestoreInput.addEventListener('change', function () {
        var file = el.backupRestoreInput.files && el.backupRestoreInput.files[0];
        if (!file || typeof FileReader === 'undefined') return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var restored = parseWorkspaceBackup(reader.result);
            appApi.openConfirmModal({
              title: 'Restore Workspace Backup',
              message:
                'Replace current workspace with ' + restored.notes.length + ' note(s) and ' +
                restored.flashcards.length + ' flashcard(s)? Your Gemini API key in localStorage will remain untouched.',
              confirmText: 'Restore Backup',
              onConfirm: function () {
                var st = getState();
                st.folders = restored.folders;
                st.activeFolderId = 'all';
                st.notes = restored.notes;
                st.flashcards = restored.flashcards;
                st.theme = restored.settings.theme;
                st.speechRate = restored.settings.speechRate;
                st.voiceURI = restored.settings.voiceURI;
                st.micLang = restored.settings.micLang;
                st.geminiModel = restored.settings.geminiModel;
                st.geminiLanguage = restored.settings.geminiLanguage;
                st.libraryView = restored.settings.libraryView;
                st.activeSourceIds = [];
                st.chatHistory = [];
                localUi.graphSelectedId = null;
                localUi.quizQuestions = [];
                localUi.quizAnswers = {};
                el.mapNodePreview.classList.add('hidden');
                appApi.applyTheme(st.theme);
                appApi.persistState();
                appApi.refreshAllViews({ refreshChat: true });
                appApi.showToast('Workspace restored (' + restored.notes.length + ' notes)', 'success');
              }
            });
          } catch (err) {
            appApi.showToast(err && err.message ? err.message : 'Invalid backup JSON.', 'warning');
          }
          el.backupRestoreInput.value = '';
        };
        reader.readAsText(file);
      });

      // Study Tab Events
      el.studyNoteSelect.addEventListener('change', function () {
        rebuildDeckOrder(false);
        renderStudyTab();
      });
      el.btnStudyModeCards.addEventListener('click', function () {
        localUi.studyMode = 'cards';
        renderStudyTab();
      });
      el.btnStudyModeQuiz.addEventListener('click', function () {
        localUi.studyMode = 'quiz';
        renderStudyTab();
      });
      el.btnGenFlashcards.addEventListener('click', function () { generateFlashcardsForSelectedNote(null); });
      el.btnEmptyGenCards.addEventListener('click', function () { generateFlashcardsForSelectedNote(null); });
      el.btnGenQuiz.addEventListener('click', function () { generateQuizForSelectedNote(null); });
      el.btnNewQuizSet.addEventListener('click', function () { generateQuizForSelectedNote(null); });
      el.btnRetryWrong.addEventListener('click', function () {
        var wrongOnly = localUi.quizQuestions.filter(function (q) {
          var ans = localUi.quizAnswers[q.id];
          return ans !== undefined && ans !== q.correctIndex;
        });
        if (wrongOnly.length) {
          localUi.quizQuestions = wrongOnly;
          localUi.quizAnswers = {};
          renderQuizPane();
        }
      });

      function flipCard() {
        localUi.cardFlipped = !localUi.cardFlipped;
        renderStudyTab();
      }
      el.flashcardBox.addEventListener('click', flipCard);
      el.btnFlipCard.addEventListener('click', flipCard);
      el.btnPrevCard.addEventListener('click', function () {
        if (!localUi.deckOrderIds.length) return;
        localUi.deckPos = (localUi.deckPos - 1 + localUi.deckOrderIds.length) % localUi.deckOrderIds.length;
        localUi.cardFlipped = false;
        renderStudyTab();
      });
      el.btnNextCard.addEventListener('click', function () {
        if (!localUi.deckOrderIds.length) return;
        localUi.deckPos = (localUi.deckPos + 1) % localUi.deckOrderIds.length;
        localUi.cardFlipped = false;
        renderStudyTab();
      });
      el.btnShuffleCards.addEventListener('click', function () {
        var arr = localUi.deckOrderIds.slice();
        for (var i = arr.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        }
        localUi.deckOrderIds = arr;
        localUi.deckPos = 0;
        localUi.cardFlipped = false;
        renderStudyTab();
        appApi.showToast('Deck shuffled', 'info');
      });

      var sm2Btns = el.sm2RatingRow.querySelectorAll('.sm2-btn');
      for (var r = 0; r < sm2Btns.length; r++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            rateCurrentCard(btn.getAttribute('data-rating'));
          });
        })(sm2Btns[r]);
      }

      el.btnAddManualCard.addEventListener('click', function () { openCardEditor(null); });
      el.btnEmptyAddCard.addEventListener('click', function () { openCardEditor(null); });
      el.btnEditCard.addEventListener('click', function () {
        var c = getCurrentFlashcard();
        if (c) openCardEditor(c);
      });
      el.btnDeleteCard.addEventListener('click', function () {
        var c = getCurrentFlashcard();
        if (!c) return;
        appApi.openConfirmModal({
          title: 'Delete Flashcard',
          message: 'Delete this flashcard permanently?',
          preview: c.front,
          confirmText: 'Delete Card',
          onConfirm: function () {
            var st = getState();
            st.flashcards = (st.flashcards || []).filter(function (x) { return x.id !== c.id; });
            appApi.persistState();
            rebuildDeckOrder(false);
            appApi.refreshAllViews();
            appApi.showToast('Flashcard deleted', 'info');
          }
        });
      });

      el.btnCloseCardModal.addEventListener('click', function () { el.cardEditModalBackdrop.classList.add('hidden'); });
      el.btnCancelCardModal.addEventListener('click', function () { el.cardEditModalBackdrop.classList.add('hidden'); });
      el.cardEditForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var front = el.cardFrontInput.value.trim();
        var back = el.cardBackInput.value.trim();
        if (!front || !back) return;
        var st = getState();
        if (!Array.isArray(st.flashcards)) st.flashcards = [];
        var editId = el.editCardId.value;
        if (editId) {
          for (var i = 0; i < st.flashcards.length; i++) {
            if (st.flashcards[i].id === editId) {
              st.flashcards[i].front = front;
              st.flashcards[i].back = back;
              break;
            }
          }
        } else {
          var targetNote = getTargetStudyNote();
          st.flashcards.push(S.createFlashcard({
            noteId: targetNote ? targetNote.id : '',
            noteTitle: targetNote ? targetNote.title : 'Custom Card',
            front: front,
            back: back
          }));
        }
        appApi.persistState();
        el.cardEditModalBackdrop.classList.add('hidden');
        rebuildDeckOrder(true);
        appApi.refreshAllViews();
        appApi.showToast('Flashcard saved', 'success');
      });

      // Map Tab Events
      el.mapTagFilter.addEventListener('change', renderGraphMap);
      el.btnMapReset.addEventListener('click', function () {
        localUi.graphPanX = 0;
        localUi.graphPanY = 0;
        renderGraphMap();
      });
      el.btnCloseMapPreview.addEventListener('click', function () {
        localUi.graphSelectedId = null;
        el.mapNodePreview.classList.add('hidden');
        drawGraphNow();
      });
      el.btnMapOpenNote.addEventListener('click', function () {
        var n = localUi.graphSelectedId ? appApi.getNoteById(localUi.graphSelectedId) : null;
        if (n) appApi.openNoteModal(n);
      });
      el.btnMapReadNote.addEventListener('click', function () {
        var n = localUi.graphSelectedId ? appApi.getNoteById(localUi.graphSelectedId) : null;
        if (n) appApi.playNoteAloud(n);
      });
      el.btnMapChatNote.addEventListener('click', function () {
        var n = localUi.graphSelectedId ? appApi.getNoteById(localUi.graphSelectedId) : null;
        if (n) {
          addActiveSource(n.id);
          appApi.switchTab('bot');
          appApi.showToast('Added "' + n.title + '" to Chat Sources', 'success');
        }
      });
      el.btnMapStudyNote.addEventListener('click', function () {
        var n = localUi.graphSelectedId ? appApi.getNoteById(localUi.graphSelectedId) : null;
        if (n) generateFlashcardsForSelectedNote(n);
      });
      bindCanvasEvents();

      // Editor modal extensions
      el.btnToggleTemplates.addEventListener('click', function () {
        el.noteTemplatesRow.classList.toggle('hidden');
      });
      el.btnInsertWikiLink.addEventListener('click', function () {
        el.wikiPickerRow.classList.toggle('hidden');
      });
      el.btnInsertSelectedLink.addEventListener('click', function () {
        var target = el.wikiLinkSelect.value;
        if (!target) return;
        var bodyEl = document.getElementById('noteBodyInput');
        var token = '[[' + target + ']]';
        var start = typeof bodyEl.selectionStart === 'number' ? bodyEl.selectionStart : bodyEl.value.length;
        var end = typeof bodyEl.selectionEnd === 'number' ? bodyEl.selectionEnd : bodyEl.value.length;
        bodyEl.value = bodyEl.value.slice(0, start) + token + bodyEl.value.slice(end);
        el.wikiPickerRow.classList.add('hidden');
        bodyEl.focus();
      });
      el.btnToggleSplitView.addEventListener('click', function () {
        localUi.splitOpen = !localUi.splitOpen;
        el.editorWorkspace.classList.toggle('split-active', localUi.splitOpen);
        el.splitReferencePane.classList.toggle('hidden', !localUi.splitOpen);
      });
      el.splitRefSelect.addEventListener('change', function () {
        var id = document.getElementById('editNoteId').value;
        updateSplitRefContent(id ? appApi.getNoteById(id) : null);
      });
      el.btnToggleNoteTools.addEventListener('click', function () {
        var hidden = el.noteToolsDrawer.classList.toggle('hidden');
        el.btnToggleNoteTools.setAttribute('aria-expanded', String(!hidden));
      });

      function getCurrentEditorSnapshotNote() {
        var id = document.getElementById('editNoteId').value;
        var existing = id ? appApi.getNoteById(id) : null;
        if (existing) return existing;
        var body = document.getElementById('noteBodyInput').value.trim();
        if (!body) return null;
        return {
          id: '',
          title: document.getElementById('noteTitleInput').value.trim() || 'Draft Note',
          body: body,
          category: document.getElementById('noteCategorySelect').value || 'General'
        };
      }

      el.btnModalChatSource.addEventListener('click', function () {
        var id = document.getElementById('editNoteId').value;
        if (!id) {
          appApi.showToast('Save the note first to chat with it.', 'info');
          return;
        }
        addActiveSource(id);
        appApi.closeNoteModal();
        appApi.switchTab('bot');
        appApi.showToast('Note selected as Active Source in Bot!', 'success');
      });
      el.btnModalExplainSimply.addEventListener('click', function () {
        var snap = getCurrentEditorSnapshotNote();
        if (!snap) return;
        appApi.closeNoteModal();
        explainNoteSimply(snap);
      });
      el.btnModalPodcast.addEventListener('click', function () {
        var snap = getCurrentEditorSnapshotNote();
        if (!snap) return;
        openPodcastRecap([snap]);
      });
      el.btnModalMakeCards.addEventListener('click', function () {
        var id = document.getElementById('editNoteId').value;
        var note = id ? appApi.getNoteById(id) : null;
        if (!note) {
          appApi.showToast('Save the note first to generate flashcards.', 'info');
          return;
        }
        appApi.closeNoteModal();
        generateFlashcardsForSelectedNote(note);
      });
      el.btnModalMakeQuiz.addEventListener('click', function () {
        var id = document.getElementById('editNoteId').value;
        var note = id ? appApi.getNoteById(id) : null;
        if (!note) {
          appApi.showToast('Save the note first to generate a quiz.', 'info');
          return;
        }
        appApi.closeNoteModal();
        generateQuizForSelectedNote(note);
      });
      el.btnModalPrintPdf.addEventListener('click', function () {
        var snap = getCurrentEditorSnapshotNote();
        if (snap) printNotesList([snap]);
      });

      // Podcast Modal Events
      function closePodcastModal() {
        stopPodcastSpeech();
        el.podcastModalBackdrop.classList.add('hidden');
      }
      el.btnClosePodcastModal.addEventListener('click', closePodcastModal);
      el.btnPodcastCloseFooter.addEventListener('click', closePodcastModal);
      el.btnPodcastPlayPause.addEventListener('click', function () {
        if (localUi.podcastPlaying) {
          stopPodcastSpeech();
        } else {
          localUi.podcastPlaying = true;
          localUi.podcastSessionId += 1;
          localUi.podcastTurnIdx = 0;
          try { window.speechSynthesis.cancel(); } catch (e) {}
          speakPodcastTurn();
        }
      });
      el.btnPodcastStop.addEventListener('click', stopPodcastSpeech);
      el.btnPodcastSaveNote.addEventListener('click', function () {
        if (!localUi.podcastTurns.length) return;
        var body = localUi.podcastTurns.map(function (t) {
          return '• ' + t.speaker + ': ' + t.text;
        }).join('\n');
        appApi.createNote({
          title: localUi.podcastTitle,
          body: body,
          category: 'Study',
          tags: ['podcast', 'recap']
        });
        appApi.showToast('Podcast script saved to Notes Library!', 'success');
      });

      // Folder Create & Delete Modals
      el.btnCloseFolderModal.addEventListener('click', closeCreateFolderModal);
      el.btnCancelFolderModal.addEventListener('click', closeCreateFolderModal);
      el.folderCreateForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var res = appApi.createFolder(el.folderNameInput.value, localUi.folderModalColor);
        if (!res.ok) {
          appApi.showToast(res.error || 'Could not create folder.', 'warning');
          el.folderNameInput.focus();
          return;
        }
        closeCreateFolderModal();
        appApi.showToast('Folder "' + res.folder.name + '" created', 'success');
      });

      el.btnCloseFolderDeleteModal.addEventListener('click', closeFolderDeleteModal);
      el.btnCancelFolderDelete.addEventListener('click', closeFolderDeleteModal);
      el.btnFolderDeleteKeepNotes.addEventListener('click', function () {
        var fid = localUi.pendingDeleteFolderId;
        closeFolderDeleteModal();
        if (!fid) return;
        var res = appApi.deleteFolder(fid, 'unfile');
        if (res.ok) {
          var movedMsg = res.movedNoteIds.length
            ? (' (' + res.movedNoteIds.length + ' note' + (res.movedNoteIds.length === 1 ? '' : 's') + ' moved to Unfiled)')
            : '';
          appApi.showToast('Removed folder "' + res.removedFolder.name + '"' + movedMsg, 'success');
        }
      });
      el.btnFolderDeleteWithNotes.addEventListener('click', function () {
        var fid = localUi.pendingDeleteFolderId;
        closeFolderDeleteModal();
        if (!fid) return;
        var folderNotes = (getState().notes || []).filter(function (n) { return n.folderId === fid; });
        var mode = folderNotes.length ? 'delete-notes' : 'unfile';
        var res = appApi.deleteFolder(fid, mode);
        if (res.ok) {
          var msg = res.removedNoteIds.length
            ? 'Deleted folder "' + res.removedFolder.name + '" & ' + res.removedNoteIds.length + ' note(s)'
            : 'Removed folder "' + res.removedFolder.name + '"';
          appApi.showToast(msg, 'success');
        }
      });

      // Close new modals on backdrop click
      [
        { el: el.sourcesModalBackdrop, close: closeSourcesModal },
        { el: el.podcastModalBackdrop, close: closePodcastModal },
        { el: el.cardEditModalBackdrop, close: function () { el.cardEditModalBackdrop.classList.add('hidden'); } },
        { el: el.folderModalBackdrop, close: closeCreateFolderModal },
        { el: el.folderDeleteModalBackdrop, close: closeFolderDeleteModal }
      ].forEach(function (item) {
        item.el.addEventListener('click', function (ev) {
          if (ev.target === item.el) item.close();
        });
      });
    }

    function refreshAll(options) {
      var opts = options || {};
      renderActiveSourcesBar();
      if (el.sourcesModalBackdrop && !el.sourcesModalBackdrop.classList.contains('hidden')) {
        openSourcesModal();
      }
      refreshDueBadges();
      syncStudyNoteDropdown();
      rebuildDeckOrder(true);
      renderStudyTab();
      renderCustomLibraryView();

      if (opts.deletedNoteId && localUi.graphSelectedId === opts.deletedNoteId) {
        localUi.graphSelectedId = null;
        el.mapNodePreview.classList.add('hidden');
      } else if (localUi.graphSelectedId && !appApi.getNoteById(localUi.graphSelectedId)) {
        localUi.graphSelectedId = null;
        el.mapNodePreview.classList.add('hidden');
      } else if (localUi.graphSelectedId && appApi.getActiveTab() === 'map') {
        showMapPreview(localUi.graphSelectedId);
      }
      populateMapTagFilter();
      if (appApi.getActiveTab() === 'map') {
        renderGraphMap();
      }

      var noteBackdrop = document.getElementById('noteModalBackdrop');
      if (noteBackdrop && !noteBackdrop.classList.contains('hidden')) {
        var editingId = document.getElementById('editNoteId').value;
        var editingNote = editingId ? appApi.getNoteById(editingId) : null;
        populateSplitRefSelect(editingNote);
        if (editingNote) {
          var backlinks = T.findBacklinks(getState().notes, editingNote);
          el.noteBacklinksSection.classList.toggle('hidden', backlinks.length === 0);
        }
      }
    }

    renderTemplatePills();
    renderColorSwatches();
    bindFeatureEvents();
    renderActiveSourcesBar();
    refreshDueBadges();

    return {
      onTabChanged: function (tabName) {
        if (tabName === 'study') renderStudyTab();
        else if (tabName === 'map') renderGraphMap();
        else if (tabName === 'library') renderCustomLibraryView();
      },
      refreshAll: refreshAll,
      onNotesChanged: function () {
        refreshAll({});
      },
      renderCustomLibraryView: renderCustomLibraryView,
      onOpenNoteModal: onOpenNoteModal,
      getEditorFields: function () {
        return {
          color: localUi.editorColor || 'none',
          studyStatus: el.noteStatusSelect.value || 'to-study'
        };
      },
      openWikiLinkTarget: openWikiLinkTarget,
      explainNoteSimply: explainNoteSimply,
      openPodcastRecap: openPodcastRecap,
      addActiveSource: addActiveSource,
      answerActiveSourcesQuestion: answerActiveSourcesQuestion,
      getActiveSourcesCount: function () { return getActiveSources().length; },
      generateFlashcardsForNote: generateFlashcardsForSelectedNote,
      generateQuizForNote: generateQuizForSelectedNote,
      closeExtraModalsOnEscape: function () {
        if (el.folderDeleteModalBackdrop && !el.folderDeleteModalBackdrop.classList.contains('hidden')) {
          closeFolderDeleteModal();
          return true;
        }
        if (el.folderModalBackdrop && !el.folderModalBackdrop.classList.contains('hidden')) {
          closeCreateFolderModal();
          return true;
        }
        if (!el.cardEditModalBackdrop.classList.contains('hidden')) {
          el.cardEditModalBackdrop.classList.add('hidden');
          return true;
        }
        if (!el.podcastModalBackdrop.classList.contains('hidden')) {
          stopPodcastSpeech();
          el.podcastModalBackdrop.classList.add('hidden');
          return true;
        }
        if (!el.sourcesModalBackdrop.classList.contains('hidden')) {
          closeSourcesModal();
          return true;
        }
        return false;
      }
    };
  }

  var exported = {
    init: init,
    buildWorkspaceBackup: buildWorkspaceBackup,
    parseWorkspaceBackup: parseWorkspaceBackup
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  if (global) {
    global.NotesBotFeatures = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
