#!/usr/bin/env node
/**
 * Generates plugins/ciwg-knowledge-staging from plugins/ciwg-knowledge.
 *
 *   node tools/sync-staging.mjs           write the staging plugin
 *   node tools/sync-staging.mjs --check   exit 1 if the committed copy drifted
 *
 * Why a generated copy and not shared files: a marketplace plugin is
 * installed from ITS OWN directory (Claude Code copies only that folder to
 * its cache), so the staging plugin cannot reach into ../ciwg-knowledge at
 * runtime, and a second marketplace entry on the same directory would also
 * load the production hooks. So the staging directory is committed — but it
 * is never edited by hand: scripts/, hooks/, commands/ and the skill are the
 * production files (line endings normalised), and the only differences are
 * the manifest, `environment.json` (which flips lib/environment.mjs to
 * staging), the README and a few labelled strings. The unit test fails CI
 * when the committed copy differs from what this tool would write.
 *
 * Zero dependencies.
 */

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs"
import { dirname, join, posix, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = fileURLToPath(new URL("..", import.meta.url))
export const PROD_DIR = join(repoRoot, "plugins", "ciwg-knowledge")
export const STAGING_DIR = join(repoRoot, "plugins", "ciwg-knowledge-staging")
export const STAGING_NAME = "ciwg-knowledge-staging"
const SHARED_TOP_LEVEL = ["scripts", "hooks", "commands", "skills"]

const lf = (s) => s.replace(/\r\n/g, "\n")
const toPosix = (p) => p.split(sep).join(posix.sep)

function walk(dir, base = dir, out = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walk(full, base, out)
        else if (entry.isFile() && !/\.test\.mjs$/.test(entry.name)) out.push(toPosix(relative(base, full)))
    }
    return out
}

export function readStagingConfig() {
    return JSON.parse(readFileSync(join(repoRoot, "tools", "staging.config.json"), "utf8"))
}

/** Text swaps applied to the commands and the skill so they name the staging plugin and its folder. */
const stagingText = (s) =>
    s
        .replaceAll("~/.ciwg/", "~/.ciwg-staging/")
        .replaceAll("CIWG_KNOWLEDGE_TOKEN", "CIWG_STAGING_KNOWLEDGE_TOKEN")
        .replaceAll("`ciwg-knowledge` MCP tools", "`ciwg-knowledge-staging` MCP tools")
        .replaceAll("a ciwg-knowledge hook or tool", "a ciwg-knowledge-staging hook or tool")

/** Prefix the frontmatter description with STAGING. */
const labelDescription = (s) => s.replace(/^description: /m, "description: STAGING ONLY (not production) — ")

/** Map of relative path -> file content (string) of the whole staging plugin. */
export function buildStagingFiles() {
    const files = new Map()
    for (const top of SHARED_TOP_LEVEL) {
        for (const rel of walk(join(PROD_DIR, top), PROD_DIR)) {
            let text = lf(readFileSync(join(PROD_DIR, rel), "utf8"))
            let outRel = rel
            if (rel.startsWith("commands/")) text = labelDescription(stagingText(text))
            if (rel === "skills/company-knowledge/SKILL.md") {
                outRel = "skills/company-knowledge-staging/SKILL.md"
                text = labelDescription(stagingText(text)).replace(/^name: company-knowledge$/m, "name: company-knowledge-staging")
                text = text.replace(
                    /^# Company knowledge first$/m,
                    "# Company knowledge first (STAGING)\n\n> This is the STAGING knowledge base — test data, not production. Say so when you quote it, and never present it as what a client or the production system holds."
                )
            }
            files.set(outRel, text)
        }
    }

    const prod = JSON.parse(readFileSync(join(PROD_DIR, ".claude-plugin", "plugin.json"), "utf8"))
    const cfg = readStagingConfig()
    const manifest = {
        name: STAGING_NAME,
        version: prod.version,
        description:
            "STAGING variant of ciwg-knowledge for vibers: the same hooks, MCP tools and skill, pointed at the STAGING knowledge API with its own sign-in and its own ~/.ciwg-staging folder. Test data, not production. Refuses to run until its staging settings are configured; never falls back to production.",
        author: prod.author,
        homepage: `${prod.homepage.replace(/\/plugins\/ciwg-knowledge$/, "")}/plugins/${STAGING_NAME}`,
        repository: prod.repository,
        hooks: prod.hooks,
        mcpServers: { [STAGING_NAME]: prod.mcpServers["ciwg-knowledge"] },
    }
    files.set(".claude-plugin/plugin.json", `${JSON.stringify(manifest, null, 4)}\n`)
    files.set(
        "environment.json",
        `${JSON.stringify(
            {
                name: "staging",
                stateDir: ".ciwg-staging",
                serverName: STAGING_NAME,
                apiBase: cfg.apiBase,
                oidcIssuer: cfg.oidcIssuer,
                oidcClientId: cfg.oidcClientId,
            },
            null,
            4
        )}\n`
    )
    files.set("README.md", stagingReadme(cfg))
    return files
}

function stagingReadme(cfg) {
    const issuer = cfg.oidcIssuer || "`[stage Authentik issuer — owner to confirm]`"
    const client = cfg.oidcClientId || "`[stage Authentik client id — owner to confirm]`"
    return `# ciwg-knowledge-staging (for vibers)

> **GENERATED** by \`tools/sync-staging.mjs\` from \`plugins/ciwg-knowledge\` — do not edit by hand.

The STAGING variant of the CIWG company-knowledge plugin. Same code, hooks, MCP
tools and Bible rules as \`ciwg-knowledge\`; it talks to the **staging** knowledge
API and staging vector DB and says **STAGING** everywhere (MCP server
\`${STAGING_NAME}\`, every tool description, every result frame, the session
brief and each injected block). Staging data is test data — never present it as
what a client holds.

## Install (one command each; they can sit side by side)

\`\`\`
/plugin marketplace add ciwebgroup/claude-plugins
/plugin install ciwg-knowledge-staging@ciwg
\`\`\`

## Settings (it refuses to run until these are set)

| Setting | Value | Status |
|---|---|---|
| \`CIWG_STAGING_KNOWLEDGE_URL\` | \`${cfg.apiBase || "[stage API URL — owner to confirm]"}\` (built in; override only for a local stack: https, or http on loopback) | ${cfg.apiBase ? "from the ci-connect stage config" : "to confirm"} |
| \`CIWG_STAGING_OIDC_ISSUER\` | ${issuer} | ${cfg.oidcIssuer ? "built in" : "**to confirm** — ask the owner"} |
| \`CIWG_STAGING_OIDC_CLIENT_ID\` | ${client} | ${cfg.oidcClientId ? "built in" : "**to confirm** — ask the owner"} |
| \`CIWG_STAGING_KNOWLEDGE_TOKEN\` | optional legacy staging API token | optional |

The production variables (\`CIWG_KNOWLEDGE_URL\`, \`CIWG_OIDC_*\`, \`CIWG_KNOWLEDGE_TOKEN\`)
are **ignored** here, and this plugin keeps its credentials, state and opt-outs
in \`~/.ciwg-staging/\`, never \`~/.ciwg/\` — a production token is never sent to
staging, nor a staging one to production. It does not self-update; update it
with \`/plugin update\`. Everything else (sign-in with \`/ciwg-login\`, client
scoping with \`.ciwg-client.json\`, privacy notes) works as described in the
[ciwg-knowledge README](../ciwg-knowledge/README.md).
`
}

/** Write (or check) the staging plugin. Returns the list of differing paths. */
export function syncStaging({ check = false } = {}) {
    const files = buildStagingFiles()
    const drift = []
    const onDisk = existsSync(STAGING_DIR) ? walk(STAGING_DIR) : []
    for (const rel of onDisk) if (!files.has(rel)) drift.push(`${rel} (should not exist)`)
    for (const [rel, text] of files) {
        const target = join(STAGING_DIR, rel)
        const current = existsSync(target) ? lf(readFileSync(target, "utf8")) : null
        if (current !== text) drift.push(rel)
    }
    if (check || drift.length === 0) return drift
    for (const rel of onDisk) if (!files.has(rel)) rmSync(join(STAGING_DIR, rel))
    for (const [rel, text] of files) {
        const target = join(STAGING_DIR, rel)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, text)
    }
    return drift
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const check = process.argv.includes("--check")
    const drift = syncStaging({ check })
    if (check && drift.length) {
        console.error(`plugins/${STAGING_NAME} is out of date — run: node tools/sync-staging.mjs\n  ${drift.join("\n  ")}`)
        process.exit(1)
    }
    console.log(check ? "staging plugin is in sync" : `staging plugin written (${drift.length} file(s) changed)`)
}
