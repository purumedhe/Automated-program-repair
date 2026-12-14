import React, { useState } from 'react';
import {
  Settings,
  KeyRound,
  Check,
  ExternalLink,
  RotateCcw,
  Database,
  Shield,
  Sliders,
  Wrench,
  PlugZap,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import type {
  AppSettings,
  AuthUser,
  LLMProviderId,
  ProviderMetadata,
  ProviderTestResult,
} from '../types';
import { testProviderConnection } from '../lib/apiClient';
import { isLocalLoopbackUrl, testLocalBrowserEndpoint } from '../lib/localLlmClient';
import { clearTemporaryAppData, getDefaultSettings } from '../lib/storage';
import { normalizeWeights } from '../lib/ranking';
import { StatusBadge } from '../components/StatusBadge';

type SettingsTab = 'providers' | 'privacy' | 'optimization' | 'storage' | 'advanced';

interface SettingsPageProps {
  settings: AppSettings;
  providers: ProviderMetadata[];
  userApiKeys: Partial<Record<LLMProviderId, string>>;
  authUser: AuthUser | null;
  storageBackend: 'localStorage' | 'supabase' | 'neon';
  onSaveSettings: (next: AppSettings) => void;
  onSaveUserApiKey: (provider: LLMProviderId, key: string, persistInSession: boolean) => void;
  onClearApiKeys: () => void;
  onClearHistory: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  providers,
  userApiKeys,
  authUser,
  storageBackend,
  onSaveSettings,
  onSaveUserApiKey,
  onClearApiKeys,
  onClearHistory,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('providers');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [keyInputs, setKeyInputs] = useState<Partial<Record<LLMProviderId, string>>>(userApiKeys);
  const [savedNotice, setSavedNotice] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] = useState<LLMProviderId | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<LLMProviderId, ProviderTestResult>>>(
    {}
  );
  const [tempClearedNotice, setTempClearedNotice] = useState(false);

  const normalized = normalizeWeights(draft.scoringWeights);

  const handleSave = () => {
    setValidationError(null);
    if (draft.defaultCandidateCount < 1 || draft.defaultCandidateCount > 5) {
      setValidationError('Candidate count must be between 1 and 5.');
      return;
    }
    if (draft.workerTimeoutMs < 1000 || draft.workerTimeoutMs > 20000) {
      setValidationError('Worker timeout must be between 1,000 ms and 20,000 ms.');
      return;
    }
    if (draft.customBaseUrl.trim()) {
      try {
        const u = new URL(draft.customBaseUrl.trim());
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          setValidationError('Custom Base URL must start with http:// or https://.');
          return;
        }
      } catch {
        setValidationError('Custom Base URL is not a valid URL.');
        return;
      }
    }
    const nextDraft =
      draft.enterpriseMode && draft.provider !== 'custom'
        ? { ...draft, provider: 'custom' as const }
        : draft;
    setDraft(nextDraft);
    onSaveSettings(nextDraft);
    (['groq', 'openrouter', 'mistral', 'custom'] as LLMProviderId[]).forEach((p) => {
      onSaveUserApiKey(p, keyInputs[p] || '', nextDraft.rememberKeysInSessionStorage);
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleResetDefaults = () => {
    const def = getDefaultSettings();
    setDraft(def);
    onSaveSettings(def);
    setValidationError(null);
  };

  const handleTestConnection = async (providerId: LLMProviderId) => {
    setTestingProvider(providerId);
    try {
      const key = keyInputs[providerId]?.trim() || undefined;
      let res: ProviderTestResult;
      if (providerId === 'custom' && isLocalLoopbackUrl(draft.customBaseUrl)) {
        res = await testLocalBrowserEndpoint(draft.customBaseUrl, key);
      } else {
        res = await testProviderConnection({
          provider: providerId,
          userApiKey: key,
          customBaseUrl: providerId === 'custom' ? draft.customBaseUrl : undefined,
        });
      }
      setTestResults((prev) => ({ ...prev, [providerId]: res }));
    } finally {
      setTestingProvider(null);
    }
  };

  const TABS: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'providers', label: 'LLM Providers', icon: KeyRound },
    { id: 'privacy', label: 'Privacy & Security', icon: Shield },
    { id: 'optimization', label: 'Optimization', icon: Sliders },
    { id: 'storage', label: 'Storage', icon: Database },
    { id: 'advanced', label: 'Advanced', icon: Wrench },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-blue-700" />
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              Settings & Configuration
            </h2>
            <p className="text-xs text-zinc-500">
              Bring-Your-Own-Key LLM providers, privacy controls, QUBO/Weighted parameters, and storage.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e40af] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e3a8a]"
          >
            {savedNotice ? <Check className="h-4 w-4" /> : null}
            {savedNotice ? 'Configuration Saved' : 'Save Configuration'}
          </button>
        </div>
      </div>

      {validationError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e5e2dc] bg-white p-1.5 shadow-xs">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-blue-50 text-blue-900 ring-1 ring-blue-200'
                  : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB A: LLM Providers */}
      {activeTab === 'providers' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Bring Your Own Free-Tier or Local LLM
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Keys entered here are kept in browser memory for this active session by default and never written to repair history or server logs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setKeyInputs({});
                  onClearApiKeys();
                }}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Clear Session Keys
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {providers.map((p) => {
                const blockedByEnterprise = draft.enterpriseMode && p.id !== 'custom';
                const testRes = testResults[p.id];
                const isBrowserLocal =
                  p.id === 'custom' && isLocalLoopbackUrl(draft.customBaseUrl);

                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border p-4 ${
                      blockedByEnterprise
                        ? 'border-stone-200 bg-stone-50 opacity-65'
                        : 'border-[#e5e2dc] bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-zinc-900">{p.name}</div>
                        <div className="mt-0.5 text-[11px] text-zinc-500">{p.tierDescription}</div>
                      </div>
                      <StatusBadge
                        variant={
                          testRes?.ok
                            ? 'success'
                            : testRes && !testRes.ok
                              ? 'error'
                              : p.serverKeyConfigured
                                ? 'success'
                                : keyInputs[p.id] || isBrowserLocal
                                  ? 'info'
                                  : 'neutral'
                        }
                      >
                        {testRes
                          ? testRes.status.replace('_', ' ')
                          : p.serverKeyConfigured
                            ? 'Server Key Ready'
                            : keyInputs[p.id]
                              ? 'Session Key Set'
                              : isBrowserLocal
                                ? 'Browser Local'
                                : 'Not Configured'}
                      </StatusBadge>
                    </div>

                    <div className="mt-2 text-[11px] text-zinc-600">
                      <strong>Limits:</strong> {p.rateLimitSummary}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">{p.privacyNote}</div>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="password"
                        disabled={blockedByEnterprise}
                        value={keyInputs[p.id] || ''}
                        onChange={(e) =>
                          setKeyInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder={
                          p.id === 'custom'
                            ? 'Optional Bearer key (leave blank for local Ollama)'
                            : p.serverKeyConfigured
                              ? `Optional override (${p.keyEnvVar} active)`
                              : `Paste ${p.keyEnvVar}`
                        }
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs focus:border-[#1e40af] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={testingProvider === p.id || blockedByEnterprise}
                        onClick={() => handleTestConnection(p.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-[#faf9f6] px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-50"
                      >
                        <PlugZap className="h-3.5 w-3.5 text-blue-700" />
                        {testingProvider === p.id ? 'Testing...' : 'Test'}
                      </button>
                      <a
                        href={p.docsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-2 py-1.5 text-xs font-medium text-blue-700 hover:bg-stone-50"
                      >
                        Docs <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {testRes && (
                      <div
                        className={`mt-2 rounded px-2.5 py-1.5 text-[11px] ${
                          testRes.ok
                            ? 'bg-teal-50 text-teal-900'
                            : 'bg-rose-50 text-rose-900'
                        }`}
                      >
                        {testRes.message}
                      </div>
                    )}

                    {p.id === 'custom' && (
                      <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
                        <div>
                          <label className="block text-[11px] font-medium text-zinc-700">
                            Custom OpenAI-Compatible Base URL
                          </label>
                          <input
                            type="text"
                            value={draft.customBaseUrl}
                            onChange={(e) => setDraft({ ...draft, customBaseUrl: e.target.value })}
                            placeholder="http://localhost:11434/v1"
                            className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="rounded bg-[#faf9f6] p-2.5 text-[11px] text-zinc-600">
                          <strong>Local Ollama / LM Studio on Vercel:</strong> Requests to{' '}
                          <code className="font-mono">localhost</code> /{' '}
                          <code className="font-mono">127.0.0.1</code> run directly from your
                          browser (never through Vercel servers). Start Ollama with{' '}
                          <code className="font-mono">OLLAMA_ORIGINS="*" ollama serve</code> so
                          browser CORS permits the connection.
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB B: Privacy & Security */}
      {activeTab === 'privacy' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs space-y-4">
            <h3 className="border-b border-stone-100 pb-3 text-sm font-semibold text-zinc-900">
              Enterprise / Private Processing & Key Retention Controls
            </h3>

            <label className="flex items-start gap-3 rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-4">
              <input
                type="checkbox"
                checked={draft.enterpriseMode}
                onChange={(e) => setDraft({ ...draft, enterpriseMode: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-blue-700"
              />
              <div className="text-xs">
                <div className="font-semibold text-zinc-900">
                  Enterprise / Private Processing Mode
                </div>
                <p className="mt-0.5 text-zinc-600">
                  Blocks external public cloud LLM providers (Groq, OpenRouter, Mistral) and restricts repair generation exclusively to your configured private/local OpenAI-compatible endpoint. Note: Adding a key alone does not make public APIs private; private processing requires a self-hosted or local model endpoint.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-[#e5e2dc] p-4">
              <input
                type="checkbox"
                checked={draft.rememberKeysInSessionStorage}
                onChange={(e) =>
                  setDraft({ ...draft, rememberKeysInSessionStorage: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-blue-700"
              />
              <div className="text-xs">
                <div className="font-semibold text-zinc-900">
                  Remember API keys in browser sessionStorage across page reloads
                </div>
                <p className="mt-0.5 text-zinc-600">
                  Off by default (memory-only for maximum safety). If enabled, keys persist in{' '}
                  <code className="font-mono">sessionStorage</code> until the tab closes, which is accessible to JavaScript on this origin and is not protected against XSS or equivalent to enterprise KMS/HSM storage.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-[#e5e2dc] p-4">
              <input
                type="checkbox"
                checked={draft.persistHistory}
                onChange={(e) => setDraft({ ...draft, persistHistory: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-blue-700"
              />
              <div className="text-xs">
                <div className="font-semibold text-zinc-900">
                  Persist Repair Sessions to History
                </div>
                <p className="mt-0.5 text-zinc-600">
                  When disabled, submitted Python code and generated patches remain in memory only for the current view and are not written to Neon Postgres or localStorage.
                </p>
              </div>
            </label>

            <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setKeyInputs({});
                  onClearApiKeys();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Clear Session Keys
              </button>
              <button
                type="button"
                onClick={() => {
                  clearTemporaryAppData();
                  setTempClearedNotice(true);
                  setTimeout(() => setTempClearedNotice(false), 2500);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {tempClearedNotice ? 'Temporary Data Cleared' : 'Clear Temporary Browser Data'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-zinc-900">
              Data Transmission & Provider Privacy Matrix
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5e2dc] bg-[#faf9f6] text-zinc-600">
                    <th className="px-3 py-2">Provider</th>
                    <th className="px-3 py-2">Processing Location</th>
                    <th className="px-3 py-2">Code Transmission & Retention Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {providers.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-semibold text-zinc-900">{p.name}</td>
                      <td className="px-3 py-2">
                        {p.id === 'custom' ? 'Local Browser / Private Endpoint' : 'Remote Cloud API'}
                      </td>
                      <td className="px-3 py-2 text-zinc-600">{p.privacyNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB C: Optimization */}
      {activeTab === 'optimization' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="border-b border-stone-100 pb-3 text-sm font-semibold text-zinc-900">
              Weighted-Score Ranking & Candidate Count
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              {(
                [
                  ['syntax', 'Syntax Weight'],
                  ['ast', 'AST Weight'],
                  ['staticAnalysis', 'Static Analysis Weight'],
                  ['tests', 'Test Pass Weight'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block font-medium text-zinc-700">
                    {label} (norm: {normalized[field].toFixed(2)})
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={draft.scoringWeights[field]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        scoringWeights: {
                          ...draft.scoringWeights,
                          [field]: Number.parseFloat(e.target.value) || 0,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-zinc-700">
                Default Candidate Patches per Repair (1–5)
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={draft.defaultCandidateCount}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultCandidateCount: Math.min(
                      5,
                      Math.max(1, Number.parseInt(e.target.value, 10) || 5)
                    ),
                  })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="border-b border-stone-100 pb-3 text-sm font-semibold text-zinc-900">
              QUBO & Classical Simulated Annealing Parameters
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-zinc-700">
                  Cardinality Penalty (P_card)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={draft.quboParams.cardinalityPenalty}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quboParams: {
                        ...draft.quboParams,
                        cardinalityPenalty: Number.parseFloat(e.target.value) || 5,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700">
                  Invalid Penalty (P_inval)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={draft.quboParams.invalidPenalty}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quboParams: {
                        ...draft.quboParams,
                        invalidPenalty: Number.parseFloat(e.target.value) || 10,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700">Initial Temp (T₀)</label>
                <input
                  type="number"
                  step="0.5"
                  value={draft.quboParams.initialTemperature}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quboParams: {
                        ...draft.quboParams,
                        initialTemperature: Number.parseFloat(e.target.value) || 8,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-700">Cooling Rate (α)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.5"
                  max="0.99"
                  value={draft.quboParams.coolingRate}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quboParams: {
                        ...draft.quboParams,
                        coolingRate: Number.parseFloat(e.target.value) || 0.92,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB D: Storage */}
      {activeTab === 'storage' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="border-b border-stone-100 pb-3 text-sm font-semibold text-zinc-900">
              Active Persistence Backend
            </h3>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#faf9f6] p-4 text-xs">
              <div>
                <div className="font-semibold text-zinc-900">
                  {storageBackend === 'neon' && authUser
                    ? `Neon Serverless Postgres (Signed in as @${authUser.username})`
                    : storageBackend === 'supabase'
                      ? 'Supabase Free Tier Postgres'
                      : 'Browser LocalStorage (Guest / Local Fallback)'}
                </div>
                <p className="mt-0.5 text-zinc-600">
                  {storageBackend === 'neon'
                    ? 'Queries are authenticated via HttpOnly session cookies and scoped to your user_id.'
                    : 'Sessions stay in this browser unless you sign into a Neon-backed account or configure Supabase.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClearHistory}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
              >
                Delete All History
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-zinc-900">
              Optional Supabase Free Tier Override (Guest Mode)
            </h3>
            <p className="mt-1 text-xs text-zinc-600">
              Leave blank when using Neon Postgres or localStorage. Table:{' '}
              <code className="font-mono">
                repair_sessions (id text primary key, created_at timestamptz, title text, payload jsonb)
              </code>
              .
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Supabase Project URL
                </label>
                <input
                  type="text"
                  value={draft.supabaseUrl}
                  onChange={(e) => setDraft({ ...draft, supabaseUrl: e.target.value })}
                  placeholder="https://your-project.supabase.co"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Supabase Anon Key
                </label>
                <input
                  type="password"
                  value={draft.supabaseAnonKey}
                  onChange={(e) => setDraft({ ...draft, supabaseAnonKey: e.target.value })}
                  placeholder="eyJ..."
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB E: Advanced */}
      {activeTab === 'advanced' && (
        <div className="rounded-xl border border-[#e5e2dc] bg-white p-5 shadow-xs space-y-4">
          <h3 className="border-b border-stone-100 pb-3 text-sm font-semibold text-zinc-900">
            Advanced Execution & Endpoint Settings
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div>
              <label className="block font-medium text-zinc-700">
                Pyodide Web Worker Timeout (ms)
              </label>
              <input
                type="number"
                min={1000}
                max={20000}
                step={500}
                value={draft.workerTimeoutMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    workerTimeoutMs: Number.parseInt(e.target.value, 10) || 4000,
                  })
                }
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Workers exceeding this limit (e.g. infinite loops) are forcefully terminated via{' '}
                <code className="font-mono">worker.terminate()</code> and recreated cleanly.
              </p>
            </div>
            <div>
              <label className="block font-medium text-zinc-700">
                Default Model ID Override
              </label>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Default provider: <span className="font-mono">{draft.provider}</span>.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#e5e2dc] bg-[#faf9f6] p-4 text-xs text-zinc-700">
            <strong>Execution Isolation Boundary:</strong> Browser-side Pyodide Web Workers isolate Python execution from server credentials, host OS files, and the main UI thread, but share the browser tab security boundary and are not equivalent to hardened OS-level containers (e.g., gVisor / Firecracker) for multi-tenant untrusted workloads.
          </div>
        </div>
      )}
    </div>
  );
};
