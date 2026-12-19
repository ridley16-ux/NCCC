const DEFAULT_MANIFEST_URL = "/assets/data/films/manifest.json";
const FILM_OWNERS = new Set(["rob", "kev", "bhav", "real", "rewritten"]);
const REWRITTEN_OWNER = "rewritten";
const OWNER_VERSION_SUFFIX = {
  rob: "[Rob’s Version]",
  kev: "[Kev’s Version]",
  bhav: "[Bav’s Version]"
};
const OWNER_TAG = {
  rob: "Rob’s Film",
  kev: "Kev’s Film",
  bhav: "Bav’s Film",
  real: "Real Film",
  rewritten: "Rewritten Film"
};
const ROB_PLACEHOLDER_POSTER = "/assets/img/posters/robs/blank-rob.webp";
const BHAV_PLACEHOLDER_POSTER = "/assets/img/posters/bhavs/blank-bhav.svg";
const KEV_PLACEHOLDER_POSTER = "/assets/img/posters/kevs/blank-kev.svg";

function getPodcastedAtValue(film) {
  if (!film) return null;
  return film.podcasted_at
    ?? film.podcastedAt
    ?? film.podcastDate
    ?? film.published_at
    ?? film.publishedAt
    ?? film.date
    ?? null;
}

function parsePodcastDateTime(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const numericDate = new Date(value);
    return Number.isNaN(numericDate.getTime()) ? null : numericDate;
  }
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const ukShortDateMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (ukShortDateMatch) {
    const [, day, month, shortYear] = ukShortDateMatch;
    const fullYear = 2000 + Number(shortYear);
    const date = new Date(fullYear, Number(month) - 1, Number(day));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const isoDateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnlyMatch) {
    const [, year, month, day] = isoDateOnlyMatch;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (!/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return null;
  const isoDateTime = new Date(trimmed);
  return Number.isNaN(isoDateTime.getTime()) ? null : isoDateTime;
}

export function isFilmLive(podcastDate, { includeFuture = false } = {}) {
  const date = parsePodcastDateTime(podcastDate);
  if (!date) return true;
  if (includeFuture) return true;
  return date.getTime() <= Date.now();
}

function normalizeOwner(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return FILM_OWNERS.has(normalized) ? normalized : null;
}

function getFilmTags(film) {
  if (Array.isArray(film?.tags)) return film.tags;
  if (typeof film?.tags === "string") return [film.tags];
  if (typeof film?.tag === "string") return [film.tag];
  return [];
}

export function getFilmOwner(film) {
  if (!film) return "real";
  // Writer directories are authoritative for guest rewrites, including legacy IDs.
  const sourcePath = String(film.sourcePath || "").toLowerCase();
  if (sourcePath.includes("/films/bhavs/")) return "bhav";
  if (sourcePath.includes("/films/kevs/")) return "kev";
  const explicitOwner = normalizeOwner(
    film.owner
    ?? film.filmOwner
    ?? film.film_owner
    ?? film.rewriteType
    ?? film.rewrite_type
    ?? film.rewriteOwner
    ?? film.rewrite_owner
    ?? film.variant
  );
  if (explicitOwner) return explicitOwner;

  const rawId = String(film.id || "").trim().toLowerCase();
  if (rawId.startsWith("rob-")) return "rob";
  if (rawId.startsWith("kev-")) return "kev";
  if (rawId.startsWith("bhav-")) return "bhav";
  if (rawId.startsWith("real-")) return "real";
  if (film.rob === true) return "rob";
  if (film.rewrite === true || film.rewritten === true) return REWRITTEN_OWNER;
  return "real";
}

export function getFilmCategory(film) {
  const owner = String(getFilmOwner(film) || "").toLowerCase();
  if (owner === "rob" || owner === "kev" || owner === "bhav" || owner === REWRITTEN_OWNER) return REWRITTEN_OWNER;
  if (owner === "real") return "real";
  return "real";
}

function hasKevVersionSuffix(title) {
  return /\[(kev['’]s version)\]\s*$/i.test(String(title || "").trim());
}

function hasOwnerVersionSuffix(title, owner) {
  if (owner === "kev") return hasKevVersionSuffix(title);
  if (owner === "bhav") return /\[((?:bhav|bav)['’]s version)\]\s*$/i.test(String(title || "").trim());
  if (owner === "rob") return /\[(rob['’]s version)\]\s*$/i.test(String(title || "").trim());
  return false;
}

export function getFilmDisplayTitle(film) {
  const baseTitle = String(film?.title || "").trim();
  if (!baseTitle) return "";
  const owner = getFilmOwner(film);
  const suffix = OWNER_VERSION_SUFFIX[owner];
  if (!suffix) return baseTitle;
  if (hasOwnerVersionSuffix(baseTitle, owner)) return owner === "bhav" ? baseTitle.replace(/\[(?:bhav|bav)['’]s version\]\s*$/i, suffix) : baseTitle;
  return `${baseTitle} ${suffix}`;
}

export function getFilmRosetteMeta(film) {
  const owner = String(getFilmOwner(film) || "").toLowerCase();
  if (owner === "rob") return { label: "Rob’s Film", className: "rob" };
  if (owner === "kev") return { label: "Kev’s Film", className: "kev" };
  if (owner === "bhav") return { label: "Bav’s Film", className: "bhav" };
  return { label: "Real Film", className: "real" };
}

export function getScoreLabelForFilm(film) {
  return getFilmOwner(film) === "kev" ? "Rob’s Score" : "Kev’s Score";
}

export function isRewrittenFilm(film) {
  return getFilmCategory(film) === REWRITTEN_OWNER;
}

export function isEligibleForKevPick(film) {
  return isRewrittenFilm(film);
}

export function getPosterForFilm(film) {
  const owner = getFilmOwner(film);
  const poster = String(film?.poster || "").trim();
  if (owner === "bhav" && (!poster || poster === ROB_PLACEHOLDER_POSTER || poster === KEV_PLACEHOLDER_POSTER)) return BHAV_PLACEHOLDER_POSTER;
  if (owner === "kev") {
    if (!poster || poster === ROB_PLACEHOLDER_POSTER || poster === KEV_PLACEHOLDER_POSTER) {
      return KEV_PLACEHOLDER_POSTER;
    }
  }
  return poster;
}

export function normalizeFilmMetadata(film, sourcePath = "") {
  const normalizedFilm = { ...film };
  normalizedFilm.sourcePath = sourcePath;

  const owner = getFilmOwner({ ...normalizedFilm, sourcePath });
  normalizedFilm.owner = owner;
  normalizedFilm.category = getFilmCategory(normalizedFilm);

  if (normalizedFilm.category === REWRITTEN_OWNER) {
    normalizedFilm.rewriteType = REWRITTEN_OWNER;
    normalizedFilm.rewrite_type = REWRITTEN_OWNER;
  }

  const existingTags = getFilmTags(normalizedFilm)
    .map((tag) => String(tag || "").trim())
    .filter(Boolean)
    .filter((tag) => !["robs film", "rob's film", "rob’s film", "kevs film", "kev's film", "kev’s film", "bhavs film", "bhav's film", "bhav’s film", "bavs film", "bav's film", "bav’s film", "real film"].includes(tag.toLowerCase()));

  const ownerTag = OWNER_TAG[owner] || OWNER_TAG[normalizedFilm.category];
  normalizedFilm.tags = ownerTag ? [ownerTag, ...existingTags] : existingTags;
  if (ownerTag) normalizedFilm.tag = ownerTag;

  // Backwards compatibility for old consumers while ownership migrates.
  normalizedFilm.rob = owner === "rob";

  normalizedFilm.displayTitle = getFilmDisplayTitle(normalizedFilm);
  return normalizedFilm;
}

// A Pages build automatically regenerates this file from the individual JSONs.
const CATALOGUE_URL = "/assets/data/films/catalogue.json";
const catalogueRequests = new Map();
const parseJSON = (text) => JSON.parse(text.replace(/^\uFEFF/, ""));

async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error("Could not load " + url);
  return parseJSON(await res.text());
}

async function fetchRawFilms(manifestUrl) {
  let manifest, records = {}, transcriptPaths = null;
  if (manifestUrl === DEFAULT_MANIFEST_URL) {
    try {
      const catalogue = await fetchJSON(CATALOGUE_URL);
      if (catalogue.version !== 1 || typeof catalogue.manifest !== "string" ||
          !catalogue.records || !Array.isArray(catalogue.transcripts)) throw new Error("Invalid catalogue");
      manifest = parseJSON(catalogue.manifest);
      if (!Array.isArray(manifest.films)) throw new Error("Invalid manifest");
      records = catalogue.records;
      transcriptPaths = new Set(catalogue.transcripts);
    } catch (error) {
      // Local development or a failed build can still load the original JSONs.
      console.warn("Using individual film files", error);
      manifest = null;
    }
  }
  if (!manifest) manifest = await fetchJSON(manifestUrl);
  const entries = Array.isArray(manifest.films) ? manifest.films.filter(entry => entry?.path) : [];
  const result = [];
  // Bound parallelism in fallback mode rather than waiting for 91 sequential requests.
  for (let offset = 0; offset < entries.length; offset += 12) {
    const batch = await Promise.all(entries.slice(offset, offset + 12).map(async entry => {
      try {
        let rawFilm;
        if (typeof records[entry.path] === "string") {
          try { rawFilm = parseJSON(records[entry.path]); } catch { /* fetch original below */ }
        }
        if (!rawFilm) rawFilm = await fetchJSON(entry.path);
        return { entry, rawFilm };
      } catch (error) {
        console.warn("Skipping unavailable film", entry.path, error);
        return null;
      }
    }));
    result.push(...batch.filter(Boolean));
  }
  return { result, transcriptPaths };
}

export async function loadFilmsData({ manifestUrl = DEFAULT_MANIFEST_URL, includeFuture = false } = {}) {
  if (!catalogueRequests.has(manifestUrl)) {
    const request = fetchRawFilms(manifestUrl).catch(error => {
      catalogueRequests.delete(manifestUrl);
      throw error;
    });
    catalogueRequests.set(manifestUrl, request);
  }
  const { result, transcriptPaths } = await catalogueRequests.get(manifestUrl);
  return result.map(({ entry, rawFilm }) => {
    const film = normalizeFilmMetadata(JSON.parse(JSON.stringify(rawFilm)), entry.path);
    film.podcasted_at = getPodcastedAtValue(film);
    film.active = Boolean(entry.active) && isFilmLive(film.podcasted_at, { includeFuture });
    if (transcriptPaths) {
      const slug = String(film.transcriptId || film.transcript_id || film.id || "").replace(/^(rob|kev|bhav|real)-/, "");
      film.hasTranscript = transcriptPaths.has("/assets/data/transcripts/" + slug + ".txt");
    }
    return film;
  });
}

export async function getRobsFilmsCount(options) {
  const films = await loadFilmsData(options);
  return films.filter((film) => film.active && isRewrittenFilm(film)).length;
}
