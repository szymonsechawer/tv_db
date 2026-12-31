// ============================================================
// recommended.js — zakładka "Polecane" w Filmach i Serialach:
// 10 najwyżej ocenianych nowości (ostatnie 12 miesięcy) z TMDb.
// Pokazuje tylko tytuły, których nie ma nigdzie w bazie.
// ============================================================
const REC_CACHE_PREFIX = "tv_db_recnew_";
const REC_MAX_AGE_DAYS = 7;
const REC_SHOW = 10;
const recBusy = {};

function recNorm(t){ return String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, ""); }
function recOwned(type){
  const ids = new Set(), titles = new Set();
  for (const i of db.items) {
    if (i.type !== type) continue;
    if (i.tmdb_id != null) ids.add(Number(i.tmdb_id));
    for (const t of [i.title, i.original_title]) { const n = recNorm(t); if (n) titles.add(n); }
  }
  return {ids, titles};
}
function recIsOwned(type, r, own){
  if (own.ids.has(Number(r.id))) return true;
  const a = recNorm(type === TYPE_MOVIE ? r.title : r.name), b = recNorm(type === TYPE_MOVIE ? r.original_title : r.original_name);
  return (a && own.titles.has(a)) || (b && own.titles.has(b));
}
function recCacheKey(type, mode){ return REC_CACHE_PREFIX + type + "_" + mode; }
function recLoad(type, mode){
  try { return JSON.parse(localStorage.getItem(recCacheKey(type, mode)) || "null"); } catch(e){ return null; }
}
function recSave(type, mode, list){
  const slim = list.slice(0, 60).map(r=>({id:r.id, title:r.title, name:r.name, original_title:r.original_title, original_name:r.original_name,
    poster_path:r.poster_path, release_date:r.release_date, first_air_date:r.first_air_date, vote_average:r.vote_average, vote_count:r.vote_count,
    overview:r.overview, genre_ids:r.genre_ids, original_language:r.original_language, because:r.because}));
  try { localStorage.setItem(recCacheKey(type, mode), JSON.stringify({date: todayISODate(), list: slim})); } catch(e){}
}
function recStale(c){
  if (!c || !c.date) return true;
  return (Date.now() - new Date(c.date + "T00:00:00").getTime()) / 864e5 >= REC_MAX_AGE_DAYS;
}

// Top nowości: tytuły z ostatnich 12 miesięcy, dostępne online w Polsce,
// posortowane od najwyższej oceny TMDb
const REC_NEW_MONTHS = 12;
function recSinceISO(){
  const d = new Date(); d.setMonth(d.getMonth() - REC_NEW_MONTHS);
  return d.toISOString().slice(0, 10);
}
async function recFetchTop(type){
  const isMovie = type === TYPE_MOVIE;
  const since = recSinceISO(), today = todayISODate();
  const minVotes = isMovie ? 150 : 50;
  const base = {
    sort_by: "vote_average.desc",
    "vote_count.gte": minVotes,
    [isMovie ? "primary_release_date.gte" : "first_air_date.gte"]: since,
    [isMovie ? "primary_release_date.lte" : "first_air_date.lte"]: today,
    without_genres: isMovie ? "10770" : "10763,10764,10767",
  };
  const own = recOwned(type);
  const collect = async (params)=>{
    const out = [];
    for (let page = 1; page <= 4 && out.length < 40; page++) {
      const data = await tmdbFetch(isMovie ? "/discover/movie" : "/discover/tv", {...params, page});
      const res = (data && data.results) || [];
      for (const r of res) if ((r.vote_count||0) >= minVotes && !recIsOwned(type, r, own)) out.push(r);
      if (!data || page >= (data.total_pages || 1)) break;
    }
    return out;
  };
  let out = await collect({...base, watch_region: "PL", with_watch_monetization_types: "flatrate|free|ads|rent|buy"});
  if (out.length < REC_SHOW) out = await collect(base);
  return out.sort((a,b)=>(b.vote_average||0) - (a.vote_average||0));
}
async function recRefresh(type, mode, manual){
  const key = type + mode;
  if (recBusy[key]) return;
  if (!getStoredTmdbKey()) { renderRecommendedTable(type); return; }
  recBusy[key] = true;
  renderRecommendedTable(type);
  try {
    const list = await recFetchTop(type);
    if (list.length || manual) recSave(type, mode, list);
  } catch(err) {
    if (manual) showAlert("Polecane", err.message || String(err));
  } finally {
    recBusy[key] = false;
    renderRecommendedTable(type);
  }
}

function recVisible(type, mode){
  const c = recLoad(type, mode);
  if (!c) return null;
  const own = recOwned(type);
  return {date: c.date, list: c.list.filter(r=>!recIsOwned(type, r, own)).slice(0, REC_SHOW)};
}

function renderRecommendedTable(type){
  const pane = document.getElementById(`pane-${type}-${STATUS_RECOMMENDED}`);
  if (!pane) return;
  const wrap = pane.querySelector(".table-wrap");
  const mode = 0;
  const busy = recBusy[type + mode];
  const data = recVisible(type, mode);
  if (!busy && getStoredTmdbKey() && recStale(recLoad(type, mode)) && pane.classList.contains("active")) {
    setTimeout(()=>recRefresh(type, mode, false), 0);
  }
  let body;
  if (!getStoredTmdbKey()) body = `<div class="lc-empty">Dodaj klucz API TMDb w Ustawieniach, aby zobaczyć polecane tytuły.</div>`;
  else if (!data && busy) body = `<div class="lc-empty">Pobieranie z TMDb…</div>`;
  else if (!data || !data.list.length) body = `<div class="lc-empty">Brak tytułów.</div>`;
  else body = data.list.map((r, i)=>{
    const title = (type === TYPE_MOVIE ? r.title : r.name) || (type === TYPE_MOVIE ? r.original_title : r.original_name) || "(bez tytułu)";
    const year = String((type === TYPE_MOVIE ? r.release_date : r.first_air_date) || "").slice(0, 4);
    const rating = r.vote_average ? formatRating(Math.round(r.vote_average * 10) / 10) : "";
    return `<div class="hm-card hm-mini lc-card rc-card ${type === TYPE_MOVIE ? "hm-mov" : "hm-ser"}" data-idx="${i}">
      <div class="hm-in"><div class="hm-t">${escapeHtml(title)}</div>${year ? `<div class="hm-s">${escapeHtml(year)}</div>` : ""}</div>
      ${rating ? `<div class="lc-rate">${escapeHtml(rating)}</div>` : ""}</div>`;
  }).join("");
  wrap.innerHTML = `<div class="lc-list rc-list">${body}</div>
    <div class="mn-foot"><span>Nowości z 12 mies.${data && data.date ? " · " + escapeHtml(formatDateDMY(data.date)) : ""} · TMDb</span>${getStoredTmdbKey() ? `<button type="button" class="rc-refresh"${busy ? " disabled" : ""}>${busy ? "Odświeżanie…" : "Odśwież"}</button>` : ""}</div>`;
  const rf = wrap.querySelector(".rc-refresh");
  if (rf) rf.addEventListener("click", ()=>recRefresh(type, mode, true));
  wrap.querySelectorAll(".hm-po img").forEach(img=>img.addEventListener("error", ()=>img.remove()));
  wrap.querySelectorAll(".rc-card").forEach(card=>{
    const r = data.list[Number(card.dataset.idx)];
    card.addEventListener("click", ()=>{
      wrap.querySelectorAll(".lc-card.selected").forEach(c=>c.classList.remove("selected"));
      card.classList.add("selected");
    });
    addDoubleActivation(card, ()=>recOpenPreview(type, r));
  });
}

// Okno informacji (podgląd z TMDb) z przyciskiem "Dodaj do bazy" – jak w Nowościach
function recOpenPreview(type, r){
  const title = (type === TYPE_MOVIE ? r.title : r.name) || (type === TYPE_MOVIE ? r.original_title : r.original_name) || "";
  const orig = (type === TYPE_MOVIE ? r.original_title : r.original_name) || "";
  const year = String((type === TYPE_MOVIE ? r.release_date : r.first_air_date) || "").slice(0, 4);
  const previewItem = {id: "preview:" + type + ":" + r.id, type, title, original_title: orig && orig !== title ? orig : "",
    premiere_date: year, poster_path: r.poster_path || null, tmdb_id: r.id, tmdb_rating: r.vote_average || 0, tmdb_votes: r.vote_count || 0,
    description: r.overview || "", tags: [], rating: 0, seasons: []};
  return openViewDialog(previewItem, {preview: true, tmdbHit: r, tmdbType: type, askStatus: ()=>recAskStatus(type, title)});
}

// Pytanie: do której listy dodać (Filmy: Zakończone/Planowane, Seriale: Oglądane/Planowane)
function recAskStatus(type, title){
  const first = type === TYPE_MOVIE ? STATUS_WATCHED : STATUS_WATCHING;
  return new Promise(resolve=>{
    const ov = openOverlay(`<div class="modal-header">Dodaj</div>
      <div class="modal-body"><div class="rc-ask">Gdzie dodać „${escapeHtml(title)}”?</div>
        <div class="rc-ask-btns"><button class="btn" data-st="${first}">${escapeHtml(STATUS_LABELS[first])}</button><button class="btn" data-st="${STATUS_PLANNED}">${escapeHtml(STATUS_LABELS[STATUS_PLANNED])}</button></div></div>
      <div class="modal-footer"><button class="btn secondary" id="rc-ask-cancel">Anuluj</button></div>`);
    const done = (v)=>{ closeOverlay(ov); resolve(v); };
    ov.querySelectorAll("[data-st]").forEach(b=>b.addEventListener("click", ()=>done(b.dataset.st)));
    ov.querySelector("#rc-ask-cancel").addEventListener("click", ()=>done(null));
  });
}
