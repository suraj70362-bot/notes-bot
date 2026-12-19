# Notes Bot

An offline-first, eye-comfort, mobile-friendly **Notes Bot** built with pure HTML, CSS, and vanilla JavaScript (`index.html`, `styles.css`, `templates.js`, `study.js`, `graph.js`, `app.js`, `features.js`). Zero build tools, full `localStorage` persistence, a calm soft-paper Light theme default (with Dark mode toggle), and optional user-provided Google Gemini AI integration.

## How to Open & Use

1. Open [index.html](index.html) directly in any modern browser or Android WebView (or serve the folder locally).
2. Two clearly labeled sample notes (**one in English**, **one in Hindi** with an example `[[Wiki-Link]]`) are pre-loaded on first launch.

## Navigation Tabs (`Bot` • `Library` • `Study` • `Map`)

### 1. Bot Tab (English, Hinglish, हिंदी)
- **Commands:** Save (`save:`, `save karo:`, `नोट सेव करो:`), Format rough text (`format:`, `bullet banao:`, `बुलेट बनाओ:`, or direct paste), Search (`search`, `dhundo`, `खोजो`, `#tag`), List (`list notes`, `saare notes`, `सभी नोट दिखाओ`), Read Aloud (`read latest`, `आखिरी नोट पढ़ो`), Delete with in-page confirmation (`delete`, `hatao`, `हटाओ`).
- **Active Sources & Grounded Q&A:** Tap **Sources** to select 1 or more notes, then ask questions strictly grounded in those sources with `[Source: Title, Section]` citations, or run **Multi-Note Summary** and **Podcast** recap.
- **Explain Simply & Audio Overview:** One-tap **💡 Explain** (ELI5 breakdown) and **🎙️ Podcast** (2-speaker `Host A` / `Host B` conversational script via Web Speech API) on note cards and inside the editor.
- **Multi-File Upload, Drag-and-Drop & Presets:** Select or drop multiple `.pdf`, `.txt`, `.md`, `.csv`, `.json`, or `.html` files at once (up to 10 MB each; appends to queue with deduplication and per-file validation). When 2+ files are attached, toggle between **Separate Notes** (sequential batch) or **Combine 1 Note** (synthesized overview), and choose a preset (**Crystal Bullets**, **Quick Summary**, **Exam Q&A / Key Points**, or **Detailed Study Notes**).
- **Instant Auto-Refresh on Delete:** Deleting a note (from Library Cards, Table, Kanban, Editor modal, or Bot chat) or deleting a flashcard synchronously refreshes all views, active sources, linked flashcards/due counts, chat cards, and the Graph Map with zero reload needed.
- **Optional Voice Dictation:** `EN` / `HI` toggle with `SpeechRecognition` and graceful fallback notice.

### 2. Library Tab (Folders • Cards • Table • Kanban)
- **Easy Folders:** Organize notes with custom color-coded folder pills (`All`, `Unfiled`, `+ Folder`). Filter Cards, Table, or Kanban with a single tap, pre-assign new notes (including notes created in the Bot tab while a folder is selected), move notes via quick folder badges or the Note Editor dropdown, and remove any folder using its **`×`** cross button (empty confirm, or choose **Keep Notes (Move to Unfiled)** vs **Delete Folder & Notes**).
- **Views:** Switch cleanly between **Cards**, **Table** (sortable by Title, Folder, Category, Status, Due Cards, Updated), and **Kanban** (`To Study`, `Studying`, `Mastered` with tap move buttons & desktop drag-and-drop).
- **Templates & Colors:** Create notes from 6 templates (*Exam Revision Notes*, *Meeting Notes*, *Daily Planner*, *Cornell Study Notes*, *Project Tracker*, *Simple Hindi Topic Notes*) and pick calm color labels.
- **Split-View & Wiki-Links:** Insert `[[Note Title]]` links, view **Backlinks**, and toggle **Split Reference** in the editor to view uploaded raw source text or another note side-by-side.
- **Export, Print/PDF & Workspace Backup:** Export individual or filtered notes as `.txt` or `.md`, open **Print / PDF** (`@media print`), or export/import full **JSON Backup / Restore** (preserving folders and note assignments while explicitly excluding any Gemini API key).

### 3. Study Tab (SM-2 Flashcards & MCQ Quiz)
- **Due Today Badge:** Shows how many flashcards are scheduled for review today.
- **Auto Flashcards & SM-2:** Generate Q/A flashcards from any note (via Gemini or offline extractor), flip, shuffle, edit/delete cards, and rate recall with **Again / Hard / Good / Easy** SM-2 scheduling persisted in `localStorage`.
- **Practice Quiz (MCQs):** Generate 4-option MCQs with instant explanations, score tracking, and **Retry Wrong**.

### 4. Map Tab (Interactive Graph View)
- HTML5 Canvas network graph showing notes as nodes and `[[Wiki-Links]]` (solid) + shared `#tags` (dashed) as edges, with tag filter, pan/reset, and tap-to-preview actions.

### 5. Optional Gemini AI Settings
- Tap **AI** in the header to paste your own Gemini API key (saved strictly in `localStorage` under `notes_bot_gemini_key_v1`, sent only via the `x-goog-api-key` header).
- Choose `gemini-2.5-flash` (default), `gemini-2.5-pro`, `gemini-2.0-flash`, or a custom model ID, set preferred output language, **Test Connection**, or **Clear Key** anytime. Leave empty for 100% offline use.
