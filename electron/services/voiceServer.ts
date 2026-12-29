import crypto from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ConversationTurn,
  QuestionCategory,
  TranscriptEntry,
  VoiceClientMessage,
  VoicePipelineState,
  VoiceServerMessage,
  VoiceSessionInfo,
} from '../../src/shared/types';
import type { OpenAIService } from './openaiService';
import { QuestionDetector } from './questionDetector';
import type { StorageService } from './storageService';
import type { WhisperService } from './whisperService';

interface PendingIncomplete {
  text: string;
  entryId: string;
  timer: NodeJS.Timeout;
  source: 'whisper' | 'web-speech';
  language: string;
  confidence?: number;
}

export class VoiceServer {
  private wss: WebSocketServer | null = null;
  private readonly token: string = crypto.randomBytes(24).toString('hex');
  private port = 0;
  private readonly storage: StorageService;
  private readonly whisper: WhisperService;
  private readonly openai: OpenAIService;
  private readonly detector = new QuestionDetector();

  private transcripts: TranscriptEntry[] = [];
  private turns: ConversationTurn[] = [];
  private pendingIncomplete: PendingIncomplete | null = null;
  private activeAIRequestId: string | null = null;
  private isTranscribing = false;
  private listeningActive = false;

  constructor(options: {
    storage: StorageService;
    whisper: WhisperService;
    openai: OpenAIService;
  }) {
    this.storage = options.storage;
    this.whisper = options.whisper;
    this.openai = options.openai;
    if (this.storage.getPreferences().voice.saveTranscriptsLocally) {
      this.transcripts = this.storage.getTranscripts();
    }
  }

  public async start(): Promise<VoiceSessionInfo> {
    if (this.wss) {
      return this.getSessionInfo();
    }

    await new Promise<void>((resolve, reject) => {
      const server = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 12 * 1024 * 1024 });
      server.once('listening', () => {
        const addr = server.address();
        this.port = typeof addr === 'object' && addr ? addr.port : 0;
        this.wss = server;
        resolve();
      });
      server.once('error', reject);
      server.on('connection', (socket) => this.handleConnection(socket));
    });

    return this.getSessionInfo();
  }

  public getSessionInfo(): VoiceSessionInfo {
    return {
      wsUrl: `ws://127.0.0.1:${this.port}`,
      token: this.token,
      port: this.port,
    };
  }

  public getTranscripts(): TranscriptEntry[] {
    return this.transcripts;
  }

  public clearTranscripts(): void {
    this.cancelPendingIncomplete();
    this.transcripts = [];
    this.detector.reset();
    this.storage.clearTranscripts();
    this.broadcast({ type: 'transcripts-cleared' });
  }

  public clearContext(): void {
    this.cancelPendingIncomplete();
    this.turns = [];
    this.detector.reset();
    this.broadcast({ type: 'context-updated', turns: [] });
  }

  public stop(): void {
    this.cancelPendingIncomplete();
    if (this.activeAIRequestId) {
      this.openai.abort(this.activeAIRequestId);
      this.activeAIRequestId = null;
    }
    this.wss?.close();
    this.wss = null;
  }

  private handleConnection(socket: WebSocket): void {
    let authed = false;
    const authTimeout = setTimeout(() => {
      if (!authed) socket.close(4001, 'Auth timeout');
    }, 5000);

    socket.on('message', (data) => {
      let msg: VoiceClientMessage;
      try {
        msg = JSON.parse(data.toString('utf8')) as VoiceClientMessage;
      } catch {
        return;
      }

      if (!authed) {
        if (msg.type === 'auth' && msg.token === this.token) {
          authed = true;
          clearTimeout(authTimeout);
          this.send(socket, { type: 'auth-ok' });
          this.send(socket, { type: 'context-updated', turns: this.turns });
          this.send(socket, { type: 'usage-updated', usage: this.openai.getUsageSummary() });
          this.send(socket, {
            type: 'state',
            state: this.computeState(),
          });
        } else {
          this.send(socket, { type: 'auth-error', error: 'Invalid session token.' });
          socket.close(4003, 'Unauthorized');
        }
        return;
      }

      void this.handleClientMessage(msg);
    });

    socket.on('close', () => {
      clearTimeout(authTimeout);
    });
  }

  private async handleClientMessage(msg: VoiceClientMessage): Promise<void> {
    switch (msg.type) {
      case 'set-listening':
        this.listeningActive = msg.active;
        if (!msg.active) {
          this.cancelPendingIncomplete();
        }
        this.broadcastState(this.computeState());
        break;

      case 'audio-segment':
        await this.processAudioSegment(msg.audioBase64, msg.mimeType, msg.language);
        break;

      case 'transcript-text':
        this.processTranscriptText(
          msg.text,
          msg.isFinal,
          msg.source,
          msg.language || this.storage.getPreferences().voice.language,
          msg.confidence
        );
        break;

      case 'ask-manual':
        if (msg.text.trim()) {
          const analysis = this.detector.analyze(msg.text, this.turns.length > 0);
          const category = msg.category || analysis.category;
          this.detector.recordAccepted(msg.text);
          this.markTranscriptAnswered(msg.transcriptId);
          void this.triggerAIAnswer(msg.text.trim(), category, analysis.isFollowUp);
        }
        break;

      case 'cancel-ai':
        if (this.activeAIRequestId) {
          this.openai.abort(this.activeAIRequestId);
          this.activeAIRequestId = null;
          this.broadcastState(this.computeState());
        }
        break;

      case 'clear-context':
        this.clearContext();
        break;

      case 'clear-transcripts':
        this.clearTranscripts();
        break;
    }
  }

  private async processAudioSegment(
    audioBase64: string,
    mimeType: string,
    language?: string
  ): Promise<void> {
    if (!audioBase64) return;
    const buffer = Buffer.from(audioBase64, 'base64');
    // Skip tiny/silent blobs (< 900 B)
    if (buffer.length < 900) return;

    this.isTranscribing = true;
    this.broadcastState('transcribing', 'Transcribing speech…');

    let lastSpeedDetail: string | undefined;
    try {
      const result = await this.whisper.transcribeBuffer(buffer, mimeType, language);
      if (result.text) {
        const providerLabel = result.provider || 'stt';
        lastSpeedDetail = `Last STT: ${result.latencyMs}ms (${providerLabel})`;
        this.processTranscriptText(
          result.text,
          true,
          'whisper',
          result.language,
          result.confidence,
          result.latencyMs,
          result.provider
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Speech transcription failed.';
      this.broadcast({ type: 'ai-error', error: message, code: 'STT_ERROR' });
    } finally {
      this.isTranscribing = false;
      const nextState = this.computeState();
      this.broadcastState(nextState, nextState === 'listening' ? lastSpeedDetail : undefined);
    }
  }

  private processTranscriptText(
    rawText: string,
    isFinal: boolean,
    source: 'whisper' | 'web-speech',
    language: string,
    confidence?: number,
    latencyMs?: number,
    sttProvider?: string
  ): void {
    const cleaned = rawText.trim();
    if (!cleaned) return;

    if (!isFinal) {
      // Emit interim entry directly without running dedup/LLM
      const interimEntry: TranscriptEntry = {
        id: 'interim-live',
        text: cleaned,
        timestamp: new Date().toISOString(),
        source,
        language,
        confidence,
        isFinal: false,
      };
      this.broadcast({ type: 'transcript', entry: interimEntry });
      return;
    }

    const voicePrefs = this.storage.getPreferences().voice;

    // Combine with pending incomplete fragment if the speaker paused mid-question
    let combinedText = cleaned;
    if (this.pendingIncomplete) {
      combinedText = `${this.pendingIncomplete.text} ${cleaned}`.replace(/\s+/g, ' ').trim();
      clearTimeout(this.pendingIncomplete.timer);
      this.pendingIncomplete = null;
    }

    const analysis = this.detector.analyze(combinedText, this.turns.length > 0);
    const entry: TranscriptEntry = {
      id: crypto.randomUUID(),
      text: combinedText,
      timestamp: new Date().toISOString(),
      source,
      language,
      confidence,
      latencyMs,
      sttProvider,
      isFinal: true,
      analysis,
      answered: false,
    };

    this.pushTranscript(entry);
    this.broadcast({ type: 'transcript', entry });

    if (!voicePrefs.autoAnswerQuestions) return;

    if (analysis.isQuestion && analysis.isIncomplete) {
      this.broadcastState('waiting-complete', 'Incomplete question — waiting for more speech…');
      const timer = setTimeout(() => {
        const pending = this.pendingIncomplete;
        this.pendingIncomplete = null;
        if (!pending) return;
        const retry = this.detector.analyze(pending.text, this.turns.length > 0);
        if (retry.isQuestion && !retry.isDuplicate) {
          this.markTranscriptAnswered(pending.entryId);
          this.broadcast({
            type: 'question-detected',
            entryId: pending.entryId,
            question: pending.text,
            category: retry.category,
            isFollowUp: retry.isFollowUp,
          });
          void this.triggerAIAnswer(pending.text, retry.category, retry.isFollowUp);
        } else {
          this.broadcastState(this.computeState());
        }
      }, voicePrefs.incompleteWaitMs);

      this.pendingIncomplete = {
        text: combinedText,
        entryId: entry.id,
        timer,
        source,
        language,
        confidence,
      };
      return;
    }

    if (analysis.isQuestion && analysis.isDuplicate) {
      this.broadcast({
        type: 'notice',
        message: 'Skipped duplicate question to avoid repeated answers.',
      });
      return;
    }

    if (analysis.isQuestion) {
      this.markTranscriptAnswered(entry.id);
      this.broadcast({
        type: 'question-detected',
        entryId: entry.id,
        question: combinedText,
        category: analysis.category,
        isFollowUp: analysis.isFollowUp,
      });
      void this.triggerAIAnswer(combinedText, analysis.category, analysis.isFollowUp);
    }
  }

  private async triggerAIAnswer(
    question: string,
    category: QuestionCategory,
    isFollowUp: boolean
  ): Promise<void> {
    // Interrupt prior in-flight generation so the newest question wins immediately
    if (this.activeAIRequestId) {
      this.openai.abort(this.activeAIRequestId);
      this.activeAIRequestId = null;
    }

    const requestId = crypto.randomUUID();
    this.activeAIRequestId = requestId;
    this.broadcastState('answering', `Generating ${category} answer…`);
    this.broadcast({ type: 'ai-start', requestId, question, category, isFollowUp });

    const includeDocs = this.storage.getPreferences().voice.includeDocumentsInVoice;

    await this.openai.streamVoiceQuestion({
      requestId,
      question,
      category,
      isFollowUp,
      recentTurns: this.turns,
      includeDocuments: includeDocs,
      onMeta: (provider, model) => {
        if (this.activeAIRequestId === requestId) {
          this.broadcast({ type: 'ai-meta', requestId, provider, model });
        }
      },
      onChunk: (content) => {
        if (this.activeAIRequestId === requestId) {
          this.broadcast({ type: 'ai-chunk', requestId, content });
        }
      },
      onDone: (fullAnswer, meta) => {
        if (this.activeAIRequestId !== requestId) return;
        this.activeAIRequestId = null;
        const turn: ConversationTurn = {
          id: requestId,
          question,
          category,
          answer: fullAnswer,
          timestamp: new Date().toISOString(),
          isFollowUp,
          provider: meta.provider,
          model: meta.model,
          usage: meta.usage,
        };
        this.turns = [...this.turns, turn].slice(-12);
        this.broadcast({
          type: 'ai-done',
          requestId,
          turn,
          provider: meta.provider,
          model: meta.model,
          usage: meta.usage,
        });
        this.broadcast({ type: 'usage-updated', usage: this.openai.getUsageSummary() });
        this.broadcast({ type: 'context-updated', turns: this.turns });
        this.broadcastState(this.computeState());
      },
      onError: (code, error) => {
        if (this.activeAIRequestId === requestId) {
          this.activeAIRequestId = null;
        }
        if (code !== 'ABORTED') {
          this.broadcast({ type: 'ai-error', requestId, error, code });
        }
        this.broadcastState(this.computeState());
      },
      onNotice: (message) => {
        this.broadcast({ type: 'notice', message });
      },
    });
  }

  private pushTranscript(entry: TranscriptEntry): void {
    this.transcripts = [...this.transcripts, entry].slice(-200);
    if (this.storage.getPreferences().voice.saveTranscriptsLocally) {
      this.storage.saveTranscripts(this.transcripts);
    }
  }

  private markTranscriptAnswered(id?: string): void {
    if (!id) return;
    this.transcripts = this.transcripts.map((e) => (e.id === id ? { ...e, answered: true } : e));
    if (this.storage.getPreferences().voice.saveTranscriptsLocally) {
      this.storage.saveTranscripts(this.transcripts);
    }
  }

  private cancelPendingIncomplete(): void {
    if (this.pendingIncomplete) {
      clearTimeout(this.pendingIncomplete.timer);
      this.pendingIncomplete = null;
    }
  }

  private computeState(): VoicePipelineState {
    if (this.activeAIRequestId) return 'answering';
    if (this.pendingIncomplete) return 'waiting-complete';
    if (this.isTranscribing) return 'transcribing';
    if (this.listeningActive) return 'listening';
    return 'idle';
  }

  private broadcastState(state: VoicePipelineState, detail?: string): void {
    this.broadcast({ type: 'state', state, detail });
  }

  private send(socket: WebSocket, msg: VoiceServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: VoiceServerMessage): void {
    if (!this.wss) return;
    const payload = JSON.stringify(msg);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }
}
