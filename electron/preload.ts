import { contextBridge, ipcRenderer } from 'electron';
import type {
  AIAskRequest,
  AIConfig,
  AIStreamEvent,
  AIUsageSummary,
  AppPreferences,
  ConnectionTestResult,
  CustomKeyHint,
  DocumentSummary,
  IPCResult,
  MicPermissionResult,
  PrivateNote,
  SecurityStatus,
  TranscriptEntry,
  VoiceSessionInfo,
  WindowPositionPreset,
} from '../src/shared/types';

export interface InterviewCompanionAPI {
  getPreferences: () => Promise<AppPreferences>;
  updatePreferences: (partial: Partial<AppPreferences>) => Promise<AppPreferences>;
  onPreferencesUpdated: (callback: (prefs: AppPreferences) => void) => () => void;

  getSecurityStatus: () => Promise<SecurityStatus>;

  positionWindow: (preset: WindowPositionPreset) => Promise<void>;
  hideWindow: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleNotesWindow: () => Promise<boolean>;
  hideNotesWindow: () => Promise<void>;
  quitApp: () => Promise<void>;

  getVoiceSession: () => Promise<VoiceSessionInfo>;
  listTranscripts: () => Promise<TranscriptEntry[]>;
  clearTranscripts: () => Promise<IPCResult>;
  requestMicPermission: () => Promise<MicPermissionResult>;
  onVoiceToggleShortcut: (callback: () => void) => () => void;

  setApiKey: (key: string) => Promise<IPCResult<{ hasApiKey: boolean; hint: string }>>;
  setGeminiApiKey: (key: string) => Promise<IPCResult<{ hasGeminiKey: boolean; hint: string }>>;
  setCustomKey: (providerId: string, key: string) => Promise<IPCResult<CustomKeyHint>>;
  removeCustomKey: (providerId: string) => Promise<IPCResult>;
  testConnection: (
    override?: Partial<AIConfig>,
    targetProvider?: 'openai' | 'gemini' | 'custom',
    customProviderId?: string
  ) => Promise<ConnectionTestResult>;
  listGeminiModels: () => Promise<{ ok: boolean; models: string[]; error?: string }>;
  askAI: (req: AIAskRequest) => Promise<void>;
  abortAI: (requestId?: string) => Promise<void>;
  getUsageSummary: () => Promise<AIUsageSummary>;
  resetUsageSummary: () => Promise<AIUsageSummary>;
  onAIStreamEvent: (callback: (event: AIStreamEvent) => void) => () => void;

  listDocuments: () => Promise<DocumentSummary[]>;
  uploadDocument: (category: 'resume' | 'prep') => Promise<IPCResult<DocumentSummary | null>>;
  removeDocument: (id: string) => Promise<DocumentSummary[]>;

  listNotes: () => Promise<PrivateNote[]>;
  saveNotes: (notes: PrivateNote[]) => Promise<PrivateNote[]>;
  onNotesUpdated: (callback: (notes: PrivateNote[]) => void) => () => void;

  clearAllData: () => Promise<IPCResult>;
}

const api: InterviewCompanionAPI = {
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  updatePreferences: (partial) => ipcRenderer.invoke('preferences:update', partial),
  onPreferencesUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, prefs: AppPreferences) => callback(prefs);
    ipcRenderer.on('preferences:updated', listener);
    return () => ipcRenderer.removeListener('preferences:updated', listener);
  },

  getSecurityStatus: () => ipcRenderer.invoke('security:status'),

  positionWindow: (preset) => ipcRenderer.invoke('window:position', preset),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleNotesWindow: () => ipcRenderer.invoke('window:toggle-notes'),
  hideNotesWindow: () => ipcRenderer.invoke('window:hide-notes'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  getVoiceSession: () => ipcRenderer.invoke('voice:get-session'),
  listTranscripts: () => ipcRenderer.invoke('voice:list-transcripts'),
  clearTranscripts: () => ipcRenderer.invoke('voice:clear-transcripts'),
  requestMicPermission: () => ipcRenderer.invoke('voice:request-mic-permission'),
  onVoiceToggleShortcut: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('voice:toggle-shortcut', listener);
    return () => ipcRenderer.removeListener('voice:toggle-shortcut', listener);
  },

  setApiKey: (key) => ipcRenderer.invoke('secrets:set-api-key', key),
  setGeminiApiKey: (key) => ipcRenderer.invoke('secrets:set-gemini-key', key),
  setCustomKey: (providerId, key) => ipcRenderer.invoke('secrets:set-custom-key', providerId, key),
  removeCustomKey: (providerId) => ipcRenderer.invoke('secrets:remove-custom-key', providerId),
  testConnection: (override, targetProvider, customProviderId) =>
    ipcRenderer.invoke('ai:test-connection', override, targetProvider, customProviderId),
  listGeminiModels: () => ipcRenderer.invoke('ai:list-gemini-models'),
  askAI: (req) => ipcRenderer.invoke('ai:ask', req),
  abortAI: (requestId) => ipcRenderer.invoke('ai:abort', requestId),
  getUsageSummary: () => ipcRenderer.invoke('ai:get-usage'),
  resetUsageSummary: () => ipcRenderer.invoke('ai:reset-usage'),
  onAIStreamEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AIStreamEvent) => callback(data);
    ipcRenderer.on('ai:stream-event', listener);
    return () => ipcRenderer.removeListener('ai:stream-event', listener);
  },

  listDocuments: () => ipcRenderer.invoke('documents:list'),
  uploadDocument: (category) => ipcRenderer.invoke('documents:upload', category),
  removeDocument: (id) => ipcRenderer.invoke('documents:remove', id),

  listNotes: () => ipcRenderer.invoke('notes:list'),
  saveNotes: (notes) => ipcRenderer.invoke('notes:save', notes),
  onNotesUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, notes: PrivateNote[]) => callback(notes);
    ipcRenderer.on('notes:updated', listener);
    return () => ipcRenderer.removeListener('notes:updated', listener);
  },

  clearAllData: () => ipcRenderer.invoke('storage:clear-all'),
};

contextBridge.exposeInMainWorld('interviewAPI', api);
