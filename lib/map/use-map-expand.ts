'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Expand-to-full-screen for a map root element, with a CSS fallback.
 *
 * Root cause of "the expand button does nothing" on Ka's phone: the old
 * handler called `root.requestFullscreen?.()` and discarded the promise.
 * Pi Browser and iPhone Safari do not expose element fullscreen (only
 * <video>), and some Android WebViews reject the request, so the tap
 * silently did nothing. This hook tries, in order:
 *   1. the standard Fullscreen API (with navigationUI hint, then plain),
 *   2. the WebKit-prefixed API where that is all that exists,
 *   3. a CSS pseudo-fullscreen class (fixed, inset 0, 100dvh) that works
 *      in every browser, with body scroll locked and Escape to close.
 * `onExpandedChange` fires after the layout settles so the map engine can
 * resize into the new box.
 */
export type MapExpandState = 'none' | 'native' | 'pseudo';

type FullscreenCapableElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenCapableDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

export function useMapExpand(onExpandedChange?: (expanded: boolean) => void) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [expandState, setExpandState] = useState<MapExpandState>('none');
  const expandStateRef = useRef<MapExpandState>('none');
  const onExpandedChangeRef = useRef(onExpandedChange);
  useEffect(() => {
    onExpandedChangeRef.current = onExpandedChange;
  }, [onExpandedChange]);

  const notifySettled = useCallback((expanded: boolean) => {
    // Resize immediately, then again after the browser finishes the
    // fullscreen transition / mobile URL bar settles.
    onExpandedChangeRef.current?.(expanded);
    window.requestAnimationFrame(() => onExpandedChangeRef.current?.(expanded));
    window.setTimeout(() => onExpandedChangeRef.current?.(expanded), 180);
    window.setTimeout(() => onExpandedChangeRef.current?.(expanded), 450);
  }, []);

  const setState = useCallback((next: MapExpandState) => {
    expandStateRef.current = next;
    setExpandState(next);
    notifySettled(next !== 'none');
  }, [notifySettled]);

  // Keep state honest when the user leaves native fullscreen through the
  // browser UI / system gesture instead of our button.
  useEffect(() => {
    const doc = document as FullscreenCapableDocument;
    const sync = () => {
      const native = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (native && expandStateRef.current !== 'native') setState('native');
      if (!native && expandStateRef.current === 'native') setState('none');
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [setState]);

  // Pseudo-fullscreen: lock page scroll behind the map and allow Escape.
  useEffect(() => {
    if (expandState !== 'pseudo') return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setState('none');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expandState, setState]);

  const toggleExpand = useCallback(async () => {
    const root = rootRef.current as FullscreenCapableElement | null;
    const doc = document as FullscreenCapableDocument;
    if (!root) return;

    if (expandStateRef.current !== 'none') {
      if (expandStateRef.current === 'native') {
        try {
          if (doc.exitFullscreen) await doc.exitFullscreen();
          else await doc.webkitExitFullscreen?.();
        } catch { /* fullscreenchange sync below still settles state */ }
        if (!doc.fullscreenElement && !doc.webkitFullscreenElement) setState('none');
      } else {
        setState('none');
      }
      return;
    }

    // Native first: real fullscreen hides browser chrome where allowed.
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        setState('native');
        return;
      } catch { /* fall through to the plain call, then CSS */ }
      try {
        await root.requestFullscreen();
        setState('native');
        return;
      } catch { /* Pi Browser / WebView refusal: CSS fallback below */ }
    }
    if (typeof root.webkitRequestFullscreen === 'function') {
      try {
        await root.webkitRequestFullscreen();
        setState('native');
        return;
      } catch { /* CSS fallback below */ }
    }
    // No usable Fullscreen API (Pi Browser, iPhone Safari): expand with
    // CSS so the button always visibly works.
    setState('pseudo');
  }, [setState]);

  return {
    rootRef,
    expandState,
    expanded: expandState !== 'none',
    toggleExpand,
  };
}
