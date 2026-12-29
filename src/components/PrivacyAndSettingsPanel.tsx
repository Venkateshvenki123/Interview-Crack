import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  Keyboard,
  KeyRound,
  Mic,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AVAILABLE_MODELS,
  GEMINI_MODELS,
  PLATFORM_COMPATIBILITY_MATRIX,
  POSITION_PRESETS,
  SPEECH_LANGUAGES,
  WHISPER_MODELS,
} from '@shared/constants';
import type {
  AIProvider,
  AIUsageSummary,
  AppPreferences,
  ConnectionTestResult,
  DifficultyLevel,
  ResponseStyle,
  ResponseTone,
  SecurityStatus,
  SpeechLanguage,
  STTEngine,
  WindowPositionPreset,
} from '@shared/types';

import { CustomProvidersSection } from './CustomProvidersSection';

interface PrivacyAndSettingsPanelProps {
  preferences: AppPreferences;
  security: SecurityStatus | null;
  usageSummary?: AIUsageSummary | null;
  onResetUsage?: () => void;
  microphones: MediaDeviceInfo[];
  onRefreshMicrophones: () => Promise<void>;
  onUpdatePreferences: (partial: Partial<AppPreferences>) => Promise<void>;
  onSaveApiKey: (key: string) => Promise<boolean>;
  onSaveGeminiKey: (key: string) => Promise<boolean>;
  onSaveCustomKey: (providerId: string, key: string) => Promise<boolean>;
  onRemoveCustomKey: (providerId: string) => Promise<void>;
  onTestConnection: (
    targetProvider?: 'openai' | 'gemini' | 'custom',
    customProviderId?: string
  ) => Promise<ConnectionTestResult>;
  onListGeminiModels: () => Promise<{ ok: boolean; models: string[]; error?: string }>;
  onPositionWindow: (preset: WindowPositionPreset) => void;
  onToggleNotes: () => void;
  onClearVoiceHistory: () => void;
  onClearAllData: () => Promise<void>;
}

export const PrivacyAndSettingsPanel: React.FC<PrivacyAndSettingsPanelProps> = ({
  preferences,
  security,
  usageSummary,
  onResetUsage,
  microphones,
  onRefreshMicrophones,
  onUpdatePreferences,
  onSaveApiKey,
  onSaveGeminiKey,
  onSaveCustomKey,
  onRemoveCustomKey,
  onTestConnection,
  onListGeminiModels,
  onPositionWindow,
  onToggleNotes,
  onClearVoiceHistory,
  onClearAllData,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [savingGeminiKey, setSavingGeminiKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ provider: 'openai' | 'gemini'; ok: boolean; text: string } | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testing, setTesting] = useState<'openai' | 'gemini' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const updateVoice = (patch: Partial<AppPreferences['voice']>) =>
    void onUpdatePreferences({ voice: { ...preferences.voice, ...patch } });

  const handleSaveKey = async (): Promise<boolean> => {
    setSavingKey(true);
    setTestResult(null);
    try {
      const ok = await onSaveApiKey(apiKeyInput);
      if (ok) {
        setApiKeyInput('');
        setKeyStatus({ provider: 'openai', ok: true, text: 'OpenAI key saved securely.' });
      } else {
        setKeyStatus({ provider: 'openai', ok: false, text: 'Failed to save OpenAI key.' });
      }
      return ok;
    } finally {
      setSavingKey(false);
    }
  };

  const handleSaveGeminiKey = async (): Promise<boolean> => {
    setSavingGeminiKey(true);
    setTestResult(null);
    try {
      const ok = await onSaveGeminiKey(geminiKeyInput);
      if (ok) {
        setGeminiKeyInput('');
        setKeyStatus({ provider: 'gemini', ok: true, text: 'Gemini key saved securely.' });
      } else {
        setKeyStatus({ provider: 'gemini', ok: false, text: 'Failed to save Gemini key.' });
      }
      return ok;
    } finally {
      setSavingGeminiKey(false);
    }
  };

  const handleTest = async (provider: 'openai' | 'gemini') => {
    setTesting(provider);
    setTestResult(null);
    try {
      // Auto-save unsaved key in the input box so users can paste -> Test in one click
      if (provider === 'gemini' && geminiKeyInput.trim()) {
        const saved = await handleSaveGeminiKey();
        if (!saved) return;
      } else if (provider === 'openai' && apiKeyInput.trim()) {
        const saved = await handleSaveKey();
        if (!saved) return;
      }
      setTestResult(await onTestConnection(provider));
    } finally {
      setTesting(null);
    }
  };

  const handleLoadGeminiModels = async () => {
    setLoadingModels(true);
    setTestResult(null);
    try {
      if (geminiKeyInput.trim()) {
        const saved = await handleSaveGeminiKey();
        if (!saved) return;
      }
      const res = await onListGeminiModels();
      if (res.ok && res.models.length > 0) {
        setDiscoveredModels(res.models);
        setKeyStatus({
          provider: 'gemini',
          ok: true,
          text: `Loaded ${res.models.length} active Gemini models.`,
        });
      } else {
        setTestResult({
          ok: false,
          provider: 'gemini',
          model: preferences.ai.geminiModel,
          error: res.error || 'No Gemini models returned for this key.',
        });
      }
    } finally {
      setLoadingModels(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto slim-scroll p-3 space-y-3 text-[11.5px]">
      {/* Voice & Speech Recognition Settings */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <Mic className="w-4 h-4 text-indigo-500" />
            Voice, Microphone & STT
          </div>
          <button
            type="button"
            onClick={() => void onRefreshMicrophones()}
            className="text-[10px] text-indigo-600 dark:text-indigo-300 hover:underline"
          >
            Refresh Mics
          </button>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">Microphone Input</span>
          <select
            value={preferences.voice.microphoneId}
            onChange={(e) => updateVoice({ microphoneId: e.target.value })}
            className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[11px]"
          >
            <option value="default">System Default Microphone</option>
            {microphones.map((m, idx) => (
              <option key={m.deviceId || idx} value={m.deviceId}>
                {m.label || `Microphone ${idx + 1}`}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">STT Engine</span>
            <select
              value={preferences.voice.engine}
              onChange={(e) => updateVoice({ engine: e.target.value as STTEngine })}
              className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[11px]"
            >
              <option value="whisper">Whisper API / Local</option>
              <option value="web-speech">Web Speech API</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Accent / Language</span>
            <select
              value={preferences.voice.language}
              onChange={(e) => updateVoice({ language: e.target.value as SpeechLanguage })}
              className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[11px]"
            >
              {SPEECH_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {preferences.voice.engine === 'web-speech' && (
          <div className="rounded-lg p-2 bg-amber-500/10 border border-amber-500/30 text-[10.5px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>
              Web Speech API often fails with a network error in desktop Electron builds. Switch to
              Whisper / Gemini Audio for reliable voice recognition.
            </span>
            <button
              type="button"
              onClick={() => updateVoice({ engine: 'whisper' })}
              className="shrink-0 px-2 py-1 rounded bg-amber-500/25 hover:bg-amber-500/35 font-medium"
            >
              Switch
            </button>
          </div>
        )}

        {preferences.voice.engine === 'whisper' && (
          <>
            <label className="block space-y-1">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">Whisper Model</span>
              <select
                value={preferences.voice.whisperModel}
                onChange={(e) => updateVoice({ whisperModel: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[11px]"
              >
                {WHISPER_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.note}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                Custom Whisper STT Base URL (optional, e.g. http://127.0.0.1:8000/v1)
              </span>
              <input
                type="text"
                value={preferences.voice.sttBaseUrl}
                onChange={(e) => updateVoice({ sttBaseUrl: e.target.value })}
                placeholder="Leave blank to reuse OpenAI Base URL"
                className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 font-mono text-[10.5px] text-slate-900 dark:text-slate-100 select-text-safe"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                Technical Vocabulary Hint (boosts developer terms)
              </span>
              <textarea
                rows={2}
                value={preferences.voice.customVocabulary}
                onChange={(e) => updateVoice({ customVocabulary: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-[10.5px] text-slate-900 dark:text-slate-100 select-text-safe"
              />
            </label>
          </>
        )}

        <div className="grid grid-cols-2 gap-2 pt-0.5 text-[10.5px]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.echoCancellation}
              onChange={(e) => updateVoice({ echoCancellation: e.target.checked })}
              className="accent-indigo-500"
            />
            Echo cancellation
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.noiseSuppression}
              onChange={(e) => updateVoice({ noiseSuppression: e.target.checked })}
              className="accent-indigo-500"
            />
            Noise suppression
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.autoGainControl}
              onChange={(e) => updateVoice({ autoGainControl: e.target.checked })}
              className="accent-indigo-500"
            />
            Auto gain control
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.autoAnswerQuestions}
              onChange={(e) => updateVoice({ autoAnswerQuestions: e.target.checked })}
              className="accent-indigo-500"
            />
            Auto-answer questions
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.includeDocumentsInVoice}
              onChange={(e) => updateVoice({ includeDocumentsInVoice: e.target.checked })}
              className="accent-indigo-500"
            />
            Use resume context
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.voice.autoSpeakResponse}
              onChange={(e) => updateVoice({ autoSpeakResponse: e.target.checked })}
              className="accent-indigo-500"
            />
            Auto TTS read aloud
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer col-span-2">
            <input
              type="checkbox"
              checked={preferences.voice.saveTranscriptsLocally}
              onChange={(e) => updateVoice({ saveTranscriptsLocally: e.target.checked })}
              className="accent-indigo-500"
            />
            Persist transcripts encrypted locally (off = memory only)
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-slate-500 dark:text-slate-400">VAD Sensitivity</span>
              <span className="font-mono">{preferences.voice.vadThreshold.toFixed(3)}</span>
            </div>
            <input
              type="range"
              min={0.008}
              max={0.06}
              step={0.002}
              value={preferences.voice.vadThreshold}
              onChange={(e) => updateVoice({ vadThreshold: Number(e.target.value) })}
              className="w-full overlay-slider"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-slate-500 dark:text-slate-400">Silence Pause</span>
              <span className="font-mono">{preferences.voice.silencePauseMs}ms</span>
            </div>
            <input
              type="range"
              min={400}
              max={2500}
              step={50}
              value={preferences.voice.silencePauseMs}
              onChange={(e) => updateVoice({ silencePauseMs: Number(e.target.value) })}
              className="w-full overlay-slider"
            />
            <span className="block text-[9px] text-slate-400">
              400–650ms = fastest real-time text
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">
            Captures microphone only—never secret system audio.
          </span>
          <button
            type="button"
            onClick={onClearVoiceHistory}
            className="px-2 py-1 rounded border border-slate-400/30 hover:bg-rose-500/10 hover:text-rose-500 text-[10px] shrink-0"
          >
            Delete Transcripts
          </button>
        </div>
      </section>

      {/* AI Provider Configuration (OpenAI + Google Gemini Fallback) */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <KeyRound className="w-4 h-4 text-indigo-500" />
            AI APIs (OpenAI + Gemini Backup)
          </div>
          <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-medium">
            429 Auto-Fallback
          </span>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">Active AI Provider</span>
          <select
            value={preferences.ai.provider}
            onChange={(e) =>
              void onUpdatePreferences({
                ai: { ...preferences.ai, provider: e.target.value as AIProvider },
              })
            }
            className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[11px]"
          >
            <option value="auto">Auto (Custom → OpenAI → Gemini failover)</option>
            <option value="custom">Custom / Free AI First (with failover)</option>
            <option value="gemini">Google Gemini First (with failover)</option>
            <option value="openai">OpenAI First (with failover)</option>
          </select>
        </label>

        <CustomProvidersSection
          providers={preferences.ai.customProviders ?? []}
          keyHints={security?.customKeyHints ?? {}}
          onChangeProviders={(customProviders) =>
            onUpdatePreferences({ ai: { ...preferences.ai, customProviders } })
          }
          onSaveCustomKey={onSaveCustomKey}
          onRemoveCustomKey={onRemoveCustomKey}
          onTestCustomProvider={(id) => onTestConnection('custom', id)}
          onTestResult={(res) => setTestResult(res)}
        />

        {/* Google Gemini Key */}
        <div className="p-2 rounded-lg bg-indigo-500/5 border border-indigo-400/25 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-200">
              Google Gemini API Key (Recommended Free Tier / Backup)
            </span>
            {security?.hasGeminiKey && (
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                {security.geminiKeyHint}
              </span>
            )}
          </div>
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <input
                type={showGeminiKey ? 'text' : 'password'}
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder={security?.hasGeminiKey ? 'Replace Gemini key…' : 'AIza...'}
                className="w-full pr-8 pl-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 font-mono text-[11px] select-text-safe"
              />
              <button
                type="button"
                onClick={() => setShowGeminiKey((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
              >
                {showGeminiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              disabled={savingGeminiKey || !geminiKeyInput.trim()}
              onClick={() => void handleSaveGeminiKey()}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-40 text-white font-medium shrink-0"
            >
              {savingGeminiKey ? 'Saving…' : 'Save'}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={preferences.ai.geminiModel}
              onChange={(e) =>
                void onUpdatePreferences({ ai: { ...preferences.ai, geminiModel: e.target.value } })
              }
              className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
            >
              {Array.from(
                new Set([
                  preferences.ai.geminiModel,
                  ...GEMINI_MODELS.map((m) => m.id),
                  ...discoveredModels,
                ])
              )
                .filter(Boolean)
                .map((id) => {
                  const meta = GEMINI_MODELS.find((m) => m.id === id);
                  return (
                    <option key={id} value={id}>
                      {meta ? `${meta.label} (${id})` : id}
                    </option>
                  );
                })}
            </select>
            <button
              type="button"
              disabled={loadingModels}
              onClick={() => void handleLoadGeminiModels()}
              title="Fetch active Gemini models for your API key"
              className="px-2 py-1 rounded-lg border border-slate-900/15 dark:border-white/15 hover:bg-slate-900/5 dark:hover:bg-white/10 text-[10px] font-medium shrink-0"
            >
              {loadingModels ? '…' : 'List'}
            </button>
            <button
              type="button"
              disabled={testing !== null}
              onClick={() => void handleTest('gemini')}
              className="px-2 py-1 rounded-lg border border-indigo-400/40 hover:bg-indigo-500/15 text-[10.5px] font-medium shrink-0"
            >
              {testing === 'gemini' ? 'Testing…' : 'Test'}
            </button>
          </div>
          {keyStatus?.provider === 'gemini' && (
            <div
              className={`text-[10px] ${
                keyStatus.ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-500'
              }`}
            >
              {keyStatus.text}
            </div>
          )}
        </div>

        {/* OpenAI Key */}
        <div className="p-2 rounded-lg bg-slate-900/5 dark:bg-white/[0.03] border border-slate-900/10 dark:border-white/10 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold text-slate-800 dark:text-slate-200">
              OpenAI API Key (Optional)
            </span>
            {security?.hasApiKey && (
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                {security.apiKeyHint}
              </span>
            )}
          </div>
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={security?.hasApiKey ? 'Replace OpenAI key…' : 'sk-...'}
                className="w-full pr-8 pl-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 font-mono text-[11px] select-text-safe"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              disabled={savingKey || !apiKeyInput.trim()}
              onClick={() => void handleSaveKey()}
              className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white font-medium shrink-0"
            >
              {savingKey ? 'Saving…' : 'Save'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={preferences.ai.model}
              onChange={(e) =>
                void onUpdatePreferences({ ai: { ...preferences.ai, model: e.target.value } })
              }
              className="flex-1 px-2 py-1 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={testing !== null}
              onClick={() => void handleTest('openai')}
              className="px-2 py-1 rounded-lg border border-slate-900/15 dark:border-white/15 hover:bg-slate-900/5 dark:hover:bg-white/10 text-[10.5px] font-medium shrink-0"
            >
              {testing === 'openai' ? 'Testing…' : 'Test'}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer text-[10.5px]">
          <input
            type="checkbox"
            checked={preferences.ai.autoFallbackOn429}
            onChange={(e) =>
              void onUpdatePreferences({
                ai: { ...preferences.ai, autoFallbackOn429: e.target.checked },
              })
            }
            className="accent-indigo-500"
          />
          Auto-switch to Gemini if OpenAI hits 429 / quota limit
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Answer Tone</span>
            <select
              value={preferences.ai.responseTone ?? 'human'}
              onChange={(e) =>
                void onUpdatePreferences({
                  ai: { ...preferences.ai, responseTone: e.target.value as ResponseTone },
                })
              }
              className="w-full px-1.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
            >
              <option value="human">Humanized (Natural)</option>
              <option value="structured">Structured (Templates)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Length</span>
            <select
              value={preferences.ai.responseStyle}
              onChange={(e) =>
                void onUpdatePreferences({
                  ai: { ...preferences.ai, responseStyle: e.target.value as ResponseStyle },
                })
              }
              className="w-full px-1.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
            >
              <option value="concise">Short</option>
              <option value="balanced">Medium</option>
              <option value="detailed">Detailed</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Role</span>
            <input
              type="text"
              value={preferences.ai.targetRole}
              onChange={(e) =>
                void onUpdatePreferences({ ai: { ...preferences.ai, targetRole: e.target.value } })
              }
              className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-[10.5px] select-text-safe"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Level</span>
            <select
              value={preferences.ai.difficulty}
              onChange={(e) =>
                void onUpdatePreferences({
                  ai: { ...preferences.ai, difficulty: e.target.value as DifficultyLevel },
                })
              }
              className="w-full px-1.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
            >
              <option value="junior">Junior</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
              <option value="staff">Staff</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">OpenAI Base URL</span>
          <input
            type="text"
            value={preferences.ai.baseUrl}
            onChange={(e) =>
              void onUpdatePreferences({ ai: { ...preferences.ai, baseUrl: e.target.value } })
            }
            className="w-full px-2 py-1.5 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 font-mono text-[10.5px] select-text-safe"
          />
        </label>

        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
          Keys stored via: {security?.encryptionBackend}
        </div>

        {testResult && (
          <div
            className={`flex items-start gap-1.5 p-2 rounded-lg text-[10.5px] ${
              testResult.ok
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border border-emerald-500/25'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border border-rose-500/25'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>
              {testResult.ok
                ? `Connected to ${testResult.provider?.toUpperCase() || 'API'} (${testResult.model}, ${testResult.latencyMs} ms).`
                : testResult.error}
            </span>
          </div>
        )}
      </section>

      {/* Model & Token Usage Tracker */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <Activity className="w-4 h-4 text-emerald-500" />
            Model &amp; Token Usage (Session)
          </div>
          {usageSummary && usageSummary.sessionRequests > 0 && onResetUsage && (
            <button
              type="button"
              onClick={onResetUsage}
              className="text-[10px] px-2 py-0.5 rounded border border-slate-400/30 hover:bg-rose-500/10 hover:text-rose-500"
            >
              Reset
            </button>
          )}
        </div>

        {!usageSummary || usageSummary.sessionRequests === 0 ? (
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
            No AI calls made in this session yet. Ask a question to see the active model and token counts.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-lg p-1.5 bg-slate-900/5 dark:bg-white/[0.04]">
                <div className="text-[11px] font-bold font-mono text-slate-900 dark:text-white">
                  {usageSummary.sessionRequests}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400">Calls</div>
              </div>
              <div className="rounded-lg p-1.5 bg-slate-900/5 dark:bg-white/[0.04]">
                <div className="text-[11px] font-bold font-mono text-sky-600 dark:text-sky-300">
                  {usageSummary.sessionPromptTokens.toLocaleString()}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400">Input</div>
              </div>
              <div className="rounded-lg p-1.5 bg-slate-900/5 dark:bg-white/[0.04]">
                <div className="text-[11px] font-bold font-mono text-indigo-600 dark:text-indigo-300">
                  {usageSummary.sessionCompletionTokens.toLocaleString()}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400">Output</div>
              </div>
              <div className="rounded-lg p-1.5 bg-slate-900/5 dark:bg-white/[0.04]">
                <div className="text-[11px] font-bold font-mono text-emerald-600 dark:text-emerald-300">
                  {usageSummary.sessionTotalTokens.toLocaleString()}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400">Total</div>
              </div>
            </div>

            {usageSummary.lastModel && (
              <div className="text-[10px] text-slate-600 dark:text-slate-300">
                Last used:{' '}
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-300">
                  {usageSummary.lastProvider ? `${usageSummary.lastProvider} · ` : ''}
                  {usageSummary.lastModel}
                </span>
                {usageSummary.lastUsage && (
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {' '}
                    ({usageSummary.lastUsage.estimated ? '~' : ''}
                    {usageSummary.lastUsage.promptTokens}↑ / {usageSummary.lastUsage.completionTokens}↓)
                  </span>
                )}
              </div>
            )}

            <div className="space-y-1">
              {Object.values(usageSummary.byProviderModel)
                .sort((a, b) => b.totalTokens - a.totalTokens)
                .map((row) => (
                  <div
                    key={`${row.provider}::${row.model}`}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900/[0.03] dark:bg-white/[0.03] text-[10px] font-mono"
                  >
                    <span className="truncate text-slate-800 dark:text-slate-100">
                      {row.provider} · {row.model}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {row.totalTokens.toLocaleString()} tok ({row.requests})
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* Privacy & Screen Sharing */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            {security?.contentProtectionActive ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-500" />
            )}
            Privacy & Screen Sharing
          </div>
        </div>

        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-slate-800 dark:text-slate-100">Exclude overlay from capture</span>
          <input
            type="checkbox"
            checked={preferences.window.contentProtection}
            disabled={security ? !security.contentProtectionSupported : false}
            onChange={(e) =>
              void onUpdatePreferences({
                window: { ...preferences.window, contentProtection: e.target.checked },
              })
            }
            className="w-4 h-4 accent-indigo-500"
          />
        </label>

        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-slate-800 dark:text-slate-100">Exclude Private Notes window</span>
          <input
            type="checkbox"
            checked={preferences.window.notesContentProtection}
            disabled={security ? !security.contentProtectionSupported : false}
            onChange={(e) =>
              void onUpdatePreferences({
                window: { ...preferences.window, notesContentProtection: e.target.checked },
              })
            }
            className="w-4 h-4 accent-indigo-500"
          />
        </label>

        <button
          type="button"
          onClick={onToggleNotes}
          className="w-full py-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-medium"
        >
          Open / Toggle Private Notes Window
        </button>

        {security && (
          <div className="rounded-lg p-2 bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-amber-800 dark:text-amber-200 leading-relaxed">
            <strong>{security.platform} {security.osRelease}:</strong> {security.limitationNote}
          </div>
        )}

        <details className="text-[10.5px]">
          <summary className="cursor-pointer font-medium text-indigo-600 dark:text-indigo-300 select-none">
            OS Screen-Sharing Compatibility Matrix
          </summary>
          <div className="mt-2 space-y-1.5">
            {PLATFORM_COMPATIBILITY_MATRIX.map((row) => (
              <div
                key={row.os}
                className="p-2 rounded-lg bg-slate-900/5 dark:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between font-medium">
                  <span>{row.os}</span>
                  <span className="text-[9.5px] uppercase">{row.support}</span>
                </div>
                <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-300">{row.api}</div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">{row.notes}</p>
              </div>
            ))}
          </div>
        </details>
      </section>

      {/* Window & Display */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-2">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
          <Monitor className="w-4 h-4 text-indigo-500" />
          Overlay Display & Position
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span>Panel Opacity</span>
            <span className="font-mono">{preferences.window.opacity}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            value={preferences.window.opacity}
            onChange={(e) =>
              void onUpdatePreferences({
                window: { ...preferences.window, opacity: Number(e.target.value) },
              })
            }
            className="w-full overlay-slider"
          />
        </label>

        <div className="grid grid-cols-5 gap-1">
          {POSITION_PRESETS.map((pos) => (
            <button
              key={pos.id}
              type="button"
              onClick={() => onPositionWindow(pos.id)}
              title={pos.label}
              className="py-1.5 rounded-lg bg-slate-900/5 dark:bg-white/5 hover:bg-indigo-500/20 border border-slate-900/10 dark:border-white/10 text-[10.5px] font-medium"
            >
              {pos.short}
            </button>
          ))}
        </div>
      </section>

      {/* Keyboard Shortcuts */}
      <section className="rounded-xl p-3 bg-white/55 dark:bg-white/[0.045] border border-slate-900/10 dark:border-white/10 space-y-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
          <Keyboard className="w-4 h-4 text-indigo-500" />
          Global Shortcuts
        </div>
        {(security?.shortcutsStatus ?? []).map((sc) => (
          <div key={sc.id} className="flex items-center justify-between text-[10.5px]">
            <span className="text-slate-600 dark:text-slate-300">{sc.label}</span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-white/10 font-mono text-[10px]">
                {sc.displayKeys}
              </kbd>
              {!sc.registered && <span className="text-[9.5px] text-rose-500">Conflict</span>}
            </span>
          </div>
        ))}
      </section>

      {/* Clear All Data */}
      <section className="rounded-xl p-3 bg-rose-500/5 border border-rose-500/20 flex items-center justify-between gap-2">
        <div>
          <div className="font-medium text-rose-700 dark:text-rose-300">Clear All Local Data</div>
          <div className="text-[10px] text-slate-500">API key, notes, docs, transcripts, settings.</div>
        </div>
        {confirmClear ? (
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                setConfirmClear(false);
                void onClearAllData();
              }}
              className="px-2 py-1 rounded bg-rose-600 text-white text-[10.5px]"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="px-2 py-1 rounded bg-slate-500/20 text-[10.5px]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[10.5px]"
          >
            <Trash2 className="w-3 h-3" />
            Reset
          </button>
        )}
      </section>
    </div>
  );
};
