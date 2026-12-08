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
      {/* Header Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              Academic Automated Program Repair Platform
            </div>
            <h2 className="mt-2 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation & Selection
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Submit buggy Python code, generate up to five candidate patches via free-tier LLMs, validate each in isolated Pyodide Web Workers, and compare Weighted-Score Ranking against QUBO optimization solved via Classical Simulated Annealing.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('repair')}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Wrench className="h-4 w-4" />
              Start New Repair
            </button>
            <button
              type="button"
              onClick={() => onNavigate('benchmark')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <FlaskConical className="h-4 w-4" />
              QuixBugs Benchmark
            </button>
          </div>
        </div>

        {!anyConfiguredProvider && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <span className="font-semibold">No server LLM API key detected yet.</span> Configure a free-tier Groq, OpenRouter, or Mistral key in Settings (stored only for this browser session) or via server environment variables to run live repairs. Static Python analysis and QuixBugs reference verification work immediately without an API key.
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
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Repair Sessions
            </span>
            <Activity className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{totalSessions}</div>
          <p className="mt-1 text-xs text-slate-500">
            Actual recorded sessions in storage
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Reliable Repair Rate
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{repairSuccessRate}</div>
          <p className="mt-1 text-xs text-slate-500">
            {totalSessions > 0 ? `${repairsFound} of ${totalSessions} sessions repaired` : 'Run a repair to compute'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Algorithm Agreement
            </span>
            <GitCompare className="h-4 w-4 text-slate-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{agreementRate}</div>
          <p className="mt-1 text-xs text-slate-500">
            Weighted Ranking vs QUBO-SA match
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Avg LLM Latency
            </span>
            <Clock className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{avgLatencyMs}</div>
          <p className="mt-1 text-xs text-slate-500">
            Measured provider response time
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Sessions */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent Repair Sessions</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {sessions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No repair sessions executed yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Submit buggy Python code in New Code Repair to generate, validate, and rank real patches.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('repair')}
                className="mt-4 rounded-lg bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Open Code Repair Workbench
              </button>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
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
                      className="truncate text-left text-sm font-medium text-slate-900 hover:text-indigo-600"
                    >
                      {s.title}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{new Date(s.createdAt).toLocaleString()}</span>
                      <span>•</span>
                      <span className="font-mono">{s.provider}/{s.model}</span>
                      <span>•</span>
                      <span>{s.generatedCount}/{s.requestedCount} candidates</span>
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
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">QuixBugs Evaluation</h3>
            <FlaskConical className="h-4 w-4 text-indigo-600" />
          </div>

          {!benchmarkSummary ? (
            <div className="py-6">
              <StatusBadge variant="warning">Pending Evaluation</StatusBadge>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                40 MIT-licensed QuixBugs Python programs are bundled with reference fixes and test cases. No benchmark run has been executed yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('benchmark')}
                className="mt-4 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Open Benchmark Runner
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Programs Evaluated</span>
                <span className="font-semibold text-slate-900">{benchmarkSummary.totalEvaluated}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Weighted Test-Pass Rate</span>
                <span className="font-semibold text-slate-900">
                  {(benchmarkSummary.weightedRepairRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">QUBO-SA Test-Pass Rate</span>
                <span className="font-semibold text-slate-900">
                  {(benchmarkSummary.quboRepairRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">QUBO = Exhaustive Rate</span>
                <span className="font-semibold text-slate-900">
                  {(benchmarkSummary.quboExhaustiveMatchRate * 100).toFixed(1)}%
                </span>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('benchmark')}
                  className="w-full rounded-lg bg-indigo-50 px-3 py-2 font-semibold text-indigo-700 hover:bg-indigo-100"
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
