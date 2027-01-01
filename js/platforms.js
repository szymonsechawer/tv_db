// ============================================================
// platforms.js — "Moje platformy": które serwisy streamingowe masz.
// Planowane i Polecane: tytuł dostępny tylko na platformach, których nie masz,
// jest lekko wyszarzony.
// ============================================================
const PLATFORMS = [
  {k:"apple",       l:"Apple TV",      re:/apple tv(?! store)/i},
  {k:"canal",       l:"Canal+",        re:/canal\+/i},
  {k:"cda",         l:"CDA Premium",   re:/\bcda\b/i},
  {k:"crunchyroll", l:"Crunchyroll",   re:/crunchyroll/i},
  {k:"disney",      l:"Disney+",       re:/disney/i},
  {k:"hbo",         l:"HBO Max",       re:/\bhbo\b|^max$/i},
  {k:"netflix",     l:"Netflix",       re:/netflix/i},
  {k:"player",      l:"Player",        re:/^player$/i},
  {k:"prime",       l:"Prime Video",   re:/^amazon prime video$|^prime video$/i},
  {k:"skyshowtime", l:"SkyShowtime",   re:/sky ?showtime/i},
  {k:"tvpvod",      l:"TVP VOD",       re:/\btvp\b/i},
];

function myPlatforms(){ return Array.isArray(db.settings && db.settings.my_platforms) ? db.settings.my_platforms : []; }

// "ok" – jest na którejś z Twoich platform; "off" – w każdym innym przypadku
// (tylko na innych platformach albo brak informacji); null – nie zaznaczono żadnej platformy
function platAvailability(providerNames){
  const mine = myPlatforms();
  if (!mine.length) return null;
  const names = (providerNames || []).filter(Boolean);
  if (!names.length) return "off";
  const mineDefs = PLATFORMS.filter(p=>mine.includes(p.k));
  return names.some(n=>mineDefs.some(p=>p.re.test(n))) ? "ok" : "off";
}
// Liczy się tylko dostęp w abonamencie (albo za darmo). Tytuł, który można jedynie
// kupić lub wypożyczyć, traktujemy jak niedostępny. Dla seriali bez żadnej informacji
// o streamingu (np. przed premierą) – stacja/platforma produkująca (np. HBO).
function itemPlatNames(item){
  const wp = item && item.watch_providers;
  const names = wp ? [...(wp.flatrate || []), ...(wp.ads || []), ...(wp.free || [])] : [];
  const hasAny = wp && ((wp.flatrate||[]).length || (wp.rent||[]).length || (wp.buy||[]).length);
  if (item && item.type === TYPE_SERIES && !hasAny) names.push(...(item.networks || []), ...(item.production_companies || []));
  return names.map(n=>typeof n === "string" ? n : (n && (n.provider_name || n.name)) || "").filter(Boolean);
}
function itemPlatAvailability(item){ return platAvailability(itemPlatNames(item)); }

// Planowane: oznacz rekordy po każdym odświeżeniu tabeli
(function(){
  if (typeof renderTable !== "function") return;
  const orig = renderTable;
  renderTable = function(type, status){
    const r = orig.apply(this, arguments);
    try { if (status === STATUS_PLANNED) platMarkPane(type, status); } catch(e){}
    return r;
  };
})();
function platMarkPane(type, status){
  const pane = document.getElementById(`pane-${type}-${status}`);
  if (!pane) return;
  pane.querySelectorAll("[data-id]").forEach(el=>{
    const it = db.items.find(i=>i.id === el.dataset.id);
    el.classList.toggle("na-off", !!it && itemPlatAvailability(it) === "off");
  });
}

// Ustawienia: wybór platform
function renderPlatformsSetting(){
  const val = document.getElementById("set-plat-val");
  const panel = document.getElementById("set-plat-panel");
  if (!val || !panel) return;
  const mine = myPlatforms();
  val.textContent = mine.length ? `${mine.length} z ${PLATFORMS.length}` : "nie wybrano";
  panel.querySelector(".plat-chips").innerHTML = PLATFORMS.map(p=>`<button type="button" class="plat-chip${mine.includes(p.k) ? " on" : ""}" data-k="${p.k}">${escapeHtml(p.l)}</button>`).join("");
  panel.querySelectorAll(".plat-chip").forEach(b=>b.addEventListener("click", ()=>{
    const cur = new Set(myPlatforms());
    if (cur.has(b.dataset.k)) cur.delete(b.dataset.k); else cur.add(b.dataset.k);
    db.settings.my_platforms = PLATFORMS.map(p=>p.k).filter(k=>cur.has(k));
    setDirty(true);
    renderPlatformsSetting();
    platRemarkAll();
    platEnsureProviders();
    if (typeof renderRecommendedTab === "function" && activeMain === "recommended") renderRecommendedTab();
  }));
}
document.addEventListener("DOMContentLoaded", ()=>{
  const row = document.getElementById("set-plat-row"), panel = document.getElementById("set-plat-panel");
  if (row && panel) row.addEventListener("click", ()=>{ panel.hidden = !panel.hidden; row.classList.toggle("open", !panel.hidden); });
  setTimeout(renderPlatformsSetting, 0);
});

(function(){
  if (typeof renderSettingsTab !== "function") return;
  const orig = renderSettingsTab;
  renderSettingsTab = function(){ const r = orig.apply(this, arguments); try { renderPlatformsSetting(); } catch(e){} return r; };
})();
setTimeout(()=>{ try { platMarkPane(TYPE_MOVIE, STATUS_PLANNED); platMarkPane(TYPE_SERIES, STATUS_PLANNED); } catch(e){} }, 0);

function platRemarkAll(){
  try { platMarkPane(TYPE_MOVIE, STATUS_PLANNED); platMarkPane(TYPE_SERIES, STATUS_PLANNED); } catch(e){}
}

// Brakujące informacje „gdzie obejrzeć” dla Planowanych – pobierane w tle (raz na sesję),
// żeby wyszarzenie nie zależało od tego, czy tytuł był już otwierany.
let platFetchBusy = false, platFetchDone = false;
async function platEnsureProviders(){
  if (platFetchBusy || platFetchDone || !myPlatforms().length) return;
  if (typeof getStoredTmdbKey !== "function" || !getStoredTmdbKey() || typeof tmdbFetchWatchProviders !== "function") return;
  const today = todayISODate();
  const stale = (d)=>!d || (Date.now() - new Date(d + "T00:00:00").getTime()) / 864e5 >= 7;
  const todo = db.items.filter(i=>i.status === STATUS_PLANNED && i.tmdb_id != null && !i.no_tmdb
    && stale(i.watch_providers_checked));
  if (!todo.length) { platFetchDone = true; return; }
  platFetchBusy = true;
  let k = 0, changed = 0;
  const worker = async ()=>{
    while (k < todo.length) {
      const it = todo[k++];
      try {
        const wp = await tmdbFetchWatchProviders(it.type, it.tmdb_id);
        if (wp) it.watch_providers = wp;
        it.watch_providers_checked = today;
        changed++;
      } catch(e){ /* spróbuj przy następnym uruchomieniu */ }
    }
  };
  try { await Promise.all([1,2,3,4].map(worker)); }
  finally {
    platFetchBusy = false; platFetchDone = true;
    if (changed) { try { saveToLocalStorage(); } catch(e){} }
    platRemarkAll();
  }
}
setTimeout(platEnsureProviders, 1500);
