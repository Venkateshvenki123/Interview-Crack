# Privacy, Permissions & Screen-Sharing Compatibility

**Interview Companion** is designed for transparent, user-controlled interview preparation using documented operating-system APIs only.

---

## Microphone & Audio Privacy

- **Microphone-only capture:** Audio is captured strictly from the user-selected microphone after explicit OS permission.
- **No secret meeting audio capture:** The app does not record system/loopback meeting audio silently, hook conferencing apps, or bypass meeting-platform controls.
- **Visible indicator:** Whenever listening is active, a pulsing red **`MIC`** badge appears in the overlay header alongside the live audio level bar.
- **Transcript privacy:** Local transcript persistence is **disabled by default** (kept in memory for the current session only). Enabling persistence encrypts transcripts via OS `safeStorage`. Users can delete transcripts and conversation context at any time from **Live** or **Settings**.
- **Participant transparency:** When using voice transcription during live conversations, inform participants as appropriate and comply with applicable recording/consent laws and platform rules.

---

## OS Window-Sharing Controls Matrix

| Operating System | Underlying API | Support | Limitations |
|---|---|---|---|
| **Windows 10 (2004+) / Windows 11** | `SetWindowDisplayAffinity (WDA_EXCLUDEFROMCAPTURE)` | **Supported** | Excluded from most standard OS capture APIs. Hardware capture cards or privileged drivers may still capture the frame. |
| **Windows 10 (pre-2004)** | `SetWindowDisplayAffinity (WDA_MONITOR)` | **Partial** | Renders as a solid black box in captures rather than fully excluded. |
| **macOS 12–14** | `NSWindow.sharingType = NSWindowSharingNone` | **Supported (legacy Quartz)** | Excluded from traditional capture APIs. Always preview before sharing. |
| **macOS 15+ (Sequoia)** | `NSWindow.sharingType = NSWindowSharingNone` | **Partial / OS-dependent** | Apps using ScreenCaptureKit may handle `NSWindowSharingNone` differently. Test directly with your meeting client. |
| **Linux (X11 / Wayland)** | None in Electron | **Unavailable** | `setContentProtection()` is a no-op on Linux. Treat windows as visible in screen shares. |

## macOS Microphone Setup

`electron-builder.yml` includes `NSMicrophoneUsageDescription`. On first click of the mic button, macOS prompts for permission. If declined, enable **Interview Companion** in **System Settings → Privacy & Security → Microphone**.

## Local Data Storage

All files live in `app.getPath('userData')/data/` and use atomic writes:
- `preferences.json` — theme, opacity, window bounds, AI/voice config.
- `secrets.json` — OpenAI API key encrypted with OS `safeStorage` when available.
- `notes.json` — Private Notes (encrypted when available).
- `documents.json` — Uploaded resume/prep text (encrypted when available).
- `transcripts.json` — Only created if **Persist transcripts encrypted locally** is enabled (encrypted when available).
