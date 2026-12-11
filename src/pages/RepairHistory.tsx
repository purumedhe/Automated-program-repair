import React, { useState } from 'react';
import { History, Trash2, FolderOpen, Download, FileText, Database } from 'lucide-react';
import type { AppRoute, AuthUser, RepairSession } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { downloadMarkdownReport, downloadPdfReport } from '../lib/reports';

interface RepairHistoryProps {
  sessions: RepairSession[];
  storageBackend: 'localStorage' | 'supabase' | 'neon';
  authUser: AuthUser | null;
  onOpenSession: (session: RepairSession) => void;
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const RepairHistory: React.FC<RepairHistoryProps> = ({
  sessions,
  storageBackend,
  authUser,
  onOpenSession,
  onDeleteSession,
  onClearAll,
  onNavigate,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Module 10 — Persistent Repair History ({sessions.length})
            </h2>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
            <Database className="h-3.5 w-3.5 text-slate-400" />
            <span>
              {storageBackend === 'neon' && authUser
                ? `Saved in Neon Postgres for account @${authUser.username}.`
                : storageBackend === 'supabase'
                  ? 'Synced with Supabase Free Tier (plus local cache).'
                  : 'Stored locally in your browser localStorage (Guest mode).'}
            </span>
          </div>
        </div>

        {sessions.length > 0 && (
          <div className="flex items-center gap-2">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All History
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs">
                <span className="font-medium text-rose-900">Confirm delete all?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                >
                  Yes, Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {sessions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
          <p className="text-sm font-semibold text-slate-700">No saved repair sessions</p>
          <p className="mt-1 text-xs text-slate-500">
            Completed repair runs are automatically saved here so you can reopen diagnostics or download reports later.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('repair')}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Run a Code Repair
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{s.title}</span>
                  <StatusBadge variant={s.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
                    {s.finalStatus === 'REPAIR_FOUND'
                      ? `Selected ${s.finalSelectedCandidateId}`
                      : 'No Reliable Repair'}
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{new Date(s.createdAt).toLocaleString()}</span>
                  <span>•</span>
                  <span className="font-mono">{s.provider}/{s.model}</span>
                  <span>•</span>
                  <span>{s.generatedCount}/{s.requestedCount} candidates</span>
                  <span>•</span>
                  <span>
                    Agreement: {s.comparison.algorithmsAgree ? 'Yes' : 'No'}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSession(s);
                    onNavigate('candidates');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Reopen
                </button>
                <button
                  type="button"
                  onClick={() => downloadPdfReport(s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarkdownReport(s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  MD
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSession(s.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  aria-label={`Delete session ${s.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
