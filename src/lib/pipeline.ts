import type {
  AppSettings,
  AuthUser,
  CandidateValidationResult,
  EvaluatedCandidate,
  LLMProviderId,
  RepairSession,
} from '../types';
import { requestCandidatePatches } from './apiClient';
import { analyzePythonBug } from './bugAnalyzer';
import { buildAlgorithmComparison, buildCandidateExplanation } from './explainability';
import { sharedPyodideClient } from './pyodideClient';
import { solveQuboSelection } from './qubo';
import { rankCandidatesWeighted } from './ranking';
import { saveRepairSession } from './storage';

export type PipelineStageId =
  | 'analyzing_bug'
  | 'generating_candidates'
  | 'validating_candidates'
  | 'ranking_weighted'
  | 'optimizing_qubo'
  | 'saving_session';

export interface PipelineProgress {
  stage: PipelineStageId;
  label: string;
  detail: string;
  percent: number;
}

export async function runAutomatedRepairPipeline(params: {
  title: string;
  sourceCode: string;
  errorMessage: string;
  testCases: string;
  provider: LLMProviderId;
  model: string;
  userApiKey?: string;
  settings: AppSettings;
  authUser?: AuthUser | null;
  onProgress?: (progress: PipelineProgress) => void;
}): Promise<RepairSession> {
  const { onProgress } = params;

  onProgress?.({
    stage: 'analyzing_bug',
    label: 'Module 1: Analyzing Buggy Python Code',
    detail: 'Parsing AST, identifying syntax issues, symbols, and traceback location in Pyodide worker...',
    percent: 15,
  });
  const bugAnalysis = await analyzePythonBug(params.sourceCode, params.errorMessage);
  const originalFunctions = bugAnalysis.functions.map((f) => f.name);

  onProgress?.({
    stage: 'generating_candidates',
    label: 'Module 2: Generating Candidate Repairs via LLM',
    detail: `Requesting 5 structured candidate patches from ${params.provider} (${params.model})...`,
    percent: 35,
  });
  const llmResult = await requestCandidatePatches({
    sourceCode: params.sourceCode,
    errorMessage: params.errorMessage,
    testCases: params.testCases,
    bugAnalysis,
    provider: params.provider,
    model: params.model,
    candidateCount: 5,
    userApiKey: params.userApiKey,
    customBaseUrl: params.settings.customBaseUrl,
  });

  const validations: CandidateValidationResult[] = [];
  for (let i = 0; i < llmResult.candidates.length; i++) {
    const cand = llmResult.candidates[i];
    onProgress?.({
      stage: 'validating_candidates',
      label: `Module 3: Multi-Stage Validation (${i + 1}/${llmResult.candidates.length})`,
      detail: `Running Syntax, AST, Static Analysis & Pyodide Worker tests for ${cand.candidateId}...`,
      percent: 45 + Math.round(((i + 1) / Math.max(1, llmResult.candidates.length)) * 30),
    });
    const val = await sharedPyodideClient.validateCandidate(
      cand,
      params.sourceCode,
      originalFunctions,
      params.testCases,
      params.settings.workerTimeoutMs
    );
    validations.push(val);
  }

  onProgress?.({
    stage: 'ranking_weighted',
    label: 'Module 4: Weighted-Score Ranking',
    detail: 'Computing weighted criteria scores with strict eligibility gating...',
    percent: 82,
  });
  const weightedRanking = rankCandidatesWeighted(validations, params.settings.scoringWeights);

  onProgress?.({
    stage: 'optimizing_qubo',
    label: 'Module 5 & 6: QUBO Simulated Annealing & Exhaustive Verification',
    detail: 'Formulating QUBO matrix Q and running Classical Simulated Annealing...',
    percent: 90,
  });
  const quboResult = solveQuboSelection(
    llmResult.candidates,
    validations,
    params.settings.quboParams
  );

  const comparison = buildAlgorithmComparison(weightedRanking, quboResult);

  // Prefer QUBO-SA selection when valid; otherwise weighted selection if valid; else null
  const finalSelectedCandidateId =
    quboResult.simulatedAnnealing.selectedCandidateId ?? weightedRanking.selectedCandidateId;
  const finalStatus = finalSelectedCandidateId ? 'REPAIR_FOUND' : 'NO_RELIABLE_REPAIR';

  const evaluatedCandidates: EvaluatedCandidate[] = llmResult.candidates.map((cand, idx) => {
    const val = validations[idx];
    const ws = weightedRanking.ranked.find((r) => r.candidateId === cand.candidateId)!;
    return {
      ...cand,
      validation: val,
      weightedScore: ws,
      explanationDetails: buildCandidateExplanation(
        cand,
        params.sourceCode,
        val,
        ws,
        quboResult,
        finalSelectedCandidateId
      ),
    };
  });

  const selectedCand = evaluatedCandidates.find(
    (c) => c.candidateId === finalSelectedCandidateId
  );

  const finalExplanation = selectedCand
    ? `Selected ${selectedCand.candidateId} (${selectedCand.identifiedIssue}). ${selectedCand.explanationDetails.selectionDecision} ${comparison.summary}`
    : `No Reliable Repair Found: all ${evaluatedCandidates.length} generated candidate(s) failed one or more mandatory validation stages (syntax, AST, or automated test execution).`;

  const remainingWarnings: string[] = [...llmResult.warnings];
  if (!params.testCases.trim()) {
    remainingWarnings.push(
      'No automated test cases were supplied; validation relied on Syntax, AST, and Static Analysis only.'
    );
  }
  if (selectedCand && selectedCand.validation.staticAnalysis.warningCount > 0) {
    remainingWarnings.push(
      `Selected patch ${selectedCand.candidateId} has ${selectedCand.validation.staticAnalysis.warningCount} static analysis warning(s).`
    );
  }

  onProgress?.({
    stage: 'saving_session',
    label: 'Saving Repair Session',
    detail: 'Persisting diagnostic results to local storage / configured backend...',
    percent: 97,
  });

  const session: RepairSession = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    title:
      params.title.trim() ||
      (originalFunctions[0] ? `Repair: ${originalFunctions[0]}()` : 'Python Repair Session'),
    sourceCode: params.sourceCode,
    errorMessage: params.errorMessage,
    testCases: params.testCases,
    provider: llmResult.provider,
    model: llmResult.model,
    requestedCount: llmResult.requestedCount,
    generatedCount: llmResult.generatedCount,
    llmLatencyMs: llmResult.latencyMs,
    llmWarnings: llmResult.warnings,
    bugAnalysis,
    candidates: evaluatedCandidates,
    weightedRanking,
    quboResult,
    comparison,
    finalSelectedCandidateId,
    finalStatus,
    finalExplanation,
    remainingWarnings,
    storageBackend: 'localStorage',
  };

  const saved = await saveRepairSession(session, params.settings, params.authUser ?? null);
  session.storageBackend = saved.backend;
  if (saved.warning) {
    session.remainingWarnings.push(saved.warning);
  }

  onProgress?.({
    stage: 'saving_session',
    label: 'Complete',
    detail: 'Repair pipeline finished.',
    percent: 100,
  });

  return session;
}
