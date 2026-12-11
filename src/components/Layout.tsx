import React, { useState } from 'react';
import {
  LayoutDashboard,
  Wrench,
  Layers,
  GitCompare,
  FlaskConical,
  History,
  Settings,
  Info,
  Menu,
  X,
  Terminal,
  ShieldCheck,
  LogOut,
  LogIn,
  User,
} from 'lucide-react';
import type { AppRoute, AuthUser } from '../types';

interface LayoutProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  activeSessionTitle?: string;
  storageBackend: 'localStorage' | 'supabase' | 'neon';
  authUser: AuthUser | null;
  onLogout: () => void;
  onOpenLogin: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'repair', label: 'New Code Repair', icon: Wrench },
  { id: 'candidates', label: 'Candidate Analysis', icon: Layers },
  { id: 'comparison', label: 'Algorithm Comparison', icon: GitCompare },
  { id: 'benchmark', label: 'Benchmark Evaluation', icon: FlaskConical },
  { id: 'history', label: 'Repair History', icon: History },
  { id: 'settings', label: 'Settings & API Config', icon: Settings },
  { id: 'about', label: 'About the Project', icon: Info },
];

export const Layout: React.FC<LayoutProps> = ({
  activeRoute,
  onNavigate,
  activeSessionTitle,
  storageBackend,
  authUser,
  onLogout,
  onOpenLogin,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderNav = () => (
    <nav className="flex-1 space-y-0.5 px-3 py-4" aria-label="Primary Navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeRoute === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onNavigate(item.id);
              setMobileOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
              active
                ? 'bg-blue-50/90 text-blue-900 ring-1 ring-blue-200/80'
                : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-900'
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-zinc-400'}`} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f8f7f4] text-zinc-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#e5e2dc] bg-white lg:flex">
        <div className="flex items-center gap-2.5 border-b border-[#e5e2dc] px-4 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1e40af] text-white">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-zinc-900">QRepair Lab</div>
            <div className="text-[11px] font-medium text-zinc-500">Python APR Workbench</div>
          </div>
        </div>

        {renderNav()}

        <div className="border-t border-[#e5e2dc] bg-[#faf9f6] p-4 text-xs text-zinc-500">
          <div className="flex items-center gap-1.5 font-medium text-zinc-700">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            <span>
              {storageBackend === 'neon'
                ? 'Neon Postgres Sync'
                : storageBackend === 'supabase'
                  ? 'Supabase Free Tier'
                  : 'Local Browser Storage'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            Isolated Pyodide execution & classical Simulated Annealing QUBO solver.
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e5e2dc] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1e40af] text-white">
                  <Terminal className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-zinc-900">QRepair Lab</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1.5 text-zinc-500 hover:bg-stone-100"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#e5e2dc] bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-stone-200 p-2 text-zinc-600 hover:bg-stone-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-zinc-900 sm:text-base">
                {NAV_ITEMS.find((n) => n.id === activeRoute)?.label}
              </h1>
              {activeSessionTitle && (
                <p className="truncate text-xs text-zinc-500">
                  Active session:{' '}
                  <span className="font-medium text-zinc-700">{activeSessionTitle}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {authUser ? (
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-zinc-700 sm:inline-flex">
                  <User className="h-3.5 w-3.5 text-blue-700" />
                  @{authUser.username}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-stone-50"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('repair')}
              className="rounded-lg bg-[#1e40af] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1e3a8a] sm:text-sm"
            >
              + New Repair
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
