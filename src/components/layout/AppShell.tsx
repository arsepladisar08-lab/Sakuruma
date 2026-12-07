import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Moon,
  PieChart,
  Plus,
  ReceiptText,
  Settings,
  Sun,
  Target,
  Wallet,
} from 'lucide-react';
import { type NavTab, useApp } from '../../context/AppContext';
import { formatMonthLabel, shiftMonthKey } from '../../lib/format';
import { IS_SIMULATION_MODE } from '../../lib/gasClient';
import type { ScopeFilter } from '../../types/contract';
import { SakusamaLogo } from '../ui/SakusamaLogo';

interface AppShellProps {
  children: React.ReactNode;
}

const SCOPE_OPTIONS: Array<{ value: ScopeFilter; label: string }> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'SHARED', label: 'Bersama' },
  { value: 'PERSONAL', label: 'Pribadi' },
];

export function AppShell({ children }: AppShellProps) {
  const {
    user,
    activeTab,
    setActiveTab,
    monthKey,
    setMonthKey,
    scope,
    setScope,
    theme,
    toggleTheme,
    maskAmounts,
    toggleMaskAmounts,
    openQuickEntry,
    logout,
    toast,
  } = useApp();

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: 'dashboard', label: 'Dasbor', icon: LayoutDashboard },
    { id: 'transactions', label: 'Transaksi', icon: ReceiptText },
    { id: 'wallets', label: 'Dompet', icon: Wallet },
    { id: 'budgets', label: 'Anggaran', icon: PieChart },
    { id: 'goals', label: 'Target', icon: Target },
    { id: 'settings', label: 'Pengaturan', icon: Settings, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user?.role === 'ADMIN');

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop Sidebar (isolated strictly to md:flex per Mobile Breakpoint Guard) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-on">
            <SakusamaLogo className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight text-ink">Sakusama</div>
            <div className="text-[11px] font-medium text-muted">Keuangan Serumah</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Navigasi Utama">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line p-3 space-y-2">
          <div className="rounded-xl bg-elevated px-3 py-2.5">
            <div className="truncate text-xs font-bold text-ink">{user?.display_name}</div>
            <div className="truncate text-[11px] text-muted">
              {user?.role === 'ADMIN' ? 'Admin Serumah' : 'Anggota Serumah'}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex flex-1 min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-elevated"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Terang' : 'Soft Dark'}</span>
            </button>
            <button
              type="button"
              onClick={logout}
              aria-label="Keluar dari Sakusama"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-line bg-surface text-muted hover:bg-expense-soft hover:text-expense"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen flex-col pb-24 md:pb-10 md:pl-[240px]">
        {/* Simulation Notice Banner (automatically hidden in production when VITE_GAS_API_URL is set) */}
        {IS_SIMULATION_MODE && (
          <div className="border-b border-line bg-warning-soft px-4 py-2 text-center text-xs font-semibold text-warning">
            Mode Simulasi Lokal Aktif (VITE_GAS_API_URL belum diisi) · PIN Admin simulasi: 123456
          </div>
        )}

        {/* Topbar (Desktop & Mobile adaptive) */}
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2 md:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-on">
                <SakusamaLogo className="h-4 w-4" />
              </div>
              <span className="text-base font-extrabold text-ink">Sakusama</span>
            </div>

            {/* Month Switcher */}
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                aria-label="Bulan sebelumnya"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[116px] text-center text-xs font-bold text-ink tabular-nums sm:text-sm">
                {formatMonthLabel(monthKey)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                aria-label="Bulan berikutnya"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Scope Switcher + Privacy Mask + Theme (mobile) + Primary CTA */}
            <div className="flex items-center gap-2">
              <div
                className="hidden items-center rounded-full border border-line bg-elevated p-0.5 lg:inline-flex"
                role="tablist"
                aria-label="Filter Pos Keuangan"
              >
                {SCOPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={scope === opt.value}
                    onClick={() => setScope(opt.value)}
                    className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition ${
                      scope === opt.value
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={toggleMaskAmounts}
                aria-pressed={maskAmounts}
                aria-label={maskAmounts ? 'Tampilkan nominal Rupiah' : 'Sembunyikan nominal Rupiah'}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-elevated"
              >
                {maskAmounts ? <Eye className="h-4 w-4 text-accent" /> : <EyeOff className="h-4 w-4 text-muted" />}
                <span className="hidden sm:inline">{maskAmounts ? 'Tampilkan Rp' : 'Sembunyikan Rp'}</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Ganti mode tema"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-line bg-surface text-ink md:hidden"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
                className="hidden min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on transition hover:opacity-95 md:inline-flex"
              >
                <Plus className="h-4 w-4" />
                <span>Catat Transaksi</span>
              </button>
            </div>
          </div>

          {/* Mobile/Tablet Scope Switcher strip */}
          <div className="border-t border-line/70 px-4 py-2 lg:hidden">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-line bg-elevated p-0.5">
                {SCOPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setScope(opt.value)}
                    className={`min-h-[32px] rounded-full px-3 text-xs font-semibold transition ${
                      scope === opt.value
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={logout}
                className="text-xs font-semibold text-muted hover:text-expense md:hidden"
              >
                Keluar
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (Strictly isolated via md:hidden per Mobile Breakpoint Guard) */}
      <nav
        aria-label="Navigasi Bawah Ponsel"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-2 pb-2 pt-1.5 backdrop-blur-sm md:hidden"
      >
        <div className="grid grid-cols-5 items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'dashboard' ? 'text-accent' : 'text-muted'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Dasbor</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'transactions' ? 'text-accent' : 'text-muted'
            }`}
          >
            <ReceiptText className="h-5 w-5" />
            <span>Transaksi</span>
          </button>

          <button
            type="button"
            onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
            aria-label="Catat transaksi cepat"
            className="mx-auto -mt-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-md"
          >
            <Plus className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'budgets' ? 'text-accent' : 'text-muted'
            }`}
          >
            <PieChart className="h-5 w-5" />
            <span>Anggaran</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'wallets' ? 'goals' : 'wallets')}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'wallets' || activeTab === 'goals' || activeTab === 'settings'
                ? 'text-accent'
                : 'text-muted'
            }`}
          >
            <Wallet className="h-5 w-5" />
            <span>Dompet</span>
          </button>
        </div>
      </nav>

      {/* Global Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg md:bottom-6 ${
            toast.tone === 'error'
              ? 'border-expense/30 bg-expense-soft text-expense'
              : toast.tone === 'info'
              ? 'border-line bg-surface text-ink'
              : 'border-income/30 bg-income-soft text-income'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
