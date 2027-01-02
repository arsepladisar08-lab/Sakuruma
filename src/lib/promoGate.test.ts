import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isInstalledPwa, shouldShowPromoLanding, markPromoLandingSeen, PROMO_SEEN_STORAGE_KEY } from './promoGate.ts';

function mockBrowserEnv(opts: {
  standaloneMedia?: boolean;
  iosStandalone?: boolean;
  referrer?: string;
  search?: string;
  pathname?: string;
  storage?: Record<string, string>;
}) {
  const store = new Map<string, string>(Object.entries(opts.storage || {}));
  const mockStorage = {
    get length() {
      return store.size;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
  };

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      matchMedia: (q: string) => ({
        matches: Boolean(opts.standaloneMedia && q.includes('standalone')),
      }),
      navigator: { standalone: Boolean(opts.iosStandalone) },
      location: {
        href: `https://sakuruma.pages.dev${opts.pathname || '/'}${opts.search || ''}`,
        pathname: opts.pathname || '/',
        search: opts.search || '',
        hash: '',
      },
      localStorage: mockStorage,
      history: { replaceState: () => {} },
    },
  });

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { referrer: opts.referrer || '' },
  });
}

describe('promoGate (Browser-only first-visit vs Installed PWA)', () => {
  it('shows promo landing for a brand-new user in a regular browser', () => {
    mockBrowserEnv({});
    assert.equal(isInstalledPwa(), false);
    assert.equal(shouldShowPromoLanding(), true);
  });

  it('NEVER shows promo landing when installed as PWA (display-mode: standalone)', () => {
    mockBrowserEnv({ standaloneMedia: true, search: '?promo=1' });
    assert.equal(isInstalledPwa(), true);
    assert.equal(shouldShowPromoLanding(), false);
  });

  it('NEVER shows promo landing on iOS home-screen PWA (navigator.standalone)', () => {
    mockBrowserEnv({ iosStandalone: true });
    assert.equal(isInstalledPwa(), true);
    assert.equal(shouldShowPromoLanding(), false);
  });

  it('NEVER shows promo landing on Android TWA (android-app:// referrer)', () => {
    mockBrowserEnv({ referrer: 'android-app://com.sakuruma.twa' });
    assert.equal(isInstalledPwa(), true);
    assert.equal(shouldShowPromoLanding(), false);
  });

  it('skips promo landing after markPromoLandingSeen() is called', () => {
    mockBrowserEnv({});
    assert.equal(shouldShowPromoLanding(), true);
    markPromoLandingSeen();
    assert.equal(globalThis.window.localStorage.getItem(PROMO_SEEN_STORAGE_KEY), '1');
    assert.equal(shouldShowPromoLanding(), false);
  });

  it('skips promo landing for returning browser users with existing Supabase session', () => {
    mockBrowserEnv({ storage: { 'sb-demo-auth-token': '{"access_token":"ok"}' } });
    assert.equal(shouldShowPromoLanding(), false);
  });
});
