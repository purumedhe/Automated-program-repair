import React, { useRef, useState } from 'react';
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
  PlugZap,
  RotateCcw,
  Square,
  Loader2,
} from 'lucide-react';
import type {
  AppRoute,
  AppSettings,
  AuthUser,
  BugAnalysisResult,
  LLMProviderId,
  ProviderMetadata,
  ProviderTestResult,
  RepairSession,
} from '../types';
import { SAMPLE_BUG_CASES } from '../data/sampleBugs';
import { analyzePythonBug } from '../lib/bugAnalyzer';
import {
  INITIAL_PIPELINE_STEPS,
  runAutomatedRepairPipeline,
  type PipelineStepState,
} from '../lib/pipeline';
import { ApiClientError, testProviderConnection } from '../lib/apiClient';
import { isLocalLoopbackUrl, testLocalBrowserEndpoint } from '../lib/localLlmClient';
import { sharedPyodideClient } from '../lib/pyodideClient';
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
  const [selectedProvider, setSelectedProvider] = useState<LLMProviderId>(
    settings.enterpriseMode ? 'custom' : settings.provider
  );
  const [selectedModel, setSelectedModel] = useState<string>(settings.model);
  const [customModelMode, setCustomModelMode] = useState(false);
  const [candidateCount, setCandidateCount] = useState<number>(
    settings.defaultCandidateCount || 5
  );

  const [dragActive, setDragActive] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<ProviderTestResult | null>(null);

  const [preAnalysis, setPreAnalysis] = useState<BugAnalysisResult | null>(null);
  const [analyzingOnly, setAnalyzingOnly] = useState(false);

  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<PipelineStepState[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [completedSession, setCompletedSession] = useState<RepairSession | null>(null);
  const [copied, setCopied] = useState(false);

  const abortCtrlRef = useRef<AbortController | null>(null);

  const activeProviderMeta = providers.find((p) => p.id === selectedProvider);
  const effectiveModel =
    customModelMode ||
    !activeProviderMeta ||
    activeProviderMeta.models.some((m) => m.id === selectedModel)
      ? selectedModel
      : activeProviderMeta.defaultModel;

  const isLocalCustom =
    selectedProvider === 'custom' && isLocalLoopbackUrl(settings.customBaseUrl);
  const hasKeyAvailable =
    isLocalCustom ||
    !activeProviderMeta?.requiresKey ||
    Boolean(activeProviderMeta?.serverKeyConfigured) ||
    Boolean(userApiKeys[selectedProvider]);

  const handleProviderChange = (provId: LLMProviderId) => {
    setSelectedProvider(provId);
    setCustomModelMode(false);
    setConnStatus(null);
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

  const readPythonFile = (file: File) => {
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

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readPythonFile(file);
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readPythonFile(file);
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setErrorBanner(null);
    try {
      const key = userApiKeys[selectedProvider];
      const res = isLocalCustom
        ? await testLocalBrowserEndpoint(settings.customBaseUrl, key)
        : await testProviderConnection({
            provider: selectedProvider,
            userApiKey: key,
            customBaseUrl: selectedProvider === 'custom' ? settings.customBaseUrl : undefined,
          });
      setConnStatus(res);
    } finally {
      setTestingConn(false);
    }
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
    setSteps(INITIAL_PIPELINE_STEPS.map((s) => ({ ...s })));

    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;

    try {
      const session = await runAutomatedRepairPipeline({
        title,
        sourceCode,
        errorMessage,
        testCases,
        provider: selectedProvider,
        model: effectiveModel,
        candidateCount,
        userApiKey: userApiKeys[selectedProvider],
        settings,
        authUser,
        signal: ctrl.signal,
        onStepsUpdate: setSteps,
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
      abortCtrlRef.current = null;
    }
  };

  const handleCancelRepair = () => {
    abortCtrlRef.current?.abort();
    sharedPyodideClient.terminate();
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

  const connectionBadge = connStatus ? (
    <StatusBadge
      variant={
        connStatus.ok
          ? 'success'
          : connStatus.status === 'rate_limited'
            ? 'warning'
            : connStatus.status === 'not_configured'
              ? 'neutral'
              : 'error'
      }
    >
      {connStatus.status === 'connected'
        ? `Connected (${connStatus.latencyMs} ms)`
        : connStatus.status === 'invalid_key'
          ? 'Invalid API Key'
          : connStatus.status === 'rate_limited'
            ? 'Rate Limited'
            : connStatus.status === 'not_configured'
              ? 'Not Configured'
              : 'Connection Failed'}
    </StatusBadge>
  ) : (
    <StatusBadge variant={hasKeyAvailable ? 'info' : 'neutral'}>
      {isLocalCustom
        ? 'Local Browser Endpoint'
        : hasKeyAvailable
          ? 'Configured'
          : 'Not Configured'}
    </StatusBadge>
  );

  return (
    <div className="space-y-6">
      {/* Submission Card */}
      <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[#e5e2dc] pb-4 md:flex-row md:items-center">
          <div>
            <h2 className="text-base font-bold text-zinc-900">Submit Buggy Python Code</h2>
            <p className="text-xs text-zinc-500">
              Load a sample preset, drag-and-drop a `.py` file, or paste code and automated tests.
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

        {/* Title, Provider, Model, Candidate Count */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-zinc-700">Session Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Binary Search Fix"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#1e40af] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-zinc-700">LLM Provider</label>
            <select
              value={selectedProvider}
              onChange={(e) => handleProviderChange(e.target.value as LLMProviderId)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#1e40af] focus:outline-none"
            >
              {providers.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={settings.enterpriseMode && p.id !== 'custom'}
                >
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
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

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-700" htmlFor="cand-count">
              Candidates
            </label>
            <select
              id="cand-count"
              value={candidateCount}
              onChange={(e) => setCandidateCount(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-[#1e40af] focus:outline-none"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 5 ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Connection Status Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e5e2dc] bg-[#faf9f6] px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-600">Connection Status:</span>
            {connectionBadge}
            {connStatus && !connStatus.ok && (
              <span className="text-rose-700">{connStatus.message}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingConn || running}
              onClick={handleTestConnection}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <PlugZap className="h-3.5 w-3.5 text-blue-700" />
              {testingConn ? 'Testing...' : 'Test Connection'}
            </button>
            {!hasKeyAvailable && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="font-semibold text-blue-700 underline hover:no-underline"
              >
                Configure Key →
              </button>
            )}
          </div>
        </div>

        {/* Code Editors with Drag-and-Drop */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDropFile}
            className={`rounded-lg transition ${
              dragActive ? 'ring-2 ring-[#1e40af] ring-offset-2' : ''
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-700">
                Buggy Python Source Code (Drop `.py` file here)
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

        {/* Action Row */}
        <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#e5e2dc] pt-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2 text-[11px] text-zinc-500">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              {isLocalCustom
                ? `Code stays local and is sent directly from your browser to ${settings.customBaseUrl}.`
                : `Code is sent to ${activeProviderMeta?.name || selectedProvider} for patch generation (do not submit secrets).`}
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

            {running ? (
              <button
                type="button"
                onClick={handleCancelRepair}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Cancel Repair
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunRepair}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1e40af] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e3a8a]"
              >
                <Play className="h-4 w-4" />
                Generate & Optimize Repairs
              </button>
            )}
          </div>
        </div>

        {/* Real 9-Step Workflow Progress */}
        {steps.length > 0 && (running || errorBanner) && (
          <div className="mt-4 rounded-xl border border-[#e5e2dc] bg-[#faf9f6] p-4">
            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-600">
              Repair Pipeline Progress
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {steps.map((step) => (
                <div
                  key={step.stepNumber}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    step.status === 'completed'
                      ? 'border-teal-200 bg-teal-50/70 text-teal-950'
                      : step.status === 'running'
                        ? 'border-blue-300 bg-blue-50 text-blue-950'
                        : step.status === 'failed' || step.status === 'cancelled'
                          ? 'border-rose-200 bg-rose-50 text-rose-900'
                          : 'border-stone-200 bg-white text-zinc-500'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {step.status === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                    ) : step.status === 'running' ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-700" />
                    ) : step.status === 'failed' || step.status === 'cancelled' ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    ) : (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-stone-300" />
                    )}
                    <span className="truncate">{step.label}</span>
                  </div>
                  <div className="mt-1 truncate text-[11px] opacity-85" title={step.detail}>
                    {step.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error Banner with Retry Failed Generation */}
        {errorBanner && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <div className="font-semibold">Repair Execution Error</div>
                <div className="mt-0.5">{errorBanner}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunRepair}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Failed Generation
            </button>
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

      {/* Results Spotlight + All-Patch Comparison Matrix */}
      {completedSession && (
        <div className="space-y-5">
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
                    in {completedSession.totalPipelineMs ?? completedSession.llmLatencyMs} ms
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

          <PatchComparisonMatrix session={completedSession} />
        </div>
      )}
    </div>
  );
};
