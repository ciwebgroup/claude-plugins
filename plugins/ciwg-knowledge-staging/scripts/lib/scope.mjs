/**
 * Which client a knowledge search is about — pure, shared by the MCP server
 * and its tests.
 *
 * Rule: one client at a time. An explicit organization_id wins; otherwise a
 * folder mapped to a client (.ciwg-client.json) scopes the search to it;
 * otherwise a folder inside a client's site (clientPaths.siteSlugOf) scopes it
 * to that site, which the server resolves to its client; all_clients=true opts
 * out on purpose. A mapping file that is present but unusable REFUSES the
 * search (fail closed) instead of widening it.
 *
 * The server still decides what the reader may see (staff gate, scope gate,
 * audit) — this only keeps the model from mixing clients by accident.
 *
 * @param {{organizationId?: number, allClients?: boolean}} request
 * @param {{state: "none"|"ok"|"invalid", mapping?: {organizationId?: number, clientName?: string}}} folder
 * @param {string|null} [site] the client site slug the working folder is in
 * @returns {{ok: true, organizationId?: number, site?: string, scopedBy: "explicit"|"folder"|"site"|"all"|"none"}
 *          |{ok: false, reason: "invalid-mapping"}}
 */
export function resolveSearchScope({ organizationId, allClients }, folder, site = null) {
    if (organizationId !== undefined) return { ok: true, organizationId, scopedBy: "explicit" }
    if (allClients === true) return { ok: true, scopedBy: "all" }
    if (folder?.state === "invalid") return { ok: false, reason: "invalid-mapping" }
    if (folder?.state === "ok" && folder.mapping?.organizationId !== undefined) {
        return { ok: true, organizationId: folder.mapping.organizationId, scopedBy: "folder" }
    }
    if (typeof site === "string" && site) return { ok: true, site, scopedBy: "site" }
    return { ok: true, scopedBy: "none" }
}

export const INVALID_MAPPING_MESSAGE =
    "This folder has a .ciwg-client.json that does not name a usable client (organizationId must be a positive integer). " +
    "Fix it, pass organization_id explicitly, or set all_clients=true to search across every client on purpose."
