# Interview Companion (v2.4.0 — Real-Time Voice & Multi-AI Interview Assistant)

A private, transparent floating desktop overlay built with **Electron, React, TypeScript, Tailwind CSS, Node.js, and WebSockets** featuring real-time microphone listening, question detection, Whisper/Web Speech transcription, and structured AI interview answers.

---

## Core Capabilities

### 1. Real-Time Voice Listening & Speech-to-Text
- Explicit **microphone-only** capture with OS permission prompts (Windows & macOS `NSMicrophoneUsageDescription` + `systemPreferences.askForMediaAccess('microphone')`).
- **Dual STT Engine (Low-Latency):**
  - **Whisper / Groq / Gemini API (default, recommended):** Uses Web Audio RMS Voice Activity Detection (`VadAudioRecorder` on a `40ms` timer so it never throttles when unfocused) + `24 kbps` Opus capture over an authenticated local WebSocket (`ws://127.0.0.1:<port>`). Automatically prefers **Groq `whisper-large-v3-turbo`** (~200–400ms, free tier) when a Groq provider is saved, falling back cleanly to OpenAI Whisper or Gemini audio transcription (with `thinkingBudget: 0` fast-path and automatic `400` retry/cache).
  - **Browser Web Speech API (optional):** Selectable fallback with `en-IN` / `en-US` / `en-GB` support. *(Note: Electron builds without Google Speech API keys may return `network` errors—use Whisper/Groq/Gemini mode for reliable desktop transcription.)*
- **Voice Speed Controls:** 1-click **`⚡` speed pill** in the Live tab cycling **450ms (Turbo) / 650ms (Fast) / 1200ms (Relaxed)** silence pause, plus per-utterance STT latency display.
- **Indian English (`en-IN`) & Developer Vocabulary:** Pre-seeded technical vocabulary prompt boosts accuracy for terms like `Kubernetes`, `PostgreSQL`, `Redis`, `O(log n)`, `React hooks`, `microservices`, `gRPC`, etc.
- **Audio Controls:** Microphone selector, echo cancellation, noise suppression, auto gain control, VAD sensitivity slider, and silence pause duration.

### 2. Intelligent Question Detection (`questionDetector.ts`)
- Separates questions from casual conversation and filler (`"okay"`, `"yeah"`, `"can you hear me"`).
- Classifies into **Technical**, **Coding**, **Behavioral**, **HR**, **System Design**, and **Follow-up**.
- **Incomplete question buffering:** Detects trailing fragments and waits (`incompleteWaitMs`) for the speaker to finish before firing.
- **Context-aware follow-ups:** Tracks recent Q&A turns so phrases like *"what is its time complexity?"* or *"how would you scale it?"* resolve automatically.
- **Duplicate suppression:** Normalized + Jaccard token similarity check within a 2-minute window prevents repeated LLM calls.

### 3. Humanized & Structured AI Response Modes
- **Humanized (default):** Natural, conversational, first-person answers for **all question types**—everyday general questions, tech, coding, behavioral, HR, and follow-ups—ready to speak aloud without robotic boilerplate.
- **Structured:** Classic organized formats:
  - **Technical:** 1. Direct answer · 2. Explanation · 3. Practical example · 4. Complexity analysis.
  - **Coding:** 1. Approach · 2. Algorithm · 3. Code implementation · 4. Time & space complexity.
  - **Behavioral / HR:** 1. Situation · 2. Task · 3. Action · 4. Result (**STAR framework**).
  - **System Design:** 1. Requirements · 2. Architecture · 3. Components · 4. Database design · 5. Scalability & trade-offs.
- Supports **1-click Human / Structured toggle**, **Short / Medium / Detailed** response length, **Copy**, **Text-to-Speech (Read Aloud)**, **Interrupt/Stop**, and optional **Resume & Project context**.

### 4. Floating Overlay, Privacy & Notes
- Always-on-top translucent glassmorphism overlay with dark/light themes, adjustable opacity (**20%–100%**), dragging, resizing, and snap presets.
- Documented OS window-sharing controls (`setContentProtection`) with live **Protected / Visible / Unsupported** badge and standalone **Private Notes** window.
- Visible pulsing **`MIC`** badge in the title bar whenever the microphone is active.
- Encrypted local storage via OS `safeStorage` (Windows DPAPI / macOS Keychain). Transcript persistence is **off by default** (memory-only) and can be cleared in one click.

---

## Quick Start

```bash
cd interview-companion
npm install
npm run dev
```

### Typecheck, Build & Run

```bash
npm run typecheck
npm run build
npm start
```

### Package Installers

```bash
npm run dist:win   # Windows NSIS installer + portable .exe
npm run dist:mac   # macOS DMG + ZIP (run on macOS)
```

---

## Configuration (Custom / Free AI + OpenAI + Google Gemini Failover Pool)

1. Open the **Settings** tab in the overlay.
2. Add any combination of providers—keys are encrypted using **Windows DPAPI** or **macOS Keychain** via Electron's `safeStorage`:
   - **Custom / Free AI Providers (`+ Add`):** Built-in presets for **Groq** (free tier + free Whisper STT fallback), **OpenRouter** (free models), **xAI Grok**, **Anthropic Claude** (native Messages API), **DeepSeek**, **Mistral**, **Ollama** (local, no key required), or any **Custom OpenAI-compatible / Anthropic / Gemini** endpoint. Drag/move with **Up/Down** arrows to set priority (`#1..#N`).
   - **Google Gemini API key** (`AIza...`, native REST + SSE with automatic model failover across active models).
   - **OpenAI API key** (`sk-...`, or `OPENAI_API_KEY` env var).
3. Choose **Active AI Provider**:
   - **Auto Failover (recommended):** Tries your enabled custom providers in priority order, then OpenAI and Gemini, **automatically switching** on `401`/`402`/`403`/`404`/`429`/`500`/`502`/`503`/`504`, quota exhaustion, credit limits, or high-demand errors—with an automatic `1.2s` retry pass if every model temporarily spikes with `503`.
   - **Custom Providers Only:** Runs exclusively across your custom failover pool (with backup fallback if needed).
   - **Google Gemini Only:** Runs both **AI answers** and **Live Voice audio transcription** directly on Gemini.
   - **OpenAI Only:** Uses OpenAI (with automatic failover to backup providers).
4. Click **Test** next to any provider to auto-save its key and verify connectivity and latency.

---

## Global Keyboard Shortcuts

| Action | Windows | macOS |
|---|---|---|
| Start / Stop Mic Listening | `Ctrl + Shift + L` | `Cmd + Shift + L` |
| Show / Hide Overlay | `Ctrl + Shift + Space` | `Cmd + Shift + Space` |
| Toggle Private Notes | `Ctrl + Shift + N` | `Cmd + Shift + N` |
| Snap TL / TR / BL / BR | `Ctrl + Shift + 1..4` | `Cmd + Shift + 1..4` |
| Opacity +10% / −10% | `Ctrl + Shift + ↑ / ↓` | `Cmd + Shift + ↑ / ↓` |

---

## Documentation

- [Architecture & Real-Time Pipeline](./docs/ARCHITECTURE.md)
- [Privacy, Permissions & Compatibility](./docs/PRIVACY_AND_COMPATIBILITY.md)
- [Setup, Run & AI API Guide (Word `.docx`)](./docs/Interview_Companion_Setup_and_API_Guide.docx)
