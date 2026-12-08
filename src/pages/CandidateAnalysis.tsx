import React, { useState } from 'react';
import { CheckCircle2, XCircle, Layers, Info, FileCode, Copy, Check } from 'lucide-react';
import type { AppRoute, RepairSession } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { DiffViewer } from '../components/DiffViewer';
import { CodeEditor } from '../components/CodeEditor';
import { downloadPythonFile } from '../lib/reports';

interface CandidateAnalysisProps {
  session: RepairSession | null;
  onNavigate: (route: AppRoute) => void;
}

export const CandidateAnalysis: React.FC<CandidateAnalysisProps> = ({ session, onNavigate }) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    session?.finalSelectedCandidateId || session?.candidates[0]?.candidateId || null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!session) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <Layers className="mx-auto h-10 w-10 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">No Active Repair Session</h2>
        <p className="mt-1 text-sm text-slate-500">
          Run a repair in New Code Repair or reopen a session from Repair History to inspect all candidate validations and Explainable AI reasoning.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('repair')}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            New Code Repair
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Repair History
          </button>
        </div>
      </div>
    );
  }

  const activeCand =
    session.candidates.find((c) => c.candidateId === selectedId) || session.candidates[0];

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Candidate Selector Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Generated Candidates ({session.generatedCount} of {session.requestedCount} requested)
            </h2>
            <p className="text-xs text-slate-500">
              Each candidate underwent isolated 4-stage validation in Pyodide Web Workers.
            </p>
          </div>
          <StatusBadge variant={session.finalStatus === 'REPAIR_FOUND' ? 'success' : 'error'}>
            {session.finalStatus === 'REPAIR_FOUND'
              ? `Final Winner: ${session.finalSelectedCandidateId}`
              : 'No Reliable Repair Found'}
          </StatusBadge>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {session.candidates.map((cand) => {
            const isSelectedTab = activeCand?.candidateId === cand.candidateId;
            const isWinner = session.finalSelectedCandidateId === cand.candidateId;
            return (
              <button
                key={cand.candidateId}
                type="button"
                onClick={() => setSelectedId(cand.candidateId)}
                className={`rounded-lg border p-3 text-left transition ${
                  isSelectedTab
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-300'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {cand.candidateId}
                  </span>
                  {isWinner ? (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      SELECTED
                    </span>
                  ) : cand.validation.isEligible ? (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                      VALID
                    </span>
                  ) : (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                      FAILED
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-600 line-clamp-2">
                  {cand.identifiedIssue}
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Rank #{cand.weightedScore.rank}</span>
                  <span>Score {cand.weightedScore.rawWeightedScore.toFixed(2)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {activeCand && (
        <>
          {/* Patch Metadata & XAI Narrative */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Patch Metadata — {activeCand.candidateId}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeCand.candidateId, activeCand.repairedCode)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === activeCand.candidateId ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPythonFile(activeCand.repairedCode, `${activeCand.candidateId}.py`)
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileCode className="h-3.5 w-3.5" />
                    .py
                  </button>
                </div>
              </div>

              <dl className="mt-3 space-y-3 text-xs">
                <div>
                  <dt className="font-semibold text-slate-500">Identified Issue</dt>
                  <dd className="mt-0.5 text-slate-800">{activeCand.identifiedIssue}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Proposed Modification</dt>
                  <dd className="mt-0.5 text-slate-800">{activeCand.explanation}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Reason for Fix</dt>
                  <dd className="mt-0.5 text-slate-800">{activeCand.reasonForFix}</dd>
                </div>
              </dl>
            </div>

            {/* Module 7: Explainable AI */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Info className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Module 7 — Explainable AI Decision Summary
                </h3>
              </div>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div>
                  <dt className="font-semibold text-slate-500">What Changed</dt>
                  <dd className="mt-0.5 text-slate-800">{activeCand.explanationDetails.changeSummary}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Stages Passed / Failed</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {activeCand.explanationDetails.stagesPassed.map((s) => (
                      <StatusBadge key={s} variant="success">{s}</StatusBadge>
                    ))}
                    {activeCand.explanationDetails.stagesFailed.map((s) => (
                      <StatusBadge key={s} variant="error">{s}</StatusBadge>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Score & Ranking Rationale</dt>
                  <dd className="mt-0.5 text-slate-700">{activeCand.explanationDetails.scoreReasoning}</dd>
                  <dd className="mt-1 text-slate-700">{activeCand.explanationDetails.rankingReasoning}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5">
                  <dt className="font-semibold text-slate-700">Selection Outcome</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {activeCand.explanationDetails.selectionDecision}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* 4-Stage Validation Details */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900">
              Module 3 — Multi-Stage Validation Pipeline Breakdown
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {/* Stage A */}
              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>A. Syntax Validation</span>
                  {activeCand.validation.syntax.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-600" />
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {activeCand.validation.syntax.passed
                    ? 'Compiled cleanly with Python compile().'
                    : activeCand.validation.syntax.errors
                        .map((e) => `L${e.line}:${e.column} ${e.message}`)
                        .join('; ')}
                </p>
              </div>

              {/* Stage B */}
              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>B. AST Structural Check</span>
                  {activeCand.validation.ast.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-600" />
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  Functions: {activeCand.validation.ast.functions.join(', ') || 'None'}
                </p>
                {activeCand.validation.ast.undefinedNames.length > 0 && (
                  <p className="mt-1 text-xs font-medium text-rose-700">
                    Undefined: {activeCand.validation.ast.undefinedNames.join(', ')}
                  </p>
                )}
                {activeCand.validation.ast.structuralWarnings.map((w, i) => (
                  <p key={i} className="mt-1 text-xs text-amber-700">{w}</p>
                ))}
              </div>

              {/* Stage C */}
              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>C. Static Analysis</span>
                  <span className="font-mono text-xs text-slate-700">
                    {activeCand.validation.staticAnalysis.qualityScore.toFixed(2)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {activeCand.validation.staticAnalysis.toolLabel}
                </p>
                <p className="mt-1 text-xs text-slate-700">
                  {activeCand.validation.staticAnalysis.errorCount} error(s),{' '}
                  {activeCand.validation.staticAnalysis.warningCount} warning(s)
                </p>
              </div>

              {/* Stage D */}
              <div className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>D. Automated Tests</span>
                  {!activeCand.validation.testing.executed ? (
                    <span className="text-slate-400">N/A</span>
                  ) : activeCand.validation.testing.passedAll ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-600" />
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {activeCand.validation.testing.executed
                    ? `${activeCand.validation.testing.passedTests}/${activeCand.validation.testing.totalTests} passed (${activeCand.validation.validationTimeMs} ms)`
                    : 'No test cases supplied.'}
                </p>
                {activeCand.validation.testing.runtimeError && (
                  <p className="mt-1 font-mono text-[11px] text-rose-700">
                    {activeCand.validation.testing.runtimeError}
                  </p>
                )}
              </div>
            </div>

            {/* Static findings & test results */}
            {activeCand.validation.staticAnalysis.findings.length > 0 && (
              <div className="mt-4">
                <h4 className="text-xs font-semibold text-slate-700">Static Analysis Findings</h4>
                <div className="mt-1.5 space-y-1">
                  {activeCand.validation.staticAnalysis.findings.map((f, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded bg-slate-50 px-2.5 py-1.5 font-mono text-xs"
                    >
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          f.severity === 'error'
                            ? 'bg-rose-100 text-rose-800'
                            : f.severity === 'warning'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {f.code}
                      </span>
                      <span className="text-slate-400">L{f.line}</span>
                      <span className="text-slate-800">{f.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeCand.validation.testing.results.length > 0 && (
              <div className="mt-4">
                <h4 className="text-xs font-semibold text-slate-700">Test Case Execution Log</h4>
                <div className="mt-1.5 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {activeCand.validation.testing.results.map((tr, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        {tr.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        )}
                        <span className="font-mono font-medium text-slate-800">{tr.name}</span>
                        {tr.message && <span className="text-rose-700">— {tr.message}</span>}
                      </div>
                      <span className="font-mono text-slate-400">{tr.durationMs} ms</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Code Diff & Full Repaired Source */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <DiffViewer
              originalCode={session.sourceCode}
              repairedCode={activeCand.repairedCode}
              repairedLabel={activeCand.candidateId}
            />
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Full Candidate Source ({activeCand.candidateId})
              </div>
              <CodeEditor value={activeCand.repairedCode} readOnly height="340px" />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
