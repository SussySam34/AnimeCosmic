const GIPHY_BASE_URL = "https://api.giphy.com/v1/gifs";

function jsonResponse(status, data) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=60"
        }
    });
}

export async function onRequestGet({ request, env }) {
    const apiKey = String(env.GIPHY_API_KEY || "").trim();
    if (!apiKey) {
        return jsonResponse(503, {
            ok: false,
            configured: false,
            error: "GIF search isn't configured yet. Add GIPHY_API_KEY in Cloudflare Pages settings."
        });
    }

    const reqUrl = new URL(request.url);
    const q = String(reqUrl.searchParams.get("q") || "").trim().slice(0, 80);
    const limitRaw = Number.parseInt(reqUrl.searchParams.get("limit") || "18", 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(30, Math.max(6, limitRaw)) : 18;

    const target = new URL(`${GIPHY_BASE_URL}/${q ? "search" : "trending"}`);
    target.searchParams.set("api_key", apiKey);
    target.searchParams.set("limit", String(limit));
    target.searchParams.set("rating", "pg-13");
    if (q) {
        target.searchParams.set("q", q);
    }

    let upstreamRes;
    try {
        upstreamRes = await fetch(target.toString(), {
            headers: { Accept: "application/json" }
        });
    } catch {
        return jsonResponse(502, { ok: false, error: "Could not reach GIPHY right now." });
    }

    if (!upstreamRes.ok) {
        return jsonResponse(upstreamRes.status, {
            ok: false,
            error: "GIPHY search request failed."
        });
    }

    const payload = await upstreamRes.json().catch(() => null);
    const items = Array.isArray(payload?.data) ? payload.data : [];
    const results = items
        .map((item) => {
            const images = item?.images || {};
            const preview = images.fixed_width_small?.url || images.fixed_width?.url || images.preview_gif?.url || "";
            const url = images.fixed_width?.url || images.downsized_medium?.url || images.original?.url || preview;
            if (!preview || !url) return null;
            return {
                id: String(item.id || ""),
                title: String(item.title || "GIF").slice(0, 80),
                preview,
                url
            };
        })
        .filter(Boolean);

    return jsonResponse(200, { ok: true, configured: true, results });
}
