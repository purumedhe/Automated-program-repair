import type {
  AppSettings,
  AuthUser,
  CandidateValidationResult,
  EvaluatedCandidate,
  LLMProviderId,
  RepairSession,
} from '../types';
import { ApiClientError, requestCandidatePatches } from './apiClient';
import { analyzePythonBug } from './bugAnalyzer';
import { buildAlgorithmComparison, buildCandidateExplanation } from './explainability';
import { isLocalLoopbackUrl, requestLocalBrowserCandidates } from './localLlmClient';
import { sharedPyodideClient } from './pyodideClient';
import { solveQuboSelection } from './qubo';
import { rankCandidatesWeighted } from './ranking';
import { saveRepairSession } from './storage';

export type PipelineStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface PipelineStepState {
  stepNumber: number;
  label: string;
  detail: string;
  status: PipelineStepStatus;
}

export const INITIAL_PIPELINE_STEPS: PipelineStepState[] = [
  { stepNumber: 1, label: 'STEP 1 – Analyzing Source Code', detail: 'Pending', status: 'pending' },
  { stepNumber: 2, label: 'STEP 2 – Generating Candidate Patches', detail: 'Pending', status: 'pending' },
  { stepNumber: 3, label: 'STEP 3 – Syntax Validation', detail: 'Pending', status: 'pending' },
  { stepNumber: 4, label: 'STEP 4 – AST Validation', detail: 'Pending', status: 'pending' },
  { stepNumber: 5, label: 'STEP 5 – Static Analysis', detail: 'Pending', status: 'pending' },
  { stepNumber: 6, label: 'STEP 6 – Test Execution', detail: 'Pending', status: 'pending' },
  { stepNumber: 7, label: 'STEP 7 – Weighted-Score Ranking', detail: 'Pending', status: 'pending' },
  { stepNumber: 8, label: 'STEP 8 – QUBO Optimization', detail: 'Pending', status: 'pending' },
  { stepNumber: 9, label: 'STEP 9 – Final Patch Selection', detail: 'Pending', status: 'pending' },
];

export async function runAutomatedRepairPipeline(params: {
  title: string;
  sourceCode: string;
  errorMessage: string;
  testCases: string;
  provider: LLMProviderId;
  model: string;
  candidateCount?: number;
  userApiKey?: string;
  settings: AppSettings;
  authUser?: AuthUser | null;
  signal?: AbortSignal;
  onStepsUpdate?: (steps: PipelineStepState[]) => void;
}): Promise<RepairSession> {
  const pipelineStarted = performance.now();
  const candidateCount = Math.min(
    5,
    Math.max(1, Math.floor(params.candidateCount ?? params.settings.defaultCandidateCount ?? 5))
  );

  // Enforce Enterprise / Private Mode guard
  if (params.settings.enterpriseMode && params.provider !== 'custom') {
    throw new ApiClientError(
      'Enterprise / Private Processing Mode is enabled: external public cloud LLM providers are blocked. Switch to Custom OpenAI-Compatible in Settings or disable Enterprise Mode.',
      403,
      'ENTERPRISE_MODE_BLOCKED'
    );
  }

  const steps: PipelineStepState[] = INITIAL_PIPELINE_STEPS.map((s) => ({ ...s }));
  const emit = () => params.onStepsUpdate?.(steps.map((s) => ({ ...s })));
  const setStep = (num: number, status: PipelineStepStatus, detail: string) => {
    const idx = steps.findIndex((s) => s.stepNumber === num);
    if (idx !== -1) {
      steps[idx] = { ...steps[idx], status, detail };
      emit();
    }
  };
  const throwIfCancelled = () => {
    if (params.signal?.aborted) {
      throw new ApiClientError('Repair cancelled by user.', 499, 'CANCELLED');
    }
  };

  // STEP 1: Analyze Source Code
  throwIfCancelled();
  setStep(1, 'running', 'Parsing Python AST, symbols, and error context...');
  const bugAnalysis = await analyzePythonBug(params.sourceCode, params.errorMessage);
  const originalFunctions = bugAnalysis.functions.map((f) => f.name);
  setStep(
    1,
    'completed',
    `${bugAnalysis.analyzerEngine}: ${bugAnalysis.functions.length} function(s), ${bugAnalysis.syntaxErrors.length} syntax issue(s).`
  );

  // STEP 2: Generate Candidate Patches
  throwIfCancelled();
  const useBrowserDirectLocal =
    params.provider === 'custom' && isLocalLoopbackUrl(params.settings.customBaseUrl);
  setStep(
    2,
    'running',
    useBrowserDirectLocal
      ? `Connecting directly from browser to local LLM (${params.model}) for ${candidateCount} candidate(s)...`
      : `Requesting ${candidateCount} candidate(s) from ${params.provider} (${params.model})...`
  );

  let llmResult;
  try {
    llmResult = useBrowserDirectLocal
      ? await requestLocalBrowserCandidates({
          baseUrl: params.settings.customBaseUrl,
          model: params.model,
          sourceCode: params.sourceCode,
          errorMessage: params.errorMessage,
          testCases: params.testCases,
          bugAnalysis,
          candidateCount,
          apiKey: params.userApiKey,
          signal: params.signal,
        })
      : await requestCandidatePatches({
          sourceCode: params.sourceCode,
          errorMessage: params.errorMessage,
          testCases: params.testCases,
          bugAnalysis,
          provider: params.provider,
          model: params.model,
          candidateCount,
          userApiKey: params.userApiKey,
          customBaseUrl: params.settings.customBaseUrl,
          signal: params.signal,
        });
  } catch (err) {
    const cancelled = err instanceof ApiClientError && err.code === 'CANCELLED';
    setStep(
      2,
      cancelled ? 'cancelled' : 'failed',
      err instanceof Error ? err.message : 'Candidate generation failed.'
    );
    throw err;
  }

  setStep(
    2,
    'completed',
    `Generated ${llmResult.generatedCount} of ${llmResult.requestedCount} candidate(s) in ${llmResult.latencyMs} ms.`
  );

  // STEPS 3–6: Multi-Stage Validation in isolated Pyodide Web Worker
  const validations: CandidateValidationResult[] = [];
  const totalCands = llmResult.candidates.length;
  setStep(3, 'running', `Checking syntax for ${totalCands} candidate(s)...`);
  setStep(4, 'running', `Checking AST structure for ${totalCands} candidate(s)...`);
  setStep(5, 'running', `Running static checks for ${totalCands} candidate(s)...`);
  setStep(
    6,
    'running',
    params.testCases.trim()
      ? `Running test suite across ${totalCands} candidate(s)...`
      : 'No test suite supplied (skipping dynamic execution).'
  );

  for (let i = 0; i < totalCands; i++) {
    throwIfCancelled();
    const cand = llmResult.candidates[i];
    const progressLabel = `Validating ${cand.candidateId} (${i + 1}/${totalCands})...`;
    setStep(3, 'running', progressLabel);
    const val = await sharedPyodideClient.validateCandidate(
      cand,
      params.sourceCode,
      originalFunctions,
      params.testCases,
      params.settings.workerTimeoutMs
    );
    validations.push(val);
  }

  const syntaxPassCount = validations.filter((v) => v.syntax.passed).length;
  const astPassCount = validations.filter((v) => v.ast.passed).length;
  const staticCleanCount = validations.filter((v) => v.staticAnalysis.passed).length;
  const testPassCount = validations.filter(
    (v) => v.testing.executed && v.testing.passedAll && !v.testing.runtimeError
  ).length;

  setStep(3, 'completed', `${syntaxPassCount}/${totalCands} passed Python syntax check.`);
  setStep(4, 'completed', `${astPassCount}/${totalCands} passed AST scope & structure check.`);
  setStep(5, 'completed', `${staticCleanCount}/${totalCands} passed static analysis without errors.`);
  setStep(
    6,
    'completed',
    params.testCases.trim()
      ? `${testPassCount}/${totalCands} passed all test cases.`
      : 'No test cases provided.'
  );

  // STEP 7: Weighted-Score Ranking
  throwIfCancelled();
  setStep(7, 'running', 'Computing weighted scores with hard eligibility gating...');
  const weightedRanking = rankCandidatesWeighted(validations, params.settings.scoringWeights);
  setStep(
    7,
    'completed',
    weightedRanking.selectedCandidateId
      ? `Top ranked eligible candidate: ${weightedRanking.selectedCandidateId}.`
      : 'No candidate passed eligibility gates.'
  );

  // STEP 8: QUBO Optimization
  throwIfCancelled();
  setStep(8, 'running', 'Building QUBO matrix Q and running Classical Simulated Annealing...');
  const quboResult = solveQuboSelection(
    llmResult.candidates,
    validations,
    params.settings.quboParams
  );
  setStep(
    8,
    'completed',
    quboResult.simulatedAnnealing.selectedCandidateId
      ? `SA selected ${quboResult.simulatedAnnealing.selectedCandidateId} (E=${quboResult.simulatedAnnealing.objectiveEnergy.toFixed(3)}, matches exhaustive: ${quboResult.saMatchesExhaustive ? 'Yes' : 'No'}).`
      : 'Energy minimum is zero vector (no eligible repair).'
  );

  // STEP 9: Final Patch Selection & Persistence
  throwIfCancelled();
  setStep(9, 'running', 'Synthesizing explainability justification & saving session...');
  const comparison = buildAlgorithmComparison(weightedRanking, quboResult);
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
  if (!params.settings.persistHistory) {
    remainingWarnings.push('Persistent history is disabled in Settings; this session is kept in memory only.');
  }

  const totalPipelineMs = Math.round(performance.now() - pipelineStarted);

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
    totalPipelineMs,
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

  if (params.settings.persistHistory) {
    const saved = await saveRepairSession(session, params.settings, params.authUser ?? null);
    session.storageBackend = saved.backend;
    if (saved.warning) {
      session.remainingWarnings.push(saved.warning);
    }
  }

  setStep(
    9,
    'completed',
    finalSelectedCandidateId
      ? `Completed in ${totalPipelineMs} ms — selected ${finalSelectedCandidateId}.`
      : `Completed in ${totalPipelineMs} ms — No Reliable Repair Found.`
  );

  return session;
}
