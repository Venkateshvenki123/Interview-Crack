import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, screen } from 'electron';
import type { WindowPositionPreset, WindowPreferences } from '../../src/shared/types';
import type { StorageService } from './storageService';

export interface PlatformProtectionReport {
  supported: boolean;
  mechanism: string;
  limitationNote: string;
  osVersion: string;
  osRelease: string;
}

export function detectContentProtectionSupport(): PlatformProtectionReport {
  const release = os.release();
  const version = typeof os.version === 'function' ? os.version() : process.platform;

  if (process.platform === 'win32') {
    const parts = release.split('.').map((n) => Number.parseInt(n, 10));
    const build = parts[2] ?? 0;
    if (build >= 19041) {
      return {
        supported: true,
        mechanism: 'SetWindowDisplayAffinity (WDA_EXCLUDEFROMCAPTURE)',
        limitationNote:
          'Supported on Windows 10 (2004+) and Windows 11. Excludes the window from standard OS capture APIs. Hardware capture cards or privileged drivers may still capture it.',
        osVersion: version,
        osRelease: release,
      };
    }
    return {
      supported: true,
      mechanism: 'SetWindowDisplayAffinity (WDA_MONITOR)',
      limitationNote:
        'Older Windows build detected (below 19041). Capture exclusion shows a black rectangle instead of hiding the window cleanly.',
      osVersion: version,
      osRelease: release,
    };
  }

  if (process.platform === 'darwin') {
    const major = Number.parseInt(release.split('.')[0] ?? '0', 10);
    if (major >= 24) {
      return {
        supported: true,
        mechanism: 'NSWindow.sharingType = NSWindowSharingNone',
        limitationNote:
          'macOS 15+ apps using ScreenCaptureKit may handle NSWindowSharingNone differently than legacy Quartz capture. Verify with your meeting app before relying on exclusion.',
        osVersion: version,
        osRelease: release,
      };
    }
    return {
      supported: true,
      mechanism: 'NSWindow.sharingType = NSWindowSharingNone',
      limitationNote:
        'Supported for standard macOS screen-sharing APIs. Always double-check in a preview test when sharing your full screen.',
      osVersion: version,
      osRelease: release,
    };
  }

  return {
    supported: false,
    mechanism: 'Unavailable on this OS',
    limitationNote:
      'Electron content protection (setContentProtection) is not supported on Linux (X11/Wayland). Treat all windows as visible during screen sharing.',
    osVersion: version,
    osRelease: release,
  };
}

export class WindowManager {
  private mainWindow: BrowserWindow | null = null;
  private notesWindow: BrowserWindow | null = null;
  private readonly storage: StorageService;
  private readonly preloadPath: string;
  private readonly loadWindowUrl: (win: BrowserWindow, hash?: string) => Promise<void>;
  private readonly onStateChange: () => void;
  private protectionActive = false;
  private notesProtectionActive = false;
  private saveBoundsTimer: NodeJS.Timeout | null = null;
  private saveNotesBoundsTimer: NodeJS.Timeout | null = null;

  constructor(options: {
    storage: StorageService;
    preloadPath: string;
    loadWindowUrl: (win: BrowserWindow, hash?: string) => Promise<void>;
    onStateChange: () => void;
  }) {
    this.storage = options.storage;
    this.preloadPath = options.preloadPath;
    this.loadWindowUrl = options.loadWindowUrl;
    this.onStateChange = options.onStateChange;
  }

  public getMainWindow(): BrowserWindow | null {
    return this.mainWindow;
  }

  public getNotesWindow(): BrowserWindow | null {
    return this.notesWindow;
  }

  public isProtectionActive(): boolean {
    return this.protectionActive;
  }

  public isNotesProtectionActive(): boolean {
    return this.notesProtectionActive;
  }

  private getAppIconPath(): string | undefined {
    const candidate = path.join(app.getAppPath(), 'build', 'icon.png');
    return fs.existsSync(candidate) ? candidate : undefined;
  }

  public async createMainWindow(): Promise<BrowserWindow> {
    const prefs = this.storage.getPreferences();
    const workArea = screen.getPrimaryDisplay().workArea;

    const defaultWidth = 490;
    const defaultHeight = 720;
    const validBounds = this.clampBounds(
      prefs.window.bounds ?? {
        x: workArea.x + workArea.width - defaultWidth - 24,
        y: workArea.y + 28,
        width: defaultWidth,
        height: Math.min(defaultHeight, workArea.height - 56),
      }
    );

    const win = new BrowserWindow({
      x: validBounds.x,
      y: validBounds.y,
      width: validBounds.width,
      height: validBounds.height,
      minWidth: 360,
      minHeight: 460,
      frame: false,
      transparent: true,
      alwaysOnTop: prefs.window.alwaysOnTop,
      resizable: true,
      hasShadow: true,
      roundedCorners: true,
      vibrancy: process.platform === 'darwin' ? 'under-window' : undefined,
      visualEffectState: process.platform === 'darwin' ? 'active' : undefined,
      backgroundColor: '#00000000',
      icon: this.getAppIconPath(),
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.mainWindow = win;
    this.applyWindowProtection(win, prefs.window.contentProtection, 'main');
    this.applyAlwaysOnTop(win, prefs.window.alwaysOnTop);

    win.on('move', () => this.scheduleSaveBounds());
    win.on('resize', () => this.scheduleSaveBounds());
    win.on('closed', () => {
      this.mainWindow = null;
      if (this.notesWindow && !this.notesWindow.isDestroyed()) {
        this.notesWindow.close();
      }
    });

    await this.loadWindowUrl(win);
    return win;
  }

  public async toggleNotesWindow(): Promise<boolean> {
    if (this.notesWindow && !this.notesWindow.isDestroyed()) {
      if (this.notesWindow.isVisible()) {
        this.notesWindow.hide();
        return false;
      }
      this.notesWindow.show();
      this.notesWindow.focus();
      return true;
    }

    const prefs = this.storage.getPreferences();
    const workArea = screen.getPrimaryDisplay().workArea;
    const bounds = this.clampBounds(
      prefs.window.notesBounds ?? {
        x: Math.max(workArea.x + 24, workArea.x + workArea.width - 870),
        y: workArea.y + 44,
        width: 340,
        height: 440,
      }
    );

    const win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 260,
      minHeight: 260,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: true,
      hasShadow: true,
      roundedCorners: true,
      backgroundColor: '#00000000',
      icon: this.getAppIconPath(),
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.notesWindow = win;
    this.applyWindowProtection(win, prefs.window.notesContentProtection, 'notes');
    this.applyAlwaysOnTop(win, true);

    win.on('move', () => this.scheduleSaveNotesBounds());
    win.on('resize', () => this.scheduleSaveNotesBounds());
    win.on('closed', () => {
      this.notesWindow = null;
      this.notesProtectionActive = false;
      this.onStateChange();
    });

    await this.loadWindowUrl(win, 'notes');
    this.onStateChange();
    return true;
  }

  public toggleMainVisibility(): boolean {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return false;
    if (this.mainWindow.isVisible()) {
      this.mainWindow.hide();
      return false;
    }
    this.mainWindow.show();
    this.mainWindow.focus();
    return true;
  }

  public sendVoiceToggle(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      if (!this.mainWindow.isVisible()) {
        this.mainWindow.show();
      }
      this.mainWindow.webContents.send('voice:toggle-shortcut');
    }
  }

  public positionMainWindow(preset: WindowPositionPreset): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    const bounds = this.mainWindow.getBounds();
    const wa = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y }).workArea;
    const pad = 20;

    let x = bounds.x;
    let y = bounds.y;
    switch (preset) {
      case 'top-left':
        x = wa.x + pad;
        y = wa.y + pad;
        break;
      case 'top-right':
        x = wa.x + wa.width - bounds.width - pad;
        y = wa.y + pad;
        break;
      case 'bottom-left':
        x = wa.x + pad;
        y = wa.y + wa.height - bounds.height - pad;
        break;
      case 'bottom-right':
        x = wa.x + wa.width - bounds.width - pad;
        y = wa.y + wa.height - bounds.height - pad;
        break;
      case 'center':
        x = wa.x + Math.round((wa.width - bounds.width) / 2);
        y = wa.y + Math.round((wa.height - bounds.height) / 2);
        break;
    }

    this.mainWindow.setPosition(x, y, true);
    if (!this.mainWindow.isVisible()) this.mainWindow.show();
    this.scheduleSaveBounds();
  }

  public applyWindowPreferences(windowPrefs: WindowPreferences): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.applyAlwaysOnTop(this.mainWindow, windowPrefs.alwaysOnTop);
      this.applyWindowProtection(this.mainWindow, windowPrefs.contentProtection, 'main');
    }
    if (this.notesWindow && !this.notesWindow.isDestroyed()) {
      this.applyWindowProtection(this.notesWindow, windowPrefs.notesContentProtection, 'notes');
    }
    this.broadcastPreferences();
    this.onStateChange();
  }

  public broadcastPreferences(): void {
    const prefs = this.storage.getPreferences();
    for (const win of [this.mainWindow, this.notesWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send('preferences:updated', prefs);
      }
    }
  }

  public broadcastNotes(notesJson?: unknown): void {
    for (const win of [this.mainWindow, this.notesWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send('notes:updated', notesJson ?? this.storage.getNotes());
      }
    }
  }

  public adjustOpacity(delta: number): number {
    const prefs = this.storage.getPreferences();
    const nextOpacity = Math.min(100, Math.max(20, prefs.window.opacity + delta));
    this.storage.savePreferences({
      ...prefs,
      window: { ...prefs.window, opacity: nextOpacity },
    });
    this.broadcastPreferences();
    return nextOpacity;
  }

  private applyAlwaysOnTop(win: BrowserWindow, enabled: boolean): void {
    if (enabled) {
      win.setAlwaysOnTop(true, 'floating');
      if (process.platform === 'darwin') {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
    } else {
      win.setAlwaysOnTop(false);
    }
  }

  private applyWindowProtection(
    win: BrowserWindow,
    enabled: boolean,
    target: 'main' | 'notes'
  ): void {
    const support = detectContentProtectionSupport();
    const effective = support.supported && enabled;
    try {
      win.setContentProtection(effective);
    } catch {
      if (target === 'main') this.protectionActive = false;
      else this.notesProtectionActive = false;
      return;
    }

    if (target === 'main') this.protectionActive = effective;
    else this.notesProtectionActive = effective;
  }

  private clampBounds(bounds: { x: number; y: number; width: number; height: number }) {
    const wa = screen.getDisplayMatching(bounds).workArea;
    const width = Math.min(Math.max(300, bounds.width), wa.width);
    const height = Math.min(Math.max(300, bounds.height), wa.height);
    const x = Math.min(Math.max(wa.x, bounds.x), wa.x + wa.width - width);
    const y = Math.min(Math.max(wa.y, bounds.y), wa.y + wa.height - height);
    return { x, y, width, height };
  }

  private scheduleSaveBounds(): void {
    if (this.saveBoundsTimer) clearTimeout(this.saveBoundsTimer);
    this.saveBoundsTimer = setTimeout(() => {
      if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
      const prefs = this.storage.getPreferences();
      this.storage.savePreferences({
        ...prefs,
        window: { ...prefs.window, bounds: this.mainWindow.getBounds() },
      });
    }, 350);
  }

  private scheduleSaveNotesBounds(): void {
    if (this.saveNotesBoundsTimer) clearTimeout(this.saveNotesBoundsTimer);
    this.saveNotesBoundsTimer = setTimeout(() => {
      if (!this.notesWindow || this.notesWindow.isDestroyed()) return;
      const prefs = this.storage.getPreferences();
      this.storage.savePreferences({
        ...prefs,
        window: { ...prefs.window, notesBounds: this.notesWindow.getBounds() },
      });
    }, 350);
  }
}
