import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppSettings,
  AuthUser,
  BenchmarkSummary,
  LLMProviderId,
  RepairSession,
} from '../types';
import {
  clearAllNeonSessions,
  deleteNeonSession,
  fetchNeonSessions,
  saveNeonSession,
} from './apiClient';
import { DEFAULT_QUBO_PARAMETERS } from './qubo';
import { DEFAULT_SCORING_WEIGHTS } from './ranking';

const HISTORY_KEY_PREFIX = 'apr_repair_history_v1';
const SETTINGS_KEY = 'apr_settings_v1';
const BENCHMARK_KEY = 'apr_benchmark_summary_v1';
const SESSION_API_KEYS_KEY = 'apr_session_api_keys_v1';

function getHistoryStorageKey(userId?: string | null): string {
  return userId ? `${HISTORY_KEY_PREFIX}_user_${userId}` : HISTORY_KEY_PREFIX;
}

export function getDefaultSettings(): AppSettings {
  return {
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    customBaseUrl: '',
    defaultCandidateCount: 5,
    scoringWeights: { ...DEFAULT_SCORING_WEIGHTS },
    quboParams: { ...DEFAULT_QUBO_PARAMETERS },
    workerTimeoutMs: 4000,
    enterpriseMode: false,
    persistHistory: true,
    rememberKeysInSessionStorage: false,
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL || '',
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
  };
}

const DEPRECATED_MODEL_MAP: Record<string, string> = {
  'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
  'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
  'qwen/qwen3-32b': 'qwen/qwen3.8-27b',
  'qwen/qwen3-coder:free': 'openrouter/free',
  'meta-llama/llama-3.3-70b-instruct:free': 'openrouter/free',
  'mistralai/devstral-2512:free': 'openrouter/free',
};

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawModel = parsed.model || defaults.model;
    const migratedModel = DEPRECATED_MODEL_MAP[rawModel] || rawModel;
    return {
      ...defaults,
      ...parsed,
      model: migratedModel,
      scoringWeights: { ...defaults.scoringWeights, ...(parsed.scoringWeights ?? {}) },
      quboParams: { ...defaults.quboParams, ...(parsed.quboParams ?? {}) },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/**
 * User-entered free-tier API keys are kept strictly in sessionStorage (cleared on tab close)
 * unless explicitly updated by the user, and are never stored in RepairSession history.
 */
export function loadUserApiKeys(): Partial<Record<LLMProviderId, string>> {
  try {
    const raw = sessionStorage.getItem(SESSION_API_KEYS_KEY);
    return raw ? (JSON.parse(raw) as Partial<Record<LLMProviderId, string>>) : {};
  } catch {
    return {};
  }
}

export function saveUserApiKey(provider: LLMProviderId, apiKey: string): void {
  const current = loadUserApiKeys();
  if (apiKey.trim()) {
    current[provider] = apiKey.trim();
  } else {
    delete current[provider];
  }
  sessionStorage.setItem(SESSION_API_KEYS_KEY, JSON.stringify(current));
}

export function clearUserApiKeys(): void {
  sessionStorage.removeItem(SESSION_API_KEYS_KEY);
}

export function clearTemporaryAppData(): void {
  sessionStorage.removeItem(SESSION_API_KEYS_KEY);
  localStorage.removeItem(BENCHMARK_KEY);
  // Clear guest/cached local histories without touching user settings
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k.startsWith(HISTORY_KEY_PREFIX)) {
      localStorage.removeItem(k);
    }
  }
}

function getSupabaseClient(settings: AppSettings): SupabaseClient | null {
  if (!settings.supabaseUrl.trim() || !settings.supabaseAnonKey.trim()) {
    return null;
  }
  try {
    return createClient(settings.supabaseUrl.trim(), settings.supabaseAnonKey.trim());
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(settings: AppSettings): boolean {
  return Boolean(settings.supabaseUrl.trim() && settings.supabaseAnonKey.trim());
}

export function loadLocalHistory(userId?: string | null): RepairSession[] {
  try {
    const raw = localStorage.getItem(getHistoryStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RepairSession[]) : [];
  } catch {
    return [];
  }
}

export async function loadRepairHistory(
  settings: AppSettings,
  authUser: AuthUser | null = null
): Promise<{
  sessions: RepairSession[];
  backend: 'localStorage' | 'supabase' | 'neon';
  syncWarning?: string;
}> {
  if (authUser) {
    try {
      const remote = await fetchNeonSessions();
      localStorage.setItem(getHistoryStorageKey(authUser.id), JSON.stringify(remote));
      return { sessions: remote, backend: 'neon' };
    } catch (err) {
      return {
        sessions: loadLocalHistory(authUser.id),
        backend: 'localStorage',
        syncWarning: `Neon fetch failed (${err instanceof Error ? err.message : 'error'}); showing cached history.`,
      };
    }
  }

  const local = loadLocalHistory(null);
  const sb = getSupabaseClient(settings);
  if (!sb) {
    return { sessions: local, backend: 'localStorage' };
  }

  try {
    const { data, error } = await sb
      .from('repair_sessions')
      .select('id, created_at, payload')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return {
        sessions: local,
        backend: 'localStorage',
        syncWarning: `Supabase query failed (${error.message}); using localStorage.`,
      };
    }

    const remoteSessions = (data ?? [])
      .map((row) => row.payload as RepairSession)
      .filter(Boolean);
    return { sessions: remoteSessions.length ? remoteSessions : local, backend: 'supabase' };
  } catch (err) {
    return {
      sessions: local,
      backend: 'localStorage',
      syncWarning: `Supabase unreachable (${err instanceof Error ? err.message : 'network error'}); using localStorage.`,
    };
  }
}

export async function saveRepairSession(
  session: RepairSession,
  settings: AppSettings,
  authUser: AuthUser | null = null
): Promise<{ backend: 'localStorage' | 'supabase' | 'neon'; warning?: string }> {
  const key = getHistoryStorageKey(authUser?.id);
  const local = loadLocalHistory(authUser?.id).filter((s) => s.id !== session.id);
  const updated = [{ ...session, storageBackend: 'localStorage' as const }, ...local].slice(0, 50);
  localStorage.setItem(key, JSON.stringify(updated));

  if (authUser) {
    try {
      await saveNeonSession({ ...session, storageBackend: 'neon' });
      return { backend: 'neon' };
    } catch (err) {
      return {
        backend: 'localStorage',
        warning: `Saved locally; Neon sync failed (${err instanceof Error ? err.message : 'error'}).`,
      };
    }
  }

  const sb = getSupabaseClient(settings);
  if (!sb) {
    return { backend: 'localStorage' };
  }

  try {
    const { error } = await sb.from('repair_sessions').upsert({
      id: session.id,
      created_at: session.createdAt,
      title: session.title,
      payload: { ...session, storageBackend: 'supabase' },
    });
    if (error) {
      return {
        backend: 'localStorage',
        warning: `Saved locally; Supabase sync failed (${error.message}).`,
      };
    }
    return { backend: 'supabase' };
  } catch {
    return {
      backend: 'localStorage',
      warning: 'Saved locally; Supabase network sync unavailable.',
    };
  }
}

export async function deleteRepairSession(
  id: string,
  settings: AppSettings,
  authUser: AuthUser | null = null
): Promise<RepairSession[]> {
  const remaining = loadLocalHistory(authUser?.id).filter((s) => s.id !== id);
  localStorage.setItem(getHistoryStorageKey(authUser?.id), JSON.stringify(remaining));

  if (authUser) {
    try {
      await deleteNeonSession(id);
    } catch {
      // Ignore remote cleanup error
    }
    return remaining;
  }

  const sb = getSupabaseClient(settings);
  if (sb) {
    try {
      await sb.from('repair_sessions').delete().eq('id', id);
    } catch {
      // Ignore remote cleanup error
    }
  }
  return remaining;
}

export async function clearAllRepairHistory(
  settings: AppSettings,
  authUser: AuthUser | null = null
): Promise<void> {
  localStorage.removeItem(getHistoryStorageKey(authUser?.id));

  if (authUser) {
    try {
      await clearAllNeonSessions();
    } catch {
      // Ignore remote cleanup error
    }
    return;
  }

  const sb = getSupabaseClient(settings);
  if (sb) {
    try {
      await sb.from('repair_sessions').delete().neq('id', '');
    } catch {
      // Ignore remote cleanup error
    }
  }
}

export function loadBenchmarkSummary(): BenchmarkSummary | null {
  try {
    const raw = localStorage.getItem(BENCHMARK_KEY);
    return raw ? (JSON.parse(raw) as BenchmarkSummary) : null;
  } catch {
    return null;
  }
}

export function saveBenchmarkSummary(summary: BenchmarkSummary): void {
  localStorage.setItem(BENCHMARK_KEY, JSON.stringify(summary));
}
