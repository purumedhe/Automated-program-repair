import React, { useMemo, useState } from 'react';
import { Play, CheckCircle2, XCircle, FlaskConical, ArrowUpRight, ShieldCheck } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import quixbugsRaw from '../data/quixbugs.json';
import type {
  AppRoute,
  AppSettings,
  AuthUser,
  BenchmarkProgramResult,
  BenchmarkSummary,
  LLMProviderId,
  ProviderMetadata,
  QuixBugsProblem,
} from '../types';
import { sharedPyodideClient } from '../lib/pyodideClient';
import { runAutomatedRepairPipeline } from '../lib/pipeline';
import { saveBenchmarkSummary } from '../lib/storage';
import { StatusBadge } from '../components/StatusBadge';

const QUIXBUGS: QuixBugsProblem[] = quixbugsRaw as QuixBugsProblem[];

function normalizePythonForRefMatch(code: string): string {
  return code
    .replace(/"""[\s\S]*?"""/g, '')
    .replace(/'''[\s\S]*?'''/g, '')
    .replace(/#.*$/gm, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0)
    .join('\n')
    .trim();
}

interface BenchmarkEvaluationProps {
  settings: AppSettings;
  providers: ProviderMetadata[];
  userApiKeys: Partial<Record<LLMProviderId, string>>;
  authUser: AuthUser | null;
  benchmarkSummary: BenchmarkSummary | null;
  onSummaryUpdated: (summary: BenchmarkSummary) => void;
  onLoadIntoRepair: (draft: {
    title: string;
    sourceCode: string;
    errorMessage: string;
    testCases: string;
  }) => void;
  onNavigate: (route: AppRoute) => void;
}

export const BenchmarkEvaluation: React.FC<BenchmarkEvaluationProps> = ({
  settings,
  providers,
  userApiKeys,
  authUser,
  benchmarkSummary,
  onSummaryUpdated,
  onLoadIntoRepair,
  onNavigate,
}) => {
  const [selectedNames, setSelectedNames] = useState<string[]>([
    'bitcount',
    'gcd',
    'find_first_in_sorted',
    'flatten',
    'is_valid_parenthesization',
  ]);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [verifyingRef, setVerifyingRef] = useState(false);
  const [refVerifyResults, setRefVerifyResults] = useState<
    Array<{ name: string; buggyPassed: boolean; correctPassed: boolean; totalTests: number }>
  >([]);

  const [inspectProblemName, setInspectProblemName] = useState<string>(QUIXBUGS[0]?.name || 'bitcount');
  const inspected = useMemo(
    () => QUIXBUGS.find((q) => q.name === inspectProblemName) || QUIXBUGS[0],
    [inspectProblemName]
  );

  const toggleProgram = (name: string) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const handleVerifyReferenceInPyodide = async () => {
    setErrorMsg(null);
    setVerifyingRef(true);
    setRefVerifyResults([]);
    try {
      const subset = QUIXBUGS.filter((q) => selectedNames.includes(q.name));
      const rows: typeof refVerifyResults = [];
      for (const prob of subset) {
        setProgressText(`Verifying reference & buggy behavior for ${prob.name}...`);
        const buggyVal = await sharedPyodideClient.validateCandidate(
          {
            candidateId: 'buggy',
            repairedCode: prob.buggyCode,
            explanation: '',
            identifiedIssue: '',
            reasonForFix: '',
          },
          prob.buggyCode,
          [prob.name],
          prob.testCode,
          settings.workerTimeoutMs
        );
        const correctVal = await sharedPyodideClient.validateCandidate(
          {
            candidateId: 'correct',
            repairedCode: prob.correctCode,
            explanation: '',
            identifiedIssue: '',
            reasonForFix: '',
          },
          prob.buggyCode,
          [prob.name],
          prob.testCode,
          settings.workerTimeoutMs
        );
        rows.push({
          name: prob.name,
          buggyPassed: buggyVal.testing.passedAll,
          correctPassed: correctVal.testing.passedAll,
          totalTests: correctVal.testing.totalTests,
        });
      }
      setRefVerifyResults(rows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Pyodide verification failed.');
    } finally {
      setVerifyingRef(false);
      setProgressText('');
    }
  };

  const handleRunLiveBenchmark = async () => {
    if (selectedNames.length === 0) {
      setErrorMsg('Select at least one QuixBugs program to evaluate.');
      return;
    }

    const activeProvider = providers.find((p) => p.id === settings.provider);
    const hasKey =
      !activeProvider?.requiresKey ||
      activeProvider.serverKeyConfigured ||
      Boolean(userApiKeys[settings.provider]);

    if (!hasKey) {
      setErrorMsg(
        `No API key configured for ${settings.provider}. Configure one in Settings before running live LLM benchmark evaluation.`
      );
      return;
    }

    setErrorMsg(null);
    setRunningBenchmark(true);
    const results: BenchmarkProgramResult[] = [];
    const subset = QUIXBUGS.filter((q) => selectedNames.includes(q.name));

    for (let i = 0; i < subset.length; i++) {
      const prob = subset[i];
      setProgressText(
        `Evaluating [${i + 1}/${subset.length}] ${prob.name} via ${settings.provider}/${settings.model}...`
      );
      const t0 = performance.now();
      try {
        const session = await runAutomatedRepairPipeline({
          title: `QuixBugs: ${prob.name}`,
          sourceCode: prob.buggyCode,
          errorMessage: `QuixBugs benchmark problem '${prob.name}'.`,
          testCases: prob.testCode,
          provider: settings.provider,
          model: settings.model,
          userApiKey: userApiKeys[settings.provider],
          settings,
          authUser,
        });

        const wCand = session.candidates.find(
          (c) => c.candidateId === session.weightedRanking.selectedCandidateId
        );
        const qCand = session.candidates.find(
          (c) => c.candidateId === session.quboResult.simulatedAnnealing.selectedCandidateId
        );
        const normRef = normalizePythonForRefMatch(prob.correctCode);

        results.push({
          name: prob.name,
          status: 'completed',
          generatedCount: session.generatedCount,
          anySyntaxValid: session.candidates.some((c) => c.validation.syntax.passed),
          anyTestsPassed: session.candidates.some(
            (c) => c.validation.testing.executed && c.validation.testing.passedAll
          ),
          weightedSelectedId: session.weightedRanking.selectedCandidateId,
          quboSelectedId: session.quboResult.simulatedAnnealing.selectedCandidateId,
          exhaustiveSelectedId: session.quboResult.exhaustiveSearch.selectedCandidateId,
          weightedTestsPassed: Boolean(wCand?.validation.testing.passedAll),
          quboTestsPassed: Boolean(qCand?.validation.testing.passedAll),
          weightedMatchesReference: Boolean(
            wCand && normalizePythonForRefMatch(wCand.repairedCode) === normRef
          ),
          quboMatchesReference: Boolean(
            qCand && normalizePythonForRefMatch(qCand.repairedCode) === normRef
          ),
          quboMatchesExhaustive: session.quboResult.saMatchesExhaustive,
          processingTimeMs: Math.round(performance.now() - t0),
        });
      } catch (err) {
        results.push({
          name: prob.name,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Evaluation failed',
          generatedCount: 0,
          anySyntaxValid: false,
          anyTestsPassed: false,
          weightedSelectedId: null,
          quboSelectedId: null,
          exhaustiveSelectedId: null,
          weightedTestsPassed: false,
          quboTestsPassed: false,
          weightedMatchesReference: false,
          quboMatchesReference: false,
          quboMatchesExhaustive: false,
          processingTimeMs: Math.round(performance.now() - t0),
        });
      }
    }

    const n = Math.max(1, results.length);
    const summary: BenchmarkSummary = {
      executedAt: new Date().toISOString(),
      provider: settings.provider,
      model: settings.model,
      totalEvaluated: results.length,
      candidateGenerationSuccessRate: results.filter((r) => r.generatedCount > 0).length / n,
      syntaxValidationRate: results.filter((r) => r.anySyntaxValid).length / n,
      testPassRate: results.filter((r) => r.anyTestsPassed).length / n,
      weightedRepairRate: results.filter((r) => r.weightedTestsPassed).length / n,
      quboRepairRate: results.filter((r) => r.quboTestsPassed).length / n,
      weightedReferenceMatchRate: results.filter((r) => r.weightedMatchesReference).length / n,
      quboReferenceMatchRate: results.filter((r) => r.quboMatchesReference).length / n,
      quboExhaustiveMatchRate:
        results.filter((r) => r.status === 'completed' && r.quboMatchesExhaustive).length /
        Math.max(1, results.filter((r) => r.status === 'completed').length),
      averageProcessingTimeMs: Math.round(
        results.reduce((acc, r) => acc + r.processingTimeMs, 0) / n
      ),
      results,
    };

    saveBenchmarkSummary(summary);
    onSummaryUpdated(summary);
    setRunningBenchmark(false);
    setProgressText('');
  };

  const chartData = benchmarkSummary
    ? [
        {
          metric: 'Candidate Gen',
          rate: Math.round(benchmarkSummary.candidateGenerationSuccessRate * 100),
        },
        {
          metric: 'Syntax Valid',
          rate: Math.round(benchmarkSummary.syntaxValidationRate * 100),
        },
        {
          metric: 'Test Pass (Any)',
          rate: Math.round(benchmarkSummary.testPassRate * 100),
        },
        {
          metric: 'Weighted Pass',
          rate: Math.round(benchmarkSummary.weightedRepairRate * 100),
        },
        {
          metric: 'QUBO-SA Pass',
          rate: Math.round(benchmarkSummary.quboRepairRate * 100),
        },
        {
          metric: 'QUBO Exact Match',
          rate: Math.round(benchmarkSummary.quboReferenceMatchRate * 100),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Attribution */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Module 11 — QuixBugs Python Benchmark Evaluation
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Bundled with all {QUIXBUGS.length} Python programs, correct reference implementations, and test suites from <code className="font-mono">jkoppel/QuixBugs</code> (MIT License). Distinguishes between <strong>passing available tests</strong> and <strong>exact AST/source match against the reference fix</strong>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={verifyingRef || runningBenchmark || selectedNames.length === 0}
              onClick={handleVerifyReferenceInPyodide}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {verifyingRef ? 'Verifying...' : 'Verify Selected Tests in Pyodide (No LLM)'}
            </button>
            <button
              type="button"
              disabled={runningBenchmark || verifyingRef || selectedNames.length === 0}
              onClick={handleRunLiveBenchmark}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {runningBenchmark
                ? 'Evaluating...'
                : `Run Live Benchmark (${selectedNames.length})`}
            </button>
          </div>
        </div>

        {progressText && (
          <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-900">
            {progressText}
          </div>
        )}
        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-900">
            {errorMsg}
          </div>
        )}

        {/* Program Selection Grid */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">
              Select QuixBugs Programs ({selectedNames.length} selected of {QUIXBUGS.length})
            </span>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => setSelectedNames(QUIXBUGS.slice(0, 5).map((q) => q.name))}
                className="whitespace-nowrap text-indigo-600 hover:underline"
              >
                Quick 5
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames(QUIXBUGS.slice(0, 10).map((q) => q.name))}
                className="whitespace-nowrap text-indigo-600 hover:underline"
              >
                First 10
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames([])}
                className="whitespace-nowrap text-slate-500 hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            {QUIXBUGS.map((q) => {
              const checked = selectedNames.includes(q.name);
              return (
                <button
                  key={q.name}
                  type="button"
                  onClick={() => toggleProgram(q.name)}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] transition ${
                    checked
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {q.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Reference Verification Table (No LLM) */}
      {refVerifyResults.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Pyodide Harness Verification (Buggy vs Reference Implementation)
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2">Program</th>
                  <th className="px-3 py-2">Buggy Code Fails Tests?</th>
                  <th className="px-3 py-2">Reference Code Passes All Tests?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refVerifyResults.map((r) => (
                  <tr key={r.name}>
                    <td className="px-3 py-2 font-mono font-medium">{r.name}</td>
                    <td className="px-3 py-2">
                      <StatusBadge variant={!r.buggyPassed ? 'success' : 'warning'}>
                        {!r.buggyPassed ? 'Yes (Bug reproduced)' : 'Passed'}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge variant={r.correctPassed ? 'success' : 'error'}>
                        {r.correctPassed ? `Passed (${r.totalTests} suite)` : 'Failed'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Actual Benchmark Metrics */}
      {!benchmarkSummary ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <StatusBadge variant="warning">Pending Evaluation</StatusBadge>
          <p className="mt-2 text-sm font-medium text-slate-700">
            No live LLM benchmark evaluation has been executed yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Metrics remain pending until an actual evaluation run completes — accuracy numbers are never fabricated.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Programs Evaluated</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {benchmarkSummary.totalEvaluated}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {benchmarkSummary.provider}/{benchmarkSummary.model}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Weighted Repair (Tests Pass)</div>
              <div className="mt-1 text-2xl font-bold text-indigo-700">
                {(benchmarkSummary.weightedRepairRate * 100).toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Ref match: {(benchmarkSummary.weightedReferenceMatchRate * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">QUBO-SA Repair (Tests Pass)</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">
                {(benchmarkSummary.quboRepairRate * 100).toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Ref match: {(benchmarkSummary.quboReferenceMatchRate * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">SA = Exhaustive Search</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {(benchmarkSummary.quboExhaustiveMatchRate * 100).toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Avg time: {benchmarkSummary.averageProcessingTimeMs} ms
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">Benchmark Rates (%)</h3>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="rate" name="Success Rate (%)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">Per-Program Evaluation Results</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2">Program</th>
                    <th className="px-3 py-2">Gen</th>
                    <th className="px-3 py-2">Weighted (Tests / Ref)</th>
                    <th className="px-3 py-2">QUBO-SA (Tests / Ref)</th>
                    <th className="px-3 py-2">SA = Exh</th>
                    <th className="px-3 py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {benchmarkSummary.results.map((r) => (
                    <tr key={r.name}>
                      <td className="px-3 py-2 font-mono font-semibold">{r.name}</td>
                      <td className="px-3 py-2">{r.generatedCount}/5</td>
                      <td className="px-3 py-2">
                        {r.status === 'error' ? (
                          <span className="text-rose-700">{r.errorMessage}</span>
                        ) : (
                          <span>
                            {r.weightedTestsPassed ? 'Pass' : 'Fail'} /{' '}
                            {r.weightedMatchesReference ? 'Exact' : 'Diff'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {r.status === 'completed' ? (
                          <span>
                            {r.quboTestsPassed ? 'Pass' : 'Fail'} /{' '}
                            {r.quboMatchesReference ? 'Exact' : 'Diff'}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {r.status === 'completed' ? (
                          r.quboMatchesExhaustive ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <XCircle className="h-4 w-4 text-amber-600" />
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">{r.processingTimeMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Program Inspector */}
      {inspected && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Inspect QuixBugs Program:</label>
              <select
                value={inspected.name}
                onChange={(e) => setInspectProblemName(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              >
                {QUIXBUGS.map((q) => (
                  <option key={q.name} value={q.name}>
                    {q.name} ({q.testCount} tests)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                onLoadIntoRepair({
                  title: `QuixBugs: ${inspected.name}`,
                  sourceCode: inspected.buggyCode,
                  errorMessage: `QuixBugs problem '${inspected.name}' (${inspected.category}).`,
                  testCases: inspected.testCode,
                });
                onNavigate('repair');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              Load into Repair Workbench <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-semibold text-rose-700">Buggy Implementation</div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs">
                {inspected.buggyCode}
              </pre>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold text-emerald-700">
                Correct Reference Implementation
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs">
                {inspected.correctCode}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
