import React, { useEffect, useRef, useState } from 'react';
import { Lock, Pin, Plus, ShieldAlert, ShieldCheck, Trash2, X } from 'lucide-react';
import { DEFAULT_PREFERENCES } from '@shared/constants';
import type { AppPreferences, PrivateNote, SecurityStatus } from '@shared/types';

export const PrivateNotesApp: React.FC = () => {
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [notes, setNotes] = useState<PrivateNote[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [savedLabel, setSavedLabel] = useState('Saved');
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    void (async () => {
      const [p, s, n] = await Promise.all([
        window.interviewAPI.getPreferences(),
        window.interviewAPI.getSecurityStatus(),
        window.interviewAPI.listNotes(),
      ]);
      setPrefs(p);
      setSecurity(s);
      if (n.length > 0) {
        setNotes(n);
        setActiveId(n[0].id);
      } else {
        const starter: PrivateNote = {
          id: crypto.randomUUID(),
          title: 'Interview Key Points',
          content: '- Top 2 metrics to mention\n- Questions to ask the interviewer\n- Trade-offs from recent project',
          updatedAt: new Date().toISOString(),
          pinned: true,
        };
        setNotes([starter]);
        setActiveId(starter.id);
        await window.interviewAPI.saveNotes([starter]);
      }
    })();

    const offPrefs = window.interviewAPI.onPreferencesUpdated((next) => setPrefs(next));
    const offNotes = window.interviewAPI.onNotesUpdated((next) => setNotes(next));
    return () => {
      offPrefs();
      offNotes();
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.window.theme === 'dark');
  }, [prefs.window.theme]);

  const scheduleSave = (nextNotes: PrivateNote[]) => {
    setSavedLabel('Saving…');
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void window.interviewAPI.saveNotes(nextNotes).then(() => setSavedLabel('Saved'));
    }, 300);
  };

  const activeNote = notes.find((n) => n.id === activeId) ?? notes[0] ?? null;
  const isDark = prefs.window.theme === 'dark';
  const alpha = Math.max(0.2, Math.min(1, prefs.window.opacity / 100));

  return (
    <div
      style={{ '--panel-alpha': String(alpha) } as React.CSSProperties}
      className={`h-full w-full rounded-2xl overflow-hidden flex flex-col text-slate-900 dark:text-slate-100 ${
        isDark ? 'glass-shell-dark shadow-overlay' : 'glass-shell-light shadow-overlay-light'
      }`}
    >
      <header className="drag-region flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-900/10 dark:border-white/10 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Lock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span className="text-[12px] font-semibold truncate">Private Notes</span>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-medium border ${
              security?.notesProtectionActive
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
            }`}
          >
            {security?.notesProtectionActive ? (
              <ShieldCheck className="w-2.5 h-2.5" />
            ) : (
              <ShieldAlert className="w-2.5 h-2.5" />
            )}
            {security?.notesProtectionActive ? 'Excluded' : 'Visible'}
          </span>
        </div>
        <div className="no-drag flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const newNote: PrivateNote = {
                id: crypto.randomUUID(),
                title: `Note ${notes.length + 1}`,
                content: '',
                updatedAt: new Date().toISOString(),
              };
              const next = [newNote, ...notes];
              setNotes(next);
              setActiveId(newNote.id);
              scheduleSave(next);
            }}
            className="p-1 rounded hover:bg-slate-900/10 dark:hover:bg-white/10"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void window.interviewAPI.hideNotesWindow()}
            className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-500"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex items-center gap-1 px-2.5 py-1.5 overflow-x-auto slim-scroll border-b border-slate-900/5 dark:border-white/5 shrink-0">
        {notes.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setActiveId(n.id)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] whitespace-nowrap ${
              activeNote?.id === n.id
                ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-medium'
                : 'bg-slate-900/5 dark:bg-white/5 text-slate-600 dark:text-slate-300'
            }`}
          >
            {n.pinned && <Pin className="w-2.5 h-2.5" />}
            {n.title || 'Untitled'}
          </button>
        ))}
      </div>

      {activeNote ? (
        <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={activeNote.title}
              onChange={(e) => {
                const next = notes.map((n) =>
                  n.id === activeNote.id
                    ? { ...n, title: e.target.value, updatedAt: new Date().toISOString() }
                    : n
                );
                setNotes(next);
                scheduleSave(next);
              }}
              className="flex-1 bg-transparent text-[12.5px] font-semibold focus:outline-none select-text-safe"
            />
            <button
              type="button"
              onClick={() => {
                const next = notes.map((n) =>
                  n.id === activeNote.id ? { ...n, pinned: !n.pinned } : n
                );
                setNotes(next);
                scheduleSave(next);
              }}
              className={`p-1 rounded ${activeNote.pinned ? 'text-indigo-500 bg-indigo-500/15' : 'text-slate-400'}`}
            >
              <Pin className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = notes.filter((n) => n.id !== activeNote.id);
                setNotes(next);
                setActiveId(next[0]?.id ?? null);
                scheduleSave(next);
              }}
              className="p-1 rounded text-slate-400 hover:text-rose-500"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
          <textarea
            value={activeNote.content}
            onChange={(e) => {
              const next = notes.map((n) =>
                n.id === activeNote.id
                  ? { ...n, content: e.target.value, updatedAt: new Date().toISOString() }
                  : n
              );
              setNotes(next);
              scheduleSave(next);
            }}
            placeholder="Quick talking points, metrics, or follow-up questions…"
            className="flex-1 w-full resize-none bg-transparent text-[12px] leading-relaxed focus:outline-none slim-scroll select-text-safe"
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-[11px] text-slate-500">
          Click + to create a private note.
        </div>
      )}

      <footer className="flex items-center justify-between px-3 py-1.5 border-t border-slate-900/10 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
        <span>{security?.safeStorageAvailable ? 'Encrypted locally' : 'Local storage'}</span>
        <span>{savedLabel}</span>
      </footer>
    </div>
  );
};
