# Architecture & Real-Time Voice Pipeline

Interview Companion runs a hardened Electron multi-process architecture with an authenticated **local WebSocket server** (`ws://127.0.0.1:<ephemeral-port>`) linking microphone capture in the sandboxed renderer to the Node.js AI pipeline in the main process.

## End-to-End Voice Pipeline

```text
Microphone (explicit getUserMedia permission, audio-only)
   │
   ▼
Web Audio API RMS VAD + MediaRecorder (Opus/WebM)  [or optional Web Speech API]
   │  (authenticated WebSocket: ws://127.0.0.1:<port>)
   ▼
VoiceServer (electron/services/voiceServer.ts)
   ├── WhisperService      → OpenAI Whisper / custom local STT (vocab + en-IN hint)
   ├── QuestionDetector    → Classifies intent, buffers incomplete Qs, deduplicates
   ├── Context Manager     → Rolling recent Q&A turns + optional resume docs
   └── OpenAIService       → Streaming LLM with category-specific format templates
   │
   ▼
Real-Time WS Events → LiveVoiceWorkspace (Transcript, Highlighted Q, Streaming Answer, TTS)
```

## Security Controls

- **Renderer Isolation:** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.
- **Authenticated Loopback WS:** Random 48-hex-char session token generated per launch; sockets must authenticate within 5 seconds before any audio or command is processed.
- **Restrictive CSP:** `connect-src 'self' ws://127.0.0.1:*` blocks direct external renderer calls.
- **Secret Protection:** API keys are encrypted via OS `safeStorage` and remain strictly inside the Node.js main process.
- **Origin-Scoped Mic Permissions:** `session.defaultSession` allows audio-only `media` requests solely from the app's own local URL; macOS explicitly calls `systemPreferences.askForMediaAccess('microphone')`.

## Latency & Reliability Design

- Client-side VAD trims silence and flushes segments after a configurable pause (default `1200 ms`) or 22 s cap.
- Deterministic `QuestionDetector` classifies in ~1 ms with zero extra LLM round-trip.
- New questions automatically abort any stale in-flight LLM stream via `AbortController`.
- Automatic WebSocket reconnect on transient drops.
