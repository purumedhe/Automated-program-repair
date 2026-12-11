import React from 'react';
import {
  Activity,
  CheckCircle2,
  GitCompare,
  Clock,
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
  const totalSessions = sessions.length;
  const repairsFound = sessions.filter((s) => s.finalStatus === 'REPAIR_FOUND').length;
  const repairSuccessRate =
    totalSessions > 0 ? `${((repairsFound / totalSessions) * 100).toFixed(1)}%` : 'N/A';

  const agreementCount = sessions.filter((s) => s.comparison.algorithmsAgree).length;
  const agreementRate =
    totalSessions > 0 ? `${((agreementCount / totalSessions) * 100).toFixed(1)}%` : 'N/A';

  const avgLatencyMs =
    totalSessions > 0
      ? `${Math.round(sessions.reduce((acc, s) => acc + s.llmLatencyMs, 0) / totalSessions)} ms`
      : 'N/A';

  const anyConfiguredProvider =
    providers.some((p) => p.serverKeyConfigured) || sessionApiKeysCount > 0;

  return (
    <div className="space-y-6">
      {/* Overview Card */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-900">
              Automated Python Program Repair Platform
            </span>
            <h2 className="mt-2.5 text-lg font-bold tracking-tight text-zinc-900 sm:text-xl">
              LLM Patch Generation with Multi-Stage Validation & QUBO Optimization
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Submit buggy Python code, synthesize 5 repair candidates, validate them inside isolated Pyodide Web Workers, and inspect side-by-side justifications comparing Weighted-Score Ranking against QUBO Simulated Annealing.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('repair')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e40af] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e3a8a]"
            >
              <Wrench className="h-4 w-4" />
              Start New Repair
            </button>
            <button
              type="button"
              onClick={() => onNavigate('benchmark')}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition hover:bg-stone-50"
            >
              <FlaskConical className="h-4 w-4" />
              QuixBugs Benchmark
            </button>
          </div>
        </div>

        {!anyConfiguredProvider && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <span className="font-semibold">No LLM API key detected for this session.</span>{' '}
                Configure a free-tier Groq, OpenRouter, or Mistral key in Settings (or via server environment variables) to generate live repairs.
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
            >
              <Settings className="h-3.5 w-3.5" />
              Configure API Key
            </button>
          </div>
        )}
      </div>

      {/* Real Application Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Repair Sessions
            </span>
            <Activity className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{totalSessions}</div>
          <p className="mt-1 text-xs text-zinc-500">Recorded in your active workspace</p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Reliable Repair Rate
            </span>
            <CheckCircle2 className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">
            {repairSuccessRate}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {totalSessions > 0
              ? `${repairsFound} of ${totalSessions} sessions repaired`
              : 'Run a repair to compute'}
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Algorithm Agreement
            </span>
            <GitCompare className="h-4 w-4 text-zinc-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{agreementRate}</div>
          <p className="mt-1 text-xs text-zinc-500">Weighted Ranking vs QUBO-SA</p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Avg LLM Latency
            </span>
            <Clock className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 tabular-nums">{avgLatencyMs}</div>
          <p className="mt-1 text-xs text-zinc-500">Measured provider response time</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Sessions */}
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="text-sm font-semibold text-zinc-900">Recent Repair Sessions</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {sessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-zinc-700">No repair sessions executed yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Submit buggy Python code in New Code Repair to inspect candidate diffs, scores, and justifications.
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
            <div className="mt-3 divide-y divide-stone-100">
              {sessions.slice(0, 6).map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(s);
                        onNavigate('candidates');
                      }}
                      className="truncate text-left text-sm font-medium text-zinc-900 hover:text-blue-700"
                    >
                      {s.title}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span>{new Date(s.createdAt).toLocaleString()}</span>
                      <span>•</span>
                      <span className="font-mono">{s.provider}/{s.model}</span>
                      <span>•</span>
                      <span>
                        {s.generatedCount}/{s.requestedCount} candidates
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge variant={s.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
                      {s.finalStatus === 'REPAIR_FOUND'
                        ? `Selected ${s.finalSelectedCandidateId}`
                        : 'No Reliable Repair'}
                    </StatusBadge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* QuixBugs Status Card */}
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="text-sm font-semibold text-zinc-900">QuixBugs Evaluation</h3>
            <FlaskConical className="h-4 w-4 text-blue-700" />
          </div>

          {!benchmarkSummary ? (
            <div className="py-6">
              <StatusBadge variant="warning">Pending Evaluation</StatusBadge>
              <p className="mt-3 text-xs leading-relaxed text-zinc-600">
                40 MIT-licensed QuixBugs Python programs are bundled with reference fixes and test suites. No benchmark run has been executed yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('benchmark')}
                className="mt-4 w-full rounded-lg border border-stone-300 bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-100"
              >
                Open Benchmark Runner
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Programs Evaluated</span>
                <span className="font-semibold text-zinc-900">
                  {benchmarkSummary.totalEvaluated}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Weighted Test-Pass Rate</span>
                <span className="font-semibold text-zinc-900">
                  {(benchmarkSummary.weightedRepairRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">QUBO-SA Test-Pass Rate</span>
                <span className="font-semibold text-zinc-900">
                  {(benchmarkSummary.quboRepairRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">QUBO = Exhaustive Rate</span>
                <span className="font-semibold text-zinc-900">
                  {(benchmarkSummary.quboExhaustiveMatchRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('benchmark')}
                  className="w-full rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-900 hover:bg-blue-100"
                >
                  Inspect Full Metrics
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
