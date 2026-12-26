import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Ref-counted global scroll lock so nested modals (e.g. PIN confirmation over a form modal)
 * never unlock background scrolling prematurely on desktop or mobile (including iOS Safari).
 */
let activeScrollLocks = 0;
let savedHtmlOverflow = '';
let savedHtmlOverscroll = '';
let savedBodyOverflow = '';
let savedBodyOverscroll = '';
let savedBodyPaddingRight = '';

function acquireBodyScrollLock(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (activeScrollLocks === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedHtmlOverflow = html.style.overflow;
    savedHtmlOverscroll = html.style.overscrollBehavior;
    savedBodyOverflow = body.style.overflow;
    savedBodyOverscroll = body.style.overscrollBehavior;
    savedBodyPaddingRight = body.style.paddingRight;

    // Prevent layout shift on desktop when scrollbar disappears
    const scrollbarWidth = window.innerWidth - html.clientWidth;
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.dataset.modalScrollLocked = 'true';
  }
  activeScrollLocks += 1;
}

function releaseBodyScrollLock(): void {
  if (typeof document === 'undefined') return;
  activeScrollLocks = Math.max(0, activeScrollLocks - 1);
  if (activeScrollLocks === 0) {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedHtmlOverflow;
    html.style.overscrollBehavior = savedHtmlOverscroll;
    body.style.overflow = savedBodyOverflow;
    body.style.overscrollBehavior = savedBodyOverscroll;
    body.style.paddingRight = savedBodyPaddingRight;
    delete body.dataset.modalScrollLocked;
  }
}

export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    acquireBodyScrollLock();
    return () => {
      releaseBodyScrollLock();
    };
  }, [active]);
}

export interface ModalPortalProps {
  children: ReactNode;
  lockScroll?: boolean;
}

/**
 * Renders modal overlays directly into document.body so CSS transforms/animations
 * on ancestor containers never break `position: fixed` viewport centering,
 * while automatically locking background scroll on desktop and mobile.
 */
export function ModalPortal({ children, lockScroll = true }: ModalPortalProps) {
  useBodyScrollLock(lockScroll);
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
