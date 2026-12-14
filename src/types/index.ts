export type LLMProviderId = 'groq' | 'openrouter' | 'mistral' | 'custom';

export interface ProviderModelOption {
  id: string;
  label: string;
  contextWindow: number;
  notes: string;
}

export interface ProviderMetadata {
  id: LLMProviderId;
  name: string;
  tierDescription: string;
  rateLimitSummary: string;
  requiresKey: boolean;
  keyEnvVar: string;
  docsUrl: string;
  defaultModel: string;
  models: ProviderModelOption[];
  serverKeyConfigured: boolean;
  privacyNote: string;
}

export interface ProviderTestResult {
  ok: boolean;
  status: 'connected' | 'not_configured' | 'invalid_key' | 'rate_limited' | 'connection_failed';
  message: string;
  latencyMs?: number;
  mode: 'server' | 'browser_local';
}

export interface SyntaxErrorInfo {
  line: number;
  column: number;
  message: string;
  codeLine?: string;
}

export interface FunctionSymbol {
  name: string;
  line: number;
  args: string[];
}

export interface ClassSymbol {
  name: string;
  line: number;
  methods: string[];
}

export interface BugAnalysisResult {
  analyzerEngine: 'pyodide-ast' | 'heuristic-fallback';
  lineCount: number;
  syntaxValid: boolean;
  syntaxErrors: SyntaxErrorInfo[];
  functions: FunctionSymbol[];
  classes: ClassSymbol[];
  imports: string[];
  variableRefs: string[];
  undefinedNames: string[];
  likelyLocation?: string;
  tracebackLine?: number;
  summary: string;
  limitationsNote: string;
}

export interface RawCandidatePatch {
  candidateId: string;
  repairedCode: string;
  explanation: string;
  identifiedIssue: string;
  reasonForFix: string;
}

export interface StaticFinding {
  code: string;
  severity: 'error' | 'warning' | 'info';
  line: number;
  message: string;
}

export interface TestCaseResult {
  name: string;
  passed: boolean;
  message?: string;
  durationMs: number;
}

export interface CandidateValidationResult {
  candidateId: string;
  syntax: {
    passed: boolean;
    errors: SyntaxErrorInfo[];
  };
  ast: {
    passed: boolean;
    functions: string[];
    classes: string[];
    imports: string[];
    undefinedNames: string[];
    structuralWarnings: string[];
    preservedApi: boolean;
  };
  staticAnalysis: {
    passed: boolean;
    toolLabel: string;
    findings: StaticFinding[];
    errorCount: number;
    warningCount: number;
    qualityScore: number; // 0..1
  };
  testing: {
    executed: boolean;
    passedAll: boolean;
    totalTests: number;
    passedTests: number;
    failedTests: number;
    timedOut: boolean;
    runtimeError?: string;
    results: TestCaseResult[];
    passRate: number; // 0..1
  };
  /** True only if syntax, AST, and all available tests (if any) passed without timeout/crash. */
  isEligible: boolean;
  eligibilityReason: string;
  editDistanceRatio: number; // Normalized diff distance from original code (0..1)
  validationTimeMs: number;
}

export interface ScoringWeights {
  syntax: number;
  ast: number;
  staticAnalysis: number;
  tests: number;
}

export interface WeightedCandidateScore {
  candidateId: string;
  rank: number;
  isEligible: boolean;
  syntaxScore: number;
  astScore: number;
  staticScore: number;
  testScore: number;
  rawWeightedScore: number; // 0..1
  effectiveRankingScore: number; // Ensures valid always outranks invalid
  scoreExplanation: string;
}

export interface WeightedRankingResult {
  weights: ScoringWeights;
  ranked: WeightedCandidateScore[];
  selectedCandidateId: string | null;
  status: 'SELECTED' | 'NO_RELIABLE_REPAIR';
  processingTimeMs: number;
}

export interface QuboParameters {
  cardinalityPenalty: number; // P_card
  invalidPenalty: number; // P_inval
  similarityPenalty: number; // lambda_sim
  initialTemperature: number; // T0
  coolingRate: number; // alpha
  minTemperature: number; // T_min
  iterationsPerTemp: number;
  seed: number;
}

export interface AnnealTracePoint {
  step: number;
  temperature: number;
  currentEnergy: number;
  bestEnergy: number;
}

export interface QuboCandidateMetric {
  candidateId: string;
  qualityScore: number; // q_i in [0, 1]
  eligible: boolean; // v_i in {0, 1}
  linearBias: number; // Q_ii
  selectedBySA: boolean;
  selectedByExhaustive: boolean;
}

export interface QuboOptimizationResult {
  parameters: QuboParameters;
  matrixQ: number[][];
  constantOffset: number;
  candidateMetrics: QuboCandidateMetric[];
  simulatedAnnealing: {
    selectedCandidateId: string | null;
    bitstring: number[];
    objectiveEnergy: number;
    iterations: number;
    acceptedMoves: number;
    processingTimeMs: number;
    energyTrace: AnnealTracePoint[];
  };
  exhaustiveSearch: {
    selectedCandidateId: string | null;
    bitstring: number[];
    objectiveEnergy: number;
    statesEvaluated: number;
    processingTimeMs: number;
  };
  saMatchesExhaustive: boolean;
  status: 'SELECTED' | 'NO_RELIABLE_REPAIR';
}

export interface AlgorithmComparisonResult {
  weightedSelectedId: string | null;
  quboSelectedId: string | null;
  exhaustiveSelectedId: string | null;
  algorithmsAgree: boolean;
  weightedTimeMs: number;
  quboTimeMs: number;
  exhaustiveTimeMs: number;
  summary: string;
}

export interface CandidateExplanation {
  candidateId: string;
  changeSummary: string;
  stagesPassed: string[];
  stagesFailed: string[];
  scoreReasoning: string;
  rankingReasoning: string;
  selectionDecision: string;
}

export interface EvaluatedCandidate extends RawCandidatePatch {
  validation: CandidateValidationResult;
  weightedScore: WeightedCandidateScore;
  explanationDetails: CandidateExplanation;
}

export interface AuthUser {
  id: string;
  username: string;
}

export interface RepairSession {
  id: string;
  createdAt: string;
  title: string;
  sourceCode: string;
  errorMessage: string;
  testCases: string;
  provider: LLMProviderId;
  model: string;
  requestedCount: number;
  generatedCount: number;
  llmLatencyMs: number;
  totalPipelineMs?: number;
  llmWarnings: string[];
  bugAnalysis: BugAnalysisResult;
  candidates: EvaluatedCandidate[];
  weightedRanking: WeightedRankingResult;
  quboResult: QuboOptimizationResult;
  comparison: AlgorithmComparisonResult;
  finalSelectedCandidateId: string | null;
  finalStatus: 'REPAIR_FOUND' | 'NO_RELIABLE_REPAIR';
  finalExplanation: string;
  remainingWarnings: string[];
  storageBackend: 'localStorage' | 'supabase' | 'neon';
}

export interface QuixBugsProblem {
  name: string;
  category: string;
  buggyCode: string;
  correctCode: string;
  testCode: string;
  testCount: number;
  requiresNodeHelper: boolean;
}

export type BenchmarkProgramStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface BenchmarkProgramResult {
  name: string;
  status: BenchmarkProgramStatus;
  errorMessage?: string;
  buggyReproducedFailure?: boolean;
  generatedCount: number;
  anySyntaxValid: boolean;
  anyTestsPassed: boolean;
  weightedSelectedId: string | null;
  quboSelectedId: string | null;
  exhaustiveSelectedId: string | null;
  weightedTestsPassed: boolean;
  quboTestsPassed: boolean;
  weightedMatchesReference: boolean;
  quboMatchesReference: boolean;
  quboMatchesExhaustive: boolean;
  algorithmsAgree?: boolean;
  llmLatencyMs?: number;
  processingTimeMs: number;
}

export interface BenchmarkSummary {
  executedAt: string;
  provider: LLMProviderId;
  model: string;
  totalSelected?: number;
  totalEvaluated: number;
  successfulRepairs?: number;
  failedRepairs?: number;
  pendingCount?: number;
  candidateGenerationSuccessRate: number;
  syntaxValidationRate: number;
  testPassRate: number;
  weightedRepairRate: number;
  quboRepairRate: number;
  weightedReferenceMatchRate: number;
  quboReferenceMatchRate: number;
  quboExhaustiveMatchRate: number;
  algorithmAgreementRate?: number;
  averageLlmLatencyMs?: number;
  averageProcessingTimeMs: number;
  results: BenchmarkProgramResult[];
}

export interface AppSettings {
  provider: LLMProviderId;
  model: string;
  customBaseUrl: string;
  defaultCandidateCount: number;
  scoringWeights: ScoringWeights;
  quboParams: QuboParameters;
  workerTimeoutMs: number;
  enterpriseMode: boolean;
  persistHistory: boolean;
  rememberKeysInSessionStorage: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export type AppRoute =
  | 'dashboard'
  | 'repair'
  | 'candidates'
  | 'comparison'
  | 'benchmark'
  | 'history'
  | 'settings'
  | 'about';
