import type {
  AnnealTracePoint,
  CandidateValidationResult,
  QuboCandidateMetric,
  QuboOptimizationResult,
  QuboParameters,
  RawCandidatePatch,
} from '../types';

export const DEFAULT_QUBO_PARAMETERS: QuboParameters = {
  cardinalityPenalty: 5.0,
  invalidPenalty: 10.0,
  similarityPenalty: 0.25,
  initialTemperature: 8.0,
  coolingRate: 0.92,
  minTemperature: 0.01,
  iterationsPerTemp: 30,
  seed: 42,
};

/**
 * Deterministic Mulberry32 PRNG for reproducible Simulated Annealing traces.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes token-set Jaccard similarity in [0, 1] between two Python code strings.
 */
export function codeJaccardSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(s.split(/[^A-Za-z0-9_]+/).filter((tok) => tok.length > 0));
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Computes candidate quality score q_i in [0, 1] combining validation quality and patch minimality.
 * Note: Eligibility v_i in {0, 1} is enforced strictly via P_inval so invalid patches cannot be selected.
 */
export function computeQuboQualityScore(v: CandidateValidationResult): number {
  const testComponent = v.testing.executed
    ? v.testing.runtimeError
      ? 0
      : v.testing.passRate
    : v.syntax.passed && v.ast.passed
      ? 0.55
      : 0;
  const astComponent = v.ast.passed ? (v.ast.preservedApi ? 1.0 : 0.7) : 0;
  const staticComponent = v.syntax.passed ? v.staticAnalysis.qualityScore : 0;
  const minimalityComponent = Math.max(0, 1 - v.editDistanceRatio);

  const q =
    0.45 * testComponent +
    0.20 * astComponent +
    0.20 * staticComponent +
    0.15 * minimalityComponent;
  return Number(Math.max(0, Math.min(1, q)).toFixed(4));
}

/**
 * Evaluates QUBO energy E(x) = x^T Q x + c for binary vector x in {0, 1}^N.
 */
export function evaluateQuboEnergy(
  x: number[],
  matrixQ: number[][],
  constantOffset: number
): number {
  const n = x.length;
  let energy = constantOffset;
  for (let i = 0; i < n; i++) {
    if (x[i] === 0) continue;
    for (let j = 0; j < n; j++) {
      if (x[j] === 0) continue;
      energy += matrixQ[i][j] * x[i] * x[j];
    }
  }
  return Number(energy.toFixed(6));
}

/**
 * Module 5 & 6:
 * Formulates the QUBO matrix Q for candidate selection:
 *   E(x) = -sum_i q_i x_i + P_card * (sum_i x_i - 1)^2 + P_inval * sum_i (1 - v_i) x_i + lambda * sum_{i<j} s_ij x_i x_j
 * Expanding into upper-triangular/symmetric QUBO form:
 *   Diagonal Q_ii = -q_i - P_card + P_inval * (1 - v_i)
 *   Off-diagonal Q_ij (i != j) = P_card + 0.5 * lambda * s_ij  (so x_i x_j + x_j x_i = 2*P_card + lambda*s_ij)
 *   Constant offset c = P_card
 *
 * Solves using both Classical Simulated Annealing and Exhaustive Search (exact verification for N <= 12).
 */
export function solveQuboSelection(
  candidates: RawCandidatePatch[],
  validations: CandidateValidationResult[],
  params: QuboParameters = DEFAULT_QUBO_PARAMETERS
): QuboOptimizationResult {
  const n = validations.length;
  const qualities = validations.map(computeQuboQualityScore);
  const eligibilities = validations.map((v) => (v.isEligible ? 1 : 0));

  const matrixQ: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const P_card = params.cardinalityPenalty;
  const P_inval = params.invalidPenalty;
  const lambda = params.similarityPenalty;
  const constantOffset = P_card;

  for (let i = 0; i < n; i++) {
    const q_i = qualities[i];
    const v_i = eligibilities[i];
    matrixQ[i][i] = Number((-q_i - P_card + P_inval * (1 - v_i)).toFixed(4));

    for (let j = i + 1; j < n; j++) {
      const s_ij =
        candidates[i] && candidates[j]
          ? codeJaccardSimilarity(candidates[i].repairedCode, candidates[j].repairedCode)
          : 0;
      const offDiag = Number((P_card + 0.5 * lambda * s_ij).toFixed(4));
      matrixQ[i][j] = offDiag;
      matrixQ[j][i] = offDiag;
    }
  }

  // --- 1. Exhaustive Search over 2^N configurations (ground truth verification) ---
  const exhStart = performance.now();
  let exhBestBits = Array(n).fill(0);
  let exhBestEnergy = evaluateQuboEnergy(exhBestBits, matrixQ, constantOffset);
  const totalStates = n <= 15 ? 1 << n : 0;

  for (let mask = 0; mask < totalStates; mask++) {
    const bits = Array.from({ length: n }, (_, idx) => ((mask >> idx) & 1));
    // Enforce invalid candidate exclusion explicitly as well
    const selectsInvalid = bits.some((b, idx) => b === 1 && eligibilities[idx] === 0);
    if (selectsInvalid) continue;

    const energy = evaluateQuboEnergy(bits, matrixQ, constantOffset);
    if (energy < exhBestEnergy) {
      exhBestEnergy = energy;
      exhBestBits = bits;
    }
  }
  const exhTimeMs = Number((performance.now() - exhStart).toFixed(3));

  // --- 2. Classical Simulated Annealing ---
  const saStart = performance.now();
  const rng = createSeededRng(params.seed);

  // Initialize configuration: pick a random bitstring (or single-bit feasible start if eligible exists)
  let currentBits = Array(n).fill(0);
  const firstEligible = eligibilities.indexOf(1);
  if (firstEligible !== -1) {
    // Start from a valid random single-candidate configuration or random exploration
    const eligibleIndices = eligibilities
      .map((v, i) => (v === 1 ? i : -1))
      .filter((i) => i !== -1);
    const initIdx = eligibleIndices[Math.floor(rng() * eligibleIndices.length)];
    currentBits[initIdx] = 1;
  }

  let currentEnergy = evaluateQuboEnergy(currentBits, matrixQ, constantOffset);
  let bestBits = [...currentBits];
  let bestEnergy = currentEnergy;

  let temp = params.initialTemperature;
  let totalIterations = 0;
  let acceptedMoves = 0;
  const energyTrace: AnnealTracePoint[] = [
    {
      step: 0,
      temperature: Number(temp.toFixed(4)),
      currentEnergy,
      bestEnergy,
    },
  ];

  while (temp > params.minTemperature && n > 0) {
    for (let iter = 0; iter < params.iterationsPerTemp; iter++) {
      totalIterations++;
      // Generate neighbor: flip 1 bit or swap 2 bits (50/50)
      const neighbor = [...currentBits];
      if (n >= 2 && rng() < 0.5) {
        const i = Math.floor(rng() * n);
        let j = Math.floor(rng() * n);
        if (j === i) j = (i + 1) % n;
        const tmp = neighbor[i];
        neighbor[i] = neighbor[j];
        neighbor[j] = tmp;
      } else {
        const flipIdx = Math.floor(rng() * n);
        neighbor[flipIdx] = neighbor[flipIdx] === 1 ? 0 : 1;
      }

      const neighborEnergy = evaluateQuboEnergy(neighbor, matrixQ, constantOffset);
      const deltaE = neighborEnergy - currentEnergy;

      if (deltaE <= 0 || rng() < Math.exp(-deltaE / temp)) {
        currentBits = neighbor;
        currentEnergy = neighborEnergy;
        acceptedMoves++;

        // Only record best valid configuration (invalid candidates cannot be selected)
        const selectsInvalid = currentBits.some(
          (b, idx) => b === 1 && eligibilities[idx] === 0
        );
        const activeCount = currentBits.reduce((acc, b) => acc + b, 0);
        const validCardinality = activeCount === 1 || (eligibilities.every((v) => v === 0) && activeCount === 0);

        if (!selectsInvalid && validCardinality && currentEnergy < bestEnergy) {
          bestEnergy = currentEnergy;
          bestBits = [...currentBits];
        }
      }
    }

    energyTrace.push({
      step: totalIterations,
      temperature: Number(temp.toFixed(4)),
      currentEnergy,
      bestEnergy,
    });

    temp *= params.coolingRate;
  }

  // Final safety check: if no eligible candidate exists, force zero vector
  if (eligibilities.every((v) => v === 0)) {
    bestBits = Array(n).fill(0);
    bestEnergy = evaluateQuboEnergy(bestBits, matrixQ, constantOffset);
  }

  const saTimeMs = Number((performance.now() - saStart).toFixed(3));

  const saSelectedIdx = bestBits.indexOf(1);
  const exhSelectedIdx = exhBestBits.indexOf(1);

  const saSelectedId =
    saSelectedIdx !== -1 && validations[saSelectedIdx]
      ? validations[saSelectedIdx].candidateId
      : null;
  const exhSelectedId =
    exhSelectedIdx !== -1 && validations[exhSelectedIdx]
      ? validations[exhSelectedIdx].candidateId
      : null;

  const candidateMetrics: QuboCandidateMetric[] = validations.map((v, idx) => ({
    candidateId: v.candidateId,
    qualityScore: qualities[idx],
    eligible: eligibilities[idx] === 1,
    linearBias: matrixQ[idx][idx],
    selectedBySA: idx === saSelectedIdx,
    selectedByExhaustive: idx === exhSelectedIdx,
  }));

  return {
    parameters: params,
    matrixQ,
    constantOffset,
    candidateMetrics,
    simulatedAnnealing: {
      selectedCandidateId: saSelectedId,
      bitstring: bestBits,
      objectiveEnergy: bestEnergy,
      iterations: totalIterations,
      acceptedMoves,
      processingTimeMs: saTimeMs,
      energyTrace,
    },
    exhaustiveSearch: {
      selectedCandidateId: exhSelectedId,
      bitstring: exhBestBits,
      objectiveEnergy: exhBestEnergy,
      statesEvaluated: totalStates,
      processingTimeMs: exhTimeMs,
    },
    saMatchesExhaustive: saSelectedId === exhSelectedId,
    status: saSelectedId ? 'SELECTED' : 'NO_RELIABLE_REPAIR',
  };
}
