import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

interface SectionItem {
  num: number;
  title: string;
  summary: string;
  details: string;
}

const ABOUT_SECTIONS: SectionItem[] = [
  {
    num: 1,
    title: 'Project Overview',
    summary:
      'QRepair Lab is an AI-driven automated Python program repair platform built with free and open-source technologies, comparing Weighted-Score Ranking against QUBO optimization solved via Classical Simulated Annealing.',
    details:
      'Full project title: AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation and Selection Techniques. Designed for academic evaluation and extensible enterprise-oriented workflows.',
  },
  {
    num: 2,
    title: 'System Architecture',
    summary:
      'Three-tier architecture: React + TypeScript + Vite SPA frontend, Vercel Serverless Functions (/api/*) with Neon Postgres persistence, and browser-isolated Pyodide Web Workers.',
    details:
      'Untrusted Python code never executes on the backend. Remote LLM calls pass through /api/repair (with rate limiting and key protection), while local Ollama/LM Studio endpoints connect directly from the browser.',
  },
  {
    num: 3,
    title: 'Repair Workflow (9 Steps)',
    summary:
      'Submit Python code → Static Bug Pre-Analysis → LLM Patch Generation (1–5 candidates) → Syntax → AST → Static Analysis → Test Execution → Weighted Ranking → QUBO Selection → Explainable Output & PDF/MD Reports.',
    details:
      'Every stage reports live completion status without fabricated progress. If zero candidates satisfy mandatory validation gates, the system explicitly reports "No Reliable Repair Found".',
  },
  {
    num: 4,
    title: 'Multi-Stage Validation',
    summary:
      'Four sequential Python validation gates execute inside a dedicated Pyodide WebAssembly Web Worker with strict timeout termination.',
    details:
      'Stage A uses Python compile() for syntax checking; Stage B uses ast.parse() and scope-aware symbol checking; Stage C runs AST lint rules (W0101, W0102, W0611, W0622, E722, E0602, C901, E501); Stage D runs user/benchmark pytest-style and unittest test cases.',
  },
  {
    num: 5,
    title: 'Weighted-Score Ranking',
    summary:
      'Conventional linear scoring across Syntax, AST, Static Analysis, and Test Pass Rate with configurable weights and hard validity gating.',
    details:
      'Eligibility gating guarantees that invalid candidates (failing syntax, undefined symbols, or failing any test) receive an effective tier penalty and can never outrank valid candidates regardless of style scores.',
  },
  {
    num: 6,
    title: 'QUBO Mathematical Formulation',
    summary:
      'Models candidate selection over binary vector x ∈ {0, 1}^N, balancing candidate quality q_i, exact-one cardinality, invalidation penalty, and inter-patch similarity.',
    details:
      'Objective: E(x) = -sum_i(q_i * x_i) + P_card*(sum_i x_i - 1)^2 + P_inval*sum_i((1 - v_i)*x_i) + lambda*sum_{i<j}(s_ij * x_i * x_j). Because P_inval > P_card, invalid patches always have higher energy than x = 0 or any valid patch.',
  },
  {
    num: 7,
    title: 'Classical Simulated Annealing (Not Quantum Hardware)',
    summary:
      'Solves the QUBO energy minimization problem classically in TypeScript via Metropolis thermal cooling and verifies small candidate sets (N <= 15) against Exhaustive Search over all 2^N states.',
    details:
      'Important: This project does not use quantum hardware and does not claim quantum advantage. QUBO is used strictly as a quantum-inspired combinatorial formulation.',
  },
  {
    num: 8,
    title: 'LLM Integration (BYOK & Free Tiers)',
    summary:
      'Provider-independent adapter architecture supporting Groq Free Tier, OpenRouter (:free routes), Mistral Experiment Tier, and Custom OpenAI-compatible / local Ollama endpoints.',
    details:
      'Requests structured JSON candidate patches, validates schemas strictly, handles HTTP 429 rate limits and timeouts, and never fabricates missing candidates.',
  },
  {
    num: 9,
    title: 'Security & Privacy Boundaries',
    summary:
      'Server-side scrypt password hashing + HttpOnly cookies for Neon Postgres accounts, memory-only default session keys, and explicit external transmission notices.',
    details:
      'Browser Web Workers isolate Python execution from server secrets and the main UI thread, but are not equivalent to hardened OS-level container isolation (such as gVisor or Firecracker). Enterprise Mode blocks external cloud providers.',
  },
  {
    num: 10,
    title: 'QuixBugs Benchmark Dataset',
    summary:
      'Bundles all 40 Python buggy programs, reference implementations, and test suites from jkoppel/QuixBugs under the permissive MIT License.',
    details:
      'Benchmark evaluation separates test-passing rate from exact reference implementation match rate, supports Pause/Resume and exponential backoff on rate limits, and exports PDF and CSV reports.',
  },
  {
    num: 11,
    title: 'Technology Stack',
    summary:
      'React, TypeScript, Vite, Tailwind CSS, CodeMirror 6, Recharts, jsPDF, diff, Pyodide WebAssembly, Vercel Serverless Functions, and Neon Serverless Postgres.',
    details:
      'Built 100% on free and open-source tools without mandatory paid APIs.',
  },
  {
    num: 12,
    title: 'Known Limitations',
    summary:
      'Validation confidence depends on test coverage; free-tier LLM APIs enforce RPM/TPM/RPD caps; Pyodide cold-starts ~20–30s once per browser session; localStorage does not sync across devices without Neon/Supabase.',
    details:
      'Static analysis alone cannot prove semantic equivalence or catch all logic bugs when no tests are provided.',
  },
];

export const AboutPage: React.FC = () => {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({ 6: true, 7: true });

  const toggle = (num: number) =>
    setExpanded((prev) => ({ ...prev, [num]: !prev[num] }));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-5 w-5 text-blue-700" />
          <h2 className="text-lg font-bold text-zinc-900">
            About QRepair Lab
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation and Selection Techniques. Click any section below to expand technical details.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ABOUT_SECTIONS.map((sec) => {
          const isOpen = Boolean(expanded[sec.num]);
          return (
            <div
              key={sec.num}
              className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(sec.num)}
                className="flex w-full items-start justify-between gap-2 text-left"
              >
                <h3 className="text-sm font-bold text-zinc-900">
                  {sec.num}. {sec.title}
                </h3>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                )}
              </button>
              <p className="mt-2 text-xs leading-relaxed text-zinc-600">{sec.summary}</p>
              {isOpen && (
                <div className="mt-3 rounded-lg border border-stone-100 bg-[#faf9f6] p-3 text-xs leading-relaxed text-zinc-700">
                  {sec.details}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
