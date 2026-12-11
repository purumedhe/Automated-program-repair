import React, { useState } from 'react';
import {
  Play,
  Upload,
  Search,
  ShieldAlert,
  Copy,
  Check,
  Download,
  FileText,
  FileCode,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type {
  AppRoute,
  AppSettings,
  AuthUser,
  BugAnalysisResult,
  LLMProviderId,
  ProviderMetadata,
  RepairSession,
} from '../types';
import { SAMPLE_BUG_CASES } from '../data/sampleBugs';
import { analyzePythonBug } from '../lib/bugAnalyzer';
import { runAutomatedRepairPipeline, type PipelineProgress } from '../lib/pipeline';
import { ApiClientError } from '../lib/apiClient';
import {
  downloadMarkdownReport,
  downloadPdfReport,
  downloadPythonFile,
} from '../lib/reports';
import { CodeEditor } from '../components/CodeEditor';
import { DiffViewer } from '../components/DiffViewer';
import { StatusBadge } from '../components/StatusBadge';

interface NewRepairProps {
  settings: AppSettings;
  providers: ProviderMetadata[];
  userApiKeys: Partial<Record<LLMProviderId, string>>;
  authUser: AuthUser | null;
  initialDraft?: {
    title: string;
    sourceCode: string;
    errorMessage: string;
    testCases: string;
  };
  onSessionCompleted: (session: RepairSession) => void;
  onNavigate: (route: AppRoute) => void;
}

export const NewRepair: React.FC<NewRepairProps> = ({
  settings,
  providers,
  userApiKeys,
  authUser,
  initialDraft,
  onSessionCompleted,
  onNavigate,
}) => {
  const [title, setTitle] = useState(initialDraft?.title || SAMPLE_BUG_CASES[1].title);
  const [sourceCode, setSourceCode] = useState(
    initialDraft?.sourceCode || SAMPLE_BUG_CASES[1].sourceCode
  );
  const [errorMessage, setErrorMessage] = useState(
    initialDraft?.errorMessage ?? SAMPLE_BUG_CASES[1].errorMessage
  );
  const [testCases, setTestCases] = useState(
    initialDraft?.testCases ?? SAMPLE_BUG_CASES[1].testCases
  );
  const [selectedProvider, setSelectedProvider] = useState<LLMProviderId>(settings.provider);
  const [selectedModel, setSelectedModel] = useState<string>(settings.model);
  const [customModelMode, setCustomModelMode] = useState(false);

  const [preAnalysis, setPreAnalysis] = useState<BugAnalysisResult | null>(null);
  const [analyzingOnly, setAnalyzingOnly] = useState(false);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PipelineProgress | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [completedSession, setCompletedSession] = useState<RepairSession | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDiff, setShowDiff] = useState(true);

  const activeProviderMeta = providers.find((p) => p.id === selectedProvider);
  const effectiveModel =
    customModelMode ||
    !activeProviderMeta ||
    activeProviderMeta.models.some((m) => m.id === selectedModel)
      ? selectedModel
      : activeProviderMeta.defaultModel;

  const hasKeyAvailable =
    !activeProviderMeta?.requiresKey ||
    Boolean(activeProviderMeta?.serverKeyConfigured) ||
    Boolean(userApiKeys[selectedProvider]);

  const handleProviderChange = (provId: LLMProviderId) => {
    setSelectedProvider(provId);
    setCustomModelMode(false);
    const meta = providers.find((p) => p.id === provId);
    if (meta?.defaultModel) {
      setSelectedModel(meta.defaultModel);
    }
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_BUG_CASES.find((s) => s.id === sampleId);
    if (!sample) return;
    setTitle(sample.title);
    setSourceCode(sample.sourceCode);
    setErrorMessage(sample.errorMessage);
    setTestCases(sample.testCases);
    setPreAnalysis(null);
    setErrorBanner(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 32 * 1024) {
      setErrorBanner('Uploaded Python file exceeds the 32 KB safety size limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setSourceCode(content);
      setTitle(`File: ${file.name}`);
      setPreAnalysis(null);
      setErrorBanner(null);
    };
    reader.readAsText(file);
  };

  const handlePreAnalyze = async () => {
    if (!sourceCode.trim()) {
      setErrorBanner('Please enter Python source code before analyzing.');
      return;
    }
    setErrorBanner(null);
    setAnalyzingOnly(true);
    try {
      const result = await analyzePythonBug(sourceCode, errorMessage);
      setPreAnalysis(result);
    } finally {
      setAnalyzingOnly(false);
    }
  };

  const handleRunRepair = async () => {
    if (!sourceCode.trim()) {
      setErrorBanner('Python source code cannot be empty.');
      return;
    }
    setErrorBanner(null);
    setCompletedSession(null);
    setRunning(true);
    setProgress({
      stage: 'analyzing_bug',
      label: 'Starting Repair Pipeline',
      detail: 'Initializing Pyodide Web Worker and static analysis...',
      percent: 5,
    });

    try {
      const session = await runAutomatedRepairPipeline({
        title,
        sourceCode,
        errorMessage,
        testCases,
        provider: selectedProvider,
        model: effectiveModel,
        userApiKey: userApiKeys[selectedProvider],
        settings,
        authUser,
        onProgress: setProgress,
      });
      setPreAnalysis(session.bugAnalysis);
      setCompletedSession(session);
      onSessionCompleted(session);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(
          `${err.message}${err.retryAfterSeconds ? ` (Retry after ${err.retryAfterSeconds}s)` : ''}`
        );
      } else {
        setErrorBanner(err instanceof Error ? err.message : 'Unexpected repair pipeline error.');
      }
    } finally {
      setRunning(false);
    }
  };

  const selectedCandidate = completedSession?.candidates.find(
    (c) => c.candidateId === completedSession.finalSelectedCandidateId
  );

  const handleCopyRepaired = async () => {
    if (!selectedCandidate) return;
    await navigator.clipboard.writeText(selectedCandidate.repairedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Privacy & External Processing Disclosure */}
      <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-950">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <div>
          <span className="font-semibold">Privacy & Execution Notice:</span> When you start a repair, the submitted Python code, optional error message, and optional test cases are transmitted over HTTPS to your selected external LLM provider ({activeProviderMeta?.name || selectedProvider}) for patch generation. Do not submit proprietary secrets or credentials. Candidate Python execution runs locally in your browser inside an isolated Pyodide Web Worker with timeout termination.
        </div>
      </div>

      {/* Controls & Sample Presets */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Submit Buggy Python Program
            </h2>
            <p className="text-xs text-slate-500">
              Load a sample test case, upload a `.py` file, or paste your own Python module and test suite.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load sample bug preset"
              onChange={(e) => {
                if (e.target.value) handleLoadSample(e.target.value);
              }}
              defaultValue=""
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="" disabled>
                Load sample bug...
              </option>
              {SAMPLE_BUG_CASES.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.category}] {s.title}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              Upload .py File
              <input
                type="file"
                accept=".py,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Title & Provider Row */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Session Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Binary Search Off-by-One Fix"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Free-Tier LLM Provider
            </label>
            <select
              value={selectedProvider}
              onChange={(e) => handleProviderChange(e.target.value as LLMProviderId)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.serverKeyConfigured ? '(Server Key Ready)' : userApiKeys[p.id] ? '(Session Key Set)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Model</label>
            <select
              value={customModelMode ? '__custom__' : effectiveModel}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setCustomModelMode(true);
                } else {
                  setCustomModelMode(false);
                  setSelectedModel(e.target.value);
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              {(activeProviderMeta?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="__custom__">Custom Model ID...</option>
            </select>
            {customModelMode && (
              <input
                type="text"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                placeholder="Enter exact provider model ID"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>
        </div>

        {!hasKeyAvailable && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <span>
              No API key configured for <strong>{activeProviderMeta?.name}</strong>. Add a free-tier key in Settings or set <code className="font-mono">{activeProviderMeta?.keyEnvVar}</code> on the server.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="font-semibold text-amber-950 underline hover:no-underline"
            >
              Open Settings →
            </button>
          </div>
        )}

        {/* Code Editors */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Buggy Python Source Code
              </label>
              <span className="text-[11px] text-slate-400">Max 32 KB</span>
            </div>
            <CodeEditor
              value={sourceCode}
              onChange={setSourceCode}
              height="270px"
              ariaLabel="Buggy Python Source Code Editor"
            />
          </div>

          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Optional Error Message / Traceback
                </label>
                <span className="text-[11px] text-slate-400">Helps locate bug</span>
              </div>
              <textarea
                value={errorMessage}
                onChange={(e) => setErrorMessage(e.target.value)}
                rows={4}
                placeholder="Paste Python traceback, SyntaxError, or observed failure description..."
                className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Optional Automated Test Cases (pytest-style `def test_*` or `assert`)
                </label>
                <span className="text-[11px] text-slate-400">Executed in Pyodide Worker</span>
              </div>
              <CodeEditor
                value={testCases}
                onChange={setTestCases}
                height="152px"
                ariaLabel="Optional Python Test Cases Editor"
              />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={analyzingOnly || running}
            onClick={handlePreAnalyze}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            {analyzingOnly ? 'Analyzing AST...' : 'Run Module 1: Pre-Analyze Bug'}
          </button>

          <button
            type="button"
            disabled={running}
            onClick={handleRunRepair}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {running ? 'Running Repair Pipeline...' : 'Generate & Optimize Repairs'}
          </button>
        </div>

        {/* Progress Bar */}
        {running && progress && (
          <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/60 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-indigo-900">
              <span>{progress.label}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-indigo-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-indigo-800">{progress.detail}</p>
          </div>
        )}

        {/* Error Banner */}
        {errorBanner && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <div className="font-semibold">Repair Execution Error</div>
              <div className="mt-0.5">{errorBanner}</div>
            </div>
          </div>
        )}
      </div>

      {/* Module 1: Bug Pre-Analysis Output */}
      {preAnalysis && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Module 1 — Static Python Bug Pre-Analysis
            </h3>
            <div className="flex items-center gap-2">
              <StatusBadge variant="info">{preAnalysis.analyzerEngine}</StatusBadge>
              <StatusBadge variant={preAnalysis.syntaxValid ? 'success' : 'error'}>
                {preAnalysis.syntaxValid ? 'Syntax Valid' : 'Syntax Error Detected'}
              </StatusBadge>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-700">{preAnalysis.summary}</p>

          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="font-medium text-slate-500">Likely Location</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {preAnalysis.likelyLocation || 'Not statically pinpointed'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="font-medium text-slate-500">Functions Extracted</div>
              <div className="mt-1 font-mono text-slate-900">
                {preAnalysis.functions.length
                  ? preAnalysis.functions.map((f) => `${f.name}()`).join(', ')
                  : 'None'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="font-medium text-slate-500">Classes / Imports</div>
              <div className="mt-1 font-mono text-slate-900">
                {preAnalysis.classes.length} class(es), {preAnalysis.imports.length} import(s)
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="font-medium text-slate-500">Undefined Refs</div>
              <div className="mt-1 font-mono text-slate-900">
                {preAnalysis.undefinedNames.length ? preAnalysis.undefinedNames.join(', ') : 'None'}
              </div>
            </div>
          </div>

          {preAnalysis.syntaxErrors.length > 0 && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 font-mono text-xs text-rose-900">
              {preAnalysis.syntaxErrors.map((se, i) => (
                <div key={i}>
                  Line {se.line}, Col {se.column}: {se.message}
                  {se.codeLine ? ` — "${se.codeLine.trim()}"` : ''}
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-[11px] text-slate-500">{preAnalysis.limitationsNote}</p>
        </div>
      )}

      {/* Module 8: Final Repair Output */}
      {completedSession && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              {completedSession.finalStatus === 'REPAIR_FOUND' ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-600" />
              )}
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {completedSession.finalStatus === 'REPAIR_FOUND'
                    ? `Final Selected Repair: ${completedSession.finalSelectedCandidateId}`
                    : 'No Reliable Repair Found'}
                </h3>
                <p className="text-xs text-slate-500">
                  Generated {completedSession.generatedCount} of {completedSession.requestedCount} candidate(s) via {completedSession.provider}/{completedSession.model} in {completedSession.llmLatencyMs} ms
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCandidate && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyRepaired}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPythonFile(selectedCandidate.repairedCode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileCode className="h-3.5 w-3.5" />
                    Download .py
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => downloadPdfReport(completedSession)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Diagnostic PDF
              </button>
              <button
                type="button"
                onClick={() => downloadMarkdownReport(completedSession)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" />
                Markdown Report
              </button>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-700">
            {completedSession.finalExplanation}
          </p>

          {completedSession.remainingWarnings.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <div className="font-semibold">Warnings & Notes:</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {completedSession.remainingWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {selectedCandidate && (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Patch View
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowDiff(true)}
                    className={`rounded-md px-2.5 py-1 font-medium ${showDiff ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}
                  >
                    Code Diff
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDiff(false)}
                    className={`rounded-md px-2.5 py-1 font-medium ${!showDiff ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}
                  >
                    Repaired Code
                  </button>
                </div>
              </div>

              {showDiff ? (
                <DiffViewer
                  originalCode={completedSession.sourceCode}
                  repairedCode={selectedCandidate.repairedCode}
                  repairedLabel={`Selected (${selectedCandidate.candidateId})`}
                />
              ) : (
                <CodeEditor value={selectedCandidate.repairedCode} readOnly height="260px" />
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('candidates')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              Inspect All {completedSession.generatedCount} Candidates <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('comparison')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Compare Weighted vs QUBO Selection <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
