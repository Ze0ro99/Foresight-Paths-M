# Optional OpenRouter Free Fallback

Foresight Paths keeps Gemini as its primary structured-analysis provider. An optional OpenRouter fallback is available only when the owner explicitly enables it and supplies an OpenRouter key.

## Safety defaults

- Disabled unless `OPENROUTER_FALLBACK_ENABLED=true`.
- The only accepted model identifiers are `openrouter/free` and explicit model slugs ending in `:free`. Paid model identifiers are rejected before a network request.
- No silent paid fallback, credit purchase, or Vercel AI Gateway dependency.
- One non-streaming JSON request is made only after Gemini is unavailable or returns an error, or when Gemini is not configured.
- The existing authenticated Pi session, active subscription check, and per-user request limiter still run before either provider.
- Responses must pass a structural validation check; invalid provider output falls through to the existing deterministic rules engine.
- Provider failures are not logged with request bodies, prompts, or API keys.

## Owner setup (Preview first)

Create an API key in the owner's OpenRouter account, then add these variables directly in Vercel Project Settings → Environment Variables. Never paste the key into chat, GitHub, issue comments, or source files.

| Variable | Preview value |
|---|---|
| `OPENROUTER_API_KEY` | Owner-created secret key |
| `OPENROUTER_FALLBACK_ENABLED` | `true` |
| `OPENROUTER_FALLBACK_MODEL` | `openrouter/free` |

Do not add these variables to Production until the owner has reviewed privacy and quota implications and Preview has passed a live smoke test. Redeploy the Preview after setting the variables.

## Free-tier limitations

OpenRouter's free-model allowance is rate-limited and availability can vary by upstream provider. The application does not purchase credits or route to paid models. A free model may be unavailable, slow, or reject JSON mode; in those cases the application returns its deterministic analysis instead.

OpenRouter is a third-party processor. Do not send credentials, private keys, payment data, Pioneer identifiers, or other secrets in analysis prompts. The fallback is opt-in because user-supplied event data will be sent to OpenRouter when it is used.

Official references:
- https://openrouter.ai/docs/api_reference/overview
- https://openrouter.ai/docs/faq
