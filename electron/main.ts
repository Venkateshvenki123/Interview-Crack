import path from 'node:path';
import zlib from 'node:zlib';
import { app, BrowserWindow, Menu, Tray, nativeImage, session } from 'electron';
import { registerIpcHandlers } from './ipc/registerHandlers';
import { DocumentService } from './services/documentService';
import { OpenAIService } from './services/openaiService';
import { ShortcutsService } from './services/shortcutsService';
import { StorageService } from './services/storageService';
import { VoiceServer } from './services/voiceServer';
import { WhisperService } from './services/whisperService';
import { WindowManager } from './services/windowManager';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let tray: Tray | null = null;
let windowManager: WindowManager | null = null;
let voiceServer: VoiceServer | null = null;
const shortcuts = new ShortcutsService();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function createTrayIcon(): Electron.NativeImage {
  const size = 16;
  const raw = Buffer.alloc(size * (size * 4 + 1));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      const cornerDist = Math.max(0, dx - 4) ** 2 + Math.max(0, dy - 4) ** 2;
      if (cornerDist > 9.5) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      } else if (dx + dy <= 4.1) {
        raw[idx] = 248;
        raw[idx + 1] = 250;
        raw[idx + 2] = 252;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 99;
        raw[idx + 1] = Math.round(102 - y * 1.5);
        raw[idx + 2] = 241;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

function configureMediaPermissions(): void {
  const allowedOrigin = (url: string) =>
    url.startsWith('file://') || url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:');

  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (permission !== 'media') return false;
    return allowedOrigin(requestingOrigin || webContents?.getURL() || '');
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (permission === 'media') {
      const mediaTypes = (details as { mediaTypes?: string[] })?.mediaTypes ?? ['audio'];
      const audioOnly = mediaTypes.every((t) => t === 'audio');
      callback(audioOnly && allowedOrigin(webContents.getURL()));
      return;
    }
    callback(false);
  });
}

function updateTrayMenu(): void {
  if (!tray || !windowManager) return;
  const protectedState = windowManager.isProtectionActive();
  const menu = Menu.buildFromTemplate([
    {
      label: `Interview Companion (${protectedState ? 'Protected' : 'Visible in Capture'})`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Start / Stop Mic Listening',
      click: () => windowManager?.sendVoiceToggle(),
    },
    {
      label: 'Show / Hide Overlay',
      click: () => windowManager?.toggleMainVisibility(),
    },
    {
      label: 'Toggle Private Notes',
      click: () => {
        void windowManager?.toggleNotesWindow();
      },
    },
    {
      label: 'Position Overlay',
      submenu: [
        { label: 'Top Left', click: () => windowManager?.positionMainWindow('top-left') },
        { label: 'Top Right', click: () => windowManager?.positionMainWindow('top-right') },
        { label: 'Center', click: () => windowManager?.positionMainWindow('center') },
        { label: 'Bottom Left', click: () => windowManager?.positionMainWindow('bottom-left') },
        { label: 'Bottom Right', click: () => windowManager?.positionMainWindow('bottom-right') },
      ],
    },
    { type: 'separator' },
    {
      label: 'Quit Interview Companion',
      click: () => app.quit(),
    },
  ]);
  tray.setContextMenu(menu);
}

async function loadWindowUrl(win: BrowserWindow, hash?: string): Promise<void> {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await win.loadURL(hash ? `${devUrl}#${hash}` : devUrl);
    return;
  }
  const htmlPath = path.join(__dirname, '..', '..', 'dist', 'index.html');
  await win.loadFile(htmlPath, hash ? { hash } : undefined);
}

async function bootstrap(): Promise<void> {
  configureMediaPermissions();

  const storage = new StorageService();
  const documents = new DocumentService(storage);
  const openai = new OpenAIService(storage, documents);
  const whisper = new WhisperService(storage);
  voiceServer = new VoiceServer({ storage, whisper, openai });
  await voiceServer.start();

  const preloadPath = path.join(__dirname, 'preload.js');
  windowManager = new WindowManager({
    storage,
    preloadPath,
    loadWindowUrl,
    onStateChange: () => updateTrayMenu(),
  });

  registerIpcHandlers({
    storage,
    windowManager,
    shortcuts,
    documents,
    openai,
    voiceServer,
  });

  await windowManager.createMainWindow();
  shortcuts.registerAll(windowManager);

  tray = new Tray(createTrayIcon());
  tray.setToolTip('Interview Companion');
  tray.on('click', () => windowManager?.toggleMainVisibility());
  updateTrayMenu();
}

app.on('second-instance', () => {
  const main = windowManager?.getMainWindow();
  if (main && !main.isDestroyed()) {
    if (!main.isVisible()) main.show();
    main.focus();
  }
});

app.whenReady().then(() => {
  void bootstrap();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void bootstrap();
    else windowManager?.getMainWindow()?.show();
  });
});

app.on('will-quit', () => {
  shortcuts.unregisterAll();
  voiceServer?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
