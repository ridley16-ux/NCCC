import { buildPodcastEpisodeSchemaFromFilm, injectJsonLd } from "/assets/js/seo.js";
import {
  getFilmCategory,
  getFilmDisplayTitle,
  getFilmRosetteMeta,
  getPosterForFilm,
  getScoreLabelForFilm,
  isRewrittenFilm,
  isEligibleForKevPick,
  loadFilmsData
} from "/assets/js/films-data.js?v=20261215-performance";

const BASE_URL = "https://nocontextcinemaclub.com/";
const awardsPage = document.body.dataset.page === "awards";
let allFilms = [];
let currentFilter = "rewritten";
let currentSort = "rating-desc";
let filmSearchQuery = "";
let lastScoreFetchKey = "";
const FILTER_STORAGE_KEY = "nccc_film_filter";
const VALID_UI_FILTERS = new Set(["all", "rewritten", "real"]);
const listenerScores = {};
const audienceScores = {};
const RATING_STORAGE_KEY = "nccc_film_ratings";
const SUPABASE_URL = "https://johklrouorflqfmzpiaw.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpvaGtscm91b3JmbHFmbXpwaWF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk5NzgzNDQsImV4cCI6MjA4NTU1NDM0NH0.28kgIYh_BW-Ok2EHtxvm0NZM4e_0k2HzSFN0bkj9NPw";
const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const localRatings = awardsPage ? {} : loadLocalRatings();
const includeFutureFilms = window.NCCC_OPS?.includeFuture === true;
let openTooltip = null;

const BOX_OFFICE_BOMB_MIN_VOTES = 3;
const INSIGHT_MIN_VOTES = 1;
const INSIGHT_GAP_MIN = 1;
const INSIGHT_DIV_MIN = 1;
const AWARDS_CONTENT_ID = "film-awards-content";
const REWRITE_RANKINGS_SECTION_ID = "rewrite-rankings";
let awardsExpanded = false;
let awardsLastUpdatedAt = null;

// Award calculation approach: central config with winner selectors for the live Rob films dataset.
const AWARDS = [
  {
    key: "kev-pick",
    label: "Kev’s Pick",
    emoji: "🏆",
    rosetteClass: "rosette--kev-pick",
    description: "Awarded to the film that Kev loves the most.",
    getWinners: (films, aggregates) => {
      let topKevRating = null;
      const tiedFilms = [];
      films.forEach((film) => {
        if (!isEligibleForKevPick(film)) return;
        const kevRating = getKevRating10(film, aggregates);
        const normalisedKevRating = normaliseScoreToPercent(kevRating);
        if (!Number.isFinite(normalisedKevRating)) return;
        if (topKevRating === null || normalisedKevRating > topKevRating) {
          topKevRating = normalisedKevRating;
          tiedFilms.length = 0;
          tiedFilms.push(film);
          return;
        }
        if (normalisedKevRating === topKevRating) {
          tiedFilms.push(film);
        }
      });
      if (tiedFilms.length <= 1) return tiedFilms;
      tiedFilms.sort((a, b) => {
        const aDate = parseTimestamp(a?.podcastDate)?.getTime() ?? null;
        const bDate = parseTimestamp(b?.podcastDate)?.getTime() ?? null;
        const aHasDate = Number.isFinite(aDate);
        const bHasDate = Number.isFinite(bDate);
        if (aHasDate && bHasDate && aDate !== bDate) return aDate - bDate;
        if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
        return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
      });
      return [tiedFilms[0]];
    }
  },
  {
    key: "listener-pick",
    label: "Listener Pick",
    emoji: "❤️",
    rosetteClass: "rosette--listener-pick",
    description: "Awarded to the film that listeners can't live without.",
    getWinners: (films, aggregates) => getTopAwardWinners(films, (film) => {
      const listenerAvg = getListenerAverage10(film, aggregates);
      const listenerCount = getListenerCount(film, aggregates);
      if (!Number.isFinite(listenerAvg) || listenerCount <= 0) return null;
      return listenerAvg;
    })
  },
  {
    key: "box-office-hit",
    label: "Box Office Hit",
    emoji: "",
    rosetteClass: "rosette--box-office-hit",
    description: "The rewrite with the most listener votes, regardless of rating.",
    getWinners: (films, aggregates) => getTopAwardWinners(films, (film) => {
      const count = getListenerCount(film, aggregates);
      return count > 0 ? count : null;
    })
  },
  {
    key: "box-office-bomb",
    label: "Box Office Bomb",
    emoji: "",
    rosetteClass: "rosette--box-office-bomb",
    description: "The lowest listener rating, with at least three listener votes.",
    getWinners: (films, aggregates) => getTopAwardWinners(films, (film) => {
      const count = getListenerCount(film, aggregates);
      const rating = getListenerAverage10(film, aggregates);
      return count >= BOX_OFFICE_BOMB_MIN_VOTES && Number.isFinite(rating) ? -rating : null;
    })
  },
  {
    key: "most-underrated",
    label: "Most Underrated",
    emoji: "⬆️",
    rosetteClass: "rosette--most-underrated",
    description: "Awarded to the film which has the largest positive difference from the listener score to Kev's score",
    getWinners: (films, aggregates) => getBestSingleWinner(
      films,
      (film) => {
        const listenerAvg = getListenerAverage10(film, aggregates);
        const kevRating = getKevRating10(film, aggregates);
        const listenerCount = getListenerCount(film, aggregates);
        if (listenerCount < INSIGHT_MIN_VOTES || !Number.isFinite(listenerAvg) || !Number.isFinite(kevRating)) return null;
        const gap = listenerAvg - kevRating;
        return gap >= INSIGHT_GAP_MIN / 10 ? gap : null;
      },
      (film) => getListenerCount(film, aggregates)
    )
  },
  {
    key: "most-overrated",
    label: "Most Overrated",
    emoji: "⬇️",
    rosetteClass: "rosette--most-overrated",
    description: "Awarded to the film which has the largest negative difference from the listener score to Kev's score",
    getWinners: (films, aggregates) => getBestSingleWinner(
      films,
      (film) => {
        const listenerAvg = getListenerAverage10(film, aggregates);
        const kevRating = getKevRating10(film, aggregates);
        const listenerCount = getListenerCount(film, aggregates);
        if (listenerCount < INSIGHT_MIN_VOTES || !Number.isFinite(listenerAvg) || !Number.isFinite(kevRating)) return null;
        const gap = kevRating - listenerAvg;
        return gap >= INSIGHT_GAP_MIN / 10 ? gap : null;
      },
      (film) => getListenerCount(film, aggregates)
    )
  },
  {
    key: "most-divisive",
    label: "Most Divisive",
    emoji: "⚡",
    rosetteClass: "rosette--most-divisive",
    description: "Awarded to the film with the biggest rating variance. Some listeners love it, some (probably most) hate it",
    getWinners: (films, aggregates) => getBestSingleWinnerWithTiebreak(
      films,
      (film) => {
        const listenerCount = getListenerCount(film, aggregates);
        if (listenerCount < INSIGHT_MIN_VOTES) return null;
        const metric = getDivisiveAwardMetric(film, aggregates);
        return Number.isFinite(metric) && metric >= INSIGHT_DIV_MIN ? metric : null;
      },
      (film) => getListenerCount(film, aggregates),
      (film) => {
        const listenerAvg10 = getListenerAverage10(film, aggregates);
        const kevAvg10 = getKevRating10(film, aggregates);
        const gapVsKev = Number.isFinite(listenerAvg10) && Number.isFinite(kevAvg10)
          ? Math.abs(listenerAvg10 - kevAvg10)
          : -1;
        return {
          gapVsKev,
          title: String(film.title || "")
        };
      }
    )
  },
  {
    key: "critically-panned",
    label: "Critically Panned",
    emoji: "",
    rosetteClass: "rosette--critically-panned",
    description: "The lowest score awarded by the judging host.",
    getWinners: (films, aggregates) => getTopAwardWinners(films, (film) => {
      const raw = film.kev_rating_10 ?? film.kevRating10 ?? film.kevScore ?? film.score;
      if (raw == null || raw === "") return null;
      const rating = getKevRating10(film, aggregates);
      return Number.isFinite(rating) ? -rating : null;
    })
  },
  {
    key: "fixed-it",
    label: "Fixed It",
    emoji: "✨",
    rosetteClass: "rosette--fixed-it",
    description: "Kev’s score is higher than Rotten Tomatoes for the real film with the same name.",
    emptyWinnersText: "Winners: —",
    getWinners: (films, aggregates) => films.filter((film) => {
      const kevRating = getKevRating10(film, aggregates);
      const rottenScore = getRottenTomatoesScore10(film, aggregates);
      if (!Number.isFinite(kevRating) || !Number.isFinite(rottenScore)) return false;
      return kevRating > rottenScore;
    })
  }
];

function assertAwardsConfig() {
  const keys = AWARDS.map((award) => award.key);
  const uniqueKeys = new Set(keys);
  console.assert(uniqueKeys.size === keys.length, "Award keys must be unique.");
}

assertAwardsConfig();

const PAGE_SIZE = 10;
let visibleCount = PAGE_SIZE;
let loadingMore = false;
let currentTotal = 0;
const container = document.getElementById("films");
const statusEl = document.getElementById("status");
const loadingEl = document.getElementById("loading");
const sentinelEl = document.getElementById("scroll-sentinel");
const awardsSection = document.getElementById("film-awards");
const rewriteRankingsSection = document.getElementById(REWRITE_RANKINGS_SECTION_ID);
const transcriptModal = document.getElementById("transcript-modal");
const transcriptBody = document.getElementById("transcript-body");
const transcriptHeroTitle = document.querySelector(".transcript-hero-title");
const transcriptHeroDesc = document.querySelector(".transcript-hero-desc");
const transcriptHeroMeta = document.querySelector(".transcript-hero-meta");
const transcriptHeroDate = document.querySelector(".transcript-hero-date");
const transcriptPosterImg = document.querySelector(".transcript-poster-img");
const transcriptPosterFallback = document.querySelector(".transcript-poster-fallback");
const transcriptPosterInitials = document.querySelector(".transcript-poster-initials");
const transcriptPlayLink = document.querySelector(".transcript-play");
const transcriptPanel = document.querySelector(".transcript-panel");
const transcriptCloseHotspot = document.querySelector(".transcript-close-hotspot");
let transcriptCloseTimer = null;
let transcriptTrigger = null;

function parseLocalDate(d) {
  if (!d) return null;
  const [year, month, day] = d.split("-").map(Number);
  if (!year || !month || !day) return null;
  const dt = new Date(year, month - 1, day);
  return isNaN(dt.getTime()) ? null : dt;
}

function safeDate(d) {
  return parseLocalDate(d);
}

function formatUkDate(d) {
  const dt = parseLocalDate(d);
  return dt ? dt.toLocaleDateString("en-GB").replaceAll("/", "-") : d;
}

function formatPodcastDateDisplay(podcastDate) {
  const parsed = parseLocalDate(podcastDate);
  if (!parsed) return podcastDate || "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(parsed);
}

function parseTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const numericDate = new Date(value);
    return Number.isNaN(numericDate.getTime()) ? null : numericDate;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    if (/^\d{2}\/\d{2}\/\d{2}$/.test(trimmed)) {
      const [day, month, shortYear] = trimmed.split("/").map(Number);
      const fullYear = 2000 + shortYear;
      const ukShortDate = new Date(fullYear, month - 1, day);
      return Number.isNaN(ukShortDate.getTime()) ? null : ukShortDate;
    }

    const localDate = parseLocalDate(trimmed);
    if (localDate) return localDate;

    const isoLike = /^\d{4}-\d{2}-\d{2}T/.test(trimmed)
      || /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
    if (!isoLike) return null;

    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function isSameCalendarDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function getMonthDifference(start, end) {
  let months = (end.getFullYear() - start.getFullYear()) * 12
    + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) {
    months -= 1;
  }
  return Math.max(months, 0);
}

function timeSinceLabel(dateValue) {
  const parsed = parseTimestamp(dateValue);
  if (!parsed) return "—";
  const now = new Date();
  if (isSameCalendarDay(parsed, now)) return "today";
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dateStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffMs = todayStart.getTime() - dateStart.getTime();
  if (!Number.isFinite(diffMs)) return "—";
  const daysAgo = Math.max(0, Math.floor(diffMs / 86400000));

  if (daysAgo >= 1 && daysAgo <= 6) {
    return daysAgo === 1 ? "1 day ago" : `${daysAgo} days ago`;
  }

  if (daysAgo >= 7 && daysAgo <= 27) {
    const weeksAgo = Math.floor(daysAgo / 7);
    return weeksAgo === 1 ? "1 week ago" : `${weeksAgo} weeks ago`;
  }

  let monthsAgo = getMonthDifference(parsed, now);
  if (monthsAgo < 1) monthsAgo = 1;

  if (monthsAgo >= 1 && monthsAgo <= 11) {
    return monthsAgo === 1 ? "1 month ago" : `${monthsAgo} months ago`;
  }

  const years = Math.floor(monthsAgo / 12);
  const remMonths = monthsAgo % 12;
  if (remMonths === 0) {
    return years === 1 ? "1 year ago" : `${years} years ago`;
  }
  const yearPart = years === 1 ? "1 year" : `${years} years`;
  const monthPart = remMonths === 1 ? "1 month" : `${remMonths} months`;
  return `${yearPart} ${monthPart} ago`;
}

function calcRobScore(film) {
  const total = film.coherence + film.entertainment + film.originality;
  film.totalScore = total;
  film.score = (total / 30) * 100;
  film.kevScore = film.kevScore ?? film.score;
  film.scoreLabel = `🎙️ ${getScoreLabelForFilm(film)}`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function getTranscriptTemplate(transcriptId) {
  return transcriptId ? document.getElementById(`transcript-${transcriptId}`) : null;
}

function getTranscriptContext(trigger) {
  if (!trigger) return {};
  const card = trigger.closest(".film-card");
  if (!card) return {};
  const cardTitle = card.querySelector(".detail-title")?.textContent?.replace(/\s+/g, " ").trim();
  const cardPoster = card.querySelector(".poster")?.getAttribute("src");
  const cardSummary = card.querySelector(".synopsis")?.textContent?.trim();
  const cardPlay = card.querySelector(".cta-actions a.button")?.getAttribute("href");
  return { card, cardTitle, cardPoster, cardSummary, cardPlay };
}

function getEpisodePageUrl(filmId) {
  if (!filmId) return "#";
  return `/pages/episode.html?id=${encodeURIComponent(filmId)}`;
}

function getRealFilmPrimaryCtaTarget(film, filmsCollection = allFilms) {
  if (film?.owner !== "real") return null;
  const rawId = String(film?.id || "").trim();
  if (!rawId.startsWith("real-")) return null;
  const rewrittenTargetId = `rob-${rawId.replace(/^real-/, "")}`;
  const targetExists = Array.isArray(filmsCollection)
    && filmsCollection.some((entry) => String(entry?.id || "").trim() === rewrittenTargetId);
  if (!targetExists) return null;
  return getEpisodePageUrl(rewrittenTargetId);
}

function getPlayNowUrl(film, fallback = "") {
  if (film?.linkType === "podcast") {
    return getEpisodePageUrl(film.id);
  }
  return film?.link || fallback || "#";
}

function setTranscriptHero({ transcriptId, title, dateValue, trigger }) {
  if (!transcriptHeroTitle) return;
  const { card, cardTitle, cardPoster, cardSummary, cardPlay } = getTranscriptContext(trigger);
  const filmId = card?.dataset?.filmId;
  const filmFromId = filmId ? allFilms.find((film) => film.id === filmId) : null;
  const filmFromTranscript = transcriptId
    ? allFilms.find((film) => film.transcriptId === transcriptId || film.transcript_id === transcriptId)
    : null;
  const film = filmFromTranscript || filmFromId || null;

  const resolvedTitle = getFilmDisplayTitle(film) || film?.title || title || cardTitle || "Transcript";
  const resolvedPoster = getPosterForFilm(film) || cardPoster || "";
  const resolvedSummary = film?.summary || cardSummary || "";
  const resolvedDate = film?.podcastDate || "";
  const resolvedPlay = getPlayNowUrl(film, cardPlay);

  transcriptHeroTitle.textContent = resolvedTitle === "Transcript"
    ? "Transcript"
    : `${resolvedTitle} — Transcript`;

  if (transcriptHeroDesc) {
    if (resolvedSummary) {
      transcriptHeroDesc.textContent = resolvedSummary;
      transcriptHeroDesc.hidden = false;
    } else {
      transcriptHeroDesc.textContent = "";
      transcriptHeroDesc.hidden = true;
    }
  }

  if (transcriptHeroMeta && transcriptHeroDate) {
    if (resolvedDate) {
      transcriptHeroDate.textContent = `Podcasted: ${formatPodcastDateDisplay(resolvedDate)}`;
      transcriptHeroMeta.hidden = false;
    } else {
      transcriptHeroDate.textContent = "";
      transcriptHeroMeta.hidden = true;
    }
  }

  if (transcriptPosterImg && transcriptPosterFallback && transcriptPosterInitials) {
    const initials = resolvedTitle
      .replace(/[^a-zA-Z0-9 ]/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();

    if (resolvedPoster) {
      transcriptPosterImg.src = resolvedPoster;
      transcriptPosterImg.alt = `Poster for ${resolvedTitle}`;
      transcriptPosterImg.hidden = false;
      transcriptPosterFallback.hidden = true;
    } else {
      transcriptPosterImg.src = "";
      transcriptPosterImg.alt = "";
      transcriptPosterImg.hidden = true;
      transcriptPosterFallback.hidden = false;
      transcriptPosterInitials.textContent = initials || "NCC";
    }
  }

  if (transcriptPlayLink) {
    const hasPlay = resolvedPlay && resolvedPlay !== "#";
    transcriptPlayLink.setAttribute("href", hasPlay ? resolvedPlay : "#");
    transcriptPlayLink.classList.toggle("is-disabled", !hasPlay);
    transcriptPlayLink.setAttribute("aria-disabled", String(!hasPlay));
    transcriptPlayLink.tabIndex = hasPlay ? 0 : -1;
  }

}

function renderTranscriptFromTemplate(templateEl) {
  if (!transcriptBody) return;
  transcriptBody.innerHTML = "";
  if (!templateEl) {
    transcriptBody.innerHTML = `<p class="transcript-status">Transcript is not available yet.</p>`;
    return;
  }
  transcriptBody.appendChild(templateEl.content.cloneNode(true));
}

const transcriptSpeakerConfig = {
  kev: {
    key: "KEV",
    label: "Kev",
    className: "speaker-kev",
    iconSrc: "/assets/img/icons/kev-icon.png",
  },
  rob: {
    key: "ROB",
    label: "Rob",
    className: "speaker-rob",
    iconSrc: "/assets/img/icons/rob-icon.png",
  },
  unknown: {
    key: "UNKNOWN",
    label: "Unknown",
    className: "speaker-unknown",
  },
};

function normalizeTranscriptSpeaker(rawSpeaker) {
  const cleaned = (rawSpeaker || "").trim().toLowerCase();
  if (transcriptSpeakerConfig[cleaned]) {
    return transcriptSpeakerConfig[cleaned];
  }
  if (!cleaned) {
    return transcriptSpeakerConfig.unknown;
  }
  return {
    key: cleaned.toUpperCase(),
    label: cleaned.charAt(0).toUpperCase() + cleaned.slice(1),
    className: "speaker-unknown",
  };
}

function parseTranscriptTextToTurns(text) {
  const headerRegex = /^([A-Za-z]+)\s*:\s*(\d{1,2}:\d{2})\s*$/;
  const lines = (text || "").split(/\r?\n/);
  const turns = [];
  let current = null;

  const finalizeTurn = () => {
    if (!current) return;
    const message = current.textLines.join(" ").trim();
    if (!message) return;
    turns.push({
      speaker: current.speaker,
      timestamp: current.timestamp,
      text: message,
    });
  };

  lines.forEach((line) => {
    const trimmed = line.trim();
    const match = headerRegex.exec(trimmed);
    if (match) {
      finalizeTurn();
      current = {
        speaker: match[1],
        timestamp: match[2],
        textLines: [],
      };
      return;
    }
    if (!trimmed) return;
    if (!current) return;
    current.textLines.push(trimmed);
  });

  finalizeTurn();

  if (!turns.length) {
    const fallbackText = (text || "").replace(/\s+/g, " ").trim();
    if (fallbackText) {
      turns.push({
        speaker: "Unknown",
        timestamp: "00:00",
        text: fallbackText,
      });
    }
  }

  return turns;
}

function createTranscriptTurnElement({ timestamp, speaker, text }) {
  const normalizedSpeaker = normalizeTranscriptSpeaker(speaker);
  const turn = document.createElement("article");
  turn.className = "t-turn";

  const timeEl = document.createElement("div");
  timeEl.className = "t-time";
  timeEl.textContent = timestamp;

  const contentEl = document.createElement("div");
  contentEl.className = "t-content";

  const speakerEl = document.createElement("div");
  speakerEl.className = `t-speaker ${normalizedSpeaker.className}`;

  if (normalizedSpeaker.iconSrc) {
    const icon = document.createElement("img");
    icon.className = "t-icon";
    icon.src = normalizedSpeaker.iconSrc;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    speakerEl.appendChild(icon);
  }

  const name = document.createElement("span");
  name.className = "t-name";
  name.textContent = normalizedSpeaker.label;
  speakerEl.appendChild(name);

  const textEl = document.createElement("p");
  textEl.className = "t-text";
  textEl.textContent = text;

  contentEl.appendChild(speakerEl);
  contentEl.appendChild(textEl);

  turn.appendChild(timeEl);
  turn.appendChild(contentEl);

  return turn;
}

function renderTranscriptTurns(turns) {
  if (!transcriptBody) return;
  transcriptBody.innerHTML = "";
  if (!turns.length) {
    transcriptBody.innerHTML = `<p class="transcript-status">Transcript is not available yet.</p>`;
    return;
  }
  const fragment = document.createDocumentFragment();
  turns.forEach((turn) => {
    fragment.appendChild(createTranscriptTurnElement(turn));
  });
  transcriptBody.appendChild(fragment);
}

async function renderTranscriptFromTextFile(url) {
  if (!transcriptBody) return;
  if (!url) {
    transcriptBody.innerHTML = `<p class="transcript-status">Transcript is not available yet.</p>`;
    return;
  }
  transcriptBody.innerHTML = `<p class="transcript-status">Loading transcript...</p>`;
  try {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) {
      transcriptBody.innerHTML = `<p class="transcript-status">Transcript is not available yet.</p>`;
      return;
    }
    const transcriptText = await response.text();
    const transcriptTurns = parseTranscriptTextToTurns(transcriptText);
    renderTranscriptTurns(transcriptTurns);
  } catch (error) {
    transcriptBody.innerHTML = `<p class="transcript-status">Transcript is not available yet.</p>`;
  }
}

function getTranscriptFocusableElements() {
  if (!transcriptModal) return [];
  return Array.from(
    transcriptModal.querySelectorAll(
      "button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])"
    )
  ).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true");
}

function revealTranscriptCloseTemporarily() {
  if (!transcriptPanel) return;
  transcriptPanel.classList.add("show-close");
  if (transcriptCloseTimer) {
    clearTimeout(transcriptCloseTimer);
  }
  transcriptCloseTimer = setTimeout(() => {
    transcriptPanel.classList.remove("show-close");
  }, 2500);
}

function openTranscriptModal({ transcriptId, title, dateValue, trigger }) {
  if (!transcriptModal || !transcriptBody) return;
  const templateEl = getTranscriptTemplate(transcriptId);
  transcriptTrigger = trigger;
  setTranscriptHero({ transcriptId, title, dateValue: dateValue || templateEl?.dataset?.date, trigger });
  if (templateEl) {
    renderTranscriptFromTemplate(templateEl);
  } else {
    const transcriptUrl = getTranscriptUrlFromSlug(transcriptId);
    renderTranscriptFromTextFile(transcriptUrl);
  }
  transcriptModal.hidden = false;
  document.body.classList.add("modal-open");
  transcriptBody.scrollTop = 0;
  const closeButton = transcriptModal.querySelector(".transcript-close");
  if (closeButton) closeButton.focus();
}

function closeTranscriptModal() {
  if (!transcriptModal) return;
  transcriptModal.hidden = true;
  document.body.classList.remove("modal-open");
  if (transcriptPanel) {
    transcriptPanel.classList.remove("show-close");
  }
  if (transcriptCloseTimer) {
    clearTimeout(transcriptCloseTimer);
    transcriptCloseTimer = null;
  }
  if (transcriptTrigger) {
    transcriptTrigger.focus();
    transcriptTrigger = null;
  }
}

function handleTranscriptKeydown(event) {
  if (transcriptModal?.hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeTranscriptModal();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = getTranscriptFocusableElements();
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function loadLocalRatings() {
  try {
    const stored = localStorage.getItem(RATING_STORAGE_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    console.warn("Failed to load local ratings.", error);
    return {};
  }
}

function saveLocalRatings() {
  localStorage.setItem(RATING_STORAGE_KEY, JSON.stringify(localRatings));
}

function formatListenerRating(score) {
  const safeScore = Number(score);
  if (!Number.isFinite(safeScore) || safeScore <= 0) return "—";
  const rounded = Math.round(safeScore * 10) / 10;
  const display = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  return `${display}/10`;
}

function formatAudienceScore(value) {
  const score = getPercentRaw(value);
  if (score === null) return null;
  return roundPercent(score);
}

function formatPercentLabel(value) {
  const rounded = roundPercent(value);
  return rounded === null ? "—" : `${rounded}%`;
}

function formatAwardsUpdatedLabel(timestamp) {
  const date = parseTimestamp(timestamp);
  if (!date) return "Last updated: —";
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (60 * 1000));
  if (diffMinutes < 1) return "Check out our Film Awards, awarded to Rob's films and voted on by you and Kev. Last updated: just now";
  if (diffMinutes < 60) return `Check out our Film Awards, awarded to Rob's films and voted on by you and Kev. Last updated: ${diffMinutes} mins ago`;
  const formatted = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `Check out our Film Awards, awarded to Rob's films and voted on by you and Kev. Last updated: ${formatted}`;
}

function setRatingError(panel, message) {
  if (!panel) return;
  const errorEl = panel.querySelector(".rating-error");
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.hidden = !message;
}

function resetPagination() {
  visibleCount = PAGE_SIZE;
}

function updateLoadingState(isLoading) {
  loadingMore = isLoading;
  if (!loadingEl) return;
  loadingEl.textContent = isLoading ? "Loading More..." : "";
  loadingEl.hidden = !isLoading;
}

function updateStatus(visible, total) {
  statusEl.textContent = `Showing ${visible} of ${total} films.`;
}

function updateSentinelVisibility() {
  if (!sentinelEl) return;
  sentinelEl.hidden = visibleCount >= currentTotal;
}

function updatePodcastEpisodeSchema() {
  const activeFilms = allFilms.filter(film => film.active && !film.placeholder);
  const episodes = activeFilms
    .map(film => buildPodcastEpisodeSchemaFromFilm(film, { baseUrl: BASE_URL }))
    .filter(Boolean);
  if (episodes.length) {
    injectJsonLd("podcast-episode-schema", episodes);
  }
}

function getAudienceSortValues(film) {
  const audienceData = audienceScores[film.id];
  const weighted = Number(audienceData?.weighted_percent);
  const listenerCount = Number(audienceData?.listener_count);
  return {
    weighted: Number.isFinite(weighted) ? weighted : -1,
    listenerCount: Number.isFinite(listenerCount) ? listenerCount : 0
  };
}

function isAudienceDrivenSort(sortValue = currentSort) {
  return sortValue === "listener-asc"
    || sortValue === "listener-desc"
    || sortValue === "audience"
    || sortValue === "votes";
}

function compareAudience(a, b) {
  const aValues = getAudienceSortValues(a);
  const bValues = getAudienceSortValues(b);
  if (aValues.weighted !== bValues.weighted) {
    return bValues.weighted - aValues.weighted;
  }
  if (aValues.listenerCount !== bValues.listenerCount) {
    return bValues.listenerCount - aValues.listenerCount;
  }
  return 0;
}

function stableSortFilms(films, comparator) {
  return films
    .map((film) => ({
      film,
      originalIndex: Number.isInteger(film.originalIndex) ? film.originalIndex : 0
    }))
    .sort((a, b) => {
      const result = comparator(a.film, b.film);
      if (result !== 0) return result;
      return a.originalIndex - b.originalIndex;
    })
    .map(({ film }) => film);
}

function parseListenerRatingValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const cleanedValue = typeof value === "string" ? value.replace(/%/g, "").trim() : value;
  const score = Number(cleanedValue);
  if (!Number.isFinite(score)) return null;
  return score;
}

function getPercentRaw(value) {
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

function normaliseScoreToPercent(value) {
  const score = Number(value);
  if (!Number.isFinite(score)) return null;
  if (score >= 0 && score <= 10) return score * 10;
  if (score >= 0 && score <= 100) return score;
  return null;
}

function getInsightEligibleData(film) {
  const kevScoreNorm = normaliseScoreToPercent(film.kevScore ?? film.score);
  const listenerScoreNorm = normaliseScoreToPercent(
    audienceScores[film.id]?.weighted_percent
      ?? film.listenerScore
      ?? film.listenerRating
      ?? film.listenerPercent
      ?? film.listener_score
  );
  const listenerVotesRaw = audienceScores[film.id]?.listener_count
    ?? film.listenerVotes
    ?? (Array.isArray(film.listenerRatings) ? film.listenerRatings.length : null);
  const listenerVotes = Number(listenerVotesRaw);
  const validVotes = Number.isFinite(listenerVotes) ? listenerVotes : 0;

  return {
    kevScoreNorm,
    listenerScoreNorm,
    listenerVotes: validVotes
  };
}

function getListenerCount(film, aggregates = {}) {
  const audienceData = aggregates.audienceScores?.[film.id] ?? audienceScores[film.id];
  const listenerVotesRaw = audienceData?.listener_count
    ?? film.listenerVotes
    ?? (Array.isArray(film.listenerRatings) ? film.listenerRatings.length : null);
  const listenerVotes = Number(listenerVotesRaw);
  return Number.isFinite(listenerVotes) ? listenerVotes : 0;
}

function getListenerAverage10(film, aggregates = {}) {
  const audienceData = aggregates.audienceScores?.[film.id] ?? audienceScores[film.id];
  const weightedPercent = audienceData?.weighted_percent
    ?? film.listenerScore
    ?? film.listenerRating
    ?? film.listenerPercent
    ?? film.listener_score;
  const normalized = normaliseScoreToPercent(weightedPercent);
  return normalized !== null ? normalized / 10 : null;
}

function getKevRating10(film, _aggregates = {}) {
  const kevValue = film.kev_rating_10
    ?? film.kevRating10
    ?? film.kevScore
    ?? film.score;
  const normalized = normaliseScoreToPercent(kevValue);
  return normalized !== null ? normalized / 10 : null;
}

function findMatchingRealFilm(film, films = []) {
  const rawId = String(film?.id || "").trim().toLowerCase();
  if (!rawId) return null;
  const baseId = /^(rob|kev|bhav)-/.test(rawId) ? rawId.replace(/^(rob|kev|bhav)-/, "") : null;
  if (!baseId) return null;
  return films.find((candidate) => String(candidate?.id || "").trim().toLowerCase() === `real-${baseId}`) ?? null;
}

function getRottenTomatoesScore10FromFilm(film) {
  if (!film) return null;
  const directValue = film.rottenTomatoesScore
    ?? film.rtScore
    ?? film.rt_score
    ?? film.rotten_score;
  const directNormalized = normaliseScoreToPercent(directValue);
  if (directNormalized !== null) return directNormalized / 10;
  const scoreLabel = String(film.scoreLabel || "");
  if (getFilmCategory(film) === "real" && scoreLabel.toLowerCase().includes("rotten")) {
    const normalized = normaliseScoreToPercent(film.score);
    return normalized !== null ? normalized / 10 : null;
  }
  return null;
}

function getRottenTomatoesScore10(film, aggregates = {}) {
  const direct = getRottenTomatoesScore10FromFilm(film);
  if (direct !== null) return direct;
  const allFilmsList = aggregates.allFilms ?? allFilms;
  if (!Array.isArray(allFilmsList)) return null;
  const matched = findMatchingRealFilm(film, allFilmsList);
  return matched ? getRottenTomatoesScore10FromFilm(matched) : null;
}

function getNewestFilmTimestamp(film) {
  const dateValue = film.podcasted_at
    ?? film.podcastedAt
    ?? film.podcastDate
    ?? film.created_at
    ?? film.createdAt
    ?? film.published_at
    ?? film.publishedAt
    ?? film.date;
  const parsed = parseTimestamp(dateValue);
  return parsed ? parsed.getTime() : null;
}

function getPodcastedAtTimestamp(film) {
  const dateValue = film.podcasted_at
    ?? film.podcastedAt
    ?? film.podcastDate
    ?? null;
  const parsed = parseTimestamp(dateValue);
  return parsed ? parsed.getTime() : null;
}

function getPodcastedDateValue(film) {
  return film?.podcasted_at
    ?? film?.podcastedAt
    ?? film?.podcastDate
    ?? null;
}

function isPodcastedInPastOrToday(film) {
  const podcastDate = parseTimestamp(
    film?.podcasted_at ?? film?.podcastedAt ?? film?.podcastDate ?? null
  );
  if (!podcastDate) return false;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const podcastStart = new Date(podcastDate.getFullYear(), podcastDate.getMonth(), podcastDate.getDate());
  return podcastStart.getTime() <= todayStart.getTime();
}

function computeStandardDeviation(values) {
  const parsed = values
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
  if (parsed.length < 2) return null;
  const mean = parsed.reduce((sum, value) => sum + value, 0) / parsed.length;
  const variance = parsed.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / parsed.length;
  return Math.sqrt(variance);
}

function getDivisiveMetric(film) {
  const audienceData = audienceScores[film.id] || {};
  const listenerRatings = Array.isArray(film.listenerRatings)
    ? film.listenerRatings
    : (Array.isArray(audienceData.listener_ratings) ? audienceData.listener_ratings : null);

  if (listenerRatings?.length >= 2) {
    const normalisedRatings = listenerRatings
      .map(normaliseScoreToPercent)
      .filter((value) => Number.isFinite(value));
    if (normalisedRatings.length >= 2) {
      return computeStandardDeviation(normalisedRatings);
    }
  }

  const spreadRaw = audienceData.rating_spread
    ?? film.ratingSpread
    ?? film.listenerRatingSpread;
  const spreadNorm = normaliseScoreToPercent(spreadRaw);
  if (spreadNorm !== null) return spreadNorm;

  const minRating = normaliseScoreToPercent(audienceData.min_rating ?? film.listenerMinRating ?? film.listenerRatingMin);
  const maxRating = normaliseScoreToPercent(audienceData.max_rating ?? film.listenerMaxRating ?? film.listenerRatingMax);
  if (minRating !== null && maxRating !== null && maxRating >= minRating) {
    return maxRating - minRating;
  }

  return null;
}

function getDivisiveAwardMetric(film, aggregates = {}) {
  const audienceData = aggregates.audienceScores?.[film.id] ?? audienceScores[film.id] ?? {};
  const hasPerVoteRatings = Array.isArray(film.listenerRatings)
    || Array.isArray(audienceData.listener_ratings);
  const baseSpread = getDivisiveMetric(film);
  if (!Number.isFinite(baseSpread)) return null;
  if (hasPerVoteRatings) return baseSpread;
  const listenerCount = getListenerCount(film, aggregates);
  return listenerCount > 0 ? baseSpread * listenerCount : baseSpread;
}

function compareInsightCandidates(a, b) {
  if (b.metric !== a.metric) return b.metric - a.metric;
  if (b.votes !== a.votes) return b.votes - a.votes;
  return a.title.localeCompare(b.title, "en-GB", { sensitivity: "base" });
}

function compareDivisiveCandidates(a, b) {
  if (b.weightedDiv !== a.weightedDiv) return b.weightedDiv - a.weightedDiv;
  // Tie-breakers: bigger gap vs Kev, more votes, then alphabetical title.
  if (b.gapVsKev !== a.gapVsKev) return b.gapVsKev - a.gapVsKev;
  if (b.votes !== a.votes) return b.votes - a.votes;
  return a.title.localeCompare(b.title, "en-GB", { sensitivity: "base" });
}

function computeInsightRosettes(films) {
  const candidates = films
    .filter((film) => isRewrittenFilm(film))
    .map((film) => {
      const insight = getInsightEligibleData(film);
      return {
        film,
        title: String(film.title || ""),
        kevScoreNorm: insight.kevScoreNorm,
        listenerScoreNorm: insight.listenerScoreNorm,
        votes: insight.listenerVotes
      };
    });

  const ratedCandidates = candidates.filter((candidate) => (
    candidate.votes >= INSIGHT_MIN_VOTES
    && candidate.kevScoreNorm !== null
    && candidate.listenerScoreNorm !== null
  ));

  const underratedPool = ratedCandidates
    .map((candidate) => ({
      ...candidate,
      metric: candidate.listenerScoreNorm - candidate.kevScoreNorm
    }))
    .filter((candidate) => candidate.metric >= INSIGHT_GAP_MIN)
    .sort(compareInsightCandidates);

  const overratedPool = ratedCandidates
    .map((candidate) => ({
      ...candidate,
      metric: candidate.kevScoreNorm - candidate.listenerScoreNorm
    }))
    .filter((candidate) => candidate.metric >= INSIGHT_GAP_MIN)
    .sort(compareInsightCandidates);

  const divisivePool = candidates
    .map((candidate) => {
      const listenerAvg10 = Number(getListenerAverage10(candidate.film, { audienceScores }));
      const kevAvg10 = Number(getKevRating10(candidate.film, { audienceScores }));
      const gapVsKev = Number.isFinite(listenerAvg10) && Number.isFinite(kevAvg10)
        ? Math.abs(listenerAvg10 - kevAvg10)
        : -1;
      const baseDiv = candidate.votes >= INSIGHT_MIN_VOTES ? getDivisiveMetric(candidate.film) : null;
      // Weight divisiveness by vote volume so tiny samples do not beat broadly divisive films.
      const weightedDiv = Number.isFinite(baseDiv)
        ? baseDiv * Math.log10(candidate.votes + 1)
        : null;
      return {
        ...candidate,
        listenerAvg10,
        kevAvg10,
        gapVsKev,
        baseDiv,
        weightedDiv
      };
    })
    .filter((candidate) => (
      Number.isFinite(candidate.baseDiv)
      && candidate.baseDiv >= INSIGHT_DIV_MIN
      && Number.isFinite(candidate.weightedDiv)
      && candidate.weightedDiv > 0
    ))
    .sort(compareDivisiveCandidates);

  return {
    underratedFilmId: underratedPool[0]?.film.id ?? null,
    overratedFilmId: overratedPool[0]?.film.id ?? null,
    divisiveFilmId: divisivePool[0]?.film.id ?? null
  };
}

function getListenerRatingValue(film) {
  const audienceValue = getPercentRaw(audienceScores[film.id]?.weighted_percent);
  if (audienceValue !== null) return audienceValue;
  const fallbackValue = parseListenerRatingValue(
    film.listenerRating ?? film.listenerPercent ?? film.listenerScore ?? film.listener_score
  );
  const normalized = normaliseScoreToPercent(fallbackValue);
  return normalized !== null ? normalized : -1;
}

function getCompositeScore(film) {
  const kevScore = Number(film.kevScore);
  const rottenScore = Number(film.rottenTomatoesScore);
  const hasKev = Number.isFinite(kevScore);
  const hasRotten = Number.isFinite(rottenScore);
  // Composite rating uses equal weighting, but fall back gracefully if data is missing.
  if (hasKev && hasRotten) {
    return (kevScore + rottenScore) / 2;
  }
  if (hasKev) return kevScore;
  if (hasRotten) return rottenScore;
  return 0;
}

function getTopAwardWinners(films, getValue) {
  let bestValue = null;
  let winners = [];
  films.forEach((film) => {
    const value = getValue(film);
    if (!Number.isFinite(value)) return;
    if (bestValue === null || value > bestValue) {
      bestValue = value;
      winners = [film];
      return;
    }
    if (value === bestValue) {
      winners.push(film);
    }
  });
  return winners;
}

function getBestSingleWinner(films, getMetric, getVotes) {
  let bestFilm = null;
  let bestMetric = null;
  let bestVotes = null;
  let bestTitle = "";
  films.forEach((film) => {
    const metric = getMetric(film);
    if (!Number.isFinite(metric)) return;
    const votes = getVotes(film);
    const safeVotes = Number.isFinite(votes) ? votes : 0;
    const title = String(film.title || "");
    if (bestFilm === null) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric > bestMetric) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && safeVotes > bestVotes) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && safeVotes === bestVotes) {
      const comparison = title.localeCompare(bestTitle, "en-GB", { sensitivity: "base" });
      if (comparison < 0) {
        bestFilm = film;
        bestMetric = metric;
        bestVotes = safeVotes;
        bestTitle = title;
      }
    }
  });
  return bestFilm ? [bestFilm] : [];
}

function getBestSingleWinnerWithTiebreak(films, getMetric, getVotes, getTie) {
  let bestFilm = null;
  let bestMetric = null;
  let bestVotes = null;
  let bestGap = -1;
  let bestTitle = "";
  films.forEach((film) => {
    const metric = getMetric(film);
    if (!Number.isFinite(metric)) return;
    const votes = getVotes(film);
    const safeVotes = Number.isFinite(votes) ? votes : 0;
    const tieData = getTie ? getTie(film) : {};
    const gapVsKev = Number.isFinite(tieData?.gapVsKev) ? tieData.gapVsKev : -1;
    const title = String(tieData?.title ?? film.title ?? "");
    if (bestFilm === null) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestGap = gapVsKev;
      bestTitle = title;
      return;
    }
    if (metric > bestMetric) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestGap = gapVsKev;
      bestTitle = title;
      return;
    }
    // Tie-breakers: gap vs Kev, votes, then alphabetical title.
    if (metric === bestMetric && gapVsKev > bestGap) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestGap = gapVsKev;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && gapVsKev === bestGap && safeVotes > bestVotes) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestGap = gapVsKev;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && gapVsKev === bestGap && safeVotes === bestVotes) {
      const comparison = title.localeCompare(bestTitle, "en-GB", { sensitivity: "base" });
      if (comparison < 0) {
        bestFilm = film;
        bestMetric = metric;
        bestVotes = safeVotes;
        bestGap = gapVsKev;
        bestTitle = title;
      }
    }
  });
  return bestFilm ? [bestFilm] : [];
}

function getBestSingleWinnerLowest(films, getMetric, getVotes) {
  let bestFilm = null;
  let bestMetric = null;
  let bestVotes = null;
  let bestTitle = "";
  films.forEach((film) => {
    const metric = getMetric(film);
    if (!Number.isFinite(metric)) return;
    const votes = getVotes(film);
    const safeVotes = Number.isFinite(votes) ? votes : 0;
    const title = String(film.title || "");
    if (bestFilm === null) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric < bestMetric) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && safeVotes > bestVotes) {
      bestFilm = film;
      bestMetric = metric;
      bestVotes = safeVotes;
      bestTitle = title;
      return;
    }
    if (metric === bestMetric && safeVotes === bestVotes) {
      const comparison = title.localeCompare(bestTitle, "en-GB", { sensitivity: "base" });
      if (comparison < 0) {
        bestFilm = film;
        bestMetric = metric;
        bestVotes = safeVotes;
        bestTitle = title;
      }
    }
  });
  return bestFilm ? [bestFilm] : [];
}

function getAwardsUpdatedAt(films, aggregates = {}) {
  const candidates = [];
  if (awardsLastUpdatedAt) candidates.push(awardsLastUpdatedAt);
  films.forEach((film) => {
    const audienceData = aggregates.audienceScores?.[film.id] ?? audienceScores[film.id];
    const filmUpdated = parseTimestamp(
      film.agg_updated_at
        ?? film.aggUpdatedAt
        ?? film.aggregatedAt
        ?? film.updated_at
        ?? film.updatedAt
    );
    const audienceUpdated = parseTimestamp(
      audienceData?.agg_updated_at
        ?? audienceData?.aggUpdatedAt
        ?? audienceData?.updated_at
        ?? audienceData?.updatedAt
    );
    if (filmUpdated) candidates.push(filmUpdated);
    if (audienceUpdated) candidates.push(audienceUpdated);
  });
  if (!candidates.length) return null;
  return candidates.reduce((latest, value) => (value > latest ? value : latest));
}

function setAwardsLastUpdated(timestamp) {
  const parsed = parseTimestamp(timestamp);
  if (!parsed) return;
  if (!awardsLastUpdatedAt || parsed > awardsLastUpdatedAt) {
    awardsLastUpdatedAt = parsed;
  }
}

function shouldShowFilmAwards() {
  // Visibility gating: show for rewritten/all filters when no search query is active.
  const allowedFilter = currentFilter === "rewritten" || currentFilter === "all";
  return allowedFilter && filmSearchQuery.trim() === "";
}

function normalizeFilterValue(rawValue) {
  if (rawValue === "rob" || rawValue === "kev" || rawValue === "bhav") return "rewritten";
  if (VALID_UI_FILTERS.has(rawValue)) return rawValue;
  return "rewritten";
}

function getInitialFilterValue() {
  let urlFilter = null;
  try {
    const params = new URLSearchParams(window.location.search);
    urlFilter = params.get("filter");
  } catch (error) {
    console.warn("Unable to read filter from URL params.", error);
  }
  const storedFilter = localStorage.getItem(FILTER_STORAGE_KEY);
  return normalizeFilterValue(urlFilter ?? storedFilter ?? "rewritten");
}

function formatAwardWinnersLine(
  winners,
  {
    emptyText = "Winner: Not enough votes yet",
    pluralLabel = "Winners",
    singularLabel = "Winner"
  } = {}
) {
  if (!winners.length) return emptyText;
  if (winners.length === 1) {
    const title = escapeHtml(String(winners[0].title || "Untitled"));
    return `${singularLabel}: ${title}`;
  }
  const titles = winners.map((winner) => escapeHtml(String(winner.title || "Untitled")));
  return `${pluralLabel}: ${titles.join(", ")}`;
}

function getVisibleAwards(films, aggregates = {}) {
  return AWARDS.filter((award) => (
    typeof award.shouldDisplay !== "function" || award.shouldDisplay(films, aggregates)
  ));
}

function setFilmAwardsSectionExpanded(section, isExpanded, { immediate = false } = {}) {
  if (!section) return;
  const toggleButton = section.querySelector(".film-awards__toggle");
  const content = section.querySelector(".film-awards__content");
  if (!toggleButton || !content) return;
  toggleButton.setAttribute("aria-expanded", String(isExpanded));
  content.setAttribute("aria-hidden", String(!isExpanded));
  const updateHeights = () => {
    content.style.maxHeight = isExpanded ? `${content.scrollHeight}px` : "0px";
    content.style.opacity = isExpanded ? "1" : "0";
  };
  if (immediate) {
    content.classList.toggle("is-open", isExpanded);
    updateHeights();
    return;
  }
  if (isExpanded) {
    content.classList.add("is-open");
    requestAnimationFrame(updateHeights);
    return;
  }
  requestAnimationFrame(updateHeights);
  content.addEventListener("transitionend", () => content.classList.remove("is-open"), { once: true });
}

function setAwardsExpanded(isExpanded, { immediate = false } = {}) {
  awardsExpanded = isExpanded;
  setFilmAwardsSectionExpanded(awardsSection, isExpanded, { immediate });
}

function initRewriteRankingsAccordion() {
  if (!rewriteRankingsSection) return;
  const toggleButton = rewriteRankingsSection.querySelector(".film-awards__toggle");
  if (!toggleButton) return;
  toggleButton.addEventListener("click", () => {
    const isExpanded = toggleButton.getAttribute("aria-expanded") === "true";
    setFilmAwardsSectionExpanded(rewriteRankingsSection, !isExpanded);
  });
  setFilmAwardsSectionExpanded(rewriteRankingsSection, false, { immediate: true });
}

function renderFilmAwards() {
  if (!awardsSection) return;
  if (!shouldShowFilmAwards()) {
    awardsSection.innerHTML = "";
    awardsSection.hidden = true;
    awardsExpanded = false;
    return;
  }

  const robFilms = allFilms.filter((film) => film.active && !film.placeholder && isRewrittenFilm(film));
  const awardsContext = { audienceScores, allFilms };
  const visibleAwards = getVisibleAwards(robFilms, awardsContext);
  const awardRows = visibleAwards.map((award) => {
    const winners = award.getWinners(robFilms, awardsContext);
    const winnersLine = formatAwardWinnersLine(winners, {
      emptyText: award.emptyWinnersText,
      pluralLabel: award.pluralLabel,
      singularLabel: award.singularLabel
    });
    return `
      <article class="film-award-row" data-award="${award.key}">
        <div class="film-award-meta">
          <div class="film-award-heading">
            <span class="rosette ${award.rosetteClass}">
              ${escapeHtml(award.label)}
              <span class="badge-icon" aria-hidden="true">${award.emoji}</span>
            </span>
          </div>
          <p class="film-award-description">${escapeHtml(award.description)}</p>
        </div>
        <p class="film-award-winner">${winnersLine}</p>
      </article>
    `;
  }).join("");

  awardsSection.hidden = false;
  const lastUpdatedLabel = formatAwardsUpdatedLabel(getAwardsUpdatedAt(robFilms, awardsContext));
  awardsSection.innerHTML = `
    <div class="film-awards__inner">
      <button class="film-awards__toggle" type="button" aria-expanded="false" aria-controls="${AWARDS_CONTENT_ID}">
        <span class="film-awards__heading">
          <span id="film-awards-title" class="film-awards__title">Film Awards</span>
          <span class="film-awards__updated">${lastUpdatedLabel}</span>
        </span>
        <span class="film-awards__chevron" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" focusable="false" aria-hidden="true">
            <path fill="currentColor" d="M12 15.5a.75.75 0 0 1-.53-.22l-5.5-5.5a.75.75 0 0 1 1.06-1.06L12 13.69l4.97-4.97a.75.75 0 0 1 1.06 1.06l-5.5 5.5a.75.75 0 0 1-.53.22Z"/>
          </svg>
        </span>
      </button>
      <div id="${AWARDS_CONTENT_ID}" class="film-awards__content" role="region" aria-labelledby="film-awards-title" aria-hidden="true">
        <div class="film-awards__list">
          ${awardRows}
        </div>
      </div>
    </div>
  `;

  const toggleButton = awardsSection.querySelector(".film-awards__toggle");
  if (toggleButton) {
    toggleButton.addEventListener("click", () => {
      setAwardsExpanded(!awardsExpanded);
    });
  }
  setAwardsExpanded(awardsExpanded, { immediate: true });
}

function getFilteredFilms() {
  let films = allFilms.filter(f => f.active);
  if (!includeFutureFilms) {
    films = films.filter(isPodcastedInPastOrToday);
  }
  films = films.filter((film) => matchesFilter(film, currentFilter));
  if (filmSearchQuery) {
    const normalizedQuery = filmSearchQuery.toLowerCase();
    films = films.filter((film) => {
      const title = String(film.title || "").toLowerCase();
      const starring = String(film.starring || "").toLowerCase();
      return title.includes(normalizedQuery) || starring.includes(normalizedQuery);
    });
  }
  return films;
}

function matchesFilter(film, filter) {
  const category = getFilmCategory(film);
  if (filter === "rewritten") return category === "rewritten";
  if (filter === "real") return category === "real";
  if (filter === "all") return true;
  return category === "rewritten";
}

function buildRewrittenFilmIndexes(films) {
  const rewrittenBySlug = new Map();
  films.filter((film) => isRewrittenFilm(film)).forEach((film) => {
    if (typeof film.id === "string" && film.id.startsWith("rob-")) {
      rewrittenBySlug.set(film.id.slice(4), film);
    }
    if (typeof film.id === "string" && film.id.startsWith("kev-")) {
      rewrittenBySlug.set(film.id.slice(4), film);
    }
    if (typeof film.id === "string" && film.id.startsWith("bhav-") && !rewrittenBySlug.has(film.id.slice(5))) {
      rewrittenBySlug.set(film.id.slice(5), film);
    }
  });
  return { rewrittenBySlug };
}

function resolveRewrittenMatchForReal(realFilm, indexes, ambiguousMatches) {
  if (!realFilm) return null;
  if (typeof realFilm.id === "string" && realFilm.id.startsWith("real-")) {
    const rewrittenMatch = indexes.rewrittenBySlug.get(realFilm.id.slice(5));
    if (rewrittenMatch) return rewrittenMatch;
  }
  return null;
}

function assignPodcastedDates(films) {
  const indexes = buildRewrittenFilmIndexes(films);
  const unmatchedReals = [];
  const ambiguousMatches = [];

  films.forEach((film) => {
    if (isRewrittenFilm(film)) {
      film.podcasted_at = film.podcasted_at ?? film.podcastDate ?? film.podcastedAt ?? null;
      return;
    }

    const match = resolveRewrittenMatchForReal(film, indexes, ambiguousMatches);
    if (match?.podcasted_at || match?.podcastDate || match?.podcastedAt) {
      // Inherit the Rob film's podcasted date so real films stay in sync.
      film.podcasted_at = match.podcasted_at ?? match.podcastDate ?? match.podcastedAt ?? null;
      return;
    }
    film.podcasted_at = null;
    unmatchedReals.push(film);
  });

  const shouldWarn = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  if (shouldWarn && (unmatchedReals.length || ambiguousMatches.length)) {
    const unmatchedTitles = unmatchedReals.map((film) => film.title).filter(Boolean);
    const ambiguousTitles = ambiguousMatches.map((entry) => entry.title).filter(Boolean);
    console.warn(
      "Unmatched real films for podcast dates.",
      { unmatchedTitles, ambiguousTitles }
    );
  }
}

function sortFilms(films) {
  if (currentSort === "rating-asc") {
    return stableSortFilms(films, (a, b) => getCompositeScore(a) - getCompositeScore(b));
  }
  if (currentSort === "rating-desc") {
    return stableSortFilms(films, (a, b) => {
      const scoreDiff = getCompositeScore(b) - getCompositeScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      const aDate = parseTimestamp(a?.podcastDate)?.getTime() ?? null;
      const bDate = parseTimestamp(b?.podcastDate)?.getTime() ?? null;
      const aHasDate = Number.isFinite(aDate);
      const bHasDate = Number.isFinite(bDate);
      if (aHasDate && bHasDate && aDate !== bDate) return aDate - bDate;
      if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
      return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
    });
  }
  if (currentSort === "listener-asc") {
    return stableSortFilms(films, (a, b) => {
      const aScore = getListenerRatingValue(a);
      const bScore = getListenerRatingValue(b);
      if (aScore === -1 && bScore === -1) return 0;
      if (aScore === -1) return 1;
      if (bScore === -1) return -1;
      return aScore - bScore;
    });
  }
  if (currentSort === "listener-desc") {
    return stableSortFilms(films, (a, b) => {
      const aScore = getListenerRatingValue(a);
      const bScore = getListenerRatingValue(b);
      if (aScore === -1 && bScore === -1) return 0;
      if (aScore === -1) return 1;
      if (bScore === -1) return -1;
      return bScore - aScore;
    });
  }
  if (currentSort === "podcast-desc" || currentSort === "podcast-asc") {
    const fallbackComparator = (a, b) => {
      const scoreDiff = getCompositeScore(b) - getCompositeScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return String(a.title || "").localeCompare(String(b.title || ""));
    };
    const direction = currentSort === "podcast-desc" ? -1 : 1;
    return stableSortFilms(films, (a, b) => {
      const aDate = getPodcastedAtTimestamp(a);
      const bDate = getPodcastedAtTimestamp(b);
      if (aDate === null && bDate === null) return fallbackComparator(a, b);
      if (aDate === null) return 1;
      if (bDate === null) return -1;
      if (aDate !== bDate) return (aDate - bDate) * direction;
      return fallbackComparator(a, b);
    });
  }
  return stableSortFilms(films, (a, b) => getCompositeScore(b) - getCompositeScore(a));
}

function getSortSelect() {
  return document.getElementById("sortSelect");
}

function getFilterSelect() {
  return document.getElementById("filmFilter");
}

function updateListenerSortAvailability() {
  const sortSelect = getSortSelect();
  if (!sortSelect) return;
  const listenerOptions = Array.from(sortSelect.querySelectorAll("[data-listener-option]"));
  const allowListenerSort = currentFilter !== "real";
  // Hide/disable listener sorts when Real Films is selected to avoid invalid options.
  listenerOptions.forEach((option) => {
    option.hidden = !allowListenerSort;
    option.disabled = !allowListenerSort;
  });
  if (!allowListenerSort && currentSort.startsWith("listener")) {
    currentSort = "rating-desc";
    sortSelect.value = currentSort;
  }
}

function syncFilterControls() {
  const filterSelect = getFilterSelect();
  const sortSelect = getSortSelect();
  const { input } = getFilmSearchElements();
  if (filterSelect) filterSelect.value = currentFilter;
  if (sortSelect) sortSelect.value = currentSort;
  if (input) input.value = filmSearchQuery;
  updateListenerSortAvailability();
  updateFilmSearchClearVisibility();
  updateMobileSelectIcons();
}

async function refreshListenerScores(films) {
  const rewrittenIds = (allFilms.length ? allFilms : films).filter((film) => isRewrittenFilm(film)).map((film) => film.id);
  if (!supabaseClient || rewrittenIds.length === 0) return;
  const fetchKey = [...rewrittenIds].sort().join("|");
  if (fetchKey === lastScoreFetchKey) return;
  lastScoreFetchKey = fetchKey;

  const { data, error } = await supabaseClient
    .from("film_listener_scores")
    .select("film_id, listener_score")
    .in("film_id", rewrittenIds);

  if (error) {
    lastScoreFetchKey = "";
    console.error("Failed to fetch listener scores.", error);
    statusEl.textContent = `Score fetch failed: ${error.message || "Unknown error"}`;
    return;
  }

  data.forEach(row => {
    listenerScores[row.film_id] = row.listener_score ?? 0;
    const film = allFilms.find(entry => entry.id === row.film_id);
    if (film) film.listener_score = row.listener_score ?? 0;
  });
}

async function fetchAudienceScores() {
  if (!supabaseClient) return false;
  const { data, error } = await supabaseClient
    .from("film_scores_v1")
    .select("film_id, weighted_percent, listener_count, agg_updated_at");

  if (error) {
    console.error("Failed to fetch audience scores.", error);
    return false;
  }

  let latestAggregate = null;
  data.forEach(row => {
    audienceScores[row.film_id] = {
      ...(audienceScores[row.film_id] ?? {}),
      weighted_percent: row.weighted_percent,
      listener_count: row.listener_count,
      agg_updated_at: row.agg_updated_at
    };
    const parsed = parseTimestamp(row.agg_updated_at);
    if (parsed && (!latestAggregate || parsed > latestAggregate)) {
      latestAggregate = parsed;
    }
  });
  if (latestAggregate) {
    setAwardsLastUpdated(latestAggregate);
  }
  return true;
}

async function fetchListenerVotes(films = []) {
  if (!supabaseClient) return {};
  const robIds = films.filter((film) => isRewrittenFilm(film)).map((film) => film.id);
  if (!robIds.length) return {};
  const votesByFilmId = {};
  const pageSize = 1000;
  let fromIndex = 0;
  while (true) {
    const toIndex = fromIndex + pageSize - 1;
    const { data, error } = await supabaseClient
      .from("film_votes")
      .select("film_id, rating")
      .in("film_id", robIds)
      .range(fromIndex, toIndex);
    if (error) {
      console.error("Failed to fetch listener votes.", error);
      if (awardsPage) return null;
      break;
    }
    if (!data?.length) break;
    data.forEach((row) => {
      if (!votesByFilmId[row.film_id]) {
        votesByFilmId[row.film_id] = [];
      }
      votesByFilmId[row.film_id].push(row.rating);
    });
    if (data.length < pageSize) break;
    fromIndex += pageSize;
  }

  Object.entries(votesByFilmId).forEach(([filmId, ratings]) => {
    const existing = audienceScores[filmId] ?? {};
    audienceScores[filmId] = {
      ...existing,
      listener_ratings: ratings
    };
  });

  return votesByFilmId;
}

async function refreshListenerVotesForFilm(filmId) {
  if (!supabaseClient || !filmId) return null;
  const pageSize = 1000;
  let fromIndex = 0;
  const ratings = [];
  while (true) {
    const toIndex = fromIndex + pageSize - 1;
    const { data, error } = await supabaseClient
      .from("film_votes")
      .select("film_id, rating")
      .eq("film_id", filmId)
      .range(fromIndex, toIndex);
    if (error) {
      console.error("Failed to refresh listener votes.", error);
      return null;
    }
    if (!data?.length) break;
    data.forEach((row) => ratings.push(row.rating));
    if (data.length < pageSize) break;
    fromIndex += pageSize;
  }
  const existing = audienceScores[filmId] ?? {};
  audienceScores[filmId] = {
    ...existing,
    listener_ratings: ratings
  };
  return ratings;
}

async function fetchAwardsLastUpdated() {
  // Timestamp logic: use the latest available aggregation timestamp when present.
  try {
    if (awardsLastUpdatedAt) return;
    const response = await fetch("/assets/data/films/votes.json", { cache: "no-store" });
    if (!response.ok) return;
    const payload = await response.json();
    const parsed = parseTimestamp(payload?.updatedAt ?? payload?.updated_at);
    if (parsed && !awardsLastUpdatedAt) {
      setAwardsLastUpdated(parsed);
    }
  } catch (error) {
    console.warn("Failed to load awards updated timestamp.", error);
  }
}

function triggerAudienceNudge(target) {
  if (!target) return;
  target.classList.remove("audience-nudge");
  void target.offsetWidth;
  target.classList.add("audience-nudge");
  target.addEventListener(
    "animationend",
    () => {
      target.classList.remove("audience-nudge");
    },
    { once: true }
  );
}

function updateAudienceScoreUI(filmId, audienceData, options = {}) {
  const { highlight = false } = options;
  const audienceRaw = getPercentRaw(audienceData?.weighted_percent);
  const audiencePercent = audienceRaw !== null ? roundPercent(audienceRaw) : null;
  const audienceVotes = Number(audienceData?.listener_count ?? 0);
  const audienceLabel = audiencePercent !== null
    ? `Audience: ${audiencePercent}%`
    : "Audience: —";
  const audienceVotesLabel = audiencePercent !== null
    ? `${audienceVotes} vote(s)`
    : "0 votes";

  document.querySelectorAll(`.film-card[data-film-id="${filmId}"]`).forEach(card => {
    const audienceLabelEl = card.querySelector("[data-audience-label]");
    const audienceVotesEl = card.querySelector("[data-audience-votes]");
    const scoreRow = card.querySelector("[data-score-row]");
    if (audienceLabelEl) {
      audienceLabelEl.textContent = audienceLabel;
      if (highlight) triggerAudienceNudge(audienceLabelEl);
    }
    if (audienceVotesEl) {
      audienceVotesEl.textContent = audienceVotesLabel;
    }
    if (scoreRow) {
      const audienceValueEl = scoreRow.querySelector('[data-score-half="audience"] [data-score-number]');
      scoreRow.dataset.audienceScore = audienceRaw ?? "";
      if (audienceValueEl) {
        audienceValueEl.textContent = formatPercentLabel(audienceRaw);
      }
      applyScoreCardHighlight(scoreRow);
    }
  });
}

function applyScoreCardHighlight(scoreRow) {
  if (!scoreRow) return;
  const kevValue = Number(scoreRow.dataset.kevScore);
  const audienceValue = Number(scoreRow.dataset.audienceScore);
  const audienceTrend = scoreRow.querySelector('[data-score-trend]');
  if (!audienceTrend) return;

  audienceTrend.textContent = "";
  audienceTrend.classList.remove("score-trend--up", "score-trend--down");

  if (!Number.isFinite(kevValue) || !Number.isFinite(audienceValue)) return;

  const roundedKevValue = roundPercent(kevValue);
  const roundedAudienceValue = roundPercent(audienceValue);

  if (roundedAudienceValue > roundedKevValue) {
    audienceTrend.textContent = "▲";
    audienceTrend.classList.add("score-trend--up");
  } else if (roundedAudienceValue < roundedKevValue) {
    audienceTrend.textContent = "▼";
    audienceTrend.classList.add("score-trend--down");
  }
}

const transcriptExistsCache = new Map();
const transcriptExistsRequests = new Map();

function normalizeTranscriptSlug(rawId) {
  if (!rawId) return null;
  if (rawId.startsWith("rob-")) return rawId.slice(4);
  if (rawId.startsWith("kev-")) return rawId.slice(4);
  if (rawId.startsWith("bhav-")) return rawId.slice(5);
  if (rawId.startsWith("real-")) return rawId.slice(5);
  return rawId;
}

function getTranscriptSlug(film) {
  if (!film) return null;
  const baseId = film.transcriptId || film.transcript_id || film.id;
  return normalizeTranscriptSlug(baseId);
}

function getTranscriptUrlFromSlug(slug) {
  if (!slug) return null;
  return `/assets/data/transcripts/${slug}.txt`;
}

async function checkTranscriptExists(url) {
  if (!url) return false;
  let shouldFallback = false;
  try {
    const response = await fetch(url, { method: "HEAD", cache: "no-cache" });
    if (response.ok) return true;
    if (response.status === 403 || response.status === 405 || response.status === 501) {
      shouldFallback = true;
    } else {
      return false;
    }
  } catch (error) {
    shouldFallback = true;
  }

  if (!shouldFallback) return false;

  try {
    const response = await fetch(url, {
      headers: { Range: "bytes=0-0" },
      cache: "no-cache"
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}

function buildTranscriptButton({ slug, title, dateValue }) {
  const button = document.createElement("button");
  button.className = "transcript-link";
  button.type = "button";
  button.textContent = "View transcript";
  button.dataset.transcriptId = slug || "";
  button.dataset.transcriptTitle = title || "";
  button.dataset.transcriptDate = dateValue || "";
  return button;
}

function updateTranscriptSlots(slug, { exists }) {
  if (!slug) return;
  const slots = document.querySelectorAll(`[data-transcript-slot][data-transcript-slug="${slug}"]`);
  slots.forEach((slot) => {
    if (!slot) return;
    if (!exists) {
      slot.innerHTML = "";
      return;
    }
    if (slot.querySelector(".transcript-link")) return;
    const filmId = slot.closest(".film-card")?.dataset?.filmId;
    const film = filmId ? allFilms.find((entry) => entry.id === filmId) : null;
    if (!film || !isRewrittenFilm(film)) {
      slot.innerHTML = "";
      return;
    }
    const button = buildTranscriptButton({
      slug,
      title: getFilmDisplayTitle(film) || film.title,
      dateValue: film.podcastDate || ""
    });
    slot.appendChild(button);
  });
}

function ensureTranscriptAvailability(film, card) {
  if (!isRewrittenFilm(film)) {
    const slot = card?.querySelector("[data-transcript-slot]");
    if (slot) {
      slot.innerHTML = "";
      delete slot.dataset.transcriptSlug;
    }
    return;
  }
  const slug = getTranscriptSlug(film);
  if (!slug) return;
  const slot = card?.querySelector("[data-transcript-slot]");
  if (slot) {
    slot.dataset.transcriptSlug = slug;
  }
  if (typeof film.hasTranscript === "boolean") {
    transcriptExistsCache.set(slug, film.hasTranscript);
    updateTranscriptSlots(slug, { exists: film.hasTranscript });
    return;
  }
  if (transcriptExistsCache.has(slug)) {
    updateTranscriptSlots(slug, { exists: transcriptExistsCache.get(slug) });
    return;
  }
  if (transcriptExistsRequests.has(slug)) return;
  const transcriptUrl = getTranscriptUrlFromSlug(slug);
  if (!transcriptUrl) {
    transcriptExistsCache.set(slug, false);
    return;
  }
  const request = checkTranscriptExists(transcriptUrl).then((exists) => {
    transcriptExistsCache.set(slug, exists);
    transcriptExistsRequests.delete(slug);
    updateTranscriptSlots(slug, { exists });
    return exists;
  });
  transcriptExistsRequests.set(slug, request);
}

async function refreshAudienceScoreForFilm(filmId) {
  if (!supabaseClient) return null;
  const { data, error } = await supabaseClient
    .from("film_scores_v1")
    .select("film_id, weighted_percent, listener_count")
    .eq("film_id", filmId)
    .maybeSingle();

  if (error) {
    console.error("Failed to refresh audience score.", error);
    return null;
  }

  if (!data) return null;

  audienceScores[filmId] = {
    weighted_percent: data.weighted_percent,
    listener_count: data.listener_count
  };
  updateAudienceScoreUI(filmId, audienceScores[filmId], { highlight: true });
  return data;
}

async function render(options = {}) {
  container.innerHTML = "";
  closeOpenTooltip();

  let films = getFilteredFilms();
  const showListenerUI = currentFilter !== "real";

  if (!options.skipScoreRefresh) {
    await refreshListenerScores(films);
    films = getFilteredFilms();
  }

  const rankedFilms = films.filter(film => !film.placeholder);
  const placeholders = films.filter(film => film.placeholder);
  const podcastOrder = currentSort === "podcast-desc" || currentSort === "podcast-asc";
  const allResults = podcastOrder ? sortFilms(films) : [...sortFilms(rankedFilms), ...placeholders];

  const robFilmsAll = allFilms.filter((film) => film.active && !film.placeholder && isRewrittenFilm(film));
  const awardsContext = { audienceScores, allFilms };
  const visibleAwards = getVisibleAwards(robFilmsAll, awardsContext);
  const awardWinnersByKey = Object.fromEntries(
    visibleAwards.map((award) => ([
      award.key,
      new Set(award.getWinners(robFilmsAll, awardsContext).map((film) => film.id))
    ]))
  );

  currentTotal = allResults.length;
  const visibleFilms = allResults.slice(0, visibleCount);
  const totalFilms = rankedFilms.length;
  const renderOffset = 0;
  const isPodcastSort = currentSort === "podcast-desc" || currentSort === "podcast-asc";
  const isDescendingRank = currentSort === "rating-desc" || currentSort === "listener-desc";
  const isAscendingRank = currentSort === "rating-asc" || currentSort === "listener-asc";
  visibleFilms.forEach((film, index) => {
    const globalIndex = index + renderOffset;
    let rankText = "—";
    if (isDescendingRank) {
      rankText = String(globalIndex + 1);
    } else if (isAscendingRank) {
      rankText = String(totalFilms - globalIndex);
    } else if (isPodcastSort) {
      const podcastDate = parseTimestamp(film.podcastDate);
      if (!podcastDate) {
        rankText = "—";
      } else {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const podcastDateStart = new Date(podcastDate.getFullYear(), podcastDate.getMonth(), podcastDate.getDate());
        if (podcastDateStart.getTime() > todayStart.getTime()) {
          rankText = "Coming soon";
        } else {
          rankText = timeSinceLabel(film.podcastDate);
        }
      }
    } else {
      rankText = String(globalIndex + 1);
    }
    const rankLabel = isPodcastSort ? rankText : `#${rankText}`;
    const listenerScore = listenerScores[film.id] ?? 0;
    const audienceData = audienceScores[film.id];
    const audienceRaw = getPercentRaw(audienceData?.weighted_percent);
    const audiencePercent = audienceRaw !== null ? roundPercent(audienceRaw) : null;
    const audienceVotes = Number(audienceData?.listener_count ?? 0);
    const audienceLabel = audiencePercent !== null
      ? `Audience: ${audiencePercent}%`
      : "Audience: —";
    const audienceVotesLabel = audiencePercent !== null
      ? `${audienceVotes} vote(s)`
      : "0 votes";
    const kevScoreDisplay = formatPercentLabel(film.score);
    const audienceScoreDisplay = formatPercentLabel(audienceRaw);
    const storedRating = localRatings[film.id] ?? null;
    const card = document.createElement("div");
    const filmCategory = getFilmCategory(film);
    const rosetteMeta = getFilmRosetteMeta(film);
    const rewrittenFilm = isRewrittenFilm(film);
    const realFilmEpisodeUrl = getRealFilmPrimaryCtaTarget(film);
    const realFilmHasEpisode = Boolean(realFilmEpisodeUrl);
    card.className = `film-card ${filmCategory}-film${film.fixedIt ? " fixed-it" : ""}`;
    card.dataset.filmId = film.id;
    card.id = `film-${film.id}`;

    const displayTitle = getFilmDisplayTitle(film) || film.title || "";
    if (film.placeholder) {
      card.innerHTML = `<div class="hero-rank">Coming soon</div><div class="rosette-stack"><span class="rosette ${rosetteMeta.className}">${escapeHtml(rosetteMeta.label)}</span></div><div class="hero-layout"><div class="film-poster-wrapper"><div class="poster-wrap"><img class="poster" src="${escapeHtml(getPosterForFilm(film))}" alt="Placeholder poster" loading="lazy" decoding="async"></div></div><div class="film-details rob-details"><h2 class="detail-title">${escapeHtml(displayTitle)}</h2><p class="meta-line">Scheduled: ${escapeHtml(formatPodcastDateDisplay(film.podcastDate))} at 08:00 UK time</p><p class="synopsis">${escapeHtml(film.summary || "Coming soon")}</p><p class="meta-line">Scores, voting and episode link coming soon.</p></div></div>`;
      container.appendChild(card);
      return;
    }
    const rosettes = [
      {
        className: rosetteMeta.className,
        label: rosetteMeta.label,
        icon: ""
      }
    ];

    if (rewrittenFilm) {
      visibleAwards.forEach((award) => {
        if (!awardWinnersByKey[award.key]?.has(film.id)) return;
        rosettes.push({
          className: award.rosetteClass,
          label: award.label,
          icon: `<span class="badge-icon" aria-hidden="true">${award.emoji}</span>`,
          title: award.description || ""
        });
      });
    }

    if (Array.isArray(film.rosettes)) {
      film.rosettes.forEach((rosette) => {
        if (!rosette?.label) return;
        rosettes.push({
          className: rosette.className || "other",
          label: rosette.label,
          icon: rosette.icon || "",
          title: rosette.title || ""
        });
      });
    }

    const rosetteMarkup = rosettes
      .map(({ className, label, icon, title }) => {
        const iconMarkup = icon ? ` ${icon.trim()}` : "";
        return `<span class="rosette ${className}"${title ? ` title="${escapeHtml(title)}"` : ""}>${label}${iconMarkup}</span>`;
      })
      .join("");

    card.innerHTML = `
      <div class="hero-rank">${rankLabel}</div>
      <div class="rosette-stack" aria-label="Episode rosettes">
        ${rosetteMarkup}
      </div>

      <div class="hero-layout">
        <div class="film-poster-wrapper">
          <div class="poster-wrap">
            <img src="${getPosterForFilm(film)}" class="poster" alt="${escapeHtml(displayTitle)} poster" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />
          </div>
          ${film.secretTrack?.href && film.secretTrack?.label ? `
            <a
              class="bonus-track-strip"
              href="${film.secretTrack.href}"
              aria-label="${film.secretTrack.ariaLabel || `Play bonus track for ${displayTitle}`}"
            >${film.secretTrack.label}</a>
          ` : ""}
        </div>

      ${rewrittenFilm ? `
        <div class="film-details rob-details">
          <div class="detail-row">
            <div>
              <h2 class="detail-title">
                ${displayTitle}
              </h2>
              <p class="meta-line">
                Starring: ${film.starring}
              </p>
              <p class="meta-line">Podcasted: ${formatPodcastDateDisplay(film.podcastDate)}</p>
            </div>

            <div class="score-row" data-score-row data-kev-score="${film.score}" data-audience-score="${audienceRaw ?? ""}">
              <div class="score-card score-card--stat" data-score-card="kev">
                <div class="score-stat" data-score-half="kev">
                  <div class="score-label">${getScoreLabelForFilm(film)}</div>
                  <div class="score-value" data-score-value>${kevScoreDisplay}</div>
                </div>
              </div>
              <div class="score-card score-card--stat" data-score-card="audience">
                <div class="score-stat" data-score-half="audience">
                  <div class="score-label">Listener Score</div>
                  <div class="score-value" data-score-value>
                    <span data-score-number>${audienceScoreDisplay}</span><span class="score-trend" data-score-trend aria-hidden="true"></span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="divider"></div>

          <section class="bars" aria-label="Ratings">
            <div class="bar-row">
              <label>Coherence</label>
              <div class="track"><div class="fill" style="width:${film.coherence * 10}%"></div></div>
              <strong>${film.coherence}/10</strong>
            </div>
            <div class="bar-row">
              <label>Entertainment</label>
              <div class="track"><div class="fill" style="width:${film.entertainment * 10}%"></div></div>
              <strong>${film.entertainment}/10</strong>
            </div>
            <div class="bar-row">
              <label>Originality</label>
              <div class="track"><div class="fill" style="width:${film.originality * 10}%"></div></div>
              <strong>${film.originality}/10</strong>
            </div>
          </section>

          <p class="synopsis">${film.summary}</p>

          <div class="cta">
            <div class="cta-actions">
              <a class="button" href="${getPlayNowUrl(film)}" target="_self" aria-label="Play episode">▶ Play Now</a>
              <span class="transcript-slot" data-transcript-slot></span>
            </div>
            <div class="rating-panel ${storedRating ? "is-voted" : ""}" data-rating-panel data-film-id="${film.id}">
              <div class="rating-shell">
                <div class="rating-header">
                  <div class="rating-meta">
                    <span class="rating-label">YOUR RATING</span>
                    <span class="rating-output" data-rating-output>${storedRating ? `${storedRating}/10` : "Vote now"}</span>
                  </div>
                </div>
                <input class="rating-slider" type="range" min="1" max="10" step="1" value="${storedRating ?? 5}" data-rating-slider data-film-id="${film.id}" aria-label="Your rating for ${displayTitle}">
                <span class="rating-tick" aria-hidden="true">✓</span>
              </div>
              <div class="rating-error" role="status" aria-live="polite" hidden></div>
            </div>
          </div>
        </div>
      ` : `
        <div class="film-details real-details">
          <div class="detail-row">
            <div>
              <h2 class="detail-title">${film.title}</h2>
              ${film.director ? `<p class="meta-line">Directed by ${film.director}</p>` : ""}
              <p class="meta-line">Starring: ${film.starring}</p>
              ${showListenerUI ? `
                <div class="audience-score">
                  <p class="audience-line" data-audience-label>${audienceLabel}</p>
                  <p class="audience-line" data-audience-votes>${audienceVotesLabel}</p>
                </div>
              ` : ""}
            </div>
            <aside class="badge rt-badge" aria-label="Rotten Tomatoes score">
              <div class="badge-label">Rotten Tomatoes</div>
              <div class="badge-value">🍅 ${kevScoreDisplay}</div>
              ${film.link ? `<a class="rt-secondary-link" href="${film.link}" target="_blank" rel="noopener noreferrer">View on Rotten Tomatoes</a>` : ""}
            </aside>
          </div>

          <div class="divider"></div>

          <p class="synopsis">${film.summary}</p>

          <div class="cta">
            <a
              class="button${realFilmHasEpisode ? "" : " is-disabled"}"
              href="${realFilmEpisodeUrl}"
              target="_self"
              aria-label="Listen to episode"
              aria-disabled="${realFilmHasEpisode ? "false" : "true"}"
              ${realFilmHasEpisode ? "" : "tabindex=\"-1\""}
            >Listen to Episode</a>
          </div>
        </div>
      `}
      </div>
    `;

    container.appendChild(card);
    ensureTranscriptAvailability(film, card);
    applyScoreCardHighlight(card.querySelector("[data-score-row]"));
  });

  updateFilmSearchSuggestions(currentTotal);
  updateFilmSearchLabel(currentTotal);
  updateStatus(visibleFilms.length, currentTotal);
  renderFilmAwards();
  updateLoadingState(false);
  updateSentinelVisibility();
}

function getFilmSearchElements() {
  return {
    toggle: document.getElementById("filmSearchToggle"),
    row: document.getElementById("filmSearchRow"),
    input: document.getElementById("filmSearchInput"),
    clear: document.getElementById("filmSearchClear"),
    searchField: document.querySelector("#filmSearchRow .search-field"),
    suggestions: document.getElementById("filmSearchSuggestions"),
    label: document.getElementById("filmSearchLabel")
  };
}

function setFilmSearchQuery(value, { keepFocus = false } = {}) {
  const { input } = getFilmSearchElements();
  if (!input) return;
  input.value = value;
  filmSearchQuery = value.trim();
  refreshSearchFilterToggleState();
  updateFilmSearchClearVisibility();
  resetPagination();
  render();
  if (keepFocus) {
    input.focus({ preventScroll: true });
  }
}

function updateFilmSearchClearVisibility() {
  const { clear, input, searchField } = getFilmSearchElements();
  if (!clear || !input) return;
  const hasValue = input.value.trim().length > 0;
  const isFocused = document.activeElement === input;
  const isActive = hasValue || isFocused;
  clear.hidden = !isActive;
  if (searchField) {
    searchField.classList.toggle("is-active", isActive);
  }
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 768px)").matches;
}

function updateSelectIconState(select) {
  const field = select?.closest(".select-field");
  if (!field || !select) return;
  const defaultValue = select.dataset.defaultValue ?? select.querySelector("option")?.value ?? "";
  field.classList.toggle("has-nondefault", select.value !== defaultValue);
}

function updateMobileSelectIcons() {
  updateSelectIconState(getFilterSelect());
  updateSelectIconState(getSortSelect());
}

function hasAdvancedFiltersApplied() {
  return Boolean((filmSearchQuery && filmSearchQuery.length) || currentSort !== "rating-desc");
}

function refreshSearchFilterToggleState() {
  const { toggle, row } = getFilmSearchElements();
  if (!toggle) return;
  const isOpen = Boolean(row?.classList.contains("is-open"));
  toggle.classList.toggle("is-active", isOpen);
  toggle.classList.toggle("has-filters", hasAdvancedFiltersApplied());
}

function setFilmSearchOpen(isOpen) {
  const { toggle, row } = getFilmSearchElements();
  const controls = toggle?.closest(".controls");
  if (!row || !toggle || !controls) return;

  row.classList.toggle("is-open", isOpen);
  row.setAttribute("aria-hidden", String(!isOpen));
  toggle.setAttribute("aria-expanded", String(isOpen));
  controls.classList.toggle("mobile-filters-open", isOpen);
  refreshSearchFilterToggleState();
}

function clearFilmSearchSuggestions() {
  const { suggestions } = getFilmSearchElements();
  if (suggestions) suggestions.textContent = "";
}

function updateFilmSearchSuggestions(matchCount) {
  const { suggestions } = getFilmSearchElements();
  if (!suggestions) return;
  suggestions.textContent = "";
}

function updateFilmSearchLabel(resultCount = 0) {
  const { label } = getFilmSearchElements();
  if (!label) return;
  const hasSearchQuery = filmSearchQuery.length > 0;
  label.textContent = hasSearchQuery
    ? `Search - ${resultCount} results`
    : "Search";
}


function closeFilmSearch({ resetInput = false } = {}) {
  const { input } = getFilmSearchElements();
  setFilmSearchOpen(false);
  if (resetInput && input) {
    input.value = "";
  }
}

function toggleFilmSearch() {
  const { row, input } = getFilmSearchElements();
  if (!row) return;
  const isOpen = !row.classList.contains("is-open");
  const isDesktopOrTablet = !isMobileViewport();
  if (!isOpen && isDesktopOrTablet) {
    setFilmSearchQuery("");
  }
  setFilmSearchOpen(isOpen);
  if (isOpen && input) {
    input.focus();
  }
}

// Dedicated awards presentation only. Award definitions and winner selectors are unchanged.
function awardPosterLink(film, award, context) {
  const title = getFilmDisplayTitle(film) || film.title || "Untitled";
  const poster = getPosterForFilm(film);
  let result = "";
  if (award.key === "box-office-hit") {
    const count = getListenerCount(film, context);
    result = count + (count === 1 ? " listener vote" : " listener votes");
  } else if (award.key === "box-office-bomb" || award.key === "critically-panned") {
    const isAudience = award.key === "box-office-bomb";
    const rating = isAudience ? getListenerAverage10(film, context) : getKevRating10(film, context);
    if (Number.isFinite(rating)) result = (isAudience ? "Listener rating: " : "Host score: ") + Math.round(rating * 10) + "%";
  }
  return '<a class="award-poster-link" href="' + escapeHtml(getEpisodePageUrl(film.id)) + '">' +
    '<span class="award-poster-frame">' +
    (poster ? '<img class="award-poster" src="' + escapeHtml(poster) + '" alt="" loading="lazy" decoding="async">' : '<span class="award-poster-fallback">Poster unavailable</span>') +
    '</span><span class="award-film-title">' + escapeHtml(title) + '</span>' +
    (result ? '<span class="award-result">' + escapeHtml(result) + '</span>' : '') +
    '<span class="award-episode-label">Listen to episode <span aria-hidden="true">›</span></span></a>';
}

function awardPosterGallery(award, winners, available, collection = false, context = {}) {
  if (!winners.length) {
    return '<div class="award-gallery-empty"><span class="award-empty">' +
      (available ? "No qualifying winner yet" : "Live voting data temporarily unavailable") + '</span></div>';
  }
  const multiple = winners.length > 1;
  const galleryId = "award-posters-" + award.key;
  const count = winners.length + (collection ? (multiple ? " films" : " film") : (multiple ? " joint winners" : " winner"));
  const controls = multiple ? '<div class="award-gallery-toolbar"><span>' + count + '</span><div class="award-gallery-buttons">' +
    '<button type="button" data-award-scroll="-1" aria-controls="' + galleryId + '" aria-label="Previous ' + escapeHtml(award.label) + ' films">‹</button>' +
    '<button type="button" data-award-scroll="1" aria-controls="' + galleryId + '" aria-label="Next ' + escapeHtml(award.label) + ' films">›</button></div></div>' :
    (collection ? '<div class="award-gallery-toolbar"><span>' + count + '</span></div>' : '');
  return controls + '<div id="' + galleryId + '" class="award-poster-gallery' + (collection ? ' award-poster-gallery--collection' : '') + '"' +
    (multiple ? ' tabindex="0" role="region" aria-label="' + escapeHtml(award.label) + ' films"' : '') + '>' +
    winners.map(film => awardPosterLink(film, award, context)).join("") + '</div>';
}

function bindAwardGalleryControls(root) {
  root.querySelectorAll("[data-award-scroll]").forEach(button => {
    const gallery = document.getElementById(button.getAttribute("aria-controls"));
    if (!gallery) return;
    const step = () => {
      const item = gallery.querySelector(".award-poster-link");
      return item ? item.getBoundingClientRect().width + (parseFloat(getComputedStyle(gallery).columnGap) || 0) : gallery.clientWidth;
    };
    const update = () => {
      button.disabled = Number(button.dataset.awardScroll) < 0
        ? gallery.scrollLeft <= 2
        : gallery.scrollLeft + gallery.clientWidth >= gallery.scrollWidth - 2;
    };
    button.addEventListener("click", () => gallery.scrollBy({
      left: Number(button.dataset.awardScroll) * step(),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    }));
    gallery.addEventListener("scroll", update, {passive:true});
    window.addEventListener("resize", update, {passive:true});
    update();
  });
}

// Expanded explanations are exclusive to the dedicated Awards page.
const DEDICATED_AWARD_DESCRIPTIONS = {
  "kev-pick": "The rewrite with the highest score from the judging host, based on coherence, entertainment and originality, each marked out of ten. The earliest episode keeps the award if two films share the top score.",
  "listener-pick": "The people's favourite. This goes to the rewrite with the highest overall listener rating on our leaderboard, rather than the most votes. A film needs at least one listener vote to qualify, and tied favourites share the award.",
  "box-office-hit": "The film that gets the most people voting. This award counts listener votes, regardless of whether those votes are good or bad. At least one vote is required, and films with the same highest vote count share the award.",
  "box-office-bomb": "The audience's least favourite rewrite. This goes to the lowest overall listener rating, but a film needs at least three listener votes before it qualifies. Films tied for the lowest rating share the award.",
  "most-underrated": "The listeners think the judging host got it wrong. This goes to the rewrite with the biggest positive gap between the listener rating and the host's score. For example, an audience score of 85% against a host score of 60% gives a 25-point gap.",
  "most-overrated": "The judging host was a little too generous, according to the listeners. This goes to the rewrite with the biggest gap in the opposite direction. For example, a host score of 90% and a listener score of 65% gives a 25-point gap.",
  "most-divisive": "A film that splits the room. This measures how widely individual listener ratings differ, rather than whether listeners agree with the host. A film receiving a mixture of very high and very low scores can be more divisive than one everyone rates poorly.",
  "critically-panned": "The judging host's least favourite rewrite. This goes to the film with the lowest host score across coherence, entertainment and originality. If several films share the lowest score, they share the award.",
  "fixed-it": "According to our judging host, these rewrites beat the originals. Every rewrite whose host score is higher than the original film's Rotten Tomatoes rating earns a place here. There is no single champion, so the collection grows as more films qualify."
};

async function loadDedicatedAwards() {
  const status = document.getElementById("awards-status");
  const list = document.getElementById("awards-list");
  try {
    const films = await loadFilmsData();
    films.forEach((film, index) => {
      const category = getFilmCategory(film);
      if (isRewrittenFilm(film) && !film.placeholder) calcRobScore(film);
      if (category === "real" && film.rottenTomatoesScore === undefined && Number.isFinite(Number(film.score))) film.rottenTomatoesScore = Number(film.score);
      if (isRewrittenFilm(film) && film.kevScore === undefined && Number.isFinite(Number(film.score))) film.kevScore = Number(film.score);
      film.originalIndex = index;
    });
    assignPodcastedDates(films);
    allFilms = films;
    const released = films.filter(film => film.active && !film.placeholder && isRewrittenFilm(film));
    if (!released.length) { status.textContent = "No released rewrites yet."; return; }
    const results = await Promise.allSettled([fetchAudienceScores(), fetchListenerVotes(films), refreshListenerScores(films)]);
    const liveScores = results[0].status === "fulfilled" && results[0].value === true;
    const voteDetails = results[1].status === "fulfilled" && results[1].value !== null && !!supabaseClient;
    await fetchAwardsLastUpdated();
    const context = { audienceScores, allFilms };
    const hostOnly = new Set(["kev-pick", "critically-panned", "fixed-it"]);
    const items = getVisibleAwards(released, context).map(award => {
      const available = (liveScores || hostOnly.has(award.key)) && (award.key !== "most-divisive" || voteDetails);
      const winners = available ? award.getWinners(released, context) : [];
      const collection = award.key === "fixed-it";
      return {
        collection,
        html: '<article class="award-card' + (collection ? ' award-card--collection' : '') + '" data-award="' + escapeHtml(award.key) + '">' +
          '<h2 class="award-heading">' + escapeHtml(award.label) + '</h2><p class="award-description">' + escapeHtml(DEDICATED_AWARD_DESCRIPTIONS[award.key] || award.description) + '</p>' +
          '<div class="award-winners">' + awardPosterGallery(award, winners, available, collection, context) + '</div></article>'
      };
    });
    list.innerHTML = items.filter(item => !item.collection).map(item => item.html).join("");
    const collectionRoot = document.getElementById("awards-collection");
    collectionRoot.innerHTML = items.filter(item => item.collection).map(item => item.html).join("");
    bindAwardGalleryControls(list);
    bindAwardGalleryControls(collectionRoot);
    const updated = getAwardsUpdatedAt(released, context);
    status.textContent = liveScores && voteDetails
      ? "Live awards · " + released.length + " released rewrites" + (updated ? " · Last vote update: " + updated.toLocaleString("en-GB", {dateStyle:"medium", timeStyle:"short"}) : "")
      : "Some live voting data is unavailable. Affected awards are not shown until it returns.";
  } catch (error) {
    console.error("Could not load awards", error);
    status.textContent = "Could not load awards right now. Please refresh to try again.";
  }
}

async function loadFilms() {
  try {
    const films = await loadFilmsData({ includeFuture: includeFutureFilms });
    films.forEach((film, index) => {
      const filmCategory = getFilmCategory(film);
      if (isRewrittenFilm(film) && !film.placeholder) calcRobScore(film);
      if (filmCategory === "real" && film.rottenTomatoesScore === undefined && Number.isFinite(Number(film.score))) {
        film.rottenTomatoesScore = Number(film.score);
      }
      if (isRewrittenFilm(film) && film.kevScore === undefined && Number.isFinite(Number(film.score))) {
        film.kevScore = Number(film.score);
      }
      film.originalIndex = index;
    });

    assignPodcastedDates(films);
    allFilms = films;
    lastScoreFetchKey = "";     // force a fetch on first render
    resetPagination();
    // Show the catalogue first; live ratings and awards arrive independently.
    const scoreRequests = Promise.allSettled([
      fetchAudienceScores(),
      fetchListenerVotes(films),
      refreshListenerScores(films)
    ]);
    await render({ skipScoreRefresh: true });
    syncFilterControls();
    updatePodcastEpisodeSchema();
    statusEl.textContent += " · Updating live rankings…";
    await scoreRequests;
    if (!awardsLastUpdatedAt) void fetchAwardsLastUpdated();
    await render({ skipScoreRefresh: true });

  } catch (err) {
    console.error(err);
    statusEl.textContent = "Couldn’t load films.";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (awardsPage) { void loadDedicatedAwards(); return; }
  currentFilter = getInitialFilterValue();
  localStorage.setItem(FILTER_STORAGE_KEY, currentFilter);

  document.addEventListener("header:ready", () => {
    syncFilterControls();
    const shouldExpand = isMobileViewport() && hasAdvancedFiltersApplied();
    setFilmSearchOpen(shouldExpand);
    refreshSearchFilterToggleState();
    updateFilmSearchLabel(currentTotal);
    updateFilmSearchClearVisibility();
  });

  document.addEventListener("click", (event) => {
    if (event.target?.closest("#filmSearchToggle")) {
      toggleFilmSearch();
      return;
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target?.id !== "filmSearchInput") return;
    setFilmSearchQuery(event.target.value);
  });

  document.addEventListener("focusin", (event) => {
    if (event.target?.id !== "filmSearchInput") return;
    updateFilmSearchClearVisibility();
  });

  document.addEventListener("focusout", (event) => {
    if (event.target?.id !== "filmSearchInput") return;
    updateFilmSearchClearVisibility();
  });

  document.addEventListener("keydown", (event) => {
    if (event.target?.id !== "filmSearchInput" || event.key !== "Escape") return;
    if (!event.target.value.trim()) return;
    event.preventDefault();
    setFilmSearchQuery("", { keepFocus: false });
    event.target.blur();
  });

  document.addEventListener("click", (event) => {
    const clearButton = event.target?.closest("#filmSearchClear");
    if (!clearButton) return;
    setFilmSearchQuery("", { keepFocus: false });
    getFilmSearchElements().input?.blur();
  });

  document.addEventListener("change", (event) => {
    if (event.target?.id === "filmFilter") {
      currentFilter = normalizeFilterValue(event.target.value);
      localStorage.setItem(FILTER_STORAGE_KEY, currentFilter);
      updateListenerSortAvailability();
      refreshSearchFilterToggleState();
      resetPagination();
      render();
      updateMobileSelectIcons();
    }
    if (event.target?.id === "sortSelect") {
      currentSort = event.target.value;
      refreshSearchFilterToggleState();
      resetPagination();
      render();
      updateMobileSelectIcons();
    }
  });

container.addEventListener("input", (event) => {
  const slider = event.target.closest(".rating-slider");
  if (!slider) return;
  const panel = slider.closest(".rating-panel");
  if (!panel) return;
  const value = Number(slider.value);
  updateRatingOutput(panel, value);
});

container.addEventListener("change", async (event) => {
  const slider = event.target.closest(".rating-slider");
  if (!slider) return;
  const panel = slider.closest(".rating-panel");
  if (!panel) return;
  const card = panel.closest(".film-card");
  setRatingError(panel, "");
  if (!supabaseClient) {
    setRatingError(panel, "Ratings are unavailable right now.");
    return;
  }
  const filmId = card?.dataset.filmId;
  const ratingValue = Number(slider.value);
  if (!ratingValue) return;
  if (!filmId || filmId.length < 6) {
    console.error("Invalid film_id for listener vote submission.", {
      filmId,
      ratingValue,
      panel,
      card
    });
    setRatingError(panel, "We couldn’t verify this film rating right now.");
    return;
  }
  if (typeof getVisitorId !== "function") {
    setRatingError(panel, "We couldn’t verify your session to save this rating.");
    return;
  }
  const visitorId = getVisitorId();

  let castVoteResponse;
  try {
    castVoteResponse = await fetch("https://johklrouorflqfmzpiaw.supabase.co/functions/v1/cast_vote", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({
        film_id: filmId,
        visitor_id: visitorId,
        rating: ratingValue
      })
    });
  } catch (error) {
    console.error("Rating update failed.", error);
    setRatingError(panel, "Rating failed. Try again.");
    return;
  }

  let castVotePayload = null;
  try {
    castVotePayload = await castVoteResponse.json();
  } catch (error) {
    console.error("Failed to parse cast_vote response.", error);
  }

  if (!castVoteResponse.ok || castVotePayload?.error) {
    const errorMessage = castVotePayload?.error || castVotePayload?.message;
    setRatingError(panel, errorMessage ? `Rating failed: ${errorMessage}` : "Rating failed. Try again.");
    return;
  }

  const listenerRating = listenerScores[filmId] ?? 0;
  const yourRating = ratingValue;

  localRatings[filmId] = yourRating;
  saveLocalRatings();
  updateRatingUI(filmId, listenerRating, yourRating);

  const weightedPercent = Number(castVotePayload?.weighted_percent);
  const listenerCount = Number(castVotePayload?.listener_count);

  audienceScores[filmId] = {
    weighted_percent: Number.isFinite(weightedPercent)
      ? weightedPercent
      : audienceScores[filmId]?.weighted_percent,
    listener_count: Number.isFinite(listenerCount)
      ? listenerCount
      : audienceScores[filmId]?.listener_count ?? 0
  };

  updateAudienceScoreUI(filmId, audienceScores[filmId], { highlight: true });
  await refreshListenerVotesForFilm(filmId);
  setAwardsLastUpdated(new Date());
  renderFilmAwards();

  if (isAudienceDrivenSort()) {
    const savedY = window.scrollY;
    await render({ skipScoreRefresh: true });
    window.scrollTo(0, savedY);
  }
});


container.addEventListener("click", (event) => {
  const trigger = event.target.closest(".transcript-link");
  if (!trigger) return;
  const transcriptId = trigger.dataset.transcriptId;
  openTranscriptModal({
    transcriptId,
    title: trigger.dataset.transcriptTitle,
    dateValue: trigger.dataset.transcriptDate,
    trigger
  });
});

transcriptModal?.addEventListener("click", (event) => {
  if (event.target.closest("[data-transcript-close]")) {
    closeTranscriptModal();
  }
});

transcriptCloseHotspot?.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse") return;
  revealTranscriptCloseTemporarily();
});

document.addEventListener("keydown", handleTranscriptKeydown);

container.addEventListener("click", (event) => {
  const infoButton = event.target.closest(".listener-info");
  if (!infoButton) return;
  const wrapper = infoButton.closest(".listener-info-wrap");
  if (!wrapper) return;
  event.stopPropagation();
  if (openTooltip && openTooltip !== wrapper) {
    closeOpenTooltip();
  }
  const isOpen = wrapper.classList.toggle("open");
  infoButton.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) {
    openTooltip = wrapper;
    requestAnimationFrame(() => setTooltipAlignment(wrapper));
  } else {
    openTooltip = null;
  }
});

document.addEventListener("click", (event) => {
  if (!openTooltip) return;
  if (event.target.closest(".listener-info-wrap")) return;
  closeOpenTooltip();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeOpenTooltip();
  }
});

window.addEventListener("resize", () => {
  if (openTooltip) {
    setTooltipAlignment(openTooltip);
  }
});

  initRewriteRankingsAccordion();
  initInfiniteScroll();
  loadFilms();
});

function updateRatingUI(filmId, listenerRating, yourRating) {
  document.querySelectorAll(`.rating-panel[data-film-id="${filmId}"]`).forEach(panel => {
    const slider = panel.querySelector(".rating-slider");
    const hasRating = Number.isFinite(Number(yourRating)) && Number(yourRating) > 0;

    panel.classList.toggle("is-voted", hasRating);
    setRatingError(panel, "");

    if (slider) {
      slider.value = hasRating ? String(yourRating) : "5";
    }
    updateRatingOutput(panel, hasRating ? yourRating : null);

  });

  document.querySelectorAll(`[data-listener-score="${filmId}"] .listener-score-text`).forEach(el => {
    el.textContent = `Listeners Rating: ${formatListenerRating(listenerRating)}`;
  });
}

function updateRatingOutput(panel, value) {
  if (!panel) return;
  const output = panel.querySelector("[data-rating-output]");
  if (!output) return;
  output.textContent = value ? `${value}/10` : "Vote now";
}

function closeOpenTooltip() {
  if (!openTooltip) return;
  const button = openTooltip.querySelector(".listener-info");
  openTooltip.classList.remove("open");
  if (button) button.setAttribute("aria-expanded", "false");
  openTooltip = null;
}

function setTooltipAlignment(wrapper) {
  if (!wrapper) return;
  const tooltip = wrapper.querySelector(".listener-tooltip");
  if (!tooltip) return;
  tooltip.classList.remove("align-right");
  const rect = tooltip.getBoundingClientRect();
  if (rect.right > window.innerWidth - 8) {
    tooltip.classList.add("align-right");
  }
}

function loadMoreFilms() {
  if (loadingMore) return;
  if (visibleCount >= currentTotal) return;
  updateLoadingState(true);
  window.setTimeout(() => {
    visibleCount = Math.min(visibleCount + PAGE_SIZE, currentTotal);
    render({ skipScoreRefresh: true });
  }, 400);
}

function handleScrollFallback() {
  if (loadingMore) return;
  if (visibleCount >= currentTotal) return;
  const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 200;
  if (nearBottom) loadMoreFilms();
}

function initInfiniteScroll() {
  if (!sentinelEl) return;
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        loadMoreFilms();
      }
    }, { rootMargin: "200px" });
    observer.observe(sentinelEl);
  } else {
    window.addEventListener("scroll", handleScrollFallback, { passive: true });
  }
}


// American Psycho head-to-head. This poll is independent of film ratings.
function initAmericanPsychoShowdown() {
  const dialog = document.getElementById("showdown-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const status = document.getElementById("showdown-status");
  const options = [...dialog.querySelectorAll(".showdown-choice")];
  const voteKey = "nccc_showdown_american_psycho_vote_reset1";
  const seenKey = "nccc_showdown_american_psycho_seen_reset1";
  const getStored = (storage, key) => { try { return window[storage].getItem(key); } catch { return null; } };
  const setStored = (storage, key, value) => { try { window[storage].setItem(key,value); } catch {} };
  let choice = getStored("localStorage",voteKey);
  let busy = false;
  function showResults(results) {
    const panel=document.getElementById("showdown-results");
    if(!results || !Number.isFinite(results.rob) || !Number.isFinite(results.bhav) || results.rob<0 || results.bhav<0 || results.rob+results.bhav<=0) {
      panel.hidden=true;
      status.textContent="Live results are temporarily unavailable.";
      return;
    }
    const total=results.rob+results.bhav;
    const robPct=Math.round(100*results.rob/total);
    const bhavPct=100-robPct;
    document.getElementById("showdown-rob-percent").textContent=robPct+"%";
    document.getElementById("showdown-bhav-percent").textContent=bhavPct+"%";
    document.getElementById("showdown-rob-bar").style.width=robPct+"%";
    document.getElementById("showdown-bhav-bar").style.width=bhavPct+"%";
    panel.hidden=false;
    status.textContent="";
  }
  async function requestShowdown(payload) {
    const response=await fetch(SUPABASE_URL+"/functions/v1/cast_showdown_vote",{
      method:"POST",
      headers:{"Content-Type":"application/json",apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY},
      body:JSON.stringify({visitor_id:getVisitorId(),...payload})
    });
    const result=await response.json();
    if(!response.ok || !["rob","bhav"].includes(result.choice)) throw new Error("Vote not confirmed");
    return result;
  }
  async function refreshShowdownResults() {
    status.textContent="Loading audience results…";
    try {
      const result=await requestShowdown({action:"results"});
      showConfirmation(result.choice,result.results);
    } catch(error) {
      showResults(null);
    }
  }
  function showConfirmation(winner, results) {
    choice = winner;
    setStored("localStorage",voteKey,winner);
    document.getElementById("showdown-match").hidden = true;
    document.getElementById("showdown-prompt").hidden = true;
    document.getElementById("showdown-done").hidden = false;
    document.getElementById("showdown-confirmation").textContent = "Vote counted for " + (winner === "rob" ? "Rob!" : "Bhav!");
    document.getElementById("showdown-quip").textContent = winner === "rob"
      ? "Excellent choice! Kev is going to absolutely hate that."
      : "Rob isn’t angry, just deeply disappointed in you.";
    status.textContent = "";
    if(results !== undefined) showResults(results);
    if(dialog.open) document.getElementById("showdown-finish").focus();
  }
  function openPoll() {
    if (!dialog.open) dialog.showModal();
    setStored("sessionStorage",seenKey,"1");
    if(choice==="rob"||choice==="bhav") refreshShowdownResults();
  }
  dialog.querySelector(".showdown-close").addEventListener("click",()=>dialog.close());
  document.getElementById("showdown-finish").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click", e => {
    if(e.target !== dialog) return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  for(const button of options) button.addEventListener("click", async () => {
    if(busy || choice === "rob" || choice === "bhav") return;
    busy=true; options.forEach(b=>b.disabled=true);
    status.textContent="Counting your vote…";
    try {
      const result=await requestShowdown({choice:button.dataset.choice});
      showConfirmation(result.choice,result.results??null);
    } catch(error) {
      console.error("Showdown vote failed",error);
      status.textContent="Your vote couldn't be confirmed. Please try again.";
    } finally {busy=false;options.forEach(b=>b.disabled=false);}
  });
  if(choice==="rob"||choice==="bhav") return;
  if(!getStored("sessionStorage",seenKey)) window.setTimeout(()=>{if(!dialog.open&&!getStored("sessionStorage",seenKey))openPoll();},800);
}
document.addEventListener("DOMContentLoaded",initAmericanPsychoShowdown);

