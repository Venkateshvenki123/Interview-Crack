import React, { useState } from 'react';
import { Award, Play, RefreshCw, Send, Square } from 'lucide-react';
import type { AIConfig } from '@shared/types';
import { MarkdownLite } from './MarkdownLite';

interface PracticeWorkspaceProps {
  aiConfig: AIConfig;
  hasApiKey: boolean;
  documentCount: number;
  currentQuestion: string;
  feedback: string;
  error: string | null;
  isStreaming: boolean;
  streamingKind: 'question' | 'feedback' | null;
  roundCount: number;
  onGenerateQuestion: (focus: 'technical' | 'behavioral' | 'resume' | 'mixed') => void;
  onEvaluateAnswer: (answer: string) => void;
  onAbort: () => void;
  onOpenSettings: () => void;
}

export const PracticeWorkspace: React.FC<PracticeWorkspaceProps> = ({
  aiConfig,
  hasApiKey,
  documentCount,
  currentQuestion,
  feedback,
  error,
  isStreaming,
  streamingKind,
  roundCount,
  onGenerateQuestion,
  onEvaluateAnswer,
  onAbort,
  onOpenSettings,
}) => {
  const [focus, setFocus] = useState<'technical' | 'behavioral' | 'resume' | 'mixed'>('mixed');
  const [answer, setAnswer] = useState('');

  const handleEvaluate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || !currentQuestion || isStreaming) return;
    onEvaluateAnswer(answer.trim());
  };

  return (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto slim-scroll p-3 space-y-3">
      <div className="rounded-xl p-2.5 bg-white/50 dark:bg-white/[0.04] border border-slate-900/10 dark:border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[12px] font-semibold text-slate-900 dark:text-white">
              Simulated Interview Practice
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {aiConfig.targetRole || 'Software Engineer'} ·{' '}
              <span className="capitalize">{aiConfig.difficulty}</span>
              {roundCount > 0 ? ` · Round ${roundCount}` : ''}
            </div>
          </div>
          {isStreaming ? (
            <button
              type="button"
              onClick={onAbort}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-medium"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAnswer('');
                onGenerateQuestion(focus);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white text-[11px] font-medium shadow-sm"
            >
              {currentQuestion ? <RefreshCw className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {currentQuestion ? 'Next Question' : 'Start Round'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'mixed', label: 'Mixed' },
              { id: 'technical', label: 'Technical' },
              { id: 'behavioral', label: 'Behavioral' },
              { id: 'resume', label: `Resume${documentCount > 0 ? ` (${documentCount})` : ''}` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFocus(item.id)}
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium ${
                focus === item.id
                  ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border border-indigo-400/40'
                  : 'bg-slate-900/5 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {!hasApiKey && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>Practice Mode uses your Gemini or OpenAI API key to generate and grade questions.</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 px-2 py-0.5 rounded bg-amber-500/20 font-medium"
          >
            Add Key
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {currentQuestion || streamingKind === 'question' ? (
        <div className="rounded-xl p-3 bg-indigo-500/10 dark:bg-indigo-500/15 border border-indigo-500/25 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
            Interviewer Question
          </div>
          {currentQuestion ? (
            <MarkdownLite content={currentQuestion} />
          ) : (
            <span className="text-[11px] text-slate-400 animate-pulse-soft">Preparing question…</span>
          )}
        </div>
      ) : (
        <div className="rounded-xl p-4 text-center border border-dashed border-slate-400/30 text-slate-500 dark:text-slate-400 space-y-1.5">
          <Award className="w-6 h-6 mx-auto text-indigo-400 opacity-80" />
          <div className="text-[12px] font-medium text-slate-700 dark:text-slate-200">
            Ready to practice?
          </div>
          <p className="text-[11px] leading-relaxed">
            Click <strong>Start Round</strong> for a realistic interview prompt and structured coaching.
          </p>
        </div>
      )}

      {currentQuestion && (
        <form onSubmit={handleEvaluate} className="space-y-2">
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={4}
            placeholder="Outline your approach, STAR story, or technical explanation…"
            className="w-full resize-y rounded-lg px-2.5 py-2 text-[12px] bg-white/70 dark:bg-slate-950/55 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 select-text-safe"
          />
          <button
            type="submit"
            disabled={!answer.trim() || isStreaming}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11.5px] font-medium"
          >
            <Send className="w-3.5 h-3.5" />
            Evaluate Answer
          </button>
        </form>
      )}

      {(feedback || streamingKind === 'feedback') && (
        <div className="rounded-xl p-3 bg-white/60 dark:bg-white/[0.06] border border-emerald-500/25 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
            Coaching Feedback
          </div>
          {feedback ? (
            <MarkdownLite content={feedback} />
          ) : (
            <span className="text-[11px] text-slate-400 animate-pulse-soft">Evaluating…</span>
          )}
        </div>
      )}
    </div>
  );
};
