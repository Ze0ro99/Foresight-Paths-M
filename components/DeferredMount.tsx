'use client';

import React, { useEffect, useRef, useState } from 'react';
import { DEFERRED_MOUNT_ROOT_MARGIN, shouldMountDeferredPanel } from '@/lib/deferred-mount.mjs';

/**
 * Mounts its children only when the placeholder approaches the viewport
 * (600px ahead, so content is ready before it is seen), when the URL hash
 * deep-links to this section, or immediately when IntersectionObserver is
 * unavailable. Once mounted it stays mounted: polling panels keep their
 * own visibility-aware timers and data freshness labels are unchanged —
 * deferral only avoids work for sections nobody has scrolled to yet.
 * The placeholder carries the section id until the real panel (which owns
 * the same id) replaces it, so anchor navigation keeps working.
 */
export default function DeferredMount({
  id,
  minHeight = 320,
  children,
}: {
  id?: string;
  minHeight?: number;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const placeholderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mounted) return;
    const hasObserver = typeof IntersectionObserver !== 'undefined';
    const checkHash = () => {
      if (shouldMountDeferredPanel({ hash: window.location.hash, id, hasObserver })) {
        setMounted(true);
        return true;
      }
      return false;
    };
    if (shouldMountDeferredPanel({ hash: window.location.hash, id, hasObserver })) {
      queueMicrotask(() => setMounted(true));
      return;
    }
    const node = placeholderRef.current;
    if (!node) {
      queueMicrotask(() => setMounted(true));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setMounted(true);
      },
      { rootMargin: DEFERRED_MOUNT_ROOT_MARGIN },
    );
    observer.observe(node);
    window.addEventListener('hashchange', checkHash);
    return () => {
      observer.disconnect();
      window.removeEventListener('hashchange', checkHash);
    };
  }, [id, mounted]);

  if (mounted) return <>{children}</>;
  return (
    <div
      ref={placeholderRef}
      id={id}
      aria-hidden="true"
      data-deferred-panel={id ?? 'panel'}
      style={{ minHeight }}
      className="mx-4 my-4 rounded-2xl border border-white/5 bg-white/[0.02] md:mx-6"
    />
  );
}
