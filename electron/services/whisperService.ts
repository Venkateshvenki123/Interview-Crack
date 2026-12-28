import OpenAI, { toFile } from 'openai';
import { SPEECH_LANGUAGES } from '../../src/shared/constants';
import type { StorageService } from './storageService';

export interface TranscriptionResult {
  text: string;
  confidence?: number;
  language: string;
  provider?: 'openai-whisper' | 'gemini';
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

  constructor(storage: StorageService) {
    this.storage = storage;
  }

  public async transcribeBuffer(
    audioBuffer: Buffer,
    mimeType: string,
    overrideLanguage?: string
  ): Promise<TranscriptionResult> {
    const prefs = this.storage.getPreferences();
    const apiKey = this.storage.getApiKey();
    const geminiKey = this.storage.getGeminiApiKey();
    const sttBaseUrl = (prefs.voice.sttBaseUrl || prefs.ai.baseUrl || 'https://api.openai.com/v1').trim();
    const isLocalEndpoint = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(sttBaseUrl);
    const selectedLang = overrideLanguage || prefs.voice.language || 'en-IN';

    // Prefer Gemini STT when user picked Gemini provider or only has a Gemini key
    if (
      (prefs.ai.provider === 'gemini' && geminiKey && !prefs.voice.sttBaseUrl) ||
      (!apiKey && !isLocalEndpoint && geminiKey)
    ) {
      return this.transcribeWithGemini(audioBuffer, mimeType, selectedLang, geminiKey);
    }

    if (!apiKey && !isLocalEndpoint) {
      throw new Error(
        'No API key configured for speech transcription. Add a Gemini API key (works for voice + answers) or OpenAI API key in Settings.'
      );
    }

    try {
      return await this.transcribeWithWhisper(audioBuffer, mimeType, selectedLang, apiKey || 'local-whisper', sttBaseUrl);
    } catch (err) {
      const anyErr = err as { status?: number; message?: string };
      const isQuota =
        anyErr?.status === 429 || /rate limit|quota/i.test(anyErr?.message || '');
      if (isQuota && geminiKey && prefs.ai.autoFallbackOn429) {
        return this.transcribeWithGemini(audioBuffer, mimeType, selectedLang, geminiKey);
      }
      throw err;
    }
  }

  private async transcribeWithWhisper(
    audioBuffer: Buffer,
    mimeType: string,
    selectedLang: string,
    apiKey: string,
    sttBaseUrl: string
  ): Promise<TranscriptionResult> {
    const prefs = this.storage.getPreferences();
    const model = prefs.voice.whisperModel || 'whisper-1';
    const langMeta = SPEECH_LANGUAGES.find((l) => l.id === selectedLang);
    const whisperLang = langMeta?.whisperCode || 'en';

    const ext = mimeType.includes('wav')
      ? 'wav'
      : mimeType.includes('ogg')
        ? 'ogg'
        : mimeType.includes('mp4')
          ? 'mp4'
          : 'webm';

    const client = new OpenAI({
      apiKey,
      baseURL: sttBaseUrl,
      timeout: 30_000,
      maxRetries: 0,
    });

    const file = await toFile(audioBuffer, `speech.${ext}`, { type: mimeType || 'audio/webm' });

    const accentHint =
      selectedLang === 'en-IN'
        ? 'Indian English speaker discussing software engineering and interviews.'
        : 'Software engineering interview conversation.';
    const vocabPrompt = prefs.voice.customVocabulary
      ? `${accentHint} Key vocabulary: ${prefs.voice.customVocabulary.slice(0, 600)}`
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
      return { text: '', language: selectedLang, provider: 'openai-whisper' };
    }

    let confidence: number | undefined;
    const segments = (response as { segments?: Array<{ avg_logprob?: number; no_speech_prob?: number }> })
      ?.segments;
    if (Array.isArray(segments) && segments.length > 0) {
      const valid = segments.filter((s) => typeof s.avg_logprob === 'number');
      const avgNoSpeech =
        segments.reduce((acc, s) => acc + (s.no_speech_prob ?? 0), 0) / segments.length;
      if (avgNoSpeech > 0.85) {
        return { text: '', language: selectedLang, provider: 'openai-whisper' };
      }
      if (valid.length > 0) {
        const meanLogProb = valid.reduce((acc, s) => acc + (s.avg_logprob ?? -1), 0) / valid.length;
        confidence = Math.max(0.15, Math.min(1, Number(Math.exp(meanLogProb).toFixed(2))));
      }
    }

    return { text: rawText, confidence, language: selectedLang, provider: 'openai-whisper' };
  }

  private async transcribeWithGemini(
    audioBuffer: Buffer,
    mimeType: string,
    selectedLang: string,
    geminiKey: string
  ): Promise<TranscriptionResult> {
    const prefs = this.storage.getPreferences();
    const model = prefs.ai.geminiModel || 'gemini-2.0-flash';
    // Strip codec params (e.g. "audio/webm;codecs=opus" -> "audio/webm") for Gemini inlineData
    const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();
    const accentNote = selectedLang === 'en-IN' ? 'Indian English accent.' : 'English.';
    const vocab = prefs.voice.customVocabulary
      ? ` Technical terms to spell accurately: ${prefs.voice.customVocabulary.slice(0, 450)}.`
      : '';

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Transcribe the spoken audio verbatim into plain text only (no quotes, no explanations, no timestamps). Language hint: ${accentNote}${vocab} If there is only silence or noise, return an empty string.`,
              },
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: audioBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
        },
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Gemini audio transcription failed (${res.status}): ${body.slice(0, 180)}`);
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
}
