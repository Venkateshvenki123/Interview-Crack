import OpenAI from 'openai';
import type { WebContents } from 'electron';
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_FALLBACK_ORDER,
  GEMINI_OPENAI_BASE_URL,
  migrateGeminiModel,
} from '../../src/shared/constants';
import type {
  AIAskRequest,
  AIConfig,
  AIStreamEvent,
  AIUsageSummary,
  ConnectionTestResult,
  ConversationTurn,
  CustomAIProvider,
  QuestionCategory,
  TokenUsage,
} from '../../src/shared/types';
import type { DocumentService } from './documentService';
import type { StorageService } from './storageService';

export function buildCategoryFormatPrompt(
  category: QuestionCategory,
  tone: AIConfig['responseTone'] = 'human'
): string {
  if (tone === 'human') {
    const hints: Record<QuestionCategory, string> = {
      coding:
        'Explain the idea simply like talking to a teammate, share clean code if helpful, and briefly mention speed/memory in plain words.',
      'system-design':
        'Walk through the design conversationally: what we need, the main moving parts, how data is stored, and the practical trade-offs.',
      behavioral:
        'Answer in natural first-person storytelling that flows smoothly (context → what you did → what happened), sounding genuine and relaxed rather than scripted.',
      hr:
        'Answer warmly, honestly, and confidently like a real person in a friendly conversation—keep it grounded and natural.',
      technical:
        'Explain clearly in everyday English first, like speaking to a colleague, then add a simple example or short snippet only if it genuinely helps.',
      'follow-up':
        'Pick up smoothly from the previous answer and respond directly in plain, natural language.',
      general:
        'Answer naturally, warmly, and clearly like a thoughtful human friend or colleague. No rigid templates, no unnecessary technical jargon, no forced headings or complexity analysis.',
    };
    return [
      'Style: HUMANIZED & NATURAL.',
      '- Write the way a real, articulate person actually speaks out loud.',
      '- Use clear, everyday language with natural sentences (contractions like "I’m", "don’t", "it’s" are great).',
      '- Avoid robotic AI phrasing ("Certainly!", "Here is a comprehensive breakdown", "In conclusion", "Delve into") and avoid rigid numbered templates unless the question genuinely asks for steps.',
      '- Keep key words lightly emphasized only when helpful for quick scanning.',
      hints[category] ?? hints.general,
    ].join('\n');
  }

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
    case 'general':
      return [
        'Answer this normal/general question clearly, warmly, and naturally in plain human language.',
        'Keep it concise and conversational—do NOT force technical templates or complexity analysis.',
      ].join('\n');
    case 'technical':
    case 'follow-up':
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

export interface ProviderAttempt {
  provider: string; // display label e.g. 'OPENAI', 'GEMINI', 'Groq', 'Claude'
  protocol: 'openai-compatible' | 'gemini' | 'anthropic';
  apiKey: string;
  baseUrl: string;
  model: string;
}

class HttpStatusError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(url.trim());
}

export class OpenAIService {
  private readonly storage: StorageService;
  private readonly documents: DocumentService;
  private activeControllers = new Map<string, AbortController>();
  private usageSummary: AIUsageSummary = {
    sessionPromptTokens: 0,
    sessionCompletionTokens: 0,
    sessionTotalTokens: 0,
    sessionRequests: 0,
    byProviderModel: {},
  };

  constructor(storage: StorageService, documents: DocumentService) {
    this.storage = storage;
    this.documents = documents;
  }

  public getUsageSummary(): AIUsageSummary {
    return {
      ...this.usageSummary,
      byProviderModel: { ...this.usageSummary.byProviderModel },
    };
  }

  public resetUsageSummary(): AIUsageSummary {
    this.usageSummary = {
      sessionPromptTokens: 0,
      sessionCompletionTokens: 0,
      sessionTotalTokens: 0,
      sessionRequests: 0,
      byProviderModel: {},
    };
    return this.getUsageSummary();
  }

  private recordUsage(provider: string, model: string, usage: TokenUsage): void {
    const key = `${provider}::${model}`;
    const existing = this.usageSummary.byProviderModel[key];
    this.usageSummary = {
      lastProvider: provider,
      lastModel: model,
      lastUsage: usage,
      sessionPromptTokens: this.usageSummary.sessionPromptTokens + usage.promptTokens,
      sessionCompletionTokens: this.usageSummary.sessionCompletionTokens + usage.completionTokens,
      sessionTotalTokens: this.usageSummary.sessionTotalTokens + usage.totalTokens,
      sessionRequests: this.usageSummary.sessionRequests + 1,
      byProviderModel: {
        ...this.usageSummary.byProviderModel,
        [key]: {
          provider,
          model,
          promptTokens: (existing?.promptTokens ?? 0) + usage.promptTokens,
          completionTokens: (existing?.completionTokens ?? 0) + usage.completionTokens,
          totalTokens: (existing?.totalTokens ?? 0) + usage.totalTokens,
          requests: (existing?.requests ?? 0) + 1,
        },
      },
    };
  }

  private estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.max(1, Math.ceil(text.length / 4));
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
    const openaiBaseUrl = (ai.baseUrl || 'https://api.openai.com/v1').trim();

    const openaiAttempt: ProviderAttempt | null =
      openaiKey || isLocalUrl(openaiBaseUrl)
        ? {
            provider: 'OpenAI',
            protocol: 'openai-compatible',
            apiKey: openaiKey || 'local-endpoint',
            baseUrl: openaiBaseUrl,
            model: ai.model || 'gpt-4o-mini',
          }
        : null;

    const geminiAttempts: ProviderAttempt[] = geminiKey
      ? this.getGeminiCandidateModels(ai.geminiModel).map((model) => ({
          provider: 'Gemini',
          protocol: 'gemini' as const,
          apiKey: geminiKey,
          baseUrl: GEMINI_OPENAI_BASE_URL,
          model,
        }))
      : [];

    const customAttempts = this.buildCustomAttempts(ai.customProviders ?? []);

    if (ai.provider === 'custom') {
      const list = [...customAttempts];
      if (ai.autoFallbackOn429) {
        if (openaiAttempt) list.push(openaiAttempt);
        list.push(...geminiAttempts);
      }
      return list;
    }

    if (ai.provider === 'gemini') {
      const list = [...geminiAttempts];
      if (ai.autoFallbackOn429) {
        list.push(...customAttempts);
        if (openaiAttempt) list.push(openaiAttempt);
      }
      return list;
    }

    if (ai.provider === 'openai') {
      const list: ProviderAttempt[] = [];
      if (openaiAttempt) list.push(openaiAttempt);
      if (ai.autoFallbackOn429) {
        list.push(...customAttempts);
        list.push(...geminiAttempts);
      }
      return list;
    }

    // 'auto': custom enabled providers (in user order) -> OpenAI -> Gemini fallback chain
    const list: ProviderAttempt[] = [...customAttempts];
    if (openaiAttempt) list.push(openaiAttempt);
    list.push(...geminiAttempts);
    return list;
  }

  private buildCustomAttempts(providers: CustomAIProvider[]): ProviderAttempt[] {
    const attempts: ProviderAttempt[] = [];
    for (const p of providers) {
      if (!p.enabled || !p.baseUrl.trim() || !p.model.trim()) continue;
      const key = this.storage.getCustomKey(p.id);
      if (!key && !isLocalUrl(p.baseUrl)) continue;
      attempts.push({
        provider: p.name || 'Custom',
        protocol: p.protocol,
        apiKey: key || 'local-endpoint',
        baseUrl: p.baseUrl.trim().replace(/\/+$/, ''),
        model: p.model.trim(),
      });
    }
    return attempts;
  }

  public async listGeminiModels(): Promise<{ ok: boolean; models: string[]; error?: string }> {
    const geminiKey = this.storage.getGeminiApiKey();
    if (!geminiKey) {
      return { ok: false, models: [], error: 'Save your Gemini API key first.' };
    }
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(geminiKey)}`,
        { method: 'GET', signal: AbortSignal.timeout(15_000) }
      );
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          ok: false,
          models: [],
          error: this.extractErrorBody(res.status, text),
        };
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const models = (data.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((id) => id.startsWith('gemini-'));
      return { ok: true, models };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error: err instanceof Error ? err.message : 'Failed to list Gemini models.',
      };
    }
  }

  public async testConnection(
    overrideConfig?: Partial<AIConfig>,
    targetProvider?: 'openai' | 'gemini' | 'custom',
    customProviderId?: string
  ): Promise<ConnectionTestResult> {
    const prefs = this.storage.getPreferences();
    const ai: AIConfig = { ...prefs.ai, ...(overrideConfig ?? {}) };

    // 1. Test a specific custom provider (Groq, OpenRouter, Claude, Grok, Ollama, etc.)
    if (targetProvider === 'custom' && customProviderId) {
      const cfg = (ai.customProviders ?? []).find((p) => p.id === customProviderId);
      if (!cfg) {
        return { ok: false, provider: 'Custom', model: '', error: 'Provider not found.' };
      }
      if (!cfg.baseUrl.trim() || !cfg.model.trim()) {
        return {
          ok: false,
          provider: cfg.name,
          model: cfg.model,
          error: 'Enter both Base URL and Model ID before testing.',
        };
      }
      const key = this.storage.getCustomKey(cfg.id);
      if (!key && !isLocalUrl(cfg.baseUrl)) {
        return {
          ok: false,
          provider: cfg.name,
          model: cfg.model,
          error: `Save an API key for ${cfg.name} first.`,
        };
      }
      return this.runSingleTest({
        provider: cfg.name,
        protocol: cfg.protocol,
        apiKey: key || 'local-endpoint',
        baseUrl: cfg.baseUrl.trim().replace(/\/+$/, ''),
        model: cfg.model.trim(),
      });
    }

    // 2. Test Gemini (with automatic fallback across active models)
    if (targetProvider === 'gemini' || (!targetProvider && ai.provider === 'gemini')) {
      const geminiKey = this.storage.getGeminiApiKey();
      if (!geminiKey) {
        return {
          ok: false,
          provider: 'Gemini',
          model: migrateGeminiModel(ai.geminiModel),
          error: 'No Gemini API key saved yet. Paste your AIza... key and click Save.',
        };
      }
      const candidates = this.getGeminiCandidateModels(ai.geminiModel);
      const started = Date.now();
      let lastError = '';
      for (const model of candidates) {
        try {
          await this.callGeminiGenerateContent({
            apiKey: geminiKey,
            model,
            systemPrompt: '',
            history: [],
            userPrompt: 'Reply with OK.',
            temperature: 0,
            maxOutputTokens: 8,
            signal: AbortSignal.timeout(15_000),
          });
          if (model !== ai.geminiModel) {
            this.storage.savePreferences({
              ...prefs,
              ai: { ...prefs.ai, geminiModel: model },
            });
          }
          return { ok: true, provider: 'Gemini', model, latencyMs: Date.now() - started };
        } catch (err) {
          const mapped = this.mapError(err, 'Gemini');
          const status = (err as { status?: number })?.status;
          lastError = mapped.message;
          const isOverloaded =
            status === 500 ||
            status === 502 ||
            status === 503 ||
            status === 504 ||
            /high demand|overloaded|unavailable/i.test(mapped.message);
          if (mapped.code === 'INVALID_KEY' || (mapped.code === 'NETWORK' && !isOverloaded)) {
            return { ok: false, provider: 'Gemini', model, error: mapped.message };
          }
        }
      }
      return {
        ok: false,
        provider: 'Gemini',
        model: candidates[0] || DEFAULT_GEMINI_MODEL,
        error: lastError || 'Gemini connection test failed.',
      };
    }

    // 3. Test OpenAI
    const openaiKey = this.storage.getApiKey();
    const baseUrl = (ai.baseUrl || 'https://api.openai.com/v1').trim();
    if (!openaiKey && !isLocalUrl(baseUrl)) {
      const firstAttempt = this.resolveAttempts(ai)[0];
      if (!targetProvider && firstAttempt) return this.runSingleTest(firstAttempt);
      return { ok: false, provider: 'OpenAI', model: ai.model, error: 'No OpenAI API key saved yet.' };
    }

    return this.runSingleTest({
      provider: 'OpenAI',
      protocol: 'openai-compatible',
      apiKey: openaiKey || 'local-endpoint',
      baseUrl,
      model: ai.model,
    });
  }

  private async runSingleTest(attempt: ProviderAttempt): Promise<ConnectionTestResult> {
    const started = Date.now();
    try {
      if (attempt.protocol === 'gemini') {
        await this.callGeminiGenerateContent({
          apiKey: attempt.apiKey,
          model: attempt.model,
          systemPrompt: '',
          history: [],
          userPrompt: 'Reply with OK.',
          temperature: 0,
          maxOutputTokens: 8,
          signal: AbortSignal.timeout(15_000),
        });
      } else if (attempt.protocol === 'anthropic') {
        await this.callAnthropicMessages({
          apiKey: attempt.apiKey,
          baseUrl: attempt.baseUrl,
          model: attempt.model,
          systemPrompt: '',
          history: [],
          userPrompt: 'Reply with OK.',
          temperature: 0,
          maxTokens: 8,
          signal: AbortSignal.timeout(15_000),
        });
      } else {
        const client = new OpenAI({
          apiKey: attempt.apiKey,
          baseURL: attempt.baseUrl,
          timeout: 15_000,
          maxRetries: 0,
        });
        await client.chat.completions.create({
          model: attempt.model,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 5,
        });
      }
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
        error: this.mapError(err, attempt.provider).message,
      };
    }
  }

  public async streamAnswer(sender: WebContents, req: AIAskRequest): Promise<void> {
    const emit = (event: AIStreamEvent) => {
      if (!sender.isDestroyed()) sender.send('ai:stream-event', event);
    };

    await this.streamGeneric({
      requestId: req.requestId,
      systemPrompt: this.buildModuleSystemPrompt(req),
      history: req.history.slice(-8).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 3000),
      })),
      userPrompt: this.buildModuleUserPrompt(req),
      onMeta: (provider, model) =>
        emit({ requestId: req.requestId, type: 'meta', provider, model }),
      onChunk: (delta) => emit({ requestId: req.requestId, type: 'chunk', content: delta }),
      onDone: (meta) =>
        emit({
          requestId: req.requestId,
          type: 'done',
          provider: meta.provider,
          model: meta.model,
          usage: meta.usage,
        }),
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
    onMeta?: (provider: string, model: string) => void;
    onChunk: (delta: string) => void;
    onDone: (fullText: string, meta: { provider: string; model: string; usage: TokenUsage }) => void;
    onError: (code: AIStreamEvent['code'], message: string) => void;
    onNotice?: (message: string) => void;
  }): Promise<void> {
    const ai = this.storage.getPreferences().ai;
    const styleNote = this.getStyleInstruction(ai.responseStyle);
    const docContext = params.includeDocuments ? this.documents.buildContextBlock() : '';

    const systemPrompt = [
      ai.responseTone === 'human'
        ? 'You are Interview Companion, a warm, down-to-earth assistant that answers all kinds of questions—normal everyday questions, casual conversation, HR, behavioral, and technical topics—in natural, humanized language that sounds like a real person talking.'
        : 'You are Interview Companion, a real-time interview preparation coach.',
      `Candidate context if relevant: ${ai.targetRole || 'General'} | Level: ${ai.difficulty}`,
      `Detected Question Type: ${params.category}${params.isFollowUp ? ' (FOLLOW-UP)' : ''}`,
      buildCategoryFormatPrompt(params.category, ai.responseTone ?? 'human'),
      styleNote,
      'Only reference the resume/project context if the question actually relates to the candidate’s background or work. Never fabricate facts.',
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
      onMeta: params.onMeta,
      onChunk: (delta) => {
        fullText += delta;
        params.onChunk(delta);
      },
      onDone: (meta) => params.onDone(fullText, meta),
      onError: params.onError,
      onFallback: (from, to) => {
        params.onNotice?.(`${from} hit limit/error — switched to ${to} automatically.`);
      },
    });
  }

  private getGeminiCandidateModels(configured?: string): string[] {
    return Array.from(new Set([migrateGeminiModel(configured), ...GEMINI_FALLBACK_ORDER]));
  }

  private async streamGeneric(options: {
    requestId: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    onMeta?: (provider: string, model: string) => void;
    onChunk: (delta: string) => void;
    onDone: (meta: { provider: string; model: string; usage: TokenUsage }) => void;
    onError: (code: AIStreamEvent['code'], message: string) => void;
    onFallback?: (from: string, to: string) => void;
  }): Promise<void> {
    const ai = this.storage.getPreferences().ai;
    const attempts = this.resolveAttempts(ai);

    if (attempts.length === 0) {
      options.onError(
        'MISSING_KEY',
        'No AI provider configured. Open Settings to add a Custom/Free AI (Groq, OpenRouter, Claude, Grok, Ollama), Gemini, or OpenAI key.'
      );
      return;
    }

    const controller = new AbortController();
    this.activeControllers.set(options.requestId, controller);

    const sleepAbortable = (ms: number) =>
      new Promise<void>((resolve) => {
        if (controller.signal.aborted) return resolve();
        const t = setTimeout(() => {
          controller.signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          clearTimeout(t);
          resolve();
        };
        controller.signal.addEventListener('abort', onAbort, { once: true });
      });

    try {
      // Allow 1 extra retry pass after a brief pause if every attempt fails with 503/overload
      const maxPasses = 2;
      for (let pass = 0; pass < maxPasses; pass++) {
        let sawOverload = false;
        let lastMapped: { code: AIStreamEvent['code']; message: string } | null = null;

        for (let idx = 0; idx < attempts.length; idx++) {
          const attempt = attempts[idx];
          let emittedAny = false;
          let completionText = '';
          let reportedUsage: TokenUsage | null = null;
          options.onMeta?.(attempt.provider, attempt.model);
          try {
            if (attempt.protocol === 'gemini') {
              await this.streamGeminiNative({
                apiKey: attempt.apiKey,
                model: attempt.model,
                systemPrompt: options.systemPrompt,
                history: options.history,
                userPrompt: options.userPrompt,
                temperature: ai.temperature,
                signal: controller.signal,
                onChunk: (delta) => {
                  emittedAny = true;
                  completionText += delta;
                  options.onChunk(delta);
                },
                onUsage: (u) => {
                  reportedUsage = u;
                },
              });
            } else if (attempt.protocol === 'anthropic') {
              await this.streamAnthropicNative({
                apiKey: attempt.apiKey,
                baseUrl: attempt.baseUrl,
                model: attempt.model,
                systemPrompt: options.systemPrompt,
                history: options.history,
                userPrompt: options.userPrompt,
                temperature: ai.temperature,
                signal: controller.signal,
                onChunk: (delta) => {
                  emittedAny = true;
                  completionText += delta;
                  options.onChunk(delta);
                },
                onUsage: (u) => {
                  reportedUsage = u;
                },
              });
            } else {
              const client = new OpenAI({
                apiKey: attempt.apiKey,
                baseURL: attempt.baseUrl,
                timeout: 45_000,
                maxRetries: 0,
              });

              const messages = [
                { role: 'system' as const, content: options.systemPrompt },
                ...options.history,
                { role: 'user' as const, content: options.userPrompt },
              ];

              let stream;
              try {
                stream = await client.chat.completions.create(
                  {
                    model: attempt.model,
                    temperature: ai.temperature,
                    stream: true,
                    stream_options: { include_usage: true },
                    messages,
                  },
                  { signal: controller.signal }
                );
              } catch (optErr) {
                const status = (optErr as { status?: number })?.status;
                if (status === 400 && /stream_options|include_usage/i.test(String(optErr))) {
                  stream = await client.chat.completions.create(
                    {
                      model: attempt.model,
                      temperature: ai.temperature,
                      stream: true,
                      messages,
                    },
                    { signal: controller.signal }
                  );
                } else {
                  throw optErr;
                }
              }

              for await (const chunk of stream) {
                if (controller.signal.aborted) break;
                const delta = chunk.choices[0]?.delta?.content;
                if (delta) {
                  emittedAny = true;
                  completionText += delta;
                  options.onChunk(delta);
                }
                if (chunk.usage) {
                  const pt = chunk.usage.prompt_tokens ?? 0;
                  const ct = chunk.usage.completion_tokens ?? 0;
                  reportedUsage = {
                    promptTokens: pt,
                    completionTokens: ct,
                    totalTokens: chunk.usage.total_tokens ?? pt + ct,
                  };
                }
              }
            }

            if (!controller.signal.aborted) {
              const promptChars =
                options.systemPrompt +
                options.history.map((h) => h.content).join('\n') +
                options.userPrompt;
              const finalUsage: TokenUsage =
                reportedUsage ??
                (() => {
                  const estIn = this.estimateTokens(promptChars);
                  const estOut = this.estimateTokens(completionText);
                  return {
                    promptTokens: estIn,
                    completionTokens: estOut,
                    totalTokens: estIn + estOut,
                    estimated: true,
                  };
                })();
              this.recordUsage(attempt.provider, attempt.model, finalUsage);
              options.onDone({
                provider: attempt.provider,
                model: attempt.model,
                usage: finalUsage,
              });
            }
            return;
          } catch (err) {
            if (controller.signal.aborted) {
              options.onError('ABORTED', 'Generation stopped.');
              return;
            }

            const mapped = this.mapError(err, attempt.provider);
            lastMapped = mapped;
            const status = (err as { status?: number })?.status;
            const isOverload =
              status === 500 ||
              status === 502 ||
              status === 503 ||
              status === 504 ||
              /high demand|overloaded|unavailable|try again later|temporarily/i.test(mapped.message);
            if (isOverload) sawOverload = true;

            const isFailoverStatus =
              isOverload ||
              status === 401 ||
              status === 402 ||
              status === 403 ||
              status === 404 ||
              status === 429 ||
              mapped.code === 'RATE_LIMIT' ||
              mapped.code === 'INVALID_KEY' ||
              mapped.code === 'MISSING_KEY' ||
              /quota|credit|insufficient/i.test(mapped.message);

            const hasNext = idx + 1 < attempts.length;
            if (hasNext && !emittedAny && isFailoverStatus) {
              const nextAttempt = attempts[idx + 1];
              options.onFallback?.(
                `${attempt.provider} (${attempt.model})`,
                `${nextAttempt.provider} (${nextAttempt.model})`
              );
              continue;
            }

            if (!emittedAny && sawOverload && pass + 1 < maxPasses) {
              break;
            }

            const finalMsg =
              sawOverload && !attempts.some((a) => a.protocol !== 'gemini')
                ? `${mapped.message} Tip: Add a free Groq or OpenRouter key in Settings → Custom AI Providers for instant backup when Gemini spikes.`
                : mapped.message;
            options.onError(mapped.code, finalMsg);
            return;
          }
        }

        if (sawOverload && pass + 1 < maxPasses && !controller.signal.aborted) {
          options.onFallback?.('overloaded models', 'retrying after 1.2s');
          await sleepAbortable(1200);
          continue;
        }

        if (lastMapped) {
          options.onError(lastMapped.code, lastMapped.message);
        }
        return;
      }
    } finally {
      this.activeControllers.delete(options.requestId);
    }
  }

  private normalizeAlternatingTurns(
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
    userPrompt: string
  ): Array<{ role: 'user' | 'assistant'; content: string }> {
    const raw = [
      ...history.filter((h) => h.content && h.content.trim()),
      { role: 'user' as const, content: userPrompt },
    ];
    const merged: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    for (const turn of raw) {
      if (merged.length === 0 && turn.role === 'assistant') continue;
      const last = merged[merged.length - 1];
      if (last && last.role === turn.role) last.content += `\n\n${turn.content}`;
      else merged.push({ role: turn.role, content: turn.content });
    }
    return merged;
  }

  private async callAnthropicMessages(params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    temperature: number;
    maxTokens: number;
    signal: AbortSignal;
  }): Promise<string> {
    const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: params.maxTokens,
        temperature: params.temperature,
        ...(params.systemPrompt ? { system: params.systemPrompt } : {}),
        messages: this.normalizeAlternatingTurns(params.history, params.userPrompt),
      }),
      signal: params.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpStatusError(res.status, this.extractErrorBody(res.status, text));
    }
    const json = (await res.json()) as { content?: Array<{ text?: string }> };
    return (json.content ?? []).map((p) => p.text || '').join('');
  }

  private async streamAnthropicNative(params: {
    apiKey: string;
    baseUrl: string;
    model: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    temperature: number;
    signal: AbortSignal;
    onChunk: (delta: string) => void;
    onUsage?: (usage: TokenUsage) => void;
  }): Promise<void> {
    const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: 1024,
        stream: true,
        temperature: params.temperature,
        ...(params.systemPrompt ? { system: params.systemPrompt } : {}),
        messages: this.normalizeAlternatingTurns(params.history, params.userPrompt),
      }),
      signal: params.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpStatusError(res.status, this.extractErrorBody(res.status, text));
    }
    if (!res.body) throw new Error('Claude returned an empty stream response.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let sawUsage = false;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload) as {
            type?: string;
            delta?: { type?: string; text?: string };
            message?: { usage?: { input_tokens?: number; output_tokens?: number } };
            usage?: { input_tokens?: number; output_tokens?: number };
            error?: { message?: string };
          };
          if (json.error?.message) throw new HttpStatusError(500, json.error.message);
          if (json.type === 'message_start' && json.message?.usage) {
            sawUsage = true;
            inputTokens = json.message.usage.input_tokens ?? inputTokens;
            outputTokens = json.message.usage.output_tokens ?? outputTokens;
          }
          if (json.type === 'message_delta' && json.usage) {
            sawUsage = true;
            outputTokens = json.usage.output_tokens ?? outputTokens;
          }
          if (json.type === 'content_block_delta' && json.delta?.text) {
            params.onChunk(json.delta.text);
          }
        } catch (e) {
          if (e instanceof HttpStatusError) throw e;
        }
      }
    }
    if (sawUsage) {
      params.onUsage?.({
        promptTokens: inputTokens,
        completionTokens: outputTokens,
        totalTokens: inputTokens + outputTokens,
      });
    }
  }

  private async callGeminiGenerateContent(params: {
    apiKey: string;
    model: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    temperature: number;
    maxOutputTokens?: number;
    signal: AbortSignal;
  }): Promise<string> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.buildGeminiRequestBody(params)),
      signal: params.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpStatusError(res.status, this.extractErrorBody(res.status, text));
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text || '').join('');
  }

  private async streamGeminiNative(params: {
    apiKey: string;
    model: string;
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    temperature: number;
    signal: AbortSignal;
    onChunk: (delta: string) => void;
    onUsage?: (usage: TokenUsage) => void;
  }): Promise<void> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(params.apiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.buildGeminiRequestBody(params)),
      signal: params.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpStatusError(res.status, this.extractErrorBody(res.status, text));
    }
    if (!res.body) throw new Error('Gemini returned an empty stream response.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              totalTokenCount?: number;
            };
            error?: { code?: number; message?: string };
          };
          if (json.error?.message) {
            throw new HttpStatusError(json.error.code || 500, json.error.message);
          }
          for (const part of json.candidates?.[0]?.content?.parts ?? []) {
            if (part.text) params.onChunk(part.text);
          }
          if (json.usageMetadata) {
            const pt = json.usageMetadata.promptTokenCount ?? 0;
            const ct = json.usageMetadata.candidatesTokenCount ?? 0;
            params.onUsage?.({
              promptTokens: pt,
              completionTokens: ct,
              totalTokens: json.usageMetadata.totalTokenCount ?? pt + ct,
            });
          }
        } catch (parseErr) {
          if (parseErr instanceof HttpStatusError) throw parseErr;
        }
      }
    }
  }

  private buildGeminiRequestBody(params: {
    systemPrompt: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    userPrompt: string;
    temperature: number;
    maxOutputTokens?: number;
  }) {
    const turns = this.normalizeAlternatingTurns(params.history, params.userPrompt);
    return {
      ...(params.systemPrompt
        ? { systemInstruction: { parts: [{ text: params.systemPrompt }] } }
        : {}),
      contents: turns.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: t.content }],
      })),
      generationConfig: {
        temperature: params.temperature,
        ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
      },
    };
  }

  private extractErrorBody(status: number, rawBody: string): string {
    try {
      const parsed = JSON.parse(rawBody) as {
        error?: { message?: string; status?: string; type?: string };
      };
      if (parsed.error?.message) {
        const tag = parsed.error.status || parsed.error.type;
        return `${parsed.error.message}${tag ? ` (${tag})` : ''}`;
      }
    } catch {
      // fall through
    }
    return rawBody.slice(0, 220) || `HTTP ${status}`;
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
          ? 'Give warm, honest, practical feedback like a supportive mentor: **Score (X/10)**, what worked well, what could sound sharper, a natural **Stronger Human Answer**, and **One Follow-Up Question**.'
          : 'Ask ONE realistic, natural question (mix of conversational, behavioral, or technical as requested). Do not answer it yourself.'
        : buildCategoryFormatPrompt(
            categoryMap[req.topic] ??
              (req.module === 'behavioral' ? 'behavioral' : req.module === 'resume' ? 'hr' : 'technical'),
            ai.responseTone ?? 'human'
          );

    const docContext = req.includeDocuments ? this.documents.buildContextBlock() : '';

    return [
      ai.responseTone === 'human'
        ? 'You are Interview Companion, a helpful, human-sounding assistant for both everyday questions and interview prep.'
        : 'You are Interview Companion, a focused interview preparation coach.',
      `Context if relevant: ${ai.targetRole || 'General'} | Level: ${ai.difficulty}`,
      `Module: ${req.module} | Topic: ${req.topic}`,
      formatBlock,
      this.getStyleInstruction(ai.responseStyle),
      'Sound genuinely human and conversational—no stiff filler openings.',
      docContext
        ? `\nUploaded User Context (only use when relevant; never fabricate facts):\n${docContext}`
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
    provider: string
  ): { code: AIStreamEvent['code']; message: string } {
    const anyErr = err as { status?: number; message?: string };
    const status = anyErr?.status;
    const msg = anyErr?.message || `Unexpected error communicating with ${provider}.`;

    if (
      status === 401 ||
      status === 403 ||
      /incorrect api key|invalid_api_key|api_key_invalid|api key not valid|permission_denied|unauthorized/i.test(
        msg
      )
    ) {
      return {
        code: 'INVALID_KEY',
        message: `${provider} invalid/unauthorized API key (${status || 401}): ${msg}`,
      };
    }
    if (status === 404 || /not_found|is not found|no longer available|deprecated/i.test(msg)) {
      return {
        code: 'UNKNOWN',
        message: `${provider} model not found (404): ${msg}`,
      };
    }
    if (
      status === 402 ||
      status === 429 ||
      /rate limit|quota|resource_exhausted|insufficient_quota|credit/i.test(msg)
    ) {
      return {
        code: 'RATE_LIMIT',
        message: `${provider} rate limit or quota reached (${status || 429}): ${msg}`,
      };
    }
    if (
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      /high demand|overloaded|unavailable|try again later/i.test(msg)
    ) {
      return {
        code: 'NETWORK',
        message: `${provider} is temporarily overloaded (${status || 503}): ${msg}`,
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
        message: `Network error reaching ${provider}. Check your internet connection or Base URL.`,
      };
    }
    return { code: 'UNKNOWN', message: `${provider}: ${msg}` };
  }
}
