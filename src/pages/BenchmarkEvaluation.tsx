import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  CheckCircle2,
  XCircle,
  FlaskConical,
  ArrowUpRight,
  ShieldCheck,
  Pause,
  RotateCcw,
  Download,
  FileSpreadsheet,
  Info,
} from 'lucide-react';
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
import { ApiClientError } from '../lib/apiClient';
import { isLocalLoopbackUrl } from '../lib/localLlmClient';
import { sharedPyodideClient } from '../lib/pyodideClient';
import { runAutomatedRepairPipeline } from '../lib/pipeline';
import {
  downloadBenchmarkCsvReport,
  downloadBenchmarkPdfReport,
} from '../lib/reports';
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

function buildSummaryFromResults(
  results: BenchmarkProgramResult[],
  provider: LLMProviderId,
  model: string,
  totalSelected: number
): BenchmarkSummary {
  const completedOrFailed = results.filter(
    (r) => r.status === 'completed' || r.status === 'failed'
  );
  const n = Math.max(1, completedOrFailed.length);
  const completedOnly = results.filter((r) => r.status === 'completed');
  const successfulRepairs = completedOnly.filter((r) => r.quboTestsPassed).length;
  const failedRepairs = completedOrFailed.length - successfulRepairs;
  const pendingCount = results.filter(
    (r) => r.status === 'pending' || r.status === 'running' || r.status === 'skipped'
  ).length;

  const llmLatencies = completedOnly
    .map((r) => r.llmLatencyMs)
    .filter((v): v is number => typeof v === 'number');
  const avgLlmLatencyMs =
    llmLatencies.length > 0
      ? Math.round(llmLatencies.reduce((a, b) => a + b, 0) / llmLatencies.length)
      : 0;

  return {
    executedAt: new Date().toISOString(),
    provider,
    model,
    totalSelected,
    totalEvaluated: completedOrFailed.length,
    successfulRepairs,
    failedRepairs,
    pendingCount,
    candidateGenerationSuccessRate:
      completedOrFailed.filter((r) => r.generatedCount > 0).length / n,
    syntaxValidationRate: completedOrFailed.filter((r) => r.anySyntaxValid).length / n,
    testPassRate: completedOrFailed.filter((r) => r.anyTestsPassed).length / n,
    weightedRepairRate: completedOrFailed.filter((r) => r.weightedTestsPassed).length / n,
    quboRepairRate: successfulRepairs / n,
    weightedReferenceMatchRate:
      completedOrFailed.filter((r) => r.weightedMatchesReference).length / n,
    quboReferenceMatchRate:
      completedOrFailed.filter((r) => r.quboMatchesReference).length / n,
    quboExhaustiveMatchRate:
      completedOnly.filter((r) => r.quboMatchesExhaustive).length /
      Math.max(1, completedOnly.length),
    algorithmAgreementRate:
      completedOnly.filter((r) => r.algorithmsAgree).length /
      Math.max(1, completedOnly.length),
    averageLlmLatencyMs: avgLlmLatencyMs,
    averageProcessingTimeMs: Math.round(
      completedOrFailed.reduce((acc, r) => acc + r.processingTimeMs, 0) / n
    ),
    results,
  };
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
  const [concurrency, setConcurrency] = useState<number>(1);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pageIdx, setPageIdx] = useState(0);

  const [verifyingRef, setVerifyingRef] = useState(false);
  const [refVerifyResults, setRefVerifyResults] = useState<
    Array<{ name: string; buggyPassed: boolean; correctPassed: boolean; totalTests: number }>
  >([]);

  const [inspectProblemName, setInspectProblemName] = useState<string>(
    QUIXBUGS[0]?.name || 'bitcount'
  );
  const inspected = useMemo(
    () => QUIXBUGS.find((q) => q.name === inspectProblemName) || QUIXBUGS[0],
    [inspectProblemName]
  );

  const cancelRef = useRef(false);
  const abortCtrlRef = useRef<AbortController | null>(null);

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

  const evaluatePrograms = async (
    targetNames: string[],
    existingResults: BenchmarkProgramResult[] = []
  ) => {
    if (targetNames.length === 0) {
      setErrorMsg('No programs selected to evaluate.');
      return;
    }

    if (settings.enterpriseMode && settings.provider !== 'custom') {
      setErrorMsg(
        'Enterprise Mode is active: switch to Custom OpenAI-Compatible or disable Enterprise Mode in Settings.'
      );
      return;
    }

    const activeProvider = providers.find((p) => p.id === settings.provider);
    const isBrowserLocal =
      settings.provider === 'custom' && isLocalLoopbackUrl(settings.customBaseUrl);
    const hasKey =
      isBrowserLocal ||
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
    cancelRef.current = false;

    const resultMap = new Map<string, BenchmarkProgramResult>();
    for (const r of existingResults) {
      resultMap.set(r.name, r);
    }
    for (const name of targetNames) {
      if (!resultMap.has(name)) {
        resultMap.set(name, {
          name,
          status: 'pending',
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
          processingTimeMs: 0,
        });
      }
    }

    const commitProgress = () => {
      const ordered = Array.from(resultMap.values());
      const summary = buildSummaryFromResults(
        ordered,
        settings.provider,
        settings.model,
        ordered.length
      );
      saveBenchmarkSummary(summary);
      onSummaryUpdated(summary);
    };

    commitProgress();

    const queue = targetNames.filter((name) => {
      const curr = resultMap.get(name);
      return !curr || curr.status !== 'completed';
    });

    const runOne = async (probName: string) => {
      const prob = QUIXBUGS.find((q) => q.name === probName);
      if (!prob || cancelRef.current) return;

      resultMap.set(probName, {
        ...resultMap.get(probName)!,
        status: 'running',
        errorMessage: undefined,
      });
      commitProgress();

      const t0 = performance.now();
      try {
        // Step 3 of benchmark spec: Run original buggy implementation against tests first
        const buggyVal = await sharedPyodideClient.validateCandidate(
          {
            candidateId: 'buggy-baseline',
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
        const buggyReproducedFailure = !buggyVal.testing.passedAll;

        // Steps 4-9: Repair pipeline with exponential backoff on HTTP 429 rate limits
        let session = null;
        let attempt = 0;
        const maxAttempts = 3;
        while (attempt < maxAttempts) {
          if (cancelRef.current) throw new ApiClientError('Cancelled', 499, 'CANCELLED');
          abortCtrlRef.current = new AbortController();
          try {
            session = await runAutomatedRepairPipeline({
              title: `QuixBugs: ${prob.name}`,
              sourceCode: prob.buggyCode,
              errorMessage: `QuixBugs benchmark problem '${prob.name}' (${prob.category}).`,
              testCases: prob.testCode,
              provider: settings.provider,
              model: settings.model,
              candidateCount: settings.defaultCandidateCount,
              userApiKey: userApiKeys[settings.provider],
              settings,
              authUser,
              signal: abortCtrlRef.current.signal,
            });
            break;
          } catch (err) {
            attempt++;
            const isRateLimited =
              err instanceof ApiClientError && (err.code === 'RATE_LIMITED' || err.status === 429);
            if (!isRateLimited || attempt >= maxAttempts || cancelRef.current) {
              throw err;
            }
            const waitSec = Math.min(30, (err.retryAfterSeconds || 4) * attempt);
            setProgressText(
              `Rate limit hit on ${prob.name}. Backing off ${waitSec}s (retry ${attempt}/${maxAttempts - 1})...`
            );
            await new Promise((r) => setTimeout(r, waitSec * 1000));
          }
        }

        if (!session) throw new Error('Pipeline returned no session.');

        const wCand = session.candidates.find(
          (c) => c.candidateId === session.weightedRanking.selectedCandidateId
        );
        const qCand = session.candidates.find(
          (c) => c.candidateId === session.quboResult.simulatedAnnealing.selectedCandidateId
        );
        const normRef = normalizePythonForRefMatch(prob.correctCode);

        resultMap.set(probName, {
          name: prob.name,
          status: 'completed',
          buggyReproducedFailure,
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
          algorithmsAgree: session.comparison.algorithmsAgree,
          llmLatencyMs: session.llmLatencyMs,
          processingTimeMs: Math.round(performance.now() - t0),
        });
      } catch (err) {
        const cancelled = err instanceof ApiClientError && err.code === 'CANCELLED';
        resultMap.set(probName, {
          ...resultMap.get(probName)!,
          status: cancelled ? 'skipped' : 'failed',
          errorMessage: cancelled
            ? 'Paused / cancelled by user'
            : err instanceof Error
              ? err.message
              : 'Evaluation failed',
          processingTimeMs: Math.round(performance.now() - t0),
        });
      }
      commitProgress();
    };

    let idx = 0;
    const workerCount = Math.min(2, Math.max(1, concurrency));
    const runWorker = async () => {
      while (idx < queue.length && !cancelRef.current) {
        const myIdx = idx++;
        const pName = queue[myIdx];
        setProgressText(
          `Evaluating [${myIdx + 1}/${queue.length}] ${pName} via ${settings.provider}/${settings.model}...`
        );
        await runOne(pName);
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    // Mark remaining pending items as skipped if cancelled
    if (cancelRef.current) {
      for (const [k, v] of resultMap.entries()) {
        if (v.status === 'pending' || v.status === 'running') {
          resultMap.set(k, { ...v, status: 'skipped', errorMessage: 'Paused by user' });
        }
      }
      commitProgress();
    }

    setRunningBenchmark(false);
    setProgressText('');
  };

  const handlePauseOrCancel = () => {
    cancelRef.current = true;
    abortCtrlRef.current?.abort();
    sharedPyodideClient.terminate();
  };

  const handleResumeOrRetryFailed = () => {
    if (!benchmarkSummary) return;
    const remaining = benchmarkSummary.results
      .filter((r) => r.status !== 'completed')
      .map((r) => r.name);
    if (remaining.length === 0) return;
    const allNames = benchmarkSummary.results.map((r) => r.name);
    void evaluatePrograms(allNames, benchmarkSummary.results);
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
          metric: 'QUBO Ref Match',
          rate: Math.round(benchmarkSummary.quboReferenceMatchRate * 100),
        },
      ]
    : [];

  const pageSize = 10;
  const totalPages = benchmarkSummary
    ? Math.max(1, Math.ceil(benchmarkSummary.results.length / pageSize))
    : 1;
  const pagedResults = benchmarkSummary
    ? benchmarkSummary.results.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize)
    : [];
  const hasIncomplete = Boolean(
    benchmarkSummary?.results.some((r) => r.status !== 'completed')
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-blue-700" />
              <h2 className="text-base font-bold text-zinc-900">
                QuixBugs Python Benchmark Evaluation (40 Programs)
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-600">
              Evaluates MIT-licensed <code className="font-mono">jkoppel/QuixBugs</code> programs
              and separates <strong>passing available tests</strong> from{' '}
              <strong>matching the reference implementation</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={verifyingRef || runningBenchmark || selectedNames.length === 0}
              onClick={handleVerifyReferenceInPyodide}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              {verifyingRef ? 'Verifying...' : 'Verify Tests Only (No LLM)'}
            </button>

            {runningBenchmark ? (
              <button
                type="button"
                onClick={handlePauseOrCancel}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Pause className="h-4 w-4" />
                Pause / Cancel
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={verifyingRef || selectedNames.length === 0}
                  onClick={() => evaluatePrograms(selectedNames)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e40af] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e3a8a] disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Run Selected ({selectedNames.length})
                </button>
                <button
                  type="button"
                  disabled={verifyingRef}
                  onClick={() => {
                    const all = QUIXBUGS.map((q) => q.name);
                    setSelectedNames(all);
                    void evaluatePrograms(all);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-50"
                >
                  Run All 40
                </button>
              </>
            )}
          </div>
        </div>

        {/* Concurrency & API Usage Estimate */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e5e2dc] bg-[#faf9f6] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-zinc-700">
            <Info className="h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              <strong>Estimated API usage:</strong> {selectedNames.length} LLM request(s) (1
              request per program × {settings.defaultCandidateCount} candidates). Progress saves
              after each program.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="font-medium text-zinc-600" htmlFor="bench-concurrency">
              Concurrency:
            </label>
            <select
              id="bench-concurrency"
              value={concurrency}
              disabled={runningBenchmark}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="rounded border border-stone-300 bg-white px-2 py-1 text-xs"
            >
              <option value={1}>1 (Free-Tier Safe)</option>
              <option value={2}>2 (Faster Batch)</option>
            </select>
          </div>
        </div>

        {progressText && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-950">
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
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-zinc-700">
              QuixBugs Programs ({selectedNames.length} selected of {QUIXBUGS.length})
            </span>
            <div className="flex shrink-0 gap-3">
              <button
                type="button"
                onClick={() => setSelectedNames(QUIXBUGS.slice(0, 5).map((q) => q.name))}
                className="whitespace-nowrap font-medium text-blue-700 hover:underline"
              >
                Quick 5
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames(QUIXBUGS.map((q) => q.name))}
                className="whitespace-nowrap font-medium text-blue-700 hover:underline"
              >
                Select All 40
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames([])}
                className="whitespace-nowrap text-zinc-500 hover:underline"
              >
                Clear Selection
              </button>
            </div>
          </div>
          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-2.5">
            {QUIXBUGS.map((q) => {
              const checked = selectedNames.includes(q.name);
              return (
                <button
                  key={q.name}
                  type="button"
                  onClick={() => toggleProgram(q.name)}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] transition ${
                    checked
                      ? 'border-[#1e40af] bg-[#1e40af] text-white'
                      : 'border-stone-200 bg-white text-zinc-700 hover:bg-stone-100'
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
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-zinc-900">
            Pyodide Harness Verification (Buggy vs Reference Implementation)
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5e2dc] bg-[#faf9f6] text-zinc-600">
                  <th className="px-3 py-2">Program</th>
                  <th className="px-3 py-2">Buggy Code Fails Tests?</th>
                  <th className="px-3 py-2">Reference Code Passes All Tests?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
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

      {/* Benchmark Summary & Exports */}
      {!benchmarkSummary ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <StatusBadge variant="warning">Pending Evaluation</StatusBadge>
          <p className="mt-2 text-sm font-medium text-zinc-700">
            No live LLM benchmark evaluation has been executed yet.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Metrics are calculated strictly from actual completed runs — never fabricated.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs">
            <div className="text-xs text-zinc-600">
              Latest evaluation: <strong>{new Date(benchmarkSummary.executedAt).toLocaleString()}</strong>{' '}
              • <span className="font-mono">{benchmarkSummary.provider}/{benchmarkSummary.model}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasIncomplete && !runningBenchmark && (
                <button
                  type="button"
                  onClick={handleResumeOrRetryFailed}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resume / Retry Incomplete
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadBenchmarkPdfReport(benchmarkSummary)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => downloadBenchmarkCsvReport(benchmarkSummary)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs">
              <div className="text-xs text-zinc-500">Programs Evaluated</div>
              <div className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">
                {benchmarkSummary.totalEvaluated}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                {benchmarkSummary.pendingCount ?? 0} pending/skipped
              </div>
            </div>
            <div className="rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs">
              <div className="text-xs text-zinc-500">Weighted Test-Pass</div>
              <div className="mt-1 text-2xl font-bold text-blue-800 tabular-nums">
                {(benchmarkSummary.weightedRepairRate * 100).toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Exact ref match: {(benchmarkSummary.weightedReferenceMatchRate * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs">
              <div className="text-xs text-zinc-500">QUBO-SA Test-Pass</div>
              <div className="mt-1 text-2xl font-bold text-teal-700 tabular-nums">
                {(benchmarkSummary.quboRepairRate * 100).toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Exact ref match: {(benchmarkSummary.quboReferenceMatchRate * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-[#e5e2dc] bg-white p-4 shadow-xs">
              <div className="text-xs text-zinc-500">Agreement / Avg Time</div>
              <div className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">
                {benchmarkSummary.algorithmAgreementRate !== undefined
                  ? `${(benchmarkSummary.algorithmAgreementRate * 100).toFixed(0)}%`
                  : `${(benchmarkSummary.quboExhaustiveMatchRate * 100).toFixed(0)}%`}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Avg repair: {benchmarkSummary.averageProcessingTimeMs} ms
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-zinc-900">
              Benchmark Rates (%) — Test Passing vs Exact Reference Match
            </h3>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e2dc" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="rate"
                    name="Measured Rate (%)"
                    fill="#1e40af"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">
                Per-Program Results ({benchmarkSummary.results.length})
              </h3>
              {totalPages > 1 && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={pageIdx === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                    className="rounded border border-stone-300 px-2 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="tabular-nums text-zinc-600">
                    Page {pageIdx + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={pageIdx >= totalPages - 1}
                    onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                    className="rounded border border-stone-300 px-2 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[#e5e2dc] bg-[#faf9f6] text-zinc-600">
                    <th className="px-3 py-2">Program</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Gen</th>
                    <th className="px-3 py-2">Weighted (Tests / Ref)</th>
                    <th className="px-3 py-2">QUBO-SA (Tests / Ref)</th>
                    <th className="px-3 py-2">SA = Exh</th>
                    <th className="px-3 py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {pagedResults.map((r) => (
                    <tr key={r.name}>
                      <td className="px-3 py-2 font-mono font-semibold text-zinc-900">{r.name}</td>
                      <td className="px-3 py-2">
                        <StatusBadge
                          variant={
                            r.status === 'completed'
                              ? 'success'
                              : r.status === 'failed'
                                ? 'error'
                                : r.status === 'running'
                                  ? 'info'
                                  : r.status === 'skipped'
                                    ? 'warning'
                                    : 'neutral'
                          }
                        >
                          {r.status}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2">{r.generatedCount}</td>
                      <td className="px-3 py-2">
                        {r.status === 'failed' || r.status === 'skipped' ? (
                          <span className="text-rose-700">{r.errorMessage}</span>
                        ) : r.status === 'completed' ? (
                          <span>
                            {r.weightedTestsPassed ? 'Pass' : 'Fail'} /{' '}
                            {r.weightedMatchesReference ? 'Exact' : 'Diff'}
                          </span>
                        ) : (
                          '—'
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
                            <CheckCircle2 className="h-4 w-4 text-teal-700" />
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
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-zinc-700">
                Inspect QuixBugs Program:
              </label>
              <select
                value={inspected.name}
                onChange={(e) => setInspectProblemName(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs"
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
              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100"
            >
              Load into Repair Workbench <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-semibold text-rose-700">Buggy Implementation</div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-3 font-mono text-xs">
                {inspected.buggyCode}
              </pre>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold text-teal-800">
                Correct Reference Implementation
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-3 font-mono text-xs">
                {inspected.correctCode}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
