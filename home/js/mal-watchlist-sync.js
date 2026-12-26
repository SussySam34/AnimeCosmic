(() => {
    "use strict";

    const LIST_KEY = "voidanime-watch-list";
    const pendingUpdates = new Map();
    let connectionCheck = null;
    let connectionCheckedAt = 0;

    function titleKey(value) {
        return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    }

    function report(message, isError = false, needsConnect = false) {
        window.dispatchEvent(new CustomEvent("animecosmic:mal-sync-status", {
            detail: { message, isError, needsConnect }
        }));
    }

    function localStatusToMAL(status) {
        return ({
            watching: "watching",
            watched: "completed",
            completed: "completed",
            "on-hold": "on_hold",
            dropped: "dropped",
            planned: "plan_to_watch"
        })[status] || "plan_to_watch";
    }

    function readLocalList() {
        try {
            const list = JSON.parse(localStorage.getItem(LIST_KEY) || "[]");
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    }

    async function isConnected() {
        const MAL = window.AnimeCosmicMal;
        if (!MAL) return false;
        if (connectionCheck && Date.now() - connectionCheckedAt < 30000) return connectionCheck;
        connectionCheckedAt = Date.now();
        connectionCheck = MAL.request("me").then(() => true).catch((error) => {
            if (/connect your mal account|authorization expired|unauthorized|401/i.test(error?.message || "")) return false;
            throw error;
        });
        try {
            const connected = await connectionCheck;
            if (!connected) connectionCheck = null;
            return connected;
        } catch (error) {
            connectionCheck = null;
            throw error;
        }
    }

    async function findMALId(item) {
        const direct = Number(item.malId || (String(item.idSource || "").toLowerCase() === "mal" ? item.id : 0));
        if (direct > 0) return direct;
        const response = await window.AnimeCosmicMal.request("anime-search?q=" + encodeURIComponent(item.title));
        const candidates = Array.isArray(response.data) ? response.data : [];
        const wanted = titleKey(item.title);
        const match = candidates.find((candidate) => {
            const node = candidate.node || {};
            const alternatives = node.alternative_titles || {};
            const names = [node.title];
            Object.values(alternatives).forEach((value) => {
                if (Array.isArray(value)) names.push(...value);
                else if (value) names.push(value);
            });
            return names.some((name) => titleKey(name) === wanted);
        });
        return Number(match?.node?.id) || 0;
    }

    function saveMALMetadata(item, malId, malStatus) {
        const list = readLocalList();
        const source = String(item.idSource || "").toLowerCase();
        const index = list.findIndex((entry) => {
            if (item.id && entry.id && String(item.id) === String(entry.id)
                && String(entry.idSource || "").toLowerCase() === source) return true;
            if (entry.malId && Number(entry.malId) === malId) return true;
            return titleKey(entry.title) === titleKey(item.title);
        });
        if (index < 0) return;
        list[index] = { ...list[index], malId, malStatus, malSyncedAt: Date.now() };
        localStorage.setItem(LIST_KEY, JSON.stringify(list));
    }

    async function syncOne(item, removed) {
        if (!item?.title || !window.AnimeCosmicMal) return;
        try {
            if (!(await isConnected())) {
                report("Connect MAL to automatically sync your watch list.", false, true);
                return;
            }

            const malId = await findMALId(item);
            if (!malId) {
                report("Could not find an exact MAL match for “" + item.title + "”. It remains on your AnimeCosmic list.", true);
                return;
            }

            if (removed) {
                await window.AnimeCosmicMal.request("anime/" + malId + "/my_list_status", { method: "DELETE" });
                report("Removed “" + item.title + "” from MAL.");
                return;
            }

            const malStatus = localStatusToMAL(item.status);
            const update = {
                status: malStatus,
                progress: Math.max(0, Number(item.progress) || 0)
            };
            const score = Number(item.malScore);
            if (Number.isFinite(score) && score > 0) update.score = score;
            await window.AnimeCosmicMal.request("anime/" + malId + "/my_list_status", {
                method: "PATCH",
                body: JSON.stringify(update)
            });
            saveMALMetadata(item, malId, malStatus);
            report("Synced “" + item.title + "” to MAL.");
        } catch (error) {
            const needsConnect = /connect your mal account|authorization expired|unauthorized|401/i.test(error?.message || "");
            report(needsConnect ? "Reconnect MAL to resume automatic watch-list sync." : (error?.message || "Could not sync this title to MAL."), !needsConnect, needsConnect);
        }
    }

    function syncChange(item, removed = false) {
        if (!item?.title) return Promise.resolve();
        const identity = String(item.malId || item.id || titleKey(item.title));
        const prior = pendingUpdates.get(identity) || Promise.resolve();
        const queued = prior.catch(() => {}).then(() => syncOne(item, Boolean(removed)));
        pendingUpdates.set(identity, queued);
        queued.finally(() => {
            if (pendingUpdates.get(identity) === queued) pendingUpdates.delete(identity);
        });
        return queued;
    }

    window.AnimeCosmicMALWatchlist = { syncChange };
})();