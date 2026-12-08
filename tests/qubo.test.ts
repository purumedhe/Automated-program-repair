import { describe, expect, it } from 'vitest';
import { DEFAULT_QUBO_PARAMETERS, solveQuboSelection } from '../src/lib/qubo';
import type { CandidateValidationResult, RawCandidatePatch } from '../src/types';

function mkCand(id: string, code: string): RawCandidatePatch {
  return {
    candidateId: id,
    repairedCode: code,
    explanation: 'Fix',
    identifiedIssue: 'Bug',
    reasonForFix: 'Corrects logic',
  };
}

function mkVal(
  id: string,
  eligible: boolean,
  passRate: number,
  staticQuality: number,
  editDistanceRatio: number
): CandidateValidationResult {
  return {
    candidateId: id,
    syntax: { passed: true, errors: [] },
    ast: {
      passed: true,
      functions: ['f'],
      classes: [],
      imports: [],
      undefinedNames: [],
      structuralWarnings: [],
      preservedApi: true,
    },
    staticAnalysis: {
      passed: true,
      toolLabel: 'test',
      findings: [],
      errorCount: 0,
      warningCount: 0,
      qualityScore: staticQuality,
    },
    testing: {
      executed: true,
      passedAll: eligible,
      totalTests: 4,
      passedTests: Math.round(passRate * 4),
      failedTests: 4 - Math.round(passRate * 4),
      timedOut: false,
      results: [],
      passRate,
    },
    isEligible: eligible,
    eligibilityReason: eligible ? 'Valid' : 'Failed tests',
    editDistanceRatio,
    validationTimeMs: 3,
  };
}

describe('Module 5 & 6: QUBO Formulation, Simulated Annealing & Exhaustive Search', () => {
  it('selects the optimal valid candidate and matches Exhaustive Search', () => {
    const candidates = [
      mkCand('cand-1', 'def f(x):\n    return x + 1'),
      mkCand('cand-2', 'def f(x):\n    return x * 2'),
      mkCand('cand-3', 'def f(x):\n    y = x\n    z = y * 2\n    return z'),
      mkCand('cand-4', 'def f(x):\n    return 0'),
      mkCand('cand-5', 'def f(x):\n    return x'),
    ];
    const validations = [
      mkVal('cand-1', false, 0.25, 1.0, 0.05),
      mkVal('cand-2', true, 1.0, 1.0, 0.05), // Highest quality + minimal edit
      mkVal('cand-3', true, 1.0, 0.8, 0.45), // Valid but larger edit & lower static score
      mkVal('cand-4', false, 0.0, 1.0, 0.05),
      mkVal('cand-5', false, 0.5, 0.9, 0.1),
    ];

    const res = solveQuboSelection(candidates, validations, DEFAULT_QUBO_PARAMETERS);
    expect(res.status).toBe('SELECTED');
    expect(res.exhaustiveSearch.selectedCandidateId).toBe('cand-2');
    expect(res.simulatedAnnealing.selectedCandidateId).toBe('cand-2');
    expect(res.saMatchesExhaustive).toBe(true);
    expect(res.exhaustiveSearch.statesEvaluated).toBe(32);
    expect(res.matrixQ).toHaveLength(5);
    expect(res.simulatedAnnealing.energyTrace.length).toBeGreaterThan(5);
  });

  it('never selects any candidate when all candidates are invalid', () => {
    const candidates = [mkCand('cand-1', 'def f(): pass'), mkCand('cand-2', 'def f(): return 1')];
    const validations = [
      mkVal('cand-1', false, 0.5, 1.0, 0.05),
      mkVal('cand-2', false, 0.75, 1.0, 0.05),
    ];

    const res = solveQuboSelection(candidates, validations, DEFAULT_QUBO_PARAMETERS);
    expect(res.status).toBe('NO_RELIABLE_REPAIR');
    expect(res.simulatedAnnealing.selectedCandidateId).toBeNull();
    expect(res.exhaustiveSearch.selectedCandidateId).toBeNull();
    expect(res.simulatedAnnealing.bitstring).toEqual([0, 0]);
  });
});
