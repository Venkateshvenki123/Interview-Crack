# Interview Companion (`v2.4.0`) — Setup, Run & AI API Guide

A complete guide for anyone downloading, installing, running, or building **Interview Companion** from GitHub and connecting free or paid AI models.

- **GitHub Repository:** https://github.com/Venkateshvenki123/Interview-Crack
- **Latest `.exe` Download (after Release is published):** https://github.com/Venkateshvenki123/Interview-Crack/releases/latest
- **Latest Version / Tag:** `v2.4.0`

---

## Quick Overview

```mermaid
flowchart LR
    A["Get the App"] --> B{"Choose Method"}
    B -->|"Easiest (No Coding)"| C["Download Windows .exe<br/>from GitHub Releases"]
    B -->|"Developer / macOS / Build"| D["git clone + npm install<br/>+ npm start"]
    C --> E["Open Settings Tab"]
    D --> E
    E --> F["Add 1+ AI API Keys<br/>(Recommended: Groq + Gemini)"]
    F --> G["Set Active Provider: Auto"]
    G --> H["Click Test & Start Mic<br/>(Ctrl + Shift + L)"]
```

---

## Part 1: Install & Run — Option A (Easiest: Windows `.exe`, No Coding)

> Requires **Windows 10 (2004+) or Windows 11 (64-bit)**. No Node.js or Git needed.

1. Open **https://github.com/Venkateshvenki123/Interview-Crack/releases/latest**
2. Scroll to **Assets** and download **one** of these files:
   - **`Interview Companion-Portable-2.4.0-x64.exe`** *(recommended — run directly, nothing to install)*
   - **`Interview Companion-Setup-2.4.0-x64.exe`** *(standard installer with Start Menu & Desktop shortcuts)*
3. Double-click the downloaded `.exe`.
4. **If Windows SmartScreen warns *"Windows protected your PC"*** (normal for indie apps without a paid EV code-signing certificate):
   - Click **More info** → **Run anyway**.
5. When the overlay opens, go straight to **Part 3** below to add your AI API key(s).

---

## Part 2: Install & Run — Option B (From GitHub Source Code)

> Works on **Windows**, **macOS**, and **Linux** (for developers, customization, or building your own `.exe` / `.dmg`).

### Prerequisites
- **Node.js** `v20` or newer (https://nodejs.org)
- **Git** (https://git-scm.com)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Venkateshvenki123/Interview-Crack.git
cd Interview-Crack
npm install
```

### 2. Run the App
```bash
# Development mode (hot reload)
npm run dev

# OR production build + launch
npm run build
npm start
```

### 3. Typecheck (Optional)
```bash
npm run typecheck
```

### 4. Build Your Own Installer / `.exe`
```bash
# Windows (outputs Portable + Setup .exe inside release/)
npm run dist:win

# macOS (run on a Mac; outputs .dmg + .zip inside release/)
npm run dist:mac
```

> [!NOTE]
> Keys entered in the **Settings** tab are encrypted automatically with your OS keychain (**Windows DPAPI** / **macOS Keychain** via Electron `safeStorage`). You do **not** need a `.env` file unless you prefer environment variables (`GEMINI_API_KEY` or `OPENAI_API_KEY`).

---

## Part 3: How to Get API Keys from Every Supported AI Model

You only need **one** key to start — adding **two** (for example, **Groq + Google Gemini**) gives you automatic failover if one hits a rate limit (`429`) or temporary demand spike (`503`).

### Provider Comparison at a Glance

| Provider | Cost / Free Tier | Key Prefix | Where to Add in App | Default Model / Endpoint | Extra Benefit |
|---|---|---|---|---|---|
| **Groq** *(Recommended #1)* | **Free tier** | `gsk_...` | **Custom AI Providers** (`+ Add` → Groq) | `llama-3.3-70b-versatile` · `https://api.groq.com/openai/v1` | **Fastest voice-to-text** (`whisper-large-v3-turbo`, ~200–400ms, free!) |
| **Google Gemini** *(Recommended #2)* | **Free tier** | `AIza...` | **Google Gemini** section | `gemini-3.5-flash-lite` *(native REST + SSE)* | Strong free quota + built-in audio STT fallback |
| **OpenRouter** | **Free models available** | `sk-or-...` | **Custom AI Providers** (`+ Add` → OpenRouter) | `meta-llama/llama-3.3-70b-instruct:free` · `https://openrouter.ai/api/v1` | One key unlocks dozens of free & paid models |
| **Ollama (Local)** | **100% Free & Offline** | *No key needed* | **Custom AI Providers** (`+ Add` → Ollama) | `llama3.2` · `http://127.0.0.1:11434/v1` | Zero rate limits, zero cloud data sharing |
| **OpenAI** | Paid (credit billing) | `sk-...` | **OpenAI** section | `gpt-4o-mini` · `https://api.openai.com/v1` | High quality + `whisper-1` / `gpt-4o-transcribe` STT |
| **Anthropic Claude** | Paid (credit billing) | `sk-ant-...` | **Custom AI Providers** (`+ Add` → Anthropic Claude) | `claude-sonnet-4-20250514` · `https://api.anthropic.com/v1` | Native Claude Messages API |
| **xAI Grok** | Paid / API credits | `xai-...` | **Custom AI Providers** (`+ Add` → xAI Grok) | `grok-3-mini` · `https://api.x.ai/v1` | OpenAI-compatible Grok endpoint |
| **DeepSeek** | Low-cost paid | `sk-...` | **Custom AI Providers** (`+ Add` → DeepSeek) | `deepseek-chat` · `https://api.deepseek.com/v1` | Strong coding & reasoning value |
| **Mistral** | Free/paid tiers | *(API key)* | **Custom AI Providers** (`+ Add` → Mistral) | `mistral-small-latest` · `https://api.mistral.ai/v1` | Fast European LLM endpoint |
| **Custom Gateway** | Varies | Optional | **Custom AI Providers** (`+ Add` → Custom) | Any OpenAI-compatible / Anthropic / Gemini URL | Works with LM Studio, vLLM, self-hosted APIs |

---

### Step-by-Step: Getting Each Key

#### 1. Groq *(Free, Fastest Voice-to-Text + Chat)*
1. Go to https://console.groq.com/keys
2. Sign in with Google or GitHub (no credit card required for free tier).
3. Click **Create API Key**, name it `Interview Companion`, and copy the key (`gsk_...`).
4. In the app: **Settings → Custom AI Providers → select `Groq (Free & Fast)` → `+ Add`** → paste key → click **Test**.

#### 2. Google Gemini *(Free Tier Backup + Audio Fallback)*
1. Go to https://aistudio.google.com/apikey
2. Sign in with your Google account.
3. Click **Create API key** → copy the key (`AIza...`).
4. In the app: **Settings → Google Gemini API Key** → paste key → click **Test**.
   - Active models built in: `gemini-3.5-flash-lite` (default), `gemini-3.8-flash`, `gemini-2.5-flash-lite`, `gemini-3.1-pro-preview`.

#### 3. OpenRouter *(One Key for Many Free Models)*
1. Go to https://openrouter.ai/keys
2. Sign in and click **Create Key** → copy the key (`sk-or-...`).
3. In the app: **Settings → Custom AI Providers → select `OpenRouter (Free Models)` → `+ Add`** → paste key → click **Test**.

#### 4. Ollama *(100% Free, Offline, Unlimited)*
1. Install Ollama from https://ollama.com
2. Pull a fast model in your terminal:
   ```bash
   ollama pull llama3.2
   ```
3. Make sure Ollama is running (`http://127.0.0.1:11434`).
4. In the app: **Settings → Custom AI Providers → select `Ollama (Local Free)` → `+ Add`** → leave API key blank → click **Test**.

#### 5. OpenAI
1. Go to https://platform.openai.com/api-keys
2. Sign in (requires billing/credits in **Settings → Billing**).
3. Click **Create new secret key** → copy (`sk-...`).
4. In the app: **Settings → OpenAI API Key** → paste key → click **Test**.

#### 6. Anthropic Claude
1. Go to https://console.anthropic.com/settings/keys
2. Sign in (requires credits in **Billing**).
3. Click **Create Key** → copy (`sk-ant-...`).
4. In the app: **Settings → Custom AI Providers → select `Anthropic Claude` → `+ Add`** → paste key → click **Test**.

#### 7. xAI Grok
1. Go to https://console.x.ai
2. Create an API key (`xai-...`).
3. In the app: **Settings → Custom AI Providers → select `xAI Grok` → `+ Add`** → paste key → click **Test**.

#### 8. DeepSeek
1. Go to https://platform.deepseek.com/api_keys
2. Create an API key (`sk-...`).
3. In the app: **Settings → Custom AI Providers → select `DeepSeek` → `+ Add`** → paste key → click **Test**.

#### 9. Mistral
1. Go to https://console.mistral.ai/api-keys
2. Create an API key and copy it.
3. In the app: **Settings → Custom AI Providers → select `Mistral` → `+ Add`** → paste key → click **Test**.

---

## Part 4: How Model Switching & Failover Works (When You Have Many API Keys)

### 1. Automatic Switching Order (`Active AI Provider` in Settings)

| Selected Mode | Exact Order Tried |
|---|---|
| **`Auto` *(recommended)*** | **Custom Providers (`#1 → #N`)** → **OpenAI** → **Gemini** (`configured` → `3.5-flash-lite` → `3.8-flash` → `2.5-flash-lite` → `3.1-pro-preview`) |
| **`Custom Only`** | **Custom Providers (`#1 → #N`)** *(+ OpenAI → Gemini if Auto-Fallback is ON)* |
| **`Gemini Only`** | **Gemini models** *(+ Custom `#1 → #N` → OpenAI if Auto-Fallback is ON)* |
| **`OpenAI Only`** | **OpenAI** *(+ Custom `#1 → #N` → Gemini if Auto-Fallback is ON)* |

*(Disabled providers and cloud providers without a saved key are skipped automatically; local Ollama runs without a key.)*

### 2. When It Automatically Switches to the Next Model
If the current model fails **before sending its first word**, it jumps straight to the next one in line on:
- **Rate limit / quota hit:** `429`, `402`, or `quota` / `credit` / `insufficient` errors
- **Overloaded / server down:** `500`, `502`, `503`, `504`, or `high demand` / `unavailable` *(if every model hits `503`, it pauses `1.2s` and retries once)*
- **Key or model errors:** `401`, `403`, or `404` (invalid/expired key or retired model ID)

When a switch happens, a live toast notice appears:
> `Groq (llama-3.3-70b-versatile) hit limit/error — switched to Gemini (gemini-3.5-flash-lite) automatically.`

- **Voice-to-Text (`STT`) switching order:** **Groq Whisper** (`whisper-large-v3-turbo`, ~200–400ms) → **OpenAI Whisper** → **Gemini audio transcription**.

### 3. How to Manually Choose, Reorder, or Pause Models
1. **Change priority order:** In **Settings → Custom AI Providers**, use the **Up / Down arrows** (`#1` runs first, `#2` runs second, etc.).
2. **Temporarily pause a provider:** Uncheck its **enable checkbox** (its encrypted key stays saved).
3. **Force a provider group:** Switch the **Active AI Provider** dropdown (`auto`, `custom`, `gemini`, `openai`).
4. **Change a specific model:** Edit the **Model ID** on any custom provider card or pick a different **OpenAI / Gemini model** in Settings.

### 4. Recommended Zero-Downtime Setup
1. Add **Groq** at **`#1`**, optionally **OpenRouter** or **Ollama** at **`#2`**.
2. Save your **Google Gemini** key (and/or **OpenAI** key).
3. Keep **Active AI Provider** on **`Auto`** and click **Test** on each (keys **auto-save** on Test).

---

## Part 5: Active Model & Token Usage Tracking (`v2.4.0`)

You can see **which exact model answered** and **how many tokens it used** in three places:
- **Live tab:** Compact bar beneath each answer showing **`Provider · Model`**, per-answer **`↑input ↓output (total tok)`**, session total + request count, and a **`reset`** button — plus model/token tags inside the **Conversation Context** drawer.
- **Tech / STAR / Resume tabs:** Inline **`Provider · Model`** and **`total tok`** badges on each **AI Coach** message header.
- **Settings → Model & Token Usage (Session):** Shows **Calls / Input / Output / Total**, **Last used**, a per-model breakdown sorted by usage, and **Reset**.

### Exact vs Estimated Token Counts
- **OpenAI-compatible / Groq / OpenRouter / Grok / DeepSeek / Mistral / Ollama:** Reads exact `usage` via `stream_options: { include_usage: true }` (retries cleanly if an endpoint rejects the option).
- **Google Gemini (native SSE):** Reads exact `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`).
- **Anthropic Claude (native SSE):** Reads exact `message_start.message.usage.input_tokens` + `message_delta.usage.output_tokens`.
- **Fallback estimator (`~`):** If a provider omits usage metadata, tokens are estimated (`~4 chars/token`) and prefixed with **`~`**.

---

## Part 6: Everyday Controls & Shortcuts

### Live Voice Tips
- Click the **`⚡` speed pill** in the **Live** tab to cycle silence pause speed: **`450ms` (Turbo)** / **`650ms` (Fast)** / **`1200ms` (Relaxed)**.
- Click **`Human` / `Structured`** to switch between natural conversational answers (default for all question types) and formal interview templates (STAR / Big-O / System Design).
- **Microphone-only capture:** The app records your mic only (never silent system/speaker loopback audio). A pulsing red **`MIC`** badge stays visible whenever listening is active.

### Global Keyboard Shortcuts

| Action | Windows | macOS |
|---|---|---|
| Show / Hide Overlay | `Ctrl + Shift + Space` | `Cmd + Shift + Space` |
| Start / Stop Mic Listening | `Ctrl + Shift + L` | `Cmd + Shift + L` |
| Toggle Private Notes | `Ctrl + Shift + N` | `Cmd + Shift + N` |
| Snap Top-Left / Top-Right / Bottom-Left / Bottom-Right | `Ctrl + Shift + 1..4` | `Cmd + Shift + 1..4` |
| Opacity +10% / −10% | `Ctrl + Shift + ↑ / ↓` | `Cmd + Shift + ↑ / ↓` |

---

## Part 7: Meeting App Compatibility & Privacy

- Works alongside **Zoom, Google Meet, Microsoft Teams, Webex, Discord, and Slack** as a standalone desktop overlay.
- **Screen Sharing:** On **Windows 10 (2004+) / Windows 11**, uses OS `SetWindowDisplayAffinity (WDA_EXCLUDEFROMCAPTURE)` to exclude the overlay and Private Notes from standard screen-capture APIs. Always run a quick solo test call before sharing your screen.
  - *macOS 15+* is partial/OS-dependent (`ScreenCaptureKit`); *Linux* does not support `setContentProtection()`.
- **Local Privacy:** Transcript saving is **off by default** (memory-only). All stored secrets, notes, and docs use OS `safeStorage` encryption inside your app data folder.
- **Security Warning for GitHub Contributors:** Never commit `.env`, `.env.example` with real keys, or `secrets.json`.

---

## Part 8: Common Errors & Instant Fixes

| Error | Cause | Fix |
|---|---|---|
| **`503 High demand` (Gemini)** | Temporary spike on Google's servers | Wait briefly (auto-retries after `1.2s`), or add a **Groq / OpenRouter** backup key in **Custom AI Providers** |
| **`429 Rate limit / quota`** | Free tier or billing limit hit | Add a second provider (Groq, Gemini, OpenRouter, or Ollama) and keep **Active Provider = `Auto`** |
| **`400 INVALID_ARGUMENT` on Gemini audio** | Older `.exe` sent unsupported thinking parameter | Update to **`v2.4.0`** (auto-retries & caches cleanly) |
| **`404 model not found`** | Retired or misspelled model ID | Select an active model (`gemini-3.5-flash-lite`, `llama-3.3-70b-versatile`) or add a backup provider |
| **Voice-to-text feels slow** | Long silence pause or slower STT API | Click **`⚡` → `450ms`** in **Live**, and add a free **Groq** key (`whisper-large-v3-turbo`) |
| **Windows SmartScreen warning** | App is not EV code-signed | Click **More info → Run anyway** |
| **Web Speech `network` error** | Electron lacks Google Speech API keys | Switch **STT Engine** back to **Whisper-compatible API** in **Settings** |
| **No mic input / permission error** | OS mic permission denied | Enable microphone access in **Windows Settings → Privacy → Microphone** (or macOS **Privacy & Security → Microphone**) |
