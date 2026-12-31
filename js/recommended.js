// ============================================================
// recommended.js — zakładka "Polecane" w Filmach i Serialach:
// 10 najwyżej ocenianych (TMDb) i 10 polecanych na podstawie Twoich ocen.
// Pokazuje tylko tytuły, których nie ma nigdzie w bazie.
// ============================================================
const REC_CACHE_PREFIX = "tv_db_rec_";
const REC_MAX_AGE_DAYS = 7;
const REC_SHOW = 10;
const recMode = {[TYPE_MOVIE]: 0, [TYPE_SERIES]: 0};   // 0 = Najwyżej oceniane, 1 = Dla Ciebie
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

async function recFetchTop(type){
  const path = type === TYPE_MOVIE ? "/movie/top_rated" : "/tv/top_rated";
  const own = recOwned(type), out = [];
  for (let page = 1; page <= 8 && out.length < 40; page++) {
    const data = await tmdbFetch(path, {page});
    const res = (data && data.results) || [];
    if (!res.length) break;
    for (const r of res) if ((r.vote_count||0) >= 300 && !recIsOwned(type, r, own)) out.push(r);
  }
  return out;
}
async function recFetchForYou(type){
  const rated = db.items.filter(i=>i.type === type && i.tmdb_id != null && normalizeRating(i.rating) >= 7
    && (i.status === STATUS_WATCHED || i.status === STATUS_WATCHING));
  rated.sort((a,b)=>normalizeRating(b.rating) - normalizeRating(a.rating) || String(b.finished_date||"").localeCompare(String(a.finished_date||"")));
  const seeds = rated.slice(0, 15);
  const own = recOwned(type), map = new Map();
  for (const s of seeds) {
    const res = await tmdbFetchRecommendations(type, s.tmdb_id);
    const w = 1 + (normalizeRating(s.rating) - 7) * 0.5;
    for (const r of res || []) {
      if ((r.vote_count||0) < 100 || (r.vote_average||0) < 6.5 || recIsOwned(type, r, own)) continue;
      const e = map.get(r.id) || {r, score: 0, because: []};
      e.score += w; if (e.because.length < 2) e.because.push(s.title);
      map.set(r.id, e);
    }
  }
  return [...map.values()].sort((a,b)=>b.score - a.score || (b.r.vote_average||0) - (a.r.vote_average||0))
    .map(e=>({...e.r, because: e.because}));
}

async function recRefresh(type, mode, manual){
  const key = type + mode;
  if (recBusy[key]) return;
  if (!getStoredTmdbKey()) { renderRecommendedTable(type); return; }
  recBusy[key] = true;
  renderRecommendedTable(type);
  try {
    const list = mode === 0 ? await recFetchTop(type) : await recFetchForYou(type);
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
  const mode = recMode[type];
  const busy = recBusy[type + mode];
  const data = recVisible(type, mode);
  if (!busy && getStoredTmdbKey() && recStale(recLoad(type, mode)) && pane.classList.contains("active")) {
    setTimeout(()=>recRefresh(type, mode, false), 0);
  }
  let body;
  if (!getStoredTmdbKey()) body = `<div class="lc-empty">Dodaj klucz API TMDb w Ustawieniach, aby zobaczyć polecane tytuły.</div>`;
  else if (!data && busy) body = `<div class="lc-empty">Pobieranie z TMDb…</div>`;
  else if (!data || !data.list.length) body = `<div class="lc-empty">${mode === 1 && !busy ? "Brak poleceń. Oceń kilka obejrzanych tytułów (7 i więcej), żeby dostać polecenia." : "Brak tytułów."}</div>`;
  else body = data.list.map((r, i)=>{
    const title = (type === TYPE_MOVIE ? r.title : r.name) || (type === TYPE_MOVIE ? r.original_title : r.original_name) || "(bez tytułu)";
    const year = String((type === TYPE_MOVIE ? r.release_date : r.first_air_date) || "").slice(0, 4);
    const sub = mode === 1 && r.because && r.because.length ? `Bo oglądałeś: ${r.because.join(", ")}` : "";
    const rating = r.vote_average ? (Math.round(r.vote_average * 10) / 10).toFixed(1).replace(".", ",") : "";
    return `<div class="hm-card hm-mini lc-card rc-card ${type === TYPE_MOVIE ? "hm-mov" : "hm-ser"}" data-idx="${i}">
      <div class="rc-n">${i + 1}</div>${lcPoster(r.poster_path)}
      <div class="hm-in"><div class="hm-t">${escapeHtml(title)}</div><div class="hm-s">${escapeHtml(year)}${rating ? ` · <span class="rc-star">★ ${rating}</span>` : ""}</div>${sub ? `<div class="hm-s rc-why">${escapeHtml(sub)}</div>` : ""}</div>
      <button type="button" class="rc-add" aria-label="Dodaj">+</button></div>`;
  }).join("");
  wrap.innerHTML = `<div class="st-seg rc-seg">${["Najwyżej oceniane", "Dla Ciebie"].map((l, i)=>`<button type="button" data-m="${i}" class="${i === mode ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="rc-note">Tylko tytuły, których nie masz w bazie · ★ ocena TMDb</div>
    <div class="lc-list rc-list">${body}</div>
    <div class="mn-foot"><span>${data && data.date ? "Zaktualizowano " + escapeHtml(formatDateDMY(data.date)) + " · " : ""}Dane: TMDb</span>${getStoredTmdbKey() ? `<button type="button" class="rc-refresh"${busy ? " disabled" : ""}>${busy ? "Odświeżanie…" : "Odśwież"}</button>` : ""}</div>`;
  wrap.querySelectorAll(".rc-seg button").forEach(b=>b.addEventListener("click", ()=>{ recMode[type] = Number(b.dataset.m); renderRecommendedTable(type); }));
  const rf = wrap.querySelector(".rc-refresh");
  if (rf) rf.addEventListener("click", ()=>recRefresh(type, mode, true));
  wrap.querySelectorAll(".hm-po img").forEach(img=>img.addEventListener("error", ()=>img.remove()));
  wrap.querySelectorAll(".rc-card").forEach(card=>{
    const r = data.list[Number(card.dataset.idx)];
    const open = ()=>addItemFromTmdb(type, r, {status: STATUS_PLANNED});
    addDoubleActivation(card, open);
    const add = card.querySelector(".rc-add");
    add.addEventListener("click", (e)=>{ e.stopPropagation(); open(); });
    add.addEventListener("dblclick", (e)=>e.stopPropagation());
    add.addEventListener("touchend", (e)=>e.stopPropagation());
  });
}
