import { diffLines } from 'diff';
import type {
  BugAnalysisResult,
  CandidateValidationResult,
  RawCandidatePatch,
} from '../types';

interface WorkerResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export class PyodideWorkerClient {
  private worker: Worker | null = null;
  private ready = false;
  private pending = new Map<
    string,
    {
      resolve: (val: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  private spawnWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }
    const w = new Worker('/pyodide-worker.js');
    w.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { id, ok, result, error } = event.data;
      const entry = this.pending.get(id);
      if (!entry) return;
      clearTimeout(entry.timer);
      this.pending.delete(id);
      if (ok) {
        entry.resolve(result);
      } else {
        entry.reject(new Error(error || 'Pyodide worker execution failed'));
      }
    };
    w.onerror = (err) => {
      this.resetWorker(`Worker crashed: ${err.message || 'Unknown worker error'}`);
    };
    this.worker = w;
    return w;
  }

  private resetWorker(reason: string): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  private callWorker<T>(action: string, payload: unknown, timeoutMs: number): Promise<T> {
    const worker = this.spawnWorker();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.resetWorker(
          `Execution exceeded ${timeoutMs}ms timeout limit (possible infinite loop). Worker terminated.`
        );
        reject(new Error(`TIMEOUT:${timeoutMs}`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (val: unknown) => void,
        reject,
        timer,
      });
      worker.postMessage({ id, action, payload });
    });
  }

  public terminate(): void {
    this.resetWorker('Validation cancelled by user.');
  }

  async warmup(timeoutMs = 25_000): Promise<boolean> {
    if (this.ready) return true;
    await this.callWorker('init', {}, timeoutMs);
    this.ready = true;
    return true;
  }

  async analyzeBug(
    sourceCode: string,
    errorMessage: string,
    timeoutMs = 20_000
  ): Promise<Partial<BugAnalysisResult>> {
    const res = await this.callWorker<Partial<BugAnalysisResult>>(
      'analyze',
      { sourceCode, errorMessage },
      timeoutMs
    );
    this.ready = true;
    return res;
  }

  async validateCandidate(
    candidate: RawCandidatePatch,
    originalCode: string,
    originalFunctions: string[],
    testCode: string,
    executionTimeoutMs = 4000
  ): Promise<CandidateValidationResult> {
    // Allow extra time only on first Pyodide cold load
    const effectiveTimeout = this.ready ? executionTimeoutMs : Math.max(25_000, executionTimeoutMs);
    const editDistanceRatio = computeNormalizedEditDistance(originalCode, candidate.repairedCode);

    try {
      const raw = await this.callWorker<{
        syntax: CandidateValidationResult['syntax'];
        ast: CandidateValidationResult['ast'];
        staticAnalysis: CandidateValidationResult['staticAnalysis'];
        testing: CandidateValidationResult['testing'];
        validationTimeMs: number;
      }>(
        'validate',
        {
          candidateCode: candidate.repairedCode,
          originalFunctions,
          testCode,
        },
        effectiveTimeout
      );
      this.ready = true;

      const hasTests = raw.testing.executed && raw.testing.totalTests > 0;
      const isEligible =
        raw.syntax.passed &&
        raw.ast.passed &&
        (!hasTests || raw.testing.passedAll) &&
        !raw.testing.runtimeError;

      let eligibilityReason = 'Passed all enabled validation gates.';
      if (!raw.syntax.passed) {
        eligibilityReason = `Rejected: SyntaxError on line ${raw.syntax.errors[0]?.line ?? '?'}.`;
      } else if (!raw.ast.passed) {
        eligibilityReason = `Rejected: Undefined symbol(s) detected (${raw.ast.undefinedNames.join(', ')}).`;
      } else if (raw.testing.runtimeError) {
        eligibilityReason = `Rejected: Runtime error during execution (${raw.testing.runtimeError}).`;
      } else if (hasTests && !raw.testing.passedAll) {
        eligibilityReason = `Rejected: Passed ${raw.testing.passedTests}/${raw.testing.totalTests} tests (${raw.testing.failedTests} failed).`;
      } else if (!hasTests) {
        eligibilityReason =
          'Syntactically & AST valid (no automated test suite provided to verify functional correctness).';
      }

      return {
        candidateId: candidate.candidateId,
        syntax: raw.syntax,
        ast: raw.ast,
        staticAnalysis: raw.staticAnalysis,
        testing: raw.testing,
        isEligible,
        eligibilityReason,
        editDistanceRatio,
        validationTimeMs: raw.validationTimeMs,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout = msg.startsWith('TIMEOUT:');
      return {
        candidateId: candidate.candidateId,
        syntax: { passed: true, errors: [] },
        ast: {
          passed: true,
          functions: [],
          classes: [],
          imports: [],
          undefinedNames: [],
          structuralWarnings: [],
          preservedApi: true,
        },
        staticAnalysis: {
          passed: false,
          toolLabel: 'Pyodide Worker Timeout Guard',
          findings: [
            {
              code: 'T001',
              severity: 'error',
              line: 1,
              message: isTimeout
                ? `Execution timed out after ${executionTimeoutMs}ms and Web Worker was terminated.`
                : msg,
            },
          ],
          errorCount: 1,
          warningCount: 0,
          qualityScore: 0,
        },
        testing: {
          executed: Boolean(testCode.trim()),
          passedAll: false,
          totalTests: 0,
          passedTests: 0,
          failedTests: 1,
          timedOut: isTimeout,
          runtimeError: isTimeout
            ? `Execution exceeded ${executionTimeoutMs}ms time limit (infinite loop or heavy recursion terminated).`
            : msg,
          results: [],
          passRate: 0,
        },
        isEligible: false,
        eligibilityReason: isTimeout
          ? `Rejected: Execution exceeded ${executionTimeoutMs}ms worker timeout.`
          : `Rejected: Validation error (${msg}).`,
        editDistanceRatio,
        validationTimeMs: executionTimeoutMs,
      };
    }
  }
}

export function computeNormalizedEditDistance(originalCode: string, candidateCode: string): number {
  const parts = diffLines(originalCode, candidateCode);
  let totalOrigLines = Math.max(1, originalCode.split(/\r?\n/).length);
  let changedLines = 0;
  for (const part of parts) {
    if (part.added || part.removed) {
      changedLines += part.count ?? part.value.split(/\r?\n/).length;
    }
  }
  return Math.min(1, Number((changedLines / (totalOrigLines * 2)).toFixed(4)));
}

export const sharedPyodideClient = new PyodideWorkerClient();
