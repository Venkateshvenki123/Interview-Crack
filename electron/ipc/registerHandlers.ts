import { app, ipcMain, systemPreferences } from 'electron';
import type {
  AIAskRequest,
  AIConfig,
  AppPreferences,
  MicPermissionResult,
  PrivateNote,
  WindowPositionPreset,
} from '../../src/shared/types';
import type { DocumentService } from '../services/documentService';
import type { OpenAIService } from '../services/openaiService';
import type { ShortcutsService } from '../services/shortcutsService';
import type { StorageService } from '../services/storageService';
import type { VoiceServer } from '../services/voiceServer';
import { detectContentProtectionSupport, type WindowManager } from '../services/windowManager';

interface HandlerDeps {
  storage: StorageService;
  windowManager: WindowManager;
  shortcuts: ShortcutsService;
  documents: DocumentService;
  openai: OpenAIService;
  voiceServer: VoiceServer;
}

export function registerIpcHandlers(deps: HandlerDeps): void {
  const { storage, windowManager, shortcuts, documents, openai, voiceServer } = deps;

  ipcMain.handle('preferences:get', () => storage.getPreferences());

  ipcMain.handle('preferences:update', (_event, partial: Partial<AppPreferences>) => {
    const current = storage.getPreferences();
    const next: AppPreferences = {
      window: { ...current.window, ...(partial.window ?? {}) },
      ai: { ...current.ai, ...(partial.ai ?? {}) },
      voice: { ...current.voice, ...(partial.voice ?? {}) },
      onboardingDismissed:
        partial.onboardingDismissed !== undefined
          ? partial.onboardingDismissed
          : current.onboardingDismissed,
    };
    const saved = storage.savePreferences(next);
    windowManager.applyWindowPreferences(saved.window);
    if (!saved.voice.saveTranscriptsLocally) {
      storage.clearTranscripts();
    }
    return saved;
  });

  ipcMain.handle('security:status', () => {
    const report = detectContentProtectionSupport();
    return {
      platform: process.platform,
      osVersion: report.osVersion,
      osRelease: report.osRelease,
      contentProtectionSupported: report.supported,
      contentProtectionActive: windowManager.isProtectionActive(),
      notesProtectionActive: windowManager.isNotesProtectionActive(),
      captureExclusionMechanism: report.mechanism,
      limitationNote: report.limitationNote,
      safeStorageAvailable: storage.isEncryptionAvailable(),
      encryptionBackend: storage.getEncryptionBackend(),
      hasApiKey: Boolean(storage.getApiKey()),
      apiKeyHint: storage.getApiKeyHint(),
      hasGeminiKey: Boolean(storage.getGeminiApiKey()),
      geminiKeyHint: storage.getGeminiKeyHint(),
      customKeyHints: storage.getCustomKeyHints(),
      shortcutsStatus: shortcuts.getStatus(),
    };
  });

  // Window controls
  ipcMain.handle('window:position', (_event, preset: WindowPositionPreset) => {
    windowManager.positionMainWindow(preset);
  });
  ipcMain.handle('window:hide', () => windowManager.getMainWindow()?.hide());
  ipcMain.handle('window:minimize', () => windowManager.getMainWindow()?.minimize());
  ipcMain.handle('window:toggle-notes', async () => windowManager.toggleNotesWindow());
  ipcMain.handle('window:hide-notes', () => windowManager.getNotesWindow()?.hide());
  ipcMain.handle('app:quit', () => app.quit());

  // Voice & Microphone Permissions
  ipcMain.handle('voice:get-session', () => voiceServer.getSessionInfo());
  ipcMain.handle('voice:list-transcripts', () => voiceServer.getTranscripts());
  ipcMain.handle('voice:clear-transcripts', () => {
    voiceServer.clearTranscripts();
    voiceServer.clearContext();
    return { ok: true };
  });

  ipcMain.handle('voice:request-mic-permission', async (): Promise<MicPermissionResult> => {
    if (process.platform === 'darwin') {
      const status = systemPreferences.getMediaAccessStatus('microphone');
      if (status === 'granted') {
        return { granted: true, status };
      }
      if (status === 'denied' || status === 'restricted') {
        return {
          granted: false,
          status,
          message:
            'Microphone access is denied in macOS System Settings → Privacy & Security → Microphone. Enable Interview Companion and retry.',
        };
      }
      const granted = await systemPreferences.askForMediaAccess('microphone');
      return {
        granted,
        status: granted ? 'granted' : 'denied',
        message: granted ? undefined : 'Microphone permission was declined.',
      };
    }
    // On Windows/Linux, Chromium prompts & our session handler permits our own local origin
    return { granted: true, status: 'prompt' };
  });

  // API key & AI
  ipcMain.handle('secrets:set-api-key', (_event, key: string) => {
    try {
      const result = storage.setApiKey(String(key ?? ''));
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to store API key.' };
    }
  });

  ipcMain.handle('secrets:set-gemini-key', (_event, key: string) => {
    try {
      const result = storage.setGeminiApiKey(String(key ?? ''));
      return { ok: true, data: result };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to store Gemini API key.',
      };
    }
  });

  ipcMain.handle('secrets:set-custom-key', (_event, providerId: string, key: string) => {
    try {
      const result = storage.setCustomKey(String(providerId), String(key ?? ''));
      return { ok: true, data: result };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to store provider API key.',
      };
    }
  });

  ipcMain.handle('secrets:remove-custom-key', (_event, providerId: string) => {
    storage.removeCustomKey(String(providerId));
    return { ok: true };
  });

  ipcMain.handle(
    'ai:test-connection',
    async (
      _event,
      override?: Partial<AIConfig>,
      targetProvider?: 'openai' | 'gemini' | 'custom',
      customProviderId?: string
    ) => {
      return openai.testConnection(override, targetProvider, customProviderId);
    }
  );

  ipcMain.handle('ai:list-gemini-models', async () => {
    return openai.listGeminiModels();
  });

  ipcMain.handle('ai:ask', async (event, req: AIAskRequest) => {
    await openai.streamAnswer(event.sender, req);
  });

  ipcMain.handle('ai:abort', (_event, requestId?: string) => {
    openai.abort(requestId);
  });

  ipcMain.handle('ai:get-usage', () => openai.getUsageSummary());
  ipcMain.handle('ai:reset-usage', () => openai.resetUsageSummary());

  // Documents
  ipcMain.handle('documents:list', () => storage.getDocumentSummaries());

  ipcMain.handle('documents:upload', async (_event, category: 'resume' | 'prep') => {
    try {
      const doc = await documents.pickAndImport(windowManager.getMainWindow(), category);
      return { ok: true, data: doc };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to import document.',
      };
    }
  });

  ipcMain.handle('documents:remove', (_event, id: string) => documents.remove(String(id)));

  // Private Notes
  ipcMain.handle('notes:list', () => storage.getNotes());
  ipcMain.handle('notes:save', (_event, notes: PrivateNote[]) => {
    const saved = storage.saveNotes(Array.isArray(notes) ? notes : []);
    windowManager.broadcastNotes(saved);
    return saved;
  });

  // Reset all data
  ipcMain.handle('storage:clear-all', () => {
    voiceServer.clearTranscripts();
    voiceServer.clearContext();
    storage.clearAllData();
    const defaults = storage.getPreferences();
    windowManager.applyWindowPreferences(defaults.window);
    windowManager.broadcastNotes([]);
    return { ok: true };
  });
}
