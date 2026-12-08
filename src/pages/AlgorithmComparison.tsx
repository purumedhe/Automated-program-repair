import React from 'react';
import { GitCompare, Cpu, Scale, AlertCircle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import type { AppRoute, RepairSession } from '../types';
import { StatusBadge } from '../components/StatusBadge';

interface AlgorithmComparisonProps {
  session: RepairSession | null;
  onNavigate: (route: AppRoute) => void;
}

export const AlgorithmComparison: React.FC<AlgorithmComparisonProps> = ({
  session,
  onNavigate,
}) => {
  if (!session) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <GitCompare className="mx-auto h-10 w-10 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No Active Repair Session to Compare
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Run a repair pipeline first to inspect Weighted-Score Ranking, the QUBO Matrix, Simulated Annealing convergence, and Exhaustive Search verification.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('repair')}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Go to New Code Repair
        </button>
      </div>
    );
  }

  const { weightedRanking, quboResult, comparison } = session;

  const scoreChartData = session.candidates.map((c) => {
    const qMetric = quboResult.candidateMetrics.find((m) => m.candidateId === c.candidateId);
    return {
      candidate: c.candidateId,
      weightedScore: Number(c.weightedScore.rawWeightedScore.toFixed(3)),
      quboQuality: Number((qMetric?.qualityScore ?? 0).toFixed(3)),
      eligible: c.validation.isEligible ? 'Valid' : 'Invalid',
    };
  });

  const saTraceData = quboResult.simulatedAnnealing.energyTrace.slice(0, 80);

  return (
    <div className="space-y-6">
      {/* Classical Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/80 p-4 text-xs text-slate-700">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
        <div>
          <span className="font-semibold text-slate-900">Methodological Clarification:</span> This module formulates candidate selection as a Quadratic Unconstrained Binary Optimization (QUBO) problem and solves it locally using <strong>Classical Simulated Annealing</strong>, verified against <strong>Exhaustive Search</strong> over all 2^N states. No quantum hardware is used, and no quantum advantage is claimed.
        </div>
      </div>

      {/* Top Comparison Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Weighted-Score Ranking
            </span>
            <Scale className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-slate-900">
            {comparison.weightedSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Runtime: {comparison.weightedTimeMs} ms
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              QUBO + Simulated Annealing
            </span>
            <Cpu className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-slate-900">
            {comparison.quboSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Energy: {quboResult.simulatedAnnealing.objectiveEnergy.toFixed(4)} •{' '}
            {quboResult.simulatedAnnealing.iterations} iters ({comparison.quboTimeMs} ms)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Exhaustive Search Check
            </span>
            <StatusBadge variant={quboResult.saMatchesExhaustive ? 'success' : 'warning'}>
              {quboResult.saMatchesExhaustive ? 'SA = Exact' : 'SA ≠ Exact'}
            </StatusBadge>
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-slate-900">
            {comparison.exhaustiveSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {quboResult.exhaustiveSearch.statesEvaluated} states checked ({comparison.exhaustiveTimeMs} ms)
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Outcome Comparison</h3>
          <StatusBadge variant={comparison.algorithmsAgree ? 'success' : 'info'}>
            {comparison.algorithmsAgree ? 'Algorithms Agreed' : 'Selection Diverged'}
          </StatusBadge>
        </div>
        <p className="mt-2 text-sm text-slate-700">{comparison.summary}</p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Candidate Scores: Weighted vs QUBO Quality
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Compares normalized Weighted Score against QUBO intrinsic quality q_i (which also incorporates patch minimality).
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="candidate" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="weightedScore" name="Weighted Score" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="quboQuality" name="QUBO Quality q_i" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Simulated Annealing Energy Convergence
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Objective energy E(x) over cooling schedule (T₀={quboResult.parameters.initialTemperature}, α={quboResult.parameters.coolingRate}).
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={saTraceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="currentEnergy"
                  name="Current Energy"
                  stroke="#94a3b8"
                  dot={false}
                  strokeWidth={1.5}
                />
                <Line
                  type="monotone"
                  dataKey="bestEnergy"
                  name="Best Valid Energy"
                  stroke="#4f46e5"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Weighted-Score Ranking Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900">
          Module 4 — Weighted-Score Ranking Table
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Configured weights: Syntax={weightedRanking.weights.syntax.toFixed(2)}, AST={weightedRanking.weights.ast.toFixed(2)}, Static={weightedRanking.weights.staticAnalysis.toFixed(2)}, Tests={weightedRanking.weights.tests.toFixed(2)}. Hard gating ensures invalid candidates never outrank valid ones.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2.5 font-semibold">Rank</th>
                <th className="px-3 py-2.5 font-semibold">Candidate</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3 py-2.5 font-semibold">Syntax</th>
                <th className="px-3 py-2.5 font-semibold">AST</th>
                <th className="px-3 py-2.5 font-semibold">Static</th>
                <th className="px-3 py-2.5 font-semibold">Tests</th>
                <th className="px-3 py-2.5 font-semibold">Weighted Score</th>
                <th className="px-3 py-2.5 font-semibold">QUBO Bias Q_ii</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {weightedRanking.ranked.map((r) => {
                const qm = quboResult.candidateMetrics.find((m) => m.candidateId === r.candidateId);
                return (
                  <tr key={r.candidateId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">#{r.rank}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                      {r.candidateId}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge variant={r.isEligible ? 'success' : 'error'}>
                        {r.isEligible ? 'Eligible' : 'Invalid'}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{r.syntaxScore.toFixed(2)}</td>
                    <td className="px-3 py-2.5 font-mono">{r.astScore.toFixed(2)}</td>
                    <td className="px-3 py-2.5 font-mono">{r.staticScore.toFixed(2)}</td>
                    <td className="px-3 py-2.5 font-mono">{r.testScore.toFixed(2)}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">
                      {r.rawWeightedScore.toFixed(4)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {qm ? qm.linearBias.toFixed(3) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* QUBO Matrix Visualization */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900">
          Module 5 — QUBO Matrix Q (Constant Offset c = {quboResult.constantOffset})
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Diagonal entries encode candidate quality and invalidation penalty; off-diagonal entries enforce single-candidate cardinality plus similarity regularization.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="border-collapse font-mono text-xs">
            <thead>
              <tr>
                <th className="border border-slate-200 bg-slate-50 px-3 py-1.5" />
                {session.candidates.map((c) => (
                  <th
                    key={c.candidateId}
                    className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-700"
                  >
                    {c.candidateId}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quboResult.matrixQ.map((row, i) => (
                <tr key={i}>
                  <th className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-slate-700">
                    {session.candidates[i]?.candidateId}
                  </th>
                  {row.map((val, j) => (
                    <td
                      key={j}
                      className={`border border-slate-200 px-3 py-1.5 text-right ${
                        i === j
                          ? val < 0
                            ? 'bg-emerald-50 font-semibold text-emerald-900'
                            : 'bg-rose-50 font-semibold text-rose-900'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      {val.toFixed(3)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
