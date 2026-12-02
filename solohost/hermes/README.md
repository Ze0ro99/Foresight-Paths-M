# Foresight Paths — Hermes Agent (SoloHost)

This package installs the official Hermes Agent runtime and its built-in web dashboard on a Pi Desktop device through SoloHost.

## What it provides

- A local Hermes dashboard for creating and managing agent workspaces.
- A persistent named-volume workspace at `/workspace` for agent specs, Soroban contract source, tests, and reports.
- A password-protected dashboard available only through the local Pi Desktop/SoloHost port.
- A local Docker Model Runner option with no cloud API key.
- A native Google Gemini provider option using the Gemini API key entered in the SoloHost form.
- A custom HTTPS OpenAI-compatible provider option.

## Install

1. Open SoloHost in Pi Desktop and create a new app.
2. Paste `docker-compose.yml` into the Compose field.
3. Paste `config_options.yml` into the install-form field.
4. Choose a model provider and set a unique dashboard password.
5. Install the package. The UI is published only on `127.0.0.1:19119`.

The dashboard's signing secret is generated on first start and stored in the persistent `hermes_home` volume. It is not printed or committed.

## Model choices

- **Local Docker Model Runner:** no provider API key is needed, but Docker Model Runner must be enabled in Pi Desktop and the device must have enough CPU/RAM. The default model is a small starter model; change the hidden model identifier only to one that Docker Model Runner can pull.
- **Google Gemini:** uses Hermes' native Gemini provider and the `GEMINI_API_KEY` entered in the SoloHost form. This key is local to the SoloHost installation and is not copied from Vercel. Google free-tier quotas may be insufficient for long-running agent sessions.
- **Custom:** requires an HTTPS OpenAI-compatible endpoint, exact model ID, and provider key.

## Security boundary

- Do not enter `PINETWORK_API_KEY`, `PI_APP_VALIDATION_KEY`, `SUPABASE_SECRET_KEY`, wallet seeds, signing keys, or payment credentials into Hermes.
- This package is an isolated local agent workspace. It is not connected to the hosted Foresight Paths Vercel app or its Supabase database.
- Agents may draft code and tests in the local workspace. Review generated code and test it before use.
- Mainnet signing, contract deployment, wallet actions, payments, A2U, and subscription processing are not enabled.
- The dashboard port is loopback-bound. Do not change the host binding to a public interface or expose it through an unauthenticated tunnel.

## Verification boundary

The image tags are pinned to the Hermes Agent `v0.23.6` release. The package has not been started locally in this environment because Docker is unavailable. Run the official SoloHost hosted validator before publishing the package, then install it on a disposable Pi Desktop profile and verify login, model selection, workspace persistence, restart, and uninstall.
