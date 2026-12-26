const toast = document.querySelector("#toast");
let toastTimer;

const watchlist = [];
const exampleWatchlistTitles = new Set(["sono bisque doll wa koi wo suru", "the apothecary diaries season 3"]);
let activeWatchStatus = "all";

function isExampleWatchlistTitle(title) {
    return exampleWatchlistTitles.has(normalizedAnimeTitle(title));
}

function restorePlayerSavedList() {
    try {
        const savedItems = JSON.parse(localStorage.getItem("voidanime-watch-list") || "[]");
        for (let index = watchlist.length - 1; index >= 0; index -= 1) {
            if (watchlist[index]._playerSaved) watchlist.splice(index, 1);
        }
        if (!Array.isArray(savedItems)) return;
        const retainedItems = savedItems.filter((item) => !isExampleWatchlistTitle(item?.title));
        if (retainedItems.length !== savedItems.length) {
            localStorage.setItem("voidanime-watch-list", JSON.stringify(retainedItems));
        }
        retainedItems.forEach((item) => {
            if (!item?.title || watchlist.some((entry) => entry.title.toLowerCase() === String(item.title).toLowerCase())) return;
            watchlist.push({
                _playerSaved: true,
                title: String(item.title),
                genres: Array.isArray(item.genres) ? item.genres : [],
                status: ["watching", "on-hold", "planned", "dropped", "watched"].includes(item.status) ? item.status : "planned",
                episodes: Number(item.episodes) || 0,
                progress: Number(item.progress) || 0,
                rating: Number.parseFloat(item.rating ?? item.score) || 0,
                malScore: Number(item.malScore) || 0,
                season: item.season || "",
                year: Number(item.year) || "",
                type: item.format || "",
                language: item.language || "Sub & Dub",
                source: item.source || "",
                id: item.id || "",
                idSource: item.idSource || "anilist",
                malId: Number(item.malId) || null,
                anilistId: Number(item.anilistId) || null,
                anilistStatus: item.anilistStatus || "",
                anilistStartedAt: item.anilistStartedAt || "",
                anilistCompletedAt: item.anilistCompletedAt || "",
                poster: item.poster || "",
                resumeEpisode: Number(item.resumeEpisode) || 0,
                resumeTimeSeconds: Number(item.resumeTimeSeconds) || 0
            });
        });
    } catch { /* Player-saved titles are optional in this browser. */ }
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
}

document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((item) => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
        item.tabIndex = active ? 0 : -1;
    });
    document.querySelector(".panel-stack")?.classList.toggle("cards-tab-active", tab.dataset.tab === "watchlist-panel");
    document.querySelectorAll(".tab-panel").forEach((panel) => {
        panel.hidden = panel.id !== tab.dataset.tab;
    });
}));
document.querySelectorAll("[data-open-tab]").forEach((button) => button.addEventListener("click", () => {
    document.querySelector(`[data-tab="${button.dataset.openTab}"]`)?.click();
}));
const requestedTab = new URLSearchParams(window.location.search).get("tab");
if (requestedTab === "continue") window.location.replace("continue.html");
if (requestedTab === "watchlist") document.querySelector("#tab-watchlist")?.click();
function watchlistDetailUrl(anime) {
    const url = new URL("../home/anime.html", window.location.href);
    const source = String(anime.idSource || (anime.malId ? "mal" : "anilist")).toLowerCase();
    const malId = Number(anime.malId || (source === "mal" ? anime.id : 0));
    const anilistId = Number(anime.anilistId || (source === "anilist" ? anime.id : 0));
    const anikoto = source === "anikoto";

    if (anilistId > 0) {
        url.searchParams.set("source", "anilist");
        url.searchParams.set("id", String(anilistId));
        if (malId > 0) url.searchParams.set("mal", String(malId));
    } else if (malId > 0) {
        url.searchParams.set("source", "anikoto");
        url.searchParams.set("mal", String(malId));
    } else if (anikoto) {
        url.searchParams.set("source", "anikoto");
        url.searchParams.set("sourceId", String(anime.id || ""));
        url.searchParams.set("poster", String(anime.poster || ""));
        url.searchParams.set("description", String(anime.description || anime.synopsis || ""));
        url.searchParams.set("format", String(anime.type || anime.format || "Anime"));
        url.searchParams.set("year", String(anime.year || ""));
        url.searchParams.set("episodes", String(anime.episodes || ""));
        url.searchParams.set("score", String(anime.rating || ""));
        url.searchParams.set("genres", Array.isArray(anime.genres) ? anime.genres.join(",") : "");
        url.searchParams.set("adult", "false");
    } else if (/^\d+$/.test(String(anime.id || ""))) {
        url.searchParams.set("source", "anilist");
        url.searchParams.set("id", String(anime.id));
    } else {
        url.searchParams.set("source", "anikoto");
        url.searchParams.set("title", String(anime.title || ""));
    }

    url.searchParams.set("title", String(anime.title || ""));
    return url.toString();
}

function renderWatchlist() {
    const items = watchlist.filter((anime) =>
        !activeWatchStatus || activeWatchStatus === "all" || anime.status === activeWatchStatus
    );
    const container = document.querySelector("#watchlist-items");
    container.replaceChildren(...items.map((anime) => {
        const article = document.createElement("a");
        article.className = "watchlist-item";
        article.href = watchlistDetailUrl(anime);
        article.setAttribute("aria-label", "View details for " + anime.title);
        const statusLabel = { watching: "Watching", "on-hold": "On-Hold", planned: "Planned", dropped: "Dropped", watched: "Watched" }[anime.status];
        const cover = document.createElement("span");
        cover.className = "watchlist-cover";
        cover.setAttribute("aria-hidden", "true");
        const showCoverFallback = () => {
            const icon = document.createElement("i");
            icon.className = "fa-solid fa-clapperboard";
            icon.setAttribute("aria-hidden", "true");
            cover.replaceChildren(icon);
        };
        if (anime.poster) {
            const image = document.createElement("img");
            image.src = anime.poster;
            image.alt = "";
            image.loading = "lazy";
            image.decoding = "async";
            image.addEventListener("error", showCoverFallback, { once: true });
            cover.append(image);
        } else {
            showCoverFallback();
        }

        const shownRating = Number(anime.malScore) > 0 ? Number(anime.malScore) : Number(anime.rating) || 0;
        if (shownRating > 0) {
            const score = document.createElement("span");
            score.className = "watchlist-score";
            const star = document.createElement("i");
            star.className = "fa-solid fa-star";
            star.setAttribute("aria-hidden", "true");
            score.append(star, document.createTextNode(" " + shownRating.toFixed(1)));
            cover.append(score);
        }

        const copy = document.createElement("div");
        copy.className = "watchlist-copy";
        const title = document.createElement("strong");
        title.textContent = anime.title;
        const typeAndYear = [anime.type || anime.format, anime.year].filter(Boolean).join(" · ");
        const meta = document.createElement("span");
        meta.className = "watch-meta";
        meta.textContent = typeAndYear;
        meta.hidden = !typeAndYear;
        const synopsis = document.createElement("p");
        synopsis.className = "watchlist-synopsis";
        const description = String(anime.description || anime.synopsis || anime.summary || "")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;/gi, " ")
            .replace(/&amp;/gi, "&")
            .replace(/\s+/g, " ")
            .trim();
        synopsis.textContent = description || (Array.isArray(anime.genres) && anime.genres.length
            ? anime.genres.join(" · ")
            : "Your anime, saved to your list.");
        const footer = document.createElement("div");
        footer.className = "watchlist-card-footer";
        const progress = document.createElement("span");
        progress.textContent = Number(anime.episodes) > 0
            ? (Number(anime.progress) || 0) + " / " + Number(anime.episodes) + " episodes"
            : (Number(anime.progress) || 0) + " episodes watched";
        const status = document.createElement("span");
        status.className = "watch-status status-" + anime.status;
        status.textContent = statusLabel;
        footer.append(progress, status);
        copy.append(title, meta, synopsis, footer);
        article.append(cover, copy);
        return article;
    }));
    document.querySelector("#watchlist-empty").hidden = items.length > 0;
    document.querySelector("#watchlist-total").textContent = `${items.length} ${items.length === 1 ? "title" : "titles"}`;
}

const malConnectButton = document.querySelector("#watchlist-connect-mal");
const malSyncStatus = document.querySelector("#watchlist-sync-status");
const malListStorageKey = "voidanime-watch-list";
let malImportPromise = null;

function setMALSyncStatus(message, isError = false, needsConnect = false) {
    if (malSyncStatus) {
        malSyncStatus.textContent = message || "";
        malSyncStatus.classList.toggle("is-error", Boolean(isError));
    }
    if (malConnectButton) malConnectButton.hidden = !needsConnect;
}

function malRequestNeedsConnection(error) {
    return /connect your mal account first|connect your mal account|authorization expired|unauthorized|401/i.test(error?.message || "");
}

function readStoredWatchlist() {
    try {
        const value = JSON.parse(localStorage.getItem(malListStorageKey) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

function localStatusFromMAL(status) {
    return ({
        watching: "watching",
        completed: "watched",
        on_hold: "on-hold",
        dropped: "dropped",
        plan_to_watch: "planned"
    })[status] || "planned";
}

function normalizedAnimeTitle(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function localItemHasMALId(item, malId) {
    const itemId = Number(item?.malId || (item?.idSource === "mal" ? item.id : 0));
    return itemId > 0 && itemId === Number(malId);
}

async function getMALWatchlist() {
    if (!window.AnimeCosmicMal) throw new Error("MAL sync is unavailable. Reload this page and try again.");
    const entries = [];
    for (let offset = 0; offset < 10000; offset += 100) {
        const page = await window.AnimeCosmicMal.request("animelist?limit=100&offset=" + offset);
        const data = Array.isArray(page.data) ? page.data : [];
        entries.push(...data);
        if (data.length < 100 || !page.paging?.next) break;
    }
    return entries;
}

function mergeMALWatchlist(entries) {
    const local = readStoredWatchlist();
    const merged = local.slice();
    const timestamp = Date.now();
    let imported = 0;
    const incomingIds = new Set();
    const incomingTitles = new Set();

    entries.forEach((entry) => {
        const node = entry.node || {};
        const listStatus = entry.list_status || {};
        const malId = Number(node.id) || 0;
        const title = String(node.title || "").trim();
        if (!malId || !title || isExampleWatchlistTitle(title)) return;
        incomingIds.add(malId);
        incomingTitles.add(normalizedAnimeTitle(title));
        const index = merged.findIndex((item) => localItemHasMALId(item, malId) || normalizedAnimeTitle(item.title) === normalizedAnimeTitle(title));
        const previous = index >= 0 ? merged[index] : {};
        const malScore = Number(listStatus.score) || 0;
        const item = {
            ...previous,
            id: previous.id || String(malId),
            idSource: previous.idSource || "mal",
            malId,
            title,
            poster: node.main_picture?.large || node.main_picture?.medium || previous.poster || "",
            status: localStatusFromMAL(listStatus.status),
            episodes: Number(node.num_episodes) || Number(previous.episodes) || 0,
            progress: Math.max(0, Number(listStatus.num_episodes_watched) || 0),
            rating: Number(previous.rating) || malScore,
            malScore,
            genres: Array.isArray(previous.genres) ? previous.genres : [],
            season: previous.season || "",
            year: Number(previous.year) || "",
            type: previous.type || "",
            language: previous.language || "Sub & Dub",
            source: "MyAnimeList",
            malStatus: listStatus.status || "",
            malImportedAt: timestamp
        };
        if (index >= 0) merged[index] = item;
        else merged.push(item);
        imported += 1;
    });

    const currentMALList = merged.filter((item) => {
        if (!item.malImportedAt && !item.malSyncedAt) return true;
        const malId = Number(item.malId || (item.idSource === "mal" ? item.id : 0));
        return malId > 0 ? incomingIds.has(malId) : incomingTitles.has(normalizedAnimeTitle(item.title));
    });
    localStorage.setItem(malListStorageKey, JSON.stringify(currentMALList));
    return imported;
}

async function importMALWatchlist() {
    if (malImportPromise) return malImportPromise;
    malImportPromise = (async () => {
        setMALSyncStatus("Importing your MAL watch list…");
        try {
            const entries = await getMALWatchlist();
            const imported = mergeMALWatchlist(entries);
            restorePlayerSavedList();
            renderWatchlist();
            setMALSyncStatus("MAL list synced automatically · " + imported + " title" + (imported === 1 ? "" : "s") + " imported or updated.");
        } catch (error) {
            const needsConnect = malRequestNeedsConnection(error);
            setMALSyncStatus(
                needsConnect ? "Connect MAL to automatically sync your watch list." : (error.message || "Could not import your MAL watch list."),
                !needsConnect,
                needsConnect
            );
        } finally {
            malImportPromise = null;
        }
    })();
    return malImportPromise;
}

window.addEventListener("animecosmic:mal-sync-status", (event) => {
    const detail = event.detail || {};
    setMALSyncStatus(detail.message || "", detail.isError, detail.needsConnect);
});

malConnectButton?.addEventListener("click", async () => {
    if (!window.AnimeCosmicMal) {
        setMALSyncStatus("MAL sign-in is unavailable. Reload this page and try again.", true);
        return;
    }
    malConnectButton.disabled = true;
    try {
        await window.AnimeCosmicMal.startOAuth("/voidanime_profile/index.html?tab=watchlist");
    } catch (error) {
        setMALSyncStatus(error.message || "MAL sign-in could not start.", true, true);
        malConnectButton.disabled = false;
    }
});

document.querySelectorAll("[data-status]").forEach((button) => button.addEventListener("click", () => {
    activeWatchStatus = button.dataset.status;
    document.querySelectorAll("[data-status]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
    });
    renderWatchlist();
}));
// Individual notifications can still be marked read by opening them.
document.querySelectorAll(".notification-item").forEach((item) => item.addEventListener("click", () => {
    item.classList.remove("unread");
    item.querySelector(".unread-dot").removeAttribute("aria-label");
}));


const malProfileName = document.querySelector("#mal-profile-name");
const malProfileMeta = document.querySelector("#mal-profile-meta");
const malProfileMessage = document.querySelector("#mal-profile-message");
const malProfileContent = document.querySelector("#mal-profile-content");
const malProfileConnectState = document.querySelector("#mal-profile-connect-state");
const malProfileConnectButton = document.querySelector("#mal-profile-connect");
const malProfileRefreshButton = document.querySelector("#mal-profile-refresh");
const malProfilePicture = document.querySelector("#mal-profile-picture");
const malProfileAvatarFallback = document.querySelector("#mal-profile-avatar-fallback");
const malProfileLink = document.querySelector("#mal-profile-link");
const malProfileMeter = document.querySelector("#mal-profile-meter");

function formatMALDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

function malNumber(value, decimals = 0) {
    const number = Number(value);
    if (!Number.isFinite(number)) return decimals ? (0).toFixed(decimals) : "0";
    return number.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function setMALProfileMessage(message, isError = false) {
    if (!malProfileMessage) return;
    malProfileMessage.textContent = message || "";
    malProfileMessage.hidden = !message;
    malProfileMessage.classList.toggle("is-error", Boolean(isError));
}

function renderMALProfile(profile) {
    const stats = profile.anime_statistics || {};
    if (malProfileName) malProfileName.textContent = profile.name || "MyAnimeList member";

    const facts = [];
    const joined = formatMALDate(profile.joined_at);
    const birthday = formatMALDate(profile.birthday);
    if (joined) facts.push("Joined " + joined);
    if (profile.location) facts.push(String(profile.location));
    if (profile.gender) facts.push(String(profile.gender));
    if (birthday) facts.push("Birthday " + birthday);
    if (profile.time_zone) facts.push(String(profile.time_zone));
    if (profile.id) facts.push("MAL ID " + profile.id);
    if (malProfileMeta) malProfileMeta.textContent = facts.join(" · ") || "Connected MyAnimeList profile";

    if (malProfilePicture && malProfileAvatarFallback) {
        malProfilePicture.hidden = true;
        malProfileAvatarFallback.hidden = false;
        malProfilePicture.alt = profile.name ? profile.name + " profile picture" : "MyAnimeList profile picture";
        malProfilePicture.onerror = () => {
            malProfilePicture.hidden = true;
            malProfileAvatarFallback.hidden = false;
        };
        try {
            const pictureUrl = new URL(profile.picture);
            if (pictureUrl.protocol === "https:") {
                malProfilePicture.src = pictureUrl.href;
                malProfilePicture.hidden = false;
                malProfileAvatarFallback.hidden = true;
            }
        } catch { /* MAL profile pictures are optional. */ }
    }

    if (malProfileLink && profile.name) {
        malProfileLink.href = "https://myanimelist.net/profile/" + encodeURIComponent(profile.name);
        malProfileLink.hidden = false;
    }

    const statValues = {
        "mal-days-watched": [stats.num_days_watched, 1],
        "mal-mean-score": [stats.mean_score, 2],
        "mal-stat-watching": [stats.num_items_watching, 0],
        "mal-stat-completed": [stats.num_items_completed, 0],
        "mal-stat-on-hold": [stats.num_items_on_hold, 0],
        "mal-stat-dropped": [stats.num_items_dropped, 0],
        "mal-stat-planned": [stats.num_items_plan_to_watch, 0],
        "mal-stat-total": [stats.num_items, 0],
        "mal-stat-rewatched": [stats.num_times_rewatched, 0],
        "mal-stat-episodes": [stats.num_episodes, 0]
    };
    Object.entries(statValues).forEach(([id, [value, decimals]]) => {
        const target = document.getElementById(id);
        if (target) target.textContent = malNumber(value, decimals);
    });

    const statusValues = {
        watching: Number(stats.num_items_watching) || 0,
        completed: Number(stats.num_items_completed) || 0,
        on_hold: Number(stats.num_items_on_hold) || 0,
        dropped: Number(stats.num_items_dropped) || 0,
        plan_to_watch: Number(stats.num_items_plan_to_watch) || 0
    };
    const total = Math.max(Number(stats.num_items) || 0, Object.values(statusValues).reduce((sum, value) => sum + value, 0));
    if (malProfileMeter) {
        malProfileMeter.querySelectorAll("[data-mal-meter]").forEach((segment) => {
            const count = statusValues[segment.dataset.malMeter] || 0;
            segment.style.width = total ? (count / total * 100) + "%" : "0%";
        });
    }

    if (malProfileContent) malProfileContent.hidden = false;
    if (malProfileConnectState) malProfileConnectState.hidden = true;
    if (malProfileRefreshButton) malProfileRefreshButton.hidden = false;
    setMALProfileMessage("");
}

async function loadMALProfile() {
    if (!window.AnimeCosmicMal) {
        if (malProfileName) malProfileName.textContent = "MAL profile unavailable";
        if (malProfileMeta) malProfileMeta.textContent = "The MyAnimeList connection could not be loaded.";
        setMALProfileMessage("Reload the page and try again.", true);
        return;
    }
    if (malProfileRefreshButton) malProfileRefreshButton.disabled = true;
    if (malProfileName && !malProfileContent?.hidden) setMALProfileMessage("Refreshing MAL profile…");
    else setMALProfileMessage("Loading your MAL profile…");
    try {
        const profile = await window.AnimeCosmicMal.request("me");
        if (!profile || !profile.id) throw new Error("MAL did not return profile data.");
        renderMALProfile(profile);
    } catch (error) {
        const message = error.message || "Could not load your MAL profile.";
        const notConnected = /connect your mal account|authorization expired/i.test(message);
        if (malProfileName) malProfileName.textContent = notConnected ? "Connect your MAL account" : "MAL profile unavailable";
        if (malProfileMeta) malProfileMeta.textContent = notConnected ? "Your AnimeCosmic profile is ready to link." : "MAL profile data could not be loaded.";
        if (malProfileContent) malProfileContent.hidden = true;
        if (malProfileLink) malProfileLink.hidden = true;
        if (malProfileConnectState) malProfileConnectState.hidden = false;
        if (malProfileRefreshButton) malProfileRefreshButton.hidden = true;
        setMALProfileMessage(notConnected ? "Connect MyAnimeList to load your profile and anime statistics." : message, !notConnected);
    } finally {
        if (malProfileRefreshButton) malProfileRefreshButton.disabled = false;
    }
}

malProfileConnectButton?.addEventListener("click", async () => {
    malProfileConnectButton.disabled = true;
    setMALProfileMessage("Opening MyAnimeList authorization…");
    try {
        await window.AnimeCosmicMal.startOAuth("/voidanime_profile/index.html");
    } catch (error) {
        setMALProfileMessage(error.message || "MAL sign-in could not start.", true);
        malProfileConnectButton.disabled = false;
    }
});
malProfileRefreshButton?.addEventListener("click", loadMALProfile);

restorePlayerSavedList();
renderWatchlist();
loadMALProfile();
importMALWatchlist();
window.addEventListener("storage", (event) => {
    if (event.key === "voidanime-watch-list") {
        restorePlayerSavedList();
        renderWatchlist();
    }
});


const appearanceStorageKey = "animecosmic-background-preset";
const appearanceRevisionStorageKey = "animecosmic-local-wallpaper-revision";
const appearanceDatabaseName = "animecosmic-local-appearance";
const appearanceStoreName = "wallpapers";
const appearanceBackgrounds = {
    cosmic: "/assets/animecosmic-space-background.jpg",
    galaxy: "/voidanime_login/background.jpg",
    autumn: "/assets/background-autumn.jpg",
    summer: "/assets/background-summer.jpg",
    winter: "/assets/background-winter.jpg",
    rainy: "/assets/background-rainy.jpg",
    milkyway: "/assets/background-milky-way.jpg",
    planet: "/assets/background-planet-night.jpg"
};
const wallpaperViewportQuery = window.matchMedia?.("(max-width: 600px)");
const wallpaperSlots = {
    desktop: {
        ratio: 16 / 9,
        example: "1920 × 1080",
        input: document.querySelector("#appearance-desktop-wallpaper-file"),
        preview: document.querySelector("#appearance-desktop-wallpaper-preview"),
        placeholder: document.querySelector("#appearance-desktop-wallpaper-placeholder"),
        status: document.querySelector("#appearance-desktop-wallpaper-status"),
        upload: document.querySelector("#appearance-desktop-wallpaper-upload"),
        remove: document.querySelector("#appearance-desktop-wallpaper-remove")
    },
    mobile: {
        ratio: 9 / 16,
        example: "1080 × 1920",
        input: document.querySelector("#appearance-mobile-wallpaper-file"),
        preview: document.querySelector("#appearance-mobile-wallpaper-preview"),
        placeholder: document.querySelector("#appearance-mobile-wallpaper-placeholder"),
        status: document.querySelector("#appearance-mobile-wallpaper-status"),
        upload: document.querySelector("#appearance-mobile-wallpaper-upload"),
        remove: document.querySelector("#appearance-mobile-wallpaper-remove")
    }
};
const customWallpaperPreview = document.querySelector("#appearance-custom-preview");
const customWallpaperPlaceholder = document.querySelector("#appearance-custom-placeholder");
const customWallpaperDescription = document.querySelector("#appearance-custom-description");
let customWallpaperPreviewUrl = "";
let customWallpaperBackgroundUrl = "";
let wallpaperPreviewUrls = { desktop: "", mobile: "" };
let savedCustomWallpapers = { desktop: null, mobile: null };
let customWallpaperSaved = false;

function setAppearanceStatus(message) {
    const status = document.querySelector("#appearance-status");
    if (status) status.textContent = message;
}

function openAppearanceDatabase() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error("This browser does not allow local wallpaper storage."));
            return;
        }
        const request = window.indexedDB.open(appearanceDatabaseName, 1);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(appearanceStoreName)) database.createObjectStore(appearanceStoreName);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open local wallpaper storage."));
    });
}

function runWallpaperTransaction(mode, action) {
    return openAppearanceDatabase().then((database) => new Promise((resolve, reject) => {
        let result;
        let transaction;
        try {
            transaction = database.transaction(appearanceStoreName, mode);
            const request = action(transaction.objectStore(appearanceStoreName));
            request.onsuccess = () => { result = request.result; };
        } catch (error) {
            database.close();
            reject(error);
            return;
        }
        transaction.oncomplete = () => {
            database.close();
            resolve(result);
        };
        transaction.onerror = () => {
            database.close();
            reject(transaction.error || new Error("Local wallpaper storage failed."));
        };
        transaction.onabort = () => {
            database.close();
            reject(transaction.error || new Error("Local wallpaper storage failed."));
        };
    }));
}

function readCustomWallpapers() {
    return openAppearanceDatabase().then((database) => new Promise((resolve, reject) => {
        let desktop = null;
        let mobile = null;
        let legacy = null;
        let transaction;
        try {
            transaction = database.transaction(appearanceStoreName, "readonly");
            const store = transaction.objectStore(appearanceStoreName);
            store.get("desktop").onsuccess = (event) => { desktop = event.target.result || null; };
            store.get("mobile").onsuccess = (event) => { mobile = event.target.result || null; };
            store.get("wallpaper").onsuccess = (event) => { legacy = event.target.result || null; };
        } catch (error) {
            database.close();
            reject(error);
            return;
        }
        transaction.oncomplete = () => {
            database.close();
            resolve({
                desktop: desktop instanceof Blob ? desktop : (legacy instanceof Blob ? legacy : null),
                mobile: mobile instanceof Blob ? mobile : null
            });
        };
        transaction.onerror = () => {
            database.close();
            reject(transaction.error || new Error("Could not read saved wallpapers."));
        };
        transaction.onabort = () => {
            database.close();
            reject(transaction.error || new Error("Could not read saved wallpapers."));
        };
    }));
}

function writeCustomWallpaper(slot, file) {
    return runWallpaperTransaction("readwrite", (store) => {
        const request = store.put(file, slot);
        if (slot === "desktop") store.delete("wallpaper");
        return request;
    });
}

function removeCustomWallpaper(slot) {
    return runWallpaperTransaction("readwrite", (store) => {
        const request = store.delete(slot);
        if (slot === "desktop") store.delete("wallpaper");
        return request;
    });
}

function checkWallpaperAspectRatio(file, slot) {
    return new Promise((resolve, reject) => {
        const source = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            const width = image.naturalWidth;
            const height = image.naturalHeight;
            URL.revokeObjectURL(source);
            const expectedRatio = wallpaperSlots[slot].ratio;
            if (!width || !height || Math.abs(width / height - expectedRatio) > 0.003) {
                reject(new Error(`${slot === "desktop" ? "Desktop" : "Phone"} wallpapers must be ${slot === "desktop" ? "16:9" : "9:16"} (for example, ${wallpaperSlots[slot].example}).`));
                return;
            }
            resolve({ width, height });
        };
        image.onerror = () => {
            URL.revokeObjectURL(source);
            reject(new Error("That file could not be opened as an image."));
        };
        image.src = source;
    });
}

function isMobileWallpaperViewport() {
    return Boolean(wallpaperViewportQuery?.matches);
}

function chooseCustomWallpaper(wallpapers) {
    if (isMobileWallpaperViewport()) return wallpapers.mobile || wallpapers.desktop;
    return wallpapers.desktop || wallpapers.mobile;
}

function updateAppearanceSelection(preset) {
    const selectedPreset = preset === "custom" || appearanceBackgrounds[preset] ? preset : "cosmic";
    document.querySelectorAll("[data-background-choice]").forEach((choice) => {
        const selected = choice.dataset.backgroundChoice === selectedPreset;
        choice.classList.toggle("selected", selected);
        choice.setAttribute("aria-checked", String(selected));
        choice.setAttribute("aria-pressed", String(selected));
    });
}

function updateWallpaperSlotPreview(slotName, file) {
    const slot = wallpaperSlots[slotName];
    if (!slot) return;
    if (wallpaperPreviewUrls[slotName]) URL.revokeObjectURL(wallpaperPreviewUrls[slotName]);
    wallpaperPreviewUrls[slotName] = "";
    const hasFile = file instanceof Blob;
    if (slot.preview) {
        if (hasFile) {
            wallpaperPreviewUrls[slotName] = URL.createObjectURL(file);
            slot.preview.src = wallpaperPreviewUrls[slotName];
            slot.preview.hidden = false;
        } else {
            slot.preview.removeAttribute("src");
            slot.preview.hidden = true;
        }
    }
    if (slot.placeholder) slot.placeholder.hidden = hasFile;
    if (slot.status) slot.status.textContent = hasFile ? "Saved only on this device" : "Not set";
    if (slot.remove) slot.remove.disabled = !hasFile;
}

function setCustomWallpaperPreview(wallpapers) {
    savedCustomWallpapers = {
        desktop: wallpapers.desktop instanceof Blob ? wallpapers.desktop : null,
        mobile: wallpapers.mobile instanceof Blob ? wallpapers.mobile : null
    };
    customWallpaperSaved = Boolean(savedCustomWallpapers.desktop || savedCustomWallpapers.mobile);
    updateWallpaperSlotPreview("desktop", savedCustomWallpapers.desktop);
    updateWallpaperSlotPreview("mobile", savedCustomWallpapers.mobile);

    if (customWallpaperPreviewUrl) {
        URL.revokeObjectURL(customWallpaperPreviewUrl);
        customWallpaperPreviewUrl = "";
    }
    const cardPreview = chooseCustomWallpaper(savedCustomWallpapers);
    if (customWallpaperPreview) {
        if (cardPreview) {
            customWallpaperPreviewUrl = URL.createObjectURL(cardPreview);
            customWallpaperPreview.src = customWallpaperPreviewUrl;
            customWallpaperPreview.hidden = false;
        } else {
            customWallpaperPreview.removeAttribute("src");
            customWallpaperPreview.hidden = true;
        }
    }
    if (customWallpaperPlaceholder) customWallpaperPlaceholder.hidden = Boolean(cardPreview);
    if (customWallpaperDescription) {
        if (savedCustomWallpapers.desktop && savedCustomWallpapers.mobile) {
            customWallpaperDescription.textContent = "Desktop 16:9 and phone 9:16 saved here";
        } else if (savedCustomWallpapers.desktop) {
            customWallpaperDescription.textContent = "Desktop 16:9 saved here · add a phone image";
        } else if (savedCustomWallpapers.mobile) {
            customWallpaperDescription.textContent = "Phone 9:16 saved here · add a desktop image";
        } else {
            customWallpaperDescription.textContent = "Desktop 16:9 · phone 9:16";
        }
    }
}

function applyPresetAppearance(preset, announce = false) {
    const selectedPreset = appearanceBackgrounds[preset] ? preset : "cosmic";
    if (customWallpaperBackgroundUrl) {
        URL.revokeObjectURL(customWallpaperBackgroundUrl);
        customWallpaperBackgroundUrl = "";
    }
    document.documentElement.style.setProperty("--site-background-image", `url("${appearanceBackgrounds[selectedPreset]}")`);
    updateAppearanceSelection(selectedPreset);
    if (announce) {
        const name = selectedPreset === "cosmic" ? "Cosmic Starfield" : selectedPreset[0].toUpperCase() + selectedPreset.slice(1);
        setAppearanceStatus(`${name} background applied and saved in this browser.`);
    }
}

async function applyCustomWallpaper(announce = false, knownWallpapers = null) {
    let wallpapers = knownWallpapers;
    try {
        if (!wallpapers) wallpapers = await readCustomWallpapers();
    } catch {
        if (announce) setAppearanceStatus("Saved wallpapers could not be opened in this browser.");
        return false;
    }
    setCustomWallpaperPreview(wallpapers);
    const wallpaper = chooseCustomWallpaper(wallpapers);
    if (!(wallpaper instanceof Blob)) {
        if (localStorage.getItem(appearanceStorageKey) === "custom") {
            try { localStorage.setItem(appearanceStorageKey, "cosmic"); } catch { /* Use the default for this page view. */ }
        }
        applyPresetAppearance("cosmic");
        if (announce) setAppearanceStatus("Add a desktop 16:9 or phone 9:16 image before applying a custom wallpaper.");
        return false;
    }
    if (customWallpaperBackgroundUrl) URL.revokeObjectURL(customWallpaperBackgroundUrl);
    customWallpaperBackgroundUrl = URL.createObjectURL(wallpaper);
    document.documentElement.style.setProperty("--site-background-image", `url("${customWallpaperBackgroundUrl}")`);
    updateAppearanceSelection("custom");
    if (announce) {
        const kind = isMobileWallpaperViewport() ? "Phone" : "Desktop";
        const hasExactSize = isMobileWallpaperViewport() ? Boolean(wallpapers.mobile) : Boolean(wallpapers.desktop);
        setAppearanceStatus(hasExactSize
            ? `Custom ${kind.toLowerCase()} wallpaper applied and saved only on this device.`
            : `No ${kind.toLowerCase()} image is saved; using the other wallpaper as a fallback.`);
    }
    return true;
}

function applyAppearanceSelection(preset, announce = false) {
    if (preset === "custom") return applyCustomWallpaper(announce);
    applyPresetAppearance(preset, announce);
    return Promise.resolve(true);
}

document.querySelectorAll("[data-background-choice]").forEach((choice) => {
    choice.addEventListener("click", async () => {
        const preset = choice.dataset.backgroundChoice;
        if (preset === "custom") {
            if (!customWallpaperSaved) {
                setAppearanceStatus("Choose a desktop 16:9 or phone 9:16 image to add your wallpaper.");
                const slot = isMobileWallpaperViewport() ? "mobile" : "desktop";
                wallpaperSlots[slot].input?.click();
                return;
            }
            try { localStorage.setItem(appearanceStorageKey, "custom"); } catch { /* Apply for this page view. */ }
            await applyCustomWallpaper(true);
            return;
        }
        if (!appearanceBackgrounds[preset]) return;
        try { localStorage.setItem(appearanceStorageKey, preset); } catch { /* Keep the selection for this page view. */ }
        applyPresetAppearance(preset, true);
    });
});

function notifyCustomWallpaperChanged() {
    try { localStorage.setItem(appearanceRevisionStorageKey, String(Date.now())); } catch { /* Current page still updates. */ }
}

for (const [slotName, slot] of Object.entries(wallpaperSlots)) {
    slot.upload?.addEventListener("click", () => slot.input?.click());
    slot.input?.addEventListener("change", async () => {
        const file = slot.input.files?.[0];
        if (!file) return;
        setAppearanceStatus(`Checking ${slotName} wallpaper dimensions…`);
        try {
            const dimensions = await checkWallpaperAspectRatio(file, slotName);
            await writeCustomWallpaper(slotName, file);
            const wallpapers = await readCustomWallpapers();
            setCustomWallpaperPreview(wallpapers);
            let selectionSaved = true;
            try {
                localStorage.setItem(appearanceStorageKey, "custom");
                notifyCustomWallpaperChanged();
            } catch { selectionSaved = false; }
            await applyCustomWallpaper(false, wallpapers);
            setAppearanceStatus(selectionSaved
                ? `${slotName === "desktop" ? "Desktop" : "Phone"} wallpaper saved locally (${dimensions.width} × ${dimensions.height}).`
                : "Wallpaper saved in this browser, but its selection could not be saved for other pages.");
        } catch (error) {
            setAppearanceStatus(error?.message || "The wallpaper could not be saved in this browser.");
        } finally {
            slot.input.value = "";
        }
    });
    slot.remove?.addEventListener("click", async () => {
        try {
            await removeCustomWallpaper(slotName);
            const wallpapers = await readCustomWallpapers();
            setCustomWallpaperPreview(wallpapers);
            notifyCustomWallpaperChanged();
            if (localStorage.getItem(appearanceStorageKey) === "custom") {
                if (wallpapers.desktop || wallpapers.mobile) await applyCustomWallpaper(false, wallpapers);
                else {
                    try { localStorage.setItem(appearanceStorageKey, "cosmic"); } catch { /* Use the default for this page view. */ }
                    applyPresetAppearance("cosmic");
                }
            }
            setAppearanceStatus(`${slotName === "desktop" ? "Desktop" : "Phone"} wallpaper removed from this device.`);
        } catch {
            setAppearanceStatus("The wallpaper could not be removed from this browser.");
        }
    });
}

document.querySelector("#appearance-reset")?.addEventListener("click", () => {
    try { localStorage.removeItem(appearanceStorageKey); } catch { /* Reset still applies for this page view. */ }
    applyPresetAppearance("cosmic");
    setAppearanceStatus(customWallpaperSaved
        ? "Default Cosmic Starfield restored. Your device wallpapers are still saved."
        : "Default Cosmic Starfield restored.");
});

async function loadSavedWallpapers() {
    try {
        const wallpapers = await readCustomWallpapers();
        setCustomWallpaperPreview(wallpapers);
        const selected = (() => {
            try { return localStorage.getItem(appearanceStorageKey) || "cosmic"; }
            catch { return "cosmic"; }
        })();
        if (selected === "custom") {
            if (!wallpapers.desktop && !wallpapers.mobile) {
                applyPresetAppearance("cosmic");
                setAppearanceStatus("No custom wallpapers are saved here. Choose an image to add one.");
                return;
            }
            await applyCustomWallpaper(false, wallpapers);
        } else {
            applyPresetAppearance(selected);
        }
    } catch {
        let selected = "cosmic";
        try { selected = localStorage.getItem(appearanceStorageKey) || "cosmic"; } catch { /* Use the default. */ }
        applyPresetAppearance(selected);
        if (selected === "custom") setAppearanceStatus("Local wallpaper storage is unavailable in this browser.");
    }
}
void loadSavedWallpapers();

window.addEventListener("storage", (event) => {
    if (event.key === appearanceStorageKey) {
        void applyAppearanceSelection(event.newValue || "cosmic");
        return;
    }
    if (event.key === appearanceRevisionStorageKey) {
        void readCustomWallpapers().then((wallpapers) => {
            setCustomWallpaperPreview(wallpapers);
            if (localStorage.getItem(appearanceStorageKey) === "custom") void applyCustomWallpaper(false, wallpapers);
        });
    }
});
if (wallpaperViewportQuery?.addEventListener) {
    wallpaperViewportQuery.addEventListener("change", () => {
        setCustomWallpaperPreview(savedCustomWallpapers);
        if (localStorage.getItem(appearanceStorageKey) === "custom") void applyCustomWallpaper(false, savedCustomWallpapers);
    });
}
