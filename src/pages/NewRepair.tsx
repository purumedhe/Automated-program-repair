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
  Scale,
  Cpu,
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
import { PatchComparisonMatrix } from '../components/PatchComparisonMatrix';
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
      {/* Submission Card */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[#e5e2dc] pb-4 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-bold text-zinc-900">Submit Buggy Python Code</h2>
            <p className="text-xs text-zinc-500">
              Choose a preset bug or upload a `.py` file, then generate 5 validated repair patches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load sample bug preset"
              onChange={(e) => {
                if (e.target.value) handleLoadSample(e.target.value);
              }}
              defaultValue=""
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 focus:border-[#1e40af] focus:outline-none"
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

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-[#faf9f6] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-100">
              <Upload className="h-3.5 w-3.5" />
              Upload .py
              <input type="file" accept=".py,.txt" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        {/* Title & Provider Row */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700">Session Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Binary Search Fix"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#1e40af] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700">
              Free-Tier LLM Provider
            </label>
            <select
              value={selectedProvider}
              onChange={(e) => handleProviderChange(e.target.value as LLMProviderId)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#1e40af] focus:outline-none"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}{' '}
                  {p.serverKeyConfigured
                    ? '(Server Ready)'
                    : userApiKeys[p.id]
                      ? '(Session Key)'
                      : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700">Model</label>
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
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#1e40af] focus:outline-none"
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
                className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs focus:border-[#1e40af] focus:outline-none"
              />
            )}
          </div>
        </div>

        {!hasKeyAvailable && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <span>
              No API key configured for <strong>{activeProviderMeta?.name}</strong>. Add a
              free-tier key in Settings or set{' '}
              <code className="font-mono">{activeProviderMeta?.keyEnvVar}</code> on the server.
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
              <label className="text-xs font-semibold text-zinc-700">
                Buggy Python Source Code
              </label>
              <span className="text-[11px] text-zinc-400">Max 32 KB</span>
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
                <label className="text-xs font-semibold text-zinc-700">
                  Error Message / Traceback (Optional)
                </label>
              </div>
              <textarea
                value={errorMessage}
                onChange={(e) => setErrorMessage(e.target.value)}
                rows={4}
                placeholder="Paste Python traceback, SyntaxError, or bug description..."
                className="w-full rounded-lg border border-stone-200 p-2.5 font-mono text-xs focus:border-[#1e40af] focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-700">
                  Automated Test Cases (Optional, Pyodide Worker)
                </label>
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

        {/* Footer Actions + Concise Privacy Note */}
        <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#e5e2dc] pt-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2 text-[11px] text-zinc-500">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              Code is sent to <strong>{activeProviderMeta?.name || selectedProvider}</strong> for
              patch generation (avoid secrets). Tests run locally in an isolated Pyodide Web Worker.
            </span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={analyzingOnly || running}
              onClick={handlePreAnalyze}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              {analyzingOnly ? 'Analyzing...' : 'Pre-Analyze Bug'}
            </button>

            <button
              type="button"
              disabled={running}
              onClick={handleRunRepair}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e40af] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e3a8a] disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {running ? 'Running Pipeline...' : 'Generate & Optimize Repairs'}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {running && progress && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/70 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-950">
              <span>{progress.label}</span>
              <span className="tabular-nums">{progress.percent}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full rounded-full bg-[#1e40af] transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-blue-900">{progress.detail}</p>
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

      {/* Module 1: Static Bug Pre-Analysis */}
      {preAnalysis && (
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e2dc] pb-3">
            <h3 className="text-sm font-semibold text-zinc-900">
              Module 1 — Static Bug Pre-Analysis
            </h3>
            <div className="flex items-center gap-2">
              <StatusBadge variant="info">{preAnalysis.analyzerEngine}</StatusBadge>
              <StatusBadge variant={preAnalysis.syntaxValid ? 'success' : 'error'}>
                {preAnalysis.syntaxValid ? 'Syntax Valid' : 'Syntax Error Detected'}
              </StatusBadge>
            </div>
          </div>

          <p className="mt-3 text-sm text-zinc-700">{preAnalysis.summary}</p>

          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-[#faf9f6] p-3">
              <div className="font-medium text-zinc-500">Likely Location</div>
              <div className="mt-1 font-mono font-semibold text-zinc-900">
                {preAnalysis.likelyLocation || 'Not statically pinpointed'}
              </div>
            </div>
            <div className="rounded-lg bg-[#faf9f6] p-3">
              <div className="font-medium text-zinc-500">Functions Extracted</div>
              <div className="mt-1 font-mono text-zinc-900">
                {preAnalysis.functions.length
                  ? preAnalysis.functions.map((f) => `${f.name}()`).join(', ')
                  : 'None'}
              </div>
            </div>
            <div className="rounded-lg bg-[#faf9f6] p-3">
              <div className="font-medium text-zinc-500">Classes / Imports</div>
              <div className="mt-1 font-mono text-zinc-900">
                {preAnalysis.classes.length} class(es), {preAnalysis.imports.length} import(s)
              </div>
            </div>
            <div className="rounded-lg bg-[#faf9f6] p-3">
              <div className="font-medium text-zinc-500">Undefined Refs</div>
              <div className="mt-1 font-mono text-zinc-900">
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

          <p className="mt-3 text-[11px] text-zinc-500">{preAnalysis.limitationsNote}</p>
        </div>
      )}

      {/* Visual Results Spotlight + All-Patch Comparison Matrix */}
      {completedSession && (
        <div className="space-y-5">
          {/* Winning Patch & Justification Card */}
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-6 shadow-xs">
            <div className="flex flex-col justify-between gap-4 border-b border-[#e5e2dc] pb-4 md:flex-row md:items-center">
              <div className="flex items-start gap-3">
                {completedSession.finalStatus === 'REPAIR_FOUND' ? (
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-teal-700" />
                ) : (
                  <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
                )}
                <div>
                  <h3 className="text-base font-bold text-zinc-900">
                    {completedSession.finalStatus === 'REPAIR_FOUND'
                      ? `Final Selected Patch: ${completedSession.finalSelectedCandidateId}`
                      : 'No Reliable Repair Found'}
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {completedSession.generatedCount} of {completedSession.requestedCount}{' '}
                    candidates generated via {completedSession.provider}/{completedSession.model}{' '}
                    in {completedSession.llmLatencyMs} ms
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedCandidate && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyRepaired}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-teal-700" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? 'Copied' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPythonFile(selectedCandidate.repairedCode)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                    >
                      <FileCode className="h-3.5 w-3.5" />
                      Download .py
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => downloadPdfReport(completedSession)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Diagnostic PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadMarkdownReport(completedSession)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Markdown
                </button>
              </div>
            </div>

            {/* Selection Justification + Algorithm Agreement Strip */}
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4 text-xs text-zinc-800 lg:col-span-2">
                <div className="font-semibold text-teal-900">
                  Selection Justification & Outcome
                </div>
                <p className="mt-1 leading-relaxed">{completedSession.finalExplanation}</p>
              </div>

              <div className="flex flex-col justify-between rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-zinc-600">
                      <Scale className="h-3.5 w-3.5 text-blue-700" /> Weighted Ranking:
                    </span>
                    <span className="font-mono font-bold text-zinc-900">
                      {completedSession.comparison.weightedSelectedId || 'None'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-zinc-600">
                      <Cpu className="h-3.5 w-3.5 text-teal-700" /> QUBO-SA:
                    </span>
                    <span className="font-mono font-bold text-zinc-900">
                      {completedSession.comparison.quboSelectedId || 'None'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('comparison')}
                  className="mt-3 inline-flex items-center justify-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 hover:bg-stone-50"
                >
                  Open QUBO & Annealing Charts <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            {completedSession.remainingWarnings.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <span className="font-semibold">Notes:</span>{' '}
                {completedSession.remainingWarnings.join(' • ')}
              </div>
            )}
          </div>

          {/* All 5 Patches Side-by-Side Comparison + Diff + Justification */}
          <PatchComparisonMatrix session={completedSession} />
        </div>
      )}
    </div>
  );
};
