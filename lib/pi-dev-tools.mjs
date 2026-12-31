// Pi developer tools — public, read-only helpers.
//
// This surface is for any Pi developer, not an internal workboard: it checks
// the public domain validation key, shows public Mainnet heartbeat state,
// previews network/platform fees, and links the official Pi documentation.
// It never asks for, stores, or displays secrets (API keys, wallet
// passphrases, session tokens) and it creates no payment or entitlement.

// Official Pi documentation only (developers.minepi.com), as already linked
// from elsewhere in this app.
export const PI_OFFICIAL_DOCS = Object.freeze([
  { id: "getting-started", label: "Getting started", url: "https://developers.minepi.com/docs/build-first-app/GettingStarted" },
  { id: "register-app", label: "Register your app", url: "https://developers.minepi.com/docs/build-first-app/RegisterApp" },
  { id: "authentication", label: "Authenticate users", url: "https://developers.minepi.com/docs/authenticate-user/Authentication" },
  { id: "payments", label: "Accept payments (U2A)", url: "https://developers.minepi.com/docs/accept-payment/Payments" },
  { id: "sdk-reference", label: "Pi SDK reference", url: "https://developers.minepi.com/docs/api-reference/SdkReference" },
  { id: "platform-api", label: "Platform API reference", url: "https://developers.minepi.com/docs/api-reference/PlatformAPI" },
  { id: "pinet", label: "PiNet hosting", url: "https://developers.minepi.com/docs/build-first-app/PiNet" },
  { id: "mainnet-listing", label: "Mainnet listing", url: "https://developers.minepi.com/docs/build-first-app/MainnetListing" },
  { id: "hackathon", label: "Pi Hackathon", url: "https://developers.minepi.com/hackathon" },
]);

/**
 * The validation key is public by design (Pi fetches /validation-key.txt to
 * verify domain ownership), but the tools page still never prints it in full:
 * a masked preview + length + fingerprint is enough to confirm it is served
 * and unchanged.
 */
export function maskValidationKey(key) {
  if (typeof key !== "string") return null;
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 4096 || /[\r\n]/.test(trimmed)) return null;
  const preview = trimmed.length <= 8
    ? "••••"
    : trimmed.slice(0, 4) + "…" + trimmed.slice(-4);
  return { preview, length: trimmed.length };
}

export async function validationKeyFingerprint(key, subtle = globalThis.crypto?.subtle) {
  const masked = maskValidationKey(key);
  if (!masked || !subtle?.digest) return null;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(key.trim()));
  return [...new Uint8Array(digest)].slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Amount guard for the fee preview: positive Pi, up to 7 decimal places. */
export function isValidFeePreviewAmount(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) return false;
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount > 0 && amount <= 1_000_000;
}
