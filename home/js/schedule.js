// ======================================================
// ANIMECOSMIC WEEKLY AIRING SCHEDULE
// ======================================================

let scheduleWeekOffset = 0;
let selectedScheduleDate = null;
let scheduleFilter = "all";
let scheduleItems = [];
let scheduleRequestId = 0;
const scheduleWeekCache = new Map();
const scheduleAnimeById = new Map();
const scheduleAnimatedEntryKeys = new Set();
let scheduleEntryObserver = null;
let scheduleScrollVelocity = 0;
let scheduleLastScrollY = window.scrollY;
let scheduleLastScrollTime = performance.now();

window.addEventListener("scroll", () => {
    const now = performance.now();
    const elapsed = Math.max(now - scheduleLastScrollTime, 1);
    const distance = Math.abs(window.scrollY - scheduleLastScrollY);
    const currentVelocity = distance / elapsed;
    const previousVelocity = scheduleScrollVelocity * Math.exp(-elapsed / 350);

    scheduleScrollVelocity = previousVelocity * 0.35 + currentVelocity * 0.65;
    scheduleLastScrollY = window.scrollY;
    scheduleLastScrollTime = now;
}, { passive: true });

function getScheduleRevealMotion() {
    const idleTime = performance.now() - scheduleLastScrollTime;
    const recentVelocity = scheduleScrollVelocity * Math.exp(-idleTime / 350);
    const speedFactor = Math.min(recentVelocity / 1.4, 1);

    return {
        duration: Math.round(600 - speedFactor * 400),
        stagger: Math.round(65 * (1 - speedFactor))
    };
}

function escapeHTML(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getAnimeTitle(anime) {
    return anime?.title?.english || anime?.title?.romaji || anime?.title?.native || "Unknown Anime";
}

function cleanDescription(description) {
    if (!description) return "No description available.";
    const temp = document.createElement("div");
    temp.innerHTML = description;
    return temp.textContent.replace(/\s+/g, " ").trim();
}
// ======================================================
// WEEKLY AIRING SCHEDULE
// ======================================================

function addLocalDays(date, count) {

    const next = new Date(date);
    next.setDate(next.getDate() + count);
    return next;

}


function getMonday(date) {

    const monday = new Date(date);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return monday;

}


function getScheduleWeekStart() {

    return addLocalDays(getMonday(new Date()), scheduleWeekOffset * 7);

}


function getLocalDateKey(date) {

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("-");

}


function formatScheduleDate(date, options) {

    return new Intl.DateTimeFormat(undefined, options).format(date);

}


function getScheduleWeekLabel(start) {

    const end = addLocalDays(start, 6);
    const startYear = start.getFullYear();
    const endYear = end.getFullYear();
    const startPart = formatScheduleDate(start, { weekday: "short", month: "short", day: "numeric" });
    const endPart = formatScheduleDate(end, { weekday: "short", month: "short", day: "numeric" });
    const year = startYear === endYear ? endYear : `${startYear}–${endYear}`;

    return `${startPart} – ${endPart}, ${year} · your timezone`;

}


function formatScheduleTime(timestamp) {

    return new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit"
    }).format(new Date(timestamp * 1000));

}


function formatScheduleCountdown(timestamp) {

    const difference = timestamp * 1000 - Date.now();
    const totalMinutes = Math.ceil(Math.abs(difference) / 60000);
    let remaining;

    if (totalMinutes < 60) {
        remaining = `${totalMinutes}m`;
    } else if (totalMinutes < 1440) {
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        remaining = minutes ? `${hours}h ${minutes}m` : `${hours}h`;
    } else {
        const days = Math.floor(totalMinutes / 1440);
        const hours = Math.floor((totalMinutes % 1440) / 60);
        remaining = hours ? `${days}d ${hours}h` : `${days}d`;
    }

    if (difference > 0 && totalMinutes === 0) {
        return "IN <1M";
    }

    return difference >= 0 ? `IN ${remaining}` : `AIRED ${remaining} AGO`;

}


function updateScheduleClock() {

    const clock = document.getElementById("scheduleClock");
    const timezone = document.getElementById("scheduleTimezone");
    const now = new Date();

    if (clock) {
        clock.textContent = new Intl.DateTimeFormat(undefined, {
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit"
        }).format(now);
    }

    if (timezone) {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
        timezone.textContent = `Your timezone · ${zone}`;
    }

    updateScheduleTimelineMarker(now);

}


function updateScheduleTimelineMarker(now = new Date()) {

    const list = document.getElementById("scheduleList");
    const marker = document.getElementById("scheduleCurrentTimeMarker");
    if (!list || !marker) return;

    const todayKey = getLocalDateKey(now);
    if (selectedScheduleDate !== todayKey) {
        marker.hidden = true;
        return;
    }

    const entries = Array.from(list.querySelectorAll(".schedule-entry[data-schedule-airing-at]"));
    if (entries.length === 0) {
        marker.hidden = true;
        return;
    }

    const nowSeconds = now.getTime() / 1000;
    const nextIndex = entries.findIndex((entry) => Number(entry.dataset.scheduleAiringAt) >= nowSeconds);
    let earlierEntry;
    let laterEntry;

    if (nextIndex < 0) {
        earlierEntry = laterEntry = entries[entries.length - 1];
    } else if (nextIndex === 0) {
        earlierEntry = laterEntry = entries[0];
    } else {
        earlierEntry = entries[nextIndex - 1];
        laterEntry = entries[nextIndex];
    }

    const markerOffset = (entry) => {
        const timeLabel = entry.querySelector(".schedule-entry-time");
        return entry.offsetTop + (timeLabel?.offsetTop || 0) + 21;
    };
    const earlierY = markerOffset(earlierEntry);
    const laterY = markerOffset(laterEntry);
    const earlierTime = Number(earlierEntry.dataset.scheduleAiringAt);
    const laterTime = Number(laterEntry.dataset.scheduleAiringAt);
    const progress = laterTime > earlierTime
        ? Math.max(0, Math.min(1, (nowSeconds - earlierTime) / (laterTime - earlierTime)))
        : 0;
    const top = earlierY + (laterY - earlierY) * progress;

    marker.hidden = false;
    marker.style.top = `${top}px`;
    marker.title = `Now · ${formatScheduleTime(nowSeconds)}`;
    marker.setAttribute("aria-label", `Current time ${formatScheduleTime(nowSeconds)}`);

}


function hasHentaiGenre(anime) {
    return Array.isArray(anime?.genres)
        && anime.genres.some((genre) => String(genre).trim().toLowerCase() === "hentai");
}


function getScheduleItemsForDate(dateKey) {

    return scheduleItems.filter((item) => {
        return getLocalDateKey(new Date(item.airingAt * 1000)) === dateKey;
    });

}

function observeScheduleEntryReveal(list) {
    scheduleEntryObserver?.disconnect();

    if (!("IntersectionObserver" in window)) return;

    const entries = Array.from(list.querySelectorAll("[data-schedule-entry-key]"))
        .filter((entry) => !scheduleAnimatedEntryKeys.has(entry.dataset.scheduleEntryKey));
    if (entries.length === 0) return;

    scheduleEntryObserver = new IntersectionObserver((observations, observer) => {
        observations.forEach((observation) => {
            if (!observation.isIntersecting) return;

            const entry = observation.target;
            const motion = getScheduleRevealMotion();
            const order = Number(entry.dataset.scheduleRevealOrder) || 0;
            entry.style.setProperty("--schedule-entry-duration", `${motion.duration}ms`);
            entry.style.setProperty("--schedule-entry-delay", `${order * motion.stagger}ms`);
            scheduleAnimatedEntryKeys.add(entry.dataset.scheduleEntryKey);
            entry.classList.add("is-visible");
            observer.unobserve(entry);
        });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });

    entries.forEach((entry, index) => {
        entry.classList.add("schedule-entry-reveal");
        entry.dataset.scheduleRevealOrder = String(Math.min(index, 4));
        scheduleEntryObserver.observe(entry);
    });
}


function renderScheduleDays() {

    const container = document.getElementById("scheduleDays");
    const weekLabel = document.getElementById("scheduleWeekLabel");
    if (!container) return;

    const start = getScheduleWeekStart();
    const todayKey = getLocalDateKey(new Date());
    const days = Array.from({ length: 7 }, (_, index) => addLocalDays(start, index));

    if (!selectedScheduleDate || !days.some((day) => getLocalDateKey(day) === selectedScheduleDate)) {
        selectedScheduleDate = scheduleWeekOffset === 0 ? todayKey : getLocalDateKey(start);
    }

    if (weekLabel) {
        weekLabel.textContent = getScheduleWeekLabel(start);
    }

    container.innerHTML = days.map((day) => {
        const dateKey = getLocalDateKey(day);
        const count = getScheduleItemsForDate(dateKey).length;
        const selected = dateKey === selectedScheduleDate;
        const today = dateKey === todayKey;

        return `
            <button class="schedule-day${selected ? " is-selected" : ""}${today ? " is-today" : ""}"
                type="button" data-schedule-date="${dateKey}" aria-pressed="${selected}">
                <span class="schedule-day-date">${escapeHTML(formatScheduleDate(day, { month: "short", day: "numeric" }))}</span>
                <span class="schedule-day-name">${escapeHTML(formatScheduleDate(day, { weekday: "short" }))}</span>
                <span class="schedule-day-count">${count} ${count === 1 ? "episode" : "episodes"}</span>
            </button>
        `;
    }).join("");

}


function renderScheduleEntries() {

    const list = document.getElementById("scheduleList");
    const summary = document.getElementById("scheduleDaySummary");
    if (!list) return;

    const dayItems = getScheduleItemsForDate(selectedScheduleDate);
    const now = Date.now();
    const visibleItems = scheduleFilter === "upcoming"
        ? dayItems.filter((item) => item.airingAt * 1000 >= now)
        : dayItems;
    const selectedDate = new Date(`${selectedScheduleDate}T12:00:00`);

    if (summary) {
        const dayLabel = formatScheduleDate(selectedDate, { weekday: "short", month: "short", day: "numeric" });
        const countLabel = `${visibleItems.length} ${visibleItems.length === 1 ? "episode" : "episodes"}`;
        summary.innerHTML = `<strong>${escapeHTML(dayLabel)}</strong> · ${escapeHTML(countLabel)}`;
    }

    if (visibleItems.length === 0) {
        const message = scheduleFilter === "upcoming"
            ? "No upcoming episodes are scheduled for this day."
            : "AniList has no next episode listed for this day.";
        list.innerHTML = `<div class="schedule-message"><span class="schedule-message-copy">${escapeHTML(message)}</span></div>`;
        list.setAttribute("aria-busy", "false");
        return;
    }

    const entries = visibleItems.map((item) => {
        const media = item.media;
        const title = getAnimeTitle(media);
        const poster = media.coverImage?.large || media.coverImage?.medium || "";
        const description = cleanDescription(media.description);
        const genres = Array.isArray(media.genres) ? media.genres.slice(0, 2) : [];
        const tags = genres.length
            ? genres.map((genre) => `<span class="schedule-tag">${escapeHTML(genre)}</span>`).join("")
            : `<span class="schedule-tag">${escapeHTML(media.format || "TV")}</span>`;
        const episodeNumber = String(item.episode).padStart(2, "0");
        const imageBadges = window.AnimeCosmicCardMetadata?.renderImageBadges(media, { compact: true }) || "";

        return `
            <article class="schedule-entry" data-schedule-entry-key="${Number(media.id)}-${Number(item.episode)}-${Number(item.airingAt)}" data-schedule-airing-at="${Number(item.airingAt)}">
                <time class="schedule-entry-time" datetime="${new Date(item.airingAt * 1000).toISOString()}">${escapeHTML(formatScheduleTime(item.airingAt))}</time>
                <button class="schedule-card" type="button" data-schedule-anime-id="${Number(media.id)}" aria-label="${escapeHTML(`${title}, episode ${item.episode}, ${formatScheduleTime(item.airingAt)}`)}">
                    <span class="schedule-poster-wrap">
                        ${poster ? `<img class="schedule-poster" src="${escapeHTML(poster)}" alt="" loading="lazy">` : `<span class="schedule-poster" aria-hidden="true"></span>`}
                        ${imageBadges}
                    </span>
                    <span class="schedule-card-content">
                        <span class="schedule-card-topline">
                            <strong class="schedule-card-title">${escapeHTML(title)}</strong>
                            <span class="schedule-countdown">${escapeHTML(formatScheduleCountdown(item.airingAt))}</span>
                        </span>
                        <span class="schedule-episode">Episode ${escapeHTML(episodeNumber)}</span>
                        <span class="schedule-description">${escapeHTML(description.slice(0, 240))}</span>
                        <span class="schedule-tags">${tags}</span>
                    </span>
                </button>
            </article>
        `;
    }).join("");

    const todayKey = getLocalDateKey(new Date());
    const currentTimeMarker = selectedScheduleDate === todayKey
        ? `<span class="schedule-current-time-marker" id="scheduleCurrentTimeMarker" role="img" aria-label="Current local time"></span>`
        : "";
    list.innerHTML = `${currentTimeMarker}${entries}`;
    observeScheduleEntryReveal(list);
    updateScheduleTimelineMarker(new Date(now));
    list.setAttribute("aria-busy", "false");

}


async function loadScheduleWeek() {

    const list = document.getElementById("scheduleList");
    const start = getScheduleWeekStart();
    const end = addLocalDays(start, 7);
    const cacheKey = getLocalDateKey(start);
    const requestId = ++scheduleRequestId;

    if (list) {
        list.innerHTML = `<div class="schedule-message"><span class="schedule-spinner" aria-hidden="true"><span></span><span></span><span></span></span>Loading airing schedule...</div>`;
        list.setAttribute("aria-busy", "true");
    }

    scheduleItems = [];
    renderScheduleDays();

    try {
        let results = scheduleWeekCache.get(cacheKey);

        if (!results) {
            const from = Math.floor(start.getTime() / 1000) - 1;
            const to = Math.floor(end.getTime() / 1000);
            const collected = [];
            let page = 1;
            let hasNextPage = true;

            while (hasNextPage && page <= 3) {
                const result = await getAiringSchedulePage(from, to, page);
                collected.push(...(result?.airingSchedules || []));
                hasNextPage = Boolean(result?.pageInfo?.hasNextPage) && page < 3;
                page += 1;
            }

            results = {
                provider: "AniList",
                airingSchedules: collected.filter((item) => item?.media && Number.isFinite(Number(item.airingAt)))
            };
            scheduleWeekCache.set(cacheKey, results);
        }

        if (requestId !== scheduleRequestId) return;

        scheduleItems = (results.airingSchedules || [])
            .filter((item) => item?.media && !hasHentaiGenre(item.media))
            .slice()
            .sort((a, b) => a.airingAt - b.airingAt);
        scheduleItems.forEach((item) => {
            if (item.media?.id) scheduleAnimeById.set(Number(item.media.id), item.media);
        });
        renderScheduleDays();
        renderScheduleEntries();

        if (scheduleItems.length && window.AnimeCosmicCardMetadata) {
            const itemsForEnrichment = scheduleItems;
            window.AnimeCosmicCardMetadata.enrichMany(itemsForEnrichment.map((item) => item.media))
                .then((enrichedMedia) => {
                    if (requestId !== scheduleRequestId) return;
                    const metadataByAnimeId = new Map(enrichedMedia.map((anime) => [Number(anime.id), anime]));
                    scheduleItems = scheduleItems.map((item) => ({
                        ...item,
                        media: metadataByAnimeId.get(Number(item.media?.id)) || item.media
                    }));
                    scheduleItems.forEach((item) => {
                        if (item.media?.id) scheduleAnimeById.set(Number(item.media.id), item.media);
                    });
                    renderScheduleEntries();
                })
                .catch((error) => console.warn("Schedule episode badges could not be enriched:", error));
        }

    } catch (error) {
        console.error("Airing schedule error:", error);
        if (requestId !== scheduleRequestId || !list) return;
        list.innerHTML = `
            <div class="schedule-message">
                <span class="schedule-message-copy">Airing times could not be loaded right now. Please try again in a moment.</span>
            </div>
        `;
        list.setAttribute("aria-busy", "false");
    }

}


const scheduleDays = document.getElementById("scheduleDays");
if (scheduleDays) {
    scheduleDays.addEventListener("click", (event) => {
        const button = event.target.closest("[data-schedule-date]");
        if (!button) return;
        selectedScheduleDate = button.dataset.scheduleDate;
        renderScheduleDays();
        renderScheduleEntries();
    });
}


const previousScheduleWeek = document.getElementById("schedulePreviousWeek");
if (previousScheduleWeek) {
    previousScheduleWeek.addEventListener("click", () => {
        scheduleWeekOffset -= 1;
        selectedScheduleDate = null;
        loadScheduleWeek();
    });
}


const nextScheduleWeek = document.getElementById("scheduleNextWeek");
if (nextScheduleWeek) {
    nextScheduleWeek.addEventListener("click", () => {
        scheduleWeekOffset += 1;
        selectedScheduleDate = null;
        loadScheduleWeek();
    });
}


const currentScheduleWeek = document.getElementById("scheduleToday");
if (currentScheduleWeek) {
    currentScheduleWeek.addEventListener("click", () => {
        scheduleWeekOffset = 0;
        selectedScheduleDate = getLocalDateKey(new Date());
        loadScheduleWeek();
    });
}


document.querySelectorAll("[data-schedule-filter]").forEach((button) => {
    button.addEventListener("click", () => {
        scheduleFilter = button.dataset.scheduleFilter || "all";
        document.querySelectorAll("[data-schedule-filter]").forEach((filterButton) => {
            const isActive = filterButton === button;
            filterButton.classList.toggle("is-active", isActive);
            filterButton.setAttribute("aria-pressed", String(isActive));
        });
        renderScheduleEntries();
    });
});


const scheduleList = document.getElementById("scheduleList");
if (scheduleList) {
    scheduleList.addEventListener("click", (event) => {
        const card = event.target.closest("[data-schedule-anime-id]");
        if (!card) return;
        openScheduleAnimeDetails(scheduleAnimeById.get(Number(card.dataset.scheduleAnimeId)));
    });
}


updateScheduleClock();
setInterval(() => {
    updateScheduleClock();
}, 1000);

setInterval(() => {
    renderScheduleEntries();
}, 30000);

loadScheduleWeek();


function openScheduleAnimeDetails(anime) {
    if (!anime?.id) return;
    const detailsUrl = new URL("anime.html", window.location.href);
    detailsUrl.searchParams.set("id", anime.id);
    if (anime.idMal) detailsUrl.searchParams.set("mal", anime.idMal);
    window.location.href = detailsUrl.toString();
}

const scheduleMenu = document.getElementById("mobileMenu");
const scheduleMenuOverlay = document.getElementById("menuOverlay");
function closeScheduleMenu() {
    scheduleMenu?.classList.remove("open");
    scheduleMenuOverlay?.classList.remove("active");
    document.getElementById("menuBtn")?.setAttribute("aria-expanded", "false");
}
document.getElementById("menuBtn")?.addEventListener("click", () => {
    scheduleMenu?.classList.add("open");
    scheduleMenuOverlay?.classList.add("active");
    document.getElementById("menuBtn")?.setAttribute("aria-expanded", "true");
});
document.getElementById("closeMenu")?.addEventListener("click", closeScheduleMenu);
scheduleMenuOverlay?.addEventListener("click", closeScheduleMenu);
scheduleMenu?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeScheduleMenu));
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        closeScheduleAnimeModal();
        closeScheduleMenu();
    }
});
