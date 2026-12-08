import { describe, expect, it } from 'vitest';
import { extractTracebackLocation, runHeuristicPythonAnalysis } from '../src/lib/bugAnalyzer';

describe('Module 1: Bug Analysis', () => {
  it('detects Python syntax errors (missing colon / unclosed paren)', () => {
    const code = `def factorial(n)
    if n <= 1:
        return 1
    return n * factorial(n - 1`;
    const res = runHeuristicPythonAnalysis(code);
    expect(res.syntaxValid).toBe(false);
    expect(res.syntaxErrors.length).toBeGreaterThan(0);
    expect(res.syntaxErrors[0].line).toBe(1);
  });

  it('extracts functions, imports, and traceback line for runtime errors', () => {
    const code = `import math

def average_positive(nums):
    vals = [x for x in nums if x > 0]
    return sum(vals) / len(vals)`;
    const tb = `Traceback (most recent call last):
  File "submitted.py", line 5, in average_positive
    return sum(vals) / len(vals)
ZeroDivisionError: division by zero`;
    const res = runHeuristicPythonAnalysis(code, tb);
    expect(res.syntaxValid).toBe(true);
    expect(res.functions.map((f) => f.name)).toContain('average_positive');
    expect(res.imports).toContain('math');
    expect(res.tracebackLine).toBe(5);
    expect(res.likelyLocation).toContain('average_positive');
  });

  it('analyzes valid Python code cleanly without false syntax errors', () => {
    const code = `def is_palindrome(s):
    cleaned = "".join(c.lower() for c in s if c.isalnum())
    return cleaned == cleaned[::-1]`;
    const res = runHeuristicPythonAnalysis(code);
    expect(res.syntaxValid).toBe(true);
    expect(res.syntaxErrors).toHaveLength(0);
    expect(res.functions).toHaveLength(1);
  });

  it('extracts error type and line from standard Python tracebacks', () => {
    const tb = extractTracebackLocation('File "x.py", line 14\nKeyError: "missing"');
    expect(tb.line).toBe(14);
    expect(tb.errorType).toBe('KeyError');
  });
});
