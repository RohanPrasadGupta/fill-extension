# QuickFill — Chrome Form & File Auto-Fill Extension

QuickFill is a local-first Chrome Extension (Manifest V3) built with **TypeScript, React, and Vite** that stores your application profiles and documents locally and auto-fills job and general application forms—including text fields, native and ARIA custom dropdowns, checkboxes/radios, multi-entry work/education sections, and `<input type="file">` resume/cover letter uploads.

It also includes **CV Drag-and-Drop AI Extraction** and **In-Page AI Question Answering** powered by your choice of **Local LLM (Ollama / LM Studio)**, **Anthropic (Claude)**, or any **OpenAI-compatible API**.

---

## Features

- **100% Local Storage**:
  - Profiles, work experience, education, custom rules, application logs, and settings are stored in `chrome.storage.local` (with JSON export/import).
  - Resumes, cover letters, and portfolio files are stored locally in `IndexedDB`.
- **CV Drop & AI Profile Extraction**:
  - Drag and drop a `.pdf`, `.docx`, `.txt`, or `.md` CV directly in the Options page.
  - Supports **Local (Ollama / LM Studio)**, **Anthropic**, and **OpenAI / Custom API** endpoints with a configurable model name.
  - Automatically attaches the dropped CV as your profile's Resume file and extracts personal details, links, professional info, work experience, and education.
- **In-Page AI Question Answering**:
  - Click inside any open-ended application `<textarea>` or text field and click **AI Answer** on the floating QuickFill bar to generate a tailored answer using your active profile and the current page's job description.
- **Repeatable Work Experience & Education**:
  - Add multiple work experience and education entries with Start Date, End Date, and a **Currently in this position / Currently studying here** toggle (which hides and clears the end date).
  - Automatically fills multi-entry forms sequentially from your saved entries.
- **Framework-Safe Form, ARIA Combobox & File Filling**:
  - Uses native value setters and dispatches `input`, `change`, and `blur` events so React, Vue, and Angular portals (Greenhouse, Lever, Ashby, Workday) register filled values.
  - Supports custom ARIA dropdowns/comboboxes (`[role="combobox"]`, `[aria-haspopup="listbox"]`).
  - Programmatically attaches stored files to `<input type="file">` elements via the `DataTransfer` API.
- **Floating QuickFill Bar & Right-Click Context Menu**:
  - Shows a subtle Shadow-DOM floating bar (**QuickFill** + **AI Answer** + dismiss `×`) on pages with forms (can be toggled on/off in the Popup).
  - Right-click any editable input to insert your Full Name, Email, Phone, LinkedIn, GitHub, Portfolio, or Summary directly via the **QuickFill** context menu.
- **Learn Rules from Page**:
  - Capture fields you filled out manually on any page and save them as **Custom Field Rules** with one click from the Popup.
- **Application Tracker**:
  - Automatically logs every filled application (page title, clickable URL, profile used, fields/files filled, timestamp) in the Options page.

---

<img width="357" height="377" alt="Screenshot 2026-12-18 at 2 12 32 PM" src="https://github.com/user-attachments/assets/c3e86f94-e30c-4b5c-afc3-14164d1c59cc" />

<img width="1164" height="883" alt="Screenshot 2026-12-18 at 2 12 21 PM" src="https://github.com/user-attachments/assets/443bc766-1a3f-405a-b65b-5e0ba6feacae" />

---

## Project Structure

```text
├── manifest.json                 # Chrome Manifest V3 configuration
├── popup.html / options.html     # Extension UI entry points
├── vite.config.ts                # Main build (Popup, Options, Background Service Worker)
├── vite.content.config.ts        # Self-contained IIFE build for the Content Script
└── src/
    ├── types/profile.ts          # TypeScript schemas for profiles, files, AI config, logs
    ├── storage/
    │   ├── profileStore.ts       # chrome.storage.local CRUD, tracker logs, JSON backup
    │   └── fileStore.ts          # IndexedDB binary file storage & base64 helpers
    ├── ai/
    │   ├── cvTextExtractor.ts    # Client-side PDF (pdfjs-dist), DOCX (mammoth), TXT parser
    │   ├── cvExtractor.ts        # Local / Anthropic / OpenAI-compatible CV extraction
    │   └── questionAnswerer.ts   # In-page AI answer generator for open-ended questions
    ├── engine/
    │   ├── fieldMatcher.ts       # Rule-based & custom keyword field matcher
    │   └── domFiller.ts          # Framework-safe DOM, ARIA combobox, multi-entry & file filler
    ├── background/index.ts       # Service worker (injection, context menu, AI, tracker logs)
    ├── content/index.ts          # Content script & floating Shadow-DOM QuickFill bar
    ├── popup/PopupApp.tsx        # Profile switcher, Fill Page, Learn Rules, toggles
    └── options/OptionsApp.tsx    # Profile editor, CV drop, AI config, files, Application Tracker
```

---

## How to Run

### 1. Prerequisites

- **Node.js** v18 or higher
- **Google Chrome** (or any Chromium-based browser)
- *(Optional, for local AI)* **Ollama** or **LM Studio**

### 2. Install & Build

```bash
npm install
npm run build
```

This type-checks the project and writes the production extension to `dist/`.

### 3. Load the Extension in Chrome

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `dist/` folder.
4. Pin **QuickFill** from Chrome's puzzle-piece extensions menu.

### 4. Configure Local Ollama (Optional, for Local AI)

Chrome extensions send an `Origin: chrome-extension://<id>` header, which Ollama blocks by default (`403 Forbidden`) unless `OLLAMA_ORIGINS` is set.

Start Ollama with `chrome-extension://*` allowed. If port `11434` is already in use by the Ollama menu bar app, run a second instance on port `11435`:

```bash
OLLAMA_HOST=127.0.0.1:11435 OLLAMA_ORIGINS="chrome-extension://*,http://localhost:*,http://127.0.0.1:*" ollama serve
```

Then in QuickFill's Options page:
- **AI Provider**: `Local (Ollama / LM Studio)`
- **Model Name**: any installed model (check with `ollama list`, e.g. `qwen3:8b` or `llama3.1:8b`)
- **API Endpoint URL**: `http://localhost:11435/v1/chat/completions` (or `11434` if using the default port)
- **API Key**: leave blank

#### Using Anthropic or OpenAI-Compatible APIs
- **Anthropic**: Select `Anthropic (Claude)`, enter your API key, and set a model name (e.g. `claude-sonnet-4-20250514`).
- **OpenAI / Custom API**: Select `OpenAI / Custom API`, enter your endpoint URL, model name (e.g. `gpt-4o-mini`), and API key.

> **Note**: API keys are stored locally in `chrome.storage.local` in plain text. Use a key with a spending limit if using a paid cloud API.

---

## How to Use

1. **Create Your Profile**:
   - Click the **QuickFill** icon -> **Manage Profiles**.
   - Drop your CV into **Drop CV & Auto-Extract with AI** and click **Extract CV & Fill Profile**, or enter your details manually.
   - Add extra Work Experience / Education entries, upload a Cover Letter/Portfolio if needed, and click **Save Changes**.
2. **Auto-Fill Any Form**:
   - Open a job or application form and click **QuickFill** on the floating bar, click **Fill Current Page** in the Popup, or press `Cmd+Shift+F` (Mac) / `Ctrl+Shift+F` (Windows/Linux).
3. **Answer Open-Ended Questions with AI**:
   - Click inside a `<textarea>` (e.g., *"Why do you want to work here?"*) and click **AI Answer** on the floating bar.
4. **Insert Single Fields via Right-Click**:
   - Right-click any text input -> **QuickFill** -> pick the field to insert.
5. **Save Recurring Answers ("Learn Rules from Page")**:
   - After manually filling out custom questions on a form, open the Popup and click **Learn Rules from Page** to save them as Custom Field Rules.
6. **Review Your Applications**:
   - Open **Manage Profiles** and scroll to **Application Tracker** to view or clear your local history of filled forms.

---

## Development Commands

| Command | Description |
| --- | --- |
| `npm run build` | Type-check and build the full extension into `dist/` |
| `npm test` | Run Vitest unit tests (`fieldMatcher` and `cvExtractor`) |
| `npm run test:watch` | Run Vitest in watch mode |

After making code changes, run `npm run build` and click the **Reload** icon on QuickFill in `chrome://extensions`.
