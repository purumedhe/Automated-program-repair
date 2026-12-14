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
  PanelLeftClose,
  PanelLeftOpen,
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

interface NavGroup {
  heading: string;
  items: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'WORKSPACE',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'repair', label: 'New Code Repair', icon: Wrench },
      { id: 'candidates', label: 'Candidate Analysis', icon: Layers },
      { id: 'history', label: 'Repair History', icon: History },
    ],
  },
  {
    heading: 'ANALYSIS',
    items: [
      { id: 'comparison', label: 'Algorithm Comparison', icon: GitCompare },
      { id: 'benchmark', label: 'Benchmark Evaluation', icon: FlaskConical },
    ],
  },
  {
    heading: 'CONFIGURATION',
    items: [
      { id: 'settings', label: 'Settings & API Config', icon: Settings },
      { id: 'about', label: 'About the Project', icon: Info },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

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
  const [collapsed, setCollapsed] = useState(false);

  const renderNav = (isCollapsed: boolean) => (
    <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4" aria-label="Primary Navigation">
      {NAV_GROUPS.map((group) => (
        <div key={group.heading}>
          {!isCollapsed && (
            <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-zinc-400">
              {group.heading}
            </div>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isCollapsed ? item.label : undefined}
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                    isCollapsed ? 'justify-center' : ''
                  } ${
                    active
                      ? 'bg-blue-50/90 text-blue-900 ring-1 ring-blue-200/80'
                      : 'text-zinc-600 hover:bg-stone-100 hover:text-zinc-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-zinc-400'}`}
                  />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f8f7f4] text-zinc-900">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#e5e2dc] bg-white transition-all duration-200 lg:flex ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div
          className={`flex border-b border-[#e5e2dc] ${
            collapsed
              ? 'flex-col items-center justify-center gap-2 px-2 py-3'
              : 'items-center justify-between px-3.5 py-3.5'
          }`}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1e40af] text-white">
              <Terminal className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-sm font-bold tracking-tight text-zinc-900">
                  QRepair Lab
                </div>
                <div className="truncate text-[11px] font-medium text-zinc-500">
                  Python APR Workbench
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="shrink-0 rounded-md p-1.5 text-zinc-500 hover:bg-stone-100 hover:text-zinc-800"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderNav(collapsed)}

        {!collapsed && (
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
              Pyodide Web Worker isolation & classical Simulated Annealing QUBO solver.
            </p>
          </div>
        )}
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
            {renderNav(false)}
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
                {ALL_NAV_ITEMS.find((n) => n.id === activeRoute)?.label}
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
                  <User className="h-3.5 w-3.5 text-blue-700" />@{authUser.username}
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
