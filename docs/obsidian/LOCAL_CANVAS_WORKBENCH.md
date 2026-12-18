# PioneerVault — Obsidian Brain

Route: `/obsidian-canvas`

## Current capability

- Create, edit, search and tag Markdown knowledge notes in a browser-local PioneerVault.
- Import individual `.md`, `.canvas` and `.json` backup files through a local file picker (1 MiB vault/Canvas cap; Markdown notes capped at 64 KiB).
- Export an individual note as Markdown or the complete local vault as a versioned JSON backup.
- Build a JSON Canvas 1.0 knowledge graph from saved notes. Edges are created only for explicit internal `[[wikilinks]]` and validated source URLs; duplicate note titles are not guessed as link targets.
- Preview the generated/imported graph as cards and explicit edge rows, and export it as `.canvas`.
- Save a source-attributed Observatory snapshot directly from the Command Center into PioneerVault without including private Pi identity, wallet, entitlement or payment data.

## Storage and privacy

Notes are stored in browser localStorage under a versioned application key. If browser storage is blocked, writes fall back to tab memory and the UI reports that they are not durable. No vault data is sent to an application API, Supabase, Vercel, Hermes, Gemini or another hosted model. JSON backups and Markdown exports remain user-controlled downloads.

## Security boundaries

Markdown is displayed as plain text and is never rendered as HTML. Imported frontmatter, scripts, embeds, plugin directives, shell blocks, Dataview expressions and note instructions are untrusted data and are not executed. Source links must use HTTP(S) and cannot contain embedded credentials. Canvas imports are validated for JSON Canvas node types, IDs, geometry, safe links, vault paths, edge endpoints and size limits.

This is a local-first knowledge workbench, not a full Obsidian spatial editor or cloud-synced vault. Attachments, ZIP import, browser clipping, cloud backup, plugin execution, autonomous agent actions and contract/payment flows are not enabled. Canvas is a document, never an executable workflow.
