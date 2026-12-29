import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { DEFAULT_PREFERENCES, migrateGeminiModel } from '../../src/shared/constants';
import type {
  AppPreferences,
  CustomAIProvider,
  CustomKeyHint,
  DocumentSummary,
  PrivateNote,
  ProviderProtocol,
  TranscriptEntry,
  UploadedDocument,
} from '../../src/shared/types';

interface SecretStore {
  encrypted: boolean;
  apiKey?: string;
  geminiApiKey?: string;
  customKeys?: Record<string, string>;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class StorageService {
  private readonly baseDir: string;
  private readonly prefsPath: string;
  private readonly secretsPath: string;
  private readonly notesPath: string;
  private readonly docsPath: string;
  private readonly transcriptsPath: string;

  constructor() {
    this.baseDir = path.join(app.getPath('userData'), 'data');
    this.prefsPath = path.join(this.baseDir, 'preferences.json');
    this.secretsPath = path.join(this.baseDir, 'secrets.json');
    this.notesPath = path.join(this.baseDir, 'notes.json');
    this.docsPath = path.join(this.baseDir, 'documents.json');
    this.transcriptsPath = path.join(this.baseDir, 'transcripts.json');
  }

  public isEncryptionAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  public getEncryptionBackend(): string {
    if (!this.isEncryptionAvailable()) {
      return 'Local file storage (OS keyring unavailable)';
    }
    switch (process.platform) {
      case 'win32':
        return 'Windows DPAPI (Electron safeStorage)';
      case 'darwin':
        return 'macOS Keychain (Electron safeStorage)';
      case 'linux':
        try {
          return `Linux Secret Service (${safeStorage.getSelectedStorageBackend()})`;
        } catch {
          return 'Linux Secret Service (Electron safeStorage)';
        }
      default:
        return 'OS-backed safeStorage';
    }
  }

  public getPreferences(): AppPreferences {
    const stored = readJsonSafe<Partial<AppPreferences>>(this.prefsPath, {});
    return {
      window: {
        ...DEFAULT_PREFERENCES.window,
        ...(stored.window ?? {}),
        opacity: Math.min(
          100,
          Math.max(20, stored.window?.opacity ?? DEFAULT_PREFERENCES.window.opacity)
        ),
      },
      ai: {
        ...DEFAULT_PREFERENCES.ai,
        ...(stored.ai ?? {}),
        geminiModel: migrateGeminiModel(stored.ai?.geminiModel),
        customProviders: this.normalizeCustomProviders(stored.ai?.customProviders),
      },
      voice: {
        ...DEFAULT_PREFERENCES.voice,
        ...(stored.voice ?? {}),
        vadThreshold: Math.min(
          0.1,
          Math.max(0.005, stored.voice?.vadThreshold ?? DEFAULT_PREFERENCES.voice.vadThreshold)
        ),
        silencePauseMs: Math.min(
          3500,
          Math.max(600, stored.voice?.silencePauseMs ?? DEFAULT_PREFERENCES.voice.silencePauseMs)
        ),
        incompleteWaitMs: Math.min(
          5000,
          Math.max(
            800,
            stored.voice?.incompleteWaitMs ?? DEFAULT_PREFERENCES.voice.incompleteWaitMs
          )
        ),
      },
      onboardingDismissed: stored.onboardingDismissed ?? false,
    };
  }

  public savePreferences(next: AppPreferences): AppPreferences {
    const normalized: AppPreferences = {
      window: {
        ...DEFAULT_PREFERENCES.window,
        ...next.window,
        opacity: Math.min(100, Math.max(20, Math.round(next.window.opacity))),
      },
      ai: {
        ...DEFAULT_PREFERENCES.ai,
        ...next.ai,
        geminiModel: migrateGeminiModel(next.ai?.geminiModel),
        temperature: Math.min(1, Math.max(0, next.ai.temperature)),
        customProviders: this.normalizeCustomProviders(next.ai?.customProviders),
      },
      voice: {
        ...DEFAULT_PREFERENCES.voice,
        ...next.voice,
        vadThreshold: Math.min(0.1, Math.max(0.005, next.voice.vadThreshold)),
        silencePauseMs: Math.min(3500, Math.max(600, Math.round(next.voice.silencePauseMs))),
        incompleteWaitMs: Math.min(5000, Math.max(800, Math.round(next.voice.incompleteWaitMs))),
      },
      onboardingDismissed: Boolean(next.onboardingDismissed),
    };
    writeJsonAtomic(this.prefsPath, normalized);
    return normalized;
  }

  public getApiKey(): string | null {
    return this.readSecretField('apiKey') || process.env.OPENAI_API_KEY?.trim() || null;
  }

  public getGeminiApiKey(): string | null {
    return (
      this.readSecretField('geminiApiKey') ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      null
    );
  }

  public setApiKey(rawKey: string): { hasApiKey: boolean; hint: string } {
    this.writeSecretField('apiKey', this.cleanKey(rawKey));
    return {
      hasApiKey: Boolean(this.getApiKey()),
      hint: this.getApiKeyHint(),
    };
  }

  public setGeminiApiKey(rawKey: string): { hasGeminiKey: boolean; hint: string } {
    this.writeSecretField('geminiApiKey', this.cleanKey(rawKey));
    return {
      hasGeminiKey: Boolean(this.getGeminiApiKey()),
      hint: this.getGeminiKeyHint(),
    };
  }

  private cleanKey(raw: string): string {
    return String(raw ?? '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .replace(/\s+/g, '');
  }

  public getApiKeyHint(): string {
    return this.maskHint(this.getApiKey());
  }

  public getGeminiKeyHint(): string {
    return this.maskHint(this.getGeminiApiKey());
  }

  private readSecretField(field: 'apiKey' | 'geminiApiKey'): string | null {
    const store = readJsonSafe<SecretStore | null>(this.secretsPath, null);
    const val = store?.[field];
    if (!val) return null;
    if (store?.encrypted) {
      try {
        if (!this.isEncryptionAvailable()) return null;
        return safeStorage.decryptString(Buffer.from(val, 'base64'));
      } catch {
        return null;
      }
    }
    return val;
  }

  private normalizeCustomProviders(list: unknown): CustomAIProvider[] {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item): item is CustomAIProvider => Boolean(item && typeof item === 'object' && (item as CustomAIProvider).id))
      .map((item): CustomAIProvider => {
        const protocol: ProviderProtocol =
          item.protocol === 'anthropic' || item.protocol === 'gemini'
            ? item.protocol
            : 'openai-compatible';
        return {
          id: String(item.id),
          name: String(item.name || 'Custom AI').trim().slice(0, 60),
          protocol,
          baseUrl: String(item.baseUrl || '').trim(),
          model: String(item.model || '').trim(),
          enabled: item.enabled !== false,
        };
      })
      .slice(0, 20);
  }

  public getCustomKey(providerId: string): string | null {
    const store = readJsonSafe<SecretStore | null>(this.secretsPath, null);
    const val = store?.customKeys?.[providerId];
    if (!val) return null;
    if (store?.encrypted) {
      try {
        if (!this.isEncryptionAvailable()) return null;
        return safeStorage.decryptString(Buffer.from(val, 'base64'));
      } catch {
        return null;
      }
    }
    return val;
  }

  public setCustomKey(providerId: string, rawKey: string): CustomKeyHint {
    const cleaned = this.cleanKey(rawKey);
    const store = this.readPlainSecrets();
    if (!store.customKeys) store.customKeys = {};
    if (cleaned) store.customKeys[providerId] = cleaned;
    else delete store.customKeys[providerId];
    this.persistPlainSecrets(store);
    const saved = this.getCustomKey(providerId);
    return { hasKey: Boolean(saved), hint: this.maskHint(saved) };
  }

  public removeCustomKey(providerId: string): void {
    const store = this.readPlainSecrets();
    if (store.customKeys && providerId in store.customKeys) {
      delete store.customKeys[providerId];
      this.persistPlainSecrets(store);
    }
  }

  public getCustomKeyHints(): Record<string, CustomKeyHint> {
    const store = readJsonSafe<SecretStore | null>(this.secretsPath, null);
    const hints: Record<string, CustomKeyHint> = {};
    for (const id of Object.keys(store?.customKeys ?? {})) {
      const k = this.getCustomKey(id);
      hints[id] = { hasKey: Boolean(k), hint: this.maskHint(k) };
    }
    return hints;
  }

  private readPlainSecrets(): {
    apiKey?: string;
    geminiApiKey?: string;
    customKeys?: Record<string, string>;
  } {
    const raw = readJsonSafe<SecretStore | null>(this.secretsPath, null);
    const customKeys: Record<string, string> = {};
    for (const id of Object.keys(raw?.customKeys ?? {})) {
      const val = this.getCustomKey(id);
      if (val) customKeys[id] = val;
    }
    return {
      apiKey: this.readSecretField('apiKey') ?? undefined,
      geminiApiKey: this.readSecretField('geminiApiKey') ?? undefined,
      customKeys,
    };
  }

  private persistPlainSecrets(nextPlain: {
    apiKey?: string;
    geminiApiKey?: string;
    customKeys?: Record<string, string>;
  }): void {
    const customEntries = Object.entries(nextPlain.customKeys ?? {}).filter(([, v]) => Boolean(v));
    if (!nextPlain.apiKey && !nextPlain.geminiApiKey && customEntries.length === 0) {
      if (fs.existsSync(this.secretsPath)) fs.unlinkSync(this.secretsPath);
      return;
    }

    const encryptVal = (val: string, doEncrypt: boolean) =>
      doEncrypt ? safeStorage.encryptString(val).toString('base64') : val;

    let encryptNow = this.isEncryptionAvailable();
    const buildStore = (doEncrypt: boolean): SecretStore => {
      const customKeys: Record<string, string> = {};
      for (const [id, v] of customEntries) customKeys[id] = encryptVal(v, doEncrypt);
      return {
        encrypted: doEncrypt,
        ...(nextPlain.apiKey ? { apiKey: encryptVal(nextPlain.apiKey, doEncrypt) } : {}),
        ...(nextPlain.geminiApiKey ? { geminiApiKey: encryptVal(nextPlain.geminiApiKey, doEncrypt) } : {}),
        ...(customEntries.length > 0 ? { customKeys } : {}),
      };
    };

    try {
      writeJsonAtomic(this.secretsPath, buildStore(encryptNow));
    } catch {
      encryptNow = false;
      writeJsonAtomic(this.secretsPath, buildStore(false));
    }
  }

  private writeSecretField(field: 'apiKey' | 'geminiApiKey', trimmed: string): void {
    const nextPlain = this.readPlainSecrets();
    if (trimmed) nextPlain[field] = trimmed;
    else delete nextPlain[field];
    this.persistPlainSecrets(nextPlain);
  }

  private maskHint(key: string | null): string {
    if (!key) return '';
    if (key.length <= 10) return '••••';
    return `${key.slice(0, 5)}…${key.slice(-4)}`;
  }

  public getNotes(): PrivateNote[] {
    const raw = readJsonSafe<{ encrypted?: boolean; payload?: string; items?: PrivateNote[] }>(
      this.notesPath,
      { items: [] }
    );
    if (raw.encrypted && raw.payload) {
      try {
        if (!this.isEncryptionAvailable()) return [];
        const json = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'));
        return JSON.parse(json) as PrivateNote[];
      } catch {
        return [];
      }
    }
    return Array.isArray(raw.items) ? raw.items : [];
  }

  public saveNotes(notes: PrivateNote[]): PrivateNote[] {
    const sanitized = notes.map((note) => ({
      id: String(note.id),
      title: String(note.title || 'Untitled Note').slice(0, 140),
      content: String(note.content ?? '').slice(0, 50_000),
      updatedAt: note.updatedAt || new Date().toISOString(),
      pinned: Boolean(note.pinned),
    }));

    if (this.isEncryptionAvailable()) {
      const payload = safeStorage.encryptString(JSON.stringify(sanitized)).toString('base64');
      writeJsonAtomic(this.notesPath, { encrypted: true, payload });
    } else {
      writeJsonAtomic(this.notesPath, { encrypted: false, items: sanitized });
    }
    return sanitized;
  }

  public getDocuments(): UploadedDocument[] {
    const raw = readJsonSafe<{ encrypted?: boolean; payload?: string; items?: UploadedDocument[] }>(
      this.docsPath,
      { items: [] }
    );
    if (raw.encrypted && raw.payload) {
      try {
        if (!this.isEncryptionAvailable()) return [];
        const json = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'));
        return JSON.parse(json) as UploadedDocument[];
      } catch {
        return [];
      }
    }
    return Array.isArray(raw.items) ? raw.items : [];
  }

  public getDocumentSummaries(): DocumentSummary[] {
    return this.getDocuments().map(({ content: _content, ...summary }) => summary);
  }

  public saveDocuments(docs: UploadedDocument[]): DocumentSummary[] {
    if (this.isEncryptionAvailable()) {
      const payload = safeStorage.encryptString(JSON.stringify(docs)).toString('base64');
      writeJsonAtomic(this.docsPath, { encrypted: true, payload });
    } else {
      writeJsonAtomic(this.docsPath, { encrypted: false, items: docs });
    }
    return docs.map(({ content: _content, ...summary }) => summary);
  }

  public getTranscripts(): TranscriptEntry[] {
    const raw = readJsonSafe<{ encrypted?: boolean; payload?: string; items?: TranscriptEntry[] }>(
      this.transcriptsPath,
      { items: [] }
    );
    if (raw.encrypted && raw.payload) {
      try {
        if (!this.isEncryptionAvailable()) return [];
        const json = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'));
        return JSON.parse(json) as TranscriptEntry[];
      } catch {
        return [];
      }
    }
    return Array.isArray(raw.items) ? raw.items : [];
  }

  public saveTranscripts(entries: TranscriptEntry[]): void {
    const capped = entries.slice(-200);
    if (this.isEncryptionAvailable()) {
      const payload = safeStorage.encryptString(JSON.stringify(capped)).toString('base64');
      writeJsonAtomic(this.transcriptsPath, { encrypted: true, payload });
    } else {
      writeJsonAtomic(this.transcriptsPath, { encrypted: false, items: capped });
    }
  }

  public clearTranscripts(): void {
    if (fs.existsSync(this.transcriptsPath)) {
      fs.unlinkSync(this.transcriptsPath);
    }
  }

  public clearAllData(): void {
    for (const file of [
      this.prefsPath,
      this.secretsPath,
      this.notesPath,
      this.docsPath,
      this.transcriptsPath,
    ]) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  }
}
