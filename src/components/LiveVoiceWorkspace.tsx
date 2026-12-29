import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QUESTION_CATEGORY_LABELS, SPEECH_LANGUAGES } from '@shared/constants';
import type {
  AIConfig,
  AIUsageSummary,
  ConversationTurn,
  ResponseTone,
  SpeechLanguage,
  TranscriptEntry,
  VoiceConfig,
  VoicePipelineState,
} from '@shared/types';
import type { ActiveAIResponse } from '../hooks/useVoiceAssistant';
import { MarkdownLite } from './MarkdownLite';

interface LiveVoiceWorkspaceProps {
  voiceConfig: VoiceConfig;
  responseTone: ResponseTone;
  hasApiKey: boolean;
  documentCount: number;
  wsConnected: boolean;
  pipelineState: VoicePipelineState;
  stateDetail: string;
  isListening: boolean;
  isSpeechDetected?: boolean;
  audioLevel: number;
  transcripts: TranscriptEntry[];
  interimText: string;
  activeResponse: ActiveAIResponse | null;
  turns: ConversationTurn[];
  usageSummary?: AIUsageSummary | null;
  voiceError: string | null;
  isSpeakingTTS: boolean;
  onToggleListening: () => void;
  onUpdateVoiceConfig: (patch: Partial<VoiceConfig>) => Promise<void>;
  onUpdateTone: (tone: AIConfig['responseTone']) => Promise<void>;
  onAskManual: (text: string, transcriptId?: string) => void;
  onCancelAI: () => void;
  onClearTranscripts: () => void;
  onClearContext: () => void;
  onResetUsage?: () => void;
  onSpeak: (text: string) => void;
  onStopTTS: () => void;
  onOpenSettings: () => void;
}

const STATE_META: Record<VoicePipelineState, { label: string; color: string }> = {
  disconnected: { label: 'Connecting…', color: 'text-slate-400' },
  idle: { label: 'Idle', color: 'text-slate-400' },
  listening: { label: 'Listening', color: 'text-emerald-500 dark:text-emerald-300' },
  transcribing: { label: 'Transcribing…', color: 'text-sky-500 dark:text-sky-300' },
  'waiting-complete': { label: 'Waiting for full question…', color: 'text-amber-500 dark:text-amber-300' },
  answering: { label: 'Streaming answer…', color: 'text-indigo-500 dark:text-indigo-300' },
  error: { label: 'Error', color: 'text-rose-500' },
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

export const LiveVoiceWorkspace: React.FC<LiveVoiceWorkspaceProps> = ({
  voiceConfig,
  responseTone,
  hasApiKey,
  documentCount,
  wsConnected,
  pipelineState,
  stateDetail,
  isListening,
  isSpeechDetected = false,
  audioLevel,
  transcripts,
  interimText,
  activeResponse,
  turns,
  usageSummary,
  voiceError,
  isSpeakingTTS,
  onToggleListening,
  onUpdateVoiceConfig,
  onUpdateTone,
  onAskManual,
  onCancelAI,
  onClearTranscripts,
  onClearContext,
  onResetUsage,
  onSpeak,
  onStopTTS,
  onOpenSettings,
}) => {
  const [showContext, setShowContext] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts, interimText]);

  const handleCopyAnswer = async () => {
    if (!activeResponse?.answer) return;
    try {
      await navigator.clipboard.writeText(activeResponse.answer);
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 1400);
    } catch {
      // ignore
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    onAskManual(trimmed);
    setManualInput('');
  };

  const meta = STATE_META[pipelineState] ?? STATE_META.idle;
  const sttBaseIsLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(
    voiceConfig.sttBaseUrl || ''
  );

  return (
    <div className="flex flex-col h-full min-h-0 p-2.5 gap-2">
      {/* Live Mic Control Header */}
      <div className="rounded-xl p-2.5 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              disabled={!wsConnected}
              onClick={onToggleListening}
              title="Start / Stop microphone listening (Ctrl/Cmd+Shift+L)"
              className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all shrink-0 shadow-sm ${
                isListening
                  ? 'bg-rose-500 hover:bg-rose-600 text-white ring-4 ring-rose-500/25'
                  : 'bg-indigo-500 hover:bg-indigo-600 text-white'
              } disabled:opacity-40`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[11.5px] font-semibold ${
                    isSpeechDetected && pipelineState === 'listening'
                      ? 'text-emerald-500 dark:text-emerald-300 animate-pulse'
                      : meta.color
                  }`}
                >
                  {isSpeechDetected && pipelineState === 'listening' ? 'Hearing speech…' : meta.label}
                </span>
                {documentCount > 0 && voiceConfig.includeDocumentsInVoice && (
                  <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-200 font-medium">
                    +{documentCount} doc
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {stateDetail ||
                  (isListening
                    ? `Capturing microphone (${voiceConfig.engine === 'whisper' ? 'Whisper' : 'Web Speech'})`
                    : 'Click mic to begin transparent speech listening')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const cur = voiceConfig.silencePauseMs;
                const next = cur <= 500 ? 650 : cur <= 800 ? 1200 : 450;
                void onUpdateVoiceConfig({
                  silencePauseMs: next,
                  incompleteWaitMs: next <= 500 ? 850 : next <= 800 ? 1100 : 1800,
                });
              }}
              title="Click to cycle voice pause speed: Turbo (450ms) / Fast (650ms) / Relaxed (1200ms)"
              className="px-1.5 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-[9.5px] font-mono text-sky-700 dark:text-sky-200 shrink-0 transition-colors"
            >
              ⚡{voiceConfig.silencePauseMs}ms
            </button>
            <button
              type="button"
              onClick={() => void onUpdateTone(responseTone === 'human' ? 'structured' : 'human')}
              title="Toggle between natural humanized answers and structured interview templates"
              className={`px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors ${
                responseTone === 'human'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-200'
                  : 'bg-indigo-500/15 border-indigo-400/35 text-indigo-700 dark:text-indigo-200'
              }`}
            >
              {responseTone === 'human' ? 'Human' : 'Structured'}
            </button>
            <select
              aria-label="Speech language"
              value={voiceConfig.language}
              onChange={(e) =>
                void onUpdateVoiceConfig({ language: e.target.value as SpeechLanguage })
              }
              className="px-2 py-1 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-[10.5px] text-slate-800 dark:text-slate-100 shrink-0"
            >
              {SPEECH_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.id}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Audio level bar */}
        <div className="h-1.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-75 ${
              audioLevel > 0.25 ? 'bg-emerald-400' : 'bg-indigo-400'
            }`}
            style={{ width: `${isListening ? Math.max(3, Math.round(audioLevel * 100)) : 0}%` }}
          />
        </div>
      </div>

      {/* Transparency / API notices */}
      {!hasApiKey && !sttBaseIsLocal && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <span>Add a Gemini or OpenAI API key for live STT &amp; AI answers.</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 font-medium"
          >
            Configure
          </button>
        </div>
      )}

      {voiceError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] text-rose-700 dark:text-rose-200 shrink-0">
          {voiceError}
        </div>
      )}

      {/* A. Live Transcript Panel */}
      <section className="flex flex-col min-h-[115px] max-h-[34%] rounded-xl bg-white/45 dark:bg-white/[0.035] border border-slate-900/10 dark:border-white/10 overflow-hidden shrink-0">
        <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-900/5 dark:border-white/5 shrink-0">
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Live Transcript ({transcripts.length})
          </span>
          <div className="flex items-center gap-1">
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={onClearTranscripts}
                title="Delete transcripts"
                className="p-0.5 rounded text-slate-400 hover:text-rose-500 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll p-2 space-y-1.5">
          {transcripts.length === 0 && !interimText && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 py-3 text-center">
              Recognized speech will appear here. Detected questions are highlighted automatically.
            </div>
          )}

          {transcripts.map((entry) => {
            const isQ = Boolean(entry.analysis?.isQuestion);
            const isDup = Boolean(entry.analysis?.isDuplicate);
            const isInc = Boolean(entry.analysis?.isIncomplete);
            return (
              <div
                key={entry.id}
                className={`rounded-lg px-2 py-1.5 text-[11px] border transition-colors ${
                  isQ && !isDup
                    ? 'bg-indigo-500/12 dark:bg-indigo-500/15 border-indigo-400/35'
                    : 'bg-white/40 dark:bg-white/[0.03] border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-0.5">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[9.5px] font-mono text-slate-400">
                      {formatTime(entry.timestamp)}
                    </span>
                    {isQ && entry.analysis && (
                      <span className="px-1.5 py-0.2 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[9px] font-semibold">
                        {entry.analysis.isFollowUp
                          ? 'Follow-up'
                          : QUESTION_CATEGORY_LABELS[entry.analysis.category]}
                      </span>
                    )}
                    {isInc && (
                      <span className="px-1.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px]">
                        Incomplete
                      </span>
                    )}
                    {isDup && (
                      <span className="px-1.5 rounded-full bg-slate-500/20 text-slate-500 text-[9px]">
                        Duplicate skipped
                      </span>
                    )}
                    {typeof entry.confidence === 'number' && (
                      <span className="text-[9px] font-mono text-slate-400">
                        {Math.round(entry.confidence * 100)}%
                      </span>
                    )}
                    {typeof entry.latencyMs === 'number' && (
                      <span
                        title={entry.sttProvider ? `Transcribed via ${entry.sttProvider}` : 'Transcription latency'}
                        className="text-[9px] font-mono text-sky-600 dark:text-sky-300"
                      >
                        {entry.latencyMs}ms
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onAskManual(entry.text, entry.id)}
                    title="Send this utterance to AI"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/15 shrink-0"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Ask
                  </button>
                </div>
                <p className="text-slate-800 dark:text-slate-100 leading-snug select-text-safe">
                  {entry.text}
                </p>
              </div>
            );
          })}

          {interimText && (
            <div className="px-2 py-1 text-[11px] italic text-slate-500 dark:text-slate-400 animate-fade-in">
              {interimText}…
            </div>
          )}
          <div ref={transcriptEndRef} />
        </div>
      </section>

      {/* B. AI Response Panel */}
      <section className="flex-1 min-h-0 flex flex-col rounded-xl bg-white/55 dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-900/5 dark:border-white/5 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200 truncate">
              AI Response
            </span>
            {activeResponse && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 text-[9px] font-semibold shrink-0">
                {activeResponse.isFollowUp
                  ? 'Follow-up'
                  : QUESTION_CATEGORY_LABELS[activeResponse.category]}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeResponse?.streaming && (
              <button
                type="button"
                onClick={onCancelAI}
                title="Interrupt generation"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[10px] font-medium hover:bg-rose-500/25"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                Stop
              </button>
            )}
            {activeResponse?.answer && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    isSpeakingTTS ? onStopTTS() : onSpeak(activeResponse.answer)
                  }
                  title={isSpeakingTTS ? 'Stop reading aloud' : 'Read answer aloud (TTS)'}
                  className="p-1 rounded text-slate-500 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10"
                >
                  {isSpeakingTTS ? (
                    <VolumeX className="w-3.5 h-3.5 text-indigo-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyAnswer()}
                  title="Copy answer"
                  className="p-1 rounded text-slate-500 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10"
                >
                  {copiedAnswer ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll p-2.5 space-y-2">
          {!activeResponse ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400 px-3 gap-1">
              <p className="text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                Ask anything — normal or technical
              </p>
              <p className="text-[10.5px] leading-relaxed">
                Speak or type any normal everyday question, HR prompt, behavioral story, or
                technical question. Toggle <strong>Human</strong> / <strong>Structured</strong> above anytime.
              </p>
            </div>
          ) : (
            <div className="space-y-2 animate-fade-in">
              <div className="rounded-lg px-2.5 py-1.5 bg-indigo-500/10 border border-indigo-400/25 text-[11px] font-medium text-indigo-900 dark:text-indigo-100 select-text-safe">
                {activeResponse.question}
              </div>
              {activeResponse.error ? (
                <div className="text-[11px] text-rose-600 dark:text-rose-300">
                  {activeResponse.error}
                </div>
              ) : activeResponse.answer ? (
                <MarkdownLite content={activeResponse.answer} />
              ) : (
                <span className="text-[11px] text-slate-400 animate-pulse-soft">
                  Generating answer…
                </span>
              )}
            </div>
          )}
        </div>

        {/* Active Model & Token Usage Bar */}
        {(activeResponse?.model || (usageSummary && usageSummary.sessionRequests > 0)) && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-t border-slate-900/5 dark:border-white/5 bg-slate-900/[0.025] dark:bg-white/[0.025] text-[9.5px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              {activeResponse?.model && (
                <span
                  title="Active AI provider and model"
                  className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold truncate max-w-[175px]"
                >
                  {activeResponse.provider ? `${activeResponse.provider} · ` : ''}
                  {activeResponse.model}
                </span>
              )}
              {activeResponse?.usage && (
                <span
                  title={
                    activeResponse.usage.estimated
                      ? 'Estimated token usage (provider did not return exact counts)'
                      : 'Exact token usage reported by provider'
                  }
                  className="text-emerald-700 dark:text-emerald-300 shrink-0"
                >
                  {activeResponse.usage.estimated ? '~' : ''}
                  {activeResponse.usage.promptTokens}↑ {activeResponse.usage.completionTokens}↓ (
                  {activeResponse.usage.totalTokens} tok)
                </span>
              )}
            </div>

            {usageSummary && usageSummary.sessionRequests > 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <span title="Total tokens used this session">
                  {usageSummary.sessionTotalTokens.toLocaleString()} tok · {usageSummary.sessionRequests} req
                </span>
                {onResetUsage && (
                  <button
                    type="button"
                    onClick={onResetUsage}
                    title="Reset session token counter"
                    className="text-rose-500 hover:underline px-0.5"
                  >
                    reset
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick manual question input */}
        <form
          onSubmit={handleManualSubmit}
          className="flex items-center gap-1.5 p-2 border-t border-slate-900/5 dark:border-white/5 shrink-0"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Ask any normal, HR, or technical question…"
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/55 border border-slate-900/15 dark:border-white/15 text-[11.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 select-text-safe"
          />
          <button
            type="submit"
            disabled={!manualInput.trim()}
            className="p-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </section>

      {/* C. Conversation Context Drawer */}
      <section className="rounded-xl bg-white/45 dark:bg-white/[0.035] border border-slate-900/10 dark:border-white/10 shrink-0 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowContext((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-[10.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5"
        >
          <span className="inline-flex items-center gap-1.5">
            <History className="w-3 h-3 text-indigo-400" />
            Conversation Context ({turns.length} turn{turns.length === 1 ? '' : 's'})
          </span>
          <span className="inline-flex items-center gap-1.5">
            {turns.length > 0 && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onClearContext();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.stopPropagation();
                    onClearContext();
                  }
                }}
                className="text-[10px] text-rose-500 hover:underline px-1"
              >
                Clear
              </span>
            )}
            {showContext ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </span>
        </button>

        {showContext && (
          <div className="max-h-32 overflow-y-auto slim-scroll px-2.5 pb-2 space-y-1 border-t border-slate-900/5 dark:border-white/5 pt-1.5">
            {turns.length === 0 ? (
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                No conversation turns yet. Recent Q&amp;A pairs appear here to answer follow-ups.
              </p>
            ) : (
              turns.map((turn) => (
                <div
                  key={turn.id}
                  className="text-[10.5px] px-2 py-1 rounded bg-slate-900/5 dark:bg-white/[0.04]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {QUESTION_CATEGORY_LABELS[turn.category]}: {turn.question}
                    </div>
                    {(turn.model || turn.usage) && (
                      <span className="text-[9px] font-mono text-slate-400 shrink-0">
                        {turn.model ? `${turn.model} · ` : ''}
                        {turn.usage ? `${turn.usage.estimated ? '~' : ''}${turn.usage.totalTokens}t` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
};
