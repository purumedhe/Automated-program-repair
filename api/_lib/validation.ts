import { LLMProviderError, type LLMProviderId, type LLMRepairRequest, type RawCandidatePatch } from './llm/types.js';

export const MAX_SOURCE_CODE_BYTES = 32 * 1024; // 32 KB
export const MAX_ERROR_MESSAGE_BYTES = 16 * 1024; // 16 KB
export const MAX_TEST_CASES_BYTES = 24 * 1024; // 24 KB
export const DEFAULT_CANDIDATE_COUNT = 5;

const ALLOWED_PROVIDERS: ReadonlySet<LLMProviderId> = new Set([
  'groq',
  'openrouter',
  'mistral',
  'custom',
]);

export function validateRepairRequestBody(body: unknown): LLMRepairRequest {
  if (!body || typeof body !== 'object') {
    throw new LLMProviderError('Request body must be a JSON object.', 'INVALID_REQUEST', 400);
  }

  const record = body as Record<string, unknown>;
  const sourceCode = typeof record.sourceCode === 'string' ? record.sourceCode : '';
  if (!sourceCode.trim()) {
    throw new LLMProviderError('Python source code cannot be empty.', 'INVALID_REQUEST', 400);
  }
  if (Buffer.byteLength(sourceCode, 'utf8') > MAX_SOURCE_CODE_BYTES) {
    throw new LLMProviderError(
      `Source code exceeds the ${MAX_SOURCE_CODE_BYTES / 1024} KB safety limit.`,
      'INVALID_REQUEST',
      413
    );
  }

  const errorMessage = typeof record.errorMessage === 'string' ? record.errorMessage : undefined;
  if (errorMessage && Buffer.byteLength(errorMessage, 'utf8') > MAX_ERROR_MESSAGE_BYTES) {
    throw new LLMProviderError(
      `Error/traceback exceeds ${MAX_ERROR_MESSAGE_BYTES / 1024} KB limit.`,
      'INVALID_REQUEST',
      413
    );
  }

  const testCases = typeof record.testCases === 'string' ? record.testCases : undefined;
  if (testCases && Buffer.byteLength(testCases, 'utf8') > MAX_TEST_CASES_BYTES) {
    throw new LLMProviderError(
      `Test cases exceed ${MAX_TEST_CASES_BYTES / 1024} KB limit.`,
      'INVALID_REQUEST',
      413
    );
  }

  const providerRaw = typeof record.provider === 'string' ? record.provider : 'groq';
  if (!ALLOWED_PROVIDERS.has(providerRaw as LLMProviderId)) {
    throw new LLMProviderError(
      `Unsupported LLM provider "${providerRaw}". Allowed: groq, openrouter, mistral, custom.`,
      'INVALID_REQUEST',
      400
    );
  }

  const candidateCountRaw =
    typeof record.candidateCount === 'number' ? record.candidateCount : DEFAULT_CANDIDATE_COUNT;
  const candidateCount = Math.min(5, Math.max(1, Math.floor(candidateCountRaw)));

  const customBaseUrl =
    typeof record.customBaseUrl === 'string' && record.customBaseUrl.trim()
      ? record.customBaseUrl.trim()
      : undefined;

  if (customBaseUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(customBaseUrl);
    } catch {
      throw new LLMProviderError('Invalid customBaseUrl URL format.', 'INVALID_REQUEST', 400);
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new LLMProviderError(
        'customBaseUrl must use http or https protocol.',
        'INVALID_REQUEST',
        400
      );
    }
  }

  return {
    sourceCode,
    errorMessage,
    testCases,
    bugContext:
      record.bugContext && typeof record.bugContext === 'object'
        ? (record.bugContext as LLMRepairRequest['bugContext'])
        : undefined,
    provider: providerRaw as LLMProviderId,
    model: typeof record.model === 'string' && record.model.trim() ? record.model.trim() : undefined,
    candidateCount,
    userApiKey:
      typeof record.userApiKey === 'string' && record.userApiKey.trim()
        ? record.userApiKey.trim()
        : undefined,
    customBaseUrl,
  };
}

/**
 * Extracts and validates structured candidate patches from raw LLM text output.
 * Never fabricates missing candidates. Rejects empty or malformed items with clear warnings.
 */
export function parseAndValidateLLMJson(
  rawText: string,
  requestedCount: number
): { candidates: RawCandidatePatch[]; warnings: string[] } {
  const trimmed = rawText?.trim() ?? '';
  if (!trimmed) {
    throw new LLMProviderError(
      'The LLM provider returned an empty response.',
      'EMPTY_RESPONSE',
      502
    );
  }

  // Strip optional markdown ```json ... ``` wrapper if the provider didn't strictly honor JSON mode
  let jsonText = trimmed;
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    jsonText = fencedMatch[1].trim();
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      jsonText = trimmed.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new LLMProviderError(
      `LLM returned invalid JSON: ${err instanceof Error ? err.message : 'Parse error'}`,
      'INVALID_JSON',
      502
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new LLMProviderError(
      'LLM JSON response must be an object containing a "candidates" array.',
      'INVALID_JSON',
      502
    );
  }

  const rawCandidates = (parsed as Record<string, unknown>).candidates;
  if (!Array.isArray(rawCandidates)) {
    throw new LLMProviderError(
      'LLM JSON response is missing the required "candidates" array.',
      'INVALID_JSON',
      502
    );
  }

  const warnings: string[] = [];
  const validCandidates: RawCandidatePatch[] = [];

  rawCandidates.slice(0, requestedCount).forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      warnings.push(`Candidate entry #${idx + 1} was not an object and was discarded.`);
      return;
    }
    const obj = item as Record<string, unknown>;
    const repairedCode = typeof obj.repairedCode === 'string' ? obj.repairedCode.trimEnd() : '';
    const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
    const identifiedIssue =
      typeof obj.identifiedIssue === 'string' ? obj.identifiedIssue.trim() : '';
    const reasonForFix = typeof obj.reasonForFix === 'string' ? obj.reasonForFix.trim() : '';

    if (!repairedCode.trim()) {
      warnings.push(
        `Candidate entry #${idx + 1} had empty "repairedCode" (incomplete patch) and was discarded.`
      );
      return;
    }

    if (!explanation || !identifiedIssue || !reasonForFix) {
      warnings.push(
        `Candidate entry #${idx + 1} omitted some metadata fields; missing explanations were flagged.`
      );
    }

    validCandidates.push({
      candidateId:
        typeof obj.candidateId === 'string' && obj.candidateId.trim()
          ? obj.candidateId.trim()
          : `cand-${validCandidates.length + 1}`,
      repairedCode,
      identifiedIssue: identifiedIssue || 'Not specified by LLM response.',
      explanation: explanation || 'Not specified by LLM response.',
      reasonForFix: reasonForFix || 'Not specified by LLM response.',
    });
  });

  if (validCandidates.length === 0) {
    throw new LLMProviderError(
      'LLM returned zero valid candidate patches (all entries were empty or incomplete).',
      'INVALID_JSON',
      502
    );
  }

  if (validCandidates.length < requestedCount) {
    warnings.push(
      `Provider generated ${validCandidates.length} of ${requestedCount} requested candidates. Missing candidates are never fabricated.`
    );
  }

  return { candidates: validCandidates, warnings };
}
