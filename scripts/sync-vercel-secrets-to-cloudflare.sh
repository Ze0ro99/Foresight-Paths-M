#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${PI_APP_SESSION_SECRET:?PI_APP_SESSION_SECRET is required in GitHub Actions secrets}"
: "${PI_APP_VALIDATION_KEY:?PI_APP_VALIDATION_KEY is required in GitHub Actions secrets}"
: "${SUPABASE_SECRET_KEY:?SUPABASE_SECRET_KEY is required in GitHub Actions secrets}"
: "${GEMINI_API_KEY:?GEMINI_API_KEY is required in GitHub Actions secrets}"
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_OUTPUT:?GITHUB_OUTPUT is required}"

if [[ ${#PI_APP_SESSION_SECRET} -lt 32 ]]; then
  echo "::error::PI_APP_SESSION_SECRET must contain at least 32 characters."
  exit 1
fi
if [[ "${PI_APP_VALIDATION_KEY}" == *$'\n'* || "${PI_APP_VALIDATION_KEY}" == *$'\r'* ]]; then
  echo "::error::PI_APP_VALIDATION_KEY must be a single-line validation token."
  exit 1
fi

secrets_file="${RUNNER_TEMP}/foresight-paths-runtime-secrets.json"
jq -n \
  --arg session "${PI_APP_SESSION_SECRET}" \
  --arg validation "${PI_APP_VALIDATION_KEY}" \
  --arg supabase "${SUPABASE_SECRET_KEY}" \
  --arg gemini "${GEMINI_API_KEY}" \
  --arg pi_network "${PINETWORK_API_KEY:-}" \
  '{
    PI_APP_SESSION_SECRET: $session,
    PI_APP_VALIDATION_KEY: $validation,
    SUPABASE_SECRET_KEY: $supabase,
    GEMINI_API_KEY: $gemini
  } + (if ($pi_network | length) > 0 then {PINETWORK_API_KEY: $pi_network} else {} end)' \
  > "${secrets_file}"
chmod 600 "${secrets_file}"

for required in PI_APP_SESSION_SECRET PI_APP_VALIDATION_KEY SUPABASE_SECRET_KEY GEMINI_API_KEY; do
  jq -e --arg key "${required}" 'has($key) and (.[$key] | type == "string" and length > 0)' "${secrets_file}" >/dev/null
done

echo "file=${secrets_file}" >> "${GITHUB_OUTPUT}"
echo "::notice::Validated required runtime secret names and formats from GitHub Actions secrets; secret values were not printed."
