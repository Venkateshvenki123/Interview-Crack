import React, { useState } from 'react';
import { FileCheck, FileText, Lock, Trash2, Upload } from 'lucide-react';
import type { DocumentSummary } from '@shared/types';

interface DocumentsPanelProps {
  documents: DocumentSummary[];
  safeStorageAvailable: boolean;
  onUpload: (category: 'resume' | 'prep') => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DocumentsPanel: React.FC<DocumentsPanelProps> = ({
  documents,
  safeStorageAvailable,
  onUpload,
  onRemove,
}) => {
  const [busy, setBusy] = useState<'resume' | 'prep' | null>(null);

  const handleUpload = async (category: 'resume' | 'prep') => {
    setBusy(category);
    try {
      await onUpload(category);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto slim-scroll p-3 space-y-3">
      <div className="space-y-1">
        <h2 className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
          Resume & Preparation Documents
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Upload your resume, job description, or project notes (.pdf, .docx, .txt, .md, .json).
          Extracted text enriches Live Voice, Resume Assistant, and Practice Mode answers.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleUpload('resume')}
          className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-dashed border-indigo-400/50 bg-indigo-500/5 hover:bg-indigo-500/15 disabled:opacity-50"
        >
          <Upload className="w-4 h-4 text-indigo-500 dark:text-indigo-300" />
          <span className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100">
            {busy === 'resume' ? 'Importing…' : 'Upload Resume'}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">PDF, DOCX, MD, TXT</span>
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleUpload('prep')}
          className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border border-dashed border-slate-400/40 bg-white/40 dark:bg-white/[0.03] hover:bg-slate-900/5 dark:hover:bg-white/10 disabled:opacity-50"
        >
          <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          <span className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100">
            {busy === 'prep' ? 'Importing…' : 'Upload Prep Doc'}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">JD, notes, projects</span>
        </button>
      </div>

      <div className="flex items-start gap-2 rounded-lg px-2.5 py-2 bg-slate-900/5 dark:bg-white/[0.04] border border-slate-900/10 dark:border-white/10 text-[10.5px] text-slate-600 dark:text-slate-300">
        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
        <span>
          {safeStorageAvailable
            ? 'Encrypted at rest via your OS keyring. Relevant excerpts are sent only to your configured OpenAI endpoint when document context is enabled.'
            : 'Stored locally in your app profile folder (OS keyring encryption unavailable on this system).'}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Imported ({documents.length}/10)
        </div>

        {documents.length === 0 ? (
          <div className="rounded-xl p-4 text-center border border-slate-900/10 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
            No documents uploaded yet.
          </div>
        ) : (
          <div className="space-y-1.5">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/60 dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileCheck
                    className={`w-4 h-4 shrink-0 ${
                      doc.category === 'resume' ? 'text-indigo-500' : 'text-emerald-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-medium text-slate-900 dark:text-slate-100 truncate">
                      {doc.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="uppercase font-medium">{doc.category}</span> ·{' '}
                      {doc.wordCount.toLocaleString()} words · {formatBytes(doc.sizeBytes)}
                      {doc.truncated ? ' · truncated' : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onRemove(doc.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
