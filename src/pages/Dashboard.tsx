import React from 'react';
import {
  Activity,
  CheckCircle2,
  XCircle,
  GitCompare,
  Clock,
  Timer,
  FlaskConical,
  ArrowRight,
  Wrench,
  Settings,
  AlertCircle,
} from 'lucide-react';
import type { AppRoute, BenchmarkSummary, ProviderMetadata, RepairSession } from '../types';
import { StatusBadge } from '../components/StatusBadge';

interface DashboardProps {
  sessions: RepairSession[];
  benchmarkSummary: BenchmarkSummary | null;
  providers: ProviderMetadata[];
  sessionApiKeysCount: number;
  onNavigate: (route: AppRoute) => void;
  onSelectSession: (session: RepairSession) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  sessions,
  benchmarkSummary,
  providers,
  sessionApiKeysCount,
  onNavigate,
  onSelectSession,
}) => {
  const totalAttempts = sessions.length;
  const successfulRepairs = sessions.filter((s) => s.finalStatus === 'REPAIR_FOUND').length;
  const failedRepairs = totalAttempts - successfulRepairs;

  const successPct =
    totalAttempts > 0 ? `${((successfulRepairs / totalAttempts) * 100).toFixed(1)}%` : 'N/A';
  const failPct =
    totalAttempts > 0 ? `${((failedRepairs / totalAttempts) * 100).toFixed(1)}%` : 'N/A';

  const agreementCount = sessions.filter((s) => s.comparison.algorithmsAgree).length;
  const agreementPct =
    totalAttempts > 0 ? `${((agreementCount / totalAttempts) * 100).toFixed(1)}%` : 'N/A';

  const avgLlmLatencyMs =
    totalAttempts > 0
      ? `${Math.round(sessions.reduce((acc, s) => acc + s.llmLatencyMs, 0) / totalAttempts)} ms`
      : 'N/A';

  const repairDurations = sessions
    .map((s) => s.totalPipelineMs ?? s.llmLatencyMs)
    .filter((v) => typeof v === 'number');
  const avgRepairTimeMs =
    repairDurations.length > 0
      ? `${Math.round(repairDurations.reduce((a, b) => a + b, 0) / repairDurations.length)} ms`
      : 'N/A';

  const weightedSelectedCount = sessions.filter(
    (s) => s.comparison.weightedSelectedId !== null
  ).length;
  const quboSelectedCount = sessions.filter(
    (s) => s.comparison.quboSelectedId !== null
  ).length;

  const anyConfiguredProvider =
    providers.some((p) => p.serverKeyConfigured) || sessionApiKeysCount > 0;

  return (
    <div className="space-y-6">
      {/* Overview & Quick Actions */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-900">
              AI-Driven Automated Python Program Repair
            </span>
            <h2 className="mt-2 text-lg font-bold tracking-tight text-zinc-900 sm:text-xl">
              QRepair Lab — LLM Synthesis, Pyodide Validation & QUBO Selection
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600">
              Generate up to five candidate fixes, validate each inside isolated Pyodide Web Workers, and compare Weighted-Score Ranking against QUBO optimization solved with Classical Simulated Annealing.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('repair')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e40af] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1e3a8a]"
            >
              <Wrench className="h-3.5 w-3.5" />
              Start New Repair
            </button>
            <button
              type="button"
              onClick={() => onNavigate('benchmark')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Benchmark Evaluation
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
            >
              <Settings className="h-3.5 w-3.5" />
              Configure LLM
            </button>
          </div>
        </div>

        {!anyConfiguredProvider && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <span className="font-semibold">No LLM API key detected for this session.</span>{' '}
                Configure a free-tier Groq, OpenRouter, or Mistral key (or a local Ollama endpoint) in Settings to run live repairs.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
            >
              <Settings className="h-3.5 w-3.5" />
              Configure LLM
            </button>
          </div>
        )}
      </div>

      {/* 6 Statistics Cards (with explicit sample sizes) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Total Repair Attempts
            </span>
            <Activity className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{totalAttempts}</div>
          <p className="mt-1 text-xs text-zinc-500">
            Actual recorded repair sessions
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Successful Repairs
            </span>
            <CheckCircle2 className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-teal-800 tabular-nums">{successPct}</div>
          <p className="mt-1 text-xs text-zinc-500">
            {totalAttempts > 0
              ? `${successfulRepairs} successful repair(s) out of ${totalAttempts} attempt(s)`
              : '0 attempts recorded'}
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Failed Repairs
            </span>
            <XCircle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{failPct}</div>
          <p className="mt-1 text-xs text-zinc-500">
            {totalAttempts > 0
              ? `${failedRepairs} session(s) with no reliable repair out of ${totalAttempts}`
              : '0 attempts recorded'}
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Average Repair Time
            </span>
            <Timer className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">
            {avgRepairTimeMs}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            End-to-end pipeline across {totalAttempts} session(s)
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Avg LLM Response Time
            </span>
            <Clock className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">
            {avgLlmLatencyMs}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Measured provider latency ({totalAttempts} sample(s))
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Algorithm Agreement Rate
            </span>
            <GitCompare className="h-4 w-4 text-zinc-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{agreementPct}</div>
          <p className="mt-1 text-xs text-zinc-500">
            {totalAttempts > 0
              ? `${agreementCount} agreed out of ${totalAttempts} session(s)`
              : 'Weighted Ranking vs QUBO-SA'}
          </p>
        </div>
      </div>

      {/* Activity + Algorithm Performance + Benchmark Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* A. Recent Repair Activity */}
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="text-sm font-semibold text-zinc-900">Recent Repair Activity</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              View History <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {sessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-zinc-700">No repair sessions executed yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Submit buggy Python code in New Code Repair or load a QuixBugs sample to begin.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('repair')}
                className="mt-4 rounded-lg bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100"
              >
                Open Code Repair Workbench
              </button>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5e2dc] text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2 pr-3">Session</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Candidates</th>
                    <th className="py-2 pr-3">Selected</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {sessions.slice(0, 6).map((s) => (
                    <tr key={s.id} className="hover:bg-stone-50">
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSession(s);
                            onNavigate('candidates');
                          }}
                          className="font-medium text-zinc-900 hover:text-blue-700"
                        >
                          {s.title}
                        </button>
                        <div className="text-[11px] text-zinc-400">
                          {new Date(s.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-600">{s.provider}</td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {s.generatedCount}/{s.requestedCount}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-zinc-800">
                        {s.finalSelectedCandidateId || '—'}
                      </td>
                      <td className="py-2.5">
                        <StatusBadge variant={s.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
                          {s.finalStatus === 'REPAIR_FOUND' ? 'Repaired' : 'Failed'}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* B & C. Algorithm Performance + Benchmark Overview */}
        <div className="space-y-6">
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-sm font-semibold text-zinc-900">Algorithm Performance</h3>
              <GitCompare className="h-4 w-4 text-blue-700" />
            </div>
            {totalAttempts === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">
                Run at least one repair to compare Weighted Ranking vs QUBO Simulated Annealing selections.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-600">Weighted Ranking Selected</span>
                  <span className="font-semibold text-zinc-900">
                    {weightedSelectedCount} / {totalAttempts}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">QUBO-SA Selected</span>
                  <span className="font-semibold text-zinc-900">
                    {quboSelectedCount} / {totalAttempts}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Agreed / Diverged</span>
                  <span className="font-semibold text-zinc-900">
                    {agreementCount} agreed • {totalAttempts - agreementCount} diverged
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-sm font-semibold text-zinc-900">Benchmark Overview</h3>
              <FlaskConical className="h-4 w-4 text-blue-700" />
            </div>

            {!benchmarkSummary ? (
              <div className="py-4">
                <StatusBadge variant="warning">Pending Evaluation</StatusBadge>
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-600">
                  40 QuixBugs programs ready (40 pending). No benchmark evaluation executed yet.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('benchmark')}
                  className="mt-3 w-full rounded-lg border border-stone-300 bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-100"
                >
                  Open Benchmark Runner
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Evaluated</span>
                  <span className="font-semibold text-zinc-900">
                    {benchmarkSummary.totalEvaluated} / 40
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Successful / Failed</span>
                  <span className="font-semibold text-zinc-900">
                    {benchmarkSummary.successfulRepairs ?? 0} pass /{' '}
                    {benchmarkSummary.failedRepairs ?? 0} fail
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Pending</span>
                  <span className="font-semibold text-zinc-900">
                    {Math.max(0, 40 - benchmarkSummary.totalEvaluated)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Latest Run</span>
                  <span className="text-zinc-700">
                    {new Date(benchmarkSummary.executedAt).toLocaleDateString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('benchmark')}
                  className="mt-2 w-full rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-900 hover:bg-blue-100"
                >
                  Inspect Full Benchmark
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
