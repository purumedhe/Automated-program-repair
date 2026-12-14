import React, { useState } from 'react';
import {
  GitCompare,
  Cpu,
  Scale,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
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
  const [showMathDetails, setShowMathDetails] = useState(false);

  if (!session) {
    return (
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-10 text-center shadow-xs">
        <GitCompare className="mx-auto h-10 w-10 text-zinc-400" />
        <h2 className="mt-3 text-base font-semibold text-zinc-900">
          No Active Repair Session to Compare
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Run a repair pipeline first to inspect Weighted-Score Ranking, the QUBO Matrix, Simulated Annealing convergence, and Exhaustive Search verification.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('repair')}
          className="mt-4 rounded-lg bg-[#1e40af] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e3a8a]"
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
    };
  });

  const saTraceData = quboResult.simulatedAnnealing.energyTrace.slice(0, 80);

  return (
    <div className="space-y-6">
      {/* Plain-English + Technical Notice */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-4 text-xs text-zinc-700 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <div>
              <span className="font-semibold text-zinc-900">How These Two Methods Work:</span>{' '}
              <strong>Weighted-Score Ranking</strong> adds up points for syntax, AST structure, code
              quality, and test passes. <strong>QUBO Optimization</strong> turns selection into an
              energy-minimization puzzle solved classically via{' '}
              <strong>Simulated Annealing</strong> (no quantum hardware used), favoring patches that
              pass all gates with minimal edits.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowMathDetails((s) => !s)}
            className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
          >
            {showMathDetails ? 'Hide Math Formulation' : 'Expand Mathematical Formulation'}
            {showMathDetails ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {showMathDetails && (
          <div className="mt-3 border-t border-stone-100 pt-3">
            <pre className="overflow-x-auto rounded-lg bg-[#faf9f6] p-3 font-mono text-[11px] text-zinc-800">
{`E(x) = -sum_i (q_i * x_i) + P_card * (sum_i x_i - 1)^2 + P_inval * sum_i ((1 - v_i) * x_i) + lambda * sum_{i<j} (s_ij * x_i * x_j)
  where x in {0,1}^N, v_i in {0,1} is hard eligibility, q_i in [0,1] is quality + minimality, and P_inval (${quboResult.parameters.invalidPenalty}) > P_card (${quboResult.parameters.cardinalityPenalty}).
  Exhaustive Search checks all 2^N states independently to verify whether Simulated Annealing reached the exact global minimum.`}
            </pre>
          </div>
        )}
      </div>

      {/* Top Comparison Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Weighted-Score Ranking
            </span>
            <Scale className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-zinc-900">
            {comparison.weightedSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            Runtime: {comparison.weightedTimeMs} ms
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              QUBO + Simulated Annealing
            </span>
            <Cpu className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-zinc-900">
            {comparison.quboSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            Energy: {quboResult.simulatedAnnealing.objectiveEnergy.toFixed(4)} •{' '}
            {quboResult.simulatedAnnealing.iterations} iters ({comparison.quboTimeMs} ms)
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Exhaustive Search Verification
            </span>
            <StatusBadge variant={quboResult.saMatchesExhaustive ? 'success' : 'warning'}>
              {quboResult.saMatchesExhaustive ? 'SA = Exact' : 'SA ≠ Exact'}
            </StatusBadge>
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-zinc-900">
            {comparison.exhaustiveSelectedId || 'No Reliable Repair'}
          </div>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            {quboResult.exhaustiveSearch.statesEvaluated} states verified ({comparison.exhaustiveTimeMs} ms)
          </p>
        </div>
      </div>

      {/* Outcome & Justification Banner */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-zinc-900">
            Algorithm Outcome & Selection Justification
          </h3>
          <StatusBadge variant={comparison.algorithmsAgree ? 'success' : 'info'}>
            {comparison.algorithmsAgree ? 'Algorithms Agreed' : 'Selection Diverged'}
          </StatusBadge>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-zinc-700">{comparison.summary}</p>
        <p className="mt-2 text-xs text-zinc-600">{session.finalExplanation}</p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-zinc-900">
            Candidate Scores: Weighted vs QUBO Quality
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Compares normalized Weighted Score against QUBO intrinsic quality q_i (includes patch minimality).
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e2dc" />
                <XAxis dataKey="candidate" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="weightedScore" name="Weighted Score" fill="#1e40af" radius={[4, 4, 0, 0]} />
                <Bar dataKey="quboQuality" name="QUBO Quality q_i" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-zinc-900">
            Simulated Annealing Energy Convergence (Measured Trace)
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Objective energy E(x) over cooling schedule (T₀={quboResult.parameters.initialTemperature}, α={quboResult.parameters.coolingRate}).
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={saTraceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e2dc" />
                <XAxis dataKey="step" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="currentEnergy"
                  name="Current Energy"
                  stroke="#a8a29e"
                  dot={false}
                  strokeWidth={1.5}
                />
                <Line
                  type="monotone"
                  dataKey="bestEnergy"
                  name="Best Valid Energy"
                  stroke="#0f766e"
                  dot={false}
                  strokeWidth={2.2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Side-by-Side Breakdown Table */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-zinc-900">
          Weighted-Score & QUBO Side-by-Side Breakdown
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          Weights: Syntax={weightedRanking.weights.syntax.toFixed(2)}, AST={weightedRanking.weights.ast.toFixed(2)}, Static={weightedRanking.weights.staticAnalysis.toFixed(2)}, Tests={weightedRanking.weights.tests.toFixed(2)}.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#e5e2dc] bg-[#faf9f6] text-zinc-600">
                <th className="px-3 py-2.5 font-semibold">Rank</th>
                <th className="px-3 py-2.5 font-semibold">Candidate</th>
                <th className="px-3 py-2.5 font-semibold">Eligibility</th>
                <th className="px-3 py-2.5 font-semibold">Syntax</th>
                <th className="px-3 py-2.5 font-semibold">AST</th>
                <th className="px-3 py-2.5 font-semibold">Static</th>
                <th className="px-3 py-2.5 font-semibold">Tests</th>
                <th className="px-3 py-2.5 font-semibold">Weighted</th>
                <th className="px-3 py-2.5 font-semibold">QUBO Bias Q_ii</th>
                <th className="px-3 py-2.5 font-semibold">Selected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {weightedRanking.ranked.map((r) => {
                const qm = quboResult.candidateMetrics.find((m) => m.candidateId === r.candidateId);
                const isWinner = session.finalSelectedCandidateId === r.candidateId;
                return (
                  <tr key={r.candidateId} className={isWinner ? 'bg-teal-50/40' : 'hover:bg-stone-50'}>
                    <td className="px-3 py-2.5 font-semibold text-zinc-900">#{r.rank}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-zinc-900">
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
                    <td className="px-3 py-2.5 font-mono font-semibold text-blue-800">
                      {r.rawWeightedScore.toFixed(4)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-zinc-700">
                      {qm ? qm.linearBias.toFixed(3) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      {isWinner ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Winner
                        </span>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* QUBO Matrix Visualization */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-zinc-900">
          QUBO Matrix Q (Constant Offset c = {quboResult.constantOffset})
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          Diagonal entries encode candidate quality and invalidation penalty; off-diagonal entries enforce single-candidate selection plus similarity regularization.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="border-collapse font-mono text-xs tabular-nums">
            <thead>
              <tr>
                <th className="border border-[#e5e2dc] bg-[#faf9f6] px-3 py-1.5" />
                {session.candidates.map((c) => (
                  <th
                    key={c.candidateId}
                    className="border border-[#e5e2dc] bg-[#faf9f6] px-3 py-1.5 text-zinc-700"
                  >
                    {c.candidateId}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quboResult.matrixQ.map((row, i) => (
                <tr key={i}>
                  <th className="border border-[#e5e2dc] bg-[#faf9f6] px-3 py-1.5 text-left text-zinc-700">
                    {session.candidates[i]?.candidateId}
                  </th>
                  {row.map((val, j) => (
                    <td
                      key={j}
                      className={`border border-[#e5e2dc] px-3 py-1.5 text-right ${
                        i === j
                          ? val < 0
                            ? 'bg-teal-50 font-semibold text-teal-900'
                            : 'bg-rose-50 font-semibold text-rose-900'
                          : 'bg-white text-zinc-600'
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
