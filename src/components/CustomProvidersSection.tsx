import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { CUSTOM_PROVIDER_PRESETS } from '@shared/constants';
import type {
  ConnectionTestResult,
  CustomAIProvider,
  CustomKeyHint,
  ProviderProtocol,
} from '@shared/types';

interface CustomProvidersSectionProps {
  providers: CustomAIProvider[];
  keyHints: Record<string, CustomKeyHint>;
  onChangeProviders: (next: CustomAIProvider[]) => Promise<void>;
  onSaveCustomKey: (providerId: string, key: string) => Promise<boolean>;
  onRemoveCustomKey: (providerId: string) => Promise<void>;
  onTestCustomProvider: (providerId: string) => Promise<ConnectionTestResult>;
  onTestResult: (result: ConnectionTestResult) => void;
}

export const CustomProvidersSection: React.FC<CustomProvidersSectionProps> = ({
  providers,
  keyHints,
  onChangeProviders,
  onSaveCustomKey,
  onRemoveCustomKey,
  onTestCustomProvider,
  onTestResult,
}) => {
  const [presetId, setPresetId] = useState(CUSTOM_PROVIDER_PRESETS[0].id);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleAdd = async () => {
    const preset = CUSTOM_PROVIDER_PRESETS.find((p) => p.id === presetId) ?? CUSTOM_PROVIDER_PRESETS[0];
    const nextItem: CustomAIProvider = {
      id: crypto.randomUUID(),
      name: preset.id === 'custom' ? 'Custom AI' : preset.label.split(' (')[0],
      protocol: preset.protocol,
      baseUrl: preset.baseUrl,
      model: preset.model,
      enabled: true,
    };
    await onChangeProviders([...providers, nextItem]);
  };

  const handlePatch = (id: string, patch: Partial<CustomAIProvider>) => {
    void onChangeProviders(providers.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= providers.length) return;
    const copy = [...providers];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    void onChangeProviders(copy);
  };

  const handleDelete = async (id: string) => {
    await onRemoveCustomKey(id);
    await onChangeProviders(providers.filter((p) => p.id !== id));
  };

  const handleSaveKey = async (id: string) => {
    const draft = keyDrafts[id] ?? '';
    if (!draft.trim()) return;
    setBusyId(id);
    try {
      const ok = await onSaveCustomKey(id, draft);
      if (ok) {
        setKeyDrafts((prev) => ({ ...prev, [id]: '' }));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (id: string) => {
    setBusyId(id);
    try {
      const draft = keyDrafts[id] ?? '';
      if (draft.trim()) {
        const saved = await onSaveCustomKey(id, draft);
        if (!saved) return;
        setKeyDrafts((prev) => ({ ...prev, [id]: '' }));
      }
      const res = await onTestCustomProvider(id);
      onTestResult(res);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-2 rounded-lg bg-violet-500/5 border border-violet-400/25 space-y-2">
      <div className="space-y-0.5">
        <div className="text-[10.5px] font-semibold text-violet-700 dark:text-violet-200">
          Custom / Free AI Failover Pool (Groq, OpenRouter, Claude, Grok, Ollama…)
        </div>
        <p className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug">
          Tried in priority order (#1 → #2 → …). When any model hits rate limit, quota, or 503,
          the app automatically switches to the next enabled provider.
        </p>
      </div>

      {/* Add Preset Row */}
      <div className="flex gap-1.5">
        <select
          value={presetId}
          onChange={(e) => setPresetId(e.target.value)}
          className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-slate-900 dark:text-slate-100 text-[10.5px]"
        >
          {CUSTOM_PROVIDER_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label} — {preset.note}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void handleAdd()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10.5px] font-medium shrink-0"
        >
          <Plus className="w-3 h-3" />
          Add
        </button>
      </div>

      {/* Provider Cards */}
      {providers.length === 0 ? (
        <div className="text-[10px] text-slate-500 dark:text-slate-400 text-center py-1.5 border border-dashed border-slate-400/30 rounded-lg">
          No custom providers added yet. Add Groq, OpenRouter, Claude, Grok, or a local model above.
        </div>
      ) : (
        <div className="space-y-2">
          {providers.map((p, idx) => {
            const hint = keyHints[p.id];
            const draft = keyDrafts[p.id] ?? '';
            return (
              <div
                key={p.id}
                className="p-2 rounded-lg bg-white/55 dark:bg-slate-950/45 border border-slate-900/10 dark:border-white/10 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-[9.5px] font-mono px-1 rounded bg-violet-500/20 text-violet-700 dark:text-violet-200 shrink-0">
                      #{idx + 1}
                    </span>
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => handlePatch(p.id, { enabled: e.target.checked })}
                      title="Enable in failover chain"
                      className="accent-violet-500 shrink-0"
                    />
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => handlePatch(p.id, { name: e.target.value })}
                      className="min-w-0 flex-1 bg-transparent font-semibold text-[11px] focus:outline-none border-b border-transparent focus:border-violet-400 select-text-safe"
                    />
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move up (higher priority)"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === providers.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move down"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-200 disabled:opacity-25"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(p.id)}
                      title="Remove provider"
                      className="p-0.5 rounded text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <select
                    value={p.protocol}
                    onChange={(e) =>
                      handlePatch(p.id, { protocol: e.target.value as ProviderProtocol })
                    }
                    className="px-1.5 py-1 rounded bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 text-[10px]"
                  >
                    <option value="openai-compatible">OpenAI API</option>
                    <option value="anthropic">Claude API</option>
                    <option value="gemini">Gemini API</option>
                  </select>
                  <input
                    type="text"
                    value={p.model}
                    onChange={(e) => handlePatch(p.id, { model: e.target.value })}
                    placeholder="Model ID"
                    className="col-span-2 px-1.5 py-1 rounded bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 font-mono text-[10px] select-text-safe"
                  />
                </div>

                <input
                  type="text"
                  value={p.baseUrl}
                  onChange={(e) => handlePatch(p.id, { baseUrl: e.target.value })}
                  placeholder="https://api.groq.com/openai/v1"
                  className="w-full px-1.5 py-1 rounded bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 font-mono text-[10px] select-text-safe"
                />

                <div className="flex items-center gap-1">
                  <input
                    type="password"
                    value={draft}
                    onChange={(e) => setKeyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder={
                      hint?.hasKey
                        ? `Saved (${hint.hint}) — paste to replace`
                        : 'API key (blank OK for local Ollama)'
                    }
                    className="flex-1 min-w-0 px-1.5 py-1 rounded bg-white/75 dark:bg-slate-950/60 border border-slate-900/15 dark:border-white/15 font-mono text-[10px] select-text-safe"
                  />
                  <button
                    type="button"
                    disabled={busyId === p.id || !draft.trim()}
                    onClick={() => void handleSaveKey(p.id)}
                    className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[10px] font-medium shrink-0"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void handleTest(p.id)}
                    className="px-2 py-1 rounded border border-violet-400/40 hover:bg-violet-500/15 text-[10px] font-medium shrink-0"
                  >
                    {busyId === p.id ? '…' : 'Test'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
