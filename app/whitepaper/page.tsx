import Link from 'next/link';

export const metadata = {
  title: 'Foresight Paths — Whitepaper',
  description: 'Public whitepaper summary: evidence map, agent economy, Pi integration boundaries and roadmap.',
};

const SECTIONS = [
  {
    title: 'What Foresight Paths is',
    body: 'A Pi-first observatory and builder workspace: a live source-attributed intelligence map (hazards, news, markets, aircraft ADS-B), browser-local data analysis, an Obsidian research vault, and a catalogue of reusable AI-agent and smart-contract blueprints that creators can adapt, rent or sell inside the app economy.',
  },
  {
    title: 'Agent & contract economy',
    body: 'Creators list agents and contract drafts with transparent PFO/PFOs reference pricing. Seller prices are capped at cost + 15%. An originality guard fingerprints every listing: exact copies are blocked and near copies must declare a concrete differentiation such as speed, strength or lower effort. Settlement stays gated until Pi approvals and verified payment flows are in place; nothing here is a promise of income.',
  },
  {
    title: 'Pi integration boundaries',
    body: 'Sign-in uses the official Pi SDK with server-side verification. Pi blockchain data is read directly from Horizon for the live heartbeat instead of being re-stored. A2U payouts, transfers, wallet signing and x402 settlement are disabled until Pi Network approval; x402 is Testnet-only today. The app never asks for a passphrase.',
  },
  {
    title: 'Community, reputation and teams',
    body: 'Community rooms, teams, reputation badges and weekly leaderboards are being built on verified Pi identity. Reputation is only issued from verified community events with anti-abuse review — no fabricated scores. Voice rooms and live translation activate only when identity, TURN infrastructure and moderation are ready.',
  },
  {
    title: 'Roadmap',
    body: 'Protocol 28 readiness today, with feature flags prepared for protocols 29 and 30 as Pi announces them; more map indicator layers from documented free sources; more interface languages; SoloHost/Hermes pairing so agents can run on Pioneer hardware; and a public demo for Pi Next.',
  },
];

export default function WhitepaperPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-slate-100">
      <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">Foresight Paths Observatory</p>
      <h1 className="mt-2 text-3xl font-bold">Whitepaper — public summary</h1>
      <p className="mt-3 text-sm leading-6 text-slate-300" dir="rtl" lang="ar">
        ملخص عام للورقة البيضاء: مرصد وخريطة أدلة حية، اقتصاد وكلاء وعقود بسقف سعر +15% وحماية فكرية ضد النسخ،
        تكامل Pi بحدود واضحة دون تحويلات أو توقيع، ومجتمع وسمعة موثقة. ليست عرضاً استثمارياً ولا وعداً بعائد.
      </p>
      {SECTIONS.map((section) => (
        <section key={section.title} className="mt-8">
          <h2 className="text-xl font-semibold">{section.title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">{section.body}</p>
        </section>
      ))}
      <p className="mt-10 text-sm text-slate-400">
        Full working draft lives in the repository (docs/WHITEPAPER_DRAFT.md).{' '}
        <Link href="/portals" className="inline-flex min-h-11 items-center text-cyan-300 underline">Explore the portals</Link>
      </p>
    </main>
  );
}
