# Pi Next submission — readiness (verified 2026-12-30; updated 2027-01-01)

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

## Update — 1 January 2027 (main `35e9972`, PR #550–#552 merged)

Verified live on 2027-01-01 against production
(https://foresight-paths-mainnet.vercel.app): `/`, `/portals`,
`/portals/agent-marketplace`, `/portals/agent-contract-studio`,
`/portals/wallet`, `/portals/hermes`, `/portals/pi-mainnet-observatory`
and `/validation-key.txt` returned HTTP 200, and `/api/global-sense`
reported `status: ok` with all nine disaster sources `ok`
(USGS, NASA EONET, GDACS, EMSC, NOAA, GeoNet, INGV, BMKG, JMA —
the four regional sources are live-only and store nothing in Supabase).

What is live in the app after #550–#552:

- Phone-first map layout with a hydration fix (#550); portal errors fixed
  for real (scroll locks, false zeros, dead buttons) with honest
  data-freshness indicators (#551).
- Agent / smart-contract listing intent `private | rent | sale` (#552):
  a classification and publishing intention only. Marketplace settlement
  and any actual sale stay disabled behind release gates — choosing
  `rent` or `sale` creates no charge, entitlement, ownership transfer or
  payout, and promises no profit. PFO/PFOs are internal in-app points
  only, not Pi and not an alternative currency, with no exchange rate,
  transfer or withdrawal. Reference prices are capped at +15% over the
  estimated cost basis (demand premium + seller markup combined), the
  anti-copy originality guard applies before publishing, and a similar
  existing listing is suggested for renting instead of duplicating it.
- Premium remains the owner-approved one-time 0.0001 Pi / 30-day U2A pass
  with manual renewal. A2U, x402, transfers, withdrawals, wallet signing
  and contract deployment remain disabled. No Mainnet payment was
  executed for this update.

Still gated / not claimed live: community chat (needs Supabase OIDC,
migrations and a two-account Pi Browser test), Link Sentinel sale (needs
encrypted backup/restore #420, Testnet acceptance and a viable fee
quote), Hermes device pairing heartbeat from the owner's session, real
phone / Pi Browser visual acceptance of map gestures, and application of
Supabase migration `20270101040000` (code-side ranking is live; database
application is unproven). Free AIS ship coverage is Finland / north
Baltic only.

### Owner-only Pi Next items — NOT done, NOT claimed

Deadline: **5 January 2027, 23:59 PST** (6 January 2027, 07:59 UTC).
Per the Pi Next team Q&A, submitting the Mainnet ecosystem **listing
request before the deadline is enough even if it is still under review**
afterwards; listing review is separate from hackathon judging, and
development/listing updates may continue during review. Multisig wallet
approval is **not** required to submit — the owner's personal Mainnet
wallet may serve as the app wallet.

Only the owner (Ka), in Pi Browser / the Developer Web Console, can do
these; none of them is verified complete by this document:

- [ ] Submit the Mainnet ecosystem listing request from the Developer
      Portal in Pi Browser **before 5 Jan 2027 23:59 PST**.
- [ ] Register in the Developer Web Console / Pi Next hackathon tab and
      confirm every team member is registered; one member submits the app.
- [ ] Full KYC for the owner and the whole team (required for prizes;
      KYC does not block entry itself).
- [ ] PiNet integration: exact assigned PiNet URL/subdomain confirmed live.
- [ ] Public demo video **≤3 minutes** showing the app, UI, audience,
      problem solved and Pi integration (sign-in / payments); judges must
      be able to open it without requesting access.
- [ ] English app name (not implying an official Pi product, URL not
      starting with "Pi"), trademark-compliant logo, accurate English
      description, genuine production preview images/screenshots, and
      privacy policy URL in the listing.
- [ ] Validation-key match and exact production URL confirmed in the
      Developer Portal; fresh Pi Browser sign-in test on the real phone.
- [ ] Final submission in the Developer Web Console and its
      confirmation/receipt saved outside source control.
- [ ] SoloHost publication flow + exact SoloHost App ID, only if a
      SoloHost submission is also entered.

## Update — 1 January 2027, later (main `c8ccf53`, PR #553/#554/#556)

Live check on 2027-01-01 against production
(https://foresight-paths-mainnet.vercel.app): `/`, `/portals`,
`/portals/agent-marketplace`, `/portals/agent-contract-studio`,
`/portals/wallet`, `/portals/hermes`, `/portals/pi-mainnet-observatory`,
`/privacy` and `/validation-key.txt` returned HTTP 200.
`/api/global-sense` reported `status: partial` with **ten** disaster
sources: USGS, NASA EONET, GDACS, EMSC, NOAA, GeoNet, INGV, BMKG, JMA
and AFAD (Türkiye, added in #556 as the 10th source). At check time nine
reported `ok` and NASA EONET reported `cached`, which is why the overall
status is honestly `partial`, not `ok`. Regional sources are live-only
and store nothing in Supabase.

Current live state, stated plainly:

- **One map** with modes (events / live aircraft / AIS vessels, free AIS
  coverage Finland / north Baltic only) plus a 3D globe; phone layout,
  44px touch targets and safe-area fixes merged in #554. Real-phone /
  Pi Browser gesture acceptance by the owner is still pending.
- **Premium is open**: the owner-approved one-time 0.0001 Pi / 30-day U2A
  pass with manual renewal. A2U, x402, transfers, withdrawals, wallet
  signing and contract deployment remain disabled. No Mainnet payment
  was executed for this update.
- **Contracts / marketplace** (#553): listing intent
  `private | rent | sale`, publish-readiness verdict, bot fee calculator
  with the shared +15% ceiling, and now a pre-publish phone preview card
  showing exactly how the catalogue listing will read (intent badge,
  reference price, period, licence, creator share) while excluding the
  private mission, internal agent name and template. All of this is
  intent/preview only: settlement and any actual sale stay disabled, no
  payment or ownership transfer is created, no profit is promised, and
  PFO/PFOs are internal in-app points only — not Pi and not an
  alternative currency.
- **Link Sentinel remains closed** (no sale) pending encrypted
  backup/restore (#420), Testnet acceptance and a viable fee quote.
- **Community chat is not live yet**: it still needs Supabase OIDC,
  migrations and a two-account Pi Browser test. Hermes heartbeat proof
  still needs the owner's device pairing; no real push notifications yet.

### What remains on Ka personally — before 5 January 2027, 23:59 PST

Nothing below is done or claimed by this document; each item needs the
owner's own Pi account / Pi Browser / Developer Web Console session:

- [ ] Mainnet ecosystem listing request from the Developer Portal in Pi
      Browser before the deadline (enough even if still under review
      afterwards; multisig is not required, personal wallet may serve).
- [ ] Pi Next / Developer Web Console registration for owner and team;
      one member submits the app; final submission + receipt saved.
- [ ] Full KYC for owner and whole team (prizes; entry itself not blocked).
- [ ] PiNet integration: exact assigned PiNet URL/subdomain confirmed live.
- [ ] Public demo video ≤3 minutes (app, UI, audience, problem, Pi
      integration) openable by judges without requesting access.
- [ ] English name/description, trademark-compliant logo, genuine
      production screenshots, privacy policy URL in the listing.
- [ ] Validation-key match, exact production URL, and a fresh Pi Browser
      sign-in + map-gesture test on the real phone.
- [ ] SoloHost publication + exact App ID, only if also entering SoloHost.
