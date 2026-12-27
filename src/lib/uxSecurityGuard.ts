import { useEffect } from 'react';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, [contenteditable="true"]'));
}

/**
 * v3.1.14 — Menonaktifkan menu klik kanan (desktop) & long-press callout (mobile/PWA)
 * di seluruh permukaan aplikasi agar interaksi (termasuk tahan tombol Catat Kilat & geser kartu)
 * tidak terganggu, sambil tetap mengizinkan salin/tempel pada kolom input formulir.
 */
export function useDisableContextMenu(): void {
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
    };
  }, []);
}
