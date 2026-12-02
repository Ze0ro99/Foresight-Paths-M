# Foresight Paths + Hermes (SoloHost)

This package installs Hermes Agent locally through Pi Desktop SoloHost and connects it to the Foresight Paths Mainnet read-only MCP endpoint.

## What it enables

- Local Hermes Agent and its browser UI inside Pi Desktop
- Gemini model access using a key entered in the SoloHost install form
- Read-only Foresight tools for public news, active hazards, risk assessments, source status, and approved Mainnet agent templates
- Persistent Hermes configuration and workspace volumes
- An automatically installed Foresight agent-builder skill that writes draft agent specs to the local workspace

## Safety boundary

This package does not provide Pi wallet access. It cannot initiate Pi payments, recurring billing, signing, transfers, A2U, contract deployment, or x402 settlement. The Foresight MCP endpoint only reads public RLS-protected datasets through the Supabase publishable key.

The Gemini key entered here is stored in the local SoloHost environment and is separate from the Vercel production secret. Use a dedicated key if you want separate usage accounting. The local Hermes gateway API key is generated automatically, stored in the private named volume, and shared only between the two local containers.

## Install

1. Open SoloHost in Pi Desktop and create a new app.
2. Paste `docker-compose.yml` into the Compose field.
3. Paste `config_options.yml` into the install form field.
4. Enter a strong local Web UI password and a dedicated Gemini API key.
5. Install the package and open the Hermes Web UI.

The package uses pinned public images:
- `nousresearch/hermes-agent:v0.23.6`
- `ghcr.io/nesquena/hermes-webui:0.52.763`

## Foresight MCP endpoint

`https://foresight-paths-mainnet.vercel.app/api/mcp`

The endpoint is stateless and read-only. If the Vercel deployment has not yet been updated to include the MCP route, Hermes will report the server as unavailable until the next successful production deployment.
