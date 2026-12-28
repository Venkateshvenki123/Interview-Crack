import type { VoiceConfig } from '@shared/types';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode audio segment.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedMimeType(): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export interface VadRecorderCallbacks {
  onLevel: (level: number) => void;
  onSegment: (audioBase64: string, mimeType: string) => void;
  onError: (message: string) => void;
}

/**
 * Microphone recorder with lightweight Web Audio API RMS Voice Activity Detection.
 * Captures ONLY user microphone input via explicit getUserMedia permission.
 */
export class VadAudioRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private isSpeaking = false;
  private silenceStartedAt = 0;
  private speechStartedAt = 0;
  private running = false;
  private mimeType = '';
  private readonly maxSegmentMs = 22_000;

  public async start(config: VoiceConfig, callbacks: VadRecorderCallbacks): Promise<void> {
    this.stop();

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: config.echoCancellation,
      noiseSuppression: config.noiseSuppression,
      autoGainControl: config.autoGainControl,
      channelCount: 1,
      ...(config.microphoneId && config.microphoneId !== 'default'
        ? { deviceId: { exact: config.microphoneId } }
        : {}),
    };

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });

    this.audioCtx = new AudioContext();
    const source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.25;
    source.connect(this.analyser);

    this.mimeType = pickSupportedMimeType();
    this.running = true;

    const samples = new Float32Array(this.analyser.fftSize);
    const loop = () => {
      if (!this.running || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(samples);

      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        sum += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sum / samples.length);
      // Normalize roughly to 0..1 for the level meter
      callbacks.onLevel(Math.min(1, rms * 8));

      const now = performance.now();
      const above = rms >= config.vadThreshold;

      if (above) {
        this.silenceStartedAt = 0;
        if (!this.isSpeaking) {
          this.isSpeaking = true;
          this.speechStartedAt = now;
          this.beginRecording(callbacks);
        } else if (now - this.speechStartedAt >= this.maxSegmentMs) {
          // Force flush long monologues so latency stays low
          this.finishSegment(callbacks, true);
        }
      } else if (this.isSpeaking) {
        if (!this.silenceStartedAt) {
          this.silenceStartedAt = now;
        } else if (now - this.silenceStartedAt >= config.silencePauseMs) {
          const duration = now - this.speechStartedAt;
          this.finishSegment(callbacks, duration >= 420);
        }
      }

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    this.running = false;
    this.isSpeaking = false;
    this.silenceStartedAt = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.onstop = null;
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;
    this.chunks = [];

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
    this.analyser = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private beginRecording(callbacks: VadRecorderCallbacks): void {
    if (!this.stream) return;
    this.chunks = [];
    try {
      const rec = this.mimeType
        ? new MediaRecorder(this.stream, { mimeType: this.mimeType })
        : new MediaRecorder(this.stream);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      rec.onerror = () => callbacks.onError('Audio recording error occurred.');
      this.recorder = rec;
      rec.start(250);
    } catch (err) {
      callbacks.onError(
        err instanceof Error ? err.message : 'Unable to start microphone recorder.'
      );
    }
  }

  private finishSegment(callbacks: VadRecorderCallbacks, shouldEmit: boolean): void {
    const rec = this.recorder;
    this.recorder = null;
    this.isSpeaking = false;
    this.silenceStartedAt = 0;

    if (!rec || rec.state === 'inactive') return;
    const localChunks = this.chunks;
    const mime = this.mimeType || rec.mimeType || 'audio/webm';
    this.chunks = [];

    rec.onstop = () => {
      if (!shouldEmit || localChunks.length === 0) return;
      const blob = new Blob(localChunks, { type: mime });
      if (blob.size < 1600) return;
      void blobToBase64(blob)
        .then((b64) => callbacks.onSegment(b64, mime))
        .catch(() => callbacks.onError('Failed to encode audio segment.'));
    };

    try {
      rec.stop();
    } catch {
      // ignore
    }
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

export function isWebSpeechSupported(): boolean {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/**
 * Optional browser Web Speech API engine (note: Electron builds without Google Speech
 * keys may return "network" errors — use Whisper mode for guaranteed cross-platform STT).
 */
export class WebSpeechEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private shouldRestart = false;

  public start(
    language: string,
    callbacks: {
      onResult: (text: string, isFinal: boolean, confidence?: number) => void;
      onError: (message: string) => void;
    }
  ): void {
    const w = window as unknown as {
      SpeechRecognition?: SpeechCtor;
      webkitSpeechRecognition?: SpeechCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      throw new Error(
        'Web Speech API is unavailable in this Electron build. Switch STT Engine to Whisper-compatible API in Settings.'
      );
    }

    this.stop();
    this.shouldRestart = true;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = language === 'en' ? 'en-US' : language;

    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const alt = res[0];
        if (!alt?.transcript) continue;
        callbacks.onResult(
          alt.transcript.trim(),
          res.isFinal,
          alt.confidence > 0 ? Number(alt.confidence.toFixed(2)) : undefined
        );
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'aborted' || ev.error === 'no-speech') return;
      if (ev.error === 'network') {
        this.shouldRestart = false;
        callbacks.onError(
          'Web Speech API returned a network error (common in Electron). Switch STT Engine to Whisper-compatible API in Settings.'
        );
        return;
      }
      if (ev.error === 'not-allowed') {
        this.shouldRestart = false;
        callbacks.onError('Microphone permission denied.');
        return;
      }
      callbacks.onError(`Web Speech error: ${ev.error || 'unknown'}`);
    };

    rec.onend = () => {
      if (this.shouldRestart) {
        try {
          rec.start();
        } catch {
          // ignore restart race
        }
      }
    };

    this.recognition = rec;
    rec.start();
  }

  public stop(): void {
    this.shouldRestart = false;
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
  }
}
