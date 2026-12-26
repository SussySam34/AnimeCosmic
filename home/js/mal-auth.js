(() => {
    const callbackPath = "/voidanime_login/mal-callback.html";
    const callbackUrl = () => window.location.origin + callbackPath;
    async function getConfig() {
        const response = await fetch("/api/mal/config", { credentials: "same-origin", cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "MAL setup could not be checked.");
        return payload;
    }
    function randomToken(byteCount) {
        const bytes = new Uint8Array(byteCount);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
    }
    async function startOAuth(returnTo) {
        const config = await getConfig();
        if (!config.configured || !config.clientId) throw new Error("MAL sign-in is not enabled yet. The site owner must finish MAL API setup first.");
        const verifier = randomToken(32);
        const state = randomToken(16);
        const safeReturn = typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//")
            ? returnTo
            : "/voidanime_profile/index.html";
        sessionStorage.setItem("animecosmic-mal-code-verifier", verifier);
        sessionStorage.setItem("animecosmic-mal-oauth-state", state);
        sessionStorage.setItem("animecosmic-mal-return-to", safeReturn);
        const authorize = new URL("https://myanimelist.net/v1/oauth2/authorize");
        authorize.searchParams.set("response_type", "code");
        authorize.searchParams.set("client_id", config.clientId);
        authorize.searchParams.set("redirect_uri", callbackUrl());
        authorize.searchParams.set("code_challenge", verifier);
        authorize.searchParams.set("code_challenge_method", "plain");
        authorize.searchParams.set("state", state);
        window.location.assign(authorize.href);
    }
    async function completeOAuth() {
        const params = new URLSearchParams(window.location.search);
        if (params.get("error")) throw new Error(params.get("error_description") || "MAL authorization was cancelled.");
        const expectedState = sessionStorage.getItem("animecosmic-mal-oauth-state") || "";
        const returnedState = params.get("state") || "";
        const code = params.get("code") || "";
        const verifier = sessionStorage.getItem("animecosmic-mal-code-verifier") || "";
        if (!expectedState || !returnedState || expectedState !== returnedState || !code || !verifier) {
            throw new Error("MAL sign-in could not be verified. Start again from AnimeCosmic.");
        }
        const response = await fetch("/api/mal/token", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, codeVerifier: verifier, redirectUri: callbackUrl() })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "MAL could not complete sign-in.");
        sessionStorage.removeItem("animecosmic-mal-code-verifier");
        sessionStorage.removeItem("animecosmic-mal-oauth-state");
        return { user: payload.user || null, returnTo: sessionStorage.getItem("animecosmic-mal-return-to") || "/voidanime_profile/index.html" };
    }
    async function request(path, options = {}) {
        const normalizedPath = String(path || "").replace(/^\/+/, "");
        const response = await fetch("/api/mal/" + normalizedPath, {
            ...options,
            credentials: "same-origin",
            cache: "no-store",
            headers: { ...(options.headers || {}), ...(options.body && typeof options.body !== "string" ? { "Content-Type": "application/json" } : {}) }
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "MAL request failed (" + response.status + ").");
        return payload;
    }
    async function disconnect() {
        await request("disconnect", { method: "POST" });
    }
    window.AnimeCosmicMal = { getConfig, startOAuth, completeOAuth, request, disconnect, callbackUrl };
})();