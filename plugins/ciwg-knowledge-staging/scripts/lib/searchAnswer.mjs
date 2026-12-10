/**
 * What search_company_knowledge answers, over an injected search call — no
 * process, no network of its own, so it is tested directly.
 *
 *   scope      resolveSearchScope (an explicit id, the folder's mapping, the
 *              client site the folder is in, all clients, or none). A site no
 *              single client holds (the API's 404) searches every client and
 *              says so.
 *   one answer one hit per source (its best chunk), and one hit per text: a
 *              brief and its corrected copy are one hit. The summary once,
 *              trimmed; the whole answer capped.
 *   warning    an unscoped answer that spans more than one client names them,
 *              so a reader checks each hit against the client asked about.
 */
import { INVALID_MAPPING_MESSAGE, resolveSearchScope } from "./scope.mjs"

const MAX_ANSWER_CHARS = 20_000
const SUMMARY_CHARS = 600
const CONTENT_CHARS = 700

/** UTF-16 clamp with an ellipsis (never splits a surrogate pair). */
export const clip = (s, n) => {
    if (s.length <= n) return s
    let cut = s.slice(0, n - 1)
    const last = cut.charCodeAt(cut.length - 1)
    if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1)
    return `${cut}…`
}

const textKeyOf = (content) => String(content ?? "").replace(/\s+/g, " ").trim().toLowerCase()

/**
 * @param {{q: string, organizationId?: number, allClients?: boolean, sourceTypes?: string[], sources: number}} request
 * @param {{folder: object, site: string|null, search: (query: object) => Promise<{ok: boolean, status?: unknown, data?: any}>}} deps
 * @returns {Promise<{ok: true, payload: object} | {ok: false, message: string} | {ok: false, status: unknown}>}
 */
export async function searchAnswer(request, { folder, site, search }) {
    let scope = resolveSearchScope({ organizationId: request.organizationId, allClients: request.allClients }, folder, site)
    if (!scope.ok) return { ok: false, message: INVALID_MAPPING_MESSAGE }
    const query = (s) =>
        search({
            q: request.q,
            organizationId: s.organizationId,
            site: s.site,
            sourceTypes: request.sourceTypes,
            // Over-fetch chunks: several usually belong to one source and the answer keeps one per source.
            limit: Math.min(request.sources * 3, 24),
        })
    let result = await query(scope)
    let warning
    if (!result.ok && result.status === 404 && scope.scopedBy === "site") {
        warning = `This folder looks like the site "${scope.site}", but no single client organization holds that site, so these results are from every client. Confirm which client is meant, and pass organization_id to scope the search.`
        scope = { ok: true, scopedBy: "none" }
        result = await query(scope)
    }
    if (!result.ok) return { ok: false, status: result.status }

    const hits = []
    const seenSources = new Set()
    const seenText = new Set()
    let chars = 0
    for (const h of result.data.hits ?? []) {
        const sourceKey = `${h.sourceType}:${h.sourceId}`
        const textKey = textKeyOf(h.content)
        if (seenSources.has(sourceKey) || (textKey && seenText.has(textKey))) continue
        const hit = {
            source: `${sourceKey}#${h.chunkIndex}`,
            score: h.score,
            ...(typeof h.matched === "string" ? { matched: h.matched } : {}),
            organizationId: h.organizationId,
            summary: typeof h.summary === "string" ? clip(h.summary, SUMMARY_CHARS) : null,
            content: clip(String(h.content ?? ""), CONTENT_CHARS),
            ...(typeof h.occurredAt === "string" ? { occurredAt: h.occurredAt } : {}),
            createdAt: h.createdAt,
        }
        const size = JSON.stringify(hit).length
        if (hits.length > 0 && chars + size > MAX_ANSWER_CHARS) break
        seenSources.add(sourceKey)
        seenText.add(textKey)
        hits.push(hit)
        chars += size
        if (hits.length >= request.sources) break
    }

    const organizations = [...new Set(hits.map((h) => h.organizationId).filter((id) => id != null))]
    if (!warning && organizations.length > 1 && (scope.scopedBy === "none" || scope.scopedBy === "all")) {
        warning = `These results come from ${organizations.length} different client organizations (${organizations.join(", ")}). Check each hit's organizationId against the client the question is about before using it; pass organization_id to scope the search.`
    }
    const organizationId = scope.organizationId ?? (scope.scopedBy === "site" ? result.data.site?.organizationId : undefined)
    return {
        ok: true,
        payload: {
            mode: result.data.mode,
            scopedBy: scope.scopedBy,
            ...(scope.site ? { site: scope.site } : {}),
            ...(organizationId !== undefined ? { organizationId } : {}),
            ...(warning ? { warning } : {}),
            ...(result.data.entities ? { entities: result.data.entities } : {}),
            hits,
            ...(hits.length === 0
                ? { note: "Nothing relevant was found. Say so plainly; do not guess. Mark any unknown fact as [<what> — owner to confirm]." }
                : {}),
        },
    }
}
