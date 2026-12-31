# Pi Next submission — readiness (verified 2026-12-30)

**Application:** Foresight Paths Observatory  
**Tagline:** Explore Insights and Discover New Paths  
**Production:** https://foresight-paths-mainnet.vercel.app  
**Official deadline:** Tuesday, January 5, 2027, 11:59 PM PST / Wednesday, January 6, 2027, 07:59 UTC.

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

## Pi Next Q&A update — 31 December 2026 (team email, links re-verified 200)

Official links checked live 2026-12-31: [Pi Next](https://minepi.com/pi-next/),
[registration](https://developers.minepi.com/hackathon/register),
[Developer Console](https://developers.minepi.com/),
[SDK docs](https://developers.minepi.com/docs),
[SoloHost](https://github.com/pi-node/solohost),
[Discord](https://discord.gg/WSYpEk9UN) — all HTTP 200.

Clarifications applied to this pack:
- **Multisig wallet approval is NOT required to submit**; the owner's personal
  Mainnet wallet may serve as the app wallet. A working payment flow is not
  required without a Mainnet wallet, but a Mainnet app is required.
- **Ecosystem listing request before the deadline is enough** even if still
  under review after 5 Jan 2027; listing review is separate from hackathon
  judging. Submit the Mainnet ecosystem listing request from the Developer
  Portal in Pi Browser before the deadline. Development and listing updates
  may continue during review.
- If the app disappears from the `hackathon26` filter: withdraw and re-enter
  from the Developer Console, re-check requirements and the app URL.
- Max 3 apps per user; App Studio apps are not eligible. Ad Network is
  separate and does not affect judging. KYC does not block entry, but the
  whole team needs full KYC for prizes.
- **U2A / app wallet are not mandatory** if the functionality does not need
  them (Pi payments encouraged). Foresight keeps its verified Premium U2A
  pass; no new payment is required for submission.
- Name/domain must not imply an official Pi product; URL must not start
  with "Pi". Local currency is reference-only; payments are in Pi with no
  unofficial fixed exchange rate.
- **PFO/PFOs are internal in-app points** for accounting/effort measurement:
  not Pi, not an alternative currency or payment crypto, not on-chain
  tokens, no fixed exchange rate, not transferable/withdrawable. Wallet copy
  states this explicitly in-app.
- Demo video: clearly-labelled Testnet scenes are allowed, but judging is on
  the functional Mainnet app and its available features. Hosting on a private
  domain, Drive, or YouTube (including unlisted) is acceptable if judges can
  open it without requesting access. AI voice and licensed images are
  acceptable with licence/attribution compliance. Video ≤3 minutes.
- Multi-purpose apps can compete; criteria are utility, creativity,
  innovation and real value. Source-code disclosure is not generally
  required. A separate commercial version is allowed if the Pi version
  complies independently.
- Known issue: Testnet wallet creation bug acknowledged internally by the
  team; do not block submission work on it.

## Standing engineering notes (Ka, 31 Dec 2026)
- Watch Supabase storage limits continuously so the connection never drops;
  measure coin movement directly from the Pi blockchain (Horizon) instead of
  duplicating it in the database.
- Use free MCP/Hermes cloud checks until the local machine is available.
- x402 and BN254 contract work stays Testnet-ready behind flags, activated
  only when Pi permits; prepare for protocols 29/30 and Desktop 0.6.5
  without claiming them live.
- No developer/internal information in the user-facing app; updating one
  facility must not break the rest; agent/contract rental economy stays
  prominent with IP protection and effort-based bot fee mechanics.
