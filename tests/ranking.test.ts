import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING_WEIGHTS, rankCandidatesWeighted } from '../src/lib/ranking';
import type { CandidateValidationResult } from '../src/types';

function makeValidation(
  id: string,
  opts: {
    syntax?: boolean;
    ast?: boolean;
    staticQuality?: number;
    passedTests?: number;
    totalTests?: number;
    isEligible?: boolean;
  }
): CandidateValidationResult {
  const syntax = opts.syntax ?? true;
  const ast = opts.ast ?? true;
  const totalTests = opts.totalTests ?? 4;
  const passedTests = opts.passedTests ?? 4;
  const isEligible =
    opts.isEligible ?? (syntax && ast && (totalTests === 0 || passedTests === totalTests));

  return {
    candidateId: id,
    syntax: { passed: syntax, errors: syntax ? [] : [{ line: 1, column: 1, message: 'SyntaxError' }] },
    ast: {
      passed: ast,
      functions: ['f'],
      classes: [],
      imports: [],
      undefinedNames: ast ? [] : ['missing_var'],
      structuralWarnings: [],
      preservedApi: true,
    },
    staticAnalysis: {
      passed: true,
      toolLabel: 'test',
      findings: [],
      errorCount: 0,
      warningCount: 0,
      qualityScore: opts.staticQuality ?? 1.0,
    },
    testing: {
      executed: totalTests > 0,
      passedAll: passedTests === totalTests,
      totalTests,
      passedTests,
      failedTests: totalTests - passedTests,
      timedOut: false,
      results: [],
      passRate: totalTests > 0 ? passedTests / totalTests : 1,
    },
    isEligible,
    eligibilityReason: isEligible ? 'Valid' : 'Failed gate',
    editDistanceRatio: 0.1,
    validationTimeMs: 2,
  };
}

describe('Module 4: Weighted-Score Ranking', () => {
  it('ensures invalid candidates NEVER outrank valid candidates even with higher static scores', () => {
    const validations = [
      // Passes 3/4 tests with perfect static score 1.0 -> invalid!
      makeValidation('cand-1', { passedTests: 3, totalTests: 4, staticQuality: 1.0, isEligible: false }),
      // Passes 4/4 tests with lower static score 0.7 -> valid!
      makeValidation('cand-2', { passedTests: 4, totalTests: 4, staticQuality: 0.7, isEligible: true }),
    ];

    const res = rankCandidatesWeighted(validations, DEFAULT_SCORING_WEIGHTS);
    expect(res.status).toBe('SELECTED');
    expect(res.selectedCandidateId).toBe('cand-2');
    expect(res.ranked[0].candidateId).toBe('cand-2');
    expect(res.ranked[1].candidateId).toBe('cand-1');
  });

  it('returns NO_RELIABLE_REPAIR when all candidates fail validation', () => {
    const validations = [
      makeValidation('cand-1', { syntax: false, passedTests: 0, totalTests: 2, isEligible: false }),
      makeValidation('cand-2', { passedTests: 1, totalTests: 2, isEligible: false }),
    ];

    const res = rankCandidatesWeighted(validations);
    expect(res.status).toBe('NO_RELIABLE_REPAIR');
    expect(res.selectedCandidateId).toBeNull();
  });

  it('ranks higher-scoring valid candidate first when multiple candidates pass', () => {
    const validations = [
      makeValidation('cand-1', { staticQuality: 0.6, passedTests: 3, totalTests: 3 }),
      makeValidation('cand-2', { staticQuality: 1.0, passedTests: 3, totalTests: 3 }),
    ];

    const res = rankCandidatesWeighted(validations);
    expect(res.selectedCandidateId).toBe('cand-2');
  });
});
