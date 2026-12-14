import React, { useMemo, useState } from 'react';
import {
  History,
  Trash2,
  FolderOpen,
  Download,
  FileText,
  Database,
  Search,
} from 'lucide-react';
import type { AppRoute, AuthUser, RepairSession } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { downloadMarkdownReport, downloadPdfReport } from '../lib/reports';
import { clearTemporaryAppData } from '../lib/storage';

interface RepairHistoryProps {
  sessions: RepairSession[];
  storageBackend: 'localStorage' | 'supabase' | 'neon';
  authUser: AuthUser | null;
  persistHistory: boolean;
  onTogglePersistHistory: (next: boolean) => void;
  onOpenSession: (session: RepairSession) => void;
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const RepairHistory: React.FC<RepairHistoryProps> = ({
  sessions,
  storageBackend,
  authUser,
  persistHistory,
  onTogglePersistHistory,
  onOpenSession,
  onDeleteSession,
  onClearAll,
  onNavigate,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [tempCleared, setTempCleared] = useState(false);

  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (
        searchText.trim() &&
        !s.title.toLowerCase().includes(searchText.trim().toLowerCase())
      ) {
        return false;
      }
      if (providerFilter !== 'all' && s.provider !== providerFilter) return false;
      if (statusFilter === 'success' && s.finalStatus !== 'REPAIR_FOUND') return false;
      if (statusFilter === 'failed' && s.finalStatus !== 'NO_RELIABLE_REPAIR') return false;
      if (dateFilter && !s.createdAt.startsWith(dateFilter)) return false;
      return true;
    });
  }, [sessions, searchText, providerFilter, statusFilter, dateFilter]);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-zinc-900">
                Repair History ({filtered.length} of {sessions.length})
              </h2>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-zinc-600">
              <Database className="h-3.5 w-3.5 text-zinc-400" />
              <span>
                {storageBackend === 'neon' && authUser
                  ? `Saved in Neon Postgres for account @${authUser.username}.`
                  : storageBackend === 'supabase'
                    ? 'Synced with Supabase Free Tier.'
                    : 'Stored locally in your browser localStorage (Guest mode).'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 bg-[#faf9f6] px-3 py-1.5 text-xs font-medium text-zinc-700">
              <input
                type="checkbox"
                checked={persistHistory}
                onChange={(e) => onTogglePersistHistory(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-stone-300 text-blue-700"
              />
              Save Future Sessions
            </label>

            <button
              type="button"
              onClick={() => {
                clearTemporaryAppData();
                setTempCleared(true);
                setTimeout(() => setTempCleared(false), 2000);
              }}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
            >
              {tempCleared ? 'Temp Cleared' : 'Clear Temp Data'}
            </button>

            {sessions.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All History
              </button>
            )}

            {confirmClear && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1 text-xs">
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
                  className="rounded border border-stone-300 bg-white px-2.5 py-1 font-medium text-zinc-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 border-t border-stone-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search by session name..."
              className="w-full rounded-lg border border-stone-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#1e40af] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by provider"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="all">All Providers</option>
            <option value="groq">Groq</option>
            <option value="openrouter">OpenRouter</option>
            <option value="mistral">Mistral</option>
            <option value="custom">Custom / Local</option>
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="all">All Outcomes</option>
            <option value="success">Successful Repairs</option>
            <option value="failed">No Reliable Repair</option>
          </select>
          <input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-10 text-center shadow-xs">
          <p className="text-sm font-semibold text-zinc-700">
            {sessions.length === 0 ? 'No saved repair sessions' : 'No sessions match current filters'}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {sessions.length === 0
              ? 'Completed repair runs are saved here so you can reopen diagnostics or download reports.'
              : 'Adjust or clear your search and filter criteria.'}
          </p>
          {sessions.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('repair')}
              className="mt-4 rounded-lg bg-[#1e40af] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e3a8a]"
            >
              Run a Code Repair
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-zinc-900">{s.title}</span>
                  <StatusBadge variant={s.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
                    {s.finalStatus === 'REPAIR_FOUND'
                      ? `Selected ${s.finalSelectedCandidateId}`
                      : 'No Reliable Repair'}
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 tabular-nums">
                  <span>{new Date(s.createdAt).toLocaleString()}</span>
                  <span>•</span>
                  <span className="font-mono">
                    {s.provider}/{s.model}
                  </span>
                  <span>•</span>
                  <span>
                    {s.generatedCount}/{s.requestedCount} candidates
                  </span>
                  <span>•</span>
                  <span>Time: {s.totalPipelineMs ?? s.llmLatencyMs} ms</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSession(s);
                    onNavigate('candidates');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Reopen
                </button>
                <button
                  type="button"
                  onClick={() => downloadPdfReport(s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarkdownReport(s)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  MD
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSession(s.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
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
