const TMDB_API_BASE = "https://api.themoviedb.org";
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/original";

function normalizeTmdbTitle(value) {
    return String(value || "")
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/\b(?:\d+(?:st|nd|rd|th)\s+season|(?:season|part|cour)\s*(?:no\.?\s*)?(?:\d+|[ivxlcdm]+)|(?:final|first|second|third)\s+season)\b/gi, " ")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}

function getTitleVariants(title, alternateTitle) {
    const variants = [];
    for (const value of [title, alternateTitle]) {
        const full = normalizeTmdbTitle(value);
        const base = normalizeTmdbTitle(String(value || "").replace(/\b(?:\d+(?:st|nd|rd|th)\s+season|(?:season|part|cour)\s*(?:no\.?\s*)?(?:\d+|[ivxlcdm]+)|(?:final|first|second|third)\s+season)\b/gi, " "));
        for (const candidate of [full, base]) {
            if (candidate && !variants.includes(candidate)) variants.push(candidate);
        }
    }
    return variants.slice(0, 4);
}

function similarity(left, right) {
    if (!left || !right) return 0;
    if (left === right) return 1;

    const leftWords = new Set(left.split(" "));
    const rightWords = new Set(right.split(" "));
    const intersection = [...leftWords].filter((word) => rightWords.has(word)).length;
    if (!intersection) return 0;

    const shorter = Math.min(left.length, right.length);
    const longer = Math.max(left.length, right.length);
    const coverage = intersection / Math.min(leftWords.size, rightWords.size);
    const dice = (2 * intersection) / (leftWords.size + rightWords.size);
    if ((left.includes(right) || right.includes(left)) && shorter / longer >= 0.68) return 0.88;
    return coverage >= 0.8 && dice >= 0.7 ? dice : 0;
}

function scoreTmdbResult(result, targetTitles, type) {
    const names = type === "movie"
        ? [result?.title, result?.original_title]
        : [result?.name, result?.original_name];
    const normalizedNames = names.map(normalizeTmdbTitle).filter(Boolean);
    let score = 0;
    for (const name of normalizedNames) {
        for (const target of targetTitles) score = Math.max(score, similarity(target, name));
    }
    return score;
}

function isSafeBackdropPath(value) {
    return typeof value === "string" && /^\/[A-Za-z0-9._/-]+$/.test(value);
}

async function searchTmdb(type, query, accessToken) {
    const url = new URL(`/3/search/${type}`, TMDB_API_BASE);
    url.searchParams.set("query", query);
    url.searchParams.set("include_adult", "false");
    url.searchParams.set("language", "en-US");
    url.searchParams.set("page", "1");

    const response = await fetch(url, {
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`
        },
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`TMDB returned HTTP ${response.status}`);

    const payload = await response.json();
    return Array.isArray(payload?.results) ? payload.results : [];
}

export async function resolveTmdbBackdrop({ type, title, alternateTitle = "", accessToken }) {
    const mediaType = type === "movie" ? "movie" : "tv";
    const primaryTitle = String(title || "").trim().slice(0, 120);
    const secondaryTitle = String(alternateTitle || "").trim().slice(0, 120);
    if (!primaryTitle) return { backdropUrl: null, title: null, tmdbId: null };

    const targetTitles = getTitleVariants(primaryTitle, secondaryTitle);
    const queries = [...new Set([primaryTitle, secondaryTitle, primaryTitle.replace(/\b(?:\d+(?:st|nd|rd|th)\s+season|(?:season|part|cour)\s*(?:no\.?\s*)?(?:\d+|[ivxlcdm]+)|(?:final|first|second|third)\s+season)\b/gi, " ").replace(/\s+/g, " ").trim()])]
        .filter(Boolean)
        .slice(0, 3);

    const candidates = new Map();
    for (const query of queries) {
        const results = await searchTmdb(mediaType, query, accessToken);
        for (const result of results) {
            if (!isSafeBackdropPath(result?.backdrop_path)) continue;
            const score = scoreTmdbResult(result, targetTitles, mediaType);
            if (score < 0.7) continue;

            const id = Number(result.id);
            if (!Number.isSafeInteger(id) || id < 1) continue;
            const current = candidates.get(id);
            if (!current || score > current.score) candidates.set(id, { result, score });
        }
        if ([...candidates.values()].some((candidate) => candidate.score === 1)) break;
    }

    const best = [...candidates.values()].sort((a, b) =>
        b.score - a.score || Number(b.result.popularity || 0) - Number(a.result.popularity || 0)
    )[0];
    if (!best) return { backdropUrl: null, title: null, tmdbId: null };

    const displayTitle = mediaType === "movie"
        ? (best.result.title || best.result.original_title || null)
        : (best.result.name || best.result.original_name || null);
    return {
        backdropUrl: TMDB_IMAGE_BASE + best.result.backdrop_path,
        title: displayTitle,
        tmdbId: Number(best.result.id)
    };
}
