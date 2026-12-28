import React from 'react';
import {
  EyeOff,
  Mic,
  Minus,
  Moon,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  StickyNote,
  Sun,
} from 'lucide-react';
import type { SecurityStatus, ThemeMode } from '@shared/types';

interface TitleBarProps {
  theme: ThemeMode;
  security: SecurityStatus | null;
  isMicActive: boolean;
  onToggleTheme: () => void;
  onToggleNotes: () => void;
  onOpenPrivacy: () => void;
  onOpenLive: () => void;
  onMinimize: () => void;
  onHide: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  theme,
  security,
  isMicActive,
  onToggleTheme,
  onToggleNotes,
  onOpenPrivacy,
  onOpenLive,
  onMinimize,
  onHide,
}) => {
  const protectionState = !security
    ? 'loading'
    : !security.contentProtectionSupported
      ? 'unsupported'
      : security.contentProtectionActive
        ? 'protected'
        : 'visible';

  const badgeStyles =
    protectionState === 'protected'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : protectionState === 'visible'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';

  const BadgeIcon =
    protectionState === 'protected'
      ? ShieldCheck
      : protectionState === 'visible'
        ? ShieldOff
        : ShieldAlert;

  const badgeText =
    protectionState === 'protected'
      ? 'Protected'
      : protectionState === 'visible'
        ? 'Visible'
        : protectionState === 'unsupported'
          ? 'Unsupported'
          : '…';

  return (
    <header className="drag-region flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-900/10 dark:border-white/10 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-sm shrink-0">
          <span className="text-[11px] font-bold text-white leading-none">IC</span>
        </div>
        <span className="text-[12px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
          Interview Companion
        </span>

        {isMicActive && (
          <button
            type="button"
            onClick={onOpenLive}
            title="Microphone is actively listening (transparent mic capture)"
            className="no-drag inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[9.5px] font-semibold shrink-0 animate-pulse-soft"
          >
            <Mic className="w-2.5 h-2.5" />
            <span>MIC</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPrivacy}
          title={security?.limitationNote || 'View privacy & screen-sharing details'}
          className={`no-drag inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9.5px] font-medium transition-opacity hover:opacity-85 shrink-0 ${badgeStyles}`}
        >
          <BadgeIcon className="w-2.5 h-2.5" />
          <span>{badgeText}</span>
        </button>
      </div>

      <div className="no-drag flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onToggleNotes}
          title="Toggle Private Notes (Ctrl/Cmd+Shift+N)"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors"
        >
          <StickyNote className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={onMinimize}
          title="Minimize"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onHide}
          title="Hide overlay (Ctrl/Cmd+Shift+Space to show)"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-rose-500/20 hover:text-rose-500 transition-colors"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
