const discoverTitle = document.getElementById("discoverTitle");
const discoverDescription = document.getElementById("discoverDescription");
const discoverMeta = document.getElementById("discoverMeta");
const discoverMood = document.getElementById("discoverMood");
const discoverCarousel = document.getElementById("discoverCarousel");
const discoverWatch = document.getElementById("discoverWatch");
const discoverDetails = document.getElementById("discoverDetails");
const discoverAddToList = document.getElementById("discoverAddToList");
const previousButton = document.getElementById("discoverPrevious");
const nextButton = document.getElementById("discoverNext");
const trailerStatus = document.getElementById("discoverTrailerStatus");
const trailerVerifier = document.getElementById("discoverTrailerVerifier");

let playableAnime = [];
let featuredAnime = [];
let activeAnime = null;
let selectedGenre = "Comedy";
let activeFeatureIndex = -1;
let activePlayer = null;
let playerSelection = 0;
let youtubeApiPromise = null;

function getDiscoverTitle(anime) {
    return anime?.title?.english || anime?.title?.userPreferred || anime?.title?.romaji || anime?.title?.native || "Unknown anime";
}

function cleanDiscoverText(value) {
    const template = document.createElement("template");
    template.innerHTML = String(value || "");
    return template.content.textContent.replace(/\s+/g, " ").trim();
}

function getDiscoverPoster(anime) {
    return anime?.coverImage?.extraLarge || anime?.coverImage?.large || anime?.coverImage?.medium || "";
}

function getYouTubeTrailerId(anime) {
    const site = String(anime?.trailer?.site || "").toLowerCase();
    const id = String(anime?.trailer?.id || "").trim();
    return site === "youtube" && /^[\w-]{11}$/.test(id) ? id : "";
}

function getTrailerArtwork(anime) {
    return anime?.trailer?.thumbnail || anime?.bannerImage || getDiscoverPoster(anime);
}

function getDetailsUrl(anime) {
    const url = new URL("anime.html", window.location.href);
    url.searchParams.set("id", String(anime.id));
    url.searchParams.set("source", "anilist");
    if (anime.idMal) url.searchParams.set("mal", String(anime.idMal));
    url.searchParams.set("title", getDiscoverTitle(anime));
    return url.href;
}

function loadYouTubePlayerApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (youtubeApiPromise) return youtubeApiPromise;

    youtubeApiPromise = new Promise((resolve, reject) => {
        const previousReadyCallback = window.onYouTubeIframeAPIReady;
        const timeoutId = window.setTimeout(() => reject(new Error("YouTube player API timed out.")), 18000);
        window.onYouTubeIframeAPIReady = () => {
            try { previousReadyCallback?.(); } catch (error) { console.warn("Previous YouTube API callback failed:", error); }
            window.clearTimeout(timeoutId);
            resolve(window.YT);
        };

        let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
        if (!script) {
            script = document.createElement("script");
            script.src = "https://www.youtube.com/iframe_api";
            script.async = true;
            script.onerror = () => {
                window.clearTimeout(timeoutId);
                reject(new Error("YouTube player API could not be loaded."));
            };
            document.head.appendChild(script);
        }
    });

    return youtubeApiPromise;
}

function verifyTrailer(anime) {
    const videoId = getYouTubeTrailerId(anime);
    if (!videoId || !window.YT?.Player) return Promise.resolve(false);

    return new Promise((resolve) => {
        const slot = document.createElement("div");
        slot.className = "discover-verifier-instance";
        trailerVerifier.appendChild(slot);

        let player = null;
        let settled = false;
        const timeoutId = window.setTimeout(() => finish(false), 5000);

        const finish = (available) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeoutId);
            try { player?.destroy(); } catch { /* Player may not have finished initializing. */ }
            slot.remove();
            resolve(available);
        };

        try {
            player = new YT.Player(slot, {
                width: 200,
                height: 200,
                videoId,
                playerVars: {
                    autoplay: 0,
                    controls: 0,
                    disablekb: 1,
                    enablejsapi: 1,
                    origin: window.location.origin,
                    playsinline: 1,
                    rel: 0
                },
                events: {
                    onReady: (event) => {
                        event.target.mute();
                        event.target.cueVideoById(videoId);
                    },
                    onStateChange: (event) => {
                        if (event.data === YT.PlayerState.CUED) finish(true);
                    },
                    onError: () => finish(false)
                }
            });
        } catch {
            finish(false);
        }
    });
}

async function findPlayableTrailers(candidates, limit = 12, onProgress = () => {}) {
    const playableIds = new Set();
    let cursor = 0;
    let checked = 0;
    const worker = async () => {
        while (cursor < candidates.length && playableIds.size < limit) {
            const anime = candidates[cursor++];
            if (await verifyTrailer(anime)) playableIds.add(String(anime.id));
            checked += 1;
            onProgress(checked, candidates.length, playableIds.size);
        }
    };
    await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker));
    return candidates.filter((anime) => playableIds.has(String(anime.id))).slice(0, limit);
}

function destroyActivePlayer() {
    playerSelection += 1;
    try { activePlayer?.destroy(); } catch { /* A player can still be initializing. */ }
    activePlayer = null;
}

function updateDiscoverListButton(anime) {
    if (!anime) return;
    let saved = false;
    try {
        const list = JSON.parse(localStorage.getItem("voidanime-watch-list") || "[]");
        saved = Array.isArray(list) && list.some((item) => String(item?.id) === String(anime.id)
            && String(item?.idSource || "anilist").toLowerCase() === "anilist");
    } catch {
        saved = false;
    }
    discoverAddToList.classList.toggle("is-saved", saved);
    discoverAddToList.setAttribute("aria-pressed", String(saved));
    discoverAddToList.setAttribute("aria-label", saved ? "Remove from watch list" : "Add to watch list");
    discoverAddToList.title = saved ? "Remove from watch list" : "Add to watch list";
    discoverAddToList.innerHTML = saved
        ? '<i class="fa-solid fa-check" aria-hidden="true"></i>'
        : '<i class="fa-solid fa-plus" aria-hidden="true"></i>';
}

function setFeatureDetails(anime) {
    discoverTitle.textContent = getDiscoverTitle(anime);
    discoverDescription.textContent = cleanDiscoverText(anime.description) || "A new adventure is waiting. Explore this anime to find out more.";
    discoverMeta.replaceChildren();

    const metadata = [
        anime.format,
        anime.seasonYear || anime.startDate?.year,
        ...(Array.isArray(anime.genres) ? anime.genres.slice(0, 3) : [])
    ].filter(Boolean);
    metadata.forEach((value) => {
        const chip = document.createElement("span");
        chip.textContent = String(value);
        discoverMeta.appendChild(chip);
    });

    discoverWatch.disabled = false;
    discoverDetails.disabled = false;
    discoverAddToList.disabled = false;
    document.getElementById("discoverListStatus").textContent = "";
    updateDiscoverListButton(anime);
}

function createPosterCard(anime, index) {
    const button = document.createElement("button");
    button.className = "discover-carousel-item discover-poster-button";
    button.type = "button";
    button.setAttribute("aria-label", `Play trailer for ${getDiscoverTitle(anime)}`);
    const image = document.createElement("img");
    image.src = getDiscoverPoster(anime);
    image.alt = "";
    image.loading = index < 5 ? "eager" : "lazy";
    button.appendChild(image);
    button.addEventListener("click", () => showAnime(anime, index));
    return button;
}

function createExpandedCard(anime) {
    const card = document.createElement("article");
    card.className = "discover-carousel-item is-expanded";
    card.setAttribute("aria-current", "true");
    card.setAttribute("aria-label", `${getDiscoverTitle(anime)} trailer`);

    const preview = document.createElement("img");
    preview.className = "discover-expanded-preview";
    preview.src = getTrailerArtwork(anime);
    preview.alt = "";

    const playerMount = document.createElement("div");
    playerMount.className = "discover-player-mount";
    playerMount.id = "discoverPlayerMount";

    const muteButton = document.createElement("button");
    muteButton.className = "discover-player-mute";
    muteButton.type = "button";
    muteButton.setAttribute("aria-label", "Unmute trailer");
    muteButton.setAttribute("aria-pressed", "false");
    muteButton.innerHTML = '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i>';
    muteButton.hidden = true;
    muteButton.addEventListener("click", () => {
        if (!activePlayer) return;
        const shouldMute = !activePlayer.isMuted();
        if (shouldMute) activePlayer.mute();
        else activePlayer.unMute();
        muteButton.setAttribute("aria-label", shouldMute ? "Unmute trailer" : "Mute trailer");
        muteButton.setAttribute("aria-pressed", String(!shouldMute));
        muteButton.innerHTML = shouldMute
            ? '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i>'
            : '<i class="fa-solid fa-volume-high" aria-hidden="true"></i>';
    });

    card.append(preview, playerMount, muteButton);
    return card;
}

function setEmptyCarousel(message) {
    destroyActivePlayer();
    activeAnime = null;
    activeFeatureIndex = -1;
    discoverCarousel.replaceChildren();
    const status = document.createElement("p");
    status.className = "discover-carousel-status";
    status.textContent = message;
    discoverCarousel.appendChild(status);
    discoverTitle.textContent = "No playable trailer found";
    discoverDescription.textContent = "Please try again later for more anime with an available trailer.";
    discoverMeta.replaceChildren();
    discoverWatch.disabled = true;
    discoverDetails.disabled = true;
    discoverAddToList.disabled = true;
    previousButton.disabled = true;
    nextButton.disabled = true;
}

function removeUnavailableAnime(animeId, selectionId) {
    if (selectionId !== playerSelection || String(activeAnime?.id) !== String(animeId)) return;
    const oldIndex = activeFeatureIndex;
    const keepAvailable = (anime) => String(anime.id) !== String(animeId);
    playableAnime = playableAnime.filter(keepAvailable);
    featuredAnime = [...playableAnime];
    if (featuredAnime.length) renderCarousel(Math.min(oldIndex, featuredAnime.length - 1));
    else setEmptyCarousel("No playable trailers found.");
}

function mountSelectedTrailer(anime, selectionId) {
    const videoId = getYouTubeTrailerId(anime);
    const mount = document.getElementById("discoverPlayerMount");
    if (!mount || !videoId || !window.YT?.Player) return;

    activePlayer = new YT.Player(mount, {
        width: "100%",
        height: "100%",
        videoId,
        playerVars: {
            autoplay: 1,
            controls: 1,
            enablejsapi: 1,
            mute: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0
        },
        events: {
            onReady: (event) => {
                if (selectionId !== playerSelection || String(activeAnime?.id) !== String(anime.id)) return;
                event.target.mute();
                event.target.playVideo();
            },
            onStateChange: (event) => {
                if (selectionId !== playerSelection || String(activeAnime?.id) !== String(anime.id)) return;
                if (event.data === YT.PlayerState.PLAYING) {
                    document.getElementById("discoverPlayerMount")?.classList.add("is-ready");
                    document.querySelector(".discover-player-mute")?.removeAttribute("hidden");
                }
            },
            onAutoplayBlocked: () => {
                if (selectionId !== playerSelection || String(activeAnime?.id) !== String(anime.id)) return;
                document.getElementById("discoverPlayerMount")?.classList.add("is-ready");
                document.querySelector(".discover-player-mute")?.removeAttribute("hidden");
            },
            onError: () => removeUnavailableAnime(anime.id, selectionId)
        }
    });
}

function showAnime(anime, featureIndex = -1, shouldCenter = true) {
    if (!anime) return;
    destroyActivePlayer();
    activeAnime = anime;
    activeFeatureIndex = featureIndex;
    setFeatureDetails(anime);

    discoverCarousel.replaceChildren(...featuredAnime.map((item, index) => (
        index === featureIndex && String(item.id) === String(anime.id)
            ? createExpandedCard(item)
            : createPosterCard(item, index)
    )));

    previousButton.disabled = featuredAnime.length < 2;
    nextButton.disabled = featuredAnime.length < 2;
    const selectedCard = discoverCarousel.querySelector(".is-expanded");
    if (shouldCenter && selectedCard) {
        selectedCard.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
    mountSelectedTrailer(anime, playerSelection);
}

function renderCarousel(selectedIndex = null) {
    featuredAnime = [...playableAnime];

    if (!featuredAnime.length) {
        setEmptyCarousel("No playable trailers found.");
        return;
    }

    const index = selectedIndex === null
        ? Math.min(2, featuredAnime.length - 1)
        : Math.max(0, Math.min(selectedIndex, featuredAnime.length - 1));
    showAnime(featuredAnime[index], index);
}

function updateDiscoverMood() {
    const moods = {
        Comedy: ["Pure Comedy", "For the laughs"],
        Action: ["High Energy", "Action and adventure"],
        Adventure: ["New Worlds", "For the journey"],
        Drama: ["Deep Stories", "For the feels"],
        Fantasy: ["Pure Fantasy", "For the wonder"],
        Mystery: ["Dark Mysteries", "For the clues"],
        Romance: ["Heartfelt Stories", "For the butterflies"],
        "Sci-Fi": ["Future Worlds", "For the unknown"],
        "Slice of Life": ["Everyday Magic", "For a quiet moment"],
        Sports: ["Game On", "For the comeback"]
    };
    const [label, tagline] = moods[selectedGenre] || (selectedGenre
        ? [selectedGenre, "Anime with playable trailers"]
        : ["For You", "Picked for your next watch"]);
    discoverMood.replaceChildren();
    const emphasis = document.createElement("strong");
    emphasis.textContent = label;
    const note = document.createElement("span");
    note.textContent = ` · ${tagline}`;
    discoverMood.append(emphasis, note);
}

function moveFeature(direction) {
    if (featuredAnime.length < 2) return;
    const nextIndex = (activeFeatureIndex + direction + featuredAnime.length) % featuredAnime.length;
    showAnime(featuredAnime[nextIndex], nextIndex);
}

function setDiscoverError(message) {
    setEmptyCarousel(message);
}

discoverWatch.addEventListener("click", () => {
    if (!activeAnime) return;
    const id = encodeURIComponent(String(activeAnime.id));
    window.location.href = `/watch/${id}/1?id=${id}&episode=1`;
});

discoverDetails.addEventListener("click", () => {
    if (activeAnime) window.location.href = getDetailsUrl(activeAnime);
});

discoverAddToList.addEventListener("click", () => {
    if (!activeAnime) return;
    const title = getDiscoverTitle(activeAnime);
    const matches = (item) => String(item?.id) === String(activeAnime.id)
        && String(item?.idSource || "anilist").toLowerCase() === "anilist";
    try {
        const stored = JSON.parse(localStorage.getItem("voidanime-watch-list") || "[]");
        const list = Array.isArray(stored) ? stored : [];
        const existingItem = list.find(matches);
        const alreadySaved = Boolean(existingItem);
        const updated = alreadySaved ? list.filter((item) => !matches(item)) : [...list, {
            id: activeAnime.id,
            idSource: "anilist",
            title,
            poster: getDiscoverPoster(activeAnime),
            score: activeAnime.averageScore ? (activeAnime.averageScore / 10).toFixed(1) : "N/A",
            year: activeAnime.seasonYear || activeAnime.startDate?.year || "",
            format: activeAnime.format || "",
            episodes: activeAnime.episodes || 0,
            genres: Array.isArray(activeAnime.genres) ? activeAnime.genres : [],
            status: "planned",
            progress: 0,
            addedAt: Date.now()
        }];
        localStorage.setItem("voidanime-watch-list", JSON.stringify(updated));
        window.AnimeCosmicMALWatchlist?.syncChange(alreadySaved ? existingItem : updated.find(matches), alreadySaved);
        updateDiscoverListButton(activeAnime);
        document.getElementById("discoverListStatus").textContent = alreadySaved ? `Removed ${title} from your list.` : `Added ${title} to your list.`;
    } catch {
        document.getElementById("discoverListStatus").textContent = "Your browser could not update your watch list.";
    }
});

previousButton.addEventListener("click", () => moveFeature(-1));
nextButton.addEventListener("click", () => moveFeature(1));


async function loadDiscover() {
    updateDiscoverMood();
    try {
        const catalogAnime = (await getAnime({ page: 1, perPage: 50, sort: "TRENDING_DESC" })).media || [];
        const trailerCandidates = catalogAnime.filter((anime) => anime && !anime.isAdult && getYouTubeTrailerId(anime));
        if (!trailerCandidates.length) throw new Error("No YouTube trailers were listed for the current anime picks.");

        const preferred = selectedGenre
            ? trailerCandidates.filter((anime) => Array.isArray(anime.genres) && anime.genres.includes(selectedGenre))
            : trailerCandidates;
        const orderedCandidates = [...preferred, ...trailerCandidates.filter((anime) => !preferred.includes(anime))]
            .filter((anime, index, list) => list.findIndex((item) => String(item.id) === String(anime.id)) === index)
            .slice(0, 20);

        trailerStatus.setAttribute("aria-label", "Checking which trailers can play");
        await loadYouTubePlayerApi();
        playableAnime = await findPlayableTrailers(orderedCandidates, 12, (checked, total, found) => {
            trailerStatus.setAttribute("aria-label", `Checking trailers: ${checked} of ${total} checked, ${found} playable`);
        });
        renderCarousel();
        trailerStatus.remove();
    } catch (error) {
        console.warn("Discover trailer availability check:", error);
        setDiscoverError("No playable trailers were found. Please try again later.");
    }
}

loadDiscover();
