(() => {
    "use strict";
    const MAL = window.AnimeCosmicMal;
    const localListKey = "voidanime-watch-list";
    const continueKey = "voidanime-continue-watching";
    const historyKey = "voidanime-mal-watch-history";
    const stateEl = document.querySelector("#mal-connection-state");
    const titleEl = document.querySelector("#mal-sync-title");
    const messageEl = document.querySelector("#mal-sync-message");
    const liveEl = document.querySelector("#mal-sync-live");
    const callbackEl = document.querySelector("#mal-callback-url");
    const connectButton = document.querySelector("#mal-connect");
    const importButton = document.querySelector("#mal-import");
    const exportButton = document.querySelector("#mal-export");
    const disconnectButton = document.querySelector("#mal-disconnect");

    function readArray(key) {
        try {
            const value = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(value) ? value : [];
        } catch { return []; }
    }
    function writeArray(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }
    function setLive(message, isError) {
        if (!liveEl) return;
        liveEl.textContent = message || "";
        liveEl.classList.toggle("is-error", Boolean(isError));
    }
    function setConnected(connected, username) {
        stateEl.textContent = connected ? "Connected" : "Not connected";
        titleEl.textContent = connected ? "MAL account connected" : "Connect your MAL account";
        messageEl.textContent = connected
            ? "Signed in as " + (username || "MyAnimeList user") + ". Import or export when you choose."
            : "AnimeCosmic uses MAL authorization. Your MAL password stays with MyAnimeList.";
        importButton.disabled = !connected;
        exportButton.disabled = !connected;
        disconnectButton.hidden = !connected;
    }
    function localStatus(status) {
        return ({
            watching: "watching",
            completed: "watched",
            on_hold: "on-hold",
            dropped: "dropped",
            plan_to_watch: "planned"
        })[status] || "planned";
    }
    function malStatus(status) {
        return ({
            watching: "watching",
            watched: "completed",
            completed: "completed",
            "on-hold": "on_hold",
            dropped: "dropped",
            planned: "plan_to_watch"
        })[status] || "plan_to_watch";
    }
    function titleKey(value) {
        return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    }
    function byMalId(item, id) {
        const wanted = Number(id);
        const actual = Number(item?.malId || (item?.idSource === "mal" ? item.id : 0));
        return wanted > 0 && actual > 0 && actual === wanted;
    }
    function mergeContinueEntries(items) {
        const existing = readArray(continueKey);
        const next = existing.filter((record) => record.origin !== "mal");
        items.forEach((item) => {
            if (item.status !== "watching") return;
            const old = existing.find((record) => byMalId(record, item.malId) || titleKey(record.title) === titleKey(item.title));
            if (old && old.origin !== "mal") return;
            const progress = Number(item.progress) || 0;
            next.push({
                id: item.id,
                idSource: item.idSource,
                malId: item.malId,
                title: item.title,
                poster: item.poster || "",
                episode: old ? Number(old.episode) || (progress + 1) : progress + 1,
                positionSeconds: old ? Number(old.positionSeconds) || 0 : 0,
                durationSeconds: old ? Number(old.durationSeconds) || 0 : 0,
                progress: old ? Number(old.progress) || 0 : 0,
                updatedAt: old ? Number(old.updatedAt) || Date.now() : Date.now(),
                origin: old && old.origin !== "mal" ? old.origin : "mal"
            });
        });
        writeArray(continueKey, next);
    }
    function renderContinue() {
        const container = document.querySelector("#continue-items");
        const empty = document.querySelector("#continue-empty");
        if (!container || !empty) return;
        const items = readArray(continueKey)
            .filter((item) => item && item.title)
            .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
        container.replaceChildren();
        items.forEach((item) => {
            const link = document.createElement("a");
            link.className = "continue-card";
            const source = String(item.idSource || (item.malId ? "mal" : "anilist")).toLowerCase();
            const id = item.id || item.malId || "";
            const episode = Math.max(1, Number(item.episode || item.resumeEpisode) || 1);
            const sourcePath = source === "anilist" ? "" : "/" + encodeURIComponent(source);
            const href = new URL("/watch" + sourcePath + "/" + encodeURIComponent(String(id || "unknown")) + "/" + episode, window.location.origin);
            href.searchParams.set("id", String(id || "unknown"));
            href.searchParams.set("episode", String(episode));
            href.searchParams.set("title", item.title);
            if (item.poster) href.searchParams.set("poster", item.poster);
            if (item.malId) href.searchParams.set("mal", String(item.malId));
            if (source !== "anilist") href.searchParams.set("idSource", source);
            link.href = href.toString();
            const poster = document.createElement("span");
            poster.className = "continue-poster";
            if (item.poster) {
                const image = document.createElement("img");
                image.src = item.poster;
                image.alt = "";
                image.loading = "lazy";
                poster.append(image);
            } else {
                const icon = document.createElement("i");
                icon.className = "fa-solid fa-clapperboard";
                icon.setAttribute("aria-hidden", "true");
                poster.append(icon);
            }
            const copy = document.createElement("span");
            copy.className = "continue-copy";
            const name = document.createElement("strong");
            name.textContent = item.title;
            const ep = document.createElement("span");
            ep.textContent = "Episode " + episode;
            const duration = Math.max(0, Number(item.durationSeconds) || 0);
            const position = Math.max(0, Number(item.positionSeconds) || 0);
            const percentage = duration ? Math.max(0, Math.min(100, position / duration * 100)) : 0;
            const progress = document.createElement("span");
            progress.className = "continue-progress";
            const fill = document.createElement("i");
            fill.style.width = percentage + "%";
            progress.append(fill);
            const positionLabel = document.createElement("span");
            positionLabel.className = "continue-position";
            positionLabel.textContent = duration ? Math.floor(position / 60) + "m of " + Math.floor(duration / 60) + "m" : "Resume episode";
            copy.append(name, ep, progress, positionLabel);
            link.append(poster, copy);
            container.append(link);
        });
        empty.hidden = items.length > 0;
    }
    async function getMALItems() {
        const output = [];
        for (let offset = 0; offset < 10000; offset += 100) {
            const page = await MAL.request("animelist?limit=100&offset=" + offset);
            const data = Array.isArray(page.data) ? page.data : [];
            output.push.apply(output, data);
            if (data.length < 100 || !page.paging?.next) break;
        }
        return output;
    }
    function mergeImportedList(entries) {
        const local = readArray(localListKey);
        const incoming = entries.map((entry) => {
            const node = entry.node || {};
            const status = entry.list_status || {};
            const id = Number(node.id) || 0;
            const progress = Math.max(0, Number(status.num_episodes_watched) || 0);
            const title = String(node.title || "").trim();
            const poster = node.main_picture?.large || node.main_picture?.medium || "";
            const previous = local.find((item) => byMalId(item, id) || titleKey(item.title) === titleKey(title));
            return {
                ...(previous || {}),
                id: previous?.id || String(id),
                idSource: previous?.idSource || "mal",
                malId: id,
                title: title || previous?.title || "Untitled anime",
                poster: poster || previous?.poster || "",
                status: localStatus(status.status),
                episodes: Number(node.num_episodes) || Number(previous?.episodes) || 0,
                progress: progress,
                rating: Number(status.score) || Number(previous?.rating) || 0,
                genres: Array.isArray(previous?.genres) ? previous.genres : [],
                season: previous?.season || "",
                year: Number(previous?.year) || "",
                type: previous?.type || "",
                language: previous?.language || "Sub & Dub",
                source: "MyAnimeList",
                malStatus: status.status || "",
                malImportedAt: Date.now()
            };
        });
        const next = local.slice();
        incoming.forEach((item) => {
            const index = next.findIndex((existing) => byMalId(existing, item.malId) || titleKey(existing.title) === titleKey(item.title));
            if (index >= 0) next[index] = { ...next[index], ...item };
            else next.push(item);
        });
        writeArray(localListKey, next);
        mergeContinueEntries(incoming);
        const history = entries.map((entry) => {
            const node = entry.node || {};
            const status = entry.list_status || {};
            return {
                malId: Number(node.id) || 0,
                title: String(node.title || ""),
                poster: node.main_picture?.large || node.main_picture?.medium || "",
                status: status.status || "",
                watchedEpisodes: Math.max(0, Number(status.num_episodes_watched) || 0),
                completed: status.status === "completed",
                importedAt: Date.now(),
                source: "MAL current list"
            };
        }).filter((item) => item.malId && item.title);
        writeArray(historyKey, history);
        return incoming.length;
    }
    async function importFromMAL() {
        importButton.disabled = true;
        setLive("Loading your MAL list…");
        try {
            const entries = await getMALItems();
            const count = mergeImportedList(entries);
            setLive("Imported " + count + " MAL title" + (count === 1 ? "" : "s") + ", including watched-episode counts. MAL does not expose episode viewing dates.");
            window.setTimeout(() => window.location.reload(), 800);
        } catch (error) {
            setLive(error.message || "Could not import your MAL list.", true);
        } finally {
            importButton.disabled = false;
        }
    }
    async function findMALId(item) {
        const directId = Number(item.malId || (item.idSource === "mal" ? item.id : 0));
        if (directId > 0) return directId;
        const result = await MAL.request("anime-search?q=" + encodeURIComponent(item.title));
        const candidates = Array.isArray(result.data) ? result.data : [];
        const wanted = titleKey(item.title);
        const match = candidates.find((candidate) => {
            const node = candidate.node || {};
            const alternatives = node.alternative_titles || {};
            const names = [node.title].concat(alternatives.en || [], alternatives.ja || [], alternatives.synonyms || []);
            return names.some((name) => titleKey(name) === wanted);
        });
        return Number(match?.node?.id) || 0;
    }
    async function exportToMAL() {
        exportButton.disabled = true;
        setLive("Preparing AnimeCosmic entries for MAL…");
        try {
            const local = readArray(localListKey);
            const continuations = readArray(continueKey);
            let synced = 0;
            let skipped = 0;
            for (const item of local) {
                if (!item?.title) continue;
                const continuation = continuations.find((record) => byMalId(record, item.malId) || titleKey(record.title) === titleKey(item.title));
                const resumeEpisode = Number(continuation?.episode || continuation?.resumeEpisode) || 0;
                const progress = Math.max(Number(item.progress) || 0, Math.max(0, resumeEpisode - 1));
                let malId = Number(item.malId || (item.idSource === "mal" ? item.id : 0));
                if (!malId) malId = await findMALId(item);
                if (!malId) { skipped += 1; continue; }
                await MAL.request("anime/" + malId + "/my_list_status", {
                    method: "PATCH",
                    body: JSON.stringify({
                        status: malStatus(item.status),
                        score: Number(item.rating) || null,
                        progress: progress
                    })
                });
                item.malId = malId;
                synced += 1;
                await new Promise((resolve) => window.setTimeout(resolve, 400));
            }
            writeArray(localListKey, local);
            setLive("Synced " + synced + " title" + (synced === 1 ? "" : "s") + " to MAL" + (skipped ? "; " + skipped + " unmatched title" + (skipped === 1 ? " was" : "s were") + " skipped." : "."));
        } catch (error) {
            setLive(error.message || "Could not sync to MAL.", true);
        } finally {
            exportButton.disabled = false;
        }
    }
    async function initialize() {
        callbackEl.textContent = MAL.callbackUrl();
        try {
            const config = await MAL.getConfig();
            if (!config.configured) {
                stateEl.textContent = "MAL API setup pending";
                titleEl.textContent = "MAL API setup is pending";
                messageEl.textContent = "Create a MAL API app and register the callback URL above. Site authorization will become available after the Client ID is added to AnimeCosmic.";
                connectButton.disabled = true;
                return;
            }
            connectButton.disabled = false;
            try {
                const profile = await MAL.request("me");
                setConnected(true, profile.name);
            } catch {
                setConnected(false);
            }
        } catch (error) {
            stateEl.textContent = "Setup unavailable";
            titleEl.textContent = "MAL setup could not be checked";
            messageEl.textContent = error.message || "Try again later.";
            connectButton.disabled = true;
        }
    }
    connectButton.addEventListener("click", async () => {
        connectButton.disabled = true;
        try { await MAL.startOAuth("/voidanime_profile/index.html?tab=mal-sync"); }
        catch (error) { setLive(error.message || "MAL connection could not start.", true); connectButton.disabled = false; }
    });
    importButton.addEventListener("click", importFromMAL);
    exportButton.addEventListener("click", exportToMAL);
    disconnectButton.addEventListener("click", async () => {
        disconnectButton.disabled = true;
        try {
            await MAL.disconnect();
            setConnected(false);
            setLive("MAL disconnected from this browser.");
        } catch (error) { setLive(error.message || "MAL could not be disconnected.", true); }
        finally { disconnectButton.disabled = false; }
    });
    document.querySelector("#clear-continue").addEventListener("click", () => {
        try { localStorage.removeItem(continueKey); } catch { /* storage may be unavailable */ }
        renderContinue();
    });
    window.addEventListener("animecosmic:clear-continue", () => {
        try { localStorage.removeItem(continueKey); } catch { /* storage may be unavailable */ }
        renderContinue();
    });
    window.addEventListener("storage", (event) => {
        if (event.key === continueKey || event.key === localListKey) renderContinue();
    });
    renderContinue();
    initialize();
})();