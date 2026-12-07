# Obsidian upstream references

Foresight Paths uses the public format specifications and documented workflows below. The application does **not** wholesale clone or execute these repositories. Revisions must be pinned to immutable commit SHAs and licenses re-checked before any source is vendored.

| Upstream | Intended use | Integration decision |
|---|---|---|
| [obsidian-skills](https://github.com/obsidianmd/obsidian-skills) | Markdown, Bases, JSON Canvas, CLI and Defuddle agent guidance | Project-authored focused skills are maintained under `skills/obsidian/`; upstream is linked, not executed or copied wholesale. |
| [jsoncanvas](https://github.com/obsidianmd/jsoncanvas) | JSON Canvas 1.0 format | Implement only the open file format; no upstream runtime code is copied. |
| [kepano-obsidian](https://github.com/kepano/kepano-obsidian) | Bottom-up vault organization | Use as an organizational reference for the original PioneerVault template. |
| [obsidian-minimal](https://github.com/kepano/obsidian-minimal) | Visual design reference | Do not copy theme CSS/assets, logos, or Obsidian-specific theme code into the Foresight web app. Build Foresight design tokens independently. |
| [obsidian-clipper](https://github.com/obsidianmd/obsidian-clipper) | Browser clipping workflow | Future optional handoff/export integration; no browser extension permissions or background page capture in this phase. |
| [obsidian-importer](https://github.com/obsidianmd/obsidian-importer) | Import workflow reference | Future user-driven import staging; do not run imported scripts, plugins, or attachments. |
| [obsidian-sample-plugin](https://github.com/obsidianmd/obsidian-sample-plugin) | Future standalone Obsidian plugin scaffold | No plugin is built or installed by the web application in this phase. |
| [obsidian-help](https://github.com/obsidianmd/obsidian-help) | User help and documentation reference | Link to upstream documentation; do not mirror the help corpus. |

## Licensing
The Obsidian Skills, kepano-obsidian vault template, Minimal theme, and Web Clipper expose MIT licensing in their upstream repositories. Minimal's license notice and attribution requirements apply if any theme code is redistributed; this project currently reuses none of that CSS or artwork. All other upstream code remains link-only until its exact license and immutable revision are checked. References: [Skills license](https://github.com/obsidianmd/obsidian-skills/blob/main/LICENSE), [Vault license](https://github.com/kepano/kepano-obsidian/blob/main/LICENSE), [Minimal license](https://github.com/kepano/obsidian-minimal/blob/master/LICENSE), [Clipper license](https://github.com/obsidianmd/obsidian-clipper/blob/main/LICENSE).

## Update procedure
1. Check upstream changelog and security notices.
2. Record the upstream commit SHA and license text in this manifest.
3. Review changed skills as untrusted instructions; do not install or run their shell snippets automatically.
4. Adapt only the needed format rules and add tests.
5. Never vendor a repository into production without a dedicated license and supply-chain review.
