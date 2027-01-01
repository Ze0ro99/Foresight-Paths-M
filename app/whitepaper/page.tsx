import Link from 'next/link';

export const metadata = {
  title: 'Foresight Paths — Whitepaper',
  description: 'Public whitepaper summary: evidence map, agent economy, Pi integration boundaries and roadmap.',
};

const SECTIONS = [
  {
    title: 'What Foresight Paths is',
    body: 'A Pi-first observatory and builder workspace: one live source-attributed map (events from thirteen official free disaster sources, news, markets, aircraft and vessels where free coverage exists), a convergence view that groups nearby signals from independent source families without calling it a probability, browser-local data analysis, an Obsidian research vault, and a catalogue of reusable AI-agent and smart-contract blueprints. A source that is cached or unavailable is labelled as such, never shown as a live zero.',
  },
  {
    title: 'Agent & contract economy',
    body: 'Creators declare a listing intention — private, rent or sale — with reference prices capped at estimated cost + 15% and an originality guard: exact copies are blocked and near copies must declare a concrete differentiation. PFO/PFOs are internal in-app points only: not Pi, not an alternative currency, no exchange rate, no transfer or withdrawal. Marketplace settlement and any actual sale are disabled; a rent/buy interest draft saved while recorded requests are unavailable stays on the user device only and binds nobody. Nothing here is a promise of income.',
  },
  {
    title: 'Pi integration boundaries',
    body: 'Sign-in uses the official Pi SDK with server-side verification, and the optional Premium pass is a one-time 0.0001 Pi payment for 30 days with manual renewal — no automatic recurring charge. Pi blockchain data is read directly from Horizon instead of being re-stored. A2U payouts, transfers, wallet signing, contract deployment and x402 settlement are disabled; Link Sentinel sale is closed behind its safety gates. The app never asks for a passphrase.',
  },
  {
    title: 'Community, reputation and teams',
    body: 'Reputation is only issued from verified events with anti-abuse review — no fabricated scores. Community chat is not live yet: rooms stay closed until identity, moderation and a two-account acceptance test are complete, and the app says so instead of showing an empty room as if it worked.',
  },
  {
    title: 'Roadmap',
    body: 'Next steps are owner-gated, not claimed done: the Pi Next ecosystem listing request and demo video, real-phone Pi Browser acceptance, Hermes device pairing proof from the owner session, and only then any wider marketplace or chat opening — each behind its own safety review, within free-tier limits and with no extra cost to Pioneers.',
  },
];

export default function WhitepaperPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-slate-100">
      <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">Foresight Paths Observatory</p>
      <h1 className="mt-2 text-3xl font-bold">Whitepaper — public summary</h1>
      <p className="mt-3 text-sm leading-6 text-slate-300" dir="rtl" lang="ar">
        ملخص عام للورقة البيضاء: مرصد وخريطة أدلة حية من ثلاثة عشر مصدر كوارث رسمياً مجانياً مع تسمية المصدر المخزّن أو غير المتاح بصدق،
        واقتصاد وكلاء وعقود بنية خاصة/إيجار/بيع وسقف سعر +15% وحماية ضد النسخ، ونقاط PFO داخلية فقط ليست عملة، وتصريح Premium اختياري 0.0001 Pi لثلاثين يوماً،
        دون تحويلات أو توقيع أو تسوية سوق، والدردشة غير حية بعد. ليست عرضاً استثمارياً ولا وعداً بعائد.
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
