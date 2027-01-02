import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_DURATION_MS,
  ensureDemoTimerStarted,
  formatDemoCountdown,
  getDemoRemainingMs,
  isBlockedDemoNetworkUrl,
  isDemoExpired,
  isDemoRouteActive,
} from './demoMode.ts';
import {
  DEMO_READ_ONLY_ACTIONS,
  DEMO_USER_PROFILE,
  handleDemoGasCall,
} from '../data/demoDataset.ts';
import type { GasAction } from '../types/contract.ts';

// Mock minimal localStorage & sessionStorage untuk pengujian Node
function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe('Sakuruma Demo Mode Security & Timer Suite', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: ReturnType<typeof createMemoryStorage> }).localStorage =
      createMemoryStorage();
    (globalThis as unknown as { sessionStorage: ReturnType<typeof createMemoryStorage> }).sessionStorage =
      createMemoryStorage();
  });

  it('mendeteksi rute demo /coba-demo, /demo, dan ?demo=1 secara akurat', () => {
    assert.equal(isDemoRouteActive({ pathname: '/coba-demo', search: '' }), true);
    assert.equal(isDemoRouteActive({ pathname: '/demo/', search: '' }), true);
    assert.equal(isDemoRouteActive({ pathname: '/', search: '?demo=1' }), true);
    assert.equal(isDemoRouteActive({ pathname: '/', search: '?mode=demo' }), true);
    assert.equal(isDemoRouteActive({ pathname: '/', search: '' }), false);
    assert.equal(isDemoRouteActive({ pathname: '/promo', search: '' }), false);
  });

  it('timer 2 menit TIDAK mengulang saat halaman di-refresh dan kadaluarsa tepat pada 120 detik', () => {
    const t0 = 1_700_000_000_000;
    const started = ensureDemoTimerStarted(t0);
    assert.equal(started.expiresAt - started.startedAt, DEMO_DURATION_MS);
    assert.equal(getDemoRemainingMs(t0), 120_000);
    assert.equal(formatDemoCountdown(120_000), '02:00');

    // Simulasi refresh setelah 45 detik: sisa waktu harus 75 detik, BUKAN 120 detik
    const tRefresh = t0 + 45_000;
    const afterRefresh = ensureDemoTimerStarted(tRefresh);
    assert.equal(afterRefresh.expiresAt, started.expiresAt);
    assert.equal(getDemoRemainingMs(tRefresh), 75_000);
    assert.equal(formatDemoCountdown(75_000), '01:15');
    assert.equal(isDemoExpired(tRefresh), false);

    // Simulasi tepat 2 menit berlalu: wajib expired
    const tExpired = t0 + 120_000;
    assert.equal(getDemoRemainingMs(tExpired), 0);
    assert.equal(isDemoExpired(tExpired), true);
  });

  it('firewall jaringan memblokir seluruh endpoint produksi Supabase, GAS, dan Google APIs', () => {
    assert.equal(isBlockedDemoNetworkUrl('https://dvapvoyxlloxottpuyya.supabase.co/rest/v1/profiles'), true);
    assert.equal(isBlockedDemoNetworkUrl('https://dvapvoyxlloxottpuyya.supabase.co/functions/v1/gemini-receipt-scan'), true);
    assert.equal(isBlockedDemoNetworkUrl('https://script.google.com/macros/s/abc/exec'), true);
    assert.equal(isBlockedDemoNetworkUrl('https://www.googleapis.com/drive/v3/files'), true);
    assert.equal(isBlockedDemoNetworkUrl('https://sakuruma.pages.dev/assets/index.js'), false);
  });

  it('seluruh aksi mutasi (tambah/ubah/hapus) ditolak dengan DEMO_VIEW_ONLY', () => {
    const writeActions: GasAction[] = [
      'tx.create',
      'tx.archive',
      'wallet.create',
      'wallet.update_meta',
      'wallet.archive',
      'goal.create',
      'goal.update_meta',
      'goal.archive',
      'config.upsert_category',
      'config.upsert_budget',
      'draft.create',
      'draft.approve',
      'draft.ignore',
      'obligation.upsert',
      'obligation.toggle_paid',
      'obligation.delete',
      'checkin.create',
      'checkin.ack',
      'roulette.spin',
      'family.daily_answer',
      'family.favorite_toggle',
      'user.create',
      'user.disable',
      'receipt.upload',
      'couple.memory_write',
    ];

    for (const act of writeActions) {
      assert.equal(DEMO_READ_ONLY_ACTIONS.has(act), false, `${act} tidak boleh ada di allowlist baca`);
      const res = handleDemoGasCall(act, {});
      assert.equal(res.status, 'error', `${act} harus ditolak`);
      assert.equal(res.code, 'DEMO_VIEW_ONLY', `${act} harus berkode DEMO_VIEW_ONLY`);
    }
  });

  it('seluruh aksi baca mengembalikan data dummy DEMO tanpa data pengguna asli', () => {
    assert.ok(DEMO_USER_PROFILE.display_name.includes('DEMO'));
    assert.equal(DEMO_USER_PROFILE.gas_webapp_url, null);
    assert.equal(DEMO_USER_PROFILE.spreadsheet_id, null);

    const dash = handleDemoGasCall<{ wallets: Array<{ name: string }> }>('dashboard.summary', {
      month_key: '2027-01',
      scope: 'ALL',
    });
    assert.equal(dash.status, 'success');
    assert.ok(dash.data && dash.data.wallets.length >= 3);
    for (const w of dash.data!.wallets) {
      assert.ok(w.name.includes('DEMO'), `Dompet ${w.name} harus bertanda DEMO`);
    }
  });
});
