'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { initializePiSdk } from '@/lib/pi-sdk-client';

type CatalogItem = {
  id: string; catalog_key: string; catalog_kind: string; ordinal: number; category: string;
  title: string; description: string; use_cases: string[]; estimated_compute_units: number;
  compute_tier: string; pricing_status: string; price_pfos: string | null;
  testnet_enabled: boolean; mainnet_enabled: boolean;
};
const KIND_LABELS: Record<string, string> = {
  all: 'All types', smart_contract_agent: 'Smart contract agents',
  smart_contract: 'Soroban contract drafts', ai_agent: 'Defensive AI agents',
};

export default function AgentCatalogPage() {
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const offsetRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (reset = false) => {
    setLoading(true); setError('');
    const nextOffset = reset ? 0 : offsetRef.current;
    try {
      const params = new URLSearchParams({ limit: '24', offset: String(nextOffset) });
      if (kind !== 'all') params.set('kind', kind);
      if (searchQuery) params.set('q', searchQuery);
      const response = await fetch('/api/agent-catalog?' + params, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Catalogue unavailable');
      setItems(current => reset ? data.items : [...current, ...data.items]);
      setTotal(data.total);
      offsetRef.current = nextOffset + data.items.length;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Catalogue unavailable');
    } finally { setLoading(false); }
  }, [kind, searchQuery]);

  useEffect(() => { queueMicrotask(() => { void load(true); }); }, [load]);

  function handleSearch() {
    const nextQuery = query.trim();
    if (nextQuery === searchQuery) {
      void load(true);
    } else {
      setSearchQuery(nextQuery);
    }
  }

  async function saveDraft(item: CatalogItem) {
    setWorkingId(item.id); setError(''); setNotice('');
    try {
      if (!window.Pi) throw new Error('Open this catalogue in Pi Browser and sign in to save a private draft.');
      await initializePiSdk();
      const auth = await window.Pi.authenticate(['username'], () => {});
      if (!auth?.accessToken) throw new Error('Pi authentication did not return a session token.');
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
      if (!base || !key) throw new Error('The secure workbench endpoint is not configured.');
      const response = await fetch(base.replace(/\/$/, '') + '/functions/v1/agent-workbench', {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + auth.accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'catalog_install_draft',
          catalogTemplateId: item.id,
          requestId: window.crypto.randomUUID(),
          instanceName: item.title.slice(0, 80),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Draft could not be saved.');
      setNotice('Saved to your Pi UID private workspace. It is a draft only; no PFO or Pi was charged, and no agent/contract ran.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Draft save failed');
    } finally { setWorkingId(null); }
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl space-y-8 px-4 py-10 text-white sm:px-6">
      <header className="space-y-3">
        <Link href="/" className="text-sm text-violet-300 hover:text-violet-200">← Foresight Paths</Link>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-300">Blueprint library · 30,000 draft items</p>
        <h1 className="text-3xl font-semibold sm:text-4xl">Agent & Contract Catalogue</h1>
        <p className="max-w-3xl text-sm leading-6 text-slate-300">Explore reusable smart-contract agent plans, Soroban contract scaffolds, and defensive AI-agent blueprints. Save any item as a Pi UID-bound private draft. No network execution, deployment, signing, Pi transfer, or PFO charge is enabled.</p>
      </header>
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#11111b] p-4 sm:flex-row">
        <label className="flex-1 space-y-1 text-xs text-slate-400">
          Search blueprint
          <input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if(e.key === 'Enter') handleSearch(); }} placeholder="Search monitoring, risk, governance…" className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white" />
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Blueprint type
          <select value={kind} onChange={e => setKind(e.target.value)} className="block rounded-lg border border-white/10 bg-[#11111b] px-3 py-2 text-sm text-white">
            {Object.entries(KIND_LABELS).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button onClick={handleSearch} disabled={loading} className="self-end rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{loading ? 'Loading…' : 'Search'}</button>
      </div>
      {notice && <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p>}
      <p className="text-xs text-slate-400">{total === null ? 'Catalogue count loading' : total.toLocaleString() + ' matching blueprint drafts'} · showing {items.length}</p>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map(item => (
          <article key={item.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#11111b] p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-violet-950/70 px-2 py-1 text-[10px] text-violet-200">{KIND_LABELS[item.catalog_kind] || item.catalog_kind}</span>
              <span className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-slate-400">{item.category.replaceAll('_',' ')}</span>
              <span className="ml-auto text-[10px] text-slate-500">{item.compute_tier} · {item.estimated_compute_units} CU</span>
            </div>
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <p className="text-sm leading-6 text-slate-300">{item.description}</p>
            <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-slate-400">{item.use_cases.slice(0,3).map(use => <li key={use}>{use}</li>)}</ul>
            <div className="mt-auto space-y-2">
              <p className="text-xs text-amber-300">Price awaiting owner approval · draft only</p>
              <p className="text-[10px] text-slate-500">Testnet disabled · Mainnet disabled</p>
              <button onClick={() => void saveDraft(item)} disabled={workingId !== null} className="w-full rounded-lg border border-violet-400/40 px-3 py-2 text-sm font-semibold text-violet-200 hover:bg-violet-950/30 disabled:opacity-40">
                {workingId === item.id ? 'Saving draft…' : 'Save private draft with Pi'}
              </button>
            </div>
          </article>
        ))}
      </section>
      <div className="flex justify-center">
        <button onClick={() => void load(false)} disabled={loading || items.length === 0 || items.length >= (total ?? 0)} className="rounded-lg border border-white/15 px-5 py-3 text-sm text-slate-200 disabled:opacity-40">{loading ? 'Loading…' : 'Load more drafts'}</button>
      </div>
      <p className="text-xs leading-5 text-slate-500">These are reusable generated blueprints, not a deployed fleet of 30,000 independent live processes. Contract drafts require independent security review and tests before any Testnet/Mainnet approval.</p>
    </main>
  );
}
