import type { BugAnalysisResult, ClassSymbol, FunctionSymbol, SyntaxErrorInfo } from '../types';
import { sharedPyodideClient } from './pyodideClient';

const LIMITATIONS_NOTE =
  'Static analysis detects syntax errors, scope-level undefined symbols, and structural anomalies, but cannot prove semantic or logical correctness without executing test cases.';

export function extractTracebackLocation(errorMessage: string): {
  line?: number;
  errorType?: string;
} {
  if (!errorMessage.trim()) return {};
  const lineMatches = [...errorMessage.matchAll(/line\s+(\d+)/gi)];
  const lastLine = lineMatches.length
    ? Number.parseInt(lineMatches[lineMatches.length - 1][1], 10)
    : undefined;

  const typeMatch = errorMessage.match(
    /\b([A-Za-z_][A-Za-z0-9_]*(?:Error|Exception|Warning))\s*:/
  );
  return {
    line: Number.isFinite(lastLine) ? lastLine : undefined,
    errorType: typeMatch ? typeMatch[1] : undefined,
  };
}

/**
 * Deterministic JS-side fallback analyzer used when Pyodide isn't available (e.g. Node unit tests or offline).
 */
export function runHeuristicPythonAnalysis(
  sourceCode: string,
  errorMessage = ''
): BugAnalysisResult {
  const lines = sourceCode.split(/\r?\n/);
  const functions: FunctionSymbol[] = [];
  const classes: ClassSymbol[] = [];
  const imports: string[] = [];
  const syntaxErrors: SyntaxErrorInfo[] = [];

  const parenStack: Array<{ ch: string; line: number; col: number }> = [];
  const matching: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    const trimmed = lineText.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const fnMatch = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/);
    if (fnMatch) {
      const args = fnMatch[2]
        .split(',')
        .map((a) => a.trim().split(':')[0].split('=')[0].trim())
        .filter(Boolean);
      functions.push({ name: fnMatch[1], line: lineNum, args });
    }

    const clsMatch = trimmed.match(/^class\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (clsMatch) {
      classes.push({ name: clsMatch[1], line: lineNum, methods: [] });
    }

    const impMatch = trimmed.match(/^(?:from\s+([A-Za-z0-9_.]+)\s+)?import\s+(.+)$/);
    if (impMatch) {
      const mod = impMatch[1] ? `${impMatch[1]}:${impMatch[2]}` : impMatch[2];
      imports.push(mod.trim());
    }

    // Basic header colon check for common block statements
    if (
      /^(def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(trimmed) &&
      !trimmed.endsWith(':') &&
      !trimmed.includes('#') &&
      !trimmed.endsWith('\\') &&
      !trimmed.endsWith('(') &&
      !trimmed.endsWith('[')
    ) {
      // Only flag single-line headers missing colon when parens are balanced
      const opens = (trimmed.match(/\(/g) || []).length;
      const closes = (trimmed.match(/\)/g) || []).length;
      if (opens === closes) {
        syntaxErrors.push({
          line: lineNum,
          column: lineText.length + 1,
          message: "Expected ':' at end of block header.",
          codeLine: lineText,
        });
      }
    }

    // Track unclosed brackets outside strings (lightweight)
    let inQuote: string | null = null;
    for (let c = 0; c < lineText.length; c++) {
      const ch = lineText[c];
      if (inQuote) {
        if (ch === inQuote && lineText[c - 1] !== '\\') inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        continue;
      }
      if (ch === '#') break;
      if (ch === '(' || ch === '[' || ch === '{') {
        parenStack.push({ ch, line: lineNum, col: c + 1 });
      } else if (ch === ')' || ch === ']' || ch === '}') {
        const top = parenStack.pop();
        if (!top || top.ch !== matching[ch]) {
          syntaxErrors.push({
            line: lineNum,
            column: c + 1,
            message: `Unmatched closing '${ch}'.`,
            codeLine: lineText,
          });
        }
      }
    }
  });

  if (parenStack.length > 0 && syntaxErrors.length === 0) {
    const unclosed = parenStack[parenStack.length - 1];
    syntaxErrors.push({
      line: unclosed.line,
      column: unclosed.col,
      message: `Unclosed '${unclosed.ch}' bracket.`,
      codeLine: lines[unclosed.line - 1],
    });
  }

  const tb = extractTracebackLocation(errorMessage);
  const syntaxValid = syntaxErrors.length === 0;
  let likelyLocation: string | undefined;
  if (!syntaxValid) {
    likelyLocation = `Line ${syntaxErrors[0].line}, Col ${syntaxErrors[0].column}`;
  } else if (tb.line) {
    const enclosingFn = [...functions].reverse().find((f) => f.line <= tb.line!);
    likelyLocation = enclosingFn
      ? `Line ${tb.line} (inside '${enclosingFn.name}()')`
      : `Line ${tb.line}`;
  }

  const summary = !syntaxValid
    ? `Detected syntax error at line ${syntaxErrors[0].line}: ${syntaxErrors[0].message}`
    : tb.line
      ? `Syntactically valid module (${lines.length} lines). Traceback points near ${likelyLocation}${tb.errorType ? ` (${tb.errorType})` : ''}.`
      : `Syntactically valid module (${lines.length} lines, ${functions.length} function(s)). No syntax errors found; dynamic execution/tests required for logic bugs.`;

  return {
    analyzerEngine: 'heuristic-fallback',
    lineCount: lines.length,
    syntaxValid,
    syntaxErrors,
    functions,
    classes,
    imports,
    variableRefs: [],
    undefinedNames: [],
    likelyLocation,
    tracebackLine: tb.line,
    summary,
    limitationsNote: LIMITATIONS_NOTE,
  };
}

export async function analyzePythonBug(
  sourceCode: string,
  errorMessage = ''
): Promise<BugAnalysisResult> {
  const tb = extractTracebackLocation(errorMessage);
  try {
    const pyRes = await sharedPyodideClient.analyzeBug(sourceCode, errorMessage);
    const functions = pyRes.functions ?? [];
    let likelyLocation = pyRes.likelyLocation ?? undefined;
    if (!likelyLocation && tb.line) {
      const enclosingFn = [...functions].reverse().find((f) => f.line <= tb.line!);
      likelyLocation = enclosingFn
        ? `Line ${tb.line} (inside '${enclosingFn.name}()')`
        : `Line ${tb.line}`;
    }

    return {
      analyzerEngine: 'pyodide-ast',
      lineCount: pyRes.lineCount ?? sourceCode.split(/\r?\n/).length,
      syntaxValid: Boolean(pyRes.syntaxValid),
      syntaxErrors: pyRes.syntaxErrors ?? [],
      functions,
      classes: pyRes.classes ?? [],
      imports: pyRes.imports ?? [],
      variableRefs: pyRes.variableRefs ?? [],
      undefinedNames: pyRes.undefinedNames ?? [],
      likelyLocation,
      tracebackLine: tb.line,
      summary: pyRes.summary || 'Python AST analysis complete.',
      limitationsNote: LIMITATIONS_NOTE,
    };
  } catch {
    return runHeuristicPythonAnalysis(sourceCode, errorMessage);
  }
}
