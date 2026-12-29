import OpenAI, { toFile } from 'openai';
import {
  GEMINI_FALLBACK_ORDER,
  SPEECH_LANGUAGES,
  migrateGeminiModel,
} from '../../src/shared/constants';
import type { StorageService } from './storageService';

export interface TranscriptionResult {
  text: string;
  confidence?: number;
  language: string;
  latencyMs: number;
  provider?: 'groq-whisper' | 'openai-whisper' | 'gemini';
}

const HALLUCINATION_PATTERNS = [
  /^thank you for watching[.!\s]*$/i,
  /^thanks for watching[.!\s]*$/i,
  /^subtitles by/i,
  /^please subscribe/i,
  /^you[.!\s]*$/i,
  /^\.+$/,
];

export class WhisperService {
  private readonly storage: StorageService;
  private readonly clientCache = new Map<string, OpenAI>();
  private readonly modelsNoThinkingConfig = new Set<string>();

  constructor(storage: StorageService) {
    this.storage = storage;
  }

  private getClient(baseURL: string, apiKey: string): OpenAI {
    const cacheKey = `${baseURL}|${apiKey}`;
    let client = this.clientCache.get(cacheKey);
    if (!client) {
      if (this.clientCache.size > 6) this.clientCache.clear();
      client = new OpenAI({
        apiKey,
        baseURL,
        timeout: 18_000,
        maxRetries: 0,
      });
      this.clientCache.set(cacheKey, client);
    }
    return client;
  }

  public async transcribeBuffer(
    audioBuffer: Buffer,
    mimeType: string,
    overrideLanguage?: string
  ): Promise<TranscriptionResult> {
    const startedAt = Date.now();
    const prefs = this.storage.getPreferences();
    const apiKey = this.storage.getApiKey();
    const geminiKey = this.storage.getGeminiApiKey();
    const sttBaseUrl = (prefs.voice.sttBaseUrl || prefs.ai.baseUrl || 'https://api.openai.com/v1').trim();
    const isLocalEndpoint = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(sttBaseUrl);
    const selectedLang = overrideLanguage || prefs.voice.language || 'en-IN';

    // Check if user added a Groq custom provider (ultra-fast ~200-400ms free-tier Whisper STT)
    const groqProvider = (prefs.ai.customProviders ?? []).find(
      (p) => p.enabled && /api\.groq\.com/i.test(p.baseUrl)
    );
    const groqKey = groqProvider ? this.storage.getCustomKey(groqProvider.id) : null;

    // 1. Prefer Groq Whisper whenever configured & no custom STT URL is overriding it
    //    (5-10x faster than OpenAI whisper-1 and Gemini audio transcription)
    if (groqKey && !prefs.voice.sttBaseUrl) {
      try {
        const res = await this.transcribeWithWhisper(
          audioBuffer,
          mimeType,
          selectedLang,
          groqKey,
          'https://api.groq.com/openai/v1',
          'whisper-large-v3-turbo',
          'groq-whisper'
        );
        return { ...res, latencyMs: Date.now() - startedAt };
      } catch (err) {
        if (!apiKey && !isLocalEndpoint && !geminiKey) throw err;
        // Fall through to OpenAI / Gemini
      }
    }

    // 2. Explicit Gemini mode without custom STT URL (or Gemini as sole key)
    if (
      (prefs.ai.provider === 'gemini' && geminiKey && !prefs.voice.sttBaseUrl) ||
      (!apiKey && !isLocalEndpoint && geminiKey)
    ) {
      const res = await this.transcribeWithGemini(audioBuffer, mimeType, selectedLang, geminiKey);
      return { ...res, latencyMs: Date.now() - startedAt };
    }

    if (!apiKey && !isLocalEndpoint) {
      throw new Error(
        'No STT API key configured. Add a Groq (fastest free Whisper), Gemini, or OpenAI API key in Settings.'
      );
    }

    try {
      const res = await this.transcribeWithWhisper(
        audioBuffer,
        mimeType,
        selectedLang,
        apiKey || 'local-whisper',
        sttBaseUrl,
        undefined,
        'openai-whisper'
      );
      return { ...res, latencyMs: Date.now() - startedAt };
    } catch (err) {
      if (geminiKey && prefs.ai.autoFallbackOn429) {
        const res = await this.transcribeWithGemini(audioBuffer, mimeType, selectedLang, geminiKey);
        return { ...res, latencyMs: Date.now() - startedAt };
      }
      throw err;
    }
  }

  private async transcribeWithWhisper(
    audioBuffer: Buffer,
    mimeType: string,
    selectedLang: string,
    apiKey: string,
    sttBaseUrl: string,
    overrideModel?: string,
    providerTag: 'groq-whisper' | 'openai-whisper' = 'openai-whisper'
  ): Promise<Omit<TranscriptionResult, 'latencyMs'>> {
    const prefs = this.storage.getPreferences();
    const model = overrideModel || prefs.voice.whisperModel || 'whisper-1';
    const langMeta = SPEECH_LANGUAGES.find((l) => l.id === selectedLang);
    const whisperLang = langMeta?.whisperCode || 'en';

    const ext = mimeType.includes('wav')
      ? 'wav'
      : mimeType.includes('ogg')
        ? 'ogg'
        : mimeType.includes('mp4')
          ? 'mp4'
          : 'webm';

    const client = this.getClient(sttBaseUrl, apiKey);

    const file = await toFile(audioBuffer, `speech.${ext}`, { type: mimeType || 'audio/webm' });

    const accentHint =
      selectedLang === 'en-IN'
        ? 'Indian English software interview.'
        : 'Software interview.';
    const vocabPrompt = prefs.voice.customVocabulary
      ? `${accentHint} Terms: ${prefs.voice.customVocabulary.slice(0, 350)}`
      : accentHint;

    const useVerbose = model === 'whisper-1';
    const response = await client.audio.transcriptions.create({
      file,
      model,
      language: whisperLang,
      prompt: vocabPrompt,
      temperature: 0,
      ...(useVerbose ? { response_format: 'verbose_json' as const } : {}),
    });

    const rawText = (typeof response === 'string' ? response : response.text || '').trim();
    if (!rawText || HALLUCINATION_PATTERNS.some((re) => re.test(rawText))) {
      return { text: '', language: selectedLang, provider: providerTag };
    }

    let confidence: number | undefined;
    const segments = (response as { segments?: Array<{ avg_logprob?: number; no_speech_prob?: number }> })
      ?.segments;
    if (Array.isArray(segments) && segments.length > 0) {
      const valid = segments.filter((s) => typeof s.avg_logprob === 'number');
      const avgNoSpeech =
        segments.reduce((acc, s) => acc + (s.no_speech_prob ?? 0), 0) / segments.length;
      if (avgNoSpeech > 0.85) {
        return { text: '', language: selectedLang, provider: providerTag };
      }
      if (valid.length > 0) {
        const meanLogProb = valid.reduce((acc, s) => acc + (s.avg_logprob ?? -1), 0) / valid.length;
        confidence = Math.max(0.15, Math.min(1, Number(Math.exp(meanLogProb).toFixed(2))));
      }
    }

    return { text: rawText, confidence, language: selectedLang, provider: providerTag };
  }

  private async transcribeWithGemini(
    audioBuffer: Buffer,
    mimeType: string,
    selectedLang: string,
    geminiKey: string
  ): Promise<Omit<TranscriptionResult, 'latencyMs'>> {
    const prefs = this.storage.getPreferences();
    const primary = migrateGeminiModel(prefs.ai.geminiModel);
    const candidates = Array.from(new Set([primary, ...GEMINI_FALLBACK_ORDER]));
    const rawMime = (mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const cleanMime = /^audio\/(webm|ogg|mp4|wav|mp3|mpeg|aac|flac)$/.test(rawMime)
      ? rawMime
      : 'audio/webm';
    const accentNote = selectedLang === 'en-IN' ? 'Indian English.' : 'English.';
    const vocab = prefs.voice.customVocabulary
      ? ` Terms: ${prefs.voice.customVocabulary.slice(0, 260)}.`
      : '';
    const promptText = `Transcribe verbatim as plain text only. No quotes or notes. ${accentNote}${vocab} Return empty if silence.`;
    const base64Audio = audioBuffer.toString('base64');

    let lastError = '';
    for (const model of candidates) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const sendRequest = (disableThinking: boolean) =>
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: promptText },
                  {
                    inlineData: {
                      mimeType: cleanMime,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              ...(disableThinking
                ? { maxOutputTokens: 256, thinkingConfig: { thinkingBudget: 0 } }
                : {}),
            },
          }),
        });

      const tryDisableThinking = !this.modelsNoThinkingConfig.has(model);
      let res = await sendRequest(tryDisableThinking);
      let body = res.ok ? '' : await res.text().catch(() => '');

      // Google often returns a generic 400 "Request contains an invalid argument" (without
      // mentioning "thinking") when a model rejects thinkingConfig. Remember and retry cleanly.
      if (!res.ok && res.status === 400 && tryDisableThinking) {
        this.modelsNoThinkingConfig.add(model);
        res = await sendRequest(false);
        body = res.ok ? '' : await res.text().catch(() => '');
      }

      if (!res.ok) {
        lastError = `Gemini audio transcription failed (${res.status} on ${model}): ${body.slice(0, 180)}`;
        if (
          res.status === 400 ||
          res.status === 404 ||
          res.status === 429 ||
          res.status === 500 ||
          res.status === 502 ||
          res.status === 503 ||
          res.status === 504 ||
          /high demand|overloaded|unavailable/i.test(body)
        ) {
          continue;
        }
        throw new Error(lastError);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = (json.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      if (!rawText || HALLUCINATION_PATTERNS.some((re) => re.test(rawText))) {
        return { text: '', language: selectedLang, provider: 'gemini' };
      }

      return { text: rawText, language: selectedLang, provider: 'gemini' };
    }

    throw new Error(lastError || 'Gemini audio transcription failed on all fallback models.');
  }
}
