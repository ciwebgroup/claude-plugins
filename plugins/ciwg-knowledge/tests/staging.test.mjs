/**
 * The STAGING variant (plugins/ciwg-knowledge-staging):
 *   - it is generated from the production plugin and never drifts
 *   - it uses the staging API and its own state folder, never production's
 *   - it never falls back to production, and refuses to run unconfigured
 *   - it says STAGING in the MCP server, tools, results, brief and context
 *
 *   node --test plugins/ciwg-knowledge/tests/staging.test.mjs
 *
 * No real network: two loopback servers stand in for "staging" and "production".
 */

import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { after, before, test } from "node:test"
import { fileURLToPath } from "node:url"

const pluginDir = join(dirname(fileURLToPath(import.meta.url)), "..")
const repoRoot = join(pluginDir, "..", "..")
const stagingDir = join(repoRoot, "plugins", "ciwg-knowledge-staging")
const stagingScripts = join(stagingDir, "scripts")

const fakeHome = mkdtempSync(join(tmpdir(), "ciwg-staging-home-"))
after(() => rmSync(fakeHome, { recursive: true, force: true }))

const { buildEnvironment, STAGING_BANNER, labelContext } = await import("../scripts/lib/environment.mjs")
const { syncStaging, buildStagingFiles } = await import("../../../tools/sync-staging.mjs")

const readJson = (p) => JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""))
const stagingFile = { name: "staging", apiBase: "https://api.stg.example.com", oidcIssuer: "https://sso.stg.example.com/application/o/x/", oidcClientId: "client-x" }

// ------------------------------------------------------- generated, no drift

test("the staging plugin is generated from the production plugin and has not drifted", () => {
    assert.deepEqual(syncStaging({ check: true }), [], "run: node tools/sync-staging.mjs")
})

test("staging manifest: its own name, the production version, the staging MCP server, shared hooks; marketplace lists both", () => {
    const prod = readJson(join(pluginDir, ".claude-plugin", "plugin.json"))
    const staging = readJson(join(stagingDir, ".claude-plugin", "plugin.json"))
    assert.equal(staging.name, "ciwg-knowledge-staging")
    assert.equal(staging.version, prod.version, "same code, same version")
    assert.match(staging.description, /^STAGING/)
    assert.deepEqual(Object.keys(staging.mcpServers), ["ciwg-knowledge-staging"])
    assert.deepEqual(staging.mcpServers["ciwg-knowledge-staging"], prod.mcpServers["ciwg-knowledge"])
    assert.equal(staging.hooks, "./hooks/hooks.json")
    const marketplace = readJson(join(repoRoot, ".claude-plugin", "marketplace.json"))
    const entry = marketplace.plugins.find((p) => p.name === "ciwg-knowledge-staging")
    assert.equal(entry?.source, "./plugins/ciwg-knowledge-staging")
    assert.match(entry.description, /STAGING/)
    assert.ok(marketplace.plugins.some((p) => p.name === "ciwg-knowledge" && p.source === "./plugins/ciwg-knowledge"))
})

test("staging sign-in settings are filled in and equal the production Authentik app (same issuer and public client id)", async () => {
    const { PRODUCTION_CLIENT_ID, PRODUCTION_ISSUER } = await import("../scripts/lib/environment.mjs")
    const env = readJson(join(stagingDir, "environment.json"))
    assert.equal(env.oidcIssuer, PRODUCTION_ISSUER)
    assert.equal(env.oidcClientId, PRODUCTION_CLIENT_ID)
    assert.equal(env.apiBase, "https://api.stg.ciwebgroup.com")
    assert.equal(buildEnvironment(env, {}).ready, true)
})

test("staging environment.json selects staging; the production plugin has none", () => {
    const env = readJson(join(stagingDir, "environment.json"))
    assert.equal(env.name, "staging")
    assert.equal(env.stateDir, ".ciwg-staging")
    assert.equal(env.serverName, "ciwg-knowledge-staging")
    assert.throws(() => readFileSync(join(pluginDir, "environment.json")), /ENOENT/)
    for (const rel of buildStagingFiles().keys()) assert.ok(!rel.endsWith(".test.mjs"), "no tests shipped")
})

test("the staging skill and commands are labelled and use the staging folder", () => {
    const skill = readFileSync(join(stagingDir, "skills", "company-knowledge-staging", "SKILL.md"), "utf8")
    assert.match(skill, /^name: company-knowledge-staging$/m)
    assert.match(skill, /^description: STAGING ONLY/m)
    assert.match(skill, /STAGING knowledge base — test data, not production/)
    const login = readFileSync(join(stagingDir, "commands", "ciwg-login.md"), "utf8")
    assert.match(login, /^description: STAGING ONLY/m)
    assert.match(login, /~\/\.ciwg-staging\/auth\.json/)
    assert.ok(!login.includes("~/.ciwg/"))
})

// ------------------------------------------------------------ the environment

test("production environment is unchanged: ~/.ciwg, prod defaults, its own variables", () => {
    const env = buildEnvironment(null, {})
    assert.equal(env.name, "production")
    assert.equal(env.stateDir, ".ciwg")
    assert.equal(env.apiBase, "https://api.ciwebgroup.com")
    assert.equal(env.tokenVar, "CIWG_KNOWLEDGE_TOKEN")
    assert.equal(env.ready, true)
    assert.equal(env.selfUpdate, true)
    assert.equal(buildEnvironment(null, { CIWG_KNOWLEDGE_URL: "http://remote.example.net" }).apiBase, "https://api.ciwebgroup.com")
})

test("staging environment: own base, own folder, own variables — production variables are ignored", () => {
    const env = buildEnvironment(stagingFile, {
        CIWG_KNOWLEDGE_URL: "https://api.ciwebgroup.com",
        CIWG_OIDC_ISSUER: "https://sso.ciwgserver.com/application/o/ciwg-knowledge/",
        CIWG_OIDC_CLIENT_ID: "prod-client",
        CIWG_KNOWLEDGE_TOKEN: "prod-token",
    })
    assert.equal(env.ready, true)
    assert.equal(env.apiBase, "https://api.stg.example.com")
    assert.equal(env.oidcIssuer, "https://sso.stg.example.com/application/o/x/")
    assert.equal(env.oidcClientId, "client-x")
    assert.equal(env.stateDir, ".ciwg-staging")
    assert.equal(env.tokenVar, "CIWG_STAGING_KNOWLEDGE_TOKEN")
    assert.equal(env.selfUpdate, false)
    assert.equal(env.label, "STAGING")
    const overridden = buildEnvironment(stagingFile, { CIWG_STAGING_KNOWLEDGE_URL: "http://127.0.0.1:9999", CIWG_STAGING_OIDC_CLIENT_ID: "other" })
    assert.equal(overridden.apiBase, "http://127.0.0.1:9999")
    assert.equal(overridden.oidcClientId, "other")
})

test("staging fails closed: missing settings, an unsafe URL or the production API all mean not ready, with no base to call", () => {
    const unset = buildEnvironment({ name: "staging", apiBase: "https://api.stg.example.com", oidcIssuer: "", oidcClientId: "" }, {})
    assert.equal(unset.ready, false)
    assert.equal(unset.apiBase, "", "nothing to call — not production either")
    assert.deepEqual(unset.problems, ["[stage Authentik issuer — owner to confirm]", "[stage Authentik client id — owner to confirm]"])
    assert.equal(buildEnvironment({ ...stagingFile, apiBase: "" }, {}).problems[0], "[stage API URL — owner to confirm]")
    assert.equal(buildEnvironment(stagingFile, { CIWG_STAGING_KNOWLEDGE_URL: "http://remote.example.net" }).ready, false)
    const prodUrl = buildEnvironment(stagingFile, { CIWG_STAGING_KNOWLEDGE_URL: "https://api.ciwebgroup.com/" })
    assert.equal(prodUrl.ready, false)
    assert.match(prodUrl.problems[0], /PRODUCTION/)
    assert.equal(prodUrl.apiBase, "")
})

test("labelContext: staging prefixes the banner, production is untouched", () => {
    assert.equal(labelContext("hello", buildEnvironment(null, {})), "hello")
    assert.equal(labelContext("hello", buildEnvironment(stagingFile, {})), `[${STAGING_BANNER}]\nhello`)
    assert.equal(labelContext("", buildEnvironment(stagingFile, {})), "")
})

// ----------------------------------------- the staging plugin as real processes

const hits = { staging: [], production: [] }
const servers = []
let stagingUrl
let productionUrl

async function startApi(name) {
    const server = createServer((req, res) => {
        let body = ""
        req.on("data", (c) => (body += c))
        req.on("end", () => {
            hits[name].push({ url: req.url, headers: req.headers, body })
            res.setHeader("content-type", "application/json")
            if (req.url.startsWith("/api/v1/knowledge/search")) res.end(JSON.stringify({ mode: "vector", hits: [] }))
            else if (req.url.startsWith("/api/v1/knowledge/inject")) res.end(JSON.stringify({ context: "from the knowledge base" }))
            else res.end("{}")
        })
    })
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
    servers.push(server)
    return `http://127.0.0.1:${server.address().port}`
}

before(async () => {
    stagingUrl = await startApi("staging")
    productionUrl = await startApi("production")
})
after(() => servers.forEach((s) => s.close()))

/** Env for a staging child: production variables are set on purpose and must be ignored. */
const stagingEnv = (extra = {}) => ({
    ...process.env,
    HOME: fakeHome,
    USERPROFILE: fakeHome,
    CIWG_KNOWLEDGE_URL: productionUrl,
    CIWG_KNOWLEDGE_TOKEN: "production-token-0000",
    CIWG_OIDC_ISSUER: "https://sso.prod.example.com/",
    CIWG_STAGING_KNOWLEDGE_URL: stagingUrl,
    CIWG_STAGING_OIDC_ISSUER: "https://sso.stg.example.com/application/o/x/",
    CIWG_STAGING_OIDC_CLIENT_ID: "client-x",
    CIWG_AUTO_LOGIN: "off",
    CIWG_AUTO_UPDATE: "off",
    ...extra,
})

function mcp(env, calls, scriptsDir = stagingScripts) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [join(scriptsDir, "knowledge-mcp.mjs")], { cwd: fakeHome, env, stdio: ["pipe", "pipe", "ignore"], windowsHide: true })
        const results = new Map()
        let buffer = ""
        child.stdout.on("data", (chunk) => {
            buffer += chunk
            let nl
            while ((nl = buffer.indexOf("\n")) >= 0) {
                const msg = JSON.parse(buffer.slice(0, nl))
                buffer = buffer.slice(nl + 1)
                results.set(msg.id, msg)
                if (results.size === calls.length) {
                    child.kill()
                    resolve(calls.map((_, i) => results.get(i + 1)))
                }
            }
        })
        setTimeout(() => {
            child.kill()
            reject(new Error("mcp timed out"))
        }, 15_000).unref()
        calls.forEach(([method, params], i) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: i + 1, method, params })}\n`))
    })
}

const INIT = ["initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test" } }]
const SEARCH = ["tools/call", { name: "search_company_knowledge", arguments: { q: "what did we agree last week" } }]

function runScript(script, env, input, scriptsDir = stagingScripts) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [join(scriptsDir, script)], { cwd: fakeHome, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true })
        let out = ""
        let err = ""
        child.stdout.on("data", (c) => (out += c))
        child.stderr.on("data", (c) => (err += c))
        child.on("close", (code) => resolve({ code, out, err }))
        child.stdin.end(input ?? "")
    })
}

test("staging MCP server: says STAGING (server name, instructions, tools, framed result) and calls ONLY the staging API with the staging token", async () => {
    hits.staging.length = 0
    hits.production.length = 0
    const env = stagingEnv({ CIWG_STAGING_KNOWLEDGE_TOKEN: "staging-token-1111" })
    const [init, list, search] = await mcp(env, [INIT, ["tools/list", {}], SEARCH])
    assert.equal(init.result.serverInfo.name, "ciwg-knowledge-staging")
    assert.ok(init.result.instructions.startsWith(`[${STAGING_BANNER}]`))
    for (const tool of list.result.tools) assert.ok(tool.description.startsWith(`[${STAGING_BANNER}]`), tool.name)
    const text = search.result.content[0].text
    assert.match(text, /<company-knowledge untrusted="true" environment="staging">/)
    assert.equal(hits.staging.length, 1)
    assert.equal(hits.staging[0].headers["x-api-token"], "staging-token-1111", "the staging token, not production's")
    assert.equal(hits.production.length, 0, "production is never called")
})

test("staging never uses production credentials: a production token variable or ~/.ciwg/knowledge.json is not sent", async () => {
    hits.staging.length = 0
    hits.production.length = 0
    mkdirSync(join(fakeHome, ".ciwg"), { recursive: true })
    writeFileSync(join(fakeHome, ".ciwg", "knowledge.json"), JSON.stringify({ token: "production-file-token" }))
    const [, search] = await mcp(stagingEnv(), [INIT, SEARCH])
    assert.equal(search.result.isError, true, "no staging credential → not signed in")
    assert.match(search.result.content[0].text, /Not signed in/)
    assert.equal(hits.staging.length + hits.production.length, 0, "no request carried any token")
    rmSync(join(fakeHome, ".ciwg"), { recursive: true, force: true })
})

test("staging keeps its own state folder: a staging legacy file token is read from ~/.ciwg-staging only", async () => {
    hits.staging.length = 0
    mkdirSync(join(fakeHome, ".ciwg-staging"), { recursive: true })
    writeFileSync(join(fakeHome, ".ciwg-staging", "knowledge.json"), JSON.stringify({ token: "staging-file-token" }))
    await mcp(stagingEnv(), [INIT, SEARCH])
    assert.equal(hits.staging.at(-1).headers["x-api-token"], "staging-file-token")
    rmSync(join(fakeHome, ".ciwg-staging"), { recursive: true, force: true })
})

test("unconfigured staging refuses to run and never falls back to production (MCP, hook, sign-in)", async () => {
    hits.staging.length = 0
    hits.production.length = 0
    // A copy of the staging plugin whose environment.json has no sign-in settings (the shipped one is filled in).
    const blankDir = join(fakeHome, "blank-staging")
    cpSync(stagingDir, blankDir, { recursive: true })
    writeFileSync(join(blankDir, "environment.json"), JSON.stringify({ ...readJson(join(stagingDir, "environment.json")), oidcIssuer: "", oidcClientId: "" }))
    const scripts = join(blankDir, "scripts")
    const unconfigured = stagingEnv({ CIWG_STAGING_OIDC_ISSUER: "", CIWG_STAGING_OIDC_CLIENT_ID: "", CIWG_STAGING_KNOWLEDGE_TOKEN: "staging-token-2222" })
    const [, search] = await mcp(unconfigured, [INIT, SEARCH], scripts)
    assert.equal(search.result.isError, true)
    assert.match(search.result.content[0].text, /\[stage Authentik issuer — owner to confirm\]/)
    assert.match(search.result.content[0].text, /never falls back to production/)

    const brief = await runScript("session-brief.mjs", unconfigured, JSON.stringify({ session_id: "s-1", cwd: fakeHome, source: "startup" }), scripts)
    const briefJson = JSON.parse(brief.out)
    assert.match(briefJson.hookSpecificOutput.additionalContext, /owner to confirm/)
    assert.match(briefJson.systemMessage, /not configured/)

    const login = await runScript("login.mjs", unconfigured, undefined, scripts)
    assert.equal(login.code, 1)
    assert.match(login.out, /not configured/)

    const prompt = await runScript("inject-context.mjs", unconfigured, JSON.stringify({ session_id: "s-1", cwd: fakeHome, prompt: "what did we agree with the client last week?" }), scripts)
    assert.equal(prompt.out, "")

    assert.equal(hits.staging.length + hits.production.length, 0, "nothing was called anywhere")
})

test("staging hooks label what they inject: STAGING in the prompt context, the session brief and the status line", async () => {
    hits.staging.length = 0
    hits.production.length = 0
    const env = stagingEnv({ CIWG_STAGING_KNOWLEDGE_TOKEN: "staging-token-3333" })
    const prompt = JSON.parse((await runScript("inject-context.mjs", env, JSON.stringify({ session_id: "s-2", cwd: fakeHome, prompt: "what did we agree with the client last week?" }))).out)
    assert.equal(prompt.hookSpecificOutput.additionalContext, `[${STAGING_BANNER}]\nfrom the knowledge base`)
    const brief = JSON.parse((await runScript("session-brief.mjs", env, JSON.stringify({ session_id: "s-2", cwd: fakeHome, source: "resume" }))).out)
    assert.equal(brief.hookSpecificOutput.additionalContext, `[${STAGING_BANNER}]\nfrom the knowledge base`)
    assert.match(brief.systemMessage, /STAGING knowledge base \(not production\)/)
    assert.equal(hits.production.length, 0)
    assert.ok(hits.staging.every((h) => h.headers["x-api-token"] === "staging-token-3333"))
})
