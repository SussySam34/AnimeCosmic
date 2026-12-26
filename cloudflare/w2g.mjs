const W2G_API_BASE = "https://api.w2g.tv";
const STREAMKEY_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function jsonResponse(status, value, headers = {}) {
    return new Response(JSON.stringify(value), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Anime-Cosmic-Provider": "Watch2Gether",
            ...headers
        }
    });
}

function validateHttpsUrl(rawUrl) {
    const text = String(rawUrl || "").trim();
    if (!text) return "";
    let parsed;
    try {
        parsed = new URL(text);
    } catch {
        return null;
    }
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
}

async function readJsonBody(request) {
    try {
        const body = await request.json();
        return body && typeof body === "object" && !Array.isArray(body) ? body : {};
    } catch {
        return null;
    }
}

async function callW2gApi(pathname, payload) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(W2G_API_BASE + pathname, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload),
            signal: controller.signal
        });
        const text = await response.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = null;
        }
        return { ok: response.ok, status: response.status, data };
    } finally {
        clearTimeout(timeout);
    }
}

export async function onRequest(context) {
    const { request, env } = context;

    if (request.method !== "POST") {
        return jsonResponse(405, { ok: false, error: "Method not allowed" }, { Allow: "POST" });
    }

    const apiKey = String(env?.W2G_API_KEY || "").trim();
    if (!apiKey) {
        return jsonResponse(503, {
            ok: false,
            error: "Watch2Gether is not configured yet. Add W2G_API_KEY to your Cloudflare Pages secrets or local .dev.vars file."
        });
    }

    const url = new URL(request.url);
    const body = await readJsonBody(request);
    if (!body) {
        return jsonResponse(400, { ok: false, error: "Invalid JSON request body." });
    }

    try {
        if (url.pathname === "/api/w2g/rooms/create") {
            const payload = { w2g_api_key: apiKey };

            if (body.share !== undefined && String(body.share).trim() !== "") {
                const shareUrl = validateHttpsUrl(body.share);
                if (!shareUrl) {
                    return jsonResponse(400, { ok: false, error: "The share URL must be a valid https:// link." });
                }
                payload.share = shareUrl;
            }

            if (body.bg_color !== undefined && String(body.bg_color).trim() !== "") {
                const color = String(body.bg_color).trim();
                if (!HEX_COLOR_PATTERN.test(color)) {
                    return jsonResponse(400, { ok: false, error: "Background color must be a 6-digit hex value like #0b1020." });
                }
                payload.bg_color = color;
            } else {
                payload.bg_color = "#0b1020";
            }

            if (body.bg_opacity !== undefined && String(body.bg_opacity).trim() !== "") {
                const opacity = Number(body.bg_opacity);
                if (!Number.isFinite(opacity) || opacity < 0 || opacity > 100) {
                    return jsonResponse(400, { ok: false, error: "Background opacity must be between 0 and 100." });
                }
                payload.bg_opacity = String(Math.round(opacity));
            } else {
                payload.bg_opacity = "85";
            }

            const result = await callW2gApi("/rooms/create.json", payload);
            const streamkey = String(result.data?.streamkey || "").trim();
            if (!result.ok || !STREAMKEY_PATTERN.test(streamkey)) {
                return jsonResponse(result.status || 502, {
                    ok: false,
                    error: "Watch2Gether could not create the room."
                });
            }

            return jsonResponse(200, {
                ok: true,
                streamkey,
                roomUrl: "https://w2g.tv/rooms/" + streamkey
            });
        }

        const syncMatch = url.pathname.match(/^\/api\/w2g\/rooms\/([A-Za-z0-9_-]{1,120})\/sync$/);
        if (syncMatch) {
            const streamkey = syncMatch[1];
            const itemUrl = validateHttpsUrl(body.item_url);
            if (!itemUrl) {
                return jsonResponse(400, { ok: false, error: "item_url must be a valid https:// link." });
            }

            const result = await callW2gApi(
                `/rooms/${encodeURIComponent(streamkey)}/sync_update`,
                { w2g_api_key: apiKey, item_url: itemUrl }
            );
            if (!result.ok) {
                return jsonResponse(result.status || 502, {
                    ok: false,
                    error: "Watch2Gether could not update the room playback item."
                });
            }

            return jsonResponse(200, { ok: true, streamkey });
        }

        const playlistMatch = url.pathname.match(/^\/api\/w2g\/rooms\/([A-Za-z0-9_-]{1,120})\/playlist$/);
        if (playlistMatch) {
            const streamkey = playlistMatch[1];
            if (!Array.isArray(body.add_items) || body.add_items.length === 0) {
                return jsonResponse(400, { ok: false, error: "add_items must be a non-empty array." });
            }
            if (body.add_items.length > 50) {
                return jsonResponse(400, { ok: false, error: "You can add at most 50 items at once." });
            }

            const sanitizedItems = [];
            for (const item of body.add_items) {
                const itemUrl = validateHttpsUrl(item?.url);
                if (!itemUrl) {
                    return jsonResponse(400, { ok: false, error: "Each playlist item must have a valid https:// URL." });
                }
                const title = String(item?.title || "").trim().slice(0, 140);
                sanitizedItems.push(title ? { url: itemUrl, title } : { url: itemUrl });
            }

            const result = await callW2gApi(
                `/rooms/${encodeURIComponent(streamkey)}/playlists/current/playlist_items/sync_update`,
                { w2g_api_key: apiKey, add_items: sanitizedItems }
            );
            if (!result.ok) {
                return jsonResponse(result.status || 502, {
                    ok: false,
                    error: "Watch2Gether could not update the room playlist."
                });
            }

            return jsonResponse(200, { ok: true, streamkey, count: sanitizedItems.length });
        }

        return jsonResponse(404, { ok: false, error: "Unknown Watch2Gether endpoint." });
    } catch (error) {
        const timedOut = error?.name === "AbortError" || error?.name === "TimeoutError";
        return jsonResponse(timedOut ? 504 : 502, {
            ok: false,
            error: timedOut ? "Watch2Gether request timed out." : "Watch2Gether request failed."
        });
    }
}
