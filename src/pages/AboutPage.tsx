import React from 'react';
import { Cpu, Shield, Scale, BookOpen } from 'lucide-react';

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">
            AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation and Selection Techniques
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          This platform is an end-to-end automated Python program repair system built exclusively on free and open-source technologies. It combines static bug localization, provider-independent free-tier LLM patch synthesis, isolated browser-side Python execution in WebAssembly (Pyodide Web Workers), and two comparative candidate selection methodologies: Conventional Weighted-Score Ranking and Quadratic Unconstrained Binary Optimization (QUBO) solved via Classical Simulated Annealing.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              QUBO Mathematical Formulation (Quantum-Inspired, Classical Solver)
            </h3>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Candidate selection over <em>N</em> generated patches is modeled as minimizing a binary energy objective over <code>x ∈ &#123;0, 1&#125;^N</code>:
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-800">
{`E(x) = -sum_i (q_i * x_i)
       + P_card * (sum_i x_i - 1)^2
       + P_inval * sum_i ((1 - v_i) * x_i)
       + lambda * sum_{i < j} (s_ij * x_i * x_j)`}
          </pre>
          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-slate-600">
            <li>
              <strong>q_i in [0, 1]:</strong> candidate quality from test pass rate, AST integrity, static analysis score, and patch minimality.
            </li>
            <li>
              <strong>v_i in {'{0, 1}'}:</strong> hard validation eligibility gate (must pass Syntax, AST, and all tests).
            </li>
            <li>
              <strong>P_inval &gt; P_card:</strong> mathematically guarantees invalid patches cannot achieve lower energy than the zero vector or any valid patch.
            </li>
            <li>
              <strong>Important:</strong> Solved locally with Classical Simulated Annealing and verified with Exhaustive Search (2^N states). No quantum hardware or quantum advantage is claimed.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Security, Isolation & Privacy Boundaries
            </h3>
          </div>
          <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs text-slate-600">
            <li>
              <strong>No Backend Execution of Untrusted Code:</strong> Submitted Python code is never executed on the Node.js/Vercel backend. All Python compilation, AST inspection, and test execution run inside a browser Pyodide Web Worker.
            </li>
            <li>
              <strong>Worker Timeout Isolation:</strong> If candidate code enters an infinite loop, the main thread terminates the Web Worker after the configured timeout and spawns a clean worker.
            </li>
            <li>
              <strong>Browser Sandbox Limitations:</strong> Browser-side WebAssembly isolates code from server credentials and host OS files, though it shares the browser tab origin and cannot replace an OS-level container for arbitrary untrusted workloads.
            </li>
            <li>
              <strong>External LLM Transmission:</strong> Code sent to Groq, OpenRouter, or Mistral APIs leaves your device under those providers&apos; terms; never submit secrets.
            </li>
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-slate-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            Open-Source Technology Stack & Benchmark Attribution
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-4 text-xs text-slate-600 md:grid-cols-3">
          <div>
            <div className="font-semibold text-slate-800">Frontend & Visualization</div>
            <p className="mt-1">React, TypeScript, Vite, Tailwind CSS, CodeMirror 6, Recharts, diff, jsPDF + AutoTable.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-800">Serverless API & LLM Adapters</div>
            <p className="mt-1">Vercel Serverless Functions (TypeScript), Groq Free Tier, OpenRouter (:free), Mistral Experiment, Custom OpenAI-Compatible.</p>
          </div>
          <div>
            <div className="font-semibold text-slate-800">Benchmark & License</div>
            <p className="mt-1">
              QuixBugs Python benchmark suite (<code className="font-mono">jkoppel/QuixBugs</code>), Copyright 2017–2019 James Koppel, used under the permissive MIT License.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
