# PiNet and Pi Sign-in Portal Configuration — Mainnet

Project: Foresight Paths Observatory — Mainnet  
Repository: `Ze0ro99/Foresight-Paths-M`  
Pi app: the separately registered **Pi Network (Mainnet)** application owned by the project developer.

This document intentionally contains no Testnet OAuth client ID, Testnet redirect URI, Server API Key, or validation-key value. Do not copy those values from the Testnet application.

## Mainnet app identity and domain

Vercel has assigned the verified project domain https://foresight-paths-mainnet-ze0ro99s-projects.vercel.app. The domain is verified at Vercel, but it is not yet verified in the Pi Developer Portal and has no READY production deployment. Use it as the intended production URL only after the deployment is live and the owner confirms the same URL in the Mainnet app registration.

1. In the Pi Developer Portal, select the separately registered Mainnet app and confirm its network is exactly **Pi Network**.
2. Configure the exact production domain that will serve this repository. The Vercel-generated project domain is currently assigned as a project domain, but no READY deployment exists yet. The exact production domain must be confirmed and registered in the Pi Portal before Pi Browser verification.
3. Set the same origin in Vercel and the Pi Portal. Avoid trailing-slash/path differences where the portal requires an exact origin match.
4. Set the Mainnet app's validation key as the server-only Vercel variable `PI_APP_VALIDATION_KEY`. The app serves that value at `/validation-key.txt` only after it is configured.
5. Do not use the Testnet app's validation key, OAuth client ID, redirect URI, or app URL.

## PiNet

- **Fullscreen supported:** Select **Yes** only after confirming responsive behavior across phone, tablet, and desktop, including no horizontal overflow and usable navigation/forms. This has not yet been verified against the deployed Mainnet Preview.
- **Metadata Support Type:** Financial operations are disabled, so do not claim a payment metadata workflow. Select only an option that accurately matches the current app behavior and the exact choices shown by the portal.
- **PiNet eligibility:** Confirm the current official PiNet requirements for the Mainnet app and its listing status before requesting a PiNet subdomain. PiNet browsing does not itself prove Pi authentication or payment capability.

## Pi Sign-in and optional OAuth

- The primary sign-in path uses Pi SDK v2, initializes with `sandbox: false`, and requests only the `username` scope.
- The backend validates the user access token with the official Platform API `GET /v2/me` and trusts only the returned identity.
- The server encrypts the app session and issues a Secure, HttpOnly, SameSite=None cookie.
- Optional external-browser OAuth is supported only when the Mainnet app's exact OAuth client ID and redirect URI are configured in Vercel as `NEXT_PUBLIC_PI_OAUTH_CLIENT_ID` and `NEXT_PUBLIC_PI_OAUTH_REDIRECT_URI`.
- Pi Browser native SDK sign-in does not require the OAuth Client ID. The client ID is for the optional external-browser OAuth implicit flow; it is public and there is no client secret in the currently supported flow. Never reuse Testnet OAuth data or put a Server API Key or private signing key in frontend configuration.

## Verification before portal submission

- Verify the exact Mainnet production domain in the Pi Developer Portal.
- Verify `/validation-key.txt` returns the exact Mainnet validation key as plain text.
- Test Pi Browser sign-in in the registered Mainnet app.
- Test responsive layout and fullscreen behavior at mobile, tablet, and desktop widths.
- Confirm that no Testnet endpoint, credential, payment ledger, or validation material is loaded by this deployment.
- Keep payment metadata and paid-feature claims disabled until a separately approved and tested financial implementation exists.

## Official references

- Pi Developer documentation: https://developers.minepi.com/docs/
- Pi Sign-in: https://developers.minepi.com/docs/use-native-features/PiSignIn
- PiNet: https://developers.minepi.com/docs/build-first-app/PiNet
