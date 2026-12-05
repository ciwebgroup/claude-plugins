# ciwg-knowledge-staging (for vibers)

> **GENERATED** by `tools/sync-staging.mjs` from `plugins/ciwg-knowledge` — do not edit by hand.

The STAGING variant of the CIWG company-knowledge plugin. Same code, hooks, MCP
tools and Bible rules as `ciwg-knowledge`; it talks to the **staging** knowledge
API and staging vector DB and says **STAGING** everywhere (MCP server
`ciwg-knowledge-staging`, every tool description, every result frame, the session
brief and each injected block). Staging data is test data — never present it as
what a client holds.

## Install (one command each; they can sit side by side)

```
/plugin marketplace add ciwebgroup/claude-plugins
/plugin install ciwg-knowledge-staging@ciwg
```

## Settings (it refuses to run until these are set)

| Setting | Value | Status |
|---|---|---|
| `CIWG_STAGING_KNOWLEDGE_URL` | `https://api.stg.ciwebgroup.com` (built in; override only for a local stack: https, or http on loopback) | from the ci-connect stage config |
| `CIWG_STAGING_OIDC_ISSUER` | `[stage Authentik issuer — owner to confirm]` | **to confirm** — ask the owner |
| `CIWG_STAGING_OIDC_CLIENT_ID` | `[stage Authentik client id — owner to confirm]` | **to confirm** — ask the owner |
| `CIWG_STAGING_KNOWLEDGE_TOKEN` | optional legacy staging API token | optional |

The production variables (`CIWG_KNOWLEDGE_URL`, `CIWG_OIDC_*`, `CIWG_KNOWLEDGE_TOKEN`)
are **ignored** here, and this plugin keeps its credentials, state and opt-outs
in `~/.ciwg-staging/`, never `~/.ciwg/` — a production token is never sent to
staging, nor a staging one to production. It does not self-update; update it
with `/plugin update`. Everything else (sign-in with `/ciwg-login`, client
scoping with `.ciwg-client.json`, privacy notes) works as described in the
[ciwg-knowledge README](../ciwg-knowledge/README.md).
