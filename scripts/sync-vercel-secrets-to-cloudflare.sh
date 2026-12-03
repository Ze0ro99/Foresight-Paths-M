#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_OUTPUT:?GITHUB_OUTPUT is required}"

required=(PI_APP_SESSION_SECRET PI_APP_VALIDATION_KEY SUPABASE_SECRET_KEY GEMINI_API_KEY)
optional=(PINETWORK_API_KEY PI_APP_WALLET_ADDRESS PI_MAINNET_PAYMENTS_ENABLED)

missing=()
for name in "${required[@]}"; do
  value="${!name:-}"
  if [[ -z "${value}" ]]; then
    missing+=("${name}")
  fi
done

if (( ${#missing[@]} > 0 )); then
  printf '::error::Missing GitHub Actions repository secrets required for Cloudflare Mainnet runtime: %s\n' "${missing[*]}"
  echo "::notice::Add each value under Settings → Secrets and variables → Actions. Do not paste secrets into chat or commit them."
  exit 1
fi

if [[ ${#PI_APP_SESSION_SECRET} -lt 32 ]]; then
  echo "::error::PI_APP_SESSION_SECRET must contain at least 32 characters."
  exit 1
fi

if [[ "${PI_APP_VALIDATION_KEY}" == *$'\n'* || "${PI_APP_VALIDATION_KEY}" == *$'\r'* ]]; then
  echo "::error::PI_APP_VALIDATION_KEY must be a single-line validation token."
  exit 1
fi

if [[ "${PI_MAINNET_PAYMENTS_ENABLED:-false}" == "true" ]]; then
  if [[ -z "${PINETWORK_API_KEY:-}" ]]; then
    echo "::error::PI_MAINNET_PAYMENTS_ENABLED=true requires PINETWORK_API_KEY in GitHub Actions Secrets."
    exit 1
  fi
  if [[ ! "${PI_APP_WALLET_ADDRESS:-}" =~ ^G[A-Z2-7]{55}$ ]]; then
    echo "::error::PI_MAINNET_PAYMENTS_ENABLED=true requires a valid PI_APP_WALLET_ADDRESS in GitHub Actions Variables."
    exit 1
  fi
fi

if [[ -n "${PI_APP_WALLET_ADDRESS:-}" && ! "${PI_APP_WALLET_ADDRESS}" =~ ^G[A-Z2-7]{55}$ ]]; then
  echo "::error::PI_APP_WALLET_ADDRESS is not a valid Pi app wallet address."
  exit 1
fi

secrets_file="${RUNNER_TEMP}/foresight-paths-runtime-secrets.json"
printf '{}\n' > "${secrets_file}"

for name in "${required[@]}" "${optional[@]}"; do
  value="${!name:-}"
  if [[ -z "${value}" ]]; then
    is_optional=false
    for optional_name in "${optional[@]}"; do
      if [[ "${name}" == "${optional_name}" ]]; then
        is_optional=true
        break
      fi
    done
    if [[ "${is_optional}" == "true" ]]; then
      continue
    fi
    echo "::error::Required runtime secret ${name} is empty."
    exit 1
  fi

  temp_file="${secrets_file}.tmp"
  jq --arg key "${name}" --arg value "${value}" '. + {($key): $value}' \
    "${secrets_file}" > "${temp_file}"
  mv "${temp_file}" "${secrets_file}"
  unset value
done

for name in "${required[@]}"; do
  jq -e --arg key "${name}" 'has($key)' "${secrets_file}" >/dev/null
done

echo "::notice::All required Mainnet runtime secrets were validated; values remain hidden."
echo "file=${secrets_file}" >> "${GITHUB_OUTPUT}"
