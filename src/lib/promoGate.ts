/**
 * Browser-only first-visit gate for the Sakuruma Editorial Promo Landing Page.
 *
 * Rules:
 * 1. NEVER show when running as an installed PWA (standalone, fullscreen, minimal-ui,
 *    window-controls-overlay, iOS navigator.standalone, or Android TWA referrer).
 * 2. Show on initial visit for a new user opening Sakuruma in a regular web browser.
 * 3. Once the user enters the app (or already has an active Sakuruma session / OAuth /
 *    invite callback), skip the landing page and go straight into the app.
 * 4. Allow `?promo=1` or `/promo` in a regular browser for marketing links / preview,
 *    while still strictly blocking it inside an installed PWA.
 */

export const PROMO_SEEN_STORAGE_KEY = 'sakuruma_promo_seen_v1';

export function isInstalledPwa(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const displayModes = [
      '(display-mode: standalone)',
      '(display-mode: fullscreen)',
      '(display-mode: minimal-ui)',
      '(display-mode: window-controls-overlay)',
    ];
    if (
      typeof window.matchMedia === 'function' &&
      displayModes.some((query) => window.matchMedia(query).matches)
    ) {
      return true;
    }

    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) {
      return true;
    }

    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

function isDirectAppDeepLink(): boolean {
  if (typeof window === 'undefined') return false;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  return (
    search.includes('code=') ||
    search.includes('drive_oauth=callback') ||
    search.includes('invite=') ||
    hash.includes('access_token=')
  );
}

function isExplicitPromoPreviewUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search || '');
  const pathname = (window.location.pathname || '').replace(/\/+$/, '');
  return search.get('promo') === '1' || pathname === '/promo';
}

function hasExistingUserSessionOrSeenFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(PROMO_SEEN_STORAGE_KEY) === '1') {
      return true;
    }
    // Returning users who already have a Supabase session or saved Sakuruma state skip the landing page
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i) || '';
      if (
        (key.startsWith('sb-') && key.endsWith('-auth-token')) ||
        key.startsWith('sakuruma_user') ||
        key.startsWith('sakuruma_journey')
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function shouldShowPromoLanding(): boolean {
  // Hard guard: NEVER show inside an installed PWA / TWA
  if (isInstalledPwa()) {
    return false;
  }

  // OAuth callbacks & family invite links must enter the app immediately
  if (isDirectAppDeepLink()) {
    return false;
  }

  // Allow explicit browser preview via /promo or ?promo=1 (still blocked in PWA above)
  if (isExplicitPromoPreviewUrl()) {
    return true;
  }

  // First-time browser visitors see the editorial landing page before loading the app
  return !hasExistingUserSessionOrSeenFlag();
}

export function markPromoLandingSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROMO_SEEN_STORAGE_KEY, '1');
  } catch {
    // Ignore private-browsing storage restrictions
  }

  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('promo')) {
      url.searchParams.delete('promo');
      changed = true;
    }
    if (url.pathname.replace(/\/+$/, '') === '/promo') {
      url.pathname = '/';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history API restrictions
  }
}
