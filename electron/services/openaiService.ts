import OpenAI from 'openai';
import type { WebContents } from 'electron';
import { GEMINI_OPENAI_BASE_URL } from '../../src/shared/constants';
import type {
  AIAskRequest,
  AIConfig,
  AIStreamEvent,
  ConnectionTestResult,
  ConversationTurn,
  QuestionCategory,
} from '../../src/shared/types';
import type { DocumentService } from './documentService';
import type { StorageService } from './storageService';

export function buildCategoryFormatPrompt(category: QuestionCategory): string {
  switch (category) {
    case 'coding':
      return [
        'Follow this exact structure with concise headings:',
        '1. **Approach** — core intuition and edge cases.',
        '2. **Algorithm** — crisp step-by-step logic.',
        '3. **Code Implementation** — clean, idiomatic code in a fenced block.',
        '4. **Time & Space Complexity** — exact Big-O with brief justification.',
      ].join('\n');
    case 'system-design':
      return [
        'Follow this exact structure with concise headings:',
        '1. **Requirements** — functional & non-functional (scale, latency, availability).',
        '2. **Architecture** — concise high-level flow.',
        '3. **Components** — key services, caches, queues, and responsibilities.',
        '4. **Database Design** — storage choice, schema, indexing/sharding key.',
        '5. **Scalability & Trade-offs** — bottlenecks, reliability, CAP/cost trade-offs.',
      ].join('\n');
    case 'behavioral':
    case 'hr':
      return [
        'Follow the **STAR framework** concisely (natural 90–120 sec spoken delivery):',
        '1. **Situation** — brief context and stakes.',
        '2. **Task** — your specific ownership/goal.',
        '3. **Action** — concrete steps you took and reasoning.',
        '4. **Result** — measurable outcome + lesson learned.',
      ].join('\n');
    case 'technical':
    case 'follow-up':
    case 'general':
    default:
      return [
        'Follow this exact structure with concise headings:',
        '1. **Direct Answer** — crisp 1–2 sentence answer first.',
        '2. **Explanation** — reasoning and core mechanics with bold technical keywords.',
        '3. **Practical Example** — concise real-world or code example when helpful.',
        '4. **Complexity Analysis** — Big-O or performance note when relevant.',
      ].join('\n');
  }
}

interface ProviderAttempt {
  provider: 'openai' | 'gemini';
  apiKey: string;
  baseUrl: string;
  model: string;
}

export class OpenAIService {
  private readonly storage: StorageService;
  private readonly documents: DocumentService;
  private activeControllers = new Map<string, AbortController>();

  constructor(storage: StorageService, documents: DocumentService) {
    this.storage = storage;
    this.documents = documents;
  }

  public abort(requestId?: string): void {
    if (requestId) {
      const ctrl = this.activeControllers.get(requestId);
      if (ctrl) {
        ctrl.abort();
        this.activeControllers.delete(requestId);
      }
      return;
    }
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }

  public resolveAttempts(ai: AIConfig): ProviderAttempt[] {
    const openaiKey = this.storage.getApiKey();
    const geminiKey = this.storage.getGeminiApiKey();
    const baseUrl = (ai.baseUrl || 'https://api.openai.com/v1').trim();
    const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl);

    const openaiAttempt: ProviderAttempt | null =
      openaiKey || isLocal
        ? {
            provider: 'openai',
            apiKey: openaiKey || 'local-endpoint',
            baseUrl,
            model: ai.model || 'gpt-4o-mini',
          }
        : null;

    const geminiAttempt: ProviderAttempt | null = geminiKey
      ? {
          provider: 'gemini',
          apiKey: geminiKey,
          baseUrl: GEMINI_OPENAI_BASE_URL,
          model: ai.geminiModel || 'gemini-2.0-flash',
        }
      : null;

    if (ai.provider === 'gemini') {
      if (geminiAttempt) return [geminiAttempt];
      return [];
    }

    if (ai.provider === 'openai') {
      const list: ProviderAttempt[] = [];
      if (openaiAttempt) list.push(openaiAttempt);
      if (ai.autoFallbackOn429 && geminiAttempt) list.push(geminiAttempt);
      return list;
    }

    // 'auto': prefer OpenAI when present, seamlessly fall back to Gemini (or use Gemini alone)
    const list: ProviderAttempt[] = [];
    if (openaiAttempt) list.push(openaiAttempt);
    if (geminiAttempt) list.push(geminiAttempt);
    return list;
  }

  public async testConnection(
    overrideConfig?: Partial<AIConfig>,
    targetProvider?: 'openai' | 'gemini'
  ): Promise<ConnectionTestResult> {
    const prefs = this.storage.getPreferences();
    const ai: AIConfig = { ...prefs.ai, ...(overrideConfig ?? {}) };

    let attempt: ProviderAttempt | null = null;
    if (targetProvider === 'gemini') {
      const geminiKey = this.storage.getGeminiApiKey();
      if (!geminiKey) {
        return {
          ok: false,
          provider: 'gemini',
          model: ai.geminiModel || 'gemini-2.0-flash',
          error: 'No Gemini API key saved yet. Paste your AIza... key and click Save.',
        };
      }
      attempt = {
        provider: 'gemini',
        apiKey: geminiKey,
        baseUrl: GEMINI_OPENAI_BASE_URL,
        model: ai.geminiModel || 'gemini-2.0-flash',
      };
    } else if (targetProvider === 'openai') {
      const openaiKey = this.storage.getApiKey();
      const baseUrl = (ai.baseUrl || 'https://api.openai.com/v1').trim();
      const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl);
      if (!openaiKey && !isLocal) {
        return {
          ok: false,
          provider: 'openai',
          model: ai.model,
          error: 'No OpenAI API key saved yet.',
        };
      }
      attempt = {
        provider: 'openai',
        apiKey: openaiKey || 'local-endpoint',
        baseUrl,
        model: ai.model,
      };
    } else {
      attempt = this.resolveAttempts(ai)[0] ?? null;
    }

    if (!attempt) {
      return {
        ok: false,
        model: ai.provider === 'gemini' ? ai.geminiModel : ai.model,
        error: 'No API key configured. Add a Gemini or OpenAI API key in Settings.',
      };
    }

    const client = new OpenAI({
      apiKey: attempt.apiKey,
      baseURL: attempt.baseUrl,
      timeout: 15_000,
      maxRetries: 1,
    });
    const started = Date.now();
    try {
      await client.chat.completions.create({
        model: attempt.model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 5,
      });
      return {
        ok: true,
        provider: attempt.provider,
        model: attempt.model,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      return {
        ok: false,
        provider: attempt.provider,
        model: attempt.model,
        error: this.mapError(err, attempt.provider, Boolean(this.storage.getGeminiApiKey())).message,
      };
    }
  }

  public async streamAnswer(sender: WebContents, req: AIAskRequest): Promise<void> {
    const emit = (event: AIStreamEvent) => {
      if (!sender.isDestroyed()) {
        sender.send('ai:stream-event', event);
      }
    };

    await this.streamGeneric({
      requestId: req.requestId,
      systemPrompt: this.buildModuleSystemPrompt(req),
      history: req.history.slice(-8).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 3000),
      })),
      userPrompt: this.buildModuleUserPrompt(req),
      onChunk: (delta) => emit({ requestId: req.requestId, type: 'chunk', content: delta }),
      onDone: () => emit({ requestId: req.requestId, type: 'done' }),
      onError: (code, error) => emit({ requestId: req.requestId, type: 'error', code, error }),
    });
  }

  public async streamVoiceQuestion(params: {
    requestId: string;
    question: string;
    category: QuestionCategory;
    isFollowUp: boolean;
    recentTurns: ConversationTurn[];
    includeDocuments: boolean;
    onChunk: (delta: string) => void;
    onDone: (fullText: string) => void;
    onError: (code: AIStreamEvent['code'], message: string) => void;
    onNotice?: (message: string) => void;
  }): Promise<void> {
    const prefs = this.storage.getPreferences();
    const ai = prefs.ai;
    const styleNote = this.getStyleInstruction(ai.responseStyle);
    const docContext = params.includeDocuments ? this.documents.buildContextBlock() : '';

    const systemPrompt = [
      'You are Interview Companion, a real-time interview preparation coach.',
      `Target Role: ${ai.targetRole || 'Software Engineer'} | Level: ${ai.difficulty}`,
      `Detected Question Category: ${params.category}${params.isFollowUp ? ' (FOLLOW-UP)' : ''}`,
      buildCategoryFormatPrompt(params.category),
      styleNote,
      'Highlight key technical terms in **bold** and use inline `code` or fenced code blocks where appropriate.',
      'Explain the reasoning briefly. Never fabricate employers, metrics, or facts absent from the resume context.',
      docContext
        ? `\nOptional Candidate Resume & Project Context:\n${docContext}`
        : '\nNo resume uploaded yet.',
    ].join('\n');

    const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    for (const turn of params.recentTurns.slice(-5)) {
      history.push({ role: 'user', content: turn.question.slice(0, 800) });
      history.push({ role: 'assistant', content: turn.answer.slice(0, 1400) });
    }

    let fullText = '';
    await this.streamGeneric({
      requestId: params.requestId,
      systemPrompt,
      history,
      userPrompt: params.isFollowUp
        ? `Follow-up question from the conversation:\n${params.question}`
        : params.question,
      onChunk: (delta) => {
        fullText += delta;
        params.onChunk(delta);
      },
      onDone: () => params.onDone(fullText),
      onError: params.onError,
      onFallback: (from, to) => {
        params.onNotice?.(`${from.toUpperCase()} quota/429 reached — switched to ${to.toUpperCase()} automatically.`);
      },
    });
  }

  private async streamGeneric(options: {
    requestId: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    onChunk: (delta: string) => void;
    onDone: () => void;
    onError: (code: AIStreamEvent['code'], message: string) => void;
    onFallback?: (from: 'openai' | 'gemini', to: 'openai' | 'gemini') => void;
  }): Promise<void> {
    const ai = this.storage.getPreferences().ai;
    const attempts = this.resolveAttempts(ai);

    if (attempts.length === 0) {
      options.onError(
        'MISSING_KEY',
        'No API key configured. Open Settings and add your Gemini API key (free tier available) or OpenAI API key.'
      );
      return;
    }

    const controller = new AbortController();
    this.activeControllers.set(options.requestId, controller);

    try {
      for (let idx = 0; idx < attempts.length; idx++) {
        const attempt = attempts[idx];
        let emittedAny = false;
        try {
          const client = new OpenAI({
            apiKey: attempt.apiKey,
            baseURL: attempt.baseUrl,
            timeout: 45_000,
            maxRetries: 0,
          });

          const stream = await client.chat.completions.create(
            {
              model: attempt.model,
              temperature: ai.temperature,
              stream: true,
              messages: [
                { role: 'system', content: options.systemPrompt },
                ...options.history,
                { role: 'user', content: options.userPrompt },
              ],
            },
            { signal: controller.signal }
          );

          for await (const chunk of stream) {
            if (controller.signal.aborted) break;
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) {
              emittedAny = true;
              options.onChunk(delta);
            }
          }

          if (!controller.signal.aborted) options.onDone();
          return;
        } catch (err) {
          if (controller.signal.aborted) {
            options.onError('ABORTED', 'Generation stopped.');
            return;
          }

          const mapped = this.mapError(err, attempt.provider, Boolean(this.storage.getGeminiApiKey()));
          const hasNext = idx + 1 < attempts.length;
          const canFallback =
            hasNext &&
            !emittedAny &&
            (mapped.code === 'RATE_LIMIT' || mapped.code === 'INVALID_KEY' || mapped.code === 'MISSING_KEY');

          if (canFallback) {
            const nextAttempt = attempts[idx + 1];
            options.onFallback?.(attempt.provider, nextAttempt.provider);
            continue;
          }

          options.onError(mapped.code, mapped.message);
          return;
        }
      }
    } finally {
      this.activeControllers.delete(options.requestId);
    }
  }

  private getStyleInstruction(style: AIConfig['responseStyle']): string {
    if (style === 'concise') {
      return 'Response Length: SHORT. Be crisp and scannable (90–190 words unless code requires more).';
    }
    if (style === 'balanced') {
      return 'Response Length: MEDIUM. Balanced clarity with examples (190–350 words).';
    }
    return 'Response Length: DETAILED. Thorough reasoning, edge cases, examples, and trade-offs.';
  }

  private buildModuleSystemPrompt(req: AIAskRequest): string {
    const ai = this.storage.getPreferences().ai;
    const categoryMap: Record<string, QuestionCategory> = {
      dsa: 'coding',
      'system-design': 'system-design',
      'star-method': 'behavioral',
      leadership: 'behavioral',
      'conflict-resolution': 'behavioral',
      'project-explanation': 'behavioral',
    };

    const formatBlock =
      req.module === 'practice'
        ? req.practiceAction === 'evaluate-answer'
          ? 'Evaluate the candidate response with: **Score (X/10)**, **Strengths**, **Gaps to Improve**, **Stronger Answer**, and **One Follow-Up Question**.'
          : 'Ask ONE realistic, focused interview question for the target role and level. Do not answer it yourself.'
        : buildCategoryFormatPrompt(
            categoryMap[req.topic] ?? (req.module === 'behavioral' ? 'behavioral' : 'technical')
          );

    const docContext = req.includeDocuments ? this.documents.buildContextBlock() : '';

    return [
      'You are Interview Companion, a focused interview preparation coach.',
      `Target Role: ${ai.targetRole || 'Software Engineer'} | Level: ${ai.difficulty}`,
      `Module: ${req.module} | Topic: ${req.topic}`,
      formatBlock,
      this.getStyleInstruction(ai.responseStyle),
      'No filler greetings. Highlight important technical terms in **bold**.',
      docContext
        ? `\nUploaded User Context (never fabricate facts outside this):\n${docContext}`
        : '\nNo resume or preparation documents uploaded yet.',
    ].join('\n');
  }

  private buildModuleUserPrompt(req: AIAskRequest): string {
    if (req.module === 'practice' && req.practiceAction === 'next-question') {
      return (
        req.prompt.trim() ||
        'Ask me the next realistic interview question for my target role and difficulty level.'
      );
    }
    if (req.module === 'practice' && req.practiceAction === 'evaluate-answer') {
      return [
        req.practiceQuestion ? `Interview Question:\n${req.practiceQuestion}\n` : '',
        `Candidate Answer:\n${req.prompt.trim()}`,
      ].join('\n');
    }
    return req.prompt.trim();
  }

  private mapError(
    err: unknown,
    provider: 'openai' | 'gemini',
    hasGeminiKey: boolean
  ): { code: AIStreamEvent['code']; message: string } {
    const anyErr = err as { status?: number; message?: string };
    const status = anyErr?.status;
    const msg = anyErr?.message || `Unexpected error communicating with ${provider}.`;
    const label = provider === 'gemini' ? 'Gemini' : 'OpenAI';

    if (status === 401 || /incorrect api key|invalid_api_key|api_key_invalid/i.test(msg)) {
      return {
        code: 'INVALID_KEY',
        message: `Invalid ${label} API key (401). Double-check your key in Settings.`,
      };
    }
    if (status === 429 || /rate limit|quota|resource_exhausted/i.test(msg)) {
      const tip =
        provider === 'openai' && !hasGeminiKey
          ? ' Tip: Add a free-tier Google Gemini API key in Settings to automatically switch over when OpenAI hits 429.'
          : ' Wait briefly or switch provider/model in Settings.';
      return {
        code: 'RATE_LIMIT',
        message: `${label} rate limit or quota reached (429).${tip}`,
      };
    }
    if (status === 400 && /context length|maximum context/i.test(msg)) {
      return {
        code: 'CONTEXT_LIMIT',
        message: 'Prompt exceeded context limit. Clear conversation context or disable doc context.',
      };
    }
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network|timeout/i.test(msg)) {
      return {
        code: 'NETWORK',
        message: `Network error reaching ${label}. Check your internet connection or Base URL.`,
      };
    }
    return { code: 'UNKNOWN', message: `${label}: ${msg}` };
  }
}
