import type { LLMRepairRequest } from './types.js';

export function buildRepairSystemPrompt(candidateCount: number): string {
  return [
    'You are an automated Python program repair engine.',
    `Generate up to ${candidateCount} distinct, realistic candidate repairs for the provided Python program.`,
    'Return ONLY a valid JSON object matching this exact schema (no markdown prose outside JSON):',
    '{',
    '  "candidates": [',
    '    {',
    '      "candidateId": "cand-1",',
    '      "identifiedIssue": "Concise description of the root cause bug",',
    '      "explanation": "What specific code modification was made",',
    '      "reasonForFix": "Why this change fixes the issue without breaking intended behavior",',
    '      "repairedCode": "Complete, runnable Python source code for the entire file"',
    '    }',
    '  ]',
    '}',
    'Strict rules:',
    '1. Every candidate must contain complete, standalone Python code in "repairedCode" (not a diff or snippet).',
    '2. Preserve the original function names, signatures, and public API unless fixing a signature bug explicitly shown in traceback/tests.',
    '3. Provide genuinely diverse repair hypotheses across candidates (e.g., minimal boundary/operator fix, defensive guard, algorithmic correction, edge-case handling).',
    '4. Do not invent external dependencies not in the Python standard library unless already imported.',
    '5. Output strictly valid JSON with properly escaped newlines inside strings.'
  ].join('\n');
}

export function buildRepairUserPrompt(req: LLMRepairRequest, candidateCount: number): string {
  const sections: string[] = [];

  sections.push(`Task: Generate ${candidateCount} candidate Python repairs for the following program.`);
  sections.push('--- ORIGINAL PYTHON CODE ---\n```python\n' + req.sourceCode + '\n```');

  if (req.errorMessage && req.errorMessage.trim()) {
    sections.push('--- OBSERVED ERROR / TRACEBACK ---\n' + req.errorMessage.trim());
  }

  if (req.testCases && req.testCases.trim()) {
    sections.push('--- PROVIDED TEST CASES ---\n```python\n' + req.testCases.trim() + '\n```');
  }

  if (req.bugContext) {
    const ctxLines: string[] = [];
    if (req.bugContext.summary) ctxLines.push(`Summary: ${req.bugContext.summary}`);
    if (req.bugContext.likelyLocation) ctxLines.push(`Likely Location: ${req.bugContext.likelyLocation}`);
    if (req.bugContext.functions.length) ctxLines.push(`Functions: ${req.bugContext.functions.join(', ')}`);
    if (req.bugContext.classes.length) ctxLines.push(`Classes: ${req.bugContext.classes.join(', ')}`);
    if (req.bugContext.syntaxErrors.length) {
      ctxLines.push(
        'Detected Syntax Issues: ' +
          req.bugContext.syntaxErrors
            .map((e) => `Line ${e.line}:${e.column} - ${e.message}`)
            .join('; ')
      );
    }
    if (ctxLines.length) {
      sections.push('--- STATIC PRE-ANALYSIS CONTEXT ---\n' + ctxLines.join('\n'));
    }
  }

  sections.push(`Remember: Return ONLY a single JSON object with a "candidates" array of ${candidateCount} items.`);
  return sections.join('\n\n');
}
