import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Award,
  Copy,
  Check,
  FileCode,
  ShieldCheck,
  Scale,
  Cpu,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { EvaluatedCandidate, RepairSession } from '../types';
import { DiffViewer } from './DiffViewer';
import { CodeEditor } from './CodeEditor';
import { StatusBadge } from './StatusBadge';
import { downloadPythonFile } from '../lib/reports';

interface PatchComparisonMatrixProps {
  session: RepairSession;
}

export const PatchComparisonMatrix: React.FC<PatchComparisonMatrixProps> = ({ session }) => {
  const [inspectedId, setInspectedId] = useState<string>(
    session.finalSelectedCandidateId || session.candidates[0]?.candidateId || ''
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'diff' | 'repaired' | 'original'>('diff');
  const [showTechDetails, setShowTechDetails] = useState(false);

  const activeCand: EvaluatedCandidate | undefined =
    session.candidates.find((c) => c.candidateId === inspectedId) || session.candidates[0];

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Side-by-Side Comparison Matrix */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e2dc] px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Candidate Comparison Matrix ({session.generatedCount} of {session.requestedCount})
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Select any candidate to inspect its code diff, validation gates, and selection justification.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-900">
              <Scale className="h-3.5 w-3.5 text-blue-700" />
              Weighted: {session.weightedRanking.selectedCandidateId || 'None'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-1 font-medium text-teal-900">
              <Cpu className="h-3.5 w-3.5 text-teal-700" />
              QUBO-SA: {session.quboResult.simulatedAnnealing.selectedCandidateId || 'None'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e5e2dc] bg-[#faf9f6] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-3">Patch</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Validation Gates (Syntax · AST · Static · Tests)</th>
                <th className="px-3 py-3">Weighted Score</th>
                <th className="px-3 py-3">QUBO Quality</th>
                <th className="px-4 py-3">Root Cause & Justification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {session.candidates.map((cand) => {
                const isWinner = session.finalSelectedCandidateId === cand.candidateId;
                const isSelectedRow = activeCand?.candidateId === cand.candidateId;
                const qMetric = session.quboResult.candidateMetrics.find(
                  (m) => m.candidateId === cand.candidateId
                );

                return (
                  <tr
                    key={cand.candidateId}
                    onClick={() => setInspectedId(cand.candidateId)}
                    className={`cursor-pointer transition-colors ${
                      isSelectedRow
                        ? 'bg-blue-50/70'
                        : isWinner
                          ? 'bg-teal-50/35 hover:bg-teal-50/60'
                          : 'hover:bg-stone-50'
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-zinc-900">
                          {cand.candidateId}
                        </span>
                        {isWinner && <Award className="h-4 w-4 text-teal-700" />}
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                        Rank #{cand.weightedScore.rank}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 align-top">
                      {isWinner ? (
                        <StatusBadge variant="success">Selected Winner</StatusBadge>
                      ) : cand.validation.isEligible ? (
                        <StatusBadge variant="info">Eligible Runner-Up</StatusBadge>
                      ) : (
                        <StatusBadge variant="error">Rejected</StatusBadge>
                      )}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {session.weightedRanking.selectedCandidateId === cand.candidateId && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-900">
                            Weighted #1
                          </span>
                        )}
                        {session.quboResult.simulatedAnnealing.selectedCandidateId ===
                          cand.candidateId && (
                          <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                            QUBO #1
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        <GatePill
                          label="Syntax"
                          state={cand.validation.syntax.passed ? 'pass' : 'fail'}
                        />
                        <GatePill label="AST" state={cand.validation.ast.passed ? 'pass' : 'fail'} />
                        <GatePill
                          label={`Static ${cand.validation.staticAnalysis.qualityScore.toFixed(1)}`}
                          state={
                            !cand.validation.staticAnalysis.passed
                              ? 'fail'
                              : cand.validation.staticAnalysis.warningCount > 0
                                ? 'warn'
                                : 'pass'
                          }
                        />
                        <GatePill
                          label={
                            cand.validation.testing.executed
                              ? `Tests ${cand.validation.testing.passedTests}/${cand.validation.testing.totalTests}`
                              : 'No Tests'
                          }
                          state={
                            !cand.validation.testing.executed
                              ? 'warn'
                              : cand.validation.testing.passedAll &&
                                  !cand.validation.testing.runtimeError
                                ? 'pass'
                                : 'fail'
                          }
                        />
                      </div>
                    </td>

                    <td className="w-36 px-3 py-3.5 align-top">
                      <div className="font-mono font-semibold text-zinc-900 tabular-nums">
                        {cand.weightedScore.rawWeightedScore.toFixed(3)}
                      </div>
                      <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-stone-200">
                        <div
                          className={`h-full rounded-full ${
                            cand.validation.isEligible ? 'bg-[#1e40af]' : 'bg-rose-400'
                          }`}
                          style={{
                            width: `${Math.round(cand.weightedScore.rawWeightedScore * 100)}%`,
                          }}
                        />
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 align-top font-mono tabular-nums">
                      <div className="font-semibold text-zinc-900">
                        q = {qMetric ? qMetric.qualityScore.toFixed(3) : '0.000'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        Q_ii = {qMetric ? qMetric.linearBias.toFixed(2) : '—'}
                      </div>
                    </td>

                    <td className="max-w-sm px-4 py-3.5 align-top">
                      <div className="font-medium text-zinc-900">{cand.identifiedIssue}</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-zinc-600">
                        {cand.explanationDetails.selectionDecision}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Candidate Inspector */}
      {activeCand && (
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e2dc] pb-4">
            <div className="flex items-center gap-2.5">
              <span className="rounded-md bg-zinc-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                {activeCand.candidateId}
              </span>
              {session.finalSelectedCandidateId === activeCand.candidateId ? (
                <StatusBadge variant="success">Selected Final Repair</StatusBadge>
              ) : activeCand.validation.isEligible ? (
                <StatusBadge variant="info">Eligible Candidate</StatusBadge>
              ) : (
                <StatusBadge variant="error">Failed Validation Gate</StatusBadge>
              )}
              <span className="text-xs text-zinc-500 tabular-nums">
                Validated in {activeCand.validation.validationTimeMs} ms
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('diff')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    viewMode === 'diff'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Code Diff
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('repaired')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    viewMode === 'repaired'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Full Repaired Code
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('original')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    viewMode === 'original'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Original Code
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(activeCand.candidateId, activeCand.repairedCode)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
              >
                {copiedId === activeCand.candidateId ? (
                  <Check className="h-3.5 w-3.5 text-teal-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === activeCand.candidateId ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadPythonFile(activeCand.repairedCode, `${activeCand.candidateId}.py`)
                }
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
              >
                <FileCode className="h-3.5 w-3.5" />
                Download .py
              </button>
            </div>
          </div>

          {/* Justification & Expandable Technical Distinction */}
          <div
            className={`mt-4 rounded-lg border p-4 text-xs ${
              session.finalSelectedCandidateId === activeCand.candidateId
                ? 'border-teal-200 bg-teal-50/70 text-teal-950'
                : activeCand.validation.isEligible
                  ? 'border-blue-200 bg-blue-50/70 text-blue-950'
                  : 'border-rose-200 bg-rose-50/70 text-rose-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Selection Justification — {activeCand.candidateId}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowTechDetails((s) => !s)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold underline hover:no-underline"
              >
                {showTechDetails ? 'Hide Technical Distinction' : 'Explain Scoring vs QUBO'}
                {showTechDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <p className="mt-1 leading-relaxed">{activeCand.explanationDetails.selectionDecision}</p>
            <p className="mt-1 text-[11px] opacity-85">
              {activeCand.explanationDetails.rankingReasoning}
            </p>

            {showTechDetails && (
              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-black/10 pt-3 text-[11px] sm:grid-cols-2">
                <div>
                  <strong>1. Eligibility (Hard Gate):</strong> Candidate must pass Syntax, AST scope
                  validation, and 100% of available tests. Ineligible patches cannot win.
                </div>
                <div>
                  <strong>2. Weighted Score:</strong> Linear sum of Syntax, AST, Static Quality, and
                  Test Pass Rate using configurable weights.
                </div>
                <div>
                  <strong>3. QUBO Objective Value E(x):</strong> Combines validation quality{' '}
                  <code className="font-mono">q_i</code> (not a probability of correctness) with
                  patch minimality, invalidation penalty, and cardinality constraint.
                </div>
                <div>
                  <strong>4. Classical Simulated Annealing:</strong> Heuristic thermal search over
                  binary bitstrings <code className="font-mono">{'{0,1}^N'}</code> verified by
                  Exhaustive Search (no quantum hardware used).
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-4 text-xs">
                <h4 className="font-semibold text-zinc-900">Modification Summary</h4>
                <dl className="mt-2.5 space-y-2.5">
                  <div>
                    <dt className="font-medium text-zinc-500">Bug Identified</dt>
                    <dd className="mt-0.5 text-zinc-900">{activeCand.identifiedIssue}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-zinc-500">What Changed</dt>
                    <dd className="mt-0.5 text-zinc-800">
                      {activeCand.explanationDetails.changeSummary}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-zinc-500">Why It Addresses the Bug</dt>
                    <dd className="mt-0.5 text-zinc-800">{activeCand.reasonForFix}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-lg border border-[#e5e2dc] p-4 text-xs">
                <h4 className="font-semibold text-zinc-900">Validation Execution Log</h4>
                {activeCand.validation.testing.runtimeError && (
                  <div className="mt-2 rounded bg-rose-50 p-2 font-mono text-[11px] text-rose-800">
                    {activeCand.validation.testing.runtimeError}
                  </div>
                )}
                {activeCand.validation.testing.results.length > 0 && (
                  <div className="mt-2 divide-y divide-stone-100">
                    {activeCand.validation.testing.results.map((tr, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 py-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {tr.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                          )}
                          <span className="truncate font-mono text-zinc-800">{tr.name}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums">
                          {tr.durationMs} ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {activeCand.validation.staticAnalysis.findings.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-stone-100 pt-2.5">
                    <div className="text-[11px] font-semibold text-zinc-500">
                      Static Analysis Findings
                    </div>
                    {activeCand.validation.staticAnalysis.findings.map((f, i) => (
                      <div key={i} className="font-mono text-[11px] text-zinc-700">
                        <span className="font-semibold">{f.code}</span> (L{f.line}): {f.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              {viewMode === 'diff' ? (
                <DiffViewer
                  originalCode={session.sourceCode}
                  repairedCode={activeCand.repairedCode}
                  repairedLabel={`Patch ${activeCand.candidateId}`}
                />
              ) : viewMode === 'repaired' ? (
                <CodeEditor value={activeCand.repairedCode} readOnly height="360px" />
              ) : (
                <CodeEditor value={session.sourceCode} readOnly height="360px" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const GatePill: React.FC<{ label: string; state: 'pass' | 'fail' | 'warn' }> = ({
  label,
  state,
}) => (
  <span
    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
      state === 'pass'
        ? 'bg-teal-50 text-teal-800'
        : state === 'warn'
          ? 'bg-amber-50 text-amber-900'
          : 'bg-rose-50 text-rose-800'
    }`}
  >
    {state === 'pass' ? (
      <CheckCircle2 className="h-2.5 w-2.5 text-teal-700" />
    ) : state === 'fail' ? (
      <XCircle className="h-2.5 w-2.5 text-rose-600" />
    ) : null}
    {label}
  </span>
);
