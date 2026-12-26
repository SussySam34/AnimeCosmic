const MAL_API = "https://api.myanimelist.net/v2";
const MAL_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token";
const MAL_CALLBACK_PATH = "/voidanime_login/mal-callback.html";
const ACCESS_COOKIE = "animecosmic_mal_access";
const REFRESH_COOKIE = "animecosmic_mal_refresh";

function jsonResponse(status, value, cookies = []) {
    const headers = new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
    });
    cookies.forEach((cookie) => headers.append("Set-Cookie", cookie));
    return new Response(JSON.stringify(value), { status, headers });
}

function cookieValue(request, name) {
    const prefix = name + "=";
    const item = (request.headers.get("Cookie") || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
    if (!item) return "";
    try { return decodeURIComponent(item.slice(prefix.length)); } catch { return ""; }
}

function setCookie(name, value, maxAge) {
    return name + "=" + encodeURIComponent(value) + "; Max-Age=" + maxAge + "; Path=/api/mal; Secure; HttpOnly; SameSite=Lax";
}

function clearCookies() {
    return [
        setCookie(ACCESS_COOKIE, "", 0),
        setCookie(REFRESH_COOKIE, "", 0)
    ];
}

function clientId(env) {
    return String(env.MAL_CLIENT_ID || "").trim();
}

function clientSecret(env) {
    return String(env.MAL_CLIENT_SECRET || "").trim();
}

function sameOriginRequest(request) {
    const origin = request.headers.get("Origin");
    return !origin || origin === new URL(request.url).origin;
}

async function readJson(response) {
    const body = await response.text();
    if (!body) return {};
    try { return JSON.parse(body); } catch { return { error: body.slice(0, 500) }; }
}

async function refreshMalToken(env, refreshToken) {
    const form = new URLSearchParams({
        client_id: clientId(env),
        grant_type: "refresh_token",
        refresh_token: refreshToken
    });
    const response = await fetch(MAL_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
        body: form
    });
    const payload = await readJson(response);
    if (!response.ok || !payload.access_token) {
        return { ok: false, error: payload.error_description || payload.message || "MAL authorization expired. Connect again." };
    }
    return { ok: true, payload };
}

function tokenCookies(payload, previousRefresh = "") {
    const accessSeconds = Math.max(60, Math.min(2592000, Number(payload.expires_in) || 3600));
    const refreshSeconds = 31536000;
    const refreshToken = payload.refresh_token || previousRefresh;
    const cookies = [setCookie(ACCESS_COOKIE, payload.access_token, accessSeconds)];
    if (refreshToken) cookies.push(setCookie(REFRESH_COOKIE, refreshToken, refreshSeconds));
    return cookies;
}

async function authorizedFetch(request, env, url, method = "GET", body = undefined) {
    let accessToken = cookieValue(request, ACCESS_COOKIE);
    const refreshToken = cookieValue(request, REFRESH_COOKIE);
    let cookies = [];
    if (!accessToken && refreshToken) {
        const refreshed = await refreshMalToken(env, refreshToken);
        if (!refreshed.ok) return { response: jsonResponse(401, { error: refreshed.error }, clearCookies()), cookies: [] };
        accessToken = refreshed.payload.access_token;
        cookies = tokenCookies(refreshed.payload, refreshToken);
    }
    if (!accessToken) return { response: jsonResponse(401, { error: "Connect your MAL account first." }), cookies: [] };

    const send = (token) => fetch(url, {
        method,
        headers: {
            "Authorization": "Bearer " + token,
            "Accept": "application/json",
            ...(body === undefined ? {} : { "Content-Type": "application/x-www-form-urlencoded" })
        },
        ...(body === undefined ? {} : { body })
    });
    let upstream = await send(accessToken);
    if (upstream.status === 401 && refreshToken) {
        const refreshed = await refreshMalToken(env, refreshToken);
        if (!refreshed.ok) {
            return { response: jsonResponse(401, { error: refreshed.error }, clearCookies()), cookies: [] };
        }
        accessToken = refreshed.payload.access_token;
        cookies = tokenCookies(refreshed.payload, refreshToken);
        upstream = await send(accessToken);
    }
    const payload = await readJson(upstream);
    return { response: jsonResponse(upstream.status, payload, cookies), cookies };
}

export async function onRequest(context) {
    const request = context.request;
    const env = context.env || {};
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/mal\/?/, "");

    if (path === "config" && request.method === "GET") {
        const id = clientId(env);
        return jsonResponse(200, { configured: Boolean(id), clientId: id });
    }
    if (!clientId(env)) {
        return jsonResponse(503, { error: "MAL API setup is not finished yet." });
    }
    if (request.method !== "GET" && !sameOriginRequest(request)) {
        return jsonResponse(403, { error: "Cross-origin MAL request rejected." });
    }

    if (path === "token" && request.method === "POST") {
        let input;
        try { input = await request.json(); } catch { return jsonResponse(400, { error: "Invalid OAuth response." }); }
        const expectedRedirect = new URL(MAL_CALLBACK_PATH, url.origin).href;
        if (input.redirectUri !== expectedRedirect || !input.code || !/^[A-Za-z0-9._~-]{43,128}$/.test(String(input.codeVerifier || ""))) {
            return jsonResponse(400, { error: "The MAL OAuth callback could not be validated." });
        }
        const form = new URLSearchParams({
            client_id: clientId(env),
            grant_type: "authorization_code",
            code: String(input.code),
            code_verifier: String(input.codeVerifier),
            redirect_uri: expectedRedirect
        });
        const secret = clientSecret(env);
        if (secret) form.set("client_secret", secret);
        const tokenResponse = await fetch(MAL_TOKEN_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
            body: form
        });
        const tokenPayload = await readJson(tokenResponse);
        if (!tokenResponse.ok || !tokenPayload.access_token) {
            const upstreamError = String(tokenPayload.error_description || tokenPayload.message || tokenPayload.error || "");
            const clientAuthFailed = /client authentication failed|invalid_client/i.test(upstreamError);
            const error = clientAuthFailed
                ? "MAL rejected the API app credentials. Confirm MAL_CLIENT_ID and MAL_CLIENT_SECRET are from the same app, and that its Redirect URL exactly matches " + expectedRedirect
                : upstreamError || "MAL could not complete sign-in.";
            return jsonResponse(tokenResponse.status || 502, { error });
        }
        const profileResponse = await fetch(MAL_API + "/users/@me", {
            headers: { "Authorization": "Bearer " + tokenPayload.access_token, "Accept": "application/json" }
        });
        const profile = await readJson(profileResponse);
        if (!profileResponse.ok || !profile.id) {
            return jsonResponse(profileResponse.status || 502, { error: profile.message || "MAL did not return your account profile." });
        }
        return jsonResponse(200, { user: { id: profile.id, name: profile.name, picture: profile.picture || "" } }, tokenCookies(tokenPayload));
    }

    if (path === "disconnect" && request.method === "POST") {
        return jsonResponse(200, { disconnected: true }, clearCookies());
    }

    if (path === "me" && request.method === "GET") {
        const profileUrl = new URL(MAL_API + "/users/@me");
        profileUrl.searchParams.set("fields", "anime_statistics,time_zone,is_supporter");
        const result = await authorizedFetch(request, env, profileUrl.href, "GET");
        return result.response;
    }

    if (path === "animelist" && request.method === "GET") {
        const limit = Math.max(1, Math.min(1000, Number.parseInt(url.searchParams.get("limit") || "1000", 10) || 1000));
        const offset = Math.max(0, Math.min(1000000, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0));
        const upstream = new URL(MAL_API + "/users/@me/animelist");
        upstream.searchParams.set("limit", String(limit));
        upstream.searchParams.set("offset", String(offset));
        upstream.searchParams.set("fields", "list_status,num_episodes,main_picture,alternative_titles");
        const result = await authorizedFetch(request, env, upstream.href, "GET");
        return result.response;
    }

    if (path === "anime-search" && request.method === "GET") {
        const query = String(url.searchParams.get("q") || "").trim().slice(0, 100);
        if (!query) return jsonResponse(400, { error: "Add an anime title to search MAL." });
        const upstream = new URL(MAL_API + "/anime");
        upstream.searchParams.set("q", query);
        upstream.searchParams.set("limit", "10");
        upstream.searchParams.set("fields", "alternative_titles,num_episodes,main_picture");
        const result = await authorizedFetch(request, env, upstream.href, "GET");
        return result.response;
    }

    const statusMatch = path.match(/^anime\/(\d+)\/my_list_status$/);
    if (statusMatch && ["PATCH", "DELETE"].includes(request.method)) {
        const animeId = Number(statusMatch[1]);
        if (!Number.isSafeInteger(animeId) || animeId < 1) return jsonResponse(400, { error: "Invalid MAL anime ID." });
        let body;
        if (request.method === "PATCH") {
            let input;
            try { input = await request.json(); } catch { return jsonResponse(400, { error: "Invalid MAL update." }); }
            const allowedStatuses = new Set(["watching", "completed", "on_hold", "dropped", "plan_to_watch"]);
            if (!allowedStatuses.has(input.status)) return jsonResponse(400, { error: "Invalid MAL watch status." });
            const form = new URLSearchParams({ status: input.status });
            if (input.score !== null && input.score !== undefined && input.score !== "" && Number.isFinite(Number(input.score))) form.set("score", String(Math.max(0, Math.min(10, Math.trunc(Number(input.score))))));
            form.set("num_watched_episodes", String(Math.max(0, Math.min(10000, Math.trunc(Number(input.progress) || 0)))));
            body = form;
        }
        const result = await authorizedFetch(request, env, MAL_API + "/anime/" + animeId + "/my_list_status", request.method, body);
        return result.response;
    }

    return jsonResponse(404, { error: "Unknown MAL endpoint." });
}