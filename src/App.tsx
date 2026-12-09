import React, { useEffect, useState } from 'react';
import type {
  AppRoute,
  AppSettings,
  BenchmarkSummary,
  LLMProviderId,
  ProviderMetadata,
  RepairSession,
} from './types';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { NewRepair } from './pages/NewRepair';
import { CandidateAnalysis } from './pages/CandidateAnalysis';
import { AlgorithmComparison } from './pages/AlgorithmComparison';
import { BenchmarkEvaluation } from './pages/BenchmarkEvaluation';
import { RepairHistory } from './pages/RepairHistory';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage } from './pages/AboutPage';
import { fetchProviderCatalog } from './lib/apiClient';
import {
  clearAllRepairHistory,
  clearUserApiKeys,
  deleteRepairSession,
  loadBenchmarkSummary,
  loadRepairHistory,
  loadSettings,
  loadUserApiKeys,
  saveSettings,
  saveUserApiKey,
} from './lib/storage';

const FALLBACK_PROVIDERS: ProviderMetadata[] = [
  {
    id: 'groq',
    name: 'Groq Free Tier',
    tierDescription: 'Free API tier (no credit card required). Ultra-fast open-weight inference.',
    rateLimitSummary: '~30 RPM, ~1,000 RPD.',
    requiresKey: true,
    keyEnvVar: 'GROQ_API_KEY',
    docsUrl: 'https://console.groq.com/keys',
    defaultModel: 'openai/gpt-oss-120b',
    serverKeyConfigured: false,
    privacyNote: 'Submitted code is sent to Groq Cloud API servers.',
    models: [
      {
        id: 'openai/gpt-oss-120b',
        label: 'GPT-OSS 120B (Recommended)',
        contextWindow: 131072,
        notes: 'Flagship open-weight model for Python repair.',
      },
      {
        id: 'openai/gpt-oss-20b',
        label: 'GPT-OSS 20B (Fast)',
        contextWindow: 131072,
        notes: 'Low-latency open-weight model.',
      },
      {
        id: 'qwen/qwen3.8-27b',
        label: 'Qwen 3.8 27B',
        contextWindow: 131072,
        notes: 'Strong reasoning & coding.',
      },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free models)',
    tierDescription: 'Free API tier for :free routes.',
    rateLimitSummary: '20 RPM, 50 RPD.',
    requiresKey: true,
    keyEnvVar: 'OPENROUTER_API_KEY',
    docsUrl: 'https://openrouter.ai/keys',
    defaultModel: 'openrouter/free',
    serverKeyConfigured: false,
    privacyNote: 'Submitted code is routed via OpenRouter.',
    models: [
      {
        id: 'openrouter/free',
        label: 'OpenRouter Free Auto-Router (Recommended)',
        contextWindow: 128000,
        notes: 'Automatically routes to an active free model.',
      },
      {
        id: 'recursive/flint-v1.0:free',
        label: 'Recursive Flint v1.0 (:free)',
        contextWindow: 128000,
        notes: 'Coding-specialized free model.',
      },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral La Plateforme (Experiment Tier)',
    tierDescription: 'Free Experiment tier.',
    rateLimitSummary: 'Rate-limited Experiment plan.',
    requiresKey: true,
    keyEnvVar: 'MISTRAL_API_KEY',
    docsUrl: 'https://console.mistral.ai/api-keys',
    defaultModel: 'codestral-latest',
    serverKeyConfigured: false,
    privacyNote: 'Submitted code is sent to Mistral AI servers.',
    models: [
      {
        id: 'codestral-latest',
        label: 'Codestral Latest',
        contextWindow: 256000,
        notes: 'Code-specialized model.',
      },
      {
        id: 'mistral-small-latest',
        label: 'Mistral Small Latest',
        contextWindow: 128000,
        notes: 'Lightweight model.',
      },
    ],
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible (Local / Self-Hosted)',
    tierDescription: 'Local Ollama or LM Studio.',
    rateLimitSummary: 'Local hardware dependent.',
    requiresKey: false,
    keyEnvVar: 'CUSTOM_LLM_API_KEY',
    docsUrl: 'https://ollama.com/',
    defaultModel: 'qwen2.5-coder:7b',
    serverKeyConfigured: false,
    privacyNote: 'Local endpoints keep code on your machine.',
    models: [
      {
        id: 'qwen2.5-coder:7b',
        label: 'qwen2.5-coder:7b (Ollama)',
        contextWindow: 32768,
        notes: 'Local model.',
      },
    ],
  },
];

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [providers, setProviders] = useState<ProviderMetadata[]>(FALLBACK_PROVIDERS);
  const [userApiKeys, setUserApiKeys] = useState<Partial<Record<LLMProviderId, string>>>(() =>
    loadUserApiKeys()
  );
  const [sessions, setSessions] = useState<RepairSession[]>([]);
  const [activeSession, setActiveSession] = useState<RepairSession | null>(null);
  const [storageBackend, setStorageBackend] = useState<'localStorage' | 'supabase'>('localStorage');
  const [benchmarkSummary, setBenchmarkSummary] = useState<BenchmarkSummary | null>(() =>
    loadBenchmarkSummary()
  );
  const [repairDraft, setRepairDraft] = useState<
    | {
        title: string;
        sourceCode: string;
        errorMessage: string;
        testCases: string;
      }
    | undefined
  >(undefined);

  useEffect(() => {
    fetchProviderCatalog()
      .then((list) => setProviders(list))
      .catch(() => {
        // Keep fallback metadata if backend is unreachable
      });
  }, []);

  useEffect(() => {
    loadRepairHistory(settings).then((res) => {
      setSessions(res.sessions);
      setStorageBackend(res.backend);
      if (res.sessions.length > 0 && !activeSession) {
        setActiveSession(res.sessions[0]);
      }
    });
  }, [settings]);

  const handleSessionCompleted = (session: RepairSession) => {
    setActiveSession(session);
    setSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)].slice(0, 50));
  };

  const handleSaveSettings = (next: AppSettings) => {
    saveSettings(next);
    setSettings(next);
  };

  const handleSaveUserApiKey = (provider: LLMProviderId, key: string) => {
    saveUserApiKey(provider, key);
    setUserApiKeys(loadUserApiKeys());
  };

  const handleClearApiKeys = () => {
    clearUserApiKeys();
    setUserApiKeys({});
  };

  const handleDeleteSession = async (id: string) => {
    const remaining = await deleteRepairSession(id, settings);
    setSessions(remaining);
    if (activeSession?.id === id) {
      setActiveSession(remaining[0] ?? null);
    }
  };

  const handleClearAllHistory = async () => {
    await clearAllRepairHistory(settings);
    setSessions([]);
    setActiveSession(null);
  };

  const sessionApiKeysCount = Object.values(userApiKeys).filter(Boolean).length;

  return (
    <Layout
      activeRoute={route}
      onNavigate={setRoute}
      activeSessionTitle={activeSession?.title}
      storageBackend={storageBackend}
    >
      {route === 'dashboard' && (
        <Dashboard
          sessions={sessions}
          benchmarkSummary={benchmarkSummary}
          providers={providers}
          sessionApiKeysCount={sessionApiKeysCount}
          onNavigate={setRoute}
          onSelectSession={(s) => setActiveSession(s)}
        />
      )}

      {route === 'repair' && (
        <NewRepair
          key={repairDraft ? repairDraft.title : 'default-repair'}
          settings={settings}
          providers={providers}
          userApiKeys={userApiKeys}
          initialDraft={repairDraft}
          onSessionCompleted={handleSessionCompleted}
          onNavigate={setRoute}
        />
      )}

      {route === 'candidates' && (
        <CandidateAnalysis session={activeSession} onNavigate={setRoute} />
      )}

      {route === 'comparison' && (
        <AlgorithmComparison session={activeSession} onNavigate={setRoute} />
      )}

      {route === 'benchmark' && (
        <BenchmarkEvaluation
          settings={settings}
          providers={providers}
          userApiKeys={userApiKeys}
          benchmarkSummary={benchmarkSummary}
          onSummaryUpdated={setBenchmarkSummary}
          onLoadIntoRepair={(draft) => setRepairDraft(draft)}
          onNavigate={setRoute}
        />
      )}

      {route === 'history' && (
        <RepairHistory
          sessions={sessions}
          storageBackend={storageBackend}
          onOpenSession={(s) => setActiveSession(s)}
          onDeleteSession={handleDeleteSession}
          onClearAll={handleClearAllHistory}
          onNavigate={setRoute}
        />
      )}

      {route === 'settings' && (
        <SettingsPage
          settings={settings}
          providers={providers}
          userApiKeys={userApiKeys}
          onSaveSettings={handleSaveSettings}
          onSaveUserApiKey={handleSaveUserApiKey}
          onClearApiKeys={handleClearApiKeys}
        />
      )}

      {route === 'about' && <AboutPage />}
    </Layout>
  );
};

export default App;
