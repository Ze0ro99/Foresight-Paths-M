# Pi Next submission — readiness (verified 2026-12-30)

**Application:** Foresight Paths Observatory  
**Tagline:** Explore Insights and Discover New Paths  
**Production:** https://foresight-paths-mainnet.vercel.app  
**Official deadline:** Tuesday, January 5, 2027, 11:59 PM PST / Wednesday, January 6, 2027, 07:59 UTC. Re-checked against the current Pi Next and Developer Console pages on 31 December 2026.

## Verified technical readiness

- The production application and public privacy page are deployed. Main portals, wallet page, command center, referrals, Pi observatory, Community page, Obsidian Canvas and whitepaper returned HTTP 200 in the 30-Dec-2026 smoke test.
- The application integrates Pi identity and server-side U2A payment verification. The current readiness endpoint confirms configuration and historical completed Mainnet payment evidence, but `piIdentity.runtimeVerified=false` in the unauthenticated smoke; this audit does **not** claim a fresh Pi Browser sign-in acceptance.
- The existing Premium product is an owner-approved one-time 0.0001 Pi / 30-day pass with manual renewal. No payment was initiated for this audit.
- Source-attributed map/news/hazard layers, bounded aircraft data, browser-local Data Lab, local-first Obsidian workspace and the 4D renderer are present. News and Global Sense currently report partial coverage.
- Link Sentinel remains closed pending its encrypted Mainnet backup/isolated-restore gate, 300-stroop Pi Testnet payment acceptance/read-back, and a fresh viable Mainnet fee quote.
- A2U, x402, transfers, withdrawals, wallet signing and contract deployment remain disabled.

## Pi Next submission requirements

According to the official [Pi Next page](https://minepi.com/pi-next/) and [Developer Hackathon Console](https://developers.minepi.com/hackathon):

1. The developer and every team member must register in the Developer Web Console using their Pi account. One team member submits each app.
2. Submit the app through the Developer Web Console by the official deadline above. Up to three apps are allowed; the program covers Mainnet Pi apps and SoloHost apps.
3. Provide an English app name, a logo following Pi trademark guidelines, an accurate English description, interface preview images, PiNet integration and a privacy policy.
4. Publish a public demo video of no more than three minutes that shows the app, user interface, intended audience, problem solved and how Pi is integrated (such as Pi Sign-in or Pi payments).
5. For a SoloHost submission, also complete the Pi Desktop/SoloHost publication flow and enter the exact assigned SoloHost App ID when requested.


## Latest owner-action check — 31 December 2026

The official Pi Next page still lists the deadline above. It confirms that every team member must register, one member submits each app, and the final app submission includes a public demo video of no more than three minutes. The listing also requires an English name/description, compliant logo, preview images, PiNet integration and a privacy policy.

This audit did not access the owner's Pi Browser or Developer Web Console session. Registration, team membership, KYC, production domain verification, assigned PiNet URL, and final submission/video link remain **not verified**. Do not claim Pi Core Team approval, PiNet listing or hackathon acceptance solely because the public app returns HTTP 200.

## Owner-only / external-console items — not verified here

- Pi Next registration for the owner and every team member.
- KYC confirmation in the Developer Web Console.
- Production domain validation-key match and any Pi Developer Portal approval.
- Exact assigned PiNet URL/subdomain and live PiNet integration confirmation.
- Trademark-compliant final logo, genuine production screenshots/preview images, English listing text and public demo-video URL.
- Final submission receipt/confirmation from the Developer Web Console.

These steps require the owner's Pi account and Pi Browser/Developer Web Console session. No registration, KYC, PiNet URL, team membership or final submission is fabricated or claimed complete by this audit.

## Release honesty

The public technical app is deployed, but technical HTTP availability is not equivalent to Pi Core Team approval, PiNet listing, Pi Next registration, hackathon acceptance or reward eligibility. Do not claim any of those statuses until the Developer Console confirms them.

For the live feature-by-feature status, see [PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md](./PRODUCTION_FEATURE_ACCEPTANCE_MATRIX_2026-12-30.md). For official details, see [Pi Next](https://minepi.com/pi-next/) and [Pi Developers](https://developers.minepi.com/hackathon).
