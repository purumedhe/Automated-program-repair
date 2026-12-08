# AI-Driven Automated Program Repair Using Large Language Models with Quantum-Inspired Validation and Selection Techniques

An end-to-end automated Python program repair platform built exclusively with free and open-source technologies. It integrates static bug analysis, provider-independent free-tier LLM patch synthesis, isolated browser-side Pyodide Web Worker validation, Weighted-Score Ranking, QUBO optimization via Classical Simulated Annealing (verified with Exhaustive Search), Explainable AI narratives, QuixBugs benchmarking, and downloadable PDF/Markdown diagnostic reports.

---

## Architecture Overview

1. **Frontend (React + TypeScript + Vite + Tailwind CSS v4):**
   - Eight integrated views: Dashboard, New Code Repair, Candidate Analysis, Algorithm Comparison, Benchmark Evaluation, Repair History, Settings & API Configuration, and About the Project.
   - CodeMirror 6 Python editor, line-by-line diff viewer, Recharts visualizations, and jsPDF + AutoTable report generation.
2. **Backend (Vercel Serverless Functions in TypeScript):**
   - `GET /api/health` — Service health check.
   - `GET /api/providers` — Reports configured free-tier providers without ever exposing API keys.
   - `POST /api/repair` — Validates inputs, applies sliding-window rate limits, calls the selected LLM adapter, validates structured JSON output, and returns up to 5 candidate patches (never fabricating missing candidates).
   - **Provider-Independent Adapter Architecture (`api/_lib/llm/`):** Supports Groq Free Tier, OpenRouter `:free` models, Mistral Experiment Tier, and Custom OpenAI-compatible endpoints (such as local Ollama/LM Studio).
3. **Browser-Side Python Execution & Validation (`public/pyodide-worker.js`):**
   - Executes inside a dedicated Web Worker using Pyodide (WebAssembly Python).
   - Main thread enforces strict execution timeouts via `worker.terminate()` to recover safely from infinite loops.
   - **4-Stage Validation Pipeline:**
     - **Stage A:** Python `compile()` syntax validation.
     - **Stage B:** Python `ast` structural & scope-aware undefined-name validation.
     - **Stage C:** AST static analysis (Pyflakes/lint checks: unused imports, mutable default arguments, bare `except:`, unreachable code, builtin shadowing, cyclomatic complexity).
     - **Stage D:** Automated test execution (`def test_*`, `unittest.TestCase`, inline `assert`s).
4. **Candidate Selection & Optimization (`src/lib/ranking.ts`, `src/lib/qubo.ts`):**
   - **Weighted-Score Ranking:** Configurable criterion weights with hard eligibility gating so invalid candidates can never outrank valid ones.
   - **QUBO + Classical Simulated Annealing:** Binary optimization over $x \in \{0, 1\}^N$:
     $$E(x) = -\sum_{i=1}^N q_i x_i + P_{\text{card}}\left(\sum_{i=1}^N x_i - 1\right)^2 + P_{\text{inval}}\sum_{i=1}^N (1 - v_i)x_i + \lambda \sum_{i<j} s_{ij} x_i x_j$$
   - Verified against **Exhaustive Search** over all $2^N$ bitstrings.
   - *Note:* No quantum hardware is used, and no quantum advantage is claimed.

---

## Free-Tier LLM Provider Setup

This application strictly avoids paid APIs (no Gemini API, no OpenAI paid API, no DeepSeek paid API).

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add at least one free-tier API key in `.env` (server-side only):
   - **Groq (Recommended Free Tier):** Get a key at https://console.groq.com/keys (`GROQ_API_KEY=...`)
   - **OpenRouter (`:free` models):** Get a key at https://openrouter.ai/keys (`OPENROUTER_API_KEY=...`)
   - **Mistral Experiment Tier:** Get a key at https://console.mistral.ai/api-keys (`MISTRAL_API_KEY=...`)
   - **Local Ollama / LM Studio:** Set `CUSTOM_LLM_BASE_URL=http://localhost:11434/v1` and `CUSTOM_LLM_MODEL=qwen2.5-coder:7b`.
3. Alternatively, users can enter a free-tier API key per browser session in **Settings & API Configuration** (stored only in `sessionStorage`, never committed or persisted in history).

---

## Local Development & Testing

```bash
# Install dependencies
npm install

# Run unit and integration tests (Vitest)
npm test

# Start local full-stack dev server (Vite + local /api/* middleware)
npm run dev

# Type-check and build production bundle
npm run build
```

---

## Vercel Deployment (GitHub-to-Vercel)

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Framework preset: **Vite** (`vercel.json` is pre-configured for SPA rewrites and `api/*.ts` serverless functions).
4. Add environment variables (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `MISTRAL_API_KEY`) in **Vercel Project Settings -> Environment Variables**.
5. Optional: Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Supabase Free Tier persistent history; otherwise `localStorage` is used automatically.

---

## Security & Privacy Notice

- API keys stored on the server are never returned in API responses or bundled into frontend assets.
- Code submitted to external LLM providers leaves your environment and is processed by the chosen provider. Never submit confidential credentials or proprietary secrets.
- Untrusted Python code is never executed on the backend; all Python evaluation occurs client-side in a Pyodide Web Worker.

---

## Benchmark Attribution

Includes all 40 Python problems, reference implementations, and test suites from **QuixBugs** (`jkoppel/QuixBugs`), licensed under the MIT License. See `THIRD_PARTY_LICENSES.md`.
