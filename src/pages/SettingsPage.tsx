import React, { useState } from 'react';
import { Settings, KeyRound, Check, ExternalLink, RotateCcw, Database } from 'lucide-react';
import type { AppSettings, LLMProviderId, ProviderMetadata } from '../types';
import { getDefaultSettings } from '../lib/storage';
import { normalizeWeights } from '../lib/ranking';
import { StatusBadge } from '../components/StatusBadge';

interface SettingsPageProps {
  settings: AppSettings;
  providers: ProviderMetadata[];
  userApiKeys: Partial<Record<LLMProviderId, string>>;
  onSaveSettings: (next: AppSettings) => void;
  onSaveUserApiKey: (provider: LLMProviderId, key: string) => void;
  onClearApiKeys: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  providers,
  userApiKeys,
  onSaveSettings,
  onSaveUserApiKey,
  onClearApiKeys,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [keyInputs, setKeyInputs] = useState<Partial<Record<LLMProviderId, string>>>(userApiKeys);
  const [savedNotice, setSavedNotice] = useState(false);

  const normalized = normalizeWeights(draft.scoringWeights);

  const handleSave = () => {
    onSaveSettings(draft);
    (['groq', 'openrouter', 'mistral', 'custom'] as LLMProviderId[]).forEach((p) => {
      onSaveUserApiKey(p, keyInputs[p] || '');
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleResetDefaults = () => {
    const def = getDefaultSettings();
    setDraft(def);
    onSaveSettings(def);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Settings & Free-Tier API Configuration
            </h2>
            <p className="text-xs text-slate-500">
              Configure LLM providers, Weighted-Score weights, QUBO Simulated Annealing parameters, and optional Supabase persistence.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {savedNotice ? <Check className="h-4 w-4" /> : null}
            {savedNotice ? 'Settings Saved' : 'Save Configuration'}
          </button>
        </div>
      </div>

      {/* LLM Provider Keys */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Free-Tier LLM Providers (No Paid APIs)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setKeyInputs({});
              onClearApiKeys();
            }}
            className="text-xs font-medium text-rose-600 hover:underline"
          >
            Clear Session Keys
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-600">
          Server environment variables (<code className="font-mono">.env</code> / Vercel Env Vars) are checked first. If you do not configure server keys, you can paste a personal free-tier key below — it is kept only in browser <code className="font-mono">sessionStorage</code> for this tab, transmitted only over POST to <code className="font-mono">/api/repair</code>, and never persisted to history or logs. Free tiers have rate limits (no unlimited free quota is claimed).
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{p.tierDescription}</div>
                </div>
                <StatusBadge
                  variant={
                    p.serverKeyConfigured
                      ? 'success'
                      : keyInputs[p.id]
                        ? 'info'
                        : 'neutral'
                  }
                >
                  {p.serverKeyConfigured
                    ? 'Server Env Ready'
                    : keyInputs[p.id]
                      ? 'Session Key Set'
                      : 'Not Configured'}
                </StatusBadge>
              </div>

              <div className="mt-2 text-[11px] text-slate-600">
                <strong>Limits:</strong> {p.rateLimitSummary}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{p.privacyNote}</div>

              <div className="mt-3 flex items-center gap-2">
                <input
                  type="password"
                  value={keyInputs[p.id] || ''}
                  onChange={(e) =>
                    setKeyInputs((prev) => ({ ...prev, [p.id]: e.target.value }))
                  }
                  placeholder={
                    p.serverKeyConfigured
                      ? `Optional override (${p.keyEnvVar} set on server)`
                      : `Paste ${p.keyEnvVar} for this session`
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
                <a
                  href={p.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:bg-slate-50"
                >
                  Key <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {p.id === 'custom' && (
                <div className="mt-2">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Custom OpenAI-Compatible Base URL
                  </label>
                  <input
                    type="text"
                    value={draft.customBaseUrl}
                    onChange={(e) => setDraft({ ...draft, customBaseUrl: e.target.value })}
                    placeholder="http://localhost:11434/v1"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Scoring & QUBO Config */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900">
            Module 4 — Weighted-Score Ranking Formula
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
                <label className="block font-medium text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            ))}
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700">
              Pyodide Worker Execution Timeout (ms)
            </label>
            <input
              type="number"
              min={1000}
              max={15000}
              step={500}
              value={draft.workerTimeoutMs}
              onChange={(e) =>
                setDraft({ ...draft, workerTimeoutMs: Number.parseInt(e.target.value, 10) || 4000 })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900">
            Module 5 — QUBO & Simulated Annealing Parameters
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700">Cardinality Penalty (P_card)</label>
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Invalid Penalty (P_inval)</label>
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Initial Temp (T₀)</label>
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Cooling Rate (α)</label>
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Optional Supabase Free Tier */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Database className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Optional Cloud Persistence: Supabase Free Tier
          </h3>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          Leave blank to use browser <code className="font-mono">localStorage</code> (default). If you want persistent cloud repair history on Supabase Free Tier, provide your Project URL and Anon Key, and create table <code className="font-mono">repair_sessions (id text primary key, created_at timestamptz, title text, payload jsonb)</code>.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Supabase Project URL</label>
            <input
              type="text"
              value={draft.supabaseUrl}
              onChange={(e) => setDraft({ ...draft, supabaseUrl: e.target.value })}
              placeholder="https://your-project.supabase.co"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Supabase Anon Key</label>
            <input
              type="password"
              value={draft.supabaseAnonKey}
              onChange={(e) => setDraft({ ...draft, supabaseAnonKey: e.target.value })}
              placeholder="eyJ..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
