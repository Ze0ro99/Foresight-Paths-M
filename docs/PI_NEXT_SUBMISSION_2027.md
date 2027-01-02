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
- x402 settlement and BN254 contract work are hard-disabled (no enabling
  flag exists) and stay Testnet-only topics, revisited only when Pi
  permits; prepare for protocols 29/30 and Desktop 0.6.5 without claiming
  them live.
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

## Update — 1 January 2027, phase 23 (main `1115dcbb`, PR #557–#559 merged)

This section supersedes every earlier source count in this document.
Disaster sensing now runs on **eleven** official free sources: USGS,
NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet (New Zealand), INGV (Italy),
BMKG (Indonesia), JMA (Japan), AFAD (Türkiye, 10th, #556) and
**Geoscience Australia (11th, #559)** — earthquake catalogue WFS
GeoJSON, no key, M4.0+ past 72h, live-only, nothing stored in
Supabase, deduplicated against the other catalogues like every
regional source. Any "nine" or "ten" count above describes the older
main named in that section, not the current app.

Live check on 2027-01-01 against production
(https://foresight-paths-mainnet.vercel.app): `/`, `/portals`,
`/portals/wallet`, `/portals/agent-marketplace`, `/portals/hermes`,
`/portals/pi-mainnet-observatory`, `/whitepaper`, `/guide`, `/privacy`
and `/validation-key.txt` returned HTTP 200. `/api/global-sense`
reported `status: partial` with all **eleven** sources present:
ten `ok` (including `ga` — Geoscience Australia) and NASA EONET
`cached`, which is why the overall status is honestly `partial`.
71 signals were returned with per-source status shown in-app;
unavailable or cached sources are labelled, never silently zeroed.

Also live since the previous section: pre-publish phone listing
preview in the marketplace (#557), the React hydration #418 root fix
with 44px phone touch targets and a discoverable globe/flat control
(#558), and the buried-signal refresh audit across news, markets,
dollar index, vessels, aircraft, Pi observatory and CISA KEV (#559).
Premium remains the owner-approved one-time 0.0001 Pi / 30-day U2A
pass. A2U, x402, transfers, withdrawals, wallet signing, contract
deployment and marketplace settlement remain disabled; Link Sentinel
sale remains closed; community chat is not live yet (Supabase OIDC +
migrations + two-account Pi Browser test); Hermes heartbeat proof
still needs the owner's device pairing; free AIS coverage is Finland
/ north Baltic only. No Mainnet payment was executed for this update.

### Demo video scenario (≤3 minutes, live features only)

Record on the owner's real phone in Pi Browser, portrait, one take
per scene; show only what is live today — do not show chat, Link
Sentinel purchase, A2U/x402, transfers or settlement as working.

1. **0:00–0:20 — Problem + audience.** Open the app home: "Pioneers
   need one honest place to see world events, Pi Mainnet activity and
   their own tools — without fake numbers." Show the one map with
   live event markers.
2. **0:20–0:55 — One map, eleven sources.** Pinch/zoom the map,
   toggle events / aircraft / vessels layers on the same map, switch
   globe ↔ flat, tap a disaster marker to open its sourced news.
   Point at the per-source status (eleven official sources; a cached
   source is labelled cached, not hidden).
3. **0:55–1:25 — Pi integration.** Sign in with Pi, open the wallet
   portal: real Pi balance and recent transactions read from Horizon
   (read-only), then the Premium pass (0.0001 Pi / 30 days, U2A) —
   show the price and terms; do not complete a payment on camera
   unless the owner chooses to.
4. **1:25–1:55 — Pi Mainnet observatory + dollar-stress index.**
   Network velocity, operation families and recent operations; the
   descriptive dollar-stress indicator with its sources and freshness.
5. **1:55–2:30 — Agent / contract marketplace.** Listing intent
   private | rent | sale, the phone preview card exactly as the
   catalogue will read, the +15% reference-price ceiling and the
   anti-copy guard. Say plainly: settlement is not enabled yet and
   PFO/PFOs are internal points, not a currency.
6. **2:30–3:00 — Close.** Portal directory sweep (news, cyber
   defense, local data lab, Obsidian), honest status badges, and the
   call to action: open Foresight Paths in Pi Browser. End card with
   the production URL.

### Ka-only checklist — final, before 5 January 2027, 23:59 PST

Nothing below is done or claimed by this document. Each item needs
Ka's own Pi account / Pi Browser / Developer Web Console session.
Deadline: **5 Jan 2027 23:59 PST** (6 Jan 2027 07:59 UTC = 09:59
Asia/Amman). Per the Pi Next team Q&A (31 Dec 2026): the ecosystem
listing request submitted before the deadline is enough even if still
under review afterwards; multisig is not required — Ka's personal
Mainnet wallet may serve as the app wallet; KYC does not block entry
but the whole team needs full KYC for prizes; max 3 apps per user.

- [ ] **Ecosystem listing request** submitted from the Developer
      Portal in Pi Browser before the deadline.
- [ ] **Pi Next registration** in the Developer Web Console / hackathon
      tab for Ka and every team member; one member submits the app;
      final submission sent and its confirmation/receipt saved outside
      source control.
- [ ] **Full KYC** for Ka and the whole team (prizes).
- [ ] **PiNet integration**: exact assigned PiNet URL/subdomain
      confirmed live in the listing.
- [ ] **Demo video ≤3 minutes** recorded per the scenario above,
      public or unlisted, openable by judges without requesting access.
- [ ] **Listing assets**: English app name (not implying an official
      Pi product; URL not starting with "Pi"), trademark-compliant
      logo, accurate English description, genuine production
      screenshots/preview images, privacy policy URL
      (https://foresight-paths-mainnet.vercel.app/privacy).
- [ ] **Validation key + production URL** confirmed matching in the
      Developer Portal (https://foresight-paths-mainnet.vercel.app,
      `/validation-key.txt` live).
- [ ] **Real-phone Pi Browser test**: fresh sign-in, map pinch/expand,
      globe/flat toggle, marker tap — on Ka's actual device.
- [ ] **SoloHost** publication flow + exact SoloHost App ID, only if a
      SoloHost entry is also submitted.

## Update — 1 January 2027, phase 24 (main `fec0365`, PR #560–#565 merged)

This section supersedes every earlier source count and phase summary in
this document. Disaster sensing now runs on **thirteen** official free
sources: USGS, NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet (New Zealand),
INGV (Italy), BMKG (Indonesia), JMA (Japan), AFAD (Türkiye, 10th, #556),
Geoscience Australia (11th, #559), IMO Iceland (12th, #562) and
**NOA Greece (13th, #563)** — National Observatory of Athens FDSN event
text, official, free, no key, M4.0+ past 72h, origin times verified UTC
against EMSC, live-only, nothing stored in Supabase, deduplicated
against the other catalogues like every regional source. Any "nine",
"ten", "eleven" or "twelve" count above describes the older main named
in that section, not the current app. The demo scenario above still
works; read "eleven sources" in scene 2 as thirteen.

Also merged since the phase-23 section: marketplace owner management
and verified buy-intent requests (#560, intent only — `payable=false`,
settlement disabled, +15% ceiling, rent-instead tip), the Pi Next pack
and phone portal sweep (#561), and the buried/stale audit fixes with
the IMO source (#562: reputation newest-first with partial disclosure,
marketplace browse coverage, Obsidian source coverage, alert-center
priming, Kraken since-midnight-UTC window labelling), the phase-24b
buried/stale audit with NOA Greece (#563) and the phase-24a phone-map
fixes (#565). Phase 24c adds
intent-request lifecycle visibility for owner and requester (waiting /
acknowledged / declined / withdrawn / 14-day expiry, acknowledgement is
not an agreement, sale, rental or reservation); it needs the additive
Supabase migration `20270101160000` and an agent-workbench Edge deploy
before states are live, and until then the panel says so honestly.
Premium remains the one-time 0.0001 Pi / 30-day U2A pass. A2U, x402,
transfers, withdrawals, wallet signing, contract deployment and
marketplace settlement remain disabled; Link Sentinel sale remains
closed; chat is not live yet (Supabase OIDC + migrations + two-account
Pi Browser test); Hermes heartbeat proof still needs the owner's device
pairing; free AIS coverage is Finland / north Baltic only. PFO/PFOs are
internal in-app points only — not Pi, not an alternative currency, no
exchange rate. No Mainnet payment was executed for this update.

### Ka-only checklist — unchanged, before 5 January 2027, 23:59 PST

Nothing below is done or claimed by this document. Deadline:
**5 Jan 2027 23:59 PST** (6 Jan 2027 07:59 UTC = 09:59 Asia/Amman).
Per the Pi Next team Q&A (31 Dec 2026): the ecosystem listing request
submitted before the deadline is enough even if still under review
afterwards; multisig is not required — Ka's personal Mainnet wallet may
serve as the app wallet; KYC does not block entry but the whole team
needs full KYC for prizes; max 3 apps per user; PFO/PFOs points are
internal only and are not presented as an alternative currency.

- [ ] **Ecosystem listing request** submitted from the Developer
      Portal in Pi Browser before the deadline.
- [ ] **Pi Next registration** in the Developer Web Console / hackathon
      tab for Ka and every team member; one member submits the app;
      final submission sent and its confirmation/receipt saved outside
      source control.
- [ ] **Full KYC** for Ka and the whole team (prizes).
- [ ] **PiNet integration**: exact assigned PiNet URL/subdomain
      confirmed live in the listing.
- [ ] **Demo video ≤3 minutes** recorded per the scenario above
      (thirteen sources in scene 2), public or unlisted, openable by
      judges without requesting access.
- [ ] **Listing assets**: English app name (not implying an official
      Pi product; URL not starting with "Pi"), trademark-compliant
      logo, accurate English description, genuine production
      screenshots/preview images, privacy policy URL
      (https://foresight-paths-mainnet.vercel.app/privacy).
- [ ] **Validation key + production URL** confirmed matching in the
      Developer Portal (https://foresight-paths-mainnet.vercel.app,
      `/validation-key.txt` live).
- [ ] **Real-phone Pi Browser test**: fresh sign-in, map pinch/expand,
      globe/flat toggle, marker tap — on Ka's actual device.
- [ ] **SoloHost** publication flow + exact SoloHost App ID, only if a
      SoloHost entry is also submitted.

## Update — 1 January 2027, phases 27–28 (main `07f8e4d8`, PR #572–#574 merged)

This section supersedes every earlier phase summary in this document.
Disaster sensing still runs on **thirteen** official free sources (the
phase-24 list, NOA Greece 13th); a source that times out upstream is
labelled unavailable with its reason, never hidden or shown as zero.

Phase 27 merged: rent intent joined the buy-intent lifecycle with a
duplicate-active guard and waiting-oldest-first coverage (#572,
`payable=false`, settlement disabled, +15% ceiling, PFO/PFOs internal
points only); a build fingerprint (`/api/health` `build.sha`) plus
bounded source-fetch retries (#573); and phone/light fixes with
immutable vendor caching (#574). Live verification on 1 Jan 2027 proved
**SHA parity 3/3**: Vercel, Cloudflare Primary and Cloudflare Backup
all served `07f8e4d8cd51` at the latest main.

Phase 28c (marketplace/contracts): the intent-request lifecycle store
is **still not deployed** — Supabase migrations `20270101130000` and
`20270101160000` plus the agent-workbench Edge deploy remain pending,
so the server records no rent/buy intent and no owner sees one. The
panel now says so before any tap (Arabic/English, checking and
not-deployed states), the rent/buy buttons save an honestly labelled
**local draft on the user's device only** instead of implying
registration (not recorded, not owner-visible, not binding, no
payment/reservation/transfer, exportable/deletable, no uid or secret
stored), and owner listing actions carry a pre-tap warning that they
depend on the same pending Edge deploy. Package version deliberately
stays **2.1.6**: bumping it would let the release workflow publish a
GitHub Release automatically after deployment, which is an owner
decision; phase 27–28 work is recorded under CHANGELOG "Unreleased".

Unchanged gates: Premium is the one-time 0.0001 Pi / 30-day U2A pass;
A2U, x402, transfers, withdrawals, wallet signing, contract deployment
and marketplace settlement remain disabled; Link Sentinel sale remains
closed (backup/restore + Testnet 300 stroops + fee viability); chat is
not live yet (Supabase OIDC + migrations + two-account Pi Browser
test); Hermes heartbeat proof still needs the owner's device pairing
(do not install Hermes v0.23.6; test v1.1.2 only on a separate device);
free AIS coverage is Finland / north Baltic only. No Mainnet payment
was executed for this update.

### Ka-only checklist — unchanged, before 5 January 2027, 23:59 PST

Nothing below is done or claimed by this document: ecosystem listing
request submitted in Pi Browser before the deadline (under review
afterwards is acceptable; multisig not required, personal wallet may
serve); Pi Next / Developer Web Console registration for Ka and the
whole team with the final submission receipt saved; full team KYC
(prizes); PiNet exact URL/subdomain confirmed live; demo video
≤3 minutes (thirteen sources) openable by judges; English listing
name/description, trademark-compliant logo, genuine screenshots,
privacy policy URL; validation key + production URL match; real-phone
Pi Browser test; SoloHost publication + exact App ID only if also
entering SoloHost.

## Update — 2 January 2027, phases 28–33 + phase30c pack (main `fef2c268`; #583/#585/#586/#588/#589/#590/#592/#593 merged)

This section supersedes every earlier phase summary in this document.
It is a documentation/readiness pack only: no version bump (release is
an owner decision; version stays **2.1.6**), no Mainnet payment, and no
claim that any Ka-only item below is done. PR #583 (black-map fix:
local-first basemap, clustered pins/labels) has merged into main.
Production map and initial CSS/JavaScript assets returned HTTP 200 in
the web smoke audit; real-phone Pi Browser sign-in and gesture
acceptance remain owner-only checks. Phase 33 (#593) storage Option A
is code merged only: its three Supabase migrations were not applied,
the deployed indexer remains v13 with both cron jobs active, and no
archive/prune/delete operation has run. At the time of this audit, the
Vercel production alias served `cb9745ed` while deployment of
`fef2c268` was in progress, so Phase 33 activity-reader changes were
not yet verified live.

### What phases 28–33 changed (merged code, explicit activation gates)

- **Thirteen sources, honest aggregate (28a, #580):** top-level
  global-sense status derives from all thirteen official free disaster
  sources (USGS, NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet, INGV,
  BMKG, JMA, AFAD, Geoscience Australia, IMO Iceland, NOA Greece).
  `ok`/`live` only at 13/13 live; otherwise `partial`/`mixed` (or
  `unavailable` when nothing is served) with a per-source summary.
  Regional catalogues serve a bounded (≤6h) stale-if-error fallback
  labelled `cached` with capture time; a cold instance still reports
  unavailable. No invented records, no extra storage.
- **Visibility-aware polling (28b, #578):** hidden/offline tabs make no
  requests and keep no timers; return/reconnect refreshes only when
  due; failures back off 2x/4x (capped) and reset on success. Live
  intervals and freshness labels unchanged — this protects free-tier
  quotas without making data look fresher than it is.
- **Local intent drafts (28c, #575):** the recorded rent/buy intent
  store is still undeployed (migrations `20270101130000` +
  `20270101160000` + agent-workbench Edge deploy pending), so the
  panel declares that before any tap and rent/buy saves a device-only
  local draft: not recorded, not owner-visible, not binding, no
  payment/reservation/transfer, exportable/deletable, no Pi uid or
  secret stored. Privacy copy now discloses this in all five locales
  (phase30c also fixed ar/fr/id/vi privacy text that wrongly said Pi
  payments were disabled — Premium U2A is open).
- **Map convergence desk (29b, #579):** searchable layers, category
  toggles, age filter, phone-readable clustering, rich signal detail
  (source, event/fetch time, age, https source link, nearby context)
  and a convergence tab grouping spatially/temporally close signals
  from independent source families (seismic catalogues = one family).
  The attention index is declared and uncalibrated — never a
  probability. No explosion/conflict layer is claimed: no licensed
  official free feed is connected, and the UI says so.
- **Performance (29c, #581):** compacted news/observatory payloads
  (−47%/−28% raw on captured live payloads), labelled stale-if-error,
  human wording instead of raw source codes, Arabic news line built
  only from carried fields (no invented translation), phone-readable
  graphs with touch alternatives and reduced-motion support, and the
  forecast request-body overflow fixed with a human 413 message.
- **User language (29a, #584):** honest empty states, navigation
  search and wallet reveal in plain user language; developer terms
  stay out of user surfaces.
- **News quality (#588/#589):** title-based duplicate filtering and
  conservative category classification; no source record or translation
  is fabricated.
- **Edge-cache safety (#585/#590):** allowlisted public GET caching;
  responses with `Vary` bypass shared storage rather than losing their
  representation contract.
- **Hermes readiness (#586):** paired-device state is distinct from
  fresh signed-heartbeat liveness; this does not prove the owner's local
  device is paired, and remote execution remains disabled.
- **Phase 33 storage Option A (#593):** Horizon-first activity reader,
  daily aggregates and archive/prune tooling are merged as code only.
  No production Supabase migrations are applied; the deployed indexer
  remains v13 with both cron jobs active; no raw rows have been deleted.

### Feature matrix (current, honest)

| Surface | State | Evidence / limit |
|---|---|---|
| One map: events / aircraft / vessels + globe | Live | 13 disaster sources; free AIS = Finland/north Baltic only; cached/unavailable labelled |
| Convergence desk | Live | Independent-family grouping; index uncalibrated, not a probability |
| News + Arabic line | Live | Compact payload; original title labelled with its language |
| Pi sign-in | Live | Official SDK, server-verified; fresh Pi Browser test is Ka's |
| Premium pass | Open | One-time 0.0001 Pi / 30 days U2A, manual renewal; no payment run for this pack |
| Wallet portal | Live, read-only | Balance/recent activity from Horizon; no signing/transfer |
| Pi Mainnet observatory + dollar-stress | Live | Descriptive indicators with sources/freshness, not predictions |
| Marketplace intent private\|rent\|sale | Intent + local drafts only | Settlement/sale disabled; +15% ceiling; PFO/PFOs internal points only |
| Link Sentinel | Closed | Backup/restore #420 + Testnet acceptance + fee viability gates |
| Community chat | Not live | OIDC + migrations + two-account Pi Browser test |
| Hermes pairing heartbeat | Not proven | Needs Ka's device pairing from his session |
| A2U / x402 / transfers / signing / contract deploy | Disabled | No enabling path used; x402 Testnet-only topic |
| Polling / performance | Live | Visibility-aware; live intervals unchanged |

### Demo video — timed script (≤3:00, live features only)

Record portrait on Ka's real phone in Pi Browser. Show only what
production serves that day; do not show chat, Link Sentinel purchase,
A2U/x402, transfers, settlement or recorded intent as working. If
#583 has not merged by recording day, avoid lingering on basemap
tiles/labels and keep the map scenes on markers/layers that render.

| Time | Scene | Narration (EN, ~430 words total) |
|---|---|---|
| 0:00–0:20 | Home + one map | "Pioneers need one honest place to see world events, Pi Mainnet activity and their own tools — without fake numbers. This is Foresight Paths Observatory." |
| 0:20–0:55 | Map layers, globe/flat, marker tap, source status | "One map, thirteen official free disaster sources, plus news, aircraft and vessels where free coverage exists. A cached or unavailable source is labelled — never shown as a live zero." |
| 0:55–1:20 | Convergence desk: search, layer toggle, group detail | "The convergence desk groups nearby signals from independent source families, with source and time on every signal. Its attention index is declared and uncalibrated — it is not a probability." |
| 1:20–1:50 | Pi sign-in, wallet (read-only), Premium terms | "Sign-in uses the official Pi SDK, verified on the server. The wallet reads real balance and activity from Horizon, read-only. Premium is an optional one-time 0.0001 Pi pass for thirty days, manually renewed." |
| 1:50–2:15 | Pi observatory + dollar-stress | "The Pi Mainnet observatory shows network velocity and recent operations, beside a descriptive dollar-stress indicator with its sources and freshness." |
| 2:15–2:45 | Marketplace intent + phone preview + local draft label | "Creators declare private, rent or sale intention under a plus-fifteen-percent price ceiling, with an anti-copy guard. Settlement is not enabled yet, PFO points are internal only, and an interest draft stays on your device." |
| 2:45–3:00 | Portals sweep + end card with production URL | "News, cyber defense, local data lab and Obsidian — honest status on every surface. Open Foresight Paths in Pi Browser." |

### Assets / screenshots checklist (capture genuine production only)

Existing in-repo assets: `public/foresight-paths-observatory.webp`
(256×256, manifest icon) and `public/logo.svg`. Whether they satisfy
Pi trademark/listing size rules is Ka's confirmation in the portal —
do not upscale-and-claim; export a larger PNG from the SVG only if
the portal asks, and check it visually first.

Capture on the real phone in Pi Browser, portrait, no mockups, no
personal balance/username visible (crop or use a clean state):

1. Home with the one map and live markers (hero shot).
2. Map layer toggles (events/aircraft/vessels) + globe/flat control.
3. Disaster marker detail with source + time + source-status list.
4. Convergence desk group detail (families + declared index).
5. News panel with Arabic line + labelled original title.
6. Wallet portal read-only state (hide amounts) + Premium terms.
7. Pi Mainnet observatory (velocity + recent operations).
8. Marketplace phone preview card + local-draft honesty label.
9. Portals directory sweep.
10. Privacy page header (proves the listing privacy URL resolves).

### Copy-ready submission text (English; paste, then Ka reviews)

App name: `Foresight Paths Observatory`

Tagline: `Explore Insights and Discover New Paths`

Short description:
`A Pi-first observatory: one honest live map of world events from thirteen official free sources, Pi Mainnet activity, and a creator catalogue for AI agents and contract drafts — with source, time and freshness on everything.`

Long description:
`Foresight Paths Observatory gives Pioneers one place to follow world events and Pi Mainnet activity without fake numbers. One map combines disaster events from thirteen official free sources (USGS, NASA EONET, GDACS, EMSC, NOAA, GeoNet, INGV, BMKG, JMA, AFAD, Geoscience Australia, IMO Iceland and NOA Greece) with news, markets, aircraft and vessels where free coverage exists; a cached or unavailable source is labelled as such, never shown as a live zero. The convergence desk groups nearby signals from independent source families with a declared, uncalibrated attention index — not a probability. Sign-in uses the official Pi SDK with server-side verification. The wallet portal reads real Pi balance and recent activity from Horizon, read-only: no signing, no transfers. Premium is an optional one-time 0.0001 Pi pass for 30 days with manual renewal and no automatic recurring charge. Creators declare private, rent or sale intention for AI-agent and smart-contract drafts under a +15% reference-price ceiling with an anti-copy guard; marketplace settlement is not enabled yet, and PFO/PFOs are internal in-app points only — not Pi, not an alternative currency, with no exchange rate, transfer or withdrawal. Community chat and Link Sentinel sale remain closed behind their safety gates and are labelled as such in the app. The app never asks for a wallet passphrase.`

URLs: app `https://foresight-paths-mainnet.vercel.app` · privacy
`https://foresight-paths-mainnet.vercel.app/privacy` · whitepaper
`https://foresight-paths-mainnet.vercel.app/whitepaper` · guide
`https://foresight-paths-mainnet.vercel.app/guide`

### Ka-only gates — final, before 5 January 2027, 23:59 PST

Nothing below is done or claimed by this document. Deadline
**5 Jan 2027 23:59 PST** (6 Jan 2027 07:59 UTC = 09:59 Asia/Amman).
Per the Pi Next team Q&A: the ecosystem listing request submitted
before the deadline is enough even if still under review afterwards;
multisig is not required — Ka's personal Mainnet wallet may serve;
KYC does not block entry but the whole team needs full KYC for
prizes; max 3 apps per user; PFO/PFOs are internal points only.

- [ ] **Ecosystem listing request** from the Developer Portal in Pi
      Browser before the deadline.
- [ ] **Registration**: Pi Next / Developer Web Console for Ka and
      every team member; one member submits the app.
- [ ] **Full KYC** for Ka and the whole team (prizes).
- [ ] **PiNet**: exact assigned PiNet URL/subdomain confirmed live.
- [ ] **Demo video ≤3:00** per the timed script above, public or
      unlisted, openable by judges without requesting access.
- [ ] **Screenshots + logo**: genuine captures per the assets list;
      trademark-compliant logo confirmed in the portal preview.
- [ ] **Validation key + production URL** match confirmed in the
      Developer Portal (`/validation-key.txt` live at the root).
- [ ] **Real-phone Pi Browser test**: fresh sign-in, map
      pinch/expand, globe/flat, marker tap, convergence desk.
- [ ] **Final submission** sent in the Developer Web Console;
      confirmation/receipt saved outside source control.
- [ ] **SoloHost** publication + exact App ID, only if also entering
      SoloHost. **Release/version bump** remains Ka's decision.

## Update — 2 January 2027 evening (main `8f8e20fe`; #598/#594 merged)

GitHub `main` is `8f8e20fe`; #598 (kind-specific map clusters and source
provenance) merged as `db725e77`, and #594 (Pi Next readiness assertion)
merged next. Live `/api/health` checks at 18:52–18:54 UTC showed Vercel
Production on `db725e7730cf` and Cloudflare Backup on `8f8e20fe669b`, both
`operational_with_restricted_features`. The recorded Cloudflare Primary
workers.dev route returned HTTP 404 in this check and is not claimed live
until its route/deployment is re-verified. PR #597 remains open and unmerged;
no Supabase migration, data deletion or payment/subscription change was made.
Real-phone Pi Browser map acceptance and all Ka-only Pi Next gates remain open.
