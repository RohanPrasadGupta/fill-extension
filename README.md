# QuickFill — Chrome Form & File Auto-Fill Extension

QuickFill is a local-first Chrome Extension (Manifest V3) built with **TypeScript, React, and Vite** that stores your application profiles and documents locally and auto-fills job and general application forms—including text fields, dropdowns, checkboxes/radios, and `<input type="file">` resume/cover letter uploads.

It also includes a **CV Drag-and-Drop & AI Extraction** tool so you can drop your CV (PDF, DOCX, TXT, or MD) and automatically populate your profile using either a **Local LLM (Ollama / LM Studio)**, **Anthropic (Claude)**, or any **OpenAI-compatible API**.

---

## Features

- **100% Local Storage**:
  - Profiles, work experience, education, custom rules, and settings are stored in `chrome.storage.local` (with JSON export/import).
  - Resumes, cover letters, and portfolio files are stored locally in `IndexedDB`.
- **CV Drop & AI Profile Extraction**:
  - Drag and drop a `.pdf`, `.docx`, `.txt`, or `.md` CV directly in the Options page.
  - Supports **Local (Ollama / LM Studio)**, **Anthropic**, and **OpenAI / Custom API** endpoints with a configurable model name.
  - Automatically attaches the dropped CV as your profile's Resume file and extracts personal details, links, professional info, work experience, and education.
- **Repeatable Work Experience & Education**:
  - Add multiple work experience and education entries with Start Date, End Date, and a **Currently in this position / Currently studying here** toggle (which hides the end date).
- **Framework-Safe Form & File Filling**:
  - Uses native value setters and dispatches `input`, `change`, and `blur` events so React, Vue, and Angular job portals (Greenhouse, Lever, Ashby, Workday, etc.) register filled values.
  - Programmatically attaches stored files to `<input type="file">` elements via the `DataTransfer` API.
  - Supports custom keyword-to-value rules that run before built-in field matching.
  - Keyboard shortcut: `Cmd+Shift+F` (Mac) or `Ctrl+Shift+F` (Windows/Linux).

---

## Project Structure

```text
├── manifest.json                 # Chrome Manifest V3 configuration
├── popup.html / options.html     # Extension UI entry points
├── vite.config.ts                # Main build (Popup, Options, Background Service Worker)
├── vite.content.config.ts        # Self-contained IIFE build for the Content Script
└── src/
    ├── types/profile.ts          # TypeScript schemas for profiles, files, AI config
    ├── storage/
    │   ├── profileStore.ts       # chrome.storage.local CRUD & JSON import/export
    │   └── fileStore.ts          # IndexedDB binary file storage & base64 helpers
    ├── ai/
    │   ├── cvTextExtractor.ts    # Client-side PDF (pdfjs-dist), DOCX (mammoth), TXT parser
    │   └── cvExtractor.ts        # Local / Anthropic / OpenAI-compatible AI extraction
    ├── engine/
    │   ├── fieldMatcher.ts       # Rule-based & custom keyword field matcher
    │   └── domFiller.ts          # Framework-safe DOM & DataTransfer file filler
    ├── background/index.ts       # Service worker (injection, shortcut, file transfer)
    ├── content/index.ts          # Content script listener
    ├── popup/PopupApp.tsx        # Quick profile switcher & Fill Current Page UI
    └── options/OptionsApp.tsx    # Full profile, CV drop, AI config, and file manager UI
```

---

## Prerequisites

- **Node.js** v18 or higher
- **Google Chrome** (or any Chromium-based browser)
- *(Optional, for local AI CV extraction)* **Ollama** or **LM Studio**

---

## Running Guide

### 1. Install Dependencies

```bash
npm install
```

### 2. Build the Extension

```bash
npm run build
```

This type-checks the project and outputs the production extension into `dist/`.

### 3. Load the Extension in Chrome

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select the `dist/` folder from this repository.
4. Pin **QuickFill** from the Chrome extensions menu for quick access.

### 4. Set Up Your Profile (Manual or AI CV Extraction)

1. Click the **QuickFill** icon in Chrome and select **Manage Profiles** to open the Options page.
2. Either fill in your details manually, or use **Drop CV & Auto-Extract with AI**:
   - Drag and drop your CV (`.pdf`, `.docx`, `.txt`, or `.md`).
   - Select your **AI Provider**, **Model Name**, **API Endpoint URL**, and **API Key** (if using a cloud provider).
   - Click **Extract CV & Fill Profile**.
3. Review the extracted fields, add any extra work experience, education, or custom field rules, and click **Save Changes**.

#### Using Local Ollama for CV Extraction

Chrome extensions send an `Origin: chrome-extension://<id>` header, which Ollama blocks by default (`403 Forbidden`) unless `OLLAMA_ORIGINS` is set.

Start Ollama with `chrome-extension://*` allowed. If port `11434` is already in use by the Ollama menu bar app, you can run a second instance on port `11435`:

```bash
OLLAMA_HOST=127.0.0.1:11435 OLLAMA_ORIGINS="chrome-extension://*,http://localhost:*,http://127.0.0.1:*" ollama serve
```

Then in QuickFill's Options page:
- **AI Provider**: `Local (Ollama / LM Studio)`
- **Model Name**: any installed Ollama model (check with `ollama list`, e.g. `qwen3:8b` or `llama3.1:8b`)
- **API Endpoint URL**: `http://localhost:11435/v1/chat/completions` (or `11434` if running on the default port)
- **API Key**: leave blank

#### Using Anthropic or OpenAI-Compatible APIs

- **Anthropic**: Select `Anthropic (Claude)`, enter your API key, and set a model name such as `claude-sonnet-4-20250514`.
- **OpenAI / Custom API**: Select `OpenAI / Custom API`, enter your endpoint URL, model name (e.g. `gpt-4o-mini`), and API key.

> **Note**: API keys are stored locally in `chrome.storage.local` in plain text. Use a key with a spending limit if using a paid cloud API.

### 5. Fill a Form

1. Navigate to any job application or web form.
2. Click the **QuickFill** icon and click **Fill Current Page** (or press `Cmd+Shift+F` / `Ctrl+Shift+F`).
3. Review the highlighted fields before submitting.

---

## Development Commands

| Command | Description |
| --- | --- |
| `npm run build` | Type-check and build the full extension into `dist/` |
| `npm test` | Run Vitest unit tests (`fieldMatcher` and `cvExtractor`) |
| `npm run test:watch` | Run Vitest in watch mode |

After making code changes, run `npm run build` and click the **Reload** icon on QuickFill in `chrome://extensions`.
