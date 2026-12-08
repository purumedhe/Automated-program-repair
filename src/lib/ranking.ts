import type {
  CandidateValidationResult,
  ScoringWeights,
  WeightedCandidateScore,
  WeightedRankingResult,
} from '../types';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  syntax: 0.20,
  ast: 0.20,
  staticAnalysis: 0.15,
  tests: 0.45,
};

export function normalizeWeights(weights: ScoringWeights): ScoringWeights {
  const s = Math.max(0, weights.syntax);
  const a = Math.max(0, weights.ast);
  const st = Math.max(0, weights.staticAnalysis);
  const t = Math.max(0, weights.tests);
  const total = s + a + st + t;
  if (total <= 0) return { ...DEFAULT_SCORING_WEIGHTS };
  return {
    syntax: s / total,
    ast: a / total,
    staticAnalysis: st / total,
    tests: t / total,
  };
}

/**
 * Module 4: Conventional Weighted-Score Ranking.
 * Hard Validity Gate: Eligible (valid) candidates always strictly outrank invalid candidates
 * via tiered sorting (effectiveRankingScore = (isEligible ? 100 : 0) + rawWeightedScore),
 * ensuring invalid patches can never outrank valid ones regardless of static/style scores.
 */
export function rankCandidatesWeighted(
  validations: CandidateValidationResult[],
  weightsInput: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): WeightedRankingResult {
  const started = performance.now();
  const weights = normalizeWeights(weightsInput);

  const scored: WeightedCandidateScore[] = validations.map((v) => {
    const syntaxScore = v.syntax.passed ? 1.0 : 0.0;
    const astScore = v.ast.passed ? (v.ast.preservedApi ? 1.0 : 0.75) : 0.0;
    const staticScore = v.syntax.passed ? v.staticAnalysis.qualityScore : 0.0;
    const testScore = v.testing.executed
      ? v.testing.runtimeError
        ? 0.0
        : v.testing.passRate
      : v.syntax.passed && v.ast.passed
        ? 0.5 // Neutral baseline when user provided no test suite
        : 0.0;

    const rawWeightedScore = Number(
      (
        weights.syntax * syntaxScore +
        weights.ast * astScore +
        weights.staticAnalysis * staticScore +
        weights.tests * testScore
      ).toFixed(4)
    );

    // Tier bonus guarantees any eligible candidate strictly outranks every invalid candidate
    const effectiveRankingScore = Number(
      ((v.isEligible ? 100 : 0) + rawWeightedScore).toFixed(4)
    );

    const testNote = v.testing.executed
      ? `${v.testing.passedTests}/${v.testing.totalTests} tests passed (${(testScore * 100).toFixed(0)}%)`
      : 'No test suite provided (neutral 0.50 test baseline)';

    const scoreExplanation = [
      `Syntax=${syntaxScore.toFixed(2)} (w=${weights.syntax.toFixed(2)})`,
      `AST=${astScore.toFixed(2)} (w=${weights.ast.toFixed(2)})`,
      `Static=${staticScore.toFixed(2)} (w=${weights.staticAnalysis.toFixed(2)})`,
      `Tests=${testScore.toFixed(2)} (w=${weights.tests.toFixed(2)}, ${testNote})`,
      v.isEligible
        ? 'Eligible: passed all hard validation gates.'
        : `Ineligible: ${v.eligibilityReason}`,
    ].join(' | ');

    return {
      candidateId: v.candidateId,
      rank: 0,
      isEligible: v.isEligible,
      syntaxScore,
      astScore,
      staticScore,
      testScore,
      rawWeightedScore,
      effectiveRankingScore,
      scoreExplanation,
    };
  });

  scored.sort((a, b) => {
    if (b.effectiveRankingScore !== a.effectiveRankingScore) {
      return b.effectiveRankingScore - a.effectiveRankingScore;
    }
    return a.candidateId.localeCompare(b.candidateId);
  });

  scored.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  const topEligible = scored.find((s) => s.isEligible) ?? null;

  return {
    weights,
    ranked: scored,
    selectedCandidateId: topEligible ? topEligible.candidateId : null,
    status: topEligible ? 'SELECTED' : 'NO_RELIABLE_REPAIR',
    processingTimeMs: Number((performance.now() - started).toFixed(3)),
  };
}
