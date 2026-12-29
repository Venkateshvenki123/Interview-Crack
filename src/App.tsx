import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Code2,
  FileText,
  FolderOpen,
  MessageSquare,
  Mic,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { DEFAULT_PREFERENCES } from '@shared/constants';
import type {
  AIStreamEvent,
  AIUsageSummary,
  AppPreferences,
  AssistantModule,
  ChatMessage,
  DocumentSummary,
  SecurityStatus,
  SubTopic,
} from '@shared/types';
import { DocumentsPanel } from './components/DocumentsPanel';
import { LiveVoiceWorkspace } from './components/LiveVoiceWorkspace';
import { ModuleWorkspace } from './components/ModuleWorkspace';
import { PracticeWorkspace } from './components/PracticeWorkspace';
import { PrivacyAndSettingsPanel } from './components/PrivacyAndSettingsPanel';
import { TitleBar } from './components/TitleBar';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';

type NavTab = 'live' | AssistantModule | 'docs' | 'settings';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'live', label: 'Live', icon: Mic },
  { id: 'technical', label: 'Tech', icon: Code2 },
  { id: 'behavioral', label: 'STAR', icon: MessageSquare },
  { id: 'resume', label: 'Resume', icon: FileText },
  { id: 'practice', label: 'Practice', icon: Award },
  { id: 'docs', label: 'Docs', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('live');
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [usageSummary, setUsageSummary] = useState<AIUsageSummary | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [includeDocs, setIncludeDocs] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [histories, setHistories] = useState<Record<Exclude<AssistantModule, 'practice'>, ChatMessage[]>>({
    technical: [],
    behavioral: [],
    resume: [],
  });

  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const activeStreamMeta = useRef<{
    requestId: string;
    kind: 'module' | 'practice-question' | 'practice-feedback';
    module?: Exclude<AssistantModule, 'practice'>;
    assistantMsgId?: string;
  } | null>(null);

  const [practiceQuestion, setPracticeQuestion] = useState('');
  const [practiceFeedback, setPracticeFeedback] = useState('');
  const [practiceError, setPracticeError] = useState<string | null>(null);
  const [practiceRound, setPracticeRound] = useState(0);
  const [practiceStreamingKind, setPracticeStreamingKind] = useState<'question' | 'feedback' | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  }, []);

  const voice = useVoiceAssistant(prefs.voice, showToast);
  const refreshUsage = useCallback(async () => {
    setUsageSummary(await window.interviewAPI.getUsageSummary());
  }, []);

  const handleResetUsage = useCallback(async () => {
    const reset = await window.interviewAPI.resetUsageSummary();
    setUsageSummary(reset);
    showToast('Token usage counter reset');
  }, [showToast]);

  useEffect(() => {
    if (voice.usageSummary) setUsageSummary(voice.usageSummary);
  }, [voice.usageSummary]);

  const refreshSecurity = useCallback(async () => {
    setSecurity(await window.interviewAPI.getSecurityStatus());
  }, []);

  useEffect(() => {
    void (async () => {
      const [p, s, docs] = await Promise.all([
        window.interviewAPI.getPreferences(),
        window.interviewAPI.getSecurityStatus(),
        window.interviewAPI.listDocuments(),
      ]);
      setPrefs(p);
      setSecurity(s);
      setDocuments(docs);
    })();

    const offPrefs = window.interviewAPI.onPreferencesUpdated((next) => {
      setPrefs(next);
      void refreshSecurity();
    });
    const offVoiceHotkey = window.interviewAPI.onVoiceToggleShortcut(() => {
      setActiveTab('live');
      voice.toggleListening();
    });

    return () => {
      offPrefs();
      offVoiceHotkey();
    };
  }, [refreshSecurity, voice.toggleListening]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.window.theme === 'dark');
  }, [prefs.window.theme]);

  useEffect(() => {
    const offStream = window.interviewAPI.onAIStreamEvent((event: AIStreamEvent) => {
      const meta = activeStreamMeta.current;
      if (!meta || meta.requestId !== event.requestId) return;

      if (meta.kind === 'module' && meta.module && meta.assistantMsgId) {
        const targetModule = meta.module;
        const msgId = meta.assistantMsgId;
        if (event.type === 'meta') {
          setHistories((prev) => ({
            ...prev,
            [targetModule]: prev[targetModule].map((m) =>
              m.id === msgId ? { ...m, provider: event.provider, model: event.model } : m
            ),
          }));
        } else if (event.type === 'chunk' && event.content) {
          setHistories((prev) => ({
            ...prev,
            [targetModule]: prev[targetModule].map((m) =>
              m.id === msgId ? { ...m, content: m.content + event.content } : m
            ),
          }));
        } else if (event.type === 'done') {
          setHistories((prev) => ({
            ...prev,
            [targetModule]: prev[targetModule].map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    provider: event.provider ?? m.provider,
                    model: event.model ?? m.model,
                    usage: event.usage ?? m.usage,
                  }
                : m
            ),
          }));
          void refreshUsage();
          setActiveRequestId(null);
          activeStreamMeta.current = null;
        } else if (event.type === 'error') {
          setHistories((prev) => ({
            ...prev,
            [targetModule]: prev[targetModule].map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    error: event.code !== 'ABORTED',
                    content:
                      event.code === 'ABORTED'
                        ? m.content || '_Generation stopped._'
                        : event.error || 'Request failed.',
                  }
                : m
            ),
          }));
          setActiveRequestId(null);
          activeStreamMeta.current = null;
        }
      } else if (meta.kind === 'practice-question') {
        if (event.type === 'chunk' && event.content) setPracticeQuestion((p) => p + event.content);
        else if (event.type === 'done' || event.type === 'error') {
          if (event.type === 'done') void refreshUsage();
          if (event.type === 'error' && event.code !== 'ABORTED') setPracticeError(event.error || 'Failed');
          setActiveRequestId(null);
          setPracticeStreamingKind(null);
          activeStreamMeta.current = null;
        }
      } else if (meta.kind === 'practice-feedback') {
        if (event.type === 'chunk' && event.content) setPracticeFeedback((p) => p + event.content);
        else if (event.type === 'done' || event.type === 'error') {
          if (event.type === 'done') void refreshUsage();
          if (event.type === 'error' && event.code !== 'ABORTED') setPracticeError(event.error || 'Failed');
          setActiveRequestId(null);
          setPracticeStreamingKind(null);
          activeStreamMeta.current = null;
        }
      }
    });

    return () => offStream();
  }, [refreshUsage]);

  const handleUpdatePreferences = async (partial: Partial<AppPreferences>) => {
    const saved = await window.interviewAPI.updatePreferences(partial);
    setPrefs(saved);
    await refreshSecurity();
  };

  const handleModuleSend = (
    module: Exclude<AssistantModule, 'practice'>,
    topic: SubTopic,
    prompt: string
  ) => {
    const requestId = crypto.randomUUID();
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: prompt,
      module,
      topic,
      createdAt: new Date().toISOString(),
    };
    const assistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      module,
      topic,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = histories[module]
      .filter((m) => !m.error && !m.isTemplate && m.content)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setHistories((prev) => ({ ...prev, [module]: [...prev[module], userMsg, assistantMsg] }));
    activeStreamMeta.current = { requestId, kind: 'module', module, assistantMsgId: assistantMsg.id };
    setActiveRequestId(requestId);

    void window.interviewAPI.askAI({
      requestId,
      module,
      topic,
      prompt,
      history: historySnapshot,
      includeDocuments: includeDocs && documents.length > 0,
    });
  };

  const hasCustomConfigured = (prefs.ai.customProviders ?? []).some(
    (p) =>
      p.enabled &&
      p.baseUrl.trim() &&
      p.model.trim() &&
      (Boolean(security?.customKeyHints?.[p.id]?.hasKey) ||
        /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(p.baseUrl))
  );
  const hasAnyAIKey = Boolean(
    security?.hasApiKey || security?.hasGeminiKey || hasCustomConfigured
  );
  const isDark = prefs.window.theme === 'dark';
  const alpha = Math.max(0.2, Math.min(1, prefs.window.opacity / 100));

  return (
    <div
      style={{ '--panel-alpha': String(alpha) } as React.CSSProperties}
      className={`h-full w-full rounded-2xl overflow-hidden flex flex-col transition-colors duration-200 text-slate-900 dark:text-slate-100 ${
        isDark ? 'glass-shell-dark shadow-overlay' : 'glass-shell-light shadow-overlay-light'
      }`}
    >
      <TitleBar
        theme={prefs.window.theme}
        security={security}
        isMicActive={voice.isListening}
        onToggleTheme={() =>
          void handleUpdatePreferences({
            window: { ...prefs.window, theme: isDark ? 'light' : 'dark' },
          })
        }
        onToggleNotes={() => void window.interviewAPI.toggleNotesWindow()}
        onOpenPrivacy={() => setActiveTab('settings')}
        onOpenLive={() => setActiveTab('live')}
        onMinimize={() => void window.interviewAPI.minimizeWindow()}
        onHide={() => void window.interviewAPI.hideWindow()}
      />

      <nav className="grid grid-cols-7 gap-0.5 px-1.5 py-1.5 border-b border-slate-900/10 dark:border-white/10 shrink-0">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[9.5px] font-medium transition-all ${
                active
                  ? 'bg-indigo-500/20 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/5'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${item.id === 'live' && voice.isListening ? 'text-rose-500 animate-pulse-soft' : ''}`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="flex-1 min-h-0 relative">
        {activeTab === 'live' && (
          <LiveVoiceWorkspace
            voiceConfig={prefs.voice}
            responseTone={prefs.ai.responseTone ?? 'human'}
            hasApiKey={hasAnyAIKey}
            documentCount={documents.length}
            wsConnected={voice.wsConnected}
            pipelineState={voice.pipelineState}
            stateDetail={voice.stateDetail}
            isListening={voice.isListening}
            isSpeechDetected={voice.isSpeechDetected}
            audioLevel={voice.audioLevel}
            transcripts={voice.transcripts}
            interimText={voice.interimText}
            activeResponse={voice.activeResponse}
            turns={voice.turns}
            usageSummary={usageSummary}
            voiceError={voice.voiceError}
            isSpeakingTTS={voice.isSpeakingTTS}
            onToggleListening={voice.toggleListening}
            onUpdateVoiceConfig={(patch) =>
              handleUpdatePreferences({ voice: { ...prefs.voice, ...patch } })
            }
            onUpdateTone={(tone) =>
              handleUpdatePreferences({ ai: { ...prefs.ai, responseTone: tone } })
            }
            onAskManual={voice.askManual}
            onCancelAI={voice.cancelAI}
            onClearTranscripts={voice.clearTranscripts}
            onClearContext={voice.clearContext}
            onResetUsage={() => void handleResetUsage()}
            onSpeak={voice.speakText}
            onStopTTS={voice.stopTTS}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {(activeTab === 'technical' || activeTab === 'behavioral' || activeTab === 'resume') && (
          <ModuleWorkspace
            module={activeTab}
            messages={histories[activeTab]}
            isStreaming={activeRequestId !== null}
            hasApiKey={hasAnyAIKey}
            documentCount={documents.length}
            includeDocuments={includeDocs}
            onToggleIncludeDocuments={() => setIncludeDocs((v) => !v)}
            onSend={(topic, prompt) => handleModuleSend(activeTab, topic, prompt)}
            onInsertTemplate={(topic, template) =>
              setHistories((prev) => ({
                ...prev,
                [activeTab]: [
                  ...prev[activeTab],
                  {
                    id: crypto.randomUUID(),
                    role: 'assistant',
                    content: template,
                    module: activeTab,
                    topic,
                    createdAt: new Date().toISOString(),
                    isTemplate: true,
                  },
                ],
              }))
            }
            onAbort={() => activeRequestId && void window.interviewAPI.abortAI(activeRequestId)}
            onClearModule={() => setHistories((prev) => ({ ...prev, [activeTab]: [] }))}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeWorkspace
            aiConfig={prefs.ai}
            hasApiKey={hasAnyAIKey}
            documentCount={documents.length}
            currentQuestion={practiceQuestion}
            feedback={practiceFeedback}
            error={practiceError}
            isStreaming={activeRequestId !== null}
            streamingKind={practiceStreamingKind}
            roundCount={practiceRound}
            onGenerateQuestion={(focus) => {
              const requestId = crypto.randomUUID();
              setPracticeError(null);
              setPracticeQuestion('');
              setPracticeFeedback('');
              setPracticeRound((r) => r + 1);
              setPracticeStreamingKind('question');
              setActiveRequestId(requestId);
              activeStreamMeta.current = { requestId, kind: 'practice-question' };
              void window.interviewAPI.askAI({
                requestId,
                module: 'practice',
                topic: 'general',
                prompt:
                  focus === 'mixed'
                    ? 'Ask one realistic technical or behavioral interview question.'
                    : focus === 'resume'
                      ? 'Ask one probing question based directly on my uploaded resume.'
                      : `Ask one realistic ${focus} interview question.`,
                history: [],
                includeDocuments: documents.length > 0,
                practiceAction: 'next-question',
              });
            }}
            onEvaluateAnswer={(answer) => {
              const requestId = crypto.randomUUID();
              setPracticeError(null);
              setPracticeFeedback('');
              setPracticeStreamingKind('feedback');
              setActiveRequestId(requestId);
              activeStreamMeta.current = { requestId, kind: 'practice-feedback' };
              void window.interviewAPI.askAI({
                requestId,
                module: 'practice',
                topic: 'general',
                prompt: answer,
                history: [],
                includeDocuments: documents.length > 0,
                practiceAction: 'evaluate-answer',
                practiceQuestion,
              });
            }}
            onAbort={() => activeRequestId && void window.interviewAPI.abortAI(activeRequestId)}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'docs' && (
          <DocumentsPanel
            documents={documents}
            safeStorageAvailable={Boolean(security?.safeStorageAvailable)}
            onUpload={async (category) => {
              const res = await window.interviewAPI.uploadDocument(category);
              if (!res.ok) return showToast(res.error || 'Import failed');
              if (res.data) {
                setDocuments(await window.interviewAPI.listDocuments());
                showToast(`Imported ${res.data.name}`);
              }
            }}
            onRemove={async (id) => {
              setDocuments(await window.interviewAPI.removeDocument(id));
              showToast('Document removed');
            }}
          />
        )}

        {activeTab === 'settings' && (
          <PrivacyAndSettingsPanel
            preferences={prefs}
            security={security}
            usageSummary={usageSummary}
            onResetUsage={() => void handleResetUsage()}
            microphones={voice.microphones}
            onRefreshMicrophones={voice.refreshMicrophones}
            onUpdatePreferences={handleUpdatePreferences}
            onSaveApiKey={async (key) => {
              const res = await window.interviewAPI.setApiKey(key);
              if (!res.ok) {
                showToast(res.error || 'Failed to save OpenAI key');
                return false;
              }
              await refreshSecurity();
              showToast('OpenAI API key encrypted and saved');
              return true;
            }}
            onSaveGeminiKey={async (key) => {
              const res = await window.interviewAPI.setGeminiApiKey(key);
              if (!res.ok) {
                showToast(res.error || 'Failed to save Gemini key');
                return false;
              }
              await refreshSecurity();
              showToast('Gemini API key encrypted and saved');
              return true;
            }}
            onSaveCustomKey={async (providerId, key) => {
              const res = await window.interviewAPI.setCustomKey(providerId, key);
              if (!res.ok) {
                showToast(res.error || 'Failed to save provider key');
                return false;
              }
              await refreshSecurity();
              showToast('Provider API key encrypted and saved');
              return true;
            }}
            onRemoveCustomKey={async (providerId) => {
              await window.interviewAPI.removeCustomKey(providerId);
              await refreshSecurity();
            }}
            onTestConnection={(targetProvider, customProviderId) =>
              window.interviewAPI.testConnection(undefined, targetProvider, customProviderId)
            }
            onListGeminiModels={() => window.interviewAPI.listGeminiModels()}
            onPositionWindow={(preset) => void window.interviewAPI.positionWindow(preset)}
            onToggleNotes={() => void window.interviewAPI.toggleNotesWindow()}
            onClearVoiceHistory={voice.clearAllVoiceHistory}
            onClearAllData={async () => {
              voice.stopListening();
              voice.clearAllVoiceHistory();
              await window.interviewAPI.clearAllData();
              const [p, s, docs] = await Promise.all([
                window.interviewAPI.getPreferences(),
                window.interviewAPI.getSecurityStatus(),
                window.interviewAPI.listDocuments(),
              ]);
              setPrefs(p);
              setSecurity(s);
              setDocuments(docs);
              setHistories({ technical: [], behavioral: [], resume: [] });
              setPracticeQuestion('');
              setPracticeFeedback('');
              setPracticeRound(0);
              showToast('All local data cleared');
            }}
          />
        )}

        {toast && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-slate-900/90 dark:bg-indigo-600/95 text-white text-[11px] font-medium shadow-lg animate-slide-up pointer-events-none whitespace-nowrap">
            {toast}
          </div>
        )}
      </main>

      <footer className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-slate-900/10 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <input
            type="range"
            min={20}
            max={100}
            value={prefs.window.opacity}
            aria-label="Overlay opacity"
            onChange={(e) =>
              void handleUpdatePreferences({
                window: { ...prefs.window, opacity: Number(e.target.value) },
              })
            }
            className="w-20 overlay-slider"
          />
          <span className="font-mono tabular-nums w-8">{prefs.window.opacity}%</span>
        </div>
        <span className="truncate font-mono opacity-80">
          {security?.platform === 'darwin' ? '⌘⇧L mic · ⌘⇧Space hide' : 'Ctrl+Shift+L mic · Space hide'}
        </span>
      </footer>
    </div>
  );
};
