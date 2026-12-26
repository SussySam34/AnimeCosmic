// AnimeCosmic catalog adapter for the AniList GraphQL API.
const ANILIST_API_ENDPOINT = "https://graphql.anilist.co";
const ANILIST_CACHE_TTL = 10 * 60 * 1000;
const ANILIST_MAX_STALE = 30 * 24 * 60 * 60 * 1000;
const ANILIST_PAGE_SIZE = 24;
const ANILIST_RATE_LIMIT = 25;
const ANILIST_RATE_WINDOW = 60 * 1000;
const ANILIST_RATE_KEY = "voidanime:anilist-request-times:v1";
const ANILIST_CACHE_PREFIX = "voidanime:anilist-cache:v1:";
const anilistMemoryCache = new Map();
const anilistRequests = new Map();
const anilistRequestTimes = [];

const ANILIST_MEDIA_FIELDS = `
    id
    idMal
    title { romaji english native userPreferred }
    coverImage { extraLarge large medium color }
    bannerImage
    trailer { id site thumbnail }
    description
    averageScore
    isAdult
    popularity
    trending
    favourites
    episodes
    duration
    format
    status
    season
    seasonYear
    genres
    startDate { year month day }
    endDate { year month day }
    nextAiringEpisode { id airingAt timeUntilAiring episode }
    siteUrl
`;

function buildAniListPageQuery(variables, includeTags = false) {
    const declarations = ["$page: Int", "$perPage: Int", "$sort: [MediaSort]"];
    const argumentsList = ["type: ANIME", "sort: $sort"];

    // AniList currently returns HTTP 500 when empty catalog filters are sent as
    // explicit null arguments (notably format_in: null). Omit unused filters.
    if (variables.search) {
        declarations.push("$search: String");
        argumentsList.push("search: $search");
    }
    if (Array.isArray(variables.formats) && variables.formats.length > 0) {
        declarations.push("$formats: [MediaFormat]");
        argumentsList.push("format_in: $formats");
    }
    if (variables.status) {
        declarations.push("$status: MediaStatus");
        argumentsList.push("status: $status");
    }
    if (Number.isInteger(variables.startDateGreater)) {
        declarations.push("$startDateGreater: FuzzyDateInt");
        argumentsList.push("startDate_greater: $startDateGreater");
    }
    if (Number.isInteger(variables.startDateLesser)) {
        declarations.push("$startDateLesser: FuzzyDateInt");
        argumentsList.push("startDate_lesser: $startDateLesser");
    }
    if (Array.isArray(variables.genres) && variables.genres.length > 0) {
        declarations.push("$genres: [String]");
        argumentsList.push("genre_in: $genres");
    }
    if (variables.tag) {
        declarations.push("$tag: String");
        declarations.push("$minimumTagRank: Int");
        argumentsList.push("tag: $tag", "minimumTagRank: $minimumTagRank");
    }

    return `
        query AnimeCosmicCatalog(${declarations.join(", ")}) {
            Page(page: $page, perPage: $perPage) {
                pageInfo { currentPage hasNextPage perPage }
                media(${argumentsList.join(", ")}) {
                    ${ANILIST_MEDIA_FIELDS}
                    ${includeTags ? "tags { name category isAdult rank }" : ""}
                }
            }
        }
    `;
}

const ANILIST_MEDIA_BY_ID_QUERY = `
    query AnimeCosmicById($id: Int, $idMal: Int) {
        Media(id: $id, idMal: $idMal, type: ANIME) {
            ${ANILIST_MEDIA_FIELDS}
        }
    }
`;

const ANILIST_MEDIA_DETAIL_BY_ID_QUERY = `
    query AnimeCosmicDetailById($id: Int!) {
        Media(id: $id, type: ANIME) {
            ${ANILIST_MEDIA_FIELDS}
            streamingEpisodes { title thumbnail url site }
            studios(isMain: true) { nodes { name siteUrl } }
            characters(sort: ROLE, perPage: 6) {
                edges {
                    role
                    node { id name { full } image { medium } }
                    voiceActors(language: JAPANESE, sort: RELEVANCE) {
                        id name { full } image { medium }
                    }
                }
            }
            relations {
                edges {
                    relationType(version: 2)
                    node {
                        id
                        type
                        title { userPreferred }
                        coverImage { extraLarge large medium }
                        format
                    }
                }
            }
            recommendations(perPage: 6, sort: RATING_DESC) {
                nodes {
                    mediaRecommendation {
                        id
                        idMal
                        type
                        title { userPreferred english romaji native }
                        coverImage { extraLarge large medium }
                        format
                        averageScore
                        episodes
                        status
                        isAdult
                    }
                }
            }
            staff(perPage: 20, sort: RELEVANCE) {
                edges { role node { name { full } } }
            }
        }
    }
`;

const ANILIST_MEDIA_DETAIL_BY_MAL_ID_QUERY = `
    query AnimeCosmicDetailByMalId($idMal: Int!) {
        Media(idMal: $idMal, type: ANIME) {
            ${ANILIST_MEDIA_FIELDS}
            streamingEpisodes { title thumbnail url site }
            studios(isMain: true) { nodes { name siteUrl } }
            characters(sort: ROLE, perPage: 6) {
                edges {
                    role
                    node { id name { full } image { medium } }
                    voiceActors(language: JAPANESE, sort: RELEVANCE) {
                        id name { full } image { medium }
                    }
                }
            }
            relations {
                edges {
                    relationType(version: 2)
                    node {
                        id
                        type
                        title { userPreferred }
                        coverImage { extraLarge large medium }
                        format
                    }
                }
            }
            recommendations(perPage: 6, sort: RATING_DESC) {
                nodes {
                    mediaRecommendation {
                        id
                        idMal
                        type
                        title { userPreferred english romaji native }
                        coverImage { extraLarge large medium }
                        format
                        averageScore
                        episodes
                        status
                        isAdult
                    }
                }
            }
            staff(perPage: 20, sort: RELEVANCE) {
                edges { role node { name { full } } }
            }
        }
    }
`;

const ANILIST_CHARACTER_DETAIL_QUERY = `
    query AnimeCosmicCharacterDetail($id: Int!, $mediaPage: Int!, $mediaPerPage: Int!) {
        Character(id: $id) {
            id
            name { full native alternative }
            image { large medium }
            description
            gender
            dateOfBirth { year month day }
            age
            bloodType
            favourites
            siteUrl
            media(type: ANIME, sort: [POPULARITY_DESC], page: $mediaPage, perPage: $mediaPerPage) {
                pageInfo { currentPage hasNextPage perPage }
                edges {
                    characterRole
                    node {
                        ${ANILIST_MEDIA_FIELDS}
                    }
                }
            }
        }
    }
`;

const ANILIST_AIRING_QUERY = `
    query AnimeCosmicAiring($page: Int, $from: Int, $to: Int) {
        Page(page: $page, perPage: 50) {
            pageInfo { currentPage hasNextPage perPage }
            airingSchedules(
                airingAt_greater: $from
                airingAt_lesser: $to
                sort: TIME
            ) {
                id
                airingAt
                timeUntilAiring
                episode
                media { ${ANILIST_MEDIA_FIELDS} }
            }
        }
    }
`;

const ANILIST_MEDIA_AIRING_QUERY = `
    query AnimeCosmicMediaAiring($mediaId: Int!, $from: Int!, $to: Int!) {
        Page(page: 1, perPage: 50) {
            pageInfo { currentPage hasNextPage perPage }
            airingSchedules(
                mediaId: $mediaId
                airingAt_greater: $from
                airingAt_lesser: $to
                sort: TIME
            ) {
                id
                airingAt
                timeUntilAiring
                episode
                media { ${ANILIST_MEDIA_FIELDS} }
            }
        }
    }
`;

console.log("ANIMECOSMIC: AniList GraphQL catalog loaded");

function readStoredAniListCache(key) {
    try {
        const record = JSON.parse(localStorage.getItem(key) || "null");
        return Number.isFinite(record?.savedAt) && record?.payload ? record : null;
    } catch {
        return null;
    }
}

function storeAniListCache(key, record) {
    try {
        localStorage.setItem(key, JSON.stringify(record));
    } catch (error) {
        console.warn("AniList cache could not be saved:", error.message);
    }
}

function reserveAniListRequest() {
    const now = Date.now();
    let recent = anilistRequestTimes.filter((time) => now - time < ANILIST_RATE_WINDOW);
    try {
        const stored = JSON.parse(localStorage.getItem(ANILIST_RATE_KEY) || "[]");
        if (Array.isArray(stored)) recent = [...new Set([...recent, ...stored.filter(Number.isFinite)])]
            .filter((time) => now - time < ANILIST_RATE_WINDOW)
            .sort((a, b) => a - b);
    } catch { /* The in-memory limit still applies when browser storage is disabled. */ }
    if (recent.length >= ANILIST_RATE_LIMIT) return false;
    recent.push(now);
    anilistRequestTimes.push(now);
    try { localStorage.setItem(ANILIST_RATE_KEY, JSON.stringify(recent)); } catch { /* Cache storage is optional. */ }
    return true;
}

function getGraphQLErrorMessage(payload) {
    return Array.isArray(payload?.errors)
        ? payload.errors.map((error) => error?.message).filter(Boolean).join(" ")
        : "";
}

function makeAniListError(message, status = 0) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function waitForAniListRetry(milliseconds) {
    return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

async function requestAniList(query, variables = {}) {
    let transientRetries = 0;
    while (true) {
        if (!reserveAniListRequest()) {
            throw makeAniListError("AniList request limit reached in this browser; try again in a minute.", 429);
        }

        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch(ANILIST_API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json"
                },
                body: JSON.stringify({ query, variables }),
                cache: "no-store",
                signal: controller.signal
            });

            let payload;
            try { payload = await response.json(); } catch {
                throw makeAniListError(`AniList returned invalid JSON (HTTP ${response.status}).`, response.status);
            }

            const graphQLError = getGraphQLErrorMessage(payload);
            if (!response.ok) {
                const message = response.status === 403 && graphQLError
                    ? `AniList API is unavailable: ${graphQLError}`
                    : graphQLError || `AniList returned HTTP ${response.status}.`;
                throw makeAniListError(message, response.status);
            }
            if (graphQLError && !payload?.data) throw makeAniListError(graphQLError, response.status);
            return payload;
        } catch (error) {
            const retryable = error.name === "AbortError" || error instanceof TypeError || error.status >= 500;
            if (retryable && transientRetries < 1) {
                transientRetries += 1;
                await waitForAniListRetry(900);
                continue;
            }
            if (error.name === "AbortError") throw makeAniListError("AniList request timed out.");
            throw error;
        } finally {
            window.clearTimeout(timeout);
        }
    }
}

function getAniListCacheKey(operation, variables) {
    return ANILIST_CACHE_PREFIX + operation + ":" + JSON.stringify(variables);
}

async function getCachedAniListPayload(operation, query, variables) {
    const key = getAniListCacheKey(operation, variables);
    const memory = anilistMemoryCache.get(key);
    if (memory && Date.now() - memory.savedAt <= ANILIST_CACHE_TTL) return { payload: memory.payload, isStale: false };
    if (anilistRequests.has(key)) return anilistRequests.get(key);

    const stored = readStoredAniListCache(key);
    const storedAge = stored ? Date.now() - stored.savedAt : Infinity;
    if (stored && storedAge <= ANILIST_CACHE_TTL) {
        anilistMemoryCache.set(key, stored);
        return { payload: stored.payload, isStale: false };
    }

    const request = (async () => {
        try {
            const payload = await requestAniList(query, variables);
            if (!payload?.data) throw makeAniListError("AniList returned no data.");
            const record = { savedAt: Date.now(), payload };
            anilistMemoryCache.set(key, record);
            storeAniListCache(key, record);
            return { payload, isStale: false };
        } catch (error) {
            if (stored && storedAge <= ANILIST_MAX_STALE) {
                console.warn("AniList is unavailable; using saved catalog data:", error.message);
                anilistMemoryCache.set(key, stored);
                return { payload: stored.payload, isStale: true };
            }
            throw error;
        }
    })();

    anilistRequests.set(key, request);
    try {
        return await request;
    } finally {
        if (anilistRequests.get(key) === request) anilistRequests.delete(key);
    }
}

function normalizeAnimeStatus(value) {
    return String(value || "UNKNOWN").trim().toUpperCase().replace(/[\s-]+/g, "_");
}

function normalizeAnimeFormat(value) {
    const normalized = String(value || "ANIME").trim().toUpperCase().replace(/[\s-]+/g, "_");
    return ({ TV_SHORT: "TV", TV_SPECIAL: "SPECIAL" })[normalized] || normalized;
}

function normalizeAnime(row) {
    if (!row || !Number.isFinite(Number(row.id))) return null;
    const score = Number(row.averageScore);
    const year = Number(row.seasonYear || row.startDate?.year) || null;
    const nextAir = row.nextAiringEpisode || null;
    const poster = row.coverImage || {};

    return {
        id: Number(row.id),
        idMal: Number(row.idMal) || null,
        malId: Number(row.idMal) || null,
        idSource: "anilist",
        provider: "AniList",
        title: {
            romaji: row.title?.romaji || row.title?.userPreferred || row.title?.english || null,
            english: row.title?.english || row.title?.userPreferred || row.title?.romaji || null,
            native: row.title?.native || null,
            alternatives: []
        },
        coverImage: {
            extraLarge: poster.extraLarge || poster.large || poster.medium || "",
            large: poster.large || poster.extraLarge || poster.medium || "",
            medium: poster.medium || poster.large || poster.extraLarge || "",
            color: poster.color || null
        },
        bannerImage: row.bannerImage || "",
        trailer: row.trailer || null,
        description: row.description || "",
        averageScore: Number.isFinite(score) && score > 0 ? score : null,
        isAdult: row.isAdult === true,
        popularity: Number(row.popularity) || 0,
        trending: Number(row.trending) || 0,
        favourites: Number(row.favourites) || 0,
        episodes: Number(row.episodes) || null,
        duration: Number(row.duration) || null,
        format: normalizeAnimeFormat(row.format),
        status: normalizeAnimeStatus(row.status),
        season: row.season || null,
        seasonYear: year,
        genres: Array.isArray(row.genres) ? row.genres : [],
        tags: Array.isArray(row.tags) ? row.tags.map((tag) => ({
            name: tag?.name || "",
            category: tag?.category || "",
            isAdult: tag?.isAdult === true,
            rank: Number(tag?.rank) || 0
        })).filter((tag) => tag.name) : [],
        startDate: row.startDate || { year, month: null, day: null },
        endDate: row.endDate || null,
        nextAirTime: Number(nextAir?.airingAt) || null,
        nextAirEpisode: Number(nextAir?.episode) || null,
        siteUrl: row.siteUrl || `https://anilist.co/anime/${Number(row.id)}`,
        raw: row
    };
}

function getPagination(pageInfo, fallbackPage, fallbackPerPage) {
    return {
        currentPage: Number(pageInfo?.currentPage) || fallbackPage,
        hasNextPage: Boolean(pageInfo?.hasNextPage),
        lastPage: null,
        total: null,
        perPage: Number(pageInfo?.perPage) || fallbackPerPage
    };
}

function getFormatsForFilter(type) {
    const format = String(type || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!format) return null;
    if (format === "TV") return ["TV", "TV_SHORT"];
    if (format === "OVA") return ["OVA"];
    if (format === "ONA") return ["ONA"];
    if (format === "MOVIE") return ["MOVIE"];
    if (format === "SPECIAL") return ["SPECIAL"];
    return [format];
}

function getSortForAniList(sort) {
    const sortValue = Array.isArray(sort) ? sort[0] : sort;
    if (sortValue === "EPISODE_COUNT_DESC") return ["EPISODES_DESC"];
    if (sortValue === "TRENDING_DESC") return ["TRENDING_DESC", "POPULARITY_DESC"];
    if (sortValue) return [sortValue];
    return ["TRENDING_DESC", "POPULARITY_DESC"];
}

async function getAniListPage({ page = 1, perPage = ANILIST_PAGE_SIZE, search = "", type = "", status = "", genre = "", genres = [], year = "", tag = "", sort = "TRENDING_DESC", includeTags = false } = {}) {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const safePerPage = Math.max(1, Math.min(50, Math.floor(Number(perPage) || ANILIST_PAGE_SIZE)));
    const variables = {
        page: safePage,
        perPage: safePerPage,
        sort: getSortForAniList(sort)
    };
    const normalizedSearch = String(search || "").trim();
    const formats = getFormatsForFilter(type);
    const normalizedStatus = status ? normalizeAnimeStatus(status) : "";
    const normalizedYear = Number(year);
    const normalizedGenres = Array.isArray(genres) && genres.length
        ? genres.map((item) => String(item || "").trim()).filter(Boolean)
        : genre ? [String(genre)] : [];
    const normalizedTag = String(tag || "").trim();
    if (normalizedSearch) variables.search = normalizedSearch;
    if (formats?.length) variables.formats = formats;
    if (normalizedStatus) variables.status = normalizedStatus;
    if (Number.isInteger(normalizedYear) && normalizedYear >= 1900 && normalizedYear <= 2200) {
        variables.startDateGreater = normalizedYear * 10000;
        variables.startDateLesser = (normalizedYear + 1) * 10000;
    }
    if (normalizedGenres.length) variables.genres = normalizedGenres;
    if (normalizedTag) {
        variables.tag = normalizedTag;
        variables.minimumTagRank = 0;
    }

    const cacheBucket = includeTags ? "catalog-with-tags" : "catalog";
    const result = await getCachedAniListPayload(cacheBucket, buildAniListPageQuery(variables, includeTags), variables);
    const pageData = result.payload?.data?.Page;
    if (!pageData) throw makeAniListError("AniList returned an empty catalog page.");
    return {
        media: (Array.isArray(pageData.media) ? pageData.media : []).map(normalizeAnime).filter(Boolean),
        pageInfo: getPagination(pageData.pageInfo, safePage, safePerPage),
        provider: "AniList",
        isStale: result.isStale
    };
}

async function getAnime({ page = 1, perPage = ANILIST_PAGE_SIZE, search = "", type = "", status = "", sort = "TRENDING_DESC", genre = "", genres = [], year = "", tag = "", includeTags = false } = {}) {
    return getAniListPage({ page, perPage, search, type, status, sort, genre, genres, year, tag, includeTags });
}

async function searchAnime(search, page = 1) {
    const query = String(search || "").trim();
    if (!query) return {
        media: [],
        pageInfo: { currentPage: 1, hasNextPage: false, lastPage: null, total: null, perPage: ANILIST_PAGE_SIZE },
        provider: "AniList",
        isStale: false
    };
    return getAniListPage({ page, perPage: ANILIST_PAGE_SIZE, search: query, sort: ["SEARCH_MATCH", "POPULARITY_DESC"] });
}

async function getAniListDirectoryPage(kind, { page = 1, perPage = 24, search = "" } = {}) {
    const directory = {
        studios: {
            selection: "id name isAnimationStudio favourites siteUrl",
            normalize: (row) => ({
                id: Number(row.id),
                name: row.name || "Unknown studio",
                isAnimationStudio: row.isAnimationStudio === true,
                favourites: Number(row.favourites) || 0,
                siteUrl: row.siteUrl || `https://anilist.co/studio/${Number(row.id)}`
            })
        },
        characters: {
            selection: "id name { full native alternative } image { large medium } favourites siteUrl",
            normalize: (row) => ({
                id: Number(row.id),
                name: row.name || {},
                image: row.image || {},
                favourites: Number(row.favourites) || 0,
                siteUrl: row.siteUrl || `https://anilist.co/character/${Number(row.id)}`
            })
        }
    }[kind];

    if (!directory) throw new TypeError("Unsupported AniList directory type.");
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const safePerPage = Math.max(1, Math.min(25, Math.floor(Number(perPage) || 24)));
    const normalizedSearch = String(search || "").trim();
    const variables = { page: safePage, perPage: safePerPage };
    const declarations = ["$page: Int", "$perPage: Int"];
    const argumentsList = ["sort: [FAVOURITES_DESC]"];
    if (normalizedSearch) {
        declarations.push("$search: String");
        argumentsList.push("search: $search");
        variables.search = normalizedSearch;
    }

    const query = `
        query AnimeCosmic${kind === "studios" ? "Studios" : "Characters"}(${declarations.join(", ")}) {
            Page(page: $page, perPage: $perPage) {
                pageInfo { currentPage hasNextPage perPage }
                ${kind}(${argumentsList.join(", ")}) { ${directory.selection} }
            }
        }
    `;
    const result = await getCachedAniListPayload(`directory-${kind}`, query, variables);
    const pageData = result.payload?.data?.Page;
    if (!pageData) throw makeAniListError(`AniList returned an empty ${kind} page.`);
    return {
        items: (Array.isArray(pageData[kind]) ? pageData[kind] : []).map(directory.normalize).filter((item) => Number.isFinite(item.id) && item.id > 0),
        pageInfo: getPagination(pageData.pageInfo, safePage, safePerPage),
        provider: "AniList",
        isStale: result.isStale
    };
}

async function searchAniListStudios(search = "", page = 1) {
    return getAniListDirectoryPage("studios", { search, page, perPage: 24 });
}

async function searchAniListCharacters(search = "", page = 1) {
    return getAniListDirectoryPage("characters", { search, page, perPage: 24 });
}

async function getAniListCharacterDetails(id, mediaPage = 1, mediaPerPage = 24) {
    const characterId = Number(id);
    if (!Number.isInteger(characterId) || characterId <= 0) return null;
    const safePage = Math.max(1, Math.floor(Number(mediaPage) || 1));
    const safePerPage = Math.max(1, Math.min(25, Math.floor(Number(mediaPerPage) || 24)));
    const variables = { id: characterId, mediaPage: safePage, mediaPerPage: safePerPage };
    const result = await getCachedAniListPayload("character-detail", ANILIST_CHARACTER_DETAIL_QUERY, variables);
    const row = result.payload?.data?.Character;
    if (!row) return null;

    const connection = row.media || {};
    const appearances = (Array.isArray(connection.edges) ? connection.edges : []).map((edge) => ({
        role: edge?.characterRole || "",
        anime: normalizeAnime(edge?.node)
    })).filter((appearance) => appearance.anime && !appearance.anime.isAdult);

    return {
        character: {
            id: Number(row.id),
            name: row.name || {},
            image: row.image || {},
            description: row.description || "",
            gender: row.gender || "",
            dateOfBirth: row.dateOfBirth || {},
            age: row.age || "",
            bloodType: row.bloodType || "",
            favourites: Number(row.favourites) || 0,
            siteUrl: row.siteUrl || `https://anilist.co/character/${Number(row.id)}`
        },
        appearances,
        pageInfo: getPagination(connection.pageInfo, safePage, safePerPage),
        provider: "AniList",
        isStale: result.isStale
    };
}

async function getTrendingAnime(page = 1) {
    return getAnime({ page, perPage: 50, sort: "TRENDING_DESC" });
}

async function getLatestAnime(page = 1) {
    return getAnime({ page, perPage: 20, sort: "START_DATE_DESC" });
}

async function getPopularAnime(page = 1) {
    return getAnime({ page, perPage: 20, sort: "SCORE_DESC" });
}

async function filterAnime(filters = {}, page = 1) {
    return getAnime({
        page,
        perPage: ANILIST_PAGE_SIZE,
        type: filters.type || "",
        status: filters.status || "",
        genre: filters.genre || "",
        sort: filters.sort || "TRENDING_DESC"
    });
}

async function getAnimeById(id) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const variables = { id: numericId, idMal: null };
    const result = await getCachedAniListPayload("media", ANILIST_MEDIA_BY_ID_QUERY, variables);
    return normalizeAnime(result.payload?.data?.Media);
}

async function getAnimeDetailById(id) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const variables = { id: numericId };
    const result = await getCachedAniListPayload("media-detail", ANILIST_MEDIA_DETAIL_BY_ID_QUERY, variables);
    return normalizeAnime(result.payload?.data?.Media);
}

async function getAnimeDetailByMalId(malId) {
    const numericId = Number(malId);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const variables = { idMal: numericId };
    const result = await getCachedAniListPayload("media-detail-mal", ANILIST_MEDIA_DETAIL_BY_MAL_ID_QUERY, variables);
    return normalizeAnime(result.payload?.data?.Media);
}

async function getAnimeByMalId(malId) {
    const numericId = Number(malId);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const variables = { id: null, idMal: numericId };
    const result = await getCachedAniListPayload("media", ANILIST_MEDIA_BY_ID_QUERY, variables);
    return normalizeAnime(result.payload?.data?.Media);
}

async function getAiringSchedulePage(airingAtGreater, airingAtLesser, page = 1) {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const from = Math.max(0, Math.floor(Number(airingAtGreater) || 0));
    const to = Math.max(from, Math.floor(Number(airingAtLesser) || from));
    const variables = { page: safePage, from, to };
    const result = await getCachedAniListPayload("airing", ANILIST_AIRING_QUERY, variables);
    const pageData = result.payload?.data?.Page;
    if (!pageData) throw makeAniListError("AniList returned an empty airing schedule.");
    const airingSchedules = (Array.isArray(pageData.airingSchedules) ? pageData.airingSchedules : []).map((item) => ({
        id: String(item.id),
        airingAt: Number(item.airingAt),
        timeUntilAiring: Number(item.timeUntilAiring),
        episode: Number(item.episode),
        media: normalizeAnime(item.media)
    })).filter((item) => item.media && Number.isFinite(item.airingAt));
    return {
        pageInfo: getPagination(pageData.pageInfo, safePage, 50),
        airingSchedules,
        media: [...new Map(airingSchedules.map((item) => [item.media.id, item.media])).values()],
        provider: "AniList",
        isStale: result.isStale
    };
}

async function getAnimeAiringSchedule(id, airingAtGreater = Math.floor(Date.now() / 1000), airingAtLesser = airingAtGreater + 30 * 24 * 60 * 60) {
    const mediaId = Number(id);
    if (!Number.isInteger(mediaId) || mediaId <= 0) return { airingSchedules: [], provider: "AniList", isStale: false };
    const from = Math.max(0, Math.floor(Number(airingAtGreater) || 0));
    const to = Math.max(from, Math.floor(Number(airingAtLesser) || from));
    const variables = { mediaId, from, to };
    const result = await getCachedAniListPayload("media-airing", ANILIST_MEDIA_AIRING_QUERY, variables);
    const pageData = result.payload?.data?.Page;
    if (!pageData) throw makeAniListError("AniList returned an empty anime airing schedule.");
    const airingSchedules = (Array.isArray(pageData.airingSchedules) ? pageData.airingSchedules : []).map((item) => ({
        id: String(item.id),
        airingAt: Number(item.airingAt),
        timeUntilAiring: Number(item.timeUntilAiring),
        episode: Number(item.episode),
        media: normalizeAnime(item.media)
    })).filter((item) => item.media && Number.isFinite(item.airingAt));
    return { airingSchedules, provider: "AniList", isStale: result.isStale };
}

async function testAniListCatalog() {
    try {
        const result = await getPopularAnime(1);
        if (result?.media?.length) {
            console.log("ANIMECOSMIC: AniList catalog connection successful", result.media[0]);
            return true;
        }
        console.warn("ANIMECOSMIC: AniList returned no anime");
        return false;
    } catch (error) {
        console.error("ANIMECOSMIC: AniList catalog connection failed", error);
        return false;
    }
}

console.log("ANIMECOSMIC: AniList catalog adapter ready");
