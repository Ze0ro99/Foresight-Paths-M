import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy | Foresight Paths Observatory',
  description: 'How Foresight Paths Observatory handles Pi identity, research inputs, AI analysis, and application data.',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#07070B] px-5 py-12 text-slate-100">
      <article className="mx-auto max-w-3xl space-y-8">
        <header className="space-y-3">
          <Link href="/" className="text-sm text-cyan-300 hover:text-cyan-200">← Back to Foresight Paths Observatory</Link>
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">Foresight Paths Observatory</p>
          <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-slate-400">Last updated: December 2, 2026</p>
          <p className="leading-7 text-slate-300">
            This policy explains how Foresight Paths Observatory processes information when you use the Mainnet application.
            The application is a research and intelligence workspace. It is not a financial service or a source of
            guaranteed predictions.
          </p>
        </header>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">1. Information we process</h2>
          <ul className="list-disc space-y-2 pl-6 leading-7 text-slate-300">
            <li>Pi sign-in information returned by the official Pi Platform API, including your Pi UID and username, to establish an authenticated application session.</li>
            <li>Information you choose to submit, such as research notes, event descriptions, project URLs, agent configurations, proposals, and feedback.</li>
            <li>Operational records needed to provide the workbench, such as agent run metadata, marketplace listing details, and non-payment subscription previews.</li>
            <li>Public-source information retrieved from providers such as GDELT, BBC News RSS, USGS, NASA EONET, and CISA, including source URLs and observation timestamps.</li>
            <li>Basic page-view and performance telemetry provided by Vercel Analytics.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">2. Pi identity and sessions</h2>
          <p className="leading-7 text-slate-300">
            Pi authentication is verified server-side with the Pi Platform API. The application uses the verified
            identity to create an encrypted, HttpOnly session cookie. Do not share your Pi passphrase, wallet secret
            seed, private keys, or one-time authentication codes with this application. We do not ask for or store
            your personal Pi Wallet passphrase.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">3. AI analysis and external services</h2>
          <p className="leading-7 text-slate-300">
            When you request AI analysis or an AI project roadmap, the event description, relevant context you submit,
            and bounded public-page metadata from an app scan may be sent to Google Gemini to generate suggestions. Do not submit passwords, private keys, payment credentials,
            confidential personal information, or material you are not authorized to share. Public URL inspection
            fetches limited public page metadata on the server; it does not execute the target site&apos;s code or perform
            penetration testing.
          </p>
          <p className="leading-7 text-slate-300">
            The application is hosted by Vercel and uses Supabase for selected application data and server-side
            functions. Pi identity is verified through Pi Network services. Each provider processes information
            under its own terms and privacy documentation.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">4. Payments and wallet information</h2>
          <p className="leading-7 text-slate-300">
            In this release, Pi payments, automatic recurring subscriptions, App-to-User payouts, wallet signing,
            transfers, paid entitlement activation, and x402 settlement are disabled. Subscription and marketplace
            screens are previews only and do not charge Pi or grant paid access. We do not collect wallet passphrases
            or private signing keys.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">5. How information is used</h2>
          <ul className="list-disc space-y-2 pl-6 leading-7 text-slate-300">
            <li>Authenticate users and protect application sessions.</li>
            <li>Provide source-attributed news, event mapping, analysis, and project workbench features.</li>
            <li>Enforce rate limits, prevent abuse, troubleshoot failures, and maintain application security.</li>
            <li>Improve reliability and understand aggregate application performance.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">6. Sharing and retention</h2>
          <p className="leading-7 text-slate-300">
            Information is shared only with the service providers needed to operate the features you request or when
            disclosure is required by law. Application records are retained for as long as needed to provide the
            relevant feature, maintain security, and meet applicable obligations. Retention periods may differ by
            record type and provider. We do not sell personal information.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">7. Your choices and privacy requests</h2>
          <p className="leading-7 text-slate-300">
            You can stop using the application and sign out of your Pi session at any time. For access, correction,
            or deletion requests, use the privacy contact method shown in the official Pi Developer Portal listing
            for this application. Do not post personal information, access tokens, or account details in public
            GitHub issues.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">8. Security and policy updates</h2>
          <p className="leading-7 text-slate-300">
            We use server-side credential storage, encrypted sessions, bounded request handling, and access controls
            appropriate to the features currently enabled. No internet service can guarantee absolute security.
            This policy may be updated when the application adds or changes features; the latest version will be
            published on this page.
          </p>
        </section>

        <footer className="border-t border-white/10 pt-5 text-sm text-slate-400">
          <Link href="/" className="text-cyan-300 hover:text-cyan-200">Return to the application</Link>
        </footer>
      </article>
    </main>
  );
}
