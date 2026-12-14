import React from 'react';
import { Layers, ArrowRight, Download, FileText } from 'lucide-react';
import type { AppRoute, RepairSession } from '../types';
import { PatchComparisonMatrix } from '../components/PatchComparisonMatrix';
import { StatusBadge } from '../components/StatusBadge';
import { downloadMarkdownReport, downloadPdfReport } from '../lib/reports';

interface CandidateAnalysisProps {
  session: RepairSession | null;
  onNavigate: (route: AppRoute) => void;
}

export const CandidateAnalysis: React.FC<CandidateAnalysisProps> = ({ session, onNavigate }) => {
  if (!session) {
    return (
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-10 text-center shadow-xs">
        <Layers className="mx-auto h-10 w-10 text-zinc-400" />
        <h2 className="mt-3 text-base font-semibold text-zinc-900">No Active Repair Session</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Run a repair in New Code Repair or reopen one from Repair History to inspect and compare all candidate patches.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('repair')}
            className="rounded-lg bg-[#1e40af] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e3a8a]"
          >
            New Code Repair
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-stone-50"
          >
            Repair History
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-zinc-900">{session.title}</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Provider: <span className="font-mono">{session.provider}/{session.model}</span> •{' '}
            {new Date(session.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant={session.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
            {session.finalStatus === 'REPAIR_FOUND'
              ? `Winner: ${session.finalSelectedCandidateId}`
              : 'No Reliable Repair Found'}
          </StatusBadge>
          <button
            type="button"
            onClick={() => downloadPdfReport(session)}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => downloadMarkdownReport(session)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Markdown
          </button>
          <button
            type="button"
            onClick={() => onNavigate('comparison')}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
          >
            Compare Algorithms <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <PatchComparisonMatrix session={session} />
    </div>
  );
};
