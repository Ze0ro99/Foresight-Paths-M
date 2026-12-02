# Pi Coding Agent Onboarding — Mainnet

This repository is prepared to connect a compatible local coding agent to Pi's official Developer MCP server. This configuration does **not** sign in, create an app, verify a domain, add a server URL, create a wallet, or change a payment setting by itself.

## Official agent connection

Pi's official coding-agent setup page instructs developers to:

1. Sign in to the Pi Developer account. The sign-in and approval process opens in Pi Browser and is completed by the owner.
2. Add the Pi Developer remote MCP server to the coding agent's project configuration.
3. Authorize the MCP connection in the browser when prompted.
4. Ask the connected agent to read `https://developers.minepi.com/agents.md` and follow the current onboarding instructions.

This repository includes the Cursor MCP configuration at `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "pi-developers": {
      "url": "https://developers.minepi.com/mcp"
    }
  }
}
```

The URL is public configuration, not a credential. Never add OAuth tokens, Pi API keys, wallet secrets, or browser session values to this file.

## Existing Mainnet app — do not create a duplicate

The GitHub project is the separate Mainnet codebase: `Ze0ro99/Foresight-Paths-M`.

When connected to Pi MCP, first identify the signed-in Pi developer account and list the apps it can access. Find the existing **Foresight Paths Observatory** Mainnet app and inspect its actual network, app ID, URL, validation/domain checklist, Server API Key status, wallet status, and outstanding review items.

- If the existing app is found, continue configuring that app. Do not create a duplicate.
- If no matching app exists, stop and ask the owner to confirm the exact app name and Mainnet network before creating it.
- Never change the app's network. Pi documents the selected network as immutable.
- Never register a temporary deployment URL or branch-preview alias as the final Pioneer-facing URL.

## Owner confirmation gates

Pi's coding-agent workflow requires the agent to check with the owner in chat before it:

- registers a new app;
- adds or changes a staging, hosted, or production URL;
- configures an app wallet or payment settings;
- submits the app for Pi review.

This project already has a Mainnet release branch and separate Testnet project. Mainnet stays isolated from Testnet credentials and payment data.

## SDK state already present in this codebase

The Mainnet code already includes:

- `https://sdk.minepi.com/pi-sdk.js` loaded in the root layout;
- Pi SDK v2 initialization with `sandbox: false`;
- native `Pi.authenticate(['username'], ...)` sign-in;
- server-side bearer-token verification with Pi Platform API `GET /v2/me`;
- encrypted Secure/HttpOnly application sessions;
- `/validation-key.txt` served from the server-only `PI_APP_VALIDATION_KEY` environment variable;
- optional Pi OAuth sign-in for external browsers when the Mainnet Client ID and exact redirect URI are configured.

Do not replace this with a wrapper SDK or trust browser-supplied UID/username as proof of identity. Treat the Pi Platform API response as the identity source of truth.

## Mainnet, staging, and payments

- Production Mainnet must continue using `sandbox: false`.
- Use the separate Testnet application and its own URL/credentials for Sandbox/Staging tests. Do not make the Mainnet app a Testnet app.
- Do not add the payments scope, call `Pi.createPayment`, enable A2U, sign wallet transactions, transfer funds, activate paid entitlements, or enable x402 settlement as part of identity onboarding.
- The current Mainnet release is identity-only and payment flags remain disabled.
- Never paste an app-wallet seed/passphrase/private signing key into ChatGPT, a coding-agent prompt, GitHub, a config file, or browser variables.
- Complete App Wallet Keypair creation and Connect App Wallet only within the official Pi Developer Portal. Incoming Multisig is a separate approval step before a future U2A payment release.

## Release status and prerequisites

At the time of this configuration:

- GitHub Actions passed the latest reviewed branch commit before adding this MCP setup.
- Vercel had no READY deployment for the current branch head because Git source cloning failed before application build; the free-tier daily deployment limit had also been reached.
- Therefore, Pi domain ownership verification and live `/validation-key.txt` verification cannot yet be completed against a successful live deployment.
- After Vercel provides a READY deployment for the exact CI-passed commit, use that stable HTTPS production origin in the existing Mainnet app and finish the official domain verification checklist.

## Official Pi sources

- Coding agent onboarding: https://developers.minepi.com/agents
- Agent instructions: https://developers.minepi.com/agents.md
- Remote Pi Developer MCP: https://developers.minepi.com/mcp
- Register an app: https://developers.minepi.com/docs/build-first-app/RegisterApp
- Pi SDK build guide: https://developers.minepi.com/docs/build-first-app/BuildAnApp
- Pi URLs: https://developers.minepi.com/docs/build-first-app/urls
- Mainnet launch: https://developers.minepi.com/docs/build-first-app/Launch
