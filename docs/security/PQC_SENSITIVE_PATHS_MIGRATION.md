# Post-Quantum Cryptography Readiness for Sensitive Foresight Paths

## Status

This document is a migration and integration plan, **not a claim that Foresight Paths currently performs post-quantum encryption or signatures**. No PQC primitive, wallet signing flow, Pi Mainnet transaction format, or Soroban contract signature scheme is changed by this readiness work.

The application currently relies on the supported Pi/Stellar ecosystem for chain transactions and on existing HTTPS, server-side secret handling, and application authentication for service traffic. App-layer PQC must not be confused with changing blockchain transaction signatures.

## Standards baseline

Use finalized NIST standards as the implementation baseline:

- **FIPS 203 / ML-KEM**: key encapsulation / shared-secret establishment. It does not authenticate a remote party by itself.
- **FIPS 204 / ML-DSA**: general-purpose post-quantum digital signatures.
- **FIPS 205 / SLH-DSA**: hash-based signature alternative, potentially useful for long-lived software or artifact signing where signature size and performance are acceptable.
- **NIST IR 8547**: transition guidance and migration inventory; do not wait until the final deprecation date to protect high-value data.

Official references:
- NIST PQC standards: https://csrc.nist.gov/projects/post-quantum-cryptography
- FIPS 203: https://csrc.nist.gov/pubs/fips/203/final
- NIST IR 8547: https://csrc.nist.gov/pubs/ir/8547/ipd

## Sensitive path inventory

| Path | Data / trust boundary | Migration priority | Required design |
|---|---|---|---|
| Pi authentication and access tokens | Bearer credentials, session identity | High | Keep existing Pi verification; do not replace identity with an unauthenticated KEM result. |
| Supabase service credentials | Database privileged access | High | Continue server-only secret storage, key rotation, least privilege, and never expose service keys in browser bundles. |
| Link Analyzer / AI roadmap requests | User-submitted URL and derived reports | Medium | TLS remains required; consider app-layer encryption for stored private reports only if key ownership, recovery, and retention are defined. |
| Agent bundles, creator IP, and contract source drafts | Potentially confidential code and ownership metadata | High | Encrypt sensitive stored artifacts with envelope encryption and auditable key rotation; PQC key establishment is a future provider-backed option. |
| PFO wallet ledger and rental entitlements | Financial records and authorization state | High | Keep database authorization and ledger integrity controls. PQC cannot replace idempotency, transaction isolation, owner consent, or fraud checks. |
| Governance proposal artifacts | Approval records and potential execution intent | High | Separate vote signatures, identity verification, and execution authorization. Do not auto-execute based on cryptographic key exchange or an unreviewed ballot. |
| Pi Mainnet / Soroban transaction signatures | Consensus and network transaction format | Protocol dependent | Do not substitute a custom PQ signature into Stellar/Pi transaction signing. Wait for official protocol/SDK support and a coordinated migration. |

## Safe integration architecture

1. **Crypto-agility inventory**: record protocol, key owner, algorithm, key identifier, rotation date, and data lifetime. Never store secret key material in this registry.
2. **Provider abstraction**: app-layer services may select a supported cryptographic provider by versioned suite identifier. The application must not implement ML-KEM/ML-DSA math itself.
3. **Hybrid transport pilot**: where both endpoints and TLS providers support it, evaluate standards-based hybrid key exchange through the platform's TLS stack. Keep certificate and hostname validation intact; do not hand-roll a hybrid combiner.
4. **Envelope encryption for stored data**: use a random data-encryption key with an authenticated symmetric cipher; wrap that key through a supported KMS/provider. Preserve key recovery and rotation paths before encrypting production data.
5. **Signature migration**: evaluate ML-DSA or SLH-DSA for app-signed artifacts only after all verifiers, key custody, revocation, and wire formats are ready. Stateful hash-based schemes require strict one-time-signature index management.
6. **Compatibility gates**: use feature flags for non-production pilots, versioned ciphertext/signature formats, and dual verification only when the implementation is reviewed. Never silently downgrade a failed PQC negotiation.
7. **Test and audit**: require known-answer tests from the selected provider, tamper detection, downgrade tests, key rotation/recovery tests, fuzzing, performance/size measurement, and independent security review.

## Release gates

- [ ] Identify actual sensitive data that needs confidentiality beyond its retention lifetime.
- [ ] Choose a maintained implementation with a documented standards conformance and security review; check provider/platform support.
- [ ] Define key ownership, KMS/HSM support, recovery, revocation, and incident response.
- [ ] Confirm both endpoints or all artifact verifiers support the selected format.
- [ ] Complete interoperability, downgrade, rotation, backup/restore, and load tests.
- [ ] Obtain explicit owner approval before enabling any production crypto flag.
- [ ] Document exactly which data paths are protected and which remain classical or protocol-controlled.

## Non-goals

- No custom cryptographic primitive or homemade hybrid scheme.
- No claim that Pi Mainnet, Pi Browser, Stellar, or Soroban transaction signatures are post-quantum.
- No automatic re-encryption, wallet key rotation, signing, or transaction execution.
- No secret keys or tokens in source code, client bundles, logs, or reports.
