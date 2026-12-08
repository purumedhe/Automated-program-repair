import { diffLines } from 'diff';
import type {
  AlgorithmComparisonResult,
  CandidateExplanation,
  CandidateValidationResult,
  QuboOptimizationResult,
  RawCandidatePatch,
  WeightedCandidateScore,
  WeightedRankingResult,
} from '../types';

export function buildCandidateExplanation(
  candidate: RawCandidatePatch,
  originalCode: string,
  validation: CandidateValidationResult,
  weighted: WeightedCandidateScore,
  qubo: QuboOptimizationResult,
  finalSelectedId: string | null
): CandidateExplanation {
  const diffParts = diffLines(originalCode, candidate.repairedCode);
  let addedLines = 0;
  let removedLines = 0;
  for (const part of diffParts) {
    const count = part.count ?? part.value.split(/\r?\n/).filter(Boolean).length;
    if (part.added) addedLines += count;
    if (part.removed) removedLines += count;
  }

  const changeSummary =
    addedLines === 0 && removedLines === 0
      ? 'No code lines changed relative to the submitted input.'
      : `Modified ${removedLines} removed line(s) and ${addedLines} added line(s). ${candidate.explanation}`;

  const stagesPassed: string[] = [];
  const stagesFailed: string[] = [];

  if (validation.syntax.passed) stagesPassed.push('A. Syntax Validation');
  else stagesFailed.push(`A. Syntax Validation (${validation.syntax.errors[0]?.message ?? 'SyntaxError'})`);

  if (validation.ast.passed) stagesPassed.push('B. AST Analysis');
  else stagesFailed.push(`B. AST Analysis (Undefined: ${validation.ast.undefinedNames.join(', ')})`);

  if (validation.staticAnalysis.passed) stagesPassed.push('C. Static Analysis');
  else stagesFailed.push(`C. Static Analysis (${validation.staticAnalysis.errorCount} error(s))`);

  if (validation.testing.executed) {
    if (validation.testing.passedAll && !validation.testing.runtimeError) {
      stagesPassed.push(`D. Automated Testing (${validation.testing.passedTests}/${validation.testing.totalTests} passed)`);
    } else {
      stagesFailed.push(
        validation.testing.timedOut
          ? 'D. Automated Testing (Timeout)'
          : `D. Automated Testing (${validation.testing.passedTests}/${validation.testing.totalTests} passed)`
      );
    }
  } else {
    stagesPassed.push('D. Automated Testing (Skipped — no tests supplied)');
  }

  const scoreReasoning = weighted.scoreExplanation;

  const quboMetric = qubo.candidateMetrics.find((m) => m.candidateId === candidate.candidateId);
  const rankingReasoning = [
    `Weighted Rank #${weighted.rank} (raw score ${weighted.rawWeightedScore.toFixed(3)}).`,
    quboMetric
      ? `QUBO quality q=${quboMetric.qualityScore.toFixed(3)}, diagonal bias Q_ii=${quboMetric.linearBias.toFixed(3)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  let selectionDecision: string;
  if (candidate.candidateId === finalSelectedId) {
    selectionDecision =
      'SELECTED as the final repair candidate because it satisfied all mandatory validation gates and achieved the optimal selection objective.';
  } else if (!validation.isEligible) {
    selectionDecision = `REJECTED: ${validation.eligibilityReason}`;
  } else {
    selectionDecision =
      'NOT SELECTED: Candidate passed validation gates, but another eligible candidate achieved a higher combined quality/optimality score.';
  }

  return {
    candidateId: candidate.candidateId,
    changeSummary,
    stagesPassed,
    stagesFailed,
    scoreReasoning,
    rankingReasoning,
    selectionDecision,
  };
}

export function buildAlgorithmComparison(
  weighted: WeightedRankingResult,
  qubo: QuboOptimizationResult
): AlgorithmComparisonResult {
  const wId = weighted.selectedCandidateId;
  const qId = qubo.simulatedAnnealing.selectedCandidateId;
  const eId = qubo.exhaustiveSearch.selectedCandidateId;
  const algorithmsAgree = wId === qId;

  let summary: string;
  if (!wId && !qId) {
    summary =
      'Both Weighted-Score Ranking and QUBO Simulated Annealing concluded that no candidate met the required validation gates ("No Reliable Repair Found").';
  } else if (algorithmsAgree) {
    summary = `Both Weighted-Score Ranking and QUBO Simulated Annealing converged on ${wId}. Simulated Annealing ${
      qubo.saMatchesExhaustive
        ? 'matched the exact Exhaustive Search optimum.'
        : 'differed from Exhaustive Search due to stochastic cooling.'
    }`;
  } else {
    summary = `Weighted-Score Ranking selected ${wId ?? 'none'}, whereas QUBO Simulated Annealing selected ${
      qId ?? 'none'
    } because the QUBO objective balances validation quality with patch minimality (edit distance) and inter-candidate diversity.`;
  }

  return {
    weightedSelectedId: wId,
    quboSelectedId: qId,
    exhaustiveSelectedId: eId,
    algorithmsAgree,
    weightedTimeMs: weighted.processingTimeMs,
    quboTimeMs: qubo.simulatedAnnealing.processingTimeMs,
    exhaustiveTimeMs: qubo.exhaustiveSearch.processingTimeMs,
    summary,
  };
}
