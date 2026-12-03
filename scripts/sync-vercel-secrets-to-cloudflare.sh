#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${VERCEL_TOKEN:?VERCEL_TOKEN is required}"
: "${VERCEL_PROJECT_ID:?VERCEL_PROJECT_ID is required}"
: "${VERCEL_TEAM_ID:?VERCEL_TEAM_ID is required}"
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_OUTPUT:?GITHUB_OUTPUT is required}"

env_response="$(curl --fail --silent --show-error --location --retry 3 \
  --get \
  -H "Authorization: Bearer ${VERCEL_TOKEN}" \
  --data-urlencode "teamId=${VERCEL_TEAM_ID}" \
  --data-urlencode "limit=100" \
  "https://api.vercel.com/v10/projects/${VERCEL_PROJECT_ID}/env")"

if ! jq -e '.envs | type == "array"' >/dev/null <<< "${env_response}"; then
  echo "::error::Vercel did not return the expected environment list."
  exit 1
fi

secrets_file="${RUNNER_TEMP}/foresight-paths-runtime-secrets.json"
printf '{}\n' > "${secrets_file}"

for name in PI_APP_SESSION_SECRET PI_APP_VALIDATION_KEY SUPABASE_SECRET_KEY GEMINI_API_KEY PINETWORK_API_KEY; do
  env_id="$(jq -er --arg key "${name}" \
    '[.envs[]? | select(.key == $key and ((.target // []) | index("production") != null)) | .id][0] | select(type == "string" and length > 0)' \
    <<< "${env_response}" 2>/dev/null || true)"

  if [[ -z "${env_id}" ]]; then
    if [[ "${name}" == "PINETWORK_API_KEY" ]]; then
      echo "::notice::Optional PINETWORK_API_KEY is not configured in Vercel Production."
      continue
    fi
    echo "::error::Required production secret ${name} does not have a production environment-variable ID in Vercel."
    exit 1
  fi

  value_response="$(curl --fail --silent --show-error --location --retry 3 \
    -H "Authorization: Bearer ${VERCEL_TOKEN}" \
    -H "Content-Type: application/json" \
    "https://api.vercel.com/v1/projects/${VERCEL_PROJECT_ID}/env/${env_id}?teamId=${VERCEL_TEAM_ID}")"

  if ! secret_value="$(jq -er '.value | select(type == "string" and length > 0)' <<< "${value_response}" 2>/dev/null)"; then
    unset value_response
    echo "::error::Vercel did not return a decrypted value for required production secret ${name}; no Worker deployment was attempted."
    exit 1
  fi
  unset value_response

  if [[ "${name}" == "PI_APP_SESSION_SECRET" && ${#secret_value} -lt 32 ]]; then
    unset secret_value
    echo "::error::PI_APP_SESSION_SECRET does not meet the 32-character minimum."
    exit 1
  fi
  if [[ "${name}" == "PI_APP_VALIDATION_KEY" && "${secret_value}" == *$'\n'* ]]; then
    unset secret_value
    echo "::error::PI_APP_VALIDATION_KEY must be a single-line validation token."
    exit 1
  fi

  temp_file="${secrets_file}.tmp"
  jq --arg key "${name}" --arg value "${secret_value}" '. + {($key): $value}' \
    "${secrets_file}" > "${temp_file}"
  mv "${temp_file}" "${secrets_file}"
  unset secret_value
  echo "::notice::Retrieved and validated protected production secret ${name}; value remains hidden."
done

unset env_response

for required in PI_APP_SESSION_SECRET PI_APP_VALIDATION_KEY SUPABASE_SECRET_KEY GEMINI_API_KEY; do
  jq -e --arg key "${required}" 'has($key)' "${secrets_file}" >/dev/null
done

echo "file=${secrets_file}" >> "${GITHUB_OUTPUT}"
