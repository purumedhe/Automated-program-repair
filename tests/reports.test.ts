import { describe, expect, it } from 'vitest';
import {
  buildBenchmarkPdfDocument,
  buildDiagnosticPdfDocument,
  generateBenchmarkCsvReport,
  generateMarkdownReport,
} from '../src/lib/reports';
import { runHeuristicPythonAnalysis } from '../src/lib/bugAnalyzer';
import { solveQuboSelection } from '../src/lib/qubo';
import { rankCandidatesWeighted } from '../src/lib/ranking';
import { buildAlgorithmComparison, buildCandidateExplanation } from '../src/lib/explainability';
import type { CandidateValidationResult, RawCandidatePatch, RepairSession } from '../src/types';

function createSampleSession(validRepair: boolean): RepairSession {
  const sourceCode = 'def add(a, b):\n    return a - b';
  const raw: RawCandidatePatch[] = [
    {
      candidateId: 'cand-1',
      identifiedIssue: 'Wrong arithmetic operator',
      explanation: 'Changed - to +',
      reasonForFix: 'Addition requires +',
      repairedCode: validRepair ? 'def add(a, b):\n    return a + b' : 'def add(a, b):\n    return a * b',
    },
  ];
  const validations: CandidateValidationResult[] = [
    {
      candidateId: 'cand-1',
      syntax: { passed: true, errors: [] },
      ast: {
        passed: true,
        functions: ['add'],
        classes: [],
        imports: [],
        undefinedNames: [],
        structuralWarnings: [],
        preservedApi: true,
      },
      staticAnalysis: {
        passed: true,
        toolLabel: 'Pyodide AST',
        findings: [],
        errorCount: 0,
        warningCount: 0,
        qualityScore: 1,
      },
      testing: {
        executed: true,
        passedAll: validRepair,
        totalTests: 2,
        passedTests: validRepair ? 2 : 0,
        failedTests: validRepair ? 0 : 2,
        timedOut: false,
        results: [{ name: 'test_add', passed: validRepair, durationMs: 1 }],
        passRate: validRepair ? 1 : 0,
      },
      isEligible: validRepair,
      eligibilityReason: validRepair ? 'Passed all gates' : 'Failed tests',
      editDistanceRatio: 0.25,
      validationTimeMs: 4,
    },
  ];
  const weightedRanking = rankCandidatesWeighted(validations);
  const quboResult = solveQuboSelection(raw, validations);
  const comparison = buildAlgorithmComparison(weightedRanking, quboResult);
  const finalSelectedCandidateId = quboResult.simulatedAnnealing.selectedCandidateId;

  return {
    id: 'test-session-1234',
    createdAt: '2026-12-08T12:00:00.000Z',
    title: 'Test Repair Session',
    sourceCode,
    errorMessage: 'AssertionError: add(2, 3) != 5',
    testCases: 'def test_add():\n    assert add(2, 3) == 5',
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    requestedCount: 5,
    generatedCount: 1,
    llmLatencyMs: 420,
    llmWarnings: [],
    bugAnalysis: runHeuristicPythonAnalysis(sourceCode),
    candidates: raw.map((c, i) => ({
      ...c,
      validation: validations[i],
      weightedScore: weightedRanking.ranked[i],
      explanationDetails: buildCandidateExplanation(
        c,
        sourceCode,
        validations[i],
        weightedRanking.ranked[i],
        quboResult,
        finalSelectedCandidateId
      ),
    })),
    weightedRanking,
    quboResult,
    comparison,
    finalSelectedCandidateId,
    finalStatus: finalSelectedCandidateId ? 'REPAIR_FOUND' : 'NO_RELIABLE_REPAIR',
    finalExplanation: finalSelectedCandidateId
      ? 'Selected cand-1 after passing all tests.'
      : 'No Reliable Repair Found.',
    remainingWarnings: [],
    storageBackend: 'localStorage',
  };
}

describe('Module 9: Markdown and PDF Diagnostic Reports', () => {
  it('generates a complete Markdown report with diff and QUBO summary', () => {
    const session = createSampleSession(true);
    const md = generateMarkdownReport(session);
    expect(md).toContain('AI-Driven Automated Program Repair');
    expect(md).toContain('## 2. Original Buggy Python Code');
    expect(md).toContain('## 6. QUBO Mathematical Formulation & Simulated Annealing');
    expect(md).toContain('Selected `cand-1`');
    expect(md).toContain('+    return a + b');
  });

  it('clearly reports No Reliable Repair Found when no candidate succeeds', () => {
    const session = createSampleSession(false);
    const md = generateMarkdownReport(session);
    expect(md).toContain('No Reliable Repair Found');
  });

  it('generates a valid PDF document via jsPDF', () => {
    const session = createSampleSession(true);
    const doc = buildDiagnosticPdfDocument(session);
    const pdfOutput = doc.output('arraybuffer');
    const header = new TextDecoder().decode(new Uint8Array(pdfOutput).slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(pdfOutput.byteLength).toBeGreaterThan(2000);
  });

  it('generates valid Benchmark CSV and PDF reports from actual metrics', () => {
    const summary = {
      executedAt: '2026-12-14T05:00:00.000Z',
      provider: 'groq' as const,
      model: 'openai/gpt-oss-120b',
      totalEvaluated: 1,
      successfulRepairs: 1,
      failedRepairs: 0,
      candidateGenerationSuccessRate: 1,
      syntaxValidationRate: 1,
      testPassRate: 1,
      weightedRepairRate: 1,
      quboRepairRate: 1,
      weightedReferenceMatchRate: 0,
      quboReferenceMatchRate: 0,
      quboExhaustiveMatchRate: 1,
      algorithmAgreementRate: 1,
      averageProcessingTimeMs: 1200,
      results: [
        {
          name: 'bitcount',
          status: 'completed' as const,
          buggyReproducedFailure: true,
          generatedCount: 5,
          anySyntaxValid: true,
          anyTestsPassed: true,
          weightedSelectedId: 'cand-1',
          quboSelectedId: 'cand-1',
          exhaustiveSelectedId: 'cand-1',
          weightedTestsPassed: true,
          quboTestsPassed: true,
          weightedMatchesReference: false,
          quboMatchesReference: false,
          quboMatchesExhaustive: true,
          algorithmsAgree: true,
          llmLatencyMs: 650,
          processingTimeMs: 1200,
        },
      ],
    };

    const csv = generateBenchmarkCsvReport(summary);
    expect(csv).toContain('bitcount,completed,true,5');
    expect(csv).toContain('Exact Reference Match Rate (QUBO-SA),0.00%');

    const pdf = buildBenchmarkPdfDocument(summary);
    const bytes = pdf.output('arraybuffer');
    const hdr = new TextDecoder().decode(new Uint8Array(bytes).slice(0, 5));
    expect(hdr).toBe('%PDF-');
  });
});
