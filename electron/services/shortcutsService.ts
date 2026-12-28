import { globalShortcut } from 'electron';
import { SHORTCUT_DEFINITIONS } from '../../src/shared/constants';
import type { ShortcutStatus } from '../../src/shared/types';
import type { WindowManager } from './windowManager';

function formatAccelerator(accelerator: string): string {
  const isMac = process.platform === 'darwin';
  return accelerator
    .replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl')
    .replace('Up', '↑')
    .replace('Down', '↓')
    .replace(/\+/g, ' + ');
}

export class ShortcutsService {
  private statuses: ShortcutStatus[] = [];

  public registerAll(windowManager: WindowManager): ShortcutStatus[] {
    globalShortcut.unregisterAll();

    const handlers: Record<string, () => void> = {
      'toggle-overlay': () => windowManager.toggleMainVisibility(),
      'toggle-listening': () => windowManager.sendVoiceToggle(),
      'toggle-notes': () => {
        void windowManager.toggleNotesWindow();
      },
      'pos-top-left': () => windowManager.positionMainWindow('top-left'),
      'pos-top-right': () => windowManager.positionMainWindow('top-right'),
      'pos-bottom-left': () => windowManager.positionMainWindow('bottom-left'),
      'pos-bottom-right': () => windowManager.positionMainWindow('bottom-right'),
      'opacity-up': () => windowManager.adjustOpacity(10),
      'opacity-down': () => windowManager.adjustOpacity(-10),
    };

    this.statuses = SHORTCUT_DEFINITIONS.map((def) => {
      let registered = false;
      try {
        registered = globalShortcut.register(def.accelerator, handlers[def.id]);
      } catch {
        registered = false;
      }
      return {
        id: def.id,
        accelerator: def.accelerator,
        displayKeys: formatAccelerator(def.accelerator),
        label: def.label,
        registered,
      };
    });

    return this.statuses;
  }

  public getStatus(): ShortcutStatus[] {
    return this.statuses;
  }

  public unregisterAll(): void {
    globalShortcut.unregisterAll();
  }
}
