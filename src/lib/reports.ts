import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { createTwoFilesPatch } from 'diff';
import type { RepairSession } from '../types';

export const PROJECT_TITLE =
  'AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation and Selection Techniques';

export function buildUnifiedPatchDiff(originalCode: string, repairedCode: string): string {
  return createTwoFilesPatch('submitted_buggy.py', 'repaired_candidate.py', originalCode, repairedCode);
}

/**
 * Generates a complete, factual Markdown diagnostic report from actual session execution data.
 */
export function generateMarkdownReport(session: RepairSession): string {
  const selected = session.candidates.find((c) => c.candidateId === session.finalSelectedCandidateId);
  const lines: string[] = [];

  lines.push(`# ${PROJECT_TITLE}`);
  lines.push('');
  lines.push('## 1. Submission Information');
  lines.push(`- **Session ID:** \`${session.id}\``);
  lines.push(`- **Timestamp:** ${session.createdAt}`);
  lines.push(`- **Title:** ${session.title}`);
  lines.push(`- **LLM Provider / Model:** \`${session.provider}\` / \`${session.model}\``);
  lines.push(`- **Candidates Requested / Generated:** ${session.requestedCount} / ${session.generatedCount}`);
  lines.push(`- **Final Outcome:** ${session.finalStatus === 'REPAIR_FOUND' ? `Selected \`${session.finalSelectedCandidateId}\`` : 'No Reliable Repair Found'}`);
  lines.push('');

  lines.push('## 2. Original Buggy Python Code');
  lines.push('```python');
  lines.push(session.sourceCode);
  lines.push('```');
  lines.push('');

  lines.push('## 3. Error Description & Static Bug Pre-Analysis');
  lines.push(`- **Analyzer Engine:** ${session.bugAnalysis.analyzerEngine}`);
  lines.push(`- **Syntax Valid:** ${session.bugAnalysis.syntaxValid ? 'Yes' : 'No'}`);
  lines.push(`- **Likely Error Location:** ${session.bugAnalysis.likelyLocation || 'Not pinpointed statically'}`);
  lines.push(`- **Summary:** ${session.bugAnalysis.summary}`);
  if (session.errorMessage.trim()) {
    lines.push('');
    lines.push('**Submitted Error / Traceback:**');
    lines.push('```text');
    lines.push(session.errorMessage.trim());
    lines.push('```');
  }
  lines.push('');

  lines.push('## 4. Generated Candidate Patches & Multi-Stage Validation');
  for (const cand of session.candidates) {
    lines.push(`### Candidate \`${cand.candidateId}\` (${cand.validation.isEligible ? 'ELIGIBLE' : 'REJECTED'})`);
    lines.push(`- **Identified Issue:** ${cand.identifiedIssue}`);
    lines.push(`- **Modification:** ${cand.explanation}`);
    lines.push(`- **Rationale:** ${cand.reasonForFix}`);
    lines.push(`- **Stage A (Syntax):** ${cand.validation.syntax.passed ? 'PASS' : `FAIL (${cand.validation.syntax.errors[0]?.message ?? 'SyntaxError'})`}`);
    lines.push(`- **Stage B (AST):** ${cand.validation.ast.passed ? 'PASS' : `FAIL (Undefined: ${cand.validation.ast.undefinedNames.join(', ')})`}`);
    lines.push(`- **Stage C (Static Analysis):** ${cand.validation.staticAnalysis.passed ? 'PASS' : 'FAIL'} (Quality ${cand.validation.staticAnalysis.qualityScore.toFixed(2)}, ${cand.validation.staticAnalysis.warningCount} warning(s))`);
    lines.push(
      `- **Stage D (Testing):** ${
        cand.validation.testing.executed
          ? `${cand.validation.testing.passedTests}/${cand.validation.testing.totalTests} passed${cand.validation.testing.timedOut ? ' [TIMED OUT]' : ''}`
          : 'No tests provided'
      }`
    );
    lines.push('');
    lines.push('```python');
    lines.push(cand.repairedCode);
    lines.push('```');
    lines.push('');
  }

  lines.push('## 5. Weighted-Score Ranking');
  lines.push(
    `Weights: Syntax=${session.weightedRanking.weights.syntax.toFixed(2)}, AST=${session.weightedRanking.weights.ast.toFixed(2)}, Static=${session.weightedRanking.weights.staticAnalysis.toFixed(2)}, Tests=${session.weightedRanking.weights.tests.toFixed(2)}`
  );
  lines.push('');
  lines.push('| Rank | Candidate | Eligible | Syntax | AST | Static | Tests | Raw Score |');
  lines.push('|---:|---|---|---|---|---|---|---:|');
  for (const r of session.weightedRanking.ranked) {
    lines.push(
      `| ${r.rank} | ${r.candidateId} | ${r.isEligible ? 'Yes' : 'No'} | ${r.syntaxScore.toFixed(2)} | ${r.astScore.toFixed(2)} | ${r.staticScore.toFixed(2)} | ${r.testScore.toFixed(2)} | ${r.rawWeightedScore.toFixed(4)} |`
    );
  }
  lines.push('');

  lines.push('## 6. QUBO Mathematical Formulation & Simulated Annealing');
  lines.push('Binary decision vector $x \\in \\{0, 1\\}^N$ minimizes:');
  lines.push('$$E(x) = -\\sum_{i=1}^N q_i x_i + P_{card}\\left(\\sum_{i=1}^N x_i - 1\\right)^2 + P_{inval}\\sum_{i=1}^N (1 - v_i)x_i + \\lambda \\sum_{i<j} s_{ij} x_i x_j$$');
  lines.push(
    `- **Parameters:** $P_{card}=${session.quboResult.parameters.cardinalityPenalty}$, $P_{inval}=${session.quboResult.parameters.invalidPenalty}$, $\\lambda=${session.quboResult.parameters.similarityPenalty}$, $T_0=${session.quboResult.parameters.initialTemperature}$, $\\alpha=${session.quboResult.parameters.coolingRate}$`
  );
  lines.push(
    `- **Simulated Annealing Result:** ${session.quboResult.simulatedAnnealing.selectedCandidateId ?? 'None'} (Energy = ${session.quboResult.simulatedAnnealing.objectiveEnergy.toFixed(4)}, ${session.quboResult.simulatedAnnealing.iterations} iterations, ${session.quboResult.simulatedAnnealing.processingTimeMs} ms)`
  );
  lines.push(
    `- **Exhaustive Search Verification:** ${session.quboResult.exhaustiveSearch.selectedCandidateId ?? 'None'} (Energy = ${session.quboResult.exhaustiveSearch.objectiveEnergy.toFixed(4)}, ${session.quboResult.exhaustiveSearch.statesEvaluated} states, ${session.quboResult.exhaustiveSearch.processingTimeMs} ms)`
  );
  lines.push(`- **SA Matched Exhaustive Global Optimum:** ${session.quboResult.saMatchesExhaustive ? 'Yes' : 'No'}`);
  lines.push('');

  lines.push('## 7. Algorithm Comparison');
  lines.push(`- **Weighted Ranking Selection:** ${session.comparison.weightedSelectedId ?? 'No Reliable Repair Found'}`);
  lines.push(`- **QUBO Simulated Annealing Selection:** ${session.comparison.quboSelectedId ?? 'No Reliable Repair Found'}`);
  lines.push(`- **Algorithms Agree:** ${session.comparison.algorithmsAgree ? 'Yes' : 'No'}`);
  lines.push(`- **Analysis:** ${session.comparison.summary}`);
  lines.push('');

  lines.push('## 8. Final Selected Patch & Explanation');
  if (selected) {
    lines.push(`- **Selected Candidate:** \`${selected.candidateId}\``);
    lines.push(`- **Explanation:** ${session.finalExplanation}`);
    lines.push('');
    lines.push('```python');
    lines.push(selected.repairedCode);
    lines.push('```');
    lines.push('');
    lines.push('### Unified Diff');
    lines.push('```diff');
    lines.push(buildUnifiedPatchDiff(session.sourceCode, selected.repairedCode));
    lines.push('```');
  } else {
    lines.push('**No Reliable Repair Found.** No candidate satisfied all required validation gates.');
    lines.push(session.finalExplanation);
  }
  lines.push('');

  lines.push('## 9. Remaining Limitations & Security Notice');
  lines.push(
    '- This platform uses classical Simulated Annealing on a QUBO formulation; no quantum hardware is used and no quantum advantage is claimed.'
  );
  lines.push(
    '- Browser-side Python execution runs inside an isolated Pyodide Web Worker with timeout termination, which prevents main-thread freezing and credential access, though test coverage depends on the provided test suite.'
  );
  lines.push(
    '- Submitted code was transmitted to the selected external LLM provider API (unless using a local custom endpoint).'
  );
  if (session.remainingWarnings.length) {
    for (const w of session.remainingWarnings) {
      lines.push(`- ${w}`);
    }
  }

  return lines.join('\n');
}

/**
 * Generates a structured, multi-page diagnostic PDF report using jsPDF + autoTable.
 */
export function buildDiagnosticPdfDocument(session: RepairSession): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const maxLineWidth = pageWidth - margin * 2;
  let y = 46;

  const ensureSpace = (needed = 80) => {
    if (y + needed > doc.internal.pageSize.getHeight() - 48) {
      doc.addPage();
      y = 46;
    }
  };

  const addHeading = (text: string) => {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(text, margin, y);
    y += 6;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const addParagraph = (text: string, fontSize = 9.5) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(text, maxLineWidth) as string[];
    for (const line of wrapped) {
      ensureSpace(16);
      doc.text(line, margin, y);
      y += 13;
    }
    y += 4;
  };

  const addCodeBlock = (code: string) => {
    const codeLines = code.split(/\r?\n/);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    for (const rawLine of codeLines) {
      const wrapped = doc.splitTextToSize(rawLine || ' ', maxLineWidth - 12) as string[];
      for (const line of wrapped) {
        ensureSpace(14);
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 9, maxLineWidth, 12, 'F');
        doc.text(line, margin + 6, y);
        y += 12;
      }
    }
    y += 8;
  };

  // Title banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(PROJECT_TITLE, maxLineWidth) as string[];
  for (const tl of titleLines) {
    doc.text(tl, margin, y);
    y += 17;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Automated Program Repair Diagnostic Report', margin, y);
  y += 20;

  // 1 & 2. Submission information
  addHeading('1. Submission Information');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Field', 'Value']],
    body: [
      ['Session ID', session.id],
      ['Timestamp', session.createdAt],
      ['Session Title', session.title],
      ['LLM Provider / Model', `${session.provider} / ${session.model}`],
      ['Candidates Generated', `${session.generatedCount} of ${session.requestedCount} requested (${session.llmLatencyMs} ms)`],
      [
        'Final Outcome',
        session.finalStatus === 'REPAIR_FOUND'
          ? `REPAIR FOUND — ${session.finalSelectedCandidateId}`
          : 'NO RELIABLE REPAIR FOUND',
      ],
    ],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  // 3. Original Buggy Code
  addHeading('2. Original Buggy Python Code');
  addCodeBlock(session.sourceCode);

  // 4. Error Description
  addHeading('3. Error Description & Static Bug Analysis');
  addParagraph(
    `Engine: ${session.bugAnalysis.analyzerEngine} | Syntax Valid: ${
      session.bugAnalysis.syntaxValid ? 'Yes' : 'No'
    } | Likely Location: ${session.bugAnalysis.likelyLocation || 'N/A'}`
  );
  addParagraph(session.bugAnalysis.summary);
  if (session.errorMessage.trim()) {
    addCodeBlock(session.errorMessage.trim());
  }

  // 5 & 6. Candidate Patches & Multi-Stage Validation
  addHeading('4. Candidate Patches & Multi-Stage Validation');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Candidate', 'Syntax', 'AST', 'Static', 'Tests', 'Eligible', 'Identified Issue']],
    body: session.candidates.map((c) => [
      c.candidateId,
      c.validation.syntax.passed ? 'PASS' : 'FAIL',
      c.validation.ast.passed ? 'PASS' : 'FAIL',
      `${c.validation.staticAnalysis.qualityScore.toFixed(2)} (${c.validation.staticAnalysis.warningCount}w)`,
      c.validation.testing.executed
        ? `${c.validation.testing.passedTests}/${c.validation.testing.totalTests}`
        : 'N/A',
      c.validation.isEligible ? 'YES' : 'NO',
      c.identifiedIssue.slice(0, 80),
    ]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  // 7. Weighted-Score Calculations
  addHeading('5. Weighted-Score Ranking');
  addParagraph(
    `Weights: Syntax=${session.weightedRanking.weights.syntax.toFixed(2)}, AST=${session.weightedRanking.weights.ast.toFixed(2)}, Static=${session.weightedRanking.weights.staticAnalysis.toFixed(2)}, Tests=${session.weightedRanking.weights.tests.toFixed(2)}`
  );
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [30, 41, 59] },
    head: [['Rank', 'Candidate', 'Syntax', 'AST', 'Static', 'Tests', 'Raw Score', 'Eligible']],
    body: session.weightedRanking.ranked.map((r) => [
      String(r.rank),
      r.candidateId,
      r.syntaxScore.toFixed(2),
      r.astScore.toFixed(2),
      r.staticScore.toFixed(2),
      r.testScore.toFixed(2),
      r.rawWeightedScore.toFixed(4),
      r.isEligible ? 'Yes' : 'No',
    ]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  // 8 & 9. QUBO Formulation & Simulated Annealing Results
  addHeading('6. QUBO Formulation & Classical Simulated Annealing');
  addParagraph(
    'Objective: E(x) = -sum(q_i * x_i) + P_card*(sum(x_i) - 1)^2 + P_inval*sum((1 - v_i)*x_i) + lambda*sum_{i<j}(s_ij * x_i * x_j). Classical Simulated Annealing searches binary states x in {0,1}^N (no quantum hardware used).'
  );
  addParagraph(
    `SA Selected: ${session.quboResult.simulatedAnnealing.selectedCandidateId ?? 'None'} | Objective Energy: ${session.quboResult.simulatedAnnealing.objectiveEnergy.toFixed(4)} | Iterations: ${session.quboResult.simulatedAnnealing.iterations} | Time: ${session.quboResult.simulatedAnnealing.processingTimeMs} ms`
  );
  addParagraph(
    `Exhaustive Search Ground Truth: ${session.quboResult.exhaustiveSearch.selectedCandidateId ?? 'None'} | Energy: ${session.quboResult.exhaustiveSearch.objectiveEnergy.toFixed(4)} | States Evaluated: ${session.quboResult.exhaustiveSearch.statesEvaluated} | SA Matched Exact Optimum: ${session.quboResult.saMatchesExhaustive ? 'Yes' : 'No'}`
  );

  // 10. Algorithm Comparison
  addHeading('7. Algorithm Comparison');
  addParagraph(
    `Weighted Selection: ${session.comparison.weightedSelectedId ?? 'None'} (${session.comparison.weightedTimeMs} ms) | QUBO-SA Selection: ${session.comparison.quboSelectedId ?? 'None'} (${session.comparison.quboTimeMs} ms) | Agreement: ${session.comparison.algorithmsAgree ? 'Yes' : 'No'}`
  );
  addParagraph(session.comparison.summary);

  // 11 & 12. Final Selected Patch & Explanation
  addHeading('8. Final Selected Patch & Selection Explanation');
  addParagraph(session.finalExplanation);
  const selected = session.candidates.find((c) => c.candidateId === session.finalSelectedCandidateId);
  if (selected) {
    addCodeBlock(selected.repairedCode);
  }

  // 13. Remaining Limitations
  addHeading('9. Remaining Limitations & Privacy Notice');
  addParagraph(
    '1. Classical Simulated Annealing is executed locally in TypeScript; no quantum hardware or quantum advantage is claimed.\n' +
      '2. Browser-side Python validation executes inside an isolated Pyodide Web Worker with timeout termination, but functional correctness confidence depends on test case coverage.\n' +
      '3. Source code sent to external LLM APIs is processed according to the chosen provider privacy terms.'
  );
  if (session.remainingWarnings.length) {
    addParagraph('Additional Session Warnings:\n- ' + session.remainingWarnings.join('\n- '));
  }

  return doc;
}

export function downloadPdfReport(session: RepairSession): void {
  const doc = buildDiagnosticPdfDocument(session);
  const safeName = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'repair';
  doc.save(`apr-diagnostic-${safeName}-${session.id.slice(0, 8)}.pdf`);
}

export function downloadMarkdownReport(session: RepairSession): void {
  const md = generateMarkdownReport(session);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'repair';
  a.href = url;
  a.download = `apr-diagnostic-${safeName}-${session.id.slice(0, 8)}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadPythonFile(code: string, filename = 'repaired_solution.py'): void {
  const blob = new Blob([code], { type: 'text/x-python;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
