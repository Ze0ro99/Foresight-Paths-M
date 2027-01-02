# Pi Next 2026 — Mainnet Readiness Checklist

**Application:** Foresight Paths Observatory  
**Production app:** https://foresight-paths-mainnet.vercel.app  
**Repository:** https://github.com/Ze0ro99/Foresight-Paths-M  
**Last technical audit:** 2 January 2027 (Asia/Amman; Mainnet `fef2c268`); owner-only Pi Browser and Developer Portal actions remain unverified until performed by the app owner.

This checklist separates repository evidence from actions that only the app owner can complete in Pi Browser and the Pi Developer Portal. Passing the technical checks does not mean the Pi Core Team has approved an ecosystem listing or accepted a hackathon submission.

Official references:
- Pi Next: https://minepi.com/pi-next/
- Pi Next registration: https://developers.minepi.com/hackathon/register
- Mainnet production access: https://developers.minepi.com/docs/build-first-app/Production
- Mainnet listing requirements: https://developers.minepi.com/docs/build-first-app/MainnetListing

## 1. Mainnet production integration

- [x] Separate Mainnet repository and Supabase project are in use; no Testnet payment ledger is reused.
- [x] Production Pi SDK configuration uses `sandbox: false`.
- [x] Pi SDK script is included in the production app.
- [x] Normal sign-in uses Pi Authentication SDK; backend identity verification uses Pi Platform API `GET /v2/me`.
- [x] Root `/validation-key.txt` endpoint responds with plain text in production.
- [x] Mainnet U2A payment flow is configured and the production readiness endpoint reports at least one completed Mainnet payment read back from Pi.
- [x] Server-side payment lifecycle and private ledger are configured; no payment completion is inferred from a browser callback alone.
- [ ] Owner verifies the exact validation key in the Pi Developer Portal and records the successful portal result.
- [ ] Owner confirms the exact Mainnet production URL in the portal and the app wallet. (Incoming Multisig approval is NOT required to submit per the 31 Dec 2026 Pi Next team Q&A; the owner's personal Mainnet wallet may serve.)
- [ ] Owner tests a fresh Pi Browser sign-in, refresh, logout, invalid/expired token rejection, and current visitor identity. The runtime readiness field for the current visitor is not proof of identity.
- [ ] Owner confirms app listing/KYC requirements in the Pi Developer Portal; no Pi Core Team approval is claimed by this checklist.

## 2. Mainnet payments and economic boundaries

Production readiness snapshot:
- U2A checkout: enabled.
- Price: **0.0001 Pi** (1,000 stroops).
- Benefit: **one-time 30-day pass with manual renewal**.
- Native recurring subscriptions: disabled.
- A2U payouts, outgoing transfers, user wallet signing, and x402 settlement: disabled.
- Agent workbench: read-only simulation; external actions disabled.
- Micro-economy: simulation only; live balances, transfers, and Pi settlement disabled.

Read-only financial reconciliation on 29 December 2026:
- 17 completed Mainnet subscription payments; 17 unique payment IDs and 17 unique transaction IDs.
- 17 matching private journal transactions and 34 balanced debit/credit entries.
- 14 active entitlements linked to the latest recorded payment of each paid owner.
- 8 payment intents remain `approved`; they are not completed payments and must not grant entitlements.
- 9/17 payments currently have matching auxiliary chain-provenance receipt rows. Reconcile the remaining 8 against authoritative Pi evidence before changing records.
- 9 outage-recovery gift records of 3 days already exist. Do not grant duplicates.

No financial database writes, payment retries, or entitlement mutations were performed during this audit.

## 3. App utility and user experience

- [x] Public news, hazards, CISA KEV, and global observation cache are populated.
- [x] Map overlays expose per-source status and last update instead of claiming complete global coverage.
- [x] Public health, Pi verification, feature-readiness, heartbeat, and validation-key endpoints respond successfully.
- [x] The 4D renderer now stays static until measured Pi Mainnet ledger cadence is available; no fallback proxy pulse is shown.
- [x] Obsidian Canvas and observation-summary exports remain available without enabling agents or financial actions.
- [ ] Re-run responsive, accessibility, Pi Browser embedding, keyboard, and RTL/LTR checks on the exact production commit.
- [ ] Capture genuine screenshots from the production app; do not use mockups as evidence.
- [ ] Review privacy policy, terms, contact route, retention, and complaint/appeal processes before listing.

## 4. Owner actions in Pi Developer Portal

- [ ] Upload the approved app icon/logo and confirm its preview.
- [ ] Verify the exact production HTTPS URL and keep `validation-key.txt` at the domain root.
- [ ] Confirm the intended app wallet is attached to this Mainnet app. (Multisig approval is not required to submit — 31 Dec 2026 team Q&A.)
- [ ] Run a fresh Pi Browser authentication test against the registered production domain.
- [ ] Complete the Developer Portal checklist and request ecosystem listing when all in-app interactions are functional.
- [ ] Ensure all monetized transactions are Pi-only and occur within the Pi app flow; do not present USD checkout.
- [ ] Confirm developer KYC and all team-member registration requirements in the Portal.

## 5. Pi Next submission

- [ ] Confirm the current Pi Next schedule and submission window in the official portal; do not assume this checklist itself registers the team.
- [ ] Register the project and every required team member in the Pi Next Hackathon tab.
- [ ] Prepare the final app description, problem statement, architecture, Pi utility, and evidence of real usage.
- [ ] Capture genuine Pi Browser screenshots and prepare a public demo video no longer than 3 minutes.
- [ ] Submit the app in the Developer Web Console before the portal's current deadline. The previously published target was **January 5, 2027, 11:59 PM PST (January 6, 2027, 07:59 UTC)**; verify it has not changed before submission.
- [ ] Save the portal confirmation and submission identifier outside source control.

## 6. Cloudflare backup, Hermes, and agent safety

- [x] Independent private D1 database exists and PR #485 has been merged to bind the backup Worker to it in repository configuration.
- [x] Shared public-content D1 cache remains shared.
- [x] Primary and backup deploy workflows retain manual promotion gates.
- [ ] Confirm the post-CI workflow_run promotes the primary and backup Worker only after exact-SHA candidate smoke checks pass.
- [ ] Verify the deployed backup Worker is bound to the independent private D1 and still reads the shared public cache.
- [ ] Verify rollback to the last stable Worker version.
- [x] Cloud-agent and Hermes-facing features remain fail-closed / read-only in production.
- [ ] Publish and validate a versioned SoloHost image and its required manifests before any public listing.
- [ ] Never mount payment keys, Supabase elevated credentials, Pi server keys, wallet seeds, or user session tokens into Hermes.

## Current release status

- `v2.1.0` is already published.
- The live Vercel production deployment was `READY` for the previously audited `main` commit. The release workflow is configured to build and smoke-test the exact successful Mainnet CI SHA before promoting production domains.
- PR #485 was merged to `main` to isolate the backup Worker's private D1 binding. Its push-triggered Cloudflare deploy jobs completed with production steps skipped because the production promotion is manual; this is not a Worker deployment.
- The backup Worker promotion is now scheduled by the successful exact-main-CI workflow_run gate; confirm its run and post-deploy binding/smoke evidence before calling the backup isolated.
- Pi Mainnet U2A is operational, but fresh visitor authentication and Developer Portal validation/listing approval remain owner-side gates.
- The 4D visualization must not animate from proxy values; it is paused until verified Mainnet ledger-cadence samples arrive.

## 7. Owner items at 1 January 2027 (main `35e9972`, PR #550–#552)

Live-verified 2027-01-01: production `/`, `/portals`,
`/portals/agent-marketplace`, `/portals/agent-contract-studio`,
`/portals/wallet`, `/portals/hermes`, `/portals/pi-mainnet-observatory`
and `/validation-key.txt` HTTP 200; `/api/global-sense` `status: ok`,
all nine disaster sources `ok` (USGS, NASA EONET, GDACS, EMSC, NOAA,
GeoNet, INGV, BMKG, JMA; regional four are live-only, no Supabase
storage). Listing intent `private | rent | sale` is intent only —
settlement/sale disabled, no payment, ownership transfer or profit
promise; PFO/PFOs internal points only, not Pi, not an alternative
currency; reference prices capped at +15% over estimated cost. A2U,
x402, transfers, withdrawals, wallet signing and contract deployment
remain disabled; no Mainnet payment was executed for this update.
Chat, Link Sentinel sale, Hermes pairing heartbeat, real-phone/Pi
Browser visual acceptance and Supabase migration `20270101040000`
application remain gated/unproven — not claimed live.

Deadline **5 January 2027, 23:59 PST** (6 Jan 2027, 07:59 UTC).
Submitting the ecosystem listing request before the deadline is enough
even if still under review afterwards (Pi Next team Q&A, 31 Dec 2026).

Owner-only, none verified complete here:

- [ ] Ecosystem listing request submitted in Pi Browser Developer Portal
      before the deadline (under-review status afterwards is acceptable).
- [ ] Pi Next / Developer Web Console registration for owner + every
      team member; one member submits the app (max 3 apps per user).
- [ ] Full KYC for owner and whole team (needed for prizes).
- [ ] PiNet exact URL/subdomain confirmed live.
- [ ] Public demo video ≤3 minutes, openable by judges without access
      requests, showing app/UI/audience/problem/Pi integration.
- [ ] English name, trademark-compliant logo, English description,
      genuine production screenshots, privacy policy URL.
- [ ] Validation-key match + production URL confirmed in portal; fresh
      Pi Browser sign-in tested on the owner's real phone.
- [ ] Final submission sent and confirmation/receipt saved outside
      source control.

## 8. Phase 23 update — 1 January 2027 (main `1115dcbb`, PR #557–#559)

This section supersedes every earlier disaster-source count in this
checklist. Disaster sensing now runs on **eleven** official free
sources: USGS, NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet, INGV,
BMKG, JMA, AFAD (Türkiye, 10th) and **Geoscience Australia (11th,
#559)** — WFS GeoJSON, no key, M4.0+ past 72h, live-only, no
Supabase storage, deduplicated like the other regional catalogues.

Live-verified 2027-01-01: production `/`, `/portals`,
`/portals/wallet`, `/portals/agent-marketplace`, `/portals/hermes`,
`/portals/pi-mainnet-observatory`, `/whitepaper`, `/guide`,
`/privacy` and `/validation-key.txt` HTTP 200; `/api/global-sense`
`status: partial`, eleven sources present — ten `ok` (including
Geoscience Australia `ga`) and NASA EONET `cached`, labelled
honestly in-app. Also live: pre-publish phone listing preview
(#557), hydration #418 root fix + 44px phone targets (#558),
buried-signal refresh audit (#559). Premium U2A pass open
(0.0001 Pi / 30 days); A2U, x402, transfers, signing, contract
deployment and marketplace settlement disabled; Link Sentinel sale
closed; chat not live (OIDC); Hermes heartbeat needs owner pairing;
AIS free coverage Finland / north Baltic only. No Mainnet payment
was executed for this update. The ≤3-minute demo scenario using only
live features is in `PI_NEXT_SUBMISSION_2027.md` (phase 23 section).

Deadline **5 January 2027, 23:59 PST** (6 Jan 2027, 07:59 UTC).
Ka-only, none verified complete here:

- [ ] Ecosystem listing request in Pi Browser Developer Portal before
      the deadline (under-review afterwards is acceptable; multisig
      not required, personal wallet may serve).
- [ ] Pi Next / Developer Web Console registration for Ka + team; one
      member submits; final submission + receipt saved.
- [ ] Full KYC for Ka and whole team (prizes).
- [ ] PiNet exact URL/subdomain confirmed live.
- [ ] Demo video ≤3 minutes per the phase-23 scenario, openable by
      judges without access requests.
- [ ] English name/description, trademark-compliant logo, genuine
      production screenshots, privacy policy URL.
- [ ] Validation-key match + production URL in portal; fresh Pi
      Browser sign-in + map-gesture test on Ka's real phone.
- [ ] SoloHost publication + exact App ID, only if also entering
      SoloHost.

## 9. Phase 24 update — 1 January 2027 (main `fec0365`, PR #560–#565)

This section supersedes every earlier disaster-source count in this
checklist. Disaster sensing now runs on **thirteen** official free
sources: USGS, NASA EONET, GDACS, EMSC, NOAA NWS, GeoNet, INGV, BMKG,
JMA, AFAD (Türkiye, 10th), Geoscience Australia (11th, #559),
IMO Iceland (12th, #562) and **NOA Greece (13th, #563)** — National
Observatory of Athens FDSN event text, official, free, no key, M4.0+
past 72h, origin times verified UTC against EMSC, live-only, no
Supabase storage, deduplicated. Also merged: marketplace owner
management + verified buy-intent requests (#560, intent only,
`payable=false`, settlement disabled, +15% ceiling), Pi Next pack +
phone sweep (#561), buried/stale audit fixes (#562, #563), phone-map
fixes (#565). Phase 24c adds
intent-request lifecycle states for owner/requester (waiting /
acknowledged / declined / withdrawn / 14-day expiry; acknowledgement is
not an agreement) pending additive migration `20270101160000` +
agent-workbench Edge deploy — not claimed live until then. Premium
U2A pass open (0.0001 Pi / 30 days); A2U, x402, transfers, signing,
contract deployment and marketplace settlement disabled; Link Sentinel
sale closed; chat not live (OIDC); Hermes heartbeat needs owner
pairing; AIS free coverage Finland / north Baltic only; PFO/PFOs are
internal points only, not an alternative currency. No Mainnet payment
was executed for this update. The ≤3-minute demo scenario is in
`PI_NEXT_SUBMISSION_2027.md` (read thirteen sources in scene 2).

Deadline **5 January 2027, 23:59 PST** (6 Jan 2027, 07:59 UTC).
Ka-only, none verified complete here:

- [ ] Ecosystem listing request in Pi Browser Developer Portal before
      the deadline (under-review afterwards is acceptable; multisig
      not required, personal wallet may serve).
- [ ] Pi Next / Developer Web Console registration for Ka + team; one
      member submits; final submission + receipt saved.
- [ ] Full KYC for Ka and whole team (prizes).
- [ ] PiNet exact URL/subdomain confirmed live.
- [ ] Demo video ≤3 minutes per the scenario (thirteen sources),
      openable by judges without access requests.
- [ ] English name/description, trademark-compliant logo, genuine
      production screenshots, privacy policy URL.
- [ ] Validation-key match + production URL in portal; fresh Pi
      Browser sign-in + map-gesture test on Ka's real phone.
- [ ] SoloHost publication + exact App ID, only if also entering
      SoloHost.

## 10. Phases 27–28 update — 1 January 2027 (main `07f8e4d8`, PR #572–#574)

Supersedes earlier phase summaries. **Thirteen** official free
disaster sources (NOA Greece 13th); an upstream timeout is labelled
unavailable with its reason, never hidden. Phase 27: rent intent in
the lifecycle with duplicate guard (#572, `payable=false`, settlement
disabled, +15% ceiling, PFO internal points only), build fingerprint
+ bounded source retries (#573), phone/light + immutable vendor cache
(#574). **SHA parity proven live 3/3** on 1 Jan 2027: Vercel,
Cloudflare Primary and Backup all served `07f8e4d8cd51`.

Phase 28c: the intent lifecycle store is **still not deployed**
(migrations `20270101130000` + `20270101160000` + agent-workbench
Edge deploy pending) — no rent/buy intent is recorded server-side and
no owner sees one. The panel declares this before any tap (ar/en);
rent/buy buttons save a device-only **local draft** (not recorded,
not owner-visible, not binding, exportable/deletable, no uid/secret),
and owner actions warn pre-tap about the pending Edge deploy. Version
stays **2.1.6** on purpose: a bump would auto-publish a GitHub
Release after deployment, an owner decision; work is under CHANGELOG
"Unreleased". Premium U2A pass open (0.0001 Pi / 30 days); A2U, x402,
transfers, signing, contract deployment and marketplace settlement
disabled; Link Sentinel sale closed; chat not live (OIDC); Hermes
heartbeat needs owner pairing (do not install v0.23.6; test v1.1.2 on
a separate device); AIS free coverage Finland / north Baltic only.
No Mainnet payment was executed for this update.

Deadline **5 January 2027, 23:59 PST** (6 Jan 2027, 07:59 UTC).
Ka-only, none verified complete here:

- [ ] Ecosystem listing request in Pi Browser Developer Portal before
      the deadline (under-review afterwards is acceptable; multisig
      not required, personal wallet may serve).
- [ ] Pi Next / Developer Web Console registration for Ka + team; one
      member submits; final submission + receipt saved.
- [ ] Full KYC for Ka and whole team (prizes).
- [ ] PiNet exact URL/subdomain confirmed live.
- [ ] Demo video ≤3 minutes per the scenario (thirteen sources),
      openable by judges without access requests.
- [ ] English name/description, trademark-compliant logo, genuine
      production screenshots, privacy policy URL.
- [ ] Validation-key match + production URL in portal; fresh Pi
      Browser sign-in + map-gesture test on Ka's real phone.
- [ ] SoloHost publication + exact App ID, only if also entering
      SoloHost.

## 11. Phases 28–33 + phase30c pack — 2 January 2027 (main `fef2c268`; #583/#585/#586/#588/#589/#590/#592/#593 merged)

Supersedes earlier phase summaries. Thirteen official free disaster
sources with honest aggregate status (28a: `ok` only at 13/13 live,
regional stale-if-error labelled `cached` ≤6h); visibility-aware
polling with unchanged live intervals (28b); device-only local
rent/buy intent drafts while the recorded store is undeployed (28c —
migrations `20270101130000`/`20270101160000` + Edge deploy pending,
drafts not recorded/owner-visible/binding, no uid/secret);
convergence desk over independent source families with a declared
uncalibrated index, never a probability (29b); compacted
news/observatory payloads, Arabic news line from carried fields only,
phone graphs (29c); user-language empty states, nav search, wallet
reveal (29a). Phase30c fixed ar/fr/id/vi privacy copy that wrongly
said Pi payments were disabled (Premium U2A is open: one-time
0.0001 Pi / 30 days, manual renewal), disclosed local drafts in all
five privacy locales, and aligned the whitepaper page + guide basics
with the thirteen sources / convergence / local-draft reality.
PR #583 (black-map basemap/pins/labels) is merged; production web
smoke verified the map portal and initial assets, while real-phone
Pi Browser acceptance remains owner-only. Phase 33 (#593) code is
merged but not activated: no Supabase migrations applied, indexer v13
and cron jobs remain active, and no archive/prune/delete was run. Version stays
**2.1.6**; a bump/release is Ka's decision. A2U, x402, transfers,
signing, contract deployment and marketplace settlement disabled;
Link Sentinel sale closed; chat not live (OIDC + two-account test);
Hermes heartbeat needs Ka's pairing; AIS free coverage Finland /
north Baltic only; PFO/PFOs internal points only. No Mainnet payment
was executed for this pack. Timed ≤3:00 demo script, assets/
screenshots list and copy-ready English submission text are in
`PI_NEXT_SUBMISSION_2027.md` (phase30c section).

Deadline **5 January 2027, 23:59 PST** (6 Jan 2027, 07:59 UTC).
Ka-only, none verified complete here:

- [ ] Ecosystem listing request in Pi Browser Developer Portal before
      the deadline (under-review afterwards is acceptable; multisig
      not required, personal wallet may serve).
- [ ] Pi Next / Developer Web Console registration for Ka + team; one
      member submits; final submission + receipt saved.
- [ ] Full KYC for Ka and whole team (prizes).
- [ ] PiNet exact URL/subdomain confirmed live.
- [ ] Demo video ≤3:00 per the phase30c timed script, openable by
      judges without access requests.
- [ ] Genuine screenshots per the phase30c assets list +
      trademark-compliant logo confirmed in portal preview; English
      name/description (copy-ready text in the submission doc),
      privacy policy URL.
- [ ] Validation-key match + production URL in portal; fresh Pi
      Browser sign-in + map/convergence test on Ka's real phone.
- [ ] SoloHost publication + exact App ID, only if also entering
      SoloHost.

## 12. Evening live check — 2 January 2027 (main `8f8e20fe`)

- [x] #598 map cluster/provenance fix merged (`db725e77`) and present in
      the Vercel Production build reported by `/api/health`.
- [x] #594 Pi Next readiness assertion merged; GitHub `main` is `8f8e20fe`.
- [x] Cloudflare Backup `/api/health` reports `build.sha=8f8e20fe669b`.
- [ ] Cloudflare Primary route/deployment re-verified (recorded workers.dev
      root and `/api/health` returned HTTP 404 in the evening check).
- [ ] Real-phone Pi Browser visual map acceptance by Ka.
- [ ] #597 remains open/unmerged until backup/restore, aggregate
      reconciliation and owner approval gates are satisfied.
