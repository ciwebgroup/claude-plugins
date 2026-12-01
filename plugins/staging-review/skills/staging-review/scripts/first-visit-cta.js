// First-visit call-button check at 375px (SKILL.md, step 6d-4).
//
// Paste into the browser's JavaScript tool on ANY page of the site under review. It
// clears this site's cookies and localStorage (so the cookie banner shows, as it does for
// a real first visit; browsers remember an earlier Decline), loads each path in a 375x812
// iframe, waits for the banner, then reports:
//   - tel: links and "call" buttons inside the first screen, and whether each one is
//     covered (document.elementFromPoint at its centre is some other element)
//   - what covers it (usually the cookie banner or a chat widget)
//   - whether a sticky call bar exists (a fixed/sticky element holding a tel: link)
// Default paths: the homepage plus up to 2 sitemap pages that look like service pages.
// Pass your own: window.__runFirstVisit(["/", "/contact"]).
// It starts in the background; poll with:
//     window.__firstVisit ? JSON.stringify(window.__firstVisit, null, 1) : "running"
// Read-only apart from clearing this site's consent in YOUR browser. It clicks nothing.
window.__firstVisit = null
window.__runFirstVisit = async (paths) => {
    if (!paths) {
        paths = ["/"]
        try {
            const xml = await (await fetch("/sitemap.xml")).text()
            const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)
            paths.push(...locs.filter((p) => p.split("/").filter(Boolean).length === 2).slice(0, 2))
        } catch (e) {}
    }
    const W = 375, H = 812, out = []
    const ifr = document.createElement("iframe")
    ifr.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;border:0;z-index:99999;background:#fff`
    document.body.appendChild(ifr)
    for (const p of paths) {
        document.cookie.split(";").forEach((c) => {
            const name = c.split("=")[0].trim()
            if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
        })
        try { localStorage.clear(); sessionStorage.clear() } catch (e) {}
        await new Promise((r) => { ifr.onload = r; ifr.src = p; setTimeout(r, 15000) })
        await new Promise((r) => setTimeout(r, 3000))
        const d = ifr.contentDocument, row = { page: p, ctas: [], stickyCallBar: false }
        const label = (el) => (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40)
        // Name what covers a button: the nearest fixed/sticky ancestor (banner, chat, popup),
        // with its id/class/role and the start of its text, so the report is readable.
        const desc = (el) => {
            let e = el, box = el
            for (; e && e !== d.body; e = e.parentElement) {
                const s = getComputedStyle(e).position
                if (s === "fixed" || s === "sticky") { box = e; break }
            }
            const id = box.id ? "#" + box.id : ""
            const cls = String(box.getAttribute("class") || "").split(" ").filter(Boolean).slice(0, 2).join(".")
            const role = box.getAttribute("role") || box.getAttribute("aria-label") || ""
            const text = (box.innerText || "").trim().replace(/\s+/g, " ").slice(0, 60)
            return `${box.tagName.toLowerCase()}${id}${cls ? "." + cls : ""}${role ? " [" + role + "]" : ""} "${text}"`
        }
        const ctas = [...d.querySelectorAll('a[href^="tel:"], a, button')].filter((el) =>
            el.matches('a[href^="tel:"]') || /^(call|call now|call us)\b/i.test(label(el)))
        for (const el of new Set(ctas)) {
            const r = el.getBoundingClientRect()
            if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= H) continue
            const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(H - 1, Math.max(0, r.top + r.height / 2))
            const hit = d.elementFromPoint(x, y)
            const covered = !!hit && hit !== el && !el.contains(hit)
            let pos = el, sticky = false
            for (; pos && pos !== d.body; pos = pos.parentElement) {
                const s = getComputedStyle(pos).position
                if (s === "fixed" || s === "sticky") { sticky = true; break }
            }
            if (sticky && el.matches('a[href^="tel:"]')) row.stickyCallBar = true
            row.ctas.push({ text: label(el) || el.getAttribute("href"), top: Math.round(r.top), sticky, covered, coveredBy: covered ? desc(hit) : null })
        }
        row.callButtonOnFirstScreen = row.ctas.length > 0
        row.everyCallButtonCovered = row.ctas.length > 0 && row.ctas.every((c) => c.covered)
        out.push(row)
    }
    ifr.remove()
    window.__firstVisit = out
}
window.__runFirstVisit()
"started"
