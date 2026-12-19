import { Suspense } from 'react';
import UserGuideAssistant from '@/components/UserGuideAssistant';

export default function GuidePage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen w-full max-w-4xl px-4 py-10 text-sm text-slate-300">Loading Obsidian AI Brain…</main>}>
      <UserGuideAssistant />
    </Suspense>
  );
}
