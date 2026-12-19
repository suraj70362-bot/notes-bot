# Notes Bot

An offline-first, mobile-friendly **Notes Bot** built with pure HTML, CSS, and vanilla JavaScript (`index.html`, `styles.css`, `app.js`). Zero build tools, full `localStorage` persistence, and optional user-provided Google Gemini AI support for PDFs and enhanced study notes.

## How to Open & Use

1. Open [index.html](index.html) directly in any modern browser or Android WebView (or serve the folder locally if preferred).
2. Two clearly labeled sample notes (**one in English**, **one in Hindi**) are pre-loaded on first launch so you can immediately test searching, editing, pinning, exporting, and Read-Aloud.

## Features

### 1. Bot Chat Tab (English, Hinglish, हिंदी)
- **Save / Create Note:**
  - `save: Call dentist tomorrow at 10am #personal`
  - `save karo: kal subah 8 baje meeting hai`
  - `नोट सेव करो: शाम को दूध और सब्ज़ी लाना है`
- **Format Rough Text into Structured Bullet Points:**
  - Prefix with `format:`, `bullet banao:`, `notes banao:`, `बुलेट बनाओ:`, or paste multi-line / long rough text directly into chat.
  - Automatically separates key points (`•`) and action items (`- [ ]`), extracts `#tags`, and infers categories.
- **List & Search Notes:**
  - `list notes`, `saare notes`, `सभी नोट दिखाओ`
  - `search grocery`, `dhundo meeting`, `खोजो सुबह`, or `#tag`
- **Read Aloud:**
  - `read latest`, `read grocery`, `आखिरी नोट पढ़ो`, `पढ़ो सुबह`
  - Playback shortcuts: `pause`, `resume`, `stop` (`रुको`, `बंद करो`)
- **Delete with In-Page Confirmation:**
  - `delete grocery`, `hatao 1`, `हटाओ 1` (always asks via in-page dialog; never uses `alert()`, `confirm()`, or `prompt()`)
- **File Upload & Style Presets:**
  - Tap the paperclip button in the chat composer (or **Upload File** in Notes Library) to attach `.pdf`, `.txt`, `.md`, `.csv`, `.json`, or `.html` files (up to 10 MB).
  - Choose a style preset (**Crystal Bullets**, **Quick Summary**, **Exam Q&A / Key Points**, or **Detailed Study Notes**) and click **Generate Notes** (or Send).
  - Text files work 100% offline via `FileReader` and the built-in formatter; `.pdf` files are analyzed when your Gemini API key is configured.
- **Quick Help Chips & Optional Voice Dictation:**
  - Tap chips above the input box for instant commands or templates.
  - Toggle `EN` / `HI` dictation language and tap the microphone button (`SpeechRecognition`), with a graceful in-page fallback notice when unsupported.

### 2. Optional Gemini AI Integration (Bring Your Own Key)
- Tap **AI** in the top header to open **AI Settings**.
- Paste your own Google Gemini API key (stored strictly in `localStorage` under `notes_bot_gemini_key_v1` — never hardcoded or uploaded elsewhere).
- Select your model (default `gemini-2.5-flash`, `gemini-2.5-pro`, or a custom model ID) and preferred note output language (`Auto`, `English`, `Hindi`, `Hinglish`), then use **Test Connection** or **Clear Key** anytime.
- Requests go directly to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` using the `x-goog-api-key` header.
- Leave the key empty (or clear it) to run completely offline.

### 3. Notes Library Tab
- Create, edit, pin/unpin, categorize (`General`, `Personal`, `Work`, `Study`, `Shopping`, `Ideas`), tag, search, and sort notes.
- Toggle checklist items (`- [ ]`) directly on note cards.
- Export individual notes or all filtered notes as `.txt` or `.md` (with an in-page copy/preview option).

### 4. Built-in Read-Aloud Audio Player
- Uses Web Speech API (`speechSynthesis`) with automatic language selection (`hi-IN` for Devanagari Hindi text, `en-US` / `en-IN` otherwise).
- Includes **Play**, **Pause / Resume**, **Stop**, **Voice Selector**, and **Speed Control** (`0.75x`, `1.0x`, `1.25x`, `1.5x`).
- Displays a clear fallback banner if `speechSynthesis` is unavailable.

### 5. Responsive UI & Theme
- Dark / Light theme toggle persisted in `localStorage`.
- Mobile-friendly touch targets (`44px+`), clean typography with Devanagari support, and safe-area padding.
