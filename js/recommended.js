// ============================================================
// recommended.js — zakładka "Polecane" w Filmach i Serialach:
// Zakładka "Polecane" w Więcej: 25 filmów + 25 seriali z TMDb "Trending" (tydzień).
// Pokazuje tylko tytuły, których nie ma nigdzie w bazie.
// ============================================================
const REC_CACHE_PREFIX = "tv_db_rectr_";
const REC_MAX_AGE_DAYS = 1;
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
  const slim = list.slice(0, 80).map(r=>({id:r.id, title:r.title, name:r.name, original_title:r.original_title, original_name:r.original_name,
    poster_path:r.poster_path, release_date:r.release_date, first_air_date:r.first_air_date, vote_average:r.vote_average, vote_count:r.vote_count,
    overview:r.overview, genre_ids:r.genre_ids, original_language:r.original_language, because:r.because}));
  try { localStorage.setItem(recCacheKey(type, mode), JSON.stringify({date: todayISODate(), list: slim})); } catch(e){}
}
function recStale(c){
  if (!c || !c.date) return true;
  return (Date.now() - new Date(c.date + "T00:00:00").getTime()) / 864e5 >= REC_MAX_AGE_DAYS;
}

// Trending w tym tygodniu (TMDb), bez tytułów, które są w bazie
async function recFetchTop(type){
  const path = "/trending/" + (type === TYPE_MOVIE ? "movie" : "tv") + "/week";
  const own = recOwned(type), out = [];
  for (let page = 1; page <= 6 && out.length < 70; page++) {
    const data = await tmdbFetch(path, {page});
    const res = (data && data.results) || [];
    for (const r of res) if (!recIsOwned(type, r, own)) out.push(r);
    if (!data || page >= (data.total_pages || 1)) break;
  }
  return out;
}
const REC_PER_TYPE = 25;
let recTabBusy = false;
async function recRefreshAll(manual){
  if (recTabBusy || !getStoredTmdbKey()) { renderRecommendedTab(); return; }
  recTabBusy = true;
  renderRecommendedTab();
  try {
    await Promise.all([TYPE_MOVIE, TYPE_SERIES].map(async type=>{
      const list = await recFetchTop(type);
      if (list.length || manual) recSave(type, 0, list);
    }));
  } catch(err) {
    if (manual) showAlert("Polecane", err.message || String(err));
  } finally {
    recTabBusy = false;
    renderRecommendedTab();
  }
}
function recVisibleType(type){
  const c = recLoad(type, 0);
  if (!c) return null;
  const own = recOwned(type);
  return {date: c.date, list: c.list.filter(r=>!recIsOwned(type, r, own)).slice(0, REC_PER_TYPE)};
}

// Zakładka "Polecane" (Więcej): 25 filmów i 25 seriali z TMDb Trending (tydzień)
// w jednej liście, na przemian, w kolejności z TMDb
function renderRecommendedTab(){
  const root = document.getElementById("rec-content");
  if (!root) return;
  const hasKey = !!getStoredTmdbKey();
  const mov = recVisibleType(TYPE_MOVIE), ser = recVisibleType(TYPE_SERIES);
  const tab = document.getElementById("tab-recommended");
  if (!recTabBusy && hasKey && tab && tab.classList.contains("active")
      && (recStale(recLoad(TYPE_MOVIE, 0)) || recStale(recLoad(TYPE_SERIES, 0)))) {
    setTimeout(()=>recRefreshAll(false), 0);
  }
  const rows = [];
  const ml = mov ? mov.list : [], sl = ser ? ser.list : [];
  // najpierw seriale, potem filmy – każda grupa w osobnej ramce
  for (const r of sl) rows.push({type: TYPE_SERIES, r});
  for (const r of ml) rows.push({type: TYPE_MOVIE, r});
  let body;
  if (!hasKey) body = `<div class="lc-empty">Dodaj klucz API TMDb w Ustawieniach, aby zobaczyć polecane tytuły.</div>`;
  else if (!rows.length && recTabBusy) body = `<div class="lc-empty">Pobieranie z TMDb…</div>`;
  else if (!rows.length) body = `<div class="lc-empty">Brak tytułów.</div>`;
  else {
  const card = ({type, r}, i)=>{
    const title = (type === TYPE_MOVIE ? r.title : r.name) || (type === TYPE_MOVIE ? r.original_title : r.original_name) || "(bez tytułu)";
    const year = String((type === TYPE_MOVIE ? r.release_date : r.first_air_date) || "").slice(0, 4);
    const rating = r.vote_average ? formatRating(Math.round(r.vote_average * 10) / 10) : "";
    return `<div class="hm-card hm-mini lc-card rc-card ${type === TYPE_MOVIE ? "hm-mov" : "hm-ser"}" data-idx="${i}">
      <div class="hm-in"><div class="hm-t">${escapeHtml(title)}</div><div class="hm-s rc-kind">${type === TYPE_MOVIE ? "Film" : "Serial"}</div>${year ? `<div class="hm-s">${escapeHtml(year)}</div>` : ""}</div>
      ${rating ? `<div class="lc-rate">${escapeHtml(rating)}</div>` : ""}</div>`;
  };
  const group = (type, label)=>{
    const html = rows.map((x, i)=>x.type === type ? card(x, i) : "").join("");
    return html ? `<div class="rc-box"><div class="rc-box-h">${label}</div><div class="lc-list rc-list">${html}</div></div>` : "";
  };
  body = group(TYPE_SERIES, "Seriale") + group(TYPE_MOVIE, "Filmy");
  }
  const date = (mov && mov.date) || (ser && ser.date) || "";
  root.innerHTML = `${rows.length ? body : `<div class="lc-list rc-list">${body}</div>`}
    <div class="mn-foot"><span>Trending w tym tygodniu${date ? " · " + escapeHtml(formatDateDMY(date)) : ""} · TMDb</span>${hasKey ? `<button type="button" class="rc-refresh"${recTabBusy ? " disabled" : ""}>${recTabBusy ? "Odświeżanie…" : "Odśwież"}</button>` : ""}</div>`;
  const rf = root.querySelector(".rc-refresh");
  if (rf) rf.addEventListener("click", ()=>recRefreshAll(true));
  root.querySelectorAll(".rc-card").forEach(card=>{
    const {type, r} = rows[Number(card.dataset.idx)];
    card.addEventListener("click", ()=>{
      root.querySelectorAll(".lc-card.selected").forEach(c=>c.classList.remove("selected"));
      card.classList.add("selected");
    });
    addDoubleActivation(card, async ()=>{
      if (card.dataset.busy) return;
      card.dataset.busy = "1"; card.classList.add("rc-loading");
      try { await recOpenPreview(type, r); } finally { delete card.dataset.busy; card.classList.remove("rc-loading"); }
    });
  });
}
// zgodność: stare wywołania z tabel Filmów/Seriali
function renderRecommendedTable(){ renderRecommendedTab(); }

// Okno informacji (podgląd z TMDb) z przyciskiem "Dodaj do bazy" – jak w Nowościach
function recOpenPreview(type, r){
  const title = (type === TYPE_MOVIE ? r.title : r.name) || (type === TYPE_MOVIE ? r.original_title : r.original_name) || "";
  const orig = (type === TYPE_MOVIE ? r.original_title : r.original_name) || "";
  const year = String((type === TYPE_MOVIE ? r.release_date : r.first_air_date) || "").slice(0, 4);
  const previewItem = {id: "preview:" + type + ":" + r.id, type, title, original_title: orig && orig !== title ? orig : "",
    premiere_date: year, poster_path: r.poster_path || null, tmdb_id: r.id, tmdb_rating: r.vote_average || 0, tmdb_votes: r.vote_count || 0,
    description: r.overview || "", tags: [], rating: 0, seasons: []};
  return tmdbFillPreviewSeasons(previewItem).then(()=>openViewDialog(previewItem, {preview: true, tmdbHit: r, tmdbType: type, askStatus: ()=>recAskStatus(type, title)}));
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
