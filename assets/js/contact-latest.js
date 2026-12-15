import { loadFilmsData, isRewrittenFilm, getFilmDisplayTitle, getPosterForFilm } from "/assets/js/films-data.js?v=20261215-performance";

// Match the catalogue's date formats; prefer the exact release timestamp.
function releaseDate(film) {
  const raw = film.podcasted_at || film.podcastedAt || film.podcastDate;
  if (typeof raw !== "string" || !raw.trim()) return NaN;
  const value = raw.trim();
  const uk = value.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  return uk ? new Date(2000 + Number(uk[3]), Number(uk[2]) - 1, Number(uk[1])).getTime() : Date.parse(value);
}
async function showLatestEpisode() {
  const tile = document.getElementById("contact-latest-episode");
  if (!tile) return;
  try {
    const films = await loadFilmsData();
    const latest = films
      .filter(film => film.active && !film.placeholder && isRewrittenFilm(film) && film.id && film.linkType === "podcast" && film.link && film.link !== "#")
      .map(film => ({ film, date: releaseDate(film) }))
      .filter(item => Number.isFinite(item.date) && item.date <= Date.now())
      .sort((a, b) => b.date - a.date || String(a.film.id).localeCompare(String(b.film.id)))[0];
    if (!latest) return;
    const { film, date } = latest;
    const title = getFilmDisplayTitle(film) || film.title || "Latest episode";
    const url = "/pages/episode.html?id=" + encodeURIComponent(film.id);
    const poster = getPosterForFilm(film);
    const posterLink = document.getElementById("contact-latest-poster-link");
    const img = document.getElementById("contact-latest-poster");
    posterLink.href = url;
    posterLink.setAttribute("aria-label", "Listen to " + title);
    img.addEventListener("error", () => { posterLink.hidden = true; tile.style.gridTemplateColumns = "1fr"; }, { once: true });
    if (poster) img.src = poster;
    else { posterLink.hidden = true; tile.style.gridTemplateColumns = "1fr"; }
    document.getElementById("contact-latest-title").textContent = title;
    document.getElementById("contact-latest-date").textContent = new Intl.DateTimeFormat("en-GB", { dateStyle:"long", timeZone:"Europe/London" }).format(new Date(date));
    document.getElementById("contact-latest-summary").textContent = String(film.summary || "").replace(/\s*[—–]\s*/g, ". ");
    document.getElementById("contact-latest-play").href = url;
    tile.hidden = false;
    document.getElementById("contact-latest-fallback").hidden = true;
  } catch (error) {
    console.warn("Unable to load latest episode on Contact", error);
  }
}
showLatestEpisode();
