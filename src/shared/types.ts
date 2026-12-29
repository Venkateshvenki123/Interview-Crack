export type ThemeMode = 'dark' | 'light';

export type AssistantModule = 'technical' | 'behavioral' | 'resume' | 'practice';

export type TechnicalTopic =
  | 'programming'
  | 'dsa'
  | 'system-design'
  | 'sql-databases'
  | 'debugging';

export type BehavioralTopic =
  | 'star-method'
  | 'leadership'
  | 'conflict-resolution'
  | 'project-explanation';

export type ResumeTopic =
  | 'resume-questions'
  | 'project-summaries'
  | 'skill-explanations'
  | 'experience-practice';

export type SubTopic = TechnicalTopic | BehavioralTopic | ResumeTopic | 'general';

export type WindowPositionPreset =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export type DifficultyLevel = 'junior' | 'mid' | 'senior' | 'staff';

export type ResponseStyle = 'concise' | 'balanced' | 'detailed';

export type ResponseTone = 'human' | 'structured';

export type AIProvider = 'auto' | 'custom' | 'gemini' | 'openai';

export type ProviderProtocol = 'openai-compatible' | 'anthropic' | 'gemini';

export interface CustomAIProvider {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  model: string;
  enabled: boolean;
}

export interface CustomKeyHint {
  hasKey: boolean;
  hint: string;
}

export type STTEngine = 'whisper' | 'web-speech';

export type SpeechLanguage = 'en-IN' | 'en-US' | 'en-GB' | 'en';

export type QuestionCategory =
  | 'technical'
  | 'coding'
  | 'behavioral'
  | 'hr'
  | 'system-design'
  | 'follow-up'
  | 'general';

export type VoicePipelineState =
  | 'disconnected'
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'waiting-complete'
  | 'answering'
  | 'error';

export interface WindowPreferences {
  opacity: number; // 20..100
  theme: ThemeMode;
  alwaysOnTop: boolean;
  contentProtection: boolean;
  notesContentProtection: boolean;
  compactMode: boolean;
  bounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  notesBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface AIConfig {
  provider: AIProvider;
  model: string;
  geminiModel: string;
  baseUrl: string;
  temperature: number;
  responseStyle: ResponseStyle; // concise=short, balanced=medium, detailed=detailed
  responseTone: ResponseTone; // human=natural conversational, structured=formal interview templates
  targetRole: string;
  difficulty: DifficultyLevel;
  autoFallbackOn429: boolean;
  customProviders: CustomAIProvider[];
}

export interface VoiceConfig {
  engine: STTEngine;
  language: SpeechLanguage;
  microphoneId: string; // 'default' or deviceId
  whisperModel: string;
  sttBaseUrl: string; // empty = reuse ai.baseUrl
  customVocabulary: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  vadThreshold: number; // 0.008..0.08
  silencePauseMs: number; // 400..2500
  incompleteWaitMs: number; // 600..4000
  autoAnswerQuestions: boolean;
  includeDocumentsInVoice: boolean;
  autoSpeakResponse: boolean;
  saveTranscriptsLocally: boolean;
  participantDisclosureAcknowledged: boolean;
}

export interface AppPreferences {
  window: WindowPreferences;
  ai: AIConfig;
  voice: VoiceConfig;
  onboardingDismissed: boolean;
}

export interface SecurityStatus {
  platform: 'win32' | 'darwin' | 'linux' | string;
  osVersion: string;
  osRelease: string;
  contentProtectionSupported: boolean;
  contentProtectionActive: boolean;
  notesProtectionActive: boolean;
  captureExclusionMechanism: string;
  limitationNote: string;
  safeStorageAvailable: boolean;
  encryptionBackend: string;
  hasApiKey: boolean;
  apiKeyHint: string;
  hasGeminiKey: boolean;
  geminiKeyHint: string;
  customKeyHints: Record<string, CustomKeyHint>;
  shortcutsStatus: ShortcutStatus[];
}

export interface ShortcutStatus {
  id: string;
  accelerator: string;
  displayKeys: string;
  label: string;
  registered: boolean;
}

export interface UploadedDocument {
  id: string;
  name: string;
  category: 'resume' | 'prep';
  mimeType: string;
  sizeBytes: number;
  wordCount: number;
  charCount: number;
  addedAt: string;
  content: string;
  truncated?: boolean;
}

export interface DocumentSummary {
  id: string;
  name: string;
  category: 'resume' | 'prep';
  mimeType: string;
  sizeBytes: number;
  wordCount: number;
  charCount: number;
  addedAt: string;
  truncated?: boolean;
}

export interface PrivateNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
  pinned?: boolean;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimated?: boolean;
}

export interface ProviderModelUsage {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requests: number;
}

export interface AIUsageSummary {
  lastProvider?: string;
  lastModel?: string;
  lastUsage?: TokenUsage;
  sessionPromptTokens: number;
  sessionCompletionTokens: number;
  sessionTotalTokens: number;
  sessionRequests: number;
  byProviderModel: Record<string, ProviderModelUsage>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  module: AssistantModule;
  topic: SubTopic;
  createdAt: string;
  isTemplate?: boolean;
  error?: boolean;
  provider?: string;
  model?: string;
  usage?: TokenUsage;
}

export interface AIAskRequest {
  requestId: string;
  module: AssistantModule;
  topic: SubTopic;
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  includeDocuments: boolean;
  practiceAction?: 'next-question' | 'evaluate-answer' | 'follow-up';
  practiceQuestion?: string;
}

export interface AIStreamEvent {
  requestId: string;
  type: 'meta' | 'chunk' | 'done' | 'error';
  content?: string;
  error?: string;
  provider?: string;
  model?: string;
  usage?: TokenUsage;
  code?:
    | 'MISSING_KEY'
    | 'INVALID_KEY'
    | 'RATE_LIMIT'
    | 'NETWORK'
    | 'CONTEXT_LIMIT'
    | 'ABORTED'
    | 'UNKNOWN';
}

export interface QuestionAnalysis {
  isQuestion: boolean;
  category: QuestionCategory;
  confidence: number; // 0..1
  isIncomplete: boolean;
  isFollowUp: boolean;
  isDuplicate: boolean;
  reason: string;
  normalizedText: string;
}

export interface TranscriptEntry {
  id: string;
  text: string;
  timestamp: string;
  source: STTEngine;
  language: string;
  confidence?: number; // 0..1 when available
  latencyMs?: number;
  sttProvider?: string;
  isFinal: boolean;
  analysis?: QuestionAnalysis;
  answered?: boolean;
}

export interface ConversationTurn {
  id: string;
  question: string;
  category: QuestionCategory;
  answer: string;
  timestamp: string;
  isFollowUp?: boolean;
  provider?: string;
  model?: string;
  usage?: TokenUsage;
}

export interface VoiceSessionInfo {
  wsUrl: string;
  token: string;
  port: number;
}

export type VoiceClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'audio-segment'; audioBase64: string; mimeType: string; language?: string }
  | { type: 'transcript-text'; text: string; isFinal: boolean; confidence?: number; source: STTEngine; language?: string }
  | { type: 'ask-manual'; transcriptId?: string; text: string; category?: QuestionCategory }
  | { type: 'cancel-ai' }
  | { type: 'clear-context' }
  | { type: 'clear-transcripts' }
  | { type: 'set-listening'; active: boolean };

export type VoiceServerMessage =
  | { type: 'auth-ok' }
  | { type: 'auth-error'; error: string }
  | { type: 'state'; state: VoicePipelineState; detail?: string }
  | { type: 'transcript'; entry: TranscriptEntry }
  | { type: 'question-detected'; entryId: string; question: string; category: QuestionCategory; isFollowUp: boolean }
  | { type: 'ai-start'; requestId: string; question: string; category: QuestionCategory; isFollowUp: boolean }
  | { type: 'ai-meta'; requestId: string; provider: string; model: string }
  | { type: 'ai-chunk'; requestId: string; content: string }
  | { type: 'ai-done'; requestId: string; turn: ConversationTurn; provider?: string; model?: string; usage?: TokenUsage }
  | { type: 'ai-error'; requestId?: string; error: string; code?: string }
  | { type: 'usage-updated'; usage: AIUsageSummary }
  | { type: 'context-updated'; turns: ConversationTurn[] }
  | { type: 'transcripts-cleared' }
  | { type: 'notice'; message: string };

export interface ConnectionTestResult {
  ok: boolean;
  provider?: string;
  model: string;
  latencyMs?: number;
  error?: string;
}

export interface MicPermissionResult {
  granted: boolean;
  status: string;
  message?: string;
}

export interface IPCResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}
