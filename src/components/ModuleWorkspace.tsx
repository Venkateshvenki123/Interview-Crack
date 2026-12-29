import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Copy, FileText, Send, Sparkles, Square, Trash2 } from 'lucide-react';
import { MODULE_DEFINITIONS } from '@shared/constants';
import type { AssistantModule, ChatMessage, SubTopic } from '@shared/types';
import { MarkdownLite } from './MarkdownLite';

interface ModuleWorkspaceProps {
  module: Exclude<AssistantModule, 'practice'>;
  messages: ChatMessage[];
  isStreaming: boolean;
  hasApiKey: boolean;
  documentCount: number;
  includeDocuments: boolean;
  onToggleIncludeDocuments: () => void;
  onSend: (topic: SubTopic, prompt: string) => void;
  onInsertTemplate: (topic: SubTopic, template: string) => void;
  onAbort: () => void;
  onClearModule: () => void;
  onOpenSettings: () => void;
}

export const ModuleWorkspace: React.FC<ModuleWorkspaceProps> = ({
  module,
  messages,
  isStreaming,
  hasApiKey,
  documentCount,
  includeDocuments,
  onToggleIncludeDocuments,
  onSend,
  onInsertTemplate,
  onAbort,
  onClearModule,
  onOpenSettings,
}) => {
  const def = MODULE_DEFINITIONS.find((m) => m.id === module)!;
  const [selectedTopic, setSelectedTopic] = useState<SubTopic>(def.topics[0].id);
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedTopic(def.topics[0].id);
  }, [module, def.topics]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const activeTopic = def.topics.find((t) => t.id === selectedTopic) ?? def.topics[0];

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSend(activeTopic.id, trimmed);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1300);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 pt-2.5 pb-2 border-b border-slate-900/5 dark:border-white/5 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto slim-scroll pb-0.5">
          {def.topics.map((topic) => {
            const active = topic.id === activeTopic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopic(topic.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all ${
                  active
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'bg-slate-900/5 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10'
                }`}
              >
                {topic.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 mt-1.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {activeTopic.description}
          </p>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onInsertTemplate(activeTopic.id, activeTopic.templateGuide)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/10"
            >
              <BookOpen className="w-3 h-3" />
              Guide
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearModule}
                title="Clear conversation"
                className="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto slim-scroll px-3 py-2.5 space-y-2.5">
        {!hasApiKey && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>Add a Gemini or OpenAI API key for live AI answers (offline guides still work).</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 font-medium"
            >
              Configure
            </button>
          </div>
        )}

        {messages.length === 0 && (
          <div className="space-y-2 animate-fade-in pt-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              Quick Prompts · {activeTopic.label}
            </div>
            <div className="grid gap-1.5">
              {activeTopic.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSend(activeTopic.id, prompt)}
                  className="text-left px-2.5 py-2 rounded-lg border border-slate-900/10 dark:border-white/10 bg-white/40 dark:bg-white/[0.04] hover:border-indigo-400/50 hover:bg-indigo-500/10 text-[11.5px] text-slate-700 dark:text-slate-200 transition-all"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`animate-slide-up rounded-xl px-3 py-2 ${
              msg.role === 'user'
                ? 'ml-6 bg-indigo-500/15 dark:bg-indigo-500/20 border border-indigo-500/25 text-slate-900 dark:text-slate-100'
                : msg.error
                  ? 'mr-2 bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-200'
                  : 'mr-2 bg-white/60 dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/10 text-slate-800 dark:text-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                  {msg.role === 'user'
                    ? 'You'
                    : msg.isTemplate
                      ? 'Reference Guide (Offline)'
                      : msg.error
                        ? 'Error'
                        : 'AI Coach'}
                </span>
                {msg.role === 'assistant' && !msg.error && !msg.isTemplate && msg.model && (
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 truncate max-w-[165px]">
                    {msg.provider ? `${msg.provider} · ` : ''}
                    {msg.model}
                  </span>
                )}
                {msg.role === 'assistant' && !msg.error && !msg.isTemplate && msg.usage && (
                  <span className="text-[9px] font-mono text-emerald-700 dark:text-emerald-300 shrink-0">
                    {msg.usage.estimated ? '~' : ''}
                    {msg.usage.totalTokens} tok
                  </span>
                )}
              </div>
              {msg.role === 'assistant' && msg.content && (
                <button
                  type="button"
                  onClick={() => void handleCopy(msg.id, msg.content)}
                  className="text-[10px] inline-flex items-center gap-1 text-slate-400 hover:text-indigo-400"
                >
                  {copiedId === msg.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
              )}
            </div>
            {msg.role === 'user' ? (
              <p className="text-[12px] leading-relaxed whitespace-pre-wrap select-text-safe">
                {msg.content}
              </p>
            ) : msg.content ? (
              <MarkdownLite content={msg.content} />
            ) : (
              <span className="text-[11px] text-slate-400 animate-pulse-soft">Thinking…</span>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-slate-900/10 dark:border-white/10 shrink-0 space-y-1.5"
      >
        {documentCount > 0 && (
          <button
            type="button"
            onClick={onToggleIncludeDocuments}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
              includeDocuments
                ? 'bg-indigo-500/15 border-indigo-400/35 text-indigo-700 dark:text-indigo-200'
                : 'bg-transparent border-slate-400/30 text-slate-500 dark:text-slate-400'
            }`}
          >
            <FileText className="w-3 h-3" />
            {includeDocuments ? `Using ${documentCount} doc${documentCount > 1 ? 's' : ''}` : 'Docs off'}
          </button>
        )}

        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={2}
            placeholder={`Ask about ${activeTopic.label.toLowerCase()}… (Enter to send)`}
            className="flex-1 resize-none rounded-lg px-2.5 py-2 text-[12px] bg-white/70 dark:bg-slate-950/55 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 select-text-safe"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={onAbort}
              title="Stop generating"
              className="h-[38px] px-3 rounded-lg bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              title="Send"
              className="h-[38px] px-3 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
