import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  ReceiptText,
  Settings,
  Target,
  Wallet,
} from 'lucide-react';
import { type NavTab, useApp } from '../../context/AppContext';
import { formatMonthLabel, shiftMonthKey } from '../../lib/format';
import { IS_SIMULATION_MODE } from '../../lib/gasClient';
import type { ScopeFilter } from '../../types/contract';
import { SakurumaLogo } from '../ui/SakurumaLogo';
import { ThemeToggleButton } from '../ui/ThemeToggleButton';
import { OfflineIndicator, PWAInstallButton } from '../pwa/PwaControls';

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
    sidebarCollapsed,
    toggleSidebar,
    maskAmounts,
    toggleMaskAmounts,
    openQuickEntry,
    logout,
    toast,
  } = useApp();

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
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
      {/* Desktop Sidebar: Default Minimized Icon Rail (72px) -> Expands smoothly to 240px (Ctrl+B or '[') */}
      <aside
        aria-label="Navigasi Utama"
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-200 ease-out md:flex ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[240px]'
        }`}
      >
        <div
          className={`flex items-center border-b border-line py-4 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-on shadow-sm">
              <SakurumaLogo className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate text-base font-extrabold tracking-tight text-ink">Sakuruma</div>
                <div className="truncate text-[11px] font-medium text-muted">Keuangan Serumah</div>
              </div>
            )}
          </div>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Kecilkan sidebar (Ctrl+B atau [)"
              title="Kecilkan sidebar (Ctrl+B atau [)"
              className="tactile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Expand Trigger when minimized */}
        {sidebarCollapsed && (
          <div className="flex justify-center border-b border-line/60 py-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Perluas sidebar (Ctrl+B atau [)"
              title="Perluas sidebar (Ctrl+B atau [)"
              className="tactile group relative flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-elevated hover:text-ink"
            >
              <PanelLeftOpen className="h-4 w-4" />
              <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                Perluas Sidebar <kbd className="ml-1 rounded bg-elevated px-1 py-0.5 text-[10px]">Ctrl+B</kbd>
              </span>
            </button>
          </div>
        )}

        <nav className="flex-1 space-y-1.5 px-2.5 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-label={item.label}
                className={`tactile group relative flex w-full min-h-[42px] items-center rounded-xl text-sm font-semibold transition ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                } ${
                  isActive
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:bg-elevated hover:text-ink'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-accent transition-all duration-200"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                    isActive ? 'scale-105' : 'group-hover:scale-110'
                  }`}
                  aria-hidden="true"
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {sidebarCollapsed && (
                  <span className="pointer-events-none absolute left-full ml-3 z-40 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-line p-2.5 space-y-2">
          {!sidebarCollapsed && (
            <div className="rounded-xl bg-elevated px-3 py-2.5">
              <div className="truncate text-xs font-bold text-ink">{user?.display_name}</div>
              <div className="truncate text-[11px] text-muted">
                {user?.role === 'ADMIN' ? 'Admin Serumah' : 'Anggota Serumah'}
              </div>
            </div>
          )}
          <div className={`flex items-center gap-1.5 ${sidebarCollapsed ? 'flex-col' : ''}`}>
            <ThemeToggleButton compact={sidebarCollapsed} className={sidebarCollapsed ? '' : 'flex-1'} />
            <button
              type="button"
              onClick={logout}
              aria-label="Keluar dari Sakuruma"
              title="Keluar"
              className="tactile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:bg-expense-soft hover:text-expense"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`flex min-h-screen flex-col pb-24 transition-[padding] duration-200 ease-out md:pb-10 ${
          sidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-[240px]'
        }`}
      >
        {IS_SIMULATION_MODE && (
          <div className="border-b border-line bg-warning-soft px-4 py-2 text-center text-xs font-semibold text-warning">
            Mode Simulasi Lokal Aktif (VITE_GAS_API_URL belum diisi) · PIN Admin simulasi: 123456
          </div>
        )}

        {/* Topbar */}
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2 md:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-on">
                <SakurumaLogo className="h-4 w-4" />
              </div>
              <span className="text-base font-extrabold text-ink">Sakuruma</span>
            </div>

            {/* Month Switcher */}
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                aria-label="Bulan sebelumnya"
                className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span
                key={monthKey}
                className="animate-page-enter min-w-[116px] text-center text-xs font-bold text-ink tabular-nums sm:text-sm"
              >
                {formatMonthLabel(monthKey)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                aria-label="Bulan berikutnya"
                className="tactile flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-ink"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Controls */}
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
                    className={`tactile min-h-[34px] rounded-full px-3 text-xs font-semibold transition ${
                      scope === opt.value
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <PWAInstallButton />

              <button
                type="button"
                onClick={toggleMaskAmounts}
                aria-pressed={maskAmounts}
                aria-label={maskAmounts ? 'Tampilkan nominal Rupiah' : 'Sembunyikan nominal Rupiah'}
                className="tactile flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-elevated"
              >
                {maskAmounts ? <Eye className="h-4 w-4 text-accent" /> : <EyeOff className="h-4 w-4 text-muted" />}
                <span className="hidden sm:inline">{maskAmounts ? 'Tampilkan Rp' : 'Sembunyikan Rp'}</span>
              </button>

              <ThemeToggleButton compact className="md:hidden" />

              <button
                type="button"
                onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
                className="tactile hidden min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-accent-on shadow-sm hover:opacity-95 md:inline-flex"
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
                    className={`tactile min-h-[32px] rounded-full px-3 text-xs font-semibold transition ${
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

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (Isolated strictly in md:hidden) */}
      <nav
        aria-label="Navigasi Bawah Ponsel"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-2 pb-2 pt-1.5 backdrop-blur-sm md:hidden"
      >
        <div className="grid grid-cols-5 items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`tactile relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'dashboard' ? 'text-accent' : 'text-muted'
            }`}
          >
            <LayoutDashboard className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'dashboard' ? '-translate-y-0.5 scale-105' : ''}`} />
            <span>Dasbor</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`tactile relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'transactions' ? 'text-accent' : 'text-muted'
            }`}
          >
            <ReceiptText className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'transactions' ? '-translate-y-0.5 scale-105' : ''}`} />
            <span>Transaksi</span>
          </button>

          <button
            type="button"
            onClick={() => openQuickEntry({ txType: 'EXPENSE' })}
            aria-label="Catat transaksi cepat"
            className="tactile mx-auto -mt-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-on shadow-md hover:shadow-lg"
          >
            <Plus className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className={`tactile relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'budgets' ? 'text-accent' : 'text-muted'
            }`}
          >
            <PieChart className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'budgets' ? '-translate-y-0.5 scale-105' : ''}`} />
            <span>Anggaran</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'wallets' ? 'goals' : 'wallets')}
            className={`tactile relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
              activeTab === 'wallets' || activeTab === 'goals' || activeTab === 'settings'
                ? 'text-accent'
                : 'text-muted'
            }`}
          >
            <Wallet className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'wallets' || activeTab === 'goals' || activeTab === 'settings' ? '-translate-y-0.5 scale-105' : ''}`} />
            <span>Dompet</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`animate-modal-pop fixed bottom-20 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg md:bottom-6 ${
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
