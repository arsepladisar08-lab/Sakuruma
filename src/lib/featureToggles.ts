/**
 * Sakuruma — Saklar Privasi Fitur Tambahan (AI & Gmail) — TAHAP 12.2
 *
 * Memungkinkan pengguna mematikan Scan Struk AI (Gemini) dan/atau
 * Auto-Scan Gmail kapan saja. Semua fitur inti (catat manual, dompet,
 * anggaran, Uang Aman, dan sinkronisasi Google Drive/Sheets) tetap berjalan 100%.
 */

export interface PrivacyFeatureToggles {
  aiReceiptScanEnabled: boolean;
  gmailAutoscanEnabled: boolean;
}

const STORAGE_KEY = 'sakuruma_privacy_feature_toggles_v1';
const CHANGE_EVENT = 'sakuruma:privacy-feature-toggles-changed';

export const DEFAULT_PRIVACY_FEATURE_TOGGLES: PrivacyFeatureToggles = {
  aiReceiptScanEnabled: true,
  gmailAutoscanEnabled: true,
};

function readRawStorage(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function loadPrivacyFeatureToggles(): PrivacyFeatureToggles {
  const raw = readRawStorage();
  if (!raw) return { ...DEFAULT_PRIVACY_FEATURE_TOGGLES };
  try {
    const parsed = JSON.parse(raw) as Partial<PrivacyFeatureToggles>;
    return {
      aiReceiptScanEnabled:
        typeof parsed.aiReceiptScanEnabled === 'boolean'
          ? parsed.aiReceiptScanEnabled
          : DEFAULT_PRIVACY_FEATURE_TOGGLES.aiReceiptScanEnabled,
      gmailAutoscanEnabled:
        typeof parsed.gmailAutoscanEnabled === 'boolean'
          ? parsed.gmailAutoscanEnabled
          : DEFAULT_PRIVACY_FEATURE_TOGGLES.gmailAutoscanEnabled,
    };
  } catch {
    return { ...DEFAULT_PRIVACY_FEATURE_TOGGLES };
  }
}

export function savePrivacyFeatureToggles(
  patch: Partial<PrivacyFeatureToggles>
): PrivacyFeatureToggles {
  const next: PrivacyFeatureToggles = {
    ...loadPrivacyFeatureToggles(),
    ...patch,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    }
  } catch {
    // Abaikan jika storage terbatas
  }
  return next;
}

export function isAiReceiptScanEnabled(): boolean {
  return loadPrivacyFeatureToggles().aiReceiptScanEnabled;
}

export function isGmailAutoscanEnabled(): boolean {
  return loadPrivacyFeatureToggles().gmailAutoscanEnabled;
}

export function subscribePrivacyFeatureToggles(
  listener: (toggles: PrivacyFeatureToggles) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (evt: Event) => {
    const custom = evt as CustomEvent<PrivacyFeatureToggles>;
    listener(custom.detail ?? loadPrivacyFeatureToggles());
  };
  const onStorage = (evt: StorageEvent) => {
    if (evt.key === STORAGE_KEY) {
      listener(loadPrivacyFeatureToggles());
    }
  };
  window.addEventListener(CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}
