import React, { useEffect, useState } from 'react';
import type {
  AppRoute,
  AppSettings,
  AuthUser,
  BenchmarkSummary,
  LLMProviderId,
  ProviderMetadata,
  RepairSession,
} from './types';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { NewRepair } from './pages/NewRepair';
import { CandidateAnalysis } from './pages/CandidateAnalysis';
import { AlgorithmComparison } from './pages/AlgorithmComparison';
import { BenchmarkEvaluation } from './pages/BenchmarkEvaluation';
import { RepairHistory } from './pages/RepairHistory';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage } from './pages/AboutPage';
import { fetchAuthState, fetchProviderCatalog, logoutUser } from './lib/apiClient';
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
    loadSettings().rememberKeysInSessionStorage ? loadUserApiKeys() : {}
  );
  const [authReady, setAuthReady] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [sessions, setSessions] = useState<RepairSession[]>([]);
  const [activeSession, setActiveSession] = useState<RepairSession | null>(null);
  const [storageBackend, setStorageBackend] = useState<'localStorage' | 'supabase' | 'neon'>(
    'localStorage'
  );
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

    fetchAuthState()
      .then((state) => {
        setDbConfigured(state.dbConfigured);
        setAuthUser(state.user);
        if (!state.authenticated && state.dbConfigured) {
          setShowAuthScreen(true);
        }
      })
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!authReady) return;
    loadRepairHistory(settings, authUser).then((res) => {
      setSessions(res.sessions);
      setStorageBackend(res.backend);
      setActiveSession((prev) =>
        prev && res.sessions.some((s) => s.id === prev.id) ? prev : (res.sessions[0] ?? null)
      );
    });
  }, [settings, authUser, authReady]);

  const handleSessionCompleted = (session: RepairSession) => {
    setActiveSession(session);
    setSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)].slice(0, 50));
  };

  const handleSaveSettings = (next: AppSettings) => {
    saveSettings(next);
    setSettings(next);
    if (!next.rememberKeysInSessionStorage) {
      clearUserApiKeys();
    }
  };

  const handleSaveUserApiKey = (
    provider: LLMProviderId,
    key: string,
    persistInSession: boolean
  ) => {
    setUserApiKeys((prev) => {
      const next = { ...prev };
      if (key.trim()) next[provider] = key.trim();
      else delete next[provider];
      return next;
    });
    if (persistInSession) {
      saveUserApiKey(provider, key);
    } else {
      clearUserApiKeys();
    }
  };

  const handleClearApiKeys = () => {
    clearUserApiKeys();
    setUserApiKeys({});
  };

  const handleDeleteSession = async (id: string) => {
    const remaining = await deleteRepairSession(id, settings, authUser);
    setSessions(remaining);
    if (activeSession?.id === id) {
      setActiveSession(remaining[0] ?? null);
    }
  };

  const handleClearAllHistory = async () => {
    await clearAllRepairHistory(settings, authUser);
    setSessions([]);
    setActiveSession(null);
  };

  const handleAuthenticated = (user: AuthUser) => {
    setSessions([]);
    setActiveSession(null);
    setAuthUser(user);
    setShowAuthScreen(false);
    setRoute('dashboard');
  };

  const handleLogout = async () => {
    await logoutUser();
    setAuthUser(null);
    setSessions([]);
    setActiveSession(null);
    setShowAuthScreen(true);
  };

  const sessionApiKeysCount = Object.values(userApiKeys).filter(Boolean).length;

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading QRepair Lab...
      </div>
    );
  }

  if (showAuthScreen) {
    return (
      <AuthPage
        dbConfigured={dbConfigured}
        onAuthenticated={handleAuthenticated}
        onContinueAsGuest={() => setShowAuthScreen(false)}
      />
    );
  }

  return (
    <Layout
      activeRoute={route}
      onNavigate={setRoute}
      activeSessionTitle={activeSession?.title}
      storageBackend={storageBackend}
      authUser={authUser}
      onLogout={handleLogout}
      onOpenLogin={() => setShowAuthScreen(true)}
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
          authUser={authUser}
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
          authUser={authUser}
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
          authUser={authUser}
          persistHistory={settings.persistHistory}
          onTogglePersistHistory={(next) => handleSaveSettings({ ...settings, persistHistory: next })}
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
          authUser={authUser}
          storageBackend={storageBackend}
          onSaveSettings={handleSaveSettings}
          onSaveUserApiKey={handleSaveUserApiKey}
          onClearApiKeys={handleClearApiKeys}
          onClearHistory={handleClearAllHistory}
        />
      )}

      {route === 'about' && <AboutPage />}
    </Layout>
  );
};

export default App;
